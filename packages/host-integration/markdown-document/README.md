# Native Markdown document adapter ownership (D2.4)

The three Markdown document capability, settled adapter and native renderer
sources are directly maintained by PAIR while retaining the DSH-derived MIT
license and the original native ui-primitives package, relative paths and
public capability API. Each maintained source is byte-for-byte the reviewed
historic patch output. The upstream RC1 tree under `vendor/dsh` is untouched.
The source lock records the exact pristine/adapted bytes and the prior patch
and lock digests; the original pair is retained in the parent commit
`1f646fa1e5c061d3ec327e66a2fe41500fa2940e`.

The three files are a single non-overlapping cohort; old patch execution is
retired. Both normal native source composition and Mac sealed document-host
rebuild call the same direct composer. The latter accepts the exact explicit
source archive, checks the original sealed source map, and records the current
source-lock digest and historical patch digest separately. Unknown, mixed or
physical alias input is refused before writes and output hashes are checked.
No new package, parser, renderer, protocol, permissions, or behavior changes.
Ordinary chat and streaming use the existing renderer; the explicit
`MarkdownDocumentV1` API continues to admit only the same settled presentation
adapter. Existing URL handling, path image resolution, media policy and HTML
rendering remain exactly the reviewed implementation.

## Qualification

Use the pinned Node 24.22.3 and an independently checked compiled RC1
development donor (commit `a27af8b2726eccfcbdbffc1c79b5100248bb81bc`).
Clone its build inputs into a new isolated scratch tree; do not reuse or alter
a user's installation or live home. The normal source composer overlay is
idempotent; the three maintained sources and all retained patch groups have
actual source-byte tests. The original Git patch is an historical oracle only.

For the native renderer, overlay the new direct sources, copy
`qualification/harness-v03/markdown-document-native.client.spec.tsx` to the
scratch native UI-primitives tests as
`pair-document-qualification.client.spec.tsx`, and run the actual native
Vitest Markdown and DetailDocument suites. Build TypeScript declarations/JS
with the existing `scripts/tsc-compat/bin.ts -p tsconfig.json` and a fresh
tsbuildinfo, then native `tsdown --config-loader native --env.DSH_BUILD_FACE client`,
with `DSH_TYPESCRIPT_COMPILER=typescript6`,
`DSH_CLIENT_COMMIT_HASH=a27af8b`, isolated HOME/TMPDIR and no dependency
installation. Compare complete built roster/digests against a same-path
rebuild of the former locked patch. The native source map checks the exact
three admitted source contents and all other source-map entries unchanged.

The historical Mac rebuild consumer can also be exercised against an isolated
synthetic pristine native build with the same compiler inputs: its actual
source-map, roster and allowed changed-member gates apply. This is not the
original sealed product release, nor a claim of cross-scratch binary
reproducibility. The exact qualification receipt is in
`qualification/harness-v03/markdown-document-evidence.json`.
