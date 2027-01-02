/** PAIR design selection in the existing native General preferences. */
import { useId, useRef, useState, useSyncExternalStore } from 'react'
import type { PropsLocale, PropsRuntime } from '@deepseek-ai/dsh-client-ui-slots/client'
import type {} from '@deepseek-ai/dsh-client-ui-settings/client'
import css from './AppearanceSettings.module.css'

/** Structural projection of the optional PAIR layout capability. */
export interface AppearanceSettingsSource {
  getSnapshot(): {
    readonly active: { readonly id: string }
    readonly choices: readonly { readonly id: string; readonly label: string }[]
    readonly unavailable?: boolean
  }
  subscribe(listener: () => void): () => void
  select(id: string): void
}

/** Same semantic tokens and compact row as neighboring native preferences.
 * The UA-native select retains platform keyboard and accessibility behavior.
 * No remote installation, permission, or session action is exposed here. */
export function AppearanceSettings({ appearance, t }: PropsRuntime<'settings.general.item'> &
  PropsLocale<'pair-brand'> & { appearance: AppearanceSettingsSource }) {
  const snapshot = useSyncExternalStore(appearance.subscribe, appearance.getSnapshot)
  const id = useId()
  const select = useRef<HTMLSelectElement>(null)
  const [failed, setFailed] = useState(false)
  const choose = (value: string) => {
    try {
      appearance.select(value)
      setFailed(false)
    } catch {
      // A contributor can be disposed while the platform picker is open.
      // Keep the authoritative snapshot; never activate or install by id.
      setFailed(true)
    }
  }
  return <div className={css.row} data-pair-settings="design">
    <div className={css.controls}>
      <div className={css.copy}>
        <label htmlFor={id} className={css.title}>{t('design.title')}</label>
        <div id={id + '-description'} className={css.description}>{t('design.description')}</div>
      </div>
      <select ref={select} id={id} className={css.selector} value={snapshot.active.id}
        aria-describedby={id + '-description'}
        onChange={event => { choose(event.currentTarget.value) }}>
        {snapshot.choices.map(choice => <option key={choice.id} value={choice.id}>{choice.label}</option>)}
      </select>
    </div>
    {snapshot.unavailable && <div className={css.fallback}>
      <span role="status" aria-label={t('design.availability')}>{t('design.unavailable')}</span>
      <button type="button" className={css.reset} onClick={() => {
        // Explicitly forget a missing saved choice even if PAIR is already shown.
        select.current?.focus()
        choose('pair-default')
      }}>{t('design.reset')}</button>
    </div>}
    {failed && <div className={css.description} role="alert">{t('design.error')}</div>}
  </div>
}
