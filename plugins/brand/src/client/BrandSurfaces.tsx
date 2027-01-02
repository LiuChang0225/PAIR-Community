/** Original PAIR artwork and bilingual identity, composed through brand slots. */

import type { PropsLocale, PropsRuntime } from '@deepseek-ai/dsh-client-ui-slots/client'
import { useEffect, useSyncExternalStore } from 'react'
import { PAIR_DOCUMENT_TITLE } from '../identity.ts'
import { symbols } from './graphics.ts'
import { lockupBox, seal, sealBox, turn, word, wordPosition } from '../signature.ts'
import css from './BrandSurfaces.module.css'

/** Props of the compact sidebar mark. */
export type PairSidebarMarkProps = PropsRuntime<'sidebar.brand.mark'>
/** Props of the complete empty-session identity. */
export type PairHeroBrandProps = PropsRuntime<'conversation.hero.identity'> & PropsLocale<'pair-brand'> & {
  launchers: {
    subscribe(notify: () => void): () => void
    panels(): string
    open(panel: string): void
  }
}

const TASKS = [
  ['pair-skills', 'hero.skills', symbols.layers],
  ['pair-meetings', 'hero.meetings', symbols.audio],
  ['pair-kb-lite', 'hero.knowledge', symbols.book],
] as const

/** Use one SVG coordinate system to retain the alignment at fractional zoom. */
function Emblem({ lockup = false, cut = 'master' }: { lockup?: boolean; cut?: keyof typeof seal }) {
  return <svg className={css.emblem} viewBox={lockup ? lockupBox : sealBox} aria-hidden="true" focusable="false">
    <path fill="currentColor" d={seal[cut]} />
    <path fill="var(--pair-green)" transform={turn} d={seal[cut]} />
    {lockup && <g transform={wordPosition}>
      <path fill="currentColor" d={word.pr} />
      <path fill="var(--pair-green)" d={word.ai} />
    </g>}
  </svg>
}

export function PairSidebarMark({ size }: PairSidebarMarkProps) {
  return <span className={css.mark} style={{ width: size, height: size }} data-pair-brand="sidebar-mark">
    <Emblem cut={size <= 20 ? 'micro' : 'compact'} />
  </span>
}

export function PairSidebarName({ t }: PropsLocale<'pair-brand'>) {
  return <span className={css.lockup} role="img" aria-label={t('sidebar.name')} data-pair-brand="sidebar-lockup">
    <Emblem lockup cut="compact" />
  </span>
}

/** Leave the editor, shortcuts and workspace controls under their native owners. */
export function PairHeroBrand({ t, launchers }: PairHeroBrandProps) {
  const available = useSyncExternalStore(launchers.subscribe, launchers.panels).split(' ')
  const tasks = TASKS.filter(([panel]) => available.includes(panel))
  return <>
    <header className={css.hero} aria-label={t('hero.aria')} data-pair-brand="hero">
      <Emblem />
      <h1>{t('hero.prompt')}</h1>
    </header>
    {tasks.length > 0 && <nav className={css.tasks} aria-label={t('hero.actions')}>
      {tasks.map(([panel, label, path]) =>
        <button type="button" key={panel} data-pair-task={panel} onClick={() => launchers.open(panel)}>
          <svg viewBox="0 0 24 24" width="17" height="17" fill="none" stroke="currentColor"
              strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d={path} /></svg>
          {t(label)}
        </button>)}
    </nav>}
  </>
}

/**
 * Project the selected conversation title using the PAIR product name.
 * @param props - standard Session and active-panel selectors.
 * @returns the title projection, with no visible DOM.
 */
export function PairDocumentTitle({ useSessions, usePanelInfo }: PropsRuntime<'shell.document-title'>) {
  const conversation = usePanelInfo(info => info.activePanelId === null)
  const title = useSessions(state => {
    const session = Object.values(state.byId).find(value => (value.retainedBy.mainView ?? 0) > 0)
    return conversation ? session?.title : undefined
  })
  useEffect(() => {
    document.title = title === undefined ? PAIR_DOCUMENT_TITLE : `${title} — ${PAIR_DOCUMENT_TITLE}`
  }, [title])
  return null
}
