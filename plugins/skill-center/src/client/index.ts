/** Native engineering skill management panel and sidebar contribution. @module */
import type { Context } from '@deepseek-ai/cordis'
import type {} from '@deepseek-ai/dsh-client-locale/client'
import type {} from '@deepseek-ai/dsh-client-ui-renderer/client'
import type { MainPanelId } from '@deepseek-ai/dsh-client-ui-layout/client'
import type {} from '@deepseek-ai/dsh-client-ui-sidebar/client'
import type {} from '@deepseek-ai/dsh-api-session-controller/client'
import type {} from '@deepseek-ai/dsh-client-ui-conversation/client'
import { SkillCenterPage } from './SkillCenterPage.tsx'
import { ConnectorIcon, ConnectorPage } from './ConnectorPage.tsx'
import { SkillCenterIcon, SkillCenterToast } from './SkillCenterSurfaces.tsx'
import { SkillCenterController } from './controller.ts'
import { ContributionController } from './contribution/state.ts'
import { insertTaskDraft } from './draft-handoff.ts'
import { createSkillCenterViewStore } from './store.ts'
import { en, zh, type SkillCenterKey } from './locales.ts'
import type { ContentItemId, PairApplicationOpenResult, PairApplicationPanelId } from '../types.ts'

declare module '@deepseek-ai/cordis' {
  interface Context {
    /** Reviewed navigation into the existing content detail; never installs or submits a task. */
    pairSkillNavigation: { open(id: string): boolean }
  }
}

declare module '@deepseek-ai/dsh-client-ui-slots' {
  interface LocaleNamespaceMap {
    /** Engineering content navigation and local installation feedback. */
    'pair-skills': SkillCenterKey
  }
}

/** Services used by the panel, its dictionary, and guarded draft admission. */
export const inject = ['slots', 'locale', 'sessions', 'conversation', 'layout']

/** Register the panel and release its HTTP controller on plugin unload.
 * @param ctx - Browser root context.
 */
export function apply(ctx: Context): void {
  const panelId = 'pair-skills' as MainPanelId
  const connectorsPanelId = 'pair-connectors' as MainPanelId
  ctx.effect(() => ctx.locale.register('pair-skills', { zh, en }), 'pair-skills: dictionaries')
  const controller = new SkillCenterController()
  ctx.effect(() => () => { controller.dispose() }, 'pair-skills: HTTP lifecycle')
  const face = controller.face()
  const contribution = new ContributionController(() => window.localStorage).face()
  const store = createSkillCenterViewStore()
  ctx.slots.inject('main', function* () {
    const instance = store.create()
    const sharedStore: typeof store = { ...store, create: () => instance }
    const connectorInstance = store.create()
    const connectorStore: typeof store = { ...store, create: () => connectorInstance }
    const addToDraft = (text: string) => insertTaskDraft({
      sessions: ctx.sessions, conversation: ctx.conversation, layout: ctx.layout,
    }, text)
    const openApplication = (panelId: PairApplicationPanelId): PairApplicationOpenResult => {
      if (!/^[a-z0-9]+(?:-[a-z0-9]+)*$/.test(panelId) || panelId.length > 96) return 'missing'
      try {
        ctx.layout.selectPanel(panelId)
        return 'opened'
      } catch (error) {
        // A registered application can outlive a failed or removed panel contribution.
        void error
        return 'missing'
      }
    }
    yield ctx.slots.register({
      name: 'main', key: panelId, locale: 'pair-skills', store: sharedStore,
      inject: () => ({
        ...face,
        ...contribution,
        hooks: { ...face.hooks, ...contribution.hooks },
        addToDraft,
        openApplication,
        localize: (text: { en: string; zh: string }) => ctx.locale.resolveText(text),
      }),
    }, SkillCenterPage)
    yield ctx.slots.register({
      name: 'main', key: connectorsPanelId, locale: 'pair-skills', store: connectorStore,
      inject: () => ({ ...face, addToDraft, returnToTask: () => { ctx.layout.selectPanel(null) } }),
    }, ConnectorPage)
    const release = ctx.reflect.provide('pairSkillNavigation', {
      open: (id: string) => {
        if (!/^[a-z0-9]+(?:-[a-z0-9]+)*$/.test(id) || id.length > 96) return false
        instance.actions.clear()
        instance.actions.setView('browse')
        instance.actions.select(id as ContentItemId)
        ctx.layout.selectPanel(panelId)
        return true
      },
    })
    yield () => { void release() }
  })
  ctx.slots.inject('shell.overlay', () => ctx.slots.register({
    name: 'shell.overlay', id: 'pair-skills.notice', locale: 'pair-skills',
    inject: () => ({ hooks: face.hooks, dismissNotice: face.dismissNotice }),
  }, SkillCenterToast))
  ctx.slots.inject('sidebar.panellist', () => ctx.slots.register({
    name: 'sidebar.panellist', id: panelId, order: -10, locale: 'pair-skills', label: () => ctx.locale.bind('pair-skills')('navigationTitle'),
  }, SkillCenterIcon))
  ctx.slots.inject('sidebar.panellist', () => ctx.slots.register({
    name: 'sidebar.panellist', id: connectorsPanelId, order: -9, locale: 'pair-skills', label: () => ctx.locale.bind('pair-skills')('connectorDirectory'),
  }, ConnectorIcon))
}

export { createSkillCenterViewStore }
