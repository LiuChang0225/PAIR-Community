# Native Windows qualification (separate development gate)

**Status:** source feasibility reviewed on the Mac 9871 baseline. Windows production enablement is on HOLD. The independent Mac review package and existing PAIR / Pair-KB installs are unchanged. All project work is in the separate `development/kb-lite-native-qualification` branch. No VM, policy changes, personal/company documents, cloud credentials, remote test branch or release are authorized by this document.

## Decision A0: fail closed before storage

The Windows limitation is not only the Python graph reader. On WIN32 the previous native bootstrap could create the Core registry even if all platform capabilities were false; `createRegistry` creates the vault metadata hierarchy, and `stateFor` can enumerate metadata. Unqualified Windows must not touch user configuration, create that registry, resolve a Python executable, read knowledge, or mount Agent tools.

The small separate Windows admission gate checks the actual runtime OS before the first configuration or registry access. Normal PAIR services remain unchanged; an authenticated local native plugin face returns the explicit `WINDOWS_STORAGE_UNQUALIFIED` status instead of opening a vault. Direct native bootstrap has the same hard gate. Browser and plugin configuration cannot override it. Mac behavior is unchanged. Platform-branch unit tests on Mac are not a Windows filesystem test.

## Evidence-backed constraints

- `runtime/read_adapter.py` projects the approved Wiki into private scratch. It requires handle-relative `os.open/stat(dir_fd)`, directory file descriptors and no-follow semantics; Windows must not fall back to a path check or ordinary `realpath` traversal.
- `core/common.mjs` (secure reads, directory creation/enumeration, exclusive/atomic writes), `core/registry.mjs` (manifest, draft/source data, transaction), `host/project-bindings.mjs`, and `host/bridge.mjs` (snapshot identity, reader jobs) also define filesystem boundaries. Their mode bits, Node stat identity, renames, directory flush timing and reparse handling are not a proven Windows boundary.
- `runtime/extract_adapter.py` parses an immutable selected source in a dedicated job; parser imports and extracted outputs must be integrity-bound to the same approved staging boundary.
- Node's standard Windows support is useful but not sufficient to infer identical POSIX no-follow or ownership semantics: [Node 24.22.3 file-open constants](https://nodejs.org/download/release/v24.22.3/docs/api/fs.html#file-open-constants), [file modes](https://nodejs.org/download/release/v24.22.3/docs/api/fs.html#file-modes). [Python 3.13 os.mkdir](https://docs.python.org/3.13/library/os.html#os.mkdir) describes restricted creation-mode behavior on Windows; it does not qualify an existing hierarchy or POSIX dir-fd traversal.

## Decision A1: qualify a narrow Windows storage provider before enabling Lite

First qualify on a normal authorized native Win11 x64 runner with a new synthetic **local fixed NTFS** per-user PAIR test root, not OneDrive, SharePoint, Documents redirection or live company data. User files enter through the explicitly authorized import already used by Lite (selected bytes, not an Agent-specified global path). A separate runtime eligibility check must confirm the actual owner, expected local volume, canonical directory, supported access/ownership restrictions and all parser prerequisites **before** any real profile use. Any unverified path, ACL, reparse point, filesystem or denied capability leaves Lite disabled with no mutation to the real profile.

Alternatives: a string-only portability shim is rejected because it cannot preserve an open directory's identity. A third-party service/driver or additional unsigned executable adds unnecessary deployment complexity and is not approved. The recommended **research prototype** is a small, reviewed internal provider using approved native CPython 3.13's standard OS interop for Microsoft-documented file/directory handles and identity APIs. If the documented semantics, allowed interpreter or required calls cannot be qualified on normal Windows, stop and evaluate a separately approved and appropriately signed native helper; do not change endpoint policy, use undocumented workarounds, or weaken the checks.

Reference the official Windows contracts for relative directory/child handles and opened-handle identity, [NtCreateFile](https://learn.microsoft.com/en-us/windows/win32/api/winternl/nf-winternl-ntcreatefile), [FILE_ID_INFO](https://learn.microsoft.com/en-us/windows/win32/api/winbase/ns-winbase-file_id_info), [directory information](https://learn.microsoft.com/en-us/windows/win32/api/winbase/ns-winbase-file_id_extd_dir_info), and [creating a DACL](https://learn.microsoft.com/en-us/windows/win32/secbp/creating-a-dacl). Confirm API support in the actual Windows target and an approved process, rather than implying an API is policy-authorized on a particular corporate machine.

The provider must expose only the finite internal operations needed by the Lite data root and owned temporary jobs: positively verified handle-owned directory/file identity, bounded read/enumeration, create/exclusive write, bounded same-directory commit and cleanup. Inspect actual opened handles and identity (volume + full stable file ID), type, size, link/reparse attributes, owner/access restrictions; reject unsupported junction/reparse, unavailable cloud placeholder, network shares and ambiguous paths. Private new jobs must use genuinely appropriate local owner-only access policy, not rewrite inherited enterprise policy or broaden existing ACLs. No arbitrary path/command API or generic filesystem capability is exposed to browser or Agent. The provider's scope remains explicit selected documents and approved local paths, with ordinary timeouts and cancellation.

Create a small isolated prototype first. Review proof and native tests before integrating `core/common.mjs`, `core/registry.mjs`, `host/project-bindings.mjs`, `host/bridge.mjs`, `runtime/read_adapter.py` and `runtime/extract_adapter.py`. Implement the Windows read projection alone only when approved staging and exact file pins are demonstrably qualified; use the unchanged official KC parser/graph behavior on the accepted projected content. Keep Mac POSIX path separate and unchanged.

## Decision A2: transactions and actual native tests

The CURRENT manifest pointer is the single approved snapshot authority. The existing compare-and-commit and durable receipt semantics must remain the same. Windows file operations must prove bounded same-volume and same-directory commit, proper flush and consistent reopen behavior using [SetFileInformationByHandle](https://learn.microsoft.com/en-us/windows/win32/api/fileapi/nf-fileapi-setfileinformationbyhandle) and [FILE_RENAME_INFO](https://learn.microsoft.com/en-us/windows/win32/api/winbase/ns-winbase-file_rename_info) where applicable. Current Win directory flush behavior is not a crash-durability proof. Do not declare power-failure durability without native interrupted-transaction/recovery evidence.

Native qualification uses the actual reviewed PAIR runtime ABI and the exact source/payload SHA; an approved Node24.22.3 and CPython3.13 executable; a separate compatible Windows wheel lock with package versions/platform tags/artifact hashes/licensing and exact pinned KC source. No auto/global Python installation or policy changes. Normal CI may build/test using an independent authorized native Windows runner only after the exact reviewed branch and workflow receive explicit approval; no remote push from planning. Real corporate Windows approval remains separate.

Acceptance with synthetic fixtures in disposable local NTFS test roots:

1. Unqualified native plugin makes no Core data directory; PAIR other functions remain usable. Normal supported local root, positive owner/ACL and stable opened-handle identities; Unicode/spaces/ordinary local disk paths; reject unsupported/reparse/ambiguous/unavailable paths with clear errors. Never scan actual forbidden or unrelated directories.
2. Exact source import and immutable version SHA, PDF/DOCX/PPTX/XLSX/MD/TXT and partial/scan limitations, no original mutation; draft/preview/manual edit/template/migration/history/archive/restore; expected state and cancellation; same exact approval digest and immutable snapshot. Finite contention and cleanup, interrupted transaction restarts previous or committed snapshot only, no phantom success or duplicate receipts.
3. Explicit project/task/document selection, correct scope changes and cancellation. Graph only approved notes and references, exact selected source download. Normal native PAIR UI and browser, actual official KC/parser content, deterministic local model fixture only. Normal plugin lifecycle and unload preserve personal vault/profile; zero owned workers and temporary jobs retained except explicitly recorded safe cleanup failures.
4. Re-run Mac regression, measure Windows package/disk/RSS separately (no memory claim transferred from Mac), distinguish native real UI and deterministic fixture from a real cloud-provider model.
5. If filesystem and native product are qualified, review a Windows-only feature capability gate. Do not assume the external connector is thereby qualified.

## Decision A3: optional standard local external transport

The Mac local one-use configuration and standard SDK proof remains the current only qualified platform. Windows external connector is separate: standard local named pipe under a short-lived, explicitly approved current owner/task/version/snapshot grant, explicit current owner **and local logon session** security descriptor, no remote clients, finite TTL, one use, normal shutdown and actual removal of private descriptor. Node's mere pipe name/default DACL is not sufficient. Only documented Windows access/security primitives are acceptable: [CreateNamedPipeW](https://learn.microsoft.com/en-us/windows/win32/api/namedpipeapi/nf-namedpipeapi-createnamedpipew), [named pipe security and access rights](https://learn.microsoft.com/en-us/windows/win32/ipc/named-pipe-security-and-access-rights). No TCP fallback, admin token, service, registry change or global MCP installation. Denied Windows endpoint policy means no connector.

Only after independently reviewed filesystem qualification and the ordinary actual Windows SDK/owner UI lifecycle tests: current selected documents only, seven read/evidence tools by default, exact original SHA, task/snapshot/selection change, normal expiry/explicit revoke, cleanup and ordinary PAIR scope retained. External write/assisted build permission is a separate explicit user operation and is not enabled by connector qualification.

**Release gate:** Windows native storage and Windows local connector can qualify independently. No actual Windows platform test, third-party provider, corporate policy outcome, or production release is implied by this source plan. Do not remove the early deny or advertise Win Lite until the corresponding native qualification and independent review are complete.

## PAIR 0.4 handoff (2026-12-27; implementation not authorized by this document)

Source-only inspection was performed at `86e01322b669fbf27210a5f3ee92f8bffcbeade4` and the plan is recorded against the integrated candidate `1ff39878d6f099e27b08ac8a247c8f6c6365c7ef`. Neither the existing Mac candidate acceptance nor the prior 0.3 Windows carrier acceptance qualifies the new Windows KB Lite. The 0.4 Windows **core-only** build lane is a separate task and must not be represented as the full product. No new Windows device was attached for this review. The PAIR repository runner inventory reported zero registered self-hosted runners at the time of inspection; the existing GitHub-hosted `windows-2022` workflow is a prospective native validation venue, not proof that its current source/package executes KC or is approved on a company device.

### Exact current boundaries to preserve

| Component | Source observation | Required Windows decision |
| --- | --- | --- |
| Native KB Lite | `host/native-qualification.mjs`, `host/pair-native-plugin.mjs`, `host/native-bootstrap.mjs` reject Windows before reading registry, Python or profile data, or mounting Agent tools. | Retain hard denial. No environment override or unqualified opt-in. |
| Original Google KC | `runtime/kc-original-source-lock.json` records v1.4.6, commit `a7b246202aee57cfbda1174646aff7ea5ee2b3ca`. Read-only audit of physical source verified all 165 files / 6,918,963 bytes, exact sizes and SHA256 digests; roster matched with no additions. | Preserve original vendor files and license. Adapter/toolkit additions are separate PAIR code. Recheck physical roster in candidate build. |
| Shared documents | `apps/pair-web/document-processing-runtime.mjs`, `plugins/document-processing/host/runtime-resolver.mjs`, `apps/pair-web/kb-lite-native-runtime.mjs` bind a verified Mac ARM64 donor and POSIX interpreter aliases. | Create separate versioned Windows component roots/descriptor, with one physical interpreter shared by the document Skills and KC. Do not reinterpret Mac metadata as a Windows receipt. |
| Windows Core CI | `.github/workflows/pair-native-win.yml` and `pair-win-oneclick.yml` use hosted `windows-2022`, Node 24.22.3 and Python 3.12 for build tools; normal production assembly has no shared document/KC component. | Exact separately reviewed 0.4 candidate, full production inventory, normal installation/start/stop/Creator/Agent regression. Explicitly record absent optional components. |
| Runtime/package identity | `scripts/pair-runtime-prototype.mjs`, `scripts/pair-release-manifest.mjs` and the lean-policy closure account for the current qualified components; existing native shared-component validation assumes Mac. | Separate platform-aware sealing and launch verification, source and dependency locks, SBOM, retained executable provenance, exact artifact SHA, retention policy and effective mount inventory. Never claim success with an unaccounted component or re-sign/relabel a previously tested artifact. |

### W0 — prepare reproducible Windows shared Python inputs (no enablement)

Choose an official redistributable CPython 3.13 x64 distribution from [python.org Windows releases](https://www.python.org/downloads/windows/) with an explicit patch version (the Mac reference is 3.13.2; the Windows patch version is a separate decision). Record official source URL, published authenticity material and exact archive SHA256, and validate the official executable provenance on the native runner, retaining redistributable notices. Reject unknown, altered or unverified artifacts. No ambient Python, DLL, site-packages, environment or PATH dependency. The official [embedded distribution](https://docs.python.org/3.13/using/windows.html#the-embeddable-package) is a potential product-distribution input, not a general pip-managed installation. If chosen, application-owned wheel staging and isolated import paths must be verified at build time; no runtime package installation. Keep build-time Python 3.12 separate from the physical product interpreter.

Preserve the already-qualified dependency *versions* as the initial candidate and verify against actual Windows availability. Do not assume platform compatibility or blindly reuse Mac artifact hashes:

```text
PyYAML 6.0.3          pypdf 6.21.4
python-pptx 1.0.2    python-docx 1.2.0
openpyxl 3.1.5       Pillow 13.0.0
lxml 6.2.1           XlsxWriter 3.3.7
typing_extensions 4.16.0    et-xmlfile 2.0.0
```

Generate a distinct reviewed Windows closure lock (not the current `requirements-mac-qualified.txt`): each official PyPI wheel URL, SHA256, filename, platform and Python/ABI tag, package METADATA dependencies including applicable Windows environment markers, actual resolved transitive dependencies, license/NOTICE and file roster. Native wheel candidates must support the exact x64 interpreter and supported platform; pure-Python wheels must resolve the same declared contract. Inspect actual loader dependencies and approved DLL provenance. Missing compatible wheels or newly required dependencies are a reported blocker for review, not a reason to fetch unofficial wheels or drop parsers. See [PyPA platform compatibility tags](https://packaging.python.org/en/latest/specifications/platform-compatibility-tags/).

Verify actual imports, version metadata, interpreter identity and no alternate interpreter or package location on the native runner; package one physical `python.exe` with declared isolated library files, not duplicate private Python installations. Both consumers must resolve the same physical executable and distribution roster by the host's verified manifest. Do not rely on Mac symlinks or POSIX permission bits to enforce Windows private storage. The product must preserve native Office/PDF Skills, optional common extraction and original KC extraction as independent choices; no mandatory intermediate text-only path. MarkItDown and OCR packages are not implicitly part of this lock.

### W1 — native storage boundary; W2 — transactional parity

Prioritize a separately reviewed internal native I/O prototype under A1 with only synthetic fixtures, not a product edit. Admission must remain fail-closed for unqualified storage or platform. Confirm actual local NTFS root, owner/access restrictions, stable opened-handle identity, supported files and directories; require native authorization independent of a displayed path. Reject unsupported reparse/junction/cloud placeholders, mapped or remote shares and unavailable paths. Validate private per-user staging and bounded file reads without any changes to existing company ACLs or endpoint policies.

The port boundary is broader than read projection: inspect `core/common.mjs`, `core/registry.mjs`, `core/binding-admission.mjs`, `core/kc-parity-vault.mjs`, `core/kc-read-results.mjs`, `core/kc-shared-writeback.mjs`, `host/project-bindings.mjs`, `host/bridge.mjs`, the federation/share/activation/persistence modules, and `runtime/{read_adapter.py,extract_adapter.py,kc-original-runner.mjs,kc-tree-copy.py,kc-writeback.py,kc-local-federation.py}`. Inventory all related direct filesystem use before deciding a single reviewed platform interface. The POSIX path's `dir_fd`, no-follow, file-link identity, mode/owner, atomic write and directory flush behavior must not be silently replaced by string-level path checks; existing `syncDir` Windows early return is not proof of durability. Do not introduce arbitrary commands or a generalized filesystem service. No changes to the original KC code are required to qualify an approved private projection.

Native transaction acceptance is independent of a successful parser import. Cover exact version/source hash, verified selected source, approved draft snapshot and same-directory commit boundary, durable receipts, concurrent writers and finite contention, cancellation before/after commit admission, process interruption and reopen. Only prior approved or complete committed state may appear; never partial mixed snapshots, duplicate commit receipts, unauthorized raw output or original mutation. Check normal file identities, Unicode/space path support, multiple local volume selection, inaccessible destinations and supported access restrictions with scoped fixtures. Any unsupported behavior keeps the corresponding feature disabled.

### W3 — dedicated exact-source native CI and final package gate

A new dedicated reviewed branch/workflow must use an explicitly approved exact PAIR SHA, normal Windows policy, disposable local NTFS fixture/profile, pinned Node and reviewed Windows portable Python components. No production data, credentials, real cloud calls, policy changes, global installs, or publication. The workflow artifacts should include machine/OS and filesystem scope, source revisions and lock digests, physical package inventory, license and provenance receipts, feature matrix, stage timings, failures and clean stop/cleanup receipts. A passing synthetic fixture is not a company device pass.

| Gate | Acceptance evidence required |
| --- | --- |
| Core-only baseline (independent of Lite) | Real Windows native build, exact sealed manifest, end-user delivery/ordinary launch/stop/cold reopen, workspace creation, Agent/Creator and existing skills. Prove Lite cannot mount or create vault files; distinguish an omitted plugin from an installed but unqualified plugin returning its explicit denial. Verify no shared component falsely listed. |
| W0 parser runtime | Native exact interpreter/loader/import checks and source hash, representative PDF/DOCX/PPTX/XLSX/MD/TXT cases, scanned/partial cases honestly labeled, original bytes unchanged, one physical interpreter used by both consumers. Native Office capability separately retained; no forced parser route. |
| W1 storage | Independently reviewed normal native Windows fixture proof for owned handles, volume/file identities, private staging, bounded cancellation, supported ACL/reparse semantics, scope rejection and no mutation of unrelated data. |
| W2 transaction | Interrupted commit and reopen, existing data compatibility, archive/restore, bindings, source lifecycle, template/manual edits, corrections, exact human approval, concurrent writers and immutable snapshots. |
| W3 native UI | Actual native PAIR/Pi, KC original and adapter tools; explicit library/project/task/document selection, graph/Wiki/read/evidence, Ask cancellation/revocation/dirty draft, exact native acceptance, original asset download, independent derived artifact consent. Deterministic local model fixtures only. |
| W3 delivery | Exact final Windows package from reviewed CI, complete component attestation before publishing, actual default browser setup/update/uninstall/shortcuts, file inventory and normal shutdown with no owned listeners/workers left. Fresh profile and retained user profile synthetic migrations; independent review and Mac full regression. Measure Windows bytes/disk/RSS separately. |
| Corporate Windows | Separate authorized normal Windows device, actual download/installation with existing security policies and OneDrive/default-workspace conditions. No workaround if denied; report and request IT-approved deployment. |
| External connector | A3 named-pipe lifecycle and current local logon security scope independently qualified. Absence must not block basic native UI/Agent functionality or be claimed passed. |

**Decision:** W0 and source/package inventory planning can progress without touching the native gate. W1–W3 require independent source review and actual authorized Windows evidence. Keep all development, diagnostics and artifacts isolated from daily installations and current private release until an explicit reviewed delivery decision. No checked-in code enabling Windows Lite is part of this documentation handoff.

### Ordinary data/runner portability changes, pre-qualification

- The original KC process still executes through the approved absolute shared Python only. Its own home, temporary files, application data and empty Git config resolve inside the operation's private job. On Windows only the OS directory is taken from the parent, not the user's profile, PATH, credentials or personal Git configuration. UTF-8 is requested explicitly. No persistent profile, second interpreter or new package is needed.
- Approved CURRENT replacement and its ability to reopen are distinct from flushing the **parent directory**. A committed replacement remains committed; an unavailable parent flush is reported as `COMMIT_DURABILITY_UNCONFIRMED`, not success at power-loss durability. The existing writeback journals still require confirmed durability before mutating an external target.
- The source tests run against the packaged Mac Node/Python using synthetic input. They cover unchanged original CLI/MCP, Office/PDF parsing, actor-scoped approval, draft/rollback/reopen, and granted folder exchange. The portable path-layout test is not native Windows proof. Native handle-relative reader/export/writeback/federation, the native plugin gate, any external-connector gate, and the installer need separate verification on the integrated Windows package.
- Complete, host-independent source-mode provenance is checked against the official Git tree as described in [KC native source provenance](kc-native-source-provenance.md); NTFS POSIX emulation is not an acceptance criterion.

### PAIR 0.4 RC1: selected-Wiki native read candidate, not product admission

The separately reviewable PAIR source in `runtime/win_selected_notes.py` is
read-only, not an Agent tool, a storage backend, or a replacement for the KC
reader. It can observe only the selected local vault's three directory
identities, Wiki Markdown, permitted root metadata and explicitly selected
raw Markdown. It neither creates nor modifies a source file. This stage does
not alter the POSIX reader, the Windows native admission gate, W1, platform
settings, ACLs or the original KC source.

The current Node/CPython stat contracts on Windows are not interchangeable:
libuv reports a 32-bit volume field and a 64-bit file ID; CPython may report
64 and 128 bits respectively. The candidate compares an independently queried
legacy Windows view to all three Node grant fields, and retains & rechecks the
full Windows volume and file ID as separate fields. It does not truncate any
identity to manufacture agreement. The exact granted directory handle anchors
normal reads. The native test requires real current-user local NTFS and the
shipped Python; a Mac skip does not qualify Windows. A source-only reader is
not evidence that import, approved publication or cold reopen works.

References: [libuv Windows stat](https://github.com/nodejs/node/blob/v24.x/deps/uv/src/win/fs.c),
[CPython Windows stat](https://github.com/python/cpython/blob/3.14/Python/fileutils.c),
[Microsoft NtOpenFile](https://learn.microsoft.com/en-us/windows/win32/api/winternl/nf-winternl-ntopenfile),
[FILE_ID_INFO](https://learn.microsoft.com/en-us/windows/win32/api/winbase/ns-winbase-file_id_info),
[FILE_ID_EXTD_DIR_INFO](https://learn.microsoft.com/en-us/windows/win32/api/winbase/ns-winbase-file_id_extd_dir_info).

### 0.4 read worker integration (still behind the unchanged native admission gate)

The trusted owner captures full native IDs on selection for the existing
registered vault and rechecks them around the approved operation. Observer
children receive only the already selected root and Node pins, with the same
private Python and scratch lifetime. They return IDs only, never source text.
The original grant, revoke, independent final identity, caller and current
project checks remain. The Windows Python read, identity-observer children and scope resolution use
the remaining operation deadline, rather than each receiving a fresh full
subprocess budget. Ordinary Node filesystem calls (including canonicalization
and final scratch cleanup) may still complete after that deadline. The owner
waits for cleanup and does not promise a hard wall-clock cap on filesystem I/O.

Both platforms feed the same existing temporary Markdown view. It allows at
most 384 pages, 512 KiB per file, 8 MiB total, 4,096 enumerated entries and
20 levels; filtered grants synthesize their own index. The actual upstream KC
reader and graph are unchanged. This integration is not permission to open
a Windows production vault. A successful native CI run must record whether
its actual token was elevated; neither a Mac run nor elevated CI is presented
as ordinary-user or corporate acceptance.

### Managed library create and clean reopen

One PAIR-managed library uses the stock KC initializer and the existing
immutable revisions and single `CURRENT` pointer. No external source folder
is bound. A successful publication and the OS confirming directory metadata
survives power loss are separate facts. The create response preserves known
post-publication warnings; it never exposes disk paths or reports a committed
library as failed merely because its selection expired. An unconfirmed
directory flush does **not** qualify the external linked-folder journal.

The ordinary product test `test/managed-cold-reopen.test.mjs` creates a new
library, imports a real synthetic Word document, approves one exact Wiki edit,
exits, then uses a fresh Node process to reopen the same library. The test
checks the same CURRENT manifest digest, original bytes, published page and
stock KC search result. This is clean process restart, not a crash or
power-loss simulation. A Mac pass is not a Windows receipt. No personal
library, company account, workstation setup or write to a linked folder is
required for this test.

### Import an existing native KC library as a new managed copy (source candidate)

For the explicit **Import existing library** action only, the native single-use
picker now binds the complete Windows source identities at selection. They
are not returned as an authorizing browser field. The copied, original OKF
Wiki, source files, binary assets, metadata and empty directories enter the
existing private candidate, review digest, and catalog publication. The old
library is never modified. `.git` remains excluded; the original collision,
incomplete-vault, reparse, multiply-linked and executable Obsidian plugin
checks are preserved. The Wiki panel's selected-note preview size limits do
not truncate an authorized whole-library import.

On Windows the same pinned read handles are used for the source. The private
destination is the registry's already checked empty stage. New items are
created exclusively relative to held private directory handles, in 1 MiB
streamed blocks; no overwrite, external write, POSIX-mode or directory-flush
assumption. Ordinary Windows APIs:
[create an entry](https://learn.microsoft.com/en-us/windows/win32/api/winternl/nf-winternl-ntcreatefile),
[file information](https://learn.microsoft.com/en-us/windows/win32/api/winbase/ns-winbase-file_basic_info),
[flush file bytes](https://learn.microsoft.com/en-us/windows/win32/api/fileapi/nf-fileapi-flushfilebuffers).
The existing shared Python, cancellation, original-format validator and
review/approval are unchanged. This does **not** implement or enable export,
in-place binding/writeback, federation, or Windows native plugin admission.
Run `test/selected-library-import.test.mjs` on actual Windows for platform
evidence; Mac tests cannot qualify Win32.

### Explicit export of a complete published library (source only; not Windows acceptance)

In the existing **Export complete library** action, choose an existing parent
directory and confirm one **new** folder name. The parent may contain other
files. Choosing the drive root, the user's home, a remote/reparse directory or
an existing destination name does not grant replacement rights. This is a copy
of the PAIR-approved snapshot, not a second library registry, a share publish,
or linked-original writeback.

The ordinary Windows source path uses the same shipped interpreter, original KC
tree rules and transfer worker, in a PAIR-private operation profile. Windows
Python reads `USERPROFILE`, not POSIX `HOME`; neither the selected directory
nor the user's actual profile is used as the child process profile. Native
selection observes the output directory and its parent; unlike a library,
an export parent need not contain a `wiki` child. Only a fresh child and its
fresh entries are created using the ordinary Windows APIs. Files are streamed
and flushed; the second worker independently re-reads every actual destination
file and directory and checks against the inventory already matched to the
approved snapshot. The fixed incomplete marker is removed only via its own
held handle after verifying the new folder's identity, the original marker's
file ID, the exact export token and the complete inventory.

The receipt and UI distinguish a verified **logical copy** from **confirmed
directory persistence through unexpected power loss**. The latter is not
inferred on Windows. No external binding journal, permissions, native feature
gate or original KC file is modified. Run
`test/selected-library-export.test.mjs` on the actual integrated Windows
candidate (packaged Python, not PATH). Native normal-operation and power-loss
claims are separate; testing on macOS only qualifies the existing POSIX flow
and portable data contracts, not Win32 calls or desktop policy.

Windows API references: [SetFileInformationByHandle](https://learn.microsoft.com/en-us/windows/win32/api/fileapi/nf-fileapi-setfileinformationbyhandle),
[FILE_DISPOSITION_INFO](https://learn.microsoft.com/en-us/windows/win32/api/winbase/ns-winbase-file_disposition_info),
[FlushFileBuffers](https://learn.microsoft.com/en-us/windows/win32/api/fileapi/nf-fileapi-flushfilebuffers).

For an explicitly opened KC library in e.g. `D:\知识库`, the **parent** is
the drive root, but the library is not. The parent is opened without directory
enumeration. Native selection, the independent Node/NTFS parent, library and
Wiki identities, and per-file read scope are all retained. An actual drive
root and the user's home remain ineligible. The package test for the
top-level shape uses only identity metadata of an existing synthetic scratch
ancestor on Windows; no test writes to the drive root. It is not a claim of
acceptance on company devices.

### Batch registration of a selected document folder

**Import a document folder** is distinct from **Import an existing library**
and **Export a library**. A folder of original Word/PDF/Excel/other documents
needs no Wiki/index. PAIR uses the existing native one-use `ingest-directory`
grant for this exact action and the shared read-only directory observer. The
unmodified files and their relative names are staged privately: the existing
KC batch review shows exact SHA-256 and assigns separate raw names for
same-named documents from different subfolders. Nothing is written to the
source or to the approved library before approval. Empty selection fails
without publishing. No new parser or model is invoked automatically; the Agent
can separately use stock KC extraction or the existing document Skills.

`test/selected-document-folder.test.mjs` covers synthetic real Word, PDF and
nested CSVs with identical basenames, approval, exact raw hashes, optional
original KC extraction and empty-directory feedback. The package needs an
actual Windows run to claim the NTFS branch; macOS remains separate evidence.

### Explicit local federation: search and graph across a second chosen Wiki

This is a read operation, not opening a shared authoring location or copying
the full shared library. The one-use native `federation-shared` pick can be a
stock shared folder with only `wiki/concepts` or `wiki/patterns` and no
`index.md`. Its original files are never edited. Only those two shared Wiki
sections and the existing local Wiki/policy inputs are projected into separate
PAIR-private temporary directories. Raw sources, unrelated shared files and
remote providers remain outside this flow. The renderer, graph, search and
local data policy are stock KC. Result refs retain the plane, path and complete
content hash; only the requested 64 KiB-or-smaller page need be held in memory
for reading a note. Revocation/scope change retires the projection.

The ordinary fixture in `test/kc-local-federation.test.mjs` exercises a real
selected synthetic shared folder, original local+shared search, offline graph
and one note across two pages, without loading any user's library. A macOS
pass verifies the existing path and common contract, not the Windows handle
operations or complete packaged Windows plugin. This code does not qualify
bound-folder writes/recovery or open the production gate.

### Opening a linked original is different from importing a copy

The existing `open-vault` picker identifies the original library, including
its parent, library and Wiki. Only the registry's private draft and approved
binding retain these full identities; the manager and Agent get neither the
path nor the native IDs from the published binding. Original files are read
into a fresh private stage for the same complete digest check on approval and
later access. No implicit rebind by matching a path or a library name.

`test/selected-linked-read.test.mjs` starts a new Node process to reopen the
same approved library, checks a real stock KC query and authored note, then
checks that a normal edit in the external folder causes a visible conflict.
The private CURRENT and changed original both remain intact. Opening, reading
and detecting changes do not confirm external writes or crash recovery: on
Windows, a subsequent approval requiring linked-file mutation still refuses
before creating a writeback journal. The production gate remains in place.

### Local pattern exchange: selected inputs, not external write qualification

* The user's native `pattern-pull` and `share-input` choices each authorize a
  different read-only capture. A shared source can be an ordinary local folder;
  no additional `index.md` or full local-vault layout is required. The source
  stays unchanged; the original KC `vault-sync-patterns` operates on copies in
  a PAIR-owned job. Original local audit/sanitization and the full result
  receipts are retained. No remote, network, or arbitrary write path is added.
* Pulling from a shared source still requires human approval before publishing
  changes to the managed library's existing CURRENT. A repeat can be a genuine
  no-op. Separately, the prospective share displays its complete output
  inventory and differences, including retained non-pattern files. This
  first read-only milestone allowed review/cancel only. The subsequent
  create-new exchange path below is distinct from modifying an existing checkout.
* `selected-pattern-workflows.test.mjs` exercises real original KC and these
  boundaries with independently selected synthetic folders, including sources
  without an index. A Mac run is not a Windows or corporate-device receipt.


### Explicit new exchange copy (not existing shared-directory writeback)

* After a separate native `share-output` parent selection, human whole-copy
  confirmation covers the exact sanitized candidate, source snapshot, proposed
  child name, retained selected-source files and complete inventory. Recheck the
  current managed source, held candidate bytes, and independently re-captured
  shared input before starting the existing create-new exporter.
* The regular exporter accepts two separate internal purposes: `export-vault`
  and `share-output`. Both can only create a new child, never replace one.
  Read back bytes, directories and marker before returning a published result.
  A changed source before publication has no output; an interrupted result
  is explicitly uncertain. A completed copy is not undone or claimed to
  fail because private cleanup failed. The native directory-durability warning
  is reported; a retired scope gets a minimal commit receipt only.
* The ordinary synthetic workflow now also rejects a changed shared source
  before publication, verifies the confirmed new copy against its reviewed
  digest, and refuses a second copy to the existing name. This does not
  qualify linked-vault or existing-checkout mutation, remote sharing, sudden
  power loss or a company endpoint, and does not change the implementation gate.
