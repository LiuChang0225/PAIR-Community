/** User-initiated microphone authorization without creating or retaining a recording. @module */
import { useEffect, useRef, useState, type ReactNode } from 'react'
import { Button, Modal } from '@deepseek-ai/dsh-client-ui-primitives'
import { captureMedia } from './capture.ts'
import type { MeetingLocaleKey } from './locales.ts'
import css from './meeting.module.css'

interface MicrophoneSettings {
  requestMicrophone?: () => Promise<boolean>
  openMicrophoneSettings(): Promise<boolean>
}

function desktopSettings(): MicrophoneSettings | undefined {
  return (window as Window & { dshDesktop?: { media?: MicrophoneSettings } }).dshDesktop?.media
}

/** Read live microphone authorization when the browser supports permission queries.
 * @returns the browser permission status, or undefined when direct acquisition must request access.
 */
export async function microphonePermissionStatus(): Promise<PermissionStatus | undefined> {
  try { return await navigator.permissions.query({ name: 'microphone' }) }
  catch (_error) { return undefined /* Unsupported queries leave authorization to getUserMedia. */ }
}

/** Ask for microphone access from an explicit user action and release every granted track.
 * @param props - selected device, localized copy and permission-dialog ownership.
 * @returns a permission dialog that can open Desktop's system settings after denial.
 */
export function MicrophonePermissionDialog(props: {
  open: boolean
  device: string
  t: (key: MeetingLocaleKey) => string
  onClose(): void
  onGranted(): void
}): ReactNode {
  const { t } = props
  const [busy, setBusy] = useState<'authorize' | 'settings' | null>(null)
  const [failure, setFailure] = useState<MeetingLocaleKey | null>(null)
  const pending = useRef<AbortController | null>(null)
  const mounted = useRef(true)
  const settings = desktopSettings()
  useEffect(() => {
    mounted.current = true
    return () => { mounted.current = false; pending.current?.abort() }
  }, [])
  const close = (): void => { pending.current?.abort(); setFailure(null); props.onClose() }
  const perform = async (kind: 'authorize' | 'settings', action: (signal: AbortSignal) => Promise<void>): Promise<void> => {
    if (pending.current) return
    const operation = new AbortController()
    pending.current = operation
    setBusy(kind); setFailure(null)
    try { await action(operation.signal) } finally {
      if (pending.current === operation) pending.current = null
      if (mounted.current) setBusy(null)
    }
  }
  const authorize = (): Promise<void> => perform('authorize', async (signal) => {
    try {
      if (settings?.requestMicrophone) {
        const granted = await settings.requestMicrophone()
        if (!signal.aborted) {
          if (granted) props.onGranted()
          else setFailure('permissionDeniedDesktop')
        }
        return
      }
      const media = captureMedia()
      if (!media?.getUserMedia) { setFailure('error.captureUnavailable'); return }
      const stream = await media.getUserMedia({ video: false, audio: props.device
        ? { deviceId: { exact: props.device } } : true })
      for (const track of stream.getTracks()) track.stop()
      if (!signal.aborted) props.onGranted()
    } catch (error) {
      if (!signal.aborted) setFailure(settings?.requestMicrophone ? 'permissionRequestFailed'
        : error instanceof DOMException && (error.name === 'NotAllowedError' || error.name === 'SecurityError')
          ? settings ? 'permissionDeniedDesktop' : 'permissionDeniedBrowser'
          : error instanceof DOMException && (error.name === 'NotFoundError' || error.name === 'OverconstrainedError')
            ? 'error.deviceMissing' : 'error.captureUnavailable')
    }
  })
  const openSettings = (): Promise<void> => perform('settings', async (signal) => {
    try {
      const opened = await settings?.openMicrophoneSettings()
      if (!signal.aborted) setFailure(opened ? null : 'permissionSettingsFailed')
    } catch (_error) {
      if (!signal.aborted) setFailure('permissionSettingsFailed')
    }
  })
  return <Modal open={props.open} onClose={close} title={t('permissionTitle')} closeLabel={t('cancel')}
    description={t('permissionDescription')} footer={<div className={css.permissionActions}>
      <Button onClick={close}>{t('cancel')}</Button>
      {settings && <Button disabled={busy !== null} onClick={() => { void openSettings() }}>{t(busy === 'settings' ? 'permissionOpeningSettings' : 'permissionOpenSettings')}</Button>}
      <Button variant="primary" disabled={busy !== null} onClick={() => { void authorize() }}>
        {t(busy === 'authorize' ? 'permissionRequesting' : 'permissionAuthorize')}
      </Button>
    </div>}>
    {failure && <p role="alert">{t(failure)}</p>}
    <p>{t('permissionAfterGrant')}</p>
  </Modal>
}
