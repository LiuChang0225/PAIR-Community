/** Native connector panel reuses Skill Center installation, credentials and MCP readiness. @module */
import { useEffect, useId, useRef, useState, type ReactNode } from 'react'
import clsx from 'clsx'
import { Button, IconApiOutlineRegular, IconLinkOutlineRegular, IconChevronLeftOutlineMedium, IconLoadingOutlineRegular, IconPlusOutlineRegular, IconRefreshOutlineRegular, IconSearchOutlineRegular, Input, Pill, Tag } from '@deepseek-ai/dsh-client-ui-primitives'
import type { SkillCenterCommonProps } from './SkillCenterPage.tsx'
import type { ConnectorConfig, ContentItemId } from '../types.ts'
import { CONNECTOR_SOURCE_LABELS, type ConnectorIdentity } from './connector-identities.ts'
import { ConnectorDirectory, ConnectorMark } from './ConnectorDirectory.tsx'
import { ContentDetail } from './ContentDetail.tsx'
import { CustomConnectorForm } from './CustomConnectorForm.tsx'
import { problemText } from './presentation.ts'
import shared from './SkillCenterPage.module.css'
import css from './ConnectorDirectory.module.css'

/** Inputs for the native panel; returning changes navigation only, never the Session draft. */
export type ConnectorPageProps = SkillCenterCommonProps & { returnToTask: () => void }

/** Browse actual and planned connectors without replacing the native conversation runtime.
 * @param props - Existing HTTP lifecycle, viewing store, locale and Session handoff.
 * @returns The native main-panel content and its local metadata modal.
 */
export function ConnectorPage({
  useSkills, useStore, useSessions, actions, mount, reload, perform, addToDraft, returnToTask, t,
}: ConnectorPageProps): ReactNode {
  const id = useId()
  const state = useSkills(value => value)
  const view = useStore(value => value)
  const hasSession = useSessions(list => Object.values(list.byId).some(row => (row.retainedBy.mainView ?? 0) > 0))
  const [connectedOnly, setConnectedOnly] = useState(false)
  const [planned, setPlanned] = useState<ConnectorIdentity | null>(null)
  const plannedHeading = useRef<HTMLHeadingElement>(null)
  const search = useRef<HTMLInputElement>(null)
  const opener = useRef<HTMLElement | null>(null)
  const restoreFocus = useRef(false)
  const [custom, setCustom] = useState<{ name: string; transport?: ConnectorConfig['transport'] } | null>(null)
  const [createdHint, setCreatedHint] = useState<{ id: ContentItemId; transport: ConnectorConfig['transport'] } | null>(null)
  useEffect(mount, [mount])
  useEffect(() => {
    if (planned !== null) plannedHeading.current?.focus()
    else if (restoreFocus.current) {
      restoreFocus.current = false
      if (opener.current?.isConnected) opener.current.focus()
      else search.current?.focus()
    }
  }, [planned, view.selected])
  const items = state.snapshot?.items ?? []
  const connected = items.filter(item => item.type === 'mcp' && item.readiness === 'ready').length
  const selected = items.find(item => item.type === 'mcp' && item.id === view.selected)
  const hasDetail = selected !== undefined || planned !== null
  const busy = state.pending !== null
  const initialLoading = state.snapshot === null && (state.loading || state.error === null)
  const problem = state.error ?? state.snapshot?.problem
  const mutationsBlocked = busy || problem !== undefined
  const rememberOpener = (): void => {
    opener.current = document.activeElement instanceof HTMLElement ? document.activeElement : null
  }
  const closeDetail = (restore = true): void => {
    restoreFocus.current = restore
    setPlanned(null); actions.select(null)
  }

  return <div className={shared.page} aria-busy={busy}>
    <header className={shared.pageHead} data-window-drag>
      <div><h1>{t('connectorDirectory')}</h1><p>{t('connectorDirectoryIntro')}</p></div>
      <div className={shared.headerActions}>
        <Button size="sm" variant="outline" icon={<IconPlusOutlineRegular size={14} />} disabled={mutationsBlocked}
          onClick={() => { setCustom({ name: '' }) }}>{t('customConnector')}</Button>
        <Button size="sm" variant="ghost" className={clsx(shared.refresh)} icon={<IconRefreshOutlineRegular size={16} />}
          disabled={busy || initialLoading} aria-label={t('refresh')} title={t('refresh')}
          onClick={() => { void perform({ action: 'refresh' }) }} />
      </div>
    </header>
    <Input ref={search} className={clsx(shared.search, css.search)} icon={<IconSearchOutlineRegular size={15} />}
      aria-label={t('searchConnectors')} placeholder={t('searchConnectors')}
      value={view.search} onChange={(event) => { actions.setSearch(event.currentTarget.value); setPlanned(null) }} />
    <div className={clsx(shared.overview, css.toolbar)}>
      <div className={shared.viewTabs} role="group" aria-label={t('connectorFilter')}>
        <Pill active={!connectedOnly} aria-pressed={!connectedOnly} onClick={() => { setConnectedOnly(false); closeDetail(false) }}>{t('allConnectors')}</Pill>
        <Pill active={connectedOnly} aria-pressed={connectedOnly} onClick={() => { setConnectedOnly(true); closeDetail(false) }}>
          {t('connectedConnectors')}
          {state.snapshot && !problem ? <span className={css.readyCount}>{connected}</span> : null}
        </Pill>
      </div>
      <Button size="sm" icon={<IconChevronLeftOutlineMedium size={14} />} onClick={returnToTask}>{t('returnToTask')}</Button>
    </div>
    {problem !== undefined ? <div className={shared.queryError} role="alert"><span>{problemText(problem, t)}</span>
      <Button size="sm" disabled={busy} onClick={() => {
        if (state.error !== null) void reload(); else void perform({ action: 'refresh' })
      }}>{t('retry')}</Button></div> : null}
    {initialLoading ? <div className={shared.loading} role="status" aria-label={t('connectorDirectory')}>
      <IconLoadingOutlineRegular size={24} className={shared.spinner} /></div>
      : <div className={clsx(shared.content, hasDetail && shared.hasDetail)}>
        <div className={shared.listSection}><ConnectorDirectory items={items} search={view.search} connectedOnly={connectedOnly} t={t}
          selected={selected?.id ?? planned?.id}
          onSelect={(item) => { rememberOpener(); setPlanned(null); actions.select(item.id) }}
          onPrepare={(identity) => { rememberOpener(); actions.select(null); setPlanned(identity) }} /></div>
        {selected !== undefined ? <ContentDetail key={selected.id} item={selected} busy={mutationsBlocked}
          task={view.tasks[selected.id] ?? ''} setTask={(text) => { actions.setTask(selected.id, text) }}
          configuring={state.pending?.action === 'configure' && state.pending.id === selected.id} hasSession={hasSession}
          transportHint={createdHint?.id === selected.id ? createdHint.transport : undefined}
          perform={perform} addToDraft={addToDraft} onClose={() => { closeDetail() }} t={t} /> : planned !== null ? <aside key={planned.id} className={shared.detail} aria-label={t('details')}>
          <Button size="sm" icon={<IconChevronLeftOutlineMedium size={14} />} onClick={() => { closeDetail() }}>{t('backToList')}</Button>
          <div className={css.identity}>
            <ConnectorMark identity={planned} />
            <div>
              <h2 ref={plannedHeading} tabIndex={-1}>{t(`connector.${planned.id}.name`)}</h2>
              <Tag>{t(CONNECTOR_SOURCE_LABELS[planned.kind])}</Tag>
            </div>
          </div>
          <p className={css.detailText}>{t(`connector.${planned.id}.description`)}</p>
          <p className={css.detailText}>{t(planned.kind === 'official-framework' ? 'frameworkPreparation'
            : planned.kind === 'collection' ? 'collectionPreparation' : planned.kind === 'planned' ? 'plannedPreparation' : 'adapterPreparation')}</p>
          {planned.requirements?.length ? <section className={shared.detailSection}>
            <h3>{t('requirementsTitle')}</h3><ul>{planned.requirements.map(key => <li key={key}>{t(key)}</li>)}</ul>
          </section> : null}
          <a className={shared.source} href={planned.source} target="_blank" rel="noopener noreferrer">{t(planned.kind === 'planned' ? 'brandSource' : 'upstreamSource')}</a>
          <details className={shared.detailSection}>
            <summary className={shared.detailSummary}>{t('referenceMetadata')}</summary>
            <p>{t('authorsLabel', { names: planned.author ?? t('defaultIntegrationAuthor') })}</p>
            <p className={css.detailText}>{t('brandLabel', { name: planned.brand })}</p>
            <dl className={shared.facts}>
              <div><dt>{t('artworkKind')}</dt><dd>{t(`artwork.${planned.artworkKind}`)}</dd></div>
              {planned.sourceOwner !== undefined ? <div><dt>{t('sourcePublisher')}</dt><dd>{planned.sourceOwner}</dd></div> : null}
              {planned.sourceRef !== undefined ? <div><dt>{t('sourceVersion')}</dt><dd>{planned.sourceRef}</dd></div> : null}
              <div><dt>{t('sourceReviewed')}</dt><dd>{planned.reviewedOn}</dd></div>
              {planned.upstreamStatus !== undefined ? <div><dt>{t('publisherSupport')}</dt><dd>{t(planned.upstreamStatus)}</dd></div> : null}
              <div><dt>{t('pairValidation')}</dt><dd>{t('pairUnverified')}</dd></div>
              {planned.licenseKey !== undefined ? <div><dt>{t('sourceLicence')}</dt><dd>{t(planned.licenseKey)}</dd></div> : null}
            </dl>
          </details>
          <label className={shared.field}><span>{t('editableExample')}</span>
            <textarea key={planned.id} className={shared.textarea} rows={4}
              defaultValue={planned.examples?.map(key => t(key)).join('\n')
                ?? t('connectorExample', { name: t(`connector.${planned.id}.name`) })} />
          </label>
          <p className={css.detailText}>{t('plannedExampleOnly')}</p>
          {planned.related?.length ? <section className={shared.detailSection}>
            <h3>{t('relatedSkills')}</h3>
            {planned.related.map(link => <a key={link.url} className={shared.source} href={link.url} target="_blank" rel="noopener noreferrer">{link.name}</a>)}
          </section> : null}
          <Button size="sm" disabled={mutationsBlocked} icon={<IconApiOutlineRegular size={14} />}
            onClick={() => { setCustom({ name: planned.kind === 'collection' ? '' : t(`connector.${planned.id}.name`),
              ...planned.kind === 'official-framework' ? { transport: 'streamable-http' } : {} }) }}>
            {t(planned.kind === 'official-framework' ? 'configureDeployedEndpoint'
              : planned.kind === 'collection' ? 'configureSelectedAdapter' : 'customConnector')}</Button>
        </aside> : null}
      </div>}
    {custom !== null ? <CustomConnectorForm key={id} name={custom.name} busy={busy}
      submissionProblem={problem === undefined ? undefined : problemText(problem, t)} perform={perform} t={t}
      onClose={() => { setCustom(null) }} onCreated={(created) => {
        if (custom.transport !== undefined) setCreatedHint({ id: created, transport: custom.transport })
        setCustom(null); setPlanned(null); actions.select(created)
      }} /> : null}
  </div>
}

/** Native sidebar marker for the connector panel.
 * @returns The existing connector icon.
 */
export function ConnectorIcon(): ReactNode { return <IconLinkOutlineRegular size={18} /> }
