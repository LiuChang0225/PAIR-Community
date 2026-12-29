/** Versioned action JSON and exact recording-evidence checks for SC-MEETING.
 * @module
 */
import { z } from 'zod'
import type { MeetingAction, MeetingActionAcknowledgment, MeetingActionContent, MeetingActionId, MeetingActionReceipt, MeetingActionRequest, MeetingConsumerId, MeetingHandoff, MeetingHandoffFailure, MeetingReceiptId, MeetingRecord, MeetingSourceVersion } from './types.ts'

/** Typed invalid input, stale version, missing source, or uncommitted storage failure. */
export class MeetingHandoffError extends Error {
  constructor(readonly failure: MeetingHandoffFailure, cause?: unknown) {
    super(`${failure.code}:${failure.reason}`, { cause })
    this.name = 'MeetingHandoffError'
  }
}

/** Wire parser for the typed failures returned by the authenticated action routes. */
export const handoffFailureSchema = z.union([
  z.object({ code: z.literal('invalid'), reason: z.literal('schema') }).strict(),
  z.object({ code: z.literal('conflict'), reason: z.enum(['sourceVersion', 'actionVersion', 'receipt']) }).strict(),
  z.object({ code: z.literal('unavailable'), reason: z.enum(['meeting', 'actions', 'source', 'evidence']) }).strict(),
  z.object({ code: z.literal('storage'), reason: z.literal('commit') }).strict(),
  z.object({ code: z.literal('limit'), reason: z.literal('content') }).strict(),
])

const version = z.number().int().nonnegative().max(Number.MAX_SAFE_INTEGER)
const phrase = z.string().min(1)
/** UUID parser for an explicit action identity, independent of its text. */
export const meetingActionId = z.uuid().transform(value => value as MeetingActionId)
const sourceVersion = z.object({ meetingRevision: version, transcriptRevision: version, minutesVersion: version }).strict()
const acknowledgmentSchema = z.object({
  actionId: meetingActionId, actionVersion: version.refine(value => value > 0),
  consumerId: phrase.transform(value => value as MeetingConsumerId), receiptId: phrase.transform(value => value as MeetingReceiptId),
}).strict()
/** Wire and durable parser for Office's recorded consumer declaration. */
export const actionReceiptSchema = acknowledgmentSchema.extend({ source: sourceVersion, recordedAt: version })
const evidence = z.object({
  sentenceId: version, startMs: z.number().nonnegative(), endMs: z.number().nonnegative(), text: phrase,
}).strict().refine(item => item.endMs >= item.startMs)
const contentFields = {
  description: phrase, assignee: phrase.nullable(), due: phrase.nullable(),
  evidence: z.array(evidence).min(1),
}
const explicit = { kind: z.enum(['assignment', 'commitment']), uncertainty: z.null() }
const uncertain = { kind: z.literal('uncertain'), uncertainty: phrase }

function contentValid(item: MeetingActionContent): boolean {
  const text = item.evidence.map(sentence => sentence.text).join('\n')
  return (item.assignee === null || text.includes(item.assignee))
    && (item.due === null || text.includes(item.due))
    && new Set(item.evidence.map(sentence => sentence.sentenceId)).size === item.evidence.length
}

const requestFields = z.object({ ...contentFields, id: meetingActionId, expectedVersion: version, source: sourceVersion }).strict()
const requestSchema = z.discriminatedUnion('kind', [requestFields.extend(explicit), requestFields.extend(uncertain)]).refine(contentValid)
const actionFields = z.object({ ...contentFields,
  id: meetingActionId, version: version.refine(value => value > 0), source: sourceVersion,
  transfer: z.enum(['pending', 'acknowledged']), receipt: actionReceiptSchema.nullable(),
}).strict()
const actionSchema = z.discriminatedUnion('kind', [actionFields.extend(explicit), actionFields.extend(uncertain)]).refine(contentValid)
  .refine(action => action.transfer === 'pending' ? action.receipt === null : action.receipt !== null
    && action.receipt.actionId === action.id && action.receipt.actionVersion === action.version
    && action.receipt.source.meetingRevision === action.source.meetingRevision
    && action.receipt.source.transcriptRevision === action.source.transcriptRevision
    && action.receipt.source.minutesVersion === action.source.minutesVersion)

/** Optional recording extension; source changes can leave actions stale until explicitly reviewed. */
export const handoffStateSchema = z.object({
  schemaVersion: z.literal(1), minutesVersion: version, actions: z.array(actionSchema),
}).strict().refine(state => new Set(state.actions.map(action => action.id)).size === state.actions.length)

function sameSentence(a: z.infer<typeof evidence>, b: z.infer<typeof evidence>): boolean {
  return a.sentenceId === b.sentenceId && a.startMs === b.startMs && a.endMs === b.endMs && a.text === b.text
}

/** Parse an explicit review request at a JSON boundary.
 * @param value - untrusted action input; assignee and due are exact source phrases or null.
 * @returns the admitted request; invalid fields or classifications throw MeetingHandoffError.
 */
export function parseMeetingActionRequest(value: unknown): MeetingActionRequest {
  const result = requestSchema.safeParse(value)
  if (!result.success) throw new MeetingHandoffError({ code: 'invalid', reason: 'schema' }, result.error)
  return result.data
}

/** Parse a consumer's declaration of durable acceptance; no personal state is read here.
 * @param value - untrusted receipt identity and exact retained action version.
 * @returns the explicit acknowledgment request, or a typed invalid-input failure.
 */
export function parseMeetingActionAcknowledgment(value: unknown): MeetingActionAcknowledgment {
  const result = acknowledgmentSchema.safeParse(value)
  if (!result.success) throw new MeetingHandoffError({ code: 'invalid', reason: 'schema' }, result.error)
  return result.data
}

/** Parse Office's recorded declaration at a JSON boundary.
 * @param value - untrusted receipt payload; caller verifies the expected action and consumer identities.
 * @returns its typed identity, version and source, or a typed invalid-input failure.
 */
export function parseMeetingActionReceipt(value: unknown): MeetingActionReceipt {
  const result = actionReceiptSchema.safeParse(value)
  if (!result.success) throw new MeetingHandoffError({ code: 'invalid', reason: 'schema' }, result.error)
  return result.data
}

/** Parse a version-1 export and resolve every action citation against its included source sentences.
 * @param value - untrusted exported JSON.
 * @returns internally consistent pending material; invalid or unresolved evidence throws MeetingHandoffError.
 */
export function parseMeetingHandoff(value: unknown): MeetingHandoff {
  const result = z.object({
    schemaVersion: z.literal(1), meetingId: z.uuid(),
    source: sourceVersion.extend({ sentences: z.array(evidence).min(1) }),
    actions: z.array(actionSchema).min(1), transfer: z.enum(['pending', 'acknowledged']),
  }).strict().safeParse(value)
  if (!result.success) throw new MeetingHandoffError({ code: 'invalid', reason: 'schema' }, result.error)
  const handoff = result.data
  if (handoff.transfer !== (handoff.actions.every(action => action.transfer === 'acknowledged') ? 'acknowledged' : 'pending')
    || new Set(handoff.actions.map(action => action.id)).size !== handoff.actions.length
    || new Set(handoff.source.sentences.map(sentence => sentence.sentenceId)).size !== handoff.source.sentences.length) {
    throw new MeetingHandoffError({ code: 'invalid', reason: 'schema' })
  }
  for (const action of handoff.actions) {
    if (action.source.meetingRevision > handoff.source.meetingRevision
      || action.source.transcriptRevision !== handoff.source.transcriptRevision
      || action.source.minutesVersion !== handoff.source.minutesVersion) {
      throw new MeetingHandoffError({ code: 'conflict', reason: 'sourceVersion' })
    }
    if (action.evidence.some(ref => !handoff.source.sentences.some(sentence => sameSentence(ref, sentence)))) {
      throw new MeetingHandoffError({ code: 'unavailable', reason: 'evidence' })
    }
  }
  return { ...handoff, meetingId: handoff.meetingId as MeetingHandoff['meetingId'] }
}

/** Resolve a retained record's current source versions.
 * @param record - committed recording metadata.
 * @returns its independently counted minutes version and existing record/transcript revisions.
 */
export function meetingSourceVersion(record: MeetingRecord): MeetingSourceVersion {
  return { meetingRevision: record.revision, transcriptRevision: record.transcriptRevision,
    minutesVersion: record.handoff?.minutesVersion ?? 0 }
}

/** Check exact final recording sentences before an action can be persisted or exported.
 * @param record - authoritative committed recording.
 * @param refs - original full-sentence citations supplied by the reviewer.
 */
export function requireMeetingEvidence(record: MeetingRecord, refs: MeetingAction['evidence']): void {
  if (!refs.length || refs.some((ref) => {
    const matches = record.sentences.filter(sentence => sentence.id === ref.sentenceId)
    const sentence = matches[0]
    return matches.length !== 1 || !sentence?.final
      || !sameSentence(ref, { sentenceId: sentence.id, ...sentence }) || ref.endMs > record.samples / 16
  })) {
    throw new MeetingHandoffError({ code: 'unavailable', reason: 'evidence' })
  }
}
