/** User-selected recording preferences; credentials remain on the Host.
 * @module
 */
import { z } from 'zod'

const preferenceSchema = z.object({
  mode: z.enum(['meeting', 'microphone']), provider: z.enum(['bailian', 'local']),
  language: z.enum(['auto', 'zh', 'en']), device: z.string().max(1024),
})
const KEY = 'pair.meetings.preferences'
/** Explicit browser recording choices. */
export type RecordingPreferences = z.infer<typeof preferenceSchema>

/** Resolve the saved choices before showing the new-recording form.
 * @param scope - stable workspace or unassigned-session key.
 * @returns saved preferences, or explicit first-use defaults.
 */
export function recordingPreferences(scope: string): RecordingPreferences {
  try { return preferenceSchema.parse(JSON.parse(localStorage.getItem(KEY + '.' + scope) ?? localStorage.getItem(KEY) ?? 'null')) }
  catch (error) { void error /* Unavailable or stale storage uses visible first-use choices. */ }
  return { mode: 'meeting', provider: 'bailian', language: 'auto', device: '' }
}

/** Persist only the user's source and transcription choices.
 * @param scope - same key used to read these choices.
 * @param preferences - explicit choices rendered by the form.
 */
export function saveRecordingPreferences(scope: string, preferences: RecordingPreferences): void {
  try { localStorage.setItem(KEY + '.' + scope, JSON.stringify(preferences)) }
  catch (error) { void error /* Preference storage is optional; active audio uses the durable outbox. */ }
}
