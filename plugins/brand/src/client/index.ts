/** Reversible PAIR theme, native brand surfaces, and browser identity. */

import './Workbench.css'
import './Panels.css'
import './Icons.css'
import { palette } from '../signature.ts'
import { iconTokens } from './graphics.ts'
import type { Context as ClientContext } from '@deepseek-ai/cordis'
import type { ThemeTokenOverrides } from '@deepseek-ai/dsh-client-ui-theme/client'
import type {} from '@deepseek-ai/dsh-api-session-controller/client'
import type {} from '@deepseek-ai/dsh-client-locale/client'
import type {} from '@deepseek-ai/dsh-client-ui-conversation/client'
import type { MainPanelId } from '@deepseek-ai/dsh-client-ui-layout/client'
import type {} from '@deepseek-ai/dsh-client-ui-renderer/client'
import type {} from '@deepseek-ai/dsh-client-ui-sidebar/client'
import { PairDocumentTitle, PairHeroBrand, PairSidebarMark, PairSidebarName } from './BrandSurfaces.tsx'
import { en, zh, type PairBrandKey } from './locales.ts'
import { AppearanceSettings, type AppearanceSettingsSource } from './AppearanceSettings.tsx'
import {
  PAIR_BRAND_SOURCE, PAIR_FAVICON_SIZE, PAIR_FAVICON_TYPE, PAIR_FAVICON_URL, PAIR_FAVICON_DARK_URL,
} from '../identity.ts'

declare module '@deepseek-ai/dsh-client-ui-slots/client' {
  interface LocaleNamespaceMap {
    /** PAIR product identity and empty-session promise. */
    'pair-brand': PairBrandKey
  }
}

/** Stable identity for this package's theme override layer. */
const PAIR_THEME_SOURCE = PAIR_BRAND_SOURCE

/** Dictionary namespace owned by the PAIR brand contribution. */
const NS = 'pair-brand'

/**
 * PAIR's engineering-green semantic token layer. Every value
 * carries both palette modes so switching schemes cannot leave a stale color.
 */
const PAIR_THEME_TOKENS: ThemeTokenOverrides = Object.freeze({
  ...iconTokens,
  '--pair-graphite': palette.graphite,
  '--pair-green': palette.green,
  '--pair-tint': { light: '#007342', dark: '#56D18B' },
  '--dsw-alias-label-primary-foreground': { light: '#FFFFFF', dark: '#1A1B1E' },
  '--dsw-alias-brand-primary': { light: '#00893D', dark: '#57D18B' },
  '--dsw-alias-brand-text': { light: '#007342', dark: '#62DB98' },
  '--dsw-alias-brand-primary-new-colorprimary-new-color': { light: '#00893D', dark: '#57D18B' },
  '--dsw-alias-state-business-primary': { light: '#007342', dark: '#56D18B' },
  '--dsw-alias-state-business-tertiary': { light: '#E7F5EC', dark: '#193C32' },
  '--dsw-alias-state-success-primary': { light: '#007342', dark: '#57D18B' },
  '--dsw-alias-button-primary-fill': { light: '#222326', dark: '#F0F1F2' },
  '--dsw-alias-button-primary-hover': { light: '#36383C', dark: '#D8DADE' },
  '--dsw-alias-button-info-fill': { light: '#222326', dark: '#F0F1F2' },
  '--dsw-alias-button-info-hover': { light: '#36383C', dark: '#D8DADE' },

  // Neutral reading surfaces. Use the host font stack and the user's font settings.
  '--dsw-alias-bg-base': { light: '#FFFFFF', dark: '#1A1B1E' },
  '--dsw-alias-bg-layer-1': { light: '#FFFFFF', dark: '#232528' },
  '--dsw-alias-bg-layer-2': { light: '#FFFFFF', dark: '#2A2C2F' },
  '--dsw-alias-bg-layer-3': { light: '#FFFFFF', dark: '#323538' },
  '--dsw-alias-label-primary': { light: '#1C1D20', dark: '#F3F5F6' },
  '--dsw-alias-label-secondary': { light: '#62656B', dark: '#C0C7CE' },
  '--dsw-alias-label-tertiary': { light: '#6D7076', dark: '#ABB3BA' },
  '--dsw-alias-label-caption': { light: '#6C7075', dark: '#A1AAB2' },
  '--dsw-alias-label-primary-bluish': { light: '#006E40', dark: '#80EABE' },
  '--dsw-alias-border-l1': { light: 'rgba(23,25,31,.045)', dark: 'rgba(245,246,250,.07)' },
  '--dsw-alias-border-l2': { light: 'rgba(23,25,31,.085)', dark: 'rgba(245,246,250,.11)' },
  '--dsw-alias-border-l3': { light: 'rgba(23,25,31,.115)', dark: 'rgba(245,246,250,.15)' },
  '--dsw-alias-border-l4': { light: 'rgba(23,25,31,.17)', dark: 'rgba(245,246,250,.22)' },
  '--dsw-alias-interactive-bg-hover': { light: 'rgba(23,25,31,.055)', dark: 'rgba(230,244,249,.08)' },
  '--dsw-alias-interactive-bg-active': { light: 'rgba(23,25,31,.09)', dark: 'rgba(230,244,249,.14)' },
  '--dsw-specific-sidebar-fill': { light: '#F6F6F7', dark: '#16171A' },
  '--dsw-specific-sidebar-nav-item-active': { light: '#E8E8EA', dark: '#2E3034' },
  '--dsw-specific-sidebar-nav-item-active-accent': { light: '#007342', dark: '#56D18B' },
  '--dsw-specific-input-major': { light: '#FFFFFF', dark: '#232427' },
  '--dsw-specific-bubble-highlight': { light: '#F5F5F6', dark: '#292A2E' },
  '--dsw-alias-settings-card-stroke': { light: 'rgba(23,25,31,.09)', dark: 'rgba(245,246,250,.13)' },
  '--dsw-radius-sm': { light: '7px', dark: '7px' },
  '--dsw-radius-md': { light: '9px', dark: '9px' },
  '--dsw-radius-lg': { light: '12px', dark: '12px' },
  '--dsw-radius-panel': { light: '18px', dark: '18px' },
  '--pair-secondary-surface': { light: '#F6F6F7', dark: '#1F2225' },
  '--pair-control': { light: '#F4F5F5', dark: '#2A2C2F' },
  '--pair-selected': { light: '#E4F2EA', dark: '#203E32' },
  '--pair-action': { light: '#007342', dark: '#70DDA3' },
  '--pair-action-label': { light: '#FFFFFF', dark: '#10241C' },
  '--pair-panel-shadow': { light: '0 1px 2px #13283108, 0 5px 16px #13283106', dark: '0 2px 6px #0002' },
  '--pair-lift-shadow': { light: '0 2px 4px #182C3308, 0 9px 24px #182C3310', dark: '0 6px 18px #0003' },
  '--pair-focus': { light: 'rgba(0,132,76,.22)', dark: 'rgba(82,218,157,.29)' },
})

/** Services required by the PAIR theme, slots, title, and localized Hero. */
export const inject = ['theme', 'slots', 'locale', 'layout', 'sessions']

/**
 * Adopt the Host-projected PAIR favicon, or install a reversible fallback for
 * client-only carriers that do not transform index HTML.
 * @returns Disposer that releases the runtime marker or fallback element.
 */
function installFavicon(): () => void {
  const projected = [...document.querySelectorAll<HTMLLinkElement>('link[data-dsh-boot-brand-favicon]')]
    .filter(link => [PAIR_FAVICON_URL, PAIR_FAVICON_DARK_URL].includes(link.getAttribute('href') ?? ''))
  if (projected.length) {
    for (const icon of projected) icon.dataset.pairBrandFavicon = ''
    return () => { for (const icon of projected) delete icon.dataset.pairBrandFavicon }
  }
  // A client-only carrier can still have both stock, media-specific icons.
  // Temporarily disable them so the only tab icon is the PAIR PNG in either theme.
  const previous = [...document.head.querySelectorAll<HTMLLinkElement>('link[rel~="icon"]')]
    .map(link => [link, link.rel] as const)
  for (const [link] of previous) link.removeAttribute('rel')
  const icons = [PAIR_FAVICON_URL, PAIR_FAVICON_DARK_URL].map(url => {
    const icon = document.createElement('link')
    icon.rel = 'icon'
    icon.type = PAIR_FAVICON_TYPE
    icon.sizes.value = PAIR_FAVICON_SIZE
    icon.href = url
    if (url === PAIR_FAVICON_DARK_URL) icon.media = '(prefers-color-scheme: dark)'
    icon.dataset.pairBrandFavicon = ''
    return icon
  })
  document.head.append(...icons)
  return () => {
    for (const icon of icons) icon.remove()
    for (const [link, rel] of previous) if (!link.hasAttribute('rel')) link.rel = rel
  }
}

/**
 * Install the PAIR token layer and remove it with the plugin fiber.
 * @param ctx - client context carrying the theme registry.
 */
export function apply(ctx: ClientContext): void {
  ctx.effect(() => ctx.locale.register(NS, { zh, en }), 'pair-brand: dictionaries')
  // An optional PAIR capability, not an original DSH requirement.
  const appearance = (ctx.layout as typeof ctx.layout & { appearance?: AppearanceSettingsSource & { register(input: {
    id: string; label: string; contractVersion: 1; tokens: ThemeTokenOverrides;
    navigation: 'column' | 'drawer'; canvasInset: number
  }): () => void } }).appearance
  ctx.effect(
    () => appearance?.register({ id: 'pair-default', label: 'PAIR', contractVersion: 1,
      tokens: PAIR_THEME_TOKENS, navigation: 'column', canvasInset: 0 })
      ?? ctx.theme.overrideTokens(PAIR_THEME_SOURCE, PAIR_THEME_TOKENS),
    'pair-brand: theme token layer',
  )
  if (appearance && typeof appearance.getSnapshot === 'function' && typeof appearance.select === 'function'
    && typeof appearance.subscribe === 'function') {
    ctx.slots.inject('settings.general.item', () => ctx.slots.register({
      name: 'settings.general.item', id: 'pair-design', order: 10.5, locale: NS,
      inject: () => ({ appearance }),
    }, AppearanceSettings))
  }
  ctx.slots.inject('sidebar.brand.mark', () => ctx.slots.inject('sidebar.brand.lockup', function* () {
    yield ctx.slots.register({ name: 'sidebar.brand.mark', priority: -100 }, PairSidebarMark)
    yield ctx.slots.register({ name: 'sidebar.brand.lockup', priority: -100, locale: NS }, PairSidebarName)
  }))
  // RC1's public active-slot view excludes abdicated/shadowed registrations.
  // A launcher must target only an actually renderable owning panel.
  const panels = () => ctx.slots.entriesOfSlot('main').map(entry => entry.options.key).join(' ')
  const launchers = {
    subscribe: (notify: () => void) => ctx.slots.subscribe('main', notify),
    panels,
    open(panel: string) {
      if (!panels().split(' ').includes(panel)) return
      ctx.layout.selectPanel(panel as MainPanelId)
    },
  }
  ctx.slots.inject('conversation.hero.identity', () => ctx.slots.register({
    name: 'conversation.hero.identity',
    locale: NS, inject: () => ({ launchers }),
  }, PairHeroBrand))
  // Last in the chain. The host keeps disabled, queue and non-blank prompts.
  ctx.slots.inject('conversation.input.placeholder', () => ctx.slots.register({
    name: 'conversation.input.placeholder', locale: NS, priority: 1000,
    select: ({ sessionId }) => {
      const locale = ctx.locale.getLocale().active
      if (locale !== 'zh' && locale !== 'en') return null
      const session = ctx.sessions.list.getSnapshot().byId[sessionId]
      return session?.blank && session.retainedBy.mainView ? sessionId : null
    },
  }, ({ t }) => t('hero.hint')))
  ctx.slots.inject('shell.document-title', () =>
    ctx.slots.register({ name: 'shell.document-title' }, PairDocumentTitle))
  // Cordis may retain a loaded stylesheet after a plugin is deactivated.
  ctx.effect(() => {
    document.body.setAttribute('data-pair-workbench', '')
    return () => document.body.removeAttribute('data-pair-workbench')
  }, 'pair-brand: workbench chrome')
  ctx.effect(installFavicon, 'pair-brand: favicon')
}
