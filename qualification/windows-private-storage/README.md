# Actual ordinary Windows private-entry observation

This is the host-only observation backing approved PAIR private transaction
publishing, distinct from path/file identity, library/task authority,
normal installed Skill CAS or the Windows product availability gate.

## Real Windows permissions, not an assumed mode

The worker traverses physical local NTFS directory components using
existing handle-relative ordinary reads; it refuses reparse/offline/recall
members. Only the application's actual owned work directory, the current
trusted launcher's profile and KB Lite data root, the existing transaction
root and necessary private descendants/entry are opened for owner/DACL
metadata. Unrelated OS/volume ancestors are traversed without listing or
requiring user equality. The new metadata-only option requests
READ_CONTROL/FILE_READ_ATTRIBUTES and directory traverse; never file data,
write, ACL/owner modification or listing. Ordinary sharing allows the
private publisher to observe its actual newly opened empty file.

On each such held private entry the worker queries the real owner, group
and DACL (GetSecurityInfo). Ordinary supported ACLs permit actual current
user, SYSTEM and Builtin Administrators trust roles; the owner may be one
of these, not necessarily the user in an enterprise-provisioned profile.
A same-current-token identification-level duplicate is used only for
the read-only Windows AccessCheck query; it is never installed on a
thread or used to access files, launch processes, enable privileges or
act as another account. AccessCheck must grant the real current token
ordinary concrete read/write permissions. No backup/restore privilege may
already be enabled, verified from the actual primary token using
GetTokenInformation(TokenPrivileges); no client impersonation privilege
check, token privilege adjustment or elevation is performed. Ordinary deny ACEs are evaluated by AccessCheck and
do not expand another trustee's access. Other trustees' metadata-only
access/traverse can remain; effective ordinary allow permissions for
content/list, edit, delete or control by an unknown trustee do not prove
private content. NULL DACL, unsupported ACE forms, denied current read/write,
unknown content grants or unavailable OS access produce precise stable
failure classifications. No ACL is edited, relaxed, recreated or "fixed".
The proof makes no assertion of isolation from existing OS administrators,
SYSTEM, endpoint policy, privileged infrastructure or other account
roles with administrative control.

This repeats the actual observation for the physical root, necessary
private ancestors and exact entry each time. Independently returned
native full IDs and the legacy Node view are kept distinct and matched
against the trusted JS pins; root identities are pinned across the
capability lifetime. The same current launcher identity preflight is
also required. Identity alone is not privacy. It does not choose a root,
create directories, change launcher/environment policy, transfer a
permission grant, or mount KB Lite. Existing actual Agent/user authority
and operation consent remain independently mandatory.

The OS APIs and within-root observation are based on the repository's
previous ordinary W1 owner/DACL observation and selected-handle
implementation; the added supported current-token DACL query is documented
by Microsoft [GetSecurityInfo](https://learn.microsoft.com/windows/win32/api/aclapi/nf-aclapi-getsecurityinfo)
and [AccessCheck](https://learn.microsoft.com/en-us/windows/win32/api/securitybaseapi/nf-securitybaseapi-accesscheck),
with [GetTokenInformation](https://learn.microsoft.com/en-us/windows/win32/api/securitybaseapi/nf-securitybaseapi-gettokeninformation),
[TOKEN_PRIVILEGES](https://learn.microsoft.com/en-us/windows/win32/api/winnt/ns-winnt-token_privileges) and
[TOKEN_ELEVATION](https://learn.microsoft.com/en-us/windows/win32/api/winnt/ns-winnt-token_elevation)
for the current primary token.
These APIs/ordinary ACL classification are not a blanket guarantee for
all complex enterprise security descriptors or power-loss durability.
No production gate is changed.

## Targeted tests without another full build

- `python3 -B qualification/windows-private-storage/test_ordinary_policy.py`
  tests only ordinary policy classification/fixed launcher path syntax,
  not actual Windows permissions.
- On genuine Windows x64 with actual candidate Node24.22.3 and already
  verified shared Python, set the test-only `PAIR_PRIVATE_PLUGIN_ROOT`
  and `PAIR_KC_PYTHON` to the exact physical current staged plugin and
  interpreter. Use the candidate Node to run
  `qualification/windows-private-storage/ordinary-profile-proof.mjs <fresh receipt.json>`
  in current user's ordinary LocalAppData. It creates its own ordinary
  synthetic application/profile/data tree using inherited existing OS
  permissions; never sets an ACL or changes policy. It obtains actual
  owner/DACL and current access observations for the profile, all needed
  private ancestors, existing transaction directory and a real empty new
  file while its ordinary write handle is held. The host-only receipt
  records the actual observed token elevation as a boolean and repeats
  that observation for each entry; unobserved elevation is null, not
  guessed or declared standard-user. It refuses and records
  the stable reason if the environment does not qualify; never retries
  against a more permissive location or token. Measure observation cost
  separately from startup or parser cost.
- The private observer is an actual gated source capability for the
  shared new-name publisher. It is not a production default or proof of
  full KB Lite product admission. Future actual owner/Agent/Skill native
  product acceptance must use the same ordinary check, not replace it
  with a synthetic true callback.

No real data or user production profile, credential or installation
is touched; the fresh runner-owned fixture can be retained as QA evidence.
