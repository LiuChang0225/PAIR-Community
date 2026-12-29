# Python 回环 SSE 客户端

将包内的 `examples/python/provider_sse.py` 放入 Python 3.10+ 应用。只需 Python 标准库。宿主须先运行 Pair-LLM-Provider 的授权 HTTP 入口，并向调用者提供回环 origin 和调用凭据。调用凭据用于宿主认证，上游模型凭据继续由宿主管理。

## 调用

先从空应用目录按[随包 Node 宿主说明](../node-host/README.md)安装并启动宿主。在调用端设置 `PAIR_ORIGIN` 和获准的本机调用凭据 `PAIR_CALLER_TOKEN`。以下命令和 Python 代码使用该宿主授权的 `qwen-bailian / qwen3.8-flash`。

应用可以导入 `stream_text`，逐段接收文本。收到 `done.reason=stop` 后迭代器正常耗尽，此时才保存完整回复。收到 `length` 时抛出 `ProviderError`，先前收到的文本只能作为草稿。提前停止读取时关闭迭代器。

```python
import os
from contextlib import closing

from provider_sse import stream_text

with closing(stream_text(
    os.environ["PAIR_ORIGIN"], os.environ["PAIR_CALLER_TOKEN"],
    platform="qwen-bailian", model="qwen3.8-flash",
    text="请简述这个合成示例。", session_id="python-example",
)) as deltas:
    answer = "".join(deltas)
```

需要保留草稿的应用可以显式调用 `read_text_result`。返回的 `TextResult` 包含 `text` 和 `reason`。`reason == "length"` 表示文本已截断，此时 `text` 也可能为空。HTTP 错误、服务错误或缺少有效 `done` 时仍抛出 `ProviderError`。

```python
import os

from provider_sse import read_text_result

result = read_text_result(
    os.environ["PAIR_ORIGIN"], os.environ["PAIR_CALLER_TOKEN"],
    platform="qwen-bailian", model="qwen3.8-flash",
    text="请简述这个合成示例。", session_id="python-example",
)
if result.reason == "length":
    print("草稿（已截断）", result.text)
else:
    print(result.text)
```

命令行在确认 `stop` 后向 stdout 写出完整 UTF-8 文本。收到 `length` 时，stderr 提示截断，退出码为 1，stdout 保持为空。HTTP 拒绝、服务错误和提前断流也返回非零退出码，错误输出只包含固定诊断。连接限于指定的 `http://127.0.0.1` 端口。

```sh
python3 node_modules/@pair/llm-provider/examples/python/provider_sse.py --origin "$PAIR_ORIGIN" \
  --platform qwen-bailian --model qwen3.8-flash \
  --session-id python-example '请简述这个合成示例。'
```

### 使用 OpenCode Go

若另一个已配置的授权 HTTP 宿主明确批准 `opencode-go / deepseek-v4.1-flash`，可以用该宿主提供的 origin 和调用凭据执行以下命令。随包 Node 宿主仅授权百炼，会对此 Go 请求返回 HTTP 403。

```sh
python3 node_modules/@pair/llm-provider/examples/python/provider_sse.py --origin "$PAIR_ORIGIN" \
  --platform opencode-go --model deepseek-v4.1-flash \
  --session-id python-go-example '请简述这个合成示例。'
```

## 复验

以下测试从 Provider 源码工作树运行。Node 只用于启动测试中的真实 Provider 服务进程。测试为 Go 适配器注入内存 SSE 上游，并使用合成身份。

```sh
npm ci --offline --ignore-scripts --no-audit --no-fund
python3 -B -m unittest discover -v -s examples/python
```

如需从打包产物独立复验，在空目录安装 npm 包并复制本示例目录。

```sh
scratch=$(mktemp -d)
npm pack --offline --ignore-scripts --pack-destination "$scratch"
mkdir -p "$scratch/consumer/examples"
cp -R examples/python "$scratch/consumer/examples/"
printf '%s\n' '{"private":true,"type":"module"}' > "$scratch/consumer/package.json"
(
  cd "$scratch/consumer"
  npm install --offline --ignore-scripts --omit=dev --no-audit --no-fund \
    "$scratch/pair-llm-provider-0.1.1.tgz"
  python3 -B -m unittest discover -v -s examples/python
)
```
