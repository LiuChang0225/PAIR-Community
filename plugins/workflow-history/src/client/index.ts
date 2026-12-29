/** Read-only browser plugin for retired RC4 workflow Conversation records. */

import type { Context as ClientContext } from '@deepseek-ai/cordis'
import type {} from '@deepseek-ai/dsh-client-locale/client'
import type {} from '@deepseek-ai/dsh-client-ui-chat/client'
import type {} from '@deepseek-ai/dsh-client-ui-conversation/client'
import type {} from '@deepseek-ai/dsh-client-ui-renderer/client'
import { WorkflowRunPanel } from './WorkflowRunPanel.tsx'
import { en, ja, es, fr, de, ru, pt, NS, type WorkflowRunKey, zh } from './locales.ts'
import { workflowHistoryDefinition } from './workflow-definition.ts'

declare module '@deepseek-ai/dsh-client-ui-slots/client' {
  interface LocaleNamespaceMap {
    /** Durable workflow-run node copy. */
    workflowHistory: WorkflowRunKey
  }
}

// Browser history only. No Agent, tool registration, model, job, or navigation capability.
export const inject = ['uiConversation', 'slots', 'locale']

export function apply(ctx: ClientContext): void {
  ctx.uiConversation.events.register(workflowHistoryDefinition)
  ctx.effect(() => ctx.locale.register(NS, { zh, en, ja, es, fr, de, ru, pt }), 'pair-workflow-history: dictionaries')
  ctx.slots.inject('conversation.chat.node', () => ctx.slots.register({
    name: 'conversation.chat.node',
    key: 'workflow-history',
    locale: NS,
  }, WorkflowRunPanel))
}
