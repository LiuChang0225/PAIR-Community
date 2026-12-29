# PAIR KB Lite Standard-family 候选验收（Mac，2026-12-26）

> 私有本地候选 0.0.1-family.0，以 908abd84e60d83b42e1291579853c39c696570bd 为基线。原生 PAIR e49 / RC4、Node v24.22.3 与 KC v1.4.6 使用原已合格版本。不修改现用 PAIR、Standard 或 Windows，不上传 GitHub、不发 Release。生产候选仍须独立 Code Review。

## 功能与边界

- 真正 PAIR browser 入口，固定 SSD 新建隔离测试 profile。实际五种合成资料导入（Markdown、PDF、DOCX、XLSX、PPTX），同名 Markdown 又有一份独立版本；XLSX 如实显示部分提取。明确选定两版本后，原生 Pi list/read/submit 生成三篇关联 Wiki；人工审阅后才发布。真实正文表格、出链、原件定位与下载 SHA 相符。全图仍由真正 pinned KC 渲染（5节点、10边），浅色2D默认、实际搜索选中和3D切回成功。
- 本机确定性 QA 模型驱动实际 Pi/ToolsService 生命周期，不是云模型能力测试。实际 @文档、独立 QA Engineering Cordis 插件调用同一 ToolsService、策略处理后成功 read 回执、最终完成答复附用精确证据。一次真实统计：已选1、检索1、已读2、引用1；同一文档版本的文件级和锚点事件保留，图中合并同版节点，不合并实际证据。
- 实际后续工具回执到达，固定人工查看的原件、焦点和滚动不变，出现“有新线索”，显式回实时；点击真正答复附件回到右栏原件，下载 SHA 一致，切换会话清旧证据。实际浏览器零外部请求、零脚本异常。
- 既有 Mac 原生流程继续通过：外部 Agent 读取（7工具）、协助编制（11工具，不提供导入/发布），官方 MCP SDK 实际连接、精确原文 SHA、撤销退出清理、断开后人审发布；真实消息选段二次同意/取消/私有草稿/人审。正常退出并重开同一隔离 profile，旧选段授权不复活，明确拒绝私有候选，发布快照与资料数未变。无外部模型、用户或企业数据。
- 一个真实 context 在 turn 转换并发时返回 KC_REQUEST_FAILED (422)，重新获取成功；前绑定 SCOPE_REQUIRED (403)、旧授权拒绝等是权限保护，不宣称所有 HTTP 返回 200。真实 human-pinned 同 scope 后续回执专项通过。真实模型、用户资料、特定业务插件配置、Windows、所有显示倍率尚未验收。Wiki 文章原文/出链可点，反链在真正 KC 检查器查看，没有额外复制到文章。
- 串行完整 Node 测试：**80项，79通过、0失败、1跳过**（通用指定 live host fixture 未配置，另有以上完整本机原生 QA）。前一轮并发测试中的受限历史测试须明确切换到已授权整库 Wiki；没有为通过测试放开权限。短期外部邀请并发到期状态曾失败一次，分组复跑及串行全量都通过。最终实际包47个成员与当前源文件逐个 SHA-256 完全一致。

## 同条件轻量对比

同一台 Mac、相同 e49 签名 Node、KC/Python、资格开关，均新建隔离 profile；不启动浏览器/Agent/解析，ABBA 交替2次启动/包，每次 idle 5 秒后取3次进程树 RSS 中位。启动时间从隔离启动命令到本机 listener ready（含 profile bootstrap，非页面渲染耗时）。RSS 为驻留内存，不是独占内存；样本很少，不能据此宣称普遍提速。

| 指标 | 原 P1b | Standard-family | 差异 |
|---|---:|---:|---:|
| 插件 npm tgz | 208,190 B | 247,962 B | +39,772 B（38.8 KiB） |
| 插件展开内容 | 661,103 B | 771,045 B | +109,942 B |
| ready 两次原始样本 | 1682 / 1371 ms | 1381 / 1369 ms | — |
| ready 中位 | 1526.5 ms | 1375 ms | -151.5 ms（范围重叠） |
| idle 进程树 RSS 中位 | 405.921875 MiB | 412.2421875 MiB | +6.3203125 MiB |
| idle 宿主子进程 RSS 中位 | 356.1796875 MiB | 362.265625 MiB | +6.0859375 MiB |

没有新增 npm/Python 依赖、Standard 运行时、向量/Neo4j 或独立服务。KC 固定版本源包、解析环境不变。上述体积只比较知识库插件，不是整个 PAIR 安装包；RSS 不是大库负载峰值。四次测量正常退出。

## 可复核证据

包 pair-kb-lite-0.0.1-family.0.tgz SHA256 db1c5dd098c112ae31dc3b3304b2e7c519f60b24778e71f755f42f8151354938。固定 SSD 工作树 .lab/final-packed/ 保留此本地包；.lab/native-full-shell-UKcHTT/browser-proof/ 保存截图和 JSON。.lab 是隔离本机合成测试材料，不入 Git / 分发。

| 本地凭据 | SHA-256 |
|---|---|
| family-all-final.txt | 4aa51feb1befac1f43156e7406a492bedec9abce1de0138c711cc74ecc2eae24 |
| actual-e49-pi-fresh-review-receipt.json | 995be4e561fca3b3ac382068597ac84e37154bfa9c09d85cc102ce2f053c19cb |
| actual-e49-pi-cross-plugin-receipt.json | ab9696c83ae9c09fc207bf29903c969187ce3efbf9df3c5d038abb3fc6f7d232 |
| actual-family-visual-receipt.json | 8f71303b5c05212d639a128dc0957013fe04f972e20276deb07d2187b9deecdd |
| actual-e49-native-external-read-owner-receipt.json | 4fab5e13b2b7e4b5ffc8e0bcde719005798b11c5c79964195273634606905097 |
| actual-e49-native-external-build-owner-receipt.json | 05cb3e2699a546dd5cc9e34b20b6889de857413bea612e261d247946ecacdc82 |
| actual-native-distill-receipt.json | 6b3033be20f6b1bfb33db7ce95db00c67aaa5fe323f08f0e8a5a7506e800209d |
| native-family-distill-restart.out | 41ebd89c339181b8751d141cbaa9f9ff25743c9c2d58dcdeeadd409b3c6743be |
| family-idle-comparison.json | e62bf3e5f5cb0136c745037ac25006218f8080244fcbc4d73a46ac5dbace25a2 |

## 独立审查后的纠偏（候选，尚未最终封包）

上文 `db1c5dd…` 是历史验收包，不得用于发布：独立复核发现 npm 文件夹白名单包含未纳入 Git 的 Python 字节码缓存。改为逐文件源代码白名单，临时生成的缓存（含 `runtime/__pycache__`、编译临时文件和未跟踪文档）不随包交付。后续制品从已提交 Git 树重建，成员与 Git blob 逐字节核对；旧包、旧截图与指标作为历史证据保留，但不作为新包体积或发布依据。

原 Wiki 表格最多展示前 32 列的行为已更正：正常结构最多展示 64 列、每表 2048 单元格，可横向滚动看完整列；超限或结构无法可靠解析时展示完整原始 Markdown 表格，并明确提示，绝不把缺列的展示当完整表格。较长页面（超过 192,000 字符或 4,096 行）完整显示原始 Markdown，不再静默截尾。Wiki 内链接只打开当前已授权的确切路径或唯一同名页面；同名歧义明确提示从目录核对路径，不再任意挑选第一篇。以上均无需新运行依赖或数据访问权限。
