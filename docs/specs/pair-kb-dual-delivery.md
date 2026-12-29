# Pair-KB 双形态交付（历史设计输入）

> 以下保留为知识库双形态接入的早期设计参考，不代表当前 PAIR Web 或新版 Pair-KB 已验。最新产品规格、进度和服务能力请以独立 Pair-KB 仓库及 [当前架构](../pair-web/architecture.md) 为准。

一个知识内核，两种入口，一套可复用的知识工作台。产品基础见 [知识库与宿主边界](../pair-web/source-provenance.md) 和 [知识库与宿主边界](../pair-web/source-provenance.md)。本页规定 PAIRNEW 接入边界，不表示独立产品或正式内置插件已经发布。

| 交付形态 | 给谁用 | 接入方式 |
| --- | --- | --- |
| 独立 Pair-KB | 同事、内部应用开发者、其他 Agent | 本机知识服务、版本化接口和接入示例；推荐前端挂到应用的「知识库」一级菜单。Agent 走已授权的 MCP、SDK 或 CLI，不依赖 PAIRNEW / Cordis。 |
| PAIRNEW 内置 Cordis | PAIRNEW 用户 | 内置插件负责接上模型、会话引用与 Agent 工具；随产品启动所需本机组件，用户不另起 WeKnora、不安装容器、不手填端口。原生知识工作台使用同一界面组件。 |

## 共用的内核和界面

- **共用**：复用 WeKnora 的实际实现；DocReader/OCR、导入任务、原文及不可变版本、本地 RAG、LLM Wiki、默认 Neo4j/GraphRAG、证据引用、每库 Skill。在 PAIRNEW 所选库上才能给会话、Agent 或插件提供对应的检索与引用能力。
- **界面**：以原生 WeKnora 的建库、导入、检索和文档管理操作为对标；同一组核心组件用于嵌入与独立示例。知识库一级入口可直接新建或接入已有库；进入后能导入文档、看进度与错误、继续中断任务，再从检索／Wiki／图谱回到原文。模型配置明确区分嵌入和生成，可单独指定；没配置时按产品约定继承符合能力要求的 PAIR 侧设置，不把聊天模型冒充嵌入模型。
- **边界**：独立宿主供应本机配置与授权，Cordis 提供 PAIR 内的插件生命周期、配置信息和工具。业务数据、任务规则和来源 ID 不交给任一前端重写。同一 OS 用户和 Profile 复用同一服务和资料，不开两个写入者；客户端各自授权。建库和数据仍在本机。仅显式配置的云处理步骤使用被批准的云端服务。
- **版本**：独立仓维护内核和接口，PAIRNEW 固定引用已验版本与对应分发资源，不和公开仓工作进度绑定。已有资料和引用保持有效；不以 PAIRNEW 的预览接口、mock 前端或一个合成响应冒充独立交付。

## 实施顺序

1. 先统一本地接口和接入代码：列库／建库／接入已有库、导入状态、检索、回到原文。复用现行协议和版本标识，不为 UI 新开一套业务 API。
2. 用同一接口挂两种宿主：独立推荐前端 + PAIR Cordis。交互接通后补现有 Wiki、Neo4j/GraphRAG、历史版本、会话引用和工具入口，并对这几项逐条核验。基本可用性与完整交付分列；图谱不是后续可裁项。
3. 像 Provider 一样验收真正的使用路径：用一份合成文档由一个入口建库导入，再从另一个入口读取同一库的原文引用，确认不是复制出了两套库。随后核 Workbench 中的 Wiki、Neo4j/GraphRAG、版本和会话调用。复用相同候选已有的 OCR 等通过证据；Mac 和 Win11 分别验对应的实际发行形态，编译通过不作实机结论。

目前 PAIRNEW 已有本机伴随进程、内嵌知识工作台和部分真实使用证据，但完整的可移植 Cordis 插件、独立服务与推荐前端仍需按以上合同闭合。现有 [知识库与宿主边界](../pair-web/source-provenance.md) 不是独立版或正式产品交付。

## 前端验收：以 WeKnora 的实际操作为参照

前端作为单独交付项验收。优先调整主操作、信息层级、反馈和窄窗，不以换皮或截图作为通过。PAIRNEW 与独立示例复用相同交互，不引入 WeKnora 自带的通用 Agent 会话。

| 主操作 | PAIR-KB 可核验行为 | 优先复用的现有组件 |
| --- | --- | --- |
| 知识库首页、空态 | 首屏能新建或接入已有库；库名、权限及待处理状态易找，进入库即有导入 | `NativePairKnowledge`、`ProjectKnowledgeWorkspace` |
| 文档列表与导入 | 建库后即可上传；文档列表展示进度、失败原因和继续解析，恢复同一任务不要求重新上传 | `PairKBImports`、`LiveKnowledgeInventory` |
| 检索与证据 | 库范围、关键词/语义或混合模式和结果片段可辨认；一点回到原文、页码和对应版本 | `LiveKnowledgeSearch`、`PairKBReaders`、`KnowledgePdfPage` |
| Wiki | 页面目录、返回与关联主题清晰；可看 revision diff 和来源，不能把知识来源折叠成一段无出处长文 | `LiveKnowledgeWiki`、`PairKBWikiArticle`、`PairKBWikiHistory` |
| 图谱 | Neo4j 实体关系和 Wiki 链接图分开展示；关系能打开证据，生成状态可见 | `LiveKnowledgeGraph`、`PairKBGraphCanvas`、`PairKBGraphSetup` |
| 模型与解析设置 | 日常操作不塞进技术字段；嵌入、生成、OCR 配置放库级设置，提示是继承还是单独设置 | `PairKBModels`、`PairKBEmbeddingSetup`、`KnowledgeAzureSettings` |

上游依据：[文档入库](https://github.com/Tencent/WeKnora/blob/main/website-docs/02-architecture/03-document-pipeline.md)、[知识检索](https://github.com/Tencent/WeKnora/blob/main/docs/api/knowledge-search.md)、[Wiki 与图谱](https://github.com/Tencent/WeKnora/blob/main/website-docs/03-features/14-wiki.md)、[原文定位](https://github.com/Tencent/WeKnora/blob/main/website-docs/07-releases/v0.8.3.md)。
