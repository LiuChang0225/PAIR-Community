# Qwen AI 云端语音输入（候选接入）

**目的**：PAIR 原生输入框完成录音后生成可编辑文字，不是会议实时转写、不改变 Agent 引擎，也不把音频发送给普通聊天模型。

## 设置与职责

- **设置 → 模型 → Qwen AI**：仍使用既有、受准入限制的百炼端点和 API Key 引用；同一页面增加“语音识别模型”，默认并仅支持此次已核对协议的 `qwen3-asr-flash`。不在常规对话模型列表中提供该 ASR 模型；其他协议的语音模型不按名字猜测兼容性。
- **插件 → 语音输入**：复用原有麦克风、识别服务/模式、语言选择和本地 SenseVoice 准备状态。Qwen 云端由 Provider 的窄 host service 负责，语音插件不接触 API Key。未配置 Qwen 时提示配置模型页；不要求新的 DeepSeek 帐号。启动/查看设置不发送音频。
- **会议记录**当前采用另一条 `fun-asr-realtime` WebSocket 流式转写链路，保留原功能，不在本次短录音改造中混合协议/凭据。
- 云端请求只使用保存的 Qwen 允许 HTTPS 端点、角色与凭据引用。模型保持专用于识别；只把用户明示录音提交后的完整 WAV 发送到同一兼容端点的 `/chat/completions`，带 `input_audio.data` 和 Base64 Data URI，非流式返回 `choices[0].message.content`。传输不支持 Token Plan 端点，不接收任意 URL，不自动重试或跨服务发送。 录音开始时保留不含凭据的配置代际标记；端点、模型或凭据发生变化时在发出请求前拒绝旧录音，提示重新录制，不把上一工作空间的录音重定向给新工作空间。参考[官方 Qwen3-ASR HTTP API](https://help.aliyun.com/zh/model-studio/qwen-asr-api-reference)及[非实时识别模型与限制](https://help.aliyun.com/zh/model-studio/non-realtime-speech-recognition-user-guide)。保留原 DSH 的 4 MiB/120s/16kHz PCM16 单声道录音边界，比服务限制更保守。
- TTS 朗读插件不属于本需求，隐藏入口且 PAIR 运行组合禁用，保留历史资料。无需删除 DSH 历史源码。

## 验收边界

Provider 新增的 host-only transport 用合成 WAV/注入 mock 响应覆盖端点、模型、缺失和无效凭据、拒绝越界、错误脱敏、取消和超时、单次请求、大小/格式限制及无 fallback。PAIR 通过与固定 RC4 donor 的原始摘要对应的重新组成验证实际 native adapter、Models UI、8 种界面语言及新旧锁；离线模块 staging 复用已审定 DSH 原生依赖，不能等同于真实录音、浏览器试验、真实云服务或当前入口的验收。

完整发版前，需在经批准的候选中观察 Settings/Qwen ASR 字段、插件的无 DeepSeek 配置指引、读 aloud 不出现且旧配置不能偷偷启动、原生浏览器录音/取消/插入且不自动提交、无授权或端点不适用时明确失败。实际百炼调用需另以获准账号和测试录音执行；不要采集真实用户麦克风或从现用 profile 借用凭据。Provider 当前 pin 为本地候选，只有确切输入发布并复核后续 PAIR 才能使用已发布远端锁。
