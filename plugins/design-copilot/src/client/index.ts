import type { Context } from '@deepseek-ai/cordis'
import type { PairAppearanceRecipe } from '@deepseek-ai/dsh-client-ui-layout/client'
import './Copilot.css'

export const name = 'pair-design-copilot'
export const inject = ['layout']
const pair = (light: string, dark: string) => ({ light, dark })
/** Original PAIR adaptation of public Copilot Desktop and Primer references:
 * quiet neutral working surfaces, restrained borders and explicit focus.
 * PAIR's logo, error/warning/success and permission semantics are unchanged.
 * No claim of closed-source Desktop's exact component implementation. */
export const copilotAppearance: PairAppearanceRecipe = {
  id: 'pair-copilot', label: 'PAIR Copilot', contractVersion: 1,
  navigation: 'column', canvasInset: 0,
  tokens: {
    '--copilot-focus-ring': pair('#0969DA', '#79B8FF'),
    '--pair-graphite': pair('#24292F', '#E6EDF3'),
    '--pair-tint': pair('#24292F', '#E6EDF3'),
    '--pair-secondary-surface': pair('#F6F8FA', '#161B22'),
    '--pair-control': pair('#F6F8FA', '#21262D'),
    '--pair-selected': pair('#EAEFF4', '#21262D'),
    '--pair-action': pair('#24292F', '#E6EDF3'),
    '--pair-action-label': pair('#FFFFFF', '#0D1117'),
    '--pair-focus': pair('rgba(9,105,218,.35)', 'rgba(121,184,255,.40)'),
    '--dsw-alias-bg-base': pair('#FFFFFF', '#0D1117'),
    '--dsw-alias-bg-layer-1': pair('#FFFFFF', '#161B22'),
    '--dsw-alias-bg-layer-2': pair('#F6F8FA', '#21262D'),
    '--dsw-alias-bg-layer-3': pair('#EAEFF4', '#30363D'),
    '--dsw-alias-label-primary': pair('#24292F', '#E6EDF3'),
    '--dsw-alias-label-secondary': pair('#57606A', '#A0AAB6'),
    '--dsw-alias-label-tertiary': pair('#57606A', '#A0AAB6'),
    '--dsw-alias-label-caption': pair('#59636E', '#A4ABB4'),
    '--dsw-alias-label-primary-bluish': pair('#075DC4', '#79B8FF'),
    '--dsw-alias-label-primary-foreground': pair('#FFFFFF', '#0D1117'),
    '--dsw-alias-brand-primary': pair('#24292F', '#E6EDF3'),
    '--dsw-alias-brand-text': pair('#24292F', '#E6EDF3'),
    '--dsw-alias-brand-primary-new-colorprimary-new-color': pair('#24292F', '#E6EDF3'),
    '--dsw-alias-state-business-primary': pair('#24292F', '#E6EDF3'),
    '--dsw-alias-state-business-tertiary': pair('#EAEFF4', '#30363D'),
    '--dsw-alias-button-primary-fill': pair('#24292F', '#E6EDF3'),
    '--dsw-alias-button-primary-hover': pair('#424A53', '#F0F6FC'),
    '--dsw-alias-button-info-fill': pair('#24292F', '#566C83'),
    '--dsw-alias-button-info-hover': pair('#424A53', '#58718B'),
    '--dsw-alias-border-l1': pair('#EAEEF2', '#21262D'),
    '--dsw-alias-border-l2': pair('#D8DEE4', '#30363D'),
    '--dsw-alias-border-l3': pair('#C6CDD5', '#484F58'),
    '--dsw-alias-border-l4': pair('#8C959F', '#6E7681'),
    '--dsw-alias-border-selected': pair('#0969DA', '#79B8FF'),
    '--dsw-alias-interactive-bg-hover': pair('#EAEFF4', '#21262D'),
    '--dsw-alias-interactive-bg-active': pair('#DDE4EB', '#30363D'),
    '--dsw-specific-sidebar-fill': pair('#F6F8FA', '#161B22'),
    '--dsw-specific-sidebar-nav-item-active': pair('#EAEFF4', '#21262D'),
    '--dsw-specific-sidebar-nav-item-active-accent': pair('#24292F', '#E6EDF3'),
    '--dsw-specific-input-major': pair('#FFFFFF', '#161B22'),
    '--dsw-specific-bubble-highlight': pair('#F6F8FA', '#1C2128'),
    '--dsw-alias-settings-card-stroke': pair('#D8DEE4', '#30363D'),
    '--dsw-radius-sm': pair('6px','6px'),
    '--dsw-radius-md': pair('8px','8px'),
    '--dsw-radius-lg': pair('12px','12px'),
    '--dsw-radius-panel': pair('12px','12px'),
  },
}

export function apply(ctx: Context): void {
  const appearance = ctx.layout.appearance
  if (!appearance) return
  ctx.effect(() => appearance.register(copilotAppearance), 'PAIR Copilot: native appearance recipe')
}
