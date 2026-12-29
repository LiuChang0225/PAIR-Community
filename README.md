# PAIR Community

PAIR 是一个运行在本机的 AI 工作台。你可以打开一个工作目录，在同一段对话中使用模型、文档技能和知识库，也可以用独立插件扩展会议记录和工程工具。默认不提供任何模型账户。

**版本身份：** 这份社区源码是 `pair-community-source@0.4.0-community.1`。Windows 构建沿用 `0.4.0-rc.3` 宿主兼容基线，不代表原版 RC3 升级包。现阶段只支持隔离测试，不支持从旧版迁移个人数据，也没有发布社区版安装包。

## 从哪里开始

- **想了解组成**：应用入口在 [apps/pair-web](apps/pair-web/)，宿主使用 [DeepSeek Harness / Cordis](vendor/dsh/)，Agent 执行适配使用 [Pi Agent Core](packages/agent-factory/)。[模型 Provider](plugins/llm-provider/)、[KB Lite](plugins/kb-lite/)、[文档工具](plugins/document-processing/)、[会议记录](plugins/meeting-notes/) 和[技能与连接器](plugins/skill-center/)在同一仓库分别维护。
- **想开发或验证**：克隆本仓库，使用 Node.js **24.22.3**。下面是源码契约测试，不启动产品、不登录模型账户。详见[贡献指南](CONTRIBUTING.md)。

  ```sh
  git clone https://github.com/LiuChang0225/PAIR-Community.git
  cd PAIR-Community
  node --test apps/pair-web/repository-layout.test.mjs
  ```

- **想安装**：请看[本仓库的 Releases](https://github.com/LiuChang0225/PAIR-Community/releases)。源码与平台安装包分别验收。没有标明平台、版本、校验摘要和安装说明的制品，就不应当作正式安装包；不要用本源码快照直接覆盖在用的安装或个人数据。

## 组件边界

| 部分 | 职责 |
|---|---|
| [产品装配](apps/pair-web/) | 工作区、会话及插件的配置与接线 |
| [模型设置与适配](packages/host-integration/) | 连接经用户授权的模型，不替代 Agent 执行引擎 |
| [KB Lite](plugins/kb-lite/) | 基于 Knowledge Compiler 1.4.7 的 Wiki 和图谱集成；保留上游技能和工具 |
| [其他原生插件](plugins/) | 独立的 Cordis 包，在兼容宿主上安装；兼容性与版本由各包验收 |
| [上游源码](vendor/)、[宿主补丁](patches/dsh/) | 固定的 DSH 0.4 RC1 源码与 PAIR 适配分别保存，不混作原创 |

## 许可与数据

PAIR 自研代码使用 [MIT 许可](LICENSE)，**只适用于 PAIR 自有部分**。DSH、Pi、KC、随附技能和依赖保留各自的许可证；具体见[第三方说明](docs/third-party-notices.md)与[来源登记](docs/pair-web/source-provenance.md)。第三方名称用于说明兼容性，不代表背书。仓库不提供企业流程、模型凭据、用户会话、知识库或账户授权。
