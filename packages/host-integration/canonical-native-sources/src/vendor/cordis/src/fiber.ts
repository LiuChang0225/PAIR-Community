import { defineProperty, isNullable } from '@deepseek-ai/cosmokit'
import type { Awaitable, Dict } from '@deepseek-ai/cosmokit'
import { Context } from './context.ts'
import type { Plugin } from './registry.ts'
import { buildOuterStack, composeError, DisposableList, getTraceable, isConstructor, isObject, symbols } from './utils.ts'
import type { Impl } from './reflect.ts'
import type { StandardSchemaV1 } from '@standard-schema/spec'

declare module './context.ts' {
  export interface Context extends Pick<Fiber, 'effect'> {
    /** The fiber (plugin runtime instance) that owns this context. */
    fiber: Fiber
  }
}

const kValidationError = Symbol.for('ValidationError')

/** Error raised when plugin configuration fails standard-schema validation. */
export class ValidationError extends TypeError {
  name = 'ValidationError'

  /**
   * Build the aggregated message from schema issues.
   *
   * @param issues — the standard-schema issues, one message line each.
   */
  constructor(public issues: readonly StandardSchemaV1.Issue[]) {
    super(`invalid config:\n` + issues.map(issue => {
      if (issue.path?.length) {
        return `  - ${issue.message} (at ${ValidationError.formatPath(issue.path)})`
      } else {
        return `  - ${issue.message}`
      }
    }).join('\n'))
  }

  /**
   * Test whether a value is a config `ValidationError`, including one from another copy of Cordis.
   *
   * @param error — the value to test.
   * @returns `true` if `error` carries the global validation-error brand.
   */
  static is(error: unknown): error is ValidationError {
    return !!error?.[kValidationError]
  }

  /**
   * Convert an issue path to plain property keys.
   *
   * @param path — the standard-schema issue path; segments may be `{ key }` objects.
   * @returns the property keys, or an empty array when the issue has no path.
   */
  static normalizePath(path: StandardSchemaV1.Issue['path'] = []) {
    return path.map(segment => typeof segment === 'object' ? segment.key : segment)
  }

  /**
   * Format an issue path as a dotted string.
   *
   * @param path — the standard-schema issue path.
   * @returns the keys joined with `.`.
   */
  static formatPath(path: StandardSchemaV1.Issue['path']) {
    return ValidationError.normalizePath(path).map(String).join('.')
  }
}

Object.defineProperty(ValidationError.prototype, kValidationError, {
  value: true,
})

/**
 * Validate and normalize config for a plugin runtime before it starts.
 *
 * @param runtime — the plugin runtime whose `Config` schema to apply.
 * @param config — the raw user config.
 * @returns the validated config, or `config` unchanged if the runtime has no schema.
 * @throws {ValidationError} when validation reports issues.
 */
export function resolveConfig(runtime: Plugin.Runtime, config: any) {
  if (!runtime.Config) return config
  // TODO: async validation
  const result = runtime.Config['~standard'].validate(config)
  if ('then' in result) {
    throw new TypeError('Async config validation is not supported')
  }
  if (result.issues) {
    throw new ValidationError(result.issues)
  } else {
    return result.value
  }
}

interface AsyncDisposable<T extends Awaitable<void> = Awaitable<void>> extends PromiseLike<() => T> {
  (): T
}

/**
 * Function returned by an effect to release resources during disposal.
 *
 * Disposers run in reverse registration order when the owning fiber unloads;
 * they may be async, in which case unloading awaits them.
 */
export type Disposable<T = any> = () => T

/**
 * Effect body result accepted by `ctx.effect()` and plugin startup.
 *
 * Either a single disposer, a promise of one, or a (possibly async) iterable
 * yielding several — generator effects register each yielded disposer as it
 * is produced.
 */
export type Effect<T = any> =
  | SyncEffect<T>
  | AsyncEffect<T>

type SyncEffect<T = any> =
  | Disposable<T>
  | Iterable<Disposable<T>, void, void>

type AsyncEffect<T = any> =
  | Promise<Disposable<T>>
  | AsyncIterable<Disposable<T>, void, void>

/** Tree node used to expose nested effect labels for diagnostics. */
export interface EffectMeta {
  /** Human-readable effect label, e.g. `ctx.on("event")` or `ctx.provide("name")`. */
  label: string
  /** Metadata of nested effects registered while this effect ran. */
  children: EffectMeta[]
}

interface EffectRunner<T> {
  epoch: T
  execute: () => any
  collect: (dispose: Disposable) => void
  getOuterStack: () => string[]
}

interface Execution {
  controller?: AbortController
  tasks: Set<Promise<unknown>>
}

// Public effect disposers remain single-shot, but structural owners and outer
// effects must still be able to join a cleanup that another caller started.
const effectInertia = new WeakMap<Disposable, () => void | Promise<void>>()

function runDisposable(dispose: Disposable) {
  const result = dispose()
  return effectInertia.get(dispose)?.() ?? result
}

type NamedFiberWitness = {
  ownedRoot?: Fiber
  active?: boolean
  deadline?: number
  memberClaims?: Set<Fiber>
  effects: Map<Fiber, Set<Disposable>>
  started: Map<Fiber, Set<Disposable>>
  settled: Map<Fiber, Set<Disposable>>
  observed: Set<Fiber>
  pending: Set<Promise<unknown>>
  failures: string[]
  diagnostic?: {uid:number|null;entry:unknown;missing:unknown[];extra:unknown[]}[]
  identities?: Map<Fiber,{uid:number|null;entry:unknown}>
  epochs?: Map<Fiber,{uid:number|null;epoch:unknown;configuration:unknown;dispose:unknown}>
}
// Private update-only receipt for the exact selected native structural owner.
// A root-owned update may run original named descendant retirements before
// the root's own terminal. Both receipts refer to the same native effects;
// no effect or observer is invoked twice. A second selected overlap remains
// impossible and an arbitrary root witness cannot be installed over a child.
const namedFiberWitness = new WeakMap<Fiber, {root?:NamedFiberWitness; selected?:NamedFiberWitness}>()
function rootFiberWitness(fiber:Fiber):NamedFiberWitness|undefined { return namedFiberWitness.get(fiber)?.root }
function selectedFiberWitness(fiber:Fiber):NamedFiberWitness|undefined { return namedFiberWitness.get(fiber)?.selected }
function fiberWitnesses(fiber:Fiber):NamedFiberWitness[] {const w=namedFiberWitness.get(fiber);return [w?.root,w?.selected].filter((x):x is NamedFiberWitness=>x!==undefined)}
function installFiberWitness(fiber:Fiber,witness:NamedFiberWitness,ownedRoot:boolean):void {const w=namedFiberWitness.get(fiber)??{};if(ownedRoot)w.root=witness;else w.selected=witness;namedFiberWitness.set(fiber,w)}
function removeFiberWitness(fiber:Fiber,ownedRoot:boolean):void {const w=namedFiberWitness.get(fiber);if(!w)return;if(ownedRoot)delete w.root;else delete w.selected;if(!w.root&&!w.selected)namedFiberWitness.delete(fiber)}
function originalFiber(fiber: Fiber): Fiber { return fiber[symbols.original] ?? fiber }
function stableProfileUse(context: Context): { retain(): () => void } | undefined {
  // Qualification overlay only. Use the existing launcher profile lifetime
  // admission (if mounted), never create a secondary owner/queue in Cordis.
  try {
    const candidate = Reflect.apply(context.get, context, ['profileContext'])
    if (!candidate || typeof candidate !== 'object') return
    const owner = candidate[symbols.original] ?? candidate
    const root = Reflect.getOwnPropertyDescriptor(owner, Symbol.for('@pair/native-profile-credential-request-use/v1'))?.value
    return typeof root?.retain === 'function' ? root : undefined
  } catch { return undefined }
}
/** Notify plugin teardown without allowing one observer to break ordinary cleanup. */
function emitPluginDisposed(context: Context, fiber: Fiber) {
  const witnesses = fiberWitnesses(fiber)
  for(const witness of witnesses) witness.observed.add(fiber)
  const args: any[] = ['internal/plugin', fiber]
  let callbacks: Function[]
  try {
    callbacks = context.events.dispatch('emit', args)
  } catch (error) {
    for(const witness of witnesses) witness.failures.push('observer-dispatch')
    context.logger.error(error)
    return
  }
  for (const callback of callbacks) {
    let release: (() => void) | undefined
    try {
      release = stableProfileUse(context)?.retain()
      const returned = callback(...args)
      const pending = Promise.resolve(returned).then(
        () => {},
        error => { for(const witness of witnesses) witness.failures.push('observer-rejected'); context.logger.error(error) },
      ).finally(() => release?.())
      for(const witness of witnesses) {
        witness.pending.add(pending)
        void pending.then(() => witness.pending.delete(pending), () => { witness.failures.push('observer-settlement'); witness.pending.delete(pending) })
      }
    } catch (error) {
      release?.()
      for(const witness of witnesses) witness.failures.push('observer-thrown')
      context.logger.error(error)
    }
  }
}

/**
 * Lifecycle state for one plugin fiber.
 *
 * `PENDING` — waiting for required services; `LOADING` — the plugin callback
 * is running; `ACTIVE` — loaded and providing; `FAILED` — the callback or its
 * config threw; `UNLOADING` — disposers are running; `DISPOSED` — the fiber
 * was removed and cannot restart.
 */
export const enum FiberState {
  PENDING,
  LOADING,
  ACTIVE,
  FAILED,
  DISPOSED,
  UNLOADING,
}

/** Framework error with a stable machine-readable code. */
export class CordisError extends Error {
  /**
   * @param code — the stable error code; also the default message.
   * @param message — optional human-readable override.
   */
  constructor(public code: CordisError.Code, message?: string) {
    super(message ?? CordisError.Code[code])
  }
}

/** Cordis error code definitions. */
export namespace CordisError {
  export type Code = keyof typeof Code

  export const Code = {
    INACTIVE_EFFECT: 'cannot create effect on inactive context',
  } as const
}

const INACTIVE = '__INACTIVE__'

/**
 * Runtime instance of one plugin application.
 *
 * A fiber tracks dependency state, raw and effective config, lifecycle effects, and
 * cleanup for the plugin context returned by `ctx.plugin()`.
 */
export class Fiber {
  /** Unique id within the registry; 0 for the root fiber, `null` once disposed. */
  public uid: number | null
  /** The context this fiber's plugin runs in (extends the parent context). */
  public readonly ctx: Context
  /** Raw plugin input retained for the next activation. */
  public config: any
  /** Current lifecycle state; transitions emit `internal/status`. */
  public state = FiberState.PENDING
  /** Dispose this fiber: unload the plugin, then settle once cleanup finished. */
  public readonly dispose: () => Promise<void>
  /** Required implementations retained through dependent teardown. */
  public committed: Readonly<Dict<Impl>> | undefined
  /** Service implementations owned by this fiber, including isolated provisions. */
  public readonly provisions: Set<Impl> = new Set()
  /** The in-flight load/unload transition, if one is currently running. */
  public inertia: Promise<void> | undefined

  public readonly _hooks: Dict<DisposableList<Function>> = Object.create(null)
  public readonly _disposables = new DisposableList<Disposable>()

  // Same as `this.ctx`, but with a more specific type.
  protected context: Context

  private _error: any
  private _execution: Execution | undefined
  private _updateNativeOperations = 0
  private _revision = 0
  private _configRevision = 0
  private _effectiveConfig: unknown
  private _runner: EffectRunner<string>
  private _store: Dict<Impl> = Object.create(null)
  private _release: (() => void) | undefined

  /**
   * Create a fiber. Plugin authors normally obtain fibers from `ctx.plugin()`
   * rather than constructing them directly.
   *
   * @param parent — the context the plugin was loaded from.
   * @param config — raw config, validated against the runtime's schema.
   * @param inject — resolved dependency map (service name → intercept config).
   * @param runtime — the shared plugin runtime, or `null` for the root fiber.
   * @param getOuterStack — captures the caller stack for effect diagnostics.
   */
  constructor(
    public parent: Context,
    config: any,
    public inject: Dict<any>,
    public runtime: Plugin.Runtime | null,
    getOuterStack: () => string[],
  ) {
    this.config = config
    const collect = (dispose: Disposable) => {
      this._disposables.push(dispose)
    }

    if (runtime) {
      this.uid = parent.registry.counter
      this.ctx = this.context = parent.extend({ fiber: this })

      this._runner = {
        epoch: INACTIVE,
        getOuterStack,
        execute: function (this: Fiber) {
          const config = this.resolveConfig(this.config)
          this._effectiveConfig = config
          if (isConstructor(runtime.callback)) {
            // eslint-disable-next-line new-cap
            const instance = new runtime.callback(this.ctx, config)
            for (const hook of instance?.[symbols.initHooks] ?? []) {
              hook()
            }
            return instance?.[symbols.init]?.()
          } else {
            return runtime.callback(this.ctx, config)
          }
        },
        collect,
      }

      this.dispose = parent.fiber.effect(() => {
        const remove = runtime.fibers.push(this)
        return async () => {
          this.uid = null
          emitPluginDisposed(this.context, this)
          if (this.ctx.registry.has(runtime.callback)) {
            remove()
            if (!runtime.fibers.length) {
              this.ctx.registry.delete(runtime.callback)
            }
          }
          this._setEpoch(INACTIVE)
          // A PENDING fiber can already own effects registered by an
          // internal/plugin observer. Its epoch is still INACTIVE, so
          // _setEpoch() has no transition to drive; explicitly unload that
          // pre-activation work before reporting disposal complete.
          if (!this.inertia) {
            this._updateState(() => {
              this.inertia = this._unload()
              return FiberState.UNLOADING
            })
          }
          // `inertia` never rejects: `_reload` and `_unload` both log their
          // own work errors. A rejection here would mean the logger itself
          // failed, so let it propagate.
          while (this.inertia) {
            await this.inertia
          }
          // `_setEpoch()` above returns early for a fiber that was not ACTIVE,
          // so the cached state is not refreshed. Re-derive it now that
          // `uid` is null; the empty callback falls through to `_getState()`.
          this._updateState(() => {})
        }
      }, 'ctx.plugin()')

      try {
        // Publish only after the parent owns a fully assigned disposer. A
        // synchronous observer may dispose either this fiber or its parent.
        this.context.emit('internal/plugin', this)
      } catch (error) {
        // Publication failed synchronously. The disposer removes the child
        // from both the parent and runtime before control escapes.
        void Promise.resolve(this.dispose()).catch(reason => this.ctx.logger.error(reason))
        throw error
      }

      // Keep the initial notification's historical PENDING view. The loader
      // may also extend `inject` in that notification, so resolve dependencies
      // only after publication. A reentrant parent unload makes the child
      // disposer responsible for draining any PENDING effects instead.
      if (this.uid !== null && parent.fiber.state !== FiberState.UNLOADING) {
        for (const name of Object.keys(this.inject)) {
          this._checkImpl(name)
        }
        this._refresh()
      }
    } else {
      this.uid = 0
      this.ctx = this.context = parent
      this.state = FiberState.ACTIVE
      this.committed = Object.create(null)
      this._runner = {
        epoch: '0',
        getOuterStack,
        execute: () => {},
        collect,
      }
      this.dispose = async () => {
        const witness=rootFiberWitness(this)
        if(witness?.ownedRoot!==this){await this.restart();return}
        if(this.uid!==0||this.runtime!==null||this.state!==FiberState.ACTIVE||this.inertia||this._updateNativeOperations||this._execution?.tasks.size)throw Error('PAIR_NATIVE_ROOT_UPDATE_CHANGED')
        // Root dispose ordinarily restarts its empty activation epoch. The
        // exact owned update witness consumes root once and drives the same
        // original _unload to terminal, rather than restarting the root.
        witness.observed.add(this)
        this.uid=null
        this._setEpoch(INACTIVE)
        while(this.inertia)await this.inertia
        this._updateState(()=>{})
      }
    }
  }

  /** The plugin's display name, inherited from the nearest named ancestor, else `'root'`. */
  get name() {
    let fiber: Fiber = this
    do {
      if (fiber.runtime?.name) return fiber.runtime.name
      fiber = fiber.parent.fiber
    } while (fiber !== fiber.parent.fiber)
    return 'root'
  }

  /**
   * Throw if the fiber has already been disposed.
   *
   * @returns nothing when the fiber is still active.
   * @throws {CordisError} `INACTIVE_EFFECT` when the fiber's uid has been cleared.
   */
  assertActive() {
    if (this.uid !== null) return
    throw new CordisError('INACTIVE_EFFECT')
  }

  private get _isRunning() {
    return this.uid !== null && (this.state === FiberState.LOADING || this.state === FiberState.ACTIVE)
  }

  /**
   * Abort signal for this fiber, aborted when the fiber starts unloading.
   */
  get signal(): AbortSignal {
    const fiber = this.ctx.fiber
    if (!fiber._isRunning) return AbortSignal.abort()
    const execution = fiber._execution ??= { tasks: new Set() }
    return (execution.controller ??= new AbortController()).signal
  }

  /**
   * Run `callback` as an active task on this fiber, delaying effect disposal during unloading until the task settles.
   *
   * @param callback — the task body, invoked immediately.
   * @returns a promise for the task's result.
   * @throws {CordisError} `INACTIVE_EFFECT` when the fiber is not running.
   */
  task<T>(callback: () => Awaitable<T>): Promise<T> {
    const fiber = this.ctx.fiber
    if (!fiber._isRunning) throw new CordisError('INACTIVE_EFFECT')
    const execution = fiber._execution ??= { tasks: new Set() }
    fiber._updateNativeOperations++
    try {
      const promise = Promise.resolve(callback()).finally(() => execution.tasks.delete(promise))
      execution.tasks.add(promise)
      return promise
    } finally { fiber._updateNativeOperations-- }
  }

  private _execute<T>(runner: EffectRunner<T>) {
    const oldEpoch = runner.epoch
    return composeError((info) => {
      const safeCollect = (dispose: void | Disposable) => {
        if (typeof dispose === 'function') {
          runner.collect(dispose)
        } else if (!isNullable(dispose)) {
          throw new TypeError('Invalid effect')
        }
      }
      const effect: Effect = runner.execute.call(this)
      if (typeof effect === 'function') {
        return runner.collect(effect)
      } else if (isNullable(effect)) {
        // return
      } else if (!isObject(effect)) {
        throw new TypeError('Invalid effect')
      } else if ('then' in effect) {
        return effect.then(safeCollect)
      } else if (Symbol.iterator in effect) {
        info.error = new Error()
        const iter = effect[Symbol.iterator]()
        while (true) {
          const result = iter.next()
          safeCollect(result.value)
          if (result.done) return
        }
      } else if (Symbol.asyncIterator in effect) {
        const iter = effect[Symbol.asyncIterator]()
        return (async () => {
          // force async stack trace
          await Promise.resolve()
          info.error = new Error()
          while (true) {
            if (runner.epoch !== oldEpoch) return
            const result = await iter.next()
            safeCollect(result.value)
            if (result.done) return
          }
        })()
      } else {
        throw new TypeError('Invalid effect')
      }
    }, runner.getOuterStack)
  }

  /**
   * Register a cleanup-aware effect on this fiber.
   *
   * `execute` runs immediately; the disposers it produces are collected and
   * run (in reverse order) either when the returned disposer is called or
   * when the fiber unloads, whichever comes first. Calling the disposer twice
   * is a no-op. Throws `CordisError('INACTIVE_EFFECT')` if the fiber is
   * already disposed, and `TypeError` if `execute` returns an invalid shape.
   *
   * @param execute — the effect body; see {@link Effect} for accepted shapes.
   * @param label — effect label shown in `getEffects()` diagnostics.
   * @returns a disposer that tears the effect down and settles once done.
   */
  effect(execute: () => SyncEffect, label?: string): Disposable<Promise<void>>
  /** Same as above for async effects; the disposer is also awaitable. */
  effect(execute: () => Effect, label?: string): AsyncDisposable<Promise<void>>
  effect(execute: () => Effect, label = 'anonymous'): any {
    this.assertActive()
    if (this.state === FiberState.UNLOADING) {
      throw new CordisError('INACTIVE_EFFECT')
    }

    const disposables: Disposable[] = []
    let disposing = false
    let disposalTask: void | Promise<void>
    const dispose = () => {
      if (disposing) return disposalTask
      disposing = true
      let task!: void | Promise<void>
      for (const disposable of disposables.splice(0).reverse()) {
        if (task) {
          task = task.then(() => runDisposable(disposable))
        } else {
          const result = runDisposable(disposable)
          if (isObject(result) && 'then' in result) {
            task = result as any
          }
        }
      }
      return disposalTask = task
    }

    const meta: EffectMeta = { label, children: [] }
    const runner: EffectRunner<boolean> = {
      execute,
      epoch: true,
      collect: (dispose) => {
        disposables.push(dispose)
        this._disposables.delete(dispose)
        if (dispose[symbols.effect]) {
          meta.children.push(dispose[symbols.effect])
        }
      },
      getOuterStack: buildOuterStack(),
    }

    let task: void | Promise<void>
    let executing = true
    let resolveSetup: (() => void) | undefined
    let rejectSetup: ((reason: unknown) => void) | undefined
    let setupBarrier: Promise<void> | undefined
    let setupFailed = false
    let inFlight: void | Promise<void>
    let removeWrapper = () => false

    const waitForSetup = () => {
      setupBarrier ??= new Promise<void>((resolve, reject) => {
        resolveSetup = resolve
        rejectSetup = reject
      })
      return setupBarrier
    }

    const disposeAfter = (setup: PromiseLike<void>) => {
      return Promise.resolve(setup).then(
        () => dispose(),
        async (reason) => {
          await dispose()
          throw reason
        },
      )
    }

    const finalizeDisposal = (callback: () => void | Promise<void>) => {
      let result: void | Promise<void>
      // A native owner may claim this exact bound effect through its
      // original wrapper before the containing fiber's _unload snapshot.
      // Record actual invocation and actual returned terminal, not absence.
      const fiber=originalFiber(this)
      const witnesses=fiberWitnesses(fiber).filter(w=>w.effects.get(fiber)?.has(wrapper)===true)
      for(const witness of witnesses)witness.started.get(fiber)?.add(wrapper)
      const settled=()=>{for(const witness of witnesses)witness.settled.get(fiber)?.add(wrapper)}
      this._updateNativeOperations++
      try {
        result = callback()
      } catch (error) {
        for(const witness of witnesses)witness.failures.push('native-disposer-rejected')
        this._updateNativeOperations--
        removeWrapper()
        throw error
      }
      if (isObject(result) && 'then' in result) {
        const pending = Promise.resolve(result).finally(() => {
          this._updateNativeOperations--
          removeWrapper()
          if (inFlight === pending) inFlight = undefined
        })
        if(witnesses.length){
          const observed=pending.then(settled,()=>{for(const witness of witnesses)witness.failures.push('native-disposer-rejected')})
          for(const witness of witnesses){witness.pending.add(observed);void observed.then(()=>witness.pending.delete(observed))}
        }
        return inFlight = pending
      }
      settled()
      this._updateNativeOperations--
      removeWrapper()
      return result
    }

    const wrapper = defineProperty(() => {
      // A synchronous setup failure can race an owner unload that already
      // captured this wrapper but has not invoked it yet. The failed effect is
      // never returned publicly, so let that internal caller await rollback.
      if (!runner.epoch) return setupFailed ? inFlight : undefined
      runner.epoch = false
      return finalizeDisposal(() => {
        if (executing) return disposeAfter(waitForSetup())
        return task ? disposeAfter(task) : dispose()
      })
    }, symbols.effect, meta) as AsyncDisposable
    effectInertia.set(wrapper, () => inFlight)

    // Make the effect visible to a reentrant owner unload before execute()
    // runs any plugin code. Async teardown stays owner-visible until it
    // settles, allowing an outer effect to join cleanup another caller began.
    removeWrapper = this._disposables.push(wrapper)
    this._updateNativeOperations++
    try {
      task = this._execute(runner)
    } catch (reason) {
      this._updateNativeOperations--
      executing = false
      setupFailed = true
      runner.epoch = false
      let cleanup: void | Promise<void>
      try {
        cleanup = finalizeDisposal(dispose)
      } finally {
        rejectSetup?.(reason)
      }
      if (isObject(cleanup) && 'then' in cleanup) {
        cleanup.catch(error => this.ctx.logger.error(error))
      }
      throw reason
    }
    if (task) void Promise.resolve(task).then(() => { this._updateNativeOperations-- }, () => { this._updateNativeOperations-- })
    else this._updateNativeOperations--
    executing = false
    if (setupBarrier) {
      Promise.resolve(task).then(resolveSetup, rejectSetup)
    }

    // prevent unhandled rejection — both from `task` itself and from the
    // disposer chain if it fails to settle cleanly.
    task?.catch(() => {
      if (!runner.epoch) return dispose()
      return finalizeDisposal(dispose)
    }).catch((error) => this.ctx.logger.error(error))

    const disposeAsync = () => {
      if (!runner.epoch) return
      runner.epoch = false
      return finalizeDisposal(dispose)
    }
    wrapper.then = async (onFulfilled, onRejected) => {
      return Promise.resolve(task)
        .then(() => disposeAsync)
        .then(onFulfilled, onRejected)
    }
    return wrapper
  }

  /**
   * Return metadata for currently registered effects.
   *
   * @returns one {@link EffectMeta} tree per labeled live effect.
   */
  getEffects() {
    return [...this._disposables]
      .map<EffectMeta>(dispose => dispose[symbols.effect])
      .filter(Boolean)
  }

  private _getState() {
    if (this.uid === null) return FiberState.DISPOSED
    if (this._error) return FiberState.FAILED
    if (this._runner.epoch !== INACTIVE) return FiberState.ACTIVE
    return FiberState.PENDING
  }

  private _updateState(callback: () => void | FiberState) {
    const oldState = this.state
    this.state = callback() ?? this._getState()
    if (oldState === this.state) return
    // FIXME internal/fiber-info
    const witness=rootFiberWitness(this)
    if(witness?.ownedRoot){
      // The root update witness also owns actual returned native status
      // observers. Preserve the original emit dispatch and synchronous errors.
      this.context.events.emitObserved((result,error)=>{
        if(error!==undefined){witness.failures.push('status-observer-thrown');return}
        if(!result||typeof result!=='object'||typeof (result as PromiseLike<unknown>).then!=='function')return
        const pending=Promise.resolve(result).then(()=>{},()=>{witness.failures.push('status-observer-rejected')})
        witness.pending.add(pending);void pending.then(()=>witness.pending.delete(pending))
      },'internal/status',this,oldState)
    }else this.context.emit('internal/status', this, oldState)

    // only notify changes between ACTIVE and NON-ACTIVE states
    if (oldState !== FiberState.ACTIVE && this.state !== FiberState.ACTIVE) return
    for (const key of Reflect.ownKeys(this.ctx.reflect.store)) {
      const impl = this.ctx.reflect.store[key as symbol]
      if (impl.ctx.fiber !== this) continue
      this.ctx.isolate(impl.name, impl.isolate).reflect.notify([impl.name])
    }
  }

  _checkImpl(name: string) {
    const impl = this.ctx.reflect._getImpl(name, true)
    if (!impl) return delete this._store[name]
    try {
      if (impl.check && !impl.check.call(getTraceable(this.ctx, impl.value))) {
        return delete this._store[name]
      }
    } catch (error) {
      impl.ctx.logger.error(error)
      return delete this._store[name]
    }
    this._store[name] = impl
  }

  _refresh() {
    let epoch = `${this._revision}`
    for (const name of Object.keys(this.inject)) {
      const impl = this._store[name]
      if (!impl) {
        epoch = INACTIVE
        break
      }
      epoch += ':' + impl.uid
    }
    this._setEpoch(epoch)
  }

  private _setEpoch(epoch: string) {
    const oldEpoch = this._runner.epoch
    if (epoch === oldEpoch) return
    // a failed fiber only recovers through update(), which clears _error
    if (this._error) return
    this._runner.epoch = epoch
    if (this.inertia) return
    this._updateState(() => {
      if (epoch !== INACTIVE && oldEpoch === INACTIVE) {
        this.inertia = this._reload()
        return FiberState.LOADING
      } else {
        this.inertia = this._unload()
        return FiberState.UNLOADING
      }
    })
  }

  /** Raw input retained for the next activation, without evaluating expressions or validating it. */
  get rawConfig(): unknown {
    return this.ctx.fiber.config
  }

  /** Retain raw input without changing the running config or triggering an update. */
  set rawConfig(config: unknown) {
    this.ctx.fiber.config = config
    this.ctx.fiber._configRevision++
  }

  /**
   * The object passed to plugin activation or the latest successful update that retained the instance.
   * Candidate resolution does not publish it; volatile updates retain its references.
   * Undefined before activation and readable after unload; callers requiring a live instance check `state`.
   */
  get effectiveConfig(): unknown {
    return this.ctx.fiber._effectiveConfig
  }

  /**
   * Evaluate and validate a candidate using this fiber's `internal/config` hooks and runtime schema.
   * Does not publish the result, replace raw input, or commit running volatile references.
   * Required injections must be available when a hook uses them.
   * @param config Raw candidate input.
   * @returns The candidate's resolved config, retaining the schema's result identity.
   * @throws {ValidationError} when the runtime schema rejects the candidate; hook errors propagate.
   */
  resolveConfig(config: unknown): unknown {
    const fiber = this.ctx.fiber
    return fiber.context.waterfall('internal/config', fiber, () => config)
  }

  private async _reload() {
    this.committed = { ...this._store }
    for (const impl of Object.values(this.committed)) {
      if (impl.ctx.fiber === this) continue
      impl.dependents.add(this)
    }
    const oldEpoch = this._runner.epoch
    try {
      await Promise.resolve()
      if (this._runner.epoch === oldEpoch) {
        await this._execute(this._runner)
      }
    } catch (reason) {
      // impl guarantees that the error is non-null (?)
      this.ctx.logger.error(reason)
      // A superseded load still needs cleanup, but cannot fail the new target.
      if (this._runner.epoch === oldEpoch) {
        this._error = reason
        this._runner.epoch = INACTIVE
      }
    }
    this._updateState(() => {
      if (this._runner.epoch === oldEpoch) {
        this.inertia = undefined
      } else {
        this.inertia = this._unload()
        return FiberState.UNLOADING
      }
    })
  }

  private async _unload() {
    // A task callback may start unloading synchronously. Yield once before
    // capturing the execution so its task is registered when the set is awaited.
    if (this._execution) await Promise.resolve()
    const execution = this._execution
    this._execution = undefined
    // Aborted after the transition completes, so that abort listeners may change the state.
    execution?.controller?.abort()
    // Dependents are notified when this fiber leaves ACTIVE, but may still
    // access its services during their own teardown, so the effects of this
    // fiber are only disposed after every dependent has unloaded.
    while ([...this.provisions].some(impl => impl.dependents.size)) {
      await new Promise<void>((resolve) => this._release = resolve)
    }
    this._release = undefined
    // Tasks may still use the effects and required services of this fiber.
    // No task is registered once the fiber stops running, so the set only shrinks.
    const witnesses = fiberWitnesses(this)
    if (execution?.tasks.size) for(const witness of witnesses)witness.failures.push('unexpected-native-task')
    if (execution) await Promise.allSettled(execution.tasks)
    const actualDisposers = this._disposables.clear()
    for(const witness of witnesses) {
      const expected = witness.effects.get(this)
      if (!expected || actualDisposers.some(d => !expected.has(d)) || [...expected].some(dispose=>!actualDisposers.includes(dispose)&&!witness.started.get(this)?.has(dispose))) {
        witness.failures.push('effect-roster-changed')
        if(witness.diagnostic){const identity=witness.identities?.get(this);const label=(d:Disposable)=>(d[symbols.effect] as EffectMeta|undefined)?.label??'unlabeled';witness.diagnostic.push({uid:identity?.uid??this.uid,entry:identity?.entry,missing:[...expected??[]].filter(d=>!actualDisposers.includes(d)&&!witness.started.get(this)?.has(d)).map(label),extra:actualDisposers.filter(d=>!expected?.has(d)).map(label)})}
      }
    }
    await Promise.all(actualDisposers.map(async (dispose) => {
      try {
        await composeError(async (info) => {
          await Promise.resolve()
          info.error = new Error()
          // Raw native effects are not necessarily wrapped by effect().
          // Bind the exact original invocation before running its disposer;
          // later owner/dependency unload may observe that it has already
          // been consumed, but only this identity's terminal counts.
          for(const witness of witnesses)if(witness.effects.get(this)?.has(dispose))witness.started.get(this)?.add(dispose)
          await runDisposable(dispose)
        }, this._runner.getOuterStack)
        for(const witness of witnesses)witness.settled.get(this)?.add(dispose)
      } catch (reason) {
        for(const witness of witnesses)witness.failures.push('native-disposer-rejected')
        this.ctx.logger.error(reason)
      }
    }))
    // release the providers waiting for this fiber to unload
    for (const impl of Object.values(this.committed ?? {})) {
      if (!impl.dependents.delete(this) || impl.dependents.size) continue
      impl.release?.()
      impl.ctx.fiber._release?.()
    }
    this.committed = undefined
    this._updateState(() => {
      if (this._runner.epoch === INACTIVE) {
        this.inertia = undefined
      } else {
        this.inertia = this._reload()
        return FiberState.LOADING
      }
    })
  }

  /** Update-only selected structural lifecycle observation. This is NOT global
   * owner admission and must be joined to an already qualified owner gate.
   * Never select the root or infer health from generic dispose completion. */
  /** The Loader may distinguish an exact named update cleanup from ordinary
   * self-disposal only while the original native cleanup witness is installed. */
  static hasNamedUpdateWitness(fiber: Fiber): boolean {
    return selectedFiberWitness(originalFiber(fiber))!==undefined
  }

  /** Exact owned-root witness is active only inside its original irreversible continuation. */
  static hasOwnedRootUpdateWitness(fiber: Fiber): boolean {
    fiber=originalFiber(fiber);const witness=rootFiberWitness(fiber);return witness?.ownedRoot===fiber && witness.active===true
  }

  /** Exact membership in this same original owned-root transaction, not a
   * selected descendant witness or a general mutation permission. */
  static hasOwnedRootUpdateWitnessFor(root: Fiber, fiber: Fiber): boolean {
    root=originalFiber(root); fiber=originalFiber(fiber)
    const witness=rootFiberWitness(root)
    return witness?.ownedRoot===root && witness.active===true && rootFiberWitness(fiber)===witness
  }

  /** Continue the already active exact root witness through one native member's
   * normal terminal owner, not a new selected witness or stop authority. */
  static prepareOwnedRootMemberClosure(root: Fiber, fiber: Fiber, deadlineAt: number) {
    root=originalFiber(root); fiber=originalFiber(fiber)
    const blocked=(reason:string)=>Object.freeze({kind:'blocked' as const,reason,irreversible:false,stopAuthorized:false})
    const unknown=(reason:string)=>Object.freeze({kind:'unknown' as const,reason,irreversible:true,stopAuthorized:false})
    const witness=rootFiberWitness(root)
    if(!witness||witness.ownedRoot!==root||witness.active!==true||root.uid!==0||fiber===root||
       rootFiberWitness(fiber)!==witness||selectedFiberWitness(fiber)||!Number.isFinite(deadlineAt)||!Number.isFinite(witness.deadline))return blocked('root-member-scope')
    const deadline=Math.min(deadlineAt,witness.deadline!)
    const identity=witness.epochs?.get(fiber),expected=witness.effects.get(fiber),started=witness.started.get(fiber),settled=witness.settled.get(fiber)
    if(!identity||!expected||!started||!settled||!witness.memberClaims)return blocked('root-member-binding')
    const claims=witness.memberClaims
    let consumed=false
    const membership=()=>root.uid===0&&rootFiberWitness(root)===witness&&rootFiberWitness(fiber)===witness&&witness.active===true&&
      selectedFiberWitness(fiber)===undefined&&witness.failures.length===0&&performance.now()<deadline
    const live=()=>{
      if(!membership()||fiber.uid!==identity.uid||fiber.uid===null||fiber._runner.epoch!==identity.epoch||
         fiber._configRevision!==identity.configuration||fiber.dispose!==identity.dispose||fiber.state!==FiberState.ACTIVE||fiber.inertia||
         fiber._updateNativeOperations||fiber._execution?.tasks.size)return false
      const current=[...fiber._disposables]
      return current.every(effect=>expected.has(effect))&&[...expected].every(effect=>current.includes(effect)||started.has(effect)&&settled.has(effect))
    }
    const valid=()=>!consumed&&!claims.has(fiber)&&live()
    if(!valid())return blocked('root-member-not-ready')
    return Object.freeze({kind:'observed-native-owned-root-member-closure' as const,valid,stopAuthorized:false,
      async closeThroughOriginalOwner(close:()=>Promise<unknown>){
        if(typeof close!=='function'||consumed||claims.has(fiber)||!membership())return blocked('root-member-scope')
        // The genuine natural-release continuation claims its existing root
        // witness member once. No second native close can enter this member.
        consumed=true;claims.add(fiber);let entered=false
        let timer:ReturnType<typeof setTimeout>|undefined
        const timeout=new Promise<never>((_,reject)=>{timer=setTimeout(()=>reject(Error('deadline')),Math.max(0,Math.ceil(deadline-performance.now())))})
        const settle=async()=>{while(witness.pending.size){if(!membership())throw Error('root-member-witness');await Promise.race([Promise.all([...witness.pending]),timeout])}}
        try{
          // Join previously returned root-bound native effects, never infer
          // their terminal from an absent wrapper or run a replacement.
          await settle()
          if(!live())return blocked('root-member-owner-changed')
          entered=true
          await Promise.race([close(),timeout]);await settle()
          if(!membership()||fiber.uid!==null||fiber.state!==FiberState.DISPOSED||fiber._runner.epoch!==INACTIVE||
             fiber.inertia||fiber.provisions.size||fiber._disposables.length||fiber._updateNativeOperations||fiber._execution?.tasks.size||
             !witness.observed.has(fiber)||started.size!==expected.size||settled.size!==expected.size||
             [...expected].some(effect=>!started.has(effect)||!settled.has(effect)))return unknown('root-member-terminal-unconfirmed')
          return Object.freeze({kind:'closed-native-owned-root-member-qualification' as const,owners:1,effects:expected.size,irreversible:true,stopAuthorized:false})
        }catch{return entered?unknown(performance.now()>=deadline?'deadline':'root-member-terminal-unconfirmed'):blocked('root-member-prior-effects-unconfirmed')}
        finally{clearTimeout(timer)}
      },
    })
  }

  static isInertPendingForUpdate(fiber: Fiber): boolean {
    fiber=originalFiber(fiber)
    return fiber.state===FiberState.PENDING && fiber._runner.epoch===INACTIVE &&
      fiber._error===undefined && fiber._effectiveConfig===undefined && fiber.committed===undefined && fiber._execution===undefined &&
      fiber.provisions.size===0 && fiber._disposables.length===0 && !fiber.inertia && !fiber._updateNativeOperations
  }

  static prepareNamedUpdateClosure(root: Fiber, expected: readonly Fiber[], timeoutMs: number, qualificationOnly: boolean, inertPending: readonly Fiber[] = []) {
    return Fiber._prepareUpdateClosure(root,expected,timeoutMs,qualificationOnly,inertPending,undefined)
  }

  /** Root-only structural terminal witness for an existing actual owner
   * participant. This never asserts all-owner admission or stop authorization. */
  static prepareOwnedRootUpdateClosure(root: Fiber, expected: readonly Fiber[], timeoutMs: number, qualificationOnly: boolean, inertPending: readonly Fiber[], confirmAdmission:()=>boolean) {
    if(typeof confirmAdmission!=='function')return Object.freeze({kind:'blocked' as const,reason:'native-root-admission-unconfirmed',irreversible:false,stopAuthorized:false})
    return Fiber._prepareUpdateClosure(root,expected,timeoutMs,qualificationOnly,inertPending,confirmAdmission)
  }

  private static _prepareUpdateClosure(root: Fiber, expected: readonly Fiber[], timeoutMs: number, qualificationOnly: boolean, inertPending: readonly Fiber[], rootAdmission:(()=>boolean)|undefined) {
    const blocked = (reason: string) => Object.freeze({kind:'blocked' as const, reason, irreversible:false, stopAuthorized:false})
    const unknown = (reason: string) => Object.freeze({kind:'unknown' as const, reason, irreversible:true, stopAuthorized:false})
    if (qualificationOnly !== true || !Number.isSafeInteger(timeoutMs) || timeoutMs <= 0 || timeoutMs > 30000) return blocked('invalid-scope')
    root = originalFiber(root)
    const ownedRoot=rootAdmission!==undefined
    if(ownedRoot ? root.uid!==0||root.runtime!==null||root.ctx!==root.parent : root.uid===null||root.uid===0||root.runtime===null)return blocked('invalid-root')
    if(ownedRoot){try{if(rootAdmission?.()!==true)return blocked('native-root-admission-unconfirmed')}catch{return blocked('native-root-admission-unconfirmed')}}
    const deadline = performance.now() + timeoutMs
    const roster = () => [...(ownedRoot&&root.uid!==null?[root]:[]),...[...root.ctx.registry.values()].flatMap(runtime => [...runtime.fibers]).map(originalFiber)]
    const descendant = (fiber: Fiber): boolean => {
      const seen = new Set<Fiber>()
      for (let current = fiber; !seen.has(current); current = originalFiber(current.parent.fiber)) {
        if (current === root) return true
        if (current.uid === 0 || current.runtime === null) return false
        seen.add(current)
      }
      return false
    }
    const selected = roster().filter(descendant)
    let parentWitness=ownedRoot?undefined:rootFiberWitness(root)
    if(parentWitness&&(!parentWitness.ownedRoot||parentWitness.ownedRoot.uid!==0))return blocked('native-owner-roster')
    const witnessCompatible=(fiber:Fiber,effects:readonly Disposable[])=>{
      // A selected permit can be prepared during reversible drain, then
      // attached once to the exact parent root witness that begins at the
      // original irreversible boundary. No rebind to any sibling witness.
      const currentParent=rootFiberWitness(root)
      if(!ownedRoot&&!parentWitness&&currentParent?.ownedRoot?.uid===0)parentWitness=currentParent
      if(selectedFiberWitness(fiber)||rootFiberWitness(fiber)!==parentWitness)return false
      if(!parentWitness)return true
      const parent=parentWitness
      if(parent.memberClaims?.has(fiber))return false
      const epoch=parent.epochs?.get(fiber),expected=parent.effects.get(fiber)
      return !!epoch&&epoch.uid===fiber.uid&&epoch.epoch===fiber._runner.epoch&&epoch.configuration===fiber._configRevision&&epoch.dispose===fiber.dispose&&!!expected
        &&effects.every(effect=>expected.has(effect))&&[...expected].every(effect=>effects.includes(effect)||parent.settled.get(fiber)?.has(effect)===true)
    }
    const expectedNative = expected.map(originalFiber)
    const pending = new Set(inertPending.map(originalFiber))
    if(pending.size!==inertPending.length||pending.has(root)||[...pending].some(fiber=>!selected.includes(fiber)))return blocked('owner-roster')
    // Explicit actual inert optional descendants only. PENDING does not itself
    // establish cleanup: a pending observer can have mounted real effects.
    const dormant = (fiber:Fiber) => Fiber.isInertPendingForUpdate(fiber)
    if (new Set(expectedNative).size !== expectedNative.length || selected.length !== expectedNative.length || !selected.includes(root) || !selected.every(row => expectedNative.includes(row))) return blocked('owner-roster')
    const rows = selected.map(fiber => ({ fiber, uid: fiber.uid, epoch: fiber._runner.epoch,
      configuration: fiber._configRevision, committed: fiber.committed, dispose: fiber.dispose,
      effects: [...fiber._disposables], provisions: [...fiber.provisions].map(impl=>({impl,dependents:[...impl.dependents]})),
    }))
    let consumed = false
    const healthy = () => {
      if(ownedRoot){try{if(rootAdmission?.()!==true)return false}catch{return false}}
      const current = roster().filter(descendant)
      return current.length === selected.length && selected.every(fiber => current.includes(fiber))
        && rows.every(({ fiber, uid, epoch, configuration, committed, dispose, effects, provisions }) => fiber.uid === uid && fiber._runner.epoch === epoch
          && fiber._configRevision === configuration && fiber.committed === committed && fiber.dispose === dispose
          && (pending.has(fiber)?dormant(fiber):fiber.state===FiberState.ACTIVE) && !fiber.inertia
          && !fiber._updateNativeOperations && !fiber._execution?.tasks.size && witnessCompatible(fiber,effects)
          && fiber._disposables.length === effects.length && effects.every(effect => [...fiber._disposables].includes(effect))
          && fiber.provisions.size === provisions.length && provisions.every(({impl,dependents})=>fiber.provisions.has(impl)
            && impl.dependents.size===dependents.length && dependents.every(dependent=>impl.dependents.has(dependent)&&selected.includes(originalFiber(dependent)))))
    }
    if (!healthy()) return blocked('native-lifecycle-busy')
    const valid = () => !consumed && healthy()
    const closeThroughOriginalOwner = async (close: () => Promise<unknown>) => {
        if (typeof close !== 'function') return blocked('invalid-native-owner')

        if (!valid()) return blocked('native-owner-changed')
        if (performance.now() >= deadline) return blocked('deadline')
        const witness: NamedFiberWitness = {
          ...(ownedRoot?{ownedRoot:root,active:true,deadline,memberClaims:new Set<Fiber>(),diagnostic:[],identities:new Map(rows.map(({fiber,uid})=>[fiber,{uid,entry:fiber.runtime?.callback.name??null}])),epochs:new Map(rows.map(({fiber,uid,epoch,configuration,dispose})=>[fiber,{uid,epoch,configuration,dispose}]))}:{}),
          effects:new Map(rows.map(({fiber,effects})=>[fiber,new Set(effects)])),
          started:new Map(rows.map(({fiber})=>[fiber,new Set<Disposable>()])),
          settled:new Map(rows.map(({fiber})=>[fiber,new Set<Disposable>()])),
          observed:new Set(), pending:new Set(), failures:[],
        }
        if (!valid()) return blocked('native-owner-changed')
        if (performance.now() >= deadline) return blocked('deadline')
        for (const fiber of selected) installFiberWitness(fiber,witness,ownedRoot)
        if (performance.now() >= deadline) {
          for (const fiber of selected) removeFiberWitness(fiber,ownedRoot)
          return blocked('deadline')
        }
        consumed = true
        let timer: ReturnType<typeof setTimeout> | undefined
        try {
          const work = (async () => {
            await close()
            while (witness.pending.size) await Promise.all([...witness.pending])
          })()
          const timeout = new Promise<never>((_,reject)=>{timer=setTimeout(()=>reject(Error('deadline')),Math.max(0,Math.ceil(deadline-performance.now())))})
          await Promise.race([work,timeout])
          if (performance.now() >= deadline) return unknown('deadline')
          const remaining = roster()
          if (witness.failures.length || witness.observed.size !== selected.length || (ownedRoot&&(root.uid!==null||root.state!==FiberState.DISPOSED||root._runner.epoch!==INACTIVE||root.provisions.size!==0||remaining.length!==0)) || rows.some(({fiber,effects})=>remaining.includes(fiber) || fiber.uid!==null || fiber.state!==FiberState.DISPOSED || fiber.inertia || fiber._updateNativeOperations || fiber._execution?.tasks.size || fiber._disposables.length || witness.settled.get(fiber)?.size!==effects.length||effects.some(effect=>!witness.settled.get(fiber)?.has(effect)))) {
            return Object.freeze({...unknown('named-cleanup-unconfirmed'),evidence:{failures:[...witness.failures],...(witness.diagnostic?{diagnostic:witness.diagnostic}:{}),owners:selected.length,observed:witness.observed.size,unconfirmed:rows.filter(({fiber,effects})=>remaining.includes(fiber)||fiber.uid!==null||fiber.state!==FiberState.DISPOSED||fiber.inertia||fiber._updateNativeOperations||fiber._execution?.tasks.size||fiber._disposables.length||witness.settled.get(fiber)?.size!==effects.length).map(({fiber,uid,effects})=>({uid,state:fiber.state,remaining:remaining.includes(fiber),expectedEffects:effects.length,settledEffects:witness.settled.get(fiber)?.size,observed:witness.observed.has(fiber)}))}})
          }
          const receipt=Object.freeze({kind:'closed-native-named-fiber-qualification' as const, ...(ownedRoot?{actualOwnedRootTerminal:true}:{}), owners:rows.length, effects:rows.reduce((n,row)=>n+row.effects.length,0), irreversible:true,stopAuthorized:false})
          if (performance.now() >= deadline) return unknown('deadline')
          return receipt
        } catch { return unknown(performance.now()>=deadline?'deadline':'named-cleanup-unconfirmed') }
        finally { witness.active=false;clearTimeout(timer) }
    }
    return Object.freeze({kind:'observed-native-named-closure' as const, valid, stopAuthorized:false,
      reopen() { if (!valid()) return false; consumed = true;return true },
      close: () => closeThroughOriginalOwner(() => root.dispose()),
      // Same scoped witness around the existing native core owner closure.
      // A caller cannot fabricate a positive because actual bound fibers and
      // effect identities must disappear and actual disposers settle.
      closeThroughOriginalOwner,
    })
  }

  /**
   * Wait for current lifecycle work and rethrow startup errors.
   *
   * @returns this fiber, once it has settled into a stable state.
   * @throws the config-validation or plugin-startup error, if any.
   */
  async await() {
    while (this.inertia) {
      await this.inertia
    }
    if (this._error) throw this._error
    return this
  }

  /**
   * Dispose and immediately reload this plugin with its current config.
   *
   * @returns a promise resolving once the reload settled.
   * @throws {CordisError} `INACTIVE_EFFECT` when the fiber is already disposed.
   */
  async restart() {
    const fiber = this.ctx.fiber
    fiber.assertActive()
    fiber._revision++
    fiber._refresh()
    await fiber.await()
  }

  /**
   * Resolve a candidate, retain its raw config and apply it through the update waterfall.
   * @param config Raw config; pending fibers defer resolution until activation.
   * @param noSave Suppress the persistence notification when true.
   * @returns The awaited update/restart result, or undefined when a synchronous listener handles it.
   * @throws {ValidationError} when an active fiber's candidate is invalid.
   */
  update(config: any, noSave = false): Awaitable<void> {
    const fiber = this.ctx.fiber
    fiber.assertActive()
    const loaded = fiber._runner.epoch !== INACTIVE
    const resolved = loaded ? fiber.resolveConfig(config) : undefined
    if (!noSave) fiber.context.emit('internal/commit', fiber, config)
    fiber.config = config
    fiber._error = undefined
    const configRevision = ++fiber._configRevision
    const epoch = fiber._runner.epoch
    const committed = fiber.committed
    let restarted = false
    const restart = () => {
      restarted = true
      return fiber.restart()
    }
    const publish = () => {
      if (!restarted && fiber.uid !== null && fiber._configRevision === configRevision
        && fiber._runner.epoch === epoch && fiber.committed === committed) {
        fiber._effectiveConfig = resolved
      }
    }
    const result = loaded
      ? fiber.context.waterfall(fiber, 'internal/update', resolved, restart)
      : restart()
    // a listener may veto the restart, in which case there is nothing to await
    if (result === undefined) {
      publish()
      return
    }
    const task = Promise.resolve(result).then(publish)
    // the failure is already reported by the fiber, so mark it handled here:
    // a caller that drops the result cannot turn it into an unhandled
    // rejection, while `await update()` still observes it
    task.catch(() => {})
    return task
  }
}
