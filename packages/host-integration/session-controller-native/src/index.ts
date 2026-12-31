/** Session Remote owner: cold reads, explicit Agent commands, and live control state. */

import type { Agent } from '@deepseek-ai/dsh-agent'
import type {NativeTextAgent} from '@pair/agent-factory/native-contract'
import { nativeProfileOwner } from './native-profile-use.ts'
import { Context, Service } from '@deepseek-ai/cordis'
import z from '@deepseek-ai/schemastery'
import { errorChain, type MessageSource } from '@deepseek-ai/dsh-llm'
import type {} from '@deepseek-ai/dsh-client-file-upload'
import type { SessionId } from '@deepseek-ai/dsh-session'
import type { SessionObservation } from '@deepseek-ai/dsh-session-query'
import { Remote, RemoteError, TypertRemoteService, principalOf } from '@deepseek-ai/dsh-typert-protocol'
import { canonicalClientTimeZone } from '@deepseek-ai/dsh-util-time'
import { assertNever } from '@deepseek-ai/dsh-util-values'
import type {} from '@deepseek-ai/dsh-api-remote-access'
import {
  ApiSessionAgentController,
  type ApiSessionAgentResult,
} from './agent.ts'
import { SessionCommandController, hasPromptContent, type ForkPlanner } from './commands.ts'
import { resolveSessionResource } from './session-resource.ts'
import { SessionControlController } from './control.ts'
import { HistoryController } from './history/controller.ts'
import { StateController } from './state/controller.ts'
import { WebController } from './web/controller.ts'
import { ApiSessionList } from './list.ts'
import { SessionSkillCatalog } from './skill-catalog.ts'
import { SessionMediaReferences } from './media-references.ts'
import { ArchivedSessionGate } from './archived-session-gate.ts'
import type {
  SessionAttachmentRequest,
  SessionAttachmentValue,
  SessionCancelRequest,
  SessionCancelValue,
  SessionControlFrame,
  SessionCreateRequest,
  SessionCreateValue,
  SessionFollowFrame,
  SessionFollowRequest,
  SessionForkRequest,
  SessionForkValue,
  SessionListRequest,
  SessionListValue,
  SessionEventsPage, SessionPageRequest, SessionEventFrame, SessionObserveEventRequest,
  SessionProjectionFrame, SessionStateRequest, SessionState, SessionWaitRequest, SessionWaitValue,
  SessionPromptRequest,
  SessionPromptValue,
  SessionRenameRequest,
  SessionRenameValue,
  SessionResumeQueueRequest,
  SessionResumeQueueValue,
  SessionSearchFrame,
  SessionSearchStreamRequest,
  SessionSelectModelRequest,
  SessionSelectModelValue,
  SessionProjectionsRequest,
  SessionProjectionsValue,
  SessionUpdateQueueRequest,
  SessionUpdateQueueValue,
} from './types.ts'

import {TextCommands,type TextCreate,type TextTarget,type TextRequest,type TextResult,type TextHistory,type ProviderPreviewHistory,type TextCapability,type TextDiscovery,type ExecutionCapability,type FixtureSelection} from './text-command.ts'
import {textRemote} from './text-wire.mjs'
import {providerPreviewRemote} from './provider-preview-wire.mjs'
import {executionCapabilityRemote} from './execution-capability-wire.mjs'

export type * from './types.ts'
export type {TextCreate,TextTarget,TextRequest,TextResult,TextHistory,TextCapability,TextDiscovery,ExecutionCapability} from './text-command.ts'
export { ApiSessionNotFound } from './agent.ts'
export type { ForkPlan, ForkPlanner, ForkSetupHook } from './commands.ts'
export type { ForkCut } from './fork-cut.ts'
export { SessionSkillCatalog } from './skill-catalog.ts'

declare module '@deepseek-ai/cordis' {
  interface Context {
    /** Host Session business API and Remote namespace owner. */
    sessionController: SessionController
  }
}

/** Session Controller deployment policy. */
export interface Config {
  /** Moved to the `workspace-files` plugin; a value here fails configuration loading. */
  readonly nativeOpen?: never
  /** Positive integral milliseconds of list work before yielding between complete rows. */
  readonly listWorkSliceMs?: number
  /** Maximum hits requested per expanded continuation window in `session/searchStream`. Defaults to 100. */
  readonly searchExpandedLimit?: number
}

/** Deployment policy after schema defaults have been applied. */
type ResolvedConfig = Config & {
  readonly listWorkSliceMs: number
  readonly searchExpandedLimit: number
}

/** Host service backing the generated `ctx.remote.session` namespace. */
export class SessionController extends TypertRemoteService {
  static inject = [
    'agentDefaultModel',
    'agents',
    'agentLoop',
    'sessionPersistence',
    'attachments',
    'fileUploads',
    'llm',
    'remoteAccess',
    'sessions',
    'sessionProjections',
    'sessionQuery',
    'typert',
    'typertGateway',
    'workspaceRegistry',
  ]

  static Config: z<Config, ResolvedConfig> = z.object({
    nativeOpen: z.never().description('Moved to the workspace-files plugin configuration.'),
    listWorkSliceMs: z.natural().min(1).default(16),
    searchExpandedLimit: z.natural().min(1).max(1_000).default(100),
  })

  private historyController!: HistoryController
  private stateController!: StateController
  private webController!: WebController

  private agents!: ApiSessionAgentController
  private commands!: SessionCommandController
  private textCommands!: TextCommands
  private controlState!: SessionControlController
  private listState!: ApiSessionList
  private readonly listWorkSliceMs: number
  private readonly searchExpandedLimit: number
  private readonly updateOwner = nativeProfileOwner(this.ctx, 'sessionController', this)
  private updateActive = 0
  protected fenceForUpdate() { return this.updateOwner.fence(() => this.updateActive === 0 && this.promotions.size === 0 && this.agents.updateQuiet()) }
  /** Host-only proof of a legitimately blank selected native follow source.
   * Its existing queue owns the selected Session identity; a browser title,
   * draft, claimed layout or missing observer does not supply this proof. */
  protected observeBlankUpdateFollower(signal:AbortSignal){
    const follower=this.webController.observeUpdateFollower(signal)
    if(!follower||!follower.valid())return undefined
    const agent=this.ctx.agents.get(follower.sessionId),session=agent?.session
    if(!agent||!session)return undefined
    const valid=()=>{
      if(!follower.valid()||this.ctx.agents.get(follower.sessionId)!==agent||this.ctx.sessions.get(follower.sessionId)!==session||this.promotions.size!==0||!this.agents.updateQuiet())return false
      const boundary=this.ctx.agents.turnBoundaryOf(session)
      return boundary.openTurnStartSeq===null&&boundary.lastTurn===0
    }
    return valid()?Object.freeze({signal,valid}):undefined
  }
  /** Source-only native UI handoff, no host stop authorization. The global
   * profile ledger remains occupied until each original iterator returns. */
  protected fenceUiFollowersForUpdate() {
    const current = () => [...this.controlState.updateFollowers(), ...this.webController.updateFollowers()]
    const selected = current()
    let entered = false
    const own = this.updateOwner.fence(() => this.updateActive === (entered?0:selected.length) && this.promotions.size === 0 && this.agents.updateQuiet())
    const valid = () => own.valid()
    const quiet = () => {
      const now = current()
      return !entered && valid() && own.localQuiet() && selected.length > 0 && now.length === selected.length
        && selected.every(row => now.includes(row) && row.updateIdle())
    }
    return {
      sources: selected.map(row => row.updateSignal),
      valid, quiet, entered: () => entered,
      retire: (check: (signal:AbortSignal) => void) => {
        if (!quiet()) throw Error('PAIR_SESSION_UI_SOURCE_BUSY')
        for (const row of selected) {
          if (!valid() || !row.updateIdle()) throw Error('PAIR_SESSION_UI_SOURCE_CHANGED')
          row.retireUpdate(() => { check(row.updateSignal); entered = true })
        }
      },
      confirmRetired: () => entered && valid() && current().length === 0 && this.updateActive === 0 && this.promotions.size === 0 && this.agents.updateQuiet(),
      businessPermit: () => {
        const quiet=()=>entered&&valid()&&current().length===0&&this.updateActive===0&&this.promotions.size===0&&this.agents.updateQuiet()&&own.quiet()
        if(!quiet())throw Error('PAIR_SESSION_UI_SOURCE_NOT_RETIRED')
        return {valid,quiet,localQuiet:quiet,reopen:()=>{throw Error('PAIR_SESSION_UI_REOPEN_THROUGH_EXISTING_HANDOFF')}}
      },
      reopen: () => { if (entered) throw Error('PAIR_SESSION_UI_SOURCE_RETIRING'); own.reopen() },
      // Source-only planned cancellation opens NEW native subscribers; it
      // never pretends to reopen the ended original iterator.
      reopenAfterRetired: () => {
        if(!entered||!valid()||current().length!==0||this.updateActive!==0||this.promotions.size!==0||!this.agents.updateQuiet())throw Error('PAIR_SESSION_UI_SOURCE_NOT_RETIRED')
        own.reopen()
      },
    }
  }

  // Local count attributes actual controller activity; the same profile root
  // retain/release remains the authoritative lifetime across owner generations.
  private beginUpdateCall() {
    const release = this.updateOwner.enter()
    this.updateActive++
    return () => { this.updateActive--; release() }
  }
  private ownCall<T>(operation: () => T): T {
    const done = this.beginUpdateCall()
    let deferred = false
    try {
      const value = operation()
      if (value !== null && (typeof value === 'object' || typeof value === 'function') && typeof Reflect.get(value, 'then') === 'function') {
        deferred = true
        void Promise.resolve(value).then(done, done)
      }
      return value
    } finally { if (!deferred) done() }
  }
  private readonly promotions = new Set<Promise<void>>()

  /**
   * @param ctx - Host context containing the Session capability assembly.
   * @param config - list-scheduling deployment policy.
   */
  constructor(ctx: Context, config: Config) {
    super(ctx, 'sessionController', { namespace: 'session' })
    const resolved = SessionController.Config(config)
    this.listWorkSliceMs = resolved.listWorkSliceMs
    this.searchExpandedLimit = resolved.searchExpandedLimit
  }

  protected async [Service.init](): Promise<void> {
    const ctx = this.ctx
    ctx.typert.resources.register('session', { resolve: resolveSessionResource })
    this.agents = new ApiSessionAgentController(ctx, () => this.beginUpdateCall())
    this.agents.initialize()
    this.commands = new SessionCommandController(ctx, this.agents, process.cwd(), value => this.updateOwner.track(value))
    this.textCommands = new TextCommands(ctx,this.agents)
    // The ordinary Client always probes the existing native engine classifier.
    // Exact wire declarations are not execution permission: a missing optional
    // policy returns typed unavailable, and every dispatch checks its real
    // active policy/owner. Auto-generated stub descriptors would instead
    // poison ordinary Pi history with an invalid request shape.
    ctx.typert.register({package:textRemote.package,face:'host',schemas:[],invocations:textRemote.descriptors,model:{services:[],events:[],objects:[]}})
    ctx.typert.register({package:providerPreviewRemote.package,face:'host',schemas:[],invocations:providerPreviewRemote.descriptors,model:{services:[],events:[],objects:[]}})
    ctx.typert.register({package:executionCapabilityRemote.package,face:'host',schemas:[],invocations:executionCapabilityRemote.descriptors,model:{services:[],events:[],objects:[]}})
    ctx.effect(() => ctx.fileUploads.registerAgentResolver(async (sessionId) => {
      using lifetime = { [Symbol.dispose]: this.updateOwner.retain() }
      void lifetime
      await this.textCommands.rejectLegacyBound(ctx,sessionId)
      const result = await this.agents.resolveAgent(sessionId)
      if ('error' in result) throw result.error
      return result.agent
    }), 'session-controller: file-upload Agent resolver')
    this.controlState = new SessionControlController(ctx)
    // Registered before history so reverse-order teardown closes every
    // follower before waiting for already-admitted promotions.
    ctx.effect(() => async () => {
      await Promise.allSettled([...this.promotions])
    }, 'session-controller.promotions')
    // Assistant-stream observation must be live before the list read yields: an Agent's
    // opening frame arriving during that await would otherwise have no listener.
    this.historyController = new HistoryController(ctx)
    this.stateController = new StateController(ctx, this.historyController)
    this.webController = new WebController(ctx, this.historyController, (observation) => { this.promote(observation) })
    this.listState = new ApiSessionList(ctx, this.listWorkSliceMs, this.searchExpandedLimit)
    await this.commands.initialize()
    ctx.fiber.assertActive()
    await this.listState.initialize()
    ctx.fiber.assertActive()
    ctx.plugin(SessionMediaReferences)
    ctx.plugin(SessionSkillCatalog)
    // An archived Session, or a subagent descendant of one, runs no model step
    // until it is restored; what it still runs is stopped by the owners that
    // answer the Workspace registry's archive-admission events.
    ctx.plugin(ArchivedSessionGate)

    ctx.on('session/created', (session) => {
      ctx.emit('api-session/added', this.listState.summaryFor(session))
    })
    ctx.on('session/disposed', (session) => {
      ctx.emit('api-session/removed', session.id)
    })
    const publishAgentAvailability = ({ agent }: { agent: Agent }): undefined => {
      if (ctx.sessions.get(agent.id) === agent.session) {
        ctx.emit('api-session/added', this.listState.summaryFor(agent.session))
      }
    }
    ctx.on('agent/created', publishAgentAvailability)
    ctx.on('agent/disposed', publishAgentAvailability)
    ctx.on('agent/status', ({ agent, status }) => {
      ctx.emit('api-session/status', agent.id, status === 'running')
    })
    ctx.on('agent/error', ({ agent, error }) => {
      ctx.emit('api-session/error', agent.id, errorChain(error))
    })
    ctx.on('session/event', (session, event) => {
      if (event.type !== 'user/message' || event.data.source.kind !== 'user') return
      ctx.emit('api-session/activity', session.id, event.time)
    })
  }

  /**
   * Request background activation through the existing Session Agent controller.
   * @param observation - owned lease disposed by the background task; callers retain their own lease separately.
   */
  private promote(observation: SessionObservation): void {
    const sessionId = observation.header.id
    const done = this.updateOwner.retain()
    const task = (async () => {
      using ownedObservation = observation
      const result = await this.agents.resolveObservedAgent(ownedObservation)
      if ('error' in result) this.ctx.emit('api-session/error', sessionId, result.error.message)
    })().catch((error: unknown) => {
      this.ctx.logger.error(`session-controller: background activation for "${sessionId}" failed: ${errorChain(error)}`)
    })
    this.promotions.add(task)
    void task.finally(() => { this.promotions.delete(task); done() })
  }

  /**
   * Resolve or resume one ordinary Session for another Host API domain.
   * @param sessionId - Session identity whose Agent owns the operation.
   * @returns the live Agent or the stable Session-domain failure.
   */
  async resolveAgent(sessionId: SessionId): Promise<ApiSessionAgentResult> {
    return await this.ownCall(async () => {
      await this.textCommands.rejectLegacyBound(this.ctx,sessionId)
      return this.agents.resolveAgent(sessionId)
    })
  }

  /**
   * Read all visible Session rows without resuming an Agent.
   * @param _request - reserved empty list request.
   * @param signal - cancellation for persistence reads and summary generation.
   * @returns visible Session summaries ordered by activity.
   */
  @Remote('list')
  async list(_request: SessionListRequest, signal: AbortSignal): Promise<SessionListValue> {
    return await this.ownCall(async () => {
      const items = await this.listState.list(signal)
      return { items: items.filter(item => this.ctx.remoteAccess.allows({ kind: 'session', id: item.sessionId })) }
    })
  }

  /**
   * Stream ranked Session search hits as the index finds them, without resuming an Agent. A
   * non-owner receives only the hits whose Session `allows()` admits; `hasMore` describes the
   * bounded result before that filtering.
   * @param request - search text, archived-Session choice, and follow-up `expanded`, `seen`, and `continuation` options.
   * @param signal - cancellation owned by the Remote stream carrier.
   * @returns authorized `matches` batches followed by one `done` frame.
   */
  @Remote({ mode: 'stream' })
  async *searchStream(request: SessionSearchStreamRequest, signal: AbortSignal): AsyncIterable<SessionSearchFrame> {
    using lifetime = { [Symbol.dispose]: this.beginUpdateCall() }
    void lifetime
    for await (const frame of this.listState.searchStream(request, signal)) {
      if (frame.type === 'done') {
        yield frame
        continue
      }
      const items = frame.items.filter(item => this.ctx.remoteAccess.allows({ kind: 'session', id: item.sessionId }))
      if (items.length > 0) yield { type: 'matches', items }
    }
  }

  /**
   * Create one ordinary Session for a new conversation, reusing the named blank Session while it is reusable.
   * @param request - optional blank Session to reuse, location, and Agent preset.
   * @returns the created or reused Session identity and its preset when configured.
   */
  // These exact handwritten strict wire endpoints register in the same
  // native Typert registry during init. The upstream generator only owns
  // decorated methods: don't generate duplicate or fallback descriptors.
  protected discoverText(request:FixtureSelection):TextDiscovery{
    return this.ownCall(() => {
      return this.textCommands.discover(this.ctx,request)
    })
  }
  protected createText(request:TextCreate,signal:AbortSignal):Promise<TextTarget>{
    return this.ownCall(() => {
      return this.textCommands.create(this.ctx,request,signal)
    })
  }
  protected submitText(request:TextRequest,signal:AbortSignal):Promise<TextResult>{
    return this.ownCall(() => {
      return this.textCommands.submit(this.ctx,request,signal)
    })
  }
  protected capabilityText(request:TextTarget,signal:AbortSignal):Promise<TextCapability>{
    return this.ownCall(() => {
      return this.textCommands.capability(this.ctx,request,signal)
    })
  }
  protected executionCapability(request:TextTarget,signal:AbortSignal):Promise<ExecutionCapability>{
    return this.ownCall(() => {
      return this.textCommands.executionCapability(this.ctx,request,signal)
    })
  }
  protected historyText(request:TextTarget,signal:AbortSignal):Promise<TextHistory>{
    return this.ownCall(() => {
      return this.textCommands.history(this.ctx,request,signal) as Promise<TextHistory>
    })
  }
  protected async *followText(request:TextTarget,signal:AbortSignal):AsyncIterable<TextHistory>{
    using lifetime = { [Symbol.dispose]: this.beginUpdateCall() }
    void lifetime
    yield* this.textCommands.follow(this.ctx,request,signal) as AsyncIterable<TextHistory>
  }
  protected cancelText(request:Readonly<{sessionId:SessionId;requestId:string}&FixtureSelection>):Readonly<{requested:true}>{
    return this.ownCall(() => {
      return this.textCommands.cancel(this.ctx,request)
    })
  }

  protected discoverProviderPreviewText(request:Readonly<{contractVersion?:2|3|4|5|6|7|8}>,signal:AbortSignal){
    return this.ownCall(() => this.textCommands.discoverPreview(this.ctx,signal,request.contractVersion))
  }
  protected capabilityProviderPreviewText(request:{sessionId:SessionId},signal:AbortSignal){
    return this.ownCall(() => {
      return this.textCommands.capabilityPreview(this.ctx,request.sessionId,signal)
    })
  }
  protected createProviderPreviewText(request:{provider:'opencode-go';model:string;contractVersion?:2|3|4|5|6|7|8;workspaceId:import('@deepseek-ai/dsh-workspace').WorkspaceId},signal:AbortSignal){
    return this.ownCall(() => this.textCommands.create(this.ctx,{...request,engine:'copilot-sdk',qualification:request.contractVersion===8?'provider-native-system-tool-errors':request.contractVersion===7?'provider-native-system-tools':request.contractVersion===6?'provider-native-system':request.contractVersion===5?'provider-native-context':request.contractVersion===4?'provider-general-tools':request.contractVersion===3?'provider-general-text':'provider-text-preview'},signal))
  }
  protected submitProviderPreviewText(request:{sessionId:SessionId;contractVersion?:2|3|4|5|6|7|8;requestId:string;text:string},signal:AbortSignal){
    return this.ownCall(() => this.textCommands.submit(this.ctx,{...request,qualification:request.contractVersion===8?'provider-native-system-tool-errors':request.contractVersion===7?'provider-native-system-tools':request.contractVersion===6?'provider-native-system':request.contractVersion===5?'provider-native-context':request.contractVersion===4?'provider-general-tools':request.contractVersion===3?'provider-general-text':'provider-text-preview'},signal))
  }
  protected historyProviderPreviewText(request:{sessionId:SessionId;contractVersion?:2|3|4|5|6|7|8},signal:AbortSignal){
    return this.ownCall(() => this.textCommands.history(this.ctx,{...request,qualification:request.contractVersion===8?'provider-native-system-tool-errors':request.contractVersion===7?'provider-native-system-tools':request.contractVersion===6?'provider-native-system':request.contractVersion===5?'provider-native-context':request.contractVersion===4?'provider-general-tools':request.contractVersion===3?'provider-general-text':'provider-text-preview'},signal) as Promise<ProviderPreviewHistory>)
  }
  protected async *followProviderPreviewText(request:{sessionId:SessionId;contractVersion?:2|3|4|5|6|7|8},signal:AbortSignal){
    using lifetime = { [Symbol.dispose]: this.beginUpdateCall() }
    void lifetime
    yield* this.textCommands.follow(this.ctx,{...request,qualification:request.contractVersion===8?'provider-native-system-tool-errors':request.contractVersion===7?'provider-native-system-tools':request.contractVersion===6?'provider-native-system':request.contractVersion===5?'provider-native-context':request.contractVersion===4?'provider-general-tools':request.contractVersion===3?'provider-general-text':'provider-text-preview'},signal) as AsyncIterable<ProviderPreviewHistory>
  }
  protected cancelProviderPreviewText(request:{sessionId:SessionId;contractVersion?:2|3|4|5|6|7|8;requestId:string}){
    return this.ownCall(() => this.textCommands.cancel(this.ctx,{...request,qualification:request.contractVersion===8?'provider-native-system-tool-errors':request.contractVersion===7?'provider-native-system-tools':request.contractVersion===6?'provider-native-system':request.contractVersion===5?'provider-native-context':request.contractVersion===4?'provider-general-tools':request.contractVersion===3?'provider-general-text':'provider-text-preview'}))
  }

  @Remote('create')
  async create(request: SessionCreateRequest): Promise<SessionCreateValue> {
    return await this.ownCall(async () => {
      await this.textCommands.rejectLegacyBound(this.ctx,request.sessionId)
      return this.commands.create(request)
    })
  }

  /**
   * Select one Session-local model after explicitly resuming the Session; save the default in the background.
   * @param request - Session identity and requested model selection.
   * @returns the normalized selection installed for the Session, without waiting for default persistence.
   */
  @Remote('selectModel')
  async selectModel(request: SessionSelectModelRequest): Promise<SessionSelectModelValue> {
    return await this.ownCall(async () => {
      await this.textCommands.rejectLegacyBound(this.ctx,request.sessionId)
      return this.commands.selectModel(request)
    })
  }

  /**
   * Rename one Session after explicitly resuming it.
   * @param request - Session identity and proposed title.
   * @returns the accepted title and durable event sequence.
   */
  @Remote('rename')
  async rename(request: SessionRenameRequest): Promise<SessionRenameValue> {
    return await this.ownCall(async () => {
      const bound=await this.textCommands.renameReceiptTitle(this.ctx,request.sessionId,request.title)
      if(bound)return bound
      await this.textCommands.rejectLegacyBound(this.ctx,request.sessionId)
      return this.commands.rename(request)
    })
  }

  /**
   * Fork one cold-readable exact event prefix into a new Session. An omitted
   * boundary selects the latest completed-turn prefix; an open cut receives
   * synthetic fork closers.
   * @param request - source Session, optional exact inclusive event boundary, and migration preflight choice.
   * @returns the new Session identity.
   */
  @Remote('fork')
  async fork(request: SessionForkRequest): Promise<SessionForkValue> {
    return await this.ownCall(async () => {
      await this.textCommands.rejectLegacyBound(this.ctx,request.sessionId)
      return this.commands.fork(request)
    })
  }

  /**
   * Fork one Session into a live child for another Host API domain: observe the
   * source without resuming it, let `plan` choose the cut, child header fields,
   * and setup hooks, store the child, publish its Agent composed from the
   * source's Agent preset, and attach it to the source's Workspace.
   * @param sessionId - source Session.
   * @param plan - inspects the observed source and returns its fork; a refusal is thrown as a `RemoteError`.
   * @returns the new Session identity.
   * @throws {RemoteError} `session/not-found`, whatever `plan` throws, `session/fork-unavailable` when no stored
   *   event satisfies the cut, the `agent-preset/*` refusal of the source's Agent preset, `gateway/internal`, or
   *   `session/workspace-attach-failed` once the child is published.
   */
  async forkSession(sessionId: SessionId, plan: ForkPlanner): Promise<SessionForkValue> {
    return await this.ownCall(async () => {
      await this.textCommands.rejectLegacyBound(this.ctx,sessionId)
      return this.commands.forkSession(sessionId, plan)
    })
  }

  /**
   * Admit one prompt after explicitly resuming its Session.
   * @param request - Session identity, prompt content, source metadata, and delivery mode.
   * @param signal - caller cancellation before prompt admission begins.
   * @returns acknowledgement that the Agent accepted the prompt.
   */
  @Remote('prompt')
  async prompt(request: SessionPromptRequest, signal: AbortSignal): Promise<SessionPromptValue> {
    return await this.ownCall(async () => {
      await this.textCommands.rejectLegacyBound(this.ctx,request.sessionId)
      signal.throwIfAborted()
      if (request.content.length > 0 && !hasPromptContent(request.content)) {
        throw new RemoteError('gateway/bad-request', 'prompt content must include non-whitespace text or an attachment', {})
      }
      const clientTimeZone = request.clientTimeZone === undefined
        ? undefined
        : canonicalClientTimeZone(request.clientTimeZone)
      if (request.clientTimeZone !== undefined && clientTimeZone === undefined) {
        throw new RemoteError(
          'session/invalid-time-zone',
          'clientTimeZone must be UTC or a valid IANA Area/Location name',
          { value: request.clientTimeZone },
        )
      }
      // The caller is recorded only when it is not the owner, so owner messages keep their exact source.
      const principal = principalOf(this.ctx.invocation)
      const source: MessageSource = {
        kind: request.content.length === 0 ? 'retry' : 'user',
        rpcId: request.requestId,
        ...(clientTimeZone === undefined ? {} : { clientTimeZone }),
        ...(principal === undefined ? {} : { principal }),
      }
      return this.commands.prompt(request, source)
    })
  }

  /**
   * Read one image from the attachment store after gateway authorization.
   * @param request - image reference and gateway permission scope; Session existence is not checked.
   * @returns the durable attachment reference and base64-encoded bytes.
   */
  @Remote('attachment')
  async attachment(request: SessionAttachmentRequest): Promise<SessionAttachmentValue> {
    return await this.ownCall(async () => {
      await this.textCommands.rejectLegacyBound(this.ctx,request.sessionId)
      return this.commands.attachment(request)
    })
  }

  /**
   * Mutate one still-pending queue occurrence, resuming a cold Agent first.
   * @param request - Session, queue item, and requested mutation.
   * @returns acknowledgement that the queue mutation was applied.
   */
  @Remote('updateQueue')
  async updateQueue(request: SessionUpdateQueueRequest): Promise<SessionUpdateQueueValue> {
    return await this.ownCall(async () => {
      await this.textCommands.rejectLegacyBound(this.ctx,request.sessionId)
      return this.commands.updateQueue(request)
    })
  }

  /**
   * Wake an idle Agent to consume its already-pending inbox in original order, resuming a cold Agent first.
   * @param request - target Session.
   * @returns acknowledgement that queue resumption was admitted.
   */
  @Remote('resumeQueue')
  async resumeQueue(request: SessionResumeQueueRequest): Promise<SessionResumeQueueValue> {
    return await this.ownCall(async () => {
      await this.textCommands.rejectLegacyBound(this.ctx,request.sessionId)
      return this.commands.resumeQueue(request)
    })
  }

  /**
   * Cancel one active Agent turn without dropping its pending inbox.
   * @param request - Session whose active Agent turn is cancelled.
   * @returns acknowledgement that cancellation was requested.
   */
  @Remote('cancel')
  cancel(request: SessionCancelRequest): SessionCancelValue {
    return this.ownCall(() => {
      if((this.ctx.agents.get(request.sessionId) as NativeTextAgent|undefined)?.textTurn)throw new RemoteError('gateway/bad-request','PAIR_TEXT_LEGACY_COMMAND_UNSUPPORTED',{})
      return this.commands.cancel(request)
    })
  }

  /**
   * Read one cold-safe, message-aligned Session history page.
   * @param request - durable address, optional fixed cut, backward cursor, and page budget.
   * @param signal - cancellation for persistence reads.
   * @returns one chronological page with its inclusive cursor.
   */
  @Remote
  async events(request: SessionPageRequest, signal: AbortSignal): Promise<SessionEventsPage> {
    return await this.ownCall(async () => {
      await this.textCommands.rejectLegacyBound(this.ctx,request.address.kind==='session'?request.address.sessionId:request.address.childSessionId)
      return this.historyController.events(request, signal)
    })
  }

  /**
   * Subscribe to Session events without reading a snapshot.
   * @param request - Session address.
   * @param signal - subscription cancellation.
   * @returns readiness and subsequent events, without a snapshot.
   */
  @Remote({ mode: 'stream' })
  async *observeEvent(request: SessionObserveEventRequest, signal: AbortSignal): AsyncIterable<SessionEventFrame> {
    using lifetime = { [Symbol.dispose]: this.beginUpdateCall() }
    void lifetime
    await this.textCommands.rejectLegacyBound(this.ctx,request.address.kind==='session'?request.address.sessionId:request.address.childSessionId)
    yield* this.historyController.observeEvent(request, signal)
  }

  /**
   * Subscribe to Session projection changes.
   * @param request - target Session.
   * @param signal - subscription cancellation.
   * @returns readiness followed by one projection change frame per driven event.
   */
  @Remote({ mode: 'stream' })
  async *observeProjections(request: SessionProjectionsRequest, signal: AbortSignal): AsyncIterable<SessionProjectionFrame> {
    using lifetime = { [Symbol.dispose]: this.beginUpdateCall() }
    void lifetime
    await this.textCommands.rejectLegacyBound(this.ctx,request.sessionId)
    yield* this.historyController.observeProjections(request, signal)
  }

  /**
   * Read passive Session state.
   * @param request - target Session.
   * @param signal - read cancellation.
   * @returns current passive state.
   */
  @Remote
  async state(request: SessionStateRequest, signal: AbortSignal): Promise<SessionState> {
    return await this.ownCall(async () => {
      await this.textCommands.rejectLegacyBound(this.ctx,request.sessionId)
      return this.stateController.state(request, signal)
    })
  }

  /**
   * Subscribe to complete Session state replacements.
   * @param request - target Session.
   * @param signal - subscription cancellation.
   * @returns complete passive state replacements.
   */
  @Remote({ mode: 'stream' })
  async *observeState(request: SessionStateRequest, signal: AbortSignal): AsyncIterable<SessionState> {
    using lifetime = { [Symbol.dispose]: this.beginUpdateCall() }
    void lifetime
    await this.textCommands.rejectLegacyBound(this.ctx,request.sessionId)
    yield* this.stateController.observeState(request, signal)
  }

  /**
   * Wait for Session quiescence or pending input with bounded assistant output.
   * @param request - Session, wait bounds and output window.
   * @param signal - caller cancellation.
   * @returns stopping state and bounded assistant output.
   */
  @Remote
  async wait(request: SessionWaitRequest, signal: AbortSignal): Promise<SessionWaitValue> {
    return await this.ownCall(async () => {
      await this.textCommands.rejectLegacyBound(this.ctx,request.sessionId)
      return this.stateController.wait(request, signal)
    })
  }

  /**
   * Follow one Session log from its opening or resume cursor.
   * @param request - durable address and last committed sequence already held by the caller.
   * @param signal - cancellation owned by the Remote stream carrier.
   * @returns a complete opening snapshot followed by gap-free durable event
   *   frames and optional cursorless assistant-stream frames.
   */
  @Remote({ mode: 'stream' })
  async *follow(request: SessionFollowRequest, signal: AbortSignal): AsyncIterable<SessionFollowFrame> {
    using lifetime = { [Symbol.dispose]: this.beginUpdateCall() }
    void lifetime
    await this.textCommands.rejectLegacyBound(this.ctx,request.address.kind==='session'?request.address.sessionId:request.address.childSessionId)
    yield* this.webController.follow(request, signal)
  }

  /**
   * Read exact projections, returning cached hints only when migration is required.
   * @param request - Session whose current values are required.
   * @param signal - cancellation for the Session read.
   * @returns a sequenced baseline, cached hints when migration is deferred, or null when absent.
   */
  @Remote('projections')
  async projections(request: SessionProjectionsRequest, signal: AbortSignal): Promise<SessionProjectionsValue> {
    return await this.ownCall(async () => {
      await this.textCommands.rejectLegacyBound(this.ctx,request.sessionId)
      return this.historyController.projections(request, signal)
    })
  }

  /**
   * Stream a complete live-control baseline followed by replacement frames.
   * @param signal - cancellation owned by the Remote stream carrier.
   * @returns one complete baseline followed by live replacement frames.
   */
  @Remote({ mode: 'stream' })
  async *control(signal: AbortSignal): AsyncIterable<SessionControlFrame> {
    using lifetime = { [Symbol.dispose]: this.beginUpdateCall() }
    void lifetime
    for await (const frame of this.controlState.control(signal)) {
      switch (frame.type) {
        case 'baseline': {
          const projections = Object.fromEntries(Object.entries(frame.value.projections)
            .filter(([sessionId]) => this.ctx.remoteAccess.allows({ kind: 'session', id: sessionId as SessionId })))
          yield { type: 'baseline', value: { ...frame.value, projections } }
          break
        }
        case 'projection':
          if (this.ctx.remoteAccess.allows({ kind: 'session', id: frame.sessionId })) yield frame
          break
        /* v8 ignore next -- closed control-frame union. */
        default:
          assertNever(frame)
      }
    }
  }
}

export default SessionController
