# PAIR 模型配置前端参考

直接用浏览器打开 [index.html](./index.html)。不需要安装依赖或启动服务。四个平台、连接结果及模型数据均为离线示例。可切换服务商、模拟配置成功或失败、检查连接、设置新会话默认模型。

[接入代码与公司实机验收](./INTEGRATION.md) · [可接在应用设置菜单后的宿主示例](./model-settings-host.mjs)

## 一个界面，两处使用

PAIRNEW 的「设置 → 模型」与独立引用的设置页共用同一布局、字段、操作与状态。复用宿主组件主题和布局，不复制第二套设置逻辑。只提供 GitHub Copilot（GitHub 组织账号）、Azure OpenAI（公司 SSO、获批资源/部署）、千问百炼（API Key）和 OpenCode Go（API Key），不添加其他平台或自定义服务商入口。

- 服务商列表显示各自的连接状态，详情只显示当前平台需要的字段。
- “已配置”不等于实际完成推理。连接配置、测试结果与新会话默认分别展示；失败不清掉已保存配置。模型显示可读名称与确切 ID，选默认不改现有会话。
- 管理字段放在高级设置；生产中仅显示用户可用的操作。密钥交由宿主管理，已保存值不回显，不写入浏览器持久存储。

## 替换示例数据

宿主负责读取四个平台的状态和模型目录、打开授权/凭据配置、提供独立的连接测试，以及保存新会话默认值。Provider 的 Node 接口供应状态、目录和推理；现有 HTTP 示例的 POST /v1/text/stream 是推理接口，不是模型设置接口。本页不要求 Provider 新增 HTTP 路由。将本示例的局部状态与按钮回调替换为应用现有的同源接口或受信任 IPC。实际连接测试用明确的按钮触发，若走最小实测请求，只发给选定的已授权平台，不回退到其他平台。

## 对照

- Mac 上的 DeepSeek Harness「Settings → Models」：紧凑页面、按服务商展示连接字段、密钥不明文回显；[DSH 源码说明](https://github.com/deepseek-ai/deepseek-harness/blob/9c2670d3bce5275e0d1610272958121af87787bb/packages/client/ui-settings-models/README.md)。
- Mac 上的 Cherry Studio「Settings → Model Provider → Qianwen」：左列选择，右侧配置；Model Check、Models、Default Model 分开；[Cherry Studio 官方说明](https://www.cherryai.com.cn/docs/zh-cn/pre-basic/settings/providers/)。
- [VS Code 官方模型说明](https://code.visualstudio.com/docs/agent-customization/language-models)：聊天中的模型选择与设置中的模型管理分开。

## 最小验收

检查四个平台切换、一个成功和一个失败状态、新会话默认值变化且不改现有会话。接入产品后，再验证一次真实授权与正常模型调用；不在原型中重复后端测试。

