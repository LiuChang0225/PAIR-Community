/**
 * Chooses and mounts the directory picker backend once at boot. Advertise the same choice to every
 * rendered page so the browser invokes the mounted provider.
 * @see [How the choice is made](../README.md#how-the-choice-is-made)
 * @module @deepseek-ai/dsh-host-directory-picker-auto
 */

import { FiberState, symbols, type Context } from '@deepseek-ai/cordis'
// Empty type imports carry the `connection`, `loader`, and `webServer` Context
// merges for the reads below.
import type { Entry } from '@deepseek-ai/cordis-plugin-loader'
import type {} from '@deepseek-ai/dsh-client-connection'
import type {} from '@deepseek-ai/dsh-host-webserver'
import { launchedThroughSsh, launchEnvironmentOf } from '@deepseek-ai/dsh-launch-environment'
import { DIRECTORY_PICKER_BACKEND_KEY, type DirectoryPickerAdvertisement } from './advertisement.ts'
import { canExecute, hasLinuxChooserBinary } from './probe.ts'
import type { DirectoryPickerBackendKind } from './resolve.ts'
import { resolveDirectoryPickerBackend } from './resolve.ts'

export { canExecute, hasLinuxChooserBinary } from './probe.ts'
export type { DirectoryPickerBackendKind, DirectoryPickerEnv, DirectoryPickerHostFacts } from './resolve.ts'
export { resolveDirectoryPickerBackend } from './resolve.ts'

/** Cordis plugin name. */
export const name = 'directory-picker-auto'
/**
 * Required services: HTTP deployment settings (`webServer`), the Connection
 * trust policy (`connection`), and the entry tree the backend mounts into
 * (`loader`).
 */
export const inject = ['webServer', 'connection', 'loader']

/**
 * Host backend package per resolved kind — fixed composition vocabulary, not a
 * tunable. Exported because the reference is a runtime string the static
 * config gate cannot see in a yml row: `verify-cordis-config` requires every
 * app composing this chooser to declare both values as dependencies.
 */
export const BACKEND_PACKAGES: Record<DirectoryPickerBackendKind, string> = {
  native: '@deepseek-ai/dsh-host-directory-picker-native',
  browse: '@deepseek-ai/dsh-host-directory-picker-browse',
}

/**
 * Resolve the interaction from one boot-time sample, advertise it to every
 * rendered page, and mount its backend as a Loader entry. The effect's
 * disposer removes the entry and joins its fiber's teardown, so unloading
 * this plugin returns only after the backend (and its dependents) quiesced.
 * Browser-side surface registration is not tied to this fiber: both surfaces
 * are always registered Factory providers.
 * @param ctx - cordis context carrying the injected services.
 */
export async function apply(ctx: Context): Promise<void> {
  const backend = resolveDirectoryPickerBackend({
    bindHost: ctx.webServer.host,
    allowsRemoteAuthorities: ctx.connection.allowsRemoteAuthorities,
    platform: process.platform,
    ssh: launchedThroughSsh(launchEnvironmentOf(ctx)),
    env: process.env,
    linuxChooser: hasLinuxChooserBinary(process.env.PATH, canExecute),
  })

  // The advertisement is a structured index-injection row: it travels with
  // every rendered page, so the browser face reads it synchronously at
  // activation without a request. It does not wait for the backend to mount.
  const advertisement: DirectoryPickerAdvertisement = { kind: backend }
  ctx.on('webserver/index-inject', (table) => {
    table.push({ kind: 'global', name: DIRECTORY_PICKER_BACKEND_KEY, value: advertisement })
  })

  // Exact auto-created in-memory entry is not a configured include row.
  // Keep an original owner/entry witness for the existing root transaction.
  const original = <T extends object>(value: T): T => (Reflect.get(value, symbols.original) ?? value) as T
  const owner = original(ctx.fiber)
  const loader = original(ctx.loader)
  const ownedRoot = original(ctx[symbols.root].fiber)
  const rootGroup = original(loader.root)
  const witnessKey = Symbol.for('@pair/native-directory-picker-root/v1')
  await ctx.effect(async () => {
    // Root-tree create: the Loader root is in-memory (commit() is a no-op), so
    // the mounted backend row can never be persisted back into a config file.
    const name = BACKEND_PACKAGES[backend]
    const id = await ctx.loader.create({ name })
    let nativeBinding: Readonly<{
      owner: Context['fiber']; ownerUid: Context['fiber']['uid']; entry: Entry;
      fiber: Context['fiber']; fiberUid: Context['fiber']['uid']; options: Entry['options'];
      group: Entry['parent']; valid(): boolean
    }> | undefined
    try {
      const entry = ctx.loader.resolve(id)
      if (entry.fiber === undefined) throw new Error(`directory-picker-auto: failed to load ${name}`)
      await entry.fiber.await()
      if (backend === 'native') {
        const actualEntry = original(entry), actualFiber = original(entry.fiber.ctx.fiber)
        const ownerUid = owner.uid, fiberUid = actualFiber.uid
        if (Reflect.has(owner, witnessKey)) throw Error('Directory picker owner witness already present')
        nativeBinding = Object.freeze({
          owner, ownerUid, entry: actualEntry, fiber: actualFiber, fiberUid, options: actualEntry.options, group: rootGroup,
          valid: (): boolean => ownerUid !== null && owner.uid === ownerUid && owner.state === FiberState.ACTIVE
            && fiberUid !== null && actualFiber.uid === fiberUid && actualFiber.state === FiberState.ACTIVE
            && !!loader.store[id] && original(loader.store[id]) === actualEntry && !!actualEntry.fiber
            && original(actualEntry.fiber.ctx.fiber) === actualFiber && actualEntry.options === nativeBinding?.options
            && original(actualEntry.parent) === rootGroup,
        })
        Object.defineProperty(owner, witnessKey, { configurable: true, value: nativeBinding })
      }
    } catch (cause) {
      // Setup owns the entries it created until it returns the disposer: leaving
      // the backend mounted would make a retry collide with its own
      // directoryPicker registration.
      const disposal = ctx.loader.store[id]?.fiber?.dispose()
      ctx.loader.remove(id)
      await disposal
      throw cause
    }
    return async () => {
      try {
        // A real owned-root native shutdown already owns this exact generated
        // in-memory row through its prebound parent witness. Ordinary public
        // Loader.remove is fenced here (as it must be); root Group.stop uses
        // the existing disposal-only removal, not a configuration mutation.
        const authority = ownedRoot.constructor as unknown as {
          hasOwnedRootUpdateWitness?(fiber: Context['fiber']): boolean
          hasOwnedRootUpdateWitnessFor?(root: Context['fiber'], fiber: Context['fiber']): boolean
        }
        if (nativeBinding && authority.hasOwnedRootUpdateWitness?.(ownedRoot) === true) {
          const bound = nativeBinding, entry = loader.store[id]
          const fail = (code: string): never => {
            if (process.env.PAIR_M27_CARRIER_FIRST_QUALIFICATION === '1') console.error('PAIR_NATIVE_DIRECTORY_PICKER_ROOT_UNCONFIRMED', code)
            throw Error('PAIR_NATIVE_DIRECTORY_PICKER_ROOT_UNCONFIRMED')
          }
          if (Object.getOwnPropertyDescriptor(owner, witnessKey)?.value !== bound || bound.owner !== owner) fail('owner-binding')
          if (authority.hasOwnedRootUpdateWitnessFor?.(ownedRoot, owner) !== true
            || authority.hasOwnedRootUpdateWitnessFor?.(ownedRoot, bound.fiber) !== true) fail('root-membership')
          if (bound.options !== bound.entry.options || bound.options.id !== id || bound.options.name !== BACKEND_PACKAGES.native) fail('entry-identity')
          if (bound.group !== rootGroup || original(bound.entry.parent) !== rootGroup || original(loader.root) !== rootGroup) fail('group-identity')
          if (entry !== undefined && (original(entry) !== bound.entry || !entry.fiber || original(entry.fiber.ctx.fiber) !== bound.fiber)) fail('live-entry-identity')
          // If Group.stop already consumed the exact row, join its same
          // original backend Fiber. Otherwise perform only its own original
          // disposal-mode removal while the whole-root witness owns both.
          let disposal: ReturnType<Context['fiber']['dispose']>
          try { disposal = bound.fiber.dispose() } catch { return fail('backend-dispose-entry') }
          try { if (entry !== undefined) rootGroup.remove(id, true) } catch { return fail('group-remove') }
          try { await disposal } catch { return fail('backend-dispose-terminal') }
          if (loader.store[id] !== undefined || bound.fiber.uid !== null || bound.fiber.state !== FiberState.DISPOSED || bound.fiber.provisions.size !== 0) fail('physical-terminal')
          return
        }
        // Ordinary startup/unload (including user removal) keeps the stock
        // original Loader.remove path and existing public mutation fence.
        const entry = ctx.loader.store[id]
        if (entry === undefined) return
        const disposal = entry.fiber?.dispose()
        ctx.loader.remove(id)
        await disposal
      } finally {
        if (nativeBinding && Object.getOwnPropertyDescriptor(owner, witnessKey)?.value === nativeBinding) {
          Reflect.deleteProperty(owner, witnessKey)
        }
      }
    }
  }, 'directory-picker-auto: backend entry')
}
