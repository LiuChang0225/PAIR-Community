/** Pure installation/discovery joining shared by Host contract checks and Client rendering. @module */
import type { CapabilityForm, ContentItemView, DiscoveryItem, DiscoveryProjection, DiscoveryUseCase, EngineeringDomain, EngineeringStage } from './types.ts'

/** One card joining the installation projection with canonical discovery data when the publisher supplies it. */
export interface CapabilityCard {
  id: ContentItemView['id']
  item?: ContentItemView | undefined
  retained?: ContentItemView | undefined
  discovery?: DiscoveryItem | undefined
  useCases: DiscoveryUseCase[]
  name: string
  description: string
  type: CapabilityForm
  domain: EngineeringDomain
  stage: EngineeringStage
  version: string
  owner: string
  integrationAuthor?: string | undefined
  authors: string[]
  source?: string | undefined
  tags: string[]
  readiness: ContentItemView['readiness']
  updateAvailable: boolean
  installCurrent: boolean
}

function joins(names: readonly string[]): string | undefined {
  return names.length === 0 ? undefined : names.join(', ')
}

function installMatches(install: ContentItemView['install'], entry: DiscoveryItem): boolean {
  return entry.install === undefined
    || install.kind === entry.install.kind && install.path === entry.install.path
}

function publicationMatches(item: ContentItemView, entry: DiscoveryItem): boolean {
  return entry.installable && item.version === entry.version && item.type === entry.type && installMatches(item.install, entry)
}

function installationMatches(item: ContentItemView, entry: DiscoveryItem): boolean {
  const installed = item.installation
  return installed !== undefined && installed.version === entry.version && installed.item !== undefined
    && installed.item.type === entry.type && installMatches(installed.item.install, entry)
}

/** Join validated installation state with the optional canonical discovery projection.
 * @param items - Host installation and readiness rows.
 * @param discovery - Validated schema-2 records, or undefined for a legacy catalog.
 * @returns Cards for every discoverable delivery, including Web and script forms.
 */
export function buildCards(items: readonly ContentItemView[], discovery?: DiscoveryProjection): CapabilityCard[] {
  const views = new Map(items.map(item => [item.id, item]))
  if (discovery === undefined) {
    return items.map(item => ({
      id: item.id, item, useCases: [], name: item.name, description: item.description, type: item.type,
      domain: item.domain, stage: item.stage, version: item.version, owner: item.owner,
      integrationAuthor: item.integrationAuthor, authors: item.authors ?? [], source: item.source,
      tags: item.tags ?? [], readiness: item.readiness, updateAvailable: item.updateAvailable,
      installCurrent: !item.updateAvailable,
    }))
  }
  const cards = discovery.items.map((entry): CapabilityCard => {
    const view = views.get(entry.id)
    const item = view !== undefined && publicationMatches(view, entry) ? view : undefined
    const installCurrent = item !== undefined && (item.installation === undefined || installationMatches(item, entry))
    const retained = view !== undefined && item === undefined ? view : undefined
    const useCases = discovery.useCases.filter(useCase => entry.useCaseIds.includes(useCase.id))
    return {
      id: entry.id, item, retained, discovery: entry, useCases,
      name: entry.name, description: entry.description, type: entry.type, domain: entry.domain, stage: entry.stage,
      version: entry.version, owner: joins(entry.maintainers) ?? item?.owner ?? '',
      integrationAuthor: joins(entry.contributors), authors: entry.authors,
      source: item?.source ?? retained?.source ?? entry.upstream[0]?.url, tags: item?.tags ?? retained?.tags ?? [],
      readiness: item?.readiness ?? 'unsupported',
      updateAvailable: item === undefined ? false : item.updateAvailable || !installCurrent, installCurrent,
    }
  })
  const known = new Set(cards.map(card => card.id))
  for (const item of items) {
    if (known.has(item.id)) continue
    cards.push({
      id: item.id, item, useCases: [], name: item.name, description: item.description, type: item.type,
      domain: item.domain, stage: item.stage, version: item.version, owner: item.owner,
      integrationAuthor: item.integrationAuthor, authors: item.authors ?? [], source: item.source,
      tags: item.tags ?? [], readiness: item.readiness, updateAvailable: item.updateAvailable,
      installCurrent: !item.updateAvailable,
    })
  }
  return cards
}
