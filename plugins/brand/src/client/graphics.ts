import { seal, sealBox } from '../signature.ts'

/** Match the stroke widths, inset and corner radius at 16–20px. */
export const symbols = {
  edit: 'M11.5 4H6a3 3 0 0 0-3 3v11a3 3 0 0 0 3 3h11a3 3 0 0 0 3-3v-5.5 M17.6 3.2a2.25 2.25 0 0 1 3.2 3.2l-9.5 9.5-4.1.9.9-4.1Z',
  layers: 'm12 2 10 5.4-10 5.4L2 7.4Z M2.5 12l9.5 5.2 9.5-5.2 M2.5 16.6l9.5 5.2 9.5-5.2',
  chain: 'm9.6 14.4 4.8-4.8 M8.3 10.4l-2 1.9a5.1 5.1 0 1 0 7.3 7.2l2.1-2.1 M15.7 13.6l2-1.9a5.1 5.1 0 1 0-7.3-7.2L8.3 6.6',
  blocks: 'M5 3h4a1 1 0 0 1 1 1v6H4a1 1 0 0 1-1-1V5a2 2 0 0 1 2-2Z M13.8 5.7 17.6 2l3.8 3.7-3.8 3.8Z M4 14h6v6a1 1 0 0 1-1 1H5a2 2 0 0 1-2-2v-4a1 1 0 0 1 1-1Z M14 14h6a1 1 0 0 1 1 1v4a2 2 0 0 1-2 2h-4a1 1 0 0 1-1-1Z',
  audio: 'M2.5 10v4 M6.3 6v12 M10.1 3v18 M13.9 8v8 M17.7 5v14 M21.5 10v4',
  clock: 'M12 3a9 9 0 1 1 0 18 9 9 0 1 1 0-18Zm0 4v5l3.5 2',
  more: 'M5.5 11.2a.8.8 0 1 1 0 1.6.8.8 0 1 1 0-1.6Zm6.5 0a.8.8 0 1 1 0 1.6.8.8 0 1 1 0-1.6Zm6.5 0a.8.8 0 1 1 0 1.6.8.8 0 1 1 0-1.6Z',
  book: 'M12 6Q8 3 2.5 4v15q5.5-1.2 9.5 1.4 4-2.6 9.5-1.4V4Q16 3 12 6v14',
  search: 'M10.6 3a7.6 7.6 0 1 1 0 15.2 7.6 7.6 0 0 1 0-15.2Zm5.6 13.2L21 21',
  split: 'M6 3.5h12a3 3 0 0 1 3 3v11a3 3 0 0 1-3 3H6a3 3 0 0 1-3-3v-11a3 3 0 0 1 3-3Zm4 0v17',
  folder: 'M2.5 6a2 2 0 0 1 2-2H9l2.4 2.5h8.1a2 2 0 0 1 2 2V18a2 2 0 0 1-2 2h-15a2 2 0 0 1-2-2ZM3 10h18',
} as const

// Icon overrides are scoped to PAIR chrome. The host sprite, event handlers,
// transform for the opposite sidebar and accessible names stay untouched.
function mask(d: string, viewBox = '0 0 24 24') {
  const paint = viewBox === sealBox
    ? 'fill="black"'
    : 'fill="none" stroke="black" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round"'
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="${viewBox}"><path ${paint} d="${d}"/></svg>`
  const url = `url("data:image/svg+xml,${encodeURIComponent(svg)}")`
  return { light: url, dark: url }
}

export const iconTokens = {
  ...Object.fromEntries(Object.entries(symbols).map(([name, d]) => ['--pair-icon-' + name, mask(d)])),
  '--pair-half': mask(seal.micro, sealBox),
}
