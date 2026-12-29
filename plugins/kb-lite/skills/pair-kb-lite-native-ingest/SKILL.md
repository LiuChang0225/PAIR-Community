---
name: pair-kb-lite-native-ingest
description: Compile human-selected immutable knowledge sources with the native PAIR Agent using the pinned Google KC ingestion workflow, its extraction helper and normal PAIR document tools. Submit a private Wiki candidate for review.
---

# PAIR KB Lite native Agent ingestion

This is the native task-specific adaptation of Knowledge Compiler v1.4.7's
`skills/ingest/SKILL.md` (pinned d79386923d6ada7de9c1deb3a5ae93e5a688bd59).
The user has chosen exact original document versions and authorized an Agent
to compile them. **You decide how to examine those sources** using tools
actually declared in the current task. Parser caches are conveniences and
locators, not proof that every source was understood. Other files, URLs,
arbitrary-folder scans and additional sources are not silently included.

## Step 0 — inspect and choose how to parse

- Call `pair_kb_lite_list_draft_sources` for exact source IDs, versions,
  original SHA-256, text extraction coverage and available evidence
  locations. Use only this draft's selected sources.
- `pair_kb_lite_extract_draft_source` explicitly executes the pinned
  KC extraction helper on a selected original. Use it to test or refresh
  your analysis; an invocation reports separate extraction provenance
  and returns text in bounded ranges. A cache read via
  `pair_kb_lite_read_draft_source` is also available when useful.
  Neither operation overwrites the immutable original or published Wiki.
- When advertised, `pair_kb_lite_process_document` is another optional choice:
  PAIR's common local document processor can produce range-specific Markdown,
  assets and explicit page/slide/table/cell coverage from the selected exact
  source version. Read the private manifest and Markdown using
  `pair_kb_lite_document_output_page` with the receipt's exact snapshot and
  field SHA; follow nextOffset and release with
  `pair_kb_lite_document_output_close`. Common document coordinates are not
  existing verified KC evidence IDs. Cite only the independently registered
  original anchors or the original file-level fallback, explicitly noting
  coverage. It is not mandatory, does not change stock KC extraction/cache,
  and does not save or publish a derivative automatically.
- If useful, call `pair_kb_lite_open_draft_original` for the exact original
  as an ordinary read-only PAIR session file attachment. The model receives
  PAIR's actual file handle; use the accessible attachment path with
  normal PAIR file tools and appropriate existing skills. For Office/PDF,
  consult native `skill` (for example `office` or `pdf`) when advertised;
  the Office skill enables native `document_render` and other Office tools.
  Use the selected original only; don't search other folders or modify it.
  If the execution world cannot access the handle, explain the limitation.
- `pair_kb_lite_read_draft_image` can inspect a verified embedded raster
  or verified document page using native image attachments when the current
  model supports images and the required renderer is available. It is an
  optional shortcut, not the only way to read a document.
- Original KC inspects extracted raster diagrams using the host vision
  tool before compiling; emulate that analysis whenever images matter.
  For unsupported model/renderer, damaged files, scans without text, or
  omitted assets, choose another available **already authorized** native
  tool if appropriate; otherwise report the unavailable coverage.
  Never invent OCR, a visual result, a source location, or an engineering
  conclusion. A file-level location is not an exact page/cell.
- Attachments/model input follow ordinary PAIR session behavior. Do not
  install tools, change providers/security settings, automatically upload
  additional files, use unapproved external services or send user data
  elsewhere. An unavailable tool is not a reason to bypass the scope.

## Pass 1 — structured analysis

Read and inspect the actual selected sources by your chosen method.
Identify claims, contradictions, unknowns, entities and relations. Use
current approved Wiki/index context when accessible and classify by the
active template. Attribute model interpretation and mark uncertainties;
do not equate an extracted text cache or a visual receipt with truth.

## Pass 2 — compile a private candidate

Propose OKF Wiki pages with reciprocal links, exact registered evidence
identities (`docId,versionId,anchorId`), original SHA and honest locator
quality. Use Mermaid when a genuinely inspected source diagram supports
it; no invented diagrams. Submit through `pair_kb_lite_submit_draft`.
Never write the published vault/index/log directly, fabricate review stamps,
approve or publish. Program-owned lint, version, evidence and review digest
checks remain active. Explain unresolved evidence limits so the human can
review before approval.
