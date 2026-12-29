# Windows storage qualification: synthetic consistency

The scripts in this directory exercise a deliberately bounded local fixture with the shared Windows interpreter. No historical private run qualifies this Community source tree. A fresh native Community runner must independently verify the current source, native signatures and storage behavior. No production data or policy change is involved.

## Admission: one ordinary explicitly scoped fixture

Only an explicitly selected fresh root in the hosted current user's
ordinary local Temp is used. Its parent and new root are positively observed
using documented native Windows mechanisms before any transaction; the
parent/root must both be ordinary fixed local NTFS. The fixture rejects
unverified parent/root/file conditions without searching for an alternate
path or changing permissions. This test reads only the metadata of that
specified parent, root, and fixed fixture entries; it neither inspects
other user folders nor uses real files. A freshly created private fixture
marker and small fixed member roster bind each synthetic operation to the
same root and case identity.

The native observer uses normal read-only open flags and does not enable
privileges. It checks that the current token does not already have enabled
backup/restore privileges before using the ordinary directory-handle open
flag. An unverified or enabled privilege is an unavailable result, never
a privilege alteration. It checks opened file/directory type, ordinary attributes
(including rejection of reparse/offline/recall), final observed local DOS
name, full 128-bit file ID and volume serial. A real open file handle
is compared to the observed identity during each bounded read. Native
owner and DACL are read via
[GetSecurityInfo](https://learn.microsoft.com/en-us/windows/win32/api/aclapi/nf-aclapi-getsecurityinfo);
the conservative fixture pattern needs the actual current-user SID as
owner, ordinary current-user read/write allow, and no other effective
allow identities except the OS-defined SYSTEM/Administrators entries.
Unsupported ACE shapes or deny entries retain a clear unavailable result;
no ACL is repaired. The parent/root/member check minimizes ordinary-path
ambiguity within our fixture; **it is not a complete Windows effective
access checker or a race-safe relative-handle/no-follow product provider**.
In particular, directory traversal under adversarial mutation is not
tested or qualified. A hosted runner may be elevated; the actual
observation is recorded, and unelevated desktop/private-storage security
qualification is never claimed. Unavailable ownership/root/access metadata
stops the native fixture and yields an explicit diagnostic if possible.

Relevant primary API references:
[FILE_ID_INFO](https://learn.microsoft.com/en-us/windows/win32/api/winbase/ns-winbase-file_id_info),
[GetVolumeInformationByHandleW](https://learn.microsoft.com/en-us/windows/win32/api/fileapi/nf-fileapi-getvolumeinformationbyhandlew),
[GetFinalPathNameByHandleW](https://learn.microsoft.com/en-us/windows/win32/api/fileapi/nf-fileapi-getfinalpathnamebyhandlew),
[GetSecurityInfo](https://learn.microsoft.com/en-us/windows/win32/api/aclapi/nf-aclapi-getsecurityinfo).
The fixture does not reinterpret PATH, request privilege enablement,
disable endpoint protections, grant access or expose an Agent-visible
command/file API.

## Ordinary synthetic transaction model

The tiny stand-alone fixture uses a deliberately fixed layout:
`source.bin` (immutable), `snapshot-0.json` / a newly created
`snapshot-1.json`, `CURRENT.json`, and three exact owned stage/lock names.
Read and write data are bounded at 64 KiB. A new fixture can only be created
under the admitted root. Nothing in the fixture accepts arbitrary file
operations from the user/Agent, and there is no arbitrary recursive delete.

The CURRENT pointer is the visible authority. Stage files are exclusive,
flushed and read back; approved immutable snapshot identity/bytes are
checked. Under a **cooperative** exclusive finite lock, compare the previous
CURRENT and immutable source hash, observe cancellation, then use ordinary
same-directory atomic replacement for the pointer. Verify reopen and the
same moved file identity. Keep the previous snapshot and original bytes
unchanged. The durable commit ID is in CURRENT; retry of the same committed
logical operation returns already-committed instead of duplicating data.
Only exact owned staged bytes can be cleaned up. This feasibility model does
not implement the PAIR/KC authority, lifecycle, grants or transactions.

The following nine groups are exercised:

| Test | Required outcome |
|---|---|
| Unicode/spaces and normal reopen | Exact approved result, prior/source identities unchanged, same operation retry does not create another commit |
| Withheld/stale/canceled before publication | CURRENT unchanged, lock/stage resources resolved |
| Two legitimate cooperating writers | Finite busy response; first complete result; stale second writer cannot overwrite |
| Cancellation observed after publication | Truthful already-visible committed result, no erroneous cancellation/retry |
| Controlled operation error before commit | Original CURRENT intact; only exact owned cleanup; legitimate retry succeeds |
| Controlled test child exit before publication | Parent observes own worker exit; prior approved snapshot visible; owned unpublished stage cleaned |
| Controlled test child exit after publication | Complete new snapshot visible; recovery does not undo publication or duplicate receipt |
| Explicit bounded oversized fixture | Refused before content read; only the known owned test fixture removed |
| Missing ordinary member | Refused, no alternate root or hidden retry |

Four source-only failure tests additionally check unavailable parent
creates nothing, bounded write before creation, unreviewed case before
observation, and unverified opened identity via a test double. These are
not real OS denial or enterprise ACL tests. The ordinary fixture's sibling
sentinel remains unchanged with the same identity and SHA throughout.
The only intentional interruption is a deterministic exit of our own
single synthetic worker, verified by its parent; no unrelated process is
manipulated. Test-local recovery uses that witnessed exit and exact
fixture marker/bytes; it is **not** a general stale-lock or product crash
recovery API.

Ordinary same-volume rename, file fsync, and process reopen are not proof
of sudden-power-loss durability. The Windows full storage provider's
relative-handle semantics, effective authorization, reparse/remote
unqualified paths, enterprise ACLs, durability and native product parity
remain HOLD. Real user files, adversarial filesystem mutation and
unsupported paths are not traversed or exercised. This test does not
change the previously documented Pillow security-release hold.

## Exact inputs and honest receipts

The separate reviewed branch-only hosted workflow uses the W0 pinned
official CPython 3.14.11 source archive and its exact ten-package stage
lock, whose origin, SHA, Sigstore release attestation and native PSF
Authenticode passed W0. A fresh runner re-fetches the same exact official
inputs through the existing W0 builder only because it has no retained
runtime. It confirms the pre-approved lock/executable hash and revalidates
the current native PSF Authenticode status before executing the owned
console entry with `-I -B -X utf8`. No new dependency or interpreter
choice, global installation, package duplication, PATH change or runtime
pip. W1-a test code uses standard library only and does not invoke document
parsers or vulnerable operations. No installer, runtime binary or fixture
data is uploaded: private receipt JSON and its checksums only; native
admission refusal is a failure/diagnostic rather than a pass.

Locally, Mac source-only tests and ordinary fixture logic can be replayed
using the existing Mac interpreter in new isolated synthetic directories.
They do not establish native Windows identity/authorization behavior. A
native hosted W1-a result, whether positive or unavailable, requires
independent review and does not establish W1 full-provider security or
W2/W3/KC qualification. Product Windows denial remains enforced.
