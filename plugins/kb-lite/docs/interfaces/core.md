# Lite P0: trusted local data core (implementation checkpoint)
Target: approved product Spec 857f54de (v0.1), reviewed read adapter a3ef366a/tree3e128e16. This package adds the data/Agent staging layer only; not a standalone app or production installer.

## Ownership and boundaries
`createRegistry({dataRoot,python,upstream})` is a trusted-host-only factory. `dataRoot` must be an already authorized, canonical local directory (selected by the profile/picker); no default home or example vault. Registry stores new KBs exclusively below `dataRoot/vaults/<opaque-id>`; other callers do not pass a path. Host supplies a verified principal/project scope, not identity fields from HTTP or model arguments. Core is not a transport or authorization service; host rechecks live task/session/grant on every event/read/open or mutation, also for the owner. A trusted `guard: async()=>boolean` and optional AbortSignal can bind calls to that live grant, checked again at the publication boundary. Calls must not expose internal paths or execute on document text. Windows secure directory-handle and identity implementation remains a product release gate; these trusted-root file operations are not a substitute for the reviewed native read boundary.

## Trusted JS API
- `createRegistry(...)` returns `createVault({vaultId?,label,principal,project,template?,signal?,guard?})`, `listVaults({principal,project,signal?,guard?})`, `getVault({vaultId,principal,project,signal?,guard?})`. The latter resolves only that scope; no arbitrary roots, no raw path from caller.
- A returned Vault handle has `getState(opts?)`, `listDocuments(opts?)` (DTOs, no paths), `importFile({authorizedPath,fileName,docId?,signal?,guard?})` (authorized temporary picker/upload path only, 32 MiB; explicit existing docId means a new version; otherwise new doc), `listAnchors({docId,versionId,...opts})`, `resolveEvidence({docId,versionId,anchorId,...opts})` and `openEvidence({...})` (original hash verified, returns a Buffer + MIME + safe DTO to trusted Host; no filesystem path in the public result). Document DTOs contain `docId,title,activeVersionId,versions[]`: version IDs, SHA-256, format, importedAt, size, parseState, coverage and anchor count. Embedded extraction anchors returned in a bounded initial list; listAnchors for full bounded set.
- `prepareDraft({docVersions:[{docId,versionId}],templateId?,templateVersion?,ownerTask?,requestedBy?,signal?,guard?})` returns draftId/baseGeneration/agentInstruction/selectedEvidence. These are explicit original/derived source permissions for *this* compile. getState includes pendingDrafts summaries scoped to the principal/project. Explicit resumeDraft({draftId,ownerTask,requestedBy?,signal?,guard?}) rebinds pending work; no automatic agent restart. Agent gets current approved model through PAIR; no independent provider or autonomous hook. Tool contract: `listDraftSources({draftId,...opts})`, `readDraftSource({draftId,docId,versionId,anchorId?,offset?,limit?...opts})` with bounded extracted-text pagination or one exact excerpt, and `submitDraft({draftId,pages:[{path,markdown}],deletePaths?:[],...opts})` edits only approved wiki-relative Markdown in a new private stage (preserves unedited pages; core generates index/log). No raw/stage path from Agent/browser.
- `previewDraft({draftId,...opts})` returns `{draftId,baseGeneration,reviewDigest,changes:[{path,kind,before?,after?}],findings,canApprove}`. `approveDraft({draftId,reviewDigest,reviewer,guard,...opts}) (reviewer must be the authenticated principal; guard explicitly returns true)` accepts only host-verified explicit human approval; Agent can propose and preview, not approve. `rejectDraft({draftId,...opts})`, `history(opts?)`, `prepareRestore({snapshotId,...opts})` (creates a fresh candidate/approval, not an in-place mutation), `publishedView(opts?)` (trusted host only: immutable OKF root, snapshotId, generation). Rebind native read owner after snapshotId changes, cancel old operations; keep known grant constraints. A new vault starts genuinely empty.
- `EvidenceDTO` = `{docId,versionId,anchorId,locatorType,locator,locatorQuality,snippet,displayName,sourceSha256}`. Locator quality exact or file-level. PDF page (not bbox), PPTX slide, MD/TXT line range, DOCX original XML paragraph/table row-cell and XLSX sheet/cell supported when mapped. Original document opens only via existing host authorized resource; do not interpret arbitrary markdown URLs as evidence. Wiki YAML key `x-pair-evidence: [{docId,versionId,anchorId}]` complements ordinary KC `sources` records. Candidate verifier checks source identities, allowed changed-note sources, mandatory schema and optional product template fields; a passed structural lint is not a fact approval. Version/scope semantics still require real Agent and human review.
- `signal`/guard accepted for each trust-boundary operation. Stable typed Fault.code names; no path/source text in failures.

## Single authority and recovery
One CURRENT pointer atomically selects an immutable manifest generation. It contains principal/project, doc/version/source hashes, template, approved snapshot ID and audit event/parent pointer. Immutable original/derived and snapshot directories are referenced only through that manifest. No SQLite/Neo4j, no separate daemon; no arbitrary markdown folder is silently converted or scanned. A single-writer exclusive lock serializes mutation across processes; crash lock requires explicit repair, never silently stolen. Approved snapshots retain Wiki/index/log and referenced derived source text. Candidate drafts are separate staging directories not reachable from CURRENT. Review digest binds the complete candidate hashes, base generation, template and selected source identity; one activation publishes the snapshot after validation, rejection/cancel/partial failure never changes approved content. A restore creates a new generation. Original bytes are hash-checked, previous versions retained. Failed storage may leave unreferenced objects or a lock for explicit repair; no auto-delete of user sources, no remote publishing. This P0 directory format is not a guarantee of OS-sandbox security or recovery on power loss until filesystem-specific integration is reviewed.

### Independent-review tightening
For a live product every CURRENT mutation may receive a trusted Host-only
commitBoundary(async rename) hook. Host admits it against the *same* scope
revocation/generation state and serializes admission with scope shutdown;
revocation/close waits for already admitted rename receipts. Core invokes
only the final atomic rename inside this hook. The hook must await its
callback. A callback accepted and completed is the publication point: later
receipt/final-directory-fsync or cleanup trouble yields committed=true and
warnings, with commitId/commitSha256/generation for re-check, not a false
rollback or blind retry. The guard is rechecked immediately before admission;
alone it does not promise cancellation of an already admitted OS move.

Review now verifies original hashes for all cited versions, and derived reads
recheck the corresponding original. PDF numbers are verified against direct
pypdf page content/order; slide anchors need independently read presentation
order and matching original text markers. Otherwise warn/downgrade; exact
locator never means full visual fidelity. Restore drafts cannot call Agent
compile tools. Existing pending drafts carry requestedBy/ownerTask and can
only resume after explicit Host grant; task-level binding is enforced by
Host (Core principal/project metadata alone is not task authorization).

Lock on a crashed write is intentionally not time-stolen. A trusted offline
maintenance controller can inspect recoveryStatus and, after explicit
approval and independently verifying EVERY writer stopped, call
recoverWriteLock({reviewer,confirmAllWritersStopped,guard,signal}). It checks
the authoritative pointer and an unchanged, empty lock directory; does not
delete sources/snapshots or reap arbitrary directories. This host maintenance
workflow and crash filesystem durability still require platform validation.

## P1: custom template, explicit versioned migration, document-scoped notes
- listTemplates(opts) returns versioned schema records: templateId, version,
  label, stock, levels[{id,label}], fields[{id,label,type:'text'|'enum',
  required,options?}]. Stock general-v1/product-v1 remain unchanged.
  prepareTemplate({schema,baseVersion:0 for new|current,ownerTask?,requestedBy?,
  signal?,guard?}) creates a definition proposal; previewTemplate({draftId,...})
  reports prior/schema, activeTemplate, impact (which existing pages need
  classification/fields), findings, reviewDigest and canApprove.
  approveTemplate({draftId,reviewDigest,reviewer,guard,commitBoundary}) stores
  the new immutable template version in the same authoritative manifest. It
  does not switch the active template or modify approved pages. No remote.
- Explicitly migrate: prepareDraft({docVersions,templateId,templateVersion,
  mode:'compile',...}) selects an exact registered target version. Existing
  approved pages remain untouched; candidate may need edits to all affected
  pages. Preview rejects incomplete/invalid target fields; only exact approved
  proposal atomically updates both the approved snapshot and active template.
  A custom note has x-pair-template:{templateId,version,
  classification:[{levelId,value}] in declared order,fields:{id:value},
  unknownFields?:[{id,reason}]} plus ordinary source/evidence/OKF metadata.
  Required fields must contain valid values or explicit unknown declarations,
  never guessed by the compiler. Classifications can explicitly say 待确认.
  Field IDs, version, classification order, enum values and unknown
  declarations are validated; no unregistered extra fields.
- Human edit: prepareDraft({mode:'manual',notePath,baseSnapshotId,docVersions,
  ownerTask,...}) requires the current approved page and its declared source
  scope. No automatic Agent. submitManualDraft({draftId,notePath,
  baseSnapshotId,body,...}) only accepts that page's new body. Core preserves
  trusted metadata, strips previous verified stamp, updates generated actor/time
  to human draft (NOT approval), and reuses previewDraft/approveDraft. The
  ordinary Agent submitDraft cannot write a manual draft. No arbitrary metadata
  or raw path from a browser. Template migration uses explicit structured
  compile proposal instead of the body-only editor.
- listNoteRefs({selectedDocVersions?:[{docId,versionId}],signal?,guard?}) returns
  [{path,title,refs:[{docId,versionId,anchorId}],snapshotId}] from approved
  manifest-bound snapshot content. Undefined means the entire authorized
  library, [] means no notes. A document-restricted selection only includes
  pages whose complete declared evidence set is within the authorized versions;
  mixed/unattributed pages do not enter the projection. Verify source hashes
  and anchors; an integrity failure is explicit. This is provenance gating,
  not semantic proof that every prose claim is fully sourced. The host must
  reconstruct a filtered index and graph with the same per-task allowlist,
  never expose the original full index/log to a narrowed scope.
- listVersionImpact({docId,versionId,...}) reports activeVersionId,
  sourceIntegrity, needsReview and approved referencing notes, not a blanket
  declaration that all old facts are obsolete. Human/Agent determine applicable
  change by scope. Multi-page edits/migration retain one atomic activation and
  compare-and-review exact diff. Archive/permanent deletion workflows, further
  custom template editor polish, and real PAIR task/graph hookups remain
  separate explicitly reviewed product gates.

### P1 reviewed source lifecycle (soft archive only)
- `documents[]` keeps each original document and every historical version. New
  fields `archived:boolean, archivedAt: ISO string|null`, and state
  `documentCount` (active), `archivedDocumentCount` (archived). Older manifests
  lacking fields are active. `listVersionImpact.archived` and
  `EvidenceDTO.archived` are explicit; archive is NOT a claim that previously
  approved facts became false. `history` generations differ even when the
  approved Wiki snapshot ID is unchanged.
- Trusted human management: `prepareDocumentAction({docId,action:'archive'|
  'restore',ownerTask?,...opts})` makes mode document-action pending.
  `previewDocumentAction({draftId,...opts})` returns {docId,action,title,
  baseGeneration,reviewDigest,before,after,versions,impact,retainsOriginals,
  canApprove,findings}; before/after have archived, archivedAt, activeVersionId;
  versions list per-version source hash, parse state, sourceIntegrity; impact is
  the current referencing approved note paths/titles/refs. If originals are
  unavailable, show this explicitly; archive performs no byte writes/deletion,
  restore is blocked until originals are verifiable.
  `approveDocumentAction({draftId,reviewDigest,reviewer,guard,commitBoundary})`
  requires exact versioned preview and real human grant; returns committed
  receipt + archived, archivedAt. `rejectDraft` rejects this candidate; stale
  candidates require a new review. No automatic edits/deletes to notes or raw
  source. Old / mixed historical evidence remains independently resolvable with
  permission. Do not add archived sources to new compile or task default scope.
  Restore before importing a new version or compiling an archived doc; approved
  historical note body correction may explicitly select its original archived
  references using authorized manual review. A narrowed selection cannot modify
  or remove an approved Wiki page whose prior declared sources are unselected;
  this applies before staging, preview and final approval. Multi-version
  selection still supports old/new versions simultaneously.
- **There is no permanent delete API in P1.** Removal of notes from the active
  Wiki is a separately reviewed candidate, retains prior snapshots and never
  deletes raw bytes. Future source deletion requires separately approved product
  policy and a real human management grant, exact doc/version/hash inventory +
  all current/historical/pending and cross-feature reference impacts, explicit
  retention/backup/recovery terms (including whether copies still exist), no
  automatic cascade, independently reviewed transaction semantics and native
  tests. An archive is not a secure erase.
- Host must maintain distinct human management vs task read grants, include
  authorized doc lifecycle in listing, allow normal user preview/cancel/history
  and restore, update task choices after archival without silently broadening
  scope, and recheck current scope for historical evidence clicks. That UI and
  real native task wiring are separate integration gates.

### P1 explicit opt-in session excerpt (no collector)
`prepareDistillation({selectedText,provenance:{sessionOpaqueId,selectionId,
selectedAt,turnRefs,excerptSha256,approvedBy},consentId,ownerTask,requestedBy?,
signal,guard,commitBoundary})` is a TRUSTED HOST call only. Host must obtain a
specific source session, exact picked excerpt, receipt and current explicit
human opt-in via a separately authorized session-selection service. Browser/
Agent cannot self-assert text or provenance; only the checked opaque selection
receipt may reach that service. If that real service/approved Agent capability
does not exist, disable the feature, not a substitute scanner/model. Core
checks selected UTF-8 bytes and SHA, <=256 KiB, unique opaque turn IDs, principal,
current guarded task. Receipt is single-candidate and only its hash stored;
raw receipt not returned. No automatic session ingestion/global hooks, provider,
external call or full-history transfer. Session excerpt is participant speech,
not a validated engineering document or automatic verification.

Returns mode=distill, selectedEvidence with new doc/version IDs and existing
Agent instruction + evidence caveat. The elected text is immutable in a
private draft-local source folder until explicit human publication; normal
`listDraftSources/readDraftSource/submitDraft` are bound to that exact draft
by Host and see only selected excerpt. Proposals may add new pages only,
re-edit those new candidates or discard them; cannot overwrite/delete prior
published pages. Candidate must actually reference the excerpt. Original
approved doc list, CURRENT, Wiki, search, graph and evidence endpoints stay
unchanged until publication. `previewDraft.distillation` gives {origin,
docId,versionId,excerptSha256,selectedText,retainsOriginals}; Host exposes this
only to authorized reviewers who confirm exact excerpt+note diff. The origin
includes source kind, session/selection IDs, turn refs and consent digest; not
full chat. Review binds provenance, source hash, proposal, base generation and
exact diff digest. `approveDraft` copies verified bytes for eventual ledger,
then atomically publishes both new document and Wiki with event distill-approve
at the one CURRENT linearization point. No second authoritative state or
extra background process. Public evidence identifies sourceKind=session-excerpt
and exact original excerpt; it is never presented as proof of truth of a claim.

`resumeDraft` for mode distill additionally needs original `distillConsentId`
and newly checked authorization; no automatic execution on restart.
`rejectDraft` closes pending generation, and revoked/expired scope refuses new
reads/approval. No rejected/stale candidate is in approved search or document
listing. For safety/recovery, private candidate files and a failed-before-
publication copy may remain on disk inaccessible through approved APIs; exact
retry checks byte equality, and no blind cleanup touches user originals.
Physical deletion/retention of rejected candidate contents is a distinct
future explicitly approved lifecycle action, not implied by rejection.

### Candidate write boundary receipt
Every prepare, submit, resume, preview and reject that atomically writes private
draft metadata now passes the same trusted commitBoundary hook and returns
`draftCommitted:true,warnings[]` if its private rename completed. This is NOT
`committed:true` for a CURRENT/approved publication. Scope admission and
retirement must serialize those draft writes too; Host must not expose late
private details after revocation or dispatch a model from a stale receipt.
A post-rename receipt failure returns the committed candidate receipt with a
warning instead of falsely reporting no draft write. Recheck pending state
using new authorization rather than blind retry. Staging files prepared before
a declined metadata rename may remain orphaned and never become official. The
post-CURRENT approved status receipt is only best-effort and intentionally
does not reenter admission; authoritative history already records the result.
