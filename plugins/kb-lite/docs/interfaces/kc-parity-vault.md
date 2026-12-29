# Native KC canonical vault adapter (P0b)
PAIR KB Lite is architecturally lightweight compared with Standard/WeKnora; it must not reduce the original pinned KC product. Original KC v1.4.6 remains the authoritative CLI and file format. PAIR adds task scope, immutable historical receipts, source/version provenance, review and native UI. Nothing in this module creates a vector/graph DB or replaces original query/correction/extraction algorithms.

## Implemented transactions
- `prepareKcOperation({operation:{kind:"init"|"import"|"cli",command?,options?},authorizedDirectory?,ownerTask,signal,guard,commitBoundary})` returns a private candidate in the existing `Vault` registry; init uses unmodified upstream vault-init. Import must start from a fresh empty library, avoiding silent overwrite. CLI uses actual pinned runner (`vault-correct` apply, `vault-lint`, `vault-extract`). Do not provide raw argv. Full library host authorization is required. Existing `previewDraft`, `approveDraft`, `rejectDraft` bind exact tree and manifest CAS to authorized human review.
- `runKcRead({command,options,allowRaw,signal,guard})` permits original query, lint audit and correction plan inside private stage. Raw query needs explicit raw consent. Output of the original runner retains native data/diagnostics and masks its private scratch path; very large output currently reports the runner overflow rather than silently declaring a full inline result (native paging/export remains a gate).
- `listKcRawNotes({docVersions?,signal,guard})` returns exact path roster and snapshot digest. A restricted doc/version subset only receives corresponding already-registered exact raw path, never guesses from filename; empty subset returns nothing. Imported KC legal Markdown notes without PAIR anchor are unverified by PAIR, not invalid; full-library can list them, narrowed scope cannot.
- `exportKc({authorizedDirectory,folderName,signal,guard})` writes a fresh named child in selected directory, never overwrites. Binary source/hash/size, KC root purposeful index/log, wiki, bases, normal hidden metadata/cache and empty folders are preserved. Full source bytes and directories are included in seal; ordinary PAIR compile/manual/distill can preserve canonical extra files rather than dropping them. Existing PAIR original/current digest contract unchanged for legacy vaults.
- Native review returns full text for root/Wiki/raw Markdown; binary/non-note `before/after:null` plus exact before/after SHA256 and byte sizes. Exact paths/empty directory changes are included. Original linter findings remain visible and informational for importing or improving preexisting KC content; invalid PAIR provenance is still a hard blocker. Original PAIR source/version anchor checks remain. Imported raw external source bytes are not fake PAIR anchor records.
- Original cache/force may replace a proven derived raw Markdown output from exact same pinned original binary/source CSV, confirmed by prior cache source SHA and derived frontmatter. Old derived snapshot remains unchanged. Existing raw inputs incl plain Markdown and PAIR registered references, historical source assets are never overwritten by correction/lint; unqualified derivative media changes explicitly fail. A separately qualified transparent version/derivation path is needed for all visual regeneration variants.

## Trusted directory contract
The native Cordis picker/host creates `authorizedDirectory={path,identity:[deviceString,inodeString]}` (actual `canonicalDir` result). The browser/model may not authorize paths or identity strings. The local POSIX copy worker uses root pin identities, directory-handle-relative opens/stat, O_NOFOLLOW, excludes symlink/hardlink/special file traversal, rejects path collisions, streams source file bytes, checks file and directory identities before/after, writes exclusively. Source and destination cannot overlap. The private candidate's digest binds to actual copied bytes. Root .git control state is explicitly excluded in the receipt; normal KC .gitignore/Obsidian data/bases retained. External Obsidian executable/plugin activation configuration is refused rather than silently executed/copied. Explicit separately approved import of third-party executable plugin config is out of scope. Actual Windows directory boundary not qualified.

## Acceptance and remaining limits
Mac actual Node/Python, pinned KC in official PAIR tree:
- Original init with all native empty directories/metadata; no publication until human review.
- Import a real original KC synthetic vault with 21 MiB binary asset (larger than the old entire snapshot budget); exact tree digest/metadata/paths incl empty directories verified; original root unchanged.
- Actual query with/without explicit raw, actual correction plan zero writes, rejected correction candidate leaves CURRENT, approved exact diff updates new immutable snapshot and old snapshot/raw unchanged. Export and original KC CLI query in relocated directory.
- Actual CSV default 150 rows and force/maxRows=155 in a separately reviewed derived revision; historical derived text and original CSV unchanged.
- Negative stale root identity, symlink, invalid approval digest and no-overwrite export.
- Existing core-p0 (10 tests) passed against same unchanged old contract. UI/host full native browser, native product UI/Agent actual original Skill invocation, all other bound-directory write workflows, full original lint/dedup/migrations/remote qualification remain separately gated; this checkpoint is not full product parity.

## Same physical directory correction, source follow, and native authoring
- `createVault({kcCanonical:true,...})` runs actual original vault-init and creates native content directly for a newly confirmed empty KB. A generation-zero fresh starter with no registered docs may be explicitly replaced by a reviewed original import/bind candidate, not by an automatic migration of any existing KB.
- `prepareBindOriginalVault({authorizedDirectory,...})` creates an immutable candidate from the chosen physical directory. Human review and fresh root identity/digest compare must pass before binding. Public state only returns `kcBound`, never the actual machine path. Thereafter external directory is the canonical current content; internal snapshots are sealed historical/review receipts, not independently writable content. Reads fail clearly rather than use stale internal facts if external root bytes changed. Current implementation rechecks full external content in a private streamed copy for correctness; optimization of repeated verification is a later measurement, not a promise of fast external vault read.
- Actual original correction is planned/applied on the private KC candidate. After human review and explicit exclusive-writer window, PAIR persists the exact before/after SHA256 journal; POSIX directory-FD worker transfers only reviewed changed existing Markdown bytes. It never writes raw sources or copies unrelated changes. Each file replacement is atomic, but multiple file replacement and internal CURRENT are **not** one cross-root atomic operation. A pending journal blocks content reads and ordinary writes, and public `getState` returns only recovery metadata.
- `recoveryStatus`/metadata indicates pending draft/review receipt. `recoverKcWriteback({choice:'complete'|'rollback',authorizedDirectory,reviewer,signal,guard,commitBoundary})` requires the re-confirmed exact directory and human approval; no arbitrary external path. A mixed tree may contain only the journal's exact before/after images, with other directory/files identical. Unique journal-named incomplete temp can be removed only if its bytes exactly match a prefix of an approved old/new image. Unknown concurrent changes are refused and left untouched. Standard filesystem replacement has a final CAS/replace race with a non-cooperating third-party writer, hence the explicit user exclusive-writer notice; no claim of distributed locking.
- The initial bound checkpoint covered existing-note original correction; the following generalized journal section supersedes that scope. Still-unqualified bound-directory writes (normal PAIR compile, immediate single-file import, restore) explicitly return `KC_BOUND_OPERATION_UNQUALIFIED` rather than diverging the internal history from the original directory. Pure internal native vaults use existing full reviewed candidate flow.
- `prepareKcOperation({operation:{kind:'skill-draft',changes:[{path,markdown}|{path,delete:true}]},...})` admits exact original Skill-produced Markdown proposals for wiki + root index/log/purpose, not mutable raw/hidden/config. Existing source/anchor validation remains where declared; ordinary native KC sources need not invent PAIR anchors. Native authoring cannot stamp human verification. Host must establish true original Skill invocation and task authorization; this adapter does not claim a model ran from a typed proposal alone.
- `readKcSource({relativePath,expectedSnapshotId,maxBytes,guard})` reads exact sealed canonical raw entry with SHA256/size/MIME, no host absolute path/fake anchor. Host authorizes note's actual source relation, current raw/document scope and expected snapshot separately. Derived Markdown is indicated only when metadata matches a registered binary raw SHA. Inline caller's byte limit yields explicit stream-required status; larger source streaming UI remains unqualified. After moving a complete vault to another directory and new profile, native relative source paths and exact source hashes remain valid.
- Original lint can stage a successful command or a fully parsed completed health audit exit 1 only; block77, invalid exit2, other failed/partial status cannot become approved candidate. Native human stamp remains explicitly unavailable pending the trusted exact actor flow; no ersatz human stamp is generated.
- Export creates a visible PAIR-EXPORT-INCOMPLETE.txt marker, copies to an exclusive new child and verifies every actual target file/dir SHA and identity; removes marker only on verified completion. An interrupted export remains clearly incomplete and a repeat won't overwrite.

Additional actual Mac synthetic verification (Node+Python+pinned KC, no real account/data):
- Same chosen physical directory bind leaves source untouched until actual human approval. Approved original correction updates that directory; external edit between preview and approval is refused. Simulated failed CURRENT receipt leaves explicit journal, refuses reads; confirmed rollback and complete work. Original KC query directly on the same directory reads corrected fact. Fresh profile opens relocated copy and exact raw source resolves by relative path/SHA.
- Multi-file original upstream tri-state fixture: authoritative fact corrected, restatement refactored to actual original link, historical source preserved. Synthetic interrupted mixed preimage/after-image + journal-named partial temporary artifact recovered without modifying historical source.
- Original Skill authored synthetic reciprocal links, synthesis, index/log as one private candidate, raw write disallowed. Original lint repair escaped pipe and completed audit state, invalid flag/stamp refused. Original completed exit1 vs block77/error2/partial gate checked.
- Incomplete export fixture remains clearly marked and repeat refuses overwrite. Native CSV force produces full before/after Markdown and source/derivative SHA receipt. Existing core-p0 **10/10** plus native transaction **10/10** passed (20 total). Exact native UI and cross-product Agent orchestration still separately tested by host team.

## Source registration in native canonical vault
- Explicit existing `importFile` into a fresh/current native internal canonical vault now admits the unchanged original bytes to a unique top-level raw path `raw/pair-<docId>-<versionId>.<format>`, bound to the source SHA in version metadata. This and document/source registration advance the same existing CURRENT, not independent writable storage. Older snapshots and existing version anchors remain immutable. The existing bounded PAIR extraction cache can help but is not the authority for original KC raw/Agent decisions. Same-doc same-SHA upload returns existing version/raw identity without duplicating the current snapshot.
- Original KC additional CSV, local HTML/MHTML and legacy XLS are admissible as exact raw files, file-level evidence only and explicit unparsed receipt until real parser/native tool. Actual original extraction of unsupported local HTML fails visibly; no synthetic Markdown interpretation is invented. Untrusted HTML/MHTML are downloadable raw octet bytes, not active HTML documents in PAIR. Legacy non-canonical six-format behavior remains. Existing single-upload 32MiB Host budget is explicit; directory streaming supports larger ordinary files.
- Native raw roster can include exact version's original Markdown and actual extracted Markdown only after the original ingest cache, sealed original SHA and extracted frontmatter all agree. Raw authorization is not inferred from title or duplicate basename.
- `prepareKcOperation({operation:{kind:'ingest-directory'},authorizedDirectory,...})` privately captures the selected directory's regular files, assigns unique top-level raw filenames compatible with stock KC's raw/all scanner, records each original relative source name/path/SHA/size in approval and history, and preserves all old content. Actual original parsing is a separate deliberate original CLI/Agent operation, not an automatic background model call. Git control files explicitly excluded; symlink/special/external executable plugin data not followed. Bound external-directory *immediate single-file* registration remains refused; reviewed folder source additions are qualified by the generalized journal below.
- Durable writeback journal publication itself uses an atomic complete file rename after syncing content, and external writes do not start if directory durability is unconfirmed. A malformed/unknown journal remains untouched, exposes only recovery flags, refuses ordinary reads/writes and requires explicit offline diagnosis rather than guessing or auto-deletion.

Actual additional verification: source fixture CSV 2,869 logical bytes adds exactly 2,869 bytes to current canonical content before any Agent or extractor; sealed PAIR source copy/immutable snapshots separately add historical storage (not a claimed physical-disk benchmark). Original CSV extraction maxRows=155 truly generates a scoped derivative and exact file-level provenance; duplicate source reuses identity; two CSV versions retain original bytes. Native HTML raw survives actual unsupported parse. Folder A/B same basename raw scan yields distinct original outputs. Invalid journal is explicitly surfaced with no content/auto-deletion. Dedicated native 13 + unchanged core-p0 10 = **23/23 passed** on actual pinned local toolchain. Export of a native KC note/source and relocated fresh profile source follow are proven; portable rehydration of PAIR extension anchor ledger in an otherwise fresh profile is **not yet qualified**, so do not label it equivalent to the native original source path proof.

## Generalized reviewed same-directory native writes
The same durable journal now supports exact reviewed file create/update/delete and empty-directory add/remove. It is not a new knowledge store and does not claim atomicity across files or independent programs. The approved candidate still comes from original KC or original Skill-authored Markdown; this adapter transfers only the exact candidate delta. Newly created files on qualified macOS use the system SDK's `renameatx_np(...,RENAME_EXCL)` (verified header sys/stdio.h) for atomic no-overwrite publication, no intermediate hardlinks; modification remains per-file CAS + atomic replace; deletion is per-file CAS then unlink; directory removal is empty-only. Third-party writers must not change the bound root during the user-confirmed exclusive window. Existing external regular file modes are preserved, deleted/recreated files restore the recorded preimage mode; complete ACL/xattr/dir-mode equality is not claimed.

Qualified current bound operations:
- Native Skill exact authorized Wiki Markdown create/update/delete incl nested directories and explicit root index/log/purpose updates.
- Original KC correction as before.
- Original `vault-lint` repair, non-raw metadata/manifest changes and completed audit status only; no raw source modifications.
- Actual original `vault-extract` new raw derived/cache files, explicitly verified old derived Markdown revisions; unchanged raw originals including existing media/path protection remain. Original extraction cannot alter non-raw content.
- Private reviewed directory-source registration adds only new collision-free raw files (no overwrite/delete, original selected source tree unchanged), then original extraction may be independently requested.

Recovery recognizes only exact old/new file content or exact absence, and approved mixed directory membership. Unknown collision or additional content remains untouched and blocks ordinary use until explicitly resolved; known journal-named partial temp may be cleaned only if its bytes match reviewed image prefix. Legacy correction journals remain readable. All ordinary operations recheck journal while holding writer lock, as proven by deterministic before/after queued rejection. Journal publication must complete atomically/durably before any external write.

Actual Mac synthetic acceptance: original KC bound Skill creates nested note and second synthesis, deletes an existing Wiki note and updates index/log; simulated CURRENT receipt failure restores exact before tree and deleted file mode on rollback; mixed recovery recreates absent new directory/file, preserves unrelated collision on rejection, and completes after the approved mix is restored. Original CLI directly reads new note in same directory. Actual original lint escaped-pipe repair and CSV native derived/cache creation/force155 write to same directory; approved folder raw source added without touching prior originals. Direct macOS primitive test attempts a same-name collision and observes neither independent destination nor approved temp overwritten. Windows, generic legacy PAIR compile/restore/immediate single-file import of a bound directory, dedup human selection and stamp, portable PAIR anchor ledger, and visual derivative revision variants are not implied qualified.

Native prepare/bind may include compare-only expectedSnapshotId and expectedGeneration, verified under the acquired write lock before any candidate/private source copy. Actual synthetic stale snapshot and stale generation after another commit both reject STATE_CHANGED and leave draft directory unchanged.

## Original purpose, true no-op, and local pattern pull
- `readKcPurpose({expectedSnapshotId,signal,guard})` returns exact original purpose.md bytes (including frontmatter), relative path, size and SHA; checks bound same-directory state and rejects a stale snapshot. The original Skill's complete Markdown purpose changes can be reviewed/published, including a missing-purpose root file creation; root document deletion is not admitted.
- Native `prepareKcOperation` with an actually unchanged candidate returns `{unchanged:true,committed:false,published:false,baseGeneration,baseSnapshotId,originalResult,kcOperation}` before creating a persistent private draft directory, writeback journal or new snapshot. Genuine same-content initial bind remains a meaningful user-reviewed binding metadata transition even without content diff.
- `operation:{kind:'pattern-pull',overwrite?:boolean}` and trusted `authorizedDirectory` shared-root identity invoke actual original KC local pattern workflow. Current vault and selected read-only shared source are captured into independent private roots; bound external root overlap is rejected. Original plan/apply and workflow verifyCandidate digest must agree with the actual sealed candidate; exact raw originals remain unchanged. Approval publishes only allowed original Wiki concept/pattern, index/log deltas; a bound target uses the generic same-directory journal. Never writes shared source, enables remote, or silently overrides pre-existing patterns. `overwrite:true` is explicit and still reviewed.
- Complete normalized original plan/applied receipt files for a changed candidate are streamed into its private draft and bound by SHA+workflow review digest. `readKcPatternResult({draftId,field:'plan'|'applied',expectedWorkflowReviewDigest,offset,maxBytes,guard})` verifies full receipt hash/current draft and pages 64KiB maximum per response, not a total receipt limit. True no-op gives actual inline result if available and explicit outputOverflow otherwise, no pretend pending review. Outgoing share to existing external destination is a separate grant and write transaction, not this pull path.

Actual synthetic Mac pinned tests: exact purpose frontmatter/updated root content with stale snapshot refusal; original cached CSV and unchanged lint (bound+internal) no draft/no journal/no publish; exact same-content bind; original local pull actual plan/apply receipts reconstructed from 17-byte pages, same-root approval, repeat skip unchanged, explicitly reviewed older-source overwrite, original shared source and raw bytes retained.

Integrated local regression on the pinned actual Mac runtime after purpose, no-op, stale-form and pull changes: core-p0 10 + canonical/native transactions 22 + original local workflows 5 = **37/37 passed**, zero skipped. This is not the external-share destination, Windows, real-model or full UI gate.

## Explicit native original raw inventory
`listKcRawSources({expectedSnapshotId,signal,guard})` is trusted full-library UI metadata, not an Agent grant. It lists one exact canonical raw path per row with displayName, byte size, SHA256 and safe MIME (never raw content or machine paths), current snapshot and counts. Actual registered ledger path+same SHA identifies PAIR original; PAIR derivative path must match the exact registered extraction SHA; original KC derived mapping requires the actual sealed cache's source/output paths, exact source SHA and output frontmatter (and source_file when supplied), with a unique source. Ambiguous or unverifiable derived markers are visibly unverified, unknown raw/assets are attachments, and ordinary unregistered raw is not given invented PAIR docId/version/anchor. Exact existing PAIR pairRef permits UI deduplication. Cache status "verified" is cache file integrity/JSON readability, not a claim that all derivations are valid. Native bound input with zero PAIR ledger docs can still show its original KC raw inventory in an explicitly entered library Documents UI. `readKcSource` issues exact bytes (unknown file formats use application/octet-stream) and identical classification only after independent host authorization; restricted raw-note Agent roster shares this proof and never broadens by name/title or ambiguous cache.

Actual Mac checks: core-p0 + native + local workflows **38/38**, including a bound vault reporting zero PAIR ledger documents but real unregistered source/bytes in native raw inventory, CSV verified derivative, ambiguous cache refusal, attachment/unknown format, no duplicate physical raw path and exact restricted version roster. Tightened the cache read itself to existing O_NOFOLLOW/exact-sized secureRead and reran the 3 affected native scenarios, **3/3**.

## Original KC human OKF verification stamp (trusted native human only)

Source: original pinned KC scripts/vault_lint.py approve_human_note
and main --approve-human branch; scripts/okf.py stamp_human_verification and
derive_trust_tier. The original updates/appends the named human's verification
event in YAML, retains previous other events, and preserves Markdown body bytes.
It can promote a current verified event to human-reviewed, but an event older
than generated.at is not current. This is a human-review audit marker, **not**
independent proof of the claims or a guarantee of engineering truth.

    const note = await vault.readKcHumanStampTarget({
      notePath, expectedSnapshotId, guard, signal
    })
    // Display full exact note to the native person, not a truncated summary.
    // note includes {path,snapshotId,sha256,size,bytes}; no host path.
    const candidate = await vault.prepareKcHumanStamp({
      notePath, expectedSnapshotId:note.snapshotId,
      expectedNoteSha256:note.sha256,
      reviewer:actualOwnerPrincipal, ownerTask,
      guard, signal,
      authorizeHuman: proof => actualExplicitHumanReview(proof)
    })

The separate trusted method requires an owner callback that verifies the actual
current human approval of exact vault/snapshot/note path and byte SHA. Calls the
original command only after acquired write lock, exact snapshot & source SHA,
actual owner and positive callback. The actor comes from the authenticated
principal in the upstream allowed human:<id> grammar (non-representable opaque
IDs map to a stable hash-derived pair-owner actor), never a model-specified
name, browser assertion or guessed OS username. Core rechecks active authority,
and the bound physical source after the callback if applicable.

The original runner receives the trusted humanApproval:true and derived actor
only in this operation. The generic CLI/Agent prepareKcOperation and read routes
still reject approveHuman; a candidate or model cannot claim verification.
Original path containment, reserved/ignored names, valid strict YAML and UTF-8
validation are retained by the stock command. The adapter checks successful
stock JSON actor/path/verified event and actual trust tier, exact one-note-only
delta, original raw unchanged and byte-for-byte Markdown body. Human proof and
stock resulting actor/event/trust tier/receipt SHA/after-note SHA are attached
to kcOperation.humanReview and bound by the normal candidate review digest.
A real unchanged stamp produces unchanged/no candidate.

The candidate is private. The user must then separately review the exact
diff and explicitly approve the ordinary draft with exact reviewDigest.
Publication uses the existing canonical/bound journal and recovery semantics;
no new mutable KB or direct unreviewed publication. A future-generated note
may still have an unverified trust tier after the stock stamp; report exactly
the returned tier, not automatic human-reviewed. A rejected or stale proposal
cannot apply and original files/history remain intact.

Synthetic Mac qualification: actual owner-only exact note read, generic
stamp denial, denied callback and wrong owner/stale note/snapshot rejection
without candidate, true stock actor refresh with other actor retained and
CRLF/body preserved, original source bytes unchanged, separate exact human
review and actual same-physical-root publication; stock lint verifies current
human-reviewed tier. Also stale physical bound source during confirmation
refuses; future generated timestamp preserves stock unverified trust tier.
Native UI provision of exact full note and actual human review/approval is
a separate integration gate. No real user materials, external models, or network.

## Original WikiSkill dossier and persistent impact ledger

Trusted host-only entry:

    const candidate = await vault.prepareWikiSkillPersistence({
      expectedSnapshotId, ownerTask, requestedBy: actualOwnerPrincipal,
      guard, signal,
      prepareOriginalCandidate: current => prepareWikiSkillPersistence({
        // Existing trusted native diagnosis/evaluation/Agent dossier receipts,
        // exact selected baseline/candidate/suite, qualified native scanner,
        // genuine owner preparation authorization and live receipt checks.
        ...trustedCurrentWikiSkillInput,
        vaultStageRoot: current.sourceRoot,
        expectedSnapshotId: current.sourceSnapshotId,
        expectedSnapshotDigest: current.sourceDigest,
        guard: current.guard, signal: current.signal
      })
    })

The callback is not a browser or Agent-provided function, input or provenance.
It runs the original pinned helper against an admitted actual current canonical
snapshot under the registry write lock. The original v1.4.6 evaluator executes
again on the authorized selected baseline/candidate/suite; original metrics,
case comparisons, decision and stock impact ledger must match actual receipts.
Helper proposes Agent-authored sanitized wiki/patterns dossier, index/log and
stock generated wiki/skill-impact.md append only. No raw transcript file,
installed Skill, or lifecycle activation is copied here.

Core rechecks the helper's actual verifyCandidate() response; validates exact
sha256(jsonBytes(provenance)), pinned original upstream, snapshot/digest,
hash-only typed diagnosis/evaluation receipts and decision, exact Agent dossier
digest, old/new SHA for every whitelisted change (including the ledger's actual
prior bytes), and append preservation of existing ledger history. Does not
accept arbitrary provenance or ledger edits through this trusted entry. Generic
prepareKcOperation rejects the wikiskill-persistence operation kind. Approved
original helper may produce ACCEPTED or REJECTED; both are real proposals to
retain knowledge about the outcome. REJECTED does not activate a Skill.

Preview and separate exact human approve are the same native canonical review
and history/writeback transaction. kcOperation.kind is wikiskill-persistence,
with typed provenance and proposalDigest bound into the reviewDigest.
Raw sources stay unchanged. Existing bound physical KC directory uses the
same exact changed-delta journal (limited to added/modified dossier/index/log/
ledger and new dossier directories). No automatic rollback or removal of
previously retained knowledge when deciding Skill activation. Creator's explicit
separate installed-skill lifecycle is not this operation.

Actual native synthetic test combined original qualified scanner, actual stock
diagnosis, original evaluator, actual owner-scoped selected receipts, genuine
existing bound original vault and helper. ACCEPTED then REJECTED actual stock
ledger entries persisted in the same physical directory after separate review,
prior ledger and exact original raw survive, persisted typed history matches
actual outcome; no model/tool transcript copy or installed Skill activation.
Stale snapshot, missing prep approval, generic model route and forged changed
ledger against exact helper proof are refused before allocating a candidate.
Native UI/Creator product acceptance remains separate.

## Additional stock local tools

runKcRead accepts actual original vault-correct plan with optional stale
claim, target/title or auto discovery. Apply is a separately reviewed private
candidate and still requires explicit nonempty stale text and corrected fact
as stock requires; target/replacement are optional. Candidate receipt stores
actual nullable target and hash of admitted fact/stale/replacement and auto
choice, with actual stock result. It never automatically applies a plan.

runKcRead additionally supports original vault-eval offline topology/scale
(topologyOnly, scaleNodes) and selected exact existing canonical suite
with optional stock metric thresholds. Original retrieval evaluation consumes
raw as well as compiled Wiki; require explicit current raw grant except
topology-only with a non-raw suite. Actual threshold failure stays exit 1,
not a fictitious success. No provider, LLM, report output file or remote
operation through this read API. An optional expectedSnapshotId is checked
inside current core read. All read execution is in a private exact stage,
verified unchanged after the command.

Original vault-sanitize-check uses explicitly selected existing relative
Markdown files/directories (the stock omitted-target default points to
a home shared repository; never invoke it implicitly). Scanning raw requires
current raw permission. Read-only check accepts strict and returns the
original findings/exit. To request original repair, prepare a native private
cli candidate with vault-sanitize-check, {targets,strict,fix:true}, and
trusted allowRaw if the explicitly selected scans include raw. Verify actual
complete stock report/schema/exit (including genuine residual findings exit 1)
and exact fixed-file delta. Stock repair modifies only concepts/patterns
Markdown; unrelated/raw content protected, and changed paths must exactly
match stock fixed_files. Separate ordinary review, approval and bound
writeback; no guarantee that residual DLP findings were cleared or that
scanner certifies confidentiality.

Actual Mac source tests: stock optional-target/optional-stale/auto plan,
original explicit-stale apply without target on same physical vault; actual
topology/scale, selected raw-aware retrieval suite with threshold exit 1,
raw/read-only target denials; read-only original strict sanitizer with
findings, original selected repair with remaining non-rewritable finding
and actual bound same-root publication. Unrelated/source files preserved.

## Original KC dedup manifest selection and application

Generate stock proposal artifact with normal reviewed prepareKcOperation
command vault-lint and options {dedupManifest:'dedup-review.json'}.
This writes only a new explicitly selected canonical relative JSON artifact
(no overwrite, no raw bytes). Stock generates all proposals approved:false.
Only its informational scratch absolute vault_path is normalized to
<selected-vault>; preserve original proposal order, IDs, reasons, endpoints,
similarities and exact SHA claims. Store original artifact SHA and normalized
artifact SHA. Original apply ignores informational vault_path. The artifact
itself is reviewed and published, not automatically applied.

    const page = await vault.readKcDedupManifest({
      manifestPath, expectedSnapshotId, offset:0, limit:128, guard, signal
    })
    // page.sha256 is exact selected artifact bytes; items are actual stock
    // proposals and whether both note SHA preimages still match current tree.
    // Repeat with nextOffset for all proposals; do not expose private paths.
    const candidate = await vault.prepareKcDedupApply({
      manifestPath, expectedSnapshotId:page.snapshotId,
      expectedManifestSha256:page.sha256,
      approvedProposalIds: explicitlySelectedProposalIds,
      reviewer:actualOwnerPrincipal, ownerTask, guard, signal,
      authorizeHuman:proof=>actualHumanSelectionReview(proof)
    })

Selected approval list must be nonempty, unique, actual stock IDs. A trusted
native human callback sees exact manifest/source snapshot/selected endpoint
and SHA proof. Core revalidates manifest SHA and selected current note SHA
under acquired write lock and checks actual bound physical source after any
approval wait. An exact existing selected original manifest is allowed;
selected raw manifest needs explicit allowRaw and immutable raw remains
unchanged. Others cannot assert approval through generic Agent CLI:
prepareKcOperation applyManifest is refused (separate actual human route).

Only selected entries are approved in the private cloned manifest and all
others explicitly unapproved. Run real original --apply-manifest: validates
stock containment, prechecks CAS on all selected proposals and conflicting
chains, performs merge, link rewrites and chronological log. Verify exact
completed stock applied IDs/endpoints and admitted changes; restore originally
selected manifest bytes in the private stage before candidate seal. Durably
reviewed operation contains selected proposal/manifest SHAs, selected IDs and
actual original result hash. Large stock JSON output is read from complete
original spool if necessary, not silently truncated to fake success.
A separate exact diff review/publication uses current existing native
transaction/bound journal. Original raw, historical notes, SKILL.md and
unselected proposals are preserved. No automatic retry on stale selection.

Actual Mac test: existing bound original KC vault with two genuine independent
duplicate groups, stock generate two proposals into portable artifact, page
each actual proposal, no generic apply/no artifact overwrite/no empty or
forged selection/no wrong digest, positive native explicit selection of only
one stock proposal, exact actual original same-directory merge and link/log
update while separate unselected pair/source/Skill/raw and original manifest
bytes remain. Later approved note edit leaves stock proposal stale and fails
before human callback, no automatic rebasing or external writes.

The durable WikiSkill dossier receipt also includes the exact ordered
selectedProposalIds, selectedProposalsSha256, instructionSha256 from the
actual native owner selection lease. These hashes/IDs, not full trace or
prompt text, are bound into proposalDigest and the canonical reviewDigest
so explicit human choice remains auditable after restart. The original
trusted helper revalidates the actual scoped lease; core validates typed
nonempty unique stock proposal IDs and digest fields before candidate seal.

## Bound original KC single-file admission and version ledger

The ordinary unbound PAIR import API and existing extraction/immutable source
admission path retain previous semantics. For an explicitly bound actual
original directory, the owner upload handler already holds a trusted staged
authorizedPath for the exact selected local file (never a browser OS path).
Use the reviewed native entry:

    const candidate = await vault.prepareKcFileImport({
      authorizedPath, fileName, docId, // docId optional, existing doc version
      expectedSnapshotId, ownerTask, requestedBy:actualOwnerPrincipal,
      guard, signal
    })

A duplicate of an existing admitted document/version returns the previous
duplicate receipt, no draft or renamed original. Otherwise response is normal
private native candidate, committed:false, published:false, plus fileImport
(same as kcOperation.fileImport): docId, documentTitle, versionId, displayName,
size, original SHA, format/MIME, immutable anchor/extract SHA and coverage,
canonical raw path and optional visual metadata. Candidate seal has exactly
one unique raw original addition preserving the supplied byte SHA. Source
admission reuses existing PAIR extraction/cache/anchors and registered
unsupported-format fallback; original file remains accessible for an authorized
Agent-selected native KC extraction. No active version/visible document and no
physical bound raw mutation occurs on preparation.

Show actual selected file path/label/SHA/size and private candidate review.
Separate exact normal draft approval commits canonical raw addition using the
existing native same-directory journal and commits the prospective document
version mapping together with CURRENT only after the verified physical write.
Recheck sealed original, extract, anchors and any visual assets before
publication. An interrupted CURRENT produces existing pending-recovery state,
not apparent successful document registration. Recovery complete checks exact
sealed source/version again and commits that same mapping, rollback restores
previous physical raw tree and previous document list. A subsequent duplicate
still resolves to the same prior exact version. Old revisions/raw stay intact.
Conflicting reviewed candidates use normal snapshot CAS; no silent stale batch
auto-admission. Rejected/interrupted private immutable source files are not
active or visible through document APIs; no automatic removal of user bytes.

Actual Mac tests: trusted synthetic text upload to existing bound KC tree,
private preview/no original or document changes, interrupted physical write
then exact rollback, interrupted physical write and recovery complete
publishes one exact version and original anchors, duplicate no draft, second
revision with old bytes retained, stale display refused, modified private
sealed source refuses review/completion. Prior ordinary core imports/extraction,
manual edits, archive/distillation regressions pass. Native picker/actual user
review interface is separate integration gate.

## Complete transient original CLI read/no-op output

The original runner still uses its existing 1MiB inline budget and genuine
file-backed complete stdout/stderr spool. For a real oversized original read
or original CLI operation, the trusted host passes actual ownerTask and the
current selection/task lifetime taskSignal (not an expired HTTP request
signal). Core captures the complete two output byte streams before disposing
the original runner spool, with private operation path substitutions only.
Receipt includes SHA256/size of both original and presented normalized streams;
normalization is not claimed byte-identical. No inline size cap is raised.
Small ordinary CLI output remains unchanged. Missing actual task lifetime
refuses oversized output rather than silently expose or abandon its contents.
A genuine no-op pattern-pull with leased output retains exact already-normalized
stock plan/applied receipts instead of manufacturing a draft; changed-draft
pattern result pages remain unchanged.

    // result.outputReceipt, or result.originalResult.outputReceipt for an operation:
    // {receiptId,snapshotId,expiresAt,kind,fields:[{field,sha256,bytes,
    //   originalSha256,originalBytes}]}
    const page = await vault.readKcOutput({
      receiptId, field, ownerTask, expectedSnapshotId, expectedSha256,
      offset:0, maxBytes:65536, guard, signal
    })
    // {receiptId,field,snapshotId,encoding:'base64',data,offset,nextOffset,
    //   totalBytes,sha256} — exact bytes across arbitrary UTF-8 boundaries.
    await vault.disposeKcOutput({receiptId,ownerTask,expectedSnapshotId,guard,signal})

Only the exact actual owner/project/task/vault/current manifest/snapshot can
page a receipt. Every page checks full field SHA, exact file identity and
active request/task authority. Old scope, digest mismatch or expiration fails
closed. Receipts are transient private files (10 minutes TTL, latest receipt
per owner task and vault, expiration, explicit disposal, selection/task/raw
revocation via trusted lifetime signal, or current manifest change removes
them). The registry can close all results on normal shutdown; expired private
output-cache directories remaining after a process interruption are lazily
reaped when the next output receipt is needed. No library generation, history,
draft or publication is created for a read or true no-op. Scoped host UI and
Agent result-page tools display only approved current receipt metadata/pages;
no private filesystem path.

Actual pinned Mac original stock lint fixture: four synthetic notes with
2,500 distinct missing links each; original JSON 4,182,667 bytes and 10,000
actual broken-link rows, verified full normalized 64KiB pages. True no-op
original lint repair with genuine residual exit 1 returned same full-size actual
report without draft or generation changes. Actual no-op stock pattern-pull
plan/apply full exact hash read and explicit disposal; later changed current
snapshot retires earlier receipt. Exact split-Unicode byte stream and original/
normalized SHA, revoke/expiry, wrong task/SHA, missing lease denial on overflow
covered. Source bytes unchanged. No new remote operations or actual user data.

Original CLI stdout is not universally JSON: stock vault-extract prints
plain-text progress. Only the actual JSON-producing write commands
(vault-lint, vault-correct, vault-sanitize-check) rehydrate oversized JSON
for internal completion verification. Original extract follows its stock
exit/result rules and the same complete persisted byte receipt; no attempt
to parse its plain progress as JSON, no larger inline budget. Actual
synthetic rebuild-cache with 4,001 raw Markdown sources produced a complete
>1MiB plain progress receipt.
