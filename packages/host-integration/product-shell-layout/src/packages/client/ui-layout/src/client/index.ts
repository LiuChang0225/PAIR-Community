/**
 * Mounts the application frame and theme presenter. Layout controls panel geometry and the active main
 * panel. The Session Controller owns Session selection.
 * @see [Understand the implementation](../../README.md#understand-the-implementation)
 */
import type { ComponentType, ComponentPropsWithRef } from 'react'
import type { Context as ClientContext } from '@deepseek-ai/cordis'
import { createSnapshotStore } from '@deepseek-ai/dsh-client-store'
import type {} from '@deepseek-ai/dsh-client-locale/client'
import type {} from '@deepseek-ai/dsh-client-ui-renderer/client'
import type {} from '@deepseek-ai/dsh-client-ui-session/client'
import type { ThemeTokenOverrides } from '@deepseek-ai/dsh-client-ui-theme/client'
import type { HostObservable, SnapshotSelectorHook } from '@deepseek-ai/dsh-client-ui-slots/client'
import type { PanelInfo } from './service.ts'
import { AppFrame } from './AppFrame.tsx'
import type { AppFrameInjected } from './AppFrame.tsx'
import { createLayoutStore, LAYOUT_WIDTHS_STORAGE_KEY, saveLayoutWidths } from './stores.ts'
import { LayoutController } from './service.ts'
import type { ShortcutCommandId } from '@deepseek-ai/dsh-client-shortcuts/client'
import { en, ja, es, fr, de, ru, pt, zh } from './shortcut-locales.ts'
import { ThemePresenter } from './theme-presenter.ts'

// Contract exports only (export-convergence rule: cross-package consumers
// keep a symbol exported; test-only/package-internal symbols live off /src).
// ILayout: the ctx.layout face consumers and test fakes type against.
// OwnerShare contracts below are the render-side halves registrants compose
// against; the frame components and the store factory are package-internal.
export { LayoutController } from './service.ts'
export type { ILayout, MainPanelId, PanelInfo } from './service.ts'

/** Native Tooltip passes anchor props to this actual button; renderers must forward them unchanged. */
export type PairIdleSendProps = Pick<ComponentPropsWithRef<'button'>,
  'type' | 'disabled' | 'aria-label' | 'aria-busy' | 'aria-describedby' | 'ref'
  | 'onMouseDown' | 'onClick' | 'onPointerEnter' | 'onPointerLeave' | 'onPointerDown' | 'onFocus' | 'onBlur'>
  & { readonly dark: boolean }
export interface PairComponentKitV1 {
  readonly version: 1
  readonly idleSend?: ComponentType<PairIdleSendProps>
}

/** PAIR presentation-only registration. The ordinary layout/slot/session owners
 * never change when a design is selected. Plugins register via their own effect. */
export interface PairAppearanceRecipe {
  readonly id: string
  readonly label: string
  readonly contractVersion: 1
  readonly tokens: ThemeTokenOverrides
  readonly navigation: 'column' | 'drawer'
  readonly canvasInset: number
  readonly kit?: PairComponentKitV1
}
export interface PairAppearanceSnapshot {
  readonly active: PairAppearanceRecipe
  readonly choices: readonly { readonly id: string; readonly label: string }[]
  /** The saved design has not registered, or the selected design was removed. */
  readonly unavailable: boolean
}
export interface PairAppearance extends HostObservable<PairAppearanceSnapshot> {
  readonly componentContract: 1
  register(recipe: PairAppearanceRecipe): () => void
  select(id: string): void
}

const DEFAULT_DESIGN = 'pair-default'
const APPEARANCE_KEY = 'pair-native-appearance-v1'
const APPEARANCE_ATTRIBUTE = 'data-pair-appearance'
const APPEARANCE_SOURCE = '@pair/native-appearance'
const stockAppearance: PairAppearanceRecipe = Object.freeze({
  id: DEFAULT_DESIGN, label: 'PAIR', contractVersion: 1 as const,
  tokens: Object.freeze({}), navigation: 'column' as const, canvasInset: 0,
})

function freezeRecipe(recipe: PairAppearanceRecipe): PairAppearanceRecipe {
  if (recipe.contractVersion !== 1 || typeof recipe.id !== 'string'
    || !/^[a-z][a-z0-9-]{0,79}$/.test(recipe.id)
    || typeof recipe.label !== 'string' || !recipe.label.trim() || recipe.label.length > 80
    || !['column', 'drawer'].includes(recipe.navigation)
    || !Number.isInteger(recipe.canvasInset) || recipe.canvasInset < 0 || recipe.canvasInset > 24
    || recipe.tokens === null || typeof recipe.tokens !== 'object' || Array.isArray(recipe.tokens)) {
    throw new TypeError('Invalid PAIR appearance recipe')
  }
  const tokens: ThemeTokenOverrides = {}
  for (const [name, value] of Object.entries(recipe.tokens)) {
    if (!/^--[a-zA-Z0-9_-]+$/.test(name) || value === null || typeof value !== 'object'
      || typeof value.light !== 'string' || typeof value.dark !== 'string') {
      throw new TypeError('Invalid PAIR appearance token')
    }
    tokens[name] = Object.freeze({ light: value.light, dark: value.dark })
  }
  const kit = recipe.kit
  if (kit !== undefined && (recipe.id === DEFAULT_DESIGN || kit === null || typeof kit !== 'object'
    || Array.isArray(kit) || kit.version !== 1 || Object.keys(kit).some(key => !['version', 'idleSend'].includes(key))
    || (kit.idleSend !== undefined && typeof kit.idleSend !== 'function'))) {
    throw new TypeError('Invalid PAIR appearance component kit')
  }
  return Object.freeze({ ...recipe, tokens: Object.freeze(tokens), ...(kit === undefined ? {} : { kit: Object.freeze({ ...kit }) }) })
}

/** One selected layer above stock semantic tokens, not a second ThemeRuntime. */
class AppearanceRegistry implements PairAppearance {
  readonly componentContract = 1 as const
  private readonly recipes = new Map<string, PairAppearanceRecipe>()
  private readonly listeners = new Set<() => void>()
  private readonly body = typeof document === 'undefined' ? undefined : document.body
  private readonly priorAttribute = this.body?.getAttribute(APPEARANCE_ATTRIBUTE) ?? null
  private desired: string
  private snapshot: PairAppearanceSnapshot = Object.freeze({
    active: stockAppearance, choices: Object.freeze([{ id: DEFAULT_DESIGN, label: 'PAIR' }]), unavailable: false,
  })
  private projectedBase?: PairAppearanceRecipe
  private projectedActive?: PairAppearanceRecipe
  private releaseTokens: (() => void) | undefined
  private disposed = false

  constructor(private readonly theme: ClientContext['theme'], initial: unknown, private readonly save: (id: string) => void) {
    this.desired = typeof initial === 'string' && /^[a-z][a-z0-9-]{0,79}$/.test(initial) ? initial : DEFAULT_DESIGN
    if (this.desired !== DEFAULT_DESIGN) this.snapshot = Object.freeze({ ...this.snapshot, unavailable: true })
  }
  getSnapshot = (): PairAppearanceSnapshot => this.snapshot
  subscribe = (listener: () => void): (() => void) => {
    this.listeners.add(listener)
    return () => { this.listeners.delete(listener) }
  }

  private publish(desired: string, removed = this.snapshot.unavailable && this.desired === DEFAULT_DESIGN): void {
    if (this.disposed) throw new Error('PAIR appearance owner disposed')
    const base = this.recipes.get(DEFAULT_DESIGN) ?? stockAppearance
    const next = this.recipes.get(desired) ?? base
    if (base !== this.projectedBase || next !== this.projectedActive) {
      // Brand contributes the stock PAIR baseline; the selected recipe is the
      // sole visual override. The native theme composes light and dark.
      const tokens = { ...base.tokens, ...next.tokens }
      const release = Object.keys(tokens).length ? this.theme.overrideTokens(APPEARANCE_SOURCE, tokens) : undefined
      this.releaseTokens?.()
      this.releaseTokens = release
      this.projectedBase = base
      this.projectedActive = next
      if (next.id === DEFAULT_DESIGN) this.body?.removeAttribute(APPEARANCE_ATTRIBUTE)
      else this.body?.setAttribute(APPEARANCE_ATTRIBUTE, next.id)
    }
    const choices = [base, ...[...this.recipes.values()].filter(r => r.id !== DEFAULT_DESIGN)]
      .map(({ id, label }) => Object.freeze({ id, label }))
    this.desired = desired
    this.snapshot = Object.freeze({
      active: next, choices: Object.freeze(choices),
      unavailable: removed || next.id !== desired,
    })
    // Subscription observers are downstream of a committed presentation.
    // One broken observer cannot make a successful selection report failure
    // or prevent another native view from observing the current snapshot.
    for (const listener of [...this.listeners]) {
      try { listener() } catch {
        this.listeners.delete(listener)
        console.warn('PAIR appearance observer detached after failure')
      }
    }
  }

  register(recipe: PairAppearanceRecipe): () => void {
    const exact = freezeRecipe(recipe)
    if (this.recipes.has(exact.id)) throw new Error('PAIR appearance id already registered')
    this.recipes.set(exact.id, exact)
    try { this.publish(this.desired) }
    catch (reason) { this.recipes.delete(exact.id); throw reason }
    return () => {
      if (this.disposed || this.recipes.get(exact.id) !== exact) return
      const selected = exact.id !== DEFAULT_DESIGN && this.snapshot.active.id === exact.id
      this.recipes.delete(exact.id)
      if (selected) {
        this.publish(DEFAULT_DESIGN, true)
        this.save(DEFAULT_DESIGN)
      } else this.publish(this.desired)
    }
  }

  select(id: string): void {
    if (id !== DEFAULT_DESIGN && !this.recipes.has(id)) throw new Error('PAIR appearance is unavailable')
    this.publish(id, false)
    this.save(id)
  }

  dispose(): void {
    if (this.disposed) return
    this.disposed = true
    this.releaseTokens?.()
    if (this.priorAttribute === null) this.body?.removeAttribute(APPEARANCE_ATTRIBUTE)
    else this.body?.setAttribute(APPEARANCE_ATTRIBUTE, this.priorAttribute)
    this.recipes.clear()
    this.listeners.clear()
  }
}

/** Selector hook over root-scoped panel selection. */
export type UsePanelInfo = SnapshotSelectorHook<PanelInfo>

/** Build-configured or localized fallback product title supplied to an occupant. */
export interface DocumentTitleOwnerProps {
  productTitle: string
}

declare module '@deepseek-ai/cordis' {
  interface Context {
    /** The outward face only; the concrete service stays inside this plugin. */
    layout: import('./service.ts').ILayout & { readonly appearance?: PairAppearance }
  }
}

declare module '@deepseek-ai/dsh-client-ui-slots/client' {
  interface LocaleNamespaceMap {
    /** Layout keyboard command labels. */
    'shortcuts.layout': keyof typeof zh
  }

  interface GlobalStandardProps {
    /** Subscribe to the selected main panel independently of parent renders. */
    usePanelInfo: UsePanelInfo
    /** Read-only presentation source; the existing layout service remains the sole registration owner. */
    pairAppearance?: HostObservable<PairAppearanceSnapshot>
  }

  interface SlotMap {
    'shell.document-title': { kind: 'single'; scope: 'root'; owner: DocumentTitleOwnerProps }
    // The 'root' entry itself is the runtime's built-in slot (declared
    // there); these are the frame's children, declared by the same
    // register() call that contributes AppFrame. Session owners never pass
    // sessionId: the framework injects it as a standard prop.
    /**
     * The whole left column. OCCUPIED by ui-sidebar's SidebarRoot, which
     * declares the workspace and settings seats inside it — registering here
     * replaces the navigation column outright rather than adding to it, and
     * the seats it declares disappear with it. To add something to the
     * sidebar, register into one of those inner seats instead.
     *
     * The occupant receives the frame's collapsed state, width and drawer mode.
     * Drawer content stays mounted while hidden; other browser columns retain
     * a compact control rail while collapsed.
     */
    'sidebar': { kind: 'single'; scope: 'root'; owner: SidebarOwnerProps }
    /**
     * Central panel selected by sidebar entry id. The reserved `conversation`
     * key hosts the Conversation; other keys receive no Session binding.
     */
    'main': { kind: 'keyed'; scope: 'root' }
    /**
     * The right column: a track the centre makes room for, or nothing. OCCUPIED
     * by the right Sidebar, which uses the resolved column width in normal
     * mode and covers the viewport in fullscreen, retaining the wide-screen
     * column reservation underneath.
     *
     * Whether the panel is shown, and whether it takes a track, is the
     * occupant's own recorded business — it reports the composition of its
     * expanded and presentation state through `ctx.layout`, and the frame sizes
     * the track and places the resize handle from that. The expand control is
     * not this column's: it is a button in the conversation header. The root
     * occupant decides when to render its Session-bound content.
     */
    'rightbar': { kind: 'single'; scope: 'root'; owner: RightbarOwnerProps }
    /**
     * Full-width bottom content below all three columns. Its rendered height
     * reduces the columns' available height; empty content reserves no space.
     * The occupant owns its height, visibility, and controls. It receives no
     * Session binding and remains mounted across main-panel navigation.
     */
    'shell.bottom': { kind: 'single'; scope: 'root' }
    /**
     * Frame-wide floating layer, above every column and outside their scroll
     * containers. Deliberately generic and unowned by any feature: a badge, a
     * toast stack or a status pill all belong here, and entries order among
     * themselves. The layer itself is click-through — entries opt back into
     * pointer events — so an occupant never blocks the app underneath.
     *
     * This is the additive seat for a frame-wide surface of your own: a fresh
     * `id` is added beside the shipped entries instead of replacing them.
     */
    'shell.overlay': { kind: 'list'; scope: 'root' }
    /**
     * Window-chrome seat at the frame's top-left, over every main panel.
     * Mounted for narrow drawers and collapsed macOS desktop sidebars. macOS
     * traffic lights sit before it outside native fullscreen; browser controls
     * start at the frame edge.
     * OCCUPIED by ui-sidebar's reopen/New Session controls.
     *
     * While the seat is mounted the frame publishes
     * `--dsh-frame-leading-clearance` (the inline inset the seat's band
     * occupies, measured from the frame's left edge); a main panel whose
     * content reaches the top-left corner pads by it so nothing lands under
     * the lights or the controls.
     */
    'shell.leading': { kind: 'single'; scope: 'root' }
  }
}

// OwnerShare contracts — the render-side share the slot owner supplies at
// renderSlot. Registrants IMPORT these and compose their full component props
// from the framework-derived shares. Conversation business state and actions arrive through
// framework-standard hooks and each registrant's inject face, not owner props.

/** Sidebar owner share: live column state from the frame's concession solve. */
export interface SidebarOwnerProps {
  /** True when closed; a drawer is hidden, while other browser columns retain a rail. */
  collapsed: boolean
  /** Rendered sidebar width in px; a hidden drawer retains its expanded width. */
  width: number
  /** Present the retained sidebar content as an overlay drawer. */
  drawer: boolean
  /**
   * True while the frame eases its column tracks after a collapse, expand, or fold change, and false during a
   * resize drag or a viewport change; a sidebar that sets its own width eases it on the same curve meanwhile.
   */
  animating: boolean
}

/** Right column owner share: resolved normal geometry and opening eligibility. */
export interface RightbarOwnerProps {
  /** Resolved normal panel width in px, not the saved preference; zero if it cannot fit. */
  width: number
  /** Current frame width in px. */
  viewportWidth: number
  /**
   * Whether a normal right panel can retain 300px beside a 400px center.
   * Before a narrow opening, includes the space from collapsing the left sidebar.
   */
  canShow: boolean
}

/** Required services (cordis fiber inject — the loader passes all module exports as an object plugin). */
export const inject = ['slots', 'theme', 'locale', 'shortcuts']

/**
 * Client plugin body: provide ctx.layout, then one register() call — AppFrame
 * into 'root' with its child-slot declarations, the layout store seat,
 * and the shared root instance supplying commands and the panel-info source.
 * @param ctx - client root context.
 */
export function apply(ctx: ClientContext): void {
  ctx.effect(() => ctx.locale.register('shortcuts.layout', { zh, en, ja, es, fr, de, ru, pt }), 'layout: command labels')
  const t = ctx.locale.bind('shortcuts.layout')

  ctx.effect(() => {
    // Headless profiles can instantiate client registrations without browser media APIs.
    const query = typeof matchMedia === 'function'
      ? matchMedia('(device-posture: folded) and (orientation: landscape)') : undefined
    const foldedLandscape: HostObservable<boolean> = {
      getSnapshot: () => query?.matches ?? false,
      subscribe: (listener) => {
        query?.addEventListener('change', listener)
        return () => { query?.removeEventListener('change', listener) }
      },
    }
    const savedWidths = createSnapshotStore<unknown>(null, { persist: { name: LAYOUT_WIDTHS_STORAGE_KEY } })
    const handle = createLayoutStore(savedWidths.getSnapshot())
    const instance = handle.create()
    const store: typeof handle = { ...handle, create: () => instance }
    const disposeWidths = saveLayoutWidths(instance, savedWidths)
    const retainMainPanels = (): void => {
      instance.actions.retainMainPanels(ctx.slots.entries('main').flatMap(entry =>
        entry.options.key === undefined ? [] : [entry.options.key]))
    }
    const panelInfo: HostObservable<PanelInfo> = {
      getSnapshot: () => instance.getSnapshot().panelInfo,
      subscribe: listener => instance.subscribe(listener),
    }
    const sidebarOccupied: HostObservable<boolean> = {
      getSnapshot: () => ctx.slots.entries('sidebar').length > 0,
      subscribe: listener => ctx.slots.subscribe('sidebar', listener),
    }
    const savedAppearance = createSnapshotStore<unknown>(null, { persist: { name: APPEARANCE_KEY } })
    const appearance = new AppearanceRegistry(ctx.theme, savedAppearance.getSnapshot(), id => savedAppearance.set(id))
    const layout = Object.assign(new LayoutController(instance.actions, id =>
      ctx.slots.entries('main').some(entry => entry.options.key === id), panelInfo), { appearance })
    const disposePanelInfo = ctx.slots.provideRoot({ hooks: { panelInfo: layout.panelInfo }, props: { pairAppearance: appearance } })
    const disposeService = ctx.reflect.provide('layout', layout)
    const disposeRegistration = ctx.slots.register({
      name: 'root',
      locale: 'common',
      children: {
        'sidebar': { kind: 'single', scope: 'root' },
        'main': { kind: 'keyed', scope: 'root' },
        'rightbar': { kind: 'single', scope: 'root' },
        'shell.bottom': { kind: 'single', scope: 'root' },
        'shell.overlay': { kind: 'list', scope: 'root' },
        'shell.leading': { kind: 'single', scope: 'root' },
        'shell.document-title': { kind: 'single', scope: 'root' },
      },
      store,
      inject: (): AppFrameInjected => ({ hooks: { foldedLandscape, sidebarOccupied }, appearance }),
    }, AppFrame)
    const disposeShortcut = ctx.shortcuts.register({
      id: 'sidebar.left.toggle' as ShortcutCommandId, label: () => t('toggle'), aliases: ['sidebar', 'toggle left sidebar'],
      defaults: {
        'desktop:macos': { code: 'KeyB', modifiers: ['primary'] },
        'desktop:windows': { code: 'KeyB', modifiers: ['primary'] },
        'desktop:linux': { code: 'KeyB', modifiers: ['primary'] },
        'web:macos': { code: 'KeyB', modifiers: ['primary', 'alt'] },
        'web:windows': { code: 'KeyB', modifiers: ['primary', 'alt'] },
      },
      regions: ['page', 'editable'], modals: ['sidebar'],
      resolve: ({ modal }) => modal !== null && modal !== 'sidebar'
        ? { status: 'pass' }
        : { status: 'handled', run: () => { layout.toggleSidebar() } },
    })
    const disposePanels = ctx.slots.subscribe('main', retainMainPanels)
    retainMainPanels()
    return () => {
      disposeShortcut()
      layout.dispose()
      appearance.dispose()
      disposePanels()
      disposeRegistration()
      disposePanelInfo()
      disposeWidths()
      // provide()'s disposer settles asynchronously; teardown is synchronous fire-and-forget.
      void disposeService()
    }
  }, 'ui-layout: service + root registration')

  // Theme presentation: pure DOM writes from resolved snapshots — initial
  // state through the getter once, then event-driven only; no React path.
  ctx.effect(() => {
    const presenter = new ThemePresenter()
    presenter.start()
    presenter.apply(ctx.theme.getTheme())
    const off = ctx.on('theme/change', (snapshot) => { presenter.apply(snapshot) })
    return () => {
      off()
      presenter.dispose()
    }
  }, 'ui-layout: theme presenter')
}
