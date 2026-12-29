# PAIR 0.3 Mac native Web product composition

One target on PAIRNEW integration/pair-native-030, from exact df0e1a95a53a. The old signed Copilot shell is not an input. This assembles a new Mac candidate from the independently attested 21d1272b DSH/Pi Core/PAIR Brand carrier. Retains PAIR Brand/model logos, Engineering Skills, Meeting Notes, and existing native Pi AI transport. Replaces native 0692 model settings and two Provider account modules. Adds the one approved connection-check module (Go Test + Save) at its originally absent slot. The approved 77,003-path baseline becomes exactly 77,004 paths: three exact 0644 replacements and one exact new 0644 regular file. React SDK is not copied into this host. Standard is explicitly pending; no KB activation, fallback, external URL or personal profile is bundled.

From integration/paired-native-web-030 on **Mac** (canonical physical paths, new sibling output on the same SSD as approved brand candidate), run:

    python3 composition/mac/compose-web.py \
      --baseline /physical/brand-carrier/product \
      --go-archive /physical/reviewed/pair-settings-go-test-0692-native-and-react.tgz \
      --save-archive /physical/reviewed/pair-settings-0692-save-mirror-native.tgz \
      --node /physical/pinned/node24 \
      --verifier /physical/pinned/verify-owned-runtime.mjs \
      --active-pointer /physical/current-selection-link \
      --output /physical/fresh-staging-parent/pair-product-030

The brand carrier must have both sealed profile **sidecars** plus original outside Brand receipts. The live pointer is observed only, never written. This command performs no launch, live mode, real model call, signed installer, external publication, or user migration. A completed candidate has outside inventory.json, manifest.json, closure.json and verified.json. Await isolated startup/UI acceptance before deployment and signature admission before product installation. Use the existing verified owner QA harness with a separate empty profile and only loopback. The donor preview policy is not signed owner configuration.

Input-only offline proof without reading any product or invoking Node:

    python3 composition/mac/compose-web.py --check-inputs \
      --go-archive /physical/reviewed/pair-settings-go-test-0692-native-and-react.tgz \
      --save-archive /physical/reviewed/pair-settings-0692-save-mirror-native.tgz

Review any change to the tracked byte-pinned composition lock first; an arbitrary donor, overlay, or build is not a compatible substitute. Windows uses its own target materialization; never copy this Mac-native product tree into the Windows lane.

## Stage the dormant Standard addon (next Mac layer)

Start with the exact previous native candidate container (manifest
`a37d8dd3…`, tree `eff548d7…`) and the verified
`build-standard-owner-host.py` output (inventory `e62f0a4b…`). This does **not**
rebuild either, copy the Standard engine bundle, sign/stage into an app, launch a
server, or touch any existing library. It creates one new preassembly carrier.

```sh
w=integration/paired-native-web-030/composition/mac
python3 -I -B "$w/stage-dormant-standard-carrier.py" \
  --web-carrier /physical/approved-web-container \
  --owner-host /physical/approved-owner-container \
  --node /physical/pinned/node24 \
  --verifier /physical/pinned/verify-owned-runtime.mjs \
  --active-pointer /physical/current-selection-link \
  --out /physical/fresh-staging-parent/with-dormant-standard
```

The Web runtime, base/SDK and ordinary patch lists stay the same. The only Web
delta is the physical `@pair/kb-standard` addon (six reviewed leaves), one
relative root link, one `package-inventory.json` row, one exact install-root
`package.json` dependency declaration, and the
`product/pair-overlays/30-knowledge.patch.yml` file. No package reinstallation or
additional Cordis/WebServer copy is needed. The native DSH resolver only
walks declared install-anchor dependencies; a bare Node link is insufficient.
The package in the resolution table is not a configured/loaded plugin. The checked owner payload is the
`native-standard-owner-host` sibling, with its own independent inventory. The
two original development sidecars stay outside the product for lineage only.
Any future installer needs its own fresh full inventory and genuine outer
review; do not use the preview-policy sidecar as signed owner configuration.

Normal Web launch picks **only** 10 Engineering and 20 Meeting from
`effectiveFeatureOverlayFiles`; never glob all patches. The existing trusted
native owner adds 30 only after independently authenticated admission. As a
separate proof, verify the native loader on an empty temporary profile (no
owner, credentials, cloud calls or real KB). It runs the normal no-KB case and
the explicit installed-row-but-unadmitted case, expecting no KB HTTP routes in
both.

```sh
"$PINNED_NODE24" "$w/check-standard-owner-carrier.mjs" --native-loader-check \
  /physical/fresh-staging-parent/with-dormant-standard/product
```


### Check the reserved KB package before starting an owned profile

The production owner entry now resolves the reserved `@pair/kb-standard` row
from the prepared profile's actual Cordis root with the installed DSH resolver.
Only that name is reserved; a normal unrelated local plugin is unaffected.
The guard runs after the independently authenticated outer review and profile
preparation, before either native boot or the Standard owner is started. If a
profile or bundle shadows the slot, the caller gets
`KNOWLEDGE_STANDARD_091_NATIVE_PACKAGE_SHADOWED`; it can fix that profile's
conflict rather than silently boot a different module. The original one-use
same-module launch binding and ordered teardown still apply. The preflight
does not evaluate any provider/plugin or start any services.

From the source checkout with the locked host dependencies available (including
its already approved Zod runtime), test the production preflight against the
exact dormant `product` directory (no engine or reviewer is needed):

```sh
PAIRKB_TEST_STAGED_NATIVE_ROOT="$DORMANT_PRODUCT" "$PINNED_NODE24" \
  --experimental-transform-types --test tests/standard-091-native-binding.check.mjs
```

This source change belongs in the next owner payload rebuild and new inventory.
It gives no release credit to an old compiled owner, and cannot provide the
external certificate/release review, launch an app, or enable existing the reference knowledge library.

## Assemble the complete unsigned native Mac Resources input

Use the checked, unchanged dormant Web carrier, the owner rebuilt from
`84d3cecc` (inventory `359feb13…`, verification `3f32c62c…`), and the exact
Standard preseal plus its receipt. The older sibling owner staged alongside
that Web carrier is not copied. No Copilot/Smoke wrapper or preview policy
is copied.

```sh
w=integration/paired-native-web-030/composition/mac
python3 -I -B "$w/assemble-native-mac-input.py" \
  --dormant-web "$DORMANT_STAGE" --rebuilt-owner "$REBUILT_OWNER_STAGE" \
  --standard-preseal "$PRESEAL_PAIRNEW" --preseal-receipt "$PRESEAL_RECEIPT" \
  --node "$PINNED_NODE24" --active-pointer "$CURRENT_LINK" --out "$UNSIGNED_STAGE"
```

Use the same Mac SSD and a new output path. The copyable group is
`$UNSIGNED_STAGE/Resources/PAIRNEW`. The outside inventory covers Web, Standard,
the compiled owner, Node and the supervisor. This verifies the existing inner
engine signature, not an outer app signature. Before distribution, assemble
the genuine launcher separately; preserve pinned inner bytes, renew the full
app inventory, sign/verify the exterior and obtain an independent review.

Minimal ordinary Web supervisor on a new, isolated local profile (no auto-open):

```sh
qa="$(mktemp -d)"
mkdir "$qa/home"
env -i HOME="$qa/home" DSH_HOME="$qa/state" PATH=/usr/bin:/bin \
  "$UNSIGNED_STAGE/Resources/PAIRNEW/launch-native-web.sh"
```

It execs the original CLI with the product, Engineering and Meeting patches
only. Standard stays dormant. The future reviewed outer supervisor calls
`startReviewedStandard091NativeProfile` (or the explicit fresh-store variant)
only with the independently authenticated outside review, then awaits its
owned `close()` before exit. No receipt, flag or environment field grants that
authority. Real the reference knowledge library enrollment and cutover are not part of these commands.

## Use the Standard owner in a separate application

[The typed consumer example](../../standard-091-standalone-consumer.example.ts)
uses the existing owner in process without DSH/Cordis. It is source to reuse,
not a new npm export or launcher. The current private owner bundle exports only
the PAIR native profile entry and is not a standalone distributable.

- The app supplies the immutable physical `<app>.app/Contents/Resources/PAIRNEW`
  directory, a lifetime signal for its supervisor, and an authenticated
  **outside** review: descriptor and engine SHA-256, Standard engine source
  revision and the exact outer app CDHash. A staged receipt, candidate's own
  hashes, CLI argument, environment value or HTTP input is not that review.
  Admission must happen before the app opens or creates the selected store.
- On deliberate first run, the app creates and selects an empty private
  directory outside the bundle. After a successful init, atomically persist
  the returned `{directory, storeId}` in app-owned private state and await
  `close()` on shutdown. On later startup explicitly pass that exact saved
  pair; do not discover stores, scrape IDs from a workspace or copy runtime
  credentials. The ID is an opaque selector, not a signing or login token.
  Retain evidence on failed persistence, dirty shutdown or an identity
  mismatch; there is no automatic init, migration, recovery or reset fallback.
- The current capability is an **empty, model-free** enrolled store. A genuine
  start still checks that both models and the library catalog are empty.
  This does not enable existing libraries, document writes or arbitrary HTTP
  forwarding. Store adoption and real the reference knowledge library are not part of this interface.

For a separate Pair-KB checkout, the source closure is
`standard-091-production{,-boot}.ts`, `standard-091-fresh-owner.ts`,
`standard-091-owned-http.ts`, `standard-owned-socket.ts`,
`pairkb-owned-reader.ts`, `pairkb-reader-bundle.ts`,
`pairkb-azure-snapshot.ts`, and `owner-lease{.mjs,-kernel.mjs,.d.mts}`
under `src/host`. Keep the matching native lease add-on from
`scripts/macos/owner-lease-kernel.c`, Node 24.22.3, Zod 4.3.6 and the
reviewed engine/Reader/Graph/workbench resource layout. The PAIR-only
`standard-091-production-native-profile.ts`, ordered Cordis shutdown,
`packages/pair-kb-standard` and its sidebar/30 overlay stay in PAIR.
The independent app needs its own reviewed outer package and absolute
resources; reusing the code or inner bytes grants no release admission.

Check just the example and the owner modules it imports with the locked
development dependencies. This emits nothing and starts no services:

```sh
node node_modules/typescript/bin/tsc --ignoreConfig --noEmit --strict \
  --target ES2023 --module NodeNext --allowImportingTsExtensions \
  --noUncheckedIndexedAccess --exactOptionalPropertyTypes --skipLibCheck \
  --types node integration/paired-native-web-030/standard-091-standalone-consumer.example.ts
```
