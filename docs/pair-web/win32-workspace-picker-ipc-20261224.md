# Windows workspace chooser IPC correction (2026-12-24)

**Status:** source correction and synthetic regression; Windows native confirmation pending. The reported Windows behavior is: Add Workspace opens the chooser, then selecting a folder appears to do nothing. No claim that this particular ordinary-path failure is already reproduced or fixed on Windows.

Baseline: PAIR `28d45f8a687bcf5beb58ebe004b19f01eeee08d5`, DSH RC4 `22a53e17f6b4c38096bfa655da76c46f2f9887b3`, Provider `b203139d785b32d4b18f81230866ef879b67504c`. The prepared picker sources were byte-identical to official DSH RC4. There was no PAIR override of this picker before this candidate.

## Defects and correction

- The [worker](https://github.com/deepseek-ai/deepseek-harness/blob/22a53e17f6b4c38096bfa655da76c46f2f9887b3/packages/host/directory-picker-native/src/win32-dialog-worker.ts#L33-L54) sends progress (`showing`) through the same completion callback that disconnects IPC. Its disconnect handler calls `process.exit(0)`. The progress write completion can therefore close the channel before a queued terminal write finishes. The candidate disconnects only after a `done`/`error` write completes. Progress, cancellation (`done: null`), error, and process-abort protocol stay unchanged.
- The [driver](https://github.com/deepseek-ai/deepseek-harness/blob/22a53e17f6b4c38096bfa655da76c46f2f9887b3/packages/host/directory-picker-native/src/win32-dialog.ts#L125-L157) rejects at `exit`, not when the channel closes. Node child-process IPC is included in the close counter; the candidate retains terminal message delivery until `close`, still rejects spawn error and a closed worker with no result, and retains the bounded WM_CLOSE/kill abort service.
- No alternative picker, filesystem or authorization bypass, no changes to workspace registration or UI, no provider or engine changes. The four touched RC4 source/test files are locked independently before/after in `source-dev/win32-picker-ipc.lock.json`; the source preparation applies it and the release identity records it. On an upstream upgrade, inspect whether these fixes are incorporated, and remove the patch only after equivalence is verified.

## Evidence

Node 24.22.3 on native macOS, with exact RC4 picker sources isolated on SSD, fake COM bindings where required:

- Added direct callback ordering and exit-before-terminal tests on unmodified RC4: two failures, 26 passes, one actual Windows dialog test skipped.
- After patch: three targeted native picker suites, 36 passed, one actual Windows dialog test skipped. The callback regression explicitly covers completed selection, terminal failure and already-disconnected no-op; existing logic/driver tests cover cancellation and bounded abort.
- Real Node child-process IPC experiment using the same send/disconnect behavior (synthetic payload, no actual Windows APIs): six short-payload trials each delivered `done` in both versions; six backpressure trials each with a 32,700-character CJK synthetic path (roughly 98 KiB payload) lost `done` in the original and delivered it in the corrected protocol. This verifies a possible race under backpressure, **not** equivalence to the reported user's actual path. Twelve real IPC close-order trials all delivered `done` before `close` (even when the process exit notification arrived before the application-level disconnect observer).
- PAIR source suite: 39/39 with upstream/voice/provider fixtures from the exact locked commits, including lock apply/reapply, drift rejection, non-overlapping patch paths, and release identity. No Windows native acceptance inferred from source or Mac results.

## Windows acceptance

In a fresh source build of this exact candidate (not the older test branch's prepared directory), use Add Workspace to select an existing ordinary local folder, confirm that it appears in the workspace list, cancel a second chooser and confirm no entry is added, select an existing folder with spaces/non-ASCII, and verify normal shutdown. If selection does not register, capture the visible error (if any) and terminal log at that timestamp, distinguish a picker failure from `workspace create failed` and check the selected folder path is accessible to the host. Do not capture credentials. The separate Windows provider/agent acceptance gates remain unchanged.
