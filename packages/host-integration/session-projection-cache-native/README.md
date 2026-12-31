# Native session projection checkpoint

The existing DSH session-projection-cache owns list metadata and durable
checkpoints. PAIR retains the actual M3h4b native source owner, including its
fence, drain and detach semantics (exact donor index/spec pins in
`qualification/native-context-joined/source.lock.json`). The new mandatory
checkpoint is the original native human `user/message` event after admission.
It uses the same cache/write/flush/domain and returns the actual async write to
the native Store observer lifetime. Other events retain existing throttling,
turn/end and detach semantics. The original fold, physical journal, cache
identity/schema and ordinary Pi routing remain unchanged.

This is needed because an interrupted SDK turn deliberately cannot fabricate
a completed native turn/end. Earlier warm native partial rows existed but
the cold cached summary still said blank and hid that session. The new
checkpoint records the actual admitted prefix, without scanning session logs
on startup or overwriting history. Older unshipped source qualification
profiles with a stale summary are not automatically migrated by this change.

Upstream DSH MIT license retained. Source-only qualification; production
stopped-profile handoff/Windows/package activation remain separate.
