/** Register a reversible appearance with the single native layout owner. */
import type { Context } from '@deepseek-ai/cordis'
import type { PairAppearanceRecipe } from '@deepseek-ai/dsh-client-ui-layout/client'
import './Console.css'

export const inject = ['layout']
export const name = 'pair-design-console'

/** Original PAIR adaptation of Geist's neutral surfaces and semantic actions.
 * Every override explicitly supplies both schemes. No fonts are overridden. */
export const consoleAppearance = {
  id: 'pair-console', label: 'Console', contractVersion: 1,
  navigation: 'column', canvasInset: 0,
  tokens: {
    '--pair-graphite': { light: '#171717', dark: '#EDEDED' },
    // Green belongs to the existing PAIR mark and positive business state only.
    '--pair-tint': { light: '#171717', dark: '#EDEDED' },
    '--console-focus-ring': { light: '#595959', dark: '#B3B3B3' },
    '--pair-focus': { light: 'rgba(0,0,0,.32)', dark: 'rgba(255,255,255,.38)' },
    '--pair-secondary-surface': { light: '#FAFAFA', dark: '#0A0A0A' },
    '--pair-control': { light: '#F5F5F5', dark: '#171717' },
    '--pair-selected': { light: '#EAEAEA', dark: '#242424' },
    '--pair-action': { light: '#171717', dark: '#EDEDED' },
    '--pair-action-label': { light: '#FFFFFF', dark: '#0A0A0A' },
    '--dsw-alias-bg-base': { light: '#FFFFFF', dark: '#080808' },
    '--dsw-alias-bg-layer-1': { light: '#FFFFFF', dark: '#101010' },
    '--dsw-alias-bg-layer-2': { light: '#F7F7F7', dark: '#171717' },
    '--dsw-alias-bg-layer-3': { light: '#EFEFEF', dark: '#242424' },
    '--dsw-alias-label-primary': { light: '#171717', dark: '#EDEDED' },
    '--dsw-alias-label-secondary': { light: '#595959', dark: '#A8A8A8' },
    '--dsw-alias-label-tertiary': { light: '#666666', dark: '#999999' },
    '--dsw-alias-label-caption': { light: '#666666', dark: '#999999' },
    '--dsw-alias-label-primary-foreground': { light: '#FFFFFF', dark: '#0A0A0A' },
    '--dsw-alias-brand-primary': { light: '#171717', dark: '#EDEDED' },
    '--dsw-alias-brand-primary-new-colorprimary-new-color': { light: '#171717', dark: '#EDEDED' },
    // The native business accent drives selection, focus and active controls, not success.
    '--dsw-alias-state-business-primary': { light: '#171717', dark: '#EDEDED' },
    '--dsw-alias-state-business-tertiary': { light: '#EAEAEA', dark: '#242424' },
    '--dsw-alias-label-primary-bluish': { light: '#1259AD', dark: '#8BB9FF' },
    '--dsw-alias-brand-text': { light: '#171717', dark: '#EDEDED' },
    '--dsw-alias-button-primary-fill': { light: '#171717', dark: '#EDEDED' },
    '--dsw-alias-button-primary-hover': { light: '#383838', dark: '#CCCCCC' },
    '--dsw-alias-button-info-fill': { light: '#171717', dark: '#EDEDED' },
    '--dsw-alias-button-info-hover': { light: '#383838', dark: '#CCCCCC' },
    '--dsw-alias-border-l1': { light: '#F0F0F0', dark: '#202020' },
    '--dsw-alias-border-l2': { light: '#E5E5E5', dark: '#303030' },
    '--dsw-alias-border-l3': { light: '#D4D4D4', dark: '#404040' },
    '--dsw-alias-border-l4': { light: '#A3A3A3', dark: '#616161' },
    '--dsw-alias-border-selected': { light: '#171717', dark: '#EDEDED' },
    '--dsw-alias-interactive-bg-hover': { light: '#F2F2F2', dark: '#202020' },
    '--dsw-alias-interactive-bg-active': { light: '#E5E5E5', dark: '#303030' },
    '--dsw-specific-sidebar-fill': { light: '#FAFAFA', dark: '#0D0D0D' },
    '--dsw-specific-sidebar-nav-item-active': { light: '#EAEAEA', dark: '#242424' },
    '--dsw-specific-sidebar-nav-item-active-accent': { light: '#171717', dark: '#EDEDED' },
    '--dsw-specific-input-major': { light: '#FFFFFF', dark: '#101010' },
    '--dsw-specific-bubble-highlight': { light: '#F5F5F5', dark: '#181818' },
    '--dsw-alias-settings-card-stroke': { light: '#E5E5E5', dark: '#303030' },
    '--dsw-radius-sm': { light: '6px', dark: '6px' },
    '--dsw-radius-md': { light: '6px', dark: '6px' },
    '--dsw-radius-lg': { light: '12px', dark: '12px' },
    '--dsw-radius-panel': { light: '12px', dark: '12px' },
  },
} satisfies PairAppearanceRecipe

export function apply(ctx: Context): void {
  const appearance = ctx.layout.appearance
  // Stock upstream or older PAIR has no optional contract. Remain inert.
  if (appearance === undefined) return
  ctx.effect(() => appearance.register(consoleAppearance), 'pair-console: native appearance')
}
