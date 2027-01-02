/** Original PAIR layout, renderer and slots remain the sole UI owners. */
import { createElement as h } from 'react'
import type { Context } from '@deepseek-ai/cordis'
import type {} from '@deepseek-ai/dsh-client-ui-renderer/client'
import type {} from '@deepseek-ai/dsh-client-ui-theme/client'
import type {} from '@deepseek-ai/dsh-client-ui-layout/client'
import { FOCUS_ID, focusRecipe } from './recipe.ts'
import './focus.css'

export const name = 'pair-appearance-focus'
export const inject = ['layout', 'slots', 'theme']

function FocusMark() {
  return h('span', {
    className: 'pair-focus-mark', 'data-pair-focus-mark': '', 'aria-hidden': true,
  }, h('span', { className: 'pair-focus-mark-dot' }), 'FOCUS')
}

/** No default selection; the native shared picker owns the user's preference. */
export function apply(ctx: Context): void {
  const appearance = ctx.layout.appearance
  if (!appearance) return
  ctx.effect(() => appearance.register(focusRecipe), 'PAIR Focus: native appearance recipe')
  ctx.effect(() => {
    let release: (() => void) | undefined
    const sync = () => {
      if (appearance.getSnapshot().active.id === FOCUS_ID) {
        release ??= ctx.slots.register({ name: 'shell.overlay', id: 'pair-focus-mark' }, FocusMark)
      } else {
        release?.()
        release = undefined
      }
    }
    const off = appearance.subscribe(sync)
    sync()
    return () => { off(); release?.() }
  }, 'PAIR Focus: active-only native presentation mark')
}
