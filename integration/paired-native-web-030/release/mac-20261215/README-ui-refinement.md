# PAIR 0.3: Marketplace, Connectors and Meeting reading

This Mac native Web source-only update layers on the already verified 28e9c1b
carrier (connector marks restored). It does not change the runtime, hosts,
catalog, configuration, accounts, user data, or Windows package. The only
replaced entries are two browser clients and the Meeting browser source map;
no files or directories are added to the product.

## Prepare the reviewed sources and assets

- Engineering Marketplace and Connectors share the original Skill Center
  client. Rebuild it with the native build instructions in
  [marketplace/README.md](../../marketplace/README.md): DSH
  ``741a7ae1a55f760398cf93ae3fd9dbd97cb07e90``, reviewed pre-materialized
  declarations and dependencies, and Node 24.22.3. No server rebuild is
  needed. The existing DSH CSS Modules preset scopes classes using absolute
  source filenames. A fresh build in another checkout can vary those scope
  identifiers. Compare the UI and seal its new digest explicitly if that
  occurs: do not relax the final compose lock to accept unreviewed bytes.
- Meeting uses the retained base browser bundle and exact source map from the
  same carrier. Its small reading change and source-only compiler are in
  [meeting-reading](meeting-reading/README.md). The composer emits a verified
  ``client.js`` and its ``client.js.map`` without copying the Meeting host,
  accounts, recorder, or configuration.

The acceptance hashes identify the actual three tested browser files, not
a version-string match or an arbitrary rebuild. Keep the approved input
carrier and its reviewed compiled inputs available for deterministic assembly.

## Assemble the tested UI from sealed browser files

macOS + APFS, a new physical output path, Python 3 with ``hashlib.file_digest``,
and the three exact prechecked inputs:

```sh
release=integration/paired-native-web-030/release/mac-20261215
python3 -I -B "$release/compose-ui-refinement.py" \
  --baseline "$VERIFIED_ICON_FIXED_PRODUCT" \
  --catalog-client "$REVIEWED_SKILL_BUILD/client.js" \
  --meeting-client "$REVIEWED_MEETING_BUILD/client.js" \
  --meeting-map "$REVIEWED_MEETING_BUILD/client.js.map" \
  --output "$NEW_ASSEMBLY"
```

The assembler verifies the complete 77,059-path baseline, each input/output
pair and the final manifest. It writes ``product/``, ``inventory.json`` and
``compose-receipt.json`` under the new output. Both component hosts, the brand
assets and route, the Pi factory, the provider and all remaining paths stay
byte-for-byte identical. No network calls, launch, signature or cutover.

Isolated browser acceptance opened all three pages on one assembled Mac host.
Marketplace retained 32 items and the native install/disable/uninstall flow;
Connectors retained one available configuration template and 29 references;
Meeting opened a synthetic record directly in the revised read-only minutes
view. No real audio, model calls, account login or connector configuration was
involved. This is not a live switch or a Windows test.
