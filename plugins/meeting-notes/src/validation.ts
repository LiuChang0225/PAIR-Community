/** JSON and durable-record validation; typed in-process calls retain their declared types.
 * @module
 */
import { z } from 'zod'
import type { MeetingId, MeetingRecord } from './types.ts'
import type { SessionId } from '@deepseek-ai/dsh-session/types'
import { handoffStateSchema } from './handoff.ts'

/** Declared meeting failure; callers report its code without exposing its cause. */
export class MeetingError extends Error {
  constructor(readonly code: import('./types.ts').MeetingFailureCode, cause?: unknown) {
    super(code, { cause })
    this.name = 'MeetingError'
  }
}

/** Bounded UUID parser shared by HTTP paths and durable records. */
export const meetingId = z.uuid().transform(value => value as MeetingId)

/** Recording creation input accepted by the public HTTP consumer. */
export const meetingRequest = z.object({
  id: meetingId,
  title: z.string().trim().min(1).max(200),
  mode: z.enum(['meeting', 'microphone']),
  provider: z.enum(['bailian', 'local']),
  language: z.string().min(1).max(32),
}).strict()

const failure = z.enum(['invalid', 'missing', 'conflict', 'limit', 'storage', 'credential',
  'transcription', 'localUnavailable', 'summary', 'interrupted', 'disposed'])
const sentence = z.object({
  id: z.number().int().nonnegative(), startMs: z.number().nonnegative(),
  endMs: z.number().nonnegative(), text: z.string(), final: z.boolean(),
}).strict()

/** Current plugin-owned record format; Session generations remain independently owned. */
const recordFields = z.object({
  schemaVersion: z.literal(1), id: meetingId, title: z.string().min(1).max(200),
  mode: z.enum(['meeting', 'microphone']), provider: z.enum(['bailian', 'local']),
  language: z.string().min(1).max(32), createdAt: z.number().int().nonnegative(),
  revision: z.number().int().nonnegative(), phase: z.enum(['recording', 'paused', 'completed', 'interrupted']),
  transcriptRevision: z.number().int().nonnegative(),
  transcription: z.enum(['running', 'completed', 'failed']), failure: failure.nullable(),
  samples: z.number().int().nonnegative(),
  chunks: z.array(z.object({ sequence: z.number().int().nonnegative(),
    bytes: z.number().int().positive(), sha256: z.string().regex(/^[a-f0-9]{64}$/) }).strict()),
  sentences: z.array(sentence), marks: z.array(z.object({ timeMs: z.number().nonnegative(), label: z.string().max(200) }).strict()),
  notes: z.string(), notesRevision: z.number().int().nonnegative().nullable(),
  summaryState: z.enum(['idle', 'running', 'completed', 'failed']),
  summarySessionId: z.uuid().transform(value => value as SessionId).nullable(),
  notesSessionId: z.uuid().transform(value => value as SessionId).nullable(),
  notesModel: z.object({ provider: z.string(), model: z.string() }).nullable(),
  handoff: handoffStateSchema.optional(),
}).strict()

/** Browser detail parser; chunk digests remain in private Host metadata. */
export const viewSchema = recordFields.omit({ chunks: true }).extend({ nextSequence: z.number().int().nonnegative() })

/** Browser catalog parser with bounded provider identities and no credentials. */
export const catalogSchema = z.object({
  records: z.array(recordFields.pick({
    id: true, title: true, mode: true, provider: true, createdAt: true, phase: true, samples: true, summaryState: true,
  }).extend({
    transcription: recordFields.shape.transcription.optional(), hasTranscript: z.boolean().optional(), hasNotes: z.boolean().optional(),
  })),
  providers: z.array(z.object({ id: z.enum(['bailian', 'local']), ready: z.boolean(), model: z.string() })),
  summaryModel: z.object({ provider: z.string(), model: z.string() }),
  limits: z.object({ maxRecordingSeconds: z.number().positive(), maxChunkBytes: z.number().positive(),
    captureChunkMs: z.number().positive(), maxUploadQueueBytes: z.number().positive(), pollIntervalMs: z.number().positive(),
    requestTimeoutMs: z.number().positive(), summaryTimeoutMs: z.number().positive(), maxResultBytes: z.number().positive() }),
})

/** Full persisted-record parser, including contiguous audio receipts. */
export const recordSchema = recordFields.superRefine((record, ctx) => {
  if (record.chunks.some((chunk, i) => chunk.sequence !== i || chunk.bytes % 2 !== 0)
    || record.chunks.reduce((sum, chunk) => sum + chunk.bytes / 2, 0) !== record.samples
    || record.sentences.some(item => item.endMs < item.startMs)) {
    ctx.addIssue({ code: 'custom', message: 'Inconsistent recording offsets' })
  }
})

/** Parse a persisted record before allowing its ids to address local files.
 * @param value - untrusted disk JSON.
 * @returns one admitted recording.
 */
export function readRecord(value: unknown): MeetingRecord { return recordSchema.parse(value) }
