// @vitest-environment jsdom
// Actual layout, brand, renderer, native GeneralGroup, theme and client-store.
// The editor Session and the surrounding settings owner are synthetic seats.
import { useEffect, useState } from 'react'
import { describe, it, expect, vi } from 'vitest'
import { act, fireEvent, screen } from '@testing-library/react'
import { Context } from '@deepseek-ai/cordis'
import ShortcutsService from '@deepseek-ai/dsh-client-shortcuts/client'
import { createSnapshotStore } from '@deepseek-ai/dsh-client-store'
import { stubConfigForm, syncedConfig } from '@deepseek-ai/dsh-client-test-runtime'
import { createClientModuleSystem } from '@deepseek-ai/dsh-client-modules/client'
import * as Renderer from '@deepseek-ai/dsh-client-ui-renderer/client'
import { renderSessionArea } from '@deepseek-ai/dsh-client-ui-session/src/client/session-provider.tsx'
import { LocaleRuntime } from '@deepseek-ai/dsh-client-locale/client'
import { apply as applyTheme, inject as themeInject } from '@deepseek-ai/dsh-client-ui-theme/client'
import * as Layout from '@deepseek-ai/dsh-client-ui-layout/client'
import * as Brand from '@pair/brand/client'
import { GeneralGroup } from '@deepseek-ai/dsh-client-ui-settings-general/src/client/GeneralGroup.tsx'

declare module '@deepseek-ai/dsh-client-ui-slots/client' {
  interface SlotMap {
    'pair.selector.probe.session': { kind: 'single'; scope: 'session' }
  }
}

const key = 'pair-native-appearance-v1'
const saved = () => JSON.parse(localStorage.getItem(key)!)

describe('PAIR native presentation settings', () => {
  it.each([false, true])('selects only registered designs through actual General preferences (forget cold choice: %s)', async (forgetCold) => {
    const root = new Context()
    const container = document.createElement('div'); document.body.append(container)
    const attached: { dispose(): Promise<void> | void }[] = []
    let unmount: (() => void) | undefined
    vi.stubGlobal('ResizeObserver', class { observe() {} disconnect() {} })
    vi.spyOn(HTMLElement.prototype, 'getBoundingClientRect').mockImplementation(() => ({
      width: 1280, height: 800, x: 0, y: 0, top: 0, left: 0, right: 1280, bottom: 800,
      toJSON: () => ({}),
    }))
    // Exact browser-local saved value, read by the native persisted SnapshotStore
    // at a fresh client start. No user profile or account state.
    localStorage.setItem(key, JSON.stringify('test-two'))
    const target = { mode: 'queue' as const, pendingQueue: [], load: () => {},
      create: (options: any) => createClientModuleSystem(target, { id: 'bootstrap', exports: {} }, options) }
    try {
      root.reflect.provide('modules', target.create({ boot: { rev: '0', entries: [], batches: [] }, staticModules: [] }))
      await root.plugin({ inject: [...Renderer.inject], apply: Renderer.apply }).await()
      const slots = root.get('slots')!
      const locale = new LocaleRuntime(root, undefined, { languages: ['en'] })
      root.provide('locale', locale)
      slots.installLocale(locale)
      await root.plugin(ShortcutsService, syncedConfig({})).await()
      root.provide('remote', { $on: () => () => {} } as never)
      root.provide('configForms', { developerTools: { enabled: createSnapshotStore(true) }, get: () => stubConfigForm().scope } as never)
      await root.plugin({ inject: themeInject, apply: applyTheme }).await()
      const list = createSnapshotStore({ byId: {} })
      root.provide('sessions', { list } as never)
      slots.provideRoot({ hooks: { sessions: list } } as never)
      const sessionId = 'pair-selector-synthetic-session'
      const binding = { key: sessionId, ctx: root, hooks: {}, keyedHooks: {}, props: { sessionId } }
      const current = { getSnapshot: () => binding, subscribe: () => () => {} }
      slots.installScope('session', { current, bindingSource: () => current, renderArea: renderSessionArea } as never)
      await root.plugin({ inject: [...Layout.inject], apply: Layout.apply }).await()
      const layout = root.get('layout')!, appearance = layout.appearance!
      const nativeEntry = slots.entries('root')[0]!
      let mounts = 0, unmounts = 0
      function FixtureSession({ sessionId: id }: { sessionId: string }) {
        const [draft, setDraft] = useState('')
        useEffect(() => { mounts++; return () => { unmounts++ } }, [])
        return <textarea data-probe-session={id} aria-label="Synthetic native scoped draft" value={draft} onChange={e => setDraft(e.currentTarget.value)} />
      }
      slots.register({ name: 'main', key: 'conversation', children: {
        'pair.selector.probe.session': { kind: 'single', scope: 'session' },
      } }, ({ renderSlot }) => <>{renderSlot('pair.selector.probe.session', {})}</>)
      slots.register({ name: 'pair.selector.probe.session' }, FixtureSession as never)
      // Normal Host-projected favicon path; jsdom does not implement link.sizes.
      const icon = document.createElement('link')
      icon.setAttribute('data-dsh-boot-brand-favicon', '')
      icon.setAttribute('href', '/pair/tab-light.png')
      document.head.append(icon)
      const brand = root.plugin({ inject: Brand.inject, apply: Brand.apply })
      attached.push(brand); await brand.await()
      // Actual native GeneralGroup renders its owned item slot. The overlay
      // is a synthetic settings host seat, not a fake copy of the selector.
      const mountGeneral = () => root.plugin({ inject: ['slots'], apply(ctx: Context) {
        ctx.slots.inject('shell.overlay', () => ctx.slots.register({
          name: 'shell.overlay', id: 'settings-host-probe',
          children: { 'settings.general.group': { kind: 'list', scope: 'root' } },
        }, ({ renderSlot }) => <section aria-label="Native preferences">{renderSlot('settings.general.group', {})}</section>))
        ctx.slots.inject('settings.general.group', () => ctx.slots.register({
          name: 'settings.general.group', id: 'general',
          children: { 'settings.general.item': { kind: 'list', scope: 'root' } },
        }, GeneralGroup))
      } })
      let owner = mountGeneral()
      attached.push(owner); await owner.await()
      await act(async () => { unmount = root.get('uiRenderer')!.mount(container) })
      const selection = () => screen.getByRole('combobox', { name: 'Design' }) as HTMLSelectElement
      const options = () => [...selection().options].map(option => [option.value, option.text])
      const getFallback = () => screen.queryByRole('status', { name: 'Design availability' })
      expect(selection().value).toBe('pair-default')
      expect(options()).toEqual([['pair-default', 'PAIR']])
      expect(getFallback()?.textContent).toContain('unavailable')
      expect(saved()).toBe('test-two')
      if (forgetCold) {
        fireEvent.click(screen.getByRole('button', { name: 'Use PAIR' }))
        expect(getFallback()).toBeNull()
        expect(saved()).toBe('pair-default')
        expect(document.activeElement).toBe(selection())
      }
      const draft = screen.getByRole('textbox', { name: 'Synthetic native scoped draft' }) as HTMLTextAreaElement
      fireEvent.change(draft, { target: { value: 'same unsent scoped draft' } })
      const stable = () => {
        expect(root.get('layout')).toBe(layout)
        expect(slots.entries('root')[0]).toBe(nativeEntry)
        expect(draft.dataset.probeSession).toBe(sessionId)
        expect(screen.getByRole('textbox', { name: 'Synthetic native scoped draft' })).toBe(draft)
        expect(draft.value).toBe('same unsent scoped draft')
        expect([mounts, unmounts]).toEqual([1, 0])
      }
      const make = (id: string, label: string, navigation: 'column' | 'drawer') =>
        root.plugin({ inject: ['layout'], apply(ctx: Context) {
          ctx.effect(() => ctx.layout.appearance!.register({
            id, label, contractVersion: 1, tokens: {}, navigation, canvasInset: 8,
          }))
        } })
      let one = make('test-one', 'One', 'column')
      attached.push(one); await act(async () => { await one.await() })
      expect(selection().value).toBe('pair-default')
      expect(Boolean(getFallback())).toBe(!forgetCold)
      const two = make('test-two', 'Two', 'drawer')
      attached.push(two); await act(async () => { await two.await() })
      expect(selection().value).toBe(forgetCold ? 'pair-default' : 'test-two')
      expect(options()).toEqual([['pair-default','PAIR'], ['test-one','One'], ['test-two','Two']])
      expect(getFallback()).toBeNull()
      expect(saved()).toBe(forgetCold ? 'pair-default' : 'test-two')
      if (forgetCold) fireEvent.change(selection(), { target: { value: 'test-two' } })
      stable()
      const theme = root.get('theme')!
      const before = theme.getTheme().preference
      const storage = () => Object.fromEntries(Object.keys(localStorage).sort().map(k => [k, localStorage.getItem(k)]))
      const beforeStorage = storage()
      const chooser = selection()
      chooser.focus()
      expect(document.activeElement).toBe(chooser)
      // UA-native select has its own keyboard control. jsdom cannot show
      // the picker UI; dispatch the normal committed change while focused.
      fireEvent.change(chooser, { target: { value: 'test-one' } })
      expect(selection()).toBe(chooser)
      expect(document.activeElement).toBe(chooser)
      expect(saved()).toBe('test-one')
      expect(storage()).toEqual({ ...beforeStorage, [key]: JSON.stringify('test-one') })
      expect(document.body.dataset.pairAppearance).toBe('test-one')
      expect(theme.getTheme().preference).toBe(before)
      expect(appearance.getSnapshot().active.id).toBe('test-one')
      stable()
      // Actual native color-mode row is separate, with a different write.
      fireEvent.click(screen.getByRole('button', { name: 'Dark' }))
      expect(theme.getTheme().preference).toBe('dark')
      expect(saved()).toBe('test-one')
      expect(selection().value).toBe('test-one')
      fireEvent.click(screen.getByRole('button', { name: 'System' }))
      expect(theme.getTheme().preference).toBe('system')
      expect(saved()).toBe('test-one')
      expect(selection().value).toBe('test-one')
      fireEvent.click(screen.getByRole('button', { name: 'Dark' }))
      await act(async () => { await one.dispose() })
      expect(selection().value).toBe('pair-default')
      expect(getFallback()?.textContent).toContain('unavailable')
      expect(options()).toEqual([['pair-default','PAIR'], ['test-two','Two']])
      expect(saved()).toBe('pair-default')
      expect(document.body.hasAttribute('data-pair-appearance')).toBe(false)
      expect(document.activeElement).toBe(chooser)
      stable()
      one = make('test-one', 'One re-enabled', 'column')
      attached.push(one); await act(async () => { await one.await() })
      expect(selection().value).toBe('pair-default')
      fireEvent.click(screen.getByRole('button', { name: 'Use PAIR' }))
      expect(getFallback()).toBeNull()
      expect(document.activeElement).toBe(chooser)
      expect(saved()).toBe('pair-default')
      expect(theme.getTheme().preference).toBe('dark')
      // Stale saved selection never grants an installation/activation.
      expect(() => appearance.select('missing-design')).toThrow(/unavailable/)
      const stale = new Option('Stale platform option', 'missing-design')
      chooser.add(stale)
      fireEvent.change(chooser, { target: { value: stale.value } })
      stale.remove()
      expect(screen.getByRole('alert').textContent).toContain('Could not change design')
      expect(selection().value).toBe('pair-default')
      expect(saved()).toBe('pair-default')
      fireEvent.change(chooser, { target: { value: 'test-two' } })
      expect(saved()).toBe('test-two')
      expect(screen.queryByRole('alert')).toBeNull()
      await act(async () => { await owner.dispose() })
      expect(screen.queryByRole('combobox', { name: 'Design' })).toBeNull()
      stable()
      owner = mountGeneral(); attached.push(owner)
      await act(async () => { await owner.await() })
      expect(selection().value).toBe('test-two')
      expect(slots.entries('settings.general.item').filter(entry => entry.options.id === 'pair-design')).toHaveLength(1)
      stable()
      await act(async () => { await brand.dispose() })
      expect(screen.queryByRole('combobox', { name: 'Design' })).toBeNull()
      expect(theme.getTheme().preference).toBe('dark')
      stable()
    } finally {
      if (unmount) await act(async () => { unmount!() })
      for (const fiber of attached.reverse()) await fiber.dispose()
      await root.fiber.dispose()
      container.remove()
      document.head.querySelector('[data-dsh-boot-brand-favicon]')?.remove()
      document.title = ''
      localStorage.clear()
      vi.restoreAllMocks(); vi.unstubAllGlobals()
    }
  })
})
