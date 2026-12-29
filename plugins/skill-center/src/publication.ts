/** Strict reviewed-catalog parsing; this module never evaluates targets or changes installations. @module */
import { z } from 'zod'
import { contentHttpUrl } from './catalog-schema.ts'
import type { ContentItemId } from './types.ts'
import type { PublicationPerson, PublicationBindingId, PublishedCatalog, PublishedEntryId, PublishedUseCaseId,
  PublicationProblem } from './publication-types.ts'

const text = z.string().trim().min(1).max(4096)
const identifier = z.string().regex(/^[a-z0-9]+(?:-[a-z0-9]+)*$/).max(96)
const version = z.string().regex(new RegExp([
  String.raw`^(0|[1-9]\d*)\.(0|[1-9]\d*)\.(0|[1-9]\d*)`,
  String.raw`(?:-((?:0|[1-9]\d*|\d*[A-Za-z-][0-9A-Za-z-]*)`,
  String.raw`(?:\.(?:0|[1-9]\d*|\d*[A-Za-z-][0-9A-Za-z-]*))*))?`,
  String.raw`(?:\+[0-9A-Za-z-]+(?:\.[0-9A-Za-z-]+)*)?$`,
].join('')))
const digest = z.string().regex(/^[a-f0-9]{64}$/)
const bindingIdentifier = identifier.transform(value => value as PublicationBindingId)
const path = z.string().min(1).max(4096).refine(value => !value.includes('\\') && !value.includes('\0')
  && !value.includes(':') && value.split('/').every(part => part !== '' && part !== '.' && part !== '..'),
'expected a portable relative path')
const person = z.object({ id: identifier.transform(value => value as PublicationPerson['id']), name: text,
  contact: text.optional() }).strict()
const capabilityInterface = z.object({ id: identifier, major: z.number().int().positive(), features: z.array(identifier) }).strict()
const platform = z.object({ os: identifier, arch: identifier }).strict()
const evidenceTarget = z.object({ pairVersion: version, interfaces: z.array(capabilityInterface), platform }).strict()
const evidence = z.object({ fingerprint: digest, target: evidenceTarget, result: z.enum(['passed', 'failed']), scope: text,
  checkedAt: z.iso.datetime(), validUntil: z.iso.datetime(), reference: text, reviewer: person }).strict()
const integration = z.discriminatedUnion('state', [
  z.object({ state: z.literal('pending'), reason: text }).strict(),
  z.object({ state: z.literal('integrated'), target: z.discriminatedUnion('kind', [
    z.object({ kind: z.literal('skill'), name: identifier, userInvocable: z.boolean(), modelInvocable: z.boolean() }).strict(),
    z.object({ kind: z.literal('mcp') }).strict(),
    z.object({ kind: z.literal('web'), url: contentHttpUrl }).strict(),
    z.object({ kind: z.literal('binding'), bindingId: bindingIdentifier }).strict(),
  ]) }).strict(),
])
const itemSchema = z.object({
  id: identifier.transform(value => value as ContentItemId), version, name: text, type: z.enum(['skill', 'mcp', 'web',
    'script', 'plugin', 'agent']),
  domain: z.enum(['SYS', 'SWE', 'MEE', 'EEE', 'SUP', 'MAN', 'GEN']), stage: z.enum(['requirement-analysis',
    'architecture-design', 'detailed-design', 'implementation', 'unit-verification', 'integration-verification',
    'acceptance', 'general']), description: text,
  attributionState: z.enum(['verified', 'legacy-unverified']), authors: z.array(person), contributors: z.array(person),
  maintainers: z.array(person).min(1),
  upstream: z.array(z.object({ url: contentHttpUrl, version: text, license: text }).strict()),
  legacyImport: z.object({ schemaVersion: z.literal(1), catalogVersion: version,
    itemId: identifier.transform(value => value as ContentItemId) }).strict().optional(),
  compatibility: z.object({ pairVersion: version, interfaces: z.array(capabilityInterface),
    platforms: z.array(platform).min(1), requires: z.array(z.enum(['node', 'python'])) }).strict(),
  delivery: z.discriminatedUnion('kind', [
    z.object({ kind: z.literal('files'), root: path, files: z.array(z.object({ path, bytes: z.number().int().nonnegative(),
      sha256: digest }).strict()).min(1) }).strict(),
    z.object({ kind: z.literal('remote'), url: contentHttpUrl }).strict(),
    z.object({ kind: z.literal('binding'), id: bindingIdentifier, sha256: digest }).strict(),
  ]),
}).strict()
const useCaseSchema = z.object({
  id: identifier.transform(value => value as PublishedUseCaseId), definitionVersion: version, title: text, summary: text,
  inputs: z.array(text).min(1), outputs: z.array(text).min(1), scope: z.array(text).min(1), usage: text,
  lifecycle: z.enum(['active', 'retired']), maturity: z.enum(['trial', 'recommended']),
  entries: z.array(z.object({ id: identifier.transform(value => value as PublishedEntryId),
    itemId: identifier.transform(value => value as ContentItemId), itemVersion: version, integration,
    technicalChecks: z.array(evidence) }).strict()).min(1),
  businessReviews: z.array(evidence.extend({ entryId: identifier.transform(value => value as PublishedEntryId),
    accepted: z.boolean() }).strict()),
}).strict()

/** Expected input failure with a stable reason and safe source location. */
export class PublicationError extends Error {
  /**
 *
   * @param problem - Machine-readable rejection.
   * @param path - Affected source field or resource.
   * @param detail - Actionable diagnostic.
   * @param cause - Original local error. */
  constructor(readonly problem: PublicationProblem, readonly path: string, detail: string,
    cause?: unknown) { super(`${path}: ${detail}`, { cause }) }
}

function unique(values: readonly string[], location: string): void {
  if (new Set(values).size !== values.length) throw new PublicationError('invalid-publication', location, 'duplicate identity')
}

/** Parse schema 2 without weakening the separate schema-1 reader.
 * @param value - Untrusted parsed publication JSON.
 * @returns Validated canonical identities and declarations; resource/evidence checks require prepareRelease.
 * @throws PublicationError for malformed, inconsistent or unsupported publication data.
 */
export function parsePublication(value: unknown): PublishedCatalog {
  const result = z.object({ schemaVersion: z.literal(2), version, items: z.array(itemSchema).max(5000),
    useCases: z.array(useCaseSchema).max(5000) }).strict().safeParse(value)
  if (!result.success) throw new PublicationError('invalid-publication',
    result.error.issues.map(issue => issue.path.join('.')).join(', '), 'invalid schema-2 field', result.error)
  const catalog = result.data
  unique(catalog.items.map(item => item.id), 'items'); unique(catalog.useCases.map(useCase => useCase.id), 'useCases')
  for (const item of catalog.items) {
    const location = `items.${item.id}`
    for (const people of [item.authors, item.contributors, item.maintainers]) unique(people.map(person => person.id), location)
    if (item.attributionState === 'verified' ? item.authors.length === 0
      || item.legacyImport !== undefined : item.authors.length !== 0
      || item.legacyImport?.itemId !== item.id) throw new PublicationError('invalid-publication', location,
      'verified authors or explicit unknown legacy authorship required')
    unique(item.compatibility.interfaces.map(entry => entry.id), `${location}.compatibility.interfaces`)
    unique(item.compatibility.platforms.map(entry => `${entry.os}/${entry.arch}`), `${location}.compatibility.platforms`)
    if (item.delivery.kind === 'files') unique(item.delivery.files.map(file => file.path.toLowerCase()), `${location}.delivery.files`)
    if ((item.type === 'skill' && item.delivery.kind !== 'files') || (item.type === 'web' && item.delivery.kind !== 'remote')
      || (item.type === 'mcp' && item.delivery.kind === 'binding') || (['script', 'plugin', 'agent'].includes(item.type)
      && item.delivery.kind === 'remote')) throw new PublicationError('invalid-publication', location,
      'delivery kind does not match capability type')
  }
  for (const useCase of catalog.useCases) {
    unique(useCase.entries.map(entry => entry.id), `useCases.${useCase.id}.entries`)
    for (const entry of useCase.entries) {
      const item = catalog.items.find(item => item.id === entry.itemId)
      if (item?.version !== entry.itemVersion) throw new PublicationError('invalid-publication', `entries.${entry.id}`,
        'missing exact delivery version')
      if (entry.integration.state !== 'integrated') continue
      const target = entry.integration.target
      const matches = target.kind === 'binding' ? item.delivery.kind === 'binding' && item.delivery.id === target.bindingId
        : target.kind === item.type && (target.kind !== 'web' || (item.delivery.kind === 'remote' && item.delivery.url === target.url))
      if (!matches) throw new PublicationError('invalid-publication', `entries.${entry.id}`, 'entry target does not match delivery')
    }
    for (const check of [...useCase.entries.flatMap(entry => entry.technicalChecks),
      ...useCase.businessReviews]) if (Date.parse(check.validUntil) < Date.parse(check.checkedAt)) throw new PublicationError('invalid-publication', `useCases.${useCase.id}`, 'evidence expires before its check')
    for (const review of useCase.businessReviews) if (!useCase.entries.some(entry => entry.id === review.entryId)) throw new PublicationError('invalid-publication', `useCases.${useCase.id}.businessReviews`, 'unknown entry')
  }
  return catalog
}
