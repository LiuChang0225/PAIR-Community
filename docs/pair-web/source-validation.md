# PAIR Web 源码验收：如何判断

**只核对“同一个源码提交能启动原生 PAIR”，不把单元测试、macOS 编译、旧安装、自动截图或模拟模型结果当作 Windows／云模型实测。**

1. 在新本地工作目录执行 `git rev-parse HEAD`、`node scripts/pair-web.mjs doctor`、`prepare`。工具应报告固定 DSH 源码、原生宿主编译、PAIR 的 Pi 工厂摘要/模型模块/三套 Cordis 插件。锁文件复制或静态语法检查不是启动证据。
2. 同一提交/目录执行 `start`，打开它本次打印的**带登录凭据的本机根链接**。不要在验收记录中复制完整 URL。裸 HTTP 请求可能返回 401 的登录页，这既不是 PAIR 已验收，也不能证明服务故障。
3. 用全新 profile 核对：页面标题是 PAIR；点击侧栏**研发技能**，见 32 项；点击**连接器**，见“自定义连接器”、可配置模板；点击**会议记录**，空库出现录音空态及新建入口。三页来自实际 Cordis 宿主。直接点击左下角设置（无需账号菜单；Enter 同样打开）→ 模型，确认默认有 GitHub Copilot、Azure OpenAI、Qwen AI，添加列表能选 OpenCode Go；远程连接、意见反馈、已退出账号的登录入口及 Session Log 上传设置不应显示。通用设置不应出现官方模型 API 的 Session Log 上传开关。另外区分首次启动默认工作区与手动「添加工作区」：点击添加、确认原生目录选择器出现，选一个本机已存在的空白测试目录并确认成功登记；失败记录实际提交和脱敏的第一条错误（选择器失败与注册失败分开），不拷贝登录链接或本机私有路径。浏览器没有脚本异常。回到终端 Ctrl+C 后，验证本次临时端口不再监听，不关别的 PAIR。
4. Windows 需要在合规的本机 Windows 环境实际完成同样两条命令和上述侧栏操作，记录体系结构、Node 版本、提交号。Mac 上检查 Windows 路径、平台选择、工厂摘要或 `argv` 的测试，不能代替这一步。
5. 默认不调用外部模型、不修改个人配置/知识库、不处理真实文档。需验收真实供应商聊天、Office、会议录音转写等时，另用已授权账号与明确的案例。

**可选 Mac 浏览器冒烟**：在一份**从未启动过**的新构建目录上，可用 `node apps/pair-web/smoke-ui.mjs <该构建目录> <全新的证据输出目录>`。需要与锁文件对应的 Playwright Chromium headless shell（或既有测试 Chromium 的绝对路径 `PAIR_TEST_CHROMIUM`），不接管任何用户浏览器。工具调用普通 `start`，使用隔离环境，把无令牌的页面截图和摘要留在指定目录。正常开发使用不依赖 Playwright 浏览器。


Use a fresh native receipt for the exact Community commit and mark untested capabilities explicitly. Historical local QA is not a public release.
