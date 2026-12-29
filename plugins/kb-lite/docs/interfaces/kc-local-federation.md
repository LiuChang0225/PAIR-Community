# Original KC local two-plane read federation

This optional native knowledge workbench preserves the Google Knowledge
Compiler (pinned v1.4.6) **local** federated query and graph. It is not a
new ranking, relation extraction, remote tier, or synchronization engine.

## Source capability

- `vendor/knowledge-compiler/scripts/federation_provider.py`
  `run_portable_federated_query` (around lines 548–663) performs original
  BM25 local-vault and shared-patterns searches, original local DLP query
  sanitization, and returns two source planes with separate IDs.
- `vault_query.py` original `--federated --patterns-path` invokes that
  function. The existing checked `runtime/kc-original-runner.mjs` already
  passes the exact private shared projection and full-vault projection to
  this command in an isolated environment. Its original dispatch audit
  denies network and child-process operations.
- `vault_graph.py` `build_vault_graph(vault_root, ce_patterns_root,
  include_remote_tier=False)` builds the two-plane topology from original
  Markdown and links corresponding local/shared nodes. The original
  `vault-graph --json` CLI uses the explicitly set private
  `OKF_PATTERNS_PATH`. We retain original topology/layout and render with
  the same existing approved `read_adapter.py` family
  `present_graph/offline_html` functions around stock KC
  `render_graph_html` + serializer. The rendered HTML includes the
  existing no-network CSP and link-navigation blocker.
- Stock optional remote/provider capability remains discovered in source
  metadata; this local operation does not enable it. No Git pull,
  credentials, customer/cloud search interface or remote promotion.

## Native authorization and snapshot

The UI must explicitly pick a local physical shared patterns folder (native
`federation-shared` picker intent), review that actual selected folder, and
confirm read-only connection. Trusted Host consumes the picker grant; HTTP
or Agent JSON cannot provide filesystem paths. Restricted-document mode
must refuse this operation, not widen its scope through federation.

The Host supplies the currently authorized full-library immutable published
view root, snapshot ID, exact shared-directory identity pin, current
project/task/session/selection-epoch scope, task signal and a guard. The
guard must return true only while the selected full-library snapshot and
native lease remain current. All explicit operations recheck it before
and after work, including cancellation/selection change/revoke.

`runtime/kc-local-federation.py` uses POSIX fd-relative no-follow reads
from pinned roots and verifies source identities, exact bytes and SHA-256.
The private source projection includes:

- Personal root: `wiki/**/*.md`, existing exact root
  `index.md/purpose.md/log.md/README.md`, and original local DLP policy
  inputs `denylist.json`, `.knowledge-compiler/denylist.json`,
  `tables/customers.md` if present. DLP uses only these selected
  per-vault inputs, never a global user profile.
- Shared root: `wiki/concepts/**/*.md` and
  `wiki/patterns/**/*.md` only. No raw files, .git, executable
  plugins, hidden directories or unrelated resources.

Both source projections are captured with exact deterministic tree
digests. A separate strict inventory rejects **any extra private staged
file/directory**, even one outside the original query categories. Every
explicit query, graph or source read rechecks the physical and staged
digests before and after execution. Status is a pinned-grant receipt, not
an ambient folder scan. If source bytes/tree change, the grant retires and
the owner must explicitly reopen. One active expensive operation per
grant; stop/revoke/lease disposal cancel and clean private stages. No
writes to the chosen physical shared root or personal canonical root.

The personal and shared physical roots, private stages and KC source must
be independent. The Host additionally rejects overlap against any bound
physical personal vault root (the bridge only needs the immutable
published projection). Unsupported platform no-follow directory semantics
fail closed.

## Host API

```js
const federation = createKcLocalFederation({
  kcRoot, pythonPath, jobRoot, signal /* owner signal */
})
// scope is an internal trusted stamp, not a browser-selected identity
const common = {scope, snapshotId, taskSignal, requestSignal, guard}
await federation.open({
  ...common, vaultStageRoot, sharedDirectory /* native picker identity pin */
})
await federation.status(common)
await federation.query({...common, grantId, query, limit})
await federation.graph({...common, grantId})
await federation.readNote({...common, grantId, ref, offset, maxBytes})
await federation.revoke(common)
await federation.retireScope(scope)
await federation.close()
```

Connection receipt: `{connected:true,grantId,snapshotId,localDigest,
sharedDigest,sharedLabel,localNoteCount,sharedNoteCount,
remoteTierEnabled:false}`. Disconnected state is `{connected:false}`.
No source/scratch/private machine paths in results.

Query adds `dlpTriggered` and original-ranked `results`. A result has
`id,sourcePlane:'local_vault'|'ce_patterns',title,score,excerpt,tags,ref`.
Local and shared notes with identical names must retain distinct IDs and
badges. Query DLP details and stage paths are not returned. A note
reference is `{origin:'local'|'shared',path,sha256,bytes}`.

Graph adds original safe `data` topology, `html` and numeric `nodes,edges`
counts. Each graph node retains exact source plane and `ref` against the
same sealed projection. Actual stock shared catalog graph scope is as
implemented upstream (direct concept/pattern notes); query can find
original recursively indexed notes. No fabricated edges or duplicated
retriever. The stock graph's excerpts/reader projection are not a
replacement for the exact source.

Source read takes only an exact issued note reference under the current
grant, rechecks file size/digest and returns
`{ref,sha256,totalBytes,offset,nextOffset,encoding:'base64',data}`
plus the connection receipt; byte paging max 64 KiB per response, no
unannounced truncation of the note. The client must display local/ shared
origin and digest; assemble or show exact paged text safely as read-only
source. Do not navigate arbitrary Markdown links to external or local
files. That requires separate authorized opening.

## Evidence and known limits

`test/kc-local-federation.test.mjs` executes actual pinned original KC
query and graph commands and the approved stock offline renderer with
synthetic local/shared roots. It proves same-name source distinction,
DLP, linked stock graph, exact note paging and SHA, refusal of unrelated
raw/Git data, physical source change, private stage injection, scope
retirement, overlap, symlink/hardlink and cleanup. It does not imply
Windows or an actual enterprise shared repository was tested.

No automatic network lookup, remote cloud API, external GitHub workflow,
global data discovery, shared write or source import occurs. The
federation operation uses the existing bounded response transport
(current MAX_META 24 MiB), not a new implicit source truncation; a larger
original response is refused explicitly, never silently sliced. Scope
UI/full native browser and package acceptance remain separate gates.
