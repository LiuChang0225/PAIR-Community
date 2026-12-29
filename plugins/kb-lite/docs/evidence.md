# 核查依据 · 代码、实验、未验边界分列

核对日期 2026-12-25。此清单不含原始用户数据。所有版本指本次审阅时点，而不是滚动 main。

## A. 源码读到的事实

| 组件/固定版本 | 能证明什么 |
|---|---|
| KC v1.4.6 [plugin.json](https://github.com/GoogleCloudPlatform/knowledge-compiler/blob/a7b246202aee57cfbda1174646aff7ea5ee2b3ca/plugin.json) / [安装器主机映射](https://github.com/GoogleCloudPlatform/knowledge-compiler/blob/a7b246202aee57cfbda1174646aff7ea5ee2b3ca/scripts/install_plugin.py#L208-L232) | Agent Plugin 通用清单、名称、版本、Apache-2.0；映射没有 PAIR 或 DSH。同一仓库含 Gemini/Antigravity 等适配，不是可以直接装进 PAIR 的 Cordis 包。以 knowledge-compiler 的准确名称查 DSH 官方仓也未命中；此项不证明全网绝对无人移植。 |
| [依赖与命令](https://github.com/GoogleCloudPlatform/knowledge-compiler/blob/a7b246202aee57cfbda1174646aff7ea5ee2b3ca/pyproject.toml#L9-L64)，[许可原文](https://github.com/GoogleCloudPlatform/knowledge-compiler/blob/a7b246202aee57cfbda1174646aff7ea5ee2b3ca/LICENSE) | 正式 Python 包最低 3.10，常规依赖含 PyYAML；丰富提取 extras 单列。其安装包不等于完整应用的使用成本。 |
| [MCP 5 工具和参数](https://github.com/GoogleCloudPlatform/knowledge-compiler/blob/a7b246202aee57cfbda1174646aff7ea5ee2b3ca/scripts/mcp_stdio.py#L147-L275)，[默认目录](https://github.com/GoogleCloudPlatform/knowledge-compiler/blob/a7b246202aee57cfbda1174646aff7ea5ee2b3ca/scripts/mcp_stdio.py#L57-L75)，[图摘要隔离](https://github.com/GoogleCloudPlatform/knowledge-compiler/blob/a7b246202aee57cfbda1174646aff7ea5ee2b3ca/scripts/mcp_stdio.py#L402-L411) | 本地接口只读；查询可选是否含 raw 和一跳。显式路径无效时上游可能改用用户 Obsidian 或示例，不适合作为项目授权边界。读原文 Markdown 可进入 raw；读权限并非等同于安全上传。 |
| [ingest 流程](https://github.com/GoogleCloudPlatform/knowledge-compiler/blob/a7b246202aee57cfbda1174646aff7ea5ee2b3ca/skills/ingest/SKILL.md#L28-L98)、[PDF 提取](https://github.com/GoogleCloudPlatform/knowledge-compiler/blob/a7b246202aee57cfbda1174646aff7ea5ee2b3ca/scripts/extract_source.py#L876-L958)、[distill-session](https://github.com/GoogleCloudPlatform/knowledge-compiler/blob/a7b246202aee57cfbda1174646aff7ea5ee2b3ca/skills/distill-session/SKILL.md) | 处理逻辑是原件→提取→由 Agent 分析/选主题/写页→索引/校验。Skill 包含旧版本 frontmatter 措辞。切勿把工程项目整目录交给自动发现。 |
| [人工纠错规则](https://github.com/GoogleCloudPlatform/knowledge-compiler/blob/a7b246202aee57cfbda1174646aff7ea5ee2b3ca/skills/vault-correct/SKILL.md#L17-L36)、[预检与原子替换](https://github.com/GoogleCloudPlatform/knowledge-compiler/blob/a7b246202aee57cfbda1174646aff7ea5ee2b3ca/scripts/vault_correct.py#L1381-L1428) | 官方默认只给 diff，单次运行内检查恢复竞争，通过后按文件写。适配层必须另外绑定人工已阅差异与目标版本；不以手工源摘要、结构校验替代事实核验。 |
| [采集→图](https://github.com/GoogleCloudPlatform/knowledge-compiler/blob/a7b246202aee57cfbda1174646aff7ea5ee2b3ca/scripts/vault_graph.py#L872-L920)、[正文载荷](https://github.com/GoogleCloudPlatform/knowledge-compiler/blob/a7b246202aee57cfbda1174646aff7ea5ee2b3ca/scripts/vault_graph.py#L969-L1014)、[图返回结构](https://github.com/GoogleCloudPlatform/knowledge-compiler/blob/a7b246202aee57cfbda1174646aff7ea5ee2b3ca/scripts/vault_graph.py#L1232-L1254)、[独立 HTML](https://github.com/GoogleCloudPlatform/knowledge-compiler/blob/a7b246202aee57cfbda1174646aff7ea5ee2b3ca/scripts/vault_graph.py#L8556-L8567)、[默认导出](https://github.com/GoogleCloudPlatform/knowledge-compiler/blob/a7b246202aee57cfbda1174646aff7ea5ee2b3ca/scripts/vault_graph.py#L8656-L8669)、[sidecar 清单](https://github.com/GoogleCloudPlatform/knowledge-compiler/blob/a7b246202aee57cfbda1174646aff7ea5ee2b3ca/sidecars/vault_graph/sidecar.json) | 静态渲染器具备真实 2D/3D 和 Markdown 读图；不是截图。普通导出未指定空共享根；图中有路径、摘录和正文。sidecar 属特定宿主且 restart_policy=always，并非首版必要能力。 |
| PAIR integration | [Host, plugins and versions](../../../docs/pair-web/source-provenance.md), [plugin source](../), and [host source acceptance](../../../docs/pair-web/source-validation.md). |
| Source evidence and ownership | See the [KB Lite registration, compile and retrieval code](../host/) and [upstream KB notices](../NOTICE). |
| 实际 Mac SSD 本地 Pair-KB P2 `b0148f6465e22f388d8409b3df818be4641cbc51`：`packages/pair-kb-standard/package.json`、`standalone-mcp-workbench.mjs:78–139`、`cordis.mjs:193,264–265` | 只读 git show：peer 为 Cordis 4.2.1 / WebServer 0.3.0-rc.4；专用会话连接、授权、调用范围、鉴权路由已有范型。远端 PAIR 的历史 Standard 桥仍有旧 alpha 声明，不照抄。上述本地 P2 提交未视作 GitHub 发布版本。 |

## B. 实际合成实验（独立测试人员结果）

基准同为 KC v1.4.6，Linux 合成隔离环境，不是产品包或公司 Windows。独立测试者预先写入三篇结构化笔记，所以**这是读取／查询／图／纠错基础实测，不是端到端自动编译实测**。

- 原生 stdio 握手并返回 5 个只读工具；样本 BM25 157–175 ms，MCP 测量峰值约 31.6 MiB。同一测量口径未覆盖 Pair-KB，不能推出它快多少倍；未测企业实际库。
- 图样本含模板共 16 节点、17 条边，一份静态视图 283,824 字节，静态资源检查无外部 script/css 标签。不能据此推断任何嵌入方式都不联网；实际 PAIR 页面仍须断网验证。
- 人工对照：BM25 默认返回新 C 版；将两版都声明 stable，一跳可把旧 B 版排在前边；补 B 的 deprecated 与 superseded_by=C 后 C 回到首位。改变 Wiki 数值但不改证据，结构 lint 仍绿。故首版默认显示已知版本与出处，不以首条匹配或 lint 的绿灯为答案。
- 仅含扫描图的 PDF 在测试环境没有得到图中文字，进程仍可成功退出。必须判定「有无可用文字／证据」；OCR 未覆盖时明示或交 Pair-KB。
- 构建的 KC wheel 363,043 字节，但不含 skills、sidecars、assets；不能当随 Windows/Mac 解释器和解析依赖的插件包大小。

补充实验（同一实验人员，不是盲测）：另行按上游 ingest Skill 从两版合成规格和一份 Word 检验计划整理出 7 篇带页/表引用的中文 Wiki，4 个预设问题按原件人工复核一致；不是 PAIR 内置 Agent/UI 验收。B 版本仅替代 A 在 X 条目的规定，不代表 A 的 Y 条目失效；应按具体结论标注替代范围。一次 BM25 首条为模板，真正的检验计划排第二。

## C. 尚未通过

现用产品、生产数据、线上发布和远端仓库未改动。真实 PAIR 全工作台或公司 Windows 的产品级验收，与独立 stdio/鉴权路由测试不同；后二者以 [只读适配原型](prototype.md) 的真实执行记录为准。

### Select already imported KC originals (Mac integration candidate)

Approving a folder import or opening an existing KC vault does **not** grant
an Agent every original. The management UI lists original/derived roles via
`kc/raw-sources`. Only after the user selects exact rows,
`POST kc/raw-sources/register` accepts the current scope, vault, snapshot, and
1–64 pairs of `{path,sha256}` copied from that inventory. An unknown row or a
changed hash invalidates the entire selection. Unsupported/empty/oversize
files, derived artifacts, or archived documents are reported individually;
they are never deleted. Repeating a row is reported. Repeating registration
reuses the exact version. Two different source paths with identical bytes
remain distinct evidence. Explicit prior versions are not switched to latest.

Registration adds only a PAIR version ledger entry. The entry pins the
existing immutable local KC snapshot, raw path, byte count and SHA; folder
items also retain the relative name from their approved intake receipt.
A version stores one file-level anchor, not another copy of the original.
The KC tree, an externally bound original directory, and published Wiki all
remain unchanged. Exact UTF-8 text can be read directly. For binary or
unprojected text the state is **not extracted**, not “parsing failed”; the
Agent can use authorized original/native tools rather than a mandatory
parser. No model or Wiki edit is triggered by registration.

The returned `docVersions` are inputs, not permissions. Starting a task
revalidates the exact source grant; a private draft still needs human review.
For a bound external KC directory the existing ordinary compile/writeback
restriction remains. Use its qualified native KC review workflow or an
independent copy. Windows/enterprise qualification is separate.
