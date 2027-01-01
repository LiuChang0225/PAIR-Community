// @vitest-environment jsdom
// Native client composition: actual Cordis, SlotRegistry, ui-renderer, theme,
// shortcuts and modified PAIR-owned AppFrame. Model/Session backing data are
// an isolated synthetic scope, not an installed/server/profile qualification.
import { useEffect, useState } from 'react'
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

declare module '@deepseek-ai/dsh-client-ui-slots/client' {
  interface SlotMap {
    'pair.appearance.probe.session': { kind: 'single'; scope: 'session' }
  }
}

describe('PAIR presentation-only native seam', () => {
  it('switches two fiber-owned recipes and falls back without replacing the actual native frame and scoped mounted content', async () => {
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
      let expectedWidths = widths()
      let mounts = 0, unmounts = 0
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
      slots.register({ name: 'rightbar' }, ({ width, viewportWidth, canShow }) =>
        <div data-probe-rightbar data-probe-width={width} data-probe-viewport={viewportWidth} data-probe-can-show={String(canShow)} />)
      const theme = root.get('theme')!
      const preference = theme.getTheme().preference
      const font = theme.getTheme().fontSizes
      const chosen = '--dsw-alias-bg-base'
      const initial = theme.getTheme().active.tokens[chosen]
      const make = (id: string, color: string, navigation: 'column' | 'drawer', canvasInset: number) =>
        root.plugin({ inject: ['layout', 'slots'], apply(ctx: Context) {
          const owned = ctx.layout.appearance!
          ctx.effect(() => owned.register({ id, label: id, contractVersion: 1,
            tokens: { [chosen]: { light: color, dark: '#141414' } }, navigation, canvasInset }))
          // A real existing native additive slot; activation-scoped effect
          // ensures inactive contributor has no displayed chrome.
          ctx.effect(() => {
            let release: (() => void) | undefined
            const sync = () => {
              if (owned.getSnapshot().active.id === id) {
                release ??= ctx.slots.register({ name: 'shell.overlay', id: 'appearance-proof-' + id }, () => <span data-probe-design={id}>{id}</span>)
              } else { release?.(); release = undefined }
            }
            const off = owned.subscribe(sync); sync()
            return () => { off(); release?.() }
          })
        } })
      const first = make('test-inset', '#ffffff', 'column', 16)
      const second = make('test-drawer', '#ededed', 'drawer', 0)
      attached.push(first, second); await first.await(); await second.await()
      await act(async () => { unmount = root.get('uiRenderer')!.mount(container) })
      const elt = container.querySelector('textarea')!
      expect(elt.dataset.probeSession).toBe(sessionId)
      expect(mounts).toBe(1)
      fireEvent.change(elt, { target: { value: 'unsent same scoped draft' } })
      elt.focus()
      expect(document.activeElement).toBe(elt)
      expect(document.body.hasAttribute('data-pair-appearance')).toBe(false)
      expect(container.querySelectorAll('[data-probe-design]')).toHaveLength(0)
      const assertStable = () => {
        expect(widths()).toEqual(expectedWidths)
        expect(root.get('layout')).toBe(layout)
        expect(slots.entries('root')).toHaveLength(1)
        expect(slots.entries('root')[0]).toBe(nativeEntry)
        expect(container.querySelector('textarea')).toBe(elt)
        expect(elt.value).toBe('unsent same scoped draft')
        expect(mounts).toBe(1); expect(unmounts).toBe(0)
      }
      await act(async () => appearance.select('test-inset'))
      expect(document.body.dataset.pairAppearance).toBe('test-inset')
      expect(JSON.parse(localStorage.getItem('pair-native-appearance-v1')!)).toBe('test-inset')
      expect(theme.getTheme().active.tokens[chosen]).toBe('#ffffff')
      expect(container.querySelector('[data-pair-canvas-inset="16"]')).not.toBeNull()
      expect(container.querySelectorAll('[data-probe-design]')).toHaveLength(1)
      expect(document.activeElement).toBe(elt); assertStable()
      expect(theme.getTheme().preference).toBe(preference)
      // A late PAIR baseline contribution cannot win over the selected recipe.
      const base = root.plugin({ inject: ['layout'], apply(ctx: Context) {
        ctx.effect(() => ctx.layout.appearance!.register({ id: 'pair-default', label: 'PAIR', contractVersion: 1, navigation: 'column', canvasInset: 0,
          tokens: { [chosen]: { light: '#eeeeee', dark: '#202020' } } }))
      } })
      attached.push(base); await act(async () => { await base.await() })
      expect(theme.getTheme().active.tokens[chosen]).toBe('#ffffff')
      const warn = vi.spyOn(console, 'warn').mockImplementation(() => {})
      const failing = vi.fn(() => { throw new Error('test-only failing observer') })
      const detach = appearance.subscribe(failing)
      await act(async () => appearance.select('test-drawer'))
      expect(document.body.dataset.pairAppearance).toBe('test-drawer')
      expect(failing).toHaveBeenCalledTimes(1)
      expect(warn).toHaveBeenCalledWith('PAIR appearance observer detached after failure')
      detach()
      expect(theme.getTheme().active.tokens[chosen]).toBe('#ededed')
      expect(container.querySelector('[data-sidebar-drawer]')).not.toBeNull()
      expect(container.querySelector('[data-pair-canvas-inset]')).toBeNull()
      expect(container.querySelector('[data-probe-design="test-drawer"]')).not.toBeNull()
      expect(container.querySelector('[data-probe-design="test-inset"]')).toBeNull()
      assertStable()
      // The actual native rightbar receives its pre-open eligibility and
      // normal width from AppFrame. Compare stock and forced-wide layouts
      // using the same persisted native width preference and actual slot.
      const right = () => {
        const el = container.querySelector<HTMLElement>('[data-probe-rightbar]')!
        return { width: Number(el.dataset.probeWidth), viewport: Number(el.dataset.probeViewport), canShow: el.dataset.probeCanShow === 'true' }
      }
      const resize = async (width: number) => {
        paintWidth = width
        await act(async () => { observe?.(); await new Promise(resolve => requestAnimationFrame(resolve)) })
      }
      await resize(1100)
      await act(async () => { nativeStore.create().actions.setSidebar(420) })
      expectedWidths = [420, null]
      assertStable()
      await act(async () => appearance.select('pair-default'))
      const stock = right()
      await act(async () => appearance.select('test-drawer'))
      const forced = right()
      assertStable()

      // The grid and rightbar drag handle must agree about the same width,
      // even when a wide drawer overlays the center rather than taking space.
      await resize(1280)
      await act(async () => {
        nativeStore.create().actions.setRightbar(650)
        layout.openRightbar(true, false)
      })
      expectedWidths = [420, 650]
      assertStable()
      const handle = container.querySelector<HTMLElement>('[data-side="rightbar"]')!
      const frame = container.querySelector<HTMLElement>('[data-sidebar-drawer]')!
      const beforeDrag = { ...right(), handleLeft: handle.style.left,
        track: Number(frame.style.gridTemplateColumns.match(/minmax\(0px, (\d+)px\)$/)?.[1]) }
      // jsdom has no pointer capture; provide the primitive on this actual
      // handle only. Native DragHandle actions, not fixture arithmetic,
      // consume an actual 30px pointer movement from its rendered position.
      let captured: number | undefined
      Object.defineProperties(handle, {
        setPointerCapture: { value: (id: number) => { captured = id } },
        hasPointerCapture: { value: (id: number) => captured === id },
        releasePointerCapture: { value: () => { captured = undefined } },
      })
      const pointer = (kind: string, x: number) => {
        const e = new MouseEvent(kind, { bubbles: true, clientX: x, button: 0 })
        Object.defineProperty(e, 'pointerId', { value: 1 })
        fireEvent(handle, e)
      }
      const origin = Number.parseFloat(handle.style.left)
      pointer('pointerdown', origin)
      pointer('pointerup', origin + 30)
      const afterDrag = { preferred: widths()[1], ...right(), handleLeft: handle.style.left }
      expectedWidths = widths()
      assertStable()
      await act(async () => appearance.select('pair-default'))
      const stockRestored = { preferred: widths()[1], ...right() }
      await act(async () => appearance.select('test-drawer'))
      const drawerRestored = { preferred: widths()[1], ...right() }
      assertStable()
      expect({ stock, forced, beforeDrag, afterDrag, stockRestored, drawerRestored }).toEqual({
        stock: { width: 0, viewport: 1100, canShow: false },
        forced: { width: 319, viewport: 1100, canShow: true },
        beforeDrag: { width: 650, viewport: 1280, canShow: true, handleLeft: '630px', track: 650 },
        afterDrag: { preferred: 620, width: 620, viewport: 1280, canShow: true, handleLeft: '660px' },
        stockRestored: { preferred: 620, width: 460, viewport: 1280, canShow: true },
        drawerRestored: { preferred: 620, width: 620, viewport: 1280, canShow: true },
      })
      await act(async () => layout.closeRightbar())
      assertStable()
      // Actual native theme authority owns the color scheme.
      await act(async () => theme.setTheme('dark'))
      expect(theme.getTheme().active.colorScheme).toBe('dark')
      expect(theme.getTheme().active.tokens[chosen]).toBe('#141414')
      expect(theme.getTheme().fontSizes).toEqual(font)
      await act(async () => { await second.dispose() })
      expect(appearance.getSnapshot().active.id).toBe('pair-default')
      expect(JSON.parse(localStorage.getItem('pair-native-appearance-v1')!)).toBe('pair-default')
      expect(document.body.hasAttribute('data-pair-appearance')).toBe(false)
      expect(container.querySelectorAll('[data-probe-design]')).toHaveLength(0)
      await act(async () => theme.setTheme(preference))
      expect(theme.getTheme().active.tokens[chosen]).toBe('#eeeeee')
      await act(async () => { await base.dispose() })
      expect(theme.getTheme().active.tokens[chosen]).toBe(initial)
      expect(theme.getTheme().preference).toBe(preference)
      assertStable()
      expect(() => appearance.select('test-drawer')).toThrow(/unavailable/)
      expect(() => appearance.register({ id: 'test-inset', label: 'duplicate', contractVersion: 1, tokens: {}, navigation: 'column', canvasInset: 0 })).toThrow(/already registered/)
      expect(failing).toHaveBeenCalledTimes(1)
      expect(() => appearance.register({ id: 'invalid', label: 'invalid', contractVersion: 1, tokens: {}, navigation: 'column', canvasInset: 999 })).toThrow()
      await resize(710)
      expect(container.querySelector('[data-sidebar-drawer]')).not.toBeNull()
      // The historical native narrow pre-open rule is unchanged.
      expect(right()).toEqual({ width: 310, viewport: 710, canShow: true })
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
