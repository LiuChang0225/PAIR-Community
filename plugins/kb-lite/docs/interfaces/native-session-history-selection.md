# Native KC distillation: explicit current-session history selection

This complements the existing exact *one-message range* action. It does not
automatically scan conversations, select a different session, trigger a
model call, or publish a knowledge page.

## User journey and wire contract

An authenticated native Session owner first selects the knowledge vault. Only
after an explicit UI action to **review own history** does the scoped Native
Message Selection service read a bounded range. The Host supplies the exact
current authority, actor, vault, snapshot, selection epoch and request signal;
the browser never supplies authoritative session identity or text.

| Action | Native method | Additional input |
|---|---|---|
| Review current history | `openHistory` | `confirmed:true` |
| Load earlier messages | `pageHistory` | `offerId`, exact opaque `cursor` |
| Review selected passages | `selectHistory` | `offerId`, `selections:[{seq,messageId,blockIndex,start,end}]` |
| Cancel unused offer/choice | existing `cancel` | exactly one `offerId` or `selectionReceiptId` |
| Confirm sending exact selection to current Agent | existing `resolve({phase:'prepare'})` | exact `selectionReceiptId`, `excerptSha256` |

Host checks the current authenticated selection stamp before and after each
call. Page responses:

```js
{
  offerId,
  messages: [{messageId, seq, role: 'user' | 'assistant',
    blocks: [{blockIndex, text}]}],
  nextCursor, // omitted when there is no earlier page or review bound reached
  expiresAt,
  window: {fromSeq, toSeqExclusive, omittedIncomplete, omittedUnsafe,
    selectionLimit /* optional */ }
}
```

A page may contain zero visible eligible messages but retain an earlier
cursor. Do not auto-fetch it. Earlier-page reads require another human
action. Page reads use a fixed observed session head, not newly appended
messages. Counts show withheld/incomplete material without revealing text
or secret details; they are not counts of all omitted events.

Ranges are non-empty UTF-16 offsets in exact canonical offered text blocks,
no overlapping ranges and no split surrogate pairs. The draft selection
combines ranges in chronological order, with a trusted role/sequence label
and two newlines between ranges:

```text
【用户 · 消息 #8】
Selected literal text.

【助手 · 消息 #12】
Another selected literal passage.
```

The service returns the existing selection receipt / consent / provenance
contract. The owner must see and explicitly approve this **exact combined
text** before any model use. Provenance stores the exact SHA-256 of the
whole UTF-8 selection and additional canonical source locations:
`user-seq-8-block-0-range-0-22`, etc. No source text is stored in the offer,
and only the subsequently approved private draft follows existing lifecycle.
The existing single-message action and separate receipt are unchanged.

## Bounds and known limitations

- Explicit review reads at most 512 own log events per call; earlier normal
  turns may be reached by page clicks. A page ends at the next complete turn
  start where possible rather than splitting a normal historical turn.
  A longer turn which cannot be proved complete within one bounded range
  does not expose assistant text, and is counted incomplete.
- Response <= 256 KiB in admitted visible rows (JSON size); earlier safe
  rows which do not fit remain available on a subsequent explicit page.
  Individually oversized/unsafe messages are withheld.
- A live offer is bounded to 512 offered message metadata rows and expires
  after the existing 120 seconds. One offer per authorized lease. This is a
  bounded review workflow, not an automatic export of the entire user log;
  further old messages beyond that offer can still be selected through the
  native single-message UI where eligible. Maximum 64 exact selected ranges,
  and the existing total 256 KiB private excerpt size. Too large fails
  `DISTILL_SELECTION_TOO_LARGE`; it is never quietly sliced.
- Do not show model/source status as verified factual knowledge: a prior
  assistant answer is a historical proposed statement. Separate current
  model submission consent and human Wiki review remain mandatory.
- Current task/lease / project / vault / snapshot / selection changes,
  cancellation, expiry or restart invalidate unused selection. Admitted
  private candidates follow existing lifecycle; no retained original
  transcript file. Each exact selected message is re-read at consent and
  later admission checks; no per-message polling.

## Actual pinned native source evidence

The current vendored RC4 `vendor/dsh/packages/core/session/src/session.ts`
Session exposes `seq`, `inheritedEventCount`, `isOwnSeq`, and async
`readEvents(from,to)` returning immutable half-open ranges. The equivalent
`ReadonlySessionData` contract is in
`vendor/dsh/packages/core/session-data/src/data.ts` around the
`ReadonlySessionData` interface. No new call to deprecated synchronous
eventAt/snapshotEvents/ownEvents.

`vendor/dsh/packages/core/session/src/types.ts` defines user-message source
identity (human `source.kind:'user'` vs context injections) and turn,
step, assistant and tool event boundaries. Native chat
`vendor/dsh/packages/client/ui-chat/src/client/conversation-nodes/message.ts`
matches append user events but distinguishes injected context; history
selection admits only direct human source. Native
`assistant.ts` derives finalized assistant nodes from step start and
appended message, and `turn-tail.ts` derives closing text with turn end.
History selection additionally requires its OWN completed turn and step,
a settled appended model assistant message with visible text and no
tool calls/interruption/retry/failed or later tool work. Only canonical
text blocks enter the review. System, developer, injected, tool, reasoning,
binary image, inherited branches and unsafe messages are not returned.

The existing pinned native credential scanner plus conservative marker
checks reject the whole offending message, and the final selected combined
text is scanned again. Scanner failure is fail-closed; this is not a
guarantee of universal secret detection. The exact user preview remains a
second check.

`test/native-message-history.test.mjs` includes actual pinned native
Session.fromData over official ArraySessionData/ReadonlySessionData,
with a completed historical assistant turn established BEFORE any
selection observer. It exercises bounded asynchronous reads, exact
combined digest, no ambient access, hidden/unsafe/inherited omission,
long-turn bound, stale cursor/cancel/revoke and historical completion
revalidation. User identity/content are synthetic; this does not itself
claim full browser/real model operation.
