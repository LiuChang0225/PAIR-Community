// @vitest-environment jsdom
import { afterEach, beforeEach, expect, it, vi } from 'vitest'
import { act, cleanup, render, screen, waitFor } from '@testing-library/react'
import { makeTranslate } from '@deepseek-ai/dsh-client-test-runtime'
import type { PDFDocumentProxy } from 'pdfjs-dist'
import type { openPdf } from '../src/client/pdf/runtime.ts'
import { mockResize, pdfDocument, PDFViewer } from './pdf-viewer-fixture.ts'
const open = vi.hoisted(() => vi.fn<typeof openPdf>())
vi.mock('../src/client/pdf/runtime.ts', () => ({ openPdf: open }))
vi.mock('pdfjs-dist', () => import('./pdf-viewer-fixture.ts'))
vi.mock('pdfjs-dist/web/pdf_viewer.mjs', () => import('./pdf-viewer-fixture.ts'))
import { BytePdfPreview } from '../src/client/pdf/LazyPdfBody.tsx'
import { en } from '../src/client/pdf/locales.ts'
const t = makeTranslate(en)
const data = new TextEncoder().encode('synthetic')
beforeEach(() => {
  vi.spyOn(HTMLElement.prototype, 'clientWidth', 'get').mockReturnValue(524)
  mockResize()
})
afterEach(() => { cleanup(); vi.restoreAllMocks(); vi.unstubAllGlobals(); PDFViewer.created.mockClear(); open.mockReset() })
function load() {
  const pending = Promise.withResolvers<PDFDocumentProxy>()
  const dispose = vi.fn(async () => {})
  open.mockReturnValueOnce({ document: pending.promise, dispose })
  return { ...pending, dispose }
}
it('strictly reveals the requested native page and closes the actual viewer on caller cancellation', async () => {
  const owner = new AbortController(), doc = load()
  render(<BytePdfPreview data={data} signal={owner.signal} exactPage={2} t={t} />)
  await waitFor(() => expect(open).toHaveBeenCalledOnce())
  const source = pdfDocument(2)
  const pages = vi.spyOn(source, 'getPage')
  await act(async () => { doc.resolve(source) })
  const viewer = PDFViewer.created.mock.lastCall![0]
  expect(pages).toHaveBeenCalledWith(2)
  viewer.initialize()
  expect(viewer.scrollPageIntoView).toHaveBeenCalledWith(expect.objectContaining({ pageNumber: 2 }))
  await act(async () => owner.abort())
  expect(screen.queryByRole('region', { name: 'PDF page 2' })).toBeNull()
  expect(viewer.setDocument).toHaveBeenLastCalledWith(null)
  expect(doc.dispose).toHaveBeenCalledOnce()
})
it('refuses an out-of-range exact page rather than clamping the original citation', async () => {
  const owner = new AbortController(), doc = load()
  render(<BytePdfPreview data={data} signal={owner.signal} exactPage={3} t={t} />)
  await waitFor(() => expect(open).toHaveBeenCalledOnce())
  await act(async () => doc.resolve(pdfDocument(2)))
  expect((await screen.findByRole('alert')).textContent).toContain('PDF_PAGE_UNAVAILABLE')
  expect(PDFViewer.created).not.toHaveBeenCalled()
  expect(doc.dispose).toHaveBeenCalledOnce()
})
it('rejects invalid integer and already cancelled owner before loading bytes', () => {
  const owner = new AbortController()
  const view = render(<BytePdfPreview data={data} signal={owner.signal} exactPage={0} t={t} />)
  expect(screen.getByRole('alert').textContent).toContain('PDF_PAGE_UNAVAILABLE')
  view.rerender(<BytePdfPreview data={data} signal={owner.signal} exactPage={NaN} t={t} />)
  expect(screen.getByRole('alert').textContent).toContain('PDF_PAGE_UNAVAILABLE')
  owner.abort()
  view.rerender(<BytePdfPreview data={data} signal={owner.signal} exactPage={1} t={t} />)
  expect(open).not.toHaveBeenCalled()
})
it('retired in-flight byte identity cannot render a late document', async () => {
  const owner = new AbortController(), first = load()
  const view = render(<BytePdfPreview data={data} signal={owner.signal} exactPage={2} t={t} />)
  await waitFor(() => expect(open).toHaveBeenCalledOnce())
  const replacement = new TextEncoder().encode('other synthetic bytes'), second = load()
  view.rerender(<BytePdfPreview data={replacement} signal={owner.signal} exactPage={1} t={t} />)
  await waitFor(() => expect(open).toHaveBeenCalledTimes(2))
  expect(first.dispose).toHaveBeenCalledOnce()
  await act(async () => first.resolve(pdfDocument(2)))
  expect(PDFViewer.created).not.toHaveBeenCalled()
  view.unmount()
  expect(second.dispose).toHaveBeenCalledOnce()
})
