/** Declarative Agent capability sets, activation and session binding. */
import type { ProjectionHandle } from '@deepseek-ai/dsh-session-projection'
import { Context, Service, symbols, FiberState } from '@deepseek-ai/cordis'
import z from '@deepseek-ai/schemastery'
import { Remote, RemoteError, TypertRemoteService } from '@deepseek-ai/dsh-typert-protocol'
import { bindScopeParent, createScope, scopeOf, scopeParentOf, type Scope, type ScopeKey, type ScopeParentBinding } from '@deepseek-ai/dsh-scope'
import { stringifyEntryYaml } from '@deepseek-ai/cordis-plugin-include'
import type { Agent } from '@deepseek-ai/dsh-agent'
import type { Session } from '@deepseek-ai/dsh-session'
// Type-only: the optional `settings` service this registry keeps off the generated pages.
import type {} from '@deepseek-ai/dsh-settings'
import type {} from '@deepseek-ai/dsh-tools'
import type { AgentPresetDocument, AgentPresetRoster } from './types.ts'
import type { PresetDisplaySource } from './types.ts'
import { entryListProblem, type PresetDefinition } from './definition.ts'
import type { AgentPreset, Config } from './preset.ts'
import { agentPresetProjectionDefinition, agentPresetSelectableProjectionDefinition } from './session.ts'
import { auditRows, leakedServices, mountPreset, serviceForMount, type PresetMount } from './mount.ts'
import { activeCompositionModules, definitionComposition, mountedCompositionRows, type AgentPresetComposition, type AgentPresetInspection } from './composition-inventory.ts'

export { agentPresetProjectionDefinition } from './session.ts'
export { entryListProblem, type PresetDefinition } from './definition.ts'
export { auditRows, leakedServices, type PresetMount, type RowAudit } from './mount.ts'
export type { AgentPresetInspection } from './composition-inventory.ts'
export type { AgentPreset, Config } from './preset.ts'

declare module '@deepseek-ai/cordis' {
  interface Context {
    agentPresets: AgentPresetRegistry
  }
}

interface ProfileUse {
  enter(): () => void
  retain(): () => void
  hold(): () => void
  quiet(): boolean
}
const original = (value: object) => Reflect.get(value, symbols.original) ?? value
interface Generation {
  scope: Scope
  key: ScopeKey
  mount: PresetMount
  users: number
  retired: boolean
}
interface Definition {
  config: PresetDefinition
  context: Context
  ready: Promise<void>
  generation?: Generation
  /** Mount failure; unset while a tree is mounted, whose rows {@link AgentPresetRegistry.diagnostic} re-audits on read. */
  broken?: string
}
interface Binding {
  parent: ScopeParentBinding
  generation: Generation
}

/** Registry of YAML-declared presets and the revisions live Agents retain. */
export class AgentPresetRegistry extends TypertRemoteService {
  static inject = ['loader', 'sessionProjections', 'agents']
  static Config = z.object({
    default: z.string(),
    selectedDefault: z.string().volatile(),
  })
  private agentPresetProjectionHandle!: ProjectionHandle<string | null>
  private selectableProjectionHandle!: ProjectionHandle<'unrecorded' | 'recorded' | 'started'>
  private readonly owner: Context
  private readonly definitions = new Map<string, Definition>()
  private readonly generations = new Map<ScopeKey, Generation>()
  private readonly bindings = new WeakMap<ScopeKey, Binding>()
  private readonly switches = new Map<string, Promise<unknown>>()
  private readonly updateFiber = this.ctx.fiber
  private readonly updateContext = this.ctx
  private readonly updateUid = this.updateFiber.uid
  private readonly updateUse = (() => {
    const profile = Reflect.apply(this.updateContext.get,this.updateContext,['profileContext'])
    return profile && Reflect.getOwnPropertyDescriptor(original(profile),Symbol.for('@pair/native-profile-credential-request-use/v1'))?.value as ProfileUse | undefined
  })()
  private updateToken: symbol | undefined
  private updateRetirement: { record: Definition; generation: Generation; close: (work:()=>Promise<void>)=>Promise<void>; completed:boolean } | undefined

  private liveUpdateOwner(): boolean {
    try {
      const current=this.updateContext.get('agentPresets')
      return this.updateUid!==null && this.updateFiber.uid===this.updateUid && this.updateFiber.state===FiberState.ACTIVE && !!current && original(current)===original(this)
    } catch { return false }
  }

  private enterUpdateRoot(): () => void {
    if (!this.updateUse) return () => {}
    if (!this.liveUpdateOwner()) throw Error('PAIR_PRESET_UPDATE_OWNER_INVALID')
    return this.updateUse.enter()
  }

  /** Exact standing composition ownership. Existing Agent bindings may be
   * released by the already admitted native core retirement, but detached
   * cold readers hold the actual profile accepted-use lease until disposal. */
  protected fenceForUpdate() {
    if (!this.updateUse || this.updateToken || !this.liveUpdateOwner()) throw Error('PAIR_PRESET_UPDATE_OWNER_INVALID')
    const token=this.updateToken=Symbol(), release=this.updateUse.hold()
    const rows=[...this.definitions.entries()].map(([id,definition])=>({id,definition,generation:definition.generation}))
    const generations=[...this.generations.values()]
    const retired=new Set<Definition>()
    const remaining=()=>rows.filter(row=>!retired.has(row.definition))
    const remainingGenerations=()=>generations.filter(g=>remaining().some(row=>row.generation===g))
    const valid=()=>this.updateToken===token&&this.liveUpdateOwner()&&this.definitions.size===remaining().length&&this.generations.size===remainingGenerations().length&&remaining().every(({id,definition,generation})=>this.definitions.get(id)===definition&&definition.generation===generation)&&remainingGenerations().every(g=>this.generations.get(g.key)===g)
    const localQuiet=()=>valid()&&this.switches.size===0&&remaining().every(r=>r.generation!==undefined&&!r.definition.broken&&!r.generation.retired)&&remainingGenerations().length===remaining().length
    const readyToRetire=()=>localQuiet()&&this.updateUse!.quiet()&&remainingGenerations().every(g=>g.users===0)
    return { valid, localQuiet, quiet:()=>localQuiet()&&this.updateUse!.quiet(), readyToRetire,
      sources:()=>{if(!valid())throw Error('PAIR_PRESET_UPDATE_OWNER_INVALID');return remaining().map(r=>({id:r.id,definition:original(r.definition.context.fiber),generation:r.generation&&original(r.generation.mount.fiber),tree:r.generation?.mount.tree}))},
      armRetire:(id:string,declaring:object,mount:object,close:(work:()=>Promise<void>)=>Promise<void>)=>{
        if(!readyToRetire()||this.updateRetirement||typeof close!=='function')throw Error('PAIR_PRESET_UPDATE_RETIRE_UNCONFIRMED')
        const row=remaining().find(r=>r.id===id)
        if(!row?.generation||original(row.definition.context.fiber)!==original(declaring)||original(row.generation.mount.fiber)!==original(mount))throw Error('PAIR_PRESET_UPDATE_RETIRE_UNCONFIRMED')
        const retirement=this.updateRetirement={record:row.definition,generation:row.generation,close,completed:false}
        return {finish:()=>{
          if(this.updateRetirement!==retirement||!retirement.completed||this.definitions.has(id)||this.generations.has(retirement.generation.key)||retirement.generation.mount.fiber.uid!==null||retirement.generation.mount.fiber.state!==FiberState.DISPOSED||retirement.generation.mount.fiber.inertia||!this.updateUse!.quiet())return false
          retired.add(row.definition);this.updateRetirement=undefined
          return readyToRetire()
        }}
      },
      reopen:()=>{if(!valid()||retired.size||this.updateRetirement)throw Error('PAIR_PRESET_UPDATE_OWNER_INVALID');this.updateToken=undefined;release()} }
  }

  constructor(ctx: Context, public config: Config) {
    super(ctx, 'agentPresets')
    this.owner = ctx
  }

  protected async [Service.init](): Promise<void> {
    const ctx = this.owner
    this.agentPresetProjectionHandle = await ctx.sessionProjections.register(agentPresetProjectionDefinition)
    this.selectableProjectionHandle = await ctx.sessionProjections.register(agentPresetSelectableProjectionDefinition)
    ctx.inject(['settings'], (child) => { child.effect(() => child.settings.configure({ auto: false }, ctx.fiber)) })
    ctx.on('session/event', (session, event) => {
      if (event.type === 'agent-preset/selected') ctx.emit('agent-preset/selected', session.id, event.data.agentPreset)
    })
    // `running` is entered before the driver appends `turn/start`, so the record precedes the turn it covers.
    ctx.on('agent/status', ({ agent, status }) => { if (status === 'running') this.recordComposition(agent) })
  }

  /**
   * Record the preset an Agent is composed under when its Session's log names none, so
   * the turn about to start runs under a logged composition. The agent event dispatch
   * contains a failed append; the driver's own `turn/start` append then reports the Session.
   * @param agent - Agent entering `running`.
   */
  private recordComposition(agent: Agent): void {
    const composed = this.composedPreset(agent.ctx)
    if (composed === undefined || this.agentPresetProjectionHandle.stateOf(agent.session) !== null) return
    agent.session.append('agent-preset/selected', { agentPreset: composed })
  }

  /** Default preset for a subsequently created session; undefined when the deployment configures none. */
  get defaultId(): string | undefined { return this.config.selectedDefault.get() ?? this.config.default }

  /** The requested preset, or the default for a caller that names none. */
  private requested(id: string | undefined): string {
    const wanted = id ?? this.defaultId
    if (wanted === undefined) {
      throw new RemoteError('agent-preset/no-default', 'No default agent preset is configured. Specify a preset or configure `default`.', {
        available: [...this.definitions.keys()],
      })
    }
    return wanted
  }

  /**
   * Read the preset recorded for a Session, including selections no longer in the roster.
   * @param session - Session whose committed preset selection is read.
   * @returns the recorded preset, or null when none was selected.
   */
  presetForSession(session: Session): string | null {
    return this.agentPresetProjectionHandle.stateOf(session)
  }

  /** Register and eagerly load a definition; activation failure remains visible in the roster.
   * @param definition Parsed configuration supplied by the declaring plugin.
   * @returns Definition disposer after activation or its diagnostic settles; the declaring plugin owns it.
   */
  async register(definition: PresetDefinition): Promise<() => Promise<void>> {
    const releaseUpdateRoot=this.enterUpdateRoot()
    try {
    const context = this.ctx
    if (!definition.id.trim()) throw new Error('Preset id must not be empty')
    if (this.definitions.has(definition.id)) throw new Error(`Duplicate agent preset: ${definition.id}`)
    const record: Definition = { config: definition, context, ready: Promise.resolve() }
    this.definitions.set(definition.id, record)
    let disposed = false
    const unregister = async (): Promise<void> => {
      if (disposed) return
      const release=this.updateUse?.retain()
      try {
        disposed = true
        this.definitions.delete(definition.id)
        await record.ready
        if (record.generation !== undefined) {
          record.generation.retired = true
          await this.collect(record.generation)
        }
      } finally { release?.() }
    }
    record.ready = this.activate(record)
    await record.ready
    return unregister
    } finally { releaseUpdateRoot() }
  }

  private async activate(record: Definition): Promise<void> {
    const key = {}
    const scope = createScope(this.owner, key)
    try {
      const problem = entryListProblem(record.config.plugins)
      if (problem !== undefined) throw new Error(problem)
      const context = scope.ctx.extend({ baseUrl: record.context.baseUrl })
      const mount = await mountPreset(context, record.config.id, record.config.plugins)
      const generation: Generation = { scope, key, mount, users: 0, retired: false }
      context.effect(() => {
        this.generations.set(key, generation)
        return () => { this.generations.delete(key) }
      }, 'agent-preset.mount')
      record.generation = generation
    } catch (error) {
      record.broken = (error as Error).message
      this.owner.logger.warn(`agent preset ${record.config.id}: ${record.broken}`)
      await scope.dispose()
    }
  }

  /**
   * Current activation diagnostic of a definition.
   *
   * A mount failure is final. A mounted tree is re-audited on every read: a
   * row waiting for a Host service activates by itself once that provider
   * finishes, so the audit waits for the Host Loader tree to settle before
   * reporting the row as unusable. Callers therefore must not run inside a
   * Host row's own activation, which the settlement would wait on.
   * @param record - the definition to audit.
   * @returns one line per unusable row, or undefined when the definition is usable.
   */
  private async diagnostic(record: Definition): Promise<string | undefined> {
    await record.ready
    if (record.generation === undefined) return record.broken
    const tree = record.generation.mount.tree
    let audit = await auditRows(tree)
    if (audit.pending.length > 0) {
      await this.owner.loader.await()
      audit = await auditRows(tree)
    }
    const lines = [...audit.failed, ...audit.pending]
    return lines.length === 0 ? undefined : lines.join('\n')
  }

  private async collect(generation: Generation): Promise<void> {
    if (!generation.retired || generation.users !== 0) return
    this.generations.delete(generation.key)
    const retirement=this.updateRetirement
    if(retirement?.generation===generation){
      await retirement.close(()=>generation.scope.dispose())
      retirement.completed=true
    }else await generation.scope.dispose()
  }

  private generationFor(ctx: Context): Generation | undefined {
    const key = scopeOf(ctx)
    const parent = key === undefined ? undefined : scopeParentOf(key)
    return parent === undefined ? undefined : this.generations.get(parent)
  }

  /** Inspect retained revisions, or the exact revision an Agent joined.
   * @param ctx - optional Agent context; omission includes all retained revisions.
   * @returns detached module references and isolation diagnostics; no match returns an empty list.
   */
  inspectCompositions(ctx?: Context): AgentPresetInspection[] {
    const joined = ctx === undefined ? undefined : this.generationFor(ctx)
    const generations = ctx === undefined ? [...this.generations.values()] : joined === undefined ? [] : [joined]
    return generations.map(({ mount }) => ({
      id: mount.presetId,
      modules: activeCompositionModules(mount.tree),
      leakedServices: leakedServices(this.owner, mount.fiber),
    }))
  }

  /** Read every declared preset, including activation failures.
   * @returns Display metadata and loading diagnostics.
   */
  async list(): Promise<AgentPreset[]> {
    const releaseUpdateRoot=this.enterUpdateRoot()
    try {
    const rows = await Promise.all([...this.definitions.values()].map(async (record) => {
      const broken = await this.diagnostic(record)
      return {
        id: record.config.id,
        ...(record.config.name === undefined ? {} : { name: record.config.name }),
        ...(record.config.description === undefined ? {} : { description: record.config.description }),
        ...(record.config.order === undefined ? {} : { order: record.config.order }),
        ...(broken === undefined ? {} : { broken }),
      }
    }))
    return rows.sort((a, b) => (a.order ?? Infinity) - (b.order ?? Infinity) || a.id.localeCompare(b.id))
    } finally { releaseUpdateRoot() }
  }

  /** Read the selection roster.
   * @returns Current presets, each marked when it is the default.
   */
  @Remote('list')
  async remoteExportList(): Promise<AgentPresetRoster> {
    const releaseUpdateRoot=this.enterUpdateRoot()
    try {
    const defaultId = this.defaultId
    return { presets: (await this.list()).map(row => ({ ...row, isDefault: row.id === defaultId })) }
    } finally { releaseUpdateRoot() }
  }

  /** Resolve an identity without starting an Agent.
   * @param id Explicit preset or the current default.
   * @returns Current metadata, including failure when activation failed.
   * @throws RemoteError `agent-preset/no-default` when `id` is omitted and no default is configured.
   */
  async resolve(id?: string): Promise<AgentPreset> {
    const releaseUpdateRoot=this.enterUpdateRoot()
    try {
    const wanted = this.requested(id)
    const record = this.definitions.get(wanted)
    if (record === undefined) throw new RemoteError('agent-preset/not-found', `Unknown agent preset: ${wanted}`,
      { agentPreset: wanted, available: [...this.definitions.keys()] })
    const broken = await this.diagnostic(record)
    return { id: wanted, ...(broken === undefined ? {} : { broken }) }
    } finally { releaseUpdateRoot() }
  }

  /** Read one declaration's child plugin list as YAML, for viewing only.
   * @param agentPreset Preset identity.
   * @returns The declared composition beside its published metadata.
   */
  @Remote('read')
  readDocument(agentPreset: string): Promise<AgentPresetDocument> {
    const releaseUpdateRoot=this.enterUpdateRoot()
    try {
    const record = this.definitions.get(agentPreset)
    if (record === undefined) {
      return Promise.reject(new RemoteError('agent-preset/not-found', `Unknown agent preset: ${agentPreset}`,
        { agentPreset, available: [...this.definitions.keys()] }))
    }
    const { id, name, description, plugins } = record.config
    // The Loader's own dialect, so `!!js` conditions read as declared rather than as expression objects.
    const content = stringifyEntryYaml(plugins, { lineWidth: -1 })
    return Promise.resolve({
      agentPreset: id, content, ...(name === undefined ? {} : { name }), ...(description === undefined ? {} : { description }),
    })
    } finally { releaseUpdateRoot() }
  }

  private async retain(id?: string): Promise<Generation> {
    const wanted = this.requested(id)
    while (true) {
      const record = this.definitions.get(wanted)
      if (record === undefined) throw new RemoteError('agent-preset/not-found', `Unknown agent preset: ${wanted}`,
        { agentPreset: wanted, available: [...this.definitions.keys()] })
      const broken = await this.diagnostic(record)
      if (this.definitions.get(wanted) !== record) continue
      const generation = record.generation
      if (broken !== undefined || generation === undefined) {
        const reason = broken as string
        throw new RemoteError('agent-preset/invalid', reason, { agentPreset: wanted, reason })
      }
      generation.users++
      return generation
    }
  }

  private async bind(ctx: Context, generation: Generation): Promise<void> {
    const key = scopeOf(ctx)
    if (key === undefined) throw new Error('Agent preset binding requires a scoped context')
    const binding = this.bindings.get(key)
    if (binding?.generation === generation) return
    if (binding !== undefined) {
      binding.parent.rebind(generation.key)
      const old = binding.generation
      generation.users++
      binding.generation = generation
      old.users--
      await this.collect(old)
    } else this.join(ctx, key, generation)
  }

  private join(ctx: Context, key: ScopeKey, generation: Generation): void {
    const binding = { parent: bindScopeParent(key, generation.key), generation }
    generation.users++
    this.bindings.set(key, binding)
    ctx.effect(() => async () => {
      this.bindings.delete(key)
      binding.generation.users--
      await this.collect(binding.generation)
    }, 'agent-preset.binding')
  }

  /** Bind an unpublished Agent to the current preset revision.
   * @param ctx Agent context from its setup callback.
   * @param id Requested preset, or the default.
   * @returns Bound preset identity.
   */
  async mount(ctx: Context, id?: string): Promise<AgentPreset> {
    const releaseUpdateRoot=this.enterUpdateRoot()
    try {
    const generation = await this.retain(id)
    try {
      await this.bind(ctx, generation)
      return { id: generation.mount.presetId }
    } finally {
      generation.users--
      await this.collect(generation)
    }
    } finally { releaseUpdateRoot() }
  }

  /** Join a child to the exact revision retained by its parent.
   * @param ctx Child Agent context.
   * @param parent Parent Agent context.
   * @returns Inherited preset id, or undefined in a preset-free composition.
   */
  composeFrom(ctx: Context, parent: Context): string | undefined {
    const releaseUpdateRoot=this.enterUpdateRoot()
    try {
    const generation = this.generationFor(parent)
    if (generation === undefined) {
      if (parent.get('agentPresets')?.composedPreset(parent) !== undefined) {
        throw new Error('Parent preset revision is unavailable')
      }
      return undefined
    }
    // A child has no existing binding, so this path has no asynchronous cleanup.
    const key = scopeOf(ctx)
    if (key === undefined) throw new Error('Child preset binding requires a scope')
    if (this.bindings.has(key)) throw new Error('Child already joined a preset')
    this.join(ctx, key, generation)
    return generation.mount.presetId
    } finally { releaseUpdateRoot() }
  }

  /** Read the preset a live Agent uses.
   * @param ctx Agent context.
   * @returns Its preset id, if bound.
   */
  composedPreset(ctx: Context): string | undefined { return this.generationFor(ctx)?.mount.presetId }

  /** Read the preset a Session's live Agent is composed under, which its log may not record yet.
   * @param agent Target Agent.
   * @returns Its preset id, or null when no preset composes it.
   */
  @Remote('composed')
  remoteComposedPreset(agent: Agent): Promise<string | null> {
    return Promise.resolve(this.composedPreset(agent.ctx) ?? null)
  }

  /** Read the display metadata for the preset a Session records.
   * @param agent Target Agent.
   * @returns The recorded preset's display source, or null when none is recorded or its definition is unavailable.
   */
  @Remote('label')
  remoteLabel(agent: Agent): PresetDisplaySource | null {
    const id = this.presetForSession(agent.session)
    if (id === null) return null
    const config = this.definitions.get(id)?.config
    if (config === undefined) return null
    return {
      id,
      ...(config.name === undefined ? {} : { name: config.name }),
      ...(config.description === undefined ? {} : { description: config.description }),
    }
  }

  /** Read a service supplied inside an Agent's isolated preset group.
   * @param agent Agent whose composition is queried.
   * @param name Cordis service name.
   * @returns The service, or undefined.
   */
  serviceFor<K extends string & keyof Context>(agent: { ctx: Context }, name: K): Context[K] | undefined {
    const mount = this.generationFor(agent.ctx)?.mount
    return mount === undefined ? undefined : serviceForMount(this.owner, mount, name)
  }

  /** Rebind an Agent whose preset can still change; the caller owns that check.
   * @param ctx Agent context.
   * @param id Requested preset.
   * @returns The bound identity.
   */
  async recompose(ctx: Context, id: string): Promise<AgentPreset> {
    const releaseUpdateRoot=this.enterUpdateRoot()
    try {
    const preset = await this.mount(ctx, id)
    try { this.owner.emit('tools/change') }
    catch (error) { this.owner.logger.warn(`Preset tools observer: ${String(error)}`) }
    return preset
    } finally { releaseUpdateRoot() }
  }

  /** Select a preset while no turn is running and none has started under the
   * Session's recorded preset. A Session that records no preset stays
   * selectable whatever turns its log holds. A Session whose log records the
   * preset and whose Agent runs its current revision keeps its composition;
   * nothing is logged or announced.
   * @param agent Target Agent.
   * @param agentPreset Requested identity.
   * @returns Committed preset identity.
   * @throws RemoteError `agent-preset/locked` once the Session's preset is fixed.
   */
  @Remote('select')
  async select(agent: Agent, agentPreset: string): Promise<string> {
    const releaseUpdateRoot=this.enterUpdateRoot()
    try {
    const turn = (this.switches.get(agent.id) ?? Promise.resolve()).then(async () => {
      const boundary = this.owner.agents.turnBoundaryOf(agent.session)
      if (boundary.openTurnStartSeq !== null || this.selectableProjectionHandle.stateOf(agent.session) === 'started') {
        throw new RemoteError('agent-preset/locked', 'This session has already started', { sessionId: agent.id, agentPreset })
      }
      const current = this.definitions.get(agentPreset)?.generation
      if (current !== undefined && this.generationFor(agent.ctx) === current
        && this.agentPresetProjectionHandle.stateOf(agent.session) === agentPreset) return agentPreset
      const preset = await this.recompose(agent.ctx, agentPreset)
      agent.session.append('agent-preset/selected', { agentPreset: preset.id })
      return preset.id
    })
    const guard = turn.catch(() => undefined)
    this.switches.set(agent.id, guard)
    try { return await turn } finally {
      if (this.switches.get(agent.id) === guard) this.switches.delete(agent.id)
    }
    } finally { releaseUpdateRoot() }
  }

  /** Read current registrations for cold transcript presentation.
   * @param id Preset identity or the default.
   * @returns A revision lease; dispose it after the scoped read completes.
   */
  async acquireScope(id?: string): Promise<{ key: ScopeKey } & AsyncDisposable> {
    const release=this.enterUpdateRoot()
    try {
      const generation = await this.retain(id)
      let disposed = false
      return { key: generation.key, [Symbol.asyncDispose]: async () => {
        if (disposed) return
        disposed = true
        try {
          generation.users--
          await this.collect(generation)
        } finally { release() }
      } }
    } catch (error) { release(); throw error }
  }

  /** Read plugin rows without creating an Agent.
   * @returns Current declaration metadata and activation states.
   */
  async compositionInventory(): Promise<AgentPresetComposition[]> {
    const release=this.enterUpdateRoot()
    try { return await Promise.all([...this.definitions.values()].map(async (record) => {
      const { id, name, description } = record.config
      const broken = await this.diagnostic(record)
      const read = definitionComposition(record.config.plugins, () => { throw new Error('Inactive definition') })
      return { id, ...(name === undefined ? {} : { name }), ...(description === undefined ? {} : { description }),
        isDefault: id === this.defaultId,
        ...(broken === undefined ? {} : { broken }),
        rows: record.generation === undefined ? ('rows' in read ? read.rows : []) : mountedCompositionRows(record.generation.mount.tree) }
    })) } finally { release() }
  }
}
export default AgentPresetRegistry
