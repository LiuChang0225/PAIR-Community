/** Root-owned capture, upload recovery and meeting commands shared across native views.
 * @module
 */
import { z } from 'zod'
import { randomUUID } from '@deepseek-ai/dsh-util-crypto'
import type { HostObservable } from '@deepseek-ai/dsh-client-ui-slots'
import type { MeetingActionRequest, MeetingCatalog, MeetingFailureCode, MeetingId, MeetingRequest, MeetingView } from '../types.ts'
import { catalogSchema, meetingId, MeetingError, viewSchema } from '../validation.ts'
import { CaptureError, MeetingCapture, needsCaptureGuidance } from './capture.ts'
import { canRemoveRecording } from './recording-state.ts'
import { AudioOutbox, type PendingAudio } from './outbox.ts'
import { download, meetingMarkdown, recoveryWave } from './export.ts'
import { handoffFailureSchema, MeetingHandoffError } from '../handoff.ts'

/** Failure identities understood by the receiving locale dictionary. */
export type ClientFailure = MeetingFailureCode | CaptureError['code'] | 'upload' | 'unavailable' | 'noSession' | 'busy'
/** Browser-safe pending-audio status without raw PCM in React snapshots. */
export interface Recovery {
  id: MeetingId
  title: string
  bytes: number
}
/** One stable source for the workbench and the cross-page recording capsule. */
export interface MeetingSnapshot {
  catalog: MeetingCatalog | null
  selected: MeetingId | null
  record: MeetingView | null
  phase: 'idle' | 'acquiring' | 'recording' | 'paused' | 'stopping'
  active: MeetingId | null
  activeTitle: string
  transitioning: boolean
  query: string
  samples: number
  levels: { microphone: number; shared: number }
  recoveries: Recovery[]
  recoveryReady: boolean
  error: ClientFailure | null
  working: 'save' | 'summary' | 'transcribe' | 'remove' | 'recover' | null
  notice: { sequence: number; key: 'saved' | 'removed' | 'added' | 'exported' | 'failed'; code: ClientFailure | null } | null
}

interface RecordingOperation {
  id: MeetingId
  title: string
  capture: MeetingCapture
  nextSequence: number
  samples: number
  queuedBytes: number
  persistence: Promise<void>
  uploads: Promise<void>
  failure: ClientFailure | null
  created: boolean
  limits: MeetingCatalog['limits']
  stop: Promise<void> | undefined
  transition: Promise<void> | undefined
}

const receipt = viewSchema.pick({ nextSequence: true, samples: true, phase: true, transcription: true, failure: true })
const confirmation = z.object({ removed: z.boolean().optional(), cancelled: z.boolean().optional() })

/** Resolve a safe locale key from a failed operation.
 * @param error - captured operation failure.
 * @returns a stable user-facing failure code.
 */
export function codeOf(error: unknown): ClientFailure {
  if (error instanceof MeetingError || error instanceof CaptureError) return error.code
  if (error instanceof MeetingHandoffError) return error.failure.code === 'unavailable' ? 'conflict' : error.failure.code
  return 'unavailable'
}

/** Capture and queue ownership remain here while React panels mount and unmount. */
export class MeetingController implements HostObservable<MeetingSnapshot> {
  private snapshot: MeetingSnapshot = { catalog: null, selected: null, record: null, phase: 'idle', active: null,
    activeTitle: '', transitioning: false, query: '', samples: 0, levels: { microphone: 0, shared: 0 }, recoveries: [], recoveryReady: false, error: null, working: null, notice: null }
  private readonly listeners = new Set<() => void>()
  private readonly lifetime = new AbortController()
  private readonly outbox = new AudioOutbox()
  // Keep unsubmitted titles in this tab's plugin lifetime, never in browser storage.
  private readonly draftTitles = new Map<string, string>()
  titleFor = (scope: string): string => this.draftTitles.get(scope) ?? ''
  setTitle = (scope: string, title: string): void => {
    if (title) this.draftTitles.set(scope, title)
    else this.draftTitles.delete(scope)
  }

  private readonly details = new Map<MeetingId, MeetingView>()
  private operation: RecordingOperation | undefined
  private refreshing: Promise<void> | undefined
  private timer: ReturnType<typeof setTimeout> | undefined
  private disposal: Promise<void> | undefined
  private disposed = false
  private closing = false
  private noticeSequence = 0
  private queried: string | undefined

  getSnapshot = (): MeetingSnapshot => this.snapshot
  subscribe = (listener: () => void): (() => void) => {
    this.listeners.add(listener)
    return () => { this.listeners.delete(listener) }
  }
  private publish(patch: Partial<MeetingSnapshot>): void {
    if (this.disposed) return
    this.snapshot = { ...this.snapshot, ...patch }
    for (const listener of this.listeners) {
      try { listener() } catch (error) { console.error('Meeting view observer failed', error) }
    }
  }

  private async request<T>(route: string, schema: z.ZodType<T>, input?: unknown, pcm?: ArrayBuffer): Promise<T> {
    const limits = this.snapshot.catalog?.limits
    const timeout = limits ? limits.requestTimeoutMs + (route === '/summary' ? limits.summaryTimeoutMs : 0) : undefined
    const signal = timeout === undefined ? this.lifetime.signal : AbortSignal.any([this.lifetime.signal, AbortSignal.timeout(timeout)])
    const response = await fetch('api/pair-meetings' + route, {
      method: input === undefined && pcm === undefined ? 'GET' : 'POST',
      ...(pcm !== undefined ? { headers: { 'Content-Type': 'application/octet-stream', 'X-Pair-Meeting': '1' }, body: pcm }
        : input === undefined ? {} : { headers: { 'Content-Type': 'application/json', 'X-Pair-Meeting': '1' }, body: JSON.stringify(input) }),
      signal,
    })
    const text = await response.text()
    if (limits && new TextEncoder().encode(text).byteLength > limits.maxResultBytes) throw new MeetingError('limit')
    const value: unknown = JSON.parse(text)
    if (!response.ok) {
      const actionFailure = z.object({ handoffFailure: handoffFailureSchema }).safeParse(value)
      if (actionFailure.success) throw new MeetingHandoffError(actionFailure.data.handoffFailure)
      const failure = z.object({ code: z.string() }).safeParse(value)
      const known = ['invalid', 'missing', 'conflict', 'limit', 'storage', 'credential', 'transcription', 'localUnavailable', 'summary', 'interrupted', 'disposed']
      throw new MeetingError(failure.success && known.includes(failure.data.code) ? failure.data.code as MeetingFailureCode : 'invalid')
    }
    return schema.parse(value)
  }

  private retain(record: MeetingView): void {
    const previous = this.details.get(record.id)
    if (previous && previous.revision > record.revision) return
    this.details.set(record.id, record)
    if (this.snapshot.selected === record.id) this.publish({ record })
  }

  /** Start a lifecycle-owned catalog poll; source tracks remain independent.
   * @returns after the initial catalog and recovery queue have been inspected.
   */
  async start(): Promise<void> {
    this.polling = true
    await this.refresh()
  }

  private polling = false
  private schedulePoll(): void {
    if (!this.polling || this.timer !== undefined || this.disposed || this.closing || !this.snapshot.catalog) return
    this.timer = setTimeout(() => {
      this.timer = undefined
      void this.refresh()
    }, this.snapshot.catalog.limits.pollIntervalMs)
  }

  /** Read retained records and pending recovery audio.
   * @returns after the shared refresh operation settles.
   */
  refresh = (): Promise<void> => {
    if (this.refreshing) return this.refreshing
    this.refreshing = (async () => {
      try {
        const query = this.snapshot.query
        const catalog = await this.request('/catalog?q=' + encodeURIComponent(query), catalogSchema)
        if (query !== this.snapshot.query) return
        this.queried = query
        this.publish({ catalog, error: this.operation?.failure
          ?? (needsCaptureGuidance(this.snapshot.error) ? this.snapshot.error : null) })
        await this.refreshRecovery()
        const selected = this.snapshot.selected
        if (selected) this.retain(await this.request('/record/' + selected, viewSchema))
      } catch (error) { if (!this.disposed) this.publish({ error: codeOf(error) }) }
    })().finally(() => { this.refreshing = undefined; this.schedulePoll() })
    return this.refreshing
  }

  /** Search saved recording content.
   * @param query - title, transcript, or minutes keyword.
   * @returns after the requested search is available.
   */
  search = async (query: string): Promise<void> => {
    this.publish({ query })
    await this.refresh()
    if (this.queried !== query && this.snapshot.query === query && !this.snapshot.error) await this.refresh()
  }

  private async refreshRecovery(): Promise<void> {
    const grouped = new Map<MeetingId, Recovery>()
    let pending: PendingAudio[]
    try { pending = await this.outbox.list() }
    catch (error) { throw new MeetingError('storage', error) }
    for (const chunk of pending) {
      if (chunk.id === this.operation?.id) continue
      const group = grouped.get(chunk.id) ?? { id: chunk.id, title: chunk.title, bytes: 0 }
      group.bytes += chunk.pcm.byteLength; grouped.set(chunk.id, group)
    }
    this.publish({ recoveries: [...grouped.values()], recoveryReady: true })
  }

  /** Select one saved record without touching an active capture.
   * @param id - requested retained record, or null for the create view.
   * @returns after its detail is available.
   */
  select = async (id: MeetingId | null): Promise<void> => {
    this.publish({ selected: id, record: id ? this.details.get(id) ?? null : null, error: null })
    if (!id) return
    try { this.retain(await this.request('/record/' + id, viewSchema)) }
    catch (error) { this.publish({ error: codeOf(error) }) }
  }

  /** Start explicit source capture after checking local recovery capacity.
   * @param request - user-reviewed mode, provider, title, and language.
   * @param deviceId - selected browser microphone.
   * @param scope - workspace that owns the submitted title, captured before asynchronous permission checks.
   * @returns after capture starts or all acquired sources are released.
   */
  record = async (request: Omit<MeetingRequest, 'id'>, deviceId: string, scope: string): Promise<void> => {
    const catalog = this.snapshot.catalog
    if (!catalog) { this.publish({ error: 'conflict' }); throw new MeetingError('conflict') }
    const rejected = this.operation || this.snapshot.recoveries.length ? 'conflict'
      : !this.snapshot.recoveryReady ? 'storage' : null
    if (rejected) { this.publish({ error: rejected }); throw new MeetingError(rejected) }
    const id = meetingId.parse(randomUUID())
    const submittedTitle = this.titleFor(scope)
    const capture = new MeetingCapture()
    const operation: RecordingOperation = { id, title: request.title, capture, nextSequence: 0, samples: 0,
      queuedBytes: 0, persistence: Promise.resolve(), uploads: Promise.resolve(), failure: null, created: false,
      limits: catalog.limits, stop: undefined, transition: undefined }
    this.operation = operation
    this.publish({ phase: 'acquiring', active: id, activeTitle: request.title, samples: 0, error: null })
    try {
      await capture.prepare(request.mode, deviceId)
      if (!this.ownsCapture(operation)) throw new CaptureError('captureInterrupted')
      operation.created = true
      const record = await this.request('/create', viewSchema, { ...request, id })
      if (!this.ownsCapture(operation)) throw new CaptureError('captureInterrupted')
      operation.nextSequence = record.nextSequence; operation.samples = record.samples
      this.publish({ selected: id, record })
      this.details.set(id, record)
      await capture.start(catalog.limits, (pcm) => { this.enqueue(operation, pcm) }, (error: CaptureError) => {
        if (this.operation !== operation || operation.stop) return
        operation.failure ??= error.code
        this.publish({ error: error.code })
        void this.stop(true)
      })
      if (!this.ownsCapture(operation)) throw new CaptureError('captureInterrupted')
      if (this.titleFor(scope) === submittedTitle) this.draftTitles.delete(scope)
      this.publish({ phase: 'recording' })
      await this.refresh()
    } catch (error) {
      if (!operation.stop) operation.failure ??= codeOf(error)
      await capture.dispose()
      if (operation.created) {
        try { this.retain(await this.request('/finish', viewSchema, { id, interrupted: true })) }
        catch (cleanupError) { console.warn('Meeting startup cleanup could not confirm Host state', cleanupError) }
      }
      if (this.operation === operation) {
        this.operation = undefined
        this.publish({ phase: 'idle', active: null, error: operation.failure })
      }
      if (!operation.stop) throw error
    }
  }

  private ownsCapture(operation: RecordingOperation): boolean { return this.operation === operation && operation.stop === undefined }

  private enqueue(operation: RecordingOperation, source: ArrayBuffer): void {
    const limits = operation.limits
    if (this.operation !== operation) return
    const remaining = Math.min(limits.maxRecordingSeconds * 32000 - operation.samples * 2,
      limits.maxUploadQueueBytes - operation.queuedBytes)
    const length = Math.max(0, Math.min(source.byteLength, Math.floor(remaining / 2) * 2))
    if (length) {
      const chunk: PendingAudio = { id: operation.id, sequence: operation.nextSequence++,
        title: operation.title, pcm: source.slice(0, length) }
      operation.samples += length / 2; operation.queuedBytes += length
      this.publish({ samples: operation.samples, levels: operation.capture.levels() })
      operation.persistence = operation.persistence.then(async () => {
        await this.outbox.save(chunk)
        operation.uploads = operation.uploads.then(async () => {
          if (operation.failure) return
          try {
            await this.upload(chunk)
            await this.outbox.acknowledge(chunk)
            operation.queuedBytes -= chunk.pcm.byteLength
          } catch (error) {
            operation.failure = error instanceof MeetingError && error.code !== 'storage' ? error.code : 'upload'
            this.publish({ error: operation.failure })
            void this.stop(true)
          }
        })
      }).catch((error: unknown) => {
        operation.failure = 'storage'; this.publish({ error: 'storage' })
        console.error('Meeting browser audio storage failed', error)
        void this.stop(true)
      })
    }
    if (length < source.byteLength || operation.samples / 16000 >= limits.maxRecordingSeconds) {
      if (operation.queuedBytes >= limits.maxUploadQueueBytes) operation.failure = 'limit'
      void this.stop(operation.failure !== null)
    }
  }

  private async upload(chunk: PendingAudio): Promise<void> {
    try { await this.request(`/chunk/${chunk.id}/${chunk.sequence}`, receipt, undefined, chunk.pcm) }
    catch (error) {
      if (error instanceof MeetingError && ['invalid', 'conflict', 'limit', 'storage', 'disposed'].includes(error.code)) throw error
      await this.request(`/chunk/${chunk.id}/${chunk.sequence}`, receipt, undefined, chunk.pcm)
    }
  }

  /** Pause or resume the current capture without surrendering source tracks.
   * @returns after both producer and Host have reached the requested state.
   */
  pause = (): Promise<void> => {
    const operation = this.operation
    const limits = this.snapshot.catalog?.limits
    if (!operation || !limits || operation.stop || !['recording', 'paused'].includes(this.snapshot.phase)) return Promise.resolve()
    if (operation.transition) return operation.transition
    const paused = this.snapshot.phase === 'recording'
    this.publish({ transitioning: true })
    operation.transition = (async () => { try {
      if (paused) {
        await operation.capture.pause(true, limits.requestTimeoutMs)
        await operation.persistence; await operation.uploads
      }
      const record = await this.request('/pause', viewSchema, { id: operation.id, paused })
      this.retain(record)
      if (!paused && !operation.stop) await operation.capture.pause(false, limits.requestTimeoutMs)
      if (this.operation === operation && !operation.stop) this.publish({ phase: paused ? 'paused' : 'recording' })
    } catch (error) { operation.failure = codeOf(error); this.publish({ error: operation.failure }); void this.stop(true) }
    finally {
      operation.transition = undefined
      if (this.operation === operation) this.publish({ transitioning: false })
    } })()
    return operation.transition
  }

  /** Drain the final PCM, release sources, and optionally generate minutes.
   * @param interrupted - source, upload or unload failure.
   * @returns after recording finalization and the automatic minutes attempt.
   */
  stop = (interrupted: boolean = false): Promise<void> => {
    const operation = this.operation
    if (!operation) return Promise.resolve()
    if (operation.stop) return operation.stop
    this.publish({ phase: 'stopping' })
    operation.stop = this.finishOperation(operation, interrupted)
    return operation.stop
  }

  private async finishOperation(operation: RecordingOperation, interrupted: boolean): Promise<void> {
    await operation.transition
    try {
      await operation.capture.pause(true, operation.limits.requestTimeoutMs)
    } catch (error) { operation.failure ??= codeOf(error) }
    finally { await operation.capture.dispose() }
    await operation.persistence; await operation.uploads
    let record: MeetingView | undefined
    if (operation.created) {
      try {
        record = await this.request('/finish', viewSchema, { id: operation.id, interrupted: interrupted || operation.failure !== null })
        this.retain(record)
      } catch (error) { operation.failure ??= codeOf(error) }
    }
    if (this.operation === operation) {
      this.operation = undefined
      this.publish({ phase: 'idle', active: null, transitioning: false, levels: { microphone: 0, shared: 0 }, error: operation.failure })
    }
    await this.refresh()
    if (!interrupted && !operation.failure && record?.sentences.some(sentence => sentence.final && sentence.text.trim())) {
      try { await this.summarize(record.id) }
      catch (error) { console.warn('Automatic meeting minutes failed; the recording is retained', error) }
    }
  }

  private notice(key: NonNullable<MeetingSnapshot['notice']>['key'], code: ClientFailure | null = null): void {
    this.publish({ notice: { sequence: ++this.noticeSequence, key, code } })
  }
  /** Dismiss only the currently displayed transient outcome. */
  dismissNotice = (): void => { this.publish({ notice: null }) }
  /** Report a successful explicit conversation handoff. */
  added = (): void => { this.notice('added') }
  /** Show a localized operation failure.
   * @param code - failure to localize in the global outcome surface.
   */
  report = (code: ClientFailure): void => { this.notice('failed', code) }

  private async command(route: string, id: MeetingId, working: MeetingSnapshot['working'], input: object = {}): Promise<MeetingView> {
    this.publish({ working })
    try {
      const record = await this.request(route, viewSchema, { id, ...input })
      this.retain(record)
      if (route === '/summary' && record.summaryState === 'failed') throw new MeetingError('summary')
      return record
    } catch (error) { this.report(codeOf(error)); throw error }
    finally { this.publish({ working: null }); await this.refresh() }
  }

  /** Generate minutes for a retained recording.
   * @param id - saved record.
   * @returns after a logged minutes turn settles.
   */
  summarize = async (id: MeetingId): Promise<void> => { await this.command('/summary', id, 'summary') }
  /** Start a saved-audio recognition retry.
   * @param id - saved record.
   * @returns after a transcription retry is admitted.
   */
  transcribe = async (id: MeetingId): Promise<void> => { await this.command('/transcribe', id, 'transcribe') }
  /** Cancel the selected recognition retry.
   * @param id - retried record.
   * @returns after the background recognizer stops.
   */
  cancelTranscription = async (id: MeetingId): Promise<void> => {
    await this.request('/cancel-transcription', confirmation, { id }); await this.refresh()
  }
  /** Commit edits against the viewed revision.
   * @param record - exact viewed revision.
   * @param patch - edited fields.
   * @returns after the revision check and save.
   */
  save = async (record: MeetingView, patch: { title?: string; notes?: string; sentences?: MeetingView['sentences'] }): Promise<void> => {
    await this.command('/edit', record.id, 'save', { revision: record.revision, patch }); this.notice('saved')
  }
  /** Persist the explicitly reviewed action without replacing its identity after a lost response.
   * @param id - retained recording.
   * @param request - stable action identity, exact source versions and review fields.
   * @returns after commit and detail refresh; the owning form reports typed failures and retains its draft.
   */
  retainAction = async (id: MeetingId, request: MeetingActionRequest): Promise<void> => {
    this.publish({ working: 'save' })
    try {
      this.retain(await this.request('/action', viewSchema, { id, request }))
      this.notice('saved')
    } finally { this.publish({ working: null }); await this.refresh() }
  }
  /** Add a highlight on the recording clock.
   * @param id - current record.
   * @param label - user bookmark text.
   * @returns after the bookmark commits.
   */
  mark = async (id: MeetingId, label: string): Promise<void> => { this.retain(await this.request('/mark', viewSchema, { id, label })) }
  /** Delete an explicitly confirmed recording.
   * @param id - explicitly confirmed inactive record.
   * @returns after Host and browser audio cleanup.
   */
  remove = async (id: MeetingId): Promise<void> => {
    const state = this.snapshot
    const row = state.record?.id === id ? state.record : state.catalog?.records.find(item => item.id === id)
    if (state.working || state.active || !row || !canRemoveRecording(row) || state.recoveries.some(item => item.id === id)) {
      this.report('conflict')
      throw new MeetingError('conflict')
    }
    this.publish({ working: 'remove' })
    try {
      await this.request('/remove', z.object({ removed: z.literal(true) }), { id })
      // Join any pre-delete poll before evicting its result. A coalesced refresh
      // alone could otherwise put the just-deleted row back in the list.
      await this.refreshing
      this.details.delete(id)
      const { catalog, selected } = this.snapshot
      this.publish({
        catalog: catalog && { ...catalog, records: catalog.records.filter(item => item.id !== id) },
        ...(selected === id ? { selected: null, record: null } : {}),
      })
      await this.outbox.clear(id)
      this.notice('removed')
    } catch (error) { this.report(codeOf(error)); throw error }
    finally { this.publish({ working: null }); await this.refresh() }
  }

  /** Recover queued PCM only after the user requests continuation of that record.
   * @param id - recording with browser-persisted unacknowledged chunks.
   * @returns after all queued audio and the Host finish have settled.
   */
  recover = async (id: MeetingId): Promise<void> => {
    this.publish({ working: 'recover' })
    try {
      const record = await this.request('/record/' + id, viewSchema)
      const chunks = (await this.outbox.list()).filter(chunk => chunk.id === id)
      if (chunks.some(chunk => chunk.sequence >= record.nextSequence)) await this.request('/resume', viewSchema, { id })
      for (const chunk of chunks) { await this.upload(chunk); await this.outbox.acknowledge(chunk) }
      this.retain(await this.request('/finish', viewSchema, { id, interrupted: true }))
      this.notice('saved')
    } catch (error) { this.report(codeOf(error)); throw error }
    finally { this.publish({ working: null }); await this.refresh() }
  }
  /** Download only the unacknowledged audio fragments.
   * @param id - pending recording.
   * @param filename - localized download name.
   * @returns after constructing the recovery artifact.
   */
  exportRecovery = async (id: MeetingId, filename: string): Promise<void> => {
    const chunks = (await this.outbox.list()).filter(chunk => chunk.id === id)
    download(recoveryWave(chunks.map(chunk => chunk.pcm)), filename); this.notice('exported')
  }
  /** Remove the explicitly discarded browser recovery data.
   * @param id - user-confirmed recovery cache.
   * @returns after its explicit removal.
   */
  clearRecovery = async (id: MeetingId): Promise<void> => { await this.outbox.clear(id); await this.refreshRecovery() }
  /** Download the reviewed recording as Markdown.
   * @param record - reviewed record.
   */
  exportMarkdown = (record: MeetingView): void => { download(new Blob([meetingMarkdown(record)], { type: 'text/markdown;charset=utf-8' }), record.title + '.md'); this.notice('exported') }

  /** Release capture and pending writes before closing polling and network observation.
   * @returns shared disposal completion.
   */
  dispose(): Promise<void> {
    if (!this.disposal) this.disposal = (async () => {
      this.closing = true
      clearTimeout(this.timer)
      await this.stop(true)
      this.disposed = true; this.lifetime.abort()
      await this.refreshing
      clearTimeout(this.timer); this.listeners.clear()
    })()
    return this.disposal
  }
}
