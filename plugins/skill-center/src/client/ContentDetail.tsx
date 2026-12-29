/** Installed capability details, connection configuration, and task admission. @module */
import { useEffect, useId, useRef, useState, type ReactNode } from 'react'
import { Button, IconChevronLeftOutlineMedium, IconDownloadOutlineRegular, IconTrashOutlineRegular, Switch, Tag } from '@deepseek-ai/dsh-client-ui-primitives'
import type { ConnectorConfig, ContentItemView, DiscoveryItem, DiscoveryUseCase, SkillCenterAction } from '../types.ts'
import type { DraftResult } from './draft-handoff.ts'
import { resolveIntegrationAuthor } from '../attribution.ts'
import { catalogSummary } from './catalog-copy.ts'
import { ConnectorForm } from './ConnectorForm.tsx'
import { SkillArtwork } from './SkillArtwork.tsx'
import { toolArtworkFor } from './tool-artwork.ts'
import { problemText, readinessTone, taskBrief, type Translate } from './presentation.ts'
import css from './SkillCenterPage.module.css'

// Examples are placeholders only. Draft admission still requires the user's input.
function taskExample(id: string, t: Translate): string {
  switch (id) {
    case 'weekly-report': return t('example.weekly')
    case 'xlsx-processing': return t('example.sheet')
    case 'docx-processing': return t('example.word')
    case 'pptx-processing': return t('example.slides')
    case 'pdf-processing': return t('example.pdf')
    case 'bom-check': return t('example.bom')
    case 'requirements-parsing': return t('example.requirements')
    default: return t('taskPlaceholder')
  }
}

function sourceLabel(value: string): string {
  try {
    const source = new URL(value)
    return source.hostname === 'github.com' ? source.pathname.split('/').slice(1, 3).join('/') : source.hostname
  } catch {
    // A local catalog source remains displayable without URL semantics.
    return value
  }
}

/** Render real installation state and commands for one selected entry.
 * @param props - Item state, localized actions, and guarded Conversation callback.
 * @returns Inline details and forms; secrets stay in the configuration form.
 */
export function ContentDetail({ item, installCurrent = true, discovery, modal = false, busy, configuring,
  hasSession, transportHint, task, setTask, perform, addToDraft, onClose, t, children }: {
  item: ContentItemView
  installCurrent?: boolean | undefined
  discovery?: { item: DiscoveryItem; useCases: DiscoveryUseCase[] } | undefined
  /** Render inside the shared floating dialog; its owner supplies the title and close control. */
  modal?: boolean | undefined
  busy: boolean
  configuring: boolean
  hasSession: boolean
  transportHint?: ConnectorConfig['transport'] | undefined
  task: string
  setTask: (text: string) => void
  perform: (action: SkillCenterAction) => Promise<boolean>
  addToDraft: (text: string) => DraftResult
  onClose: () => void
  t: Translate
  children?: ReactNode
}): ReactNode {
  const [draftError, setDraftError] = useState<Exclude<DraftResult, 'added'> | null>(null)
  const taskId = useId()
  const heading = useRef<HTMLHeadingElement>(null)
  useEffect(() => {
    const title = heading.current
    const detail = title?.closest('aside')
    if (title === null || detail === undefined || detail === null || getComputedStyle(detail).position !== 'static') return
    title.focus()
  }, [item.id])
  const installed = item.installation
  const connectorEditorKey = `${item.id}:${installed?.connector === undefined ? transportHint ?? 'default' : 'saved'}`
  const invocation = installed?.invocation
  const callable = item.type !== 'skill' || invocation?.userInvocable !== false || invocation.modelInvocable
  const supported = item.type === 'skill' || item.type === 'mcp'
  const canUse = installCurrent && item.readiness === 'ready' && (item.type === 'mcp' || installed?.skillName !== undefined)
  const brief = installCurrent ? taskBrief(item, task, t) : null
  const handoff = (text: string): void => {
    const result = addToDraft(text)
    setDraftError(result === 'added' ? null : result)
  }
  const author = resolveIntegrationAuthor(item.integrationAuthor)
  const tool = toolArtworkFor(item.id, installed?.skillName)
  const description = discovery ? item.description : catalogSummary(item, t)
  const sourceName = item.source === undefined ? undefined : sourceLabel(item.source)
  const facts = <dl className={css.facts}>
    <div><dt>{t('version')}</dt><dd>{item.version}</dd></div>
    {installed !== undefined ? <div><dt>{t('installedVersion')}</dt><dd>{installed.version}</dd></div> : null}
    <div><dt>{t('author')}</dt><dd>{author}</dd></div>
    <div><dt>{t('stages')}</dt><dd>{item.domain} · {t(`stage.${item.stage}`)}</dd></div>
    {description === item.description ? null : <div><dt>{t('originalDescription')}</dt><dd>{item.description}</dd></div>}
    <div><dt>{t('owner')}</dt><dd>{item.owner}</dd></div>
    {item.authors?.length ? <div><dt>{t('originalAuthors')}</dt><dd>{item.authors.join(', ')}</dd></div> : null}
    {discovery?.item.upstream.length ? <div><dt>{t('upstream')}</dt><dd>{discovery.item.upstream.map(source =>
      <span key={source.url} className={css.sourceLine}>
        <a className={css.source} href={source.url} target="_blank" rel="noopener noreferrer">{source.url}</a>
        <span className={css.hint}>{t('sourceVersion')} {source.version} · {t('sourceLicence')} {source.license}</span>
      </span>)}</dd></div> : null}
    {item.local ? <div><dt>{t('source')}</dt><dd>{t('localPersonalSource')}</dd></div> : null}
    {!item.local && item.source === undefined && !discovery?.item.upstream.length
      ? <div><dt>{t('source')}</dt><dd>{t('origin.unspecified')}</dd></div> : null}
    {item.source !== undefined ? <div><dt>{t('source')}</dt><dd>
      <a className={css.source} href={item.source} target="_blank" rel="noopener noreferrer">{sourceName ?? item.source}</a></dd></div> : null}
    {discovery !== undefined ? <div><dt>{t('classification')}</dt><dd>{t('referenceTaxonomy')}</dd></div> : null}
    {item.type === 'mcp' ? <>
      <div><dt>{t('installationState')}</dt><dd>{t(installed === undefined ? 'readiness.uninstalled' : 'installed')}</dd></div>
      <div><dt>{t('configurationState')}</dt><dd>{t(installed?.connector === undefined ? 'configurationMissing' : 'configurationSaved')}</dd></div>
      <div><dt>{t('credentialState')}</dt><dd>{t(installed?.connector?.transport !== 'streamable-http' ? 'credentialNotApplicable'
        : installed.connector.credentialConfigured === true ? 'credentialSaved' : 'credentialAbsent')}</dd></div>
      <div><dt>{t('authorizationState')}</dt><dd>{t('authorizationUnverified')}</dd></div>
      <div><dt>{t('executionState')}</dt><dd>{t(`readiness.${item.readiness}`)}</dd></div>
    </> : null}
    <div><dt>{t('requires')}</dt><dd>{item.requires?.length ? item.requires.join(', ') : t('noRequires')}</dd></div>
    <div><dt>{t('resource')}</dt><dd>{item.version === '0.0.0-local' ? t('customResource') : item.install.path}</dd></div>
    {installed !== undefined ? <div><dt>{t('installedAt')}</dt><dd>{installed.installedAt}</dd></div> : null}
  </dl>
  const toolCount = item.type === 'mcp' && item.readiness === 'ready'
    ? <p className={css.hint}>{t('toolCount', { count: String(item.toolCount) })}</p> : null
  const evidenceBody = discovery === undefined ? null : <>
    {discovery.useCases.length === 0 ? <p className={css.hint}>{t('noUseCases')}</p>
      : discovery.useCases.map(useCase => <div key={useCase.id} className={css.useCase}>
        <h4>{useCase.title}</h4>
        <p className={css.hint}>{useCase.summary}</p>
        <p className={css.hint}>{t(`maturity.${useCase.maturity}`)} · {t(`lifecycle.${useCase.lifecycle}`)}</p>
        <dl className={css.facts}>
          <div><dt>{t('inputs')}</dt><dd>{useCase.inputs.join(' · ')}</dd></div>
          <div><dt>{t('outputs')}</dt><dd>{useCase.outputs.join(' · ')}</dd></div>
          <div><dt>{t('scope')}</dt><dd>{useCase.scope.join(' · ')}</dd></div>
        </dl>
        <p className={css.hint}>{useCase.usage}</p>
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
            {check.result === 'passed' ? t('evidencePassed') : t('evidenceFailed')} · {check.scope} · {check.reference}
          </p>)}
        </div>)}
      </div>)}
    <p className={css.hint}>{t('coverageNotImplied')}</p>
  </>
  const install = supported && (!installed || item.updateAvailable || !installCurrent)
    ? <Button variant="primary" size="sm" disabled={busy} icon={<IconDownloadOutlineRegular size={14} />}
      onClick={() => { void perform({ action: 'install', id: item.id }) }}>
      {installed ? t('update', { version: item.version }) : t('install')}
    </Button> : null
  const addTask = supported && callable && installCurrent
    ? <Button variant="primary" size="sm" disabled={busy || !hasSession || brief === null}
      onClick={brief === null ? undefined : () => { handoff(brief) }}>{t('taskAdd')}</Button>
    : null
  const readySkill = modal && item.type === 'skill' && canUse && callable && !item.updateAvailable
  const hint = draftError ? draftError === 'no-session' ? t('noSession') : t(`handoff.${draftError}`)
    : !canUse ? t('taskNotReady') : !hasSession ? t('noSession') : t('draftReview')
  // A disabled handoff never competes with the action needed to enable it.
  const installing = Boolean(install && (!canUse || !addTask))
  const primary = installing ? install : addTask
  const footer = !primary ? null : <footer className={css.taskFooter}>
    <span role={draftError && !installing ? 'alert' : undefined}>
      {installing ? item.type === 'mcp' ? t('connectorStates') : t('installFirst') : hint}
    </span>
    {primary}
  </footer>
  const controls = !supported ? <p className={css.hint}>{t('unsupportedBody')}</p>
      : installed ? <div className={css.detailActions}>
        {!installing ? install : null}
        <label className={css.enabled}><span>{t('enabledLabel')}</span><Switch checked={installed.enabled} disabled={busy}
          label={t('enabledLabel')} onChange={(enabled) => { void perform({ action: 'enable', id: item.id, enabled }) }} /></label>
        <Button size="sm" disabled={busy} icon={<IconTrashOutlineRegular size={14} />}
          onClick={() => { void perform({ action: 'uninstall', id: item.id }) }}>{t('uninstall')}</Button>
      </div> : null
  const taskInput = supported && !callable ? <p className={css.hint}>{t('taskUnavailable')}</p>
    : supported && installCurrent ? <section className={css.detailSection}>
      <div className={css.taskLabel}>
        <label htmlFor={taskId}>{t(readySkill ? 'whatToDo' : 'taskInput')}</label>
        {readySkill && <span className={css.readyLabel} role="status">{t('readiness.ready')}</span>}
        {item.type === 'mcp' ? <Button size="sm" onClick={() => {
          setTask(t('connectorExample', { name: item.name })); setDraftError(null)
        }}>{t('editExample')}</Button> : null}
      </div>
      <textarea id={taskId} className={css.textarea} rows={4} placeholder={taskExample(item.id, t)} value={task}
        onChange={(event) => { setTask(event.currentTarget.value); setDraftError(null) }} />
    </section> : null
  const body = <aside className={modal ? css.detailModalBody : css.detail} aria-label={t('details')}>
    {modal ? null : <Button className={css.back} size="sm" icon={<IconChevronLeftOutlineMedium size={14} />} onClick={onClose}>{t('backToList')}</Button>}
    {readySkill ? null : <div className={css.detailHeading}>
      {modal ? null : <SkillArtwork id={item.id} skillName={installed?.skillName} size={20} />}
      <Tag tone="info">{t(`type.${item.type}`)}</Tag>
      {item.local ? <Tag tone="info">{t('localPersonal')}</Tag> : null}
      {installCurrent ? <Tag tone={readinessTone(item.readiness)}>{t(`readiness.${item.readiness}`)}</Tag>
        : <Tag tone="warning">{t('updateRequired')}</Tag>}
      {item.type === 'skill' && invocation?.modelInvocable === false && invocation.userInvocable ? <Tag>{t('userOnly')}</Tag> : null}
      {item.type === 'skill' && invocation?.userInvocable === false && invocation.modelInvocable ? <Tag>{t('modelOnly')}</Tag> : null}
    </div>}
    {modal ? null : <h2 ref={heading} tabIndex={-1}>{item.name}</h2>}
    <p className={css.description}>{description}</p>
    {tool === undefined ? null : <p className={css.hint}>{t('toolLabel', { name: tool.brand })}</p>}
    {!supported ? <p className={css.hint}>{t(`entry.${item.type}`)}</p> : null}
    {item.local ? <p className={css.hint}>{t('localPersonalBody')}</p> : null}
    {installCurrent ? null : <p className={css.hint} role="status">{t('updateRequiredBody', { installed: installed?.version ?? '', version: item.version })}</p>}
    {item.problem !== undefined ? <p className={css.problem} role="status">{problemText(item.problem, t)}</p> : null}
    {!readySkill && controls}
    {toolCount}
    {readySkill && taskInput}
    <details className={css.detailSection}>
      <summary className={css.detailSummary}>{t(readySkill ? 'skillManagement' : item.type === 'mcp' ? 'connectorMetadata' : 'metadata')}</summary>
      {readySkill && controls}
      {facts}
      {readySkill && children}
      {item.tags?.length ? <div className={css.tags}>{item.tags.map(tag => <Tag key={tag}>{tag}</Tag>)}</div> : null}
      {item.type === 'mcp' && installed ? <p className={css.hint}>{t('connectorStates')}</p> : null}
    </details>
    {evidenceBody !== null ? <details className={css.detailSection}>
      <summary className={css.detailSummary}>{t('useCases')}</summary>
      {evidenceBody}
    </details> : null}
    {item.type === 'mcp' && installed ? <ConnectorForm key={connectorEditorKey} item={item} busy={busy}
      configuring={configuring} transportHint={transportHint} perform={perform} t={t} /> : null}
    {!readySkill && taskInput}
    {!readySkill && children}
    {modal ? null : footer}
  </aside>
  // The modal body can scroll or grow with disclosures. Its main action stays in a separate flex row.
  return modal ? <>{body}{footer}</> : body
}
