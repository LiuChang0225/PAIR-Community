# Windows: updating an existing linked or shared KC directory

**Design only, against `75974e845478ec41ebd5f920547dfe16b7b7d777`.** No writer, permissions, policy, upstream KC, or Windows admission change. A separately imported, PAIR-managed copy is not the user's linked original. “Share as a **new** folder” is not “update an **existing** shared folder”.

## Keep the current transaction

1. KC computes the candidate in private. PAIR shows the exact change list. At approval, recheck the live principal, grant for this operation, previously selected physical directory, unchanged source/base and the human's review digest. Honor the exclusive-writer agreement; PAIR does not control other editors.
2. Before changing the original, persist the **entire** intent: source/base/candidate identity and digest, scope, approval, per-path old and new content, and names of any staging entries. The intent references checked, complete old/new private snapshots; keeping only two hashes is not a recoverable backup. A write receipt from a different grant, an in-memory object, or a successful file read after a visible rename does not establish durable publication.
3. Apply only the approved delta. Check each existing entry's identity and observed preimage. Add previously absent directories, apply files, then remove explicitly reviewed **empty** directories. Stop on a conflict; preserve all unknown content.
4. Verify the whole live result before committing. For a **linked** library, there is one authoritative PAIR `CURRENT`, recording the state of the actual linked original. For **sharing** into a second existing directory, leave the source's `CURRENT` alone: the existing exchange coordinator records its transaction outcome. Shared updates have the separate human confirmation and narrower sanitized path list. Never operate on its Git control state, raw sources or unrelated files.
5. A pending intent blocks normal mutation; the user can complete or roll back only after reconfirming the same scope and target. Once `CURRENT` has committed, failure to clean up must not undo it or cause a duplicate approval. Unknown live bytes, identities, or an unreadable/disagreeing receipt are a conflict, not permission to overwrite.

Source: [approval and recovery](../../core/registry.mjs), [delta/mixed-tree checks](../../core/kc-parity-vault.mjs), [shared coordinator](../../core/kc-shared-writeback.mjs), [existing per-file writer](../../runtime/kc-writeback.py), [current publication contract](../../core/common.mjs). The [binding admission SQLite file](../../core/binding-admission.mjs) is only a lock; do not turn it into a second journal or KB.

## Smallest plausible Windows adapter

Reuse the above coordinators and original KC. Add operations **behind** these boundaries; do not construct a second storage engine. Keep Windows object IDs and existing scopes private. Read receipts and write authority remain different.

| Step | Candidate native operation | Evidence still required |
| --- | --- | --- |
| Publish intent | Create and flush an exclusive staged file in the private transaction directory. Use the existing host's same-volume, **new-name only** `publishNewFileWin32` for the previously absent active journal. Expose one narrowly scoped compiled host operation, shared with the Skill journal; no private TS imports into the plugin. | Prove complete publication/refusal of an occupied name, exact bytes and next-process visibility on Windows before touching the external tree. Establish the promised storage guarantee separately. |
| Add file/directory | From a genuinely held, verified selected parent, prepare the reviewed file and use same-volume non-replacing publication for an absent name. For a new directory, use the stock staged-directory primitive only with its actual target identity rechecked. | Verify content, absence/no-overwrite, chosen parent and directory type; a same-name entry that is not the transaction's known result is not success. |
| Replace existing file | Recheck the reviewed old entry; stage the exact new bytes in the same parent. Evaluate native `ReplaceFileW` with default metadata preservation and a **predeclared, unique backup** of the original. Keep that backup through outcome verification; never ignore metadata merge errors. | Replacement may fail after moving a name. Define every admitted original/staged/backup state in the journal and verify identities, content and relevant metadata on re-open. The current POSIX mixed-tree recognizer does **not** yet implement this Windows extension. |
| Remove reviewed file/empty directory | For a file, retain the actual original as a journal-owned, same-parent new-name backup until commit, so rollback can restore the original rather than reconstructing only its main byte stream. For directories require emptiness at removal, not a prior list followed by recursive delete. | Preserve original platform metadata on rollback. If empty-directory recreation would drop metadata, retain the original reviewed empty directory using a qualified equivalent; otherwise leave it intact. A file open elsewhere or a nonempty directory yields a useful conflict, not a forced change. |
| Commit / recover | Re-read the reviewed whole tree. Use the existing library `CURRENT` or existing exchange transaction result, never both as competing truths. A private immutable **observed outcome** can make post-commit cleanup idempotent; it cannot certify an unobserved or missing `CURRENT`. | Do **not** unlink the last recovery intent merely because Windows reported a visible commit accompanied by a durability warning. On re-open verify the real target and authoritative outcome; clear or retain only the identified transaction-owned remnants. |

Backup/staging entries are visible pending artifacts in the cooperating editor's exclusive window. They must be named in the intent **before first use** and recognized only by matching location, identity and approved data, not by filename pattern. No sweeping hidden files. Avoid blanket exclusions from tree digests: reconcile precisely identified artifacts for the **pending** transaction; ordinary reads keep their existing scope/validation. Synthetic successful and interrupted cases must cover cleanup with unrelated files untouched. The scope and receipts of the existing shared coordinator remain distinct even if per-leaf primitives are common.

## What native proof can and cannot say

The pinned [stock host implementation](../../../../vendor/dsh/packages/session/session-persistence-jsonl/src/win32.ts) supplies new-name publication and staged directory creation. `231a1553ba40ffba56120260746009279f5a6092` is a **separate qualification fixture**, not a production replacement for a directory flush or an existing-file updater. Its native result must be identified by actual runner, token context, source revision and receipt. Do not assume the Windows result of a Mac control test.

* [MoveFileExW](https://learn.microsoft.com/en-us/windows/win32/api/winbase/nf-winbase-movefileexw) with write-through is the actual single-move mechanism; the docs explicitly discuss flush of a copy/delete move. The stock helper does not enable copying across volumes or replacing an existing name. Neither the API nor a process-restart test proves multi-file atomicity or survival of arbitrary hardware/power failure.
* [ReplaceFileW](https://learn.microsoft.com/en-us/windows/win32/api/winbase/nf-winbase-replacefilew) preserves specified original metadata and has documented **partially changed names** on particular failures. Its `REPLACEFILE_WRITE_THROUGH` flag is unsupported. A default-stream hash says nothing about preservation of other streams/metadata. Do not change ACLs, discard source markings or request elevation.
* [FlushFileBuffers](https://learn.microsoft.com/en-us/windows/win32/api/fileapi/nf-fileapi-flushfilebuffers) on an ordinary file flushes that file, not every containing directory. [CreateFileW](https://learn.microsoft.com/en-us/windows/win32/api/fileapi/nf-fileapi-createfilew) documents NTFS metadata effects of a write-through request, and hardware limitations; do not transfer those claims to unrelated operations. [DeleteFileW](https://learn.microsoft.com/en-us/windows/win32/api/fileapi/nf-fileapi-deletefilew) and [RemoveDirectoryW](https://learn.microsoft.com/en-us/windows/win32/api/fileapi/nf-fileapi-removedirectoryw) also have close/sharing semantics, so verify the final result.

**One internal native acceptance run, not a task for the end user.** Use isolated synthetic local files, the exact shared interpreter and ordinary application entrypoints. First verify create/import/approve/reopen on a **managed** library. Separately exercise (a) linked-original approve: add/modify/remove, untouched originals and other files, actual final `CURRENT`; (b) cancellation and a normal intervening edit: no overwrite; (c) controlled process exit after intent and during a reviewed multi-file update: new process detects pending, explicit complete/rollback, duplicate close harmless, correct original data and metadata; (d) existing shared destination using its own authorization and durable outcome, with source `CURRENT` unchanged. Capture observed **process recovery**, not a power-loss claim; no VM, machine-policy change, business data, or user-side setup.

A managed-library candidate can demonstrate normal create/import/read/review/reopen without touching anyone's originals. It cannot be labeled **complete Windows KB Lite** on that evidence alone. External writeback stays unqualified until the native primitives, persistence contract, readback/recovery, both product entrypoints and independent review agree. Lack of that evidence is not a reason to skip the existing transaction guard or silently substitute an exported copy.

### Retained-data plan and recovery projection

The actual internal Windows plan is now prepared from the same admitted
canonical delta and exact before/after trees. A single unique same-volume
retention area is named in the immutable intent **inside** the already
chosen KC directory. It is not another knowledge library. It is needed
because a per-file backup in a directory being removed would prevent
that reviewed directory from becoming empty. Retaining the actual old
empty directory also avoids reconstructing its platform metadata from
POSIX mode values. Each planned retained file/directory in that area and each destination-parent staged object is explicitly named; the prospective names cannot overlap
existing canonical content. No area may be created before the complete
private intent.

During an explicitly pending transaction, recovery projection may separate
only the exact named corresponding artifacts with approved byte hashes or
expected directory type. Newly staged subtrees have an exact registered descendant roster; unknown descendants remain conflicts. Unknown additional content is a conflict,
including content inside that exact area. A missing modified live name
is a **pending gap**, not an approved replacement, and is accepted for
recovery inspection only when both exact reviewed images remain in the
recorded artifacts. The projected live tree retains that actual absence.
Ordinary library reads and publication never use a generic hidden-file
filter. Physical identity, metadata, complete preparation ownership checks,
actual operation execution, durable/observed outcome and cleanup remain
the existing writer and journal responsibilities, not inferred from this
pure projection.

The existing direct shared-target coordinator now retains the exact
selected shared-input full native identity and performs its ordinary
read-only capture through the already reviewed selected directory adapter.
This does not replace direct-update human/exclusive confirmation with a
read selection or export permission. Linked recovery uses a distinct
fresh recovery-pick identity, not an export or import grant, and rechecks
it against the originally bound physical directory. The recovery pick
observes root and Wiki identities without requiring index.md to be present
in a known interrupted transaction. Existing native Windows external write
admission and the POSIX mutation engine remain unchanged; an actual
retained-area journal is never fed to the POSIX mutation worker.

### Native source: actual preparation identity and final outcome

A trusted external writer first publishes the existing complete approved
intent, using the observed native private same-volume new-name publication
contract. Retained-area creation is exclusive. All approved new file images and newly added subtrees are staged under
their actual intended parent (or inside a sibling staging subtree of the
topmost added directory), before changing an original leaf. This uses
ordinary destination-parent inheritance, not a setting change or a move
from a different retention parent with unspecified inherited permissions.
Old objects remain in the same-volume retention area. Native preparation observes
every actual old leaf and each actually created new object and the
associated destination parent's full native identity; that
preparation is independently published as an immutable private receipt before
any native leaf operation. A pre-existing area without that receipt, even an
empty one, is not admitted. A partial or complete stage is not adopted or
deleted based on spelling, digest or prefix alone. Failure before the
preparation receipt leaves the unknown area intact and clearly pending.

The selected actual root and each native parent remain tied to the
reviewed physical IDs; ordinary name holds are limited to native directory
operations and default readers/private-metadata observation remain unchanged.
Existing approved KC delta, human review and cooperating exclusive-window
authorization are still independently required. Before any mutation,
every actual retained/staged/live object must match its recorded physical
identity and reviewed byte hash/type. The standard same-volume new-name
move never overwrites; actual default metadata-preserving Windows replacement
retains the physical original without ignored-error flags. Rollback moves
actual original before objects back; normal native process interruption may
continue or roll back only from the recorded complete before/after objects.
No claim is made about a non-cooperating writer, hardware/power interruption,
or all possible platform metadata. Unknown data is preserved, not swept.

The trusted native adapter reuses the existing private owner/access observer
and stock publisher. Private captured old/new bytes are checked on each
actual created destination child before content write, and rechecked after
copy; readback likewise verifies real private child identities. A verified
private parent alone is not used as proof of a child's access. Both existing coordinators have the native composition
seam after their normal approval checks. The linked library still has exactly
one CURRENT pointer; the shared coordinator observes its existing reviewed
transaction instead, without altering the source CURRENT. Cleanup of an
already committed result is idempotent, requires the immutable observed
result receipt and actual final canonical tree, and removes only specifically
identified recorded artifacts (no recursive directory purge). The active
intent is cleared last; prepared/outcome observations remain in private
transaction storage. Warnings distinguish observed ordinary process
publication from unconfirmed directory durability; they never imply a
POSIX directory flush.

The actual trusted host's external mutation qualification is separately
closed in source. A private capability cannot be enabled by a user config,
environment variable, ordinary read admission or chosen directory. Native
data, actual private preparation/outcome and real application
Owner/workspace/lease, human approval and managed/current recovery must be
qualified together before this gate changes. No new service, data store,
system privilege or ACL change. The isolated native fixture exercises the
real fixed existing worker on synthetic ordinary data, preparing full actual
identities then doing same-volume add/replace/retire and explicit rollback
to original physical IDs before exact cleanup. Native execution and full
product qualification must be reported separately.
