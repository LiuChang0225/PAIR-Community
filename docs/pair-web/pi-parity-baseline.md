# PAIR Web 0.3：Pi 基线验收台账

测试候选：PAIR `4e4cefedcb9d4f7670a5a6f73e7405031ed523b0`，运行源码与发布的 `6544237` 相同（之后只有文档）；DSH `741a7ae1a55f760398cf93ae3fd9dbd97cb07e90`，Provider `b74294ba2b8f32532db2897516d0818ef3b19132`，Node 24.22.3。验收只走 PAIR 原生入口，不运行原版 DSH Agent Loop；不更换部署、不使用现有 profile。

更新：跨版本状态、技能范围与已通过／未通过分项见[Pi 基线验收矩阵](pi-native-acceptance-matrix.md)。本页保留原候选证据。

## 适用基线：找到入口，不等于通过

从固定 DSH Git 对象读取 `packages/bundle/web-app/cordis.patch.yml`、`web-app/presets/{standard,ptc,cordis}.patch.yml`、`base` 和 `sdk-minimal` 组合。再按 PAIR 的[组装脚本](../../apps/pair-web/composition.mjs)核对实际覆盖、复用或替换。此表是首轮功能索引；仍须按平台／预设补齐可执行清单和实际操作证据。

| 功能组 | 原宿主／PAIR 接缝及验收动作 | 证据状态 |
| --- | --- | --- |
| 启动与默认预设 | 同源 Web 组合逐项解析唯一 Pi Factory。启动、隔离 profile、普通停止和端口释放。Standard／PTC／创造为新任务入口；不恢复新任务聊天／极简入口。 | 已核组装与 launcher 合成测试；同版实机见下。 |
| 工作区／文件／终端 | `workspace`、`api-workspace-controller`、`api-workspace-files`、`api-terminal-controller`；在普通入口选择已有临时目录，验证显示、读取、授权下的写入和拒绝外部路径；终端仅在适用预设与平台运行正常命令。 | 源码定位；Windows 选择器／登记未复验。 |
| 会话／任务／自动化 | `session-store`、`session-persistence-jsonl`、`session-controller`、`tool-schedule`／`ui-schedule`；建立、取消、重开恢复同一会话，只在隔离实例测试现有自动化入口和可撤销计划。 | 源码定位；同版 Pi 实际恢复和调度待验。 |
| 流式聊天／工具／审批 | `user-approval`、`ui-approval`、宿主工具注册及 PAIR 工厂；用核准小样本验完整回复、允许／拒绝／取消与已完成工具不重放。 | 合成检查不等于真实模型或前端审批。 |
| 附件／文档／笔记 | `client-file-upload`、`ui-file-drag`、`skill-office`，Standard 配有文档工具；实际用受控附件和对应文档技能，看是否从任务可见、上传失败是否明示。补查普通笔记是否属于该固定 Web 配置（会议记录不等于普通笔记）。 | 附件／文档入口已定位；原件处理、笔记范围待验。 |
| Skill／MCP | `skill-filesystem`、`tool-skill`、`mcp-manager`；宿主能力与 PAIR 研发目录分开。用本地受控样例验发现、安装或配置、实际调用、停用；测试连接不能当作实际调用。 | 固定基线发现能力、PAIR 目录及连接器模板；完整生命周期待验。 |
| 创造／插件 | 创造 `tool-cordis` 和 `plugin-manager/tools`、`plugin-market/tools`；先验证编写、本地验证、安装、实际使用、禁用；仅对已受支持的发布目标与权限验发布，不增加自动发布。 | 源码定位；执行能力及实际发布目标待核。 |
| PAIR 品牌／模型／会议 | 品牌、研发技能、连接器、会议插件与模型设置叠层；远程连接与反馈按基线隐藏；模型登录、会话选择、模型可达和真正推理分别验。 | 实机出处见下；会议实录／Azure 登录／Provider 实际推理不能由页面冒烟替代。 |
| Pair-KB | 普通原生 Web 组合不挂载 Standard owner；验收走独立 KB 接入步骤。 | 不纳入 Pi 基线通过数；不得使用预览模拟 KB 成功。 |

测试记录须标明实机／合成、候选 SHA、平台／预设、结果与未覆盖面。旧 Mac 和用户 Windows “可构建打开”是历史证据，不覆盖此候选所有功能。完整标准见[优化规格](optimization-spec-v0.1.md)与[源码验收](source-validation.md)。

## 本轮证据

- Mac arm64 工具链 `doctor` 通过，确认 Node/Git 和所选 SHA。
- 启动器、上游及 Provider 构建契约共 13 项通过（Provider 第 4 项用独立已编译的同锁 DSH donor 和授权 Git 对象复跑，按受审摘要核对 7 个输出）。这是构建契约，不是模型或登录验收。
- Mac arm64 源码构建真实通过：从 SHA 匹配的官方 DSH 存档、冻结 pnpm 锁和已有缓存复现，不复制旧运行环境；九个宿主／客户端构建门槛均通过。Pi Mac 变体、Provider 和三个 PAIR 插件已构建并满足启动检查。普通联网准备曾在 npm 元数据／证明请求超时，改用受支持的本地来源与缓存路径，未关闭校验；此结果不证明首次联网下载正常。
- 实际原生 PAIR 页面（Chromium，独立空 profile）：研发技能 32 项、连接器模板、会议空态、三个默认模型提供商及添加 OpenCode Go 均打开；远程和反馈未显示，页面无未捕获错误。零模型调用、正常退出且端口释放。验收回执及五张页面截图在固定 SSD QA 证据目录，未作为正式部署或 Windows 验收。
- 同候选的隔离 QA 重开：自动化任务页真实显示空列表（没有已开启的自动化任务），未创建计划。后续脚本的严格「新会话」角色定位未命中，因此本轮不判定创建／恢复成功，也不据此判定产品缺陷；下一次从可见前端核对实际控件。未测：真实模型、工具审批、会话恢复、工作区登记、Windows、Pair-KB。

### 可见 Mac 实机补验（同一 4e4cefe，独立 QA）

- 实际 Chrome 选择 Standard／PTC／创造，切换 PTC；只读权限可见。不以入口可见代表执行权限已经通过。创造模式仍显示 DSH 文案，已另做狭窄源码修复（未部署到本次测试入口）。
- 选择器实际启动 macOS 原生目录面板；工程师通过前端登记一个空测试目录，正常重启后仍保留。Windows 选择器、权限拒绝和路径异常未验。
- 添加 OpenCode Go 后，会话模型入口按提供商／模型两级选择；二级列表可见 DeepSeek V4.1 Flash 1017，并通过已获准 Go 路由实发一条不使用工具的合成提示，约 3 秒返回 `PAIR-GO-OK`，1 轮／1 步，无工具和重试。证明该路由实际推理，不能代验工具、恢复或企业接入。
- 百炼 `qwen3.8-flash` 已从同一真实 UI 发出请求，目标获准主机返回 HTTP 400 `Arrearage`。到达服务已验证，成功推理未通过（账户状态待解决；不重试、不改变套餐或费用）。两条路由先通过已批准的本机环境变量引用绑定，不记录凭据、完整地址或请求标识。
