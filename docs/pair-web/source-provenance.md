# Source provenance

PAIR Community maintains original integration code under [MIT](../../LICENSE). It is **not** a claim that PAIR wrote the host, model SDKs, knowledge compiler or third-party skills. Keep their original notices and dependency provenance in source and redistributed binaries.

| Layer | Reference | Treatment |
| --- | --- | --- |
| Host | [DSH 0.4.0-rc.1](https://github.com/deepseek-ai/deepseek-harness/tree/a27af8b2726eccfcbdbffc1c79b5100248bb81bc), exact tree and mode inventory in [dsh-origin.json](../../vendor/dsh-origin.json) | Original DSH tree is kept pristine. PAIR adaptations are separate in [patches/dsh](../../patches/dsh/). |
| Execution | [Pi v1.12.0](https://github.com/earendil-works/pi/tree/145f6b3a1f9239e82e587ad60a17290227ae1b55), [Factory notices](../../packages/agent-factory/licenses/THIRD_PARTY_NOTICES.md) | PAIR adapter, not a second implementation of the Pi engine. |
| Model access | [Provider source](../../plugins/llm-provider/), [host integration](../../packages/host-integration/provider/) | PAIR-authored routing and integration are MIT. Copied adapters/SDKs retain their notices. No real tokens, model access grants or account details are part of the source. |
| Knowledge | [KC v1.4.7](https://github.com/GoogleCloudPlatform/knowledge-compiler/tree/d79386923d6ada7de9c1deb3a5ae93e5a688bd59), [component notice](../../plugins/kb-lite/NOTICE) | Original source retained with Apache-2.0. PAIR supplies the Cordis interface and UI. |
| Product features and tools | [Native plugin sources and notices](../../plugins/SOURCES.md), [default skills](../../skills/default/THIRD-PARTY.md) | Distinguish original code, imported skills, borrowed UI, third-party artwork and ordinary registry dependencies individually. |

When updating a component, record the exact commit or integrity value, original path, applicable license, changes made and test result. Do not use a private package, old platform binary or personal profile as an undeclared public build input. Source integrity and platform installation compatibility are separate checks.

Default skills retain the exact upstream file content reviewed at their pinned revisions; one local PDF helper has a differing executable-mode bit. Do not describe those modes as identical. The public connector illustrations are original, tool-category artwork; model-family glyphs have their own [MIT notices](../../plugins/brand/assets/models/SOURCES.md).
