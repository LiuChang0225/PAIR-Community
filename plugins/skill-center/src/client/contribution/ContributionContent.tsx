/** Contribution content inside the existing native detail container; no shell or execution UI. @module */
import { useEffect, useId, useRef, type ReactNode, type RefObject } from 'react'
import { Button, Checkbox, Input, Tag } from '@deepseek-ai/dsh-client-ui-primitives'
import { resolveIntegrationAuthor } from '../../attribution.ts'
import type { ContentItemView } from '../../types.ts'
import type { Translate } from '../presentation.ts'
import { contributionSteps, contributionTextLimit, type ContributionActions, type ContributionState, type ContributionField } from './state.ts'
import css from './ContributionContent.module.css'

const steps = [0, 1, 2, 3] as const
const people = ['brandOwner', 'authors', 'integrators', 'maintainers'] as const
const kinds = ['skill', 'mcp', 'plugin', 'web', 'script', 'agent'] as const

/** Render the contributor-owned controls in a native capability detail or its empty placeholder.
 * @param props - Stable draft owner, actual selected item and the existing locale seat.
 * @returns Local draft forms and clearly marked previews, without task or installation actions.
 */
export function ContributionContent({ actions, state, item, t, returnFocus }: {
  actions: ContributionActions
  state: ContributionState
  item?: ContentItemView | undefined
  t: Translate
  returnFocus?: RefObject<HTMLButtonElement | null> | undefined
}): ReactNode {
  const heading = useRef<HTMLHeadingElement>(null)
  const entry = useRef<HTMLButtonElement>(null)
  const replacementMessage = useRef<HTMLParagraphElement>(null)
  const previous = useRef({ view: state.view, step: state.step, replacement: state.replacement !== null })
  useEffect(() => {
    const changed = previous.current.view !== state.view || previous.current.step !== state.step
      || previous.current.replacement !== (state.replacement !== null)
    previous.current = { view: state.view, step: state.step, replacement: state.replacement !== null }
    if (!changed) return
    if (state.replacement !== null) replacementMessage.current?.focus()
    else if (state.view === 'closed') (returnFocus?.current ?? entry.current)?.focus()
    else heading.current?.focus()
  }, [state.view, state.step, state.replacement, returnFocus])
  const id = useId()
  const draft = state.draft
  const active = state.view !== 'closed' && draft !== null
  const back = <Button size="sm" onClick={actions.resume}>{t('contribution.edit')}</Button>
  const fieldLabel = (field: ContributionField) => t(`contribution.field.${field}`)
  const readFields: readonly ContributionField[] = ['summary', 'scope', 'inputs', 'outputs', 'dependencies', 'brandOwner', 'authors', 'integrators', 'maintainers', 'upstream', 'license']
  return <section className={css.content} aria-label={t('contribution.title')}>
    <div className={css.heading}><h3 ref={state.view === 'form' ? heading : undefined} tabIndex={-1} data-dsh-automatic-focus>{t(state.view === 'form' ? `contribution.step${state.step}` : 'contribution.title')}</h3>{active ? <Button size="sm" onClick={actions.close}>{t('contribution.back')}</Button> : null}</div>
    <p className={css.hint}>{t('contribution.localOnly')}</p>
    {state.storage !== 'saved' ? <div className={css.notice} role="alert"><p>{t(`contribution.${state.storage === 'failed' ? 'failed' : 'unreadable'}`)}</p>
      {draft !== null ? <Button size="sm" onClick={actions.retrySave}>{t('contribution.retry')}</Button> : null}</div> : null}
    {state.replacement !== null ? <div className={css.notice} role="status"><p ref={replacementMessage} tabIndex={-1} data-dsh-automatic-focus>{t('contribution.replaceQuestion')}</p><div className={css.actions}>
      {draft !== null ? <Button size="sm" onClick={actions.resume}>{t('contribution.resume')}</Button> : null}
      <Button variant="outline" size="sm" onClick={actions.replace}>{t('contribution.replace')}</Button><Button size="sm" onClick={actions.cancelReplacement}>{t('contribution.cancelReplace')}</Button>
    </div></div> : null}
    {!active ? <><p className={css.hint}>{t('contribution.intro')}</p><dl className={css.facts}>{people.map(field => <div key={field}><dt>{fieldLabel(field)}</dt><dd>{field === 'integrators' ? resolveIntegrationAuthor(item?.integrationAuthor) : t(field === 'brandOwner' ? 'contribution.unspecified' : 'contribution.claimPending')}</dd></div>)}</dl>
      {state.replacement === null ? <div className={css.actions}>{item ? <Button ref={entry} variant="outline" size="sm" onClick={() => { actions.begin(item) }}>{t('contribution.update')}</Button> : null}
        <Button ref={item === undefined ? entry : undefined} size="sm" onClick={() => { actions.begin() }}>{t('contribution.new')}</Button>{draft !== null ? <Button size="sm" onClick={actions.resume}>{t('contribution.resume')}</Button> : null}</div> : null}</>
      : <>
        <Tag tone="neutral">{t('contribution.unpublished')}</Tag>
        {draft.origin ? <p className={css.hint}>{t('contribution.origin', { name: draft.origin.name, version: draft.origin.version })}<br />{t('contribution.legacyOwner', { owner: draft.origin.owner })}</p> : null}
        {state.view === 'form' ? <>
          <ol className={css.steps}>{steps.map(step => <li key={step}><button type="button" aria-current={step === state.step ? 'step' : undefined} onClick={() => { actions.visit(step) }}>{t(`contribution.step${step}`)}</button></li>)}</ol>
          {state.issues.length || state.selfCheckMissing ? <div className={css.notice} role="alert">{state.issues.length ? <p>{t('contribution.required', { fields: state.issues.map(fieldLabel).join(' · ') })}</p> : null}{state.selfCheckMissing ? <p>{t('contribution.checkMissing')}</p> : null}</div> : null}
          {state.step < 3 ? contributionSteps[state.step].map(field => <div className={css.field} key={field}>
            <label htmlFor={`${id}-${field}`}>{fieldLabel(field)}</label>
            {field === 'kind' ? <select id={`${id}-${field}`} value={draft.kind} onChange={(event) => { actions.edit(field, event.currentTarget.value) }}>{kinds.map(kind => <option key={kind} value={kind}>{t(`contribution.kind.${kind}`)}</option>)}</select>
              : ['summary', 'scope', 'inputs', 'outputs', 'dependencies'].includes(field) ? <textarea id={`${id}-${field}`} maxLength={contributionTextLimit} rows={3} value={draft[field]} onChange={(event) => { actions.edit(field, event.currentTarget.value) }} />
                : <Input id={`${id}-${field}`} maxLength={contributionTextLimit} value={draft[field]} onChange={(event) => { actions.edit(field, event.currentTarget.value) }} />}
          </div>) : <>
            <div className={css.checks}>{([0, 1, 2] as const).map(index => <Checkbox key={index} label={t(`contribution.check${index}`)} checked={state.checks[index]} onChange={(checked) => { actions.check(index, checked) }} />)}</div>
            <p className={css.hint}>{t('contribution.checkHint')}</p><Button variant="outline" size="sm" onClick={actions.preview}>{t('contribution.preview')}</Button>
          </>}
          {state.step === 1 ? <p className={css.hint}>{t('contribution.materialHint')}</p> : state.step === 2 ? <p className={css.hint}>{t('contribution.identityHint')}</p> : null}
          <footer className={css.footer}><span className={css.hint}>{state.storage === 'saved' ? t('contribution.saved') : null}</span><div className={css.actions}>
            {state.step > 0 ? <Button size="sm" onClick={() => { actions.visit((state.step - 1) as 0 | 1 | 2) }}>{t('contribution.previous')}</Button> : null}
            {state.step < 3 ? <Button variant="primary" size="sm" onClick={actions.next}>{t('contribution.next')}</Button> : <Button variant="primary" size="sm" onClick={actions.previewSubmission}>{t('contribution.previewSubmission')}</Button>}
          </div></footer>
        </> : state.view === 'details' ? <>
          <h4 ref={heading} tabIndex={-1} data-dsh-automatic-focus>{draft.name || t('contribution.field.name')}</h4><Tag tone="outline">{t('contribution.noApproval')}</Tag>
          <dl className={css.facts}>{readFields.map(field => <div key={field}><dt>{fieldLabel(field)}</dt><dd>{field === 'integrators' ? resolveIntegrationAuthor(draft.integrators) : draft[field].trim() || t(people.some(person => person === field) && field !== 'brandOwner' ? 'contribution.claimPending' : 'contribution.unspecified')}</dd></div>)}
            <div><dt>{t('contribution.field.version')}</dt><dd>{draft.version || t('contribution.unspecified')}</dd></div><div><dt>{t('contribution.localStatus')}</dt><dd>{item !== undefined && item.id === draft.origin?.id ? t(`readiness.${item.readiness}`) : t('contribution.awaitLocal')}</dd></div>
          </dl>{back}
        </> : state.view === 'submission-preview' ? <>
          <h4 ref={heading} tabIndex={-1} data-dsh-automatic-focus>{t('contribution.submissionPreview')}</h4><p>{t('contribution.submissionHint')}</p><p>{draft.name} · {draft.version}</p><div className={css.actions}>{back}<Button size="sm" onClick={actions.preview}>{t('contribution.preview')}</Button><Button size="sm" onClick={actions.previewReturn}>{t('contribution.previewReturn')}</Button></div>
        </> : <><h4 ref={heading} tabIndex={-1} data-dsh-automatic-focus>{t('contribution.returned')}</h4><p>{t('contribution.returnedHint')}</p><Button variant="primary" size="sm" onClick={actions.revise}>{t('contribution.revise')}</Button></>}
      </>}
  </section>
}
