// Existing original launcher profile lifetime. No new ledger, queue or lock.
import { symbols, type Context } from '@deepseek-ai/cordis'
export function captureNativeProfileUse(ctx: Context) {
  const value = Reflect.apply(ctx.get, ctx, ['profileContext'])
  const owner = value && (Reflect.get(value, symbols.original) ?? value)
  const use = owner && Reflect.getOwnPropertyDescriptor(owner, Symbol.for('@pair/native-profile-credential-request-use/v1'))?.value as { retain(): () => void; enter(): () => void; quiet(): boolean; assertOpen(): void } | undefined
  function run<T>(work: () => Promise<T>, admitted: boolean): Promise<T> {
      if (!use) return work()
      const leave = admitted ? use.enter() : use.retain()
      try {
        const task = work()
        void Promise.resolve(task).then(leave, leave)
        return task
      } catch (error) {
        leave()
        throw error
      }
  }
  return { sealedQuiet(): boolean { if (!use || !use.quiet()) return false; try { use.assertOpen(); return false } catch (error) { return error instanceof Error && error.message.includes("PAIR_PROFILE_CREDENTIAL_USE_FENCED") } }, retain(): () => void { return use?.retain() ?? (() => {}) }, admitSync<T>(work: () => T): T { const leave = use?.enter(); try { return work() } finally { leave?.() } }, through<T>(work: () => Promise<T>): Promise<T> { return run(work, false) }, admit<T>(work: () => Promise<T>): Promise<T> { return run(work, true) } }
}
