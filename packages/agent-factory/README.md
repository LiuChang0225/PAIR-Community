# PAIR agent factory

Owns the currently supported Pi Agent Core 1.12.0 execution adapter to DSH/Cordis. The fixed base and Darwin variant independently pin compiled Pi 1.12.0 output for DSH 0.4 RC1 (Cordis 4.3.0 / Schemastery 3.21.0); stable host factory registrations do not change with directory renames. This does not implement a second execution engine yet.

With the exact Node toolchain, install the two frozen build-dependency sets:

```sh
npm ci --prefix packages/agent-factory/build-deps/esbuild --ignore-scripts --no-audit --no-fund
npm ci --prefix packages/agent-factory/build-deps/pi --ignore-scripts --no-audit --no-fund
node --test packages/agent-factory/factory-repro.test.mjs
```

Ordinary product compilation uses the standard root source launcher, staging generated build dependencies and factory output outside these tracked sources. The factory-only test proves independently reviewed module bytes, not complete platform or Creator acceptance. License and origin notices are retained in `licenses/`; older receipt identities are intentionally unchanged.
