# Shared Azure setup in PAIR's original model settings

This is a second **source-level** PAIR host integration, after the pinned V4 visual delta in `integrations/primary-settings`. It retains the original canonical `llm-pi-ai.providers.azure` route, native Settings window, revision fence, permissions, editable model rows and the original Save/Cancel entry. The same `AzureSetupControl.tsx` is also used by a standard additive Cordis plugin; installing such an addon does not replace an old host's original row.

## Behavior and safety

- Explicit CLI detection/browser/device login or registered Entra application login. Candidate account must be explicitly confirmed; management-plane discovery is distinct from inference authorization. Missing CLI offers official Windows/macOS installation docs and IT-provided software channels; never installs or modifies PATH.
- Only actual Responses-capable deployment aliases from the selected subscription/resource can be selected. Empty endpoint + exactly one resource can auto-fill; an existing different address is preserved until the user chooses to change it. Unknown capabilities are not invented.
- ARM 401 / 403 / consent failures permit manual endpoint and model entry without claiming inference permissions. Actual account drift/expired identity requires renewed confirmation.
- No tokens in client state. The Host issues an opaque setup ticket. The original Save calls only the dedicated canonical commit for the prepared account; no generic mutation precedes that commit. Model IDs and settings revision are validated on Host. Existing rows remain unchanged unless the user edits them; selected new deployment names are appended. Advanced edits must be saved or reverted before a binding. After a partial/uncertain or conflicting commit the user is asked to reopen settings and verify; no false successful notification or automatic retry.
- Closing/cancelling revokes the setup handle. A real CLI login may itself change Microsoft's CLI session; the native model test summary becomes unconfirmed. Pure detection without authority or route changes does not erase the old test result. Entra login may require explicit reauthentication after expiry or restart; **not** a claim of persistent OS login cache.

## Source assembly

1. Use a separate canonical PAIR DSH source SDK worktree with the exact RC2-composed inputs. Apply the existing pinned V4 source delta first.
2. Check then apply this second source delta:
   ```sh
   node integrations/azure-shared-flow/apply.mjs --source "$SDK" --check
   node integrations/azure-shared-flow/apply.mjs --source "$SDK" --apply
   cd "$SDK/packages/client/ui-settings-models"
   "$SDK/node_modules/.bin/tsrs" -p tsconfig.json --pretty false
   "$SDK/node_modules/.bin/tsdown"
   ```
3. Compose/install the matching Provider host candidate via its normal source build, including the shared Azure service and wire. Native client and host must be released together at this boundary; the old sealed runtime is not modified.
4. The source SDK's SRC Gateway recognizes reserved parameter names such as `session` as DSH lookups. All shared setup RPC argument names use a distinct `setup*` prefix; opaque Azure setup handles are **not** real DSH Sessions. This was proven by the real Gateway negative then corrected in wire and Host together.

## Acceptance evidence

The recorded Mac Chrome qualification used an **isolated native source host**, the actual v6 Provider service and actual owner Gateway/commit API, with QA-only injected SDK/ARM responses. No actual user credential, CLI session, network service, or inference was used. The isolated CLI commit mutated only the synthetic profile and preserved both the original model and Qwen ASR. Entra browser and device-code paths staged then cancelled without persistent writes; the consent and separate ARM 401 manual fallbacks passed. Copilot's existing native model test UI received explicitly controlled loopback error fixtures (quota, 402, 403, 429); the selected model and dirty-state gate were verified. This is not evidence of a real Copilot or Azure login.

The QA file `native-ui-fixture.mjs` may only be imported by a separately cloned **test** adapter; do not include it in the installable package. It provides fake SDK/ARM dependencies and never contacts Microsoft. Use `fixture-config.yml` in a fresh private test profile, with an explicit `.pair-provider-test-fixture` marker and the owner launch log retained privately. To reproduce the QA-only fixture injection after the source integration, run `node integrations/azure-shared-flow/prepare-native-fixture.mjs "$ISOLATED_SDK" "$ISOLATED_TEST_ROOT" "$V6_DONOR"` inside this checkout. Keep the profile and SDK in sibling directories under `dist/`. Launch the private source CLI with a clean environment, an empty synthetic HOME, loopback only, and the fixture root as DSH_HOME. The browser verifier uses this fixture and writes receipts and actual settings-window screenshots:
```sh
PAIR_STUDIO_PLAYWRIGHT="$PLAYWRIGHT_CORE" node integrations/azure-shared-flow/verify-native-shared.cjs "$ISOLATED_TEST_ROOT"
```

Run the verifier against a disposable profile and keep raw login output private. Historical machine screenshots and receipts are not distributed. Native Windows, enterprise account authorization and a real inference require separate acceptance.
