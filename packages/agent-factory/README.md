# PAIR agent factory

Owns the currently supported Pi Agent Core 1.12.0 execution adapter to DSH/Cordis. The fixed base and Darwin variant independently pin compiled Pi 1.12.0 output for DSH 0.4 RC1 (Cordis 4.3.0 / Schemastery 3.21.0); stable host factory registrations do not change with directory renames. This does not implement a second execution engine yet.

With the exact Node toolchain, install the two frozen build-dependency sets:

```sh
npm ci --prefix packages/agent-factory/build-deps/esbuild --ignore-scripts --no-audit --no-fund
npm ci --prefix packages/agent-factory/build-deps/pi --ignore-scripts --no-audit --no-fund
node --test packages/agent-factory/factory-repro.test.mjs
```

Ordinary product compilation uses the standard root source launcher, staging generated build dependencies and factory output outside these tracked sources. The factory-only test proves independently reviewed module bytes, not complete platform or Creator acceptance. License and origin notices are retained in `licenses/`; older receipt identities are intentionally unchanged.


## Harness B1: internal engine-selection seam (Pi only)

The existing DSH `AgentRegistry.setFactory()` remains the sole registration. The
Factory selects a session-local immutable **in-memory** ownership descriptor
(`sessionId`, `engineId: pi`, `engineContractVersion: 1`) before acquiring a
create/resume writer; the data arm already owns a writer and keeps its existing
cleanup on admission failure. The selected descriptor delegates construction to
the existing `PairTurnAgent` and leaves the existing scope, approval, journal,
cancel/drain, and publication lifecycle in charge. No UI, provider, configuration,
plugin registration, or model routing changes are made.

This is explicitly a Pi-only V4 runtime, not a session-format migration. The
descriptor is not persisted or proof of the historical creating engine. The
internal guard refuses all proposed persisted-engine-binding admissions, even
Pi, until a real storage format and old-reader pre-write/refuse/repair proof
exists. No new persistent field, sidecar database, new global factory, engine
switching, or second-engine execution is included. A later engine requires
independent allowed-environment SDK and tool/authorization/session evidence.

The pinned DSH `session-data-persisted` openWrite path can repair interrupted
history while opening a writer. A subsequent compatibility design must therefore
prove binding/format admission happens before any writable open or repair, even
when using an older reader. B1 retains the historical unbound V4 Pi-only behavior
unchanged; it does not infer provenance from the model/preset, nor declare old
V4 history migrated. Use only isolated synthetic profiles for compatibility
experiments.

B1 verification entry points (same pinned Node/Pi/DSH inputs):

- `factory-native-pi-contract.test.mjs`: selection/immutable session identity,
  rejection of persisted-binding admission in the Pi-only registry, and real Pi
  local synthetic tool/cancellation tests.
- `factory-host-rc1.test.mjs` (set `PAIR_FACTORY_TEST_UPSTREAM` to an already
  compiled exact RC1 host fixture): original 14 request-finish tests plus
  `factory-b1-lifecycle.fixture.ts`'s three actual host tests for create,
  close/reopen, synthetic unbound V4 input, cancellation before writer open,
  and data-owned writer cleanup. Both base and Darwin factory variants are
  checked. JSONL's existing encoding defaults omitted top-level delegation
  depth to zero; the fixture expects this upstream normalization, not a new
  engine field.
- `factory-repro.test.mjs`: both variants reproduce the pinned candidate
  bundle digests with the existing build closure checks.

These tests use fixture data, not the user's profile, an actual cloud model,
or a new-engine persistence format. Building both variants on macOS does not
establish native Windows acceptance.
