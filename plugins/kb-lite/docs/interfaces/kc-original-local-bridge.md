# PAIR 只做桥接：原版 KC 的本地执行合同

**基线：** Google Knowledge Compiler v1.4.6，`a7b246202aee57cfbda1174646aff7ea5ee2b3ca`，原始归档 SHA-256 `0fb4616e5e1ce4d16703c602f45cb6be88a96b871d61eeae966f939cb77edcc5`。插件内 `vendor/knowledge-compiler/` 的 165 个原版文件共 6,918,963 B，其路径、字节数、原模式与 SHA-256 逐项列在 `runtime/kc-original-source-lock.json`。原项目代码、10 个 Skill 的原文、13 个控制台入口、五个只读 MCP 工具与 index 资源均未重写。运行时不需要通过网络更新这些文件。本适配没有增加 Python 或 Node 三方依赖。

## 职责

1. 宿主确认人、任务、选库、精确来源版本和本次权限。事务层按许可**物化独占的私有工作副本**。禁止把实际用户 HOME、任意浏览器输入的路径或正式库直接传入本桥。部分文档授权只能进入实际投影，不能靠隐藏搜索结果来限制整库。
2. `inspectOriginalKc({kcRoot?,signal?})` 校验完整来源树、从原版 `pyproject.toml` 发现 CLI、从原版 Skills 发现 10 个文件。`readOriginalSkill({skill,kcRoot?,signal?})` 返回该 Skill 的逐字原文和 SHA，供原生 Skill 系统使用，而非重新提示 Agent 做近似工作。这两项不要在不可见面板的后台轮询。
3. `runOriginalKc({pythonPath,stageRoot,command,options,grant?,sharedStageRoot?,signal?,inlineBudgetBytes?})` 调用明确的原版 `main`，不走 shell，不接收自定义 `argv`、脚本、环境或网络地址。默认使用内置固定来源，开发可提供完全匹配同一来源锁的 `kcRoot`。`stageRoot` 与可选的独立 `sharedStageRoot` 均为宿主路径，不是客户端字段。
4. 原版写入仅影响工作副本；**本模块不能批准或发布正式库**。宿主重新校验授权、来源和版本后给用户看完整差异，由事务层提交。读操作也必须在返回结果和发给模型之前重新确认当前授权。跨插件右栏的「已读／已引用」沿用可信原生工具/最终回答收据，不从 CLI stdout 或模型文字推断。
5. 原版进程使用专用临时 HOME、XDG、无继承凭证、隔离 import/字节码路径。只运行已校验的原版源，不执行工作副本内程序。Python 审计钩子额外限制此本地模式的网络、子进程和文件读写。这是已知上游代码的纵深保护，不是运行任意不可信 Python 的操作系统沙箱。可写副本不允许链接原件；原件、正式 Wiki 与其他任务不受试运行改变。

## 可信调用（不是公共 API）

`grant` 由真实宿主身份和授权构造，不采纳网页或模型自报的值。以下各项为原版选项转换，不另造检索、纠错、迁移、图谱、脱敏或抽取算法。

| command | 关键 options | 限定 / 结果 |
| --- | --- | --- |
| 任一原版 CLI | `{help:true}` | 直接执行原版 `--help`；不是功能验收的替代品。 |
| `vault-init` | `{force?}` | 只在可写副本生成 OKF 文件与目录，包含 `purpose.md`、`index.md`、`log.md` 等。 |
| `vault-extract` | `{ref:'raw'\|'all'\|relativeSource,force?,maxRows?,rebuildCache?}` | 需 `raw+writeStage`；原版 CLI 扫目录时扫描**当前库 raw/**，而不是任意传入的外部目录。导入选择的目录要先经授权复制。原 CSV 默认 150 数据行；XLSX 默认 50 数据行、100 列。`--max-rows` 可调，改参数时使用原版 `--force`。单独的本地 HTML/MHTML 不在该版 CLI 分派中；.xls 转给 OOXML 读取器，不承诺旧二进制 Excel。可记录失败并保留原件，不假冒 OCR。 |
| `vault-query` | `{query,limit?,includeRaw?,expandHops?:0\|1,checkDuplicate?,federated?}` | 默认 Wiki；raw 需 `raw` 许可，保留上游权重与不受信片段。可查重复、扩展一跳；federated 需独立共享投影及 `shared` 授权。综合回写属于原 `vault-query` Skill 与人审流程，不等同于此只读命令。 |
| `vault-correct` | `{fact,stale,target,replacement?,mode:'plan'\|'apply',auto?}` | plan 无写。apply 只在可写副本运行上游 CAS；结果保留 authoritative、restatement、historical 分类及原始 diff。请勿把 diff 的本地原始路径当公共附件。 |
| `vault-lint` | `{fix?,migrateSources?,migrateV03?,portableLinks?,strict?,strictDrift?,mentions?,dedupManifest?,applyManifest?,approveHuman?}` | 非零原退出码可能是 lint 发现，不是启动失败。会写文件或生成 manifest 的动作需 `writeStage`。approveHuman 额外需要受信 `humanApproval` 和 `actor='human:…'`。在线对照 OKF registry 另行明确授权。 |
| `vault-graph` | `{mode:'summary'\|'json'\|'export',target?:'name.html'}` | 上游禁止把导出文件写入库；适配遵守它，在临时输出区返回自包含 HTML artifact（不改库）。原 live/sidecar 与搜索/样本/ACE 行为由单独的作用域工作台接入，不因文件里存在按钮就视为已联测。 |
| `mcp` | `{method,params}` | 直接原 stdio server 处理一条 JSON-RPC，包括 `tools/list`、五个工具、`resources/list`、`resources/read` 的 `okf://vault/index.md`。列 raw、搜 raw、直接按路径读 raw 都需 `raw` 权限。其原 `kc_read_note` 上限 1 MiB 不变。此短进程是受控宿主调用，不是公开远端 session。 |
| `vault-sync-patterns` | `{operation:'audit'\|'sanitize'\|'init-repo'\|'share'\|'pull',file?,output?,allClean?,mode:'plan'\|'apply',overwrite?}` | audit 与 sanitize 使用上游检查。Share/Pull 在显式指定的两个**本地副本**间预览、暂存；共享端写需 `writeSharedStage`，拉取到本地需 `writeStage`。本地模式不自动 clone/pull，不建真实 Git repo，不创建 PR。 |
| `vault-sanitize-check` | `{targets?,strict?,fix?}` | 只检查授权副本，fix 使用相应写许可，不假设脱敏通过即同意对外分享。 |
| `vault-analyze-trace` | `{transcript,errorLog?,proposalDir?}` | `selectedTrace` 必须来自具体授权选择；绝不扫描实际聊天目录。可在私有副本产生去敏建议，不改真实 Skill。 |
| `vault-wikiskill-eval` | `{baselineSkill,candidateSkill,evalSuite,maxBytes?,applyImpact?}` | 运行真实离线非对称回退判定；更新影响记录需 `writeStage`。评测通过不等于已批准安装候选 Skill。 |
| `vault-eval` | `{suite?,scaleNodes?:number\|number[],topologyOnly?,markdownOut?,jsonOut?,failBelowMrr?,failBelowMultihop?,failBelowDupF1?,failBelowDeprecationWin?}` | 实际离线检索、拓扑和规模测试，保留官方数量约束；报告文件需可写副本。云 LLM 质量评测不擅自运行。 |
| `vault-hooks` / `kc-install-plugin` | `{action:'status'\|'enable'\|'disable',group?,isolatedProfile?,profilePlugin?,settingsDir?}` / `{mode:'isolated-prepare',target?,agents?}` | 可在一次性 HOME/私有副本检验原生命周期与跨宿主配置，需 `isolatedProfile` 与必要写许可。绝不更改实际宿主配置、全局 hooks 或用户 profile。 |

原本依赖网络、账户、PR、部署或公司共享目标的能力**依然在原版源/文档**。本地适配专门返回 `KC_EXPLICIT_OPT_IN_REQUIRED`，而不是偷偷联网、假装已对接，或者称那些功能可以删除。完整的远端配置、用户批准和真实外部联测是独立阶段。原版本地图 `vault_graph.py:76–97` 的自有远端 bridge 为 portable bundle stub，不能伪造远端发布。

### 结果与大输出

成功与否由原版 `exitCode` 决定。返回 `{ok,exitCode,stdout,stderr,data,stdoutBytes,stderrBytes,upstreamCommit}`，`data` 仅在原始 stdout 为单个 JSON 值时可用。CLI 文本可能含**绝对私有工作目录和源内容**：它是宿主诊断，不是可直接推给 UI 的 DTO；界面应选取明确允许的相对 Wiki 路径、受信引用标识、指标、用户授权的片段，使用稳定错误分类。不要把库路径、私有连接配置或任意 stderr 发给模型/遥测。

超过 `inlineBudgetBytes`（默认 1 MiB）的 stdout/stderr 使用临时文件而不是截断；`openOutput('stdout'|'stderr')` 流式读取完整数据，用完必须 `await result.dispose()`。导出工件 `artifact={name,mimeType,bytes,body}`，大工件用 `artifact.open()` 读取再 dispose。该阈值只是内联格式选择，不减少合法知识内容。临时输出位于私有副本旁，非个人 HOME/知识库。传入宿主操作的 AbortSignal；取消会终止此仅本地的原版子进程，取消不是提交证明。

## 验收边界

参考基准在独立合成 vault 直接运行原版，33/33 检查；165 个源文件与已验证 tag 归档逐项相同，运行前后未改动。适配层专项：`PAIR_KC_PYTHON=/path/to/qualified/python node --test test/kc-original-runner.test.mjs`。测试使用已有受信抽取环境，合成 PDF、PPTX、DOCX、XLSX 和 CSV，无真实数据、云模型、远程 Git 或安装改动；可设置 `PAIR_KC_PARITY_TEST_ROOT` 将临时 fixture 放在固定 SSD。若不提供已合格的 Python，实际执行测试明示 skip，不是通过。它们验证可调用工具，不能代替完整 PAIR 原生界面/Agent 运行业务流程、实际审批或跨平台验收。
