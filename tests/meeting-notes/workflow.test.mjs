// node --test tests/meeting-notes/workflow.test.mjs
// For the storage and browser-controller regressions set PAIR_MEETING_PLUGIN to
// the prepared upstream/.pair-plugins/meeting-notes and add --experimental-transform-types.
import test from 'node:test'
import assert from 'node:assert/strict'
import { randomUUID } from 'node:crypto'
import { mkdtemp, rm, stat } from 'node:fs/promises'
import { join } from 'node:path'
import { tmpdir } from 'node:os'
import { pathToFileURL } from 'node:url'
import { meetingDraftScope } from '../../plugins/meeting-notes/src/client/draft.ts'
import { canRemoveRecording, historyStatus, recognitionIssue, transcriptPlaceholder } from '../../plugins/meeting-notes/src/client/recording-state.ts'

test('a draft follows its workspace, not the panel or the order of projects', () => {
  let key = 'a'
  const items = [{ workspaceId: 'first', sessionIds: ['a', 'b'] }, { workspaceId: 'second', sessionIds: ['c'] }]
  const scope = meetingDraftScope({ getSnapshot: () => ({ key }) }, { getSnapshot: () => ({ items }) })
  const initial = scope.getSnapshot()
  items.reverse()
  key = 'b'
  assert.equal(scope.getSnapshot(), initial)
  key = 'c'
  assert.notEqual(scope.getSnapshot(), initial)
  key = undefined
  assert.notEqual(scope.getSnapshot(), initial)
  key = 'a'
  assert.equal(scope.getSnapshot(), initial)
})

test('speech errors do not turn a retained recording into an audio failure or a live placeholder', () => {
  const row = { phase: 'recording', samples: 16000, provider: 'local', transcription: 'failed', failure: 'localUnavailable', hasTranscript: false }
  assert.equal(recognitionIssue(row), true)
  assert.equal(recognitionIssue({ ...row, failure: 'storage' }), false)
  assert.equal(transcriptPlaceholder(row, true), 'audioOnly')
  assert.equal(canRemoveRecording(row), false)
  const saved = { ...row, phase: 'completed' }
  assert.equal(historyStatus(saved), 'audioOnly')
  assert.equal(transcriptPlaceholder(saved, true), 'localNotReady')
  assert.equal(transcriptPlaceholder(saved, false), 'retryWhenReady')
  assert.equal(historyStatus({ ...saved, hasTranscript: true }), 'hasTranscript')
  assert.equal(historyStatus({ ...saved, hasNotes: true }), 'hasMinutes')
  assert.equal(historyStatus({ ...saved, phase: 'interrupted' }), 'interrupted')
  assert.equal(canRemoveRecording({ ...saved, transcription: 'running' }), false)
})

const plugin = process.env.PAIR_MEETING_PLUGIN
const load = module => import(pathToFileURL(join(plugin, 'src', module)))

test('new recording retains its title on denial and clears only after capture starts', { skip: !plugin }, async t => {
  const { MeetingController } = await load('client/controller.ts')
  const { MeetingCapture, CaptureError } = await load('client/capture.ts')
  const { AudioOutbox } = await load('client/outbox.ts')
  const control = new MeetingController()
  const source = { title: 'Synthetic review', mode: 'microphone', language: 'auto', provider: 'local' }
  const limits = { maxRecordingSeconds: 20, maxChunkBytes: 65536, captureChunkMs: 100, maxUploadQueueBytes: 65536,
    pollIntervalMs: 10000, requestTimeoutMs: 3000, summaryTimeoutMs: 3000, maxResultBytes: 65536 }
  t.mock.method(AudioOutbox.prototype, 'list', async () => [])
  t.mock.method(MeetingCapture.prototype, 'prepare', async () => {})
  t.mock.method(MeetingCapture.prototype, 'start', async () => {})
  t.mock.method(MeetingCapture.prototype, 'pause', async () => {})
  t.mock.method(globalThis, 'fetch', async (path, options) => {
    if (path.startsWith('api/pair-meetings/catalog?')) return Response.json({
      records: [], providers: [], limits, summaryModel: { provider: 'local', model: 'test' },
    })
    const { id } = JSON.parse(options.body ?? '{}')
    const current = id || control.getSnapshot().selected
    return Response.json({ ...source, id: current, schemaVersion: 1, createdAt: 0, revision: 0,
      phase: path.endsWith('/finish') ? 'completed' : 'recording', transcriptRevision: 0, transcription: 'failed',
      failure: 'localUnavailable', samples: 0, sentences: [], marks: [], notes: '', notesRevision: null,
      summaryState: 'idle', summarySessionId: null, notesSessionId: null, notesModel: null, nextSequence: 0 })
  })
  t.after(() => control.dispose())
  await control.refresh()
  control.setTitle('a', source.title)
  control.setTitle('b', 'Separate draft')
  MeetingCapture.prototype.prepare.mock.mockImplementationOnce(async () => { throw new CaptureError('capturePermission') })
  await assert.rejects(control.record(source, '', 'a'), { code: 'capturePermission' })
  assert.equal(control.titleFor('a'), source.title)
  await control.record(source, '', 'a')
  assert.equal(control.getSnapshot().phase, 'recording')
  assert.equal(control.titleFor('a'), '')
  assert.equal(control.titleFor('b'), 'Separate draft')
  await control.stop()
})

test('only inactive test records can be removed and their audio stays gone after reopening', { skip: !plugin }, async t => {
  const { MeetingStore } = await load('store.ts')
  const dataDir = await mkdtemp(join(tmpdir(), 'pair-meeting-test-'))
  t.after(() => rm(dataDir, { recursive: true, force: true }))
  const config = { dataDir, maxRecordingSeconds: 60, maxChunkBytes: 65536, maxRecords: 10, maxResultBytes: 65536 }
  const store = new MeetingStore(config)
  await store.initialize()
  const id = randomUUID()
  await store.create({ id, title: 'Synthetic recording', mode: 'microphone', language: 'auto', provider: 'local' })
  await store.append(id, 0, new Uint8Array(32000))
  const path = store.audioPath(id, 0)
  for (const patch of [{ phase: 'recording' }, { phase: 'paused' }, { phase: 'completed', transcription: 'running' },
    { transcription: 'failed', summaryState: 'running' }]) {
    await store.change(id, record => Object.assign(record, patch))
    await assert.rejects(store.remove(id), { code: 'conflict' })
    assert.equal((await stat(path)).size, 32000)
  }
  await store.change(id, record => { record.summaryState = 'idle'; record.failure = 'localUnavailable' })
  assert.equal(historyStatus(store.summaries('Synthetic')[0]), 'audioOnly')
  await store.remove(id)
  assert.deepEqual(store.summaries(''), [])
  await assert.rejects(stat(path), { code: 'ENOENT' })
  const reopened = new MeetingStore(config)
  await reopened.initialize()
  assert.deepEqual(reopened.summaries(''), [])
})

test('legacy recording preferences are read compatibly, while new writes remain workspace-scoped', { skip: !plugin }, async t => {
  const rows = new Map()
  const legacyKey = 'pair.meetings.preferences'
  const legacy = { mode: 'microphone', provider: 'local', language: 'auto', device: '' }
  rows.set(legacyKey, JSON.stringify(legacy))
  const prior = Object.getOwnPropertyDescriptor(globalThis, 'localStorage')
  Object.defineProperty(globalThis, 'localStorage', {
    configurable: true,
    value: { getItem: key => rows.get(key) ?? null, setItem: (key, value) => rows.set(key, value) },
  })
  t.after(() => {
    if (prior) Object.defineProperty(globalThis, 'localStorage', prior)
    else delete globalThis.localStorage
  })
  const { recordingPreferences, saveRecordingPreferences } = await load('client/preferences.ts')
  const one = 'workspace.one'
  const two = 'workspace.two'
  assert.deepEqual(recordingPreferences(one), legacy)
  const edited = { ...legacy, mode: 'meeting', device: 'synthetic-device' }
  saveRecordingPreferences(one, edited)
  assert.deepEqual(recordingPreferences(one), edited)
  assert.deepEqual(recordingPreferences(two), legacy)
  assert.equal(rows.get(legacyKey), JSON.stringify(legacy))
})
