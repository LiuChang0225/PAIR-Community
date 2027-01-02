/** Load the PDF renderer only after a PDF body is mounted. */
import { lazy, Suspense, useCallback, useState, useSyncExternalStore, type ReactNode } from 'react'
import { LoadingIndicator } from '../LoadingIndicator.tsx'
import type { PdfBodyProps } from './pdf.tsx'

const LoadedPdfBody = lazy(async () => ({ default: (await import('./pdf.tsx')).PdfBody }))

/**
 * Suspend while the package-local PDF chunk arrives.
 * @param props - PDF body props supplied by the document slot.
 * @returns the deferred PDF renderer.
 */
export function LazyPdfBody(props: PdfBodyProps): ReactNode {
  const loading = <LoadingIndicator label={props.t('loading')} />
  return <Suspense fallback={loading}>
    <LoadedPdfBody {...props} loading={loading} />
  </Suspense>
}

import type { PropsLocale } from '@deepseek-ai/dsh-client-ui-slots/client'
import type { PdfPosition, PdfView } from './store.ts'
import type { ZoomPreference } from '../zoom/types.ts'
import { ZoomViewport } from '../zoom/ZoomViewport.tsx'

// Same deferred PDF module, not a second parser or renderer.
const LoadedPdfPresentation = lazy(async () => ({ default: (await import('./pdf.tsx')).PdfPresentation }))

/** Caller-owned immutable, complete PDF bytes. Never a URL, resource address or file path.
 * The caller owns admission, verified bytes, content identity, and cancellation.
 * The optional page is a strict 1-based initial citation target, not a saved scroll preference.
 */
export interface BytePdfPreviewProps extends PropsLocale<'sidebarPdf'> {
  readonly data: Uint8Array<ArrayBuffer>
  readonly signal: AbortSignal
  readonly exactPage?: number
}

/** Native PDF surface for a separately authorized byte owner, with no Session/tab or read authority. */
export function BytePdfPreview(props: BytePdfPreviewProps): ReactNode {
  const { signal, data, exactPage, t } = props
  const subscribe = useCallback((notify: () => void) => {
    signal.addEventListener('abort', notify, { once: true })
    return () => signal.removeEventListener('abort', notify)
  }, [signal])
  const aborted = useSyncExternalStore(subscribe, () => signal.aborted, () => signal.aborted)
  // A changed byte identity, owner lifetime or locator gets an independent rendering lifetime and view.
  const [identity, setIdentity] = useState({ data, signal, exactPage, generation: 0 })
  if (identity.data !== data || identity.signal !== signal || !Object.is(identity.exactPage, exactPage)) {
    setIdentity({ data, signal, exactPage, generation: identity.generation + 1 })
    return null
  }
  if (aborted) return null
  if (!ArrayBuffer.isView(data) || Object.prototype.toString.call(data) !== '[object Uint8Array]' ||
      Object.prototype.toString.call(data.buffer) !== '[object ArrayBuffer]' || data.byteLength === 0 || (exactPage !== undefined && (!Number.isSafeInteger(exactPage) || exactPage < 1)))
    return <p role="alert">{t('failed', { message: 'PDF_PAGE_UNAVAILABLE' })}</p>
  return <OwnedPdfBytes key={identity.generation} {...props} />
}

function OwnedPdfBytes({ data, signal, exactPage, t }: BytePdfPreviewProps): ReactNode {
  const [view, setView] = useState<PdfView>(() => ({ position: { page: exactPage ?? 1 } }))
  const onPosition = useCallback((position: PdfPosition) => { setView(previous => ({ ...previous, position })) }, [])
  const onPreference = useCallback((zoom: ZoomPreference) => { setView(previous => ({ ...previous, zoom })) }, [])
  const onPageFailure = useCallback((page: number) => {
    setView(previous => previous.failedPages?.includes(page) ? previous :
      ({ ...previous, failedPages: [...(previous.failedPages ?? []), page].sort((a, b) => a - b) }))
  }, [])
  const clearFailedPages = useCallback(() => {
    setView(previous => {
      if (!previous.failedPages) return previous
      const { failedPages: _, ...rest } = previous
      return rest
    })
  }, [])
  const loading = <LoadingIndicator label={t('loading')} />
  return <Suspense fallback={loading}>
    <LoadedPdfPresentation data={data} signal={signal} exactPage={exactPage} view={view}
      t={t} ZoomViewport={ZoomViewport} loading={loading} onPosition={onPosition} onPreference={onPreference}
      onPageFailure={onPageFailure} clearFailedPages={clearFailedPages} />
  </Suspense>
}
