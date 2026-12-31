# Enterprise release feed M0 — source-only contract

Private development candidate from Phase7 `38bf2a5def3ba1670d7967cae36ae8c8cc9a6b48`.
Pure metadata planner; not connected to the product, carrier, browser UI,
package manager or public Community. No actual signing keys, credentials,
SharePoint endpoints, signing service, installer or downloader. Synthetic
unit tests generate ephemeral Ed25519 test keys only.

Existing ownership is authoritative (`distribution/windows/pair-carrier.mjs`,
`apps/pair-web/standard-profile-seeds.mjs`, `standard-profile-boot.mjs` and
`models-profile-cohort.lock.json`). This contract cannot admit a different
owner or independently enable the six-component Models UI candidate.
Community and private PAIR must use distinct approved product bindings.
Legacy RC1/RC2 require explicit reviewed bootstrap/ownership migration first.

## Signature, feed, package identity

Node `crypto` Ed25519 verifies the exact original signed payload bytes. The
approved bootstrap supplies Ed25519 public DER SPKI (`publisherSpki`, canonical
base64, `keyId = SHA256(SPKI)`) and fixed `productId`, `channel`, `platform`,
`arch` (`win32`/`x64` only in v1). Feed- or UI-supplied keys are not trust.
Publisher enrollment/rotation/revocation, durable trust and IT authorization
are separate gates. A valid signature alone does not grant installation.

Both envelopes are bounded UTF-8 compact JSON:

```json
{"keyId":"<SHA-256 of approved DER SPKI>","payload":"<base64 exact compact JSON payload bytes>","signature":"<base64 Ed25519 signature of payload bytes>"}
```

The producer serialization is `JSON.stringify` of plain JSON. Whitespace,
BOM, alternative number/escape spellings, duplicate or unknown keys and
noncanonical base64 are rejected. This is not RFC 8785 JCS. Verification signs
original bytes rather than a reserialized substitute. Metadata limits are 1 MiB
per envelope/256 KiB signed payload, 64 components/from entries/dependencies.

Channel payload `pair-update-channel/v1` exact keys: `schema`, scope fields,
positive integer `sequence`, `issuedAt`/`expiresAt` (UTC ms), and
`release:{sha256,bytes}` of the exact signed release **envelope**. Publish
immutable artifacts and release envelope before channel. Pointer-last is not
an atomic OneDrive sync guarantee; never execute directly from SharePoint or
select partial data. Only object path `objects/sha256/<sha256>.json` is derived.

Release payload `pair-update-release/v1` exact keys: `schema`, scope fields,
matching `sequence`, `releaseVersion` (equal host version; plugin-only updates
can hold it fixed), `allowedFrom:[{sequence,releaseSha256}]` exact earlier
installed release-envelope bindings, `host`, `components`, `notes` (plain
text, future UI must render as text).

* `host`: `id:"pair-host"`, `version`, exact `abi`, `dataSchema`,
  `sourceRevision` (40 lowercase Git hex), `manifestSha256` (approved target
  runtime manifest), `artifact` (full Windows carrier, no speculative split).
* `components`: official managed `@pair/<name>` entries with `id`, `version`,
  `sourceRevision`, `manifestSha256` (approved component manifest/roster digest),
  `artifact`, `hostVersions` (finite exact compatible versions, not custom
  semver ranges), `hostAbi`, `dependencies:[{id,version,manifestSha256}]`.
  Exact declared dependency graph/host compatibility are checked. Producer
  and actual archive/native installer must separately prove package metadata
  and complete dependency closure. Approved Provider/Models and KC/document
  runtime pairing must be declared by producer and independently admitted.
  M0 refuses changing official managed ID set; adding the Models UI owner
  requires a separate qualified profile transition. Personal packages are not
  this set and must not be overwritten.
* `artifact`: exact `sha256`, positive `bytes` (<=2 GB), `format`
  (`windows-full-zip` host / `cordis-tgz` component). Object path is derived
  `objects/sha256/<sha256>.zip|.tgz`, never an arbitrary remote URL/path.
  Same artifact version cannot have a changed descriptor. Lower/equal
  precedence changed identity refused by SemVer prerelease ordering.

These are signed metadata pins, **not** proof of actual artifact bytes or
archive admission. R6 native pilot required 413.165s reconstruction and 305.113s
stock Setup on Windows CI run 52295117038. M0 does not re-archive a full ZIP or
implement a direct-file assembler. Reuse is only change selection metadata;
old user-writable installed receipt is not evidence of current unmodified
bytes. Subsequent owner verifies actual physical bytes, links and identity,
uses existing exclusive ownership, retains previous generation/receipts. No
hardlink/reparse bypass, data migration or speculative rollback.

## Pure host interface

`observeUpdateChannel({channelEnvelope:Buffer,trust,installed,highWater,nowMs})`
verifies signature/scope/time/sequence before release hydration. `installed`
exact keys are scope fields, `sequence`, `releaseSha256`, `releaseVersion`,
`host`, `components`; must be obtained by native owner from an **actual verified**
installed release/manifest and receipt, never UI-supplied. Trusted local
`highWater` required: scope fields, `sequence`, `channelSha256`, `releaseSha256`.
Missing or inconsistent state refuses, no first-use TOFU. Actual trusted clock,
durable high-water load, owner/lease, descriptor-signed provenance, compare-
and-set, rollback and key lifecycle are host duties, not implemented here.

After observing valid newer channel, coordinator must durably commit the
returned `proposedHighWater` under its owner state BEFORE attempting to fetch
or hydrate target release envelope. Same sequence exact channel/release
hashes retry; conflicting same-sequence digest or older sequence refuses.
This holds while target download is incomplete. Offline/expired feed means no
update, not invalidate installed application. Renewal requires newer signed
sequence/release even if artifact pins are unchanged.

`planReleaseUpdate({channelEnvelope,releaseEnvelope,trust,installed,highWater,nowMs})`
repeats channel checks and validates release envelope hash/size/signature/scope,
source admission, version constraints and target declared graph. Returns
frozen `kind` (`current`, `metadata-only`, `plugin-update`, `host-update`),
source/target identity, `downloads`, `unchanged`, derived content addresses,
`notes`, `hostDataSchemaChanged` and proposed high-water. Downloads is not an
execution order or permission. Always `artifactBytesVerified:false`,
`installAuthorized:false`, `activationAuthorized:false`. M1 must separately
validate actual artifacts, native quiescence/teardown-success (not exit0),
cohort transition, exact owner/lease, durable activation/rollback journal and
data compatibility. Never infer an automatic rollback after schema changes.

## Qualification

```sh
node --test distribution/enterprise-update/release-contract.test.mjs
```

Approved Node 24.22.3; no dependencies/network/real keys. Tests cover changed
and retained pins, multiple exact components, host full package metadata,
source pin, monotonicity, wrong product/platform/arch/channel/key/signature,
partial/mixed feed, pre-hydration high-water, expiry/equivocation, component set,
semver, declared dependency mismatch/cycle, strict bounded duplicate/deep JSON,
path injection, incompatible data-schema flag. No native Windows, persisted
trust state, real archive, profile migration/ownership, download/sync, signing
pipeline or product activation is qualified by these tests. Independent source
review required before adoption.

M2b explicitly reserves `pair-mac-qualification` / `m2b-native` for actual
Darwin ARM64 retained source-host package qualification. The unchanged host
uses the `macos-source-fixture` identity format (not an installer archive).
Host replacement and Windows use of this reserved scope are rejected. This is
not a supported Mac product update channel; normal Windows rules are unchanged.
