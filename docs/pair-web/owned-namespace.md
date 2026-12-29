# PAIR 自有模块命名及原生组合

此变更仅针对当前 **源码 Web 0.3** 组合。基线 `3f5cf8d`；DSH 锁定 RC.4，Provider 发布基线及 Pi 工厂摘要不改。本项不是大规模重构，不发布 npm 包，不切换现用服务。

| 原包名（历史载体） | 当前 PAIR 源码包名 | 保持不变的产品入口 ID |
| --- | --- | --- |
| `@deepseek-ai/dsh-pair-brand` | `@pair/brand` | `pair-brand` |
| `@deepseek-ai/dsh-pair-skill-center` | `@pair/skill-center` | `pair-skill-center` |
| `@deepseek-ai/dsh-pair-meeting-notes` | `@pair/meeting-notes` | `pair-meeting-notes` |

源码包声明为 private，repository 指向 PAIR。所有真实上游依赖保留原名、锁定版本、许可；`@pair/agent-factory` 和 `@pair/llm-provider` 已属于 PAIR 命名空间，本项不改其协议。PAIR Web CLI 的实际生成清单使用源码层独立的 `source-dev/product-package.json`；旧载体清单不再作为源码入口依赖。

构建时 CLI 和 Cordis 配置只解析新包名，客户端使用 DSH 原生 ModuleLoader 编译出对应的新模块 ID。保留 Cordis 插件 ID、服务及 HTTP/远程调用契约、资源 URL、目录和数据结构，尤其 `pairSkillCenter` 服务、工程内容、会议记录数据目录以及品牌的原有主题贡献 owner marker（该字符串不是包导入路径）。不增加第二套宿主或双挂载。仅更换 package module ID，浏览器代码随此次构建重新加载。

RC.4 的 ClientModuleRegistry 要求请求包名与最近的 `package.json` 的 name 匹配；单纯旧名链接至新包会使浏览器插件发现失效，因此不创建该类别名。内置入口用稳定 ID 按本次源码层组合；不自动修改用户配置，不同时安装两份。现有常规启停修改以稳定 ID 表达，不能仅因为包名更换就重写。

### 仅有自建旧包名引用时的一次性显式迁移

DSH RC.4 的合成顺序是 bundle → profile 用户 patch → home 用户 patch → CLI overlay；具体见上游 `apps/cli/src/profile-boot.ts`、`packages/boot/app-boot/src/profile-context.ts`。上游 `vendor/include/src/patch.ts` 的 `insert` 会追加真实条目而非按 ID 去重；非 insert 的 `name` 字段是匹配条件而非重命名操作。因此旧包名不能全局字符串替换。

1. 仅在确认需要迁移并取得用户同意后，正常停止对应实例，冷备并在新副本核查 `$DSH_HOME/profiles/web/cordis.patch.yml` 与 `$DSH_HOME/cordis.patch.yml`；同时查看该 profile 的 `package.json` 中是否有这三个旧包名的显式依赖（不要直接从 npm 安装本项目 private 包）。无明确旧包名则不修改。
2. 对实际 YAML 条目区分已有 `id` 启停/配置覆盖、带旧 name 的匹配条件、显式 insert：只针对表中三个包名审阅。普通 ID-only 配置不改；旧显式 insert 若会与新版内置 feature 重复，先确定其自有配置确实需要保留并获得同意后，移除重复 insert、以单独已审阅的 override 保留必要配置，不能再挂载第二实例。旧 name 匹配条件仅在实际目标及合成顺序已核对时更新；注意内置 PAIR 条目由 CLI overlay 后置插入，并不是每个用户层 override 都会生效。勿触碰其他包名、ID、凭据或业务数据。
3. 使用上游实际 patch composer 核对最终树中三项各只有一个新包名及其稳定 ID，没有旧 package module 和新增权限；在该副本上完成真实 UI、状态/数据保持与正常退出验收，失败则恢复冷备副本。此项当前只核对了上游源码规则，尚无用户自建旧名配置的实测迁移。

两份旧工程/会议 overlay 与历史 `composition/product-package.json` 原样保留；历史发行物的既有摘要不重写。当前源码层内的独立两份 overlay 仅变更 name 字段，原配置与 ID 字节等价。旧构建目录与本次源码候选不能混用，按现有 doctor → prepare → start 在新空目录构建；回滚使用原提交及对应原构建目录/原 profile 的完整冷备副本，不在同一活动 profile 混跑两个宿主。

## 已验证与剩余门槛

- 基线默认源码测试 18 通过、4 项需要额外环境的测试跳过。新增断言先因旧名与旧 overlay 失败；改动后默认源码测试 19 通过、4 跳过；受支持 Node 24.22.3 重跑为 21 通过、2 项额外源码环境检查跳过。
- 2026-12-23 Mac ARM64 / Node 24.22.3，使用此前已验收的 7509216 构建依赖作只读 RC.4 donor，仅在独立目录构建三个真实 Cordis 组件（不暴露给 donor），冻结 idb-keyval 离线安装。锁摘要及原生 client 编译 preset 在构建前后均保持相同。
- 编译后导入三个 Host，读取三个实际 ModuleLoader 注册键，验证 32 个工程目录路径、25 个连接器图片校验值、品牌 manifest/favicon HTTP handler。无服务启动、浏览器或账号/模型访问。
- 以上是组件级候选验收；当前提交仍需在合并 Provider 等并行改动后独立完整 prepare，以及真实 Mac/Windows 启动、三个页面正常交互和历史用户配置兼容性复验。不得把组件检查当作整产品交付。
