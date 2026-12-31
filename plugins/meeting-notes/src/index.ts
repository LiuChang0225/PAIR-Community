/** Pair recording workflow, persistence, cloud/local recognizers, and logged minutes.
 * @module
 */
import { Context, Service, symbols, FiberState } from '@deepseek-ai/cordis'
import z from '@deepseek-ai/schemastery'
import { mkdir, readFile, lstat, realpath } from 'node:fs/promises'
import { createHash, randomUUID } from 'node:crypto'
import { join } from 'node:path'
import { setTimeout as delay } from 'node:timers/promises'
import { credentialRef } from '@deepseek-ai/dsh-credentials'
import type {} from '@deepseek-ai/dsh-experimental-speech-to-text'
import type {} from '@deepseek-ai/dsh-agent-default-model'
import type {} from '@deepseek-ai/dsh-client-connection'
import type {} from '@deepseek-ai/dsh-host-webserver'
import type {} from '@deepseek-ai/dsh-session-persistence'
import { MeetingStore } from './store.ts'
import { bindWindowsMeetingOwner } from './windows-update.ts'
import { MeetingError } from './validation.ts'
import { openBailian } from './bailian.ts'
import { openLocal } from './local.ts'
import { generateMinutes } from './summary.ts'
import { installMeetingHttp } from './http.ts'
import { meetingView as view } from './projections.ts'
import type { Config, MeetingAction, MeetingActionAcknowledgment, MeetingActionId, MeetingActionReceipt, MeetingActionRequest, MeetingCatalog, MeetingHandoff, MeetingId, MeetingRecord, MeetingRequest, MeetingSentence, MeetingTranscriber, MeetingView } from './types.ts'

export type * from './types.ts'
export { MeetingHandoffError, meetingActionId, parseMeetingActionAcknowledgment, parseMeetingActionReceipt, parseMeetingActionRequest, parseMeetingHandoff } from './handoff.ts'

declare module '@deepseek-ai/cordis' {
  interface Context {
    /** Shared recording, transcript, and minutes workflow. */
    meetingNotes: MeetingNotes
  }
}

interface ActiveRecording {
  startup: AbortController | undefined
  transcriber: MeetingTranscriber | undefined
  writes: Promise<void>
  failure: MeetingError | undefined
}

// The Cordis host traces service methods through proxies. A module-private
// WeakMap keyed by the original native owner closes the store bypass without
// imposing JavaScript private-member receiver constraints on ordinary APIs.
const stores = new WeakMap<object, MeetingStore>()
function storeOf(service: MeetingNotes): MeetingStore {
  const original = (service as MeetingNotes & { [symbols.original]?: MeetingNotes })[symbols.original] ?? service
  const store=stores.get(original)
  if (!store) throw new MeetingError('storage')
  return store
}

/** One private recording store whose recognizers outlive individual UI panels. */
export class MeetingNotes extends Service {
  static inject = ['webServer', 'connection', 'credentials', 'agents', 'sessions', 'sessionPersistence', 'agentDefaultModel', 'systemPrompt', 'tools']
  static Config: z<Config> = z.object({
    dataDir: z.string().required(),
    bailianUrl: z.string().required(), bailianModel: z.string().min(1).required(),
    credentialRef: z.string().min(1).required(), localProvider: z.string().min(1).required(),
    maxRecordingSeconds: z.natural().min(1).max(36000).required(),
    maxChunkBytes: z.natural().min(2).required(), maxRecords: z.natural().min(1).required(),
    maxTranscriptChars: z.natural().min(1).required(), maxNotesChars: z.natural().min(1).required(),
    maxResultBytes: z.natural().min(1).required(),
    requestTimeoutMs: z.natural().min(1).required(), summaryTimeoutMs: z.natural().min(1).required(),
    localSegmentSeconds: z.number().min(1).required(), localSilenceSeconds: z.number().min(0).required(),
    localSpeechThreshold: z.number().min(0).max(1).required(),
    captureChunkMs: z.natural().min(100).required(), maxUploadQueueBytes: z.natural().min(2).required(),
    pollIntervalMs: z.natural().min(100).required(),
  })
  /** Plugin-format persistence shared with the authenticated audio route. */
  private readonly active = new Map<MeetingId, ActiveRecording>()
  private readonly operations = new Map<MeetingId, Promise<void>>()
  private admissions: Promise<void> = Promise.resolve()
  private readonly lifetime = new AbortController()
  private readonly background = new AbortController()
  private readonly summaries = new Set<Promise<MeetingView>>()
  private readonly reprocessing = new Map<MeetingId, { controller: AbortController; done: Promise<void> }>()
  private stopping = false
  private updateEpoch: string | undefined
  private readonly updateRoots = new Set<Promise<unknown>>()
  private updateDrained: string | undefined
  private updateDisposed: boolean = false
  private lockDone: Promise<void> = Promise.resolve()
  private readonly releaseLock = Promise.withResolvers<void>()

  constructor(ctx: Context, readonly config: Config) {
    super(ctx, 'meetingNotes')
    credentialRef(config.credentialRef)
    const url = new URL(config.bailianUrl)
    if (url.username || url.password || (url.protocol !== 'wss:' && !(url.protocol === 'ws:' && ['localhost', '127.0.0.1', '[::1]'].includes(url.hostname)))) {
      throw new MeetingError('invalid')
    }
    if (config.captureChunkMs * 32 > config.maxChunkBytes || config.maxChunkBytes > config.maxUploadQueueBytes
      || config.localSegmentSeconds > config.maxRecordingSeconds) throw new MeetingError('invalid')
    stores.set(this, new MeetingStore(config))
  }

  async [Service.init](): Promise<void> {
    await mkdir(this.config.dataDir, { recursive: true, mode: 0o700 })
    const ready = Promise.withResolvers<void>()
    this.lockDone = storeOf(this).exclusive(async () => {
      await storeOf(this).initialize(); ready.resolve()
      await this.releaseLock.promise
      await storeOf(this).flush()
    })
    void this.lockDone.then(undefined, (error: unknown) => { ready.reject(error) })
    await ready.promise
    this.ctx.effect(() => async () => {
      this.stopping = true
      this.background.abort(new MeetingError('disposed'))
      for (const active of this.active.values()) active.startup?.abort(new MeetingError('disposed'))
      const deadline = setTimeout(() => { this.lifetime.abort(new MeetingError('disposed')) }, this.config.requestTimeoutMs)
      try {
        // The update path already drained every admitted root durably while
        // keeping admission closed. Do not run ordinary forced recording
        // finish/cancellation here or manufacture proof from allSettled.
        if (this.updateDrained !== undefined) {
          if (this.active.size || this.reprocessing.size || this.summaries.size || this.updateRoots.size) throw new MeetingError('storage')
          await storeOf(this).flush()
        } else {
        await this.admissions
        await Promise.allSettled([...this.reprocessing.values()].map(job => job.done))
        await Promise.allSettled([...this.summaries])
        await Promise.allSettled([...this.active.keys()].map(id => this.finishOwned(id, true)))
        await Promise.allSettled([...this.operations.values()])
        }
      } finally {
        clearTimeout(deadline)
        this.lifetime.abort(new MeetingError('disposed'))
        if (this.updateDrained !== undefined && process.platform === 'win32') {
          // During the actual original disposal, failed/unknown physical
          // release cannot become a positive receipt. Leave the real writer
          // untouched if exact pre-release observation fails.
          await storeOf(this).verifyWindowsBeforeRelease(AbortSignal.timeout(this.config.requestTimeoutMs))
        }
        this.releaseLock.resolve()
        await this.lockDone
      }
      if (this.updateDrained !== undefined) this.updateDisposed=true
    })
    installMeetingHttp(this.ctx, this, this.config)
  }

  private admitted(): void { if (this.stopping) throw new MeetingError('disposed') }
  private admitRoot<T>(operation: () => Promise<T>): Promise<T> {
    if (this.updateEpoch !== undefined) throw new MeetingError('conflict')
    const work = operation()
    this.updateRoots.add(work)
    const forget = (): void => { this.updateRoots.delete(work) }
    void work.then(forget, forget)
    return work
  }
  private serialize<T>(id: MeetingId, operation: () => Promise<T>): Promise<T> {
    return this.admitRoot(() => this.serializeOwned(id, operation))
  }
  private serializeOwned<T>(id: MeetingId, operation: () => Promise<T>, finalizing = false): Promise<T> {
    const result = (this.operations.get(id) ?? Promise.resolve()).then(() => {
      if (!finalizing) this.admitted()
      return operation()
    })
    const settled = result.then(() => undefined, () => undefined)
    this.operations.set(id, settled)
    void settled.then(() => { if (this.operations.get(id) === settled) this.operations.delete(id) })
    return result
  }

  /** Detached audio metadata and read-only route address, no store writer. */
  audioRecord(id: MeetingId): MeetingRecord { return storeOf(this).get(id) }
  audioPath(id: MeetingId, sequence: number): string { return storeOf(this).audioPath(id, sequence) }

  /** Installation-owned owner capability. This does not authorize a profile
   * stop, plugin install, or update. Active capture/model/retry is deliberately
   * not interrupted. The host coordinator decides completeness. */
  fenceForUpdate(): { readonly epoch: string; valid(): boolean; quiet(): boolean; drain(signal: AbortSignal): Promise<string>; reopen(): void; confirmDisposed(signal: AbortSignal): Promise<string> } {
    const win = process.platform === 'win32' && process.arch === 'x64'
    if (this.stopping || this.updateEpoch !== undefined || (!win && !(process.platform === 'darwin' && process.arch === 'arm64'))) throw new MeetingError('conflict')
    const owner = this.ctx, fiber = owner.fiber, uid = fiber.uid
    const original = <T extends object>(value: T | undefined): T | undefined => value && ((Reflect.get(value, symbols.original) ?? value) as T)
    const service = original(this)
    if (uid === null || fiber.state !== FiberState.ACTIVE || original(owner.get('meetingNotes')) !== service) throw new MeetingError('conflict')
    const windows = win ? bindWindowsMeetingOwner(owner, this.config.dataDir) : undefined
    const epoch = this.updateEpoch = randomUUID()
    const admitted = [...this.updateRoots]
    const blockedAtFence = this.active.size || this.summaries.size || this.reprocessing.size
    const valid = (): boolean => {
      if (this.updateEpoch !== epoch || this.stopping || fiber.uid !== uid || fiber.state !== FiberState.ACTIVE) return false
      try { return original(owner.get('meetingNotes')) === service && (!windows || windows.valid()) } catch { return false }
    }
    const quiet = (): boolean => valid() && !blockedAtFence && this.active.size === 0 &&
      this.summaries.size === 0 && this.reprocessing.size === 0 && this.updateRoots.size === 0 && this.operations.size === 0
    const assertEpoch = () => { if (!valid()) throw new MeetingError('conflict') }
    const digest = (v: string) => createHash('sha256').update(v).digest('hex')
    return Object.freeze({
      epoch, valid, quiet,
      drain: async (signal: AbortSignal) => {
        assertEpoch(); signal.throwIfAborted()
        if (blockedAtFence) throw new MeetingError('conflict')
        await Promise.all(admitted); signal.throwIfAborted(); assertEpoch()
        if (this.active.size || this.summaries.size || this.reprocessing.size || this.updateRoots.size || this.operations.size) throw new MeetingError('conflict')
        const writer = join(this.config.dataDir, 'writer.lock')
        const before=await lstat(writer)
        if (!before.isFile() || before.isSymbolicLink() || before.nlink!==1 || await realpath(writer)!==writer || (await readFile(writer, 'utf8')) !== process.pid+'\n') throw new MeetingError('storage')
        const durable = await storeOf(this).flushForUpdate(signal,windows)
        signal.throwIfAborted(); assertEpoch()
        const after=await lstat(writer)
        if (after.dev!==before.dev||after.ino!==before.ino||after.nlink!==1||(await readFile(writer,'utf8'))!==process.pid+'\n') throw new MeetingError('storage')
        this.updateDrained=digest(epoch+'|'+durable)
        return this.updateDrained
      },
      reopen: () => { assertEpoch(); this.updateEpoch=undefined; this.updateDrained=undefined; storeOf(this).resetWindowsDrain() },
      confirmDisposed: async (signal: AbortSignal) => {
        signal.throwIfAborted()
        if (this.updateEpoch!==epoch || this.updateDrained===undefined || !this.updateDisposed || !this.stopping) throw new MeetingError('storage')
        await this.lockDone
        try { await lstat(join(this.config.dataDir, 'writer.lock')); throw new MeetingError('storage') }
        catch (error) { if ((error as NodeJS.ErrnoException).code!=='ENOENT') throw error }
        const observed = windows ? await storeOf(this).confirmWindowsReleased(signal) : undefined
        signal.throwIfAborted()
        return digest(epoch+'|'+this.updateDrained+'|native-writer-released'+(observed?'|'+observed:''))
      },
    })
  }

  /** Read source records and provider readiness without opening a microphone or recognizing audio.
   * @param query - title, transcript, or minutes keyword.
   * @returns browser-safe catalog and configured limits.
   */
  async catalog(query: string): Promise<MeetingCatalog> {
    const key = await this.ctx.credentials.resolve(credentialRef(this.config.credentialRef))
    const speech = this.ctx.get('speechToText')
    const local = speech?.snapshot().providers.find(provider => provider.id === this.config.localProvider)
    return {
      records: storeOf(this).summaries(query),
      providers: [{ id: 'bailian', ready: key !== undefined, model: this.config.bailianModel },
        { id: 'local', ready: local !== undefined && ['ready', 'standby'].includes(local.preparation.phase), model: this.config.localProvider }],
      summaryModel: this.ctx.agentDefaultModel.currentSelection(),
      limits: { maxRecordingSeconds: this.config.maxRecordingSeconds, maxChunkBytes: this.config.maxChunkBytes,
        captureChunkMs: this.config.captureChunkMs, maxUploadQueueBytes: this.config.maxUploadQueueBytes,
        pollIntervalMs: this.config.pollIntervalMs, requestTimeoutMs: this.config.requestTimeoutMs,
        summaryTimeoutMs: this.config.summaryTimeoutMs, maxResultBytes: this.config.maxResultBytes },
    }
  }

  /** Read committed recording detail.
   * @param id - admitted identity.
   * @returns committed detail without private chunk information.
   */
  get(id: MeetingId): MeetingView { return view(storeOf(this).get(id)) }

  /** Persist an explicitly reviewed action with exact retained source evidence.
   * @param id - existing inactive recording.
   * @param request - parsed caller-issued identity, expected action/source versions, and review.
   * @returns the committed pending action, or its identical latest retry.
   */
  retainAction(id: MeetingId, request: MeetingActionRequest): Promise<MeetingAction> {
    this.admitted()
    return this.serialize(id, () => storeOf(this).retainAction(id, request))
  }

  /** Read verified pending actions without acknowledging a personal consumer.
   * @param id - existing inactive recording.
   * @returns the actual retained handoff; stale versions or missing evidence fail explicitly.
   */
  exportHandoff(id: MeetingId): MeetingHandoff {
    this.admitted()
    return storeOf(this).exportHandoff(id)
  }

  /** Save a consumer's declared durable acceptance; this does not verify the consumer's item store.
   * @param id - existing inactive meeting.
   * @param request - parsed receipt identity and exact action version.
   * @returns the durable receipt, with identical latest retries admitted once.
   */
  acknowledgeAction(id: MeetingId, request: MeetingActionAcknowledgment): Promise<MeetingActionReceipt> {
    this.admitted()
    return this.serialize(id, () => storeOf(this).acknowledgeAction(id, request))
  }

  /** Reconcile a lost acknowledgment response against the current retained action version.
   * @param id - existing meeting.
   * @param actionId - stable retained action identity.
   * @param actionVersion - exact version; superseded versions fail explicitly.
   * @returns the recorded consumer declaration or null while pending.
   */
  getActionReceipt(id: MeetingId, actionId: MeetingActionId, actionVersion: number): MeetingActionReceipt | null {
    this.admitted()
    return storeOf(this).getActionReceipt(id, actionId, actionVersion)
  }

  private recognitionFailure(id: MeetingId, active: ActiveRecording, error: MeetingError): void {
    if (active.failure) return
    active.failure = error
    active.writes = active.writes.then(async () => {
      await storeOf(this).change(id, (record) => { record.transcription = 'failed'; record.failure = error.code })
    }).catch((cause: unknown) => { this.ctx.logger.warn('Meeting recognition state could not be saved', cause); active.failure = new MeetingError('storage', cause) })
  }

  private sentence(id: MeetingId, active: ActiveRecording, offsetMs: number, idOffset: number, sentence: MeetingSentence): void {
    active.writes = active.writes.then(async () => {
      await storeOf(this).change(id, (record) => {
        const next = { ...sentence, id: sentence.id + idOffset, startMs: sentence.startMs + offsetMs, endMs: sentence.endMs + offsetMs }
        const index = record.sentences.findIndex(item => item.id === next.id)
        if (index !== -1 && record.sentences[index]?.final) return
        const length = record.sentences.reduce((sum, item) => sum + item.text.length, 0)
          - (record.sentences[index]?.text.length ?? 0) + next.text.length
        if (length > this.config.maxTranscriptChars) throw new MeetingError('limit')
        if (index === -1) record.sentences.push(next); else record.sentences[index] = next
        if (next.final) record.transcriptRevision++
      })
    }).catch((error: unknown) => {
      this.recognitionFailure(id, active, error instanceof MeetingError ? error : new MeetingError('storage', error))
    })
  }

  private async open(
    id: MeetingId, active: ActiveRecording, replay = false,
    receive?: (sentence: MeetingSentence) => void, signal = this.lifetime.signal,
  ): Promise<void> {
    const record = storeOf(this).get(id)
    const offsetMs = replay ? 0 : record.samples / 16
    const idOffset = replay ? 0 : record.sentences.reduce((max, sentence) => Math.max(max, sentence.id), -1) + 1
    const sentence = receive ?? ((value: MeetingSentence): void => { this.sentence(id, active, offsetMs, idOffset, value) })
    const failed = (error: MeetingError): void => { this.recognitionFailure(id, active, error) }
    const startup = new AbortController()
    active.startup = startup
    try {
      this.admitted()
      if (record.provider === 'bailian') {
        const key = await this.ctx.credentials.resolve(credentialRef(this.config.credentialRef))
        if (!key) throw new MeetingError('credential')
        active.transcriber = await openBailian(this.config, key.value, record.language, signal, startup.signal, sentence, failed)
      } else {
        const speech = this.ctx.get('speechToText')
        if (!speech) throw new MeetingError('localUnavailable')
        active.transcriber = openLocal(speech, this.config, record.language, signal, sentence, failed)
      }
    } catch (error) {
      failed(error instanceof MeetingError ? error : new MeetingError('transcription', error))
    } finally { active.startup = undefined }
    await active.writes
  }

  /** Create one recording, with independent capture and recognition outcomes.
   * @param request - explicit source and provider choice.
   * @returns record after recognition startup or its visible failure.
   */
  create(request: MeetingRequest): Promise<MeetingView> {
    this.admitted()
    const result = this.admitRoot(() => this.admissions.then(() => this.serializeOwned(request.id, async () => {
      this.admitted()
      if (this.active.has(request.id)) return this.get(request.id)
      if (this.active.size) throw new MeetingError('conflict')
      const record = await storeOf(this).create(request)
      const active: ActiveRecording = { startup: undefined, transcriber: undefined, writes: Promise.resolve(), failure: undefined }
      this.active.set(record.id, active)
      await this.open(record.id, active)
      return this.get(record.id)
    })))
    this.admissions = result.then(() => undefined, () => undefined)
    return result
  }

  /** Save audio before offering it to ASR; a failed recognizer never discards admitted audio.
   * @param id - active recording.
   * @param sequence - dense chunk sequence.
   * @param bytes - canonical mono PCM16 at 16 kHz.
   * @returns the committed record after audio admission.
   */
  append(id: MeetingId, sequence: number, bytes: Uint8Array): Promise<MeetingView> {
    this.admitted()
    return this.serialize(id, async () => {
      const active = this.active.get(id)
      if (!active) {
        if (sequence >= storeOf(this).get(id).chunks.length) throw new MeetingError('conflict')
        await storeOf(this).append(id, sequence, bytes)
        return this.get(id)
      }
      if (active.failure?.code === 'storage') throw active.failure
      if (await storeOf(this).append(id, sequence, bytes)) {
        try { if (!active.failure) await active.transcriber?.push(bytes) }
        catch (error) { this.recognitionFailure(id, active, error instanceof MeetingError ? error : new MeetingError('transcription', error)) }
      }
      return this.get(id)
    })
  }

  private async drain(active: ActiveRecording): Promise<void> {
    const transcriber = active.transcriber
    active.transcriber = undefined
    if (transcriber) {
      try { await transcriber.finish() }
      catch (error) { active.failure ??= error instanceof MeetingError ? error : new MeetingError('transcription', error) }
      finally { await transcriber.dispose() }
    }
    await active.writes
  }

  /** Pause after draining the active recognizer; resume opens a fresh stream on the retained audio clock.
   * @param id - active recording.
   * @param paused - requested capture state.
   * @returns committed state.
   */
  pause(id: MeetingId, paused: boolean): Promise<MeetingView> {
    this.admitted()
    return this.serialize(id, async () => {
      const active = this.active.get(id)
      if (!active) throw new MeetingError('conflict')
      if (storeOf(this).get(id).phase === (paused ? 'paused' : 'recording')) return this.get(id)
      if (paused) await this.drain(active)
      await storeOf(this).change(id, (record) => {
        record.phase = paused ? 'paused' : 'recording'
        if (active.failure) { record.failure = active.failure.code; record.transcription = 'failed' }
      })
      if (!paused) {
        active.failure = undefined
        await storeOf(this).change(id, (record) => { record.failure = null; record.transcription = 'running' })
        await this.open(id, active)
      }
      return this.get(id)
    })
  }

  /** Finish once all earlier audio requests and final sentence callbacks have settled.
   * @param id - recording identity.
   * @param interrupted - whether capture or shutdown ended the recording unexpectedly.
   * @returns the retained, completed or interrupted record.
   */
  finish(id: MeetingId, interrupted: boolean = false): Promise<MeetingView> {
    return this.admitRoot(() => this.finishOwned(id, interrupted))
  }
  private finishOwned(id: MeetingId, interrupted: boolean): Promise<MeetingView> {
    return this.serializeOwned(id, async () => {
      const active = this.active.get(id)
      if (!active) return this.get(id)
      await this.drain(active)
      await storeOf(this).change(id, (record) => {
        record.phase = interrupted ? 'interrupted' : 'completed'
        record.transcription = active.failure ? 'failed' : 'completed'
        record.failure = interrupted ? 'interrupted' : (active.failure?.code ?? null)
        record.sentences = record.sentences.filter(sentence => sentence.final)
      })
      this.active.delete(id)
      return this.get(id)
    }, true)
  }

  /** Retain user edits with an explicit revision check.
   * @param id - inactive record.
   * @param revision - detail revision shown to the editor.
   * @param patch - explicit title, transcript, or minutes edits.
   * @returns the committed revision.
   */
  edit(
    id: MeetingId, revision: number,
    patch: { title?: string | undefined; sentences?: MeetingSentence[] | undefined; notes?: string | undefined },
  ): Promise<MeetingView> {
    this.admitted()
    return this.serialize(id, async () => view(await storeOf(this).change(id, (record) => {
      if (record.revision !== revision || this.active.has(id) || this.reprocessing.has(id) || record.summaryState === 'running') throw new MeetingError('conflict')
      if (patch.title !== undefined) record.title = patch.title
      if (patch.sentences !== undefined) {
        if (patch.sentences.reduce((sum, sentence) => sum + sentence.text.length, 0) > this.config.maxTranscriptChars) throw new MeetingError('limit')
        record.sentences = patch.sentences; record.transcriptRevision++
      }
      if (patch.notes !== undefined) {
        if (patch.notes.length > this.config.maxNotesChars) throw new MeetingError('limit')
        record.notes = patch.notes
        record.notesRevision = record.transcriptRevision
      }
    })))
  }

  /** Add an explicit user bookmark while preserving the recording clock.
   * @param id - active or completed record.
   * @param label - user-owned bounded label.
   * @returns updated record.
   */
  mark(id: MeetingId, label: string): Promise<MeetingView> {
    this.admitted()
    return this.serialize(id, async () => view(await storeOf(this).change(id, (record) => {
      record.marks.push({ timeMs: record.samples / 16, label })
    })))
  }

  /** Run a separately logged minutes turn; retries retain existing minutes until success.
   * @param id - inactive recording with confirmed transcript.
   * @returns updated minutes or a visible failure that preserves previous content.
   */
  summarize(id: MeetingId): Promise<MeetingView> {
    this.admitted()
    const result = this.serialize(id, async () => {
      const source = storeOf(this).get(id)
      if (this.active.has(id) || this.reprocessing.has(id) || source.summaryState === 'running') throw new MeetingError('conflict')
      await storeOf(this).change(id, (record) => { record.summaryState = 'running' })
      try {
        const generated = await generateMinutes(this.ctx, source, this.config, this.background.signal,
          async (sessionId) => { await storeOf(this).change(id, (record) => { record.summarySessionId = sessionId }) })
        await storeOf(this).change(id, (record) => {
          record.notes = generated.notes; record.notesRevision = source.transcriptRevision
          record.notesSessionId = generated.sessionId; record.notesModel = generated.model
          record.summaryState = 'completed'
        })
      } catch (error) {
        this.ctx.logger.warn('Meeting minutes generation failed', error)
        await storeOf(this).change(id, (record) => { record.summaryState = 'failed' })
      }
      return this.get(id)
    })
    this.summaries.add(result)
    void result.then(() => { this.summaries.delete(result) }, () => { this.summaries.delete(result) })
    return result
  }

  /** Explicitly reopen a retained recording for recovery of browser-queued audio.
   * @param id - record whose unacknowledged chunks the user chose to recover.
   * @returns reopened capture state; previously saved audio remains immutable.
   */
  resume(id: MeetingId): Promise<MeetingView> {
    this.admitted()
    return this.serialize(id, async () => {
      if (this.active.has(id)) return this.get(id)
      if (this.active.size || this.reprocessing.has(id) || storeOf(this).get(id).summaryState === 'running') throw new MeetingError('conflict')
      await storeOf(this).change(id, (record) => { record.phase = 'recording'; record.transcription = 'running'; record.failure = null })
      const active: ActiveRecording = { startup: undefined, transcriber: undefined, writes: Promise.resolve(), failure: undefined }
      this.active.set(id, active)
      await this.open(id, active)
      return this.get(id)
    })
  }

  /** Start user-requested re-transcription without replacing the current text before success.
   * @param id - retained inactive recording.
   * @returns admitted background state; catalog/detail polling observes completion.
   */
  retryTranscription(id: MeetingId): Promise<MeetingView> {
    this.admitted()
    return this.serialize(id, async () => {
      const source = storeOf(this).get(id)
      if (this.active.has(id) || this.reprocessing.has(id) || source.summaryState === 'running') throw new MeetingError('conflict')
      await storeOf(this).change(id, (record) => { record.transcription = 'running'; record.failure = null })
      const job = { controller: new AbortController(), done: Promise.resolve() }
      this.reprocessing.set(id, job)
      job.done = this.replay(source, job.controller.signal)
      void job.done.then(() => { this.reprocessing.delete(id) }, (error: unknown) => {
        this.reprocessing.delete(id); this.ctx.logger.warn('Meeting transcription retry could not settle', error)
      })
      return this.get(id)
    })
  }

  private async replay(source: MeetingRecord, caller: AbortSignal): Promise<void> {
    const signal = AbortSignal.any([this.background.signal, caller])
    const active: ActiveRecording = { startup: undefined, transcriber: undefined, writes: Promise.resolve(), failure: undefined }
    const staged: MeetingSentence[] = []
    const cancel = (): void => {
      active.failure ??= new MeetingError('interrupted')
      void active.transcriber?.dispose().catch((error: unknown) => { this.ctx.logger.warn('Meeting retry cancellation failed', error) })
    }
    signal.addEventListener('abort', cancel, { once: true })
    try {
      await this.open(source.id, active, true, (sentence) => {
        const index = staged.findIndex(item => item.id === sentence.id)
        if (index !== -1 && staged[index]?.final) return
        if (staged.reduce((sum, item) => sum + item.text.length, 0) + sentence.text.length > this.config.maxTranscriptChars) {
          throw new MeetingError('limit')
        }
        if (index === -1) staged.push(sentence); else staged[index] = sentence
      }, signal)
      signal.throwIfAborted()
      for (const chunk of source.chunks) {
        signal.throwIfAborted()
        if (active.failure) throw active.failure
        await active.transcriber?.push(await readFile(storeOf(this).audioPath(source.id, chunk.sequence)))
        if (source.provider === 'bailian') await delay(chunk.bytes / 32, undefined, { signal })
      }
      await this.drain(active)
      signal.throwIfAborted()
      if (active.failure) throw active.failure
      await storeOf(this).change(source.id, (record) => {
        record.sentences = staged.filter(sentence => sentence.final)
        record.transcriptRevision++; record.transcription = 'completed'; record.failure = null
      })
    } catch (error) {
      this.ctx.logger.warn('Meeting transcription retry failed', error)
      await storeOf(this).change(source.id, (record) => {
        record.transcription = 'failed'; record.failure = error instanceof MeetingError ? error.code : 'transcription'
      })
    } finally {
      signal.removeEventListener('abort', cancel)
      await active.transcriber?.dispose()
      await active.writes
    }
  }

  /** Cancel only the selected re-transcription job.
   * @param id - background job's recording.
   * @returns after its recognizer and pending writes settle.
   */
  async cancelTranscription(id: MeetingId): Promise<void> {
    await this.admitRoot(async () => {
      const job = this.reprocessing.get(id)
      if (!job) throw new MeetingError('conflict')
      job.controller.abort()
      await job.done
    })
  }

  /** Delete an inactive recording with no outstanding minutes or retry work.
   * @param id - explicitly selected record.
   * @returns after metadata and audio cleanup.
   */
  remove(id: MeetingId): Promise<void> {
    this.admitted()
    return this.serialize(id, async () => {
      if (this.active.has(id) || this.reprocessing.has(id)) throw new MeetingError('conflict')
      await storeOf(this).remove(id)
    })
  }
}

export default MeetingNotes
