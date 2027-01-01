// @vitest-environment jsdom
// Native Cordis/Renderer/Theme/Layout with synthetic scoped content only.
import { useState, useEffect } from 'react'
import { readFileSync } from 'node:fs'
import { URL as FileURL } from 'node:url'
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
import * as Focus from '../src/client/index.ts'
import { FOCUS_ID, focusRecipe } from '../src/client/recipe.ts'

declare module '@deepseek-ai/dsh-client-ui-slots/client' {
  interface SlotMap {
    'pair.focus.test.session': { kind: 'single'; scope: 'session' }
  }
}

describe('PAIR Focus actual native presentation', () => {
  it('uses the shared native hero width and clearance, with styled native setup controls', () => {
    const css = readFileSync(new FileURL('../src/client/focus.css', import.meta.url), 'utf8')
    const scope = "body[data-pair-appearance='pair-focus']"
    const hero = scope + " [data-conversation-content][data-conversation-variant='main'][data-content-phase='hero']"
    const rule = (selector: string) => {
      const start = css.indexOf(selector + ' {')
      expect(start, selector).toBeGreaterThanOrEqual(0)
      return css.slice(start, css.indexOf('}', start))
    }
    expect(rule(hero)).toContain('--dsh-composer-card-max-width: min(calc(var(--dsh-chat-content-width) + 32px), 764px)')
    expect(rule(hero + " [data-composer-card]")).not.toContain('max-width:')
    expect(rule(hero + " [data-pair-brand='hero'] + nav:has([data-pair-task])")).toContain('padding-inline: max(0px, calc(12px + var(--dsh-composer-side-clearance) - 24px))')
    expect(rule(scope + ' [data-composer-card] [data-pair-model-setup]')).toContain('min-height: 30px')
    expect(rule(scope + ' [data-composer-card] [data-pair-model-notice]')).toContain('margin-inline: 12px')
  })
  it('keeps caption text legible across both neutral palette stacks', () => {
    const luminance = (color: string) => {
      const channels = color.match(/[0-9a-f]{2}/gi)!.map(channel => parseInt(channel, 16) / 255)
      const linear = channels.map(value => value <= 0.04045 ? value / 12.92 : ((value + 0.055) / 1.055) ** 2.4)
      return 0.2126 * linear[0]! + 0.7152 * linear[1]! + 0.0722 * linear[2]!
    }
    const tokens = focusRecipe.tokens
    const surfaces = ['--dsw-alias-bg-base', '--dsw-alias-bg-layer-1', '--dsw-alias-bg-layer-2', '--dsw-alias-bg-layer-3', '--dsw-alias-interactive-bg-hover', '--dsw-alias-interactive-bg-active', '--dsw-specific-sidebar-fill', '--dsw-specific-sidebar-nav-item-active', '--dsw-specific-input-major', '--dsw-specific-selector', '--dsw-specific-bubble-highlight', '--pair-secondary-surface', '--pair-control', '--pair-selected'] as const
    for (const scheme of ['light', 'dark'] as const) {
      const ink = luminance(tokens['--dsw-alias-label-caption']![scheme])
      for (const surface of surfaces) {
        const paper = luminance(tokens[surface]![scheme])
        expect((Math.max(ink, paper) + 0.05) / (Math.min(ink, paper) + 0.05), scheme + ':' + surface).toBeGreaterThanOrEqual(4.5)
      }
    }
  })
  it('selects one real Cordis contribution, retains native scope, uses both palettes and disposes cleanly', async () => {
    const root = new Context()
    const container = document.createElement('div'); document.body.append(container)
    vi.stubGlobal('ResizeObserver', class { observe() {} disconnect() {} })
    vi.spyOn(HTMLElement.prototype, 'getBoundingClientRect').mockImplementation(() => ({
      width: 1280, height: 800, x: 0, y: 0, top: 0, left: 0, right: 1280, bottom: 800,
      toJSON: () => ({}),
    }))
    const target = { mode: 'queue' as const, pendingQueue: [], load: () => {},
      create: (options: any) => createClientModuleSystem(target, { id: 'bootstrap', exports: {} }, options) }
    let unmount: (() => void) | undefined
    try {
      root.reflect.provide('modules', target.create({ boot: { rev: '0', entries: [], batches: [] }, staticModules: [] }))
      await root.plugin({ inject: [...Renderer.inject], apply: Renderer.apply }).await()
      const slots = root.get('slots')!
      const locale = new LocaleRuntime(root)
      root.provide('locale', locale); slots.installLocale(locale)
      await root.plugin(ShortcutsService, syncedConfig({})).await()
      root.provide('remote', { $on: () => () => {} } as never)
      root.provide('configForms', { developerTools: { enabled: createSnapshotStore(true) }, get: () => stubConfigForm().scope } as never)
      await root.plugin({ inject: themeInject, apply: applyTheme }).await()
      const binding = { key: 'pair-focus-synthetic', ctx: root, hooks: {}, keyedHooks: {}, props: { sessionId: 'pair-focus-synthetic' } }
      const scope = { getSnapshot: () => binding, subscribe: () => () => {} }
      slots.installScope('session', { current: scope, bindingSource: () => scope, renderArea: renderSessionArea } as never)
      await root.plugin({ inject: [...Layout.inject], apply: Layout.apply }).await()
      const layout = root.get('layout')!, appearance = layout.appearance!, nativeRoot = slots.entries('root')[0]!
      const theme = root.get('theme')!
      const previous = theme.getTheme().active.tokens['--dsw-alias-bg-base']
      const priorTheme = theme.getTheme().preference
      const font = theme.getTheme().fontSizes
      let mounts = 0, unmounts = 0
      const Fixture = ({ sessionId }: { sessionId: string }) => {
        const [value, setValue] = useState('')
        useEffect(() => { mounts++; return () => { unmounts++ } }, [])
        return <textarea data-focus-native-session={sessionId} value={value} onChange={event => setValue(event.target.value)} />
      }
      slots.register({name:'shell.document-title'},()=>null)
      slots.register({name:'sidebar'}, ({collapsed}) => <button onClick={()=>layout.toggleSidebar()}>{collapsed?'Open':'Close'}</button>)
      slots.register({name:'main',key:'conversation',children:{'pair.focus.test.session':{kind:'single',scope:'session'}}},
        ({renderSlot})=>renderSlot('pair.focus.test.session', {}))
      slots.register({name:'pair.focus.test.session'},Fixture as never)
      slots.register({name:'rightbar'},()=> <span data-focus-native-panel />)
      const plugin = root.plugin({inject: Focus.inject, apply: Focus.apply})
      await plugin.await()
      await act(async()=>{unmount=root.get('uiRenderer')!.mount(container)})
      const elt=container.querySelector('textarea')!
      fireEvent.change(elt,{target:{value:'unchanged unsent synthetic draft'}})
      expect(appearance.getSnapshot().choices).toContainEqual({id:FOCUS_ID,label:'PAIR Focus'})
      expect(appearance.getSnapshot().active.id).toBe('pair-default')
      expect(container.querySelector('[data-pair-focus-mark]')).toBeNull()
      expect(theme.getTheme().active.tokens['--dsw-alias-bg-base']).toBe(previous)
      const stable=()=> {
        expect(slots.entries('root')).toEqual([nativeRoot])
        expect(root.get('layout')).toBe(layout)
        expect(container.querySelector('textarea')).toBe(elt)
        expect(elt.value).toBe('unchanged unsent synthetic draft')
        expect(mounts).toBe(1); expect(unmounts).toBe(0)
        expect(theme.getTheme().fontSizes).toEqual(font)
      }
      await act(async()=>appearance.select(FOCUS_ID))
      expect(appearance.getSnapshot().active.id).toBe(FOCUS_ID)
      expect(document.body.dataset.pairAppearance).toBe(FOCUS_ID)
      expect(container.querySelector('[data-sidebar-drawer]')).not.toBeNull()
      expect(container.querySelectorAll('[data-pair-focus-mark]')).toHaveLength(1)
      expect(container.querySelector('[data-pair-focus-mark]')!.getAttribute('aria-hidden')).toBe('true')
      expect(theme.getTheme().active.tokens['--dsw-alias-bg-base']).toBe(focusRecipe.tokens['--dsw-alias-bg-base'][theme.getTheme().active.colorScheme])
      await act(async()=>theme.setTheme('dark'))
      expect(theme.getTheme().active.tokens['--dsw-alias-bg-base']).toBe('#1D1D1D')
      expect(theme.getTheme().active.tokens['--dsw-specific-input-major']).toBe('#191919')
      stable()
      await act(async()=>theme.setTheme('light'))
      expect(theme.getTheme().active.tokens['--dsw-alias-bg-base']).toBe('#F7F6F3')
      expect(theme.getTheme().active.tokens['--dsw-specific-input-major']).toBe('#FEFEFC')
      await act(async()=>appearance.select('pair-default'))
      expect(container.querySelector('[data-pair-focus-mark]')).toBeNull()
      expect(document.body.hasAttribute('data-pair-appearance')).toBe(false); stable()
      await act(async()=>appearance.select(FOCUS_ID))
      expect(container.querySelectorAll('[data-pair-focus-mark]')).toHaveLength(1)
      await act(async()=>{await plugin.dispose()})
      expect(appearance.getSnapshot().active.id).toBe('pair-default')
      expect(appearance.getSnapshot().choices.some(row=>row.id===FOCUS_ID)).toBe(false)
      expect(container.querySelector('[data-pair-focus-mark]')).toBeNull()
      expect(document.body.hasAttribute('data-pair-appearance')).toBe(false); stable()
      await act(async()=>theme.setTheme(priorTheme))
      expect(theme.getTheme().active.tokens['--dsw-alias-bg-base']).toBe(previous)
    } finally {
      if(unmount) await act(async()=>unmount!())
      await root.fiber.dispose(); container.remove(); vi.restoreAllMocks(); vi.unstubAllGlobals(); localStorage.clear()
    }
  })
})
