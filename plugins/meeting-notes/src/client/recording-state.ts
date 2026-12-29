import type { MeetingCatalog, MeetingView } from '../types.ts'
import type { MeetingLocaleKey } from './locales.ts'

type Row = MeetingCatalog['records'][number]

/** Recognition can fail while the microphone and committed PCM remain healthy. */
export function recognitionIssue(record: MeetingView): boolean {
  return record.transcription === 'failed' && (record.failure === 'credential'
    || record.failure === 'localUnavailable' || record.failure === 'transcription')
}

/** A stopped recording must never continue promising live results. */
export function transcriptPlaceholder(record: MeetingView, needsSetup: boolean): MeetingLocaleKey {
  if (record.phase === 'recording' || record.phase === 'paused') {
    return recognitionIssue(record) || needsSetup ? 'audioOnly' : 'transcriptEmpty'
  }
  if (record.transcription === 'running') return 'transcribing'
  if (!record.samples) return 'noAudio'
  if (needsSetup) return record.provider === 'local' ? 'localNotReady' : 'cloudNotReady'
  return record.transcription === 'completed' ? 'noSpeech' : 'retryWhenReady'
}

/** Keep older catalogs usable without implying they contain a transcript. */
export function historyStatus(row: Row): MeetingLocaleKey {
  if (row.phase !== 'completed') return row.phase
  if (row.transcription === 'running') return 'transcribing'
  if (row.summaryState === 'running') return 'summarizing'
  if (row.summaryState === 'failed') return 'minutesFailed'
  if (row.hasNotes ?? (row.summaryState === 'completed')) return 'hasMinutes'
  if (row.hasTranscript) return 'hasTranscript'
  if (!row.samples) return 'noAudio'
  return row.hasTranscript === false ? 'audioOnly' : 'audioSaved'
}

/** The server applies the same busy checks against the live record. */
export function canRemoveRecording(row: Pick<Row, 'phase' | 'summaryState' | 'transcription'>): boolean {
  return row.phase !== 'recording' && row.phase !== 'paused'
    && row.transcription !== 'running' && row.summaryState !== 'running'
}
