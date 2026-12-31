# Native Models editor (A2c source candidate)

This is the maintained **native Cordis Models UI**, not a second Settings
page or second Provider implementation. It has the same V4 editor, existing
native child slots, settings/credential operations, limited Host Config and
onboarding roles as the reviewed alpha.17 composition; its actual native
module identity is now `@pair/llm-provider-models-ui`. The sole original
`ui-settings-models` Loader row will select it after an explicitly qualified
release migration. Current launchers do not mount it.

- `src/` and `locale/` are maintained source or byte-identical upstream
  derivatives recorded in [SOURCE-ROSTER.json](SOURCE-ROSTER.json). The two
  actual Azure/account protocol wire files, corresponding declaration and
  Azure setup UI are materialized directly from their existing authoritative
  Provider source, not independently edited in this package. No new renderer,
  auth route, credential persistence or inference client.
- `source-contract.mjs` validates the complete source inventory, origins,
  current canonical pair, exact prospective row source and pure fail-closed
  pair policy. It is neither an installer nor runtime authorization.
- `build-native.mjs` creates the actual standard Cordis archive with the
  original pinned DSH native client preset against a **prepared reviewed
  source SDK**. It uses no old composed client binaries or source composer,
  creates no installation package aliases, makes no global dependency changes
  and does not rebuild the host. It typechecks and compiles the package in a
  new external directory, records the native member roster and protects
  original source attribution. It does not install or publish it.
- Both native packages form one exact version cohort with the same wire
  digests, current canonical alpha.17. Do not independently replace one
  package in an existing release, use from bare stock DSH as a replacement,
  or install into a sealed RC2/RC3 product until the coordinated host
  migration and platform release gates are qualified.

Run with approved Node 24.22.3 and the exact independently prepared DSH
0.4.0-rc.1 SDK (see source roster pins). The candidate was built and exercised
on native Mac arm64; Windows has **not** been qualified.

```sh
node --test plugins/llm-provider/models-ui-native/source-contract.test.mjs
node plugins/llm-provider/models-ui-native/build-native.mjs \
  /path/to/verified-prepared-source-sdk \
  /path/to/A2c-models-build-fresh-directory
```

Build evidence and coordinated production migration boundaries:
[qualification/harness-v03/models-source-owner-a2c.md](../../../qualification/harness-v03/models-source-owner-a2c.md).
Original DSH MIT terms and original dependency attribution are retained.
