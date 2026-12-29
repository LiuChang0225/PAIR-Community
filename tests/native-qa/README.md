# Unified RC4 Mac native acceptance
Development only. The actual native source build and independent browser review used a1efd7bb38fb2d64ab4234e5c697303330b50eeb (DSH RC4 and Pi 1.8 unchanged). These tests are NOT packaged product inputs. A test-only commit does not relabel the actual build marker; prepare a new exact build for a new product run.

## Reproduce
Use Node 24.22.3 and normal scripts/pair-web.mjs prepare with an isolated --work and exact --document-runtime-root / --document-runtime-manifest-sha256. The donor must be an independently qualified fresh Mac product archive with original modes/metadata intact. A short temporary path avoids macOS UNIX socket length limits. Never adopt partial builds, edit manifests, disable verification or use a daily profile.
 
- Ordinary test: run tests/native-qa/check-ordinary-kb.mjs with the prepared work root, exact source checkout, new evidence directory and short private temp directory. It launches the normal --kb-lite path and tests the unready native ordinary composer (no prompt), knowledge entry, and 430px dark shell. Keep its disposable workspace/profile evidence after normal shutdown.
- Actual Host unit tests: copy pair-native-input-receipt.client.spec.ts into the disposable generated upstream's packages/client/ui-conversation/tests/ and run its pinned Vitest alongside input reference/ModelDirectory/ComposerBlocks tests.
- Source reader: run plugins/kb-lite/scripts/run-source-reader-qa.sh with the verified prepared source-build path and a unique test name. This tests the actual compiled host, the official local ModelDirectory of a deterministic adapter, and source-pinned Lite (never a fake UI/real provider). The harness deliberately creates new physical profile/cwd outside the source package ancestors, and writes only synthetic evidence to the ignored QA tree.

Source-reader environment flags (all tests run with new profiles):
- No flags: no-model draft preservation, native disabled Send, reading/graph/theme/narrow view.
- PAIR_NATIVE_QA_FIXTURE_MODEL=YES and PAIR_NATIVE_QA_ASK_LOCAL_SEND=YES: real configured local fixture, one native Host accepted prompt.
- PAIR_NATIVE_QA_ASK_DELAY_BIND=YES with PAIR_NATIVE_QA_ASK_DOUBLE_CLICK=YES for the fixture: true slow authority transfer and physical double-click.
- PAIR_NATIVE_QA_ASK_DELAY_BIND=YES and PAIR_NATIVE_QA_ASK_NAV=switch or cancel: explicit navigation/cancellation retains current library with zero prompt.
- PAIR_NATIVE_QA_FIXTURE_MODEL=YES and PAIR_NATIVE_QA_STALE_MODEL=YES: model is selected but actual adapter lists no available route; native gate must preserve draft.
- PAIR_NATIVE_QA_FIXTURE_MODEL=YES, PAIR_NATIVE_QA_ASK_LOCAL_SEND=YES, PAIR_NATIVE_QA_ASK_LAYOUT=YES: main native rightbar width/drag/reopen/reload.
- PAIR_NATIVE_QA_FIXTURE_MODEL=YES, PAIR_NATIVE_QA_ASK_LOCAL_SEND=YES, PAIR_NATIVE_QA_ASK_INTERRUPTED=YES: break one loopback-only prompt transport; report unconfirmed, retain draft, no automatic retry.

## Actual frozen product evidence (2026-12-27)
- Entire native source build 9/9 DSH gates, then PAIR factory/provider/native modules. 31 RC4 patch source/output SHA pairs. Prepared root 138/146 passes, 8 explicit missing platform/integration prerequisites skipped. Real native conversation/model/receipt tests 284/284, workspace/controller/Picker/session store 776/776, compiled workflows 11/11. Three native Cordis hosts and browser clients, 32 engineering catalog paths, 25 artwork hashes and HTTP brand assets verified.
- Actual Chrome workbench native ordinary UI, model catalog/keyboard/MiMo and conversation against loopback, plus two completely new ordinary --kb-lite source-start profiles. No personal docs/accounts. Unready model Enter retained exact main draft, zero prompt RPC; 430px dark KB shell scrollWidth=430. All successful hosts closed their loopback ports.
- Independent actual source Chrome QA: seven disposable profiles (single Host acceptance after physical double-click/slow bind, switch page/cancel, missing model, stale route with real empty model catalog, actual native rightbar 1280→371px and 1500→400px, hand-drag470px survives close/open/reload, deliberately interrupted local prompt accurately unconfirmed/no retry). All seven exit0; external requests zero. The integrated source-reader wrapper was independently rerun against the same actual product with physical double-click/slow bind and passed.
- Windows native Shell/installer and real corporate download/browser/native-picker/SharePoint, running-terminal-close limitation, real cloud accounts, Windows Lite/document runtime, and final signed/packaged release remain separate gates. Existing policies and personal data unchanged.
