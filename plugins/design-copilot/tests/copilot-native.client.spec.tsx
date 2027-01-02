// @vitest-environment jsdom
// Native client composition: actual Cordis, SlotRegistry, ui-renderer, theme,
// shortcuts and modified PAIR-owned AppFrame. Model/Session backing data are
// an isolated synthetic scope, not an installed/server/profile qualification.
import { useEffect, useState } from 'react'
import copilotCss from '../src/client/Copilot.css?raw'
import { describe, it, expect, vi } from 'vitest'
import { act, fireEvent } from '@testing-library/react'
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
import * as Copilot from '../src/client/index.ts'

declare module '@deepseek-ai/dsh-client-ui-slots/client' {
  interface SlotMap {
    'pair.appearance.probe.session': { kind: 'single'; scope: 'session' }
  }
}

describe('PAIR Copilot native appearance', () => {
  it('keeps the entire stylesheet scoped to its active appearance', () => {
    const style = document.createElement('style')
    const card = document.createElement('div'); card.dataset.composerCard = ''
    document.body.append(style, card)
    try {
      style.textContent = copilotCss
      const verify = (rules: CSSRule[]) => {
        for (const rule of rules) {
          if ('selectorText' in rule) for (const selector of (rule as CSSStyleRule).selectorText.split(/,(?![^()] *\))/)) {
            expect(selector.trim()).toMatch(/^body\[data-pair-appearance='pair-copilot'\]/)
          } else if ('cssRules' in rule) verify([...(rule as CSSMediaRule).cssRules])
        }
      }
      verify([...style.sheet!.cssRules])
      expect(getComputedStyle(card).borderRadius).not.toBe('12px')
      document.body.dataset.pairAppearance = 'pair-copilot'
      expect(getComputedStyle(card).borderRadius).toBe('12px')
      document.body.dataset.pairAppearance = 'pair-console'
      expect(getComputedStyle(card).borderRadius).not.toBe('12px')
    } finally { document.body.removeAttribute('data-pair-appearance'); style.remove(); card.remove() }
  })
  it('keeps normal captions and colored text legible on every neutral active/selected background', () => {
    const tokens = Copilot.copilotAppearance.tokens
    const luminance = (hex: string) => {
      const channels = [1,3,5].map(i => parseInt(hex.slice(i,i+2),16)/255).map(x => x <= .04045 ? x / 12.92 : ((x+.055)/1.055)**2.4)
      return channels[0]!*.2126 + channels[1]!*.7152 + channels[2]!*.0722
    }
    for (const scheme of ['light','dark'] as const) {
      for (const ink of ['--dsw-alias-label-caption','--dsw-alias-label-primary-bluish'] as const) {
        for (const surface of ['--pair-selected','--dsw-alias-bg-layer-3','--dsw-alias-interactive-bg-active','--dsw-alias-bg-layer-2','--dsw-specific-sidebar-nav-item-active'] as const) {
          const a=luminance(tokens[ink][scheme]), b=luminance(tokens[surface][scheme])
          expect((Math.max(a,b)+.05)/(Math.min(a,b)+.05), scheme+' '+ink+' '+surface).toBeGreaterThanOrEqual(4.5)
        }
      }
    }
  })
  it('keeps the native white send glyph visible on both enabled info fills', () => {
    const lum = (hex: string) => [1,3,5].map(i => parseInt(hex.slice(i,i+2),16)/255).map(x => x <= .04045 ? x / 12.92 : ((x+.055)/1.055)**2.4).reduce((sum,x,i) => sum+x*[.2126,.7152,.0722][i]!,0)
    const ratio = (a: string, b: string) => (Math.max(lum(a),lum(b))+.05)/(Math.min(lum(a),lum(b))+.05)
    for (const mode of ['light','dark'] as const) {
      for (const fill of ['--dsw-alias-button-info-fill','--dsw-alias-button-info-hover'] as const) {
        const color=Copilot.copilotAppearance.tokens[fill][mode]
        expect(ratio('#FFFFFF',color)).toBeGreaterThanOrEqual(4.5)
        expect(ratio(color,Copilot.copilotAppearance.tokens['--dsw-specific-input-major'][mode])).toBeGreaterThanOrEqual(3)
      }
    }
  })
  it('switches the actual plugin fiber in both schemes and disposes without replacing the mounted native frame/draft', async () => {
    const root = new Context()
    const container = document.createElement('div'); document.body.append(container)
    let paintWidth = 1280
    let observe: (() => void) | undefined
    vi.stubGlobal('ResizeObserver', class { constructor(fn: () => void) { observe = fn } observe() {} disconnect() {} })
    vi.spyOn(HTMLElement.prototype, 'getBoundingClientRect').mockImplementation(() => ({
      width: paintWidth, height: 800, x: 0, y: 0, top: 0, left: 0, right: paintWidth, bottom: 800,
      toJSON: () => ({}),
    }))
    const target = { mode: 'queue' as const, pendingQueue: [], load: () => {},
      create: (options: any) => createClientModuleSystem(target, { id: 'bootstrap', exports: {} }, options) }
    let unmount: (() => void) | undefined
    const attached: any[] = []
    try {
      root.reflect.provide('modules', target.create({ boot: { rev: '0', entries: [], batches: [] }, staticModules: [] }))
      await root.plugin({ inject: [...Renderer.inject], apply: Renderer.apply }).await()
      const slots = root.get('slots')!
      const locale = new LocaleRuntime(root)
      root.provide('locale', locale)
      slots.installLocale(locale)
      await root.plugin(ShortcutsService, syncedConfig({})).await()
      root.provide('remote', { $on: () => () => {} } as never)
      root.provide('configForms', { developerTools: { enabled: createSnapshotStore(true) }, get: () => stubConfigForm().scope } as never)
      await root.plugin({ inject: themeInject, apply: applyTheme }).await()
      // Native render scope adapter with a fixed synthetic session id.
      const sessionId = 'pair-appearance-synthetic-session'
      const binding = {
        key: sessionId, ctx: root, hooks: {}, keyedHooks: {}, props: { sessionId },
      }
      const current = { getSnapshot: () => binding, subscribe: () => () => {} }
      slots.installScope('session', { current, bindingSource: () => current, renderArea: renderSessionArea } as never)
      await root.plugin({ inject: [...Layout.inject], apply: Layout.apply }).await()
      const layout = root.get('layout')!, appearance = layout.appearance!
      expect(appearance).toBeDefined()
      const nativeEntry = slots.entries('root')[0]!
      const nativeStore = nativeEntry.store as any
      const widths = () => { const p = nativeStore.create().getSnapshot().layoutInfo; return [p.sidebar, p.rightbar] }
      const initialWidths = widths()
      const theme = root.get('theme')!
      const preference = theme.getTheme().preference
      const fonts = theme.getTheme().fontSizes
      let mounts = 0
      let unmounts = 0
      function FixtureSession({ sessionId: id }: { sessionId: string }) {
        const [text, setText] = useState('')
        useEffect(() => { mounts++; return () => { unmounts++ } }, [])
        return <textarea data-probe-session={id} aria-label="Synthetic native scoped draft" value={text} onChange={e => setText(e.currentTarget.value)} />
      }
      slots.register({ name: 'shell.document-title' }, () => null)
      slots.register({ name: 'sidebar' }, ({ collapsed }) => <button aria-label="Native sidebar" onClick={() => layout.toggleSidebar()}>{collapsed ? 'Open' : 'Close'}</button>)
      slots.register({ name: 'main', key: 'conversation', children: {
        'pair.appearance.probe.session': { kind: 'single', scope: 'session' },
      } }, ({ renderSlot }) => <>{renderSlot('pair.appearance.probe.session', {})}</>)
      slots.register({ name: 'pair.appearance.probe.session' }, FixtureSession as never)
      const base = root.plugin({ inject: ['layout'], apply(ctx: Context) {
        ctx.effect(() => ctx.layout.appearance!.register({ id: 'pair-default', label: 'PAIR', contractVersion: 1, navigation: 'column', canvasInset: 0,
          tokens: { '--dsw-alias-bg-base': { light: '#eeeeee', dark: '#202020' }, '--pair-green': { light: '#00893d', dark: '#00893d' } } }))
      } })
      const copilotFiber = root.plugin({ inject: [...Copilot.inject], apply: Copilot.apply })
      attached.push(base, copilotFiber)
      await base.await(); await copilotFiber.await()
      await act(async () => { unmount = root.get('uiRenderer')!.mount(container) })
      const elt = container.querySelector('textarea')!
      expect(elt.dataset.probeSession).toBe(sessionId)
      expect(mounts).toBe(1)
      fireEvent.change(elt, { target: { value: 'unsent same scoped draft' } })
      elt.focus()
      expect(document.activeElement).toBe(elt)
      expect(document.body.hasAttribute('data-pair-appearance')).toBe(false)
      expect(appearance.getSnapshot().choices).toContainEqual({ id: 'pair-copilot', label: 'PAIR Copilot' })
      const assertStable = () => {
        expect(widths()).toEqual(initialWidths)
        expect(root.get('layout')).toBe(layout)
        expect(slots.entries('root')).toHaveLength(1)
        expect(slots.entries('root')[0]).toBe(nativeEntry)
        expect(container.querySelector('textarea')).toBe(elt)
        expect(elt.value).toBe('unsent same scoped draft')
        expect(mounts).toBe(1); expect(unmounts).toBe(0)
      }
      await act(async () => theme.setTheme('light'))
      await act(async () => appearance.select('pair-copilot'))
      expect(document.body.dataset.pairAppearance).toBe('pair-copilot')
      expect(JSON.parse(localStorage.getItem('pair-native-appearance-v1')!)).toBe('pair-copilot')
      expect(appearance.getSnapshot().active.navigation).toBe('column')
      expect(theme.getTheme().active.tokens['--dsw-alias-bg-base']).toBe('#FFFFFF')
      expect(theme.getTheme().active.tokens['--copilot-focus-ring']).toBe('#0969DA')
      expect(theme.getTheme().active.tokens['--pair-green']).toBe('#00893d')
      expect(theme.getTheme().active.tokens['--dsw-alias-brand-primary']).toBe('#24292F')
      expect(theme.getTheme().active.tokens['--dsw-alias-state-business-primary']).toBe('#24292F')
      expect(Object.keys(Copilot.copilotAppearance.tokens).some(key => /state-(success|warning|error)/.test(key))).toBe(false)
      expect(document.activeElement).toBe(elt); assertStable()
      await act(async () => theme.setTheme('dark'))
      expect(theme.getTheme().active.colorScheme).toBe('dark')
      expect(theme.getTheme().active.tokens['--dsw-alias-bg-base']).toBe('#0D1117')
      expect(theme.getTheme().active.tokens['--copilot-focus-ring']).toBe('#79B8FF')
      expect(theme.getTheme().active.tokens['--pair-green']).toBe('#00893d')
      expect(theme.getTheme().fontSizes).toEqual(fonts)
      await act(async () => appearance.select('pair-default'))
      expect(document.body.hasAttribute('data-pair-appearance')).toBe(false)
      expect(theme.getTheme().active.tokens['--dsw-alias-bg-base']).toBe('#202020')
      assertStable()
      await act(async () => appearance.select('pair-copilot'))
      paintWidth = 710
      await act(async () => { observe?.(); await new Promise(resolve => requestAnimationFrame(resolve)) })
      expect(container.querySelector('[data-sidebar-drawer]')).not.toBeNull()
      assertStable()
      await act(async () => { await copilotFiber.dispose() })
      expect(appearance.getSnapshot().active.id).toBe('pair-default')
      expect(JSON.parse(localStorage.getItem('pair-native-appearance-v1')!)).toBe('pair-default')
      expect(document.body.hasAttribute('data-pair-appearance')).toBe(false)
      expect(theme.getTheme().active.tokens['--dsw-alias-bg-base']).toBe('#202020')
      expect(() => appearance.select('pair-copilot')).toThrow(/unavailable/)
      await act(async () => theme.setTheme(preference))
      assertStable()
    } finally {
      if (unmount) await act(async () => { unmount!() })
      await Promise.all(attached.map(f => f.dispose()))
      await root.fiber.dispose()
      container.remove()
      localStorage.clear()
      vi.restoreAllMocks(); vi.unstubAllGlobals()
    }
  })
})
