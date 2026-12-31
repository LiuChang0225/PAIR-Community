/**
 * Default Agent driver over queued turns and step-boundary input. Every request
 * is derived from the session log.
 * @module dsh-agent-loop/agent
 */

import type {
  Agent,
  AgentCancelCause,
  AgentEventDispatch,
  AgentOptions,
  AgentStatus,
  CancelOptions,
  ModelSelection,
  ModelSelectionProjectionState,
  InboxTarget,
  PreStepDecision,
  RequestFinishAction,
} from '@deepseek-ai/dsh-agent'
import { AgentModel, agentEvents, assembleContextFor } from '@deepseek-ai/dsh-agent'
import type { GenerateOptions, LlmCallConfig, Message, PreparedLlmCall } from '@deepseek-ai/dsh-llm'
import {
  LlmError,
  createAssistantMessage,
  createDeveloperMessage,
  errorChain,
  markAgentLoopRequest,
} from '@deepseek-ai/dsh-llm'
import { assertNever, deepFreeze } from '@deepseek-ai/dsh-util-values'
import type { Scope } from '@deepseek-ai/dsh-scope'
import { createScope } from '@deepseek-ai/dsh-scope'
import type { EpochHeader, RequestContext, Session, SessionId, SessionSeq, TurnEndReason, UserMessage } from '@deepseek-ai/dsh-session'
import { ToolCallRecovery } from '@deepseek-ai/dsh-session'
import { canonicalHeader, headerEquals } from '@deepseek-ai/dsh-session-store'
import { renderContextSections } from '@deepseek-ai/dsh-system-prompt'
import type { PromptAssembly } from '@deepseek-ai/dsh-system-prompt'
import { ToolBatchExecutionError } from '@deepseek-ai/dsh-tools'
import { ToolStep } from '@deepseek-ai/dsh-tools/pipeline'
import type { Context } from '@deepseek-ai/cordis'
import { ReactLoopInbox, type InboxProjectionState } from './inbox.ts'
import { RuntimeContextProjection } from './runtime-context.ts'
import { AssistantStreamAttempt } from './assistant-stream.ts'
import {runAgentLoop} from '@earendil-works/pi-agent-core'
import {createAssistantMessageEventStream} from '@earendil-works/pi-ai'
import {drivePairTurn} from './drive.mjs'
import {streamNativeRequest} from './host-stream.mjs'
import {openJournaledStep} from './journal-step.mjs'
import {createPairPiToolRound} from './pair-pi-tool-round.ts'

// This descriptor is for Pi events only. Request preparation/routing stays with DSH LLM.
function piRoute(selection: Readonly<ModelSelection> | undefined) {
  return {api:'openai-completions',id:selection?.model??'',provider:selection?.provider??'',name:selection?.model??'',
    baseUrl:'',reasoning:false,input:['text'],cost:{input:0,output:0,cacheRead:0,cacheWrite:0},
    contextWindow:0,maxTokens:0}
}

/** Projected facts consumed by this driver; registration stays with the factory. */
interface LoopProjections {
  /** Current model selection, including pending changes. */
  readonly modelSelection: () => ModelSelectionProjectionState
  /** Current queued and claimed input. */
  readonly inbox: () => InboxProjectionState
}

type Phase =
  | { kind: 'idle'; lastTurn: number }
  | {
    kind: 'maintenance'
    abort: AbortController
    lastTurn: number
    wakeRequested: boolean
  }
  | { kind: 'running'; abort: AbortController; turn: number; step: number; wakeRequested: boolean }


type PreparedStep =
  | { kind: 'reject' }
  | {
    kind: 'enter'
    messages: UserMessage[]
    startsRequestSeries?: true
    assembly: PromptAssembly
    selection: Readonly<ModelSelection>
    /** Entries the step declared; its tool batch and program calls execute only these. */
    toolStep: ToolStep
  }

/** Remove adapter-derived values before plugins propose the next request config. */
function requestProposal(header: EpochHeader): LlmCallConfig {
  if (header.adapterDefaults === undefined) return header.config
  const proposal = { ...header.config }
  if (header.adapterDefaults.reasoningEffort === true) delete proposal.reasoningEffort
  if (header.adapterDefaults.maxTokens === true) delete proposal.maxTokens
  return proposal
}

/**
 * Read the cause `cancel()` passed when aborting a loop-owned signal, copying
 * only the fields `turn/end` records. The live reason stays the caller's
 * object, and Node's fetch assigns a `stack` onto it that `Session.append`
 * would either log or reject as data JSON cannot hold.
 * @param signal - a turn or maintenance signal this loop owns.
 * @returns the copied cause, or undefined while the signal is still live.
 */
function abortedCancelCause(signal: AbortSignal): AgentCancelCause | undefined {
  if (!signal.aborted) return undefined
  // `cancel()` is the only aborter of the signals this loop owns.
  const cause = signal.reason as AgentCancelCause
  switch (cause.kind) {
    case 'user':
    case 'parent':
    case 'disposed':
      return { kind: cause.kind }
    case 'hook':
      return { kind: 'hook', reason: cause.reason }
    /* v8 ignore next -- cancel accepts the closed AgentCancelCause union */
    default:
      return assertNever(cause)
  }
}

/** Drives one session through turn and step boundaries. */
export class PairTurnAgent implements Agent {
  readonly model: AgentModel
  readonly inbox: ReactLoopInbox
  private phase: Phase
  private updateFenced = false
  private activityDone: Promise<void> = Promise.resolve()

  /** The agent-scoped registration boundary; the lifecycle owner unwinds it after the driver exits. */
  readonly scope: Scope
  readonly ctx: Context

  /** Fused dispatcher, built once in the constructor so hot-path dispatches never allocate. */
  private readonly dispatch: AgentEventDispatch

  /** Whether this loop instance has appended its initial/resume request anchor. */
  private requestHeaderLogged = false
  /** Surface generation at attachment or the preceding built request. */
  private requestSurfaceGeneration: number
  private readonly runtimeContext: RuntimeContextProjection
  /** Process-local revision of assistant frames for this attached Session. */
  private assistantStreamRevision = 0
  private assistantAttemptCounter = 0
  /** Identities fully frozen by this loop; weak references do not retain replaced history. */
  private readonly frozenMessages = new WeakSet<Message>()

  constructor(
    private loopCtx: Context,
    public readonly id: SessionId,
    public readonly options: AgentOptions,
    public readonly session: Session,
    projections: LoopProjections,
    lastTurn: number,
    private readonly lifetimeSignal: AbortSignal,
  ) {
    this.requestSurfaceGeneration = session.surface.contentGeneration
    this.dispatch = agentEvents(loopCtx, this)
    this.scope = createScope(loopCtx, this)
    this.ctx = this.scope.ctx
    this.model = new AgentModel(projections.modelSelection, session, options)
    this.inbox = new ReactLoopInbox(projections.inbox, session, this.dispatch, () => this.assertUpdateRoot())
    this.phase = { kind: 'idle', lastTurn }
    this.runtimeContext = new RuntimeContextProjection(this.ctx, session)
  }

  private assertUpdateRoot(): void {
    if (this.updateFenced) throw new Error('PAIR_CORE_UPDATE_FENCED')
  }

  /** Reversible root gate only; an actual active or maintenance phase is
   * busy, regardless of the public display's idle classification. */
  fenceForUpdate() {
    this.assertUpdateRoot()
    this.updateFenced = true
    const busy = this.phase.kind !== 'idle'
    return { busy, valid: () => this.updateFenced && this.phase.kind === 'idle' && !this.lifetimeSignal.aborted, reopen: () => {
      if (!this.updateFenced) throw new Error('PAIR_CORE_UPDATE_FENCED')
      this.updateFenced = false
    } }
  }

  get status(): AgentStatus {
    return this.phase.kind === 'idle' || this.phase.kind === 'maintenance' ? 'idle' : 'running'
  }

  /** Commit a phase and publish its externally visible status transition. */
  private setPhase(next: Phase): void {
    const previousStatus = this.status
    this.phase = next
    const status = this.status
    if (status !== previousStatus) {
      this.dispatch.emit('agent/status', { status })
    }
  }

  send(message: UserMessage, target: InboxTarget, wakeup: boolean): void {
    this.assertUpdateRoot()
    // Waking input cannot join an aborted activity, so it starts the next turn.
    // Captured before the insertion so a reentrant cancel from a splice observer cannot reclassify it.
    const wakingAfterAbort = wakeup && this.phase.kind !== 'idle' && this.phase.abort.signal.aborted
    const resolvedTarget = wakingAfterAbort ? 'next-turn' : target
    this.inbox.splice(resolvedTarget, Infinity, 0, [message])
    if (wakeup) this.wakeDriver(wakingAfterAbort)
  }

  followup(input: UserMessage): void {
    this.send(input, 'next-turn', true)
  }

  steer(input: UserMessage): void {
    this.send(input, 'next-step', true)
  }

  inject(input: UserMessage): void {
    this.send(input, 'next-step', false)
  }

  wake(): void {
    this.assertUpdateRoot()
    if (!this.inbox.hasPending || this.lifetimeSignal.aborted) return
    this.wakeDriver(this.phase.kind !== 'idle' && this.phase.abort.signal.aborted)
  }

  cancel(cause: AgentCancelCause, options: CancelOptions = {}): void {
    this.assertUpdateRoot()
    try {
      if (!options.keepInbox) this.inbox.clear()
    } finally {
      // Queue persistence must not prevent cancellation of admitted work.
      if (this.phase.kind !== 'idle') {
        if (!options.keepInbox) this.phase.wakeRequested = false
        this.phase.abort.abort(cause)
      }
    }
  }

  runMaintenance<T>(job: (signal: AbortSignal) => Promise<T>): Promise<T> {
    this.assertUpdateRoot()
    if (this.phase.kind !== 'idle') throw new Error(`agent "${this.id}" already has active work`)
    const done = Promise.withResolvers<void>()
    const maintenance: Phase = {
      kind: 'maintenance',
      abort: new AbortController(),
      lastTurn: this.phase.lastTurn,
      wakeRequested: false,
    }
    this.setPhase(maintenance)
    this.activityDone = done.promise
    return (async () => {
      try {
        return await job(maintenance.abort.signal)
      } finally {
        this.setPhase({ kind: 'idle', lastTurn: maintenance.lastTurn })
        const cause = abortedCancelCause(maintenance.abort.signal)
        if (cause?.kind !== 'disposed' && maintenance.wakeRequested && this.inbox.hasPending) this.wakeDriver()
        done.resolve()
      }
    })()
  }

  /**
   * Start one driver, or latch its wake behind maintenance or an aborted
   * activity. A wake sent while idle always opens its turn boundary, even
   * when its message was cleared; only a latched replay is suppressed when
   * the queue no longer holds the wake.
   * @param wakeAfterAbort - the {@link send} classification, captured before
   *   the inbox insertion so a reentrant cancel cannot reclassify it.
   */
  private wakeDriver(wakeAfterAbort = false): void {
    if (this.lifetimeSignal.aborted) return
    if (this.phase.kind !== 'idle') {
      // Maintenance and aborted drivers cannot deliver the wake: latch it for
      // replay at convergence. Live drivers claim queued work themselves;
      // disposal never latches, so teardown waits on no model turn.
      const reason = abortedCancelCause(this.phase.abort.signal)
      if (reason?.kind !== 'disposed' && (this.phase.kind === 'maintenance' || wakeAfterAbort)) {
        this.phase.wakeRequested = true
      }
      return
    }
    const driver = Promise.withResolvers<void>()
    this.activityDone = driver.promise
    this.setPhase({
      kind: 'running',
      abort: new AbortController(),
      turn: this.phase.lastTurn,
      step: 0,
      wakeRequested: false,
    })
    this.loopCtx.agents.withInitiator(this, () => this.kick()).then(driver.resolve, driver.reject)
  }

  async whenIdle(): Promise<void> {
    let activity: Promise<void>
    do {
      await (activity = this.activityDone)
    } while (activity !== this.activityDone)
  }

  /** Report one failure at its live boundary, then preserve it for driver containment. */
  private throwError(error: unknown): never {
    const turn = this.phase.kind === 'running' ? this.phase.turn : this.phase.lastTurn
    const step = this.phase.kind === 'running' ? this.phase.step : 0
    this.dispatch.emit('agent/error', { turn, step, error })
    throw error
  }

  private async kick(): Promise<void> {
    try {
      while (await this.turn()) {}
    } catch (_error) {
      // Reported failures and cancellation are contained at the driver boundary.
    } finally {
      /* v8 ignore next -- kick owns a running phase until this driver boundary */
      if (this.phase.kind === 'running') {
        const { turn, wakeRequested } = this.phase
        this.setPhase({ kind: 'idle', lastTurn: turn })
        if (wakeRequested && this.inbox.hasPending) this.wakeDriver()
      }
    }
  }

  private async preStep(target: InboxTarget, position: { turn: number; step: number }): Promise<PreparedStep> {
    /* v8 ignore next -- private callers establish the running phase before proposing a step */
    if (this.phase.kind !== 'running') throw new Error(`agent "${this.id}": pre-step outside running phase`)
    const signal = this.phase.abort.signal
    const claimed = this.inbox.claim(target, position.turn)
    const selection = this.model.current()
    if (selection === undefined) {
      throw new Error(`agent "${this.id}" has no provider/model: set AgentOptions.provider and AgentOptions.model or record a model selection`)
    }
    const toolStep = ToolStep.capture(this.loopCtx.tools, this)
    const assembly = await this.loopCtx.systemPrompt.assemble({ ...assembleContextFor(this, signal), modelSelection: selection, toolStep })
    signal.throwIfAborted()
    const decision = await this.dispatch.waterfall(
      'agent/pre-step', { messages: claimed, ...position, signal, modelSelection: selection },
      (): Promise<PreStepDecision> => {
        const sections = renderContextSections(assembly)
        const context = this.runtimeContext.project(sections)
        return Promise.resolve<PreStepDecision>({
          kind: 'enter',
          messages: context === undefined ? claimed : [...claimed, context],
        })
      },
    )
    signal.throwIfAborted()
    if (decision.kind === 'reject') return decision
    return { ...decision, assembly, selection, toolStep }
  }

  /** Open one turn before claiming its first proposed step. */
  private async turn(): Promise<boolean> {
    if (this.phase.kind !== 'running') {
      this.throwError(new Error(`agent "${this.id}": turn without driver reservation`))
    }
    const phase = this.phase
    const { signal } = phase.abort
    signal.throwIfAborted()
    const turn = phase.turn + 1
    try {
      this.session.append('turn/start', { turn })
    } catch (error: unknown) {
      this.throwError(error)
    }
    phase.turn = turn
    let turnEnds: TurnEndReason | null = null
    let target: InboxTarget = 'next-turn'
    const intentionalEnd = Symbol('PAIR intentional turn end')
    try {
      await drivePairTurn({
        runAgentLoop,
        context: { messages: [], tools: [] },
        model: piRoute(this.model.current()),
        signal,
        host: {
          openStep: async ({ context }) => {
            const step = phase.step + 1
            const decision = await this.preStep(target, { turn, step })
            if (decision.kind === 'reject') {
              turnEnds = { kind: 'blocked' }
              throw intentionalEnd
            }
            // A pre-step hook may have consumed the entire steering batch.
            // End normally without an empty retry; the next turn still owns its queue.
            if (turnEnds && decision.messages.length === 0) return null
            if (phase.step === 0 && decision.messages.length === 0) {
              turnEnds = { kind: 'completed' }
              throw intentionalEnd
            }
            this.session.append('step/start', { turn, step })
            phase.step = step
            const toolRecovery = new ToolCallRecovery()
            const stopRecovery = this.ctx.on('session/event', (session, event) => {
              if (session === this.session) toolRecovery.observe(event)
            })
            let closed = false
            const close = (failed: boolean) => {
              if (closed) return
              closed = true
              try {
                if (failed) for (const event of toolRecovery.results()) {
                  this.session.append('tool/result', event.data, {
                    surfaceOp:'append',
                    ...(event.sourceEventSeqs === undefined ? {} : { sourceEventSeqs:event.sourceEventSeqs }),
                  })
                }
              } finally {
                stopRecovery()
                this.session.append('step/end', { turn, step })
              }
            }
            const createAttempt = () => new AssistantStreamAttempt(
              this.session.id, ++this.assistantAttemptCounter, () => ++this.assistantStreamRevision,
              turn, step, frame => this.dispatch.emit('agent/assistant-stream', { frame }),
            )
            try {
              const { assembly, selection } = decision
              // Preserve the 0.3 host's ordering, including refreshing the
              // resolved adapter and projected context after native compaction/retry.
              const admit = (first: boolean) => {
                const refreshed = this.loopCtx.systemPrompt.refreshContext(assembly, {
                  ...assembleContextFor(this, signal), modelSelection: selection,
                })
                const hostContext = this.runtimeContext.project(renderContextSections(refreshed))
                signal.throwIfAborted()
                for (const {message,intent} of assembly.systemUpdates(!first)) {
                  this.session.append('system/message',{turn,step,message},intent)
                }
                let contextAdmitted = false
                if (first) for (const message of decision.messages) {
                  if (message.source.kind !== 'runtime-context') {
                    this.session.append('user/message',message,{surfaceOp:'append'})
                  } else if (hostContext !== undefined && !contextAdmitted) {
                    this.session.append('user/message',hostContext,{surfaceOp:'append'})
                    contextAdmitted=true
                  }
                }
                if (hostContext !== undefined && !contextAdmitted) {
                  this.session.append('user/message',hostContext,{surfaceOp:'append'})
                }
              }
              let prepared = await this.prepareRequest(turn, step, selection, signal)
              admit(true)
              const tools = this.loopCtx.tools
              const toolStep = decision.messages.some(message => message.source.kind === 'skill-invocation')
                ? ToolStep.capture(tools,this) : decision.toolStep
              const declarations = decision.messages.some(message => message.source.kind === 'skill-invocation')
                ? (await this.loopCtx.systemPrompt.assemble({...assembleContextFor(this,signal),modelSelection:selection,toolStep})).tools
                : assembly.tools
              let request: GenerateOptions
              let transportFailure: unknown
              const result = await openJournaledStep({
                session:this.session,turn,step,selection,signal,context,
                writeRequest: () => {
                  request=this.buildRequest(prepared.config,prepared.preparedCall,declarations,{turn,step},
                    decision.startsRequestSeries===true,signal)
                },
                nativeTools:{
                  declarations,
                  execute: async calls => {
                    try {
                      const result=await tools.execute({calls,signal,agent:this,log:{turn,step},toolStep,
                        maxParallelToolCalls:this.loopCtx.agentLoop.config.maxParallelToolCalls.get()})
                      for (const message of result.additionalContexts) {
                        this.inbox.splice('next-step', this.inbox.nextStep.length, 0, [message])
                      }
                      return result
                    } catch (error: unknown) {
                      if (!(error instanceof ToolBatchExecutionError)) throw error
                      for (const message of error.partial.additionalContexts) {
                        this.inbox.splice('next-step', this.inbox.nextStep.length, 0, [message])
                      }
                      throw error.cause
                    }
                  },
                },
                createToolRound:createPairPiToolRound,
                createAttempt,createAssistantMessage,
                openStream:(model, _piContext, _options, onChunk,prepareFinish,retryAttempt)=> {
                  const owner=this
                  async function* nativeSource() {
                    // Host owns each native request; Pi sees only the accepted
                    // terminal attempt, never a discarded tool advertisement.
                    for (;;) {
                      const startTime=Date.now()
                      let terminal
                      for await(const chunk of prepared.preparedCall?.stream(request)??owner.loopCtx.llm.stream(request)) {
                        signal.throwIfAborted()
                        if(terminal)throw Error('Native model stream emitted after finish')
                        if(chunk.type==='finish')terminal=chunk
                        else yield chunk
                      }
                      const endTime=Math.max(startTime,Date.now())
                      signal.throwIfAborted()
                      if(!terminal)throw Error('Native model stream ended without a finish')
                      const attempt=prepareFinish(terminal)
                      const action=await owner.dispatch.waterfall('agent/request-finish', {
                        turn,step,attemptId:attempt.attemptId,config:prepared.config,
                        reason:attempt.finish,...attempt.usage===undefined?{}:{usage:attempt.usage},
                        startTime,endTime,retryPolicy:prepared.preparedCall?.retryPolicy,signal,
                      },()=>Promise.resolve<RequestFinishAction>(undefined))
                      signal.throwIfAborted()
                      if(action?.kind==='retry') {
                        retryAttempt()
                        // Journaling can synchronously publish cancellation.
                        signal.throwIfAborted()
                        await action.beforeResend?.()
                        signal.throwIfAborted()
                        prepared=await owner.prepareRequest(turn,step,selection,signal)
                        admit(false)
                        request=owner.buildRequest(prepared.config,prepared.preparedCall,declarations,{turn,step},false,signal)
                        continue
                      }
                      yield terminal
                      return
                    }
                  }
                  return streamNativeRequest({
                    createStream:createAssistantMessageEventStream,source:nativeSource,
                    model,signal,onChunk,onFailure:error=>{transportFailure=error},
                  })
                },
              })
              return {
                ...result,
                update:{...result.update,model:piRoute(selection)},
                finish:async info=>{
                  const disposition=await result.finish(info)
                  if(info.message.stopReason==='error'||info.message.stopReason==='aborted') {
                    signal.throwIfAborted()
                    if(transportFailure && typeof transportFailure==='object' && 'code' in transportFailure && !(transportFailure instanceof Error)) {
                      throw LlmError.fromFailure(transportFailure)
                    }
                    throw transportFailure ?? new Error('PAIR native request failed without a reason')
                  }
                  close(false)
                  target='next-step'
                  // Only the token ceiling is sticky. An ordinary tool in a
                  // resumed step still owes a model call, not a stopping event.
                  if (info.message.stopReason === 'length') turnEnds = {kind:'max-tokens'}
                  else if (turnEnds?.kind !== 'max-tokens') {
                    turnEnds = disposition.concluded || info.message.stopReason !== 'toolUse'
                      ? {kind:'completed'} : null
                  }
                  if(turnEnds && this.inbox.nextStep.length===0) {
                    await this.dispatch.serial('agent/turn-stopping',{turn,signal})
                    signal.throwIfAborted()
                  }
                  // A concluding tool cancels its own automatic follow-up, not
                  // steering received during the tool or the stopping hook.
                  if (this.inbox.nextStep.length > 0) return {continuation:true}
                  return turnEnds ? {concluded:true} : disposition
                },
                fail:async error=>{
                  try {await result.fail(error)}
                  finally {close(true)}
                },
              }
            } catch (error: unknown) {
              close(true)
              throw error
            }
          },
        },
      })
    } catch (error: unknown) {
      // A cause is present exactly while the signal is aborted.
      if (error === intentionalEnd) return false
      const cause = abortedCancelCause(signal)
      // Every failure is structured: an `LlmError` keeps its facts, and
      // anything else flattens to `errorChain` text under the `UNKNOWN` code.
      turnEnds = cause === undefined
        ? {
          kind: 'error',
          error: error instanceof LlmError
            ? error.failure
            : { message: errorChain(error), code: 'UNKNOWN' },
        }
        : { kind: 'aborted', reason: cause }
      // Before `turn/end` settles the claim, the inbox returns it unless the queue was cleared.
      try {
        this.inbox.returnClaims()
      } catch (returnError: unknown) {
        // kick() contains only reported failures; the original error is in `turn/end`.
        this.throwError(returnError)
      }
      if (cause !== undefined) throw error
      this.throwError(error)
    } finally {
      try {
        // oxlint-disable-next-line typescript/no-non-null-assertion -- every exit assigns a turn ending
        this.session.append('turn/end', { turn, reason: turnEnds! })
      } catch (error: unknown) {
        this.throwError(error)
      }
    }
    if (!this.inbox.hasPending) return false
    phase.abort = new AbortController()
    // A fresh controller makes a latch set on the old one stale: the live driver claims the queue itself.
    phase.wakeRequested = false
    phase.step = 0
    return true
  }

  /** Resolve request config for the step's selection and bind its adapter before admitting model-visible input. */
  private async prepareRequest(
    turn: number,
    step: number,
    selection: Readonly<ModelSelection>,
    signal: AbortSignal,
  ): Promise<{ config: LlmCallConfig; preparedCall?: PreparedLlmCall }> {
    const { session } = this

    // A loop instance seeds output controls from its options until it logs its
    // own header; later steps re-resolve marked defaults.
    const maxTokens = this.options.maxTokens
    const persisted: Partial<LlmCallConfig> = this.requestHeaderLogged
      // oxlint-disable-next-line typescript/no-non-null-assertion -- the instance logged the header it now folds
      ? requestProposal(session.requestHeader()!)
      : maxTokens === undefined ? {} : { maxTokens }
    const { provider: _provider, model: _model, reasoningEffort: _effort, ...controls } = persisted
    const seedConfig = deepFreeze(structuredClone({ ...controls, ...selection }))
    const proposedConfig = await this.dispatch.waterfall(
      'agent/request', { turn, step, signal },
      () => Promise.resolve(seedConfig),
    )
    signal.throwIfAborted()
    if (proposedConfig.provider !== selection.provider || proposedConfig.model !== selection.model) {
      throw new Error(`agent "${this.id}": agent/request proposed "${proposedConfig.provider}/${proposedConfig.model}" after step preparation fixed "${selection.provider}/${selection.model}"; use agent.model.select() before step preparation`)
    }
    if (proposedConfig.reasoningEffort !== selection.reasoningEffort) {
      throw new Error(`agent "${this.id}": agent/request proposed reasoning effort "${proposedConfig.reasoningEffort ?? 'adapter default'}" after step preparation fixed "${selection.reasoningEffort ?? 'adapter default'}"; use agent.model.select() before step preparation`)
    }
    let config: LlmCallConfig
    let preparedCall: PreparedLlmCall | undefined
    try {
      preparedCall = await this.loopCtx.llm.prepareCall(proposedConfig, signal)
      config = preparedCall.config
    } catch (error: unknown) {
      // Middleware may serve an unregistered route; terminal dispatch still requires an adapter.
      if (!(error instanceof LlmError) || error.code !== 'NO_ADAPTER') throw error
      config = proposedConfig
    }
    signal.throwIfAborted()
    return { config, ...preparedCall === undefined ? {} : { preparedCall } }
  }

  /** Log the resolved envelope and derive a frozen request from the admitted surface. */
  private buildRequest(
    config: LlmCallConfig,
    preparedCall: PreparedLlmCall | undefined,
    tools: GenerateOptions['tools'] & object,
    position: { turn: number; step: number },
    startsRequestSeries: boolean,
    signal: AbortSignal,
  ): GenerateOptions {
    const { session } = this
    const surfaceGeneration = session.surface.contentGeneration
    const header = canonicalHeader({
      config,
      ...preparedCall === undefined ? {} : { adapterDefaults: preparedCall.adapterDefaults },
      ...tools.length > 0 ? { tools } : {},
    })
    const baseline = this.session.requestHeader()
    const startsSeries = startsRequestSeries
      || this.requestSurfaceGeneration !== surfaceGeneration
    let headerSeq: SessionSeq | undefined
    if (!this.requestHeaderLogged) {
      // Compaction during the first resumed pre-step must still mark a new series.
      headerSeq = this.session.append('request/header', {
        header,
        reason: baseline === undefined ? 'initial' : 'resume',
        ...startsSeries ? { startsSeries: true } : {},
      }).seq
      this.requestHeaderLogged = true
    } else if (baseline === undefined || !headerEquals(baseline, header)) {
      headerSeq = this.session.append('request/header', {
        header,
        reason: 'change',
        ...startsSeries ? { startsSeries: true } : {},
      }).seq
    } else if (startsSeries) {
      this.session.append('request/header', { header, reason: 'series' })
    }
    if (baseline !== undefined && headerSeq !== undefined) {
      const previousNames = new Set(baseline.tools?.map(tool => tool.name))
      const currentNames = new Set(tools.map(tool => tool.name))
      const additions = tools.filter(tool => !previousNames.has(tool.name))
        .map(tool => ({ type: 'tool-addition' as const, toolName: tool.name }))
      const removals = (baseline.tools ?? []).filter(tool => !currentNames.has(tool.name))
        .map(tool => ({ type: 'tool-removal' as const, toolName: tool.name }))
      if (additions.length > 0 || removals.length > 0) {
        session.append('developer/message', {
          ...position,
          message: createDeveloperMessage({ source: { kind: 'tool-registry' }, content: [...additions, ...removals] }),
          ...additions.length > 0 ? { headerSeq } : {},
        }, { surfaceOp: 'append' })
      }
    }
    this.requestSurfaceGeneration = surfaceGeneration

    const contextWindow = preparedCall?.context?.contextWindow
    const systemPromptUpdate = preparedCall?.systemPromptUpdate
    const requestContext: RequestContext = {
      provider: config.provider,
      model: config.model,
      ...contextWindow === undefined ? {} : { contextWindow },
      ...systemPromptUpdate === undefined ? {} : { systemPromptUpdate },
    }
    const previousContext = session.requestContext()
    if (previousContext?.provider !== requestContext.provider
      || previousContext.model !== requestContext.model
      || previousContext.contextWindow !== requestContext.contextWindow
      || previousContext.systemPromptUpdate !== requestContext.systemPromptUpdate) {
      session.append('request/context', requestContext)
    }
    signal.throwIfAborted()

    // canonicalHeader is shallow; append logs a detached snapshot, not these local values.
    deepFreeze(header)
    const boundaryMessages = session.deriveMessages()
    for (const message of boundaryMessages) {
      if (this.frozenMessages.has(message)) continue
      deepFreeze(message)
      this.frozenMessages.add(message)
    }
    Object.freeze(boundaryMessages)
    const request = markAgentLoopRequest(Object.freeze({
      ...header.config,
      messages: boundaryMessages,
      toolHistory: session.toolHistory(),
      ...header.tools !== undefined ? { tools: header.tools } : {},
      sessionId: this.session.id,
      signal,
    }))
    return request
  }
}
