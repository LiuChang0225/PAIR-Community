/** Private records preventing a previously read publication root from being reinitialized after loss. @module */
import { createHash } from 'node:crypto'
import { lstat, mkdir, writeFile } from 'node:fs/promises'
import { dirname, join, resolve } from 'node:path'
import { SkillCenterError } from './files.ts'

function usagePath(dataDir: string, root: string): string {
  const id = createHash('sha256').update(resolve(root)).digest('hex')
  return join(dataDir, 'catalog-history-v1', `${id}.used`)
}

/** Check the retained single-Host installation owner's record for this normalized root.
 * @param dataDir - Private installation directory, independent of the publication root.
 * @param root - Absolute configured publication root.
 * @returns Whether a valid catalog has previously been read from this root.
 * @throws SkillCenterError for unreadable or malformed private history; absence alone permits first use.
 */
export async function wasCatalogRootUsed(dataDir: string, root: string): Promise<boolean> {
  try {
    const info = await lstat(usagePath(dataDir, root))
    if (!info.isFile() || info.size !== 0) throw new Error('Invalid catalog usage record')
    return true
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code === 'ENOENT') return false
    throw new SkillCenterError('state-invalid', error)
  }
}

/** Persist successful catalog reading before the Host publishes a new catalog snapshot.
 * @param dataDir - Retained private installation directory for one Host.
 * @param root - Absolute configured publication root.
 * @throws SkillCenterError when the zero-byte usage record cannot be committed or validated.
 */
export async function markCatalogRootUsed(dataDir: string, root: string): Promise<void> {
  const path = usagePath(dataDir, root)
  try {
    await mkdir(dirname(path), { recursive: true, mode: 0o700 })
    try { await writeFile(path, '', { flag: 'wx', mode: 0o600 }) }
    catch (error) {
      if ((error as NodeJS.ErrnoException).code !== 'EEXIST' || !await wasCatalogRootUsed(dataDir, root)) throw error
    }
  } catch (error) { throw new SkillCenterError('state-invalid', error) }
}
