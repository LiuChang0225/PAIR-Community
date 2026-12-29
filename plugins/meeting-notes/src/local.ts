/** Bounded local utterance transcription through the prepared speech provider.
 * @module
 */
import type SpeechToText from '@deepseek-ai/dsh-experimental-speech-to-text'
import type { SpeechProviderId } from '@deepseek-ai/dsh-experimental-speech-to-text/types'
import type { Config, MeetingSentence, MeetingTranscriber } from './types.ts'
import { waveHeader } from './store.ts'
import { MeetingError } from './validation.ts'

/** Open local segmented transcription without downloading or uploading audio.
 * @param speech - existing prepared speech registry.
 * @param config - local segmentation and queue bounds.
 * @param language - provider-owned language hint.
 * @param signal - service or retry lifetime.
 * @param onSentence - receives final local segments on the recording clock.
 * @param onFailure - receives the first inference or queue failure.
 * @returns the owned recognizer; finish drains admitted inference.
 */
export function openLocal(
  speech: SpeechToText, config: Config, language: string, signal: AbortSignal,
  onSentence: (sentence: MeetingSentence) => void, onFailure: (error: MeetingError) => void,
): MeetingTranscriber {
  const providerId = config.localProvider as SpeechProviderId
  const provider = speech.snapshot().providers.find(item => item.id === providerId)
  if (!provider || !['ready', 'standby'].includes(provider.preparation.phase)) throw new MeetingError('localUnavailable')
  const lifetime = new AbortController()
  const operation = AbortSignal.any([lifetime.signal, signal])
  let chunks: Buffer[] = []
  let bytes = 0
  let totalSamples = 0
  let startSample = 0
  let silentSamples = 0
  let voiced = false
  let sequence = 0
  let queuedBytes = 0
  let queue: Promise<void> = Promise.resolve()
  let failure: MeetingError | undefined
  const isFailed = (): boolean => failure !== undefined
  let ending = false
  const fail = (cause: unknown): void => {
    if (failure) return
    failure = cause instanceof MeetingError ? cause : new MeetingError('transcription', cause)
    chunks = []; bytes = 0
    onFailure(failure)
  }
  const flush = (): void => {
    if (!bytes) return
    const pcm = Buffer.concat(chunks, bytes)
    const begin = startSample
    const end = totalSamples
    const id = ++sequence
    const recognize = voiced
    chunks = []; bytes = 0; voiced = false; silentSamples = 0; startSample = totalSamples
    if (!recognize) return
    queuedBytes += pcm.byteLength
    if (queuedBytes > config.maxUploadQueueBytes) { fail(new MeetingError('limit')); return }
    queue = queue.then(async () => {
      try {
        if (failure) return
        const spec = speech.resolve({ audio: Buffer.concat([waveHeader(pcm.byteLength), pcm]), providerId, language })
        const result = await speech.transcribe(spec, operation)
        if (result.text && !isFailed()) onSentence({ id, startMs: begin / 16, endMs: end / 16, text: result.text, final: true })
      } catch (error) { fail(error) }
      finally { queuedBytes -= pcm.byteLength }
    })
  }
  return {
    push: async (value) => {
      operation.throwIfAborted()
      if (failure) throw failure
      if (ending) throw new MeetingError('conflict')
      const pcm = Buffer.from(value)
      let energy = 0
      for (let i = 0; i < pcm.byteLength; i += 2) energy += (pcm.readInt16LE(i) / 32768) ** 2
      const speechPresent = Math.sqrt(energy / (pcm.byteLength / 2)) >= config.localSpeechThreshold
      voiced ||= speechPresent
      silentSamples = speechPresent ? 0 : silentSamples + pcm.byteLength / 2
      totalSamples += pcm.byteLength / 2; bytes += pcm.byteLength; chunks.push(pcm)
      if (bytes / 32000 >= config.localSegmentSeconds
        || (voiced && silentSamples / 16000 >= config.localSilenceSeconds)) { flush(); await queue }
    },
    finish: async () => {
      ending = true; flush(); await queue
      if (failure) throw failure
    },
    dispose: async () => {
      ending = true; lifetime.abort(); chunks = []; bytes = 0
      await queue
    },
  }
}
