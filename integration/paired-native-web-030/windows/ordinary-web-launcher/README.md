# PAIR 0.3 ordinary Web launcher for Windows x64

This is the ordinary PAIR Web target, not the complete Standard portable
target. The old Win launcher selects legacy `dist/host/host/main.js` and Node
22.22.0. This launcher selects the reviewed 0.3 `product/lib/bin.js` and the
packaged official Node 24.22.3. It applies only the fixed product, Engineering
and Meeting patches; the local browser URL is only printed by the original CLI.
It never launches a browser, Standard, DocReader or graph service itself.

Required installed layout:

- `PAIR-Web.exe` alongside `runtime/node.exe`, `runtime/LICENSE` and `product/`.
- The exact reviewed Web tree from the `63f4cb14…` ZIP is extracted into
  `product/`, not alongside it. The base patch is `product/product.patch.yml`.
- Engineering reads the shipped
  `product/node_modules/@deepseek-ai/dsh-pair-skill-center/content`, not caller
  policy or a Mac path. The final Web ZIP also applies the same exact three
  approved sidebar glyph substitutions as the Mac input.

On a Win11 x64 test device that permits the package, verify the independently
received whole-ZIP digest and extract it to a local folder. Launch from an
existing interactive terminal with a new local profile (use that same explicit
profile for a later restart):

```powershell
$env:DSH_HOME = (New-Item -ItemType Directory (Join-Path $env:TEMP ("PAIR-Web-" + [guid]::NewGuid()))).FullName
& 'C:\Pair QA\PAIR-Web.exe'
```

Open the native CLI's sign-in link locally (it contains an ephemeral secret;
do not paste it into reports). Test graceful Ctrl+C and port closure in that
same console; forced window-close behavior is not established. An integrated
browser, KB and enterprise-policy acceptance still require their own checks.
A company policy block is a test result, not a reason to change the policy.

## Reproduce offline from reviewed files

Use the official Linux x64 Go 1.26.0 distribution archive (SHA-256
`aac1b08a0fb0c4e0a7c1555beb7b59180b05dfc5a3d62e40e9de90cd42f88235`)
Python 3.9+, and existing isolated absolute build/output paths:

```sh
GOENV=off GOTOOLCHAIN=local GO111MODULE=off GOPROXY=off \
  CGO_ENABLED=0 GOOS=windows GOARCH=amd64 GOAMD64=v1 \
  "$GO_ROOT/bin/go" build -trimpath -buildvcs=false -ldflags=-buildid= \
  -o "$EXE" main.go
python3 -I -B stage-ordinary-web-zip.py \
  --web "$REVIEWED_WIN64_WEB_ZIP" --node "$OFFICIAL_WIN64_NODE_ZIP" \
  --launcher "$EXE" --go-license "$GO_ROOT/LICENSE" --out "$FRESH_ORDINARY_WEB_ZIP"
```

`go test main.go main_test.go` under the same build-only Go toolchain (without
the Windows target variables) checks the fixed command/environment and digest
checking. On the build machine, inspect the launcher with `go version -m`
and the AMD64 PE header. These are not the Win11 process/stop/cold-open test.
The launcher is unsigned. The launch-time hashes check the fixed start files,
not the whole extracted directory or Windows publisher trust.
