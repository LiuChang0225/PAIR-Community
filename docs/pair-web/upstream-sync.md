# DSH 上游同步手册（评审稿）

更新是一次显式评审，不是跟随最新版自动换底座。每次以远端基线和当前源码锁为起点。历史 RC4 交付记录：PAIR `757e21c`、DSH `22a53e17`（0.3.0-rc.4，预发布）、Provider `d95c53e`；2026-12-22 `aad686c` / `382465d` 为历史同步记录，不再用该记录代表当前源代码。2026-12-27 独立 RC4+Pi1.12 候选 `a1a6cdcf` 与 RC1+旧 Pi 独立 Mac 候选 `6640c523` 已分别实测，尚未形成组合发布基线；以第4、5节和各自回执区分。原 alpha.1 锁与比较范围留在[Community release gates](release-engineering.md)。本稿不启动定时任务、不更新任何生产环境。

首轮实操见 [Community release gates](release-engineering.md)，候选结果不改变交付基线。

## 1. 有版本变化，先看差异

维护节奏：每周检查一次，重要安全、兼容或产品能力公告及时评估。只检查官方 [DSH Releases](https://github.com/deepseek-ai/deepseek-harness/releases) 与相关公告；仅把可能相关或紧急的变化提交评估，无变化不用拉取源码。由 PAIR 维护人提名**一个**候选，记录旧／新官方标签、完整 SHA、来源、切换理由与成熟度。再对这两个固定提交查发布说明、源文件差异及包依赖；发布说明没有涵盖的变化也按源码核对。未确定候选，不全量拉取历史或自动运行原版；分析使用源码和获准环境。GitHub Compare 列表可能截断：曾从 `741a7ae1` 对比 `9e7a0955` 看到 449 个新增提交，但仅返回 300 条文件记录。正式影响单以两份固定来源的完整 `git diff --name-status` 为准，或分段核对并记录范围、重叠和遗漏；不能因为比较页没列出某文件就判定它未变化。此例只是说明覆盖限制，不是候选选型。

## 2. 输出影响单，不直接覆盖

PAIR 自主维护产品接口，按[来源与维护登记](source-provenance.md)记录每个吸收来源及真实改动。小范围兼容补丁优先；审查人明确吸收、适配、暂缓或拒绝，不盲目同步所有提交。

先从 [启动脚本](../../scripts/pair-web.mjs)、[上游锁与构建](../../apps/pair-web/upstream.mjs)、[组合与补丁](../../apps/pair-web/composition.mjs) 找 **PAIR 实际使用链路**：Web profile → Cordis bundles → Agent Factory；UI 槽位与模型设置 → Provider；工具、会话、审批、权限、技能／MCP → 宿主；知识入口与 owner 绑定 → Pair-KB。按锁、直接依赖／传递依赖、源补丁和本地插件逐层对照。每项记录：

| 上游变更／证据 | 分类 | 是否触及 PAIR | 处理与依据 | 负责人／必要回归 |
| --- | --- | --- | --- | --- |
| 旧新文件位置、接口、依赖或公告 | 新增／修复／破坏性／安全（可多选） | 受影响的路径、平台和产品入口 | 忽略（当前不用）／吸收（直接复用）／适配（保留 PAIR 行为）／阻塞（风险或证据未清） | PAIR、Provider 或 Pair-KB 审查；注明能证明什么 |

安全变化单独判断受影响面和紧急性，必要时优先评审小范围修复，不用“不是 PAIR 直接依赖”作为唯一判断，也不借机换大版本。Provider 与 KB 各核自身契约，由 PAIR 负责人汇总同一候选的实际影响，不自动改其他仓库。

**例：真实接缝，假设变化。** 当前 `composition.mjs` 校验 DSH lock 和 UI 补丁前后文件，并把 `base` / `sdk-minimal` 的 Cordis 组合切到 `@pair/agent-factory`。如果候选改了被补丁触及的设置文件或工厂槽，旧校验失败代表需要审查，不是“把摘要改成新值”就能通过。比较上游是否已原生提供该行为；等价则撤掉重复补丁，否则重做最小适配，若不能确认唯一生效的引擎就阻塞。这不是任何新版本已发生变化的结论。

## 3. 候选分支实测，再固化版本

1. 从已验 PAIR 基线开独立候选工作树，分别提交上游输入、必要适配、验收或迁移说明；不动现用版本、用户资料与凭据。候选可生成自己的锁和摘要用来验证来源与输出，**只有验收后**才准进入交付分支成为基线锁。不得跳过校验或用旧构建补缺。
2. 差异先做针对性检查：Web profile/覆盖层生效；每个支持的配置实际只有一个预期工厂；挂载的 UI、Provider API 和 KB owner 接缝兼容。按 [优化规格](optimization-spec-v0.1.md) 从真实入口验会话恢复、模型、工具与审批机制、配置、平台 UI 及被触及的业务入口。未集成的 KB 路径标待验，不算通过。合成结果与已获准的真实模型结果分开记。
   聊天视觉为必验项，不靠截图记忆：[Community release gates](release-engineering.md)，对照已批准的提问色值和模型图标位置。
3. 在 Mac 与 Windows 上按[源码验收](source-validation.md)实际干净构建、启动、做受影响回归及正常退出；记录 PAIR/DSH/Provider（适用时加 KB）提交、平台、配置、预期与结果、缺失覆盖及适用限制。Mac 不能代验 Windows，缺发布所需证据不得放行。
4. 检查迁移与回退：保留前一来源组合、锁及用户资料兼容边界；在隔离数据上演练回退，有不兼容写入必须说明、制订备份和恢复方案，不能静默迁移。评审通过再更新基线标签／提交、锁、补丁摘要、文档和回执；仅在有明确授权时推送或替换现用服务。


### Source vendoring path for this repository candidate

Review a single official DSH candidate. Import its coherent Git tree and exact raw commit object into the PAIR candidate, preserving original object modes, licenses and package/workspace paths. Update `vendor/dsh-origin.json` and `apps/pair-web/upstream.mjs` together, and verify the committed `HEAD:vendor/dsh` tree against the official Git object. Ordinary preparation reconstructs the pinned shallow DSH checkout locally from those Git objects. After importing, apply only the reviewed PAIR patches to the generated build worktree; update patch before/after hashes only against verified bytes and actual behavioral changes. A source candidate is never an automatic product upgrade. Published release tags, old runtime source, personal data, private model access and policy approval remain independent.


The independent producer gate in `scripts/pair-runtime-prototype.mjs` also pins the accepted DSH tree/lock and platform Factory output digests. When reviewing an upstream upgrade, inspect those packaging admission checks explicitly and update them only from independent source and rebuilt-artifact evidence. Preserve the previous exact release tuple and test wrong-source rejection.

## 4. 统一产品冻结与双底座更新（2026-12-27）

先冻结 [Community release gates](release-engineering.md)。只完成 PR #169 的 UI、原生发送回执与既有产品集成，不预先更改包版本。最终目标 PAIR v0.4.0-rc.1，需分别对 Pi 1.8→1.12（同版 Schema）、Provider native 1.9→1.12（与独立 Provider 区分）和 DSH RC4→0.4.0-rc.1 形成完整独立 track；宿主候选先固定旧内核/Provider，内核候选先固定 RC4，再以同一基线实际回归后融合。每一 lane 保留输入、构建和候选 SHA，不用时间先后排序代替祖先关系。KC v1.4.6、共享文档处理和 Wiki 的 native scope/receipt 作为重点接缝。

## 5. 维护人与交付基线（RC1 实操更新）

**始终分开三种身份。** 记录 `已交付 release/tag/asset SHA`、`已通过某一平台验收的 PAIR 源码 candidate SHA/实际 build receipt`、`尚未采纳的官方上游 tag/commit/tree`。上游同一标签的新版本并不改变 PAIR 交付身份；源码的后续文档提交也不重新标记已生成的二进制制品。清楚注明来源 commit、平台、scope 和缺口。对三条独立工作目标另记实际祖先：旧内核固定的 Host upgrade、旧宿主固定的 Factory、旧宿主固定的原生 Provider；完成独立验收再融合并重新构建测试，不能拿不同候选的测试结果拼成最终 release。

| 接缝 | 默认负责人 | 必须验证 |
|---|---|---|
| 官方源码与构建入口（vendor/origin/lock、composition、launch、独立 artifact admission） | Integrator/发布负责人 | 官方固定 Git tree/原始 commit 对象；完整 strip-free modes/blobs；原锁 frozen install & native build；平台输出 manifest/SBOM；无绕过、无来源漂移 |
| Agent Host/Factory/Provider | Host owner + 独立 reviewer | 唯一 PAIR Factory，精确版本与物理依赖；成功/失败/取消/重试/恢复；工具权限、Session 生命周期；旧 schema 不假造；Provider auth/discovery/status/selected route与无隐形额外调用 |
| Native UI/Cordis | UI owner + 独立 reviewer | 所有 source-lock before/after SHA，model/team/receipt/input/插件/UI 自适应；用户可见的状态及失败反馈，read-only历史与真正执行不同 |
| KB Lite / 文档 | KB/Document owner | 原 KC 10 Skills/13 CLI/5 MCP+OKF 不阉割；实际当前 host tools / native scope/approval/receipt；一份已验证的共享文档 runtime、原文与引用。旧 sealed interpreter donor 不等于旧 JS 框架；不强制复制解析或仅文本化 |
| Windows/macOS 安装与更新 | Release owner + 各平台 reviewer | 实机普通双击/入口/冷启动、真实下载、身份/来源/安全策略，更新/修复/卸载保留数据、SharePoint 分发、workspace picker、Creator/MCP/Office。Mac 不代验 Windows，不伪造签名或去除系统来源标记 |

**一次同步的固定产物顺序。**

1. 在 SSD 固定独立 Git worktree，从被选定的完整 PAIR source SHA开始。先只读完整 release/upgrade-guide/diff；官方 `git diff --no-renames` 或两个完整 tree 的 `mode/path/blob` 比较复核所有变更，而不是 GitHub 截断列表。把原产品所有 source-lock 层行及唯一物理路径、包 derive pins、profile 顺序、所有 native addon 与共享 runtime 同时列出。
2. 正常官方 Git 验证并导入原始树；获取不稳定时可从同一个官方完整 commit archive 补缺少的原始 Git blobs，但**逐件**核 SHA/mode/path、整棵 tree 与 raw commit，所有不一致拒绝；不得使用替代镜像、改来源 SHA 或用未验证 zip 代替 Git。独立输入 commit 不能混产品改造。每个复用范围保留 MIT/其他授权条款、真实 derive/provenance 与原始代码维护关系。
3. 影响单行至少记录：官方 before/after path/mode/blob、实际 PAIR 普通入口/包/锁/profile owner、变化类型、依赖/ABI/授权/数据/分发影响、具体决定（吸收/适配/明确暂缓/拒绝/阻塞）、变更前后 source lock 与输出 pin、新/保留行为验收、平台、独审结论。真实删除功能（例如 RC1 淘汰特殊 Workflow 及 structured result API）若无法等价，**必须由用户明确决定**是否暂缓；不能 silent disable 后把新版本宣称功能全等。
4. 从同一锁在真实目标 OS 用官方/获准工具跑正常 frozen install，包含现有 supply-chain gate。缓存/网络问题保留首个失败原因；先正常 scoped retry/caching，绝不调低 integrity、trust、签名/依赖门禁。重基每层补丁后，逐文件用实际 Git source 内容验证 before+after（有串联层要验证顺序），对漂移负例验 fail-closed。build marker 必须绑定真实主代码 commit/上游 SHA/平台/Node；失败目录证据保留，与新 `--work` 分离。原始 official stock donor build 与实际 PAIR product build 分开记录，任何 stock 编译不能算产品通过。
5. 最小实际 native 验收：普通 source launcher cold/start/stop、系统工作区创建/显式项目、所有现有 provider model/API auth/no hidden refresh、用户任务/拒绝/取消/恢复、真实 Team/subagent、schedule、Creator、installed plugin lifecycle、KB scoped references/graph/citations/Ask＋reader/原文/样式、共同 doc runtime、两种深浅/窄宽、旧合法合成数据副本迁移。真实账号/付费模型/企业设备测试只有获准环境才运行。新可选能力先核实际字段/权限/远端出口/持久化；例如 RC1全文会话SQLite含 thinking 和 tool 参数，默认暂缓并核实际不创建额外副本，普通标题/工作区/ID筛选保留，Session日志上传始终关闭。
6. 独审从确切 Git commit/固定 manifest 实测，不看开发者声称，产出独立 review receipt。逐项区分 unit/source/compiled synthetic/native ordinary/browser/真实目标平台与企业设备。没有真实 Windows native证据不放行其包；没有最终 artifact 证明不发布。每个 receipt 记录证据 SHA/具体命令和已验、未验，不将无账户的合成 Provider 测试误当成真实企业 entitlement。源候选、独立有效回退基线、兼容数据和 Git provenance 保留；用户可选择仅显示最新 GitHub Release 制品，不等于删历史 Git 对象或破坏回退证据。

本轮真实失败、修复、来源和正在完成的门禁见 [Community release gates](release-engineering.md)，[旧 Workflow 范围决定](../../packages/host-integration/workflow-compat/ASSESSMENT.md) 和独立阶段 QA receipts。2026-12-27 用户明确选择跟随 0.4、暂缓特殊旧 Workflow 执行，保留只读历史而非恢复执行器；普通 Team、schedule、Creator 仍需真实验收。保留所有已有合规边界及最终 release 明确授权。

**RC1 数据格式单独门禁。** Workspace/Session/Schedule 持久化兼容性须分别验证，不能用 Session 已恢复推断 Schedule 也能回退。RC4 schedule v2 → RC1 v3：RC1 在写入时使用 v3，旧版不支持 v3；legacy `new_once` cwd 可能由实际 Workspace 解析为 workspaceId。实际合成任务验收必须保存 ID、timezone、RRULE/next、暂停、原预留 Session；选择一项已授权合成任务未来触发一次，核交付历史、目标同一 ID、用户提醒与确切完整新 turn。未选旧任务保持原状态且无重放。备份/回退应使用落盘一致、升级前未被 RC1 写入的完整匹配 schedule/workspace/session 副本；不得让旧二进制直接覆盖/迁移已经是 v3 的真实用户存储，不得无确认静默重放生产任务。实际本次原 v2 保持不变、v3 新副本一次投递、旧版在第三份 untouched v2 副本恢复，见阶段验收回执。

### RC1 × Pi 1.12 最终组合实例

本轮先在 RC4 单独验证 Pi1.12，再在 RC1 独立验证旧 Pi 的宿主 ABI，最后通过两个从冻结 RC1 source 基线出发的独立 Git merge 组合新 Factory 与 Provider。不能用旧 RC4 上的 Pi1.12 直接覆盖 RC1 的 request-finish/wake/approval/生命周期等合同。实际完整编译源、两条独立输入、普通入口及封包验收、可选 CUA 缺口、Windows HOLD 和体积证据见 [Community release gates](release-engineering.md)。保持 source/build/pack 三者实际 SHA 可互相核对；文档与仅测试预期修补不得悄悄把已验产物换成新 SHA。
