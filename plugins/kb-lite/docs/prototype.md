# 只读实现：如何复跑

这个实验不安装到现用 PAIR，不会访问项目根目录或把会话导入 Wiki。传给 Adapter 的**必须是一个允许访问的专用 Wiki 目录**；没有选择即没有工具数据，绝不退回用户个人 Obsidian 目录或上游示例。

## 安装边界
- Node 用于宿主与 stdio 适配；Python ≥3.10、PyYAML、固定版本 KC 是本地**可选**依赖项。标准 npm 包、上游 wheel 或本仓源码均不等同于「已含 Python 的完整公司 Windows 包」。
- 在实验仓单独准备上游 release v1.4.6（commit `a7b246202aee57cfbda1174646aff7ea5ee2b3ca`），默认位置 `.lab/deps/kc`。供测试的私有 venv 为 `.lab/py`；不修改系统 Python、PATH、现用插件目录。源码由本仓 `runtime/upstream-lock.json` 再逐一核对。授权时切勿将资料文件当成 Python 源码根。
- 如使用已获准的环境，设置 `PAIR_KC_PYTHON` 为它的 Python 绝对路径，`PAIR_KC_UPSTREAM` 为固定版本源码绝对路径；也可以只使用下面示例的私有环境。

macOS 示例（在实验仓中执行；仅从官方源准备依赖，不联系模型）：

```sh
mkdir -p .lab/deps
git clone --depth 1 --branch v1.4.6 https://github.com/GoogleCloudPlatform/knowledge-compiler.git .lab/deps/kc
git -C .lab/deps/kc rev-parse HEAD
python3 -m venv .lab/py
.lab/py/bin/python -m pip install --only-binary=:all: --no-deps PyYAML==6.0.3
node --test test/*.test.mjs
node scripts/demo.mjs
```

当前只读投影要求目录句柄相对读取。缺少此能力的平台（包括未验证的 Windows）明确拒绝数据读取；不能用装 Python 或改默认路径代替这项平台验收。

## 两个真实入口

1. **外部 Agent 的 MCP**：在该 Agent 自己的 stdio Connector 中注册 `node`，参数依次是本仓 `scripts/stdio.mjs` 绝对路径、明确授权的 OKF 库绝对路径、解释器绝对路径、固定版本 KC 绝对路径。此实验只用 `test/fixtures/demo` 合成数据。工具名及结果来自上游；没有写入、整盘遍历、远程 MCP 或模型调用。不要把项目 A 的 Connector 全局共享给所有项目。
2. **PAIR 0.3 Cordis 插件**：根模块提供 `provideKcOwner(ctx, owner)` 以便**受信宿主**在同一模块实例注入可见库目录和 `resolveScope(peer)` 的用户/项目/会话身份，再以普通 Cordis dual-face 包安装；不能从页面参数、自报 session、地址或 YAML 签发这个权限。未提供受信 Owner 直接拒绝；仅复制 npm 包不是完整安装。client 面注册一个「项目 Wiki」只读页；先选择当前任务的一项，再检索、点开文章或看离线图。没有展示 URI 的其他任务不能凭传入文件路径越权。项目切换或撤销后服务重新校验。此版本没有写入按钮；暂无真实身份对接时，不应接生产数据。
3. **Native 合同测试**（可选）：`PAIR_KC_NATIVE_UPSTREAM=/path/to/accepted/runtime/upstream node --test test/native-host.test.mjs` 从已有候选只读加载 Cordis/WebServer，监听临时回环端口，使用测试身份、合成 vault 与独立状态，结束时退出。不替换现用的侧栏、provider、安装包或配置。
4. **图预览**：图按需在授权内容上编译，浏览器在禁网、opaque-origin 的 iframe 中运行原版 WebGL。该图可内含授权笔记文本，所以默认不生成可转发的 HTML 文件，不在宿主以外的页面托管。原件、个人路径和共享模式不属于这次访问范围。

## 实现边界

- 只处理 `index.md` 和当前授权范围内的 `wiki/**/*.md`；没有 raw、隐藏项、外链目录和用户主目录。快照是每次请求的临时私有投影，进程结束删除，用于避免第三方 CLI 自动回落或扩大扫描范围；不是第二个持久知识库。大小上限是**本原型的防误用阈值**（384 篇、每页 512 KiB、合计 8 MiB），不是上游产品限制。正式大库的增量策略另验。
- 只允许上游五个本地只读工具，尚未接入人机审阅写回、扫描件 OCR、正式安装器、自动聊天导入及联网推理。用户获准笔记中自行撰写的字符串属于被授权的正文；系统不会替你鉴别正文中一切隐私。
- 独立 PAIR CLI/Pi 对话实际调用、真实登录项目/会话切换及 macOS/Windows 标准包发布，是不同于本地 CLI/ABI 测试的门槛。不要把实验原型称为 PAIR 已发布的功能。

### 初版 816ffb4 实际测试与限制（历史记录，不是现行准入结论）

2026-12-25，Mac ARM64，官方 KC v1.4.6；私有 venv Python 3.13.2 / PyYAML 6.0.3，现有 PAIR 已构建依赖 Cordis 4.2.1 / WebServer 0.3.0-rc.4。四组测试分别覆盖真实五工具查询、撤权和清理、插件客户端 slot 声明、真实 Cordis/WebServer + 测试身份的本机 HTTP 挂载/授权/读图/卸载。合成小例 2 节点、1 边，生成 HTML 260,512 字节；不是包体或内存大小。完整 PAIR Pi 从聊天自动选工具、生产身份解析、刚安装的 Windows 启动流程均未测。lint 仅覆盖已授权的 wiki 投影，不宣称验证原库全貌。

本地测试不会读取任何已知 PAIR 个人 profile；`PAIR_KC_NATIVE_UPSTREAM` 仅用于从操作人显式允许的已有安装依赖载入真实宿主代码，其身份提供者仍是专用测试 fixture。源演示包不随附 Python、私有 PAIR 代码或 Git 凭据。默认本机示例不执行外部发布。


### 独立审查后的变更

- 816ffb4 的独立代码审查未准入：原实现关闭/撤销与异步授权之间可能丢失状态，选中目录按路径识别不够，读取并发也没有从身份解析阶段开始计数。
- 现在关闭或断连会取消等待身份的请求；会话变更、用户的新选择和撤销均有次序校验，过期结果不返回。最多同时 4 个读取，从身份解析到临时目录清理都占名额。
- 选中时固定父目录、库根和 wiki 子目录的文件系统身份；实际读取通过已打开的目录句柄逐层定位，不跟随链接。请求开始、复制前后和交付前重查。移动、替换目录会使旧授权失效；用户明确重选才可继续。正常编辑原库里已有文档仍允许。这是读取范围约束，不是敌对文件系统上的一致快照。
- 数据层仍只允许 index.md + wiki/；MCP 工具描述明确不接受 raw。临时目录清理失败会有限次重试并报错；整机掉电、强制杀进程后的清理尚未验证。图 HTML 自身包含离线策略，原生页面另外限制 iframe；这并非生产账号浏览器验收。
- 真实企业认证/项目变化通知、已渲染面板的即时清屏、Windows 安全句柄等价实现及原生界面回归仍是交付门槛。目前没有通用安装包，不能接真实企业资料。

**Windows 后续准入（尚未实现）：** 先核查 PAIR 已审计的宿主文件服务是否已能在用户显式选择的目录句柄下读取，并返回真实稳定的文件标识；若可用，优先复用。否则只补最小的 Windows 句柄相对访问/最终路径与卷文件标识验证，经威胁建模再定，不为此盲目添加常驻服务、整套 Python 分发或新的大型二进制。用真实 Windows 原生进程、NTFS 本地盘下的合成 vault 验证选择、移动、撤销和并发；企业设备的 OneDrive/重解析点与安全策略另验。上述边界通过前，Windows 读取保持明确拒绝。
