# Ordinary WikiSkill intent/receipt qualification (not a product module)

There is an existing host precedent that avoids a new database or service.
The pinned RC1 `session-persistence-jsonl/src/win32.ts` stock helper creates
directories through a staged same-volume publication and publishes a
synced new file via `MoveFileExW(MOVEFILE_WRITE_THROUGH)` without the
replacement or cross-volume copy flags. The canonical SQLite session
persistence source uses the same approach. It supports normal namespace
publication; it is not a generic containment, permission or multi-file
transaction service. Microsoft's
[MoveFileExW documentation](https://learn.microsoft.com/windows/win32/api/winbase/nf-winbase-movefileexw)
describes write-through movement and the explicit copy/delete flush case.
Do not infer complete namespace or whole-operation sudden-power-loss
durability from those flags or just a successful file readback.

The stock package exports `./src/*`, so the test imports its pinned
physical packaged `src/win32.ts` on the candidate's own Node, matches
its source bytes to the exact vendored host source and checks its MIT
license. No loader override, copied Win32 binding, new dependency, extra
Python, new runtime service, security permission change or added product
API. The helper is **not** exported by the compiled main package entry.
A future product integration should expose a reviewed stable host
contract rather than couple to an internal TypeScript implementation.
Ordinary linked-library writeback may be able to share such a host
contract, but multi-file external replacement/delete and scope guarantees
remain distinct and require independent review.

The existing per-session JSONL/SQLite backends hold conversation events
and own session write access; the derived FTS SQLite index is rebuildable.
None is the right place for an installed Skill's private cross-session
approval history or source backups. Prefer retaining the existing
separately owned immutable intent/receipt model under a qualified
per-profile local data root, using a reviewed namespace primitive.
No new database of knowledge or session content is needed.

## Proof scope

Run with the genuine already staged PAIR RC1 stock host and actual native
KB Lite component; the full product gate remains unchanged. The program
only creates fixed synthetic files beneath a fresh QA fixture. It never
accepts a real installed Skill, modifies the real user profile or writes
to the package. It directly exercises only the standard fixture's scoped
native CAS with the actual standing native workspace policy. Actual KC
evaluation accepts the fixed before/after bytes. A separate synthetic
human consent callback is required before admitted update, observation or
rollback. The proof uses complete immutable intent and observation
records; no admitted journal record is overwritten or deleted, and no
admitted write is blindly replayed. A competing ordinary publication is
refused while the complete winning record stays intact.

Two separate ordinary child processes exit at controlled points with no
plugin cleanup: after complete exclusive intent, and after a genuine
native version-guarded write followed by actual provider/Skill tool
reload. The parent waits for worker exit (its known synthetic writer is
gone), recreates the genuine host, verifies actual native before/after
bytes and provider text, rejects a declined recovery, and records
unchanged/changed without writing again. A separate reviewed rollback
restores exact original bytes and a subsequent fresh host reads them.
This is an application interruption/reopen test, not OS crash,
power-cut, cross-volume or company-device policy qualification.

The native Windows branch calls actual stock Windows helper for ordinary
fresh directory creation and same-volume no-overwrite publication.
Mac is a separate POSIX comparison with its actual stock native
Skill CAS, actual KC evaluator and actual provider tool, but it cannot
qualify Windows namespace semantics. The proof does not claim equivalent
NTFS ACL/private-directory/no-follow identity guarantees or qualify any
new Windows production mutation. Scope and identity for the reviewed
real destination, native normal-user privacy/access, supported local
volume and stable existing journal roots, admission exclusivity across
live instances, exact installed-Skill target and approval, receipt
persistence and recovery remain mandatory for a product candidate.
Unknown/missing/corrupt journal state must fail closed; no automatic
reset or silently successful receipt. Retain the current Darwin path and
Windows activation gate until evidence and review support a product
contract.

## Exact native qualification invocation

The CI owner supplies a reviewed exact sealed component with the approved
stock compile, source and Python paths, uses its own Node 24.22.3,
and a fresh runner-local ordinary fixture (spaces/Unicode accepted).
Environment inputs are test-only:

- `PAIR_LITE_NATIVE_PREFIX`: actual candidate `upstream/apps/cli`
- `PAIR_KC_NATIVE_UPSTREAM`: actual candidate `upstream`
- `PAIR_KC_NATIVE_PLUGIN`: physical staged `@pair/kb-lite` root
- `PAIR_KC_PYTHON`: existing shared candidate Python executable

Run this repository's `qualification/windows-wikiskill-intent/proof.mjs`
through that Node with two arguments: a new explicit fixture path and a
new explicit JSON receipt path outside the fixture. Do not set up a
different runtime or user profile. Missing inputs fail the proof; there
are no ignored platform-specific outcomes. A Windows run must report
`windowsNativeNamespaceObserved:true` and the expected native cases;
all receipts **always** keep `windowsStorageQualified:false`,
`powerLossQualified:false`, `releaseQualified:false` and
`productActivationChanged:false`.
