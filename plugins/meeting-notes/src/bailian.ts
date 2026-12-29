/** Fun-ASR-Realtime streaming protocol with explicit startup and final-result drainage.
 * @module
 */
import { randomUUID } from 'node:crypto'
import WebSocket from 'ws'
import { z } from 'zod'
import type { Config, MeetingSentence, MeetingTranscriber } from './types.ts'
import { MeetingError } from './validation.ts'

const frameSchema = z.object({
  header: z.object({ task_id: z.string(), event: z.string(), error_code: z.string().optional() }).loose(),
  payload: z.object({ output: z.object({ sentence: z.object({
    sentence_id: z.number().int().nonnegative(), begin_time: z.number().nonnegative(),
    end_time: z.number().nonnegative().nullable(), text: z.string(),
    sentence_end: z.boolean(), heartbeat: z.boolean().optional(),
  }).loose().optional() }).loose().optional() }).loose(),
}).loose()

/** Open an authenticated cloud stream; credentials remain in the Host.
 * @param config - explicit deployment endpoint, model, and transport bounds.
 * @param key - resolved credential for this recording only.
 * @param language - explicit language hint, or auto.
 * @param signal - recording or retry lifetime, including startup cancellation.
 * @param startupSignal - cancels acquisition only; detached after task-started.
 * @param onSentence - receives provisional and final sentence replacements.
 * @param onFailure - receives a terminal recognition failure exactly once.
 * @returns the owned stream after task-started.
 */
export async function openBailian(
  config: Config, key: string, language: string, signal: AbortSignal, startupSignal: AbortSignal,
  onSentence: (sentence: MeetingSentence) => void,
  onFailure: (error: MeetingError) => void,
): Promise<MeetingTranscriber> {
  const taskId = randomUUID()
  const started = Promise.withResolvers<void>()
  const finished = Promise.withResolvers<void>()
  const closed = Promise.withResolvers<void>()
  let failure: MeetingError | undefined
  let ending = false
  let completed = false
  const socket = new WebSocket(config.bailianUrl, {
    headers: { Authorization: 'Bearer ' + key },
    handshakeTimeout: config.requestTimeoutMs,
    maxPayload: config.maxResultBytes,
  })
  const fail = (cause: unknown): void => {
    if (failure || completed) return
    failure = cause instanceof MeetingError ? cause : new MeetingError('transcription', cause)
    started.reject(failure); finished.reject(failure)
    onFailure(failure)
    socket.terminate()
  }
  const cancel = (): void => { fail(new MeetingError('disposed', signal.reason)) }
  const cancelStartup = (): void => { fail(new MeetingError('disposed', startupSignal.reason)) }
  // Terminal failure can precede the caller's finish; its owner receives it immediately.
  void finished.promise.then(undefined, () => undefined)
  const deadline = setTimeout(() => { fail(new MeetingError('transcription')) }, config.requestTimeoutMs)
  socket.on('open', () => {
    socket.send(JSON.stringify({
      header: { action: 'run-task', task_id: taskId, streaming: 'duplex' },
      payload: { task_group: 'audio', task: 'asr', function: 'recognition', model: config.bailianModel,
        parameters: { format: 'pcm', sample_rate: 16000, semantic_punctuation_enabled: true,
          heartbeat: true, ...(language === 'auto' ? {} : { language_hints: [language] }) },
        input: {} },
    }), (error: unknown) => { if (error) fail(error) })
  })
  socket.on('message', (raw, binary) => {
    try {
      if (binary) throw new MeetingError('transcription')
      const bytes = Array.isArray(raw) ? Buffer.concat(raw) : raw instanceof ArrayBuffer ? Buffer.from(raw) : raw
      const input: unknown = JSON.parse(bytes.toString('utf8'))
      const frame = frameSchema.parse(input)
      if (frame.header.task_id !== taskId) throw new MeetingError('transcription')
      switch (frame.header.event) {
        case 'task-started':
          clearTimeout(deadline); startupSignal.removeEventListener('abort', cancelStartup); started.resolve(); break
        case 'result-generated': {
          const value = frame.payload.output?.sentence
          if (!value) throw new MeetingError('transcription')
          if (!value.heartbeat) {
            if (value.text.length > config.maxTranscriptChars) throw new MeetingError('limit')
            onSentence({ id: value.sentence_id, startMs: value.begin_time,
              endMs: value.end_time ?? value.begin_time, text: value.text, final: value.sentence_end })
          }
          break
        }
        case 'task-finished':
          if (!ending) throw new MeetingError('transcription')
          completed = true; finished.resolve(); socket.close(); break
        case 'task-failed':
          fail(new MeetingError(frame.header.error_code?.includes('AUTH') ? 'credential' : 'transcription')); break
        default:
          throw new MeetingError('transcription')
      }
    } catch (error) { fail(error) }
  })
  socket.on('error', fail)
  socket.on('unexpected-response', (_request, response) => {
    response.resume()
    fail(new MeetingError(response.statusCode === 401 || response.statusCode === 403 ? 'credential' : 'transcription'))
  })
  socket.on('close', () => {
    clearTimeout(deadline)
    signal.removeEventListener('abort', cancel)
    startupSignal.removeEventListener('abort', cancelStartup)
    if (!completed && !failure) fail(new MeetingError('transcription'))
    closed.resolve()
  })
  signal.addEventListener('abort', cancel, { once: true })
  startupSignal.addEventListener('abort', cancelStartup, { once: true })
  if (signal.aborted) cancel()
  if (startupSignal.aborted) cancelStartup()
  try { await started.promise } catch (error) { await closed.promise; throw error }
  return {
    push: async (bytes) => {
      if (failure) throw failure
      if (ending || socket.readyState !== WebSocket.OPEN) throw new MeetingError('transcription')
      if (socket.bufferedAmount + bytes.byteLength > config.maxUploadQueueBytes) throw new MeetingError('limit')
      await new Promise<void>((resolve, reject) => {
        socket.send(bytes, (error: unknown) => {
          if (error) { const problem = new MeetingError('transcription', error); fail(problem); reject(problem) }
          else resolve()
        })
      })
    },
    finish: async () => {
      if (!ending && !failure) {
        ending = true
        socket.send(JSON.stringify({ header: { action: 'finish-task', task_id: taskId, streaming: 'duplex' }, payload: { input: {} } }),
          (error: unknown) => { if (error) fail(error) })
      }
      const timeout = setTimeout(() => { fail(new MeetingError('transcription')) }, config.requestTimeoutMs)
      try { await finished.promise; await closed.promise } finally { clearTimeout(timeout) }
    },
    dispose: async () => {
      if (!completed && !failure) fail(new MeetingError('disposed'))
      socket.terminate()
      await closed.promise
    },
  }
}
