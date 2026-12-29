/** Insert a reviewed engineering task through the Conversation input event. @module */
import type { ISessions } from '@deepseek-ai/dsh-api-session-controller/client'
import type { IConversation } from '@deepseek-ai/dsh-client-ui-conversation/client'
import type { ILayout } from '@deepseek-ai/dsh-client-ui-layout/client'

/** Draft admission result; no outcome sends a message. */
export type DraftResult = 'added' | 'no-session' | 'busy' | 'unavailable'

/** Prepend task text while preserving attachments, reference chips, and the revision guard.
 * @param services - Existing selection, input, and navigation services.
 * @param text - Reviewed task text containing the installed capability name.
 * @returns Admission result; navigation changes only after the editor accepts the text.
 */
export function insertTaskDraft(services: {
  sessions: Pick<ISessions, 'list' | 'scope'>
  conversation: Pick<IConversation, 'input'>
  layout: Pick<ILayout, 'selectPanel'>
}, text: string): DraftResult {
  const selected = Object.values(services.sessions.list.getSnapshot().byId)
    .find(row => (row.retainedBy.mainView ?? 0) > 0)
  const scope = selected === undefined ? undefined : services.sessions.scope(selected.id)
  if (scope === undefined) return 'no-session'
  const draft = services.conversation.input.for(scope).state.getSnapshot()
  if (draft.phase !== 'plain') return 'busy'
  if (scope.bail(scope, 'slash/input-insert-text', {
    text: draft.draft.length === 0 ? text : `${text}\n\n`,
    span: { start: 0, end: 0, draftRev: draft.draftRev },
  }) !== true) return 'unavailable'
  services.layout.selectPanel(null)
  return 'added'
}
