/** Durable browser queue for PCM that the Host has not yet acknowledged.
 * @module
 */
import { createStore, del, delMany, entries, set } from 'idb-keyval'
import { z } from 'zod'
import { meetingId } from '../validation.ts'
import type { MeetingId } from '../types.ts'

const chunkSchema = z.object({
  id: meetingId, sequence: z.number().int().nonnegative(), title: z.string(),
  pcm: z.instanceof(ArrayBuffer),
}).strict()

/** One recoverable chunk, independent of the source tracks and active page. */
export type PendingAudio = z.infer<typeof chunkSchema>

/** IndexedDB retains unacknowledged chunks across browser reloads. */
export class AudioOutbox {
  private readonly store = createStore('pair-meeting-audio', 'pending')
  private key(chunk: Pick<PendingAudio, 'id' | 'sequence'>): string { return `${chunk.id}:${chunk.sequence}` }
  /** Persist audio before network delivery.
   * @param chunk - bounded captured PCM.
   * @returns after browser storage commits it.
   */
  save(chunk: PendingAudio): Promise<void> { return set(this.key(chunk), chunk, this.store) }
  /** Remove audio only after Host acknowledgement.
   * @param chunk - Host-acknowledged chunk.
   * @returns after its recovery copy is removed.
   */
  acknowledge(chunk: PendingAudio): Promise<void> { return del(this.key(chunk), this.store) }
  /** Read pending browser audio.
   * @returns validated pending chunks, ordered by recording and sequence.
   */
  async list(): Promise<PendingAudio[]> {
    const values = await entries<string, unknown>(this.store)
    return values.map(([key, value]) => {
      const chunk = chunkSchema.parse(value)
      if (key !== this.key(chunk) || !chunk.pcm.byteLength || chunk.pcm.byteLength % 2) throw new Error('Invalid pending PCM')
      return chunk
    }).sort((a, b) => a.id.localeCompare(b.id) || a.sequence - b.sequence)
  }
  /** Clear only chunks explicitly discarded by the user.
   * @param id - recording selected for removal or recovery-cache clearing.
   * @returns after its queued audio has been removed.
   */
  async clear(id: MeetingId): Promise<void> {
    await delMany((await this.list()).filter(chunk => chunk.id === id).map(chunk => this.key(chunk)), this.store)
  }
}
