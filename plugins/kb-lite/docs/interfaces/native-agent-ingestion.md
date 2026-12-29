# PAIR KB Lite — 按原版 KC 的 Agent 主导建库

基线：Google Knowledge Compiler v1.4.6，固定 commit
a7b246202aee57cfbda1174646aff7ea5ee2b3ca；PAIR Mac e49 host；
上一版 Lite 90fba8a54e4fe5ec4f200759b73e6f07aeb8471b。
本轮恢复的是 Agent 对选定原件的解析工具选择能力，不改既有人审发布边界。

## 可核对的差异及处理

| 上游原版事实（固定源码） | 90fba8a 的实际差异 | 当前改造 |
|---|---|---|
| skills/ingest/SKILL.md:32–48,58–80：Agent 可先调用 extract_source；读 Markdown + 用 view_file 看图；两遍分析/编译；随后 lint。 | 导入自动生成文本后，编译 Agent 只读缓存/文本锚；提示仅允许三工具。 | Native ingest Skill 随实际当前 Agent handoff 加载。Agent 可选显式运行 KC helper、已缓存提取、原件附件或视觉工具；实际提取回执包含 pinned revision、source SHA、invocation 自身提取 SHA 和注册锚核对。Wiki 仍只提交候选。 |
| scripts/extract_source.py:706–866：PPTX 文本、表格、speaker notes 与嵌入媒体原样解包；Agent 可视觉检查。 | 临时提取图片未登记，只有文本。 | 复用 KC 真实解包输出，逐 placement/媒体关系核原件与资产 SHA；可信 raster 单独不可变保存，支持 native image blocks。图片与页面内容是否理解不能由工具收据推断。非匹配、动画/矢量/其他媒体、尺寸/有界资源等未合格项明确未登记，原件仍可由已授权 Agent 用正常 Office 工具查看。 |
| extract_source.py:876–955：PDF 按页文本，pypdf 或 pdftotext；无内置 OCR。ingest/SKILL.md:69：提取失败可用宿主 native file/view tools。 | 扫描件文本失败即排除原件；本地受控 Python worker 不运行 pdftotext 子进程。 | 文本失败原件仍注册，并可授权给真正当前 Agent。可信 PDF 原始页号和视觉位置、文本失败分开记录；Agent 可使用 PAIR 真实 Office/PDF 文件工具或 native OfficeKit 精确页图像助手。是否 OCR/完整视觉理解取决于实际可用工具/当前模型，不能宣称内置 OCR。 |
| extract_source.py:960–1039：Word 段落与表格；python-docx 或 stdlib。 | 主要文本/定位。 | 保留确定性缓存，Agent 可主动调用 KC 或用选定原件的原生 Office/PDF tools；不改变旧结构定位、无伪造视觉还原。 |
| extract_source.py:1040–1198,1746–1749：Excel 逐 sheet、data_only 默认 50 行及硬上限 100 列，CLI 支持 --max-rows；公式不重算。 | 使用原版默认行数/列数；还没有安全参数化提取修订。 | 保留 incomplete/公式缓存缺失等标注；Agent 可在原生 Office 技能中逐 sheet/range 检查或选择适合工具。尚未添加 --max-rows 到已批准的不可变派生修订。 |
| KC ingestion 说明同样包括 CSV、HTML、URL、目录、repo、transcript 等，以及 CLI 自动查 vault/路径和可选 uv extras。 | 已批准的 Lite 输入仅 pdf/docx/xlsx/pptx/md/txt 及明确会话选段。 | 本轮不偷偷扩大联网、自动遍历文件夹、额外输入格式或自动安装。CSV/HTML/真实用户选择目录/链接/代码库等原版能力与 Lite 差异须单独明确确认；登出/授权撤销不能变成跨 task 扫描。原版 .xls CLI 路由进入 OOXML extractor 并不等于实际支持旧二进制格式。 |

## 实际工具与安全边界

- pair_kb_lite_list_draft_sources：真正登记的 source/version、cache coverage、锚；pair_kb_lite_read_draft_source：该版本已登记缓存或具体证据片段。
- pair_kb_lite_extract_draft_source：显式实际运行 KC parser（区分 cache/invoked）；对于已解析版本仍核对原件 SHA 与已登记锚的集合/位置/资产 SHA。由 KC 原件清单登记而仅带文件级锚的版本，核对原件 SHA 与私有不可变锚后，同样可以真实提取。返回 invocation 的 derived SHA、实际新观察锚数量与`anchorScope=registered-file-only`、`citationAnchorId=file`、`invokedAnchorsRegistered=false`；观察的页面/段落/图片并未登记为正式证据，视觉覆盖同样标为 transient。不可使用观察所得页/段落 ID 冒充正式引用。不更新 seal、原件或 Wiki。helper 支持 PDF、DOCX、XLSX、PPTX、Markdown、TXT；CSV/HTML/MHTML/XLS 返回明确的 `DRAFT_EXTRACTION_FORMAT_UNSUPPORTED`，仍可通过原件附件调用适合的原生 Skill，或在另行获得库级授权后使用保留的 KC 原版提取工作流。
- pair_kb_lite_open_draft_original：仅当前绑定 **native compile Agent** 按所选 exact version 打开时，为此源创建正常 native read-only file attachment；原件 SHA 再核、官方 LlmRuntime 将此 attachment 投影成当前执行世界的只读句柄。使用正常 PAIR file、skill office/pdf、document_render 等工具能力；不提供私有 vault 路径，不把整个资料库复制到任务中。已经交付的附件遵循 PAIR 原生会话保留规则，撤销不能召回已交付内容；UI 在确认编译时明确说明。外部 MCP 不增加这些 native tools。
- pair_kb_lite_read_draft_image：当前模型实际 image capability + 官方 attachment service；原版嵌图或 native OfficeKit 指定页真实图像。在同一个授权 draft/source/turn 守卫前后核对，图片送入标准 ContentBlock 而非 Base64 文本。视觉成功并非工程事实判断。
- 只读缓存不可用/扫描没有文字不阻止原件登记，真实 native source capability 有效即可选择并创建私有编译 Draft。仍保留 failed text 状态。未绑定或没有已授权原件/视觉路由的外部或旧连接不能冒充此能力。
- 既有真正审批边界不变：Wiki candidate + 原件 SHA/注册锚+visual asset SHA 核对，reviewDigest 人工明确批准；不可变原件和旧版本保留。不改变现有 citation receipt、任务选择和撤销规则。

## 已确认本轮取舍与下一版产品决策

当前用户确认保留已有导入时 deterministic cache 为可逆快路径（仅服务于原件/定位预备，不是 Agent 编译的必需输入，失败仍可选原件）。Agent 实际选择何种解析方法；不能只把文本缓存喂给 Agent 就声称 Agent 主导解析。

彻底默认延迟提取（先只登记 immutable original，再由 Agent 首次建立可引用的锚）
及原版 --max-rows 扩大已批准的表格提取，必须设计独立不可变 **derived extraction revision**：
绑定相同原件 SHA、生成新 derivative/anchor seal、版本与 draft base/review digest，
并明确旧引用/旧文本/快照保持不变，不原位改写已有证据。另取得用户确认再实现。
本轮不改既有 seal/manifest 的历史语义，不移除必要的资源边界，不增加重解析器、
OCR 模型或新的 PDF/Office 框架。没有提供原版 KC 未实现的 OCR 能力。

旧封存 PPTX/PDF 保持旧版本原件、提取缓存和锚 seal；不会因新插件启动或
显式再解析而自动增加视觉锚。如果旧版没有新视觉锚，Agent 仍可按精确授权打开
原件普通会话附件并使用真实 native 文档/视觉工具；已有引用仍指向原先登记位置，
增加可审新锚需要后续透明派生提取修订。Pillow 13.0.0 为 90fba8a 已锁定
的本地解析环境依赖，本轮只是复用，不新增库。

### 可直接核对的嵌图资源预算（审查后对齐既有能力）

原版 KC 允许媒体扩展集合并通过 OOXML ZIP 校验（最多 2,000 个成员、
单成员解压 100 MiB、总解压 500 MiB、压缩比 100 倍）；PAIR e49 native
attachment 接受 PNG/JPEG/WebP/GIF，默认输入 50 MiB、64,000,000 pixels、
单边 65,535；其正常化输出与输入预算是不同概念（native 默认正常化输出
4 MiB/4,194,304 pixels）。Lite 继续遵守既有单原件 32 MiB 及源锚 1,800
的资源边界，而不是另设 4 MiB/64 个资产/256 个出现位置的较低默认门槛。
同源保留的嵌图派生资产总量也受同一 32 MiB 预算，避免缓存无界膨胀；
原件本身不受快捷视觉工具不可用状态影响。实际图像工具采用当前 native
attachment 输入预算，交给官方附件服务归一化。GIF/动画 WebP 的原始字节
仍完整保留，native 模型输入为首帧，不声称读取所有动画。其他媒体、不能
证明关系、超限或无法解码明确提示；Agent 可打开已授权原件用正常工具查看。

PDF 快捷页渲染另外使用 stock OfficeKit/libreoffice-kit 0.2.5 实际 renderImages
合同：maxPixels/maxDimension 的有效上界为 16,777,216，与当前 native
attachment 输入尺寸/像素预算取交集。实测直接把附件的 64M pixel 默认传给
该渲染器会被真实接口拒绝；此处不是嵌图或原件读取的额外门槛。
