/** Complete wire projections shared by Provider responses and action admission budgets. @module */
import type { MeetingActionEvidence, MeetingHandoff, MeetingRecord, MeetingView } from './types.ts'
import { meetingSourceVersion } from './handoff.ts'

/** Project committed recording detail without private chunk receipts.
 * @param record - retained recording metadata.
 * @returns the exact public detail serialized by the recording HTTP route.
 */
export function meetingView(record: MeetingRecord): MeetingView {
  const { chunks, ...publicRecord } = record
  return { ...publicRecord, nextSequence: chunks.length }
}

/** Project the complete action export; the Provider validates source currency before publishing it.
 * @param record - retained metadata or a proposed action/receipt commit.
 * @returns all retained actions and their unique original sentence references.
 */
export function meetingHandoff(record: MeetingRecord): MeetingHandoff {
  const actions = record.handoff?.actions ?? []
  const sentences = new Map<number, MeetingActionEvidence>()
  for (const action of actions) {
    for (const sentence of action.evidence) sentences.set(sentence.sentenceId, sentence)
  }
  return { schemaVersion: 1, meetingId: record.id,
    source: { ...meetingSourceVersion(record), sentences: [...sentences.values()] }, actions,
    transfer: actions.every(action => action.transfer === 'acknowledged') ? 'acknowledged' : 'pending' }
}
