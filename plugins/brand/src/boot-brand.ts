/** Host projection of PAIR identity without rewriting scripts or unrelated markup. */
import { parse, type DefaultTreeAdapterMap } from 'parse5'
import {
  PAIR_BOOT_WORDMARK, PAIR_BRAND_SOURCE, PAIR_DOCUMENT_TITLE, PAIR_FAVICON_SIZE, PAIR_FAVICON_TYPE, PAIR_FAVICON_URL, PAIR_FAVICON_DARK_URL,
} from './identity.ts'

/** Root attribute consumed by the framework-free Web boot page. */
export const DSH_BOOT_WORDMARK_ATTRIBUTE = 'data-dsh-boot-wordmark'

const REPLACED_HEAD_LINKS = new Set(['icon', 'manifest', 'apple-touch-icon', 'apple-touch-icon-precomposed', 'mask-icon'])

type HtmlNode = DefaultTreeAdapterMap['node']
type HtmlElement = DefaultTreeAdapterMap['element']
interface HtmlEdit { start: number; end: number; text: string }

/** Parsed elements outside template contents, in document order. */
function* elements(node: HtmlNode): Generator<HtmlElement> {
  if ('tagName' in node) yield node
  if ('childNodes' in node) {
    for (const child of node.childNodes) yield* elements(child)
  }
}

/** Escape a constant before placing it in a quoted HTML attribute or text node. */
function escapeHtml(value: string): string {
  return value.replaceAll('&', '&amp;').replaceAll('"', '&quot;').replaceAll('<', '&lt;').replaceAll('>', '&gt;')
}

/**
 * Replace document-head title/icons and label the first body root. Source
 * offsets preserve every other byte, including inline scripts and templates.
 * @param html - Application index after structured boot injections.
 * @returns PAIR identity ahead of parser-blocking boot scripts.
 */
export function injectPairBootBrand(html: string): string {
  const nodes = [...elements(parse(html, { sourceCodeLocationInfo: true }))]
  const head = nodes.find(node => node.tagName === 'head')
  const bodyNodes = nodes.filter(node => node.tagName === 'body').flatMap(node => [...elements(node)])
  const at = head?.sourceCodeLocation?.startTag?.endOffset ?? 0
  const edits: HtmlEdit[] = [{ start: at, end: at, text:
    `<link rel="icon" type="${PAIR_FAVICON_TYPE}" sizes="${PAIR_FAVICON_SIZE}" href="${escapeHtml(PAIR_FAVICON_URL)}" data-dsh-boot-brand-favicon="${escapeHtml(PAIR_BRAND_SOURCE)}">`
    + `<link rel="icon" type="${PAIR_FAVICON_TYPE}" sizes="${PAIR_FAVICON_SIZE}" href="${escapeHtml(PAIR_FAVICON_DARK_URL)}" media="(prefers-color-scheme: dark)" data-dsh-boot-brand-favicon="${escapeHtml(PAIR_BRAND_SOURCE)}">`
    + '<link rel="stylesheet" href="/pair/boot.css">'
    + '<link rel="manifest" href="/pair/manifest.webmanifest">'
    + '<link rel="apple-touch-icon" href="/pair/app-192.png">'
    + `<meta name="apple-mobile-web-app-title" content="${escapeHtml(PAIR_BOOT_WORDMARK)}">`
    + `<title>${escapeHtml(PAIR_DOCUMENT_TITLE)}</title>`,
  }]
  for (const node of nodes) {
    if (node.parentNode?.nodeName !== 'head') continue
    const icon = node.tagName === 'link' && node.attrs.some(attribute =>
      attribute.name === 'rel' && attribute.value.toLowerCase().split(/\s+/u).some(value => REPLACED_HEAD_LINKS.has(value)))
    const appTitle = node.tagName === 'meta' && node.attrs.some(attribute =>
      attribute.name === 'name' && attribute.value.toLowerCase() === 'apple-mobile-web-app-title')
    const location = node.sourceCodeLocation
    if ((node.tagName === 'title' || icon || appTitle) && location !== undefined && location !== null) {
      edits.push({ start: location.startOffset, end: location.endOffset, text: '' })
    }
  }
  const root = bodyNodes.find(node => node.attrs.some(attribute =>
    attribute.name === 'id' && attribute.value === 'root'))
  const tag = root?.sourceCodeLocation?.startTag
  if (tag !== undefined) {
    const insertAt = tag.endOffset - (html.slice(tag.endOffset - 2, tag.endOffset) === '/>' ? 2 : 1)
    for (const [name, value] of [
      [DSH_BOOT_WORDMARK_ATTRIBUTE, PAIR_BOOT_WORDMARK],
      ['data-dsh-boot-logo-light', '/pair/signature-light.svg'],
      ['data-dsh-boot-logo-dark', '/pair/signature-dark.svg'],
    ] as const) {
      const attribute = root?.sourceCodeLocation?.attrs?.[name]
      edits.push({
        start: attribute?.startOffset ?? insertAt,
        end: attribute?.endOffset ?? insertAt,
        text: `${attribute === undefined ? ' ' : ''}${name}="${value}"`,
      })
    }
  }
  for (const edit of edits.sort((left, right) => right.start - left.start || right.end - left.end)) {
    html = html.slice(0, edit.start) + edit.text + html.slice(edit.end)
  }
  return html
}
