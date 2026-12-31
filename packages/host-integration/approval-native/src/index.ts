/**
 * Service Definition for the approval capability seam, covering requests, cancellation, audit, and per-session policy. Missing
 * answerers fail closed; grants apply only to the requested action.
 * @module @deepseek-ai/dsh-user-approval
 */

import { randomUUID } from 'node:crypto'
import { Context, Service, FiberState, symbols } from '@deepseek-ai/cordis'
import z from '@deepseek-ai/schemastery'
import { z as zod } from 'zod'
import { emitAgentEvent, type Agent, type AgentPauseId } from '@deepseek-ai/dsh-agent'
import { createUserMessage, type ToolCallId } from '@deepseek-ai/dsh-llm'
import type { ContextFormed } from '@deepseek-ai/dsh-llm'
declare module '@deepseek-ai/dsh-llm/types' {
  interface MessageSourceMap {
    'user-approval': { kind: 'user-approval' } & ContextFormed
  }
}

import { scopeTarget } from '@deepseek-ai/dsh-scope'
import type { Session, SessionEvent } from '@deepseek-ai/dsh-session'
import type { ProjectionDefinition, ProjectionHandle } from '@deepseek-ai/dsh-session-projection'
import type {} from '@deepseek-ai/dsh-system-prompt'

declare module '@deepseek-ai/cordis' {
  interface Context {
    approval: ApprovalService
  }
}

declare module '@deepseek-ai/dsh-session/types' {
  interface SessionEventMap {
    /**
     * The session's approval policy was switched — log-only, durable,
     * replayable, never in the model transcript (the model learns the policy
     * from the runtime-context snapshot and live switch notices). The LAST
     * such event is the session's override.
     * `source: 'delegation'` marks an override seeded into a child; an absent
     * source is a runtime switch.
     */
    'approval/policy': {
      policy: ApprovalPolicy
      /** Marks an override seeded into a child at delegation. */
      source?: 'delegation'
    }
  }
}

import { brandString } from '@deepseek-ai/dsh-brand'
import type { ApprovalRequestId } from './types.ts'
import type { ApprovalOutcome, ApprovalRequestEvent } from './types.ts'

export { ApprovalRequestId } from './types.ts'
export type { ApprovalOutcome } from './types.ts'

/** Every {@link ApprovalOutcome}, for runtime normalization of answerer returns. */
const OUTCOMES: readonly ApprovalOutcome[] = ['allowed-once', 'rejected', 'cancelled', 'unavailable']

/**
 * A session's approval policy — what happens to an {@link ApprovalService}
 * ask BEFORE any interactive answerer sees it:
 *
 * - `'ask'` (the default) — delegate to the composed answerers; with none
 *   composed the chain falls through to the fail-closed `'unavailable'`.
 * - `'never'` — never prompt anyone: every ask resolves `'rejected'`
 *   deterministically. The strict headless stance (CI, unattended runs) and
 *   the policy whose outcome is knowable without asking.
 */
export type ApprovalPolicy = 'ask' | 'never'

/** Every {@link ApprovalPolicy}, for option advertisement and runtime validation of untrusted policy strings. */
export const APPROVAL_POLICIES: readonly ApprovalPolicy[] = ['ask', 'never']

/** Model-facing statement for the deterministic `'never'` policy. */
const NEVER_SENTENCE = 'Approval prompts are disabled in this session: actions that require approval are rejected automatically — do not request sandbox escalation (do not set `sandbox_permissions`).'
/** Model-facing statement for an interactive policy that may still fail closed. */
const ASK_SENTENCE = 'Approval prompts are enabled in this session: operations that require approval may ask through the configured answerers; without an available answerer, the request fails closed.'
/** Model-facing policy names in switch notices; a bare `never` reads as "approval is never granted". */
const POLICY_NOTICE_NAMES: Readonly<Record<ApprovalPolicy, string>> = {
  ask: 'ask the user for approval',
  never: 'never ask the user for approval',
}

interface ApprovalState {
  policy: ApprovalPolicy | null
  // Mirrors AgentRegistry's turn enclosure without requiring an agent registry.
  turnOpen: boolean
}

const approvalStateDefinition = {
  key: 'approvalState',
  stateVersion: 1,
  stateSchema: zod.object({
    policy: zod.enum(['ask', 'never']).nullable(),
    turnOpen: zod.boolean(),
  }),
  init: (): ApprovalState => ({ policy: null, turnOpen: false }),
  apply(state: ApprovalState, event: SessionEvent): ApprovalState {
    switch (event.type) {
      case 'approval/policy':
        return state.policy === event.data.policy ? state : { ...state, policy: event.data.policy }
      case 'turn/start':
        return state.turnOpen ? state : { ...state, turnOpen: true }
      case 'turn/end':
        return state.turnOpen ? { ...state, turnOpen: false } : state
      default:
        return state
    }
  },
} satisfies ProjectionDefinition<'approvalState', ApprovalState>

/**
 * Append the sole durable representation of a session policy override. Invalid
 * values throw before the log changes; projected state follows the committed record.
 * @param session - the session the override belongs to.
 * @param policy - the policy in effect until the next switch.
 */
export function setApprovalPolicy(session: Session, policy: ApprovalPolicy): void {
  if (!APPROVAL_POLICIES.includes(policy)) {
    throw new TypeError('approval policy must be one of "ask" or "never"')
  }
  session.append('approval/policy', { policy })
}

/**
 * Readonly same-process permission question. `callId` links to an already
 * presented tool call, so arguments are not duplicated here.
 */
export interface ApprovalRequest extends ApprovalRequestEvent {
  /**
   * The agent on whose behalf the question is asked. Routes the question (a
   * UI answerer only answers for agents it owns) and receives the audit
   * events on its session log.
   */
  readonly agent: Agent
  /** The tool the question is about (presentation and audit). */
  readonly toolName: string
  /**
   * The exact tool call being decided, when the asker has one — lets a UI
   * attach the prompt to the tool call it already streamed.
   */
  readonly callId?: ToolCallId
  /** The asker's human-readable explanation of WHY it is asking. */
  readonly reason?: string
  /**
   * Aborting withdraws the question: the request settles `'cancelled'`
   * immediately and a late answer from a still-pending answerer is discarded.
   */
  readonly signal?: AbortSignal
}

/** Plugin config. All optional — `static Config` supplies the defaults. */
export interface Config {
  /**
   * The deployment's default {@link ApprovalPolicy} for sessions without an
   * `approval/policy` override — `'ask'` delegates to the composed answerers
   * (fail-closed with none); `'never'` auto-rejects every ask without
   * prompting (the deterministic CI/unattended stance).
   */
  readonly policy?: ApprovalPolicy
}

/**
 * Approval service that applies session policy before answerers and logs every
 * ask/outcome pair to the requesting session. It exposes deterministic policy
 * changes to the model through the runtime-context snapshot and switch notices.
 */
export class ApprovalService extends Service {
  static inject = ['sessionProjections']

  static Config: z<Config> = z.object({
    policy: z.union(['ask', 'never'] as const).default('ask'),
  })

  private readonly updateOwnerContext=this.ctx
  private readonly updateOwnerFiber=this.updateOwnerContext.fiber
  private updateFence: symbol | undefined
  private updateRoots=0
  private updateAnswerers=0

  private enterUpdateRoot():()=>void {
    if(this.updateFence!==undefined) throw Error('PAIR_HUMAN_UPDATE_FENCED')
    this.updateRoots++
    return ()=>{this.updateRoots--}
  }

  /** Reversible admission only; normal answers and late returned waterfall
   * promises are owned here until actual settlement, not their UI timeout. */
  protected fenceForUpdate() {
    if(this.updateFence!==undefined) throw Error('PAIR_HUMAN_UPDATE_FENCED')
    const token=Symbol(),fiber=this.updateOwnerFiber,uid=fiber.uid
    this.updateFence=token
    const valid=()=>this.updateFence===token&&this.updateOwnerFiber===fiber&&uid!==null&&fiber.uid===uid&&fiber.state===FiberState.ACTIVE
      &&(()=>{try{const mounted=this.updateOwnerContext.get('approval');return mounted!==undefined
        &&(Reflect.get(mounted,symbols.original)??mounted)===(Reflect.get(this,symbols.original)??this)}catch{return false}})()
    const quiet=()=>{
      if(!valid()||this.updateRoots!==0||this.updateAnswerers!==0) return false
      return true
    }
    return {valid,quiet,reopen:()=>{
      if(!valid()) throw Error('PAIR_HUMAN_UPDATE_FENCE_INVALIDATED')
      this.updateFence=undefined
    }}
  }

  private approvalProjectionHandle!: ProjectionHandle<ApprovalState>

  constructor(ctx: Context, public config: Config) {
    super(ctx, 'approval')
  }

  protected async [Service.init](): Promise<void> {
    this.approvalProjectionHandle = await this.ctx.sessionProjections.register(approvalStateDefinition)
    // Registration can finish after an unload has started. Do not add effects then.
    if (this.ctx.fiber.uid === null) return

    const effective = (agent: Agent): ApprovalPolicy => this.effectivePolicy(agent.session)

    // The complete current value travels after retained history, so switching
    // policy does not rewrite the stable system-prompt cache prefix.
    await this.ctx.inject(['systemPrompt'], (scope: Context) => {
      scope.systemPrompt.context({
        name: 'approval:policy',
        order: scope.systemPrompt.getContextOrder('APPROVAL_POLICY'),
        text: (context) => {
          const agent = context.agent
          // A bare assemble() (tests, diagnostics) has no session to state.
          if (agent === undefined) return ''
          const policy = effective(agent)
          return policy === 'never' ? NEVER_SENTENCE : ASK_SENTENCE
        },
      })
    })
  }

  /**
   * Switch one live agent's policy and queue the transition for its next model
   * step. Session initialization uses {@link setApprovalPolicy} directly
   * because there is no previously visible policy to change.
   * @param agent - the live agent whose policy is changing.
   * @param policy - the new effective policy.
   */
  setPolicy(agent: Agent, policy: ApprovalPolicy): void {
    const exitUpdateRoot=this.enterUpdateRoot()
    try {
      const previous = this.effectivePolicy(agent.session)
      if (previous === policy) return
      setApprovalPolicy(agent.session, policy)
      agent.inject(createUserMessage({
        content: [{
          type: 'text',
          text: `The user changed the approval policy from "${POLICY_NOTICE_NAMES[previous]}" to "${POLICY_NOTICE_NAMES[policy]}".`,
        }],
        source: { kind: 'user-approval' },
      }))
    } finally { exitUpdateRoot() }
  }

  /**
   * Ask the composed answerers to decide one readonly same-process request.
   * The service borrows the request, agent, session, and live signal directly.
   * The request requires an open turn because the audit pair must be enclosed
   * by the durable log's commit/replay boundary; an idle ask rejects before
   * appending anything. The answerer phase always produces an outcome: an
   * aborted signal yields `'cancelled'`, a missing or throwing answerer yields
   * `'unavailable'` (fail closed), and a rogue non-vocabulary return value is
   * normalized to `'unavailable'`. A failure that prevents either audit append
   * from committing still rejects because returning an unlogged decision would
   * violate the pair. Session contains post-commit observer failures, so an
   * authoritative append cannot reject the request or suppress its matching
   * audit event.
   * @param req - the pending decision (agent, tool identity, reason, signal).
   * @returns the closed outcome; `'allowed-once'` is the only grant.
   * @throws when no turn is open or either audit event fails before the session
   *   append commit point.
   */
  async request(req: ApprovalRequest): Promise<ApprovalOutcome> {
    const exitUpdateRoot=this.enterUpdateRoot()
    try {
      const session = req.agent.session
      if (!this.approvalStateOf(session).turnOpen) {
        throw new Error(
          'approval.request() outside an open turn: the approval/asked + approval/decided audit pair '
          + 'must be turn-enclosed (a bare event between turns is crash-tail garbage on reload). '
          + 'Ask from inside the turn that needs the decision.',
        )
      }
      const id = brandString<ApprovalRequestId>(randomUUID())
      // C218 only: the bound Agent owns a short-lived, exact native
      // ToolRuntime audit claim. Original Pi/ordinary request path unchanged.
      const boundTurn=(req.agent as Agent&{textTurn?:{kind?:string;takeApprovalAudit?:(service:object,request:ApprovalRequest)=>{asked(id:string,reason?:string):Promise<void>;arm(request:object):void;consume(request:object,outcome:'allowed-once'|'rejected'):boolean;decided(id:string,outcome:ApprovalOutcome):Promise<void>}}}).textTurn
      const take=boundTurn?.takeApprovalAudit
      if(take){
        const audit=take(this,req),general=boundTurn?.kind==='copilot-sdk-provider-general-tools'||boundTurn?.kind==='copilot-sdk-provider-native-system-tools'
        if((!general&&req.reason===undefined)||req.callId===undefined)throw Error('PAIR_BOUND_APPROVAL_REQUEST_UNQUALIFIED')
        await audit.asked(id,req.reason)
        // Preserve V1's explicit fixture timeout; V4 uses the same ordinary
        // native request lifetime as a real owner-answered approval.
        const timer=general?undefined:new AbortController()
        const deadline=timer?setTimeout(()=>timer.abort(Error('PAIR_BOUND_APPROVAL_TIMEOUT')),8000):undefined
        const boundReq=Object.freeze({...req,approvalQualification:general?'native-provider-tool-approval':'native-read-fixture-approval',
          approvalRequestId:id,signal:AbortSignal.any([...timer?[timer.signal]:[],...req.signal?[req.signal]:[]])})
        let outcome:ApprovalOutcome='unavailable'
        try{
          audit.arm(boundReq)
          outcome=await this.decide(boundReq,session)
          if((outcome==='allowed-once'||outcome==='rejected')&&!audit.consume(boundReq,outcome))outcome='unavailable'
        }catch{outcome='unavailable'}
        finally{clearTimeout(deadline);timer?.abort()}
        // A revoked owner or aborted SDK/host turn cannot be driven by a late
        // answer. The existing durable asked prefix then remains unresolved.
        await audit.decided(id,outcome)
        return outcome
      }
      session.append('approval/asked', {
        id,
        toolName: req.toolName,
        ...req.callId !== undefined ? { callId: req.callId } : {},
        ...req.reason !== undefined ? { reason: req.reason } : {},
      })
      const outcome = await this.decide(req, session)
      session.append('approval/decided', { id, outcome })
      return outcome
    } finally { exitUpdateRoot() }
  }

  /**
   * The session's effective policy: its projected override, else the
   * configured default (the schema already defaulted an omitted policy to
   * `'ask'`; the `??` only narrows the optional-input TYPE).
   * @param session - the exact accepted session whose policy applies.
   * @returns the policy every ask for this session resolves under right now.
   */
  private effectivePolicy(session: Session): ApprovalPolicy {
    return this.overrideOf(session) ?? this.config.policy ?? 'ask'
  }

  /**
   * Read the session override without applying the configured default.
   * @param session - session whose log supplies the override.
   * @returns the last logged policy, or `undefined` without one.
   */
  overrideOf(session: Session): ApprovalPolicy | undefined {
    return this.approvalStateOf(session).policy ?? undefined
  }

  private approvalStateOf(session: Session): ApprovalState {
    return this.approvalProjectionHandle.stateOf(session)
  }

  /**
   * Dispatch the waterfall, contained and raced against the request signal.
   * @param req - the borrowed public request.
   * @param session - the request agent's session used for policy lookup.
   * @returns the normalized closed outcome.
   */
  private async decide(req: ApprovalRequest, session: Session): Promise<ApprovalOutcome> {
    const signal = req.signal
    if (signal?.aborted) return 'cancelled'
    // The 'never' policy is decided HERE, before any dispatch: a listener
    // registered with `prepend: true` after this service mounts would sit
    // ahead of any gate LISTENER, so a listener-shaped gate cannot keep the
    // documented promise that 'never' rejects deterministically regardless
    // of registration order — only the service's own request path can.
    if (this.effectivePolicy(session) === 'never') return 'rejected'
    const pauseId = brandString<AgentPauseId>(randomUUID())
    emitAgentEvent(this.ctx, req.agent, 'agent/paused', { id: pauseId })
    try {
      // A listener of `agent/paused` may abort the signal before the waterfall starts.
      if (signal?.aborted) return 'cancelled'
      // Enter the promise chain BEFORE dispatching: a listener that throws
      // SYNCHRONOUSLY (before its first await) must land in the same rejection
      // path as an async one — `Promise.resolve(call())` would let it escape
      // the containment into the caller.
      this.updateAnswerers++
      const answer: Promise<ApprovalOutcome> = Promise.resolve().then(
        () => this.ctx.waterfall(
          scopeTarget(req.agent, req.agent), 'approval/request', req,
          () => Promise.resolve<ApprovalOutcome>('unavailable'),
        ),
      ).then<ApprovalOutcome, ApprovalOutcome>(
        // Normalize a rogue (non-vocabulary) answerer return to the fail-closed
        // outcome instead of leaking it into callers' closed-union switches.
        outcome => OUTCOMES.includes(outcome) ? outcome : 'unavailable',
        // A throwing answerer must fail the QUESTION closed, not the caller's
        // tool call open — the seam contains its callbacks.
        () => 'unavailable',
      ).finally(()=>{this.updateAnswerers--})
      if (signal === undefined) return await answer
      return await new Promise<ApprovalOutcome>((resolve) => {
        const onAbort = () => {
          signal.removeEventListener('abort', onAbort)
          resolve('cancelled')
        }
        signal.addEventListener('abort', onAbort, { once: true })
        void answer.then((outcome) => {
          signal.removeEventListener('abort', onAbort)
          // After an abort won the race this resolve is a settled-promise no-op:
          // the late answer is discarded by construction.
          resolve(outcome)
        })
      })
    } finally {
      emitAgentEvent(this.ctx, req.agent, 'agent/resumed', {
        id: pauseId,
        ...(signal?.aborted ? { cancelled: true } : {}),
      })
    }
  }
}

export default ApprovalService
