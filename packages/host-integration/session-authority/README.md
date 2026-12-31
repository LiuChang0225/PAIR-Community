# @pair/session-authority — B2.1b

> Historical B2.1b envelope qualification (evidence pinned at its own
> source commit). B2.1d adds a separate directly maintained [native V5 body
> candidate](BODY.md) within this package without production registration.

**PAIR-owned internal source module, not registered in current host or shipped.**
Based on Phase3 `322450f6a1e39403b0a6df7d1fefdbe11df4afcc`,
ADR 0005, B2/B2.1a exact native old-reader and metadata isolation tests, and
C2/C2.1 cold SDK recovery findings. No new storage implementation, registry,
plugin loader, CLI flag, API, default profile or model adapter. The actual
Phase3 Factory still refuses every persisted engine binding before a driver
can be constructed.

## What this module owns

- `encodeV5Header` / `decodeV5Header` define one canonical **new** physical
  V5 ordinary Session first-line envelope. UTF-8, exact field order and LF
  framing, bounded decompressed first record (256 KiB), no duplicate keys,
  unknown/ignorable engine fields, coercion or borrowed mutable objects.
  The physical envelope is distinct from the decoded logical native
  `SessionHeader.version=4`. Callers must bound first-record collection and
  decompression *before* calling decode; this module does not consume a
  complete journal or open a compressed stream. Canonical spelling is a
  writer/reader contract for new V5 only; the existing V4 codec keeps all
  of its historical accepted representations.
- Reuses actual installed `@deepseek-ai/dsh-session@0.4.0-rc.1`
  `checkSessionLog` + `SessionLogOffset(0)` to validate logical common data.
  Only ordinary unseeded new Sessions; physical delegationDepth=0. Optional
  native absolute cwd and preset are preserved, no filesystem path validation
  or access is granted. New Session IDs use the current
  `session-<lowercase UUIDv4>` allocation convention; recovery IDs use an
  independently allocated lowercase UUIDv4 for this candidate binding
  contract. C2 proved the SDK accepts an externally allocated UUID before
  inference, not crash-durable SDK creation. The Pi enum entry is candidate
  ownership vocabulary, not a claim of Pi V5 recovery. Legacy arbitrary IDs,
  fork cuts, and V0–V4 format migrations remain the native backend's domain.
  No provider, route revision, model, token, SDK state or policy field in
  immutable engineBinding. Future engine/contract/ID shapes need a versioned
  qualification rather than making an existing field ignorable.
- `classifyPhysicalGeneration`: accepts legacy root generations 0–4 only
  as *native-legacy* (delegate existing native restore/migration, do not
  change data); accepts physical 5 only in the future sibling root. This is
  format classification, not permission or write enablement.
- `assertV5Location`: validates raw directory-candidate identity collisions
  for new IDs, including case variants and candidates with unreadable logs.
  It takes the complete backend inventory **not** the old filtered list.
  No discovery, filesystem traversal, trusted path resolution, locking,
  cross-process uniqueness, privileged authorization or fallback provided by
  this function. On V5 open, exactly one canonical V5 location must match;
  on create, no location may already exist.
- `observeV5` / `assertUnchangedV5`: immutable observation of codec-verified
  header, backend-qualified store identity, and actual backend revision for
  comparison before/under a native lease. The same owner/header digest and
  store/revision must still hold or the operation refuses (reinspect
  explicitly). This does not acquire a lease or authorize operations.
  No secret or raw path in error messages; `SessionAuthorityError.code`
  is a stable category the future host can map to user-visible messages.

## Native integration seam and why not wider yet

The original native Session types and logical validator remain authoritative
(`vendor/dsh/packages/core/session/src/types.ts:93`,
`validation.ts:500–535`). The new module calls the actual existing
`checkSessionLog` instead of casting metadata or inventing another event model.

The later host integration has to extract the minimum JSONL storage backend
seam around the single registered `sessionPersistence` service:
`vendor/dsh/packages/session/session-persistence-jsonl/src/index.ts:407–425`
hard-codes the global current format and `generation.ts` uses that format for
physical open/stats/migration/append. Pass the actual V4 event codec into V5
framing without raising the global logical version or migrating legacy
journals. The existing native `lease.ts` owns writer exclusion, actual
`session-data-persisted/src/index.ts:64–92` owns semantic repair, so
V5 format/binding/authorization must be checked **before** open can repair
and again under that same real lease. Inventory must include damaged candidates
and actual directory keys; do not build a second Session registry.

Separate metadata domain activation (existing storage-domain per-domain route,
single WorkspaceRegistry), authoritative host append and SDK dispatch/receipt
reconciliation are intentional future slices. C2.1 proves even named SDK
creation ACK and durable host header do not ensure a recoverable native SDK
object on process death; missing/unresolved identity must remain explicit,
not auto-recreated or switched to Pi. C2 shows SDK omits detailedContent
after cold reopen. No C2.2 dispatch records or sidecars added here.

**Default refusal verified**: actual unchanged
`packages/agent-factory/factory/src/engine-registry.ts` denies the codec's
valid V5 binding; the legacy Pi-only mode still returns its existing selection.
No code in current production composition imports this module.

## Test the actual owned module against native runtime

```sh
python3 -B packages/host-integration/session-authority/run-native.py \
  "$PINNED_NODE24" "$EXACT_PRECOMPILED_RC1_DONOR" "$EXTERNAL_SCRATCH_PARENT"
```

Runner uses same pinned B2 native reader input (110 source files, 12 compiled
entries from exact RC1 donor), copies only this module/tests and unchanged
Factory admission source into a new disposable external SSD fixture. Empty
HOME/DSH_HOME/TMP, telemetry disabled, no package download, live profile,
company data, SDK or model calls. It is not an OS security sandbox.
Real native V4 create/read tests are in that fixture. A **test-only** plain
V5 empty header is written and fsynced, then decoded in a different OS
Node process; no actual V5 writer or durability-on-power-loss guarantee.
Test assertions cover strict malformed/duplicate keys, unknown format/engine,
header/ID mismatch, noncoercion, ownership snapshot immutability, root format
mismatch, collisions including legacy case variants and unreadable-candidate
inventory, observed owner/revision drift, default Factory refusal, and
unmodified V4 bytes. Qualification result 5/5 Mac, evidence pinned separately.

Still required before registering V5: complete V5 event encoding/decoding and
actual native writer lifecycle, generation guards and old/new root-safe ID
admission with real backend inventory (including corrupted/unknown records),
single profile lease, workspace metadata route activation + crash recovery,
actual host authorization, durable full receipt and SDK lifecycle, permitted
functional parity, attachment/GC/delete/cross-engine guard, SQLite writer
explicit admission refusal, Windows native path/codec/lease/activation.
No support for downgrade by an arbitrary previously distributed old binary.
