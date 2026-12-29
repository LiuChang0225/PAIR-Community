/** Explicit action review over retained recording sentences. @module */
import { useEffect, useRef, useState, type ReactNode } from 'react'
import { Button, Input, Modal } from '@deepseek-ai/dsh-client-ui-primitives'
import { randomUUID } from '@deepseek-ai/dsh-util-crypto'
import type { MeetingAction, MeetingActionRequest, MeetingView } from '../types.ts'
import { MeetingHandoffError, meetingActionId, parseMeetingActionRequest } from '../handoff.ts'
import type { MeetingViewProps } from './types.ts'
import type { MeetingLocaleKey } from './locales.ts'
import { recordingTime } from './export.ts'
import css from './actions.module.css'

/** Existing record, localized copy and revision-guarded persistence command. */
export interface ActionReviewProps {
  record: MeetingView
  busy: boolean
  t: MeetingViewProps['t']
  save: (request: MeetingActionRequest) => Promise<void>
  seek: (timeMs: number) => void
}

interface Draft {
  id: MeetingActionRequest['id']
  expectedVersion: number
  source: MeetingView
  description: string
  kind: MeetingActionRequest['kind']
  assignee: string
  due: string
  uncertainty: string
  sentences: number[]
}

function failureKey(error: unknown): MeetingLocaleKey {
  if (!(error instanceof MeetingHandoffError)) return 'actionUnknownOutcome'
  const keys: Record<typeof error.failure.code, MeetingLocaleKey> = {
    invalid: 'actionInputHint', conflict: 'actionChanged', unavailable: 'actionEvidenceMissing',
    storage: 'actionStorage', limit: 'error.limit',
  }
  return keys[error.failure.code]
}

/** Render explicit action confirmation from real retained sentences.
 * @param props - retained source and public persistence command.
 * @returns the action list and native review form.
 */
export function MeetingActionReview({ record, busy, t, save, seek }: ActionReviewProps): ReactNode {
  const [draft, setDraft] = useState<Draft | null>(null)
  const [pending, setPending] = useState(false)
  const [error, setError] = useState<MeetingLocaleKey | null>(null)
  const status = useRef<HTMLDivElement>(null)
  const minutesVersion = record.handoff?.minutesVersion ?? 0
  const sourceChanged = draft !== null && (draft.source.transcriptRevision !== record.transcriptRevision
    || (draft.source.handoff?.minutesVersion ?? 0) !== minutesVersion)
  useEffect(() => {
    if (error || sourceChanged) status.current?.scrollIntoView?.({ block: 'nearest' })
  }, [error, sourceChanged])
  // An audio-only record has no sentence that could support a new action.
  // Preserve existing decisions and an open review across later revisions.
  const hasEvidence = record.sentences.some(sentence => sentence.final && sentence.text.trim())
  if (!draft && !hasEvidence && !record.handoff?.actions.length) return null
  const editable = record.phase !== 'recording' && record.phase !== 'paused' && record.transcription !== 'running'
  const begin = (action?: MeetingAction): void => {
    setError(null)
    setDraft({ id: action?.id ?? meetingActionId.parse(randomUUID()), expectedVersion: action?.version ?? 0,
      source: record, description: action?.description ?? '', kind: action?.kind ?? 'uncertain',
      assignee: action?.assignee ?? '', due: action?.due ?? '', uncertainty: action?.uncertainty ?? '',
      sentences: action?.evidence.filter(ref => record.sentences.some(sentence => sentence.final && sentence.id === ref.sentenceId
        && sentence.startMs === ref.startMs && sentence.endMs === ref.endMs && sentence.text === ref.text))
        .map(ref => ref.sentenceId) ?? [],
    })
  }
  const submit = async (): Promise<void> => {
    if (!draft) return
    let request: MeetingActionRequest
    try {
      request = parseMeetingActionRequest({ id: draft.id, expectedVersion: draft.expectedVersion,
        source: { meetingRevision: draft.source.revision, transcriptRevision: draft.source.transcriptRevision,
          minutesVersion: draft.source.handoff?.minutesVersion ?? 0 },
        description: draft.description.trim(), kind: draft.kind, assignee: draft.assignee.trim() || null,
        due: draft.due.trim() || null, uncertainty: draft.kind === 'uncertain' ? draft.uncertainty.trim() : null,
        evidence: draft.source.sentences.filter(sentence => sentence.final && draft.sentences.includes(sentence.id))
          .map(sentence => ({ sentenceId: sentence.id, startMs: sentence.startMs, endMs: sentence.endMs, text: sentence.text })),
      })
    } catch (cause) { setError(failureKey(cause)); return }
    setPending(true); setError(null)
    try { await save(request); setDraft(null) }
    catch (cause) { setError(failureKey(cause)) }
    finally { setPending(false) }
  }
  return <section className={css.section} aria-label={t('actions')}>
    <div className={css.heading}><h3>{t('actions')}</h3>
      <Button size="sm" disabled={busy || !editable || !hasEvidence}
        onClick={() => { begin() }}>{t('confirmAction')}</Button>
    </div>
    <p className={css.hint}>{t('actionHint')}</p>
    {record.handoff?.actions.map(action => <article key={action.id} className={css.action}
      data-meeting-action={action.id} data-meeting-action-version={action.version}>
      <div className={css.heading}><strong>{action.description}</strong>
        <Button size="sm" disabled={busy || !editable} onClick={() => { begin(action) }}>{t('reviewAction')}</Button>
      </div>
      <dl className={css.assignment}>
        <div><dt>{t('actionKind')}</dt><dd>{t(action.kind)}</dd></div>
        <div><dt>{t('assignee')}</dt><dd>{action.assignee ?? t('unknown')}</dd></div>
        <div><dt>{t('due')}</dt><dd>{action.due ?? t('unknown')}</dd></div>
      </dl>
      {action.uncertainty && <p>{action.uncertainty}</p>}
      <p className={css.hint}>{t(action.transfer === 'pending' ? 'actionPending' : 'actionAcknowledged')}</p>
      {(action.source.transcriptRevision !== record.transcriptRevision || action.source.minutesVersion !== minutesVersion)
        && <p className={css.hint}>{t('actionStale')}</p>}
      <details><summary>{t('actionOriginal')}</summary>
        {action.evidence.map(ref => <p key={ref.sentenceId} className={css.quote}>
          <button type="button" onClick={() => { seek(ref.startMs) }}>{recordingTime(ref.startMs)}–{recordingTime(ref.endMs)}</button>
          <span>{ref.text}</span>
        </p>)}
      </details>
    </article>)}
    <Modal className={css.dialog ?? ''} contentClassName={css.dialogContent ?? ''} open={draft !== null} onClose={() => { if (!pending) setDraft(null) }}
      title={t('confirmAction')} closeLabel={t('cancel')}
      description={t('actionHint')} footer={<>
        <Button disabled={pending} onClick={() => { setDraft(null) }}>{t('cancel')}</Button>
        <Button variant="primary" disabled={busy || pending || sourceChanged} onClick={() => { void submit() }}>{t('saveAction')}</Button>
      </>}>
      {draft && <div className={css.form}>
        <fieldset disabled={pending}><legend>{t('actionEvidence')}</legend>
          <div className={css.sentences}>{draft.source.sentences.filter(sentence => sentence.final && sentence.text)
            .map(sentence => <label key={sentence.id}>
              <input type="checkbox" checked={draft.sentences.includes(sentence.id)} onChange={(event) => {
                const checked = event.target.checked
                setDraft({ ...draft,
                  sentences: checked ? [...draft.sentences, sentence.id] : draft.sentences.filter(id => id !== sentence.id) })
              }} /><span>{recordingTime(sentence.startMs)}–{recordingTime(sentence.endMs)} · {sentence.text}</span>
            </label>)}</div>
        </fieldset>
        <label>{t('actionText')}<textarea data-modal-autofocus rows={2} disabled={pending} value={draft.description}
          onChange={(event) => { setDraft({ ...draft, description: event.target.value }) }} /></label>
        <label>{t('actionKind')}<select disabled={pending} value={draft.kind} onChange={(event) => {
          const value = event.target.value
          if (value === 'assignment' || value === 'commitment' || value === 'uncertain') setDraft({ ...draft, kind: value })
        }}>{(['assignment', 'commitment', 'uncertain'] as const).map(kind => <option key={kind} value={kind}>{t(kind)}</option>)}</select></label>
        <div className={css.fields}>
          <label>{t('assignee')}<Input disabled={pending} value={draft.assignee} placeholder={t('actionUnknown')}
            onChange={(event) => { setDraft({ ...draft, assignee: event.target.value }) }} /></label>
          <label>{t('due')}<Input disabled={pending} value={draft.due} placeholder={t('actionUnknown')}
            onChange={(event) => { setDraft({ ...draft, due: event.target.value }) }} /></label>
        </div>
        {draft.kind === 'uncertain' && <label>{t('actionUncertainty')}<Input disabled={pending} value={draft.uncertainty}
          onChange={(event) => { setDraft({ ...draft, uncertainty: event.target.value }) }} /></label>}
        <div ref={status} aria-live="polite" role={error || sourceChanged ? 'alert' : 'status'}>
          {sourceChanged ? <>{t('actionChanged')} <Button size="sm" disabled={pending} onClick={() => {
            begin(record.handoff?.actions.find(action => action.id === draft.id))
          }}>{t('reviewLatestAction')}</Button></> : error ? t(error) : pending ? t('actionSaving') : null}
        </div>
      </div>}
    </Modal>
  </section>
}
