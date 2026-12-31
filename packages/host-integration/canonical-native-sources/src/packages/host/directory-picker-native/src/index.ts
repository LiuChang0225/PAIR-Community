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
import { pickWin32Directory } from './win32-dialog.ts'
import { spawnDialogWorker, closeThreadWindows } from './win32-dialog-host.ts'

type ProfileUse = { enter(): () => void; retain(): () => void; quiet(): boolean }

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
  private updateUse(): ProfileUse | undefined {
    return this.updateProfile && Reflect.getOwnPropertyDescriptor(this.updateProfile, Symbol.for('@pair/native-profile-credential-request-use/v1'))?.value
  }

  // A local count of accepted picker operations, alongside the existing
  // immutable profile ledger. No new queue, child registry or stop authority.
  private windowsAccepted = 0
  private windowsUse(acquire: () => () => void): () => void {
    const leave = acquire()
    this.windowsAccepted++
    let active = true
    return () => { if (active) { active = false; leave(); this.windowsAccepted-- } }
  }

  private pickOwnedWin32(signal: AbortSignal, use: ProfileUse, spawn = spawnDialogWorker, close = closeThreadWindows): Promise<string | null> {
    return pickWin32Directory(signal, {
      spawnWorker: data => {
        const physical = this.windowsUse(() => use.retain())
        let worker: ReturnType<typeof spawnDialogWorker>
        try { worker = spawn(data) } catch (error) { physical(); throw error }
        // IPC done/error/exit/kill/unref cannot prove the actual worker's
        // process and inherited IPC/stdio are closed. Attach synchronously.
        worker.once('close', physical)
        return worker
      },
      closeThreadWindows: async threadId => {
        const posted = this.windowsUse(() => use.retain())
        try { await close(threadId) } finally { posted() }
      },
    })
  }

  // Captured at construction, never infer ownership from a caller's proxy or
  // a later same-UID service. This is a read-only host qualification witness.
  protected nativeUpdateOwnerMatches(profile: object, owner: object, platform: 'darwin' | 'win32' = 'darwin'): boolean {
    if (process.platform !== platform || (platform !== 'darwin' && platform !== 'win32')) return false
    const use = this.updateUse()
    const same = profile === this.updateProfile && owner === this.updateOwner
      && this.updateOwner.uid !== null && this.updateOwner.uid === this.updateOwnerUid && this.updateOwner.state === FiberState.ACTIVE
      && typeof use?.enter === 'function' && typeof use?.retain === 'function'
    if (platform === 'darwin') return same
    return same && process.arch === 'x64' && this.windowsOwnerIdle()
  }
  private windowsOwnerIdle(): boolean {
    const descriptor = this.updateProfile && Reflect.getOwnPropertyDescriptor(this.updateProfile, Symbol.for('@pair/native-profile-credential-request-use/v1'))
    const use = this.updateUse()
    return !!descriptor && descriptor.configurable === false && descriptor.writable === false && descriptor.value === use
      && !!use && Object.isFrozen(use) && typeof use.quiet === 'function' && this.windowsAccepted === 0
  }

  private readonly nativeCapability: DirectoryPickerCapability = {
    kind: 'native',
    /* v8 ignore next -- pure forward to pickNativeDirectory (its spec owns behavior); invoking here opens a real chooser. */
    pick: signal => {
      const use = this.updateUse()
      if (!use) return pickNativeDirectory(signal)
      const release = process.platform === 'win32' ? this.windowsUse(() => use.enter()) : use.enter()
      try {
        const result = pickNativeDirectory(signal, {
          pickWin32Dialog: requestSignal => this.pickOwnedWin32(requestSignal, use),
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
