/** Confined, bounded copies of complete Skill resources and atomic local selection. @module */
import { createHash } from 'node:crypto'
import { access, chmod, cp, lstat, mkdir, mkdtemp, readFile, readdir, realpath, rename, rm, unlink, writeFile } from 'node:fs/promises'
import { constants } from 'node:fs'
import { isAbsolute, join, relative, resolve, sep } from 'node:path'
import { writeFileAtomic } from '@deepseek-ai/dsh-atomic-write'
import type { Context } from '@deepseek-ai/cordis'
import { FileSystemSkillProvider } from '@deepseek-ai/dsh-skill-filesystem'
import { parseCatalog, parseInstallations } from './schema.ts'
import { parsePublication, PublicationError } from './publication.ts'
import { assertPairedCatalog, projectDiscovery } from './discovery.ts'
import type { ContentCatalog, ContentItem, ContentItemId, DiscoveryProjection, Installation, InstallationState, SkillCenterProblem } from './types.ts'

/** Expected content and state failures, with no credential-bearing diagnostics. */
export class SkillCenterError extends Error {
  /** @param problem - Stable failure consumed by localized clients. @param cause - Internal diagnostic retained only by the Host. */
  constructor(readonly problem: SkillCenterProblem, cause?: unknown) {
    super(problem, { cause })
  }
}

/** Read a complete bounded JSON file without accepting truncated content.
 * @param path - Local publication or state path.
 * @param maximum - Maximum complete UTF-8 bytes.
 * @returns Parsed JSON for the owning schema validator.
 */
export async function readJson(path: string, maximum: number): Promise<unknown> {
  const info = await lstat(path)
  if (!info.isFile() || info.size > maximum) throw new Error('invalid JSON file')
  const bytes = await readFile(path)
  if (bytes.length > maximum) throw new Error('JSON limit exceeded')
  return JSON.parse(bytes.toString('utf8'))
}

/** Read one approved publication root and its optional schema-2 discovery source.
 * @param root - Explicit published content root.
 * @param maximum - Maximum bytes of each publication file.
 * @returns The admitted installation catalog plus read-only canonical discovery when published.
 */
export async function readCatalogSource(root: string, maximum: number): Promise<{
  catalog: ContentCatalog
  discovery?: DiscoveryProjection | undefined
}> {
  try {
    const value = await readJson(join(root, 'catalog.json'), maximum)
    let catalog: ContentCatalog
    let source: unknown
    if (typeof value === 'object' && value !== null && 'schemaVersion' in value && value.schemaVersion === 2) {
      const publication = parsePublication(value)
      catalog = { schemaVersion: 1, version: publication.version, items: [] }
      source = value
    } else {
      catalog = parseCatalog(value)
      try {
        const publication = await readJson(join(root, 'publication.json'), maximum)
        if (typeof publication !== 'object' || publication === null || !('schemaVersion' in publication)
          || publication.schemaVersion !== 2) throw new PublicationError('invalid-publication', 'publication',
          'expected a schema-2 publication')
        source = publication
      } catch (error) {
        if ((error as NodeJS.ErrnoException).code !== 'ENOENT') throw error
      }
    }
    let discovery: DiscoveryProjection | undefined
    if (source !== undefined) {
      const publication = parsePublication(source)
      assertPairedCatalog(catalog, publication)
      discovery = projectDiscovery(publication, catalog.items,
        { at: new Date().toISOString(), platform: { os: process.platform, arch: process.arch } })
    }
    return { catalog, ...discovery === undefined ? {} : { discovery } }
  } catch (error) {
    const missing = (error as NodeJS.ErrnoException).code === 'ENOENT'
    const problem = error instanceof PublicationError ? 'catalog-invalid' : missing ? 'catalog-unavailable' : 'catalog-invalid'
    throw new SkillCenterError(problem, error)
  }
}

/** Read an approved publication; a missing feed and malformed content remain distinct.
 * @param root - Explicit published content root.
 * @param maximum - Maximum publication bytes.
 * @returns Validated existing PAIR schema-version 1 catalog.
 */
export async function readCatalog(root: string, maximum: number): Promise<ContentCatalog> {
  return (await readCatalogSource(root, maximum)).catalog
}

/** Restore selections; only an absent file permits an empty initial state.
 * @param path - Private state file.
 * @param maximum - Maximum complete state bytes.
 * @returns Validated records or an empty first-run selection.
 */
export async function readState(path: string, maximum: number): Promise<InstallationState> {
  try { return parseInstallations(await readJson(path, maximum)) }
  catch (error) {
    if ((error as NodeJS.ErrnoException).code === 'ENOENT') return { schemaVersion: 1, installations: [] }
    throw new SkillCenterError('state-invalid', error)
  }
}

/** Commit complete selections before registry invalidation or success reports.
 * @param path - Private state file.
 * @param state - Next committed selection.
 * @param maximum - Maximum encoded state bytes.
 */
export async function saveState(path: string, state: InstallationState, maximum: number): Promise<void> {
  parseInstallations(state)
  const body = `${JSON.stringify(state, null, 2)}\n`
  if (Buffer.byteLength(body) > maximum) throw new SkillCenterError('operation-failed')
  await writeFileAtomic(path, body, { mode: 0o600, dirMode: 0o700 })
}

async function digestDirectory(root: string, maxBytes: number, maxFiles: number, privateCopy = false): Promise<string> {
  let size = 0
  let count = 0
  const hash = createHash('sha256')
  async function visit(directory: string): Promise<void> {
    // A read-only publisher must not make private staging or later cleanup read-only.
    if (privateCopy) await chmod(directory, 0o700)
    for (const entry of (await readdir(directory, { withFileTypes: true })).sort((a, b) => a.name.localeCompare(b.name))) {
      const path = join(directory, entry.name)
      const info = await lstat(path)
      if (info.isSymbolicLink()) throw new SkillCenterError('resource-invalid')
      if (info.isDirectory()) { await visit(path); continue }
      if (!info.isFile() || ++count > maxFiles || (size += info.size) > maxBytes) throw new SkillCenterError('resource-invalid')
      if (privateCopy) await chmod(path, 0o600 | (info.mode & 0o100))
      const bytes = await readFile(path)
      if (bytes.length !== info.size) throw new SkillCenterError('resource-invalid')
      hash.update(relative(root, path).split(sep).join('/')).update('\0').update(String(bytes.length)).update('\0').update(bytes)
    }
  }
  await visit(root)
  return hash.digest('hex')
}

/** Resolve a file recipe without permitting traversal or escaped links.
 * @param root - Publication directory.
 * @param path - Publisher-supplied relative recipe path.
 * @returns Canonical confined directory.
 */
export async function contentDirectory(root: string, path: string): Promise<string> {
  if (isAbsolute(path) || path.split(/[\\/]/).some(segment => segment === '..')) throw new SkillCenterError('resource-invalid')
  try {
    const canonicalRoot = await realpath(root)
    const canonical = await realpath(resolve(canonicalRoot, path))
    if (!canonical.startsWith(`${canonicalRoot}${sep}`) || !(await lstat(canonical)).isDirectory()) throw new SkillCenterError('resource-invalid')
    return canonical
  } catch (error) {
    if (error instanceof SkillCenterError) throw error
    throw new SkillCenterError('resource-missing', error)
  }
}

/** Read one published Skill directory's frontmatter name without copying or installing it.
 * @param ctx - Skill provider's Host dependencies.
 * @param directory - Canonical published Skill directory containing SKILL.md.
 * @returns The parsed registry name.
 * @throws SkillCenterError when the directory does not contain exactly one readable Skill.
 */
export async function readPublishedSkillName(ctx: Context, directory: string): Promise<string> {
  const provider = new FileSystemSkillProvider(ctx, { signal: new AbortController().signal, invalidate: () => {} }, {
    providerName: 'pair-content-metadata', includeDefaultRoots: false, customSkillDirs: [directory], watch: false,
  })
  try {
    const result = await provider.list({})
    const candidates = Array.isArray(result) ? result : result.candidates
    const candidate = candidates[0]
    if (candidates.length !== 1 || candidate === undefined) throw new SkillCenterError('resource-invalid')
    return candidate.name
  } catch (error) {
    if (error instanceof SkillCenterError) throw error
    throw new SkillCenterError('resource-invalid', error)
  } finally {
    await provider.dispose()
  }
}

/** Local immutable generation retained for already-loaded Skill resource references.
 * @param dataDir - Private installation directory.
 * @param installation - Selection containing the immutable resource identity.
 * @returns The installed generation directory.
 */
export function skillDirectory(dataDir: string, installation: Pick<Installation, 'id' | 'resourceKey'>): string {
  return join(dataDir, 'skills', `${installation.id}-${installation.resourceKey}`)
}

/** Remove retired generations at startup, before this Host can load resource references.
 * @param dataDir - Private generation storage.
 * @param installations - Complete validated selections, including disabled entries.
 */
export async function collectRetiredSkills(dataDir: string, installations: readonly Installation[]): Promise<void> {
  const retained = new Set(installations.filter(entry => entry.resourceKey !== undefined).map(entry => skillDirectory(dataDir, entry)))
  for (const entry of await readdir(join(dataDir, 'skills'), { withFileTypes: true })) {
    if (!/^[a-z0-9-]+-[a-f0-9]{64}$/.test(entry.name)) continue
    const path = join(dataDir, 'skills', entry.name)
    if (retained.has(path)) continue
    const info = await lstat(path)
    if (info.isSymbolicLink()) await unlink(path)
    else if (info.isDirectory()) await rm(path, { recursive: true, force: true })
  }
}

/** Resolved Skill resources staged before a selection commits. */
export interface StagedSkillResources {
  /** Private staging directory that owns the copied generation until publication. */
  staging: string
  /** Staged Skill directory inside the staging root. */
  directory: string
  /** Parsed frontmatter name used by the registry. */
  skillName: string
  /** Parsed frontmatter description. */
  description: string
  /** Digest of the complete copied resource tree. */
  resourceKey: string
  /** Invocation policy parsed from SKILL.md. */
  invocation: { modelInvocable: boolean; userInvocable: boolean }
}

function boundedText(value: string, maximum: number): void {
  if (Buffer.byteLength(value) > maximum) throw new SkillCenterError('resource-invalid')
}

async function validateStagedSkill(
  ctx: Context,
  staged: Pick<StagedSkillResources, 'directory' | 'resourceKey'>,
  limits: { maxSkillBytes: number; maxSkillFiles: number },
): Promise<Pick<StagedSkillResources, 'skillName' | 'description' | 'invocation'>> {
  const stagingRoot = staged.directory.slice(0, staged.directory.lastIndexOf(sep))
  const validator = new FileSystemSkillProvider(ctx, { signal: new AbortController().signal, invalidate: () => {} }, {
    providerName: 'pair-content-validation', includeDefaultRoots: false, customSkillDirs: [stagingRoot], watch: false,
  })
  try {
    if (await digestDirectory(staged.directory, limits.maxSkillBytes, limits.maxSkillFiles, true) !== staged.resourceKey) {
      throw new SkillCenterError('resource-invalid')
    }
    const result = await validator.list({})
    const candidates = Array.isArray(result) ? result : result.candidates
    const candidate = candidates[0]
    if (candidates.length !== 1 || candidate === undefined) throw new SkillCenterError('resource-invalid')
    const loaded = await validator.get(candidate, {})
    if (loaded === undefined) throw new SkillCenterError('resource-invalid')
    return { skillName: loaded.name, description: loaded.description, invocation: { ...loaded.invocation } }
  } finally {
    await validator.dispose()
  }
}

async function discardStaging(staging: string, primary: unknown): Promise<never> {
  try { await rm(staging, { recursive: true, force: true }) }
  catch (cleanup) { throw new AggregateError([primary, cleanup], 'Skill staging cleanup failed') }
  throw primary
}

/** Copy and parse a complete Skill directory before any installation selection is published.
 * @param ctx - Skill provider's Host dependencies.
 * @param source - Canonical directory containing SKILL.md and its referenced resources.
 * @param id - Installation identity used for the staged directory name.
 * @param dataDir - Private generation storage.
 * @param limits - Complete resource bounds.
 * @returns Staged resources; the caller must publish or discard the staging directory.
 */
export async function stageSkillDirectory(
  ctx: Context, source: string, id: ContentItemId, dataDir: string,
  limits: { maxSkillBytes: number; maxSkillFiles: number },
): Promise<StagedSkillResources> {
  let resourceKey: string
  try { resourceKey = await digestDirectory(source, limits.maxSkillBytes, limits.maxSkillFiles) }
  catch (error) {
    throw error instanceof SkillCenterError ? error : new SkillCenterError('directory-unreadable', error)
  }
  await mkdir(dataDir, { recursive: true, mode: 0o700 })
  const staging = await mkdtemp(join(dataDir, '.install-'))
  const directory = join(staging, id)
  try { await cp(source, directory, { recursive: true, force: false, errorOnExist: true }) }
  catch (error) {
    return discardStaging(staging, error instanceof SkillCenterError ? error : new SkillCenterError('directory-unreadable', error))
  }
  try {
    return { staging, directory, resourceKey, ...await validateStagedSkill(ctx, { directory, resourceKey }, limits) }
  } catch (error) {
    return discardStaging(staging, error instanceof SkillCenterError ? error : new SkillCenterError('resource-invalid', error))
  }
}

/** Write one SKILL.md into a staged directory and validate it like an imported directory.
 * @param ctx - Skill provider's Host dependencies.
 * @param content - Complete single-file Skill markdown.
 * @param id - Installation identity used for the staged directory name.
 * @param dataDir - Private generation storage.
 * @param limits - Complete resource bounds.
 * @returns Staged resources; the caller must publish or discard the staging directory.
 */
export async function stageSkillContent(
  ctx: Context, content: string, id: ContentItemId, dataDir: string,
  limits: { maxSkillBytes: number; maxSkillFiles: number },
): Promise<StagedSkillResources> {
  boundedText(content, limits.maxSkillBytes)
  await mkdir(dataDir, { recursive: true, mode: 0o700 })
  const staging = await mkdtemp(join(dataDir, '.install-'))
  const directory = join(staging, id)
  try {
    await mkdir(directory, { mode: 0o700 })
    await writeFile(join(directory, 'SKILL.md'), content, { flag: 'wx', mode: 0o600 })
    const resourceKey = await digestDirectory(directory, limits.maxSkillBytes, limits.maxSkillFiles, true)
    return { staging, directory, resourceKey, ...await validateStagedSkill(ctx, { directory, resourceKey }, limits) }
  } catch (error) {
    return discardStaging(staging, error instanceof SkillCenterError ? error : new SkillCenterError('resource-invalid', error))
  }
}

/** Publish one staged generation without overwriting a different immutable tree.
 * @param staged - Validated staging returned by a stage operation.
 * @param id - Installation identity.
 * @param dataDir - Private generation storage.
 * @param limits - Complete resource bounds used to verify an existing target.
 * @returns The immutable generation path and whether this call created it.
 */
export async function publishStagedSkill(
  staged: Pick<StagedSkillResources, 'staging' | 'directory' | 'resourceKey'>, id: ContentItemId, dataDir: string,
  limits: { maxSkillBytes: number; maxSkillFiles: number },
): Promise<{ target: string; created: boolean }> {
  const target = skillDirectory(dataDir, { id, resourceKey: staged.resourceKey })
  await mkdir(join(dataDir, 'skills'), { recursive: true, mode: 0o700 })
  try {
    await rename(staged.directory, target)
    return { target, created: true }
  } catch (error) {
    try {
      if (await digestDirectory(target, limits.maxSkillBytes, limits.maxSkillFiles) === staged.resourceKey) {
        await rm(staged.directory, { recursive: true, force: true })
        return { target, created: false }
      }
    } catch (verification) {
      void verification
    }
    throw error
  }
}

/** Authorize one absolute local directory containing a regular SKILL.md.
 * @param path - User-supplied absolute directory.
 * @param dataDir - Private installation directory that cannot itself be imported.
 * @returns Canonical source directory.
 */
export async function localSkillDirectory(path: string, dataDir: string): Promise<string> {
  if (!isAbsolute(path)) throw new SkillCenterError('directory-relative')
  let canonical: string
  try { canonical = await realpath(path) }
  catch (error) { throw new SkillCenterError((error as NodeJS.ErrnoException).code === 'ENOENT' ? 'directory-missing' : 'directory-unreadable', error) }
  let info
  try { info = await lstat(canonical) }
  catch (error) { throw new SkillCenterError((error as NodeJS.ErrnoException).code === 'ENOENT' ? 'directory-missing' : 'directory-unreadable', error) }
  if (!info.isDirectory()) throw new SkillCenterError('directory-not-directory')
  if (canonical === dataDir || canonical.startsWith(`${dataDir}${sep}`) || dataDir.startsWith(`${canonical}${sep}`)) {
    throw new SkillCenterError('directory-unreadable')
  }
  try { await access(canonical, constants.R_OK | constants.X_OK) }
  catch (error) { throw new SkillCenterError('directory-unreadable', error) }
  try {
    if (!(await lstat(join(canonical, 'SKILL.md'))).isFile()) throw new SkillCenterError('resource-invalid')
  } catch (error) {
    if (error instanceof SkillCenterError) throw error
    throw new SkillCenterError((error as NodeJS.ErrnoException).code === 'ENOENT' ? 'resource-missing' : 'directory-unreadable', error)
  }
  return canonical
}

/** Generate one valid SKILL.md for the local creation form.
 * @param name - Registry-safe Skill name.
 * @param description - Bounded description stored in frontmatter.
 * @param instructions - Skill body.
 * @returns Complete SKILL.md content.
 */
export function localSkillMarkdown(name: string, description: string, instructions: string): string {
  return `---\nname: ${name}\ndescription: ${JSON.stringify(description)}\n---\n${instructions.trimEnd()}\n`
}

/** Copy and parse all Skill resources before publishing an installed selection.
 * @param ctx - Skill provider's Host dependencies.
 * @param item - Published content identity and file recipe.
 * @param contentRoot - Current publisher cache.
 * @param dataDir - Private generation storage.
 * @param limits - Complete resource bounds.
 * @returns Actual Skill name and immutable resource digest.
 */
export async function prepareSkill(
  ctx: Context,
  item: Pick<ContentItem, 'id' | 'install'>,
  contentRoot: string,
  dataDir: string,
  limits: { maxSkillBytes: number; maxSkillFiles: number },
): Promise<{
  skillName: string
  resourceKey: string
  invocation: { modelInvocable: boolean; userInvocable: boolean }
}> {
  if (item.install.kind !== 'file') throw new SkillCenterError('unsupported')
  const source = await contentDirectory(contentRoot, item.install.path)
  const staged = await stageSkillDirectory(ctx, source, item.id, dataDir, limits)
  try {
    await publishStagedSkill(staged, item.id, dataDir, limits)
    return { skillName: staged.skillName, resourceKey: staged.resourceKey, invocation: staged.invocation }
  } finally {
    await rm(staged.staging, { recursive: true, force: true })
  }
}
