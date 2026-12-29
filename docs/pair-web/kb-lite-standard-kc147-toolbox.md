# KB Lite / Knowledge Compiler 1.4.7: standard-bundle candidate

**Decision: local macOS compatibility candidate; not a release or a replacement for the RC2 Windows runtime.** Two ordinary Cordis packages, not an installer or a second Agent stack:

| Component | Packed | Contents |
| --- | ---: | --- |
| `@pair/kb-lite@0.1.0-rc.1` | 4,555,479 bytes | Native Host/Agent/UI adapters and original KC 1.4.7 distribution; 269 files, 9,225,692 bytes unpacked. No Python interpreter. |
| `@pair/document-processing@0.1.1` | 607,189 bytes | Shared document runtime, scoped tool adapters, physically pinned pypdf 7.2.0 and PyYAML 6.0.3. 102 entries, 2,570,897 bytes unpacked. No interpreter or background service. |

Exact hashes, native RPCs, and four screenshot hashes per host: [Community release gates](release-engineering.md). Graphs and Wiki here are computed by the original KC, not rendered from hardcoded screenshots.

## What actually ran

Both use the **same two tgz bytes** through the native `dsh plugin --profile web add … --offline --ignore-scripts` path, no install hooks/network/pip. They activate via the standard package-root Cordis patch. Native DSH web startup, real installed Chrome, isolated local owner, and no external AI/model or work documents:

1. The lower-left Knowledge Library opens, without first enabling a chat session. Create a library, choose and ingest a 36,703-byte synthetic Word original; bytes stored under the private synthetic profile match the source SHA-256.
2. Import a separate, real two-page OKF source vault initialized using the original KC. Only the OS folder picker was supplied a fixed **synthetic** path; the actual scope binding, read permission, preview, acknowledgement, copy and commit were exercised via the unmodified UI.
3. Read the Wiki page “QA Sensor,” enter the original graph reader, search, open the corresponding node, and see the 14-ms fact. Zero browser page errors. This verifies existing material can be imported and read, **not** a claim that an online Agent synthesized the Word file into the imported Wiki.
4. Owner status 200; anonymous 401. The native host, not the plugin, admitted the owner. Native shell returned the 531,638-byte revisioned client module.
5. Profiles were separately stopped, updated using the native offline package manager, and restarted. Approved library records from earlier runs remained in the test directory. This is not a migration of real user vaults. Scoped evidence, human approvals, original KC source and user documents are not rewritten.

## Which hosts

- **Stock DSH Desktop 0.4.0-rc.1 macOS arm64:** used its installed Apple-verified app's Python 3.12.14. Stock had no PyYAML and pypdf 6.21.4. The approved pinned overlay supplies the two document libraries; no stock runtime bytes changed.
- **Migrated PAIR macOS arm64:** isolated source fixture using a physical APFS clone of the sealed Mac 3379b43c donor and its existing qualified manifest/Python 3.13.2. Existing PyYAML is 6.0.3; stock pypdf is 6.21.4. Only pypdf is overlaid on this host. The original sealed PAIR still gives built-in same-name bindings precedence over a profile package; it is not upgradeable this way until the product host performs a **one-time** profile/package ownership migration. The private source fixture removed only the superseded baked KB/toolbox bindings and CLI dependency, not security controls.
- **Windows/other hosts:** not enabled by this macOS toolbox ABI adapter; Windows storage and activation gates remain intact. Stock Windows DSH, actual RC2 Windows updater/data/ABI, company endpoint policy, and a production Mac release are not certified here. The older PAIR Mac donor's Pillow 13.0.0 remains a development-only hold.

## Verification and lifecycle

- Verified all 165 official KC 1.4.7 members (6,947,041 bytes), fixed source manifest and Git pin. KC original Skills/CLI/MCP and OKF are preserved, without a new text-only parsing restriction. Earlier [Community release gates](release-engineering.md) remains scoped to its named artifacts; use the receipt above for the current bytes.
- With pnpm's legitimate hardlinks, KC's worker rightly refused to read a multi-link program as if it were a private file. The adapter now verifies the *public immutable distribution* against all 165 fixed SHA-256 values. If required it materializes those bytes with new single-link inodes in a private profile cache; otherwise it reads the original files directly. The unchanged KC adapter still constructs per-job scoped views and rejects hardlinks in personal material. On normal close it drops the cache. A separate process-kill test proves a future activation reaps only a dead owner's matching, known distribution, preserving concurrent live caches and unknown contents. No active user file, repository checkout or shared package-store member is altered.
- The shared toolbox strictly verifies 88 original wheel members and their SHA-256, module path/version, the host's immutable Python, and a thin per-owner environment. The `python` link resolves to the **same executable inode**. A fixed, byte-checked interpreter setting prevents even ordinary Skills without `-B` from polluting package files with `.pyc`; changed or extra files still fail closed. Cold readiness locates modules and versions and checks files without importing full PDF/Office implementations. Actual document jobs import the real libraries. No second Python, credential, cloud model, system PATH or signature-policy change.
- Source-only package build/test commands: in the product tree run `node --test plugins/kb-lite/test/standard-bundle.test.mjs`, `python3 -I -B plugins/kb-lite/scripts/pack-standard.py --out <new-dir>` and `npm pack --ignore-scripts` in `plugins/document-processing`. Full native document qualification additionally requires `PAIR_TEST_NATIVE_DOC_ANCHOR` to point at the *disposable known-qualified* host's CLI package. Do not test by removing dependencies in an installed sealed release.

## Independent review

Independent tests: 4/4 standard KB and cache lifecycle; 2/2 standard toolbox; 13/13 real local PDF, Word, PowerPoint, Excel and permission/revocation checks. No package/host files were added by ordinary Python invocations. Two fresh APFS-cloned PAIR donors took 11.4 s and 15.7 s for the bootstrap check; first full PDF module import took 13.7 s and a warm subsequent import 0.17 s. These are two synthetic Mac observations, not a response-time SLA. The two actual host acceptance runs use the resulting, independently checked package bytes.

## Remaining boundaries

The untouched stock DSH app does **not** contain the exact PAIR text-mask scanner source/compiled evidence. Features depending on it (including native message distillation and guarded WikiSkill persistence paths) remain unavailable unless a separately approved service is supplied. The standard mount does not assert external connector qualification; shipping the original five read-only MCP tools/source is not authority to grant an external Agent access. No cloud or external model was invoked. Native Chat/Ask/picker code from the approved baseline remains present, but this receipt does not certify a paid-model conversation, real customer vault migration, or every UI/Agent operation.

The original document-processing job implementation cleans its private temporary originals and derivative results on normal completion/revocation. Recovery of those private document-job files after a hard stop or power loss has **not** been qualified; the verified KC *program cache* cleanup is separate. Use synthetic data only in this candidate, not sensitive company originals, until crash reconciliation and actual target-host requirements are met.
