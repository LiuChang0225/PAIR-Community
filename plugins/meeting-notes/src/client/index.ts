/** Native Pair meeting panel and a capture capsule that survives navigation.
 * @module
 */
import type { Context } from '@deepseek-ai/cordis'
import type { MainPanelId } from '@deepseek-ai/dsh-client-ui-layout/client'
import type {} from '@deepseek-ai/dsh-client-ui-renderer/client'
import type {} from '@deepseek-ai/dsh-client-locale/client'
import type {} from '@deepseek-ai/dsh-client-ui-sidebar/client'
import type {} from '@deepseek-ai/dsh-client-ui-conversation/client'
import type {} from '@deepseek-ai/dsh-api-session-controller/client'
import type {} from '@deepseek-ai/dsh-api-workspace-controller/client'
import type {} from '@deepseek-ai/dsh-client-ui-plugin-manager/client'
import type {} from '@deepseek-ai/dsh-client-ui-session/client'
import type { SessionId } from '@deepseek-ai/dsh-session/types'
import { MeetingController } from './controller.ts'
import { MeetingActivity, MeetingPanelIcon, MeetingWorkspace } from './views.tsx'
import { meetingMarkdown } from './export.ts'
import { en, NS, zh } from './locales.ts'
import type { MeetingInjected } from './types.ts'
import { meetingDraftScope } from './draft.ts'

/** Main panel identity shared by sidebar navigation and the global recording capsule. */
export const MEETING_PANEL = 'pair-meetings' as MainPanelId
/** Required services for native presentation and revision-guarded conversation handoff. */
export const inject = ['slots', 'locale', 'layout', 'sessions', 'conversation', 'uiSession', 'workspaces']

/** Register the workbench without binding capture to its rendered component lifetime.
 * @param ctx - Client plugin owner.
 */
export function apply(ctx: Context): void {
  ctx.effect(() => ctx.locale.register(NS, { zh, en }), 'meeting-notes: dictionaries')
  const controller = new MeetingController()
  ctx.effect(() => {
    void controller.start()
    return () => controller.dispose()
  })
  const t = ctx.locale.bind(NS)
  const face: MeetingInjected = {
    hooks: {
      meetings: controller, panels: ctx.layout.panelInfo,
      meetingScope: meetingDraftScope(ctx.uiSession.adapter.current, ctx.workspaces.list),
    },
    commands: {
      titleFor: controller.titleFor, setTitle: controller.setTitle,
      refresh: controller.refresh, search: controller.search, select: controller.select, record: controller.record,
      pause: controller.pause, stop: controller.stop, save: controller.save, mark: controller.mark,
      retainAction: controller.retainAction,
      summarize: controller.summarize, transcribe: controller.transcribe, cancelTranscription: controller.cancelTranscription,
      remove: controller.remove, recover: controller.recover, exportRecovery: controller.exportRecovery,
      clearRecovery: controller.clearRecovery, exportMarkdown: controller.exportMarkdown, report: controller.report,
      dismissNotice: controller.dismissNotice,
    },
    open: () => { ctx.layout.selectPanel(MEETING_PANEL) },
    back: () => { ctx.layout.selectPanel(null) },
    localSetup: () => {
      const navigation = ctx.get('pluginNavigation')
      if (navigation) navigation.openBundle('@deepseek-ai/dsh-experimental-voice-input-bundle')
      else controller.report('unavailable')
    },
    modelSetup: () => { ctx.layout.selectPanel('settings' as MainPanelId) },
    toDraft: (record) => {
      const current = ctx.uiSession.adapter.current.getSnapshot().key as SessionId | undefined
      const scope = current === undefined ? undefined : ctx.sessions.scope(current)
      if (!scope) { controller.report('noSession'); return }
      const state = ctx.conversation.input.for(scope).state.getSnapshot()
      if (state.phase !== 'plain') { controller.report('busy'); return }
      const text = meetingMarkdown(record)
      const applied = scope.bail(scope, 'slash/input-insert-text', {
        text: state.draft ? text + '\n\n' : text,
        span: { start: 0, end: 0, draftRev: state.draftRev },
      })
      if (applied !== true) { controller.report('unavailable'); return }
      ctx.layout.selectPanel(null)
      controller.added()
    },
  }
  ctx.slots.inject('main', () => ctx.slots.register({ name: 'main', key: MEETING_PANEL,
    locale: NS, inject: () => face }, MeetingWorkspace))
  ctx.slots.inject('sidebar.panellist', () => ctx.slots.register({ name: 'sidebar.panellist',
    id: MEETING_PANEL, label: () => t('title'), locale: NS, inject: () => face }, MeetingPanelIcon))
  ctx.slots.inject('shell.overlay', () => ctx.slots.register({ name: 'shell.overlay',
    id: 'pair-meeting-activity', locale: NS, inject: () => face }, MeetingActivity))
}
