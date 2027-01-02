# 其它功能插件独立更新：以 RC2 为基线

**决定**：同一个标准 Cordis `.tgz` 可在 PAIR 和原版 DSH 安装是验收条件。原生宿主能正确装卸、重启后状态保留，比是否能热替换重要。不另造市场或加载器。本组在不影响 Provider、KB Lite 两条优先线的前提下先做会议插件试点；暂不把既有用户迁到新包。

## 哪些该独立，哪些不该拆

| 功能 | RC2 真实边界 | 更新单元 / 下一步 |
|---|---|---|
| 会议记录 | `plugins/meeting-notes` 本身有 Host 服务、浏览器模块、录音 worklet、原生侧栏入口、转写器和持久目录；`apps/pair-web/profiles/20-meeting.patch.yml` 目前从宿主装配。 | **单独一个包**。本分支添加 `distribution/cordis/meeting-notes/` 标准候选/可复跑验收；不另建录音 Agent。宿主提供会话、模型、连接及权限；本地 ASR 准备、麦克风授权、可选云凭据仍为独立条件。安装包不启动采集或上传。 |
| 研发技能中心 + PAIR 连接器目录 | 两个入口均是 `@pair/skill-center`。目录实际为 **31 个 Skill、1 个本地 filesystem MCP 安装模板**；另有工程软件展示目录，不等于产品、MCP 服务或凭据均已安装。 | **首轮同一包**，不是复制两套管理器。把包内只读内容、上游版权、图标附入发布包；移除 `PAIR_RND_CONTENT_ROOT` 必填，可选显式覆盖；默认由包定位自己的 `content/`，可变选取状态/已装技能仍在 profile。端点/执行/凭据绑定继续显式配置。 |
| 原生连接器设置 | `@deepseek-ai/dsh-client-ui-connectors` 是原生设置 bundle；和 PAIR 编辑/浏览工程目录不是同一个功能。官方设备、登录或协作连接器各有包。 | 复用原插件与官方手动安装。筛选目录、显示可用性，不等于直接安装或授权连接任何企业系统。 |
| 其它八项偏好 + 原生连接器 | 下列九项已有官方标准 bundle，不需要复制成九个带 PAIR 名字的 npm 包。 | **次版本仅改 PAIR 新 profile 的默认选择与实验卡片展示**；不改上游、Creator、市场手动安装、既有用户显式选择或权限。只有需要不同业务实现时，再演进对应官方兼容组件。 |
| 文档处理工具箱 | `@pair/document-processing` 声明接口/DSH 引擎，尚无 `dsh.bundle.patch`；`host/runtime-resolver.mjs` 和 `profiles/35-document-processing.patch.yml` 依赖 PAIR 已签收的产品目录、解释器及清单哈希。 | **单独的共享能力**，由 KB Lite、Office/PDF Skills 共同消费。先定义宿主能力探测、可选运行时依赖的版本及清单；双宿主验证后再分包。不得擅改 DSH 内置 Python、塞第二份解释器或把缺包当成具备完整解析能力。 |
| PAIR 外观、宿主调度、核心身份 | `@pair/brand` 改全局启动/身份及资源；Agent 引擎、Host 核心、更新/恢复机制控制所有模块。 | 首轮随宿主发，不把换品牌当插入 DSH 必需的前提。`chat.deepDiving` 及计时文案在当前品牌修订中统一为“协同中 / Pairing…”；真实云服务、模型身份、来源和许可证不删。 |
| 历史 Workflow、Creator、自动化 | `@pair/workflow-history` 是旧记录**只读渲染器**，没有旧 Workflow 执行器。Creator、计划任务/自动化、手动插件安装是不同能力。 | 不恢复已退休的 Workflow 执行、不因隐藏非默认实验卡片删除上述原生能力。 |

RC2 直接打包技能中心有三个阻塞：发布 `files` 原样没有 `content/`；`plugins/skill-center/src/client/SkillArtwork.tsx` 等引用的是品牌插件的 `/pair/connectors/` 路由，原生 DSH 不保证有；其 Host 和浏览器面依赖多个宿主服务、npm MCP server/工具。**不能**从当前 monorepo 直接 `npm pack` 并宣称工作。应让已有标准包资源路由拥有这些静态资源，不使安装技能依赖于替换宿主品牌。回归不仅看卡片，还应显式安装/撤销一项 skill、未授权的连接器不执行、带许可的合成 MCP 生命周期、重启索引不丢、卸载不删用户工作成果。

## 九项实验功能的基线

包名前缀均为 `@deepseek-ai/dsh-`，每项在 `vendor/dsh/packages/experimental/<目录>/package.json` 有独立 `dsh.bundle.patch` 与原生安装/卸载契约：

| 界面 | 包名后缀 |
|---|---|
| 语音输入 | `experimental-voice-input-bundle` |
| 自定义插件索引 | `experimental-plugin-market-bundle` |
| 自动授权审查 | `experimental-auto-review` |
| 连接器 | `client-ui-connectors` |
| 时间线 | `timeline` |
| 持久终端 | `experimental-terminal-bundle` |
| 思考过程机器翻译 | `experimental-cot-translation-bundle` |
| 会话继续 | `session-auto-resume` |
| 随对话更新的标题 | `experimental-session-titles-bundle` |

- 指定的九张卡片应默认可见、插件可用；不删除其余插件，不隐藏用户手动安装的独立业务包，不静默写已有会话/配置。新 Web profile 的默认选择与已配 profile 的手动开关分开验收。
- `experimental/auto-review/src/index.ts` 按当前会话所选 **Auto** 预设进审查。注册这个选项不应使现有会话变 full-access 或自动批准。
- 上游 `cot-translation-bundle/cordis.patch.yml` 默认 Bing；`TranslationBody.tsx` 在展开可显示内容时就会请求翻译。默认装插件与默认同意向第三方发送文本不是一回事：先显示明确服务、数据范围与“翻译”动作，选择/撤回服务均不必关闭整项能力。只面向本已允许在 UI 展示的内容。这是九项默认全部交付前的验收条件，不是本分支已改了翻译。
- 麦克风/屏幕共享仍需显式授权、持久终端遵从现有权限。自定义索引不自动加第三方地址。自动标题用了模型时应标明所用现有模型；不要将启用功能等同于给新供应商授权。

## 第一次迁移 vs 以后的独立更新

现有产品的 `apps/pair-web/profiles/product-package.json`、`build-plugins.mjs` 和 `composition.mjs` 把组件放入 CLI 安装级依赖；官方 `packages/boot/app-boot/README.md` 明确写有 **installation-first**。给当前 RC2 安装同名 profile 包不保证运行的是新代码。升级路径：

1. 在一次 PAIR 宿主更新中把试点包从 **直接安装依赖、安装级链接、固定 profile 行** 同时迁移到 profile 所选标准 bundle；保留现有 ID、数据目录和授权。初装离线种子和版本信息可随 PAIR 交付一次。遇已有自选版本/禁用状态不覆盖、同一服务只挂载一份。
2. 新用户/已迁移用户从原生插件管理器或官方 CLI 选择明确版本。同一包在两个宿主分别装、升级、冷启、卸载；对照客户端构建 ID、实际 Host 模块来源、持久数据。发现不兼容要保留原版本和数据；未知宿主 ABI 不强装。
3. 初期手动 `.tgz` 即可；本地包再次选择新版进行替换。官方 `listBundles/updateBundle` 的自动发现范围是可解析版本的注册表 spec 或固定 Git commit（非浮动分支），**本地 tgz 不等于有更新通知**。未来托管可信索引时沿用此机制、签发哈希/来源、明确新权限、在空闲或重启生效。
4. 版本以插件自身发布，宿主 ABI 另列；不得把 `workspace:*` 直接带入分发包，也不要捎带第二份 Cordis/宿主。每个版本验证两宿主、输入包哈希、升级保数据/撤销恢复、无远端隐式权限。实际公司 Windows、ASR/麦克风、模型、录音并发/异常恢复及独立代码审查仍须单列，不能以 macOS 同一份合成用例替代。

**本文的“候选支持”不是 RC2 发布或双宿主验收通过。** 会议示例目前用官方 DSH 实测；RC2 旧安装级副本优先的迁移尚未交付。


## 已验证的标准包

- **会议记录**：原版 DSH 0.4.0-rc.1 macOS Web profile 实测离线安装、同代码替换、冷重启、无 PCM 的合成记录保留、卸载。没有验收实际录音/转写。见[会议回执](../../qualification/standard-feature-plugins/meeting-profile-dsh-macos.json)。
- **研发技能与连接器**：同一个包，原有 31 个 Skill、1 个 filesystem MCP 模板、25 个本地品牌资源与来源、119 个锁定非宿主依赖；无账号和授权捆绑。连接状态由 DSH 0.4 每个 MCP 实例的真实状态和关闭结果提供，不再等待旧全局通知。见[三阶段原生回执](../../qualification/standard-feature-plugins/skill-center-profile-dsh-macos.json)。
- 现有 PAIR RC2 **不要安装这两个同名包**，先迁移固定注册并指定 profile 是唯一包所有者，同时保留已有选择和会议记录、停用重复图标装配。通过两种宿主项目验收后才可正式独立升级；手动小包替换不代表已有后台自动更新。
- 当前结论是 Mac 原版 DSH 开发试点，未签发公司设备、Windows、新 PAIR 产品包或真实云端连接器。

## 双宿主 Mac 试点与统一宿主迁移交接

同一会议 .2、研发技能/连接器 .3 **现已分别在官方原版 DSH 与 PAIR 3379 源宿主**完成真实 Web 装载测试。同一临时 PAIR profile 从旧内置插件正常操作、迁移到 profile 标准包、冷重启、卸载，原会议与研发选择保留，连接器显式授权/撤销仍生效。这里验证的是独立源构建内的依赖所有权迁移，不是现有 RC2 已能覆盖式更新。见[回执](../../qualification/standard-feature-plugins/feature-profile-pair3379-macos.json)。

共同宿主首次迁移应在新的 release 源和构建产物中完成以下原子组合（**本分支只做样本，未修改这些正式分发契约**）：

- apps/pair-web/profiles/product-package.json 移除 @pair/skill-center、@pair/meeting-notes 的 installation-owned dependencies；用标准 profile 包的原名、稳定 ID pair-skill-center、pair-meeting-notes，不要重命名存储位置。
- apps/pair-web/build-plugins.mjs 只暴露仍属宿主的模块 alias；两份独立包不进入 CLI/node_modules 或根 node_modules。其构建产物仅作标准种子（已审精确版本/各平台 hash），不是第二套可运行安装副本；保留源构建工具和声明。
- apps/pair-web/composition.mjs 的 nativeLayers、wireNative、verifyReady、scripts/pair-web.mjs 的启动环境、scripts/pair-web-host.mjs 的原生源前置门禁联动调整。不要在启动门禁里继续硬性要求两个已迁出模块，也不能取消其他宿主/Agent Factory、Node、pnpm 或 manifest 校验。
- scripts/pair-runtime-prototype.mjs 的 overlays、必需 root 名称/文件范围、PAIR_RND_CONTENT_ROOT 产品路径环境都要随迁移重新定义；scripts/pair-native-candidate-receipt.mjs、scripts/pair-win-ci.mjs、scripts/pair-release-manifest.mjs、apps/pair-web/repository-layout.test.mjs 和 apps/pair-web/launcher.test.mjs 的旧合同与新种子验收联动。Windows 打包、差量清单和 release 状态需要重新验证；不偷改旧 manifest。
- apps/pair-web/kb-lite-native-runtime.mjs 当前组件装配仍可能重编/替换 Skill Center 的安装级 Host（共享文档运行时支持），应改由同一已验证的标准包与文档能力契约承担，由两组协同。不能又从 KB 打包环节把旧 Skill Center 插回宿主。
- plugins/brand/src/assets.ts 现仍声明 25 个连接器素材，待唯一所有权正式迁移后从旧 /pair 白名单和宿主产品资源装配移走这些条目；新的 Skill Center 包内有同一批字节及出处。产品品牌及模型标识仍留所属模块。
- 一次迁移前停止相关进行中的业务（会议记录/录音、文件连接），迁移时只读检查并备份当前 profile 的 bundle 列表和显式开关；对于确实依赖旧内置功能、没有自选 profile 版本/禁用选择的用户，由宿主已验证的种子和原生管理器一次完成注册升级。使用同一个 profile；旧 row ID 的显式启停与数据继续有效。旧 contentRoot 自动环境落点改成独立包内资源；若用户自行明确覆盖目录，不静默改写。配置/yaml 只规范化能由旧版本源和 receipt 证明的生成条目，用户自选版本、禁用、授权和自定义目录不覆盖。安装包不启动新连接/录制，不授予权限；失败保留/恢复旧可用 host 与 profile 快照。
- 正式门槛：旧正式运行包→新 host migration→新 profile 标准安装/更新/冷启动/原生卸载；用实际加载模块路径、每包 hash、私有数据、Creator 与普通 Agent/设置/其它插件运行作回归。单列 Mac/真实 Windows/企业策略和新正式制品；本轮源夹具不是 Windows 验收，也不能替代完整制品签收。
