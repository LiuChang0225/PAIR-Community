# RC3 canonical Provider ownership

RC2 PAIR source already owns exactly one row `id: llm-pi-ai` with module
`@pair/llm-provider/native-dsh`. The alpha.12 standard plugin archive is
`@pair/llm-provider-bundle`; its only adapter export is `./addon`. It is NOT
an installed canonical adapter and must never be mapped onto original provider IDs.

The one-time RC3 ownership migration changes that existing base row module
specifier to `@pair/llm-provider-canonical/native-dsh`. Do not create a new
row; settings namespace, credential scope, PAIR native route IDs, Qwen ASR,
Pi runtime and native account operations remain identical. The initial audited source
package was `0.4.0-alpha.13`; the new reproducible packaging candidate is
`0.4.0-alpha.15`. The intervening alpha.14 was synthetic fixture-only and
is not reused. The existing SDK
`@pair/llm-provider` package identity/exports are not republished. The stock
independent add-on remains a separate standard bundle.

## Native resolver is authoritative

A base-bundle entry with a direct dependency on the provider is bound to that
bundle even if the profile explicitly installs another version. Actual DSH
resolver verifies that a base **peer** or unclaimed row instead resolves the
physically installed direct profile dependency. Therefore RC3 base must not
declare the canonical package in **dependencies**. The package's no-op bundle
patch is intentionally empty; native plugin add does not change any row,
including stock DSH's original row. A profile patch with an incorrect row
name is natively rejected by the existing name-match guard, not a migration
mechanism.

RC3 startup must install a verified canonical seed through the native manager
in its own profile before startup. A source-build package may exist in an
isolated development stage; the released carrier must not rely on a silent
installation-scope fallback. If the user uninstalls the required canonical
package, the correct state is "provider missing" with an explicit repair/reinstall
or deliberately disabled no-model state (host/installer integration still
required). It must not resurrect obsolete provider bytes or silently restore
a deleted user package. Updates use the same package identity and native
manager, restart the process, and verify the actual resolver-selected version.
No runtime hash or policy bypass.

## Building

`buildCanonicalProvider(options)` uses historical RC2 `renderProvider` output
as the pinned donor, validates reviewed RC2 SHA, then applies exact monorepo
Provider input files from imported 929b245 (tree 2965aec5...). The separate
canonical source lock validates exact output. It emits only
`node_modules/@pair/llm-provider-canonical`; the historical `buildProvider`
function remains a legacy regression entry and should not run for RC3.

`pack-canonical-provider.mjs MONOREPO_ROOT CANONICAL_STAGE NEW_OUTPUT`
uses the Provider subtree's shared pinned SDK island staging. It validates
the exact previously reviewed SDK closure receipts and the explicit
`canonical-payload.lock.json` (every selected historical archive member's
path, size, hash and reviewed mode; twelve exact prior omitted staged files).
It writes deterministic portable USTAR with sorted paths, zero timestamp and
UID/GID, reviewed modes, pinned Node/zlib gzip and normalized OS header.
It records and enforces one exact SHA/size/roster for alpha.15 on every
platform; neither npm-packlist nor filesystem mode can select archive bytes.

The Windows run 52423090709 had matching compiled root files and both SDK
island byte hashes, but the final historical alpha.13 npm archive SHA differed
from the exact Mac archive. Those failed Windows bytes were not retained; an
exact metadata-versus-packlist diagnosis cannot be proven. The original
alpha.13 identity remains immutable. The new alpha.15 was rebuilt from
actual source and compared directly: all 18,424 member names and modes
remain, all 18,423 other file hashes and sizes are identical, and only
`package.json` carries the new version. The exact new 20,767,453-byte archive
SHA is pinned in `canonical.lock.json`. Native Mac installation/resolution
and full five-package closure passed; the next actual Windows build and
full carrier lifecycle remain mandatory. See
`docs/pair-web/receipts/rc3-standard-profile/canonical-alpha15-reproducibility.json`
for the scoped evidence. Only the archive delivered to the verified profile
is runtime authoritative.

Tests:
* `canonical-runtime.test.mjs` (with actual pinned source input environment)
  verifies exact source render, rejects unknown donors, correct distinct
  package name and no-op activation, and native service/ASR retention.
* `verifyNativeProviderStage` verifies actual generated native module import,
  ASR fake loopback and old/new schema compatibility with no real cloud.
* `verify-canonical-resolver.mjs` is for disposable marker-guarded profiles.
  Actual DSH Node24 resolver tests prove profile-only selection and missing
  module when uninstalled. Standard DSH native manager installation, local
  synthetic upgrade fixture, removal and reinstall were independently
  exercised. The upgrade fixture is not a release or real provider.
* See `canonical-qualification.json` for the initial local proof. This is
  Mac/source-package and native manager/resolver evidence, not complete RC3
  Windows or actual integrated UI/release acceptance.

## Current canonical Community source

The current public base package is a new source-build prerequisite with PAIR-owned MIT metadata and preserved third-party attribution. The exact current paired Provider/Models package versions and portable digests are defined by [the canonical cohort](../../../apps/pair-web/canonical-product-cohort.mjs). They are source-only artifacts; no installation, publication or distribution eligibility is asserted by those bytes. Windows authority is qualified separately by the actual native Windows 2025 NTFS workflow.
