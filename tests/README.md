# 测试入口

根目录 `npm test` 运行当前产品快速契约检查（入口、宿主补丁、Provider 和产品目录、语音、发布来源）。这些检查不启动用户产品，也不证明真实系统交互。

- `packages/agent-factory/factory-repro.test.mjs`：带固定编译依赖的两种 Factory 字节复现。
- 根 `tests/`：独立运行闭包、制品、安装载体、归档/分发测试；原生 CI 按目标平台执行。
- `npm run test:standard:source`：尚未挂载的 KB Standard 连接层契约，不代表 P2 已完成。
- [源码和真实平台验收](../docs/pair-web/source-validation.md) 与 [发布工程门禁](../docs/pair-web/release-engineering.md)：分别记录源码、UI、真实功能、制品来源。

不要使用当前个人资料或企业账号做未经批准的测试；合成数据不冒充真实云端、原生系统或企业部署验收。
