# Original KC same-directory local shared update adapter

Local existing-directory parity (not the interim reviewed new-copy export). Original pinned KC v1.4.6 share/sanitizer/DLP/plan/apply produces the candidate; no replacements for the upstream algorithm, no remote network, credential, PR, push, or automatic Git commit. PAIR only supplies a separately selected existing shared target, human review, exact transaction/receipt and recovery. Reuses the native bound-vault changed-delta worker; previous bound coordinator is not changed.

## Trusted host composition

**createSharedKcWriteback({transactionRoot,runtime:{python,upstream}})** accepts an existing host-owned durable private data directory (not a browser parameter/source vault/target directory). Target key is derived from actual selected canonical directory identity; one lock/journal per target across this coordinator's processes using the same private root. It does not lock third-party programs or other PAIR profile roots; host must refuse known concurrent bound writers and obtain an explicit exclusive writer window from current user.

Prepare:

    service.prepare({
      targetPin,                  // trusted actual picker canonicalDir {path,identity}
      candidateRoot,              // private exact verified sanitizer candidate
      expectedBeforeDigest, expectedAfterDigest, workflowReviewDigest,
      sourceSnapshotId, sourceDigest, scope:{principal,project},
      guard, signal,
      verifyOriginalCandidate
    })

**verifyOriginalCandidate** is a trusted host callback, never HTTP/Agent supplied. It rechecks actual active source owner/project, current source snapshot, source digest and actual original workflow verifier. Return the original workflow's verified candidateRoot/reviewDigest/destinationBeforeDigest/destinationAfterDigest plus sourceSnapshotId, sourceDigest, exact scope, and sourceRoots:[{path,identity},...]. For a bound source include its physical root, not only a private projection. No overlap with current selected shared target allowed. Verify source/current authority again at review and application boundaries. If host cannot verify this scope/root/receipt, do not enable direct update.

Prepare only reads the live selected shared directory (excluding root .git control) and seals durable before/after trees from exact source/stock sanitizer output, computes a review digest over operation type/target identity/source snapshot/source digest/original workflow review/exact full before/after and delta. Candidate copies are immutable rollback/audit receipts, not another mutable KB. Return safe metadata, exact digest, change count and bounded metadata preview (changesComplete explicitly false when more). Display the original workflow's exact plan and full diff pages in user review, never rely on a truncated summary; show the user's actual selected shared target separately. A true unchanged original candidate returns unchanged/no transaction id/no published mutation.

Approve:

    service.approve({
      targetPin, transactionId, expectedReviewDigest, scope,
      reviewer, guard, signal,
      verifyOriginalCandidate,
      authorizeHuman, confirmExclusiveWindow,
      commitBoundary // optional existing host receipt-publication boundary
    })

**authorizeHuman(receipt)** must be trusted human approval of this exact displayed operation/target and review digest; reviewer must be current principal. **confirmExclusiveWindow(receipt)** must check an actual explicit still-current user exclusive window and host knowledge of concurrent bound/shared writer activity; return {exclusive:true,noOtherKnownWriter:true,targetIdentity:[...]}. This is a trusted current status recheck, not a client boolean and not an extra surprise confirmation prompt. Called again immediately before journal/apply (source rechecked inside same target lock before human, after human, after capture, and before receipt commit). If current original workflow/source consent was lost or changed, fail; do not reuse an expired candidate. Source stage is read-only.

The live target is recaptured and full-tree CAS compared before any external writes. Exact allowed original sanitized Wiki concepts/patterns Markdown and index/log delta only; protected raw/other paths/control data remain untouched. Complete private journal is fsynced via atomic rename before writing any live file; directory durability warning refuses external writes. Uses the same generic per-path SHA CAS worker, macOS RENAME_EXCL for newly added files, individually atomic modifications and safe empty-dir handling. No claim of cross-file/cross-process atomicity; local external writers must obey the exclusive window. .git is never operated on, preserving existing Git metadata/worktree control. Final live digest must match approved candidate; then durable local transaction receipt, then clear active journal. No Git remote operation or automatic commit.

Other methods:
- reject({targetPin,scope,transactionId,expectedReviewDigest,guard,signal}) records only private candidate rejection, leaves target untouched.
- status({targetPin,scope,guard,signal}) metadata-only pending/invalid/locked and authorized review receipt. Unknown malformed journal stays untouched and blocks writes.
- recover({targetPin,scope,choice:'complete'|'rollback',expectedReviewDigest,reviewer,authorizeHuman,confirmExclusiveWindow,guard,signal,commitBoundary?}) requires actual re-picked same target and exact human recovery approval/exclusive window. Current prior source may be unavailable after restart, but no new content is compiled or read: only the already approved durable candidate/preimage and exact partial live old/new mixture may be recovered. Unknown extra files/hash/collisions fail and are preserved. Completed receipt left by failed journal cleanup is not applied twice.
- recoverLock({targetPin,scope,reviewer,confirmAllWritersStopped,guard,signal}) requires explicit trusted all-writers-stopped proof, pin check, empty lock; no PID/age heuristics or lock stealing. If corrupt journal exists, offline diagnosis is required, not automatic clearing.

## Actual Mac synthetic qualifying tests

Pinned shipped Node/Python and original KC workflow, no business data/models/network or Git operations:
1. Actual original sanitized existing-root share (clean reusable patterns, original DLP blocked private pattern remains absent), human and exclusive authorization denial, unknown bound writer after earlier check, stale target, stale source including source changed during approval. No unauthorized writes; approved same physical root exact candidate bytes and existing .git marker/untouched shared data preserved; original source vault unchanged.
2. Simulated durable receipt failure after writes leaves valid active journal. Fresh coordinator detects pending, refuses unknown collision without overwriting, then completes only verified old/new partial mixture. Target actual final digest matches original candidate and .git unchanged.
3. Same physical root explicit rollback restores exact previous complete tree. Rejection of another prepared candidate never writes.
4. Source/target overlap and malformed durable journal refusal with no automatic removal.
5. Same target lock serializes competing reviews; older before-tree candidate after another update fails; stale lock retained unless explicit all-writers-stopped confirmation.
6. Simulated inability to publish complete journal before any live write leaves exact original target unchanged; retry with same still-current approved review works.

Host native picker/owner UI integration and independent review are separate release gates; Windows and actual company shared folders remain unqualified. No remote or current user data has been accessed. Existing reviewed new-local-copy export is a separate unaffected safe workflow.
