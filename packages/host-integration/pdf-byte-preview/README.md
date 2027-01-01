# Native PDF byte preview proof

Proof-only maintained source, derived from the pinned DSH native preview package under its original MIT license. compose.mjs applies and verifies exactly three source overlays in a separate physical build tree; it is **not wired into current product composition** in this candidate. Ordinary Sidebar file resolution, Workspace ownership and tab state remain unchanged.

BytePdfPreview({ data, signal, exactPage?, t }) is a generic client presentation export on the existing native document preview module. Data is complete immutable PDF bytes already authorized and verified by the caller. It accepts no physical path, resource address, URL, source authorization, or network request. Signal belongs to that caller; changing bytes, anchor or lifetime retires its original local view. The optional exact 1-based target must exist in the opened PDF; it is not clamped to a different page. This is a page-level navigation, not a bounding-box/text highlight.

Both the ordinary tab adapter and byte-only surface use the original lazy PDF module, native PDF.js Worker, PreviewViewer and ZoomViewport. No new parser, native API, file reader, or model attachment. Original source owner must continue validating identity, authorization, immutable byte digest/size before mounting, and abort on source/selection/scope changes. No inference or network access from the PDF surface.

Proof is an isolated native source/host qualification: actual two-page synthetic PDF, page 2 original blue canvas, invalid page refusal, real native worker closure on cancellation/close, ordinary stock PDF regression and exact native module build. No KB integration, Windows or formal package/release claim.
