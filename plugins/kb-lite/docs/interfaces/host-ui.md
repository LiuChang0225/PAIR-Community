# PAIR KB Lite — Native Host/Core/UI contract v0.1

Development scope: product spec v0.1 (SHA256 153fea43dd14ebf84f5cb43263a0906047aad2a725c3621c201dcb01453c2ae7), linked official KC v1.4.6 a7b2462, baseline corrected reader a3ef366a (not production qualified). Independent plugin only; no changes to live PAIR or Pair-KB Standard.

## Ownership
- Core: core/, runtime/extract_adapter.py + lock, test/core-*: file-authoritative manifests, source versions, extract, draft/review/transactions, template, evidence resolver.
- Host: host/, scripts integration, test/host-*: real scope, trusted source selection/upload, bind same core to native Agent and Cordis UI, close/revoke and publish generation, context service.
- Client: client/, test/client-*: sole native library manager, documents/Wiki/graph, review, citations, project/task & right sidebar. Never read arbitrary paths.
- Shared: docs/interfaces/*. Package and manifest coordinated by Host. Plugin product name PAIR KB Lite, new stable package ID @pair/kb-lite; transition from isolated research identity @pair/knowledge-compiler only inside Lab; no live install migration.

## P0 scope and source handling
A trusted bootstrap supplies dedicated private dataRoot, controlled Python/official KC, actual authenticated UI peer -> principal/project/session/task scope and actual native Agent -> equivalent identity (not request-body self report). Tasks get one explicit selected vault initially empty. Each task has scope+generation, no implicit home or other project fallback. New vault creation is user initiated in approved dataRoot separate from program installation. New managed empty vault has safe index.md + wiki/ published snapshot. Manifest path is private, browser sees IDs/labels.

Host binds corrected read-owner to current selected immutable published snapshot and core generation; closes old owner on changed generation, revoke/task switch and disposal. Recheck scope before and after async operations. Core writes stage only until approved. Platform without qualified safe reading stays fail closed. Actual Windows needs safe directory/file/volume identity and scoped handle reads; existing PAIR workspace-files is not sufficient by itself, its README line43 explicitly does not impose workspace containment on reads.

A user-selected browser file input supplies exact bytes to local authenticated HTTP upload; no OS path supplied by browser. Per-file private job bounded provisional 32MiB limit; host validates filename/media for supported extension, streams into own temp staging, invokes core importFile({authorizedPath,fileName,docId?}) with only owned stage file. Preserve immutable versions, track partial/failed extraction, clean temporary data. Approved existing model is reused only by actual current Agent completing user-selected compilation; no independent LLM or autonomous cloud call.

Agent can propose/prepare and write constrained draft through stage API. Only trusted UI can approve reviewed delta; core CAS binds source versions, base generation, digest, template. Host rechecks current human scope before commit; core rejects stale concurrent edits. Failed staging does not enter searchable snapshot. If no eligible current Agent, show pending, do not handwrite Wiki and label as model. Real agent invocation requires native identity binding and actual PAIR test, not HTTP-only.

## Native authenticated local UI paths
All routes /api/pair-kc/v1/ with exact Origin + Host + x-pair-kc:1 for POST; bounded JSON, no-store, whitelisted fields/errors. UI never sees stageRoot/path/credentials. Binary import explicitly uses octet-stream and encoded file name header. Existing read-only routes may remain in isolated native test until migrated.

- GET state -> State
- POST create {label,templateId?} / select {vaultId} / revoke {} -> State
- POST documents/import binary bytes; x-pair-kc-filename percent-encoded displayName, x-pair-kc-doc-id optional version continuation -> DocumentVersion + state refresh
- POST draft/prepare {docVersions:[{docId,versionId}],templateId?} -> {draftId,status,agentHandoff safe hint}
- POST draft/preview {draftId} -> ReviewPreview
- POST draft/approve {draftId,reviewDigest} -> State/new generation. HUMAN current task only; never a model tool.
- POST draft/reject {draftId} -> State, not an undo of already published.
- POST history {} -> snapshots; POST restore/prepare {snapshotId} -> new draft, same approval.
- POST wiki/rpc {rpc} -> {rpc}, five stock KC tools only, scoped Wiki and index.
- POST graph {} -> {html,nodes,edges}, local authorized projection.
- POST evidence/resolve {docId,versionId,anchorId} -> Evidence; POST evidence/open same -> scoped native viewer/authorized local MIME stream. Never send absolute host path to browser. Actual source version/anchor verified every click; file-level fallback explicitly marked.
- POST context {since?,hops?} -> EvidenceFocus P1 authority-derived current scope, root cannot take client-submitted task IDs. hops 1 default, 2 opt-in; cap (e.g.40 nodes).

State = {catalog:[{id,label}],selectedVaultId?,capabilities:{canCreate,canImport,canCompile,readSupported,canUseNativeAgent,canShowContext},scope?:{projectId,taskId,sessionId,turnId?,grantGeneration},vault?:{id,label,generation,snapshotId,templateId,templateVersion,documents,activeDrafts}}. Scope fields opaque Host-verified info for display/reset, not credentials. Data tables bounded/paged.
DocumentVersion = {docId,versionId,displayName,sourceSha256,mediaType,size,extractionStatus,coverage,anchorsSummary}; exact optional fields from core, no fs path.
ReviewPreview = {draftId,baseGeneration,reviewDigest,changes,findings,canApprove}, changes minimally {relativeWikiPath,kind,previous,next,sourceRefs}.
Evidence = {docId,versionId,anchorId,locatorType,locator,locatorQuality,snippet,displayName,sourceSha256}; precise if supported, otherwise explicit approximate/file-level.

## Agent and right sidebar
Actual RC4 evidence: vendor/dsh/packages/core/tools/README.md L28-95 -> defineTool, ctx.tools.register, exec.agent, AgentToolRegistry; core/agent/README.md L59-78 -> current Agent ctx + followup/steer/inject. Use scoped per-agent availability, never model-supplied identity; verify grant at execution. Existing native registry may log canonical tool results; only return explicitly authorized material. Register product guidance via in-memory scoped skill, no global files/hooks (skill/skill/README.md L48-53/82-102). Only trusted current scope can read evidence and produce draft. No publish/approve model command. External MCP must have same controlled core, explicit selected vault, no second persistent knowledge store.

P1: one shared trusted native Host EvidenceFocus producer, accepted post-tool receipts and explicit @ selection; native other plugins may submit opaque handles for verification through same service. True citation only if host verified structured citation tied to current source/turn/call; model text assertion insufficient. Update = {scope:{projectId,taskId,sessionId,turnId,grantGeneration},sequence,events:[{callId,vaultId,noteId?,docId?,versionId?,anchorId?,state:'selected'|'retrieved'|'cited'|'related'}],nodes:[{id,label,kind,mark,ref?}],edges:[{from,to,relation}],truncated?}. No absolute paths/body or arbitrary graph. Authoritative read/expand requires current task/vault/document/version grant, owner included; UI scope/generation cannot authenticate. Default 1-hop graph, optional 2 hops; bounded. Repeated searches coalesce and do not steal focus; use native sidebarRightTabs.register / sidebar.right.pane.tab and open once, then in-place data state. Native tab.signal alone only covers remove/dispose not keepMounted hidden or switched; explicitly watch visible/scope/grant changes, clear and cancel previous fetch/stream, reopen current snapshot. Shared typed Remote stream preferred after establishing actual typed gateway service, or explicit same-origin scoped snapshot subscription. Global panel/no mounted Session needs minimal separate task context support design (never force open arbitrary session). Current prototype has no live contextual right side implementation.

## Quality gate
First establish corrected reader in actual Mac native isolated host. P0 end-to-end actual native manager (separate profile), two vaults, real file input→exact parser→actual PAIR current authorized Agent compiles→diff→human approval→search/graph/original citation→restart, explicit scope and no silent fallback/partial writes. Standalone mock UI or route-only tests aren't this. P1 full template/maintenance/project/@/right context in normal Pi and synthetic other plugin, native Windows + Mac tests and independently reviewed exact commits. No live product changes/remote push/release/real the reference knowledge library data.
## P1 integration candidate (supersedes earlier DTO shorthand)

The isolated implementation exports `@pair/kb-lite/bootstrap` from `host/native-bootstrap.mjs`; the Cordis module's `apply` requires its trusted scoped service token, never accepts browser identity. Actual product composition must supply the current authorized task authority, eligible real Agent and exact human approval. Native `bindActiveAgent(agent)` is exposed to this trusted host lifecycle for normal query tools, not just compile handoff. Native tools keep stock KC five names and four controlled draft/evidence tools. No approval Agent tool.

Browser GET `scope` is a small generation/selection/capability probe. Every action and data read (other than initial state/scope) carries `ifScope` with project/task/session/grantGeneration/selectionEpoch and `expectedVaultId` as a comparison stamp, never as identity. The binary import supplies same stamp in headers. Native library manager can use a trusted `surface:library-manager` and opaque managerLeaseId; if absent or invalid, show no library. No implicit selection by browser identifier. Pending drafts are current owner/task only; explicit resume prechecks source grant and mode before any durable rebinding. Review and candidate writes have distinct `draftCommitted:true` receipt; only actual CURRENT publication, source import, document lifecycle or new vault creation uses `committed:true`. A known committed result after retirement returns minimal receipt with `scopeCurrent:false`, never stale data. Preview retries only pre-write VAULT_BUSY with a 5s maximum; no retries of a completed mutation.

`context/selectLibrary` project preference (trusted project management right) or current task override, `context/selectDocuments` library mode or exact doc+version set; empty set means no pages. Filtered reader builds a new bounded approved Wiki projection/index with all page refs within selected versions. No full index, log, template notes or mixed sources in narrowed projection. `context/listAvailableDocuments` requires explicit capability+action, checks each candidate authority, excludes archived. `context/select` creates explicit @ selection receipt (not a citation); `context/hints` same-origin bounded NDJSON, only sequence numbers, closed on task/scope/turn retirement. `context` checks current task and turn, builds 1/2-hop max40/120 scope graph from actual KC results. Only successful native tool receipts can be marked retrieved. Only verified host citation collector can mark cited, same call/turn/source. No whole chat or arbitrary plugin node payload. Source links reauthorize exact immutable version and anchor.

Templates: `templates/list|prepare|preview|approve`; registration is distinct from activation. New template version/scope is explicit; compile migration carries exact templateId/templateVersion and is a separate reviewed draft. `draft/manual/prepare|submit` accepts only approved note path/reference selections and edited body; Core preserves trusted metadata, no Agent-approved stamp. Restore and full library history require full library management scope. `documents/impact` checks exact authorized doc/version and if narrowed only returns approved notes in that scope.

Source lifecycle: `documents/action/prepare|preview|approve` with current human management rights, exact review digest, verified source refs, retained immutable sources. Archive is not secure erase; historical citation can still open under authorized scope. Archived documents excluded from newly selecting versions; restore before new ingestion.

Distill: separate `distill` capability requires actual trusted session-selection callback and eligible Agent. `distill/selection` returns exactly the one user-picked current excerpt with receipt ID and SHA, no auto scan; `distill/prepare` takes receipt ID/hash only and revalidates trusted selection. Core retains candidate isolated until human approval of exact excerpt+Wiki, before which approved sources/search remain unchanged. Resume requires original valid receipt and renewed authorization. No browser/model supplied transcript, no implicit collection, no edits of prior published pages in distill. Actual source provenance identifies participant statement vs engineering truth. `authorizeSessionSelection` is an injected actual Host trust service, absent by default, not faked in product.

Actual native RC4 components, synthetic authority and deterministic editor are independently testable in the lab. Full PAIR RC4 shell with actual gateway authority/active task, native Agent model, real `@document`, trusted citation collector, genuine native session selection, both Mac & Windows secure file access and unload must be verified separately before any integration/release. No user credentials/source data, no remote deployment. Source API with POSIX safe handles is not proof of safe Windows reads.

### First-use navigation and scope

- **库管理** contains the available everyday actions (create, template, version history, close). **更多工具** groups the existing maintenance, distillation, sharing, cross-vault search and WikiSkill work by task, instead of presenting separate “original KC” variants. Host capability checks still determine what appears. The attribution in **关于知识库 Lite** identifies the original Knowledge Compiler. Nothing is sent to a model by navigating this menu.
- **文档 → 已登记文档** shows documents and immutable versions managed by PAIR. With a whole-library raw-read grant, **库内其他文件** opens the existing scoped inventory on demand. This includes raw originals without PAIR versions, attachments, verified derivatives, and outputs whose provenance is unverified. The view does not invent a version, evidence anchor, or approval; opening the list does not compile or transmit a file. Opening a file still checks its scope, snapshot and hash. A document-only task does not get the vault-wide inventory.
- **Wiki** keeps the full authorized KC note list, and separates knowledge pages from root notes and the two stock scaffold paths `wiki/index.md` and `wiki/skill-impact.md`. A nested user path such as `wiki/design/index.md` is not excluded. When only scaffold exists, the interface explains how to start and keeps the scaffold readable. A failed or unavailable list is not reported as an empty Wiki.
- **图谱** can already show indexes, maintenance notes, or explicitly included raw nodes. Its optional `wikiPages` counter is calculated from the active, authorized graph projection, never the demonstration or an unrelated vault. A verified count of zero explains the scaffold while keeping the native viewer and sample switch accessible. An unavailable count never produces an empty claim.
- Local opt-in check: `test/native-ux-management-browser-qa.mjs` runs through the actual sidebar and native rendering in a disposable Mac Cordis profile, with a synthetic vault and a fixture picker. It exercises a new vault, all maintenance-mode entries, a reviewed binding to an existing vault, native Wiki and graph, and hash-checked raw-file inspection. This is not an OS picker, Windows release, or production-data qualification.

### Bounded multi-file imports (profile-owned, unbound KC library)

Manager capability `canImportBatch` opts in. A new-file selection uses up to 16
originals and 32 MiB per atomic upload, not a cap on the library's document
count. A bound original directory still goes through its existing human-reviewed
writeback. Adding a version still uses the original single-document route.
Each document may retain up to 128 versions; the authenticated registry manifest
is limited to 24 MiB. At larger scales immutable KC snapshot copies still cost
disk and I/O; this is not an unlimited-storage or constant-time import claim.

- `POST documents/import-batch`: same owner/scope/vault headers as a single-file
  upload plus the exact base snapshot. Binary body: a 4-byte unsigned big-endian
  metadata length, UTF-8 JSON `{batchId,files:[{fileName,size}]}`, followed by
  the selected file bytes in order. The batch identifier is a fresh UUIDv4.
- After publication the response lists one decision per input index. `imported`
  includes the real document/version IDs, SHA-256 and parse outcome; `rejected`
  includes the rejection code. Parse failure does not pretend source bytes were
  never preserved. A structural or authorization failure aborts the transaction.
  No published row implies any Agent read grant, Wiki compilation or citation.
- `POST documents/import-batch/status` with the batch ID and fresh manager/vault
  guard queries the durable commit receipt, including after reopening PAIR.
  `found:false` does not prove an in-flight transaction is finished. Do not retry
  writes automatically. Explicit replay of the identical batch and original base
  returns that receipt; reuse with different input fails. On scope loss after
  commit, the response acknowledges the commit without returning file details.
