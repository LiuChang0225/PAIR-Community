# Pair-KB Windows: one explicit enable and private owned worker

Additive source in PAIR `integration/current-pair`, base
`5f16ef15648b95bdff329b2a1d6b1b234cabcd7f`. It does not change the existing
Manager, launch configuration, load order, ordinary PAIR installation,
product archives, or Darwin verification. No production entry calls the new
private primitives, and they expose no new public command, port, or grant.

## Exact Manager and authority seam

1. An already trusted PAIR host authenticates the outside approval/catalog
   before considering an action and owns the original current Manager generation.
   Capture the actual authenticated enable action in that host; keep one
   private staged action alongside the exact Manager mutation. Neither an
   enabled flag in the profile nor a Manager event carries this authority.
2. Only an installed, disabled `@pair/kb-standard@0.1.0` **profile** row may
   stage. Call the original [PluginManager.setBundleEnabled at DSH 741a7ae](https://github.com/deepseek-ai/deepseek-harness/blob/741a7ae1a55f760398cf93ae3fd9dbd97cb07e90/packages/boot/plugin-manager/src/index.ts#L1028-L1040)
   with this exact bundle and true. Never infer enable from install:
   [installBundle defaults to enabled unless explicitly false](https://github.com/deepseek-ai/deepseek-harness/blob/741a7ae1a55f760398cf93ae3fd9dbd97cb07e90/packages/boot/plugin-manager/src/index.ts#L1177-L1189).
   Installation stays explicit `enabled:false`; the inspector does not install
   or select anything.
3. Consume the result of that precise mutation once and only that result.
   Require `stage=enable`, exact target, `changed=true`, `enabled=true`,
   `application=applied`, no error/restart reason, and the fresh matching
   row in the same native Manager generation. Reload and re-prove the
   exact current object through `inspectStandard091ManagedProfile`; require
   identical directory, name/version and reviewed manifest digest. Never
   retry from a stale token, automatic start, file edit or cloned proof.
   If the original Manager reports restart-required, this action does not
   authorize activation on restart. Denial, disposal and cancellation consume
   or withdraw the stage. No synthetic fallback for restart-only profiles.
4. `inspectApplied` calls the existing actual `Inspect` under that lifetime
   against the external review snapshot; there is no injected test verifier.
   Even success yields only inspection facts. That value is not an
   owner/library capability and cannot be turned into one by a plugin or a
   profile setting. Nothing automatically starts a worker from it.

The approved host's authenticated action bridge is **not present** in the
current runner. In particular, normal DSH remote method outcomes or saved
profile state cannot be reinterpreted as a native trusted grant. A later
integration must wire the consumer from the trusted host connection, not add
a generic JS-to-OS start endpoint or repackage this gate as a token service.

## Private Windows process control

- Hold an ordinary fixed-drive physical executable and its canonical
  ancestors non-writable/non-deletable by concurrent sharing, verify exact
  full-file SHA/size on the held handle, and launch that absolute path only.
  Passing byte inspection never establishes that the executable is an
  independently approved owner worker. No inherited PATH/keys, shell,
  account, service registration, or background persistence.
- [Windows process attributes](https://learn.microsoft.com/windows/win32/api/processthreadsapi/nf-processthreadsapi-updateprocthreadattribute)
  assign the new suspended process to the private unnamed `KILL_ON_JOB_CLOSE`
  Job at creation and explicitly limit inherited handles. Verify the actual
  process handle's ID, Job membership and exact system-reported image path
  before resuming; no PID rediscovery, path override or job-breakaway retry.
  An incompatible enterprise Job or refused create fails closed.
- Two anonymous pipes carry only readiness and stop for this process. The
  ready pipe is inherited only at the above creation; the bounded frame is
  eight bytes (`PKB1` + uint32 little-endian PID) from that worker. PID is
  checked against the process already held, not authority to choose another
  process. The worker must clear inheritance on these three standard handles
  before it creates any descendants. No global name, advertised port, env
  credentials, file-based grant, listener, or ability to send arbitrary job
  commands. The launcher must continue to use explicit inheritance lists for
  any other concurrent child creation.
- Normal stop closes the private control writer (EOF means stop). The worker
  closes its own services then exits. Use
  [Job Object accounting](https://learn.microsoft.com/en-us/windows/win32/api/jobapi2/nf-jobapi2-queryinformationjobobject)
  to require zero active job processes plus a signaled root handle; not
  merely root exit. A two-second grace is followed, if necessary, by
  termination of **only the owned Job** and a second two-second reap.
  Forced stop, failed/unknown reap or nonzero worker exit are reported
  non-success. Close the only job handle as last containment. Repeated close
  returns the same result; the in-process lifetime or the worker's unexpected
  exit also closes the owned Job. The worker watch uses a separate
  synchronization-only process handle. This is process lifetime containment,
  not a sandbox against equally privileged code on the host.

The real WeKnora engine is **not** this control worker: it has no implemented
`PKB1`/EOF contract. The sole exercising caller is the test-only Go fixture.
The later native host must use an authenticated, independently approved worker
PE with a private control role (bind its signed post-sign bytes and
publisher), not pass the ordinary Web launcher, a Python script, or the
unmodified engine to this role. Protect/revalidate the full reviewed payload
and live selected code scope until admission and process start. Implement the
owner-only store lease, scope-limited Standard engine/Reader/graph lifecycle
and trusted Cordis consumption separately. Do not infer that from held worker
bytes, this pipe, or an inspected catalog; no real library is opened here.

## Targeted verification

In this directory, with locked Go 1.26 and standard environment policy:

```sh
GO111MODULE=off CGO_ENABLED=0 go test -count=1 -run '^(TestManager|TestOwner)' .
GO111MODULE=off CGO_ENABLED=0 GOOS=windows GOARCH=amd64 go vet .
GO111MODULE=off CGO_ENABLED=0 GOOS=windows GOARCH=amd64 go test -c -o lifecycle-win64.test.exe .
```

The first invocation covers portable Manager edge/refusal/one-shot and stop
policy; on Linux the Win-specific tests are not compiled into that invocation.
The native Win64 tests are cross-compiled, not executed here. On a separately
approved isolated Win11 x64 machine where normal policy permits this **test
image only**, run `lifecycle-win64.test.exe -test.v -test.run=^TestOwnerNativeFixture -test.timeout=45s`.
It should validate exact image/worker-ready frame, EOF + normal exit, and a
root that exits while an owned descendant remains: this must force the owned
Job without touching an unrelated sibling. The unexpected-root-exit fixture
checks spontaneous cleanup without a caller stop. If policy blocks any image,
record the outcome without changing or excluding Defender/ASR.

Production remains separate: the organization-approved Windows machine,
signed worker/launcher/engine, post-sign publisher/hash review, independently
authenticated catalog, and the original Manager-to-owner bridge must be
tested together with an **empty** protected store before a real library can
be considered. Neither the .exe component nor this source is an installable
knowledge plugin release.
