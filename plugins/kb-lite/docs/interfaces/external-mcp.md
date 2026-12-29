# PAIR KB Lite: external MCP/Skill candidate

Baseline: exact PAIR KB Lite integrated source 5612888343f05bf4c7c1c04506a5199c4765f4c0;
Core 2dd1cfd. This does not replace Pair-KB Standard or create an independent
library server. It reuses the single real native Lite service, registry,
approved Wiki snapshot, original hashes, source scope, tools and draft state.
There is no duplicate index, service port, provider, session scanner, global
installation, autonomous execution or separate human approval system.

## Trusted Host-only composition

The product Host must provide a real application/task/current Agent authority
and user approval workflow. It may create a *single-use in-memory* capability
for one authorized external client, after the human explicitly selects the
vault, exact document versions, permitted actions and approved data-use
destination/Agent environment. No browser or model can manufacture this
grant. No CLI paths, owner IDs, credentials or root selection are accepted.

`spawnScopedExternalMcp({service,peer,agent,grant,validateGrant})` in
`host/external-mcp.mjs` creates a dedicated Node child with only inherited
private IPC and standard stdin/stdout. The authorized native Host gives those
stdio handles to an approved external MCP client transport, and owns close.
The child only relays newline-delimited MCP JSON-RPC; it has no vault files,
root, authority, provider or network configuration. Direct invocation of
`node scripts/lite-mcp.mjs` without inherited Host IPC fails closed. Do not
configure an ordinary unauthenticated subprocess, HTTP server, public socket,
shared bearer token or startup filesystem path as a workaround. Full
third-party client connector depends on actual PAIR authority integration;
a normal external client's CLI cannot self-issue this private process/channel.

`grant` (constructed only by trusted native Host):
- grantId, principal, scope {projectId, taskId, sessionId, grantGeneration,
  selectionEpoch}, vaultId, snapshotId (same CURRENT-approved snapshot),
  docVersions [{docId,versionId}] exactly matching current native document
  selection, at most 64, expiry timestamp (maximum 30 min), real AbortSignal.
  A whole-library selection is not accepted implicitly; a human may explicitly
  select authorized version IDs in native Host. A grant never follows a
  different published snapshot or task/library/document-scope change. It
  requires a current Agent task, not a session-less library-manager lease.
- rights {read,evidence,draft,prepare,import} explicit booleans (all default
  false). `drafts:[{draftId,docVersions,agentInstruction?}]` is the narrower
  already authorized and actually bound compile draft set, not a way to
  reassign existing drafts. Only trusted pinned Core instructions may be
  included. `prepareDocVersions` (required for prepare) exact subset of
  selected versions and user-approved compile consent.
- `imports:[{receiptId,fileName,bytes:Buffer,sha256}]`: exact staged bytes
  selected and permitted by human through the native picker; max32MiB per file
  and 64MiB aggregate. One attempt for each receipt. Never arbitrary file paths
  or model-supplied file contents, never import new versions over an existing
  doc or automatically widen read/compile authorization. New library and new
  version selection remain native operations.
- `validateGrant(proof)` is mandatory, returns strictly true only for the
  originally authorized live grant, actual peer and actual Agent, scope,
  task/snapshot/doc versions, rights, tool purpose, receipt/target evidence
  and preapproved destination. Proof contains phase ('before','after',
  'notification'), toolName, scoped identifiers and optionally receiptId,
  sourceSha256, draftId, docId,versionId,anchorId or prepareDocVersions; no
  original data or credentials. It MUST validate against existing native
  authority, not trust a caller-provided ID. Actual grant signal/expiry and
  authority changes retire the MCP session; no late output after retirement.
  The dispatcher rejects scope mismatch and never revives a stale grant. On a
  detected mismatch/denial, it releases grant references and selected bytes,
  returns only the applicable denial/minimal commit receipt, then the child
  flushes stdout and disconnects (bounded close fallback). Explicit grant
  signal abort closes immediately; an already admitted native action may finish
  without a delivered receipt and needs native reconciliation. Native
  authority must enforce that a grant may be used for one process only
  (local dispatcher also refuses reusing the original grant object). Native
  grant close must await already admitted commits; receipt state is minimal
  only if operation actually committed. Do not claim recall of already shown
  or sent data. Client loss leaves unknown results to reconcile inside PAIR.

The native service must enforce `agentCall(agent,tool,args,signal,
{expected:{ifScope,expectedVaultId}})` comparison at the actual operation
begin; user-facing document reads, raw evidence and proposal tools stay bound
to the actual external Agent. No pretending a tool is the user's approval.
The new trusted internal `prepareExternalDraft(peer,input,agent,signal)`
matches the actual Host-issued externalGrantId and verifies the selected
versions against current grant. It stages a compile proposal, binds the
actual authorized external actor, does not auto-dispatch the native model and
returns draftCommitted and draftId (plus actual approved template instruction
when available). Absent that real hook, the prepare right cannot be offered;
already bound authorized native drafts can still use their MCP proposal tools.
No exposed endpoint is permitted to issue its own grant, replace selected
vault/scope or approve a draft.

## MCP tool contract

- `pair_kb_lite_scope` reports only immutable granted scope and available
  operations/receipts/drafts; no catalog, internal paths or credentials.
- The actual KC five read tools `kc_list_notes`, `kc_query_vault`,
  `kc_read_note`, `kc_lint_vault`, `kc_get_graph_summary`: precise same
  document-version projection of the active approved Wiki. Search graph
  expansion 0 (default) or 1; do not claim semantic correctness.
- `pair_kb_lite_evidence`: same authorized exact anchor/version DTO from
  Core. Raw original bytes not exported, nor are internal filesystem paths.
- `pair_kb_lite_import_selected({receiptId})`: one user-selected original
  receipt, using the actual native import service. Only a true committed
  receipt reports saved; failed/unknown attempts do not auto-retry. The new
  original stays outside the external read grant. Model cannot choose a root,
  path or raw bytes.
- `pair_kb_lite_prepare_draft({})`: at most one private compile proposal for
  preselected versions via the qualified internal Host hook. No model auto
  invocation. Normal scoped proposal tools list/read selected exact sources and
  `pair_kb_lite_submit_draft` stage a bounded Wiki diff. The ordinary native
  human review is the only publication authority, and old scope cannot follow
  changed snapshot. No archive/delete originals, approve/publish, restore,
  account/model settings, session scanning or general filesystem tools.

MCP requests are bounded JSON-RPC newline frames, tool list varies according
to the explicit rights; negotiation uses the pinned KC protocol 2025-06-18.
No unsupported method has side effects. A connection is dedicated to one
grant, revocable/expiring. No externally exposed HTTP endpoint. Cancellation
and unknown commit receipts are handled through the actual native scope and
human reconciliation; not through blind retries.

## Validation and release gates

`test/external-mcp.test.mjs` runs the true stdio child protocol over private
inherited IPC backed by the exact real Core, native service and pinned KC, in
disposable synthetic data. It distinguishes actual prebound native draft
workflow on 5612888, versus the true new explicit external prepare hook when
available. Identity/consent and editor are synthetic; this is not an actual
external Codex/Windows/enterprise-authorized account. Actual PAIR plugin
lifecycle, native trusted external client/Host authorization/IPC connection,
Mac/Windows packaging and end-user transport are blocking production gates.
The historical scripts/stdio.mjs root-demo is NOT this product entry and
must not become a published external launcher.

### Official MCP SDK protocol proof
`test/external-sdk-pipes.test.mjs` and `test/external-sdk-client.py` use the
installed official Python MCP SDK 1.29.0 ClientSession and its JSON-RPC codec on
the real dedicated Host-owned stdio child pipes. The verified negotiated
protocol is 2025-06-18; seven read-only authorized tools, same-document
query/note/original-anchor SHA and negative-query behavior, no publication or
external model call. This is a genuine SDK client transport test with synthetic
identity/evidence, not a standard arbitrary external-client command installation.
QA dependency can be supplied with PAIR_KC_MCP_SDK_PYTHON; no runtime Python MCP
SDK dependency is introduced into the product.

## Optional ordinary command connector (candidate, disabled until native proof)
Separate optional source `offerExternalMcpConnection(config,{tempRoot,ttlMs})`
in host/external-connector.mjs and scripts/lite-mcp-connect.mjs are a prospective
normal stdio-client adapter for Linux/macOS only. The Host's already issued
grant and actual current-user external-agent authorization are verified before
creating any endpoint. The connector does NOT authorize a new Agent, grant
or data use by itself. A browser never chooses a path or bearer secret.

Native Host calls this trusted function with the same external config as
spawnScopedExternalMcp. It gets back `descriptorPath`, `commandConfig:{command,
args}` (explicit path to launcher and one-time descriptor), `claimBy`,
`close()`, `exited` (accepted, cleanupOk). Give only the command config to the
user for the explicitly approved client; do not expose descriptor contents or
the random receipt in browser/argv/environment/logs. Use the current native
authority to separately revoke the external actor when exited resolves.
No global settings changes or installation.

The connector creates an owner-only canonical random POSIX temp directory
(0700), a Unix domain socket (0600) and a bounded owner-only descriptor (0600)
with a random one-time local receipt and <=60s claim window. It validates the
directory identity, owner UID, descriptor inode/regular-file type/no symlink/no
other links, size, mode and expiry, and exact socket type/owner/mode. This is a
same-current-user local invitation, not a defense against arbitrary code
running as that same user. It is not a remote endpoint, general-purpose
socket proxy or proof of external application identity. Native authority
must match the actual allowed client/destination and user consent. No TCP
listener, network server, daemon or fallback to insecure channels. The first
successful claim consumes the descriptor before creating the existing
dedicated Host-owned IPC child; listener stops, no second connection, and
actual native grant remains the sole authority. Abort, expiry, close and
child/transport exit close transient resources. If a commit receipt cannot be
delivered because the client closes, verify outcome in native PAIR. Windows
named-pipe ownership/ACL and native macOS/enterprise policies require their own
independent qualification, and this candidate fails closed on Windows.

**Measured limitation:** the actual Cloud Linux environment rejected the
normal Unix socket `listen` with `EPERM` (safe error stage local-listen; no
authorization or policy altered, no workaround). Consequently the ordinary
external SDK stdio_client command test has NOT completed. Only the separate
official SDK ClientSession over Host-owned private pipes is confirmed. Do
not enable or advertise this optional connector until the normal path has
been tested in the target native environment with user-approved local socket
permission and restrictive owner grants. The gated regression is:
`PAIR_KC_POSIX_CONNECTOR_QUALIFY=1 PAIR_KC_PYTHON=<approved python>
PAIR_KC_UPSTREAM=<pinned KC tree> PAIR_KC_MCP_SDK_PYTHON=<official SDK python>
node --test test/external-connector.test.mjs`. It uses real official
`mcp.client.stdio.stdio_client`, synthetic evidence, original SHA and
ordinary one-time invitation/expiry/cleanup. If native permission is denied,
leave the feature off; the product does not bypass it.

## Actual Mac POSIX connector qualification (isolated)

On macOS ARM64 with the fixed SSD Lab candidate, official Python MCP SDK 1.29.0 normal stdio_client launched the separate local command over the default canonical os.tmpdir(). Initial QA-only nested temp root exceeded the legitimate Unix socket path limit; the fixture now tests the real default (84 bytes). No policy changed. One actual test passed in 2.505s: same approved Core source hash, query/read/exact evidence, negative query empty, no publish tool, one-use descriptor, unused expiry and accepted exit cleanup. Earlier Cloud socket listen EPERM remains recorded; no workaround attempted there. Mac native socket/command path qualified for this synthetic Host grant, not a real external user account or product UI authority. Windows named pipe and actual native owner grant allocation remain disabled until independently qualified.
