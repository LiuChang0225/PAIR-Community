/** PCM16 capture on the Web Audio rendering thread; output remains silent. */
class PairMeetingCapture extends AudioWorkletProcessor {
  constructor(options) {
    super()
    this.blockSamples = options.processorOptions.blockSamples
    this.buffer = new ArrayBuffer(this.blockSamples * 2)
    this.view = new DataView(this.buffer)
    this.used = 0
    this.paused = false
    this.port.onmessage = event => {
      if (event.data.type === 'pause') this.paused = event.data.paused
      if (event.data.type === 'flush') {
        this.flush()
        this.port.postMessage({ type: 'flushed' })
      }
    }
  }
  flush() {
    if (!this.used) return
    const bytes = this.buffer.slice(0, this.used * 2)
    this.port.postMessage({ type: 'pcm', bytes }, [bytes])
    this.used = 0
  }
  process(inputs) {
    const channel = inputs[0]?.[0]
    if (!this.paused && channel) {
      for (const sample of channel) {
        const value = Math.max(-1, Math.min(1, sample))
        this.view.setInt16(this.used++ * 2, Math.round(value * (value < 0 ? 32768 : 32767)), true)
        if (this.used === this.blockSamples) this.flush()
      }
    }
    return true
  }
}
registerProcessor('pair-meeting-capture', PairMeetingCapture)
