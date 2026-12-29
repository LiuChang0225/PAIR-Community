# Mac PAIR 0.3 office source release, 2026-12-15

This source release targets the ordinary Mac Web carrier on DSH 0.3 and Pi Agent
Core. It is not a signed installer, a Windows artifact, or an activation of
Standard Knowledge. The provider already mounted in the carrier is retained; this
target does not add the standalone OpenCode Go Test/Save patch or re-test logins.

## Reassemble the exact approved office delta

Start from the **reviewed preceding ordinary Mac settings carrier**, as identified
by the baseline inventory in [composition.lock.json](composition.lock.json).
Use physical paths and a new output directory:

```sh
python3 -I -B integration/paired-native-web-030/release/mac-20261215/compose.py \
  --baseline /physical/previous-reviewed-ordinary-mac-product \
  --output /physical/new-product
```

Verified on Mac against the working release: seven replacements and 32 skill files
and directories added. The resulting 77,033-path inventory matches the approved
current candidate for file bytes, permissions and relative link targets. macOS
tools can change symlink permission bits without changing the links; those bits
are not part of the comparison. The input is untouched. The command performs no
launch, cutover, signing, network access, or real model call. The launcher must
select only the three ordinary overlays listed in the lock, not glob additional
patches or enroll any saved knowledge library.

The original DSH Office, dsh-doc and dsh-upgrade-plugin are inherited untouched.
The Vercel and Anthropic directories are preserved verbatim with pinned commits
and licenses in [skills.lock.json](../../../../skills/default/skills.lock.json).
Neither assembly nor startup executes third-party skill scripts.

## Rebuild the exact native Mac factory

Use locked dependency directories from the existing `build-deps` manifests
and the reviewed Node 24.22.3:

```sh
"$PINNED_NODE24" integration/paired-native-web-030/build-factory.mjs \
  --variant mac-web-20261215 --compiler-dir "$LOCKED_ESBUILD" --pi-dir "$LOCKED_PI" \
  --out /physical/new-factory
```

This recompiles the active Mac factory to `4f08dfc1…` and the default factory
build still yields `a1beb1d8…`. Both were rebuilt from source and checked; do
not substitute one on the basis of having the same package version.

## Remaining input boundary

The Git source includes the reviewed Marketplace/chat-color and Meeting
minutes changes, the settings trim and vendor-logo source patches, the 0692
loader packager, and the office prompt/skill assembly. The prior Mac settings
carrier includes those previously built modules plus separately managed native
DSH/dependency/Provider inputs. This lane does not claim a complete from-zero
bootstrap of that earlier carrier from this repository alone; it requires the
exact preceding carrier. The existing Go Test/Save composition is not a
substitute for it. The Office step uses editable source/config and verified
loader deltas, not a checked-in compiled product. Do not commit the staged
carrier, build outputs, profiles, account material, or journals.

## Restore local connector marks

The engineering Connector page already asks for 25 icons at
`/pair/connectors/…`. The reviewed Office carrier omitted both those files and
the corresponding entries in the brand's explicit asset roster. Apply the
optional follow-on to the **verified Office output**, not its settings input:

```sh
python3 -I -B integration/paired-native-web-030/release/mac-20261215/compose-connector-icons.py \
  --baseline /physical/reviewed-mac-office-product \
  --output /physical/new-product
```

Reuse the existing originals and digest-pinned provenance in
`integration/paired-native-web-030/source-dev/plugins/brand/assets/connectors`; no external
download, new directory route, frontend rewrite, or permission change is needed.
The new carrier has exactly one altered host file, 25 new image files, and one
new asset directory. The original Office lock, Marketplace client, connectors
and their behavior, and all profile or account state are unchanged. The marks
identify directory entries; they do not imply availability, official
integration, or endorsement.

## Three-panel UI refinement

After restoring the connector marks, the [UI refinement](README-ui-refinement.md)
locks the independently built catalog and Meeting browser assets together.
