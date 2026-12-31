/**
 * Opens a native directory chooser on the Host display. Remote operators need the browse provider. Windows
 * runs the COM dialog on a child process's main thread.
 * @see [Platform mechanics](../README.md#platform-mechanics)
 * @module @deepseek-ai/dsh-host-directory-picker-native
 */

import { DirectoryPicker } from '@deepseek-ai/dsh-host-directory-picker'
import type { DirectoryPickerCapability } from '@deepseek-ai/dsh-host-directory-picker'
import { FiberState, symbols } from '@deepseek-ai/cordis'
import { runNativeCommand } from '@deepseek-ai/dsh-native-command'
import { pickNativeDirectory } from './native-picker.ts'

export type { DirectoryPickerInternals, DirectoryPickerRunner } from './native-picker.ts'
export { pickNativeDirectory } from './native-picker.ts'

/** The `ctx.directoryPicker` native implementation (stable capability object per service life). */
export default class NativeDirectoryPicker extends DirectoryPicker {
  private readonly updateProfile: object | undefined = (() => {
    const mounted: unknown = Reflect.apply(this.ctx.get, this.ctx, ['profileContext'])
    return mounted !== null && typeof mounted === 'object' ? Reflect.get(mounted, symbols.original) ?? mounted : undefined
  })()
  private readonly updateOwner = Reflect.get(this.ctx.fiber, symbols.original) ?? this.ctx.fiber
  private readonly updateOwnerUid = this.updateOwner.uid
  private updateUse(): { enter(): () => void; retain(): () => void; quiet(): boolean } | undefined {
    return this.updateProfile && Reflect.getOwnPropertyDescriptor(this.updateProfile, Symbol.for('@pair/native-profile-credential-request-use/v1'))?.value
  }

  // Captured at construction, never infer ownership from a caller's proxy or
  // a later same-UID service. This is a read-only host qualification witness.
  protected nativeUpdateOwnerMatches(profile: object, owner: object): boolean {
    return process.platform === 'darwin' && profile === this.updateProfile && owner === this.updateOwner
      && this.updateOwner.uid !== null && this.updateOwner.uid === this.updateOwnerUid && this.updateOwner.state === FiberState.ACTIVE
      && typeof this.updateUse()?.enter === 'function' && typeof this.updateUse()?.retain === 'function'
  }

  private readonly nativeCapability: DirectoryPickerCapability = {
    kind: 'native',
    /* v8 ignore next -- pure forward to pickNativeDirectory (its spec owns behavior); invoking here opens a real chooser. */
    pick: signal => {
      const use = this.updateUse()
      if (!use) return pickNativeDirectory(signal)
      const release = use.enter()
      try {
        const result = pickNativeDirectory(signal, {
          // Only the original command's actual close releases this second
          // accepted obligation; consumer abort/result is not physical close.
          run: (command, args, requestSignal, window) => runNativeCommand(command, args, requestSignal, window, terminal => {
            const physical = use.retain()
            void terminal.then(physical, physical)
          }),
        })
        void result.then(release, release)
        return result
      } catch (error) {
        release()
        throw error
      }
    },
  }

  /**
   * The native interaction capability.
   * @returns the stable `native` capability object.
   */
  capability(): DirectoryPickerCapability {
    return this.nativeCapability
  }
}
