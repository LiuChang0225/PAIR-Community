# Historical native integration and Standard owner evidence

> Historical record (alpha.1). Current ordinary development is [PAIR Web source](../../docs/pair-web/from-source.md); the active locked factory moved to [packages/agent-factory](../../packages/agent-factory). For exact historical commands below use the Git checkout corresponding to the historical release, not this candidate. Standard owner inputs remain separate, not part of ordinary Web profiles.

## Historical 0.3 factory source record

First repository integration slice for PAIRNEW: pin the original DSH 0.3.0-alpha.1 application and rebuild the exact Pi Agent Core factory on that baseline. This is not a distribution, deployment, launcher, migration, or acceptance of Pair-KB/Provider/Brand. The contents are safe to copy to an isolated integration worktree under `integration/paired-native-web-030`; it includes no active profile, workflow data, secrets, registry credentials or build output.

- DSH: `741a7ae1a55f760398cf93ae3fd9dbd97cb07e90`, 0.3.0-alpha.1. Factory: `@pair/agent-factory@0.1.0-alpha.1`; pinned Pi Agent Core and external Pi AI 1.8.0; esbuild 0.25.12; Node 24.
- Expected exact factory SHA-256: `a1beb1d89f6eac81db6d6c37dd70ff61199f9d37dfa87fea2e0908cb88237b52`. Both 890002e compound terminal-call completion/turn steering and the independently assembled cancel-drain are already represented by these source bytes.
- Dependencies: `build-deps` holds a esbuild lock generated from the exact original native donor pnpm lock, with matching registry integrity entries (including OS-specific optional binary) and the source-closure copy of the pinned Pi lock; neither is the PAIR runtime dependency lock. Pi Core 1.8.0 MIT terms are included from exact upstream `867444aa64f64a5dd69efe74a620530fa5fd37ea` / LICENSE blob `84a048b9045e3c033b64f816af23a8cfde001e06` because the official npm tarball does not include that file. Reuse pinned DSH package materialization and regenerate the host distribution/receipts separately, not the original legacy Copilot launcher.
- `composition` is the reviewed 0.3 product descriptor and observed base/feature overlay evidence. These are not a whole-product assembly recipe. Keep the established 0.3 profile and its settings contracts. Provider depends on its own transport adapter and does not change the factory; Standard KB remains a separate admitted Cordis mount. No Lite route.
- Version-controlled sources are the 12 files under `factory/src`, the exact build recipe and upstream Cordis type input, and the dependency locks. The source-input ledger makes missing, unexpected, or modified inputs fail rather than silently producing a new release. Future intentional changes require review and a changed build digest. No actual run/protocol checks are performed by the builder.

## Clean reproducibility build

Use a Node 24 executable and the locked npm artifacts. From this directory:

```sh
npm ci --prefix build-deps/esbuild --ignore-scripts --no-audit --no-fund
npm ci --prefix build-deps/pi --ignore-scripts --no-audit --no-fund
node build-factory.mjs --out /absolute/path/to/new/pair-factory-030
node --check /absolute/path/to/new/pair-factory-030/index.mjs
```

The target parent must exist; the requested output must not exist. Keep outputs outside a live build/profile. The build never launches PAIR, resolves an account, writes to a profile, or publishes. It verifies flags, source bytes before and after compile, the six actual Pi source entries and removal of the old DSH loop from the bundle, and exact final module SHA-256 before exposing the local receipt.

### Reproducible across TypeScript configuration boundaries

The reference recipe fixes class-field compilation to the reviewed settings. Older recipes allowed esbuild to discover `tsconfig.json` or `jsconfig.json` above a temporary source directory. A pre-ES2022 TypeScript target (or explicit legacy class-field mode) reproduced the exact differing #168 Windows checksum (archived development record, not distributed here), even with unchanged sources and locked tool versions. The recipe input hash changed; both expected factory outputs and the release admission checks are unchanged. See [esbuild's TypeScript configuration rules](https://esbuild.github.io/content-types/#tsconfig-json).

With both locked build dependency sets installed as above, run:

```sh
node --test factory-repro.test.mjs
```

This actually builds both source variants in an ordinary temp directory and below an unrelated legacy TypeScript config; all builds must be byte-for-byte identical to their variant's approved output. The test runs on its host platform, not a Windows emulator or a complete launch test. To reuse pre-checked build dependencies, set `PAIR_FACTORY_TEST_ESBUILD` and `PAIR_FACTORY_TEST_PI` to the two absolute directory paths.

### Use previously reviewed build caches

If registry access is unavailable, point to the **exact separately reviewed** build-only project roots (each contains its pinned `node_modules`, not the running app or a profile), without copying any dependency into this source worktree. This mode validates package versions and hashes the final bytes; it deliberately does not certify arbitrary cache provenance.

```sh
/path/to/node24 build-factory.mjs \
  --compiler-dir /absolute/path/to/reviewed/compiler-project \
  --pi-dir /absolute/path/to/reviewed/pi-project \
  --out /absolute/path/to/new/pair-factory-030
```

Read `factory-build.verified.json` in the new output after exit 0. Factory proof is not a Mac signature, Win11 test, full-product native package, or migration proof.

## Evidence import

Source-only inputs were checked against three previously reviewed transfer digests: product reference `464ac4cf9c81b0a2c60e772cb219f6eb367d8dedb426392479518780ecb4b20b`, factory sources/reference `096369dcf269b26a3a91b7ed59e540fad53c86f1ec417a29f8240fbbe1c0945e`, and compiler/types `da7e89f5231537c7ce67576ee6330db9fae81d86498ba02d1f9b48c9f2ac64f4`. DSH license obtained from the upstream pinned revision.
