# 独立组件构建 / Component releases

PAIR shares one source tree; each Cordis extension has its own package name, version, supported host ABI, tests and artifact. The host is updated only for a dependency or contract change, not by copying a new plugin into a sealed install.

| Component | Source | Qualification focus |
|---|---|---|
| Canonical model provider | [Provider SDK](../../plugins/llm-provider/) and [host composition](../../packages/host-integration/provider/) | Owner-only model settings, credentials, discovery, inference route, saved routes and profile lifecycle |
| Document runtime and KB Lite | [Toolbox](../../plugins/document-processing/) and [KB Lite](../../plugins/kb-lite/) | One shared document runtime; retain original KC source, upstream capabilities, library data and references |
| Meetings | [Plugin](../../plugins/meeting-notes/) | Capture consent, session lifecycle, preservation of recordings and deliberate provider use |
| Skills and connectors | [Plugin](../../plugins/skill-center/) | Catalog, scoped credentials, permission checks, assets and data retention on update |

Use the native plugin manager with a fresh profile to test install → cold start → independent update → uninstall on each declared host. Preserve user data, settings, roles and permission prompts. Rebuilds with changed bytes require a new artifact identity. An add-on next to stock DSH is not proof a built-in package has migrated to profile ownership.

For a local historical archive, `npm run plugin:candidates -- list` lists its immutable identity; `npm run plugin:candidates -- verify <id> <exact-archive>` checks size and SHA-256 without network, install or launch. [The archived identity extracts](../../distribution/cordis/historical-artifact-identities.json) contain reviewable non-sensitive fields, not the original operator evidence, nor a current Community download feed. `node --test tests/pair-plugin-candidates.test.mjs` checks them. Publishers must produce separate evidence for **current** code; see [release gates](release-engineering.md).
