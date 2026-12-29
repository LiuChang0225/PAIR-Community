/** Native meeting workbench and navigation-independent recording feedback. @module */
import { useEffect, useId, useMemo, useRef, useState, type ReactNode } from 'react'
import {
  Button, MarkdownText, Modal, Toast, IconMicrophoneOutlineRegular, IconUsersOutlineRegular,
  IconPauseOutlineRegular, IconPlayOutlineRegular, IconStopFillRegular, IconListPenOutlineRegular,
  IconDownloadOutlineRegular, IconWarningOutlineRegular, IconPlusOutlineRegular, IconClockOutlineRegular,
  IconCheckOutlineRegular, IconChevronLeftOutlineRegular, IconSearchOutlineRegular, IconTrashOutlineRegular,
} from '@deepseek-ai/dsh-client-ui-primitives'
import type { MeetingCatalog, MeetingId, MeetingRequest, MeetingView } from '../types.ts'
import type { MeetingLocaleKey } from './locales.ts'
import { codeOf } from './controller.ts'
import { CaptureError, captureMedia, needsCaptureGuidance } from './capture.ts'
import { MicrophonePermissionDialog, microphonePermissionStatus } from './permissions.tsx'
import { recordingTime } from './export.ts'
import { canRemoveRecording, historyStatus, recognitionIssue, transcriptPlaceholder } from './recording-state.ts'
import { recordingPreferences, saveRecordingPreferences } from './preferences.ts'
import type { MeetingViewProps } from './types.ts'
import css from './meeting.module.css'
import './meeting-reading.css'
import { MeetingActionReview } from './ActionReview.tsx'

function errorKey(code: import('./controller.ts').ClientFailure): MeetingLocaleKey { return ('error.' + code) as MeetingLocaleKey }

/** Render the existing microphone glyph in the sidebar's native panel row.
 * @returns the microphone panel icon.
 */
export function MeetingPanelIcon(): ReactNode { return <IconMicrophoneOutlineRegular size={18} /> }

/** Keep recording controls and operation outcomes available outside the selected page.
 * @param props - global source hooks, commands and locale.
 * @returns a recording capsule and the shared transient outcome surface.
 */
export function MeetingActivity(props: MeetingViewProps): ReactNode {
  const state = props.useMeetings(value => value)
  const panel = props.usePanels(value => value.activePanelId)
  const { t, commands } = props
  const active = state.active
  const showActivity = active && (panel !== 'pair-meetings' || (state.selected !== active && state.phase !== 'acquiring'))
  return <>
    {state.notice && <Toast key={state.notice.sequence}
      text={state.notice.code ? t(errorKey(state.notice.code)) : t(state.notice.key === 'failed' ? 'error.unavailable' : state.notice.key)}
      {...(state.notice.code ? { icon: <IconWarningOutlineRegular /> } : { tone: 'success' as const })}
      onDone={commands.dismissNotice} />}
    {showActivity && <div className={css.capsule} data-phase={state.phase}>
      <span className={css.recordDot} />
      <button type="button" onClick={() => {
        if (active && state.selected !== active && state.phase !== 'acquiring') void commands.select(active)
        props.open()
      }}><span>{state.activeTitle}</span>
        {t(state.phase === 'idle' ? 'recording' : state.phase)} · {recordingTime(state.samples / 16)}
      </button>
      <Button size="sm" aria-label={t(state.phase === 'paused' ? 'resume' : 'pause')}
        disabled={state.transitioning || (state.phase !== 'recording' && state.phase !== 'paused')}
        icon={state.phase === 'paused' ? <IconPlayOutlineRegular /> : <IconPauseOutlineRegular />}
        onClick={() => { void commands.pause() }} />
      <Button size="sm" aria-label={t('stop')} disabled={state.phase === 'stopping'}
        icon={<IconStopFillRegular />} onClick={() => {
          void commands.stop().catch((error: unknown) => { commands.report(codeOf(error)) })
        }} />
    </div>}
  </>
}

function NewRecording(props: MeetingViewProps & { scope: string }): ReactNode {
  const { t, commands } = props
  const state = props.useMeetings(value => value)
  const { scope } = props
  const [title, setTitle] = useState(() => commands.titleFor(scope))
  const [preferences] = useState(() => recordingPreferences(scope))
  const [mode, setMode] = useState<MeetingRequest['mode']>(preferences.mode)
  const [provider, setProvider] = useState<MeetingRequest['provider']>(preferences.provider)
  const [language, setLanguage] = useState(preferences.language)
  const [device, setDevice] = useState(preferences.device)
  const [devices, setDevices] = useState<MediaDeviceInfo[]>([])
  const [authorized, setAuthorized] = useState(false)
  const [permissionDialog, setPermissionDialog] = useState(false)
  useEffect(() => {
    let active = true
    let permission: PermissionStatus | undefined
    const update = (): void => { if (active) setAuthorized(permission?.state === 'granted') }
    void microphonePermissionStatus().then((value) => {
      if (!active || !value) return
      permission = value; update(); value.addEventListener('change', update)
    })
    return () => { active = false; permission?.removeEventListener('change', update) }
  }, [])
  useEffect(() => {
    const media = captureMedia()
    let active = true
    const refresh = (): void => {
      if (media?.enumerateDevices) void media.enumerateDevices().then((values) => {
        if (active) setDevices(values.filter(value => value.kind === 'audioinput' && value.deviceId !== 'default'))
      }, () => { if (active) setDevices([]) })
    }
    refresh(); media?.addEventListener?.('devicechange', refresh)
    return () => { active = false; media?.removeEventListener?.('devicechange', refresh) }
  }, [])
  useEffect(() => { saveRecordingPreferences(scope, { mode, provider, language, device }) }, [scope, mode, provider, language, device])
  const ready = state.catalog?.providers.find(value => value.id === provider)?.ready
  const modeHint = useId()
  const transcriptionHint = useId()
  return <form className={css.create} onSubmit={(event) => {
    event.preventDefault()
    if (!authorized) { setPermissionDialog(true); return }
    void commands.record({ title: title.trim() || t('defaultTitle') + ' · ' + new Date().toLocaleString(),
      mode, provider, language }, device, scope).catch((error: unknown) => {
      if (error instanceof CaptureError && error.code === 'capturePermission') { setAuthorized(false); setPermissionDialog(true) }
    })
  }}>
    <div className={css.settings}>
      <label>{t('name')}<input value={title} maxLength={200} placeholder={t('namePlaceholder')}
        onChange={(event) => { setTitle(event.target.value); commands.setTitle(scope, event.target.value) }} /></label>
      <fieldset className={css.modes} aria-describedby={modeHint}>
        <legend>{t('mode')}</legend>
        <div className={css.segments}>
          <label className={mode === 'meeting' ? css.chosen : ''}>
            <input type="radio" name="meeting-mode" value="meeting" checked={mode === 'meeting'}
              onChange={() => { setMode('meeting') }} /><IconUsersOutlineRegular />{t('meeting')}
          </label>
          <label className={mode === 'microphone' ? css.chosen : ''}>
            <input type="radio" name="meeting-mode" value="microphone" checked={mode === 'microphone'}
              onChange={() => { setMode('microphone') }} /><IconMicrophoneOutlineRegular />{t('microphone')}
          </label>
        </div>
        <p id={modeHint} className={css.hint}>{t(mode === 'meeting' ? 'meetingHint' : 'microphoneHint')}</p>
      </fieldset>
      <label>{t('device')}<select value={device} onChange={(event) => { setDevice(event.target.value) }}>
        <option value="">{t('defaultDevice')}</option>
        {device && !devices.some(value => value.deviceId === device) && <option value={device} disabled>{t('deviceUnavailable')}</option>}
        {devices.map((value, index) => <option key={value.deviceId} value={value.deviceId}>
          {value.label || `${t('unknownDevice')} ${index + 1}`}
        </option>)}
      </select></label>
      <div>
        <div className={css.formRow}>
          <label>{t('provider')}<select aria-describedby={transcriptionHint} value={provider} onChange={(event) => { setProvider(event.target.value as MeetingRequest['provider']) }}>
            <option value="bailian">{t('bailian')}</option><option value="local">{t('local')}</option>
          </select></label>
          <label>{t('language')}<select value={language} onChange={(event) => { setLanguage(event.target.value as typeof language) }}>
            <option value="auto">{t('auto')}</option><option value="zh">{t('chinese')}</option><option value="en">{t('english')}</option>
          </select></label>
        </div>
        <p id={transcriptionHint} className={css.hint}>{t(provider === 'bailian' ? 'cloudHint' : 'localHint')}</p>
        {state.catalog && <p className={css.hint}>{t('model')} · {state.catalog.summaryModel.provider} / {state.catalog.summaryModel.model}</p>}
      </div>
      {state.catalog && !ready && <div className={css.setup}>
        <span role="status">{t('notReady')}</span>
        <Button size="sm" onClick={provider === 'local' ? props.localSetup : props.modelSetup}>
          {t(provider === 'local' ? 'localSetup' : 'credentialsSetup')}
        </Button>
      </div>}
    </div>
    <section className={css.console}>
      <h2>{title.trim() || t('createTitle')}</h2>
      <div className={css.clock} role="timer">{recordingTime(0)}</div>
      <button className={css.start} type="submit" aria-describedby={transcriptionHint}
        disabled={!state.catalog || !state.recoveryReady || state.phase !== 'idle' || state.recoveries.length > 0 || state.working === 'remove'}>
        <span className={css.recordKey} aria-hidden="true" />
        {t(state.phase === 'acquiring' ? 'acquiring' : 'start')}
      </button>
      <Button className={css.permission} size="sm" data-authorized={authorized} disabled={state.phase !== 'idle'}
        icon={authorized ? <IconCheckOutlineRegular /> : <IconMicrophoneOutlineRegular />}
        onClick={() => { setPermissionDialog(true) }}>{t(authorized ? 'permissionGranted' : 'permissionAuthorize')}</Button>
      <details className={css.permissionHelp} open={needsCaptureGuidance(state.error)}>
        <summary>{t('permissionHelp')}</summary>
        <ul>
          <li>{t('permissionBrowser')}</li>
          <li>{t('permissionWindows')}</li>
          <li>{t('permissionMac')}</li>
          {mode === 'meeting' && <>
            <li>{t('permissionSharing')}</li>
            <li>{t('permissionMacSharing')}</li>
          </>}
        </ul>
        <p>{t('permissionRetry')}</p>
      </details>
    </section>
    <MicrophonePermissionDialog open={permissionDialog} device={device} t={t}
      onClose={() => { setPermissionDialog(false) }} onGranted={() => { setAuthorized(true); setPermissionDialog(false) }} />
  </form>
}

function RecordDetail(props: MeetingViewProps & { record: MeetingView; requestRemoval: () => void }): ReactNode {
  const { t, commands, record } = props
  const state = props.useMeetings(value => value)
  // RecordDetail is keyed by the recording. Pick the initial reading order once,
  // not on refresh: manual tab choices and in-progress capture stay uninterrupted.
  const [tabs] = useState<readonly ['notes', 'transcript'] | readonly ['transcript', 'notes']>(() =>
    record.phase !== 'recording' && record.phase !== 'paused' && record.notes.trim()
      ? ['notes', 'transcript'] : ['transcript', 'notes'])
  const [tab, setTab] = useState<'transcript' | 'notes'>(tabs[0])
  const [editing, setEditing] = useState<'notes' | 'transcript' | 'title' | null>(null)
  const [source, setSource] = useState<MeetingView | null>(null)
  const [draft, setDraft] = useState('')
  const [sentences, setSentences] = useState<MeetingView['sentences']>([])
  const audio = useRef<HTMLAudioElement>(null)
  const [playingSentence, setPlayingSentence] = useState<number | undefined>()
  const tabsId = useId()
  const labels = useMemo(() => ({ code: { copyLabel: t('copy'), copiedLabel: t('copied') }, footnotes: t('footnotes') }), [t])
  const active = state.active === record.id
  const hasAudio = !active && record.samples > 0
  const captureActive = record.phase === 'recording' || record.phase === 'paused'
  const busy = state.working !== null || record.summaryState === 'running'
  const transcribing = !captureActive && record.transcription === 'running'
  const hasText = record.sentences.some(sentence => sentence.final && sentence.text.trim())
  const asrFailure = recognitionIssue(record)
  const providerReady = state.catalog?.providers.find(provider => provider.id === record.provider)?.ready
  const needsSetup = providerReady === false
  const audioOnly = asrFailure || (record.transcription === 'running' && needsSetup && !hasText)
  const missingText = !captureActive && !transcribing && !hasText
  const showRecovery = !active && !captureActive && !transcribing && (!hasText || asrFailure)
  const setup = <Button size="sm" onClick={record.provider === 'local' ? props.localSetup : props.modelSetup}>
    {t(record.provider === 'local' ? 'localSetup' : 'credentialsSetup')}
  </Button>
  const retry = <Button size="sm" disabled={busy || editing !== null || !hasAudio}
    onClick={() => { void commands.transcribe(record.id).catch(() => undefined) }}>{t('retryTranscript')}</Button>
  const beginEdit = (kind: NonNullable<typeof editing>): void => {
    setSource(record); setEditing(kind)
    setDraft(kind === 'title' ? record.title : record.notes)
    setSentences(record.sentences.filter(sentence => sentence.final).map(sentence => ({ ...sentence })))
  }
  const seek = (milliseconds: number): void => {
    if (!audio.current) return
    audio.current.currentTime = milliseconds / 1000
    void audio.current.play().catch(() => { commands.report('unavailable') })
  }
  const save = (): void => {
    if (!source) return
    const patch = editing === 'title' ? { title: draft } : editing === 'notes' ? { notes: draft } : { sentences }
    void commands.save(source, patch).then(() => { setEditing(null) }, () => undefined)
  }
  const actionReview = <MeetingActionReview record={record} busy={busy || editing !== null} t={t} seek={seek}
    save={request => commands.retainAction(record.id, request)} />
  return <section className={css.detail} data-pair-meeting-ready={tabs[0] === 'notes' ? '' : undefined}>
    <div className={css.detailHeading} data-pair-meeting-heading="">
      <div><h2>{record.title}</h2><p className={css.secondary}>
        {new Date(record.createdAt).toLocaleString()}
        {!active && <> · {recordingTime(record.samples / 16)}</>}
        {' · '}{t(record.mode)}{' · '}{t(record.provider)}
      </p></div>
      {!captureActive && <Button size="sm" disabled={busy || transcribing} onClick={() => { beginEdit('title') }}>{t('editTitle')}</Button>}
    </div>
    {record.failure && !asrFailure && <div className={css.notice} role="alert">{t(errorKey(record.failure))}</div>}
    {record.summaryState === 'failed' && <div className={css.notice} role="alert">{t('summaryFailed')}</div>}
    {transcribing && <div className={css.notice} role="status">{t(hasText ? 'retranscribing' : 'transcribing')}</div>}
    {record.notesRevision !== null && record.notesRevision !== record.transcriptRevision && <p className={css.hint}>{t('notesStale')}</p>}
    {active && <div className={css.recordingBar} data-phase={state.phase}>
      <div className={css.duration}>
        <span role="status"><span className={css.recordDot} />
          {t(state.phase === 'idle' ? 'recording' : state.phase)}
          {audioOnly && (state.phase === 'recording' || state.phase === 'paused') && ' · ' + t('capturingAudio')}
        </span>
        <div className={css.clock} role="timer">{recordingTime(state.samples / 16)}</div>
      </div>
      <div className={css.levels}>
        <label>{t('sourceMicrophone')}<meter min={0} max={1} value={state.phase === 'recording' ? state.levels.microphone : 0} /></label>
        {record.mode === 'meeting' && <label>{t('sourceShared')}<meter min={0} max={1} value={state.phase === 'recording' ? state.levels.shared : 0} /></label>}
      </div>
      <div className={css.transport}>
        <Button size="sm" disabled={state.phase === 'stopping'} onClick={() => { void commands.mark(record.id, t('bookmarkLabel')).catch((error: unknown) => { commands.report(codeOf(error)) }) }}>{t('bookmark')}</Button>
        <Button size="sm" disabled={state.transitioning || (state.phase !== 'recording' && state.phase !== 'paused')}
          icon={state.phase === 'paused' ? <IconPlayOutlineRegular /> : <IconPauseOutlineRegular />}
          onClick={() => { void commands.pause() }}>{t(state.phase === 'paused' ? 'resume' : 'pause')}</Button>
        <Button className={css.stop} size="sm" disabled={state.phase === 'stopping'} icon={<IconStopFillRegular />}
          onClick={() => { void commands.stop().catch((error: unknown) => { commands.report(codeOf(error)) }) }}>{t('stop')}</Button>
      </div>
    </div>}
    {hasAudio && <div className={css.playback} data-pair-meeting-playback="">
      <audio ref={audio} controls preload="metadata" aria-label={t('audio')} src={'api/pair-meetings/audio/' + record.id}
        onPause={() => { setPlayingSentence(undefined) }}
        onTimeUpdate={event => {
          if (tab !== 'transcript' || event.currentTarget.paused) return
          const time = event.currentTarget.currentTime * 1000
          const match = record.sentences.find(line => line.startMs <= time && time < line.endMs)
          setPlayingSentence(match?.id)
        }} />
      <a href={'api/pair-meetings/audio/' + record.id} download={record.title + '.wav'}>
        <IconDownloadOutlineRegular />{t('downloadAudio')}
      </a>
    </div>}
    {active && audioOnly && needsSetup && <div className={css.statusLine}>
      <span>{t(record.provider === 'local' ? 'localNotReady' : 'cloudNotReady')}</span>{setup}
    </div>}
    {showRecovery &&
      <div className={css.statusLine}>
        <span role="status">
          {hasAudio ? <>
            {record.phase === 'completed' && <><strong>{t('audioSaved')}</strong> · </>}
            {t(hasText ? 'incompleteTranscript' : record.transcription === 'completed' ? 'noSpeech' : 'pendingTranscript')}
          </> : t('noAudio')}
        </span>
        {hasAudio && (needsSetup ? setup : retry)}
      </div>}
    <div className={css.tabs}>
      <div className={css.tabLabels} role="tablist" aria-label={t('title')} onKeyDown={(event) => {
        if (!['ArrowLeft', 'ArrowRight', 'Home', 'End'].includes(event.key)) return
        event.preventDefault()
        const next = event.key === 'Home' ? tabs[0] : event.key === 'End' ? tabs[1] : tab === tabs[0] ? tabs[1] : tabs[0]
        setTab(next)
        event.currentTarget.querySelector<HTMLButtonElement>('[data-meeting-tab="' + next + '"]')?.focus()
      }}>
        {tabs.map(key => <button key={key} type="button" role="tab" id={tabsId + '-' + key}
          data-meeting-tab={key} tabIndex={tab === key ? 0 : -1} aria-selected={tab === key} aria-controls={tabsId + '-panel'}
          onClick={() => { setTab(key) }}>{t(key)}</button>)}
      </div>
      <div className={css.tabActions}>
        {!captureActive && !editing && (hasText || tab === 'notes') && <Button size="sm" disabled={busy || transcribing} onClick={() => { beginEdit(tab) }}>{t('edit')}</Button>}
        {!captureActive && hasText && <Button size="sm" disabled={busy || transcribing || editing !== null}
          icon={<IconListPenOutlineRegular />} onClick={() => { void commands.summarize(record.id).catch(() => undefined) }}>
          {t(busy && state.working === 'summary' ? 'summarizing' : 'summarize')}
        </Button>}
      </div>
    </div>
    {editing && <div className={css.editor} id={tabsId + '-panel'} role="tabpanel" aria-labelledby={tabsId + '-' + tab}>
      {editing === 'transcript' ? <div className={css.transcriptEditor}>{sentences.map((sentence, index) => <label key={sentence.id}>
        <span>{recordingTime(sentence.startMs)}</span><textarea value={sentence.text} rows={2} aria-label={t('transcript') + ' ' + recordingTime(sentence.startMs)}
          onChange={(event) => {
            const text = event.target.value
            setSentences(values => values.map((value, i) => i === index ? { ...value, text } : value))
          }} />
      </label>)}</div> : <textarea rows={editing === 'title' ? 2 : 14} aria-label={t(editing === 'title' ? 'name' : 'notes')}
        value={draft} onChange={(event) => { setDraft(event.target.value) }} />}
      <div><Button variant="primary" disabled={busy} onClick={save}>{t('save')}</Button>
        <Button disabled={busy} onClick={() => { setEditing(null) }}>{t('cancel')}</Button></div>
    </div>}
    {!editing && <div key={tab} className={css.document} data-pair-meeting-doc={tab === 'transcript' ? 'transcript' : record.notes.trim() ? 'minutes' : undefined} role="tabpanel" id={tabsId + '-panel'} aria-labelledby={tabsId + '-' + tab} tabIndex={0}>
      {tab === 'notes' ? record.notes ? <MarkdownText text={record.notes} labels={labels} /> : <p className={css.empty}>{t(record.summaryState === 'running' ? 'summarizing' : missingText || audioOnly ? 'needsTranscript' : 'notesEmpty')}</p>
        : record.sentences.length ? record.sentences.map(sentence => <div key={sentence.id}
          className={sentence.final ? css.sentence : css.partial}>
          <button type="button" disabled={!hasAudio} aria-current={playingSentence === sentence.id ? 'time' : undefined}
            onClick={() => { seek(sentence.startMs) }}>{recordingTime(sentence.startMs)}</button>
          <p>{sentence.text || t('partial')}</p>
        </div>) : <p className={css.empty}>{t(transcriptPlaceholder(record, needsSetup))}</p>}
      {record.marks.length > 0 && <div className={css.bookmarks} data-pair-meeting-marks=""><h3>{t('bookmarks')}</h3>
        {record.marks.map((mark, index) => <button type="button" key={index} disabled={!hasAudio} onClick={() => { seek(mark.timeMs) }}>
          {recordingTime(mark.timeMs)} · {mark.label}
        </button>)}
      </div>}
    </div>}
    {actionReview}
    <div className={css.detailFooter}>
      <span className={css.hint}>{t('model')}: {record.notesModel?.model ?? state.catalog?.summaryModel.model}</span>
      {!captureActive && <div>
        {transcribing ? <Button size="sm" onClick={() => { void commands.cancelTranscription(record.id).catch((error: unknown) => { commands.report(codeOf(error)) }) }}>{t('cancelTranscript')}</Button>
          : !showRecovery && (needsSetup ? setup : retry)}
        <Button size="sm" disabled={busy} icon={<IconDownloadOutlineRegular />} onClick={() => { commands.exportMarkdown(record) }}>{t('export')}</Button>
        <Button size="sm" disabled={busy} onClick={() => { props.toDraft(record) }}>{t('addToDraft')}</Button>
        <Button className={css.remove} size="sm" disabled={busy || transcribing || !!state.active || state.recoveries.some(item => item.id === record.id)}
          onClick={props.requestRemoval}>{t('remove')}</Button>
      </div>}
    </div>
  </section>
}

/** Render the native recording list and the selected transcript or creation flow.
 * @param props - root sources, user commands and localized copy.
 * @returns the full main-panel workbench.
 */
export function MeetingWorkspace(props: MeetingViewProps): ReactNode {
  const { t, commands } = props
  const state = props.useMeetings(value => value)
  const scope = props.useMeetingScope(value => value)
  const [clear, setClear] = useState<MeetingId | null>(null)
  type Target = Pick<MeetingView, 'id' | 'title' | 'createdAt'>
  const [remove, setRemove] = useState<Target | null>(null)
  const removing = state.working === 'remove'
  const removalBlocked = (item: MeetingCatalog['records'][number] | MeetingView): boolean =>
    !!state.active || !!state.working || !canRemoveRecording(item) || state.recoveries.some(row => row.id === item.id)
  const target = state.record && state.record.id === remove?.id ? state.record : state.catalog?.records.find(item => item.id === remove?.id)
  const canConfirm = target && target.title === remove?.title && target.createdAt === remove?.createdAt && !removalBlocked(target)
  const page = useRef<HTMLDivElement>(null)
  const content = useRef<HTMLElement>(null)
  const history = useId()
  const previous = useRef(state.selected)
  useEffect(() => {
    if (previous.current !== state.selected && page.current) {
      page.current.scrollTop = 0
      content.current?.focus({ preventScroll: true })
    }
    previous.current = state.selected
  }, [state.selected])
  return <div className={css.page} ref={page}>
    <div className={css.frame} data-reading={state.selected ? '' : undefined}>
      <header className={css.header}>
        <h1>{state.selected && <IconMicrophoneOutlineRegular />}{t('title')}</h1>
        <div>
          <Button icon={<IconChevronLeftOutlineRegular />} onClick={props.back}>{t('back')}</Button>
          {state.selected && <Button variant="primary" icon={<IconPlusOutlineRegular />} disabled={state.phase !== 'idle'}
            onClick={() => { void commands.select(null) }}>{t('new')}</Button>}
        </div>
      </header>
      {state.error && <div className={css.pageNotice} role="alert"><span>{t(errorKey(state.error))}</span>
        {!needsCaptureGuidance(state.error) && <Button size="sm" onClick={() => { void commands.refresh() }}>{t('refresh')}</Button>}</div>}
      {state.recoveries.length > 0 && <section className={css.recovery}>
        <h2>{t('recovery')}</h2><p>{t('recoveryHint')}</p>
        {state.recoveries.map(item => <div key={item.id}><span>{item.title} · {recordingTime(item.bytes / 32)}</span>
          <Button size="sm" disabled={state.working !== null} onClick={() => { void commands.recover(item.id).catch(() => undefined) }}>{t('recover')}</Button>
          <Button size="sm" onClick={() => { void commands.exportRecovery(item.id, item.title + '-' + t('recoverySuffix')).catch((error: unknown) => { commands.report(codeOf(error)) }) }}>{t('recoveryDownload')}</Button>
          <Button size="sm" onClick={() => { setClear(item.id) }}>{t('clearRecovery')}</Button>
        </div>)}
      </section>}
      <div className={state.selected ? css.reading : css.workspace}>
        <main className={css.content} ref={content} tabIndex={-1}>
          {state.selected ? state.record ? <RecordDetail key={state.record.id} {...props} record={state.record} requestRemoval={() => { setRemove(state.record) }} />
            : <div className={css.spinner} role="progressbar" /> : <NewRecording {...props} key={scope} scope={scope} />}
        </main>
        <aside className={css.history} aria-labelledby={history}>
          <div className={css.historyHeading}>
            <h2 id={history}>{t('history')}</h2>
            <div className={css.search}>
              <IconSearchOutlineRegular />
              <input type="search" aria-label={t('search')} placeholder={t('search')} maxLength={200} value={state.query}
                onChange={(event) => { void commands.search(event.target.value) }} />
            </div>
          </div>
          {!state.catalog ? <div className={css.spinner} role="progressbar" /> : state.catalog.records.length === 0
            ? <p className={css.empty} role="status">{state.query ? <IconSearchOutlineRegular size={24} /> : <IconClockOutlineRegular size={24} />}
              {t(state.query ? 'noMatches' : 'empty')}</p>
            : state.catalog.records.map(item => {
              const active = state.active === item.id
              const status = active && state.phase !== 'idle' ? state.phase : historyStatus(item)
              const selected = state.selected === item.id
              const date = new Date(item.createdAt)
              return <div key={item.id} className={css.recordRow} data-current={selected ? '' : undefined}>
                <button type="button" className={css.record} title={item.title} aria-current={selected ? 'true' : undefined}
                  onClick={() => { void commands.select(item.id) }}>
                  <span className={css.recordInfo}>
                    <strong>{item.title}</strong>
                    <small>{date.toLocaleDateString()} {date.toLocaleTimeString(undefined, { hour: '2-digit', minute: '2-digit' })}</small>
                  </span>
                  <span className={css.recordState} data-phase={status}>
                    {active && <span className={css.recordDot} />}{t(status)}
                  </span>
                  <span className={css.length}>{recordingTime((active ? state.samples : item.samples) / 16)}</span>
                </button>
                <button type="button" className={css.trash} title={t('remove')} data-meeting-delete-id={item.id}
                  disabled={removalBlocked(selected && state.record ? state.record : item)}
                  aria-label={t('remove') + ' · ' + item.title} onClick={() => { setRemove(item) }}>
                  <IconTrashOutlineRegular />
                </button>
              </div>
            })}
        </aside>
      </div>
    </div>
    <Modal open={remove !== null} className={css.deleteDialog ?? ''} onClose={() => { if (!removing) setRemove(null) }}
      title={t('removeTitle')} closeLabel={t('cancel')} description={t('removeHint')} footer={<>
        <Button disabled={removing} data-modal-autofocus onClick={() => { setRemove(null) }}>{t('cancel')}</Button>
        <Button className={css.stop} disabled={!canConfirm} onClick={() => {
          if (canConfirm && remove) void commands.remove(remove.id).then(() => { setRemove(null) }, () => { setRemove(null) })
        }}>{t('remove')}</Button>
      </>}>
      {remove && <div className={css.deleteTarget}>
        <strong>{remove.title}</strong>
        <span>{new Date(remove.createdAt).toLocaleString()}</span>
      </div>}
    </Modal>
    <Modal open={clear !== null} onClose={() => { setClear(null) }} title={t('clearRecoveryTitle')} closeLabel={t('cancel')}
      description={t('clearRecoveryHint')} footer={<>
        <Button data-modal-autofocus onClick={() => { setClear(null) }}>{t('cancel')}</Button>
        <Button variant="primary" onClick={() => {
          if (clear) void commands.clearRecovery(clear).then(() => { setClear(null) }, (error: unknown) => {
            commands.report(codeOf(error))
          })
        }}>{t('clearRecovery')}</Button>
      </>} />
  </div>
}
