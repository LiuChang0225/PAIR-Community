# PAIR KB Lite — 完整 KC 产品基线与原生集成

状态：已批准开发目标，独立开发候选，尚未完成发布验收。

**Lite 是相对于 Pair-KB Standard / WeKnora 的复杂技术架构而言，不是 Knowledge Compiler 的功能缩水版。** PAIR 只做原生集成、功能增强、前端调优；以 Google KC v1.4.6（a7b246202aee57cfbda1174646aff7ea5ee2b3ca）完整实际能力为硬验收基线。原始 KC 源码及许可按原 byte/mode 记录于 native module vendor 内，禁止擅自裁能力或重写原引擎。原版未默认启用的团队、云、外部或 hook 功能继续可发现、明确 opt-in；本机获授权的合成验收与真实外部部署/公司授权分开。

本地开发源权威为本仓库 `plugins/kb-lite/`。历史 Lab 2740a4d4 是特定 Mac scoped 流程通过的捐赠源，不是 KC 全功能等价，保留旧版本/制品。当前原生 seed 2de107c9，基于正式 PAIR 625d4289。既有品牌、Creator、Office、Skills、MCP、Agent 核心、Standard 插件均不可因本模块而回归。

## 能力门

- P0a：未改原版的13 CLI入口、10 Skills、原始 vault格式、原图谱及MCP五工具/index resource真实原版基线。已形成独立 synthetic CLI 33/33 scoped 证明（不是 PAIR通过）；165 原版 regular files 与官方归档字节及模式一致。
- P0b：本机完整 ingest/query/correct/lint/初始化/整库互操作。原版 CLI / Skills 真执行；原件、版本、可追溯来源和人工审批为独立增强而非替代。真实用户选目录，原版目录仍是唯一正式事实内容；原版合法未贴 PAIR anchor 的笔记不伪造验证来源。所有原版实际支持输入/失败/缓存/参数/视觉，按实际工具能力展示；不以预先文本解析或人为无依据资源阈值阻止 Agent 正常使用获准原件。
- **同一物理库验收**：独立 pinned KC 创建小合成 vault；PAIR原生UI显式打开相同物理目录、浏览与回源、审阅纠错；正常关闭后原 KC CLI 直接对该目录核对更新note/index/log、旧raw SHA不变。复制库到另一目录，在全新profile打开验证来源不依赖绝对根。单独import/export不冒称同目录等价。
- P1：原版完整图谱工作台、Search Hub/Reader/Sample/export、权限范围内真实图谱；用户明确授权完整当前会话 distill、WikiSkill，原版本地 share/pull 特有脱敏diff/DLP、MCP resources及本地兼容；现有对话实时证据栏与Standard family三页保留。
- P2：原版可选网络/云/远端连接保留；原版官方本地 graph 的私有 ACE/远端桥缺失不冒称Lite删减，真实部署/外发/凭证另行确认。不能由于未部署而从产品能力清单删除。
- 最终发布：每项原能力及 PAIR 增强有独立审查、真实 native browser/原 CLI 或实际 SDK 验收。Mac 原生、Windows 原生、实际模型/公司设备、企业共享各列独立结果；未验不称已完成。自含分发总体量/冷启动/RSS含 Python及解析依赖，与host-only和Standard同条件，不能只比插件前端tgz。性能不以删除功能换取。

依赖/进程：单份 pinned KC 源码，共用 PAIR现有Agent/模型/Office/GUI; 无Vector DB、Neo4j、额外持续模型服务；运行环境和本机签名/政策需要真实资格验证。不默认安装系统 Python/依赖、不读取其他知识库/会话、无需远程服务登录；未资格验证的可选能力明确提示。

本文件是实施验收基线，未宣称全产品已满足。

## 2026-12-26 已实际验证的阶段（非最终发布）

| 门 | 冻结源码 | 实际范围 | 仍未覆盖 |
|---|---|---|---|
| 同一物理原版 vault | a0ce9acca56fefb6bd0d31d50edcac152c0d0ce1 | Mac 625d product shell，真实 Cordis、原版 KC、实际 Chromium 5/5；显式合成目录服务，不是 OS 选择窗。真实 review/approve 改原目录 note，原 raw hash 保持；停服0，原 KC CLI直接该目录 query 2.35 mm / lint exit0 / index、log；不同物理root和全新profile再打开并回源5/5。 | 公司Windows、实际OS目录选择、用户数据、通用外部写入并发。 |
| Workbench | a0ce9acc + test commit ca717c64 | 原版独立 serve/sidecar 2/2、scoped/offline renderer 3/3；真实 native Sample→导出授权库→同一下载 HTML 独立 Chromium 离线打开；同任务 correction 触发已挂载图自刷新；revoke清空图和导出确认4/4。 | 可选 remote ACE 不是当前公开原版可用实现；未配置外部服务。 |
| PAIR 原生已有能力 | a0ce9acc + bounded QA retry b504a1b4 | 真实 canonical 库中原件导入/实际 Pi 工具 list/read/submit/人审/回源 5项；@doc、跨插件实际 ToolsService、真实最终 citation/footer、原文预览不被新线索抢焦点、scope清空8项；已有显式单选段 native distill6项。均为合成资料和确定性本机模型，0云模型调用，不代表实际生成质量验收。 | 新完整版会话选择、完整原版 Agent Skill 编制/修订、扩展原件格式的实际 UI 与视觉。 |
| 本地完整原版交换基础 | b3ee1526 | 实际 upstream 本地 audit/sanitize/DLP、share/pull 干运行与私有 apply、选定已脱敏 trace analyzer、真实 WikiSkill eval 通过/失败及完整分页，12/12（含原 runner 回归）。 | 完整 native 用户选择、审阅、shared destination实际发布，WikiSkill 激活；远端另批准。 |
| 同目录扩展事务 | 06a87f9c | actual Mac core 27/27 + stale form 1/1；新增/删除/改笔记与目录、原版 lint repair/derived extract/raw folder登记、CAS与恢复。独审 changed-delta GO；原版 no-change 缓存/健康 audit 不能误报失败，后继处理。 | 整合 native UI 再验；外部 writer 必须独占；非多文件原子；未知 journal 不自动清理。 |

真实 QA 步骤与合成回执在同一开发树的 `plugins/kb-lite/.lab/`；下面仅记录不可变证据哈希（不随产品制品打包）：

- Gr9JmL 原生同目录 receipt `6221a347828bf41f43c348a1c1859a39f3867927db6d8a90987f7469963b9360`；停服原版 query `439e730ab1e8dea327b1cc93966167bccfa346769d1b7620cd59f47b939b6f95`、原版 lint `b66c7b578c8887e15a7bbe515c5d06fbd7bba2acd9a9a1888cc8a37dd3104eb1`。
- aWntoP 不同物理目录 fresh profile receipt `94f9fbafac764c235828e03b0b029efe4fd82f035fdf314fe739cf363320c894`；native workbench `c1f4fa1fe13bab4f9eb25ceb53f6082154ff68646b6bf65aefe92f16cf2c3bd7`。
- otj89u actual canonical Pi compile `fa0eb674e404455d432ff397a46f2cf22236f8d93e353fe0f76d8dc174d99e6f`；跨插件/citation `86b51290c5d839a6e1f5c5e50402c280c4419c859e0b2c5c17163a63b6971c2d`；单选段 distill `22226f97e0bcb47a7506d8b563d6718a5190575bf1eb3e1ee151464c960f4e27`。均正常停止。
- exact 38dcefb 全量开发回归：121测试，116 pass、3 环境失败（Python PATH非已资格env、旧SDK路径）、2 skip；a0ce9acc 使用实际现有PyYAML6.0.3/MCP1.29.0环境重跑原失败专项7/7。不是最终同一源码一次全量通过。

原版源文件未修改。实际 staged a0ce9acc native package 为 226 文件 / 7,967,708B（含 165 个 pinned 原版文件），仅是此阶段模块源码体积，不包含 Python。十个资格依赖的实际 metadata roster 唯一文件（不含 pyc）914个 / 39,807,303B；现有 Python 环境还需完整解释器/标准库/链接库，现有 1GiB 系统 framework 包含 676MiB 无关全局 site-packages 和 102MiB 标准库测试，不能把它全算作必要分发体积，也不能把模块源码就称作完整轻量包。继续在不删除功能前提下做实际可分发运行时与 host-only / Standard 对照；该阶段仅可使用明确批准的本机已安装 Python3.13.2，没有自动安装。

已知 PAIR 锚增强导出后的跨根/新profile互操作独立于原版 KC relative sources：x-pair-evidence 需可验证的可移植版本/原件/anchor ledger，不能将未知 refs 冒作已核验，仍需专项。

## 后续原生阶段实证（Mac / 本机合成资料；不等于正式发布）

| 原版能力或 PAIR 增强 | 冻结或实测依据 |
|---|---|
| 目录登记、原版 extract force / rebuild / CSV/XLSX maxRows、正常 no-op；purpose、原版 query / duplicate、local pull | 3d74 scoped GO；真实原版派生 Markdown 逐版差异可读、完整内容摘要和人审，原 formal raw 不自动被缓存替换；无变化不生成发布。原版默认表格截取不作为全部内容保证。 |
| 原件与原 raw | f169 scoped GO，原版 raw 列表、明确授权的原件/派生来源读取；仅有原版文字而无 PAIR 锚时明确原版来源/完整性，不伪造 PAIR docId、页码、锚或事实验证。 |
| 原版 local share / pull | fc9950cb9707 新输出；7cb1981d796b / ee2c309b 实际已有共享目录更新及撤销 6/6。真实原版脱敏审计和 DLP、完整变更、用户批准、同物理目标写入、并发 CAS 拒绝、显式取消与恢复。原件、.git、无关笔记不被替换。只在选定范围做本机共享；不是通用跨主机锁或多文件原子事务。 |
| 原版 `vault-lint --approve-human` | 91621c6；实际 native ee2c 单项1/1，原版实际人审 actor、完全相同当前源笔记 SHA/正文/原件，人审准备与正式批准为不同动作，不将普通发布自动标作人工验证。 |
| 原版本地工具和现有物理库文件登记 | 7fd00d08 / efe1d16 / df664aa / f7fa9c2；实际 native 5d089199 5/5：双文件每个确切原件 SHA 与独立待审；未审批同目录不变；自动事实发现、纠错、离线 topology / scale(10,12)、脱敏审计/修复、完整去重 manifest 的选定建议才实际修改，未选择项与原件保留。 |
| 本机个人 + 共享 KC 原版联合查询、图谱 | 15fe18d / 7ce2729 / 1ed6281；实际 native 5d089199 3/3：同名两库笔记精确不同 SHA 和来源、原版联合图谱，显式本任务保留授权后实际 Pi ToolsService 联合 query/read，显式撤销清除；没有 raw 或其他未授权内容。 |
| 原版会话沉淀 | 实际当前会话用户选定区间与完整可选历史（明确限定已授权会话），独立本机原生 fixture 手动选择回执→再次明确送当前模型→真实 Pi 私有候选→人审发布；不自动扫描任意会话；取消/失去授权不发布。 |
| 原版 WikiSkill | 原版真实分析器、评估器、接受与拒绝、完整报告与两版本；3833bb1 / 9b6bbc5 / 5d089199：实际 native 4/4，按明确选定已脱敏原版提案将小范围建议交给当前已选模型，真正 Pi 工具编制完整 pattern/index/log，原版 evaluator 更新既有持久化 impact ledger，独立人工批准实际写入。原版拒绝结果也可保留，不将诊断建议伪作已安装 Skill。 |
| 按原版评估更新实际已存在本机 Skill | 8eacd5f3 → c534cdac scoped independent GO（24/24，其中9个实际 RC4 activation 测试）：真正官方 filesystem provider、当前既有 sandbox-policy、实际原生 compare-and-swap 写入与 native catalog/Skill tool 加载，重启后确切版本备份、独立人审回退。完整 fsync 私有 journal 后排他发布、不覆盖既有 journal，空/坏记录阻断且不自动删除，不重放不明 mutation。c4eb06a / e2f96e7 已加入真实 native UI，另行记录浏览器资格。全局用户 Skill、受管/内置/市场 Skill 与外部 harness 不自动改动。 |

对应合成实际浏览器 JSON（开发树 `plugins/kb-lite/.lab/`，不随产品制品分发）：

- `native-full-shell-rO4mf4/browser-proof/native-kc-share-receipt.json` SHA256 `4beb545208d1f0d2e59a2facfdd0af6f76defda9012a2e81cac5fa4d3999e4ef`，`native-kc-human-stamp-receipt.json` SHA256 `8751d282dc9fcb7ee36f48898a9059ca4b40cde2c4a9d0f3e7d41621708f1af8`。
- `native-full-shell-VscEb5/browser-proof/native-kc-wikiskill-receipt.json` SHA256 `2764509700318b64a32844ab218e4337e3f769fe72d17d6a3f7cc10a02d92453`。
- `native-full-shell-ogSqRO/browser-proof/native-kc-federation-receipt.json` SHA256 `93e76d906710b0ffd4f13f578caa358f8ced485cd9e6196715974ee43af12e1b`。
- `native-full-shell-P8xcLl/browser-proof/native-kc-local-tools-receipt.json` SHA256 `4acccfefe05bc09dc53927cf710f25bbf18d8d9fb8b09f5178a86ce6ef139a78`。
- Skill activation journal 24/24 TAP 固定 SSD 独立合成验收树文件 `wikiskill-activation-journal-final-1798262258.tap` SHA256 `2d6e7720a54f91c44327fc9936f70f0975c7e6b2b9c1a6d170713183733fa7b7`；独立审核确认实际回执、损坏竞争记录拒绝和未修改 original Skill。

**完整原版 Skill 映射：** `knowledge-compiler`、`ingest`、`vault-query`、`vault-correct`、`vault-lint`、`vault-graph`、`vault-share`、`vault-pull`、`distill-session`、`wikiskill` 均保留原始内容；通过当前 Agent 的原生 Skill 注册/原版命令和已授权工具工作，不以10个自行编写的简化 prompt 替换。工作区原版 rules 也可在当前明确任务调用（6edf3c0）。原版 13 CLI、原版 MCP五读工具和 index resource 全源保留、独立 stock CLI/MCP 基线可调用。PAIR 对受限文档和当前授权的投影不能暴露其他库内容；原版路径/版本/源文件回查、原版 note/index/log 和人工候选是实际合成验收，不是另建 shadow wiki。原版导出 HTML 对应实际授权内容。

**明确剩余验证范围。** 原版可选 URL 获取、OKF registry 在线检查、Git clone/pull/push/PR（含正式 Git workflow）、外部 harness 安装/生命周期 hooks、真实模型评估、Cloud Run 多租户/双向 MCP Apps/可选编制 Worker 均保留上游源码和明确可发现入口，默认不启动，也不默认附加云依赖或联系外部服务。实际真实凭据、数据外发、hook 或部署另经用户许可，不能把源码保留视作这些外部功能已完成 PAIR 联测。公共版本未包含私有 ACE 连接器，不臆造。原生本机恢复在可信独占运行证明缺失时只提供阻断诊断，不重放外部 Skill 修改。此前较大 read/no-op 结果超出内联限制的欠项，后续完整分页补齐及实证见下方；未知 PAIR 增强锚仍按不可验证原版来源展示。Windows、企业受管机、真实模型判断质量与最终合规签名不属于目前 Mac 合成本机通过范围。

## 运行交付对照（历史真实候选，非最终本轮制品）

- Standalone 154b4c7e/correct CLI 声明：具备原生安装位唯一插件解析，实际 bundled PDF/XLSX 首次使用（模块物理位于 portable Python），普通更新/启动/Stop及真实 Creator install/invoke/update/remove/cold-reopen。旧 9ac 候选受上层 npm 路径污染，不作为自含运行成功证据。
- 同条件实际私有归档 ee2c309b：保留 Mac 文件元数据、同 gzip-1，原 625d 333,909,637B；集成 370,980,662B；下载增量 37,071,025B（35.35MiB），逻辑解包增量 91,230,180B（87.00MiB），实际分配增量 96,698,368B。比较**全产品**，包括完整自含 Python/KC/parser 和 Lite 插件，不是只比源码包；原文、模型数据均不包含。另有历史 Standard 增量约1.64GB 的测量，非同一候选平台全部功能等价。
- 旧 ee2c idle RSS 高位确实约899MiB。独立 full-verifier 实验 bc75736f28cf12cec7e8b1ac088bccccf2012426，实际父进程短生命周期子进程完成同一原版全量校验，无跳过、同已验证 Node / manifest / 完整路径检查、nonce + pin + exit0 收据；实际同条件 ABBA 6/7/8/15/30秒稳定进程树897.86→447.39MiB（−50.17%），Host 367.78→366.74MiB（约不变），ready14.02→14.48秒。实际中途取消、普通 bundled PDF/XLSX、Creator 和正常 Stop 均通过；已独立审核和明确同意，原样进入本地 ce1a886427573464d22ccbc1e45d98ef73510d30（Windows未改变）。最终 exact 源码及重新构建制品需要再次全量测试与同条件测量。无真实企业签名/授权或发布承诺。

### 可选外部功能资格表（源码保留不等于已集成）

以下均保留 pinned KC 原版入口/实现；原版独立工具使用者可以按原版文档和其获准环境安装可选依赖、配置凭据。PAIR 默认自含本机运行包不自动加载云依赖、不启动远端服务或发送资料。现有 PAIR typed runner 对尚未经批准的外部动作显式返回 pending/未资格验证，并非已具备一键运行路线。

| 原版可选能力 | 本版具体入口、当前资格和下一步 |
|---|---|
| URL 作为原件导入 | **C：实际原版 `vault-extract <URL>` 源码、Skill 与能力清单保留；未集成 native 网络采集 route。** 当前 typed runner 显式欠单独来源/网络批准；正式适配需用户确认具体 URL 与目的、原件保存/来源校验后再做原版 native workflow。 |
| OKF registry 在线验证 | **C：原版 `vault-lint --check-okf-upstream` 保留；未集成 native 在线调用。** 当前本机 lint 已可用、在线参数显式 pending；真实 registry 网络授权与原版回执联测待做。 |
| Git-backed shared repo / 远端同步 / PR | **B：本机显式选目录后的原版 share/pull、脱敏、DLP、差异、审批和写回已实现并实际验证；C：真实 Git repository 初始化/clone/pull/push、远端 PR 路径没有 native PAIR 自动托管 route。** 原版 Git CLI/Provider/交互原样保留；本机原生版本采用 `--no-git` / `--no-auto-clone` / `--no-git-pull`，不偷偷改用户现有 .git。欲联通 Git-backed remote 需要明确目标仓库/身份/写入批准和真实冲突/PR 验收。 |
| Cloud Run 多租户、MCP Apps 双向资源和可选 async compile worker | **C：`deploy/cloudrun-mcp` 原版服务器/worker/Terraform/UI协议和文档保留；native PAIR 未集成/deploy 真实 Cloud 服务连接器。** 本机原版 stdio MCP 五读工具/index resource、原版 graph 与 PAIR 原生 evidence 事件可用，不与远端 MCP Apps 完全等同。需明确远端环境、租户/权限、选定材料/处理目的、可选依赖与实际部署/连接授权。 |
| Live LLM evaluation | **C：原版 `vault-eval --llm-eval` 保留、native runner 对实际外部模型显式 pending；B：本机原版 offline topology/scale/选定规则 suite 可运行。** 待对接用户获准 PAIR provider、明确资料/费用和评估提示的授权后进行真实模型验收。确定性本机 fixture 不是模型效果评估。 |
| Original opt-in harness install / lifecycle hooks | **A：原版 CLI `kc-install-plugin` / `vault-hooks` 真实独立合成隔离配置可以调用；native runner 可构建明确隔离 staging/status，实际真实外部 profile 安装和 hooks enable/disable 未获资格（C）。** PAIR 已有原生任务内原版 Skill 注册、Creator 及明确现有本机 Skill 更新，与自动修改其他工具 profile 无关。待明确外部 harness/实际目录、原有权限和 hook 执行影响并另行批准。 |
| 公开原版 remote graph tier/private ACE | **C：公开原版 hook 源码与提示保留，私有 ACE connector 本身未随公开 a7b2462 提供，不冒充缺失私有实现；未集成实际远端 graph 输入。** 本机授权的确切两库联合图谱及原版工作台已实际验证。 |

A = 原版独立/明确隔离 CLI 可运行；B = 已实现 native 本机路线（若涉及外部运行仍需单独核验）；C = 本版保留原源码和明确待资格入口，但尚未接入实际外部 native route。以上不应被“完整本机基线”措辞掩盖。

补充本机可携带运行时资格：portable closure 实际 2,305 文件 / 91,036,438 B，2,075 安全属性原样（含 quarantine），119 ARM64 Mach-O 依赖闭合于包或系统；manifest SHA256 `3a43d3218b1f87638293cb91011bfc081e2fe592732f5a4198e58ae0635f58ae`。独立原始 PSF Python3.13.2 本机安装来源对比确认 ncurses5.9.20120616 等官方捐赠二进制 ARM64 UUID 及所有 file-backed Mach-O sections 与原文件一致、相关原签名 strict 校验，通过的是来源一致性，**不是重新定位后官方签名或任何企业审批**。具体十依赖/保留 NOTICE 与许可哈希 roster `73ff12b2d24404f858b737f83ce7934af3bbfa0cf927f53828b7be26d44278f2`。真实发布仍有独立许可门：完整 ncurses exact COPYRIGHT、CPython XZ5.2.3 notices、Pillow zlib-ng2.3.3 exact notice、lxml6.2.1 的实际静态 LGPL2.1 libiconv（真实符号可核验）对应源码/重链接等义务审核、其他随二进制的精确第三方 notices 与企业准入。无签名绕过、无安全标记移除，当前只作获准本机技术资格，不分发正式版。

原版 WikiSkill 实际 native UI 最终成功路径：精确 c534cdac 源 staging，QA commit 25671602，`native-full-shell-g9XaeL/browser-proof/native-kc-wikiskill-activation-receipt.json` SHA256 `4dc4ff3669ac022a2274de347441e39f6e636fec29e2acad15b3d61d551e7d71`。完成真正当前工作区 Skill 工具读基准、原版评估 ACCEPTED 后读完整两版、人审实际修改已授权工作区文件、真实 native Skill 工具读取候选、关窗重开持久历史、读完整两版、人审实际 rollback、原生 Skill 工具恢复基准。安装前后 SHA 定量可证，KB 快照不变化，0外部请求/页面错误；独立审核确认真实文件/process fixture、正式审批记录和实际 native tool body，未发生实际用户 Skill 更新。独立后端资格覆盖新 Cordis host reload；此浏览器流程属于同一宿主关窗重开历史，不冒称真实进程 restart。

### 原版大结果补齐（此前明确欠项已实现）

f28798b151f4573c53d943354ccdaa64293c6366 原版完整结果 scope 审阅：真实 stock lint 4,182,667B / 10,000 条 broken links，原版 stock repair true no-op 同样完整分页，无 draft/正式 generation 或内容变化；真实原版 pull 无变化仍可获得完整计划和执行页，不假造待审发布。原版 output bytes 通过已授权本机临时收据分页；规范化私有运行路径记录原始与呈现 SHA/长度，分页无其他截取。真实 TTL/作用域改变/错 SHA/释放/Unicode 批次边界覆盖；旧已变更 draft 的完整交换审阅不被替换。独立 reviewer 核对实际原版和 UI 证据；具体边界见 `plugins/kb-lite/docs/interfaces/kc-read-results.md`。

实际 native 625d + f287 exact package staging 244 文件/8,504,101B (165 pinned原版)：`native-full-shell-lpFWkH/browser-proof/native-kc-output-receipt.json` SHA256 `ab0d41161993c6186e68600a232664440f88706e0a311edcfa721ace779cca24`；真实 stock lint 原始 3,891,613B、原样除明确私有路径规范化后 3,891,412B，实际浏览器逐 64KiB 共60 stdout 页（另 stderr），完整呈现 SHA256 `82c930343bcee72666d1eed92414e580533bba44de72ca6813d5e06993034f85`，原始 SHA256 `9d65d31f296d4a5a8b278317b467e00d41a71b84c8de57f3d82693ce39defdc2`；实际 Pi 原版 read / scoped output page，用户关闭后原收据实际拒绝读取，无 formal draft/快照、原件变化、外网或 page errors，正常停止且临时结果存储清空。后续对原文授权切换的同步清视图与回传前旧授权生命周期再次核对，同权限机制、不重新发送旧内容。

PAIR 扩展格式的来源锚迁移与原版相对来源互操作是不同验收门。现有 export 输出的是原版 canonical 目录；普通原版 KC 不需要 PAIR 私有 ledger，独立原版 CLI/relocated raw 已实际通过。原件和 PAIR 扩展元数据保留；新 profile 没有对应 doc-version-anchor ledger 时，无法核验的扩展证据不会显示为已验证；现有实现可能阻止含未知扩展锚的导入审批。完整可携带 PAIR 增强轨迹需明确对原件/版本/锚 sidecar 的用户授权和 hash-bound 可移植格式、重新核验与独立测试，不能直接信任旧机器绝对路径或删除原版来源。本项是 PAIR 增强后续兼容工作，而非原版 KC 缺能力。
