import {nativeProfileOwner, originalNativeOwner} from './native-profile-use.ts'
/**
 * Log-backed session title service, deterministic fallback, and provider contract.
 * @module @deepseek-ai/dsh-session-title
 */

import { Context, FiberState, Service, symbols, type Fiber } from '@deepseek-ai/cordis'
import z from '@deepseek-ai/schemastery'
import { z as zod } from 'zod'
import type { ZodType } from 'zod'
import type { Branded } from '@deepseek-ai/dsh-brand'
import { extractTextContent } from '@deepseek-ai/dsh-llm/message'
import { isAgentLoopRequest } from '@deepseek-ai/dsh-llm'
import type { GenerateOptions } from '@deepseek-ai/dsh-llm'
import { assertNever, deepFreeze } from '@deepseek-ai/dsh-util-values'
import type {
  Session,
  SessionEvent,
} from '@deepseek-ai/dsh-session'
import { SessionSeq } from '@deepseek-ai/dsh-session'
import type {} from '@deepseek-ai/dsh-session-projection'
import type { ProjectionDefinition, ProjectionHandle } from '@deepseek-ai/dsh-session-projection'
import type {} from '@deepseek-ai/dsh-agent'
export type {
  SessionTitleEventData,
  SessionTitleModelIdentity,
  SessionTitleSnapshot,
  SessionTitleSource,
  SessionTitleUserMessage,
  TitleProjection,
} from './types.ts'
import { fallbackSessionTitle, normalizeSessionTitle } from './normalize.ts'
import type {
  SessionTitleEventData,
  SessionTitleModelIdentity,
  SessionTitleSnapshot,
  SessionTitleSource,
  SessionTitleUserMessage,
  TitleInputState,
  TitleProjection,
} from './types.ts'

/** Identifies one session-title provider registration. */
export type SessionTitleProviderId = Branded<'SessionTitleProviderId'>

/**
 * Brand a raw provider id.
 * @param id - stable non-empty provider identifier supplied by a plugin.
 * @returns the same string with the session-title provider brand.
 */
export function SessionTitleProviderId(id: string): SessionTitleProviderId {
  return id as SessionTitleProviderId
}

export { fallbackSessionTitle, normalizeSessionTitle, truncateTitleUtf8 } from './normalize.ts'

/** Required deterministic fallback and accepted-title limits. */
export interface Config {
  /** Maximum whitespace-delimited words in the built-in fallback. */
  readonly fallbackMaxWords: number
  /** Maximum UTF-8 bytes in the built-in fallback. */
  readonly fallbackMaxBytes: number
  /** Maximum UTF-8 bytes in any accepted title. */
  readonly maxTitleBytes: number
}

declare module '@deepseek-ai/cordis' {
  interface Context {
    sessionTitle: SessionTitleService
  }
}

declare module '@deepseek-ai/dsh-session/types' {
  interface SessionEventMap {
    /**
     * Latest-wins session title snapshot. Log-only: it never enters the model
     * surface or derived history.
     */
    'session/title': SessionTitleEventData
  }
}

/**
 * Rejection of an explicit user title whose text normalizes to empty — the
 * one {@link SessionTitleService.rename} failure that blames the input.
 * Callers translating rename failures onto a wire (`title-invalid`) narrow on
 * this class; liveness and disposal failures stay plain `Error`s.
 */
export class SessionTitleInvalidError extends Error {
  override readonly name = 'SessionTitleInvalidError'
}

/** Automatic generation cadence owned by a registered provider. */
export type SessionTitleAutomaticMode = 'first-prompt' | 'all-prompts'

/** Immutable input supplied to one title-provider call. */
export interface SessionTitleProviderRequest {
  /** Exact host-owned auxiliary audit before native model wire. Only receipt-bound service work supplies it. */
  readonly publishReceiptTitleRequest?:(data:ReceiptTitleAudit,signal:AbortSignal)=>Promise<void>
  /** Live session being titled. */
  readonly session: Session
  /** All eligible human messages through this generation revision. */
  readonly messages: readonly SessionTitleUserMessage[]
  /** Exact current logged main-request route, when one has been recorded. */
  readonly route?: SessionTitleModelIdentity
  /**
   * Latest accepted title captured at invocation, including an accepted
   * fallback whose event may follow the last eligible message. Absent before
   * any title is accepted. The provider decides whether and how to use it.
   */
  readonly currentTitle?: SessionTitleSnapshot
  /** Cancellation for supersession, disposal, timeout composition, or the explicit caller. */
  readonly signal: AbortSignal
}

/** Provider output before service-owned normalization and log acceptance. */
export interface SessionTitleProviderResult {
  /** Proposed title text. */
  readonly title: string
  /** Exact seqs from `request.messages` used by this result. */
  readonly messageSeqs: readonly SessionSeq[]
  /** Auxiliary LLM route, when generation used a model. */
  readonly model?: SessionTitleModelIdentity
}

/** One optional asynchronous title implementation registered with the service. */
export interface SessionTitleProvider {
  /** Stable id of the provider recorded with the title. */
  readonly id: SessionTitleProviderId
  /** When new human prompts start automatic generation. */
  readonly automatic: SessionTitleAutomaticMode
  /**
   * Produce one title revision.
   * @param request - message snapshot, current title, current route, session, and cancellation.
   * @returns proposed title plus exact input seqs and the optional provider/model route used to generate it.
   */
  generate(request: SessionTitleProviderRequest): Promise<SessionTitleProviderResult>
}

/** Extract one eligible human text message from a session event. */
function sessionTitleUserMessageOf(event: SessionEvent): SessionTitleUserMessage | undefined {
  if (event.type !== 'user/message' || event.data.source.kind !== 'user') return undefined
  const content = event.data.content
  const text = extractTextContent(content, { separator: '\n' })
  if (normalizeSessionTitle(text, Number.MAX_SAFE_INTEGER).length === 0) return undefined
  return { seq: event.seq, text }
}
/** Defensive copy of a logged title source (the snapshot must not alias log-owned objects). */
function copySessionTitleSource(source: SessionTitleSource): SessionTitleSource {
  switch (source.kind) {
    case 'fallback': return { kind: 'fallback' }
    case 'provider': return {
      kind: 'provider',
      provider: source.provider,
      ...(source.model === undefined ? {} : { model: { ...source.model } }),
    }
    case 'user': return { kind: 'user' }
    /* v8 ignore next -- closed-union exhaustiveness guard */
    default: return assertNever(source, 'SessionTitleSource')
  }
}

/** Service-owned resolved limits. */
interface ResolvedConfig {
  readonly fallbackMaxWords: number
  readonly fallbackMaxBytes: number
  readonly maxTitleBytes: number
}

/** One exact provider registration generation. */
interface ProviderRegistration {
  readonly provider: SessionTitleProvider
  readonly active: Set<Promise<unknown>>
  closing: boolean
}

/** Automatic work waiting for the matching main-request header. */
type ReceiptTitleTerminal={readonly attemptId:string;readonly throughSeq:SessionSeq;readonly route:SessionTitleModelIdentity}
type ReceiptTitleAudit={readonly titleProvider:string;readonly messageSeqs:SessionSeq[];readonly route:SessionTitleModelIdentity;readonly system:string;readonly messages:unknown[];readonly maxTokens:number;readonly reasoningEffort?:string}
type ReceiptTitleMode='automatic'|'rename'|'refresh'
type ReceiptTitlePublication={readonly type:'session/title'|'session/title-llm-request';readonly data:SessionTitleEventData|ReceiptTitleAudit;readonly mode:ReceiptTitleMode;readonly previousTitleSeq:number|null;readonly terminalAttemptId:string|null;readonly signal?:AbortSignal}
const receiptTitlePublications=new WeakMap<object,{owner:object;session:Session;publication:ReceiptTitlePublication}>()
const originalTitleOwner=(owner:object):object=>Reflect.get(owner,symbols.original)??owner
interface ReceiptTitleStore {
  isReceiptBoundTitle(session:Session,requester:object):boolean
  takeReceiptTitleTerminal(session:Session,claim:object,requester:object):ReceiptTitleTerminal
  appendReceiptTitle(session:Session,requester:object,claim:object):Promise<void>
}

/** Module-private mint: no callable Service method accepts arbitrary audit data. */
async function publishTitleClaim(owner:SessionTitleService,store:ReceiptTitleStore|undefined,session:Session,type:ReceiptTitlePublication['type'],data:ReceiptTitlePublication['data'],mode:ReceiptTitleMode,previousTitleSeq:number|null,terminalAttemptId?:string,signal?:AbortSignal):Promise<void>{
  if(!store)throw new Error('native title owner missing')
  signal?.throwIfAborted()
  const claim=Object.freeze({})
  receiptTitlePublications.set(claim,{owner:originalTitleOwner(owner),session,publication:Object.freeze({type,data:deepFreeze(structuredClone(data)),mode,previousTitleSeq,terminalAttemptId:terminalAttemptId??null,...signal?{signal}:{}})})
  try{await store.appendReceiptTitle(session,owner,claim)}finally{receiptTitlePublications.delete(claim)}
}

interface PendingAutomaticWork {
  readonly registration: ProviderRegistration
  readonly revision: number
  readonly throughSeq: SessionSeq
  readonly terminalAttemptId?:string
}

/** Provider call currently allowed to commit for one session. */
interface ActiveProviderWork extends PendingAutomaticWork {
  readonly controller: AbortController
  readonly signal: AbortSignal
}

/** Mutable concurrency state scoped to one live session. */
interface SessionTitleWorkState {
  revision: number
  fallback?: Promise<SessionTitleSnapshot | undefined>
  pending?: PendingAutomaticWork
  active?: ActiveProviderWork
}

/** Validate one positive integer configuration field. */
function assertPositiveInteger(name: keyof Config, value: number): void {
  if (!Number.isInteger(value) || value <= 0) {
    throw new Error(`session-title: ${name} must be a positive integer`)
  }
}

/**
 * Convert title projection state into an immutable snapshot.
 * @param state - the title unit's folded state.
 * @returns the immutable snapshot.
 */
function titleSnapshotFromState(state: TitleProjection): SessionTitleSnapshot {
  return deepFreeze({
    title: state.title,
    messageSeqs: [...state.messageSeqs],
    source: copySessionTitleSource(state.source),
    eventSeq: state.eventSeq,
    updatedAt: state.updatedAt,
  })
}

const EMPTY_TITLE_INPUT: TitleInputState = { first: null, count: 0, lastSeq: null }

const sessionSeqSchema: ZodType<SessionSeq> = zod.number().int().nonnegative().max(Number.MAX_SAFE_INTEGER).transform(SessionSeq)

const sessionTitleUserMessageSchema: ZodType<SessionTitleUserMessage> = zod.object({
  seq: sessionSeqSchema,
  text: zod.string(),
}).strict()

const titleInputStateSchema: ZodType<TitleInputState> = zod.object({
  first: sessionTitleUserMessageSchema.nullable(),
  count: zod.number().int().nonnegative(),
  lastSeq: sessionSeqSchema.nullable(),
}).strict().superRefine((state, context) => {
  const empty = state.first === null && state.lastSeq === null && state.count === 0
  const populated = state.first !== null
    && state.lastSeq !== null
    && state.count > 0
    && state.first.seq <= state.lastSeq
  if (!empty && !populated) {
    context.addIssue({
      code: 'custom',
      message: 'title input state must pair its count with first and last message seqs',
    })
  }
})

/**
 * Collect eligible human text messages from a session log, in seq order.
 * The full eligible prefix is only materialized for one provider generation,
 * so it is scanned from the log at execution time rather than retained by
 * the O(1) `titleInput` projection.
 * @param events - the session event log.
 * @param throughSeq - optional inclusive upper seq bound.
 * @returns eligible messages with exact source seqs.
 */
function collectSessionTitleMessages(
  events: readonly SessionEvent[],
  throughSeq?: SessionSeq,
): SessionTitleUserMessage[] {
  const messages: SessionTitleUserMessage[] = []
  for (const event of events) {
    if (throughSeq !== undefined && event.seq > throughSeq) break
    const message = sessionTitleUserMessageOf(event)
    if (message !== undefined) messages.push(message)
  }
  return messages
}

const titleViewSchema: ZodType<string | null> = zod.string().min(1).nullable()

const sessionTitleModelIdentitySchema: ZodType<SessionTitleModelIdentity> = zod.object({
  provider: zod.string().min(1),
  model: zod.string().min(1),
}).strict()

const sessionTitleSourceSchema: ZodType<SessionTitleSource> = zod.discriminatedUnion('kind', [
  zod.object({ kind: zod.literal('fallback') }).strict(),
  zod.object({
    kind: zod.literal('provider'),
    provider: zod.string().min(1).transform(SessionTitleProviderId),
    model: sessionTitleModelIdentitySchema.optional(),
  }).strict().transform(({ kind, provider, model }): SessionTitleSource => ({
    kind,
    provider,
    ...(model === undefined ? {} : { model }),
  })),
  zod.object({ kind: zod.literal('user') }).strict(),
])

const sessionTitleSnapshotSchema: ZodType<SessionTitleSnapshot | null> = zod.object({
  title: zod.string().min(1),
  messageSeqs: zod.array(sessionSeqSchema),
  source: sessionTitleSourceSchema,
  eventSeq: sessionSeqSchema,
  updatedAt: zod.number(),
}).strict().nullable().transform(snapshot => (snapshot === null ? null : titleSnapshotFromState(snapshot)))

/** Latest logged title text and its client view. */
export const titleProjectionDefinition = {
  key: 'title',
  stateVersion: 1,
  stateSchema: titleViewSchema,
  init: () => null,
  apply: (state, event) => (event.type === 'session/title'
    ? event.data.title
    : state),
  wire: {
    viewSchema: titleViewSchema,
    view: state => state,
  },
} satisfies ProjectionDefinition<'title', string | null>

/** Host-only latest title snapshot, kept current without rescanning the session log. */
const titleSnapshotProjectionDefinition = {
  key: 'titleSnapshot',
  stateVersion: 1,
  stateSchema: sessionTitleSnapshotSchema,
  init: () => null,
  apply: (state, event) => (event.type === 'session/title'
    ? titleSnapshotFromState({
      title: event.data.title,
      messageSeqs: event.data.messageSeqs,
      source: event.data.source,
      eventSeq: event.seq,
      updatedAt: event.time,
    })
    : state),
} satisfies ProjectionDefinition<'titleSnapshot', SessionTitleSnapshot | null>

/**
 * Fold the latest logged title without consulting mutable metadata.
 * @param events - live or persisted session log.
 * @returns the latest immutable title snapshot, or `undefined`.
 */
export function foldSessionTitle(events: readonly SessionEvent[]): SessionTitleSnapshot | undefined {
  const event = events.findLast(item => item.type === 'session/title')
  if (event === undefined) return undefined
  return titleSnapshotFromState({
    title: event.data.title,
    messageSeqs: event.data.messageSeqs,
    source: event.data.source,
    eventSeq: event.seq,
    updatedAt: event.time,
  })
}

/** Log-backed title fold plus asynchronous fallback generation. */
export class SessionTitleService extends Service {
  private readonly updateOwner=nativeProfileOwner(this.ctx,'sessionTitle',this)
  private updateRegistrationSource: object|undefined
  protected updateProviderSource(){return this.updateRegistrationSource}
  protected fenceForUpdate(){
    return this.updateOwner.fence(()=>this.inFlight.size===0&&(!this.registration||this.registration.active.size===0&&!this.registration.closing)&&[...this.work.values()].every(row=>!row.pending&&!row.active))
  }
  static inject = ['sessions', 'sessionProjections', 'agents']
  static Config: z<Config> = z.object({
    fallbackMaxWords: z.number().step(1).min(1).required(),
    fallbackMaxBytes: z.number().step(1).min(1).required(),
    maxTitleBytes: z.number().step(1).min(1).required(),
  })

  private titleInputProjectionHandle!: ProjectionHandle<TitleInputState>
  private titleSnapshotProjectionHandle!: ProjectionHandle<SessionTitleSnapshot | null>
  private readonly config: ResolvedConfig
  private readonly ownerFiber: Fiber
  private registration: ProviderRegistration | undefined
  private readonly work = new Map<Session, SessionTitleWorkState>()
  private readonly lifetime = new AbortController()
  private readonly inFlight = new Set<Promise<unknown>>()

  constructor(ctx: Context, config: Config) {
    super(ctx, 'sessionTitle')
    this.ownerFiber = ctx.fiber
    const candidate: unknown = config
    if (candidate === null || typeof candidate !== 'object') {
      throw new Error('session-title: configuration is required')
    }
    const value = candidate as Config
    assertPositiveInteger('fallbackMaxWords', value.fallbackMaxWords)
    assertPositiveInteger('fallbackMaxBytes', value.fallbackMaxBytes)
    assertPositiveInteger('maxTitleBytes', value.maxTitleBytes)
    if (value.fallbackMaxBytes > value.maxTitleBytes) {
      throw new Error('session-title: fallbackMaxBytes must not exceed maxTitleBytes')
    }
    this.config = deepFreeze({ ...value })
  }

  protected async [Service.init](): Promise<void> {
    const ctx = this.ctx
    ctx.effect(() => async () => {
      this.lifetime.abort(new Error('session-title service disposed'))
      if (this.registration !== undefined) this.registration.closing = true
      this.registration = undefined
      for (const state of this.work.values()) {
        delete state.pending
        state.active?.controller.abort(new Error('session-title service disposed'))
      }
      await this.drain(this.inFlight)
      this.work.clear()
    }, 'sessionTitle lifecycle')

    // oxlint-disable-next-line typescript/no-misused-promises -- session/event reports rejected observer promises without awaiting them.
    ctx.on('session/event', (session, event) => {
      switch (event.type) {
        case 'user/message':
          { const release=this.updateOwner.retain();try{return this.updateOwner.track(this.onUserMessage(session,event))}finally{release()} }
        case 'request/header':
          this.onRequestHeader(session, event)
          break
        default:
          break
      }
    })
    ctx.on('llm/stream', (options, next) => {
      this.onMainRequest(options)
      return next()
    }, { global: true, prepend: true })
    ctx.on('session/disposed', (session) => {
      const state = this.work.get(session)
      if (state === undefined) return
      state.active?.controller.abort(new Error('session disposed during title generation'))
      this.work.delete(session)
    })

    await ctx.sessionProjections.register(titleProjectionDefinition)

    this.titleInputProjectionHandle = await ctx.sessionProjections.register<'titleInput', TitleInputState>({
      key: 'titleInput',
      stateVersion: 3,
      stateSchema: titleInputStateSchema,
      init: () => EMPTY_TITLE_INPUT,
      apply: (state, event) => {
        const message = sessionTitleUserMessageOf(event)
        if (message === undefined) return state
        return {
          first: state.first ?? message,
          count: state.count + 1,
          lastSeq: message.seq,
        }
      },
    })
    this.titleSnapshotProjectionHandle = await ctx.sessionProjections.register(titleSnapshotProjectionDefinition)

  }

  /**
   * Read the latest folded title from one live or replayed session through
   * the host-only snapshot projection.
   * @param session - session whose log is the title source of truth.
   * @returns latest immutable title snapshot, or `undefined` before the first accepted title.
   */
  get(session: Session): SessionTitleSnapshot | undefined {
    return this.titleSnapshotProjectionHandle.stateOf(session) ?? undefined
  }

  /**
   * Accept an explicit user title. Appends a `session/title` event with the
   * `user` source, which pins the title: in-flight automatic generation is
   * superseded and later user messages schedule none (an explicit
   * {@link SessionTitleService.refresh} remains the deliberate unpin).
   * @param session - exact live session to rename.
   * @param title - raw user input; normalized before acceptance.
   * @returns the accepted title snapshot.
   * @throws {SessionTitleInvalidError} when the title normalizes to empty.
   * @throws {Error} when the session is not live or the service is disposed.
   */
  rename(session: Session, title: string): SessionTitleSnapshot {
    const releaseUpdateRoot=this.updateOwner.enter()
    try {
    this.assertServiceActive()
    if (this.ctx.sessions.get(session.id) !== session) {
      throw new Error(`session "${session.id}" is not live in this store`)
    }
    const normalized = normalizeSessionTitle(title, this.config.maxTitleBytes)
    if (normalized.length === 0) {
      throw new SessionTitleInvalidError('session title must contain visible characters')
    }
    const state = this.stateFor(session)
    this.supersede(state, 'user rename superseded automatic title generation')
    session.append('session/title', {
      title: normalized,
      messageSeqs: [],
      source: { kind: 'user' },
    })
    const snapshot = this.get(session)
    /* v8 ignore next -- unreachable: the append above just committed a session/title event. */
    if (snapshot === undefined) throw new Error('renamed title failed to fold')
    return snapshot
    } finally { releaseUpdateRoot() }
  }

  private receiptStore(session:Session):ReceiptTitleStore|undefined{
    const candidate=this.ctx.sessions as unknown as Partial<ReceiptTitleStore>
    return typeof candidate.isReceiptBoundTitle==='function'&&candidate.isReceiptBoundTitle(session,this)?candidate as ReceiptTitleStore:undefined
  }

  /** Existing native title command can await the exact bound physical publication. */
  async renameReceiptBound(session:Session,title:string,signal:AbortSignal):Promise<SessionTitleSnapshot>{
    this.assertServiceActive();signal.throwIfAborted()
    const store=this.receiptStore(session)
    if(!store||this.ctx.sessions.get(session.id)!==session)throw new Error('native title session is not live')
    const normalized=normalizeSessionTitle(title,this.config.maxTitleBytes)
    if(!normalized)throw new SessionTitleInvalidError('session title must contain visible characters')
    const state=this.stateFor(session),revision=this.supersede(state,'user rename superseded automatic title generation')
    return this.track((async()=>{
      await state.fallback?.catch(()=>{})
      this.assertServiceActive();signal.throwIfAborted()
      if(state.revision!==revision||this.ctx.sessions.get(session.id)!==session)throw new Error('native title rename superseded')
      await publishTitleClaim(this,this.receiptStore(session),session,'session/title',{title:normalized,messageSeqs:[],source:{kind:'user'}},'rename',this.get(session)?.eventSeq??null,undefined,AbortSignal.any([signal,this.lifetime.signal]))
      const snapshot=this.get(session)
      if(!snapshot||snapshot.source.kind!=='user'||snapshot.title!==normalized)throw new Error('native title rename failed to fold')
      return snapshot
    })())
  }

  /** Only a live, single-use terminal claim minted by the actual SessionStore can start SDK title work. */
  acceptReceiptTerminal(session:Session,claim:object):void{
    const store=this.receiptStore(session)
    if(!store)throw new Error('native title terminal session unqualified')
    const terminal=store.takeReceiptTitleTerminal(session,claim,this)
    if(!this.serviceActive()||this.get(session)?.source.kind==='user')return
    const input=this.titleInputOf(session),registration=this.registration
    if(input.lastSeq!==terminal.throughSeq)return
    if(registration&&!registration.closing&&(registration.provider.automatic==='all-prompts'||(!session.header.isSeeded&&session.header.origin!=='subagent'&&input.count===1&&this.get(session)===undefined))){
      const state=this.stateFor(session),revision=this.supersede(state,'committed native terminal admitted title generation')
      this.startPending(session,state,{registration,revision,throughSeq:terminal.throughSeq,terminalAttemptId:terminal.attemptId},terminal.route)
    }else if(this.get(session)===undefined){
      this.defer(async()=>{try{await this.ensureFallback(session,{mode:'automatic',terminalAttemptId:terminal.attemptId})}catch(error){if(this.serviceActive())this.ctx.logger.warn('native fallback title failed: '+String(error))}})
    }
  }

  consumeReceiptTitlePublication(session:Session,claim:object):ReceiptTitlePublication{
    const record=receiptTitlePublications.get(claim)
    if(!record||record.owner!==originalTitleOwner(this)||record.session!==session)throw new Error('PAIR_NATIVE_TITLE_CLAIM_INVALID')
    receiptTitlePublications.delete(claim)
    record.publication.signal?.throwIfAborted()
    return record.publication
  }


  /**
   * Explicitly retry the registered provider, or materialize the built-in
   * fallback when no provider is registered.
   * @param session - exact live session to refresh.
   * @param signal - optional caller cancellation.
   * @returns latest accepted title, or `undefined` when no eligible text exists.
   */
  async refresh(session: Session, signal?: AbortSignal): Promise<SessionTitleSnapshot | undefined> {
    const releaseUpdateRoot=this.updateOwner.enter()
    try {
    signal?.throwIfAborted()
    this.assertServiceActive()
    if (this.ctx.sessions.get(session.id) !== session) {
      throw new Error(`session "${session.id}" is not live in this store`)
    }
    const registration = this.registration
    const input = this.titleInputOf(session)
    if (registration === undefined || registration.closing || input.lastSeq === null) {
      // Explicit refresh is the unpin even without a provider: a standing
      // user title must not short-circuit ensureFallback into a no-op, so
      // re-derive and append the fallback over it when one is derivable.
      const current = this.get(session)
      const first = input.first
      if (current?.source.kind === 'user' && first !== null) {
        if(this.receiptStore(session)){
          const title=fallbackSessionTitle(first.text,this.config.fallbackMaxWords,this.config.fallbackMaxBytes)
          if(title)await publishTitleClaim(this,this.receiptStore(session),session,'session/title',{title,messageSeqs:[first.seq],source:{kind:'fallback'}},'refresh',this.get(session)?.eventSeq??null,undefined,signal)
        }else this.appendFallback(session, first)
        signal?.throwIfAborted()
        return this.get(session)
      }
      const fallback = await this.ensureFallback(session,this.receiptStore(session)?{mode:'refresh',signal}:undefined)
      signal?.throwIfAborted()
      return fallback
    }
    const state = this.stateFor(session)
    const revision = this.supersede(state, 'explicit title refresh superseded older generation')
    const work = this.activate({
      registration,
      revision,
      throughSeq: input.lastSeq,
    }, state, signal)
    const config = session.requestHeader()?.config
    const route = config === undefined ? undefined : { provider: config.provider, model: config.model }
    return await this.startProvider(session, work, route)
    } finally { releaseUpdateRoot() }
  }

  /**
   * Register the sole optional title provider. Disposal aborts its pending and
   * active work; a replacement may register once disposal has started, and the
   * closing provider's late results never commit.
   * @param provider - provider identity, cadence, and generation function.
   * @returns exact Cordis effect disposer, which settles after active calls quiesce.
   */
  register(provider: SessionTitleProvider): () => Promise<void> {
    const release=this.updateOwner.enter()
    try {
    this.validateProvider(provider)
    if (this.registration !== undefined && !this.registration.closing) {
      throw new Error(`session-title provider "${this.registration.provider.id}" is already registered`)
    }
    const registration: ProviderRegistration = {
      provider,
      active: new Set(),
      closing: false,
    }
    const dispose = this.ctx.effect(function* (this: SessionTitleService) {
      this.registration = registration
      this.updateRegistrationSource=originalNativeOwner(this.ctx.fiber)
      yield async () => {
        registration.closing = true
        for (const state of this.work.values()) {
          if (state.pending?.registration === registration) delete state.pending
          if (state.active?.registration === registration) {
            state.active.controller.abort(new Error(`session-title provider "${provider.id}" was disposed`))
          }
        }
        await this.drain(registration.active)
        if (this.registration === registration) { this.registration = undefined;this.updateRegistrationSource=undefined }
      }
    }.bind(this), 'sessionTitle.register()')
    return dispose
    } finally { release() }
  }

  /** Schedule current-provider work; activation-time messages only request the fallback. */
  private async onUserMessage(session: Session, event: Extract<SessionEvent, { type: 'user/message' }>): Promise<void> {
    if (event.data.source.kind !== 'user' || sessionTitleUserMessageOf(event) === undefined) return
    if (this.ownerFiber.state === FiberState.LOADING) {
      await this.ownerFiber.await()
      if (this.serviceActive() && this.ctx.sessions.get(session.id) === session && !this.receiptStore(session)) await this.ensureFallback(session)
      return
    }
    if (!this.serviceActive()) return
    // A user rename pins the title: no automatic revision may override it.
    if (this.get(session)?.source.kind === 'user') return
    if(this.receiptStore(session)){
      const state=this.work.get(session)
      if(state?.active||state?.pending||state?.fallback)this.supersede(state,'newer bound user message superseded title generation')
      return
    }
    const registration = this.registration
    if (registration !== undefined && !registration.closing) {
      const count = this.titleInputOf(session).count
      const shouldSchedule = registration.provider.automatic === 'all-prompts'
        || (!session.header.isSeeded && session.header.origin !== 'subagent' && count === 1 && this.get(session) === undefined)
      if (shouldSchedule) {
        const state = this.stateFor(session)
        const revision = this.supersede(state, 'newer user message superseded title generation')
        state.pending = { registration, revision, throughSeq: event.seq }
      }
    }
    this.defer(async () => {
      try {
        await this.ensureFallback(session)
      } catch (error: unknown) {
        if (!this.serviceActive()) return
        this.ctx.logger.warn(`session "${session.id}": fallback title update failed: ${String(error)}`)
      }
    })
  }

  /** Start pending automatic work only after its exact main-request route is logged. */
  private onRequestHeader(session: Session, event: Extract<SessionEvent, { type: 'request/header' }>): void {
    if (!this.serviceActive()) return
    const state = this.work.get(session)
    const pending = state?.pending
    if (state === undefined || pending === undefined || pending.throughSeq >= event.seq) return
    const route = {
      provider: event.data.header.config.provider,
      model: event.data.header.config.model,
    }
    this.startPending(session, state, pending, route)
  }

  /** Start unchanged-route work from the marked loop request after its header fold is current. */
  private onMainRequest(options: GenerateOptions): void {
    if (!this.serviceActive() || options.sessionId === undefined || !isAgentLoopRequest(options)) return
    const session = this.ctx.sessions.get(options.sessionId)
    const state = session === undefined ? undefined : this.work.get(session)
    const pending = state?.pending
    if (session === undefined || state === undefined || pending === undefined) return
    const boundary = this.ctx.agents.turnBoundaryOf(session).lastStepBoundary
    const route = session.requestHeader()?.config
    if (boundary?.kind !== 'start'
      || route?.provider !== options.provider
      || route.model !== options.model) return
    this.startPending(session, state, pending, { provider: options.provider, model: options.model })
  }

  /** Consume one pending revision and schedule its non-blocking provider call. */
  private startPending(
    session: Session,
    state: SessionTitleWorkState,
    pending: PendingAutomaticWork,
    route: SessionTitleModelIdentity,
  ): void {
    delete state.pending
    this.defer(async () => {
      if (this.registration !== pending.registration
        || pending.registration.closing
        || this.work.get(session) !== state
        || state.revision !== pending.revision) return
      const work = this.activate(pending, state)
      try {
        await this.startProvider(session, work, route)
      } catch (error: unknown) {
        if (work.signal.aborted || !this.serviceActive()) return
        this.ctx.logger.warn(`session "${session.id}": automatic title generation failed: ${String(error)}`)
      }
    })
  }

  /** Start one tracked provider call after publishing its active revision. */
  private startProvider(
    session: Session,
    work: ActiveProviderWork,
    route?: SessionTitleModelIdentity,
  ): Promise<SessionTitleSnapshot | undefined> {
    const run = Promise.resolve().then(() => this.runProvider(session, work, route))
    return this.track(run, work.registration)
  }

  /** Execute and accept one current provider revision. */
  private async runProvider(
    session: Session,
    work: ActiveProviderWork,
    route?: SessionTitleModelIdentity,
  ): Promise<SessionTitleSnapshot | undefined> {
    try {
      this.assertCurrent(session, work)
      await this.ensureFallback(session,this.receiptStore(session)?{mode:work.terminalAttemptId?'automatic':'refresh',terminalAttemptId:work.terminalAttemptId,signal:work.signal}:undefined)
      this.assertCurrent(session, work)
      // One snapshot supplies both inputs: messages stop at the scheduled
      // watermark, while the current title is not bounded by that watermark.
      // oxlint-disable-next-line typescript/no-deprecated -- Existing Session history read; migration deferred.
      const events = session.snapshotEvents()
      const messages = collectSessionTitleMessages(events, work.throughSeq)
      const currentTitle = foldSessionTitle(events)
      const result = await work.registration.provider.generate({
        session,
        messages,
        ...route === undefined ? {} : { route },
        ...currentTitle === undefined ? {} : { currentTitle },
        signal: work.signal,
        ...this.receiptStore(session)?{publishReceiptTitleRequest:async(data:ReceiptTitleAudit,signal:AbortSignal)=>{
          this.assertCurrent(session,work)
          if(data.titleProvider!==work.registration.provider.id||data.messageSeqs.some(seq=>!messages.some(m=>m.seq===seq)))throw new Error('native title request source changed')
          await publishTitleClaim(this,this.receiptStore(session),session,'session/title-llm-request',data,work.terminalAttemptId?'automatic':'refresh',this.get(session)?.eventSeq??null,work.terminalAttemptId,AbortSignal.any([work.signal,signal]))
          this.assertCurrent(session,work)
        }}:{},
      })
      this.assertCurrent(session, work)
      const accepted = this.validateResult(result, messages)
      const data:SessionTitleEventData={
        title: accepted.title,
        messageSeqs: [...accepted.messageSeqs],
        source: {
          kind: 'provider',
          provider: work.registration.provider.id,
          ...accepted.model === undefined ? {} : { model: accepted.model },
        },
      }
      if(this.receiptStore(session))await publishTitleClaim(this,this.receiptStore(session),session,'session/title',data,work.terminalAttemptId?'automatic':'refresh',this.get(session)?.eventSeq??null,work.terminalAttemptId,work.signal)
      else session.append('session/title',data)
      return this.get(session)
    } finally {
      const state = this.work.get(session)
      if (state?.active === work) delete state.active
    }
  }

  /** Validate and normalize provider output against the supplied message snapshot. */
  private validateResult(
    result: unknown,
    messages: readonly SessionTitleUserMessage[],
  ): SessionTitleProviderResult {
    if (result === null || typeof result !== 'object') {
      throw new Error('session-title provider returned an invalid result')
    }
    const candidate = result as Record<string, unknown>
    if (typeof candidate.title !== 'string') throw new Error('session-title provider title must be a string')
    const title = normalizeSessionTitle(candidate.title, this.config.maxTitleBytes)
    if (title.length === 0) throw new Error('session-title provider returned an empty title')
    if (!Array.isArray(candidate.messageSeqs) || candidate.messageSeqs.length === 0) {
      throw new Error('session-title provider must identify at least one source message seq')
    }
    const messageSeqs: SessionSeq[] = []
    const order = new Map(messages.map((message, index) => [message.seq, index]))
    let previous = -1
    for (const seq of candidate.messageSeqs as unknown[]) {
      if (typeof seq !== 'number' || !Number.isSafeInteger(seq) || seq < 0) {
        throw new Error('session-title provider messageSeqs must be unique, ordered seqs from the request')
      }
      const sessionSeq = SessionSeq(seq)
      const index = order.get(sessionSeq)
      if (index === undefined || index <= previous) {
        throw new Error('session-title provider messageSeqs must be unique, ordered seqs from the request')
      }
      messageSeqs.push(sessionSeq)
      previous = index
    }
    const modelCandidate = candidate.model
    let model: SessionTitleModelIdentity | undefined
    if (modelCandidate !== undefined) {
      if (modelCandidate === null || typeof modelCandidate !== 'object') {
        throw new Error('session-title provider result model must contain non-empty provider and model strings')
      }
      const record = modelCandidate as Record<string, unknown>
      if (typeof record.provider !== 'string' || record.provider.length === 0
        || typeof record.model !== 'string' || record.model.length === 0) {
        throw new Error('session-title provider result model must contain non-empty provider and model strings')
      }
      model = { provider: record.provider, model: record.model }
    }
    return {
      title,
      messageSeqs,
      ...(model === undefined ? {} : { model }),
    }
  }

  /** Fail a completion whose provider, revision, session, or signal is stale. */
  private assertCurrent(session: Session, work: ActiveProviderWork): void {
    this.assertServiceActive()
    work.signal.throwIfAborted()
    const state = this.work.get(session)
    /* v8 ignore next -- every supported supersession, provider disposal, and session disposal aborts
     * the work signal before changing this state. */
    if (this.registration !== work.registration
      || state?.active !== work
      || state.revision !== work.revision
      || this.ctx.sessions.get(session.id) !== session) {
      throw new Error('session title generation state changed without cancellation')
    }
  }

  /** Create and publish an active provider call from one fixed revision. */
  private activate(
    pending: PendingAutomaticWork,
    state: SessionTitleWorkState,
    upstream?: AbortSignal,
  ): ActiveProviderWork {
    const controller = new AbortController()
    const signal = upstream === undefined
      ? AbortSignal.any([controller.signal, this.lifetime.signal])
      : AbortSignal.any([controller.signal, this.lifetime.signal, upstream])
    const work: ActiveProviderWork = { ...pending, controller, signal }
    state.active = work
    return work
  }

  /** Abort older active work and reserve the next session-local revision. */
  private supersede(state: SessionTitleWorkState, reason: string): number {
    state.active?.controller.abort(new Error(reason))
    delete state.pending
    state.revision += 1
    return state.revision
  }

  /** Return mutable work state for one session. */
  private stateFor(session: Session): SessionTitleWorkState {
    let state = this.work.get(session)
    if (state === undefined) {
      state = { revision: 0 }
      this.work.set(session, state)
    }
    return state
  }

  private titleInputOf(session: Session): TitleInputState {
    return this.titleInputProjectionHandle.stateOf(session)
  }

  /** Queue detached service work and retain it through service disposal. */
  private defer(task: () => Promise<void>): void {
    const run = Promise.resolve().then(async () => {
      if (!this.serviceActive()) return
      await task()
    })
    void this.track(run)
  }

  /** Retain one promise until settlement for service and optional provider teardown. */
  private track<T>(run: Promise<T>, registration?: ProviderRegistration): Promise<T> {
    this.updateOwner.track(run)
    this.inFlight.add(run)
    registration?.active.add(run)
    const settled = (): void => {
      this.inFlight.delete(run)
      registration?.active.delete(run)
    }
    void run.then(settled, settled)
    return run
  }

  /** Await every current and settling promise in one lifecycle registry. */
  private async drain(active: Set<Promise<unknown>>): Promise<void> {
    while (active.size > 0) await Promise.allSettled([...active])
  }

  /** Whether the owning plugin fiber can still start or commit title work. */
  private serviceActive(): boolean {
    return !this.lifetime.signal.aborted
      && this.ownerFiber.uid !== null
      && this.ownerFiber.state === FiberState.ACTIVE
  }

  /** Reject work once the owning plugin fiber has begun unloading. */
  private assertServiceActive(): void {
    if (!this.serviceActive()) throw new Error('session-title service disposed')
  }

  /** Reject malformed provider registrations before publishing an effect. */
  private validateProvider(provider: unknown): asserts provider is SessionTitleProvider {
    if (provider === null || typeof provider !== 'object') {
      throw new Error('session-title provider must be an object')
    }
    const candidate = provider as Record<string, unknown>
    if (typeof candidate.id !== 'string' || candidate.id.length === 0) {
      throw new Error('session-title provider id must be a non-empty string')
    }
    if (candidate.automatic !== 'first-prompt' && candidate.automatic !== 'all-prompts') {
      throw new Error('session-title provider automatic mode is invalid')
    }
    if (typeof candidate.generate !== 'function') {
      throw new Error(`session-title provider "${candidate.id}" requires generate()`)
    }
  }

  /**
   * Derive and append the deterministic fallback title over whatever stands
   * (the refresh unpin path: overwriting a pinned user title is the point).
   * Synchronous on purpose — no await may separate derivation from append, so
   * it needs neither ensureFallback's in-flight dedup nor its liveness
   * re-check. An underivable fallback (empty after the caps) appends nothing.
   */
  private appendFallback(session: Session, first: SessionTitleUserMessage): void {
    const title = fallbackSessionTitle(first.text, this.config.fallbackMaxWords, this.config.fallbackMaxBytes)
    if (title.length === 0) return
    session.append('session/title', {
      title,
      messageSeqs: [first.seq],
      source: { kind: 'fallback' },
    })
  }

  /** Create the first deterministic fallback if the session still lacks a title. */
  private async ensureFallback(session: Session,bound?:{mode:ReceiptTitleMode;terminalAttemptId?:string|undefined;signal?:AbortSignal|undefined}): Promise<SessionTitleSnapshot | undefined> {
    this.assertServiceActive()
    const current = this.get(session)
    if (current !== undefined) return current
    const first = this.titleInputOf(session).first
    if (first === null) return undefined
    const title = fallbackSessionTitle(
      first.text,
      this.config.fallbackMaxWords,
      this.config.fallbackMaxBytes,
    )
    if (title.length === 0) return undefined
    const state = this.stateFor(session)
    if (state.fallback !== undefined) return state.fallback
    const fallback = Promise.resolve().then(async () => {
      this.assertServiceActive()
      if (this.ctx.sessions.get(session.id) !== session) {
        throw new Error(`session "${session.id}" is not live in this store`)
      }
      const accepted = this.get(session)
      if (accepted !== undefined) return accepted
      const data:SessionTitleEventData={title,messageSeqs:[first.seq],source:{kind:'fallback'}}
      if(this.receiptStore(session)){
        if(!bound)throw new Error('native title terminal required')
        await publishTitleClaim(this,this.receiptStore(session),session,'session/title',data,bound.mode,this.get(session)?.eventSeq??null,bound.terminalAttemptId,bound.signal)
      }else session.append('session/title',data)
      return this.get(session)
    })
    state.fallback = fallback
    try {
      return await fallback
    } finally {
      delete state.fallback
    }
  }
}

export default SessionTitleService
