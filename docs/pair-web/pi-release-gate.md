# P4a：PAIR Web 0.3 Pi 发版门禁（当前第一阶段）

这是当前 Pi 版的明确发版流程；P2 Pair-KB 集成、P3 多引擎和后期 P4b 制品/依赖体积优化另行验收，不作为 Pi-only 发行特性宣传。本文不是已发版回执。

## 一、选定候选与唯一产品版本

PAIR 版本和 DSH 版本分开。PAIR 候选使用显式、不可重用的 `pair-v0.3.0-rc.N`（N 从已有标签核对后选定）；正式稳定版候选才使用 `pair-v0.3.0`，不能因 DSH 自身为 rc.4 就写成 PAIR rc.4。同一个标签只能对应一个通过验收的 Git commit；失败候选不得移动已发布标签。当前源码包版本为 0.3.0，DSH 锁是 RC4 完整 SHA，Provider 是独立已发布的 host/UI 源码锁；后续版本由 lock 实际内容决定。

从已经完成 P0/P1 合并与审查的干净 checkout 生成确定性来源身份。输出放在独立的验收证据目录，不把含自身 commit 的生成文件再提交到该 commit：

```sh
node scripts/pair-release-manifest.mjs source pair-v0.3.0-rc.1 > /path/to/evidence/source-identity.json
node scripts/pair-release-manifest.mjs verify /path/to/evidence/source-identity.json
node --test tests/pair-release-manifest.test.mjs
```

版本号仅示例；最终须经现有标签核查。PowerShell 在本机合规的 Node 24.22.3 环境可运行同一脚本及本机证据路径（使用不转码的 UTF-8 文件写法）。验签检查使用的是 Git 提交原始锁字节，不受 checkout 换行转换影响。脚本不请求模型、不读取环境凭据、不联网、不创建标签、不构建或发布。

**身份一致不是验收通过。** 来源清单只记录 PAIR commit、DSH tag/commit/冻结锁、Provider 已发布 ref 与同一 UI/host revision、活跃组合与两个工厂输出锁摘要，用于对比同一候选。它不会证明远端 Provider ref 可达、实际编译产物、实际 Windows/macOS 或企业登录；后续应另在授权的 Git 环境核对两个私仓的只读可达性。拒绝 local-only Provider 候选；不能用私有未推送工作区代替可发布依赖。

## 二、同候选构建和真实使用，逐平台判定

2026-12-24：运行时 `757e21c`、rc.1 一键载体 `8ef9258` 与带官方 Node 的 rc.2 一键载体 `9cd2f7c` 的实际证据见[运行与候选验收](run-and-release.md#用户运行候选)。本次仅拟内部私有预发布，不宣称正式稳定版；以下完整门禁用于后续稳定发布。Windows 公司设备、企业身份、真实 OS picker、跨版本升级/回滚、麦克风与完整业务功能尚未闭合。

保留现有源码启动方式：`node scripts/pair-web.mjs doctor`、`prepare`、`start`。首次准备需要两个 PAIR 私仓的正常只读授权、DSH 官方固定 commit 和 npm/pnpm 指定的注册表；已有准备目录启动不重新拉取 DSH。不要记录 API key、模型凭据、Git 凭据或完整本机登录链接；无需关闭企业端点安全规则、改变脚本执行策略、安装 VM、签名或额外安装器。受策略拦截时报告首个真实错误，由维护人/公司 IT 确认允许的路径。

当前 GitHub Actions check.yml 在 macos-14/windows-2022 只跑 doctor 和本地契约测试，10 分钟，不代表构建客户端/模型登录或完整平台验收。先把新 manifest 单元测试合入既有 source-check，保留权限 contents: read；私仓完整构建应使用另经审定的最小只读依赖访问方案，不在公共日志或构建产物保留授权。真正 build/release 任务另设合理时长、矩阵与隔离 runner；和源代码检查分开。

| 独立门禁 | macOS ARM64 | Windows x64 | 放行证据 |
|---|---|---|---|
| 源码身份、干净 prepare | 待本候选实测 | 待本候选实测 | 完整 SHA/Node/pnpm；实际 build log 脱敏摘要；原生输出校验 |
| 原生 Web 及三页/模型视觉 | 待本候选实测 | 待本候选实测 | 真页面，品牌/favicon/模型标志/用户气泡，技能/连接器/会议与设置 |
| 工作区/会话/工具 | 待本候选实测 | 待本候选实测 | 本机原生目录选择及登记，流式、审批/拒绝、取消、保存恢复、无工具重放 |
| Office/Skill/MCP/Creator/自动化 | 待本候选实测 | 待本候选实测 | 对应 DSH 固定版功能的实际操作，插件安装、调用及停用；既有功能与批准差异逐项记录 |
| 模型身份及真实推理 | 按获准路线实测 | 按获准路线实测 | 区分登录成功/路由可达/实际推理；已知 Windows 工作区和 Azure/Copilot 问题先复现，不能拿模拟测试当登录 |
| 退出、升级、回滚 | 待本候选实测 | 待本候选实测 | 前台 Ctrl+C 正常退出/端口释放；新旧版本恢复验证，使用无私料隔离 profile |

### Windows P0：Azure CLI 本机入口与公司身份另验

1. 在同一个实际使用 PAIR 的 Windows 用户帐户和合规终端中，先只检查公司已批准安装的 `az` 能否通过 `where.exe az` 找到（常见为 `az.cmd`），再执行 `az version` 记录脱敏版本和是否成功。不安装、不修改系统 PATH/PowerShell 执行策略，不要求先登录。如 CLI 缺失/不可执行，UI 要准确提示安装指导与默认 Entra 选项；不能把这个问题称为 Azure RBAC/模型问题。
2. 当前固定 Provider 源使用 Node `child_process.exec()` 的 shell 调用，Windows 下能按 [Node 24.22.3 官方 `.cmd` 文档](https://nodejs.org/download/release/latest-v24.x/docs/api/child_process.html#spawning-bat-and-cmd-files-on-windows) 通过 `cmd.exe` 正常启动 `.cmd`；不采用无法直接执行 `.cmd` 的 `execFile()`。探测只执行固定 `az account show --output json --only-show-errors`、`az version --output json --only-show-errors` 和定位命令，无用户输入拼接；SDK 获取令牌只接受已确认且严格校验的 UUID 订阅/租户之一。此为代码路径证据，不是 Windows 实测。既有 Mac 浏览器模拟 CLI 测试不能代替真实 Windows 壳调用。
3. 实际候选 PAIR Windows Models 中打开 Azure 认证方式，核对 CLI 入口的缺失、已装未登录、已登录账户状态；用户自行在公司授权流程完成登录，再核对所显示的账户/租户/订阅、明确确认、保存及重开、默认 Entra 保留。之后分别记录对实际获准 endpoint/deployment 的令牌获取、公司 RBAC/网络、实际推理；禁止把 `where.exe`/`az version`、模拟账户、目录可见或仅登录成功作为实际模型成功。

每个平台回执记录：来源身份 SHA256、平台/架构、同一候选 commit、测试时间、实际入口、通过/失败/未验/不适用及原因、脱敏证据文件 SHA256 和独立审核记录。 如存在下载制品，额外记录确切文件名/类型、平台、字节数、SHA256、压缩内容与原生运行入口，并对同一文件实际下载、校验、解包、启动、停止和端口释放。GitHub 自动生成的源码 ZIP、历史 donor 配方或单纯 CI 源码检查均不是平台可运行制品。尚未制作合格制品时明确只交付精确源码测试候选。仓库早期 Mac RC4 试验不能填到新的候选里，Mac 证据不能填到 Windows。关键项未完成或失败，阻塞正式 Pi 发布；仅预览可用的功能须明确标注。获准发布后再次核对远端依赖对象、manifest、git tag 对应 commit，并在 Release 上传对应来源身份与脱敏验收摘要；没有实际制品则仅发布源码，不能标成二进制已交付。

## 三、减少首次构建成本的下一步，不直接上传工作区

DSH RC4 的官方 `build:artifacts` 编译宿主库、Web 前端的必需产物；PAIR 先应用源补丁、Provider UI，再构建，因此“原版 DSH 已编译”并不总能作为可直接替换的 donor。官方 [release:pack](https://github.com/deepseek-ai/deepseek-harness/blob/22a53e17f6b4c38096bfa655da76c46f2f9887b3/scripts/release/pack.ts) 打包一个上游发行族的公共 npm 包并验证实际 tarball/manifest/阶段文档；不自动打出 PAIR 的完整产品。既有历史发行配方绑定旧 donor，不适合作为新版自动依赖。

最低风险顺序：

1. 此轮保持正常源码准备可用、精确锁与来源身份先行；批准的 pnpm store/Provider source cache 可用于减少重复下载，不把它承诺成可离线安装。RC4 上游归档锁为空，Windows 源归档有 Unix 文档链接问题，保持正常 Git 路线。
2. 独立试验按完整 PAIR commit + DSH/Provider/lock + OS/arch + Node/pnpm + 构建配置索引的 CI 宿主制品，先用现有受信 runner 构建；在另一干净同平台环境验证可重定位。禁止直接压缩整份开发目录 .pair-web、node_modules、profile、workspace 或依赖缓存，尤其不能带 .git、源码私有凭据和绝对链接。清点 Cordis singleton、客户端 manifest/动态模块、原生 worker、平台依赖和许可证；只使用正常获准的运行/依赖分发方式。
3. 只有经独立复核的不可变制品才可由普通安装/prepare 采用，验证文件 SHA256、字节数、来源身份、平台、兼容宿主；缺失、不匹配或无权限即停止并提示采用正常源码路径，不自动切换未验版本。不自动更新用户 profile 或启动服务。已实现原生精简闭包、重定位验证，以及 Windows 一键载体原生 runner 验收；完整稳定发布和实际公司分发仍需独立证据。
4. 发布后从 Git 标签读取同一来源身份、平台验收摘要、artifact digest/size（如确有制品）、许可证/SBOM；维护者再依据上游同步手册执行候选比较、适配、同平台验收、旧版回滚。用户资料与产物分离，回退仅走已验来源和备份恢复，不删/覆盖使用中的目录。

P4a 已完成双平台约 283–284 MiB 精简压缩运行候选；P4b 再评估功能扩展后的依赖与制品体积，避免删除真实所需能力。
