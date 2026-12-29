/** Read-only projection from a validated schema-2 publication into discovery data. @module */
import { parseCatalog } from './catalog-schema.ts'
import { evidenceCurrent, canonicalDigest, fingerprintEntry } from './evidence.ts'
import { PublicationError } from './publication.ts'
import type { PublishedCatalog, PublishedEntry, PublishedItem, PublishedUseCase, PublicationEvidence, PublicationTarget } from './publication-types.ts'
import type { ContentCatalog, ContentItem, DiscoveryEntry, DiscoveryEvidence, DiscoveryItem, DiscoveryProjection,
  DiscoveryUseCase } from './types.ts'

function names(people: readonly { name: string }[]): string[] {
  return people.map(person => person.name)
}

/** Render one canonical delivery as the compatible installation entry.
 * @param item - Exact reviewed delivery.
 * @param catalog - Owning publication, whose active integrated entries decide eligibility.
 * @returns Validated schema-1 item, or undefined when no active integrated Skill/MCP entry targets it.
 */
export function projectPublishedItem(item: PublishedItem, catalog: PublishedCatalog): ContentItem | undefined {
  if ((item.type !== 'skill' && item.type !== 'mcp') || item.delivery.kind === 'binding') return undefined
  const integrated = catalog.useCases.some(useCase => useCase.lifecycle === 'active'
    && useCase.entries.some(entry => entry.itemId === item.id && entry.integration.state === 'integrated'))
  if (!integrated) return undefined
  const projected: ContentItem = {
    id: item.id, version: item.version, name: item.name, type: item.type, domain: item.domain, stage: item.stage,
    description: item.description, owner: names(item.maintainers).join(', '),
    ...item.attributionState === 'verified' && item.authors.length > 0 ? { authors: names(item.authors) } : {},
    ...(item.contributors.length ? { integrationAuthor: names(item.contributors).join(', ') } : {}),
    requires: item.compatibility.requires,
    install: item.delivery.kind === 'files' ? { kind: 'file', path: item.delivery.root }
      : { kind: 'http', path: item.delivery.url },
  }
  return parseCatalog({ schemaVersion: 1, version: catalog.version, items: [projected] }).items[0]
}

function evidence(value: PublicationEvidence): DiscoveryEvidence {
  return { fingerprint: value.fingerprint, target: structuredClone(value.target), result: value.result, scope: value.scope,
    checkedAt: value.checkedAt, validUntil: value.validUntil, reference: value.reference, reviewer: value.reviewer.name }
}

function targetFor(item: PublishedItem, platform: { os: string; arch: string }): { target: PublicationTarget; matched: boolean } {
  const exact = item.compatibility.platforms.find(candidate => candidate.os === platform.os && candidate.arch === platform.arch)
  const declared = exact ?? item.compatibility.platforms[0]
  if (declared === undefined) throw new Error('publication compatibility requires a platform')
  return { matched: exact !== undefined, target: { pairVersion: item.compatibility.pairVersion,
    interfaces: structuredClone(item.compatibility.interfaces), platform: structuredClone(declared) } }
}

function entry(useCase: PublishedUseCase, published: PublishedEntry, item: PublishedItem, at: string,
  platform: { os: string; arch: string }): DiscoveryEntry {
  const target = published.integration.state === 'integrated' ? published.integration.target : undefined
  const launch: DiscoveryEntry['launch'] = target === undefined ? 'unsupported'
    : target.kind === 'binding' ? 'requires-binding'
      : item.type === 'skill' || item.type === 'mcp' ? 'catalog-form' : 'unsupported'
  const fingerprint = fingerprintEntry(useCase, published, item)
  const { target: evidenceTarget, matched: runtimeMatched } = targetFor(item, platform)
  const reviews = useCase.businessReviews.filter(review => review.entryId === published.id)
    .map(review => ({ ...review, result: review.accepted ? review.result : 'failed' as const }))
  return {
    id: published.id, itemId: published.itemId, itemVersion: published.itemVersion, form: item.type,
    integration: published.integration.state,
    ...target === undefined ? {} : { targetKind: target.kind, ...target.kind === 'skill' ? { targetName: target.name } : {} },
    fingerprint, launch, evidenceTarget, runtimeMatched, evaluatedAt: at,
    technicalCurrent: runtimeMatched && published.integration.state === 'integrated'
      && evidenceCurrent(published.technicalChecks, fingerprint, evidenceTarget, at),
    businessValidated: runtimeMatched && published.integration.state === 'integrated'
      && evidenceCurrent(reviews, fingerprint, evidenceTarget, at),
    technical: published.technicalChecks.map(evidence),
    business: reviews.map(review => ({ ...evidence(review), accepted: review.accepted })),
  }
}

function comparable(item: ContentItem): object {
  return { id: item.id, version: item.version, name: item.name, type: item.type, domain: item.domain, stage: item.stage,
    description: item.description, owner: item.owner, authors: item.authors ?? [], integrationAuthor: item.integrationAuthor,
    requires: item.requires ?? [], install: item.install }
}

/** Refuse a paired catalog whose install payload differs from the canonical publication.
 * @param catalog - Admitted schema-1 installation rows.
 * @param publication - Reviewed schema-2 source in the same content root.
 * @throws PublicationError when one identity describes different version, type, delivery or attribution metadata.
 */
export function assertPairedCatalog(catalog: ContentCatalog, publication: PublishedCatalog): void {
  for (const admitted of catalog.items) {
    const item = publication.items.find(candidate => candidate.id === admitted.id)
    if (item === undefined) continue
    const projected = projectPublishedItem(item, publication)
    if (projected === undefined || canonicalDigest(comparable(projected)) !== canonicalDigest(comparable(admitted))) {
      throw new PublicationError('invalid-publication', `items.${admitted.id}`,
        'paired installation catalog differs from the canonical publication')
    }
  }
}

/** Project canonical use cases, attribution, forms and recorded evidence without inventing coverage.
 * @param catalog - Parsed schema-2 publication.
 * @param installable - Schema-1 rows already admitted by the release path.
 * @param options - Evaluation time and current platform for evidence currency.
 * @returns Discovery records joined to the same reviewed source.
 */
export function projectDiscovery(catalog: PublishedCatalog, installable: readonly ContentItem[],
  options: { at: string; platform: { os: string; arch: string } }): DiscoveryProjection {
  const items = new Map(catalog.items.map(item => [item.id, item]))
  const installableIds = new Set(installable.map(item => item.id))
  const useCases = catalog.useCases.map((useCase): DiscoveryUseCase => ({
    id: useCase.id, definitionVersion: useCase.definitionVersion, title: useCase.title, summary: useCase.summary,
    inputs: [...useCase.inputs], outputs: [...useCase.outputs], scope: [...useCase.scope], usage: useCase.usage,
    lifecycle: useCase.lifecycle, maturity: useCase.maturity,
    entries: useCase.entries.flatMap((published) => {
      const item = items.get(published.itemId)
      return item === undefined ? [] : [entry(useCase, published, item, options.at, options.platform)]
    }),
  }))
  const discoveryItems = catalog.items.map((item): DiscoveryItem => ({
    id: item.id, name: item.name, type: item.type, domain: item.domain, stage: item.stage,
    version: item.version, description: item.description, attributionState: item.attributionState,
    authors: names(item.authors), contributors: names(item.contributors), maintainers: names(item.maintainers),
    upstream: item.upstream.map(source => ({ ...source })), delivery: item.delivery.kind,
    ...(item.delivery.kind === 'files' ? { install: { kind: 'file' as const, path: item.delivery.root } }
      : item.delivery.kind === 'remote' ? { install: { kind: 'http' as const, path: item.delivery.url } } : {}),
    installable: installableIds.has(item.id),
    useCaseIds: catalog.useCases.filter(useCase => useCase.entries.some(entry => entry.itemId === item.id))
      .map(useCase => useCase.id),
  }))
  return { source: 'schema-2', version: catalog.version, items: discoveryItems, useCases }
}
