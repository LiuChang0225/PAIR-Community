/** Metadata admission for a local connector; configuration remains in the native ConnectorForm. @module */
import { randomUUID } from '@deepseek-ai/dsh-util-crypto'
import clsx from 'clsx'
import { useId, useState, type ReactNode } from 'react'
import { Button, Input, Modal } from '@deepseek-ai/dsh-client-ui-primitives'
import type { ContentItemId, SkillCenterAction } from '../types.ts'
import type { Translate } from './presentation.ts'
import shared from './SkillCenterPage.module.css'
import css from './ConnectorDirectory.module.css'

/** Add an explicit local installation before configuring its existing MCP service.
 * @param props - Reviewed metadata seed, Host action callback, and native navigation callbacks.
 * @returns A native modal; cancel before submission creates no installation.
 */
export function CustomConnectorForm({ name: initialName = '', busy, submissionProblem, perform, onCreated, onClose, t }: {
  name?: string
  busy: boolean
  /** Localized read failure blocks submission without preventing cancellation or editing. */
  submissionProblem?: string | undefined
  perform: (action: SkillCenterAction) => Promise<boolean>
  onCreated: (id: ContentItemId) => void
  onClose: () => void
  t: Translate
}): ReactNode {
  const formId = useId()
  const [id] = useState(() => `local-connector-${randomUUID()}` as ContentItemId)
  const [name, setName] = useState(initialName)
  const [description, setDescription] = useState('')
  const [author, setAuthor] = useState(t('defaultIntegrationAuthor'))
  const [owner, setOwner] = useState('')
  const submit = async (): Promise<void> => {
    if (busy || submissionProblem !== undefined || [name, description, author, owner].some(value => value.trim() === '')) return
    const accepted = await perform({ action: 'create-connector', id, name: name.trim(), description: description.trim(),
      author: author.trim(), owner: owner.trim() })
    if (accepted) onCreated(id)
  }
  return <Modal open title={t('customConnector')} description={t('customIntro')} closeLabel={t('close')}
    className={clsx(css.modal)} contentClassName={clsx(css.modalContent)} onClose={() => { if (!busy) onClose() }}
    footer={<div className={css.footer}>
      <Button size="sm" disabled={busy} onClick={onClose}>{t('cancel')}</Button>
      <Button type="submit" form={formId} variant="primary" size="sm"
        disabled={busy || submissionProblem !== undefined}>{t('createConnector')}</Button>
    </div>}>
    <form id={formId} className={shared.form} onSubmit={(event) => { event.preventDefault(); void submit() }} aria-busy={busy}>
      {submissionProblem !== undefined ? <p className={shared.queryError} role="alert">{submissionProblem}</p> : null}
      <label className={shared.field}><span>{t('connectorName')}</span><Input data-modal-autofocus required maxLength={4096}
        value={name} disabled={busy} onChange={(event) => { setName(event.currentTarget.value) }} /></label>
      <label className={shared.field}><span>{t('connectorDescription')}</span><Input required maxLength={4096}
        value={description} disabled={busy} onChange={(event) => { setDescription(event.currentTarget.value) }} /></label>
      <label className={shared.field}><span>{t('internalAuthors')}</span><Input required maxLength={4096}
        value={author} disabled={busy} onChange={(event) => { setAuthor(event.currentTarget.value) }} /></label>
      <label className={shared.field}><span>{t('owner')}</span><Input required maxLength={4096}
        value={owner} disabled={busy} onChange={(event) => { setOwner(event.currentTarget.value) }} /></label>
    </form>
  </Modal>
}
