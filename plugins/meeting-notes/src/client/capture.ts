/** Browser-owned continuous audio capture; panel navigation does not own its lifetime.
 * @module
 */
import { z } from 'zod'
import type { MeetingCatalog, MeetingRequest } from '../types.ts'

/** Stable capture failure interpreted by the native interface. */
export class CaptureError extends Error {
  constructor(readonly code: 'captureUnavailable' | 'capturePermission' | 'sharedPermission' | 'deviceMissing' | 'sharedMissing' | 'captureInterrupted') {
    super(code); this.name = 'CaptureError'
  }
}

/** Identify source failures that need persistent permission or sharing instructions.
 * @param code - current client failure, absent when capture is ready.
 * @returns whether the recording form should expand its capture instructions.
 */
export function needsCaptureGuidance(code: string | null): boolean {
  return code === 'capturePermission' || code === 'sharedPermission' || code === 'sharedMissing'
}

const processorMessage = z.discriminatedUnion('type', [
  z.object({ type: z.literal('pcm'), bytes: z.instanceof(ArrayBuffer) }),
  z.object({ type: z.literal('flushed') }),
])

/** Read browser audio capabilities, which can be absent outside supported secure contexts.
 * @returns the available media methods, or undefined on unsupported browsers.
 */
export function captureMedia(): Partial<MediaDevices> | undefined { return navigator.mediaDevices }

/** One two-source audio graph with measured levels and a shared async disposer. */
export class MeetingCapture {
  private readonly lifetime = new AbortController()
  private readonly streams: MediaStream[] = []
  private context: AudioContext | undefined
  private node: AudioWorkletNode | undefined
  private microphone: AnalyserNode | undefined
  private shared: AnalyserNode | undefined
  private flushPromise: Promise<void> | undefined
  private resolveFlush: (() => void) | undefined
  private disposal: Promise<void> | undefined
  private onPcm: (bytes: ArrayBuffer) => void = () => undefined
  private onFailure: (error: CaptureError) => void = () => undefined

  /** Acquire sources without saving samples until the Host has admitted the record.
   * Permission failures identify the microphone or shared source; acquired tracks are released on failure.
   * @param mode - meeting or microphone-only recording.
   * @param deviceId - explicitly selected microphone, empty for system default.
   * @returns after both sources and the silent PCM graph are ready.
   */
  async prepare(mode: MeetingRequest['mode'], deviceId: string): Promise<void> {
    const media = captureMedia()
    if (!media?.getUserMedia || typeof AudioWorkletNode === 'undefined') throw new CaptureError('captureUnavailable')
    let permission: 'capturePermission' | 'sharedPermission' = 'sharedPermission'
    try {
      if (mode === 'meeting') {
        if (!media.getDisplayMedia) throw new CaptureError('captureUnavailable')
        const options: DisplayMediaStreamOptions & { systemAudio: 'include' } = { video: true, audio: true, systemAudio: 'include' }
        const source = await media.getDisplayMedia(options)
        this.own(source)
        if (!source.getAudioTracks().length) throw new CaptureError('sharedMissing')
      }
      permission = 'capturePermission'
      const microphone = await media.getUserMedia({ video: false, audio: {
        echoCancellation: true, noiseSuppression: true, ...(deviceId ? { deviceId: { exact: deviceId } } : {}),
      } })
      this.own(microphone)
      this.context = new AudioContext({ sampleRate: 16000 })
      if (this.context.sampleRate !== 16000) throw new CaptureError('captureUnavailable')
      this.microphone = this.context.createAnalyser()
      this.context.createMediaStreamSource(microphone).connect(this.microphone)
      if (mode === 'meeting') {
        const source = this.streams[0]
        if (!source) throw new CaptureError('sharedMissing')
        this.shared = this.context.createAnalyser()
        this.context.createMediaStreamSource(new MediaStream(source.getAudioTracks())).connect(this.shared)
      }
      for (const stream of this.streams) {
        for (const track of stream.getTracks()) track.addEventListener('ended', () => {
          if (!this.lifetime.signal.aborted) this.onFailure(new CaptureError('captureInterrupted'))
        }, { signal: this.lifetime.signal })
      }
    } catch (error) {
      await this.dispose()
      if (error instanceof CaptureError) throw error
      if (error instanceof DOMException) {
        if (error.name === 'NotAllowedError' || error.name === 'SecurityError') throw new CaptureError(permission)
        if (error.name === 'NotFoundError' || error.name === 'OverconstrainedError') throw new CaptureError('deviceMissing')
      }
      throw new CaptureError('captureUnavailable')
    }
  }

  private own(stream: MediaStream): void {
    if (this.lifetime.signal.aborted) { stream.getTracks().forEach((track) =>{  track.stop() }); throw new CaptureError('captureInterrupted') }
    this.streams.push(stream)
  }

  /** Begin PCM delivery once the recording identity and upload bounds are known.
   * @param limits - validated Host capture and queue limits.
   * @param onPcm - synchronous owner callback; asynchronous saving belongs to that owner.
   * @param onFailure - owner callback for interrupted audio.
   * @returns after the render-thread processor starts.
   */
  async start(limits: MeetingCatalog['limits'], onPcm: (bytes: ArrayBuffer) => void, onFailure: (error: CaptureError) => void): Promise<void> {
    const context = this.context
    if (!context || !this.microphone) throw new CaptureError('captureUnavailable')
    if (this.streams.some(stream => stream.getTracks().some(track => track.readyState === 'ended'))) throw new CaptureError('captureInterrupted')
    this.onPcm = onPcm; this.onFailure = onFailure
    await context.audioWorklet.addModule('api/pair-meetings/worklet.js')
    this.lifetime.signal.throwIfAborted()
    this.node = new AudioWorkletNode(context, 'pair-meeting-capture', {
      numberOfInputs: 1, numberOfOutputs: 1, channelCount: 1, channelCountMode: 'explicit',
      outputChannelCount: [1], processorOptions: { blockSamples: Math.floor(limits.captureChunkMs * 16) },
    })
    this.node.onprocessorerror = () => { this.onFailure(new CaptureError('captureInterrupted')) }
    this.node.port.onmessage = (event: MessageEvent<unknown>) => {
      try {
        const value = processorMessage.parse(event.data)
        if (value.type === 'flushed') this.resolveFlush?.()
        else if (value.bytes.byteLength <= limits.maxChunkBytes && !this.lifetime.signal.aborted) this.onPcm(value.bytes)
        else throw new CaptureError('captureInterrupted')
      } catch (error) {
        this.onFailure(error instanceof CaptureError ? error : new CaptureError('captureInterrupted'))
      }
    }
    const microphoneGain = context.createGain()
    microphoneGain.gain.value = this.shared ? 0.5 : 1
    this.microphone.connect(microphoneGain).connect(this.node)
    if (this.shared) {
      const sharedGain = context.createGain(); sharedGain.gain.value = 0.5
      this.shared.connect(sharedGain).connect(this.node)
    }
    this.node.connect(context.destination)
    await context.resume()
    context.addEventListener('statechange', () => {
      if (!this.lifetime.signal.aborted && context.state !== 'running') this.onFailure(new CaptureError('captureInterrupted'))
    }, { signal: this.lifetime.signal })
  }

  /** Read the actual input RMS without allocating a recording.
   * @returns microphone and shared-source amplitudes.
   */
  levels(): { microphone: number; shared: number } {
    const rms = (node: AnalyserNode | undefined): number => {
      if (!node) return 0
      const samples = new Float32Array(node.fftSize)
      node.getFloatTimeDomainData(samples)
      return Math.sqrt(samples.reduce((sum, value) => sum + value * value, 0) / samples.length)
    }
    return { microphone: rms(this.microphone), shared: rms(this.shared) }
  }

  /** Pause or resume the render-thread producer, draining the last partial block on pause.
   * @param paused - explicit producer state.
   * @param timeoutMs - bounded flush deadline.
   * @returns after the processor acknowledges the flushed tail.
   */
  async pause(paused: boolean, timeoutMs: number): Promise<void> {
    const node = this.node
    if (!node) return
    node.port.postMessage({ type: 'pause', paused })
    if (!paused) return
    if (!this.flushPromise) {
      const flush = Promise.withResolvers<void>()
      this.resolveFlush = flush.resolve
      this.flushPromise = flush.promise
      node.port.postMessage({ type: 'flush' })
      const timer = setTimeout(() =>{  flush.reject(new CaptureError('captureInterrupted')) }, timeoutMs)
      void this.flushPromise.finally(() => {
        clearTimeout(timer); this.flushPromise = undefined; this.resolveFlush = undefined
      }).catch(() => undefined)
    }
    await this.flushPromise
  }

  /** Close tracks, processor ports, and the context after the owner drains samples.
   * @returns the shared resource-release promise.
   */
  dispose(): Promise<void> {
    if (!this.disposal) this.disposal = this.release()
    return this.disposal
  }

  private async release(): Promise<void> {
    this.lifetime.abort()
    this.streams.forEach((stream) => { stream.getTracks().forEach((track) =>{  track.stop() }) })
    this.node?.disconnect(); this.node?.port.close()
    const context = this.context
    this.context = undefined; this.microphone = undefined; this.shared = undefined
    if (context && context.state !== 'closed') await context.close()
  }
}
