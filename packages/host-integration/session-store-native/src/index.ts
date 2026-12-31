/**
 * Event-sourced session service: append-only session log, in-memory store, and
 * the derived LLM message history. Persistence is a plugin concern (subscribe
 * to `session/event`, drain on `session/flush`).
 *
 * @module @deepseek-ai/dsh-session-store
 */

import { Context, Service, symbols } from '@deepseek-ai/cordis'
import { deepFreeze, snapshotJsonValue } from '@deepseek-ai/dsh-util-values'
import { scopeOf, scopeTarget } from '@deepseek-ai/dsh-scope'
import {isNativeSystemEvent} from '@pair/session-authority/native-system-policy'
import type { Scoped } from '@deepseek-ai/dsh-scope'
import { HarnessError } from '@deepseek-ai/dsh-error'
import type { Message, ToolHistory } from '@deepseek-ai/dsh-llm'
import {
  needsInheritedSeedMarker,
  materializeAppendBatch,
  assertContiguous,
  SessionLogOffset,
  SessionSeq,
  validateSessionEventData,
} from '@deepseek-ai/dsh-session'
import type {
  EpochHeader,
  PluginRecord,
  PluginRecordMap,
  PluginRecordType,
  RequestContext,
  SessionEvent,
  SessionEventInput,
  SessionEventMap,
  SessionEventType,
  SessionConstructionOptions,
  SessionHeader,
  SessionId,
  SessionMessageProjection,
  SessionSurface,
  SurfaceEventType,
  SurfaceIntent,
} from '@deepseek-ai/dsh-session'
import type { Session as SessionInterface, SessionStore as SessionStoreInterface } from '@deepseek-ai/dsh-session'
import { SESSION_STATE_UNREGISTERED } from '@deepseek-ai/dsh-session-data'
import type { ReadonlySessionData, SessionData } from '@deepseek-ai/dsh-session-data'
import { SurfaceManager } from './surface.ts'
import { requestContextStateDefinition, requestHeaderStateDefinition } from './request-header.ts'
import { snapshotToolHistory, toolHistoryStateDefinition } from './tool-history.ts'
import type { ToolHistoryState } from './tool-history.ts'
import { replaySurfaceEvents } from './validation.ts'
import { isDeepStrictEqual } from 'node:util'
import {adoptBoundData,isBoundData,nativePersistenceIdentity} from './bound-data.ts'
import type {BoundDataAdoption,NativePublicationClaim,CommittedNativeEvents} from './bound-data.ts'
import {isSyntheticApprovalNativeEvent,isSyntheticToolNativeEvent,isGeneralApprovalNativeEvent,isGeneralToolNativeEvent} from '@pair/session-authority/native-publication'
import type {ReceiptPermit,ReceiptEntryInput,ReceiptProjection,MixedReceiptWriter} from '@pair/session-authority/native-publication'

type BoundWriter=Pick<MixedReceiptWriter,'header'|'engineBinding'|'mixedQualification'|'beginAttempt'|'appendReceipt'|'nativeProjection'|'receiptProjections'|'appendNative'|'flush'|'close'>
type NativeTitleData={title:string;messageSeqs:SessionSeq[];source:{kind:'fallback'|'user'}|{kind:'provider';provider:string;model?:{provider:string;model:string}}}
type NativeTitleAudit={titleProvider:string;messageSeqs:SessionSeq[];route:{provider:string;model:string};system:string;messages:unknown[];maxTokens:number;reasoningEffort?:string}
type NativeTitleEventType='session/title'|'session/title-llm-request'
type NativeTitleMode='automatic'|'rename'|'refresh'
type TitleTerminal={readonly attemptId:string;readonly throughSeq:SessionSeq;readonly route:{readonly provider:string;readonly model:string}}
type NativeTitlePublication={readonly type:NativeTitleEventType;readonly data:NativeTitleData|NativeTitleAudit;readonly mode:NativeTitleMode;readonly previousTitleSeq:number|null;readonly terminalAttemptId:string|null;readonly signal?:AbortSignal}
type TitleOwner={acceptReceiptTerminal?(session:SessionInterface,claim:object):void;consumeReceiptTitlePublication?(session:SessionInterface,claim:object):NativeTitlePublication}
const titleTerminals=new WeakMap<object,{session:SessionInterface;owner:object;terminal:TitleTerminal}>()
const boundTitlePublications=new WeakMap<SessionInterface,(type:NativeTitleEventType,data:NativeTitleData|NativeTitleAudit,mode:NativeTitleMode,previousTitleSeq:number|null,terminalAttemptId:string|null,signal?:AbortSignal)=>Promise<void>>()
function actualTitle(ctx:Context):TitleOwner|undefined{return ctx.get('sessionTitle' as never) as TitleOwner|undefined}
type Options={readonly signal?:AbortSignal}
export interface BoundSessionPreparation {readonly session:Session;readonly writer:BoundWriter;matchesUpdateWriter(candidate:unknown):boolean;attachLifecycleDrain(callback:()=>Promise<void>):void;close():Promise<void>}
let buildBoundSession:(bound:BoundDataAdoption,projections:readonly SessionMessageProjection[],terminated:()=>void)=>BoundSessionPreparation
const boundSessionFlushes=new WeakMap<SessionInterface,(options?:Options)=>Promise<void>>()
const boundSessionAdmission=new WeakMap<SessionInterface,()=>boolean>()
const enteredBoundSessions=new WeakSet<SessionInterface>()
/** Cordis returns caller-scoped proxies. Preserve exact underlying service
 * references, never compare names or persisted identities. */
function originalService<T extends object>(service:T):T {
  return (Reflect.get(service,symbols.original)??service) as T
}
type BoundOrigin={readonly store:object;readonly data:object;readonly persistence:object}
const boundOrigins=new WeakMap<SessionInterface,BoundOrigin>()
const textEventTypes=new Set(['turn/start','user/message','step/start','assistant/message','step/end','turn/end'])
function isTextEvent(event:SessionEvent):boolean {
  if(!textEventTypes.has(event.type))return false
  if(event.type==='user/message')return event.data.content.every(block=>block.type==='text')
  if(event.type==='assistant/message')return event.data.message.content.every(block=>block.type==='text')&&event.data.stream.every(block=>block.type==='text-chunks')
  return true
}


export { SessionPreparation } from './preparation.ts'
export type { SessionPreparationOptions } from './preparation.ts'
export { foldSurface } from './surface.ts'
export { canonicalHeader, headerEquals } from './request-header.ts'
export { validateSessionLog } from './validation.ts'

type SessionCallback = (...args: unknown[]) => unknown

/** Resolve one listener snapshot, including Cordis's internal dispatch checks. */
function collectSessionCallbacks(ctx: Context, args: unknown[]): SessionCallback[] {
  return [...ctx.events.dispatch('emit', args)] as SessionCallback[]
}

/** Invoke one resolved observe-only listener snapshot with per-listener containment. */
function invokeContainedSessionObservers(
  ctx: Context,
  name: 'session/event' | 'session/disposed',
  id: SessionId,
  args: unknown[],
  callbacks: SessionCallback[],
  beginObserver: () => () => void,
): void {
  for (const callback of callbacks) {
    const release = beginObserver()
    try {
      const returned: unknown = callback(...args)
      // A primitive return has already completed synchronously; only potential
      // thenables can retain an actual callback settlement obligation.
      if (returned===null || typeof returned!=='object' && typeof returned!=='function') { release(); continue }
      void Promise.resolve(returned).then(release, (error: unknown) => {
        try { ctx.logger.warn(`session "${id}": ${name} listener rejected: ${String(error)}`) }
        finally { release() }
      })
    } catch (error: unknown) {
      try { ctx.logger.warn(`session "${id}": ${name} listener threw: ${String(error)}`) }
      finally { release() }
    }
  }
}

/** All mutable lifecycle state for one exact store entry. */
interface SessionEntry {
  updateFenced?: boolean
  readonly id: SessionId
  readonly session: SessionInterface
  readonly carrier: Scoped<SessionInterface>
  readonly emitCtx: Context
  readonly beginObserver: () => () => void
  announcement: 'pending' | 'dispatching' | 'complete' | 'failed'
  appending: boolean
  detachRequested: boolean
  detach(): void
}

/** Store-owned Sessions retain a null entry while unentered; absent keys are independent. */
const attachments = new WeakMap<SessionInterface, SessionEntry | null>()

/**
 * Grammar of a {@link PluginRecordType}: `plugin:` followed by
 * slash-separated segments of lowercase letters, digits, `.`, `_`, and `-`,
 * each segment starting with a letter or digit.
 */
const PLUGIN_RECORD_TYPE = /^plugin:[a-z0-9][a-z0-9._-]*(?:\/[a-z0-9][a-z0-9._-]*)*$/u

/**
 * Whether one event type name follows the plugin record grammar.
 * @param type - an event type name.
 * @returns whether the name is a {@link PluginRecordType}.
 */
function isPluginRecordType(type: string): type is PluginRecordType {
  return PLUGIN_RECORD_TYPE.test(type)
}

/**
 * Type one constructed plugin record as a log event after checking its type
 * against the plugin record grammar. A restored Session already holds events
 * whose types are outside `SessionEventMap` when they are marked ignorable;
 * a plugin record is such an event.
 * @param value - the frozen record envelope built by {@link Session}.
 * @throws when the record type is outside the plugin record grammar.
 */
function assertPluginRecordEvent(value: unknown): asserts value is SessionEvent {
  const { type } = value as { readonly type: string }
  if (!isPluginRecordType(type)) {
    throw new Error(`plugin record type "${type}" must be "plugin:" followed by lowercase slash-separated segments`)
  }
}

/** Module-private access to {@link Session}'s record commit, assigned once by its static block. */
let commitPluginRecord: (session: Session, type: PluginRecordType, data: unknown) => SessionSeq

/**
 * Append one experimental plugin record: an event marked `ignorable` whose
 * type is declared in {@link PluginRecordMap}, outside {@link SessionEventMap}.
 * The plugin record catalog lists it separately from released event schemas.
 * A reader that does not recognize the type retains and skips the record, which never
 * enters the model-visible surface, and fork and resume carry it with the rest
 * of the log. A Session format migration retains records on a best-effort
 * basis, so a record holds plugin-owned state that its owner can lose without
 * changing how the rest of the log is interpreted.
 *
 * Only production source under `packages/experimental/` may call this
 * function; the `verify-plugin-record-callers` gate rejects any other
 * production caller in this repository. Read records back with
 * {@link pluginRecordOf}.
 * @param session - the Session whose log receives the record.
 * @param type - declared record name: `plugin:` followed by slash-separated
 *   segments of lowercase letters, digits, `.`, `_`, and `-`, each starting
 *   with a letter or digit.
 * @param data - JSON payload, snapshotted before it enters the log.
 * @returns the sequence number of the committed record.
 * @throws when a store-owned Session is unentered or its creation announcement
 *   has not completed, when `type` is outside
 *   that grammar, when `data` is not losslessly
 *   JSON-serializable, or when the call reenters another append's publication;
 *   a rejected record does not change the log.
 */
export function appendPluginRecord<K extends Extract<keyof PluginRecordMap, PluginRecordType>>(
  session: SessionInterface,
  type: K,
  data: NoInfer<PluginRecordMap[K]>,
): SessionSeq {
  return commitPluginRecord(session as Session, type, data)
}

/**
 * Read one committed event as a plugin record. The V3-to-V4 format edge also
 * renames each unknown ignorable V3 event into the `plugin:` namespace, so an
 * owner names its records under its own package name and validates `data`.
 * @param event - any committed Session event, live or restored.
 * @returns the record, or undefined when the event is not an ignorable event
 *   whose type follows the plugin record grammar.
 */
export function pluginRecordOf(event: SessionEvent): PluginRecord | undefined {
  const type: string = event.type
  if (event.ignorable !== true || !isPluginRecordType(type)) return undefined
  return { type, seq: event.seq, time: event.time, data: event.data }
}

/** Copy live append inputs before sequence assignment. */
function snapshotAppend(
  type: SessionEventType,
  data: SessionEventMap[SessionEventType] | undefined,
  opts: SurfaceIntent | undefined,
  subject: string,
) {
  const surfaceOp = opts?.surfaceOp
  const sourceEventSeqs = opts?.sourceEventSeqs
  const dataSnapshot = snapshotJsonValue(data)
  if (dataSnapshot === undefined) throw new Error(`${subject} carries non-JSON-serializable data`)
  const surface = snapshotJsonValue({
    ...sourceEventSeqs === undefined ? {} : { sourceEventSeqs },
    ...surfaceOp === undefined ? {} : { surfaceOp },
  })
  if (surface === undefined) throw new Error(`${subject} carries non-JSON-serializable surface metadata`)
  return { type, data: dataSnapshot, surface }
}

/** Construct and validate one live event from detached inputs. */
function createAppendEvent(snapshot: ReturnType<typeof snapshotAppend>, seq: SessionSeq): SessionEvent {
  const { type, data, surface } = snapshot
  const event = deepFreeze({ type, seq, time: Date.now(), data, ...surface } as SessionEvent)
  validateSessionEventData(event, `session event "${type}" at seq ${seq}`)
  return event
}

/**
 * An event-sourced session: an append-only log of {@link SessionEvent}s.
 *
 * Plain class (not a Service) — instances are constructed over session data,
 * and plugins reach live instances through `ctx.sessions`.
 */
export class Session implements SessionInterface {
  /**
   * Surface-accepted references to the data's events, read by the surface and
   * the incremental folds. Transitional: it holds the same event objects as the
   * data's log, and every append pushes to both.
   */
  private log: SessionEvent[] = []
  /** The data this Session was constructed from; every append and event read goes through it. */
  private readonly data: SessionData
  private batchPublication: SessionEvent | undefined
  readonly #bound:BoundDataAdoption|undefined
  readonly #boundProjections:readonly SessionMessageProjection[]
  #boundPoisoned=false
  #boundClosing:Promise<void>|undefined
  /** Single incremental owner of surface acceptance and projection state. */
  private readonly surfaceManager: SurfaceManager

  get surface(): SessionSurface {
    return this.surfaceManager
  }

  readonly header: SessionHeader

  readonly inheritedEventCount: SessionLogOffset

  get id(): SessionId {
    return this.header.id
  }

  readonly firstLiveSeq: SessionLogOffset

  readonly firstLifecycleSeq: SessionLogOffset

  /**
   * Construct a detached Session over data that no other Session was
   * constructed from: replay its events through the surface and append the
   * marker that `mode` requires. Appends go through the data.
   * @param data - writable data whose header, events, and inherited cut are validated.
   * @param options.mode - `create` for new data, `restore` for opened stored data.
   * @param options.projections - pure interpreters for plugin-owned message changes.
   * @returns a detached session.
   * @throws when an event fails surface replay or requires a missing message interpreter.
   */
  static fromData(
    data: SessionData,
    options: SessionConstructionOptions & { readonly projections?: readonly SessionMessageProjection[] },
  ): Session {
    if(isBoundData(data))throw Error('PAIR_BOUND_SESSION_TYPED_DATA_REQUIRED')
    return new Session(data, options.mode, options.projections)
  }

  private constructor(
    data: SessionData,
    mode: 'create' | 'restore',
    projections: readonly SessionMessageProjection[] = [],
    bound?:BoundDataAdoption,
  ) {
    this.#bound=bound
    this.#boundProjections=projections
    this.data = data
    this.surfaceManager = new SurfaceManager(this.log, SessionLogOffset(0), projections)
    // oxlint-disable-next-line typescript/no-deprecated -- Existing Session history read; migration deferred.
    replaySurfaceEvents(data.snapshotEvents(), this.log, this.surfaceManager)
    this.firstLiveSeq = SessionLogOffset(this.log.length)
    this.header = data.header
    const inheritedEventCount = data.inheritedEventCount
    this.inheritedEventCount = inheritedEventCount
    this.firstLifecycleSeq = mode === 'create' && this.header.isSeeded ? inheritedEventCount : this.firstLiveSeq
    // A fresh seeded child always owns one tagged marker at its inherited cut,
    // even when the copied prefix already ends in an ancestor marker. Restore
    // retains that durable marker and appends only the ordinary resume marker,
    // also to an empty stored log. A creation without fork lineage marks the
    // end of non-empty data; empty data, from an empty seed or from none,
    // stays empty.
    if(bound){
      const control=bound.owner.hostReceiptSchema===2
      const initial=this.log.slice(0,3)
      if(this.header.isSeeded||inheritedEventCount!==0||control&&(
        initial.length!==3||String(initial[0]?.type)!=='permission/preset'||String(initial[1]?.type)!=='sandbox/mode'||String(initial[2]?.type)!=='approval/policy')||
        this.log.slice(control?3:0).some(event=>!isTextEvent(event)&&!(bound.owner.providerNativeSystemToolErrorsEnabled&&['session/title','session/title-llm-request'].includes(String(event.type)))&&!(bound.owner.providerNativeSystemEnabled&&isNativeSystemEvent(event))&&!(bound.owner.nativeToolFixtureEnabled&&isSyntheticToolNativeEvent(event))&&!(bound.owner.nativeApprovalFixtureEnabled&&isSyntheticApprovalNativeEvent(event))&&!(bound.owner.providerGeneralToolsEnabled&&(isGeneralToolNativeEvent(event,bound.owner.providerNativeSystemToolErrorsEnabled===true)||isGeneralApprovalNativeEvent(event)))))throw Error('PAIR_BOUND_SESSION_HISTORY_UNQUALIFIED')
    } else if (mode === 'create' && needsInheritedSeedMarker(this.header, this.log, inheritedEventCount)) {
      this.append('session/end-seed', { inherited: true })
    } else if ((mode === 'restore' || (!this.header.isSeeded && !data.isEmpty)) && this.log.at(-1)?.type !== 'session/end-seed') {
      this.append('session/end-seed', {})
    }
  }

  /**
   * Return the immutable event stored at one exact sequence number.
   * @deprecated Existing logic may remain unmigrated for now, but new calls are prohibited.
   * See the [Agent Note](../../../../.agents/notes/implemented/architecture/2026-09-09-deprecate-synchronous-session-event-reads.md).
   * @param seq - event sequence number.
   * @returns the accepted event, or undefined when the log does not contain it.
   */
  eventAt(seq: SessionSeq): SessionEvent | undefined {
    // oxlint-disable-next-line typescript/no-deprecated -- Existing Session history read; migration deferred.
    return this.data.eventAt(seq)
  }

  /**
   * Materialize an immutable snapshot of a half-open event sequence range.
   * A full current snapshot is reused until the next append; every previously
   * returned snapshot remains stable after later appends.
   * @deprecated Existing logic may remain unmigrated for now, but new calls are prohibited.
   * See the [Agent Note](../../../../.agents/notes/implemented/architecture/2026-09-09-deprecate-synchronous-session-event-reads.md).
   * @param fromSeq - non-negative inclusive sequence number; defaults to the log start.
   * @param toSeqExclusive - non-negative exclusive sequence number; defaults to the current end.
   * @returns a frozen array of the selected deeply frozen events.
   */
  snapshotEvents(
    fromSeq: SessionLogOffset = SessionLogOffset(0),
    toSeqExclusive: SessionLogOffset = this.seq,
  ): readonly SessionEvent[] {
    // oxlint-disable-next-line typescript/no-deprecated -- Existing Session history read; migration deferred.
    return this.data.snapshotEvents(fromSeq, toSeqExclusive)
  }

  /**
   * Read an immutable snapshot of a half-open event sequence range.
   * The range is captured when the call starts; later appends do not change the result.
   * @param fromSeq - non-negative inclusive sequence number; defaults to the log start.
   * @param toSeqExclusive - non-negative exclusive sequence number; defaults to the current end.
   * @returns a frozen array of the selected deeply frozen events.
   */
  readEvents(
    fromSeq: SessionLogOffset = SessionLogOffset(0),
    toSeqExclusive: SessionLogOffset = this.seq,
  ): Promise<readonly SessionEvent[]> {
    return this.data.readEvents(fromSeq, toSeqExclusive)
  }

  /**
   * Return the read-only view of this Session's data: the same object on every
   * call, sharing the log and seeing later appends.
   * @returns the data's view.
   */
  readonlyView(): ReadonlySessionData {
    return this.data.readonlyView()
  }

  /**
   * Return this Session's events after its fork-inherited prefix.
   * @deprecated Existing logic may remain unmigrated for now, but new calls are prohibited.
   * See the [Agent Note](../../../../.agents/notes/implemented/architecture/2026-09-09-deprecate-synchronous-session-event-reads.md).
   * @returns a fresh array containing child-owned events in log order.
   */
  ownEvents(): readonly SessionEvent[] {
    // oxlint-disable-next-line typescript/no-deprecated -- Deprecated reader delegates to the deprecated range read.
    return this.snapshotEvents(this.inheritedEventCount)
  }

  isOwnSeq(seq: SessionSeq): boolean {
    return seq >= this.inheritedEventCount && seq < this.seq
  }

  get seq(): SessionLogOffset {
    return this.data.seq
  }

  get currentBatchPublication(): SessionEvent | undefined {
    return this.batchPublication
  }

  append(inputs: readonly SessionEventInput[]): readonly SessionEvent[]

  append<T extends SessionEventType>(
    type: T,
    data: SessionEventMap[T],
    ...opts: T extends SurfaceEventType ? [opts: SurfaceIntent<T>] : []
  ): SessionEvent<T>
  append(
    type: SessionEventType | readonly SessionEventInput[],
    data?: SessionEventMap[SessionEventType],
    ...opts: [opts?: SurfaceIntent]
  ): SessionEvent | readonly SessionEvent[] {
    if(this.#bound)throw Error('PAIR_BOUND_SESSION_SYNC_APPEND_UNQUALIFIED')
    if (typeof type !== 'string') return this.#appendEvents(type)
    this.publicationEntry()
    const snapshot = snapshotAppend(type, data, opts[0], `session event "${type}"`)
    // Payload getters can detach the Session while the snapshots are read.
    const entry = this.publicationEntry()
    const event = createAppendEvent(snapshot, SessionSeq(this.log.length))
    this.commit(event, entry)
    return event
  }

  /**
   * Validate and publish consecutive events together. Observers see the complete log.
   * @param inputs - event payloads and surface intents in commit order.
   * @returns immutable committed events in the same order.
   * @throws before changing the log if any candidate or synchronous dispatch validation fails.
   */
  #appendEvents(inputs: readonly SessionEventInput[]): readonly SessionEvent[] {
    this.publicationEntry()
    if (inputs.length === 0) return []
    const snapshots = Array.from({ length: inputs.length }, (_, index) => {
      const input = inputs.at(index)
      if (input === undefined) throw new Error(`session batch has an empty member at index ${index}`)
      const [type, data, surfaceOpts] = input
      return snapshotAppend(type, data, surfaceOpts, `session batch member ${index} ("${type}")`)
    })
    // Payload getters may append to or detach the Session.
    const entry = this.publicationEntry()
    const startSeq = this.log.length
    const events = snapshots.map((snapshot, index) => createAppendEvent(snapshot, SessionSeq(startSeq + index)))
    const acceptSurface = this.surfaceManager.prepareBatch(events)
    if (entry !== undefined) entry.appending = true
    try {
      const publications = entry === undefined ? [] : events.map((event) => {
        const args: unknown[] = [this, event]
        const callbacks = collectSessionCallbacks(entry.emitCtx, [entry.carrier, 'session/event', ...args])
        return { event, args, callbacks }
      })
      for (const event of events) this.log.push(event)
      this.data.append(events)
      acceptSurface()
      if (entry !== undefined) {
        for (const { event, args, callbacks } of publications) {
          this.batchPublication = event
          invokeContainedSessionObservers(entry.emitCtx, 'session/event', entry.id, args, callbacks, entry.beginObserver)
        }
      }
    } finally {
      this.batchPublication = undefined
      if (entry !== undefined) {
        entry.appending = false
        if (entry.detachRequested) entry.detach()
      }
    }
    return events
  }

  static {
    commitPluginRecord = (session, type, data) => session.#appendRecord(type, data)
    buildBoundSession=(bound,projections,terminated)=>{
      const session=new Session(bound.data,'restore',projections,bound)
      const owner=bound.owner
      const writer:BoundWriter=Object.freeze({
        header:owner.header,engineBinding:owner.engineBinding,mixedQualification:true as const,
        beginAttempt:((kind:'dispatch-intent'|'no-send-confirmed',options?:Options)=>session.#boundOperation(()=>kind==='dispatch-intent'?owner.beginAttempt(kind,options):owner.beginAttempt(kind,options))) as BoundWriter['beginAttempt'],
        appendReceipt:async(permit:ReceiptPermit,revision:string,entry:ReceiptEntryInput,terminalEventId?:string,options?:Options)=>{
          const receipt=await session.#boundOperation(()=>owner.appendReceipt(permit,revision,entry,terminalEventId,options))
          if(entry.kind==='terminal-committed'&&receipt.decision.status==='complete')session.#notifyTitleTerminal(receipt)
          return receipt
        },
        nativeProjection:(options?:Options)=>session.#boundOperation(()=>owner.nativeProjection(options)),
        receiptProjections:(options?:Options)=>session.#boundOperation(()=>owner.receiptProjections(options)),
        appendNative:(permit:ReceiptPermit,revision:string,events:readonly SessionEvent[],options?:Options)=>session.#publishBound(permit,revision,events,options),
        flush:(options?:Options)=>session.#flushBound(options),
        close:()=>session.#closeBound(),
      })
      boundSessionFlushes.set(session,writer.flush)
      if(owner.engineBinding.engineContractVersion===8)boundTitlePublications.set(session,(...args)=>session.#publishBoundTitle(...args))
      // Register before handing a preparation to callers. This callback
      // belongs to the actual physical owner lifetime, not the Store caller.
      owner.onTerminated(()=>{try{session.#quarantineBound()}finally{terminated()}})
      boundSessionAdmission.set(session,()=>owner.available()&&!session.#boundClosing&&!session.#boundPoisoned)
      return Object.freeze({session,writer,matchesUpdateWriter:(candidate:unknown)=>candidate===owner,attachLifecycleDrain:(callback:()=>Promise<void>)=>owner.onBeforeClose(callback),close:writer.close})
    }
  }

  /**
   * Commit one plugin record; {@link appendPluginRecord} is the only caller.
   * @param type - record type, checked against the plugin record grammar.
   * @param data - JSON payload, snapshotted before it enters the log.
   * @returns the record's sequence number.
   */
  #boundEntry(observingFlush=false):SessionEntry {
    if(!this.#bound||this.#boundClosing||this.#boundPoisoned||!this.#bound.owner.available())throw Error('PAIR_BOUND_SESSION_UNAVAILABLE')
    // Native projection callbacks request a durability observation from
    // the already bound owner during creation or committed event publication.
    // The owner flush itself waits its admitted writer; this path must not
    // acquire the mutating publication gate or make a second queue.
    const entry=observingFlush?attachments.get(this):this.publicationEntry()
    if(observingFlush&&entry&&(entry.updateFenced||!['dispatching','complete'].includes(entry.announcement)))throw Error('PAIR_BOUND_SESSION_FLUSH_UNAVAILABLE')
    if(!entry||entry.detachRequested)throw Error('PAIR_BOUND_SESSION_NOT_LIVE')
    const origin=boundOrigins.get(this),data=entry.emitCtx.get('sessionData'),persistence=nativePersistenceIdentity(entry.emitCtx),store=entry.emitCtx.get('sessions')
    if(!origin||!store||originalService(store)!==origin.store||!data||originalService(data)!==origin.data||!persistence||
       originalService(persistence)!==origin.persistence){
      this.#quarantineBound()
      throw Error('PAIR_BOUND_SESSION_FOREIGN_STORE')
    }
    return entry
  }

  #quarantineBound():void {
    this.#boundPoisoned=true
    const entry=attachments.get(this)
    if(entry){
      if(entry.appending)entry.detachRequested=true
      else entry.detach()
    }
  }

  async #boundOperation<T>(operation:()=>Promise<T>):Promise<T>{
    const entry=this.#boundEntry()
    if(entry.updateFenced)throw Error('PAIR_CORE_UPDATE_FENCED')
    const release=entry.beginObserver()
    try{return await operation()}catch(e){
      if(e instanceof Error&&'code' in e&&(e.code==='PAIR_SESSION_APPEND_UNCERTAIN'||e.code==='PAIR_NATIVE_PUBLICATION_UNCERTAIN'))this.#quarantineBound()
      throw e
    }finally{release()}
  }

  async #flushBound(options?:Options):Promise<void>{
    const entry=this.#boundEntry(true),release=entry.beginObserver()
    try{
      // The exact owner already serializes flush behind any native commit.
      // Neither the native creation listener nor publication observers await
      // their returned callback, so no cycle is introduced here.
      await this.#bound!.owner.flush(options)
      if(this.#boundEntry(true)!==entry||entry.announcement!=='complete')throw Error('PAIR_BOUND_SESSION_ENTRY_CHANGED')
    }catch(e){
      if(e instanceof Error&&'code' in e&&(e.code==='PAIR_SESSION_APPEND_UNCERTAIN'||e.code==='PAIR_NATIVE_PUBLICATION_UNCERTAIN'))this.#quarantineBound()
      throw e
    }finally{release()}
  }

  async #closeBound():Promise<void>{
    return this.#boundClosing??=(async()=>{
      try{await this.#bound!.owner.close()}finally{this.#quarantineBound()}
    })()
  }

  async #publishBound(permit:ReceiptPermit,revision:string,inputs:readonly SessionEvent[],options?:Options):Promise<ReceiptProjection>{
    const entry=this.#boundEntry()
    if(entry.updateFenced)throw Error('PAIR_CORE_UPDATE_FENCED')
    const events=materializeAppendBatch(inputs)
    if(!events.length||events.some(event=>!isTextEvent(event)&&!(this.#bound!.owner.providerNativeSystemEnabled&&isNativeSystemEvent(event))&&!(this.#bound!.owner.nativeToolFixtureEnabled&&isSyntheticToolNativeEvent(event))&&!(this.#bound!.owner.nativeApprovalFixtureEnabled&&isSyntheticApprovalNativeEvent(event))&&!(this.#bound!.owner.providerGeneralToolsEnabled&&(isGeneralToolNativeEvent(event,this.#bound!.owner.providerNativeSystemToolErrorsEnabled===true)||isGeneralApprovalNativeEvent(event)))))throw Error('PAIR_BOUND_SESSION_EVENT_UNQUALIFIED')
    return this.#publishBoundEvents(entry,events,publish=>this.#bound!.owner.commitNativeBatch(permit,revision,events,publish,options))
  }

  #notifyTitleTerminal(receipt:ReceiptProjection):void{
    const bound=this.#bound
    if(!bound||bound.owner.engineBinding.engineContractVersion!==8)return
    const entry=attachments.get(this),owner=entry&&actualTitle(entry.emitCtx)
    if(!entry||!owner||typeof owner.acceptReceiptTerminal!=='function')return
    const human=this.log.findLast(event=>event.type==='user/message'&&event.data.source.kind==='user')
    if(!human)return
    const route=bound.owner.engineBinding.routeRef,claim=Object.freeze({})
    titleTerminals.set(claim,{session:this,owner:originalService(owner),terminal:Object.freeze({attemptId:receipt.scope.attemptId,throughSeq:human.seq,route:Object.freeze({provider:route.provider,model:route.model})})})
    try{owner.acceptReceiptTerminal(this,claim)}catch(error){entry.emitCtx.logger.warn('native title terminal observer failed: '+String(error))}
    finally{titleTerminals.delete(claim)}
  }

  async #publishBoundTitle(type:NativeTitleEventType,data:NativeTitleData|NativeTitleAudit,mode:NativeTitleMode,previousTitleSeq:number|null,terminalAttemptId:string|null,signal?:AbortSignal):Promise<void>{
    const entry=this.#boundEntry()
    const event=createAppendEvent(snapshotAppend(type as SessionEventType,data as SessionEventMap[SessionEventType],undefined,'native session title'),SessionSeq(this.seq))
    return this.#publishBoundEvents(entry,[event],publish=>this.#bound!.owner.commitNativeTitle(event,mode,previousTitleSeq,terminalAttemptId,publish,signal===undefined?{}:{signal}))
  }

  async #publishBoundEvents<T>(entry:SessionEntry,events:readonly SessionEvent[],commit:(publish:(committed:CommittedNativeEvents)=>void)=>Promise<T>):Promise<T>{
    assertContiguous(this.id,events,this.seq)
    if(this.#boundEntry()!==entry)throw Error('PAIR_BOUND_SESSION_NOT_LIVE')
    const projections=[...this.#boundProjections]
    if(projections.some(projection=>events.some(event=>event.type===projection.type)))throw Error('PAIR_BOUND_SESSION_PROJECTION_UNQUALIFIED')
    const acceptSurface=this.surfaceManager.prepareBatch(events)
    if(this.#boundEntry()!==entry)throw Error('PAIR_BOUND_SESSION_NOT_LIVE')
    entry.appending=true
    try{
      return await commit(committed=>{
        // The precise Store can be in its native teardown while draining
        // this already admitted batch. Resolve its still-provided value
        // without requiring active status; a replacement is never accepted.
        const origin=boundOrigins.get(this),data=entry.emitCtx.get('sessionData'),store=entry.emitCtx.get('sessions',false)
        if(!origin||!store||originalService(store)!==origin.store||!data||originalService(data)!==origin.data||
          attachments.get(this)!==entry||entry.announcement!=='complete'||this.#boundPoisoned||
          committed.sessionId!==this.id||committed.firstSeq!==this.seq||
          !isDeepStrictEqual(committed.events,events)||
          projections.length!==this.#boundProjections.length||
          projections.some((projection,index)=>projection!==this.#boundProjections[index]))throw Error('PAIR_BOUND_SESSION_PUBLICATION_CHANGED')
        const publications=committed.events.map(event=>{
          const args:unknown[]=[this,event]
          return {event,args,callbacks:collectSessionCallbacks(entry.emitCtx,[entry.carrier,'session/event',...args])}
        })
        this.#bound!.accept(committed,events)
        for(const event of committed.events)this.log.push(event)
        acceptSurface()
        for(const {event,args,callbacks} of publications){
          this.batchPublication=event
          invokeContainedSessionObservers(entry.emitCtx,'session/event',entry.id,args,callbacks,entry.beginObserver)
        }
      })
    }catch(e){
      if(e instanceof Error&&'code' in e&&(e.code==='PAIR_NATIVE_PUBLICATION_UNCERTAIN'||e.code==='PAIR_SESSION_APPEND_UNCERTAIN'))this.#quarantineBound()
      throw e
    }finally{
      this.batchPublication=undefined
      entry.appending=false
      if(entry.detachRequested)entry.detach()
    }
  }

  #appendRecord(type: PluginRecordType, data: unknown): SessionSeq {
    if(this.#bound)throw Error('PAIR_BOUND_SESSION_SYNC_APPEND_UNQUALIFIED')
    this.publicationEntry()
    const dataSnapshot = snapshotJsonValue(data)
    if (dataSnapshot === undefined) {
      throw new Error(`plugin record "${type}" carries non-JSON-serializable data`)
    }
    const entry = this.publicationEntry()
    const record: unknown = deepFreeze({
      type,
      seq: SessionSeq(this.log.length),
      time: Date.now(),
      data: dataSnapshot,
      ignorable: true,
    })
    assertPluginRecordEvent(record)
    this.commit(record, entry)
    return record.seq
  }

  /**
   * Require announced membership for store-owned Sessions and refuse reentrant publication.
   * @returns the current store attachment, or undefined for an independent Session.
   */
  private publicationEntry(): SessionEntry | undefined {
    const entry = attachments.get(this)
    if (entry?.updateFenced) throw new Error('PAIR_CORE_UPDATE_FENCED')
    if (entry === null) {
      throw new Error(`session "${this.id}" cannot append outside a SessionStore`)
    }
    if (entry !== undefined && entry.announcement !== 'complete') {
      throw new Error(`session "${this.id}" cannot append before session/created completes`)
    }
    if (entry?.appending) {
      throw new Error('session append cannot reenter while another append is being published')
    }
    return entry
  }

  /**
   * Accept one frozen candidate at the next sequence number, enter it into the
   * log, and notify `session/event` observers with per-listener containment.
   * @param event - the candidate built at the current log length.
   * @param entry - the attachment read before the candidate was built.
   */
  private commit(event: SessionEvent, entry: SessionEntry | undefined): void {
    this.surfaceManager.validateNext(event)

    if (entry !== undefined) entry.appending = true
    try {
      const callbackArgs: unknown[] = [this, event]
      const callbacks = entry === undefined
        ? undefined
        : collectSessionCallbacks(entry.emitCtx, [entry.carrier, 'session/event', ...callbackArgs])
      this.log.push(event)
      this.data.append([event])
      if (entry !== undefined && callbacks !== undefined) {
        invokeContainedSessionObservers(entry.emitCtx, 'session/event', entry.id, callbackArgs, callbacks, entry.beginObserver)
      }
    } finally {
      if (entry !== undefined) {
        entry.appending = false
        if (entry.detachRequested && entry.announcement !== 'dispatching') entry.detach()
      }
    }
  }

  /**
   * Read the latest canonical request header without opening a live Session.
   * @param data - the Session data whose registered state holds the header.
   * @returns a borrowed read-only header, null before the first request, or undefined when the state is unavailable.
   * @throws The recorded failure if the header state could not be restored or updated.
   */
  static readRequestHeader(data: ReadonlySessionData): Readonly<EpochHeader> | null | undefined {
    const entry = data.getState(requestHeaderStateDefinition.key)
    if (entry?.meta.error) throw entry.error
    return entry?.value as EpochHeader | null | undefined
  }

  /** Header {@link requestHeader} froze last; the same object is not frozen again. */
  private frozenHeader: EpochHeader | undefined

  /**
   * The {@link EpochHeader} in force after the log's last header event — the
   * header the NEXT request will be compared against — or undefined before
   * the first `request/header` snapshot. Read from the `requestHeader` state
   * the Store registers on `sessionData`.
   * @returns the immutable header, or undefined when no header event exists yet.
   */
  requestHeader(): EpochHeader | undefined {
    const header = Session.readRequestHeader(this.data) ?? undefined
    // Frozen before it is returned: the header is session state exposed by
    // reference — a consumer mutating it in place (instead of building a
    // replacement) would desync every later comparison against the log, so
    // mutation throws instead.
    if (header !== undefined && header !== this.frozenHeader) this.frozenHeader = deepFreeze(header)
    return header
  }

  /** Route metadata {@link requestContext} froze last; the same object is not frozen again. */
  private frozenContext: RequestContext | undefined

  /**
   * Return the latest resolved route metadata, or `undefined` before the first
   * `request/context` event. Read from the `requestContext` state the Store
   * registers on `sessionData`.
   * @returns the latest immutable route metadata.
   */
  requestContext(): RequestContext | undefined {
    const entry = this.data.getState(requestContextStateDefinition.key)
    if (entry?.meta.error) throw entry.error
    const context = (entry?.value as RequestContext | null | undefined) ?? undefined
    if (context !== undefined && context !== this.frozenContext) this.frozenContext = deepFreeze(context)
    return context
  }

  /** Tool history {@link toolHistory} froze last; the same object is not frozen again. */
  private frozenToolHistory: ToolHistory | undefined

  /**
   * Return the capability-independent tool history for request projection.
   * Read from the `toolHistory` state the Store registers on `sessionData`.
   * @returns the immutable snapshot: the current series' active declarations
   * with the historical additions recorded by developer messages, or the
   * complete active declarations alone while the latest header lacks its
   * update record.
   * @throws `HarnessError` with code `SESSION_STATE_UNREGISTERED` when the state is not registered.
   */
  toolHistory(): ToolHistory {
    const entry = this.data.getState(toolHistoryStateDefinition.key)
    if (entry?.meta.error) throw entry.error
    const state = entry?.value as ToolHistoryState | undefined
    if (state === undefined) {
      throw new HarnessError(`session "${this.id}" has no registered "${toolHistoryStateDefinition.key}" state`, SESSION_STATE_UNREGISTERED)
    }
    const snapshot = snapshotToolHistory(state)
    if (snapshot !== this.frozenToolHistory) this.frozenToolHistory = deepFreeze(snapshot)
    return snapshot
  }

  /** The derived-message cache: frozen projections, extended per unseen node. */
  private derived: Message[] = []
  /** Surface position (nodes projected) the cache has reached. */
  private derivedNodes = 0
  /** {@link SurfaceManager.contentGeneration} the cache was built under. */
  private derivedGeneration = 0

  deriveMessages(): Message[] {
    const surface = this.surface
    const nodes = surface.nodes
    const generation = surface.contentGeneration
    if (generation !== this.derivedGeneration) {
      this.derived = []
      this.derivedNodes = 0
      this.derivedGeneration = generation
    }
    for (const seq of nodes.slice(this.derivedNodes)) {
      // Surface sequences are built from this.log — seq is always a valid
      // index by construction. The non-null assertion expresses that invariant.
      // oxlint-disable-next-line typescript/no-non-null-assertion
      const msg = this.deriveEventMessage(this.log[seq]!)
      // A surface node is one of the five message-producing types, but an
      // empty-content assistant/message (a max-tokens step that hosts only
      // usage) derives to null and must not enter the transcript.
      if (msg) this.derived.push(msg)
    }
    this.derivedNodes = nodes.length
    return [...this.derived]
  }

  deriveEventMessage(event: SessionEvent): Message | null {
    return this.surfaceManager.deriveEventMessage(event)
  }
}

/**
 * In-memory session store (`ctx.sessions`).
 *
 * Persistence is intentionally not implemented here — the agent lifecycle
 * attaches a session-log writer to each published session's write handle;
 * a session published outside that lifecycle persists nothing.
 */
export class SessionStore extends Service implements SessionStoreInterface {
  readonly identity=Symbol('sessionStore')
  private store = new Map<SessionId, SessionEntry>()
  private updateFenced = false
  private updateRetiring: { entry: SessionEntry, consumed: boolean } | undefined
  private updateDisposedDispatch: SessionEntry | undefined
  // Only actual SessionStore-owned callback dispatch and flush lifetimes.
  // A detached entry can still have accepted observers in flight.
  private updateCallbacks = 0
  private beginUpdateCallback = (): (() => void) => {
    this.updateCallbacks++
    return () => { this.updateCallbacks-- }
  }
  private assertUpdateRoot(): void { if (this.updateFenced) throw new Error('PAIR_CORE_UPDATE_FENCED') }
  private updateRoot<T>(operation:()=>T): T {
    this.assertUpdateRoot()
    const release=this.beginUpdateCallback()
    try { return operation() } finally { release() }
  }
  protected fenceForUpdate() {
    this.assertUpdateRoot(); this.updateFenced = true
    const entries = [...this.store.values()]
    const projections = [...this.projections]
    for (const entry of entries) entry.updateFenced = true
    const busy = this.updateCallbacks!==0 || this.pendingBoundPreparations.size!==0 || this.boundStoreClosing || [...this.boundPreparations].some(p=>!entries.some(e=>e.session===p.session)) || entries.some(entry => entry.appending || entry.detachRequested || entry.announcement !== 'complete')
    const exactProjections = () => this.projections.length===projections.length && projections.every((p,i)=>this.projections[i]===p)
    const ids=entries.map(entry=>entry.id).sort()
    const confirmRemaining=(prefix:readonly SessionId[])=>!busy && this.updateFenced && this.updateCallbacks===0 && this.pendingBoundPreparations.size===0 && !this.boundStoreClosing && [...this.boundPreparations].every(p=>entries.some(e=>e.session===p.session&&!prefix.includes(e.id))) && exactProjections() && prefix.length<=ids.length && prefix.every((id,i)=>id===ids[i])
      && this.store.size===entries.length-prefix.length && entries.every(entry=>prefix.includes(entry.id)?!this.store.has(entry.id):this.store.get(entry.id)===entry && !entry.detachRequested)
    const valid=()=>confirmRemaining([])
    const namedFlushUsed=new Set<SessionInterface>()
    return { busy, ids, sessions: entries.map(entry=>entry.session), valid, confirmRemaining,
      confirmEmpty: () => entries.length===0 && valid(),
      confirmNamedClosed: () => confirmRemaining(ids),
      armNamedRetirement: (session: SessionInterface) => {
        const entry=entries.find(e=>e.session===session)
        if (!entry || !this.updateFenced || !entry.updateFenced || this.store.get(entry.id)!==entry || this.updateRetiring)
          throw new Error('PAIR_CORE_UPDATE_RETIREMENT_UNQUALIFIED')
        const witness={entry,consumed:false};this.updateRetiring=witness
        return {
          consume: (actual:SessionInterface) => {
            if (this.updateRetiring!==witness || this.updateDisposedDispatch!==entry || actual!==entry.session || this.store.has(entry.id) || witness.consumed) return false
            witness.consumed=true;return true
          },
          finish: () => {
            if (this.updateRetiring!==witness || this.updateDisposedDispatch || this.store.has(entry.id) || !witness.consumed) return false
            this.updateRetiring=undefined;return true
          },
        }
      },
      flushNamed: async (session:SessionInterface) => {
        // Sole exception for each captured original writer's named drain.
        if (busy || namedFlushUsed.has(session) || !valid() || !entries.some(entry=>entry.session===session)) throw new Error('PAIR_CORE_UPDATE_FLUSH_UNQUALIFIED')
        namedFlushUsed.add(session)
        return this.flushOwned(session,true)
      }, reopen: () => {
      if (!this.updateFenced) throw new Error('PAIR_CORE_UPDATE_FENCED')
      for (const entry of entries) entry.updateFenced = false
      this.updateFenced = false
    } }
  }
  private readonly projections: SessionMessageProjection[] = []
  // Lifetime inventory of preparations, not an authority or another store.
  // The actual persistence owner closes every handle; this simply releases
  // our own bound preparations even if the Store fiber is disposed first.
  private readonly boundPreparations=new Set<BoundSessionPreparation>()
  private readonly pendingBoundPreparations=new Set<Promise<BoundSessionPreparation>>()
  private boundStoreClosing=false

  get messageProjections(): readonly SessionMessageProjection[] {
    return this.projections
  }

  registerMessageProjection(projection: SessionMessageProjection): () => Promise<void> {
    return this.updateRoot(()=>{
      if (this.projections.some(item => item.type === projection.type)) {
        throw new Error(`session message projection "${projection.type}" is already registered`)
      }
      return this.ctx.effect(() => {
        this.projections.push(projection)
        return () => { this.projections.splice(this.projections.indexOf(projection), 1) }
      }, 'sessions.registerMessageProjection()')
    })
  }

  constructor(ctx: Context) {
    super(ctx, 'sessions')
    ctx.effect(()=>async()=>{
      this.boundStoreClosing=true
      // Preparation may already have consumed a claim and be reading its
      // native history. Await its caller-owned outcome; it cannot escape
      // after closing and the preparation path releases its exact owner.
      await Promise.allSettled([...this.pendingBoundPreparations])
      const outcomes=await Promise.allSettled([...this.boundPreparations].map(preparation=>preparation.close()))
      const errors=outcomes.filter((outcome):outcome is PromiseRejectedResult=>outcome.status==='rejected').map(outcome=>outcome.reason)
      if(errors.length)throw new AggregateError(errors,'PAIR_BOUND_SESSION_STORE_CLOSE_FAILED')
    },'sessions.boundLifetime()')
    ctx.inject(['typert'], (typeCtx) => {
      typeCtx.typert.lookups.register('session', {
        parameter: 'session',
        wire: 'sessionId',
        resource: 'session',
        hostTypeSymbol: '@deepseek-ai/dsh-session#Session',
        wireTypeSymbol: '@deepseek-ai/dsh-session/types#SessionId',
        resolve: sessionId => this.get(sessionId),
      })
    })
    ctx.inject(['sessionData'], async (dataCtx) => {
      await Promise.all([
        dataCtx.sessionData.register(requestHeaderStateDefinition),
        dataCtx.sessionData.register(requestContextStateDefinition),
        dataCtx.sessionData.register(toolHistoryStateDefinition),
      ])
    })
  }

  /**
   * Construct a store-owned, unentered Session from data that no other Session
   * was constructed from, with the store's message interpreters. Pairs with
   * {@link enter} + {@link announce}.
   * @param data - writable data; the caller still owns it when this throws.
   * @param options.mode - `create` for new data, `restore` for opened stored data.
   * @returns the store-owned session, not yet entered and read-only until announced.
   * @throws if a session with the data's id already exists or surface replay fails.
   */
  prepare(data: SessionData, options: SessionConstructionOptions): Session {
    return this.updateRoot(()=>{
      if(isBoundData(data))throw Error('PAIR_BOUND_SESSION_TYPED_DATA_REQUIRED')
      const id = data.header.id
      if (this.store.has(id)) throw new Error(`session "${id}" already exists`)
      const session = Session.fromData(data, { mode: options.mode, projections: this.projections })
      attachments.set(session, null)
      return session
    })
  }

  async prepareBound(claim:NativePublicationClaim):Promise<BoundSessionPreparation>{
    this.assertUpdateRoot()
    if(this.boundStoreClosing||!this.ctx.get('sessions')||originalService(this.ctx.get('sessions')!)!==originalService(this))
      throw Error('PAIR_BOUND_SESSION_STORE_UNAVAILABLE')
    const {promise,resolve,reject}=Promise.withResolvers<BoundSessionPreparation>()
    this.pendingBoundPreparations.add(promise)
    try{resolve(this.prepareBoundOwned(claim))}catch(error){reject(error)}
    try{return await promise}finally{this.pendingBoundPreparations.delete(promise)}
  }
  private async prepareBoundOwned(claim:NativePublicationClaim):Promise<BoundSessionPreparation>{
    const bound=await adoptBoundData(this.ctx,claim,this.projections)
    try{
      const origin:BoundOrigin=Object.freeze({store:originalService(this),data:originalService(bound.service),persistence:originalService(bound.persistence)})
      this.assertBoundOrigin(origin)
      if(this.store.has(bound.data.header.id))throw Error('PAIR_BOUND_SESSION_ID_LIVE')
      const preparation=buildBoundSession(bound,this.projections,()=>this.boundPreparations.delete(preparation))
      this.boundPreparations.add(preparation)
      boundOrigins.set(preparation.session,origin)
      attachments.set(preparation.session,null)
      return preparation
    }catch(e){await bound.owner.close();throw e}
  }

  /** Read-only exact own Session classification for native controls.
   * No caller can use it as append/admission authority. */
  isReceiptBound(session:SessionInterface):boolean {
    const origin=boundOrigins.get(session)
    if(!origin)return false
    this.assertBoundOrigin(origin)
    return true
  }

  /** Scoped caller is the actual title service; physical validation stays
   * in the original Store owner's context, not a nested scoped proxy. */
  isReceiptBoundTitle(session:SessionInterface,requester:object):boolean{
    const origin=boundOrigins.get(session)
    if(!origin)return false
    const entry=attachments.get(session),store=originalService(this),owner=entry&&actualTitle(entry.emitCtx)
    if(!entry||!owner||originalService(owner)!==originalService(requester)||store.get(session.id)!==session)throw Error('PAIR_NATIVE_TITLE_OWNER_INVALID')
    store.assertBoundOrigin(origin,entry.emitCtx)
    return true
  }

  /** One current mounted title service, exact physical terminal claim. */
  takeReceiptTitleTerminal(session:SessionInterface,claim:object,requester:object):TitleTerminal{
    const entry=attachments.get(session),owner=entry&&actualTitle(entry.emitCtx),record=titleTerminals.get(claim)
    if(!owner||originalService(owner)!==originalService(requester)||!record||record.owner!==originalService(owner)||record.session!==session||!originalService(this).isReceiptBoundTitle(session,requester))throw Error('PAIR_NATIVE_TITLE_OWNER_INVALID')
    titleTerminals.delete(claim);return record.terminal
  }

  appendReceiptTitle(session:SessionInterface,requester:object,claim:object):Promise<void>{
    const entry=attachments.get(session),owner=entry&&actualTitle(entry.emitCtx),publish=boundTitlePublications.get(session)
    if(!owner||originalService(owner)!==originalService(requester)||!owner.consumeReceiptTitlePublication||!publish||!originalService(this).isReceiptBoundTitle(session,requester))throw Error('PAIR_NATIVE_TITLE_OWNER_INVALID')
    // A service reference is not a publication permit. The actual mounted
    // title owner consumes its private exact one-shot revision claim.
    const title=owner.consumeReceiptTitlePublication(session,claim)
    if(!originalService(this).isReceiptBoundTitle(session,requester))throw Error('PAIR_NATIVE_TITLE_OWNER_INVALID')
    return publish(title.type,title.data,title.mode,title.previousTitleSeq,title.terminalAttemptId,title.signal)
  }

  private assertBoundOrigin(origin:BoundOrigin,context=this.ctx):void {
    const data=context.get('sessionData'),persistence=nativePersistenceIdentity(context),store=context.get('sessions')
    if(this.boundStoreClosing||!store||origin.store!==originalService(store)||origin.store!==originalService(this)||!data||originalService(data)!==origin.data||
      !persistence||originalService(persistence)!==origin.persistence)throw Error('PAIR_BOUND_SESSION_FOREIGN_STORE')
  }

  enter(session: SessionInterface): () => void {
    return this.updateRoot(()=>{
      const id = session.id
      const origin=boundOrigins.get(session)
      if(origin&&origin.store!==originalService(this))throw Error('PAIR_BOUND_SESSION_FOREIGN_STORE')
      const boundAdmission=boundSessionAdmission.get(session)
      if(boundAdmission&&(!boundAdmission()||enteredBoundSessions.has(session)))throw Error('PAIR_BOUND_SESSION_REENTRY_UNQUALIFIED')
      if(origin)this.assertBoundOrigin(origin)
      const carrier = scopeTarget(session, scopeOf(this.ctx))
      // This is the authoritative collision boundary after arbitrary unpublished
      // preparation. Only one exact same-id transaction can publish.
      if (this.store.has(id)) throw new Error(`session "${id}" already exists`)
      if (attachments.get(session) != null) throw new Error(`session "${id}" is already attached to a store`)
      const entry: SessionEntry = {
        id,
        session,
        carrier,
        emitCtx: this.ctx,
        beginObserver: this.beginUpdateCallback,
        announcement: 'pending',
        appending: false,
        detachRequested: false,
        detach: () => { this.detachEntered(entry) },
      }
      this.store.set(id, entry)
      attachments.set(session, entry)
      if(boundAdmission)enteredBoundSessions.add(session)
      let entered = true
      const detach = (): void => {
        if (!entered) return
        entered = false
        // A lifecycle listener may own the advanced detach capability. Keep the
        // entry and its publication hooks live until synchronous creation or append
        // publication unwinds, then publish the paired disposal edge.
        if (entry.announcement === 'dispatching' || entry.appending) {
          entry.detachRequested = true
          return
        }
        entry.detach()
      }
      return detach
    })
  }

  /** Remove one exact entered session and emit its paired disposal when announced. */
  private detachEntered(entry: SessionEntry): void {
    entry.detachRequested = false
    // A stale capability cannot remove observers or storage belonging to a
    // later same-id lifecycle.
    /* v8 ignore next -- enter() rejects replacement while this single-shot detach capability is live. */
    if (this.store.get(entry.id) !== entry) return
    this.store.delete(entry.id)
    attachments.set(entry.session, null)
    if (entry.announcement !== 'pending') this.emitDisposed(entry)
  }

  announce(session: SessionInterface): void {
    return this.updateRoot(()=>{
      const entry = this.liveEntryFor(session)
      const boundAdmission=boundSessionAdmission.get(session)
      if(boundAdmission&&!boundAdmission())throw Error('PAIR_BOUND_SESSION_UNAVAILABLE')
      if (entry.announcement !== 'pending') {
        throw new Error(`session "${entry.id}" was already announced`)
      }
      // Partial creation dispatch still requires disposal on rollback; listeners
      // cannot recursively begin another announcement.
      const callbackArgs: unknown[] = [session]
      entry.announcement = 'dispatching'
      try {
        const callbacks = collectSessionCallbacks(this.ctx, [entry.carrier, 'session/created', session])
        for (const callback of callbacks) {
          // Synchronous throws intentionally propagate and veto publication; the
          // yielded detach then emits the paired disposal edge. An async function
          // is nevertheless assignable to a void listener, so observe its returned
          // promise: rejection is too late to roll back and must be logged instead
          // of becoming unhandled.
          const release=this.beginUpdateCallback()
          let returned: unknown
          try { returned=callback(...callbackArgs) }
          catch (error: unknown) { release(); throw error }
          if (returned===null || typeof returned!=='object' && typeof returned!=='function') { release(); continue }
          void Promise.resolve(returned).then(release, (error: unknown) => {
            try { this.ctx.logger.warn(`session "${entry.id}": session/created listener rejected: ${String(error)}`) }
            finally { release() }
          })
        }
        entry.announcement = 'complete'
      } catch (error: unknown) {
        entry.announcement = 'failed'
        throw error
      } finally {
        if (entry.detachRequested) entry.detach()
      }
    })
  }

  /** Emit the paired teardown notification with per-listener containment. */
  private emitDisposed(entry: SessionEntry): void {
    const release=this.beginUpdateCallback()
    const callbackArgs: unknown[] = [entry.session]
    const previous=this.updateDisposedDispatch;this.updateDisposedDispatch=entry
    try {
      const callbacks = collectSessionCallbacks(this.ctx, [entry.carrier, 'session/disposed', entry.session])
      invokeContainedSessionObservers(this.ctx, 'session/disposed', entry.id, callbackArgs, callbacks, entry.beginObserver)
    } catch (error: unknown) {
      // `emit()` aggregates listener failures; name their messages. Any other
      // thrown value keeps its own text so the containment log never throws.
      /* v8 ignore next -- the dispatch contract throws AggregateError */
      const members = error instanceof AggregateError ? ` [${error.errors.map(String).join('; ')}]` : ''
      this.ctx.logger.warn(`session "${entry.id}": session/disposed dispatch threw: ${String(error)}${members}`)
    } finally { this.updateDisposedDispatch=previous;release() }
  }

  async flush(session: SessionInterface): Promise<boolean> {
    this.assertUpdateRoot()
    return this.flushOwned(session)
  }

  private async flushOwned(session: SessionInterface,named=false): Promise<boolean> {
    const release=this.beginUpdateCallback()
    try {
      const entry=this.liveEntryFor(session)
      const boundFlush=boundSessionFlushes.get(session)
      if(boundFlush&&!named){
        await boundFlush()
        if(this.liveEntryFor(session)!==entry||!boundSessionAdmission.get(session)?.())throw Error('PAIR_BOUND_SESSION_ENTRY_CHANGED')
      }
      const { carrier } = entry
      const callbackArgs: unknown[] = [session]
      const callbacks = collectSessionCallbacks(this.ctx, [carrier, 'session/flush', session])
      const results = await Promise.allSettled(callbacks.map((callback) => {
        try {
          return callback(...callbackArgs)
        } catch (error: unknown) {
          // Preserve the listener's exact rejection value; flush is a caller-owned
          // failure boundary, and Cordis listeners may throw arbitrary values.
          // oxlint-disable-next-line typescript/prefer-promise-reject-errors
          return Promise.reject(error)
        }
      }))
      const failure = results.find((result): result is PromiseRejectedResult => result.status === 'rejected')
      if (failure !== undefined) throw failure.reason
      return boundFlush!==undefined||callbacks.length > 0
    } finally { release() }
  }

  /** Return the exact live entry; detached/prepared objects reject. */
  private liveEntryFor(session: SessionInterface): SessionEntry {
    const origin=boundOrigins.get(session)
    if(origin)this.assertBoundOrigin(origin)
    const entry = attachments.get(session)
    if (entry == null || this.store.get(entry.id) !== entry) {
      throw new Error(`session "${session.id}" is not live in this store`)
    }
    return entry
  }

  get(id: SessionId): SessionInterface | undefined {
    return this.store.get(id)?.session
  }

  list(): SessionInterface[] {
    return [...this.store.values()].map(entry => entry.session)
  }

}

export default SessionStore
