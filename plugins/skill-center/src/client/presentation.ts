/** Pure workbench filtering, coverage derivation and localized status presentation. @module */
import { resolveIntegrationAuthor } from '../attribution.ts'
import { buildCards, type CapabilityCard } from '../discovery-cards.ts'
export { buildCards, type CapabilityCard } from '../discovery-cards.ts'
import type { PropsLocale } from '@deepseek-ai/dsh-client-ui-slots'
import type { TagTone } from '@deepseek-ai/dsh-client-ui-primitives'
import type { ContentItemView, DiscoveryProjection, DiscoveryUseCase,
  EngineeringDomain, EngineeringStage, PairApplicationView } from '../types.ts'
import type { SkillCenterViewState } from './store.ts'
import type { ClientProblem, SkillCenterNotice } from './controller.ts'

/** Ordered domain selector shared by the browser and coverage views. */
export const DOMAINS: readonly EngineeringDomain[] = ['SYS', 'SWE', 'MEE', 'EEE', 'SUP', 'MAN', 'GEN']
/** Reference browsing categories shared by the native filters and coverage table. */
export const STAGES: readonly EngineeringStage[] = ['requirement-analysis', 'architecture-design', 'detailed-design', 'implementation', 'unit-verification', 'integration-verification', 'acceptance', 'general']
/** Locale seat derived from the skill center registration. */
export type Translate = PropsLocale<'pair-skills'>['t']

const STATUS_TONES: Record<ContentItemView['readiness'], TagTone> = {
  uninstalled: 'neutral', disabled: 'neutral', ready: 'success', 'setup-required': 'warning', connecting: 'info', error: 'danger', unsupported: 'outline',
}
const APPLICATION_TONES: Record<PairApplicationView['status'] | 'unconfirmed', TagTone> = {
  starting: 'info', ready: 'success', unavailable: 'danger', unconfirmed: 'warning',
}

/** Map readiness to the shared Tag palette.
 * @param readiness - Authoritative Host readiness.
 * @returns A semantic Tag tone.
 */
export function readinessTone(readiness: ContentItemView['readiness']): TagTone { return STATUS_TONES[readiness] }

/** Map workbench availability to the shared Tag palette.
 * @param status - Authoritative Host availability.
 * @returns A semantic Tag tone.
 */
export function applicationTone(status: PairApplicationView['status'] | 'unconfirmed'): TagTone { return APPLICATION_TONES[status] }

/** Resolve a Host or HTTP failure through the locale-owned dictionary.
 * @param problem - Stable failure code.
 * @param t - Locale seat.
 * @returns Actionable product copy.
 */
export function problemText(problem: ClientProblem, t: Translate): string { return t(`error.${problem}`) }

/** Whether any scope or text filter is active.
 * @param view - Current workbench filters.
 * @returns True when any facet or search narrows the result set.
 */
export function hasFilters(view: Pick<SkillCenterViewState, 'domain' | 'stage' | 'type' | 'search' | 'status' | 'source'>): boolean {
  return view.domain !== 'all' || view.stage !== null || view.type !== 'all' || view.search.trim() !== ''
    || view.status !== 'all' || view.source !== 'all'
}

/** Identify the declared upstream, never an endorsement. Don't promote a retained version's source. */
export function marketplaceSource(card: CapabilityCard): { kind: Exclude<SkillCenterViewState['source'], 'all'>; label?: string } {
  if (card.item?.local) return { kind: 'local' }
  const raw = card.discovery?.upstream[0]?.url ?? card.item?.source
  if (!raw) return { kind: 'unspecified' }
  try {
    const url = new URL(raw)
    if (url.protocol !== 'https:' && url.protocol !== 'http:') return { kind: 'unspecified' }
    // Never include credentials, query parameters or arbitrary paths in a card or its search index.
    const repo = url.hostname === 'github.com' && /^\/([a-z0-9-]+\/[a-z0-9_.-]+)(?:\/|$)/i.exec(url.pathname)
    return { kind: 'upstream', label: repo ? repo[1]! : url.hostname }
  } catch {
    return { kind: 'unspecified' }
  }
}

/** Unknown, unsupported and discovery-only records are not "not installed". */
export function matchesStatus(card: CapabilityCard, status: SkillCenterViewState['status']): boolean {
  switch (status) {
    case 'all': return true
    case 'ready': return card.installCurrent && card.readiness === 'ready'
    case 'uninstalled': return card.item?.installation === undefined && card.readiness === 'uninstalled'
    case 'attention': return (card.item?.installation ?? card.retained?.installation) !== undefined
      && (!card.installCurrent || card.updateAvailable || card.readiness === 'disabled'
        || card.readiness === 'error' || card.readiness === 'setup-required' || card.readiness === 'unsupported')
  }
}

function terms(input: string): string[] {
  return input.normalize('NFKC').toLowerCase().split(/\s+/u).filter(Boolean)
}

function matches(query: readonly string[], parts: readonly string[]): boolean {
  const text = parts.join(' ').normalize('NFKC').toLowerCase()
  return query.every(term => text.includes(term))
}

/** Filter cards using only user viewing choices.
 * @param cards - Joined discovery data.
 * @param view - Search and workbench navigation.
 * @returns Ordered matching cards without changing Host state.
 */
export function filterCards(cards: readonly CapabilityCard[], view: SkillCenterViewState): CapabilityCard[] {
  const query = terms(view.search)
  return cards.filter(card =>
    (view.view !== 'installed' || (card.item?.installation ?? card.retained?.installation) !== undefined)
    && (view.domain === 'all' || card.domain === view.domain)
    && (view.stage === null || card.stage === view.stage)
    && (view.type === 'all' || card.type === view.type)
    && matchesStatus(card, view.status)
    && (view.source === 'all' || marketplaceSource(card).kind === view.source)
    && (query.length === 0 || matches(query, [
      card.id, card.name, card.description, card.stage, card.domain, card.type, ...card.tags,
      card.item?.installation?.skillName ?? '', marketplaceSource(card).label ?? '',
      ...card.useCases.flatMap(useCase => [useCase.title, useCase.summary]),
      resolveIntegrationAuthor(card.integrationAuthor), card.owner, ...card.authors,
    ])),
  )
}

/** Legacy-compatible item filter retained for callers that do not render canonical cards.
 * @param items - Validated Host state.
 * @param view - Search and workbench navigation.
 * @returns Matching installation rows.
 */
export function filterItems(items: readonly ContentItemView[], view: SkillCenterViewState): ContentItemView[] {
  return filterCards(buildCards(items), view).flatMap(card => card.item === undefined ? [] : [card.item])
}

/** Independent coverage sets derived from canonical records, never from local readiness. */
export interface CoverageCount {
  registered: number
  entry: number
  technical: number
  business: number
}
/** Per-category coverage using the clearly labeled reference browsing taxonomy. */
export interface CoverageRow extends CoverageCount { stage: EngineeringStage }

/** Derive visible coverage counts without inferring organizational ASPICE adoption.
 * @param discovery - Validated schema-2 records, or undefined for a legacy catalog.
 * @param domain - Optional left-rail domain scope.
 * @returns Independent totals and per-category rows, or undefined when canon data is absent.
 */
export function coverage(discovery?: DiscoveryProjection, domain: EngineeringDomain | 'all' = 'all'):
  { totals: CoverageCount; rows: CoverageRow[] } | undefined {
  if (discovery === undefined) return undefined
  const items = new Map(discovery.items.map(item => [item.id, item]))
  const active = discovery.useCases.filter(useCase => useCase.lifecycle === 'active')
  const inScope = (entryId: DiscoveryUseCase['entries'][number]['itemId'], stage?: EngineeringStage): boolean => {
    const item = items.get(entryId)
    return item !== undefined && (domain === 'all' || item.domain === domain) && (stage === undefined || item.stage === stage)
  }
  const count = (rows: readonly DiscoveryUseCase[], stage?: EngineeringStage): CoverageCount => {
    const matching = rows.filter(useCase => useCase.entries.some(entry => inScope(entry.itemId, stage)))
    return {
      registered: matching.length,
      entry: matching.filter(useCase => useCase.entries.some(entry => inScope(entry.itemId, stage)
        && entry.integration === 'integrated')).length,
      technical: matching.filter(useCase => useCase.entries.some(entry => inScope(entry.itemId, stage)
        && entry.technicalCurrent)).length,
      business: matching.filter(useCase => useCase.entries.some(entry => inScope(entry.itemId, stage)
        && entry.businessValidated)).length,
    }
  }
  const rows = STAGES.map((stage): CoverageRow => ({ stage, ...count(active, stage) }))
  return { totals: count(active), rows }
}

/** Filter registered applications using only user viewing choices.
 * @param applications - Validated Host discovery state.
 * @param view - Search and workbench navigation.
 * @returns Matching applications; GEN applies inside every domain, and only All/Agent form filters include apps.
 */
export function filterApplications(applications: readonly PairApplicationView[], view: SkillCenterViewState): PairApplicationView[] {
  const query = terms(view.search)
  return applications.filter(application =>
    view.view !== 'installed'
    && view.source === 'all'
    && (view.status === 'all' || (view.status === 'ready' && application.status === 'ready')
      || (view.status === 'attention' && application.status === 'unavailable'))
    && (view.domain === 'all' || application.domain === view.domain || application.domain === 'GEN')
    && (view.stage === null || application.stage === view.stage)
    && (view.type === 'all' || view.type === 'agent')
    && (query.length === 0 || matches(query, [
      application.id, application.name.en, application.name.zh, application.description.en, application.description.zh,
      application.domain, application.stage, resolveIntegrationAuthor(application.integrationAuthor),
    ])),
  )
}
/** Produce a task brief naming the actual installed capability.
 * @param item - Selected ready installation.
 * @param input - User's task and materials.
 * @param t - Locale seat.
 * @returns Task text, or null when the capability cannot be used.
 */
export function taskBrief(item: ContentItemView, input: string, t: Translate): string | null {
  if (item.readiness !== 'ready' || input.trim() === '') return null
  const invocation = item.installation?.invocation
  if (item.type === 'skill' && invocation?.userInvocable === false && !invocation.modelInvocable) return null
  const name = item.type === 'skill' ? item.installation?.skillName : item.type === 'mcp' ? item.name : undefined
  if (name === undefined) return null
  // Match ui-skill's native pick. The host resolves the leading slash on send.
  // Keep the user's original text, including indentation and any pasted materials.
  if (item.type === 'skill' && invocation?.userInvocable !== false) return `/${name} ${input}`
  const tool = item.type === 'mcp' && item.serverName !== undefined ? `${name} (mcp__${item.serverName}__*)` : name
  return t(item.type === 'skill' ? 'brief.skillModel' : 'brief.mcp', { name: tool }) + '\n' + input
}

/** Localize one completed operation, including its actual resulting readiness.
 * @param notice - Controller-owned feedback.
 * @param t - Locale seat.
 * @returns The toast sentence.
 */
export function noticeText(notice: SkillCenterNotice, t: Translate): string {
  if (notice.outcome === 'unknown') return t('notice.unknown')
  if (notice.outcome === 'failed') return t('notice.failed', { reason: problemText(notice.problem ?? 'operation-failed', t) })
  return t(`notice.${notice.outcome}`, { state: notice.readiness === undefined ? '' : t(`readiness.${notice.readiness}`) })
}
