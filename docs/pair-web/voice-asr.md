# PAIR 语音输入：Qwen AI 与显式本地识别

此项为 DSH RC.4 原生 Web 的源码候选，不是实机或云录音验收。沿用 DSH 可选语音输入插件、录音、会话草稿插入、取消和授权边界；不重做媒体层。

- 云端语音识别使用 PAIR 共享 Pair-LLM-Provider 服务 `pairQwenAsr`，Qwen AI 的模型设置独立配置语音识别模型 `qwen3-asr-flash`，浏览器只读取状态、公开模型名与不含凭据的 opaque generation。没有额外 Key、账号或云服务选择，不再跳到 DeepSeek 登录。缺配置时提供原生设置 → 模型入口，不返回模型凭据。
- 录音开始捕获原生 provider ID、language 和可选 generation；Qwen 必须为当前 generation，经过 speech Remote → resolve → transcribe 原样传递。若设置、模型、凭据或服务变化导致 generation 失效，拒绝提交；不能把旧录音发送到新配置。原本选定本地 SenseVoice 的用户保留本地识别；新版默认 Qwen，旧 auto 偏好仅解析 Qwen，不做任何服务间自动回退，旧显式 DeepSeek provider 不再注册。云录音明确提示发送至 Qwen 并计费；本地选择需要用户明确操作。
- 原版语音输入 bundle 保持其已有入口与可管理生命周期，使用 PAIR 接入实现的 Qwen registry 行；旧 DeepSeek 包可作为上游固定依赖留在构建闭包，未挂载。原版 experimental 朗读在 PAIR 官方列表及推荐隐藏，管理入口拒绝启用，最终产品层禁用已存在的四个朗读相关行，不修改用户 profile、历史或本地数据。
- 只采用经验证的 RC.4 源码 patch 和前后 SHA-256，顺序在 existing settings-trim 后；新桥接文件另锁摘要，重复执行需全链一致。所有八种原有语言的相关云端配置、配置错误和隐私提示改为 Qwen，删除旧指南链接及过时预览。旧发行锁及历史载体不改。新来源清单包含 voice lock 与 bridge 摘要。

验证：使用受支持 Node24.22.3 的合成桥接测试（无服务/无云语音），覆盖缺配置、成功转发、失效 generation、取消、异常脱敏和状态竞争；使用已验收 RC4 donor 的精确源文件副本实际应用 25 文件 patch，复验再次应用及锁定桥接源。后续在同一集成候选完成原生 build、实际可选插件启用/关闭、设置跳转和 UI、录音生命周期及有授权的非私有音频实测之后，才可声明运行验收。
