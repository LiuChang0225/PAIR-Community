# Community 模型适配器

本目录构建 PAIR 的标准 Cordis 模型适配器。社区候选包为 `@pair/llm-provider-canonical@0.4.0-community.1`，上游是公开的 DeepSeek Harness 0.4.0-rc.1 与 Pi；它不替代 Agent 工厂。源码和构建不需要模型账号、GitHub 私有仓库凭据、旧安装包或企业配置。

## 构建输入

- 本仓内 [verified-source-mirror](verified-source-mirror/) 保存固定的 12 份 PAIR 自有配方输入；[source.lock.json](source.lock.json) 和 UI 锁逐项验证路径、数量、字节和摘要。`PAIR_PROVIDER_SOURCE` 和外部来源覆盖被明确拒绝。
- [plugins/llm-provider](../../../plugins/llm-provider/) 提供社区源码；[canonical.lock.json](canonical.lock.json) 绑定输入、生成内容及唯一归档，[canonical-payload.lock.json](canonical-payload.lock.json) 记录每个交付成员的路径、大小、模式与 SHA-256。
- 使用上游原版 `@deepseek-ai/dsh-llm-pi-ai@0.4.0-rc.1` 构建的适配器及固定 TypeScript、新鲜 npm 完整性锁中的 Pi AI 1.12.0 和 Azure Identity 4.13.1。无需另开推理进程。不能从用户应用目录取构建物代替。
- PAIR 自有代码为 MIT；DSH、Pi、Azure 等第三方代码遵循各自署名与条款。归档内提供 PAIR/上游通知和三份 Pi 上游许可证副本。仓库级 MIT 不授予第三方软件额外权利。

## 检查

用 Node 24.22.3 运行：

```sh
node --test packages/host-integration/provider/provider.test.mjs \
  packages/host-integration/provider/canonical-runtime.test.mjs \
  packages/host-integration/provider/canonical-archive.test.mjs
```

设置 `PAIR_PROVIDER_INPUT_MODE=mirror`、`PAIR_PROVIDER_TEST_UPSTREAM`（从固定公开输入构建的 DSH 工具目录）后可重生成 Host、Models UI；设置对应的 `PAIR_CANONICAL_PACK_VERIFY_STAGE` 可重打实际归档，未提供时这些额外检查会明确标记为跳过。Windows 安装、企业 SSO、MFA、模型实推与候选包是否能公开分发分别验收；源码复现成功不等于已发布。

## Current canonical Community source

The checked-in public mirror is the exact existing reviewed 12-file source set. No other PAIR repository is fetched by the current build. The current public canonical prerequisite is rebuilt from these source inputs, the pinned upstream adapter, and locked dependency islands. Its public MIT source metadata and original upstream notices are preserved. The paired current Models/Provider source packages have a separate exact canonical cohort. Neither this source build nor those package bytes authorize installation, production activation, npm publication, or redistribution of third-party binaries. See [Community scope](../../../docs/architecture/community-enterprise.md).
