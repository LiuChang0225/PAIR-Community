# Meeting Notes: Windows update-owner readiness
Scope: the native MeetingNotes/MeetingStore owner only; not a standalone
updater, permission grant, component activation rule, or Windows product
qualification. The existing Darwin ARM64 path is retained.

- During ordinary native persistence, record physical identity of each
  committed dirty metadata/PCM entry, and the original store/directory and
  writer lock identities. A failed identity observation does not undo an
  ordinary committed record but prevents a later positive update receipt.
- The same native Cordis instance/fiber fences new admission, waits existing
  accepted work, and refuses active recordings, transcription, or summary
  tasks. A Windows permit additionally requires the actual native Web
  profile and mounted profile-owned package/resolution, sealed host-native
  helper asset bytes, and bundled W0 Python 3.14.11 with pinned binaries.
  The outer Carrier remains separately responsible for owner authorization.
- The small Windows observer reuses the existing public native identity and
  ordinary ACL primitives from the sealed host's windows-verifier. It holds
  exact ordinary NTFS handles, checks independent full/legacy physical IDs
  and AccessCheck, excluding reparse/non-private members. Each dirty file
  undergoes FlushFileBuffers and SHA-256 readback on the same ordinary file
  handle. Directory identities are observed only: directory fsync, hardware
  crash or power-loss durability are **not** asserted. No elevated token,
  ACL edits, alternate privilege path, or user-controlled program.
- On the original cooperative disposal, verify the original native writer
  and directory identities before releasing. If this is unknown, leave the
  writer unresolved and return no positive receipt. After the original
  lock release joins successfully, observe the same directories and absent
  writer through actual handles; merely observing path absence is not
  enough. The original cooperative lock protocol is unchanged; this is
  not a claim of atomic hostile same-user rename resistance.
- Only changed metadata/PCM and touched directories are flushed, not the
  complete historical recording corpus. Bounded observation (32 MiB request,
  100000 dirty paths, 201 dirs); overflow/error/timeout/unknown refuses
  success, never truncates the observed set. Reversible reopen clears only
  the prepared observation, not recordings.

## Acceptance

Run the local source regression with the pinned Node and actual existing
native dependency graph; actual Darwin dirty-file flush, tamper refusal,
ordinary lease and cold re-read, plus non-Windows native denial are covered.

The separate genuine installed Windows Web-host qualification must prove:
stable standard package owner/version selected; dirty synthetic JSON/PCM
created through real Meeting owner; active recording remains fenced but not
aborted; after normal user finish the new permit drains and real original
disposal confirms same root and writer release; after candidate restart
the exact metadata/audio hashes and transcript state reopen, with no loss
or duplicate. Missing/unexpected physical identity/ordinary ACL/dirty
hash, cancelled deadline, bad helper/worker pin, unknown worker or lock
release must not authorize activation. An empty store is not evidence of
the dirty file-flush path. A Mac compile/regression does not qualify native
Windows behavior.

Existing shared helper SHA-256 values are explicitly fixed in the native
observer and TS source. The observer itself is listed as an ordinary plugin
package asset and pinned in the TS host bundle. The release integrator
must generate the next standard component version/archive and exact
catalog roster from this source; the previous archive and pins remain
immutable.
