# PAIR native 0.3 Windows x64 portable: stage, not release

Shell-independent offline **assembly code**. It creates a new portable ZIP only
from independently pinned, already built Win64 inputs. Otherwise it exits 2,
lists each missing/rejected asset and unresolved member role, and leaves output
absent. It never runs a packaged process, changes Windows policy, or asserts
enterprise acceptance. A failed preflight is not a portable build.

```sh
python3 -I -B stage-native030-win-portable.py --assets /path/to/reviewed-inputs \
  --approval /path/to/independently-reviewed-win64-pins.json \
  --approval-sha256 EXTERNALLY_CONFIRMED_SHA256 \
  --output /path/to/new-PAIR-Native030-Win64.zip
```

Input directory and output parent already exist. Omit `--output` for a read-only
check. With no approval you can diagnose absent assets, but cannot stage a ZIP.
Do not give this script a Mac tree, an older Copilot/Lite portable, or
a synthetic smoke directory as the input.

## Existing upstream build contracts

- Baseline `deepseek-ai/deepseek-harness@741a7ae1a55f760398cf93ae3fd9dbd97cb07e90`.
  Reuse `apps/desktop/scripts/prepare-package-set.ts`'s v1
  `desktop-packages.json` and tarball hashes and make a PAIR Web package set
  rooted in `@pair/agent-runtime`. Preserve the upstream Desktop workflow;
  its private Desktop host is not required for this new Web lane.
  From the actual reviewed Windows target package set, produce a frozen local
  pnpm lock and a physical materialization. Preserve the upstream
  `prepare-dsh.ts` target filtering and internal-link dereferencing rather
  than copying the Mac pnpm symlink tree. Ship neither the original DSH loop
  factory nor a Copilot CLI fallback. Keep the original package notices.
- Use the exact Windows Node vendor archive from upstream
  `scripts/primary-runtime/lock.json`, `node-v24.22.3-win-x64.zip` SHA-256
  `e612af99f626ab415ea225af6bce5c971feb448cb5cae250bb1c3fa50c5f7d9f`.
  The PAIR native 0.3 manifest requires Node `^24.22.3 || >=26.13.1`,
  not the legacy 22.22.0. Its archive is copied without re-signing.
- PAIR root `@pair/agent-runtime@0.3.0-alpha.1` invokes its real
  `lib/bin.js`; factory `@pair/agent-factory@0.1.0-alpha.1` must match
  `a1beb1d89f6eac81db6d6c37dd70ff61199f9d37dfa87fea2e0908cb88237b52`
  and replace both the base and minimal SDK composition.
  Include the actual PAIR Models `lib/client.js` build and native Provider
  `@pair/llm-provider@0.3.0-rc.6` plus its verified account bridge.
- Produce the Windows Standard 0.9.1 owned sidecar, not Lite. Capture
  the Win64 engine, original Vue assets, Windows DocReader and graph
  runtime, and reviewed Windows owner startup. No Mac descriptor or
  prior Copilot-era addon is sufficient proof here.
- Produce the reviewed Win64 PAIR launcher using the actual runtime and
  Standard owned-startup contracts. It must use the expected portable relative
  paths, and its separate binding records the exact input trees and publisher
  artifact. An approved Windows release process must sign/verify all applicable
  native file bytes and separately validate the real behavior on managed Win11.
  The assembler never certifies either step.

## Input files and approval

Exact top-level roles and paths are constants in the script. Under
`native-set/desktop-packages/`, include every tarball in the upstream v1
package set, no extras. Public stock DSH tarballs alone are not the reviewed
PAIR package set. Each core tarball is checked against its v1 length/SHA-512,
package identity, Win64 target selectors, local frozen-lock reference and
stock-loop exclusion. Also preserve its independent v1 closure review.

The reviewed approval JSON has:
- `kind: "pair-native030-portable-approved-inputs"`, `target: "win32-x64"`,
  `upstreamCommit` as above, `pairVersion: "0.3.0-alpha.1"`.
- `sha256`: exactly all non-vendor artifact roles (the upstream Node vendor
  archive has a compiled-in pin). Use independent release evidence, not an
  ad hoc self-approval generated from whatever binaries happen to exist.
- `productEntries` and `standardEntries`: a mapping from each listed member
  role to its exact archive-relative path. Product role `pairManifest` is
  `package.json`, `pairCli` is `lib/bin.js`; the Standard sidecar's reviewed
  assembly receipt explicitly records `edition:"standard", version:"0.9.1",
  target:"win32-x64"` and is not an enterprise acceptance record.
- The separately pinned launcher binding JSON contains `schemaVersion:1`,
  `target:"win32-x64"`, `node:"runtime/node.exe"`,
  `entry:"product/lib/bin.js"`, `edition:"standard"`, `product:"PAIR"`,
  and the exact `launcherSha256`, `productTreeSha256`,
  `standardTreeSha256` and `nodeArchiveSha256`.

The current actual preflight output is attached. None of the seven target
release inputs was present. The reference source carriers are not substitutes.
Public npm metadata for exact 0.3 DSH CLI/base/minimal SDK exists; public
`@deepseek-ai/dsh-desktop-host@0.3.0-alpha.1` returned 404 and is not an
extra Web runtime requirement. The official Node archive could not be obtained
and independently checked from this cloud run. No new installer was packaged.

`python3 -I -B stage-native030-win-portable-test.py` checks absence behavior,
Windows path disambiguation, the package-set lock contract, and deterministic
copy assembly using **inert fixtures**. This does not exercise a real launcher,
company policies, Standard startup, or an actual Windows build.


## Current exact static input set (not the old missing-assets snapshot)

The Win64 Web ZIP now has 32,062 files, including the PAIR Pi Core factory,
native model/provider modules, and seven Windows x64 PE Node addons. The
separate Standard DocReader ZIP has 12,150 files. Neither component has been
started on Windows. The official Node 24.22.3 Windows archive is separate;
the final staging contract projects only its executable and license.

```sh
python3 -I -B verify-native030-win-inputs.py \
  --web /physical/PAIR-Native030-Win64-Web-Product-TREE-UNSIGNED.zip \
  --reader /physical/PAIR-KB-Standard-Win64-Reader-DEVELOPMENT.zip \
  --node /physical/node-v24.22.3-win-x64.zip \
  --reader-receipt /physical/win64-reader-component-receipt.json \
  --output /physical/new-win64-static-input.json
```

The deterministic receipt maps 44,214 destination files to the verified
archive members under the existing `product/`, `pair-kb/`, and `runtime/`
slots without extracting or running them. The full compressed SHA-256, rather
than the per-entry convenience CRC, authenticates each archived member.
This receipt is **not** either the approved portable-build input or proof
of Windows execution. The Windows 3b254e Standard engine still needs the
Genuine UCRT64 GCC/CGo x64 build and DLL inspection. The complete owned Windows
Graph/Vue/launcher/package-set, authorized signing, and real managed Win11
test are also required. Do not use Mac outputs or change ASR to make it pass.
