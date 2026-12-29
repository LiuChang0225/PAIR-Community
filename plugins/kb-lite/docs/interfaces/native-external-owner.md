# Native PAIR KB Lite: explicit external owner invitation

This additive decorator, `host/native-external-authority.mjs`, is the native
UI allocation layer for the independently reviewed external MCP transport.
It does not create another authorization service, KB, index, model or Agent
session. It wraps `createNativePersonalAuthority` and uses its actual owner
Peer, active project Workspace and top-level Session membership/current lease.
It is not a standalone service and not a generic remote access feature.

## Trusted native integration (route/UI owned separately)
- Construct `createNativeExternalAuthority(base,{qualified:false,buildQualified:false,...})` around
  the exact native personal authority before passing to native-bootstrap.
  Trusted runtime config may enable only a genuinely qualified local connector
  (native Mac qualification; Windows is rejected even if the flag is set;
  other platforms need their own native qualification). No HTTP/Agent can set
  qualified, offerConnection, timer, data root or an external actor. The local
  POSIX transport uses the existing qualified one-use private descriptor/channel
  implementation. No global MCP config write, provider credential or remote
  connection. Injectable offerConnection is only a trusted composition/test
  interface, never a browser option. A private Windows transport is now
  included in the source file roster (and addressed only by the trusted
  composition using the independently verified shared Python and existing
  PAIR data directory). Its historical synthetic native read invitation
  passed, but this is not product acceptance. The Windows product/storage
  and external-authority gates still deny offers, including when a flag is
  provided; no automatic launch or UI capability is introduced. It uses the
  same owner consent, fixed two-argument command configuration and scoped
  dispatcher, not a public package export. Immediately before any future admitted
  Windows invitation, the private host binding resolves the same verified
  shared interpreter again (bound physical component identity and manifest)
  and calls the existing bootstrap-owned profile observation on the same
  registry profile. That read-only preflight provides neither access nor a
  user's consent; the existing owner allocator and scoped Host dispatcher
  remain mandatory. No alternate root, system Python, credentials or fallback
  is introduced. `buildQualified` is an independent,
  default-off trusted product qualification; the native deployment must
  explicitly enable it only after independent actual Mac acceptance. Read-only
  remains the default even on a build-qualified platform.
- Native owner-only POST route, following explicit user confirmation showing
  the exact library, approved snapshot and document/version set, calls
  `issueExternalConnection(peer,{confirmed:true,purpose:'read',ifScope,
  expectedVaultId,expectedSnapshotId,docVersions},service,requestSignal)`.
  `service` is the existing native bootstrap.service, not caller supplied.
  `purpose` omitted still defaults to read/evidence. The separate explicitly
  confirmed `purpose:'build'` must include compare-only `expectedTemplateId`
  and positive integer `expectedTemplateVersion`, from the current approved
  vault's actual template. The authority checks read and raw-read capabilities,
  actual human review authority (`canApprove`), exact approved snapshot and
  selected immutable document/version set. Native model availability is not
  required for this external purpose, which never starts the native model.
  A build request before separate trusted qualification is denied with
  `EXTERNAL_BUILD_UNQUALIFIED`; no other purpose is accepted. Scope stamp contains projectId,
  taskId, sessionId, grantGeneration, selectionEpoch. Browser's snapshot, scope,
  library and refs are strictly compare-only against actual fresh service.state
  and actual current native membership. Whole-library mode, empty doc scope,
  duplicate/changed docs, archived sources, unsupported read capability, no
  active task, library-manager, stale snapshot/selection or unauthenticated
  owner are denied; no fallback/guessing. A build template mismatch is denied.
  Unlike the build proposal, external import is NOT included (it would need a
  separate native human-picked receipt and distinct permission flow).
- Once verified, privately allocate one opaque external actor with exactly the
  same live native Session scope/signal/generation and an independent external
  grant AbortSignal. Never register a fake native ctx Agent or change the user's
  actual native Agent/model. One outstanding invitation per owner Peer; repeated
  clicks require explicit revoke/closure, not a second grant. The bound grant
  contains exact selected immutable doc versions, vault, snapshot, expiry (15
  min default), and purpose-specific rights. Read-only has read/evidence only.
  Build also has draft/prepare, exact prepareDocVersions, and still no import.
  The dispatcher admits one private preparation attempt and binds the returned
  actual draft ID to the opaque actor. Existing Host prepare/commit and draft
  operations re-check the same live native actor, grant, selected version set,
  snapshot and exact active template. Scope/permission loss cannot revive the
  grant or turn a private candidate into an approved snapshot. The descriptor
  claim window is shorter (existing connector 60s); native authority validates
  the grant for every tool invocation; never issue automatically or reuse a
  closed grant.
- Success response only {grantId,status:'offered',purpose:'read'|'build',accepted:false,
  claimBy,expiresAt,commandConfig:{command,args}}. Command config is the trusted
  connector's local launcher and private descriptor path, for the user to
  explicitly configure an allowed external client; never read/display descriptor
  contents/token, original path, profile credentials or internal actor.
  The UI must offer a separate explicit read vs assisted-build choice and show
  the exact selected versions, active template and approved snapshot. It must
  explain the chosen approved external client/provider may receive returned
  evidence or selected extracted source text and already delivered content
  cannot be recalled; the model can only create a private candidate and only
  the native human can approve. No automatic installation or dispatch.
- `statusExternal(peer)` checks actual native owner and returns {supported,
  buildSupported,taskBound,active:{grantId,status,accepted,purpose,claimBy,expiresAt}|null,
  lastReceipt|null}; does not reissue command/descriptor or list other peers.
  `offered` versus `claimed` is distinct; claimed means a real authorized
  transport initialize was observed, not a model started. Final connector
  receipt also records whether accepted and cleanup outcome. The no-session
  manager sees no active grant. Revoke explicitly with
  `revokeExternalConnection(peer,{grantId})`; only same current owner lease
  and grant ID, returns true and cleanup receipt after actual worker cleanup,
  otherwise {revoked:false}. No task/KB mutation or automatic reauthorization.
- Existing bootstrap calls separate `resolveAgentScope` and
  `isExternalActor(agent,scope)` for an authorized opaque actor; external
  `authorizeSourceRead` requires same exact native authority, agent identity,
  library, epoch and complete selected doc-version set, only wiki-query and
  agent-evidence for read, also agent-draft for an admitted build actor and its
  authorized source set. The existing service binds all draft tools to that
  exact prepared draft ID and actor; the native wrapper additionally validates
  exact current template/snapshot on each build call and on the Host's
  serialized prepare/commit/draft-authorization callback. Read-only permits
  seven tools; build exposes eleven (same seven + prepare/list/read/submit
  scoped private draft). Neither permits human-original file bytes, upload,
  arbitrary path reads, native model handoff, approve/publish, history or
  manager actions. `authorizeExternalAgent` always denies the read-only actor;
  build requires explicit one-use scoped consent and actual prepare admission.
  Real native agents retain existing base behavior. Draft submissions remain
  private; later native owner review/approval uses the existing exact review
  digest. Expiry, explicit revoke or scope change closes external access and
  preserves any truly committed private candidate for authorized native review.
  No auto-resume or publication.
- Native service must preserve native owner task selection when an external
  actor alone loses permission. It should use wrapper `isKnownExternalActor`
  (weak tombstone, even after revoke) to detach only that actor in its
  clearActor failure path, never retire the current native owner task because
  an external read grant expired. Ordinary native/UI authority behavior
  unchanged. Bootstrap must not register external actor with real ctx Agent
  tools or schedule model followup. Route/plugin teardown must await wrapper
  close() before shared service disposal to confirm dedicated cleanup.

## Scope invalidation, delivery and tests

Real base native lease abort/session disposal/workspace archive/rebind closes
the grant immediately. Explicit revoke, expiry, connection exit/cancellation
and own host close also abort dedicated external controller. A bounded,
non-overlapping monitor checks the actual content-free native scope stamp
once per second, full state when revision changes or every 10s for changes
from another view. Any mismatch or inability to validate retires the grant;
it never follows a new snapshot/selection. Existing dispatcher checks exact
current state before and after each call, plus actual native scoped Agent
authority at each operation. This is one lease, not another authoritative
KB state. While retiring, same peer cannot issue another transport. Active
input and actor references are released by existing transport; no global
background monitor or persistent permission. Wrapper returns cleanup status
rather than claiming all resources were released on failure; if a command
receipt was not delivered, close and verify native status before reissuing.

`test/native-external-authority.test.mjs`: actual native personal authority
membership functions, real native Lite service, pinned KC/Core, real inherited
IPC stdio child, synthetic authenticated owner/session/workspace and injected
transport offer in disposable Cloud. It checks exact selected doc scope,
wrong snapshot/whole library/no confirmation/other purpose/manager denial,
read-only tool list and original SHA, explicit revoke, out-of-scope denial,
scope-change and task-rebind cleanup without retiring native selection, no
duplicate invite, expiry and cancellation. No real model, production identity
or user data. Normal local command adapter was separately native Mac-qualified
in 3611075; complete actual PAIR UI owner issue -> real ordinary SDK client
connection -> scope revoke remains an integration acceptance, not claimed
from this Cloud fixture. See docs/interfaces/external-mcp.md transport spec.

Separate build tests in the same file use the actual owner/task fixture, exact
real Core/KC, native service, inherited stdio, and optional ordinary POSIX
connector with the official Python MCP SDK on a disposable Mac. They verify
actual 11-tool discovery, selected source hash and text, one private prepare,
no approval/import tools, current-template and permission checks, submission
without an approved-snapshot change, and real native human preview/approval
after external disconnection. Explicit revoke and scope changes preserve
committed private candidates; the native scope is not retired. The normal SDK
case runs without any native model handoff and verifies descriptor removal.
These are scoped synthetic membership/authority and actual protocol tests, not
a real third-party model or actual Cordis browser confirmation; the latter
must independently pass the native UI proof before the build gate is enabled.

The native consent form explicitly warns that an external Agent may send authorized returned text to its own chosen cloud model; only approved Agents/providers should be selected. Revocation stops future access and tears down the local transport, but it cannot recall content that the external client already received.
