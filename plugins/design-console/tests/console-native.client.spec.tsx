// @vitest-environment jsdom
// Native client composition: actual Cordis, SlotRegistry, ui-renderer, theme,
// shortcuts and modified PAIR-owned AppFrame. Model/Session backing data are
// an isolated synthetic scope, not an installed/server/profile qualification.
import { useEffect, useState } from 'react'
import consoleCss from '../src/client/Console.css?raw'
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
import * as Console from '../src/client/index.ts'

declare module '@deepseek-ai/dsh-client-ui-slots/client' {
  interface SlotMap {
    'pair.appearance.probe.session': { kind: 'single'; scope: 'session' }
  }
}

describe('PAIR Console native appearance', () => {
  it('keeps every parsed stylesheet rule scoped to the active recipe', () => {
    const style = document.createElement('style')
    const card = document.createElement('div')
    card.dataset.composerCard = ''
    document.body.append(style, card)
    try {
      style.textContent = consoleCss
      const rules = [...style.sheet!.cssRules]
      let selectors = 0
      const verify = (children: CSSRule[]) => {
        for (const child of children) {
          if ('selectorText' in child) {
            expect((child as CSSStyleRule).selectorText).toMatch(/^body\[data-pair-appearance='pair-console'\]/)
            selectors++
          } else if ('cssRules' in child) verify([...(child as CSSMediaRule).cssRules])
        }
      }
      verify(rules)
      expect(selectors).toBeGreaterThan(30)
      expect(getComputedStyle(card).borderRadius).not.toBe('12px')
      document.body.dataset.pairAppearance = 'pair-console'
      expect(getComputedStyle(card).borderRadius).toBe('12px')
      document.body.dataset.pairAppearance = 'other'
      expect(getComputedStyle(card).borderRadius).not.toBe('12px')
    } finally {
      document.body.removeAttribute('data-pair-appearance')
      style.remove(); card.remove()
    }
  })
  it('uses the existing adaptive hero width and no empty-header or enlarged-editor decoration', () => {
    const style = document.createElement('style')
    document.body.append(style)
    try {
      style.textContent = consoleCss
      const rules = [...style.sheet!.cssRules].filter(rule => 'selectorText' in rule) as CSSStyleRule[]
      const prefix = "body[data-pair-appearance='pair-console'] "
      const rule = (selector: string) => rules.find(r => r.selectorText === prefix + selector)
      const hero = rule("[data-content-phase='hero'] [data-pair-brand='hero']")
      const tasks = rule("[data-content-phase='hero'] nav:has(> [data-pair-task])")
      expect(hero?.style.width).toBe('100%')
      expect(tasks?.style.width).toBe('100%')
      expect(hero?.style.marginBlock).toBe('0px')
      expect(tasks?.style.margin).toBe('0px')
      expect(rule("[data-slot='conversation.header'] header")).toBeUndefined()
      expect(rule('[data-conversation-header-leading]')).toBeUndefined()
      expect(consoleCss).not.toContain('min-height: 66px')
      expect(rule('[data-pair-model-notice]')?.style.marginInline).toBe('14px')
    } finally { style.remove() }
  })
  it('keeps the native Console hero and quick actions quieter without removing their hit targets or focus affordance', () => {
    const style = document.createElement('style')
    document.body.append(style)
    try {
      style.textContent = consoleCss
      const rules = [...style.sheet!.cssRules].filter(rule => 'selectorText' in rule) as CSSStyleRule[]
      const prefix = "body[data-pair-appearance='pair-console'] [data-content-phase='hero'] "
      const rule = (selector: string) => rules.find(r => r.selectorText === prefix + selector)
      expect(rule("[data-pair-brand='hero']")?.style.borderBottom).toBe('')
      const task = rule('[data-pair-task]')?.style
      expect(task?.border).toBe('1px solid transparent')
      expect(task?.background).toBe('transparent')
      expect(task?.minHeight).toBe('34px')
      expect(rule('[data-pair-task]:hover')?.style.background).toBe('var(--dsw-alias-interactive-bg-hover)')
      expect(rule('[data-pair-task]:focus-visible')?.style.outline).toBe('2px solid var(--console-focus-ring)')
      expect(rule('[data-pair-task]:focus-visible')?.style.outlineOffset).toBe('2px')
      const forced = [...style.sheet!.cssRules].find(r => 'conditionText' in r && (r as CSSMediaRule).conditionText === '(forced-colors: active)') as CSSMediaRule | undefined
      const forcedTask = [...forced!.cssRules].find(r => 'selectorText' in r && (r as CSSStyleRule).selectorText === prefix + '[data-pair-task]:focus-visible') as CSSStyleRule | undefined
      expect(forcedTask?.style.outline).toBe('2px solid Highlight')
    } finally { style.remove() }
  })
  it('separates native answer hierarchy and makes only ordinary activity disclosures compact', () => {
    const style = document.createElement('style')
    document.body.append(style)
    try {
      style.textContent = consoleCss
      const all = [...style.sheet!.cssRules].filter(rule => 'selectorText' in rule) as CSSStyleRule[]
      const prefix = "body[data-pair-appearance='pair-console'] [data-chat-flow] "
      const context = all.find(r => r.selectorText.includes("[data-chat-flow-kind='context'] + [data-chat-flow-kind='context']"))
      const tool = all.find(r => r.selectorText.includes("[data-tool][data-state='ok']") && r.selectorText.endsWith('[data-disclosure-row]'))
      const header = all.find(r => r.selectorText === prefix + 'button[data-turn-process]')
      const h2 = all.find(r => r.selectorText.endsWith("[data-chat-group-part='response'] h2"))
      const h3 = all.find(r => r.selectorText.endsWith("[data-chat-group-part='response'] h3"))
      const prose = all.find(r => r.selectorText.endsWith("[data-chat-group-part='response'] p"))
      expect(context?.style.getPropertyValue('--dsh-chat-flow-gap')).toBe('2px')
      const grouped = all.find(r => r.selectorText.includes('[data-step-process-content] >') && r.selectorText.includes("[data-chat-flow-kind='context']:not([hidden])"))
      expect(grouped?.style.marginTop).toBe('2px')
      expect(tool?.style.paddingInlineStart).toBe('8px')
      expect(tool?.style.height).toBe('')
      expect(tool?.style.display).toBe('')
      expect(header?.style.height).toBe('')
      expect(header?.style.paddingInline).toBe('8px')
      expect(h2?.style.fontSize).toBe('calc(var(--dsh-content-font-size, 14px) + 6px)')
      expect(h3?.style.fontSize).toBe('calc(var(--dsh-content-font-size, 14px) + 2px)')
      expect(prose?.style.maxInlineSize).toBe('76ch')
      expect(all.some(r => r.selectorText.includes("[data-state='error']"))).toBe(false)
    } finally { style.remove() }
  })
  it('retains the neutral selected state and softens only the native selected navigation weight', () => {
    const style = document.createElement('style')
    document.body.append(style)
    try {
      style.textContent = consoleCss
      const rule = [...style.sheet!.cssRules].find(r => 'selectorText' in r &&
        (r as CSSStyleRule).selectorText.includes("[data-sidebar-list-area] [role='treeitem'][aria-selected='true']")) as CSSStyleRule | undefined
      expect(rule?.style.fontWeight).toBe('500')
      expect(rule?.style.background).toBe('var(--pair-selected)')
      expect(rule?.style.boxShadow).toBe('inset 2px 0 0 var(--pair-action)')
    } finally { style.remove() }
  })
  it('provides a 3:1 or stronger dedicated composer focus boundary on both neutral schemes', () => {
    const values = Console.consoleAppearance.tokens
    const focus = values['--console-focus-ring']
    const luminance = (hex: string) => {
      expect(hex).toMatch(/^#[0-9A-Fa-f]{6}$/)
      const channels = [1, 3, 5].map(index => parseInt(hex.slice(index, index + 2), 16) / 255)
        .map(channel => channel <= .04045 ? channel / 12.92 : ((channel + .055) / 1.055) ** 2.4)
      return .2126 * channels[0]! + .7152 * channels[1]! + .0722 * channels[2]!
    }
    for (const scheme of ['light', 'dark'] as const) {
      for (const surface of ['--dsw-alias-bg-base', '--dsw-alias-bg-layer-1', '--dsw-alias-bg-layer-2', '--pair-secondary-surface'] as const) {
        const a = luminance(focus[scheme]), b = luminance(values[surface][scheme])
        expect((Math.max(a, b) + .05) / (Math.min(a, b) + .05)).toBeGreaterThanOrEqual(3)
      }
    }
    const style = document.createElement('style')
    document.body.append(style)
    try {
      style.textContent = consoleCss
      const rule = [...style.sheet!.cssRules].find(rule => 'selectorText' in rule && (rule as CSSStyleRule).selectorText === "body[data-pair-appearance='pair-console'] [data-composer-card]:focus-within") as CSSStyleRule | undefined
      expect(rule?.style.boxShadow).toBe('0 0 0 3px var(--console-focus-ring)')
    } finally { style.remove() }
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
      const consoleFiber = root.plugin({ inject: [...Console.inject], apply: Console.apply })
      attached.push(base, consoleFiber)
      await base.await(); await consoleFiber.await()
      await act(async () => { unmount = root.get('uiRenderer')!.mount(container) })
      const elt = container.querySelector('textarea')!
      expect(elt.dataset.probeSession).toBe(sessionId)
      expect(mounts).toBe(1)
      fireEvent.change(elt, { target: { value: 'unsent same scoped draft' } })
      elt.focus()
      expect(document.activeElement).toBe(elt)
      expect(document.body.hasAttribute('data-pair-appearance')).toBe(false)
      expect(appearance.getSnapshot().choices).toContainEqual({ id: 'pair-console', label: 'Console' })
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
      await act(async () => appearance.select('pair-console'))
      expect(document.body.dataset.pairAppearance).toBe('pair-console')
      expect(JSON.parse(localStorage.getItem('pair-native-appearance-v1')!)).toBe('pair-console')
      expect(appearance.getSnapshot().active.navigation).toBe('column')
      expect(theme.getTheme().active.tokens['--dsw-alias-bg-base']).toBe('#FFFFFF')
      expect(theme.getTheme().active.tokens['--console-focus-ring']).toBe('#595959')
      expect(theme.getTheme().active.tokens['--pair-green']).toBe('#00893d')
      expect(theme.getTheme().active.tokens['--dsw-alias-brand-primary']).toBe('#171717')
      expect(theme.getTheme().active.tokens['--dsw-alias-state-business-primary']).toBe('#171717')
      expect(Object.keys(Console.consoleAppearance.tokens).some(key => /state-(success|warning|error)/.test(key))).toBe(false)
      expect(document.activeElement).toBe(elt); assertStable()
      await act(async () => theme.setTheme('dark'))
      expect(theme.getTheme().active.colorScheme).toBe('dark')
      expect(theme.getTheme().active.tokens['--dsw-alias-bg-base']).toBe('#080808')
      expect(theme.getTheme().active.tokens['--console-focus-ring']).toBe('#B3B3B3')
      expect(theme.getTheme().active.tokens['--pair-green']).toBe('#00893d')
      expect(theme.getTheme().fontSizes).toEqual(fonts)
      await act(async () => appearance.select('pair-default'))
      expect(document.body.hasAttribute('data-pair-appearance')).toBe(false)
      expect(theme.getTheme().active.tokens['--dsw-alias-bg-base']).toBe('#202020')
      assertStable()
      await act(async () => appearance.select('pair-console'))
      paintWidth = 710
      await act(async () => { observe?.(); await new Promise(resolve => requestAnimationFrame(resolve)) })
      expect(container.querySelector('[data-sidebar-drawer]')).not.toBeNull()
      assertStable()
      await act(async () => { await consoleFiber.dispose() })
      expect(appearance.getSnapshot().active.id).toBe('pair-default')
      expect(JSON.parse(localStorage.getItem('pair-native-appearance-v1')!)).toBe('pair-default')
      expect(document.body.hasAttribute('data-pair-appearance')).toBe(false)
      expect(theme.getTheme().active.tokens['--dsw-alias-bg-base']).toBe('#202020')
      expect(() => appearance.select('pair-console')).toThrow(/unavailable/)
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
