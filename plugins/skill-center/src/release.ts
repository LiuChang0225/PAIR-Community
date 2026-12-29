/** Byte-checked software-package inputs; this module never installs, enables, executes or publishes resources. @module */
import { createHash } from 'node:crypto'
import { lstat, readFile, readdir, realpath } from 'node:fs/promises'
import { join, relative, sep } from 'node:path'
import { canonicalDigest, evidenceCurrent, fingerprintEntry, itemFingerprint } from './evidence.ts'
import { parsePublication, PublicationError } from './publication.ts'
import { projectPublishedItem } from './discovery.ts'
import { validateSkillResource } from './release-skill.ts'
import type { ContentItem } from './types.ts'
import type { PreparedRelease, PrepareReleaseOptions } from './publication-types.ts'

/** Validate a reviewed source and its complete local resources for one explicit software target.
 * @param value - Parsed schema-2 publication at the file boundary.
 * @param options - Resource root, exact runtime target, review reference, check time and total file limits.
 * @returns Checked manifest plus the same source and a generated representable schema-1 projection.
 * @throws PublicationError before returning any release for invalid/incompatible input or changed resources.
 * Source and private installation state are preserved; owned temporary validation copies are removed.
 */
export async function prepareRelease(value: unknown, options: PrepareReleaseOptions): Promise<PreparedRelease> {
  const catalog = parsePublication(value)
  const root = await realpath(options.root).catch((error: unknown) => { throw new PublicationError('resource-mismatch',
    'contentRoot', 'resource root cannot be read', error) })
  if (!Number.isFinite(Date.parse(options.at))
    || options.reviewRef.trim() === '') throw new PublicationError('invalid-publication', 'release',
    'an explicit check time and review reference are required')
  let count = 0; let bytes = 0
  const legacyItems: ContentItem[] = []
  for (const item of catalog.items) {
    const support = item.compatibility
    if (support.pairVersion !== options.target.pairVersion
      || !support.platforms.some(platform => platform.os === options.target.platform.os
      && platform.arch === options.target.platform.arch)
      || support.interfaces.some(required => !options.target.interfaces.some(available => available.id === required.id
        && available.major === required.major
        && required.features.every(feature => available.features.includes(feature))))) throw new PublicationError('incompatible', `items.${item.id}.compatibility`, 'target does not satisfy exact version, platform or interface requirements')
    if (item.delivery.kind === 'files') {
      const delivery = item.delivery
      const source = join(root, delivery.root)
      const actual: string[] = []
      async function visit(directory: string): Promise<void> {
        const info = await lstat(directory)
        if (!info.isDirectory()) throw new PublicationError('resource-mismatch', delivery.root,
          'expected a directory without symbolic links')
        for (const name of (await readdir(directory)).sort()) {
          const path = join(directory, name); const stat = await lstat(path)
          if (stat.isSymbolicLink()) throw new PublicationError('resource-mismatch', delivery.root,
            'symbolic links are not publishable')
          if (stat.isDirectory()) { await visit(path); continue }
          const filePath = relative(source, path).split(sep).join('/')
          const file = delivery.files.find(file => file.path === filePath)
          if (!stat.isFile() || file === undefined || ++count > options.limits.maxFiles
            || (bytes += stat.size) > options.limits.maxBytes
            || stat.size !== file.bytes) throw new PublicationError('resource-mismatch', filePath,
            'unexpected file, size or complete-resource limit')
          const content = await readFile(path)
          if (content.length !== file.bytes
            || createHash('sha256').update(content).digest('hex') !== file.sha256) throw new PublicationError('resource-mismatch', filePath, 'resource bytes differ from reviewed digest')
          actual.push(filePath)
        }
      }
      try {
        let ancestor = root
        for (const segment of delivery.root.split('/')) {
          ancestor = join(ancestor, segment)
          const info = await lstat(ancestor)
          if (!info.isDirectory()) throw new PublicationError('resource-mismatch', delivery.root,
            'resource ancestors must be directories without symbolic links')
        }
        await visit(source)
      }
      catch (error) { if (error instanceof PublicationError) throw error; throw new PublicationError('resource-mismatch',
        delivery.root, 'resource cannot be read', error) }
      if (actual.length !== delivery.files.length) throw new PublicationError('resource-mismatch', delivery.root,
        'declared file is missing')
      const skillTargets = catalog.useCases.flatMap(useCase => useCase.entries.flatMap(entry =>
        entry.itemId === item.id && entry.integration.state === 'integrated' && entry.integration.target.kind === 'skill'
          ? [{ entryId: entry.id, target: entry.integration.target }] : []))
      if (skillTargets.length > 0) {
        const metadata = await validateSkillResource({ id: item.id, install: { kind: 'file', path: delivery.root } },
          delivery.files.find(file => file.path === 'SKILL.md'), root, options.limits)
        for (const entry of skillTargets) {
          if (metadata.skillName !== entry.target.name || metadata.invocation.userInvocable !== entry.target.userInvocable
            || metadata.invocation.modelInvocable !== entry.target.modelInvocable) {
            throw new PublicationError('invalid-publication', `entries.${entry.entryId}`, 'Skill target differs from its checked name or invocation policy')
          }
        }
      }
    }
    try {
      const projected = projectPublishedItem(item, catalog)
      if (projected !== undefined) legacyItems.push(projected)
    } catch (error) {
      throw new PublicationError('invalid-publication', `items.${item.id}`, 'delivery cannot be represented in the schema-1 installation catalog', error)
    }
  }
  const entries = catalog.useCases.flatMap(useCase => catalog.items.flatMap(item => useCase.entries
    .filter(entry => entry.itemId === item.id).map((entry) => {
      const fingerprint = fingerprintEntry(useCase, entry, item)
      const integrated = entry.integration.state === 'integrated'
      return { useCaseId: useCase.id, entryId: entry.id, itemId: item.id, fingerprint,
        technicalPassed: integrated && evidenceCurrent(entry.technicalChecks, fingerprint, options.target, options.at),
        businessValidated: integrated
        && evidenceCurrent(useCase.businessReviews.filter(review => review.entryId === entry.id).map(review => ({ ...review,
          result: review.accepted ? review.result : 'failed' })), fingerprint, options.target, options.at) }
    })))
  for (const useCase of catalog.useCases) {
    if (useCase.maturity !== 'recommended') continue
    if (useCase.lifecycle !== 'active' || !entries.some(entry => entry.useCaseId === useCase.id && entry.technicalPassed
      && entry.businessValidated && catalog.items.some(item => item.id === entry.itemId
      && item.attributionState === 'verified' && !/^\d+\.\d+\.\d+-/u.test(item.version)))
      || /^\d+\.\d+\.\d+-/u.test(useCase.definitionVersion)) throw new PublicationError('unverified-recommendation',
      `useCases.${useCase.id}`, 'recommendation requires verified authors and current technical/business evidence for stable bytes')
  }
  return { catalog, legacyCatalog: { schemaVersion: 1, version: catalog.version, items: legacyItems }, manifest: {
    schemaVersion: 1, stage: 'candidate', catalogVersion: catalog.version, catalogSha256: canonicalDigest(catalog),
    reviewRef: options.reviewRef,
    checkedAt: options.at, target: structuredClone(options.target),
    selectionPolicy: { existingSelections: 'preserve', newOptionalItems: 'uninstalled', privateData: 'preserve' },
    items: catalog.items.map(item => ({ id: item.id, version: item.version, fingerprint: itemFingerprint(item),
      delivery: structuredClone(item.delivery), legacyProjected: legacyItems.some(legacy => legacy.id === item.id) })), entries,
  } }
}

export { parsePublication, PublicationError } from './publication.ts'
export { evidenceCurrent, fingerprintEntry } from './evidence.ts'
