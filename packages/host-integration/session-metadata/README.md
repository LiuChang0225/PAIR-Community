# @pair/session-metadata — B2.1c candidate

> B2.1c historical activation receipt and its legacy-only guard remain
> intact. B2.1e adds a separately explicit [one-owner integration
> candidate](OWNER.md), without changing installed/default profiles.


**PAIR-owned native routing / profile activation source; not mounted in the
current default host.** Private Phase4 base `59e3818fbac054fd8a3d8e74b4151addaea17818`,
ADR 0005, B2.1a native metadata prune proof, and B2.1b physical envelope
candidate. The current slice can route a **V4-only existing personal JSONL
profile** into a versioned metadata namespace after explicit activation.
It does not create or load a V5 writer, register an engine, expose a public
endpoint, write a shared profile patch, or add another Registry.

## Existing native source reused without patch

- `vendor/dsh/packages/storage/storage-json/src/index.ts:38–116` already
  exports `JsonStorageBackend`. Construct that actual backend with a separate
  checked root, register fixed name `pair-session-metadata-v5` via the native
  `ctx.storage.backend.register` / `storageBackendServiceKey` / Cordis
  `ctx.provide` lifecycle. Disposer unregisters the same instance and
  closes the native backend; a failed native close retains the lease
  obligation. No copied JSON implementation or changed original `json`.
- `storage-domain/src/index.ts:53–60,109–117,217–238` supports per-domain
  routes and injects named backend lifecycle keys. The candidate returns a
  fresh detached config, mapping only `workspace` and `session_projcache`;
  actual Schemastery normalizes its input in place, so do not freeze this
  config passed to the native loader. Previous custom mappings of these
  domains, or reuse of this named backend on unrelated domains, are refused.
  Other routes and default `json` are retained.
- WorkspaceRegistry remains the single native registry, same UUIDs, default
  environments, membership, pins/archives/order, actual existing session
  persistence and V4 writer leases. Before mounting the named backend and
  before native WorkspaceRegistry startup, compare all stored Session
  references against the actual native valid-header inventory. Missing,
  unsupported, unreadable (native list omits), duplicate inventory or faulty
  listing is a refusal, not permission for `WorkspaceEntity.mutate()`
  (`workspace/workspace/src/entity.ts:205–211`) to prune. This is admission
  over the existing actual V4 inventory, **not** completed raw dual-root V5
  scanner; do not infer completeness for unknown unreferenced files or
  same-ID old-binary delete/recreate from the V4 list.

## Fixed paths, exact activation, supported downgrade boundary

Only this candidate's qualified Darwin native local JSONL storage root is
supported: host-known physical profile home, actual native
`persistenceId == JSON.stringify(['jsonl', home/sessions])`, existing physical
`home/storages/workspace.json` canonical schema-v3 initialized state and
valid references. No caller-selected database path, relocation, V2 rewrite,
pending native workspace mutation, fresh empty profile creation, SQLite
writer/fallback, custom root, existing unqualified `sessions-v5` root, or
V5 import. V4 original native import/fork/behavior remains untouched; no
V5 API or writer exists in this candidate. Reparse/Windows filesystem/lease
semantics and non-Darwin activation are not qualified.

All candidate IO is on fixed known paths beneath the explicit physical
profile root. Existing source metadata bytes are validated using
`workspaceDomainSpec` native schemas (`workspace/workspace/src/spec.ts`)
and reference/order/owner checks; no load of WorkspaceRegistry on source to
rewrite or normalize old records. Refuse noncanonical/oversized/unsafe
documents rather than interpreting duplicate keys or dropping unknown records.
Read bound 64 MiB; bounded read through physical regular single-link file,
stable device/inode/size/mtime/ctime before and after and exact source SHA.
No source writes. Version-aware profile identity uses native device+inode of
the local root (so copying to another device is not silently admitted).

```text
acquireMetadataLease(physicalHome)       native flock descriptor, new peers only
planMetadataActivation(lease, nativePersistence)
  -> immutable plan of activation UUID + exact source revision/SHA
     (explicit host/user authorization required before stage, not inferred)
stageMetadataActivation(lease, plan)
  -> publish immutable intent (no replace; fsync file + parent)
  -> create separate storages-session-v5/ and publish exact old workspace.json
     (no replacement; no old cache copy)
commitMetadataActivation(lease, staged)
  -> recheck intent, source revision/SHA/actual inventory, target bytes +
     physical new namespace identity -> durable active marker last
mountSessionMetadataBackend(nativeCtx, lease, nativeDomainConfig)
  -> verify committed marker/directory identity and actual inventory
  -> named backend and new detached Domain config
  -> native storage-domain and WorkspaceRegistry mount through existing API
  -> dispose native dependent domain/backend before release() of same lease
```

The activation intent and marker are per-profile transaction records, not
per-session ownership sidecars or second authority. Intent is retained as
initial snapshot provenance; after commit the active marker binds the fixed
namespace directory identity and intent SHA, **not the current mutable
workspace file SHA**. The new native writer can change its own workspace
atomically. Old metadata modifications do not synchronize or overwrite it.

If stage was interrupted, supported launchers refuse pending state. An
explicit re-plan/re-stage after acquiring the lease can only reuse the same
intent UUID and identical unchanged source + exact staged bytes. Stale source
(including mutation during inventory), unrecognized target, invalid marker,
missing committed workspace, wrong physical identity or incompatible profile
refuses; no overwrite, orphan-directory GC, source rewrite or implicit
rollback. Unsafe incomplete temporary publications require explicit review;
the proven cut is after durable stage and before commit. This uses POSIX
atomic no-replace hard link and parent fsync. Not proof of atomic behavior on
Windows, power loss at every instruction, arbitrary trees or hostile filesystem
races. Stable lock file never manually removed. Lease prevents *cooperating
new hosts* concurrently owning activation/lifetime; open native V4 sessions
still use their existing kernel per-session locks. User must stop old hosts
before activation. Previously released binaries do not honor the new lease or
marker, and a direct old binary may still edit/delete old V4. There is no
supported two-host concurrent edit mode, no promise to prevent same-user manual
file deletion, and no claim the last stale-source check is atomic against old
uncooperating writers. Missing V4 references after old edits/deletion refuse
before new registry mutation, retaining new metadata, rather than inventing an
empty view or adopting a different Session. An old V4 lifecycle that is manually
replaced with the same id cannot be inferred as safe ownership by metadata alone.

`assertCompatibleMetadataProfile` is the read-only *future supported launcher*
guard: legacy/no activation returns 4, validated active requires declared
generation 5 (declared older refuses), pending/malformed/foreign state and
unqualified V5 roots refuse. This function is not yet wired to installers,
repair, start or uninstall; it cannot retroactively force a previously
distributed old executable to obey it. User data remains independent of
application release availability.

## Actual isolated qualification

```sh
python3 -B packages/host-integration/session-metadata/run-native.py \
  "$PINNED_NODE24" "$EXACT_PRECOMPILED_RC1_DONOR" "$EXTERNAL_SSD_SCRATCH_PARENT"
```

Existing exact RC1 donor `a27af8b2726eccfcbdbffc1c79b5100248bb81bc`, Node
24.22.3, Darwin arm64. Verify prior B2/B2.1a locks plus actual
session-projection-cache source/compiled entry and native flock source,
package entry and actual addon SHA; 138 native source files, 17 compiled
entries, 4 flock pins. Existing donor only read, no SDK/account/inference,
no downloads, empty HOME/DSH_HOME/TMP; all files and hard-stop child
processes generated by the explicit isolated fixture.

Six passing cases:
1. Actual native WorkspaceRegistry + original JSON storage + new named JSON
   backend and native Domain route. New namespace retains workspace/environment
   UUIDs, membership, existing pin and V4 bytes; new actual Registry rename
   changes only new metadata. Native projection-cache domain rebuilds in new
   root (old cache bytes unchanged); an unrelated domain still writes old
   root. Cold new host read works; V4 native writer still opens. Actual
   sequential old host later renames/deletes a legacy V4; new route refuses
   missing reference before native Registry mounts, new JSON and marker bytes
   unchanged. Lease release refused while named backend remains mounted.
2. Real subprocess stages exact snapshot then parent SIGKILLs that **test
   process**; native kernel lease excludes another new process while held,
   releases on death, pending marker refusal and same intent UUID recovery/
   commit after acquiring the new lease. Old metadata bytes unchanged.
3. Actual old Registry rename before stage and after a staged snapshot;
   source revision stale refuses, no overwrite or false commit.
4. Native custom JSONL root and synthetic SQLite identity refused before
   activation, unqualified existing V5 root and alias home refused; no intent
   or marker and no old metadata mutation.
5. Foreign versioned namespace without intent, malformed marker and deleted
   committed workspace (deliberately corrupted synthetic profile) refuse
   fallback for both supported generation requests.
6. Timing injection during inventory observation invokes real old Registry
   edit; last source re-read rejects stale source before any intent publish.

Not production acceptance: no production pre-boot activation orchestration,
terminal/update/downgrade lifecycle integration, verified old shutdown/launcher
coordination, production V5 journal/lease/raw cross-root inventory, actual SDK
dispatch or receipt reconciliation, Windows/reparse/crash-durability,
SQLite migration/import, attachment/GC or full functional parity. The source
module is not an independent plugin Release; new host must explicitly wire
native dependency ordering with its whole lifetime, after these additional
gates. Do not use the fixture on an existing profile.

## Canonical PAIR product source host (successor to 405b5bef)

The actual next product source composition is
`apps/pair-web/canonical-product-host.mjs`: same ordinary RC3 base and
sdk-minimal stable row IDs and configuration, one PAIR Factory; no
qualification-policy row, replacement conversation or SDK package in default
seeds. The historical B1 release digest and historic locked qualifications
remain exactly reproducible at their original commits. Canonical source
qualification originally generated Factory `0.1.0-alpha.2` (Mac output
`d6cefddc6442bcea3de253ca7689461092e96944ccf46fd3a201ffc98a70d9f2`).
The RC5 source candidate selects a distinct Factory `0.1.0-alpha.3`; actual
current compiler output and target receipts are verified during source qualification.
The actual old base defaults to compressed zstd V4, whereas sdk-minimal
explicitly chooses none. Preserve the original native V4 bytes and backend
configuration; V5 remains its separate physical root and receipt authority.

Run the checked-in `run-canonical-product-host.mjs` using exact Node
24.22.3 and arguments: fresh empty physical scratch, pinned native RC1 source
donor, exact existing esbuild root, Pi root, and native module root.
It stages only the actual source rows/manifests and small core packages; no full
application or SDK copy. It mounts the actual native Cordis services, single
Factory and real Pi lifecycle with a local scripted LLM adapter: old native
zstd profile → staged exact lease → pending refusal and precommit cancel
(including cross-profile refusal) → explicitly prepared isolated activation →
new and cold-resumed Pi turn, old bytes unchanged; downgrade guard refuses.
Actual native JsonStorageBackend close fault retains the same kernel lease.
The separately registered runtime contribution, with no resolvable official
SDK, returns typed unavailable and never registers a Factory. These are
native source tests, not an installed desktop or rendered browser check.

**Production remains gated.** The actual updater/carrier has not provided
complete native stopped-profile authority; ordinary exit/status or scoped
source stop receipts are not enough. No automatic activation, old executable
retroactive protection, user-profile migration, committed-state downgrade,
or rollback of user data is enabled. Product source staging refuses Windows;
NTFS native no-follow, lease, atomic durability and real cold/rollback
qualification are prerequisites, not a removed Darwin guard. A completed
activated profile needs a compatible host or independently approved restore
from a real stopped backup. The optional standard
`@pair/copilot-kernel-runtime` source bundle declares exact official npm
`@microsoft/copilot-sdk@2.0.16` (runtime 1.0.129) but is not installed or seeded;
its lazy service is not a route/authorization or readiness proof. Actual
official runtime package acquisition/rights, real corporate account and
production Provider/native scope policy are separate release gates. The
[SDK source MIT license](https://github.com/microsoft/copilot-sdk/blob/v2.0.16/LICENSE)
does not waive the
[CLI/native distribution conditions](https://github.com/github/copilot-cli/blob/v1.0.129/LICENSE.md);
no native payload is committed or redistributed. The existing loopback SDK
qualification route remains restricted; do not widen it to real credentials.
