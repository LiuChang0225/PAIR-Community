# RC3 standard plugin ownership: source migration contract
**Status: draft integration gate, not included in the production boot path.** Base `ee03720662fccb43b1e085a0b59c1bd86e52aae2` (PAIR RC2 `a828d361` plus standard-source merge parents). Independent development worktree only; no change to an installed runtime, no publication or cloud requests.

## One owner, one handoff
Native DSH `packages/boot/app-boot/src/profile.ts` builds an installation-first resolution table. Installing a same-named bundle in a profile while its old installation-level package survives does not establish that the new package executes. The migration must retire installation ownership in the **same qualified host release** that seeds native profile bundles; it must not overlay the current sealed RC2.

| Product responsibility | RC3 target |
|---|---|
| Canonical model settings/runtime | `@pair/llm-provider-canonical`, distinct from old private SDK/add-on; original `llm-pi-ai` routing ID and credentials remain canonical. Provider team owns this specifier/receipt. |
| Shared document toolbox | `@pair/document-processing`; one admitted product Python, no second private interpreter; use document tool service, not mandatory parser. |
| Knowledge | `@pair/kb-lite`; KC 1.4.7 original source; stable existing row/data identity. |
| Meeting | `@pair/meeting-notes`; same meeting data root and consent boundary. |
| Engineering skills/connector catalog | `@pair/skill-center`; same selected skills state, package-owned catalog/assets, no automatic connection grants. |
| Brand, read-only workflow history, native engine, service/lifecycle/permissions | Host owned; not migrated in this slice. |

The five archives are independently versioned. First run starts with a verified embedded archive catalog (new host release only). Subsequent explicit native plugin installation/update must be possible without replacing host bytes. Automatic prompts and trusted update-index distribution have separate design and qualification; local tgz does not itself advertise upgrades.

## Source and contract in this patch

- `apps/pair-web/standard-profile-seeds.mjs`: verifies a *complete platform-qualified* seed catalog and five local archive paths against the already verified outer runtime inventory, including SHA-256 and size. Seed catalog itself is sealed. No download or extraction, no native manager invocation embedded. The trusted host adapter must revalidate the exact inputs at the installation boundary, provide a prepared **offline** transitive dependency store, and use the qualified Node/pnpm.
- Initializes only after the native profile exists, holds stopped-profile lifecycle exclusion. Plans one-time installation of absent package names, preserves exact existing specs (including already-installed alternative versions), prior bundle order/activation and user patch bytes. Profile package.json and pnpm-lock.yaml are written only by the native manager. No automatic override of an existing selected/disabled dependency; a selected bundle missing its dependency is explicit repair. Marker is written exclusively before mutation; failures block launch/retry. A successful marker survives future catalog changes so voluntary uninstall is not undone. This is **not** an all-or-nothing rollback; actual repair/upgrades must qualify the native operations separately.
- `apps/pair-web/standard-profile-authority.mjs`: necessary evidence of actual runtime selection: same active profile, absent installation-owner entry, actual native localPackageNames, expected version, actual packageOf lookup, started bundle, any explicit row-binding consistency, selected physical package root inside active profile's node_modules and executed module's own URL. Selected bundle roots are deliberately omitted from the resolver dependency entry table, and a self-inserting package need not have a bundlePlugins dependency binding. A logical native pnpm link within that private store is allowed; external linked package and installation-loop shadowing are refused. Canonical Provider base row has a distinct adapter contract (no-op bundle does not insert that row; its resolved original row/owner must be checked separately). **Ownership is not code-integrity or storage authorization.** A caller-provided URL, version string, environment variable, or profile metadata cannot grant the Windows capability. Actual live verified host, signed/approved exact package contents, private ACL/storage and native policy gates still required.
- Pure `withoutRetiredFeatureDependencies` prepares proposed source product dependency removal and `retiredFeatureOwnership` enumerates old aliases/layers. Deliberately not yet invoked; a lone dependency deletion would break the present product.
- 16 deterministic Node tests exercise the interface with synthetic temp profiles and synthetic archive bytes. Separate real native manager/resolver smoke (see receipts below) qualifies these five exact archives on a disposable stock Mac DSH profile only. The DSH 0.4.0-rc.1 compiled source donor's `plugin-manager/src/operations.ts:96–126` directly confirms its reconciler skips already-present dependencies in its addition loop, preserving pre-existing disabled state, and preserves unowned template layer order/duplicates. It iterates native resulting dependency object order; the actual all-five test confirmed pnpm alphabetizes the new bundle keys, placing toolbox before KB. Complete cross-platform closure and integrated native product activation remain gates.

## Exact coordinated source changes before enablement

1. **Package creation + in-product inventory.** Stage pinned verified local release archives under `pair-standard-seeds/` only, not two live copies. Include enough offline dependency closure (not bare tgz spec that resolves from network). Build catalog enumerating package names/versions/platform/size/SHA. Include catalog and archives in the actual outer manifest and signed release verification. Existing standard package evidence is Darwin only: feature .2/.3 and toolbox .1.1 / KB .1.0-rc.1. Stable KB and toolbox IDs need a new reviewed package revision: current standard bundles insert `@pair/kb-lite:library`, `@pair/document-processing:toolbox`; existing PAIR IDs are `pair-kb-lite`, `pair-document-processing`. Do not edit prior published archive bytes or rewrite users' persistent patches. Keep data roots and existing explicit user selection. Complete standard bundle verification using the **same newly built bytes** in stock DSH on each claimed platform and PAIR.
2. **Retire fixed installation owners:** `apps/pair-web/profiles/product-package.json` remove skill-center/meeting-notes dependencies only; Provider canonical separately changes base module specifier without route/credentials changes. `apps/pair-web/build-plugins.mjs` remove the corresponding installation-level exposure to both root and CLI node_modules; no leftover manifest transitive declaration or untracked symlink/junction can reintroduce them. Keep source build for independent packages.
3. **Retire fixed composition:** `apps/pair-web/composition.mjs`: nativeLayers, wireNative, verifyReady, exact aliases and fingerprints; retire `10-engineering.patch.yml`, `20-meeting.patch.yml` from active layers. `apps/pair-web/kb-lite-native-runtime.mjs` must no longer rewrite/restore the old baked skill-center Host. `scripts/pair-web.mjs` and `scripts/pair-web-host.mjs` gate on actual selected native bundles, not hard-coded old directories. Remove `PAIR_RND_CONTENT_ROOT` as requirement and remove old duplicate brand connector assets after the package-owned routes proven.
4. **Runtime overlays:** `scripts/pair-runtime-prototype.mjs` stop injecting product-owned toolbox/KB `35-document-processing.patch.yml`, `40-kb-lite.patch.yml`; retire corresponding legacy baked package paths while retaining the actual verified product Python runtime and its manifest, full checks of Node/pnpm/native components/ACL. Keep host-managed agent factory and offline policy. Package-specific qualified loader proves each feature active exactly once through native selection, not simply app boot.
5. **First-run/update host:** after verification while host is stopped, initialize official DSH profile via its supported API; capture existing dependency/bundle/patch inventory. Native operation uses exact owned package manager (pinned Node, pnpm 11.28.5, local verified archives, offline, no scripts). Require actual resolver results, exact source IDs and one-time marker; if native package manager changes existing layer order/selection, appends unexpected layers, or activates the new KB before the new toolbox, stop instead of silently rewriting state. Native updater must allow deliberate version upgrades and teardown before restart without reseeding. Requalification requires preserving version-specific ABI and user data; don't treat stale marker as license to run an unverified installed package.
6. **Release/prune/receipts:** coordinate `scripts/pair-native-candidate-receipt.mjs`, `scripts/pair-win-ci.mjs`, `scripts/pair-release-manifest.mjs`, `apps/pair-web/repository-layout.test.mjs`, `launcher.test.mjs` and installer/update generation with new archive roster; never just weaken former required-package test. Exact manifest, signed approved Node, product archive verification, uninstall/reinstall, same data paths, quick start, verified update recovery remain active gates.

## P0 Windows blockers (not resolved by this patch)

1. **Native toolbox:** `plugins/document-processing/host/native-plugin.mjs` standard branch admits only darwin arm64. `host/standard-runtime.mjs` uses Mac host manifests and thin venv. Windows sealed product runtime already has one approved Python3.14.11, pypdf 7.2/PyYAML, exact reviewed runtime manifest pin `777531cfc75b448d33e5fde20b4dcbb4516b6c6a47ece539ae91517fed109595`. Standard Windows activation needs a genuine windows-specific verified runtime adapter consuming live trusted launcher admission and existing runtime resolver; no PATH retry, no second interpreter, no env-only fallback. Source branch Darwin restrictions remain effective; not broadened merely by changing a capability label.
2. **Native KB/storage:** `plugins/kb-lite/host/native-qualification.mjs` Windows admission currently requires the executing file and native KC source to live inside the old verified runtime's `upstream/.pair-plugins/kb-lite/`, with IPC child and real CLI argv, exact launcher identity and profile root. A profile-owned native package is elsewhere by construction. Need a reviewed native path binding from actual profileContext.installAnchor + supervisor's live `currentVerifiedWindowsNativeProduct` object + package-specific qualified inventory + native selection proof, maintaining private data ACL, owner/tool scope, leases and source verification. Do not accept user-controlled paths or send proof via frontend; do not weaken current guard. Stock DSH may lack PAIR's required runtime admission; for that platform report a clear capability-unavailable until a supported equivalent exists.
3. **KC source materialization:** standard package currently uses Mac verified projection of 165 KC source members out of pnpm linked store. Windows needs equivalent accepted native source preparation plus independent owner/reparse/hardlink policy qualification; personal KB raw storage remains separate and guarded. New package roster and Windows profile-owned source must not be mistaken for old baked path.
4. **Offline setup/update:** actual native Windows profile lifecycle, offline store creation/admission, distinct package module URLs, stable IDs, existing credentials/user YAML, cold restart/uninstall persistence, failure/cancel recovery, no duplicate registrations, local corporate Windows launch/MOTW/ACL gates. None are received as passing from synthetic Mac unit tests.

## Ordered acceptance

- Current isolated contract tests (synthetic; no product launch).
- Exact five new archives and closure, independent reviews; stock DSH on supported Mac and Windows (report unsupported capabilities honestly); qualified PAIR candidate Mac/Windows.
- Fresh profile first native package seed, same selected-owner facts for all five; real browser and actual native APIs. Test legacy migrated fixture with previous chosen/disabled bundles, user patches, original meeting/skills/KB data, Provider credentials references retained, no reinitializing consent.
- Real offline native update of one plugin while others and host hash remain unchanged; deliberate uninstall then cold restart if optional; clear behavior when required canonical Provider is disabled/removed. No auto-repair that overrides user choice. Check actual native manager preserving unrelated profile selections and handling partial interrupted package operation.
- Windows exact archive native runtime/test receipt (one document interpreter and tools, KB first-run/citation/import/Wiki/graph, meeting/catalog, real model settings without paid inference, workspace/default OneDrive regression, installer progress, quick cold boot). Corporate device is separate from CI. Release only candidate that passes the declared gate with exact same archive hashes, no security/policy weakening.

Previous Mac feature and KC receipts remain useful evidence for individual source candidates, **not full RC3 product integration or Windows acceptance**.

## Additional evidence, 2026-12-29

- [Community release gates](release-engineering.md): official stock DSH 0.4 RC1 native package manager, pinned Node 24.22.3 and pnpm 11.28.5, local archives with exact recorded SHA-256, offline and ignore build scripts. Fresh profile seeded 5 once; previously disabled meeting profile seeded 4 and retained disabled same version. Actual runtime interception selected all installed packages physically inside the profile, new toolbox preceding KB, original native template list and patch retained, explicit canonical remove did not get reseeded. The canonical package is intentionally a no-op bundle for stock DSH: this observes install/selection, not the actual PAIR base llm-pi-ai activation. Package KB rc.2 includes only the fail-closed Windows config-reading order repair and version bump, not a qualified Windows route. This is not full product or UI functional acceptance. Repro script distribution/cordis/standard-seed-native-smoke.mjs takes reviewed stock donor, receipt path, and 5 archive/SHA pairs; use pinned Node and disposable profile/store.
- [Community release gates](release-engineering.md): old f070eed9dc42081f9ad5c7f30ebc56a0287ceac2 source (official RC1 tag) created one synthetic workspace-scoped KC canonical vault/document with actual historical registry and KC source. Current unified registry showed no unauthorized global visibility, refused wrong workspace and stale approval digest, adopted same ID after explicit exact approval, preserved same commit SHA, same document versions and all 29 vault files byte-identically; cold reopen retained adoption. Repro distribution/cordis/kb-rc1-adoption-smoke.mjs takes qualified baseline Python and receipt output; set PYTHONDONTWRITEBYTECODE=1. This qualifies historical persistent storage semantics only. It does not claim actual company Windows, whole legacy installation migration/UI, or toolbox 7.2 runtime admission. In UI, present explicit historical workspace-library adoption rather than silently creating empty replacements.

## RC3 Windows archive membership and stable archive cache candidate

Source-only host preboot contract now verifies bounded tar/USTAR + exact PAX
path members, checks sealed member roster identity, exact archived SHA/size,
rejects traversal/case collisions/Windows reserved names/unsupported types,
and rechecks actual selected physical package tree. Daily full verification
of privileged toolbox/KB is mandatory; nonprivileged package root-only scope
does not claim complete bundled dependency integrity. Full qualification is
required at first seed/update/repair. Managed native pnpm command shims are
separate from archive bytes: only reviewed canonical/skill bin paths, exact
Mac targets or exact native Windows reference output; no arbitrary generated
execution, no shim executed in the verifier. A Windows reference requires actual
owned pnpm's separate disposable profile, exact persistent archive bytes,
same offline/ignore-scripts policy, verified physical/DACL observations, and
literal verified profile path normalization (no general script rewriting).
Unfamiliar paths/variants or mismatches fail-closed. If native cleanup cannot
prove the disposable root/tree it leaves it private instead of deleting
unknown content.

Persistent native file: dependency paths point to exact content-addressed
copies under the private PAIR profile, not replaceable versioned runtime.
Partial native operation records applying/blocked marker and a private
package.json/lock snapshot for explicit repair; never backs up user YAML
contents, auto-restores or automatically reseeds.

The actual Mac [Community release gates](release-engineering.md)
records all five prior exact development archives, 24,164 ordinary program
members verified in each native scenario, four exact known pnpm Mac symlink
targets, one stable private archive seed, exact metadata backup, previous
disabled meeting preserved, explicit canonical removal not reseeded. This
qualifies package integrity/selection only with those exact earlier archives,
not current Windows executable or RC3 activation.

Native Windows independent CI fixture: run distribution/cordis/windows-standard-observer-smoke.mjs
using exact candidate Node24.22.3 after verifying candidate runtime archive;
pass verified extracted runtime root and receipt output. No application launch
or authorization override; verifies actual retained-handle reparse/owner/DACL
contract on synthetic local paths, public program hardlink allowance vs
private archive single-link refusal, tampering, junction and out-of-scope
negative cases. This fixture is unrun on Windows; Mac syntax and unit tests
do not amount to Windows acceptance.
