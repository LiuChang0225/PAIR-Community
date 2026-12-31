import { Context, FiberState, Inject, Service, ValidationError, symbols, type Fiber } from '@deepseek-ai/cordis'
import { defineProperty, isNullable, type Awaitable, type Dict } from '@deepseek-ai/cosmokit'
import { ModuleLoader } from './internal.ts'
import { Entry, type EntryOptions } from './config/entry.ts'
import { EntryGroup } from './config/group.ts'
import isolate from './config/isolate.ts'
import { EntryTree, type EntryChange } from './config/tree.ts'
import { interpolate } from './config/utils.ts'

/** Re-export entry node APIs. */
export * from './config/entry.ts'
/** Re-export nested entry group APIs. */
export * from './config/group.ts'
/** Re-export service isolation helpers. */
export * from './config/isolate.ts'
/** Re-export entry tree persistence APIs. */
export * from './config/tree.ts'
/** Re-export loader config expression helpers. */
export * from './config/utils.ts'
/** Re-export Node internal module loader compatibility types. */
export * from './internal.ts'

declare module '@deepseek-ai/cordis' {
  interface Events {
    'exit'(signal: NodeJS.Signals): Promise<void>
    'loader/config-update'(): void
    'loader/entry-init'(entry: Entry): void
    'loader/partial-dispose'(entry: Entry, legacy: Partial<EntryOptions>, active: boolean): void
    /**
     * Volatile config values were committed into the running fiber without a remount; dispatched to the owning fiber only.
     * @param paths - changed config paths as key arrays; every value is committed before dispatch.
     * @mode emit
     */
    'loader/volatile-update'(paths: readonly (readonly string[])[]): void
    /**
     * Refresh entry context before applying config.
     * @param entry - entry containing the new raw config and optional current fiber.
     * @param next - continue context refresh and Loader's config update.
     * @mode waterfall
     */
    'loader/patch-context'(entry: Entry, next: () => Awaitable<void>): Awaitable<void>
  }

  interface Context {
    loader: Loader
  }

  interface EnvData {
    startTime?: number
  }

  interface Fiber {
    entry?: Entry
  }
}

/** Loader config and dependency intercept namespace. */
export namespace Loader {
  /** Root loader configuration. */
  export interface Config {
    /** Base URL used to resolve relative plugin specifiers and config paths. */
    baseUrl?: string
  }

  /** Intercept config used when other plugins depend on `loader`. */
  export interface Intercept {
    /** Keep dependent plugins pending while loader entries are still loading. */
    await?: boolean
  }
}

/**
 * Service that owns a loader entry tree and imports configured plugins.
 *
 * Subclasses provide persistence by implementing `commit(change)` on `EntryTree`.
 */
export class Loader extends EntryTree {
  declare [Service.metadata]: Loader.Intercept

  public envData = process.env.CORDIS_SHARED
    ? JSON.parse(process.env.CORDIS_SHARED)
    : { startTime: Date.now() }

  private updateFence: object | undefined
  private updateNamedRetirement: {epoch: object;fiber: Fiber;entry: Entry;options: EntryOptions;disabled: EntryOptions["disabled"];observed:boolean;detached?: {tree:EntryTree;root:Fiber;rows:Map<Entry, {fiber:Fiber|undefined;options:EntryOptions;observed:boolean;claim?:object}>}}|undefined
  private updateGeneration = 0
  private updateRoots = 0
  private readonly updateDetached = new Set<Promise<unknown>>()
  private updateUncertain = false

  observeUpdateMutation(): void { ++this.updateGeneration }

  /** Existing Loader is the shared owner for its native tree mutations. */
  beginUpdateMutation(): () => void {
    if (this.updateFence !== undefined) throw new Error('PAIR_LOADER_UPDATE_FENCED')
    ++this.updateRoots
    this.observeUpdateMutation()
    return () => { --this.updateRoots }
  }

  /** Only the exact prebound in-memory preset tree can retire under a
   * selected named root. Ordinary configured removal and unknown owner
   * mutation still change the original epoch. */
  claimNamedDetachedRemoval(entry:Entry): object | undefined {
    const record=this.updateNamedRetirement, group=record?.detached
    const row=group?.rows.get(entry)
    if(!record||!group||!row||row.observed||row.claim||this.updateFence!==record.epoch||entry.parent.tree!==group.tree||
       entry.parent.tree.store[entry.options.id]!==entry||entry.options!==row.options||entry.fiber!==row.fiber||
       (group.root.constructor as unknown as {hasNamedUpdateWitness?(fiber:Fiber):boolean}).hasNamedUpdateWitness?.(group.root)!==true)return undefined
    if(row.fiber&&row.fiber.uid!==null&&(row.fiber.constructor as unknown as {hasNamedUpdateWitness?(fiber:Fiber):boolean}).hasNamedUpdateWitness?.(row.fiber)!==true)return undefined
    return row.claim={}
  }

  /** Retain actual unregistered fiber disposal without changing Loader.await. */
  disposeDetachedForUpdate(fiber: Fiber | undefined, claim?:object): void {
    if(claim){
      const record=this.updateNamedRetirement, group=record?.detached
      const entry=group&&[...group.rows].find(([entry,row])=>row.claim===claim&&!row.observed&&row.fiber===fiber&&entry.parent.tree.store[entry.options.id]!==entry&&entry.options===row.options)
      if(!record||!entry||record.epoch!==this.updateFence){this.observeUpdateMutation();throw Error('PAIR_LOADER_UPDATE_RETIRE_UNCONFIRMED')}
      entry[1].observed=true
    }else if(fiber)this.observeUpdateMutation()
    if (!fiber) return
    let result: Promise<unknown>
    ++this.updateRoots
    try { result = Promise.resolve(fiber.dispose()); this.updateDetached.add(result) } catch (error) { this.updateUncertain = true; throw error } finally { --this.updateRoots }
    void result.then(() => { this.updateDetached.delete(result) }, error => {
      this.updateDetached.delete(result)
      this.updateUncertain = true
      this.ctx.logger.warn(error)
    })
  }

  fenceForUpdateInput() : Readonly<{ blocked: false; valid: () => boolean; readonly busy: boolean; armNamedRootRetirement: (fiber: Fiber, detached?: { tree: EntryTree; root: Fiber; entries: readonly Entry[]; }) => Readonly<{ finish: () => boolean; }>; reopen: () => void; }> | { blocked: true; reopened: true; } {
    if (this.updateFence !== undefined) throw new Error('PAIR_LOADER_UPDATE_FENCE_INVALID')
    const generation = this.updateGeneration
    const valid = () => this.updateFence === epoch
    const busy = () => this.updateUncertain || this.updateRoots !== 0 || this.updateDetached.size !== 0 || this.getTasks().length !== 0 || this.updateGeneration !== generation
    const armNamedRootRetirement=(fiber: Fiber, detached?: {tree:EntryTree;root:Fiber;entries:readonly Entry[]})=>{
      if(!valid()||busy()||this.updateNamedRetirement)throw Error('PAIR_LOADER_UPDATE_RETIRE_UNCONFIRMED')
      const original=(value: object)=>Reflect.get(value,symbols.original)??value
      const entry=fiber.entry
      if(!entry||!entry.fiber||original(entry.fiber.ctx.fiber)!==original(fiber)||entry.parent.tree.store[entry.options.id]!==entry||fiber.uid===null||fiber.state!==FiberState.ACTIVE||entry.disabled)throw Error('PAIR_LOADER_UPDATE_RETIRE_UNCONFIRMED')
      let nested:NonNullable<NonNullable<Loader['updateNamedRetirement']>['detached']>|undefined
      if(detached){
        const tree=detached.tree,root=original(detached.root) as Fiber
        const actual=Object.values(tree.store)
        if(tree===this||original(tree.ctx.fiber)!==root||root.uid===null||root.state!==FiberState.ACTIVE||!actual.length||actual.length!==detached.entries.length||
          new Set(actual).size!==actual.length||!actual.every(item=>detached.entries.includes(item))||actual.some(item=>item.parent.tree!==tree))throw Error('PAIR_LOADER_UPDATE_RETIRE_UNCONFIRMED')
        nested={tree,root,rows:new Map(actual.map(item=>[item,{fiber:item.fiber,options:item.options,observed:false}]))}
      }
      const record=this.updateNamedRetirement={epoch,fiber:original(fiber) as Fiber,entry,options:entry.options,disabled:entry.options.disabled,observed:false,detached:nested}
      return Object.freeze({finish:()=>{
        if(!valid()||busy()||this.updateNamedRetirement!==record||!record.observed||record.fiber.uid!==null
          ||record.entry.parent.tree.store[record.entry.options.id]!==record.entry||record.entry.options!==record.options||record.entry.options.disabled!==record.disabled
          ||(record.detached&&(record.detached.root.uid!==null||Object.keys(record.detached.tree.store).length!==0||[...record.detached.rows].some(([entry,row])=>!row.observed||entry.options!==row.options))))return false
        this.updateNamedRetirement=undefined
        return true
      }})
    }
    const epoch = Object.freeze({ blocked: false as const, valid, get busy() { return busy() }, armNamedRootRetirement, reopen: () => {
      if (!valid()||this.updateNamedRetirement) throw new Error('PAIR_LOADER_UPDATE_FENCE_INVALID')
      this.updateFence = undefined
    } })
    this.updateFence = epoch
    if (busy()) { this.updateFence = undefined; return { blocked: true as const, reopened: true as const } }
    return epoch
  }

  ownsUpdateInputPermit(permit: unknown): boolean {
    return this.updateFence !== undefined && this.updateFence === permit
  }

  public name = 'loader'
  public internal = ModuleLoader.fromInternal()

  public builtins: Dict<any> = Object.create(null)

  constructor(ctx: Context, public config: Loader.Config = {}) {
    super(ctx)
    if (config.baseUrl) {
      this.ctx.baseUrl = config.baseUrl
    }
    const self = this

    defineProperty(this, Service.tracker, {
      associate: 'loader',
      property: 'ctx',
      noShadow: true,
    })

    ctx.reflect.provide('loader', this, this[Service.check])

    // the source config each entry fiber last resolved
    const sources = new WeakMap<Fiber, any>()

    // Registered before the built-in validation listener, so validation
    // failures can be traced to the config source. A config passed in at
    // runtime is not written anywhere yet, so its failures are left as is.
    ctx.on('internal/config', (fiber, next) => {
      if (!fiber.entry || fiber.parent.fiber?.entry === fiber.entry) return next()
      try {
        return next()
      } catch (error) {
        if (ValidationError.is(error) && sources.get(fiber) === fiber.entry.options.config) {
          fiber.entry.traceValidation(error)
        }
        throw error
      }
    }, { prepend: true })

    // Registered after the built-in validation listener, so interpolation runs
    // on the source config and validation sees the interpolated result.
    ctx.on('internal/config', (fiber, next) => {
      const config = next()
      if (!fiber.entry || fiber.parent.fiber?.entry === fiber.entry) return config
      sources.set(fiber, config)
      // Tree carriers preserve the expressions owned by their child entries.
      if (fiber.runtime?.callback[EntryGroup.key]) return config
      return interpolate(fiber.ctx, config)
    })

    ctx.on('internal/commit', (fiber, config) => {
      if (!fiber.entry || fiber.parent.fiber?.entry === fiber.entry) return
      this.observeUpdateMutation()
      const schema = fiber.runtime?.Config
      const unparse = schema?.['simplify']
      const { entry } = fiber
      const legacy = { ...entry.options }
      entry.options.config = unparse ? unparse.call(schema, config) : config
      entry.parent.tree.commit({ id: entry.options.id, group: entry.parent, options: entry.options, legacy })
    })

    ctx.on('internal/update', function (config, next) {
      if (!this.entry || this.parent.fiber?.entry === this.entry) return next()
      self.observeUpdateMutation()
      self.showLog(this.entry, 'reload')
      return next()
    }, { global: true })

    ctx.on('internal/plugin', (fiber) => {
      // 1. set `fiber.entry`
      if (fiber.parent[Entry.key] && !fiber.entry) {
        this.observeUpdateMutation()
        fiber.entry = fiber.parent[Entry.key]
        // FIXME merge config
        Inject.resolve(fiber.entry!.options.inject, fiber.inject)
      }

      // 2. handle self-dispose
      // We only care about `ctx.fiber.dispose()`, so we need to filter out other cases.

      // case 1: fiber is created
      if (fiber.uid) return

      // case 2: fiber is not tracked by loader
      if (!fiber.entry) return

      // case 3: fiber is a child plugin under the entry (not the entry's root fiber)
      if (fiber.parent.fiber?.entry === fiber.entry) return

      // case 4: fiber is disposed on behalf of plugin deletion (such as plugin hmr)
      // self-dispose: ctx.fiber.dispose() -> fiber / runtime dispose -> delete(plugin)
      // plugin hmr: delete(plugin) -> runtime dispose -> fiber dispose
      if (!ctx.registry.has(fiber.runtime!.callback)) return

      // case 5: the entry's tree is being disposed
      if (!fiber.entry.parent.tree.ctx.fiber.uid) return

      const named=this.updateNamedRetirement
      const original=Reflect.get(fiber,symbols.original)??fiber
      if (named && this.updateFence===named.epoch && original===named.fiber && fiber.entry===named.entry && !named.observed
        && (fiber.constructor as unknown as {hasNamedUpdateWitness?(fiber:Fiber):boolean}).hasNamedUpdateWitness?.(fiber)===true
        && named.entry.options===named.options && named.entry.options.disabled===named.disabled
        && named.entry.parent.tree.store[named.entry.options.id]===named.entry) {
        // This is the exact requested native root shutdown, not a normal
        // plugin self-disable. Preserve its configured entry and persisted
        // options; the held caller must verify the genuine native witness.
        named.observed=true
        return
      }
      this.observeUpdateMutation()
      const { entry } = fiber
      this.showLog(entry, 'unload')

      // case 6: the entry's parent is being unloaded, which takes the entry with it
      // (the parent may still be registered, e.g. when it has lost a dependency)
      if (fiber.parent.fiber.state === FiberState.UNLOADING) return

      // case 7: the entry is being removed by the loader (`EntryGroup.remove`
      // unregisters it before disposing the fiber)
      if (entry.parent.tree.store[entry.options.id] !== entry) return

      // case 8: fiber is disposed by loader behavior
      // such as inject checker, config file update, ancestor group disable
      if (entry.disabled) return

      const legacy = { ...entry.options }
      entry.options.disabled = true
      entry.parent.tree.commit({ id: entry.options.id, group: entry.parent, options: entry.options, legacy })
    })

    ctx.plugin(isolate)
  }

  commit(_change: EntryChange) {
    // Loader's root tree is in-memory; commits are no-ops.
  }

  [Service.check]() {
    const config: Loader.Intercept = Service.prototype[Service.resolveIntercept].call(this)
    if (config.await && this.getTasks().length) return false
    return true
  }

  showLog(entry: Entry, type: string) {
    if (entry.options.group || !entry.parent.tree.enableLogs) return
    this.ctx[Context.root].logger?.('loader').info('%s plugin %C', type, entry.options.name)
  }

  /** Return the loader entry id that owns `fiber`, if any. */
  locate(fiber = this.ctx.fiber) {
    while (1) {
      if (fiber.entry) return fiber.entry.id
      const next = fiber.parent.fiber
      if (fiber === next) return
      fiber = next
    }
  }

  /** Hook for hosts that can restart the process on full-reload requests. */
  exit() {
  }

  /** Normalize ESM/CJS/default export shapes before applying a plugin. */
  unwrapExports(exports: any) {
    if (isNullable(exports)) return exports
    exports = exports.default ?? exports
    // https://github.com/evanw/esbuild/issues/2623
    // https://esbuild.github.io/content-types/#default-interop
    if (!exports.__esModule) return exports
    return exports.default ?? exports
  }
}

export default Loader
