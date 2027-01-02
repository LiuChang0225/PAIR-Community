/**
 * Concrete agent-loop plugin: creates scoped PairTurnAgents, publishes them
 * through the agent/session registries, and owns their ordered teardown.
 *
 * @module @deepseek-ai/dsh-agent-loop
 */
import type { Volatile } from '@deepseek-ai/cosmokit'
import {realpath,stat} from 'node:fs/promises'

import { Context, FiberState, Service, symbols } from '@deepseek-ai/cordis'
import z from '@deepseek-ai/schemastery'
import type {
  Agent,
  AgentFactory,
  AgentHandle,
  AgentOptions,
  AgentSetup,
  AgentStartRequest,
  SessionStartSource,
  ModelSelectionProjectionState,
} from '@deepseek-ai/dsh-agent'
import { modelSelectionProjectionDefinition } from '@deepseek-ai/dsh-agent'
import {buildSessionHeader} from '@deepseek-ai/dsh-session'
import type { Session, SessionId } from '@deepseek-ai/dsh-session'
import type {VersionedSessionOwner,NativePublicationClaim} from '@pair/session-authority/owner'
import {releaseNativePublicationClaim} from '@pair/session-authority/owner'
import type {NativeTextWriter} from '@pair/copilot-engine-poc/src/host-native-text-turn.mjs'
import type { SessionData } from '@deepseek-ai/dsh-session-data'
import { SessionPreparation } from '@deepseek-ai/dsh-session-store'
import type {} from '@deepseek-ai/dsh-system-prompt'
import type {} from '@deepseek-ai/dsh-tools'
import type { ProjectionHandle } from '@deepseek-ai/dsh-session-projection'
import { PairTurnAgent } from './agent.ts'
import {createTextHostEngineDispatcher,type EngineBinding,type HostEngineAdmission} from './host-dispatch-text.ts'
import {createCopilotTextDriver,checkFixturePlan,assertPreviewOwner,makeProviderPreviewPlan,type PreviewLease,type CopilotTextController,type TextFixturePlan} from './copilot-text-driver.ts'
import {captureHostProductAdmission} from '@pair/copilot-engine-poc/src/host-product-admission.mjs'
import type {HostProductSelection,HostProductRouteFacts} from '@pair/copilot-engine-poc/src/engine.mjs'
import { createPiOnlyEngineRegistry, type EngineDriver, type EngineSelection } from './engine-registry.ts'
import { inboxProjectionDefinition, type InboxProjectionState } from './inbox.ts'
import { DEFAULT_MAX_PARALLEL_TOOL_CALLS } from './constants.ts'
import type {} from './runtime-context.ts'

// The Factory owns a single internal driver roster. Nothing in the host's
// public AgentRegistry or plugin contract registers a second Factory.
const engines = createPiOnlyEngineRegistry(input => new PairTurnAgent(
  input.loopCtx, input.id, input.agentOptions, input.session,
  input.projections, input.lastTurn, input.signal,
))

/** Fiber states that cannot own or serve a new lifecycle. */
const INACTIVE_STATES: ReadonlySet<FiberState> = new Set([
  FiberState.UNLOADING,
  FiberState.DISPOSED,
  FiberState.FAILED,
])

/** Re-throw one collected failure as itself, or several as one `AggregateError`. */
function throwCollectedFailures(failures: readonly unknown[], message: string): void {
  if (failures.length === 1) throw failures[0]
  if (failures.length > 1) throw new AggregateError(failures, message)
}

/** Factory-level ownership: live agent teardowns plus in-flight public create/resume work. */
type CoreUpdateDriver=Agent&Pick<EngineDriver,'fenceForUpdate'>
type LifecycleWitness = Readonly<{ id: SessionId; agent: CoreUpdateDriver; owner: Context['fiber']; effect: () => Promise<void> | void }>
class FactoryOwnership {
  private accepting = true
  private updateFenced = false
  private updateClosing = 0
  private updateEpoch = 0
  private readonly updateDrivers = new Map<CoreUpdateDriver, { match: (candidate:unknown)=>boolean; close: (begin:()=>void) => Promise<void>; disposer:()=>Promise<void>; lifecycle?:()=>LifecycleWitness }>()
  private readonly teardown = new AbortController()
  private readonly liveAgents = new Set<() => Promise<void>>()
  private pendingWrappers = new Set<Promise<void>>()

  constructor(private readonly fiber: Context['fiber']) {}

  /** Aborts (reason: `agent loop is not active` error) when factory teardown begins. */
  get signal(): AbortSignal {
    return this.teardown.signal
  }

  isActive(): boolean {
    return this.accepting && !INACTIVE_STATES.has(this.fiber.state)
  }

  assertUpdateRoot(): void { if (this.updateFenced) throw new Error('PAIR_CORE_UPDATE_FENCED') }
  beginTeardown(): boolean {
    this.updateClosing++
    this.updateEpoch++
    return this.updateFenced
  }
  endTeardown(): void { this.updateClosing-- }
  addUpdateDriver(driver: CoreUpdateDriver, match: (candidate:unknown)=>boolean, close: (begin:()=>void) => Promise<void>, disposer:()=>Promise<void>, lifecycle?:()=>LifecycleWitness): void { this.updateDrivers.set(driver,{match,close,disposer,lifecycle}) }
  removeUpdateDriver(driver: CoreUpdateDriver): void { this.updateDrivers.delete(driver) }
  fenceForUpdate() {
    if (this.updateFenced || !this.isActive()) throw new Error('PAIR_CORE_UPDATE_FENCED')
    this.updateFenced = true
    const drivers = [...this.updateDrivers.keys()].sort((a,b)=>a.id<b.id?-1:a.id>b.id?1:0)
    const records = drivers.map(driver=>this.updateDrivers.get(driver)!)
    const epoch = this.updateEpoch
    const permits: ReturnType<EngineDriver['fenceForUpdate']>[] = []
    try {
      for (const driver of drivers) permits.push(driver.fenceForUpdate())
    } catch (error) {
      for (const permit of permits.reverse()) permit.reopen()
      this.updateFenced = false
      throw error
    }
    const ids=drivers.map(driver=>driver.id)
    const retired:SessionId[]=[]
    let attempted:SessionId|undefined
    const remainingExact=()=>{
      const count=retired.length,liveRecords=records.slice(count)
      return this.updateFenced && this.isActive() && this.updateEpoch===epoch+count && this.updateClosing===0 && this.pendingWrappers.size===0
        && this.updateDrivers.size===liveRecords.length && this.liveAgents.size===liveRecords.length
        && drivers.slice(count).every((driver,i)=>this.updateDrivers.get(driver)===liveRecords[i] && this.liveAgents.has(liveRecords[i]!.disposer) && permits[count+i]!.valid())
        && drivers.slice(0,count).every((driver,i)=>!this.updateDrivers.has(driver)&&!this.liveAgents.has(records[i]!.disposer))
    }
    const busy = new Set(ids).size!==ids.length || !remainingExact() || permits.some(p=>p.busy)
    const confirmRemaining=(prefix:readonly SessionId[])=>!busy && attempted===undefined && prefix.length===retired.length && prefix.every((id,i)=>id===retired[i]) && remainingExact()
    const valid=()=>retired.length===0 && confirmRemaining([])
    let namedUsed=false
    const confirmEmpty = () => drivers.length===0 && !namedUsed && valid()
    const closeNextNamed=async(id:SessionId,begin:()=>void)=>{
      const index=retired.length
      if (busy || attempted!==undefined || ids[index]!==id || !remainingExact()) throw new Error('PAIR_CORE_UPDATE_CLOSE_UNQUALIFIED')
      await records[index]!.close(()=>{begin();namedUsed=true;attempted=id})
      retired.push(id)
      if (!remainingExact()) throw new Error('PAIR_CORE_UPDATE_CLOSE_UNCONFIRMED')
      attempted=undefined
    }
    return { busy, ids, agents: drivers, valid, confirmEmpty, confirmRemaining, lifecycleWitnesses: (): readonly LifecycleWitness[] => {
      if (!valid()) throw Error('PAIR_CORE_UPDATE_LIFECYCLE_UNQUALIFIED')
      return Object.freeze(records.map((record,index)=>{
        const witness=record.lifecycle?.()
        if (!witness || witness.agent!==drivers[index] || witness.id!==ids[index] || witness.owner.uid===null || ![...witness.owner._disposables].includes(witness.effect)) throw Error('PAIR_CORE_UPDATE_LIFECYCLE_UNQUALIFIED')
        return witness
      }))
    }, matchesWriter: (id: SessionId, candidate: unknown) => {
      const i=ids.indexOf(id)
      return !busy && attempted===undefined && remainingExact() && i>=retired.length && records[i]?.match(candidate)===true
    }, closeNextNamed, closeNamed: async (begin:()=>void) => {
      if (records.length!==1 || namedUsed) throw new Error('PAIR_CORE_UPDATE_CLOSE_UNQUALIFIED')
      await closeNextNamed(ids[0]!,begin)
    }, reopen: () => {
      if (!this.updateFenced || namedUsed) throw new Error('PAIR_CORE_UPDATE_FENCED')
      for (const permit of [...permits].reverse()) permit.reopen()
      this.updateFenced = false
    } }
  }

  /** Track one live agent's shared teardown until it has run. */
  track(dispose: () => Promise<void>): () => void {
    this.liveAgents.add(dispose)
    return () => { this.liveAgents.delete(dispose) }
  }

  /** Join one public create/resume continuation; factory dispose awaits its settlement. */
  trackWrapper(job: Promise<unknown>): void {
    const settled = job.then(() => undefined, () => undefined)
    this.pendingWrappers.add(settled)
    const forget = () => { this.pendingWrappers.delete(settled) }
    void settled.then(forget, forget)
  }

  async dispose(): Promise<void> {
    this.accepting = false
    this.teardown.abort(new Error('agent loop is not active'))
    const settlements = await Promise.allSettled([
      ...[...this.liveAgents].map(dispose => dispose()),
      ...this.pendingWrappers,
    ])
    const failures: unknown[] = []
    for (const result of settlements) {
      if (result.status === 'rejected') failures.push(result.reason)
    }
    throwCollectedFailures(failures, 'agent loop disposal failed')
  }
}

/** Preserve the caller's Error or retain a non-Error cancellation reason as its cause. */
function creationAborted(id: SessionId, reason: unknown): Error {
  if (reason instanceof Error) return reason
  const message = `agent "${id}" creation aborted`
  return /* plain-error: callers expect an Error for cancellation. */ new Error(message, { cause: reason })
}

/** Await `operation`, or throw the signal's reason as soon as it aborts. */
async function raceAbort<T>(operation: PromiseLike<T> | T, signal: AbortSignal, id: SessionId): Promise<T> {
  if (signal.aborted) throw creationAborted(id, signal.reason)
  const aborted = Promise.withResolvers<never>()
  const listener = (): void => { aborted.reject(creationAborted(id, signal.reason)) }
  signal.addEventListener('abort', listener, { once: true })
  try {
    return await Promise.race([Promise.resolve(operation), aborted.promise])
  } finally {
    signal.removeEventListener('abort', listener)
  }
}

/** Report a failed writer release without replacing the startup error. */
async function closeWriter(ctx: Context, data: SessionData): Promise<void> {
  try {
    await data.close()
  } catch (error: unknown) {
    ctx.logger.warn(`Failed to close Session "${data.header.id}" after Agent startup failed: ${String(error)}`)
  }
}

/** Reject an output-token cap that cannot be represented exactly on the request wire. */
function assertAgentOptions(options: AgentOptions): void {
  if (options.maxTokens !== undefined
    && (!Number.isSafeInteger(options.maxTokens) || options.maxTokens <= 0)) {
    throw new TypeError('agent maxTokens must be a positive safe integer')
  }
}

/** Acquired Session resources and composition inputs for one Agent initialization. */
interface AgentInitializationOptions {
  readonly engine: EngineSelection
  readonly session: Session
  readonly agentOptions: AgentOptions
  readonly source: SessionStartSource
  readonly data: SessionData
  readonly setup?: AgentSetup | undefined
  readonly signal?: AbortSignal | undefined
}

declare module '@deepseek-ai/cordis' {
  interface Context {
    agentLoop: PairAgentFactory
  }
}

export { DEFAULT_MAX_PARALLEL_TOOL_CALLS }

/** Agent-loop plugin configuration. */
export interface Config {
  /**
   * Maximum parallel-safe calls in flight per agent step. `1` is serial;
   * omission defaults to {@link DEFAULT_MAX_PARALLEL_TOOL_CALLS}.
   */
  maxParallelToolCalls: Volatile<number>
  /**
   * Removed declarative Agent startup list; any configured value fails validation.
   * @deprecated Create and resume Agents through `ctx.agents`.
   */
  agents?: never
}

/** Concrete agent driver service that registers its creation factory on `ctx.agents`. */
export class PairAgentFactory extends Service {
  static inject = ['agents', 'sessions', 'llm', 'tools', 'systemPrompt', 'sessionProjections', 'sessionData']

  /** Runtime schema for the loop's parallel-call budget. */
  static Config: z<{ maxParallelToolCalls?: number; agents?: never }, Config> = z.object({
    maxParallelToolCalls: z.number().step(1).min(1).default(DEFAULT_MAX_PARALLEL_TOOL_CALLS).volatile(),
    agents: z.never().description('Removed. Create and resume Agents through ctx.agents.'),
  })

  /** Validated configuration owned by the agent-loop service. */
  readonly config: Config
  private readonly ownership: FactoryOwnership
  /** Plain holder prevents Cordis from re-tracing the factory's dependency context through a caller shadow. */
  private readonly runtime: { ctx: Context }
  private readonly dispatcher:ReturnType<typeof createTextHostEngineDispatcher>
  private readonly factory: AgentFactory = {
    start: (ownerCtx, request) => {
      this.ownership.assertUpdateRoot()
      const published = this.dispatcher.factory.start(ownerCtx, request)
      this.ownership.trackWrapper(published)
      return published
    },
  }
  private modelProjectionHandle!: ProjectionHandle<ModelSelectionProjectionState>
  private inboxProjectionHandle!: ProjectionHandle<InboxProjectionState>

  constructor(ctx: Context, config: Config) {
    super(ctx, 'agentLoop')
    this.config = { maxParallelToolCalls: config.maxParallelToolCalls }
    this.ownership = new FactoryOwnership(ctx.fiber)
    this.runtime = { ctx }
    this.dispatcher=createTextHostEngineDispatcher({
      getPersistence:()=>this.runtime.ctx.get('sessionPersistence'),
      startLegacy:(ownerCtx,request)=>this.startAgent(ownerCtx,request),
      startText:(ownerCtx,request,admission,plan)=>this.startTextAgent(ownerCtx,request,admission,plan),
      lifetimeSignal:this.ownership.signal,
    })
  }

  /** The existing registered Factory, not the Provider, owns optional kernel/physical admission. */
  private assertHostProductOwner(){
    const current=this.runtime.ctx.get('agentLoop')
    if(!this.ownership.isActive()||!current||(Reflect.get(current,symbols.original)??current)!==(Reflect.get(this,symbols.original)??this))
      throw Error('PAIR_SDK_LOCAL_PRODUCT_OWNER_WITHDRAWN')
    this.ownership.signal.throwIfAborted()
  }
  qualifyHostProductCatalogue(signal?:AbortSignal){
    return captureHostProductAdmission(this.runtime.ctx,()=>this.assertHostProductOwner(),this.ownership.signal,undefined,undefined,signal)
  }
  qualifyHostProductRoute(request:HostProductSelection,route:HostProductRouteFacts,signal?:AbortSignal){
    return captureHostProductAdmission(this.runtime.ctx,()=>this.assertHostProductOwner(),this.ownership.signal,request,route,signal)
  }

  /** Private host qualification; no config/RPC/default engine selection. */
  qualifyProviderPreviewStart<T>(ownerCtx:Context,kind:'create'|'resume',id:SessionId,binding:EngineBinding,lease:PreviewLease,paths:{baseDirectory:string;workspace:string},invoke:()=>Promise<T>):Promise<T>{
    if(binding.engineContractVersion===1)throw Error('PAIR_SDK_PREVIEW_BINDING_INVALID')
    try{return this.qualifyTextStart(ownerCtx,kind,id,binding,makeProviderPreviewPlan(ownerCtx,id,binding,lease,paths),invoke)}
    catch(error){lease.close();throw error}
  }
  qualifyTextStart<T>(ownerCtx:Context,kind:'create'|'resume',id:SessionId,binding:EngineBinding,plan:TextFixturePlan,invoke:()=>Promise<T>):Promise<T>{
    return this.dispatcher.qualifyTextStart(ownerCtx,kind,id,binding,plan,invoke)
  }

  fenceForUpdate() { return this.ownership.fenceForUpdate() }

  protected async [Service.init](): Promise<void> {
    const ctx = this.runtime.ctx
    const ownership = this.ownership
    // Agent projections remain readable until teardown finishes.
    ctx.effect(() => () => ownership.dispose(), 'agentLoop.transactions()')
    this.modelProjectionHandle = await ctx.sessionProjections.register(modelSelectionProjectionDefinition)
    this.inboxProjectionHandle = await ctx.sessionProjections.register(inboxProjectionDefinition)
    ctx.effect(() => ctx.agents.setFactory(this.factory), 'PAIRAgentFactory.setFactory()')
    ctx.systemPrompt.variable('provider', context => context.modelSelection?.provider ?? context.agent?.options.provider)
    ctx.systemPrompt.variable('model', context => context.modelSelection?.model ?? context.agent?.options.model)
  }

  /**
   * Own initialization and teardown from an acquired Session to a published Agent.
   * Registers factory teardown and caller cancellation before constructing the scope.
   * Failed initialization drains cleanup while retaining stored events and inbox input.
   * @param ownerCtx - caller context that owns the Agent lifecycle.
   * @param options - acquired Session and its data, loop options, start source, setup, and cancellation.
   * @returns the initialized Agent and its shared disposer.
   */
  private async initializeAgent(
    ownerCtx: Context,
    options: AgentInitializationOptions,
  ): Promise<AgentHandle> {
    const { engine, session, agentOptions, source, data, setup, signal: callerSignal } = options
    const id = session.id
    const loopCtx = this.runtime.ctx

    // The caller's signal governs creation. Owner disposal and factory
    // shutdown can end the Agent's lifetime both during and after creation.
    const abort = new AbortController()
    const onCallerAbort = (): void => {
      abort.abort(creationAborted(id, callerSignal?.reason))
    }
    const onFactoryTeardown = (): void => { abort.abort(this.ownership.signal.reason) }
    callerSignal?.addEventListener('abort', onCallerAbort, { once: true })
    this.ownership.signal.addEventListener('abort', onFactoryTeardown, { once: true })

    let machine: EngineDriver | undefined
    let detachSession: (() => void) | undefined
    let detachAgent: (() => void) | undefined
    let disposing: Promise<void> | undefined
    let publication: ReturnType<typeof Promise.withResolvers<void>> | undefined
    let ready = false
    const machineReady = Promise.withResolvers<void>()
    // Reverse teardown, memoized so every racing owner awaits one quiescence:
    // stop the machine, unwind the scope, drain and close the session's write
    // path, leave the registries, release bookkeeping.
    const teardown = (): Promise<void> => (disposing ??= (async () => {
      const retainedForWithdrawal = this.ownership.beginTeardown()
      abort.abort(new Error(this.ownership.isActive()
        ? `agent "${id}" lifecycle disposed`
        : 'agent loop is not active'))
      callerSignal?.removeEventListener('abort', onCallerAbort)
      this.ownership.signal.removeEventListener('abort', onFactoryTeardown)
      // Teardown failures are collected, never swallowed: registry, scope,
      // and ownership cleanup always run to quiescence, then the memoized
      // disposal rejects with what failed so every racing owner observes it.
      const failures: unknown[] = []
      try {
        // Creation listeners retain the session and scope through their awaits.
        if (publication !== undefined) await publication.promise
        // Disposal IS a disposed-cause cancel followed by quiescence. New work
        // sent after this point is the sender's bug — the registries are about
        // to drop the agent, so nothing should still hold it.
        /* v8 ignore next -- Cordis effect teardown waits for synchronous setup before observing the machine slot. */
        if (machine === undefined) await machineReady.promise
        /* v8 ignore next -- setup failure untracks this disposer before resolving without a machine. */
        if (machine !== undefined) {
          try {
            // Only an idle sealed owner can reach external withdrawal after the synchronous fence.
            // Its lifetime is already aborted; do not clear retained queued input.
            if (!retainedForWithdrawal) machine.cancel({ kind: 'disposed' }, { keepInbox: !ready })
          } catch (error: unknown) {
            failures.push(error)
          }
          // A failed queue write must not release resources underneath work.
          await machine.whenIdle()
        }
      } catch (error: unknown) {
        failures.push(error)
      }
      try {
        await machine?.scope.dispose()
      } catch (error: unknown) {
        failures.push(error)
      }
      // Close drains events already routed into the handle. The backend's
      // live-event listeners must stay mounted through driver shutdown to
      // receive all closing events. A failed final drain is retained here
      // rather than logged away.
      try {
        await data.close()
      } catch (error: unknown) {
        failures.push(error)
      }
      try {
        detachAgent?.()
        detachSession?.()
      } finally {
        untrack()
        this.ownership.endTeardown()
      }
      throwCollectedFailures(failures, `agent "${id}" disposal failed`)
    })())
    let unfollowScope: (() => Promise<void> | void) | undefined
    let unfollowOwner: () => Promise<void> | void
    const dispose = async (): Promise<void> => {
      try {
        await teardown()
      } finally {
        await Promise.all([unfollowOwner(), unfollowScope?.()])
      }
    }
    const ownership = this.ownership
    const dataService=loopCtx.sessionData as typeof loopCtx.sessionData & {matchesNamedUpdateWriter?:(data:object,candidate:unknown)=>boolean}
    const originalService=Reflect.get(dataService,symbols.original)??dataService
    const match=(candidate:unknown)=>{
      const current=loopCtx.sessionData
      return (Reflect.get(current,symbols.original)??current)===originalService && dataService.matchesNamedUpdateWriter?.(data,candidate)===true
    }
    const forget = ownership.track(dispose)
    const untrack = () => { if (machine !== undefined) this.ownership.removeUpdateDriver(machine); forget() }
    try {
      assertAgentOptions(agentOptions)
      ownerCtx.fiber.assertActive()
      if (!this.ownership.isActive()) throw new Error('agent loop is not active')
      if (callerSignal?.aborted) throw creationAborted(id, callerSignal.reason)
      const lastTurn = loopCtx.agents.turnBoundaryOf(session).lastTurn
      const projections = {
        modelSelection: this.modelProjectionHandle.readerFor(session),
        inbox: this.inboxProjectionHandle.readerFor(session),
      }
      const lifecycleOwner=(Reflect.get(ownerCtx.fiber,symbols.original)??ownerCtx.fiber) as Context['fiber']
      unfollowOwner = ownerCtx.effect(function* () {
        const created = machine = engine.create({
          loopCtx, id, agentOptions, session, projections,
          lastTurn, signal: abort.signal,
        })
        ownership.addUpdateDriver(created, match, async begin => {
          if (disposing !== undefined) throw new Error('PAIR_CORE_UPDATE_CLOSE_UNQUALIFIED')
          begin() // Last coordinator deadline/lifetime check immediately before native teardown.
          await dispose()
        },dispose,()=>Object.freeze({id,agent:created,owner:lifecycleOwner,effect:unfollowOwner}))
        machineReady.resolve()
        // Adopt the scope on its original fiber so it cannot unload before teardown.
        // A loop already unloading during minting owns the provisional scope itself.
        if (!INACTIVE_STATES.has(loopCtx.fiber.state)) {
          unfollowScope = loopCtx.effect(function* () {
            yield created.scope.rawDispose
            yield () => teardown()
          }, `agentLoop.scope(${id})`)
        }
        yield async () => {
          abort.abort(new Error(`agent "${id}" setup aborted: owner disposed during setup`))
          try {
            await teardown()
          } finally {
            await unfollowScope?.()
          }
        }
      }, `agentLoop.lifecycle(${id})`)
    } catch (error: unknown) {
      machineReady.resolve()
      untrack()
      callerSignal?.removeEventListener('abort', onCallerAbort)
      this.ownership.signal.removeEventListener('abort', onFactoryTeardown)
      await closeWriter(loopCtx, data)
      throw error
    }

    const assertLive = (): void => {
      if (!abort.signal.aborted) return
      // Every fused abort source carries an Error reason: onCallerAbort and
      // raceAbort wrap non-Error caller reasons, and the factory/lifecycle
      // owners abort with constructed Errors.
      /* v8 ignore next -- unreachable String() arm, see above */
      throw abort.signal.reason instanceof Error ? abort.signal.reason : new Error(String(abort.signal.reason))
    }
    try {
      /* v8 ignore next -- a synchronous effect exhausts the generator before returning */
      if (machine === undefined) throw new Error(`agent "${id}" lifecycle did not construct its driver`)
      const agent = machine
      assertLive()

      return await agent.runMaintenance(async () => {
        publication = Promise.withResolvers<void>()
        try {
          assertLive()
          await data.flush()
          assertLive()
          detachSession = agent.ctx.sessions.enter(session)
          agent.ctx.sessions.announce(session)
          assertLive()
          // Writes are open after announce; a fresh Session holds no interrupted claim.
          agent.inbox.restoreInterrupted()
          assertLive()
          const setupCommit = await raceAbort(setup?.(agent.ctx, agent), abort.signal, id)
          assertLive()
          setupCommit?.commit()
          assertLive()
          // The mounted backend routes announced live events into the active
          // write handle by session id; the loop only owns the handle itself.
          detachAgent = loopCtx.agents.enter(agent)
          await loopCtx.agents.announce(agent, source, abort.signal)
          assertLive()
          ready = true
          callerSignal?.removeEventListener('abort', onCallerAbort)
          return { agent, dispose: async () => { this.ownership.assertUpdateRoot(); await dispose() } }
        } catch (error: unknown) {
          // Failed initialization must not release queued input into a new turn.
          agent.cancel({ kind: 'disposed' }, { keepInbox: true })
          throw error
        } finally {
          publication.resolve()
          publication = undefined
        }
      })
    } catch (error: unknown) {
      await dispose().catch((_disposeError: unknown) => {
        // Initialization failure remains primary after cleanup reaches quiescence.
      })
      throw error
    }
  }

  /** Real bounded SDK lifecycle under the same native factory/registries. */
  private async startTextAgent(ownerCtx:Context,request:Exclude<AgentStartRequest,{kind:'data'}>,
    admission:Exclude<HostEngineAdmission,{kind:'legacy-v4-pi-only'}>,plan:TextFixturePlan):Promise<AgentHandle>{
    const {ctx}=this.runtime,id=admission.sessionId,binding=admission.binding
    type Preparation={readonly session:Session;readonly writer:NativeTextWriter;matchesUpdateWriter(candidate:unknown):boolean;attachLifecycleDrain(callback:()=>Promise<void>):void;close():Promise<void>}
    const original=(value:object):object=>Reflect.get(value,symbols.original)??value
    const owner=ctx.get('sessionPersistence') as VersionedSessionOwner|undefined
    const store=ctx.get('sessions') as (Context['sessions']&{prepareBound(claim:NativePublicationClaim):Promise<Preparation>})|undefined
    const data=ctx.get('sessionData')
    if(!owner||!store||!data||original(owner)!==admission.ownerService||
      typeof owner.createNativePublication!=='function'||typeof owner.openNativePublication!=='function'||
      typeof store.prepareBound!=='function')throw Error('PAIR_COPILOT_NATIVE_OWNER_REQUIRED')
    checkFixturePlan(plan,id,binding);assertPreviewOwner(ownerCtx,plan,request.signal)
    const preset=binding.engineContractVersion>=6?(request.kind==='create'?request.meta?.agentPreset:admission.kind==='persisted-owner'?admission.observation.header.agentPreset:undefined):undefined
    if(binding.engineContractVersion>=6&&(!preset||!request.setup))throw Error('PAIR_NATIVE_SYSTEM_PRESET_REQUIRED')
    const cwd=request.kind==='create'?request.meta?.cwd:admission.kind==='persisted-owner'?admission.observation.header.cwd:undefined
    if(request.kind==='create'&&request.meta&&Object.keys(request.meta).some(key=>key!=='cwd'&&(binding.engineContractVersion<6||key!=='agentPreset')))
      throw Error('PAIR_COPILOT_FIXTURE_META_UNSUPPORTED')
    if(cwd!==undefined&&(cwd!==plan.workspace||await realpath(cwd)!==cwd||!(await stat(cwd)).isDirectory()))
      throw Error('PAIR_COPILOT_FIXTURE_META_UNSUPPORTED')
    const options=request.agentOptions
    if(options&&Object.keys(options).some(k=>k!=='provider'&&k!=='model')||
      options?.provider!==undefined&&options.provider!==plan.route.provider||
      options?.model!==undefined&&options.model!==plan.route.model.id)throw Error('PAIR_COPILOT_MODEL_OVERRIDE_UNSUPPORTED')
    const abort=new AbortController()
    const onCaller=()=>abort.abort(creationAborted(id,request.signal?.reason))
    const onFactory=()=>abort.abort(this.ownership.signal.reason)
    const onPreview=()=>abort.abort(plan.previewLease?.signal.reason)
    plan.previewLease?.signal.addEventListener('abort',onPreview,{once:true})
    if(plan.previewLease?.signal.aborted)onPreview()
    request.signal?.addEventListener('abort',onCaller,{once:true})
    this.ownership.signal.addEventListener('abort',onFactory,{once:true})
    if(request.signal?.aborted)onCaller()
    if(this.ownership.signal.aborted)onFactory()
    let prepared:Preparation|undefined,driver:CopilotTextController|undefined,claim:NativePublicationClaim|undefined
    let detachSession:(()=>void)|undefined,detachAgent:(()=>void)|undefined
    let unfollowOwner:(()=>Promise<void>|void)|undefined,unfollowSession:(()=>unknown)|undefined
    let disposing:Promise<void>|undefined,draining:Promise<void>|undefined,ready=false
    let permissionBinding:{service:object;verify:(session:Session)=>void}|undefined
    const startup=Promise.withResolvers<void>()
    const assertOwner=()=>{
      abort.signal.throwIfAborted();ownerCtx.fiber.assertActive();assertPreviewOwner(ctx,plan,abort.signal);assertPreviewOwner(ownerCtx,plan,abort.signal)
      if(!this.ownership.isActive())throw Error('PAIR_COPILOT_FACTORY_INACTIVE')
      for(const [name,value] of [['sessions',store],['sessionData',data],['sessionPersistence',owner]] as const){
        const current=ctx.get(name),caller=ownerCtx.get(name)
        if(!current||!caller||original(current)!==original(value)||original(caller)!==original(value))
          throw Error('PAIR_COPILOT_NATIVE_OWNER_CHANGED')
      }
      if(prepared&&detachSession&&ctx.sessions.get(id)!==prepared.session)throw Error('PAIR_COPILOT_SESSION_WITHDRAWN')
      if(permissionBinding){
        const current=ctx.get('permissionPresets'),caller=ownerCtx.get('permissionPresets')
        if(!current||!caller||original(current)!==permissionBinding.service||original(caller)!==permissionBinding.service)
          throw Error('PAIR_PERMISSION_BOOTSTRAP_SERVICE_CHANGED')
        if(prepared)permissionBinding.verify(prepared.session)
      }
    }
    // The same actual driver/Agent decommission is shared by Factory and
    // externally initiated native owner close. It never closes the writer,
    // so the enclosing owner can await it without a reentrant close cycle.
    const drainDriver=():Promise<void>=>draining??=Promise.resolve().then(async()=>{
      abort.abort(Error('PAIR_COPILOT_AGENT_DISPOSED'));ready=false
      request.signal?.removeEventListener('abort',onCaller)
      this.ownership.signal.removeEventListener('abort',onFactory)
      const failures:unknown[]=[]
      await startup.promise
      try{await driver?.stop()}catch(error){failures.push(error)}
      plan.previewLease?.signal.removeEventListener('abort',onPreview);plan.previewLease?.close()
      try{detachAgent?.()}catch(error){failures.push(error)}
      throwCollectedFailures(failures,'PAIR_COPILOT_DRIVER_DRAIN_FAILED')
    })
    const teardown=():Promise<void>=>{
      if(disposing)return disposing
      this.ownership.beginTeardown()
      return disposing=Promise.resolve().then(async()=>{
      const failures:unknown[]=[]
      try{await drainDriver()}catch(error){failures.push(error)}
      try{
        if(prepared)await prepared.close()
        else if(claim)await releaseNativePublicationClaim(claim,owner)
      }catch(error){failures.push(error)}
      try{detachSession?.()}catch(error){failures.push(error)}
      try{await unfollowSession?.()}catch(error){failures.push(error)}
      untrack()
      this.ownership.endTeardown()
      throwCollectedFailures(failures,'PAIR_COPILOT_LIFECYCLE_CLOSE_FAILED')
    })}
    const dispose=async()=>{try{await teardown()}finally{await unfollowOwner?.()}}
    const forget=this.ownership.track(dispose)
    const untrack=()=>{if(driver)this.ownership.removeUpdateDriver(driver.agent);forget()}
    try{
      assertOwner()
      unfollowOwner=ownerCtx.effect(()=>()=>teardown(),'agentLoop.boundTextOwner()')
      assertOwner()
      if(Boolean(plan.previewLease)!==(binding.engineContractVersion===8?owner.providerNativeSystemToolErrorsEnabled===true:binding.engineContractVersion===7?owner.providerNativeSystemToolsEnabled===true:binding.engineContractVersion===4?owner.providerGeneralToolsEnabled===true:binding.engineContractVersion===6?owner.providerNativeSystemEnabled===true:binding.engineContractVersion===5?owner.providerNativeContextEnabled===true:binding.engineContractVersion===3?owner.providerGeneralTextEnabled===true:owner.providerTextPreviewEnabled===true))throw Error('PAIR_SDK_PREVIEW_OWNER_REQUIRED')
      if(plan.previewLease){await plan.previewLease.assertUsable(abort.signal);assertOwner()}
      if(Boolean(plan.nativeToolPolicy)!==(owner.providerGeneralToolsEnabled===true||owner.providerNativeSystemToolsEnabled===true||owner.providerNativeSystemToolErrorsEnabled===true))throw Error('PAIR_SDK_NATIVE_TOOL_POLICY_REQUIRED')
      if(Boolean(plan.toolFixture)!==(owner.nativeToolFixtureEnabled===true))throw Error('PAIR_NATIVE_TOOL_FIXTURE_OWNER_MISMATCH')
      if(Boolean(plan.toolFixture?.requiresApproval)!==(owner.nativeApprovalFixtureEnabled===true))throw Error('PAIR_NATIVE_APPROVAL_FIXTURE_OWNER_MISMATCH')
      if(request.kind==='create'){
        claim=await owner.createNativePublication(buildSessionHeader(id,{...cwd===undefined?{}:{cwd},...preset===undefined?{}:{agentPreset:preset}}),binding,{signal:abort.signal,...plan.previewLease?{previewLease:plan.previewLease}:{}})
      }else{
        if(admission.kind!=='persisted-owner'||![1,2].includes(admission.observation.hostReceiptSchema??0))
          throw Error('PAIR_COPILOT_TYPED_RECEIPT_OWNER_REQUIRED')
        claim=await owner.openNativePublication(admission.observation,{kind:'v5',id,binding},{signal:abort.signal,...plan.previewLease?{previewLease:plan.previewLease}:{}})
      }
      assertOwner()
      const control=owner.permissionBootstrapRequired===true
      if(control&&request.kind==='create'){await owner.initializeNativePermission(claim,{signal:abort.signal});assertOwner()}
      if(control&&request.kind==='resume'&&admission.kind==='persisted-owner'&&admission.observation.hostReceiptSchema!==2)
        throw Error('PAIR_PERMISSION_BOOTSTRAP_REQUIRED')
      if(control){
        const permission=ctx.get('permissionPresets') as unknown as {verifyBoundInitialPermission(session:Session):void}|undefined
        const callerPermission=ownerCtx.get('permissionPresets')
        if(!permission||!callerPermission||original(permission)!==original(callerPermission)||
          typeof permission.verifyBoundInitialPermission!=='function')throw Error('PAIR_PERMISSION_BOOTSTRAP_SERVICE_REQUIRED')
        permissionBinding={service:original(permission),verify:session=>permission.verifyBoundInitialPermission(session)}
        assertOwner()
      }
      const transfer=claim
      // prepareBound owns release after consuming the exact claim. If it
      // refuses before consuming, the caller can still release it below.
      try{prepared=await store.prepareBound(transfer);claim=undefined}
      catch(error){
        try{await releaseNativePublicationClaim(transfer,owner)}catch(closeError){
          if(!(closeError instanceof Error&&'code' in closeError&&closeError.code==='PAIR_NATIVE_PUBLICATION_CLAIM_INVALID'))
            throw new AggregateError([error,closeError],'PAIR_COPILOT_PREPARE_AND_RELEASE_FAILED')
        }finally{claim=undefined}
        throw error
      }
      assertOwner()
      driver=createCopilotTextDriver(ctx,id,prepared.session,prepared.writer,binding,plan,abort.signal,assertOwner,()=>ready)
      prepared.attachLifecycleDrain(drainDriver)
      const exactPreparation=prepared
      this.ownership.addUpdateDriver(driver.agent,candidate=>prepared===exactPreparation&&
        original(ctx.get('sessions')!)===original(store)&&exactPreparation.matchesUpdateWriter(candidate),async begin=>{
        if(disposing!==undefined)throw Error('PAIR_CORE_UPDATE_CLOSE_UNQUALIFIED')
        begin()
        await dispose()
      },dispose)
      const exact=prepared.session
      unfollowSession=ctx.on('session/disposed',session=>{
        if(session!==exact)return
        abort.abort(Error('PAIR_COPILOT_SESSION_WITHDRAWN'));ready=false
        // Durable uncertainty may force native Session quarantine before the
        // driver drains. Remove the exact Agent entry immediately; no stale
        // published command authority may survive the withdrawn Session.
        detachAgent?.()
        // Native termination callback cannot await a reentrant close.
        void dispose().catch(error=>ctx.logger.warn(String(error)))
      })
      if(plan.previewLease){await plan.previewLease.assertUsable(abort.signal);assertOwner()}
      detachSession=store.enter(exact);store.announce(exact)
      assertOwner()
      if(binding.engineContractVersion<6)await driver.open(request.kind==='resume')
      assertOwner()
      const setupCommit=await raceAbort(request.setup?.(driver.agent.ctx,driver.agent),abort.signal,id)
      assertOwner();setupCommit?.commit();assertOwner()
      detachAgent=ctx.agents.enter(driver.agent)
      await ctx.agents.announce(driver.agent,request.kind==='resume'?'resume':'startup',abort.signal)
      assertOwner();if(binding.engineContractVersion>=6){if(ctx.get('agentPresets')?.composedPreset(driver.agent.ctx)!==preset)throw Error('PAIR_NATIVE_SYSTEM_PRESET_CHANGED');await driver.open(request.kind==='resume')}
      assertOwner();ready=true
      request.signal?.removeEventListener('abort',onCaller)
      startup.resolve()
      return {agent:driver.agent,dispose}
    }catch(error){
      startup.resolve()
      try{await dispose()}catch(closeError){throw new AggregateError([error,closeError],'PAIR_COPILOT_START_AND_CLOSE_FAILED')}
      throw error
    }
  }

  /** Forward caller, owner and factory cancellation until the data service hands over a writer. */
  private async acquireSessionData(
    ownerCtx: Context,
    request: Exclude<AgentStartRequest, { kind: 'data' }>,
  ): Promise<SessionData> {
    const { ctx } = this.runtime
    const { sessionId, signal } = request
    if (request.kind === 'resume' && ctx.get('sessionPersistence') === undefined) {
      throw new Error('cannot resume: session persistence is not configured (load a dsh-session-persistence backend)')
    }
    const ownerAbort = new AbortController()
    const fused = AbortSignal.any([
      ...signal === undefined ? [] : [signal],
      ownerAbort.signal,
      this.ownership.signal,
    ])
    let acquiring = true
    const unfollowOwner = ownerCtx.effect(() => () => {
      if (acquiring) {
        ownerAbort.abort(/* plain-error: owner disposal cancels acquisition. */ new Error(`agent "${sessionId}" setup aborted: owner disposed during setup`))
      }
    }, 'agentLoop.acquire()')
    try {
      fused.throwIfAborted()
      if (request.kind === 'resume') return await ctx.sessionData.open(sessionId, { mode: 'write', signal: fused })
      return await ctx.sessionData.create(sessionId, { ...request.meta }, { signal: fused })
    } catch (error) {
      if (fused.aborted && error === fused.reason) throw creationAborted(sessionId, error)
      throw error
    } finally {
      acquiring = false
      await unfollowOwner()
    }
  }

  /** Own the writer through Session preparation, then transfer it to the Agent lifecycle. */
  private async startAgent(ownerCtx: Context, request: AgentStartRequest): Promise<AgentHandle> {
    const { ctx } = this.runtime
    const { signal, setup, agentOptions = {} } = request
    const resume = request.kind === 'resume'
    // The data arm transfers an already-acquired writer; keep its cleanup
    // even when future engine admission refuses before preparing the Session.
    let data: SessionData | undefined = request.kind === 'data' ? request.data : undefined
    try {
      // Admission precedes any create/resume writer acquisition (resume can
      // repair persisted state inside open). B1 deliberately uses the existing
      // Pi-only V4 mode for every path and never admits persisted engine tags.
      const sessionId = request.kind === 'data' ? request.data.header.id : request.sessionId
      const engine = engines.selectForWrite(sessionId, { kind: 'legacy-v4-pi-only' })
      if (request.kind !== 'data') data = await this.acquireSessionData(ownerCtx, request)
      if (data === undefined) throw new Error('agent lifecycle did not acquire Session data')
      if (data.header.id !== engine.ownership.sessionId) throw new Error('PAIR_FACTORY_ENGINE_SESSION_MISMATCH')
      if (signal?.aborted) throw creationAborted(data.header.id, signal.reason)
      using preparation = SessionPreparation.create(ctx.sessions.prepare(data, { mode: resume ? 'restore' : 'create' }))
      if (resume) await data.flush()
      const owned = data
      data = undefined // initializeAgent owns rollback and teardown from here.
      return await this.initializeAgent(ownerCtx, {
        engine,
        session: preparation.session,
        data: owned,
        agentOptions,
        setup,
        signal,
        source: resume ? 'resume' : 'startup',
      })
    } finally {
      if (data) await closeWriter(ctx, data)
    }
  }
}

export default PairAgentFactory
