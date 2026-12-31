// Existing original launcher profile lifetime. No new ledger, queue or lock.
import { symbols, type Context } from '@deepseek-ai/cordis'
export function captureNativeProfileUse(ctx: Context) {
  const value = Reflect.apply(ctx.get, ctx, ['profileContext'])
  const owner = value && (Reflect.get(value, symbols.original) ?? value)
  const use = owner && Reflect.getOwnPropertyDescriptor(owner, Symbol.for('@pair/native-profile-credential-request-use/v1'))?.value as { retain(): () => void } | undefined
  return {
    through<T>(work: () => Promise<T>): Promise<T> {
      if (!use) return work()
      const leave = use.retain()
      try {
        const task = work()
        void Promise.resolve(task).then(leave, leave)
        return task
      } catch (error) {
        leave()
        throw error
      }
    },
  }
}
