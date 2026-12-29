/** Local Skill import and creation dialogs backed by the Host's validated add action. @module */
import { useEffect, useId, useRef, useState, type ChangeEvent, type ReactNode } from 'react'
import clsx from 'clsx'
import { randomUUID } from '@deepseek-ai/dsh-util-crypto'
import { Button, Input, Modal, SegmentedControl } from '@deepseek-ai/dsh-client-ui-primitives'
import type { ContentItemId, SkillCenterAction } from '../types.ts'
import type { Translate } from './presentation.ts'
import shared from './SkillCenterPage.module.css'
import css from './AddSkillDialog.module.css'

type DesktopDirectoryPicker = { pick: () => Promise<string | null> }

function desktopPicker(): DesktopDirectoryPicker | undefined {
  return (globalThis as typeof globalThis & { __DSH_DIRECTORY_PICKER__?: DesktopDirectoryPicker }).__DSH_DIRECTORY_PICKER__
}

function localId(): ContentItemId {
  return `local-skill-${randomUUID()}` as ContentItemId
}

/** Import a complete local directory or one SKILL.md into private managed resources.
 * @param props.busy - Host operation in progress.
 * @param props.submissionProblem - Localized backing-page failure that blocks submission without preventing editing or cancellation.
 * @param props.perform - Existing controller action owner.
 * @param props.onAdded - Called only after the Host confirms the committed local installation.
 * @param props.onClose - Closes the dialog without discarding the Host installation state.
 * @param props.t - Locale seat.
 * @returns A native modal; cancel writes nothing.
 */
export function ImportSkillDialog({ busy, submissionProblem, perform, onAdded, onClose, t }: {
  busy: boolean
  submissionProblem?: string | undefined
  perform: (action: SkillCenterAction) => Promise<boolean>
  onAdded: (id: ContentItemId) => void
  onClose: () => void
  t: Translate
}): ReactNode {
  const formId = useId()
  const [id] = useState(localId)
  const [source, setSource] = useState<'directory' | 'file'>('directory')
  const [directory, setDirectory] = useState('')
  const [content, setContent] = useState('')
  const [author, setAuthor] = useState(t('defaultIntegrationAuthor'))
  const [pickerProblem, setPickerProblem] = useState(false)
  const [fileProblem, setFileProblem] = useState(false)
  const [reading, setReading] = useState(false)
  const readSeq = useRef(0)
  useEffect(() => () => { readSeq.current++ }, [])
  const picker = desktopPicker()
  const choose = async (): Promise<void> => {
    if (picker === undefined) return
    setPickerProblem(false)
    try {
      const picked = await picker.pick()
      if (picked !== null) setDirectory(picked)
    } catch {
      setPickerProblem(true)
    }
  }
  const readFile = (event: ChangeEvent<HTMLInputElement>): void => {
    const file = event.currentTarget.files?.[0]
    const seq = ++readSeq.current
    if (file === undefined) {
      setReading(false)
      return
    }
    setReading(true)
    setFileProblem(false)
    void file.text().then((text) => {
      if (seq !== readSeq.current) return
      setContent(text)
      setReading(false)
    }, () => {
      if (seq !== readSeq.current) return
      setReading(false)
      setFileProblem(true)
    })
  }
  const valid = author.trim() !== '' && (source === 'directory' ? directory.trim() !== '' : content.trim() !== '' && !fileProblem)
  const submit = async (): Promise<void> => {
    if (busy || submissionProblem !== undefined || reading || !valid) return
    const accepted = await perform({ action: 'add-skill', id, author: author.trim(),
      source: source === 'directory' ? { kind: 'directory', directory: directory.trim() }
        : { kind: 'file', content } })
    if (!accepted) return
    onAdded(id)
    onClose()
  }
  return <Modal open title={t('importSkillTitle')} description={t('importSkillIntro')} closeLabel={t('close')}
    className={clsx(css.dialog)} onClose={() => { if (!busy) onClose() }}
    footer={<div className={css.footer}>
      <Button size="sm" disabled={busy} onClick={onClose}>{t('cancel')}</Button>
      <Button type="submit" form={formId} variant="primary" size="sm"
        disabled={busy || submissionProblem !== undefined || reading || !valid}>{t('addSkillSubmit')}</Button>
    </div>}>
    <form id={formId} className={clsx(shared.form, css.formScroll)} aria-busy={busy}
      onSubmit={(event) => { event.preventDefault(); void submit() }}>
      {submissionProblem !== undefined ? <p className={shared.queryError} role="alert">{submissionProblem}</p> : null}
      <div className={shared.field}>
        <span>{t('importSource')}</span>
        <SegmentedControl id={`${formId}-source`} label={t('importSource')} value={source}
          options={[{ value: 'directory', label: t('importDirectory') }, { value: 'file', label: t('importFile') }]}
          onChange={(next) => { setSource(next); if (next !== 'file') { readSeq.current++; setReading(false) } }} />
      </div>
      <label className={shared.field}><span>{t('addSkillAuthor')}</span><Input data-modal-autofocus required maxLength={4096}
        value={author} disabled={busy} onChange={(event) => { setAuthor(event.currentTarget.value) }} /></label>
      {source === 'directory' ? <>
        <label className={shared.field}><span>{t('skillDirectory')}</span>
          <span className={css.pickerRow}>
            <Input required maxLength={4096} value={directory} disabled={busy}
              onChange={(event) => { setDirectory(event.currentTarget.value); setPickerProblem(false) }} />
            {picker === undefined ? null : <Button size="sm" disabled={busy} onClick={() => { void choose() }}>{t('chooseSkillDirectory')}</Button>}
          </span>
        </label>
        <p className={shared.hint}>{t('skillDirectoryHint')}</p>
        {pickerProblem ? <p className={shared.queryError} role="alert">{t('directoryPickerFailed')}</p> : null}
      </> : <>
        <label className={shared.field}><span>{t('skillFile')}</span>
          <input className={css.file} type="file" accept=".md,text/markdown" aria-label={t('skillFile')}
            disabled={busy} onChange={readFile} />
        </label>
        <label className={shared.field}><span>{t('skillFileContent')}</span>
          <textarea className={shared.textarea} rows={8} value={content} disabled={busy} aria-label={t('skillFileContent')}
            onChange={(event) => {
              readSeq.current++
              setReading(false)
              setContent(event.currentTarget.value)
              setFileProblem(false)
            }} />
        </label>
        <p className={shared.hint}>{t('skillFileHint')}</p>
        {fileProblem ? <p className={shared.queryError} role="alert">{t('skillFileReadFailed')}</p> : null}
      </>}
      <p className={shared.hint}>{t('addSkillLocalNote')}</p>
    </form>
  </Modal>
}

/** Create a local Skill from a bounded display name, registry name, summary and instructions.
 * @param props.busy - Host operation in progress.
 * @param props.submissionProblem - Localized backing-page failure that blocks submission without preventing editing or cancellation.
 * @param props.perform - Existing controller action owner.
 * @param props.onAdded - Called only after the Host confirms the committed local installation.
 * @param props.onClose - Closes the dialog without discarding the Host installation state.
 * @param props.t - Locale seat.
 * @returns A native modal; cancel writes nothing.
 */
export function CreateSkillDialog({ busy, submissionProblem, perform, onAdded, onClose, t }: {
  busy: boolean
  submissionProblem?: string | undefined
  perform: (action: SkillCenterAction) => Promise<boolean>
  onAdded: (id: ContentItemId) => void
  onClose: () => void
  t: Translate
}): ReactNode {
  const formId = useId()
  const [id] = useState(localId)
  const [name, setName] = useState('')
  const [skillName, setSkillName] = useState('')
  const [description, setDescription] = useState('')
  const [instructions, setInstructions] = useState('')
  const [author, setAuthor] = useState(t('defaultIntegrationAuthor'))
  const validSkillName = /^[a-z0-9]+(?:-[a-z0-9]+)*$/.test(skillName) && skillName.length <= 96
  const valid = name.trim() !== '' && validSkillName && description.trim() !== '' && instructions.trim() !== '' && author.trim() !== ''
  const submit = async (): Promise<void> => {
    if (busy || submissionProblem !== undefined || !valid) return
    const accepted = await perform({ action: 'add-skill', id, author: author.trim(), source: {
      kind: 'create', name: name.trim(), skillName, description: description.trim(), instructions,
    } })
    if (!accepted) return
    onAdded(id)
    onClose()
  }
  return <Modal open title={t('createSkillTitle')} description={t('createSkillIntro')} closeLabel={t('close')}
    className={clsx(css.dialog)} onClose={() => { if (!busy) onClose() }}
    footer={<div className={css.footer}>
      <Button size="sm" disabled={busy} onClick={onClose}>{t('cancel')}</Button>
      <Button type="submit" form={formId} variant="primary" size="sm"
        disabled={busy || submissionProblem !== undefined || !valid}>{t('createSkillSubmit')}</Button>
    </div>}>
    <form id={formId} className={clsx(shared.form, css.formScroll)} aria-busy={busy}
      onSubmit={(event) => { event.preventDefault(); void submit() }}>
      {submissionProblem !== undefined ? <p className={shared.queryError} role="alert">{submissionProblem}</p> : null}
      <label className={shared.field}><span>{t('createSkillName')}</span><Input data-modal-autofocus required maxLength={4096}
        value={name} disabled={busy} onChange={(event) => { setName(event.currentTarget.value) }} /></label>
      <label className={shared.field}><span>{t('createSkillSlug')}</span><Input required maxLength={96}
        value={skillName} disabled={busy} onChange={(event) => { setSkillName(event.currentTarget.value) }} /></label>
      <p className={shared.hint}>{validSkillName || skillName === '' ? t('createSkillSlugHint') : t('createSkillInvalidSlug')}</p>
      <label className={shared.field}><span>{t('createSkillDescription')}</span><Input required maxLength={4096}
        value={description} disabled={busy} onChange={(event) => { setDescription(event.currentTarget.value) }} /></label>
      <label className={shared.field}><span>{t('createSkillInstructions')}</span>
        <textarea className={shared.textarea} rows={8} required value={instructions} disabled={busy}
          aria-label={t('createSkillInstructions')} placeholder={t('createSkillInstructionsPlaceholder')}
          onChange={(event) => { setInstructions(event.currentTarget.value) }} />
      </label>
      <label className={shared.field}><span>{t('addSkillAuthor')}</span><Input required maxLength={4096}
        value={author} disabled={busy} onChange={(event) => { setAuthor(event.currentTarget.value) }} /></label>
      <p className={shared.hint}>{t('addSkillLocalNote')}</p>
    </form>
  </Modal>
}
