# 原版 KC 工作台 + PAIR 授权适配

基线：未改动 `vendor/knowledge-compiler` 的原版 v1.4.6，commit `a7b246202aee57cfbda1174646aff7ea5ee2b3ca`。保留原 KC 的 `vault_graph.py`、`mcp_stdio.py`、`vault_query.py` 工作机制；PAIR 提供已有产品视觉、原件选择授权、任务和快照隔离、可信来源及人工发布审阅。Lite 只意味着相对复杂向量/图数据库架构轻，**不表示省略 KC 的功能**。

## 原版图谱工作台

- KC `scripts/vault_graph.py` 的 2D/3D、过滤、1/2 跳、局部图、节点大小/物理/LOD、Reader/GFM/Mermaid、节点和反链控件仍由原实现负责。原 `Search Hub` 按 `getNodeHubIndex`/`scoreNodeMatch` (`vault_graph.py:7293–7350`) 在本机内存进行标题/正文关键词评分，不应把它叫作严格 BM25。经过授权的 `kc_query_vault` 才是真正调用 `vault_query.py` 的 Okapi BM25。
- 原样本切换按钮及 onboarding 控件不再由 PAIR CSS 强制隐藏。原图谱调用 `/api/graph?source=sample&slim=1` / `source=vault&slim=1`；适配在原版脚本执行前提供两个精确的本地数据响应。样本来自固定的 32 个原版 starter-vault Markdown 文件，各 Git blob 在 `runtime/upstream-lock.json` 中锁定。采用原 `build_vault_graph`，保留真实样本图、Reader 与正文；返回个人库时使用不可变的当前授权图数据副本。不存在自制样本、第二套图形渲染器、服务或依赖。项目侧 `connect-src 'none'` 与 opaque iframe sandbox 均保留，无外部请求。可选样本未安装时尊重上游条件显示。
- 发布/导出的 HTML 是**当前授权选择**的完整已发布 Wiki 视图（若另行授权展示 raw，则含该范围 raw）；可切换原版公开样本。它并非根据 iframe 当前切到 sample 就改成样本-only 导出。原件数据的当前快照/权限由父宿主核验；下载必须用户明确点击，并在含私有正文时说明。导出为普通本机 HTML，嵌入的原 KC renderer 可离线运行、无需启动第二个本地服务器。用户需自行决定是否分享；不得自动发送或上传。
- 原版公开 Python `vault_graph.py:76–97` 的 `HAS_1P_FED_BRIDGE=False`；原远端 Remote Tier/ACE 控件自身在缺少该能力时隐藏，原 promotion stub 是 local bundle export mode。适配去除硬编码 CSS 隐藏，不擅自制造 remote 能力、连接权限或真实请求。公开原 CLI/local `--serve`、`--export`、`--sidecar` 保留在官方源码，由授权工作流使用；可选远端部署另需许可和对端验收。

## 原版 scoped MCP 读接口

`LocalStdioMcpServer`（`scripts/mcp_stdio.py:150–277,441–505`）返回原五个读工具，另原版 `resources/list`/`resources/read` 与 `initialize.capabilities.resources`。唯一资源 URI `okf://vault/index.md`，MIME `text/markdown`。它来自与查询同一个当前授权的临时投影。全库许可的 `index.md`, `purpose.md`, `log.md`, `README.md` 从已核准库读取；受限文档任务仅合成授予内容的目录，不透传全库 index 或其他 root metadata。Host MCP 查询及图谱不会自动带 raw。

- `host/bridge.mjs` 授权 catalog 可由**可信宿主**设置 `allowRaw:true`、`allowedRawNotes:["raw/<exact-doc-version>.md", ...]`。二者均为用户授权状态派生的明确清单，不能把浏览器参数当权限。请求 `kc_list_notes`/`kc_query_vault` 的 `{include_raw:true}`、直接读事件指定的 `raw/...md`、或显示图谱 `{includeRaw:true}`，才能在已授权投影中复制这一组 raw Markdown（未提供授权时拒绝，未显式要求时不复制）。原 KC raw 查询语义交原工具处理，不将 raw 当已确认事实或自动成为本答复附件。读取以固定 root/相对目录句柄、不跟随链接的完整读取和对照验证，结束即清除私有临时文件。仅存在于 raw 目录、但未经授权的其他文件不会投影。此层 raw 不代表准许直接文件系统、任意 binary 或云访问；原件与媒体已有明确源版本授权链。
- `host/external-mcp.mjs` 保留旧外部读/私有 build 邀请语义，明确原 read-only invite 不额外授予 raw 正文；`include_raw:false` 允许显式传入，true 拒绝；原 `top_k`/`index.md` 读恢复。唯一原 index resource 执行同一 external grant、当前 scope/epoch、selection、snapshot 校验前后，资源请求通过实际 native peer 的 `service.request`（绑定实际当前 turn），不会接收可伪造的 root/权限，也不绕过 revoke/expiry。原五工具及 PAIR 已批准的附加工具并存；任何外部发布不可自行授权。
- 现有 IPC/资源防护仍有边界（如 384 note、512 KiB/每个投影 Markdown、8 MiB 总投影、160 KiB envelope、12 MiB response）；原版 MCP 单页读合同为 1 MiB、query/graph top_k 上限25。该处限制是既存宿主传输实现，不是 KC 原版能力；大库完整性尚需分页/原版工作流或受控流式实现验证。失败要明确，不应默默省略。原版 13 CLI 的专用授权 staging 执行方式由 `runtime/kc-original-*` 集成，不被这些只读 UI 投影限定。

## 接入与验收界线

父宿主负责 native PAIR 入口、HTML 下载及真实任务授权到 `allowRaw/allowedRawNotes` 映射，`graph(peer,{includeRaw})` 接口仅接收运作意图。原版和 PAIR 保留其他插件使用知识库的右侧受信读/引用回执机制，不从模型文字猜测。当前工作台专项真实 KC+系统 Chrome 的 loopback 测试使用合成数据、与 native 一致的 `sandbox="allow-scripts"`；不是完整 e49 宿主验收。`test/kc-workbench-parity.test.mjs` 检查真实 scope 投影、原 resource、raw opt-in、Search Hub、Sample 切换与原 Reader。`test/external-sdk-pipes.test.mjs` 使用实际官方 Python MCP SDK ClientSession + Host 私有 stdio；`test/native-external-authority.test.mjs` 使用实际 native membership/授权和真实 KC。正式原生 UI 入口须由整合构建复验。

### P1 补充运行验证（Mac，合成资料）

- `test/kc-workbench-live.test.mjs`：原封不动的 KC CLI `--serve` 与 `--sidecar` 两种模式，在独立私有本机临时目录/回环服务上实际启动；**2/2**。各自原 token gate 拒绝未授权请求；经授权获取真实 slim graph 与 lazy Markdown、原 Sample Vault；在同一服务仍运行时修改合成 Markdown，真实 stat fingerprint 使图和 note API 返回新内容；原 `hasRemoteTier:false`。未连接真实 Antigravity UI、远端/ACE 或外部网络，不能把 local sidecar HTTP 合同等同实际第三方宿主授权。
- `test/kc-workbench-parity.test.mjs`：**3/3**；原资源/授权 raw、实际 Chrome opaque iframe 工作台以及**相同受限图 HTML 作为独立 `file://` 文件**真实 Chrome 重新打开，原搜索/Reader/Mermaid/Sample 往返，均无外部请求/页面错误。图导出模式可运行并未新增依赖。一个旧测试只验证 HTML 内容，独立 HTML 打开补齐可用性证明。
- `test/native-kc-workbench-browser-qa.mjs`：为真实原生 PAIR 额外补充验收脚本，仅允许独立且已合成校验的 physical KC fixture Job；覆盖真实用户确认下载后的独立文件、图谱页面打开时新待审纠错经人确认后的自动刷新、同任务另一授权入口撤销时原图和未确认导出窗口关闭。只有跑出该脚本的真实结果才宣称 native live 更新/关闭通过；不能以原 CLI live 或静态 HTML 代替。

**实际原生最终补充：4/4 通过。** 2026-12-26，官方 PAIR 本地隔离工作树宿主 `a0ce9acca56fefb6bd0d31d50edcac152c0d0ce1`，测试使用上一轮审阅已接受的独立合成 KC 物理库复制件，遵循实际 native session bind；没有访问用户资料或真实模型。脚本的完整非敏感运行回执 `test/receipts/kc-native-workbench-a0ce9ac.json`，SHA-256 `c1f4fa1fe13bab4f9eb25ceb53f6082154ff68646b6bf65aefe92f16cf2c3bd7`。

1. 实际原生界面查看原版公开 Sample 时，明确确认导出当前授权库，不把样例误当导出对象。
2. 实际导出字节 SHA-256 `d7391e598c77194124fe48e77b0d4e7f097823e750ee722f3da57e196761d9ac`，独立 Chrome 文件读取；原 Search Hub、Reader、Sample 返回功能通过，无外部请求。
3. 图谱保持打开，通过真实原版纠错 workflow 制作私有候选并人工批准合成事实 `2.35 mm` → `2.40 mm`；实测新快照与第二次 `/graph` 200 自动出现，无手动点击图页，原始 raw SHA-256 保持 `42f787a09f26e559227718c1a39468c0789d04e9d6f80cff184f36149a30223a`。此前仅从源码推测的自动刷新风险在本次真实正常使用路径未复现，不据此改产品代码。
4. 打开导出确认窗后，通过同一真实任务授权的另一入口明确关闭库，`/revoke` 200，图谱 iframe 和未确认导出窗口均关闭。已经导出的独立文件属于用户保存的资料，不声称可撤回。

全程实际 Chrome 页面错误 0、外部请求 0。初始未绑定 session 的 `/scope` 403 为预期权限门禁，之后实际 bind、图谱、审批、撤销均 200。此证明覆盖实际 Mac 宿主原生界面与原版 KC，不是 Windows、真实云模型或可选联邦/远端 ACE 的验收。

### PAIR 图谱工作台的外观和边界

- 图谱打开后，主工具栏用于查节点、搜索工作台、2D/3D、筛选和阅读；画布内是一跳/两跳、全图/局部、适应画布及操作提示。工具栏可随窗口换行。图例、节点与阅读器徽标用同一套显示色；类别、关系类型、权重、正文和原始坐标计算仍属于 KC。
- 本库快照的节点/边数，与画布上当前可见的（可能是筛过的或只读样例的）节点/边数分开显示。节点数不是已导入文件或已发布工程知识的件数。即使正在看只读样例，导出前仍须确认，导出对象仍是有权读取的当前知识库。
- 只在 PAIR 适配器生成的原版离线工作台中使用本地样式。没有增加依赖、网络字体、图渲染服务或新的授权。应用内只接受既有宿主发出的明/暗枚举；独立 HTML 仍可自行切换。升级 KC 时，固定模板的不匹配会被拒绝，不能静默丢失交互。
- 回归入口：`test/kc-workbench-parity.test.mjs` 保留原始 Wiki 链接、正文/表格/Mermaid、筛选、只读样例、独立导出。另有 `test/native-graph-family-browser-qa.mjs`，须使用 `native-qa-launch` 的隔离 Mac profile 和明确命名的合成库：走 PAIR 侧栏，跨明暗主题切换、窄视口、滚轮缩放/复位、样例/搜索/笔记、下载并重新打开图谱。运行回执只针对本机合成库和 KC 公开样例；不代表 Windows、用户资料或真实 ACE/云端验收。
