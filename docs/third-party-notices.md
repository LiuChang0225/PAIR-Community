# Licenses and third-party notices

The [root MIT grant](../LICENSE) covers only PAIR-authored software and documentation. A package marked `private: true` is not intended for npm publication; that flag does not change the source license. Third-party code, assets, content and generated dependencies do **not** acquire a new license from the root declaration.

| Component | Source and notice to retain |
| --- | --- |
| DSH host, Cordis integration and UI | [Frozen upstream identity](../vendor/dsh-origin.json), [DSH MIT](../vendor/dsh/LICENSE), [upstream third-party notices](../vendor/dsh/THIRD_PARTY_NOTICES.md); copied UI retains its [original notice](DSH-UI-LICENSE.txt). Upstream dependencies may carry different terms. |
| Pi Agent Core / Pi AI | [Agent Factory notices](../packages/agent-factory/licenses/THIRD_PARTY_NOTICES.md) and [Pi MIT](../packages/agent-factory/licenses/PI-AGENT-CORE-MIT.txt). |
| Model adapters | Original PAIR contributions are MIT; DSH and Pi notices remain in the [canonical adapter notices](../packages/host-integration/provider/canonical-notices.txt). Bundled npm libraries, including the Azure SDK, retain their own notices. |
| KB Lite | PAIR integration is MIT; [Knowledge Compiler](../plugins/kb-lite/vendor/knowledge-compiler/) retains [Apache-2.0](../plugins/kb-lite/vendor/knowledge-compiler/LICENSE), [notice and provenance](../plugins/kb-lite/NOTICE). |
| Document toolbox | PAIR wrapper is MIT. Python libraries, any native tools and platform runtimes shipped in a binary require their own notices; see [toolbox notice](../plugins/document-processing/NOTICE-standard.md). |
| Skills and connectors | [Default skill licenses and individual terms](../skills/default/THIRD-PARTY.md); [engineering plugin sources](../plugins/SOURCES.md), [Matt Pocock's MIT notice](../plugins/licenses/mattpocock-skills.MIT) and the [meeting notices](../plugins/meeting-notes/notices/README.md). |
| Model-family glyphs | [LobeHub's source record and MIT notice](../plugins/brand/assets/models/SOURCES.md). Model, tool and vendor names are identifiers; no endorsement or rights to their trademarks are implied. |

This map describes the source tree. A binary distribution also needs notices for the exact package versions, transitive dependencies and runtimes actually shipped. A recorded URL alone is not a redistribution license. Do not infer approval to ship a binary from the source license.

## Optional upstream distribution boundaries

The frozen DSH [upstream notice](../vendor/dsh/THIRD_PARTY_NOTICES.md) describes separate terms for Claude Agent SDK/Claude Code platform payloads and an exception applying to the original upstream project. That exception is not PAIR's grant. Do not bundle those proprietary payloads in a Community binary without a separate redistribution basis. Similarly, LibreOffice/LibreOfficeKit components carry their own MPL and associated source/notice obligations; inspect and satisfy those for each exact binary. A user or enterprise may separately configure authorized services; that is not permission to distribute a supplier's binary.
