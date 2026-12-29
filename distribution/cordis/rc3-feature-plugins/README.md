# RC3 meeting and skill independent source packages

The stage uses the actual pinned DSH RC1 SDK and newly compiled feature outputs,
not a sealed installation or old .pair.2/.pair.3 archive. This source-only lane
retains the original plugin IDs, ABI, payload, labels, data directories, owner
checks and license notices. The new package version is `0.4.0-rc.1-pair.4`.
The same recipe is eligible for native Windows and Mac source builds, but each
platform has its own source/pack receipt; successful packing is not activation.

With the RC3 source preparation completed up to `status: staged-components`:

```text
node distribution/cordis/rc3-feature-plugins/build-rc3.mjs --upstream <work>/upstream --native-build <work>/feature-native-build --out-dir <work>/feature-cordis
```

Use the pinned Node 24.22.3 development runtime (with npm). The exact fresh
native `buildPlugins({only:['meeting-notes','skill-center'], expose:false})`
outputs must have their host/client SHA-256 recorded in `featureNativeBuild` of
`<work>/pair-source-build.json`. The builder checks the stage marker's source
commit, platform, architecture, original frozen SDK/lock, source bytes against
reviewed Git trees and compiled output hashes. It creates a fresh, separate
staging directory, packs the exact offline dependency closure without lifecycle
scripts and verifies packed payload/notice inventory. The prior builders are
unchanged. The generated files are:

- `feature-cordis/pair-meeting-notes-0.4.0-rc.1-pair.4.tgz`
- `feature-cordis/pair-skill-center-0.4.0-rc.1-pair.4.tgz`
- `feature-cordis/feature-plugin-receipt.json`

The receipt records source commit/tree, host ABI, original DSH provenance,
actual compiler-output bytes, archive SHA-256/size/integrity, dependency and
notice counts. The `staging/` subdirectory is retained for review, not shipped.
Do not replace an existing version/archive or touch a live user profile. These
archives require normal native Cordis installation and runtime activation,
feature and lifecycle verification in the target host before release.
