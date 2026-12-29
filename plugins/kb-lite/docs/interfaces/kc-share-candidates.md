# Original local Share: reviewed new exchange copy and existing-root update

This service does not replace KC's original Share/sanitize/DLP implementation. It reuses the actual original local workflow (kc-local-workflows.mjs) and the existing core identity-pinned, incomplete-marker exporter (exportCanonicalDirectory / kc-tree-copy.py).

**Capability qualification:** the reviewed new local exchange **copy** is unchanged. The separately qualified existing-root backend uses the dedicated durable shared-target coordinator (see [kc-shared-writeback.md](kc-shared-writeback.md)), not a duplicate transaction or the copy exporter. Product native picker/UI/owner callback acceptance is a separate gate. No PR, remote network, Git operations, login, external messaging or credentials are involved.

## Scope and exact choices

    const shares = createKcShareCandidates({kcRoot, pythonPath, jobRoot, signal: ownerLifetime})
    const review = await shares.prepare({
      scope, taskSignal, signal: requestSignal, guard,
      sourceSnapshotId, vaultStageRoot,
      verifySourceCurrent: async ({sourceSnapshotId, sourceDigest}) => {
        // trusted actual selected published snapshot/grant verification
      },
      sharedDirectoryPin,      // trusted native explicit local shared selection {path, identity}
      destinationDirectoryPin, // separate trusted native explicit output parent selection
      newName: 'Reviewed exchange',
      operation: {kind:'share',file:'wiki/concepts/example.md'}
      // or {kind:'share',allClean:true}
    })

Only trusted native owner composition supplies the private source projection, its current snapshot assertion and guard, local directory capabilities and scoped lifetime. The guard verifies the exact current task, source and both selected-directory permissions; verifySourceCurrent validates the actual currently authorized snapshot (a detached, unchanged scratch copy is not current authority). The two pins must come from the native picker/authorized local grant service, never arbitrary browser/Agent strings. The source actual shared directory is copied into a private work projection, excluding only root .git as the existing canonical capture helper defines. Other existing content is not silently discarded or asserted to be sanitized. The requested output is a new child of a separately selected local destination; original shared directory and output cannot overlap. No existing child is overwritten. Normal filesystem/organizational policy still applies, so a destination managed by a sync or team service requires that person's separately approved sharing/storage permission; this adapter does not change sync settings or promise that arbitrary OS paths are unsynchronized.

The actual original dry run and private share apply determine the changed Wiki/index/log and their sanitizer notes. The next UI must explicitly show:

- The output is a **whole new local exchange copy** (not a patch to the old shared root).
- All existing retained files/directories in selected shared input will also be present. Only new/changed pattern candidates were processed by original KC sanitization, not an assertion that every retained byte has passed DLP.
- The owner sees exact destination parent/name, complete inventory with per-file byte count, SHA and retained-from-selected-shared-directory vs changed-by-original-share, and the actual plan, applied receipts and candidate diffs. Only the source-authorized owner sees sanitizer explanations and prior content; these never go to a shared recipient through this service.
- The copy requires a new explicit human whole-output confirmation. No direct existing-root update capability is advertised.

The public review has candidateId, reviewDigest, inventorySha256, outputSnapshotDigest, count, a first page of inventory, and the original stage receipts. Every read takes the trusted current scope, guard, candidate ID, and optional request signal:

- preview, readInventory({offset,limit}): complete paged output file/directory list; no silent truncation.
- readOutput({path,offset,maxBytes}): exact reviewed output file bytes, paged base64, full-file SHA checked. Only paths in this candidate's explicit inventory. The returned bytes are for the authorized owner preview, not external transmission.
- readChanges({offset,limit}), readChange({path,side,offset,maxBytes}), readOriginalResult({field,offset,maxBytes}): existing actual original delta/paged receipts.
- audit({scope,taskSignal,signal,guard,vaultStageRoot}): read-only original local audit. Its own host-only receipt has readReport and dispose from the trusted workflow adapter; consume/dispose within its authorized scope.

## Publication and interruption

    const result = await shares.approve({
      candidateId: review.candidateId, scope, signal: requestSignal, guard,
      reviewDigest: review.reviewDigest,
      confirmedWholeCopy: true,
      humanApproval: verifyActualExactCurrentHumanApproval
    })

The trusted humanApproval callback receives the exact digest, source snapshot/digest, selected shared digest, new output tree digest, full inventory digest/count, selected output path/name, whole-copy and changed-pattern-only disclosures, and abort signal. It must validate an actual user gesture for this receipt; an Agent invocation alone is not approval. After confirmation the adapter rechecks the original candidate/source projection, live source authority, original actual selected shared directory fingerprint (not just the copied stage), destination identity and unused child name. It then calls the existing copier and finalization helper only for the exact approved output digest. The helper verifies the actual copied files and removes its incomplete marker only after exact successful verification. Scope/lifetime and current authorization are checked throughout the export request; revoked approval cannot silently retry.

On success the receipt is status: published-new-local-copy, published:true, exact output digest and counts, existingRootUpdated:false. An interruption after copy admission is status: publication-uncertain, published:null, inspectSelectedOutput:true; it may leave the existing core's PAIR-EXPORT-INCOMPLETE.txt marker. Never report success or pretend nothing was written, delete a possible completed copy, or retry automatically. All further approval attempts on that candidate fail; any existing output name is rejected. cancel abandons only the private candidate; close releases scoped private candidates and aborts active work. The host receives no candidate paths to expose as commands. No rollback or mutation of original shared checkout occurs.

## Actual Mac-qualified verification

test/kc-share-candidates.test.mjs uses synthetic regular files and synthetic .git/HEAD only. It tests real original audit and sanitization/DLP, retained binary and full inventory SHA, whole-copy human confirmation, actual existing canonical copier finalized destination SHA/no marker, no .git copy or mutation, no source/shared root changes, forged/stale pins/scope, exact digest/whole-copy refusal, shared source changes, stale source, existing destination and collision, cancellation, duplicate approval, task revocation while human approval pending, and revocation after actual copy admission (retains incomplete marker, uncertain receipt, no blind retry). This is host-level real original/native filesystem acceptance with synthetic human/owner grant callbacks, not the complete PAIR UI or native production permission qualification. Packaging manifest and UI integration are owned by the product lead; existing shared-root update via a common durable journal, Windows and remote remain separate gates.


## Existing shared-directory update (separate explicit mode)

A native direct update is enabled only after the host configures an existing
private durable transactionRoot and supplies the actual selected source and
target authorities. Not an Agent operation, not arbitrary web path access,
not a whole-directory copy, not an implicit replacement.

    const shares = createKcShareCandidates({kcRoot, pythonPath, jobRoot,
      transactionRoot, signal: ownerLifetime})
    const review = await shares.prepareExisting({
      scope, ownerScope: {principal, project}, taskSignal, signal, guard,
      sourceSnapshotId, vaultStageRoot,
      sharedDirectoryPin, operation: {kind:'share', allClean:true},
      verifySourceCurrent: async ({sourceSnapshotId, sourceDigest}) => {
        // Actual host reads selected owner vault with current task guard.
        // Return only if the same selected source claims still match.
        const view = await vault.publishedShareView({signal,guard})
        if (view.snapshotId !== sourceSnapshotId ||
            view.sourceDigest !== sourceDigest) return null
        return {sourceSnapshotId,sourceDigest,scope:{principal,project},
          sourceRoots:view.sourceRoots}
      }
    })

The trusted registry-only publishedShareView returns the currently verified
canonical source snapshot identity/digest/pin and, if bound, actual physical
canonical root pin. Do not disclose these private paths in browser state.
The adapter verifies all pins and rejects overlap including the actual bound
source before running stock share. Durable prepare binds the full original
workflow plan/apply and target before/after to one digest.

Direct returns mode existing-local-shared-root, candidateId (ephemeral
review row), durable transactionId, exact reviewDigest/beforeDigest/afterDigest,
same paged original plan/diff/output inventory read methods as copy, and
actual selected target path/label for explicit human confirmation. It
does not update existing root during prepare. Real stock no-op returns
unchanged:true/status:'unchanged', published:false, no review ID required.

    await shares.approveExisting({candidateId,scope,ownerScope,signal,guard,
      reviewDigest,reviewer:principal,
      humanApproval: async proof => actualExactHumanReview(proof),
      confirmExclusiveWindow: async proof => {
        // Native trusted owner verifies explicit still-current exclusive
        // working window; no other known PAIR bound writer of this target.
        const known = await registry.knownBoundTargets({
          targetPin:proof.targetPin,signal,guard})
        return {
          exclusive: actualExplicitExclusiveWindowConfirmed,
          noOtherKnownWriter: known.scanComplete && !known.knownBoundTarget,
          targetIdentity: proof.targetIdentity
        }
      }
    })

Callbacks are host-owned, not a user's JSON assertion. knownBoundTargets
returns two booleans, inclusive of inactive registered bindings/path overlap.
Malformed registry metadata or another actual registry write lock makes
the scan incomplete. It does not read actual source documents or disclose
other vault paths. It is not a filesystem/global OS lock: user-confirmed
exclusive window must include other profiles and external programs.
Exclusive callback rechecks at the actual journal boundary.

Success: published:true, existingRootUpdated:true,
status:'published-existing-local-shared-root'. The original local shared
directory itself now has the approved stock-sanitized delta. Root Git
control, raw and unrelated target files stay unchanged. No cross-file
atomicity claim. Cancellation before admission can use cancelExisting()
with stable owner scope even upon a stale source; private reviewed
journal candidate is rejected, not applied. On task disposal the matching
ephemeral candidate row/inventory vanishes; no automatic external recovery
or reapplication of private durable records. If journal admission or
publication cannot be proved, return metadata-only publication-uncertain,
published:null, existingRootUpdated:null and require fresh target status,
not another blind apply or a success claim.

Shared recovery is separate from the expired transient review. Host may
retain an opaque task-bound selection receipt after a user's fresh native
target picker (do not reuse an arbitrary path). All methods require
scope, ownerScope, taskSignal, signal, guard, sharedDirectoryPin resolved by
trusted host; actual status returns pending/invalid/locked, recovery flags,
authorized transactionId/reviewDigest/beforeDigest/afterDigest when present,
and exact selected target label/path. Expired authority cannot inspect status.

    await shares.statusExisting(input)
    await shares.recoverExisting({...input, choice:'complete', // or rollback
      reviewDigest, reviewer:principal, humanApproval, confirmExclusiveWindow})
    await shares.recoverExistingLock({...input, reviewer:principal,
      confirmAllWritersStopped})

Human review in recovery is for the exact previously recorded digest,
same selected actual target and complete/rollback choice. No fresh source
reading or automatic retry. Corrupt journal, unknown external collision
or nonempty/invalid lock is not removed automatically. Re-pick target
and use explicit current status; stale lock recovery needs genuine
all-known-writers-stopped confirmation.

Synthetic native adapter regression uses actual pinned original KC, a
real original canonical file tree bound through the actual registry, a
distinct initialized shared tree, and shipped Mac Python/Node in isolated
data. It covers both presentation/read and exact approve paths, wrong
scope, source physical overlap, stale source/target, denial of exclusive
window, true original share/DLP, exact committed bytes, unrelated and Git
data retained, cancellation when source stale, failure of final receipt,
fresh adapter/re-pick durable status plus exact human-approved rollback.
Separate previous reviewed copy and generic shared core suites remain green.
