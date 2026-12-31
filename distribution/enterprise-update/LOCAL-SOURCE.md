# M0b — local plugin release source qualification

Source-only follow-up to private M01 `be8a484eb46f09984dd81149d18514a54a42336d`.
First real **plugin-only** path after M0 metadata planning. No product wiring,
SharePoint/Graph access, installer, real publisher credentials/key generation,
production trust, remote publishing or user profile writes. No Windows host or
client-side reconstruction admission; an actual host change refuses. This is
qualified on a synthetic physical five-package cohort fixture only, not an
actual PAIR release or a live Windows OneDrive filesystem.

## Existing source and identity

Reuse `standardSeedOrder` and `verifyStandardSeedArchives` from
`apps/pair-web/standard-profile-seeds.mjs`, and the existing
`standardArchiveMemberRosterBytes` verifier. The independently approved source
qualification root contains `pair-runtime-prototype.json`, its exact supplied
SHA-256, a schema-1 `profileStandardBundles` descriptor, the existing
`pair-standard-seeds/catalog.json`, archive `.tgz`s and `.members.json` rosters.
The entire catalog set is verified against its physical sealed inventory and
actual rebuilt standard archive rosters; package identity, exact version,
archive bytes/digest and exact member-roster SHA of each of the five official
components must match the proposed full M0 release. The producer catalog seal
is independent of the **unchanged installed host** manifest; never claim its
catalog already changed in the installed host. The proposed release's source
revision / host ABI / dependency and version admission are independently
approved producer metadata; do not infer upstream source identities from
checkout paths or a self-supplied archive. The actual native package manager
still needs separate owner/ABI/dependency and startup validation. Existing
M0 before/after release pin and same-version immutability still apply.

## Local publication/verification sequence

`publishLocalPluginRelease({publisherRoot,catalogRoot,catalogManifestSha256,
release,trust,installed,highWater,nowMs,issuedAt,expiresAt,signPayload,
expectedCurrentChannelSha256})`:

1. Maintainer's approved physical local publisher root and separate approved
   producer root, no overlap, no ordinary symbolic or hardlink alias. Caller
   supplies fixed trusted scope/key and approved isolated catalog seal; no
   user- or feed-supplied paths/signing credentials. Signing callback remains
   external and receives exact payload bytes (test-only ephemeral key in the
   fixture). Validate actual existing source archive catalog/rosters, sign in
   memory and verify exact M0 channel/release, unchanged host and installed
   official set. No native/product authorization.
2. Validate changed archive bytes again against catalog digest and standard
   member roster. Under exclusive local single-writer publication directory
   lock, create immutable content-addressed `.tgz` objects and signed release
   envelope `.json` under `objects/sha256/`. Exclusive temporary files, flush
   contents, verify and rename; conflicting existing bytes refuse, byte-equal
   existing objects are reused. No cross-version hardlink. `channel.json` is
   published **last**, only if the expected prior pointer still matches
   (explicit `null` for absent first pointer). Conflicting source or object
   before pointer replacement keeps old pointer. Existing expired predecessor
   renewal still requires authentic signature/scope, exact compare-and-set,
   valid ordered timestamps (issue not in future) and nonregressing sequence;
   publisher-only historical authentication is not client eligibility. A fresh
   successor always passes ordinary M0 live-clock validity and sequence checks.
   Local publisher single-writer
   lock does not imply remote sync atomicity or defense against arbitrary
   privileged/same-user tampering. Failed pointer rename does not unlink old
   pointer. Interrupted publication can leave unreferenced immutable objects;
   they are not a release or eligible download. No automatic cleanup of stale
   lock or guessed objects.
3. Client `observeLocalPluginChannel({sourceRoot,trust,installed,highWater,nowMs})`
   physically reads approved local source `channel.json` and M0 verifies its
   trusted scope/signature/time/sequence. The existing native controller must
   durably persist proposed high-water before seeking target release/archives.
   Source pointer-last is not an atomic sync guarantee. Client never writes
   this source or executes its content. Actual OneDrive hydration/Windows
   ordinary NTFS/reparse/identity admission must be separately established;
   M0b local fixture uses strict physical path/read checks only.
4. `verifyLocalPluginObjects({sourceRoot,trust,installed,highWater,nowMs})`
   re-verifies the observed channel and refuses until high-water exactly
   matches it in caller-supplied durable state. Read exact signed release
   object and replan, then physically read only selected changed official tgz
   objects, with ordinary-file identity/single-link checks, bounded fixed
   buffer reads, pre/post file identity/size/time/hash, actual package name/
   version and exact existing standard archive member-roster reconstruction.
   There is no archive extraction or execution. Recheck observed channel.
   Missing/partial sync, foreign object, signed bad bytes, symlink/hardlink,
   incompatible cohort/source, replay, digest mismatch refuse. Returned
   `changedArtifactBytesVerified:true` identifies exactly what was read and
   is not an installation receipt. Source may later change; native admission
   must verify actual staged files again under owner lock. Always
   `unchangedInstalledBytesVerified:false`, `nativeReady:false`,
   `installAuthorized:false`, `activationAuthorized:false`.

The current installed state, official release provenance, trust and high-water
are existing authorized host inputs, not reconstructed from downloaded files.
No assumption that prior same-user-writable install receipts prove today's
unchanged bytes. No automatic data rollback or full-host update; a full host
candidate intentionally refuses M0b until separate complete native archive and
owner admission. This narrow path cannot supply a first full installer on
its own; release source retention and all permitted predecessor artifacts
must be managed by future product distribution policy.

## Actual focused qualification (no credentials or network)

Use approved Node 24.22.3 and an existing isolated external scratch root;
fixture creates and removes only its own synthetic directory:

```sh
PAIR_M0B_FIXTURE_ROOT=<isolated-physical-scratch> node --test distribution/enterprise-update/local-source.test.mjs
node --test distribution/enterprise-update/release-contract.test.mjs tests/pair-standard-archive-roster.test.mjs tests/pair-standard-profile-seeds.test.mjs
```

The synthetic source seal uses existing fixture archive helper to produce real
USTAR/gzip files for the five official IDs plus existing generated rosters and
catalog. Two plugin versions change; successful local publication creates
exactly two package objects + one release envelope before channel. An isolated
fixture state file is flushed and atomically replaced before reading the
release (not a native crash-durability proof). Tests cover predecessor and
immutable-object conflict, old pointer and working-state preservation, partial
sync after observation, foreign scope/replay/signature failure, wrong source
catalog/checked roster, physical symlink/hardlink aliases, signed but invalid
and valid wrong-identity archives, intentional host-update refusal. No claimed
live user data, production updater, Windows/OneDrive or full host qualification.

The exact M2b reserved Darwin ARM64 source-fixture scope permits local signed
changed-package staging against a genuine retained Mac native workload, with
actual platform checks and no host replacement. This qualification-only
exception does not authorize install/activation or extend Windows trust.
