/** Authoritative DSH Skill metadata validation over an owned copy of the reviewed bytes. @module */
import { createHash } from 'node:crypto'
import { mkdtemp, readFile, rm } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { Context } from '@deepseek-ai/cordis'
import { prepareSkill, skillDirectory, SkillCenterError } from './files.ts'
import { PublicationError } from './publication.ts'
import type { ContentItem } from './types.ts'
import type { PrepareReleaseOptions, PublicationFile } from './publication-types.ts'

/** Read the same Skill name and invocation policy used by real installations.
 * @param item - Validated publication identity and file recipe.
 * @param definition - Reviewed root SKILL.md descriptor.
 * @param root - Source publication directory.
 * @param limits - Complete copied-resource limits.
 * @returns DSH-validated metadata; temporary resources are removed before return.
 * @throws PublicationError for missing/invalid metadata, changed checked bytes or temporary-file failures.
 */
export async function validateSkillResource(
  item: Pick<ContentItem, 'id' | 'install'>,
  definition: PublicationFile | undefined,
  root: string,
  limits: PrepareReleaseOptions['limits'],
): Promise<Pick<Awaited<ReturnType<typeof prepareSkill>>, 'skillName' | 'invocation'>> {
  const location = `items.${item.id}.delivery`
  if (definition === undefined) throw new PublicationError('invalid-publication', location, 'integrated Skill requires a reviewed root SKILL.md')
  const ctx = new Context()
  let directory: string | undefined
  let failure: unknown
  try {
    directory = await mkdtemp(join(tmpdir(), 'pair-release-skill-'))
    const metadata = await prepareSkill(ctx, item, root, directory, { maxSkillBytes: limits.maxBytes, maxSkillFiles: limits.maxFiles })
    const copied = await readFile(join(skillDirectory(directory, { id: item.id, resourceKey: metadata.resourceKey }), 'SKILL.md'))
    if (copied.length !== definition.bytes || createHash('sha256').update(copied).digest('hex') !== definition.sha256) {
      throw new PublicationError('resource-mismatch', location, 'Skill metadata bytes differ from the reviewed resource')
    }
    return { skillName: metadata.skillName, invocation: metadata.invocation }
  } catch (error) {
    failure = error
    if (error instanceof PublicationError) throw error
    const problem = error instanceof SkillCenterError && error.problem === 'resource-invalid' ? 'invalid-publication' : 'resource-mismatch'
    throw new PublicationError(problem, location, 'Skill metadata could not be validated through the DSH loader', error)
  } finally {
    try { await ctx.fiber.dispose() }
    finally {
      if (directory !== undefined) {
        try { await rm(directory, { recursive: true, force: true }) }
        catch (error) {
          throw new PublicationError('resource-mismatch', location, 'temporary Skill validation directory could not be removed',
            failure === undefined ? error : new AggregateError([failure, error]))
        }
      }
    }
  }
}
