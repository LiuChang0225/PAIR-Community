/** Browser downloads for user-reviewed minutes and retained recovery PCM.
 * @module
 */
import type { MeetingView } from '../types.ts'

/** Format a recording offset without pretending it is a wall-clock timestamp.
 * @param milliseconds - nonnegative recorded audio offset.
 * @returns minutes and seconds, with hours when needed.
 */
export function recordingTime(milliseconds: number): string {
  const seconds = Math.floor(milliseconds / 1000)
  const clock = [Math.floor(seconds / 60), seconds % 60]
  if (seconds >= 3600) clock.splice(0, 1, Math.floor(seconds / 3600), Math.floor(seconds % 3600 / 60))
  return clock.map(value => String(value).padStart(2, '0')).join(':')
}

/** Build a source-linked Markdown export without model calls.
 * @param record - current reviewed transcript and minutes.
 * @returns complete recording document.
 */
export function meetingMarkdown(record: MeetingView): string {
  const text = record.sentences.filter(sentence => sentence.final)
    .map(sentence => '[' + recordingTime(sentence.startMs) + '] ' + sentence.text).join('\n\n')
  return '# ' + record.title + '\n\n' + record.notes + '\n\n---\n\n' + text + '\n'
}

/** Download one local artifact and promptly release its object URL.
 * @param value - artifact bytes.
 * @param name - user-facing basename with a fixed extension.
 */
export function download(value: Blob, name: string): void {
  const url = URL.createObjectURL(value)
  const anchor = document.createElement('a')
  anchor.href = url; anchor.download = name.replace(/[\\/:*?"<>|]/g, '_')
  anchor.click()
  URL.revokeObjectURL(url)
}

/** Package only the retained unuploaded tail as a standalone WAV.
 * @param chunks - pending mono PCM16 buffers in recording order.
 * @returns WAV with exact payload length.
 */
export function recoveryWave(chunks: ArrayBuffer[]): Blob {
  const bytes = chunks.reduce((sum, chunk) => sum + chunk.byteLength, 0)
  const header = new ArrayBuffer(44)
  const data = new DataView(header)
  const text = (offset: number, value: string): void => {
    for (let i = 0; i < value.length; i++) data.setUint8(offset + i, value.charCodeAt(i))
  }
  text(0, 'RIFF'); data.setUint32(4, bytes + 36, true); text(8, 'WAVEfmt ')
  data.setUint32(16, 16, true); data.setUint16(20, 1, true); data.setUint16(22, 1, true)
  data.setUint32(24, 16000, true); data.setUint32(28, 32000, true); data.setUint16(32, 2, true)
  data.setUint16(34, 16, true); text(36, 'data'); data.setUint32(40, bytes, true)
  return new Blob([header, ...chunks], { type: 'audio/wav' })
}
