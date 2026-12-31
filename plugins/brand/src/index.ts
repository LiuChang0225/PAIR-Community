/** Host bootstrap for the PAIR browser-brand client plugin. */

import type { Context } from '@deepseek-ai/cordis'
import type {} from '@deepseek-ai/dsh-host-webserver'
import type {} from '@deepseek-ai/dsh-system-prompt'
import { registerPairProductIdentity } from './identity.ts'
import { injectPairBootBrand } from './boot-brand.ts'
import { registerBrandAssets } from './assets.ts'

/** Cordis plugin name. */
export const name = 'pair-brand'

/**
 * Project PAIR identity into each Web index response when the HTTP carrier is
 * composed. Raw transforms run after structured boot injections, so the
 * identity precedes the boot scripts regardless of plugin registration order.
 * @param ctx - Host context that may acquire the Web index-transform service.
 */
export function apply(ctx: Context): void {
  ctx.inject(['systemPrompt'], (promptCtx) => {
    promptCtx.effect(() => registerPairProductIdentity(promptCtx.systemPrompt), 'pair-brand: product identity guidance')
  })
  ctx.inject(['webServer'], (httpCtx) => {
    httpCtx.effect(() => registerBrandAssets(httpCtx), 'pair-brand: original artwork')
    httpCtx.effect(
      () => httpCtx.webServer.tapIndex(injectPairBootBrand),
      'pair-brand: initial browser identity',
    )
  })
}
