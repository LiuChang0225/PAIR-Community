/** Native R&D discovery workbench: office and engineering tools, searchable directory and floating details. @module */
import { useEffect, useId, useLayoutEffect, useMemo, useRef, useState, type KeyboardEvent, type ReactNode } from 'react'
import clsx from 'clsx'
import {
  Button, IconApiOutlineRegular, IconBranchOutlineRegular, IconCheckCircleOutlineRegular, IconChecklistOutlineRegular,
  IconChevronLeftOutlineMedium, IconChevronRightOutlineRegular, IconCloseOutlineRegular, IconCodeOutlineRegular, IconDeliverDocRegular, IconEditOutlineRegular,
  IconFolderOpenOutlineRegular, IconSlidersTwoOutlineRegular, IconLinkOutlineRegular, IconListPenOutlineRegular,
  IconLoadingOutlineRegular, IconPlusOutlineRegular, IconRefreshOutlineRegular, IconSearchOutlineRegular,
  IconSkillOutlineRegular, IconSparkleRegular, IconTrashOutlineRegular, IconTreeCornerRegular, Input, Menu, Modal,
  Pill, SegmentedControl, Tag, Tooltip, useDismissOnOutsidePointer,
} from '@deepseek-ai/dsh-client-ui-primitives'
import type { InjectFace, PropsLocale, PropsRuntime, PropsStore } from '@deepseek-ai/dsh-client-ui-slots'
import type {} from '@deepseek-ai/dsh-client-ui-layout/client'
import type { CapabilityForm, ContentItemId, ContentItemView, DiscoveryProjection, DiscoveryUseCase, EngineeringDomain, EngineeringStage, PairApplicationOpenResult, PairApplicationPanelId, PairApplicationView, SkillCenterAction } from '../types.ts'
import type { SkillCenterFace } from './controller.ts'
import type { DraftResult } from './draft-handoff.ts'
import type { createSkillCenterViewStore, SkillCenterViewState } from './store.ts'
import { ContentDetail } from './ContentDetail.tsx'
import { ConnectorForm } from './ConnectorForm.tsx'
import { resolveIntegrationAuthor } from '../attribution.ts'
import { ContributionContent } from './contribution/ContributionContent.tsx'
import type { ContributionFace } from './contribution/state.ts'
import { applicationTone, buildCards, coverage, DOMAINS, filterApplications, filterCards, hasFilters, matchesStatus, problemText, readinessTone, STAGES, type CapabilityCard, type CoverageCount, type CoverageRow, type Translate } from './presentation.ts'
import { ASPICE_SOURCE, ASPICE_SOURCE_KEY, aspiceReference, type AspiceReference } from './aspice-reference.ts'
import { catalogSummary } from './catalog-copy.ts'
import { SkillArtwork } from './SkillArtwork.tsx'
import { CreateSkillDialog, ImportSkillDialog } from './AddSkillDialog.tsx'
import { toolArtworkFor } from './tool-artwork.ts'
import css from './SkillCenterPage.module.css'

type SkillCenterInjected = SkillCenterFace & { addToDraft: (text: string) => DraftResult }
type SkillCenterApplicationInjected = {
  openApplication: (panelId: PairApplicationPanelId) => PairApplicationOpenResult
  localize: (text: PairApplicationView['name']) => string
}

/** Framework-derived inputs; live business state arrives through the inject hook. */
export type SkillCenterCommonProps = PropsRuntime<'main'> & PropsLocale<'pair-skills'>
  & PropsStore<ReturnType<typeof createSkillCenterViewStore>>
  & InjectFace<SkillCenterInjected>

/** Shared page inputs extended by the framework-owned contribution state and application navigation. */
export type SkillCenterPageProps = SkillCenterCommonProps & InjectFace<ContributionFace>
  & InjectFace<SkillCenterApplicationInjected>

const FORM_ICONS = {
  skill: IconSkillOutlineRegular,
  mcp: IconApiOutlineRegular,
  web: IconDeliverDocRegular,
  script: IconCodeOutlineRegular,
  plugin: IconBranchOutlineRegular,
  agent: IconBranchOutlineRegular,
} satisfies Record<CapabilityForm, typeof IconSkillOutlineRegular>

const STAGE_ICONS: Record<EngineeringStage, typeof IconSkillOutlineRegular> = {
  'requirement-analysis': IconListPenOutlineRegular,
  'architecture-design': IconTreeCornerRegular,
  'detailed-design': IconEditOutlineRegular,
  'implementation': IconCodeOutlineRegular,
  'unit-verification': IconChecklistOutlineRegular,
  'integration-verification': IconLinkOutlineRegular,
  'acceptance': IconCheckCircleOutlineRegular,
  'general': IconSparkleRegular,
}

function installationState(item: ContentItemView): 'readiness.uninstalled' | 'readiness.disabled' | 'readiness.ready' | 'readiness.setup-required' | 'readiness.connecting' | 'readiness.error' | 'readiness.unsupported' {
  return `readiness.${item.readiness}`
}

// This order is for the initial discovery view only. Search, installed items and
// coverage continue to use the published catalog and its engineering taxonomy.
const OFFICE_IDS = ['weekly-report', 'xlsx-processing', 'docx-processing', 'pptx-processing', 'pdf-processing']

function CapabilityMark({ card, size = 36 }: { card: CapabilityCard; size?: number }): ReactNode {
  const skillName = card.item?.installation?.skillName ?? card.retained?.installation?.skillName
  const Icon = card.type === 'skill' ? STAGE_ICONS[card.stage] : FORM_ICONS[card.type]
  return <SkillArtwork id={card.id} skillName={skillName} size={size} fallback={<Icon size={Math.round(size * .54)} />} />
}

function Card({ card, onSelect, t }: {
  card: CapabilityCard
  onSelect: (opener: HTMLButtonElement) => void
  t: Translate
}): ReactNode {
  return <li>
    <button type="button" className={css.card} data-content-id={card.id} aria-haspopup="dialog"
      onClick={(event) => { onSelect(event.currentTarget) }}>
      <CapabilityMark card={card} />
      <span className={css.cardCopy}>
        <span className={css.cardName}>{card.name}</span>
        <span className={css.cardBody}>{card.description}</span>
      </span>
      <span className={css.cardState}>
        {card.item === undefined ? t('discoveryOnly')
          : !card.installCurrent || card.updateAvailable ? <Tag tone="warning">{t(card.installCurrent ? 'updateAvailable' : 'updateRequired')}</Tag>
            : card.readiness === 'uninstalled' ? t('readiness.uninstalled')
              : <Tag tone={readinessTone(card.readiness)}>{t(`readiness.${card.readiness}`)}</Tag>}
      </span>
      <span className={css.cardAction} aria-hidden="true"><IconChevronRightOutlineRegular size={14} /></span>
    </button>
  </li>
}

function DomainFilters({ cards, applications, view, actions, t }: {
  cards: readonly CapabilityCard[]
  applications: readonly PairApplicationView[]
  view: SkillCenterViewState
  actions: SkillCenterPageProps['actions']
  t: Translate
}): ReactNode {
  // Domain badges keep the selected stage, matching setDomain, which now preserves that stage.
  const scoped = filterCards(cards, { ...view, domain: 'all' })
  const scopedApplications = filterApplications(applications, { ...view, domain: 'all' })
  const count = (domain: EngineeringDomain | 'all'): number => domain === 'all' ? scoped.length + scopedApplications.length
    : scoped.filter(card => card.domain === domain).length
      + scopedApplications.filter(application => application.domain === domain || application.domain === 'GEN').length
  const option = (domain: EngineeringDomain | 'all', code: string, name: string): ReactNode => <Tooltip key={domain}
    label={`${code} · ${name}`} side="bottom" portal delayMs={400}>
    <button type="button" className={css.domainCard} aria-pressed={view.domain === domain}
      aria-label={t('domainFilterLabel', { code, name, count: String(count(domain)) })}
      onClick={() => { actions.setDomain(domain) }}>
      <span className={css.domainCode}>{name}</span>
      <small aria-hidden="true">{count(domain)}</small>
    </button>
  </Tooltip>
  return <div className={css.domainFilters} role="group" aria-label={t('domains')}>
    {option('all', t('allDomainsCode'), t('allDomainsShort'))}
    {DOMAINS.map(domain => option(domain, domain, t(`domain.${domain}`)))}
  </div>
}

function AspiceReferenceBlock({ reference, t }: { reference: AspiceReference; t: Translate }): ReactNode {
  return <section className={css.reference} aria-label={t('aspice.reference')}>
    <div className={css.referenceChips}>
      {reference.processes.map(process => <span key={process.id} className={css.referenceProcess}>
        <b>{process.id}</b><span>{t(process.key)}</span>
      </span>)}
      {reference.kind === 'overview' ? <span className={css.referenceNote}>{t('aspice.overview')}</span> : null}
      {reference.kind === 'processes' && reference.processes.length === 0 ? <span className={css.referenceNote}>{t('aspice.selectStage')}</span> : null}
      {reference.kind === 'none' && reference.reason !== undefined ? <span className={css.referenceNote}>{t(`aspice.${reference.reason}`)}</span> : null}
    </div>
    {reference.crossCutting ? <p className={css.referenceNote}>{t('aspice.crossCutting')}</p> : null}
    <details className={css.referenceDetails}>
      <summary>{t('aspice.sourceSummary')}</summary>
      <p>{t('aspice.navigationNote')}</p>
      <p>{t('aspice.explanation')}</p>
      <a className={css.source} href={ASPICE_SOURCE} target="_blank" rel="noopener noreferrer">{t(ASPICE_SOURCE_KEY)}</a>
    </details>
  </section>
}

function StageNavigator({ cards, applications, view, actions, t }: {
  cards: readonly CapabilityCard[]
  applications: readonly PairApplicationView[]
  view: SkillCenterViewState
  actions: SkillCenterPageProps['actions']
  t: Translate
}): ReactNode {
  const id = useId()
  const scoped = filterCards(cards, { ...view, stage: null })
  const scopedApplications = filterApplications(applications, { ...view, stage: null })
  const counts = new Map(STAGES.map(stage => [stage, scoped.filter(card => card.stage === stage).length
    + scopedApplications.filter(application => application.stage === stage).length]))
  const walk = (event: KeyboardEvent<HTMLButtonElement>, index: number): void => {
    let next: number
    switch (event.key) {
      case 'ArrowRight': case 'ArrowDown': next = (index + 1) % STAGES.length; break
      case 'ArrowLeft': case 'ArrowUp': next = (index + STAGES.length - 1) % STAGES.length; break
      case 'Home': next = 0; break
      case 'End': next = STAGES.length - 1; break
      default: return
    }
    event.preventDefault()
    event.currentTarget.closest('ol')?.querySelectorAll<HTMLButtonElement>('button').item(next).focus()
    const stage = STAGES[next]
    if (stage !== undefined) actions.setStage(stage)
  }
  return <section className={css.cycle}>
    <div className={css.cycleHead}>
      <h2>{t('stages')}</h2>
      <div className={css.stageTools}>
        <SegmentedControl id={`${id}-layout`} label={t('stageLayout')} value={view.stageLayout}
          options={[
            { value: 'flat', label: t('layoutFlat') },
            { value: 'v', label: t('layoutV') },
          ]} onChange={actions.setStageLayout} />
        <Pill active={view.stage === null} aria-pressed={view.stage === null}
          onClick={() => { actions.setStage(null) }}>{t('allStages')}</Pill>
      </div>
    </div>
    {view.stageLayout === 'v' ? <div className={css.cycleSides} aria-hidden="true"><span>{t('designSide')}</span><span>{t('verificationSide')}</span></div> : null}
    <div role="tabpanel" id={`${id}-layout-${view.stageLayout}-panel`} aria-labelledby={`${id}-layout-${view.stageLayout}`}>
      <ol className={clsx(css.vStages, view.stageLayout === 'flat' && css.flatStages)} data-layout={view.stageLayout}
        aria-label={t('stages')}>
        {STAGES.map((stage, index) => {
          const Icon = STAGE_ICONS[stage]
          const count = counts.get(stage) ?? 0
          return <li key={stage} data-stage={stage}>
            <button type="button" className={css.vStage} aria-pressed={view.stage === stage}
              aria-label={t('stageFilterLabel', { stage: t(`stage.${stage}`), count: String(count) })}
              onClick={() => { actions.setStage(stage) }} onKeyDown={(event) => { walk(event, index) }}>
              <span className={css.stageIcon} aria-hidden="true"><Icon size={14} /></span>
              <span className={css.stageLabel}>{t(`stage.${stage}`)}</span>
              <small aria-hidden="true">{count}</small>
            </button>
          </li>
        })}
      </ol>
    </div>
  </section>
}

function ScopeDisclosure({ discovery, view, t }: {
  view: SkillCenterViewState
  discovery?: DiscoveryProjection | undefined
  t: Translate
}): ReactNode {
  return <details className={css.scopeDisclosure}>
    <summary>{t('classificationHelp')}</summary>
    <div className={css.scopeDisclosureBody}>
      {discovery === undefined ? <p>{t('legacyClassification')}</p>
        : <p>{t('canonicalClassification', { version: discovery.version })}</p>}
      <p>{t('referenceTaxonomy')}</p>
      <p>{t('scopeNote')}</p>
      <AspiceReferenceBlock reference={aspiceReference(view.domain, view.stage)} t={t} />
    </div>
  </details>
}

/** Live filters share the catalog store. Dismissing the panel never undoes a selection. */
function MoreFilters({ cards, applications, view, actions, discovery, catalogVersion, count, active, t }: {
  cards: readonly CapabilityCard[]
  applications: readonly PairApplicationView[]
  view: SkillCenterViewState
  actions: SkillCenterPageProps['actions']
  discovery: DiscoveryProjection | undefined
  catalogVersion: string | null | undefined
  count: number
  active: number
  t: Translate
}): ReactNode {
  const root = useRef<HTMLDetailsElement>(null)
  const popup = useRef<HTMLDivElement>(null)
  const [open, setOpen] = useState(false)
  const close = (restore: boolean): void => {
    if (root.current) root.current.open = false
    if (restore) root.current?.querySelector('summary')?.focus({ preventScroll: true })
  }
  useDismissOnOutsidePointer(root, open, () => { close(false) })
  useLayoutEffect(() => {
    const box = popup.current
    const bar = root.current?.parentElement
    const page = bar?.parentElement
    if (!open || !box || !bar || !page) return
    const fit = (): void => {
      const available = page.getBoundingClientRect().bottom - bar.getBoundingClientRect().bottom - 22
      box.style.maxHeight = `${Math.max(218, Math.min(530, available))}px`
    }
    fit()
    if (typeof ResizeObserver === 'undefined') return
    const observer = new ResizeObserver(fit)
    observer.observe(page)
    observer.observe(bar)
    return () => { observer.disconnect() }
  }, [open])

  return <details ref={root} className={css.moreFilters} onToggle={event => { setOpen(event.currentTarget.open) }}
    onKeyDown={event => {
      if (event.key !== 'Escape' || event.nativeEvent.isComposing || !event.currentTarget.open) return
      event.preventDefault()
      event.stopPropagation()
      close(true)
    }}
    onBlur={event => {
      if (event.relatedTarget instanceof Node && !event.currentTarget.contains(event.relatedTarget)) close(false)
    }}>
    <summary><IconSlidersTwoOutlineRegular size={15} />{t('marketMoreFilters')}
      {active ? <span>{active}</span> : null}
    </summary>
    <div ref={popup} className={css.filterPanel} role="region" aria-label={t('marketMoreFilters')}>
      <div className={css.moreFilterBody}>
        <div className={css.secondarySelects}>
          <label>{t('types')}
            <select className={css.marketSelect} aria-label={t('types')} value={view.type}
              onChange={event => actions.setType(event.currentTarget.value as SkillCenterViewState['type'])}>
              {(['all', 'skill', 'web', 'script', 'mcp', 'agent'] as const).map(type => <option key={type} value={type}>
                {type === 'all' ? t('allTypes') : t(`type.${type}`)}
              </option>)}
            </select>
          </label>
          <label>{t('filterSource')}
            <select className={css.marketSelect} aria-label={t('sourceFilter')} value={view.source}
              onChange={event => actions.setSource(event.currentTarget.value as SkillCenterViewState['source'])}>
              {(['all', 'upstream', 'local', 'unspecified'] as const).map(value =>
                <option key={value} value={value}>{t(`origin.${value}`)}</option>)}
            </select>
          </label>
        </div>
        <section className={css.domainSection}>
          <h2>{t('domains')}</h2>
          <DomainFilters cards={cards} applications={applications} view={view} actions={actions} t={t} />
        </section>
        <StageNavigator cards={cards} applications={applications} view={view} actions={actions} t={t} />
        <div className={css.coverageNote}>
          <ScopeDisclosure discovery={discovery} view={view} t={t} />
          {catalogVersion ? <span className={css.version}>{t('publication', { version: catalogVersion })}</span> : null}
        </div>
      </div>
      <footer className={css.filterFooter}>
        <Button size="sm" disabled={!active} onClick={() => {
          actions.setType('all')
          actions.setSource('all')
          actions.setDomain('all')
          actions.setStage(null)
          // Reset becomes disabled. Keep keyboard focus inside so Escape still works.
          popup.current?.querySelector('select')?.focus()
        }}>{t('filterReset')}</Button>
        <Button size="sm" variant="primary" onClick={() => { close(true) }}>{t('filterResults', { count: String(count) })}</Button>
      </footer>
    </div>
  </details>
}

function CoveragePanel({ discovery, totals, rows, local, unavailable, domain, stage, setDomain, onStage, t }: {
  discovery?: DiscoveryProjection | undefined
  totals?: CoverageCount | undefined
  rows: readonly CoverageRow[]
  local: { items: number; installed: number; ready: number }
  unavailable: boolean
  domain: EngineeringDomain | 'all'
  stage: EngineeringStage | null
  setDomain: (domain: EngineeringDomain | 'all') => void
  onStage: (stage: EngineeringStage) => void
  t: Translate
}): ReactNode {
  const focused = stage === null ? undefined : rows.find(row => row.stage === stage)
  return <section className={css.coverage} aria-label={t('coverage')}>
    <div className={css.coverageHead}><div><h2>{t('coverage')}</h2><p>{t('coverageIntro')}</p></div>
      <label className={css.coverageScope}><span>{t('domains')}</span>
        <select className={css.select} aria-label={t('domains')} value={domain}
          onChange={(event) => { setDomain(event.currentTarget.value as EngineeringDomain | 'all') }}>
          <option value="all">{t('allDomains')}</option>
          {DOMAINS.map(value => <option key={value} value={value}>{value} · {t(`domain.${value}`)}</option>)}
        </select>
      </label>
    </div>
    {unavailable ? <div className={css.coverageNotice} role="status">{t('coverageSourceUnavailable')}</div> : null}
    {discovery === undefined ? <div className={css.coverageNotice} role="status">
      <h3>{t('coverageUnknownTitle')}</h3>
      <p>{t('coverageUnknownBody')}</p>
      <p>{t('legacyClassification')}</p>
    </div> : <>
      {totals === undefined ? null : <div className={css.coverageSummary} aria-label={t('coverageTotals')}>
        {([['registered', totals.registered], ['entry', totals.entry], ['technical', totals.technical], ['business', totals.business]] as const)
          .map(([key, value]) => <span key={key}><b>{value}</b>{t(`coverage.${key}`)}</span>)}
      </div>}
      <p className={css.scopeNote}>{t('coverageSets')}</p>
      {totals !== undefined && totals.registered === 0 ? <p className={css.coverageNotice}>{t('coverageEmpty')}</p> : null}
      {focused === undefined ? null : <div className={css.coverageFocus} aria-live="polite">
        <Tag tone="info">{t(`stage.${focused.stage}`)}</Tag>
        <span>{t('coverage.registered')} <b>{focused.registered}</b></span>
        <span>{t('coverage.entry')} <b>{focused.entry}</b></span>
        <span>{t('coverage.technical')} <b>{focused.technical}</b></span>
        <span>{t('coverage.business')} <b>{focused.business}</b></span>
      </div>}
      <div className={css.tableWrap}>
        <table aria-label={t('coverageTable')}>
          <thead><tr><th>{t('stageCategory')}</th><th className={css.num}>{t('coverage.registered')}</th>
            <th className={css.num}>{t('coverage.entry')}</th><th className={css.num}>{t('coverage.technical')}</th>
            <th className={css.num}>{t('coverage.business')}</th></tr></thead>
          <tbody>{rows.map(row => <tr key={row.stage} aria-current={row.stage === stage ? 'true' : undefined}
            className={row.stage === stage ? css.coverageRowActive : undefined}>
            <td><button type="button" className={css.tableLink} onClick={() => { onStage(row.stage) }}>{t(`stage.${row.stage}`)}</button></td>
            <td className={css.num}>{row.registered}</td><td className={css.num}>{row.entry}</td>
            <td className={css.num}>{row.technical}</td><td className={css.num}>{row.business}</td>
          </tr>)}</tbody>
        </table>
      </div>
      <p className={css.scopeNote}>{t('coverageTaxonomyNote')}</p>
    </>}
    <AspiceReferenceBlock reference={aspiceReference(domain, stage)} t={t} />
    <div className={css.coverageLocal} aria-label={t('localReadiness')}>
      <span>{t('localCounts', { items: String(local.items), installed: String(local.installed), ready: String(local.ready) })}</span>
      <p>{t('localNotCoverage')}</p>
    </div>
  </section>
}

function CanonicalUseCases({ useCases, t }: { useCases: DiscoveryUseCase[]; t: Translate }): ReactNode {
  const integrated = useCases.flatMap(useCase => useCase.entries).filter(entry => entry.integration === 'integrated').length
  return <details className={css.detailSection}>
    <summary className={css.detailSummary}>{t('useCases')}</summary>
    <p className={css.hint}>{t('useCaseCount', { count: String(useCases.length) })} · {t('evidenceEntries', { count: String(integrated) })}</p>
    {useCases.length === 0 ? <p className={css.hint}>{t('noUseCases')}</p> : useCases.map(useCase => <div key={useCase.id} className={css.useCase}>
      <h4>{useCase.title}</h4>
      <p className={css.hint}>{useCase.summary}</p>
      <p className={css.hint}>{t(`maturity.${useCase.maturity}`)} · {t(`lifecycle.${useCase.lifecycle}`)}</p>
      <dl className={css.facts}>
        <div><dt>{t('inputs')}</dt><dd>{useCase.inputs.join(' · ')}</dd></div>
        <div><dt>{t('outputs')}</dt><dd>{useCase.outputs.join(' · ')}</dd></div>
        <div><dt>{t('scope')}</dt><dd>{useCase.scope.join(' · ')}</dd></div>
      </dl>
      {useCase.entries.map(entry => <div key={entry.id} className={css.useCase}>
        <p className={css.hint}>{t('entryEvidence', { form: t(`type.${entry.form}`), id: entry.id })}</p>
        <p className={css.hint}>{t(entry.launch === 'catalog-form' ? 'entryCatalogForm'
          : entry.launch === 'requires-binding' ? 'entryRequiresBinding' : 'entryUnsupported')}</p>
        <p className={css.hint}>{t('technicalEvidence', { count: String(entry.technical.length),
          passed: String(entry.technical.filter(check => check.result === 'passed').length) })}</p>
        <p className={css.hint}>{t('businessEvidence', { count: String(entry.business.length),
          accepted: String(entry.business.filter(check => check.accepted && check.result === 'passed').length) })}</p>
        <p className={css.hint}>{t('evidenceCurrency', { status: t(entry.technicalCurrent ? 'currentEvidence' : 'staleEvidence'),
          at: entry.evaluatedAt })}</p>
        <p className={css.hint}>{t('evidenceTarget', { version: entry.evidenceTarget.pairVersion,
          os: entry.evidenceTarget.platform.os, arch: entry.evidenceTarget.platform.arch })}</p>
        {entry.runtimeMatched ? null : <p className={css.hint}>{t('evidenceTargetUnavailable')}</p>}
        {entry.technical.map(check => <p key={`${check.reference}:${check.checkedAt}`} className={css.hint}>
          {check.result === 'passed' ? t('evidencePassed') : t('evidenceFailed')} · {check.scope} · {check.reference} · {check.validUntil}
        </p>)}
      </div>)}
    </div>)}
    <p className={css.hint}>{t('coverageNotImplied')}</p>
  </details>
}

function DiscoveryDetail({ card, modal = false, busy, configuring, perform, onClose, t }: {
  card: CapabilityCard
  modal?: boolean | undefined
  busy: boolean
  configuring: boolean
  perform: (action: SkillCenterAction) => Promise<boolean>
  onClose: () => void
  t: Translate
}): ReactNode {
  const item = card.discovery
  const retained = card.retained
  const tool = toolArtworkFor(card.id, card.item?.installation?.skillName ?? card.retained?.installation?.skillName)
  const retainedEditorKey = `${card.id}:retained:${retained?.installation?.connector === undefined ? 'default' : 'saved'}`
  return <aside className={modal ? css.detailModalBody : css.detail} aria-label={t('details')}>
    {modal ? null : <Button className={css.back} size="sm" icon={<IconChevronLeftOutlineMedium size={14} />} onClick={onClose}>{t('backToList')}</Button>}
    <div className={css.detailHeading}>
      {modal ? null : <SkillArtwork id={card.id} skillName={card.item?.installation?.skillName} size={20} />}
      <Tag tone="info">{t(`type.${card.type}`)}</Tag><Tag tone="outline">{t('discoveryOnly')}</Tag>
    </div>
    {modal ? null : <h2 tabIndex={-1}>{card.name}</h2>}
    <p className={css.description}>{card.description}</p>
    {tool === undefined ? null : <p className={css.hint}>{t('toolLabel', { name: tool.brand })}</p>}
    <p className={css.hint}>{t(`entry.${card.type}`)}</p>
    <span className={css.hint}>{card.domain} · {t(`stage.${card.stage}`)}</span>
    <p className={css.detailAuthor}>{t('author')}: {resolveIntegrationAuthor(card.integrationAuthor)}</p>
    <details className={css.detailSection}>
      <summary className={css.detailSummary}>{t('metadata')}</summary>
      <dl className={css.facts}>
        <div><dt>{t('version')}</dt><dd>{card.version}</dd></div>
        <div><dt>{t('owner')}</dt><dd>{card.owner}</dd></div>
        {card.authors.length > 0 ? <div><dt>{t('originalAuthors')}</dt><dd>{card.authors.join(', ')}</dd></div> : null}
        {item?.upstream.length ? <div><dt>{t('upstream')}</dt><dd>{item.upstream.map(source =>
          <span key={source.url} className={css.sourceLine}>
            <a className={css.source} href={source.url} target="_blank" rel="noopener noreferrer">{source.url}</a>
            <span className={css.hint}>{t('sourceVersion')} {source.version} · {t('sourceLicence')} {source.license}</span>
          </span>)}</dd></div>
          : card.source === undefined ? null : <div><dt>{t('source')}</dt><dd>
            <a className={css.source} href={card.source} target="_blank" rel="noopener noreferrer">{card.source}</a></dd></div>}
        <div><dt>{t('classification')}</dt><dd>{t('referenceTaxonomy')}</dd></div>
        <div><dt>{t('deliveryForm')}</dt><dd>{t(`delivery.${item?.delivery ?? 'binding'}`)}</dd></div>
      </dl>
    </details>
    {item === undefined ? null : <CanonicalUseCases useCases={card.useCases} t={t} />}
    {retained === undefined ? null : <section className={css.detailSection} aria-label={t('retainedInstallation')}>
      <h3>{t('retainedInstallation')}</h3>
      <dl className={css.facts}>
        <div><dt>{t('installedVersion')}</dt><dd>{retained.installation?.version ?? retained.version}</dd></div>
        <div><dt>{t('installationState')}</dt><dd>{t(installationState(retained))}</dd></div>
      </dl>
      <p className={css.hint}>{t('retainedNotCanonical')}</p>
      <div className={css.detailActions}>
        <Button size="sm" disabled={busy} icon={<IconTrashOutlineRegular size={14} />}
          onClick={() => { void perform({ action: 'uninstall', id: retained.id }) }}>{t('uninstall')}</Button>
      </div>
      {retained.type === 'mcp' && retained.installation?.connector !== undefined ? <ConnectorForm key={retainedEditorKey}
        item={retained} busy={busy} configuring={configuring} perform={perform} t={t} /> : null}
    </section>}
  </aside>
}

function ApplicationCard({ application, confirmed, onSelect, localize, t }: {
  application: PairApplicationView
  confirmed: boolean
  onSelect: (opener: HTMLButtonElement) => void
  localize: (text: PairApplicationView['name']) => string
  t: Translate
}): ReactNode {
  const status = confirmed ? application.status : 'unconfirmed'
  return <li>
    <button type="button" className={css.card} data-application-id={application.id} aria-haspopup="dialog"
      onClick={(event) => { onSelect(event.currentTarget) }}>
      <span className={css.stageMark} aria-hidden="true"><IconDeliverDocRegular size={21} /></span>
      <span className={css.cardCopy}>
        <span className={css.cardName}>{localize(application.name)}</span>
        <span className={css.cardBody}>{localize(application.description)}</span>
      </span>
      <span className={css.cardState}><Tag tone={applicationTone(status)}>{t(`application.status.${status}`)}</Tag></span>
      <span className={css.cardAction} aria-hidden="true"><IconChevronRightOutlineRegular size={14} /></span>
    </button>
  </li>
}

function ApplicationDetail({ application, confirmed, onOpen, localize, onClose, t }: {
  application: PairApplicationView
  confirmed: boolean
  onOpen: (panelId: PairApplicationPanelId) => PairApplicationOpenResult
  localize: (text: PairApplicationView['name']) => string
  onClose: () => void
  t: Translate
}): ReactNode {
  const [missing, setMissing] = useState(false)
  const status = confirmed ? application.status : 'unconfirmed'
  const ready = status === 'ready'
  return <Modal open headless title={localize(application.name)} onClose={onClose} className={clsx(css.detailDialog)}>
    <div className={css.detailShell}>
      <header className={css.detailModalHead}>
        <div className={css.detailModalTitle}>
          <IconDeliverDocRegular size={18} />
          <h2>{localize(application.name)}</h2>
        </div>
        <button type="button" className={css.detailClose} data-modal-autofocus aria-label={t('close')}
          onClick={onClose}><IconCloseOutlineRegular size={16} /></button>
      </header>
      <div className={css.detailModalBody}>
        <p className={css.description}>{localize(application.description)}</p>
        <div className={css.detailHeading}>
          <Tag tone="info">{t('type.application')}</Tag>
          <Tag tone={applicationTone(status)}>{t(`application.status.${status}`)}</Tag>
        </div>
        <span className={css.hint}>{application.domain} · {t(`stage.${application.stage}`)}</span>
        <dl className={css.facts}>
          <div><dt>{t('version')}</dt><dd>{application.version}</dd></div>
          <div><dt>{t('author')}</dt><dd>{resolveIntegrationAuthor(application.integrationAuthor)}</dd></div>
          <div><dt>{t('owner')}</dt><dd>{application.owner}</dd></div>
          <div><dt>{t('originalAuthors')}</dt><dd>{application.authors?.length ? application.authors.join(', ') : t('unknownAuthors')}</dd></div>
        </dl>
        {ready ? null : <p className={css.hint}>{confirmed ? t('application.notReady') : t('application.unconfirmedHint')}</p>}
        <div className={css.detailActions}>
          <Button size="sm" variant="primary" disabled={!ready || missing}
            onClick={() => { setMissing(onOpen(application.panelId) === 'missing') }}>{t('application.open')}</Button>
        </div>
        {missing ? <p className={css.problem} role="alert">{t('application.missing')}</p> : null}
      </div>
    </div>
  </Modal>
}

/** Browse the engineering process and act on validated local installation state.
 * @param props - Framework viewing store, locale seat, and HTTP operation face.
 * @returns The full main panel, with no HTTP activity when unmounted.
 */
export function SkillCenterPage({
  useSkills, useStore, useSessions, useContribution, contribution, actions, mount, reload, perform, addToDraft,
  openApplication, localize, t,
}: SkillCenterPageProps): ReactNode {
  const contributionEntry = useRef<HTMLButtonElement>(null)
  const contributionState = useContribution(value => value)
  const id = useId()
  const page = useRef<HTMLDivElement>(null)
  const pendingFocus = useRef<HTMLButtonElement | null>(null)
  const search = useRef<HTMLInputElement>(null)
  const state = useSkills(value => value)
  const view = useStore(value => value)
  const hasSession = useSessions(list => Object.values(list.byId).some(row => (row.retainedBy.mainView ?? 0) > 0))
  useEffect(mount, [mount])
  const [addMenuOpen, setAddMenuOpen] = useState(false)
  const [addDialog, setAddDialog] = useState<'import' | 'create' | null>(null)
  const [contributionOpen, setContributionOpen] = useState(false)
  const [applicationId, setApplicationId] = useState<PairApplicationView['id'] | null>(null)
  const applicationScrollTop = useRef(0)
  useEffect(() => {
    if (contributionOpen && contributionState.view === 'closed') setContributionOpen(false)
  }, [contributionOpen, contributionState.view])
  const items = state.snapshot?.items
  const discovery = state.snapshot?.discovery
  const cards = useMemo(() => buildCards(items ?? [], discovery).map(card => {
    if (!card.item || card.discovery) return card
    const description = catalogSummary(card.item, t)
    // Search both the concise on-screen summary and the original publisher description.
    return description === card.description ? card : { ...card, description, tags: [...card.tags, card.description] }
  }), [items, discovery, t])
  const applicationsConfirmed = state.applicationError === null
  const applications = applicationsConfirmed || view.status === 'all' ? state.applications : []
  const results = useMemo(() => filterCards(cards, view), [cards, view])
  const applicationResults = useMemo(() => filterApplications(applications, view), [applications, view])
  // An install can remove the card from a filtered result. Keep the real detail available for the next action.
  const selected = view.selected === null ? undefined : cards.find(card => card.id === view.selected)
  const selectedApplication = applicationId === null ? undefined : applications.find(application => application.id === applicationId)
  const count = items?.filter(item => item.installation !== undefined).length ?? 0
  const ready = cards.filter(card => matchesStatus(card, 'ready')).length
    + (applicationsConfirmed ? applications.filter(application => application.status === 'ready').length : 0)
  const problem = state.error ?? state.snapshot?.problem
  const unavailable = problem !== undefined
  const emptyCatalog = view.view !== 'installed' && state.snapshot?.catalogVersion != null && items?.length === 0
    && discovery === undefined && applications.length === 0 && problem === undefined
  const initialLoading = state.snapshot === null && (state.loading || state.error === null)
  const noInstalled = view.view === 'installed' && count === 0
  const filtered = hasFilters(view)
  const office = view.view === 'browse' && !filtered ? OFFICE_IDS.flatMap(id => results.filter(card =>
    card.id === id && card.type === 'skill' && card.item?.install.path === `skills/${id}` && !card.item.local)) : []
  const other = office.length ? results.filter(card => !office.includes(card)) : results
  const openCard = (card: CapabilityCard, button: HTMLButtonElement): void => {
    pendingFocus.current = button
    actions.select(card.id, page.current?.scrollTop ?? 0)
  }
  const renderCard = (card: CapabilityCard): ReactNode => <Card key={card.id} card={card} t={t}
    onSelect={button => { openCard(card, button) }} />
  const facets: { name: string; remove: () => void }[] = []
  if (view.domain !== 'all') facets.push({ name: t(`domain.${view.domain}`), remove: () => { actions.setDomain('all') } })
  if (view.type !== 'all') facets.push({ name: t(`type.${view.type}`), remove: () => { actions.setType('all') } })
  if (view.source !== 'all') facets.push({ name: t(`origin.${view.source}`), remove: () => { actions.setSource('all') } })
  const coverageData = useMemo(() => coverage(discovery, view.domain), [discovery, view.domain])
  const viewOptions = [
    { value: 'browse' as const, label: t('browse') }, { value: 'coverage' as const, label: t('coverage') },
    { value: 'installed' as const, label: t('installed') },
  ]
  const closeDetail = (): void => {
    contribution.close()
    if (page.current !== null) page.current.scrollTop = view.listScrollTop
    actions.select(null)
  }
  const closeApplication = (): void => {
    if (page.current !== null) page.current.scrollTop = applicationScrollTop.current
    setApplicationId(null)
  }
  useEffect(() => {
    if (applicationId !== null && !applications.some(application => application.id === applicationId)) setApplicationId(null)
  }, [applicationId, applications])
  useLayoutEffect(() => {
    if (view.selected !== null || applicationId !== null) return
    const target = pendingFocus.current
    pendingFocus.current = null
    if (target !== null) (target.isConnected ? target : search.current)?.focus({ preventScroll: true })
  }, [applicationId, view.selected])
  const added = (addedId: ContentItemId): void => {
    pendingFocus.current = null
    setAddDialog(null)
    actions.clear()
    actions.setView('installed')
    actions.select(addedId)
  }
  const findSkill = (): void => {
    actions.clear()
    actions.setView('browse')
    actions.setType('skill')
    window.requestAnimationFrame(() => { search.current?.focus() })
  }
  const addActionsDisabled = state.pending !== null || unavailable || initialLoading

  return <div ref={page} className={css.page} aria-busy={state.pending !== null}>
    <header className={css.pageHead} data-window-drag>
      <div>
        <h1>{t('title')}</h1>
        <p>{count > 0 || ready > 0 ? <>{t('installedCount', { count: String(count) })} · {t('available', { count: String(ready) })}</>
          : t('marketIntro')}</p>
      </div>
      <div className={css.headerActions}>
        <Menu open={addMenuOpen} portal autoFocus onClose={() => { setAddMenuOpen(false) }} onSelect={(choice) => {
          setAddMenuOpen(false)
          if (choice === 'find') findSkill()
          else if (choice === 'import') setAddDialog('import')
          else if (choice === 'create') setAddDialog('create')
        }} items={[
          { id: 'find', label: t('findSkill'), icon: <IconSearchOutlineRegular size={14} /> },
          { id: 'import', label: t('importSkill'), icon: <IconFolderOpenOutlineRegular size={14} /> },
          { id: 'create', label: t('createSkill'), icon: <IconPlusOutlineRegular size={14} /> },
        ]} anchor={<Button size="sm" variant="outline" icon={<IconPlusOutlineRegular size={14} />}
          disabled={addActionsDisabled} onClick={() => { setAddMenuOpen(!addMenuOpen) }}>{t('addSkill')}</Button>} />
        <Button ref={contributionEntry} size="sm" disabled={initialLoading} onClick={() => {
          setContributionOpen(true)
          if (contributionState.view === 'closed') {
            if (contributionState.draft !== null) contribution.resume()
            else contribution.begin()
          }
        }}>{t('contribution.title')}</Button>
        <Button variant="ghost" size="sm" className={clsx(css.refresh)} disabled={state.pending !== null || initialLoading}
          aria-label={t('marketRefresh')} title={t('marketRefresh')} icon={<IconRefreshOutlineRegular size={16} />}
          onClick={() => { void perform({ action: 'refresh' }) }} />
      </div>
    </header>
    {problem !== undefined ? <div className={css.queryError} role="alert">
      <span>{problemText(problem, t)}</span>
      <Button size="sm" disabled={state.pending !== null}
        onClick={() => { if (state.error !== null) void reload(); else void perform({ action: 'refresh' }) }}>{t('retry')}</Button>
    </div> : null}
    {state.applicationError !== null ? <div className={css.queryError} role="alert">
      <span>{t('applicationsUnavailable')}</span>
      <Button size="sm" disabled={state.pending !== null} onClick={() => { void reload() }}>{t('retry')}</Button>
    </div> : null}
    {view.view === 'coverage' || initialLoading ? null :
      <div className={css.searchRow}>
        <Input ref={search} className={clsx(css.search)} icon={<IconSearchOutlineRegular size={15} />} aria-label={t('search')}
          placeholder={t('searchPlaceholder')} value={view.search}
          onChange={(event) => { actions.setSearch(event.currentTarget.value) }} />
        <select className={css.marketSelect} aria-label={t('marketStage')} value={view.stage ?? ''}
          onChange={event => {
            const next = STAGES.find(stage => stage === event.currentTarget.value)
            actions.setStage(next ?? null)
          }}>
          <option value="">{t('allStages')}</option>
          {STAGES.map(stage => <option key={stage} value={stage}>{t(`stage.${stage}`)}</option>)}
        </select>
        <select className={css.marketSelect} aria-label={t('statusFilter')} value={view.status}
          onChange={event => actions.setStatus(event.currentTarget.value as SkillCenterViewState['status'])}>
          {(['all', 'ready', 'uninstalled', 'attention'] as const).map(value =>
            view.view === 'installed' && value === 'uninstalled' ? null :
              <option key={value} value={value}>{t(`status.${value}`)}</option>)}
        </select>
      </div>}
    <div className={css.overview}>
      <SegmentedControl className={css.viewTabs} id={`${id}-view`} label={t('views')} value={view.view} options={viewOptions} onChange={actions.setView} />
      {view.view === 'coverage' || initialLoading ? null : <>
        <p className={css.resultLabel} role="status">{t('results', { count: String(results.length + applicationResults.length) })}</p>
        {filtered ? <Button size="sm" onClick={actions.clear}>{t('clearFilters')}</Button> : null}
        <MoreFilters cards={cards} applications={applications} view={view} actions={actions}
          discovery={discovery} catalogVersion={state.snapshot?.catalogVersion}
          count={results.length + applicationResults.length} active={facets.length + Number(view.stage !== null)} t={t} />
      </>}
    </div>
    <div className={css.body} role="tabpanel" id={`${id}-view-${view.view}-panel`} aria-labelledby={`${id}-view-${view.view}`}>
      {initialLoading ? <div className={css.loading} role="status" aria-label={t('title')}><IconLoadingOutlineRegular size={24} className={css.spinner} /></div>
        : view.view === 'coverage' ? <CoveragePanel discovery={discovery} totals={coverageData?.totals} rows={coverageData?.rows ?? []}
          local={{ items: cards.length + applications.length, installed: count, ready }} unavailable={problem !== undefined}
          domain={view.domain} stage={view.stage} setDomain={actions.setDomain}
          onStage={(stage) => { actions.setView('browse'); actions.setStage(stage); window.requestAnimationFrame(() => { search.current?.focus() }) }} t={t} />
          : <div className={css.browse}>
            {facets.length ? <div className={css.facets} role="group" aria-label={t('selectedFilters')}>
              {facets.map(facet => <button key={facet.name} type="button"
                aria-label={t('filterRemove', { name: facet.name })} onClick={() => {
                  facet.remove()
                  search.current?.focus({ preventScroll: true })
                }}>{facet.name}<IconCloseOutlineRegular size={12} /></button>)}
            </div> : null}
            {results.length === 0 && applicationResults.length === 0 ? <div className={css.empty}>
              <h3>{t(emptyCatalog ? 'emptyCatalogTitle' : noInstalled ? 'noInstalled' : filtered ? 'noResults' : 'emptyTitle')}</h3>
              <p>{t(emptyCatalog ? 'emptyCatalogBody' : noInstalled ? 'noInstalledBody' : filtered ? 'noResultsBody' : 'emptyBody')}</p>
              {emptyCatalog ? <Button size="sm" disabled={state.pending !== null}
                onClick={() => { void perform({ action: 'refresh' }) }}>{t('refreshCatalog')}</Button>
                : <Button size="sm" onClick={actions.clear}>{t('clearFilters')}</Button>}
            </div> : <>
              {office.length > 0 ? <section>
                <h2 className={css.groupTitle}>{t('officeTools')}</h2>
                <ul className={css.cards}>{office.map(renderCard)}</ul>
              </section> : null}
              {other.length + applicationResults.length > 0 ? <section>
                {office.length > 0 ? <h2 className={css.groupTitle}>{t('otherTools')}</h2> : null}
                <ul className={css.cards}>
                  {applicationResults.map(application => <ApplicationCard key={application.id} application={application}
                    confirmed={applicationsConfirmed} localize={localize} t={t}
                    onSelect={(button) => {
                      pendingFocus.current = button
                      applicationScrollTop.current = page.current?.scrollTop ?? 0
                      setApplicationId(application.id)
                    }} />)}
                  {other.map(renderCard)}
                </ul>
              </section> : null}
            </>}
          </div>}
    </div>
    {selected !== undefined ? <Modal open headless title={selected.name} onClose={closeDetail} className={clsx(css.detailDialog)}>
      <div className={css.detailShell}>
        <header className={css.detailModalHead}>
          <div className={css.detailModalTitle}>
            <CapabilityMark card={selected} size={52} />
            <h2>{selected.name}</h2>
          </div>
          <button type="button" className={css.detailClose} data-modal-autofocus aria-label={t('close')}
            onClick={closeDetail}><IconCloseOutlineRegular size={16} /></button>
        </header>
        {selected.item !== undefined
          ? <ContentDetail key={selected.id} item={selected.item} installCurrent={selected.installCurrent} modal
            discovery={selected.discovery === undefined ? undefined : { item: selected.discovery, useCases: selected.useCases }}
            busy={state.pending !== null || unavailable}
            configuring={state.pending?.action === 'configure' && state.pending.id === selected.id}
            task={view.tasks[selected.id] ?? ''} setTask={(text) => { actions.setTask(selected.id, text) }}
            hasSession={hasSession} perform={perform} addToDraft={addToDraft}
            onClose={closeDetail} t={t}>
            <details className={css.detailSection} data-contribution-disclosure>
              <summary className={css.detailSummary}>{t('contribution.info')}</summary>
              <ContributionContent actions={contribution} state={contributionState}
                item={selected.item} t={t} />
            </details>
          </ContentDetail>
          : <DiscoveryDetail key={selected.id} card={selected} modal busy={state.pending !== null || unavailable}
            configuring={state.pending?.action === 'configure' && state.pending.id === selected.id}
            perform={perform} t={t} onClose={closeDetail} />}
      </div>
    </Modal> : null}
    {selectedApplication === undefined ? null : <ApplicationDetail key={selectedApplication.id} application={selectedApplication}
      confirmed={applicationsConfirmed} onOpen={openApplication} localize={localize} onClose={closeApplication} t={t} />}
    {addDialog === 'import' ? <ImportSkillDialog busy={state.pending !== null}
      submissionProblem={problem === undefined ? undefined : problemText(problem, t)} perform={perform}
      onAdded={added} onClose={() => { setAddDialog(null) }} t={t} /> : null}
    {addDialog === 'create' ? <CreateSkillDialog busy={state.pending !== null}
      submissionProblem={problem === undefined ? undefined : problemText(problem, t)} perform={perform}
      onAdded={added} onClose={() => { setAddDialog(null) }} t={t} /> : null}
    {contributionOpen ? <Modal open title={t('contribution.title')} closeLabel={t('close')}
      className={clsx(css.contributionDialog)} contentClassName={clsx(css.contributionDialogContent)}
      onClose={() => { setContributionOpen(false); contribution.close() }}>
      <ContributionContent actions={contribution} state={contributionState} t={t} returnFocus={contributionEntry} />
    </Modal> : null}
  </div>
}
