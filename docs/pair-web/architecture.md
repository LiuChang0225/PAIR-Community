# PAIR Web 0.3：架构与基线

本页描述当前 Git 源码架构。运行时 `757e21c` 已通过 Mac ARM64 与 Windows 原生 runner 的构建及重定位；rc.1 一键载体 `8ef9258` 与带官方 Node 的 rc.2 一键载体 `9cd2f7c` 已分别通过 Windows 原生安装、重开和同版重装；rc.2 另验证无系统 Node PATH 及冲突处理。企业账号与实际公司设备另验；2026-12-15 的装配见[历史发行物复核](run-and-release.md#历史发行物复核)。

## 独立产品与源码治理

PAIR 长期独立维护产品公开命名、接口、配置与兼容性，同时复用成熟 DSH/Cordis 宿主。按[源码来源与维护登记](source-provenance.md)区分原样复用、仅命名/接线元数据、行为适配、PAIR 自有代码；保留上游作者与许可。选择性同步有价值的上游变化，不建立无收益的全量重写；这不是当前已脱离 DSH 的声明。

## 组件分工

| 层 | 当前实现 |
| --- | --- |
| Web 工作台 | 使用 DeepSeek Harness（DSH）Web `0.3.0-rc.4` 的固定提交 [`22a53e17`](https://github.com/deepseek-ai/deepseek-harness/tree/22a53e17f6b4c38096bfa655da76c46f2f9887b3) 作为宿主，保留工作区、会话、工具、审批和插件管理。已有 PAIR 品牌、研发技能市场、会议记录及设置。从旧产品或另装的 DSH 版本观察到的行为，不是这个基线的验收证据。 |
| Agent 执行 | 由 PAIR 在原 Agent 工厂槽位接入 **Pi Agent Core**；不调用原 DSH Agent Loop 或 Copilot CLI。Cordis 仍负责宿主组合、插件和服务；现有会话、工具和权限的接口得以保留。未把沿用的 DSH 包名和接口全量重命名。 |
| 模型服务 | `@pair/llm-provider@0.3.0-rc.6` 接模型配置与传输，不拥有 Agent 执行循环。模型设置默认显示 GitHub Copilot、Azure OpenAI、Qwen AI，添加项为 OpenCode Go，提供商行显示对应标志。看到配置入口不等于企业身份授权或模型已实测。 |
| 知识库 | Pair-KB Standard 是独立插件与交付目标。它不由当前普通 Web 入口代启动；不启用 WeKnora Lite 作替代。知识库签名、安装和 独立样本库 验收另计。 |

执行关系：Web 恢复或创建当前会话 → Cordis 按预设组合 → PAIR 的 Pi Agent Core 工厂 → 使用既有工具接口、通过模型提供商发起模型调用。模型提供商不决定工具权限，也不另存一套可执行会话。

## 当前界面与 Agent 预设

- 新任务使用标准（Standard）、PTC、创造三种模式；不删除既有模式或历史会话。设置不再展示 DeepSeek 会话导入与远程连接入口；未登录时左下角直接打开设置；既有登录账号仍可安全退出，不改变模型提供商认证。官方模型 API 的规范 Session Log 上传字段在 PAIR Host 永久禁止，旧配置不能恢复上传，保留本地历史和独立请求归因。
- 办公模式使用 PAIR 身份。Standard/PTC 不注入源码检出、开发地址、热更新（HMR）指导；创造模式只保留已核实的开发规则。工作目录、项目说明、真实工具与权限沿用宿主原机制。
- 界面与权限分开：隐去入口不代表删除底层历史数据，也不新增审批。用户已授权的普通操作仍走原权限边界。

## 默认技能与来源

| 资源 | 处理方式 |
| --- | --- |
| DSH `office`、`dsh-doc`、`dsh-upgrade-plugin` | 保留原包与原预设作用域。 |
| Vercel `find-skills` | 锁定上游，原文件随包。 |
| Anthropic `pdf`、`frontend-design`、`web-artifacts-builder` | 锁定上游，原文件、必要资源和许可一并随包。 |

三种模式在空配置、空项目验收中各显示以上七项；这不是对已启用的项目或用户自选技能设白名单。各模式使用 PAIR 独立的共享技能根，不自动扫描其他 Agent 的全局共享技能；项目与 PAIR 自选技能的优先级保持不变，同名时以实际选中来源为准。这个隔离只作用于技能，不改变全局或项目 `AGENTS.md`；也不删除既有技能或会话。随包上游脚本不会在构建或首次启动执行。

[回到启动与发布验收](run-and-release.md)

### 产品账号与模型账号的边界

当前个人模式 PAIR 不需要产品账号登录：未登录状态隐藏产品登录入口，左下角直接显示设置。已登录的历史账号保留账号状态和退出动作，不删账户数据、不移除 DSH 底层 account/watch 服务。GitHub Copilot、Azure OpenAI（Microsoft Entra / 可选本机 Azure CLI）等模型供应商的独立账号认证不变。当前 Web 已关闭原 DeepSeek 产品凭据 onboarding；不把供应商访问令牌当作 PAIR 用户身份。

如将来确有团队身份或共享权限需要，另行设计 Microsoft Entra 产品 SSO：使用企业批准的独立 app registration、tenant/client ID 和精确允许的回调地址，按 [Microsoft OIDC](https://learn.microsoft.com/entra/identity-platform/v2-protocols-oidc) 与 [授权码 + PKCE](https://learn.microsoft.com/entra/identity-platform/v2-oauth2-auth-code-flow) 及合适的 MSAL/平台类型建立产品身份、校验 ID token 和本地会话；公司 App consent/Conditional Access 由企业策略决定。模型 API 的 access token 或 CLI 当前会话不会自动授予产品身份。此处仅说明后续架构，不注册企业应用或实施 SSO。
