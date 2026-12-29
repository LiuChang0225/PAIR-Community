# Shared document processor v1

PAIR's native Agent, R&D skills and optional KB consumers use one qualified portable Python distribution. This provider adds a small format/coordinate/coverage adapter, not another parser engine. It uses the existing PAIR Skill libraries: `pypdf` (PDF extraction), `python-docx` (Word), `python-pptx` (presentation), `openpyxl` (Excel) and `Pillow` (original raster qualification). The corresponding original Skill entry scripts stay independently callable. KC's stock pinned `extract_source.py`, its original ingest behavior/cache and KC registered anchor ledger remain independent choices; the common derivative must not replace any of those immutable bytes or IDs.

## Trusted Host API

`createDocumentProcessor({pythonPath, jobRoot, processorPath?, signal?})` in `host/document-processor.mjs` accepts only a qualified, resolved native runtime executable and a private Host-owned work root. The optional script path is trusted bootstrap/test configuration only, never Agent/user data. There is no system Python/ambient PATH fallback. `close()` cancels in-flight work and waits for scratch cleanup.

```js
const result = await processor.process({
  source: {sourceId, versionId, sha256, size, format, displayName},
  bytes, // exact already authorized immutable original Uint8Array
  processor: 'pair-document-v1',
  options,
  guard: async () => /* verify the same current scope/selection */ true,
  signal
})
```

Authority is established by the caller, not by knowing an ID/hash. The processor rechecks the caller's guard before reading/staging, before invocation, after extraction, and immediately before returning, verifies the immutable source SHA-256/size before and after extraction, uses a private 0700 job with isolated Python `-I -B -X utf8`, removes scratch files, and never returns OS paths. The subprocess receives only the exact staged source and typed options; no sockets, external process execution or arbitrary shell commands. The caller remains responsible for current-model/provider disclosure and native attachment/permission policy.

Result is `{artifact,markdown,assetBytes:Map<string,Uint8Array>}`, with no raw input bytes exposed. Artifact:

- `schema: "pair.document-processing/v1"`, exact selected `source`, `processor:{id:"pair-document-v1",version:"0.1.0",options}`.
- `artifactId` = `artifact-` + SHA-256 of recursively key-sorted UTF-8 compact JSON with the ID excluded. Stored manifest includes the ID. `documentArtifactManifestBytes(artifact)`, `documentArtifactId(artifact)` and `verifyDocumentArtifact(result,expectedSource)` are exported from `host/artifact.mjs` (also re-exported from processor). Verify actual Markdown/asset digests, source, structural locator shape, coverage and canonical manifest. This is integrity, not independent semantic verification of arbitrary supplied metadata: only trust the actual authorized provider output.
- `anchors` with source-coordinate `locatorType`, exact structural `locator`, `anchorId`, `locatorQuality: "exact"`, extracted `snippet` and full exact extracted text `textSha256`; limited snippet preview explicitly carries `snippetTruncated:true`. Markdown retains full extracted text. IDs are **derivative-owned**; not KC registered anchors.
- `assets` content-addressed `assetId: "asset-"+sha256`, actual original raster byte hash/size/MIME, dimensions, animation/first-frame marker and placement locations; `assetBytes` map carries immutable copies to trusted Host only. Store as `assets/<assetId>` if deliberately retaining a reviewed candidate. Markdown uses opaque asset IDs, not paths. No composed-slide rendering or OCR claim.
- `outputs` includes actual Markdown and each admitted asset SHA-256/size/type; combined artifact manifest, Markdown and assets are bounded by native OfficeKit 100 MiB output envelope (input 50 MiB, not KB-specific 32 MiB). Oversize is explicit error, not clipping.

## Agent selects options and interpretation

| Format | Agent options | Actual structural locators and semantics |
|---|---|---|
| PDF | `pages: [2,3]` optional (default all, source order) | Exact original one-based page; pypdf actual text. No OCR, bbox, reading order or layout verification; image/blank warning. Selecting pages reports omitted count. |
| DOCX | no extraction options | python-docx ordered body paragraphs and tables, Heading style to Markdown. Physical source-cell ordinal (not a guessed merged grid), table/row/column exact. Nested/complex/non-body unsupported content explicitly flagged. |
| PPTX | `slides:[2]`, `notes:true` (notes default false) | python-pptx original ordered slide, shape IDs (nested group path), actual slide textual content, physical table cells, speaker notes and placed original supported PNG/JPEG/GIF/WebP assets. No layout/composed-image interpretation; animations qualified first frame only while original bytes retained. |
| XLSX | `sheets:["Main","Other"]`, `range:"A1:C4"`, `maxRows:2`, `values:false` | openpyxl original sheet and cell address; **all sheets by default**, no hidden first-sheet/50-row cutoff; range applied identically to selected sheets, maxRows counts requested rows starting at range start. Formula text default; values only original cached calculation, never recalculate, explicit missing-cache warning. Overlarge requested grid fails `DOCUMENT_RANGE_TOO_LARGE` (1M cells per invocation); narrow range/reinvoke explicitly. |

Coverage is structural text/original raster only, never claim complete visual/engineering understanding. `coverage.kind` can be `complete`, `partial` or `unavailable`; explicit warnings plus requested/processed/omitted source scope. File selection and requested truncation are reported. The provider's fixed runtime limits are admission/work safety, not silent content loss: OOXML archive member count/size/aggregate and ratio follow pinned KC container guard thresholds; DTD/external access refused, original source untouched. Native OfficeKit rendering remains the existing separate Agent tool; the provider does not reimplement Office/PDF rendering.

## Evidence

`PAIR_DOCUMENT_TEST_PYTHON=<verified portable interpreter> node --test plugins/document-processing/test/document-processor.test.mjs` uses synthetic originals only, verifies exact p2 text, ordered Word table, original PPTX PNG digest, notes, sheets/formulas/ranges/row60, deterministic receipts, tamper/mismatch denial, cancellation and cleanup. This direct provider proof is not an actual cloud/model/browser acceptance. Package/native tool integration is separately verified on the native PAIR host.
