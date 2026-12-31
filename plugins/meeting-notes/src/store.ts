/** Atomic recording metadata and individually committed PCM chunks.
 * @module
 */
import { createHash } from 'node:crypto'
import { mkdir, readdir, readFile, stat, writeFile, rm, open, realpath, lstat } from 'node:fs/promises'
import { join, isAbsolute, dirname, relative } from 'node:path'
import { isDeepStrictEqual } from 'node:util'
import { writeFileAtomic, withFileLock } from '@deepseek-ai/dsh-atomic-write'
import type { Config, MeetingAction, MeetingActionAcknowledgment, MeetingActionId, MeetingActionReceipt, MeetingActionRequest, MeetingHandoff, MeetingId, MeetingRecord, MeetingRequest } from './types.ts'
import { MeetingError, meetingId, readRecord, recordSchema } from './validation.ts'
import { MeetingHandoffError, meetingSourceVersion, requireMeetingEvidence } from './handoff.ts'
import { meetingHandoff, meetingView } from './projections.ts'
import { observeWindowsMeeting, windowsMeetingPin } from './windows-update.ts'
import type { WindowsMeetingBinding, WindowsMeetingPin, WindowsMeetingDirectory, WindowsMeetingFile } from './windows-update.ts'

function widestJson(values: readonly string[]): string {
  return values.reduce((largest, value) => Buffer.byteLength(JSON.stringify(value)) > Buffer.byteLength(JSON.stringify(largest))
    ? value : largest, '')
}

const lifecycleBudget = {
  phase: widestJson(recordSchema.shape.phase.options),
  transcription: widestJson(recordSchema.shape.transcription.options),
  summaryState: widestJson(recordSchema.shape.summaryState.options),
  failure: widestJson(recordSchema.shape.failure.unwrap().options),
}

/** Canonical mono PCM16 WAV header, including an unfinished recording's committed audio.
 * @param bytes - even PCM payload length.
 * @returns the 44-byte little-endian header.
 */
export function waveHeader(bytes: number): Buffer {
  const header = Buffer.alloc(44)
  header.write('RIFF', 0); header.writeUInt32LE(bytes + 36, 4); header.write('WAVEfmt ', 8)
  header.writeUInt32LE(16, 16); header.writeUInt16LE(1, 20); header.writeUInt16LE(1, 22)
  header.writeUInt32LE(16000, 24); header.writeUInt32LE(32000, 28)
  header.writeUInt16LE(2, 32); header.writeUInt16LE(16, 34); header.write('data', 36)
  header.writeUInt32LE(bytes, 40)
  return header
}

/** Private recording store with serialized changes and a lifetime writer lock. */
export class MeetingStore {
  private readonly records = new Map<MeetingId, MeetingRecord>()
  private queue: Promise<void> = Promise.resolve()
  // Exactly the committed paths touched by this store lifetime. Never rescan
  // all historical audio merely to prepare a small plugin update.
  private readonly updateDirty = new Map<string, string>()
  private readonly updateDirs = new Set<string>()
  private updateFault = false
  private readonly windowsPins = new Map<string, WindowsMeetingPin>()
  private windowsDrain: { binding: WindowsMeetingBinding; writer: WindowsMeetingPin; directories: readonly WindowsMeetingDirectory[] } | undefined
  private readonly windows = process.platform === 'win32' && process.arch === 'x64'
  // Observe actual original committed entries. Lack of physical identity must
  // not alter ordinary committed metadata or grant update eligibility.
  private async rememberWindows(path: string, directory: boolean, replace = false): Promise<void> {
    if (!this.windows) return
    try {
      const pin = await windowsMeetingPin(path, directory)
      const previous = this.windowsPins.get(path)
      if (!replace && previous !== undefined && !isDeepStrictEqual(pin, previous)) throw new MeetingError('storage')
      this.windowsPins.set(path, pin)
    } catch { this.updateFault = true }
  }
  constructor(private readonly config: Config) {
    if (!isAbsolute(config.dataDir)) throw new MeetingError('invalid')
  }

  /** Inspect existing records and preserve interrupted audio.
   * @returns after every admitted record is loaded and recovery metadata is committed.
   */
  async initialize(): Promise<void> {
    await mkdir(this.config.dataDir, { recursive: true, mode: 0o700 })
    await this.rememberWindows(this.config.dataDir, true)
    for (const name of await readdir(this.config.dataDir)) {
      if (!name.endsWith('.json')) continue
      const id = meetingId.parse(name.slice(0, -5))
      const record = readRecord(JSON.parse(await readFile(this.path(id), 'utf8')))
      if (record.id !== id) throw new MeetingError('storage')
      for (const chunk of record.chunks) {
        if ((await stat(this.audioPath(id, chunk.sequence))).size !== chunk.bytes) throw new MeetingError('storage')
      }
      this.records.set(id, record)
      await this.rememberWindows(join(this.config.dataDir, id), true)
      if (record.phase === 'recording' || record.phase === 'paused' || record.summaryState === 'running' || record.transcription === 'running') {
        await this.change(id, (next) => {
          if (next.phase === 'recording' || next.phase === 'paused') {
            next.phase = 'interrupted'; next.transcription = 'failed'
          }
          if (next.summaryState === 'running') next.summaryState = 'failed'
          if (next.transcription === 'running') next.transcription = 'failed'
          next.failure = 'interrupted'
          next.sentences = next.sentences.filter(item => item.final)
        })
      }
    }
  }

  /** Hold the private root's cross-process writer lock through plugin lifetime.
   * @param operation - initialization and active service lifetime.
   * @returns after operation settles and the lock releases.
   */
  exclusive(operation: () => Promise<void>): Promise<void> {
    return withFileLock(join(this.config.dataDir, 'writer'), async () => {
      await this.rememberWindows(join(this.config.dataDir, 'writer.lock'), false)
      await operation()
    }, { waitMs: this.config.requestTimeoutMs })
  }

  /** Read complete saved records.
   * @returns detached records in creation order, newest first.
   */
  list(): MeetingRecord[] {
    return [...this.records.values()].map(record => structuredClone(record)).sort((a, b) => b.createdAt - a.createdAt)
  }
  /** Project search results before copying transcript and chunk arrays.
   * @param query - title, transcript, or minutes keyword.
   * @returns browser list metadata, newest first.
   */
  summaries(query: string): import('./types.ts').MeetingCatalog['records'] {
    const term = query.toLocaleLowerCase()
    return [...this.records.values()].filter(record => !term || record.title.toLocaleLowerCase().includes(term)
      || record.notes.toLocaleLowerCase().includes(term)
      || record.sentences.some(sentence => sentence.text.toLocaleLowerCase().includes(term)))
      .sort((a, b) => b.createdAt - a.createdAt)
      .map(({ id, title, mode, provider, createdAt, phase, samples, summaryState, transcription, sentences, notes }) => ({
        id, title, mode, provider, createdAt, phase, samples, summaryState, transcription,
        hasTranscript: sentences.some(sentence => sentence.final && sentence.text.trim() !== ''),
        hasNotes: notes.trim() !== '',
      }))
  }
  /** Read one committed recording.
   * @param id - admitted recording identity.
   * @returns detached committed metadata.
   */
  get(id: MeetingId): MeetingRecord {
    const record = this.records.get(id)
    if (!record) throw new MeetingError('missing')
    return structuredClone(record)
  }
  /** Address one admitted recording chunk.
   * @param id - admitted identity.
   * @param sequence - committed chunk sequence.
   * @returns its private PCM path.
   */
  audioPath(id: MeetingId, sequence: number): string { return join(this.config.dataDir, id, `${sequence}.pcm`) }
  private path(id: MeetingId): string { return join(this.config.dataDir, id + '.json') }

  private serialize<T>(operation: () => Promise<T>): Promise<T> {
    const pending = this.queue.then(operation)
    this.queue = pending.then(() => undefined, (error: unknown) => {
      if (!(error instanceof MeetingError) && !(error instanceof MeetingHandoffError) || error instanceof MeetingError && error.code === 'storage' || error instanceof MeetingHandoffError && error.failure.code === 'storage') this.updateFault = true
    })
    return pending
  }

  /** Create a recording before any PCM is accepted.
   * @param request - resolved explicit recording intent.
   * @returns committed initial record.
   */
  create(request: MeetingRequest): Promise<MeetingRecord> {
    return this.serialize(async () => {
      const previous = this.records.get(request.id)
      if (previous) {
        if (previous.title !== request.title || previous.mode !== request.mode
          || previous.provider !== request.provider || previous.language !== request.language) throw new MeetingError('conflict')
        return structuredClone(previous)
      }
      if (this.records.size >= this.config.maxRecords) throw new MeetingError('limit')
      const id = request.id
      const record: MeetingRecord = { schemaVersion: 1, ...request, createdAt: Date.now(), revision: 0, transcriptRevision: 0,
        phase: 'recording', transcription: 'running', failure: null, samples: 0, chunks: [], sentences: [],
        marks: [], notes: '', notesRevision: null, summaryState: 'idle', summarySessionId: null,
        notesSessionId: null, notesModel: null, handoff: { schemaVersion: 1, minutesVersion: 0, actions: [] } }
      await mkdir(join(this.config.dataDir, id), { mode: 0o700 })
      await this.rememberWindows(join(this.config.dataDir, id), true)
      this.updateDirs.add(join(this.config.dataDir, id)); this.updateDirs.add(this.config.dataDir)
      await this.commit(record)
      return structuredClone(record)
    })
  }

  /** Commit a metadata mutation without publishing an unsuccessful write.
   * @param id - admitted recording.
   * @param mutate - synchronous edit of a detached record.
   * @returns detached new metadata after disk replacement.
   * @throws MeetingError with code limit when an existing action's complete outputs cannot fit; prior metadata remains committed.
   */
  change(id: MeetingId, mutate: (record: MeetingRecord) => void): Promise<MeetingRecord> {
    return this.serialize(async () => {
      const next = this.get(id)
      const previous = structuredClone(next)
      mutate(next); next.revision++
      next.handoff ??= { schemaVersion: 1, minutesVersion: 0, actions: [] }
      if (next.notes !== previous.notes || next.notesRevision !== previous.notesRevision
        || next.notesSessionId !== previous.notesSessionId) next.handoff.minutesVersion++
      if (next.handoff.actions.length && !this.fitsOutputBudget(next)) throw new MeetingError('limit')
      await this.commit(next)
      return structuredClone(next)
    })
  }

  private async commit(record: MeetingRecord): Promise<void> {
    const bytes = JSON.stringify(record) + '\n'
    await writeFileAtomic(this.path(record.id), bytes, { mode: 0o600, dirMode: 0o700 })
    await this.rememberWindows(this.path(record.id), false, true)
    this.updateDirty.set(this.path(record.id), createHash('sha256').update(bytes).digest('hex'))
    this.updateDirs.add(this.config.dataDir)
    this.records.set(record.id, record)
  }

  /** Persist a reviewed action by explicit identity and expected version.
   * @param id - existing inactive recording; no recording is created by this operation.
   * @param request - parsed review input with exact source versions and full original sentences.
   * @returns the committed pending action; an identical latest retry returns its original version.
   * @throws MeetingHandoffError for stale versions, unresolved evidence, or an uncommitted write.
   */
  retainAction(id: MeetingId, request: MeetingActionRequest): Promise<MeetingAction> {
    return this.serialize(async () => {
      const record = this.handoffRecord(id)
      const previous = record.handoff?.actions.find(action => action.id === request.id)
      const { expectedVersion, ...input } = request
      if (previous?.version === expectedVersion + 1) {
        const { version: _version, transfer: _transfer, receipt: _receipt, ...saved } = previous
        if (isDeepStrictEqual(saved, input)) return structuredClone(previous)
      }
      if ((previous?.version ?? 0) !== expectedVersion) {
        throw new MeetingHandoffError({ code: 'conflict', reason: 'actionVersion' })
      }
      if (!isDeepStrictEqual(request.source, meetingSourceVersion(record))) {
        throw new MeetingHandoffError({ code: 'conflict', reason: 'sourceVersion' })
      }
      requireMeetingEvidence(record, request.evidence)
      const action: MeetingAction = { ...structuredClone(input), version: expectedVersion + 1, transfer: 'pending', receipt: null }
      record.handoff ??= { schemaVersion: 1, minutesVersion: 0, actions: [] }
      record.handoff.actions = [...record.handoff.actions.filter(item => item.id !== action.id), action]
      record.revision++
      await this.commitHandoff(record)
      return structuredClone(action)
    })
  }

  /** Read a pending export and verify it against the actual retained meeting source.
   * @param id - existing inactive recording with at least one explicitly retained action.
   * @returns a detached version-1 handoff; no personal acceptance or write is performed.
   * @throws MeetingHandoffError for unavailable actions/evidence or stale transcript/minutes versions.
   */
  exportHandoff(id: MeetingId): MeetingHandoff {
    const record = this.handoffRecord(id)
    const actions = record.handoff?.actions ?? []
    if (!actions.length) throw new MeetingHandoffError({ code: 'unavailable', reason: 'actions' })
    for (const action of actions) {
      this.requireActionSource(record, action)
    }
    return meetingHandoff(record)
  }

  private requireActionSource(record: MeetingRecord, action: MeetingAction): void {
    const source = meetingSourceVersion(record)
    if (action.source.meetingRevision > source.meetingRevision || action.source.transcriptRevision !== source.transcriptRevision
      || action.source.minutesVersion !== source.minutesVersion) throw new MeetingHandoffError({ code: 'conflict', reason: 'sourceVersion' })
    requireMeetingEvidence(record, action.evidence)
  }

  private fitsOutputBudget(record: MeetingRecord): boolean {
    const detail = meetingView(record), handoff = meetingHandoff(record)
    // Status settlement, safe-integer counters and UUID minutes Sessions must still fit after content admission.
    const counter = Number.MAX_SAFE_INTEGER, session = '00000000-0000-4000-8000-000000000000'
    const detailBudget = { ...detail, ...lifecycleBudget, revision: counter, transcriptRevision: counter,
      samples: counter, nextSequence: counter, notesRevision: counter, summarySessionId: session, notesSessionId: session,
      handoff: detail.handoff ? { ...detail.handoff, minutesVersion: counter } : undefined }
    const handoffBudget = { ...handoff,
      source: { ...handoff.source, meetingRevision: counter, transcriptRevision: counter, minutesVersion: counter } }
    return [detailBudget, handoffBudget]
      .every(value => Buffer.byteLength(JSON.stringify(value)) <= this.config.maxResultBytes)
  }

  private async commitHandoff(record: MeetingRecord): Promise<void> {
    if (!this.fitsOutputBudget(record)) {
      throw new MeetingHandoffError({ code: 'limit', reason: 'content' })
    }
    try { await this.commit(record) }
    catch (error) { throw new MeetingHandoffError({ code: 'storage', reason: 'commit' }, error) }
  }

  /** Record a consumer-declared durable receipt against the current action and unchanged source.
   * @param id - existing inactive meeting.
   * @param request - declaration issued after the consumer's own durable commit.
   * @returns the saved receipt; identical retries preserve its timestamp and meeting revision.
   * @throws MeetingHandoffError when a version is stale or the same version already has another receipt.
   */
  acknowledgeAction(id: MeetingId, request: MeetingActionAcknowledgment): Promise<MeetingActionReceipt> {
    return this.serialize(async () => {
      const record = this.handoffRecord(id)
      const action = record.handoff?.actions.find(item => item.id === request.actionId)
      if (!action) throw new MeetingHandoffError({ code: 'unavailable', reason: 'actions' })
      if (action.version !== request.actionVersion) throw new MeetingHandoffError({ code: 'conflict', reason: 'actionVersion' })
      this.requireActionSource(record, action)
      if (action.receipt) {
        if (action.receipt.consumerId !== request.consumerId || action.receipt.receiptId !== request.receiptId) {
          throw new MeetingHandoffError({ code: 'conflict', reason: 'receipt' })
        }
        return structuredClone(action.receipt)
      }
      const receipt: MeetingActionReceipt = { ...request, source: { ...action.source }, recordedAt: Date.now() }
      action.transfer = 'acknowledged'; action.receipt = receipt; record.revision++
      await this.commitHandoff(record)
      return structuredClone(receipt)
    })
  }

  /** Query the current action version's recorded receipt even when its source has become stale.
   * @param id - existing meeting.
   * @param actionId - retained stable action identity.
   * @param actionVersion - exact version being reconciled; superseded versions are rejected.
   * @returns its declaration receipt or null while pending; no personal storage is inspected.
   */
  getActionReceipt(id: MeetingId, actionId: MeetingActionId, actionVersion: number): MeetingActionReceipt | null {
    const record = this.records.get(id)
    if (!record) throw new MeetingHandoffError({ code: 'unavailable', reason: 'meeting' })
    const action = record.handoff?.actions.find(item => item.id === actionId)
    if (!action) throw new MeetingHandoffError({ code: 'unavailable', reason: 'actions' })
    if (action.version !== actionVersion) throw new MeetingHandoffError({ code: 'conflict', reason: 'actionVersion' })
    return structuredClone(action.receipt)
  }

  private handoffRecord(id: MeetingId): MeetingRecord {
    const record = this.records.get(id)
    if (!record) throw new MeetingHandoffError({ code: 'unavailable', reason: 'meeting' })
    if (record.phase === 'recording' || record.phase === 'paused' || record.transcription === 'running' || record.summaryState === 'running') {
      throw new MeetingHandoffError({ code: 'unavailable', reason: 'source' })
    }
    return structuredClone(record)
  }

  /** Persist one sequence exactly once; identical retries return their previous admission.
   * @param id - admitted recording.
   * @param sequence - next sequence or an identical earlier retry.
   * @param bytes - borrowed canonical PCM16.
   * @returns whether this operation newly committed the PCM.
   */
  append(id: MeetingId, sequence: number, bytes: Uint8Array): Promise<boolean> {
    return this.serialize(async () => {
      const record = this.get(id)
      const hash = createHash('sha256').update(bytes).digest('hex')
      const previous = record.chunks[sequence]
      if (previous) {
        if (previous.sha256 !== hash || previous.bytes !== bytes.byteLength) throw new MeetingError('conflict')
        return false
      }
      if (record.phase !== 'recording' || sequence !== record.chunks.length) throw new MeetingError('conflict')
      if (!bytes.byteLength || bytes.byteLength % 2 !== 0 || bytes.byteLength > this.config.maxChunkBytes
        || (record.samples + bytes.byteLength / 2) / 16000 > this.config.maxRecordingSeconds) throw new MeetingError('limit')
      const file = this.audioPath(id, sequence)
      try { await writeFile(file, bytes, { mode: 0o600, flag: 'wx' }) }
      catch (error) {
        if ((error as NodeJS.ErrnoException).code !== 'EEXIST') throw new MeetingError('storage', error)
        if (createHash('sha256').update(await readFile(file)).digest('hex') !== hash) throw new MeetingError('conflict')
      }
      await this.rememberWindows(dirname(file), true)
      await this.rememberWindows(file, false)
      this.updateDirty.set(file, hash); this.updateDirs.add(dirname(file))
      record.chunks.push({ sequence, bytes: bytes.byteLength, sha256: hash })
      record.samples += bytes.byteLength / 2; record.revision++
      try { await this.commit(record) } catch (error) { throw new MeetingError('storage', error) }
      return true
    })
  }

  /** Remove an inactive record after its metadata has been unlinked.
   * @param id - inactive recording.
   * @returns after audio cleanup completes.
   */
  remove(id: MeetingId): Promise<void> {
    return this.serialize(async () => {
      const record = this.get(id)
      if (record.phase === 'recording' || record.phase === 'paused' || record.summaryState === 'running' || record.transcription === 'running') throw new MeetingError('conflict')
      await rm(this.path(id)); this.records.delete(id)
      await rm(join(this.config.dataDir, id), { recursive: true })
      this.updateDirty.delete(this.path(id))
      this.windowsPins.delete(this.path(id))
      for (const chunk of record.chunks) {
        const file = this.audioPath(id, chunk.sequence)
        this.updateDirty.delete(file); this.windowsPins.delete(file)
      }
      this.windowsPins.delete(join(this.config.dataDir, id))
      this.updateDirs.delete(join(this.config.dataDir, id)); this.updateDirs.add(this.config.dataDir)
    })
  }
  /** Join all admitted persistence operations.
   * @returns after all submitted metadata and audio writes settle.
   */
  flush(): Promise<void> { return this.queue }

  /** Only for a fenced, physically owned update. Windows file flush and
   * identity observation are deliberately not directory fsync equivalence. */
  async flushForUpdate(signal: AbortSignal, windows?: WindowsMeetingBinding): Promise<string> {
    if (!((process.platform === 'darwin' && process.arch === 'arm64') || (this.windows && windows))) throw new MeetingError('storage')
    await this.flush(); signal.throwIfAborted()
    if (this.updateFault) throw new MeetingError('storage')
    const root = this.config.dataDir
    if (windows) {
      if (!this.windows || windows.dataRoot !== root || !windows.valid()) throw new MeetingError('storage')
      const pin = (path: string): WindowsMeetingPin => {
        const value = this.windowsPins.get(path)
        if (value === undefined) throw new MeetingError('storage')
        return value
      }
      const directories: WindowsMeetingDirectory[] = [...new Set([...this.updateDirs, root])].sort().map(path => [path, pin(path)])
      const files: WindowsMeetingFile[] = [...this.updateDirty].sort(([a],[b]) => a.localeCompare(b))
        .map(([path,digest]) => [path, pin(path), digest])
      const writer = pin(join(root,'writer.lock'))
      const receipt = await observeWindowsMeeting(windows,{mode:'drain',pid:process.pid,writer,directories,files},signal)
      signal.throwIfAborted()
      this.windowsDrain = {binding:windows,writer,directories}
      return receipt
    }
    const physical = async (path: string, directory: boolean) => {
      signal.throwIfAborted()
      const r = relative(root, path), s = await lstat(path)
      if ((r === '..' || r.startsWith('../') || isAbsolute(r)) || await realpath(path) !== path || s.isSymbolicLink() || (directory ? !s.isDirectory() : !s.isFile())) throw new MeetingError('storage')
      return s
    }
    const receipt = createHash('sha256')
    for (const [path, digest] of [...this.updateDirty].sort(([a], [b]) => a.localeCompare(b))) {
      const before = await physical(path, false), fd = await open(path, 'r')
      try {
        const s = await fd.stat()
        if (s.ino !== before.ino || s.dev !== before.dev || s.nlink !== 1) throw new MeetingError('storage')
        if (createHash('sha256').update(await fd.readFile()).digest('hex') !== digest) throw new MeetingError('storage')
        await fd.sync(); signal.throwIfAborted()
        const after = await physical(path, false)
        if (after.ino !== before.ino || after.dev !== before.dev || after.size !== before.size || after.mtimeMs !== before.mtimeMs) throw new MeetingError('storage')
      } finally { await fd.close() }
      receipt.update(JSON.stringify([relative(root, path), digest]))
    }
    // Children before parent; even the empty change case confirms actual
    // private root. No inference about Windows directory flush support.
    for (const path of [...new Set([...this.updateDirs, root])].sort((a,b) => b.length-a.length)) {
      const before = await physical(path, true), fd = await open(path, 'r')
      try {
        const s = await fd.stat()
        if (s.ino !== before.ino || s.dev !== before.dev) throw new MeetingError('storage')
        await fd.sync(); signal.throwIfAborted()
      } finally { await fd.close() }
      receipt.update(JSON.stringify([relative(root, path), 'directory-synced']))
    }
    return receipt.digest('hex')
  }
  /** Reopen before the original irreversible owner disposal only. */
  resetWindowsDrain(): void { this.windowsDrain=undefined }

  /** Observe the original still-held writer before the actual native
   * disposer releases it. No new writes or deletion authority. */
  async verifyWindowsBeforeRelease(signal: AbortSignal): Promise<void> {
    const saved=this.windowsDrain
    if (!this.windows || !saved) throw new MeetingError('storage')
    await observeWindowsMeeting(saved.binding,{mode:'before-release',pid:process.pid,writer:saved.writer,directories:saved.directories,files:[]},signal)
  }

  /** Original release has already joined; verify the same physical store and
   * absent writer, not pathname absence in a substituted directory. */
  async confirmWindowsReleased(signal: AbortSignal): Promise<string> {
    const saved=this.windowsDrain
    if (!this.windows || !saved) throw new MeetingError('storage')
    return observeWindowsMeeting(saved.binding,{mode:'released',pid:process.pid,writer:null,directories:saved.directories,files:[]},signal)
  }
}
