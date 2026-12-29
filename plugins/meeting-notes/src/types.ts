/** Meeting records shared by the Host and native Client.
 * @module
 */
import type { Branded } from '@deepseek-ai/dsh-brand'
import type { SessionId } from '@deepseek-ai/dsh-session/types'

/** Opaque identity of one locally retained recording. */
export type MeetingId = Branded<'MeetingId'>

/** Caller-issued action identity, retained independently of wording or array order. */
export type MeetingActionId = Branded<'MeetingActionId'>

/** Consumer-owned identity and durable receipt key; Office does not verify personal storage. */
export type MeetingConsumerId = Branded<'MeetingConsumerId'>
/** Opaque durable acceptance declaration issued by the consumer. */
export type MeetingReceiptId = Branded<'MeetingReceiptId'>

/** Versions of the retained meeting material used to review an action. */
export interface MeetingSourceVersion {
  meetingRevision: number
  transcriptRevision: number
  minutesVersion: number
}

/** Complete final sentence on the original recording clock; no inferred speaker identity. */
export interface MeetingActionEvidence {
  sentenceId: number
  startMs: number
  endMs: number
  text: string
}

/** Explicit reviewer classification; names and dates are quoted source phrases or unknown. */
export type MeetingActionContent = {
  description: string
  assignee: string | null
  due: string | null
  evidence: MeetingActionEvidence[]
} & ({ kind: 'assignment' | 'commitment'; uncertainty: null } | { kind: 'uncertain'; uncertainty: string })

/** One compare-and-set action write; version zero creates the caller-issued identity. */
export type MeetingActionRequest = MeetingActionContent & {
  id: MeetingActionId
  expectedVersion: number
  source: MeetingSourceVersion
}

/** A durable reviewed action; pending does not acknowledge personal work-item acceptance. */
export type MeetingAction = MeetingActionContent & {
  id: MeetingActionId
  version: number
  source: MeetingSourceVersion
  transfer: 'pending' | 'acknowledged'
  receipt: MeetingActionReceipt | null
}

/** Consumer declaration sent only after its own item and receipt have committed. */
export interface MeetingActionAcknowledgment {
  actionId: MeetingActionId
  actionVersion: number
  consumerId: MeetingConsumerId
  receiptId: MeetingReceiptId
}

/** Office's durable record of a consumer declaration, rather than verification of personal storage. */
export interface MeetingActionReceipt extends MeetingActionAcknowledgment {
  source: MeetingSourceVersion
  recordedAt: number
}

/** Optional extension of recording format 1; legacy minutes start at version zero. */
export interface MeetingHandoffState {
  schemaVersion: 1
  minutesVersion: number
  actions: MeetingAction[]
}

/** Versioned export with the actual cited sentences, without audio paths or personal storage. */
export interface MeetingHandoff {
  schemaVersion: 1
  meetingId: MeetingId
  source: MeetingSourceVersion & { sentences: MeetingActionEvidence[] }
  actions: MeetingAction[]
  /** Pending while any retained action lacks a recorded consumer declaration. */
  transfer: 'pending' | 'acknowledged'
}

/** Expected handoff failures; failed persistence never publishes an in-memory action. */
export type MeetingHandoffFailure =
  | { code: 'invalid'; reason: 'schema' }
  | { code: 'conflict'; reason: 'sourceVersion' | 'actionVersion' | 'receipt' }
  | { code: 'unavailable'; reason: 'meeting' | 'actions' | 'source' | 'evidence' }
  | { code: 'storage'; reason: 'commit' }
  | { code: 'limit'; reason: 'content' }

/** Safe failure identity localized by the receiving Client. */
export type MeetingFailureCode = 'invalid' | 'missing' | 'conflict' | 'limit' | 'storage'
  | 'credential' | 'transcription' | 'localUnavailable' | 'summary' | 'interrupted' | 'disposed'

/** One provisional or committed ASR sentence on the recording clock. */
export interface MeetingSentence {
  id: number
  startMs: number
  endMs: number
  text: string
  final: boolean
}

/** One committed, idempotently addressed PCM chunk. */
export interface MeetingChunk {
  sequence: number
  bytes: number
  sha256: string
}

/** One user-owned recording, transcript revision, and editable minutes. */
export interface MeetingRecord {
  schemaVersion: 1
  id: MeetingId
  title: string
  mode: 'meeting' | 'microphone'
  provider: 'bailian' | 'local'
  language: string
  createdAt: number
  revision: number
  transcriptRevision: number
  phase: 'recording' | 'paused' | 'completed' | 'interrupted'
  transcription: 'running' | 'completed' | 'failed'
  failure: MeetingFailureCode | null
  samples: number
  chunks: MeetingChunk[]
  sentences: MeetingSentence[]
  marks: { timeMs: number; label: string }[]
  notes: string
  notesRevision: number | null
  summaryState: 'idle' | 'running' | 'completed' | 'failed'
  /** Most recent admitted summary attempt, including failed attempts. */
  summarySessionId: SessionId | null
  /** Persisted Session for the last successfully generated minutes. */
  notesSessionId: SessionId | null
  /** Model selected for the last successfully generated minutes. */
  notesModel: { provider: string; model: string } | null
  /** Absent on legacy records; action identities are created only by explicit retained writes. */
  handoff?: MeetingHandoffState | undefined
}

/** Deployment limits and independent cloud/local transcription configuration. */
export interface Config {
  /** Absolute recording directory, exclusively owned by one loaded Host writer. */
  dataDir: string
  /** Fun-ASR WebSocket endpoint for the selected business workspace and region. */
  bailianUrl: string
  /** Cloud streaming ASR model identity. */
  bailianModel: string
  /** Host credential reference; the browser receives readiness only. */
  credentialRef: string
  /** Prepared provider identity in the local speech service. */
  localProvider: string
  /** Maximum admitted audio duration in seconds. */
  maxRecordingSeconds: number
  /** Maximum bytes in one PCM16 upload. */
  maxChunkBytes: number
  /** Maximum retained recording count; history is never evicted implicitly. */
  maxRecords: number
  /** Maximum transcript characters and complete minutes input characters. */
  maxTranscriptChars: number
  /** Maximum accepted minutes answer characters. */
  maxNotesChars: number
  /** Maximum HTTP detail or ASR frame bytes. */
  maxResultBytes: number
  /** Deadline in milliseconds for acquisition, requests and final recognition drain. */
  requestTimeoutMs: number
  /** Deadline in milliseconds for one owned minutes turn. */
  summaryTimeoutMs: number
  /** Maximum local utterance duration before inference. */
  localSegmentSeconds: number
  /** Silence duration in seconds that ends a local utterance. */
  localSilenceSeconds: number
  /** Normalized RMS threshold for local utterance activity. */
  localSpeechThreshold: number
  /** Milliseconds of PCM per browser worklet message. */
  captureChunkMs: number
  /** Maximum queued PCM bytes before capture stops with a visible limit. */
  maxUploadQueueBytes: number
  /** Milliseconds between browser catalog and detail observations. */
  pollIntervalMs: number
}

/** Explicit source mode and provider selection for a new recording. */
export interface MeetingRequest {
  id: MeetingId
  title: string
  mode: MeetingRecord['mode']
  provider: MeetingRecord['provider']
  language: string
}

/** Browser-safe catalog; credentials and private paths never enter it. */
export interface MeetingCatalog {
  records: Array<Pick<MeetingRecord, 'id' | 'title' | 'mode' | 'provider' | 'createdAt' | 'phase' | 'samples' | 'summaryState'> & {
    /** Optional when connecting to a host that predates transcript status in the catalog. */
    transcription?: MeetingRecord['transcription'] | undefined
    hasTranscript?: boolean | undefined
    hasNotes?: boolean | undefined
  }>
  providers: { id: 'bailian' | 'local'; ready: boolean; model: string }[]
  summaryModel: { provider: string; model: string }
  limits: Pick<Config, 'maxRecordingSeconds' | 'maxChunkBytes' | 'captureChunkMs' | 'maxUploadQueueBytes' | 'pollIntervalMs' | 'requestTimeoutMs' | 'summaryTimeoutMs' | 'maxResultBytes'>
}

/** Browser detail without private chunk hashes or filesystem names. */
export type MeetingView = Omit<MeetingRecord, 'chunks'> & { nextSequence: number }

/** An owned recognizer whose completion includes pending sentence callbacks. */
export interface MeetingTranscriber {
  /** Admit audio to the recognizer.
   * @param bytes - mono PCM16 at 16 kHz.
   * @returns after admission or transport delivery.
   */
  push(bytes: Uint8Array): Promise<void>
  /** Drain final recognition results.
   * @returns after the final audio is recognized and the recognizer closes.
   */
  finish(): Promise<void>
  /** Cancel and join owned recognition resources.
   * @returns after cancellation has closed or drained owned resources.
   */
  dispose(): Promise<void>
}
