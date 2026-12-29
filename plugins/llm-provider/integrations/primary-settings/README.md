# Native Settings → Models · canonical PAIR source delta

This is the **one-time PAIR host presentation change**, not another plug-in, a client injected into an installed runtime, or a patch to replace stock DSH rows.

## Product behavior

Edit on any of the four original GitHub Copilot, Azure OpenAI, Qwen AI or OpenCode Go rows now opens Account & connection, Models and Advanced **inside the same existing settings window**. Cancel/Apply return to the initiating row. Tab switches preserve unsaved edits. A validation failure on a hidden tab reveals the right page and focuses the actual invalid field. There is no extra permanent sidebar, modal, or global DOM hook.

The form retains its original configuration namespace and path, revision fence, masked credential service, native account checks and model operations. ASR and custom routes are unchanged. The Azure address is visible at the top of Account & connection. The three-cell status bar reflects stored configuration, account state and the last tested model separately. A dirty breadcrumb requests confirmation before leaving. A pending key replacement/removal, protocol, endpoint or model change disables tests/discovery against the previously saved route until Apply. Other plug-ins' provider-card extensions remain in the native slot.

Stock Cordis supports **additive** cards/footer; it does not replace an existing built-in row’s Edit action. The separately installable provider bundle remains additive on stock DSH. This source delta does not change any pair-* aliases, credential references, RPC authorization, provider adapter or billing route. New ARM discovery/guided CLI sign-in in the independent add-on is **not migrated** into the original Azure provider by this change.

## Reproduce in isolated source

Use a separate PAIR DSH SDK source **git worktree after the normal PAIR model-settings composition**, not a sealed installation or raw upstream vendor tree. All eight inputs were matched to the bytes in the official Windows RC2 ZIP (product a828d361535b1af8d79fafa9a3bd8d615443c5be). From the Provider repository:

    node integrations/primary-settings/apply.mjs --source "$COMPOSED_SDK" --check
    node integrations/primary-settings/apply.mjs --source "$COMPOSED_SDK" --apply
    node integrations/primary-settings/check-source.mjs "$COMPOSED_SDK"
    (cd "$COMPOSED_SDK/packages/client/ui-settings-models" && "$COMPOSED_SDK/node_modules/.bin/tsrs" -p tsconfig.json --pretty false && "$COMPOSED_SDK/node_modules/.bin/tsdown")

The script accepts only all eight original source hashes (or eight outputs already applied), verifies the patch before writing and all outputs afterward. Package via the normal PAIR host build if promoting; do not edit installed runtime bytes. To independently compare an existing downloaded release and composed source, without executing its contents (Python 3.11+):

    python3 integrations/primary-settings/verify-rc2-baseline.py "$WINDOWS_RC2_ZIP" "$ORIGINAL_COMPOSED_SDK"

For the native browser qualification, launch the Mac source CLI on loopback in a fresh private test data profile as performed by normal host source qualification. Include the actual @pair/llm-provider/native-dsh entry (declared in the CLI and base-bundle dependencies like a normal PAIR build), and initialize its synthetic web profile from fixture-config.yml. Do not inherit a real home/credentials or set the two synthetic key environment variables. The verifier requires .pair-provider-test-fixture at the explicit test root, an isolated data/profiles/web/cordis.patch.yml and the private Host bootstrap log under that root. Never publish the bootstrap log.

    PAIR_STUDIO_PLAYWRIGHT="$PLAYWRIGHT_CORE" node integrations/primary-settings/verify-native.cjs "$ISOLATED_TEST_ROOT" light 1280 100 yes
    PAIR_STUDIO_PLAYWRIGHT="$PLAYWRIGHT_CORE" node integrations/primary-settings/verify-native.cjs "$ISOLATED_TEST_ROOT" dark 1280 100 no
    PAIR_STUDIO_PLAYWRIGHT="$PLAYWRIGHT_CORE" node integrations/primary-settings/verify-native.cjs "$ISOLATED_TEST_ROOT" light 790 125 no
    PAIR_STUDIO_PLAYWRIGHT="$PLAYWRIGHT_CORE" node integrations/primary-settings/verify-native.cjs "$ISOLATED_TEST_ROOT" dark 680 100 no

Only the first test toggles a trailing slash on the **synthetic Qwen endpoint** and reads back the real settings field; it never saves a key. The others cancel without writes. At 680px the host’s mobile navigation drawer also has a dialog role; editing the provider opens zero new dialogs. The large-font check is a 125% root-font test, not OS zoom. The intentionally invalid native Copilot route screenshot is a negative fixture; the normal overview uses a supported model in the pinned offline catalog, with no active credentials.

See [visual design notes](visual-v4.md). Run the checks against your own synthetic profile. Historical account screenshots and local receipts are not distributed; source or mock results do not qualify a production account or Windows installer.
