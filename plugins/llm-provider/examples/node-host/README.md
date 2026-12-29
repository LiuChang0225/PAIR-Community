# 独立 Node 回环宿主

当调用者是同机 Python 应用或其他进程时，用本示例启动授权 HTTP/SSE 宿主。Node 应用若在同一进程内消费模型，可直接使用 `createProviderService` 和批准的适配器。

示例宿主给一个本机应用主体授予一条固定路由 `qwen-bailian / qwen3.8-flash`。调用凭据是给这个应用独立生成的 256 位随机值。宿主核对 Bearer 后映射为 `PAIR_CALLER_SUBJECT`，再以该主体、平台和模型查准入。百炼密钥由宿主从批准的应用密钥配置取得。公司用户身份、凭据轮换及按用户授权由接入方的公司身份系统负责，本机令牌只代表一个本机应用。

## 从空目录启动

在已有私有打包产物及缓存依赖的机器上，从空应用目录执行。将下例包路径替换为获准的本地文件，并保留生成的 `package-lock.json` 供后续 `npm ci` 重建。

```sh
printf '%s\n' '{"name":"local-report-app","private":true,"type":"module"}' > package.json
npm install --package-lock-only --offline --ignore-scripts --omit=dev --no-audit --no-fund \
  /absolute/path/pair-llm-provider-0.1.1.tgz
npm ci --offline --ignore-scripts --omit=dev --no-audit --no-fund
```

在宿主的私有配置中设置以下变量。在空应用目录可用 `(umask 077; openssl rand -hex 32 > local-caller.token)` 生成本机令牌。

| 变量 | 值 |
| --- | --- |
| `PAIR_CALLER_SUBJECT` | 给调用应用分配的稳定标识，例如 `local-report-app` |
| `PAIR_CALLER_TOKEN` | 只为这个本机调用者生成的令牌，例如用 `openssl rand -hex 32` 写入权限为 0600 的文件，再由宿主和指定调用者读取 |
| `PAIR_BAILIAN_API_KEY` | 管理员批准给此应用使用的百炼密钥，由宿主持有 |
| `PAIR_BAILIAN_BASE_URL` | 可选，管理员批准的北京工作空间兼容端点。省略时使用适配器的默认北京端点 |

```sh
node node_modules/@pair/llm-provider/examples/node-host/host.mjs
```

此命令启动同机 HTTP 服务。宿主在 `127.0.0.1` 上分配端口，首行输出本次 origin。调用应用用该 origin 作为 `PAIR_ORIGIN`，带自己的 Bearer 令牌向 `POST /v1/text/stream` 提交获批平台、模型和问题。Node 子进程可从标准输出读出 origin。用 Ctrl+C 或 SIGTERM 关闭宿主。

```sh
printf '%s\n' "Authorization: Bearer $PAIR_CALLER_TOKEN" | \
  curl --no-buffer --noproxy '*' "$PAIR_ORIGIN/v1/text/stream" --header @- \
    --header 'Content-Type: application/json' \
    --data '{"platform":"qwen-bailian","model":"qwen3.8-flash","text":"请概括这条合成示例。"}'
```

调用者逐段读取 `text-delta`，收到 `done.reason=stop` 才提交完整回复。关闭响应会取消进行中的模型请求。Python 调用端可在同一应用目录执行[随包 Python 命令](../python/README.md)，使用这里批准的百炼路线。

### 识别错误

| 观察到的结果 | 含义 |
| --- | --- |
| 同进程 `createProviderService(...).status(platform)` 返回 `state: "unconfigured"` | 宿主没有注册此平台的适配器。此例只授权百炼，其他平台或模型经 HTTP 请求都会收到 403。 |
| HTTP 502，`{"error":"provider_failed","state":"signin-required"}` | 调用者已获准使用路由，模型侧登录或凭据当前不可用。 |
| HTTP 502，`state: "unreachable"` | 调用者已获准使用路由，适配器预检发现模型或运行时不可用。 |
| HTTP 502，`provider_failed` 且无 `state`，或文本之后收到 SSE `error` | 请求失败。收到 SSE `error` 时，已经收到的部分文本只能作为草稿。 |

HTTP 401 和 403 仍用于未认证、未授权的调用。只有已授权路由的预检才返回模型侧状态。本例不会切换到其他平台。

## 复跑本机合成验收

在 Provider 工作树运行：

```sh
npm ci --offline --ignore-scripts --no-audit --no-fund
npm run test:pack:http -- --curl
```

脚本将包安装到空 Node 应用，先生成消费端锁文件再用 `npm ci` 安装。验收到命令行宿主启动、匿名和错令牌 401、未获批模型和平台 403、首段文本到达后继续流式输出、明确 `done`，以及断开后真实回环合成上游收到取消。测试使用本机合成身份及上游，已确认安装无需 PAIRNEW 或 Cordis。
