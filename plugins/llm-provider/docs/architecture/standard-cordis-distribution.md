# 标准 Cordis 插件与独立更新：Provider 首轮

状态：独立开发候选 alpha.7 已通过两种原生 macOS 宿主手动安装/更新与真实界面验收；不是正式发布，也未实测企业 Windows 账号。详见 [验收回执](../qualification/alpha7/README.md) 和 [原有账号/路由迁移边界](provider-product-transition.md)。

## 已确定的产品要求

- 先完成 Pair-LLM-Provider（本轮 Azure 易配置），再迁移 Pair-KB Lite；两者都是标准 Cordis bundle。兼容版本的 PAIR 与原版 DSH 安装同一份制品，核心功能一致。不得要求修改已安装的 DSH 主程序文件。
- 首轮通过现有插件管理器手动安装本地版本化 tgz，后续同一管理入口接可信私有发布源；先采用重启生效，不要求 HMR。禁止降低完整性、签名、版本或企业权限检查。私有制品不得未经所有者确认公开。
- 插件及依赖可更新，不重复下载整个宿主。现已密封的 RC2 若不具备这一边界，先通过正常升级迁移一次；不直接修改 RC2 的校验目录。保持原个人 profile、配置、密钥、会话与知识库。
- 仍保留现有四家 Provider 及协议/图像/工具/流式/OAuth/重试/状态检查能力，不将 Azure 开发变为其他能力的重写。

## 可核实的基线

- PAIR RC2 产品源码 a828d361535b1af8d79fafa9a3bd8d615443c5be；DSH 0.4.0-rc.1 a27af8b2726eccfcbdbffc1c79b5100248bb81bc；Cordis 4.3.0。
- RC2 的 Provider 宿主是 @pair/llm-provider@0.3.0-rc.6，12 个组合输入固定于 d95c53e5e4ddb96bb41b34d604d2b0ef781055bb。独立库新基线为其直接后继 2c87f71ff348fcf8efc56f650bb40ea8cd57bd07，Pi AI 1.12.0。不得将独立包版本误认作 RC2 的生成包。
- RC2 的 prepare-models-ui.mjs 修改原版 Models UI，build-provider.mjs 组合原版 llm-pi-ai；这些是今天的耦合点，而非目标。
- 原版 DSH 0.4 Models UI 公开扩展槽 settings.models.provider-card / settings.models.footer（slot-contract.ts），Host 公开 provider row、LLM adapter、model discovery、configurable provider directory；插件管理器支持 bundle manifest + cordis.patch.yml，已提供 profile 安装、兼容校验、registry/git 更新及失败报告。本地路径及 tarball 支持手工安装；不能假定本地 tarball 具备 registry 自动发现更新能力。
- 现有 @pair/kb-lite 虽有宿主和 Web client exports，但根包缺少 dsh.bundle.patch，且原生 bootstrap 依赖 PAIR 配置和共享文档运行时；尤其 Windows 有宿主运行时资格证明。后续必须提供标准 bundle 和真实、受支持的两宿主运行时能力适配，而非取消检查。

## 实施契约

1. 固定四家 Provider 正常配置/对话/工具/多模态/取消/失败/重启基线，保留合法来源和许可。
2. 建立版本化可安装 bundle，manifest 声明 engines.dsh、真实宿主 peerDependencies、正式 exports、bundle patch、client resource/locale metadata，以及固定依赖及构建产物。拒绝宿主 peer 不兼容，不复制第二套 Cordis/LLM service。一个运行路由只能有一个所有者；先验证 provider rows 与公开 LLM registration 是否足以承载全部功能。若需要替换 stock adapter 或 Models UI，限于正式 bundle patch 及公开扩展入口，验证既有配置迁移与干净卸载；优先使用扩展槽，不改宿主安装文件，不破坏 DSH 自有模型路线。
3. Azure 功能：CLI 可用性、未登录/过期/MFA、用户明确确认账号；在认证区展示必需 endpoint、只读 ARM 订阅资源选择及部署列表，支持部署别名与 Responses 可用性，官方模型能力映射，手填/Entra 兜底。只读发现不等于推理 RBAC 验证；不自动发送推理。遵守账号绑定、认证受众、机构政策、真实错误提示、用户取消，凭据不经前端或日志。资源与部署发现仅对已授权所选订阅执行。
4. 同一制品双宿主验收：本机原版 DSH 0.4.0-rc.1 + PAIR 兼容宿主，独立 profile。从插件界面/官方管理 API/受支持 CLI 的本地包安装路径起，实际加载、原始四路功能、Azure 选择/模型目录、保存/重启、升级与撤销、无冲突。真实 Azure 账号验收在用户批准的环境完成；先使用合成资源，不能用 mock 当真实账号测试。
5. 通过后一份正式制品及版本/兼容性/来源/摘要；原版 DSH 和 PAIR 使用同包。RC2 原安装位置只通过受支持交付途径升级。插件版号与 PAIR 主版本解耦。下一轮 KB Lite 复用安装契约，再评估是否需要轻量统一更新通知。

## 本机原版 DSH 手动安装机制预验

已安装的原版 macOS App Info.plist 版本 0.4.0-rc.1。使用隔离 DSH_HOME、专用 profile 与空专用 store，离线、无依赖脚本、无账户读取。用合成无依赖 Cordis fixture（不是 Provider）实际通过官方自带 CLI 安装本地 tgz 0.0.2，正常 dump-config 包含插件；再次安装 0.0.3，实际 package.json 读到新版，仅一次 bundle 选择，正常 dump-config 保留插件。第一次合成 fixture 的 patch 写法误用已有 id，显式报错，改为标准 insert 后成功。未验证 fixture 的运行时 mount、UI 安装或 Provider 功能；无修改 DSH/PAIR 在用实例。后续双宿主实际功能验收不可跳过。

## Azure 实现进度

新增独立只读发现模块 `src/azure-arm-discovery.mjs`，依据 [Accounts List](https://learn.microsoft.com/en-us/rest/api/aiservices/accountmanagement/accounts/list?view=rest-aiservices-accountmanagement-2024-10-01) 与 [Deployments List](https://learn.microsoft.com/en-us/rest/api/aiservices/accountmanagement/deployments/list)。合成测试覆盖账号/订阅确认、分页安全域、资源选择、部署别名、Responses 能力、403、变更账号及取消。不会自动连接真实订阅。已接入原生 Host、Models 设置、可独立安装的标准 Cordis 包，支持检测、登录、重新认证和用户确认。真实租户、企业 MFA、Azure 实际推理仍未实测。详见上方 alpha.7 回执；不能将用户本机的独立排查混作本包的实测。Windows 登录应遵循 Azure CLI 原生 WAM（Windows）/浏览器（macOS）及系统 MFA，不改系统认证配置，参考 [官方交互式登录](https://learn.microsoft.com/en-us/cli/azure/authenticate-azure-cli-interactively)。

## Verified correction: never shadow an installed adapter with the same entry ID
Native RC1 testing rejected a disable-and-reinsert of `llm-pi-ai`. Although the last instance can handle inference, the first declaration participates in host settings writes; the native editor correctly refuses an ambiguous write. Passing model/stream tests is not proof of a safe migration. The ordinary manual-install design therefore uses a separate profile-owned Cordis entry (`pair-provider-routes`), four new PAIR route IDs, separate credential storage, and PAIR-only public UI slots. The original host remains untouched. Same-name replacement plans are historical diagnostic examples only, not user instructions.
