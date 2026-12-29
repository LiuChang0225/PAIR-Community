/** First-run creation of an empty local publication without replacing existing content. @module */
import { link, mkdir, mkdtemp, rm, rmdir, writeFile } from 'node:fs/promises'
import { basename, dirname, join, resolve } from 'node:path'
import { withFileLock } from '@deepseek-ai/dsh-atomic-write'
import { SkillCenterError } from './files.ts'

/** Initialize only a newly created, platform-owned publication directory.
 * @param root - Absolute default content root selected by the application composition.
 * @returns After cooperating initializers settle and an existing directory is preserved or a complete catalog is published.
 * @throws SkillCenterError on storage failure; only this call's new, still-empty directory is rolled back for retry.
 */
export async function initializeEmptyCatalog(root: string): Promise<void> {
  const directory = resolve(root)
  const failures: unknown[] = []
  try {
    await mkdir(dirname(directory), { recursive: true, mode: 0o700 })
    await withFileLock(join(dirname(directory), `.${basename(directory)}-initialize`), async () => {
      let created = false
      let staging: string | undefined
      try {
        created = await mkdir(directory, { recursive: true, mode: 0o700 }) !== undefined
        if (!created) return
        staging = await mkdtemp(join(directory, '.initialize-'))
        const file = join(staging, 'catalog.json')
        await writeFile(file, `${JSON.stringify({ schemaVersion: 1, version: '0.0.0', items: [] })}\n`, { flag: 'wx', mode: 0o600 })
        try { await link(file, join(directory, 'catalog.json')) }
        catch (error) {
          if ((error as NodeJS.ErrnoException).code !== 'EEXIST') throw error
        }
      } catch (error) { failures.push(error) }
      if (staging !== undefined) {
        try { await rm(staging, { recursive: true, force: true }) }
        catch (error) { failures.push(error) }
      }
      if (created && failures.length > 0) {
        try { await rmdir(directory) }
        catch (cleanupError) {
          if ((cleanupError as NodeJS.ErrnoException).code !== 'ENOENT') failures.push(cleanupError)
        }
      }
    })
  } catch (error) { failures.push(error) }
  if (failures.length > 0) {
    throw new SkillCenterError('catalog-unavailable', failures.length === 1 ? failures[0]
      : new AggregateError(failures, 'Catalog initialization and cleanup failures'))
  }
}
