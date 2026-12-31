// Same existing native launcher profile owner. A local owner permit does not
// create another ledger, schedule or resource registry.
import { symbols, FiberState, type Context } from '@deepseek-ai/cordis'
interface NativeProfileUse {
  assertOpen(): void
  enter(): () => void
  retain(): () => void
  track<T extends PromiseLike<unknown>>(value: T): T
  hold(): () => void
  quiet(): boolean
  exposeLegacy(): void
}
const noop = () => {}
// Cordis service methods are invoked through caller proxies, not JS private-field receivers.
export const originalNativeOwner=(owner: object):object=>Reflect.get(owner,symbols.original)??owner

export function nativeProfileOwner(ctx: Context, name: string, owner: object) {
  const mounted: unknown = Reflect.apply(ctx.get, ctx, ['profileContext'])
  const profile = mounted !== null && typeof mounted === 'object' ? Reflect.get(mounted, symbols.original) ?? mounted : undefined
  const root = profile === undefined ? undefined : Reflect.getOwnPropertyDescriptor(profile, Symbol.for('@pair/native-profile-credential-request-use/v1'))?.value as NativeProfileUse | undefined
  const fiber = ctx.fiber, uid = fiber.uid
  let held: symbol | undefined
  const orig = (v: object) => Reflect.get(v, symbols.original) ?? v
  const live = () => {
    try {
      const now = Reflect.apply(ctx.get, ctx, [name]) as object | undefined
      return uid !== null && fiber.uid === uid && fiber.state === FiberState.ACTIVE && now !== undefined && orig(now) === orig(owner)
    } catch { return false }
  }
  const assertOpen = () => {
    if (root === undefined) return
    root.assertOpen()
    if (!live()) throw Error('PAIR_CONNECTOR_NATIVE_OWNER_INVALIDATED')
  }
  const enter = () => { assertOpen(); return root?.enter() ?? noop }
  return {
    assertOpen, enter, retain: () => root?.retain() ?? noop,
    track: <T extends PromiseLike<unknown>>(value: T): T => root?.track(value) ?? value,
    unknown: () => root?.exposeLegacy(),
    fence(localQuiet: () => boolean) {
      if (held !== undefined || !live() || root === undefined) throw Error('PAIR_CONNECTOR_NATIVE_OWNER_UNCONFIRMED')
      const token = Symbol(), release = root.hold()
      held = token
      const valid = () => held === token && live()
      return { valid, localQuiet: () => valid() && localQuiet(), quiet: () => valid() && localQuiet() && root.quiet(),
        reopen: () => { if (!valid()) throw Error('PAIR_CONNECTOR_NATIVE_OWNER_INVALIDATED'); held = undefined; release() } }
    },
  }
}
