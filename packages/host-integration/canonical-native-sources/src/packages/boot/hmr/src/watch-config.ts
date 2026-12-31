/** Exact-path watching for live profile patch files outside Cordis module roots. */
import { dirname, relative, resolve, sep } from 'node:path'
import { realpath, stat } from 'node:fs/promises'
import { watch, type FSWatcher, type ChokidarOptions } from 'chokidar'
import { lstatSync, readFileSync, realpathSync } from 'node:fs'
import { createHash } from 'node:crypto'
import type { Context } from '@deepseek-ai/cordis'

const registrations = new WeakMap<Context, Set<string>>()

/** Pinned Chokidar 5 native accepted stabilization/atomic-unlink work. A
 * close Promise alone drops listeners and does not drain these maps. */
export function watchIdle(watcher: FSWatcher): boolean {
  return watcher._pendingWrites instanceof Map && watcher._pendingWrites.size === 0
    && watcher._pendingUnlinks instanceof Map && watcher._pendingUnlinks.size === 0
    && watcher._streams instanceof Set && watcher._streams.size === 0
    && watcher._closers instanceof Map
}

export function watchClosed(watcher: FSWatcher): boolean {
  return watchIdle(watcher) && watcher.closed === true
    && watcher._closePromise instanceof Promise && watcher._closers.size === 0
    && watcher._watched instanceof Map && watcher._watched.size === 0
}

export type UpdateWatchObservation = {
  busy(): boolean
  retire(deadline: number, begin: () => void): Promise<void>
  retired(): boolean
}

// Exact direct config file evidence. The native watcher may not have emitted
// a notification yet; a different current file must not look applied merely
// because a Chokidar queue is empty. A missing file is a distinct observation.
// Only the in-memory qualification observer retains the digest, never contents.
function configInput(filename: string): string | undefined {
  try {
    const before = lstatSync(filename, {bigint: true})
    if (!before.isFile() || before.nlink !== 1n || realpathSync(filename) !== filename) return undefined
    const identity = (s: typeof before) => [s.dev,s.ino,s.size,s.mtimeNs,s.ctimeNs].join(':')
    const bytes = readFileSync(filename)
    const after = lstatSync(filename, {bigint: true})
    if (!after.isFile() || after.nlink !== 1n || identity(before) !== identity(after) || BigInt(bytes.length) !== before.size) return undefined
    return identity(after) + ':' + createHash('sha256').update(bytes).digest('hex')
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code === 'ENOENT') {
      try { lstatSync(filename); return undefined } catch (next) { return (next as NodeJS.ErrnoException).code === 'ENOENT' ? 'missing' : undefined }
    }
    return undefined
  }
}

async function findWatchRoot(filename: string): Promise<{ filename: string; root: string; depth: number }> {
  let root = dirname(filename)
  let depth = 0
  while (true) {
    try {
      if (!(await stat(root)).isDirectory()) throw new Error(`config watch parent is not a directory: ${root}`)
      const canonicalRoot = await realpath(root)
      return { filename: resolve(canonicalRoot, relative(root, filename)), root: canonicalRoot, depth }
    } catch (error) {
      if ((error as NodeJS.ErrnoException).code !== 'ENOENT') throw error
      const parent = dirname(root)
      if (parent === root) throw error
      root = parent
      depth += 1
    }
  }
}

/**
 * Watch one patch path and its parent chain without subscribing to sibling files or directories.
 * Missing parents are observed as they appear; refresh callbacks run serially.
 * @param ctx Context that owns watcher disposal and receives refresh failures.
 * @param filename Absolute patch-file path.
 * @param options Deployment watcher options; configuration watches enable write stabilization by default.
 * @param refresh Callback for additions, changes, and removals.
 * @param inTransaction Whether disposal is running inside the refresh being removed.
 * @returns A disposer that closes the watcher and drains its current refresh.
 * @throws When path resolution, watcher startup, or effect registration fails.
 */
export async function watchConfig(
  ctx: Context, filename: string, options: ChokidarOptions, refresh: () => Promise<void> | void,
  inTransaction: () => boolean = () => false,
  observeUpdate?: (watch: UpdateWatchObservation) => void,
): Promise<() => Promise<void>> {
  const target = await findWatchRoot(filename)
  const paths = registrations.get(ctx) ?? new Set<string>()
  registrations.set(ctx, paths)
  if (paths.has(target.filename)) throw new Error(`config path already registered: ${filename}`)
  const { cwd: _cwd, ignored: _ignored, ...watchOptions } = options
  const watcher = watch(target.root, {
    // Stabilized events bypass Chokidar's lossy 50 ms change-event throttle.
    awaitWriteFinish: true, ...watchOptions, depth: target.depth, ignoreInitial: false,
    ignored: (path) => {
      const remainder = relative(resolve(path), target.filename)
      return remainder === '..' || remainder.startsWith(`..${sep}`)
    },
  })
  paths.add(target.filename)
  const state = { dirty: false }
  let running: Promise<void> | undefined
  // Existing content needs actual initial refresh confirmation. Only an
  // observed absence can be initially settled without a native add event.
  let applied = observeUpdate && configInput(target.filename) === 'missing' ? 'missing' : undefined as string | undefined
  let updateFailed = false
  let updateRetiring = false
  const onChange = (path: string) => {
    const observed = resolve(path)
    if (observed !== filename && observed !== target.filename) return
    state.dirty = true
    if (running) return
    running = (async () => {
      while (state.dirty) {
        state.dirty = false
        try {
          const before = observeUpdate ? configInput(target.filename) : undefined
          await refresh()
          if (observeUpdate) applied = before !== undefined && before === configInput(target.filename) ? before : undefined
        } catch (reason) {
          if (observeUpdate) updateFailed = true
          const error = reason instanceof Error ? reason : new Error(String(reason), { cause: reason })
          ctx.logger.warn('config reload at %C failed', filename)
          ctx.logger.warn(error)
        }
      }
    })().finally(() => { running = undefined })
  }
  watcher.on('add', onChange)
  watcher.on('change', onChange)
  watcher.on('unlink', onChange)
  const ready = Promise.withResolvers<void>()
  let pending = true
  let disposed = false
  watcher.once('ready', () => { pending = false; ready.resolve() })
  const onError = (error: unknown): void => {
    // A watcher error after disposal is not actionable: this registration's
    // path is gone and no refresh will run.
    if (observeUpdate && (!disposed || updateRetiring)) updateFailed = true
    if (disposed) return
    if (pending) { pending = false; ready.reject(error) } else { ctx.logger.warn(error) }
  }
  watcher.on('error', onError)
  const dispose = async () => {
    disposed = true
    // `close()` drops every listener but leaves a scheduled write-settle poll;
    // its straggler stats a file this teardown is deleting, which Windows
    // reports as EPERM, and an 'error' emission with no listener is rethrown
    // as an uncaught exception. Re-attach across the close.
    const closing = watcher.close()
    watcher.on('error', onError)
    await closing
    paths.delete(target.filename)
    if (!inTransaction()) await running
  }
  try {
    await ready.promise
    const release = ctx.effect(() => dispose, 'hmr.watchConfig()')
    const quiet = () => !updateFailed && !pending && !state.dirty && running === undefined
      && watchIdle(watcher) && applied !== undefined && applied === configInput(target.filename)
    observeUpdate?.({
      busy: () => disposed || !quiet(),
      retire: (deadline, begin) => {
        if (disposed || !quiet() || performance.now() >= deadline) throw new Error('PAIR_HMR_WATCH_RETIRE_UNCONFIRMED')
        begin()
        updateRetiring = true
        return Promise.resolve(release()).then(() => {
          if (!disposed || !watchClosed(watcher) || !quiet() || performance.now() >= deadline) throw new Error('PAIR_HMR_WATCH_RETIRE_UNCONFIRMED')
        })
      },
      retired: () => updateRetiring && disposed && watchClosed(watcher) && quiet(),
    })
    return release
  } catch (error) {
    await dispose()
    throw error
  }
}
