/**
 * Local artwork authoring only. Use the pinned project Node and librsvg's
 * rsvg-convert. End users and the product build consume committed assets.
 *   node plugins/brand/scripts/render-signature.mjs --write-web
 */
import { execFileSync } from 'node:child_process'
import { writeFileSync } from 'node:fs'
import { resolve } from 'node:path'
import { fileURLToPath } from 'node:url'
import { lockupBox, palette, seal, sealBox, turn, word, wordPosition } from '../src/signature.ts'

export const inks = {
  light: [palette.graphite.light, palette.green.light],
  dark: [palette.graphite.dark, palette.green.dark],
  black: ['#000000', '#000000'],
  white: ['#FFFFFF', '#FFFFFF'],
}

const round = n => Math.round(n * 1e5) / 1e5

/** Return scalable artwork with no references to fonts, scripts or images. */
export function artwork(kind, tone, cut = 'master', size) {
  const [ink, green] = inks[tone]
  if (!Object.hasOwn(seal, cut)) throw Error('Unknown PAIR outline')
  const shape = `<path fill="${ink}" d="${seal[cut]}"/><path fill="${green}" transform="${turn}" d="${seal[cut]}"/>`
  const letters = `<path fill="${ink}" d="${word.pr}"/><path fill="${green}" d="${word.ai}"/>`
  let box = sealBox, content = shape
  switch (kind) {
    case 'symbol': break
    case 'word': box = '0 0 835 222'; content = letters; break
    case 'signature':
      box = lockupBox
      content += `<g transform="${wordPosition}">${letters}</g>`
      break
    case 'app':
    case 'desktop':
    case 'tab': {
      // The PWA tile and shortcut share framing, but Explorer supplies the
      // desktop background. Render straight from the mark, not a white PNG.
      const inset = kind !== 'tab'
      const scale = (inset ? 678 : 1024) / 347.566
      const x = round((1024 - 301 * scale) / 2)
      const bg = tone === 'dark' ? '#1A1B1E' : '#FFFFFF'
      box = '0 0 1024 1024'
      content = (kind === 'app' ? `<rect width="1024" height="1024" fill="${bg}"/>` : '')
        + `<g transform="translate(${x} ${inset ? 173 : 0}) scale(${round(scale)})">${shape}</g>`
      break
    }
    default: throw Error('Unknown PAIR asset type')
  }
  const [, , width, height] = box.split(' ').map(Number)
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="${box}" width="${size ?? width}" height="${round((size ?? width)*height/width)}" role="img" aria-label="PAIR">${content}</svg>\n`
}

export function raster(svg, width) {
  return execFileSync('rsvg-convert', ['--width', String(width)], {input: svg, maxBuffer: 32 * 1024 * 1024})
}

// Windows ICO is a roster of exact PNG frames, never a second artwork source.
export function desktopIcon() {
  const sizes = [16, 24, 32, 48, 64, 128, 256]
  const frames = sizes.map(n => raster(artwork('desktop', 'light', n <= 32 ? 'micro' : n <= 64 ? 'compact' : 'master'), n))
  const table = Buffer.alloc(6 + 16 * sizes.length)
  table.writeUInt16LE(1, 2); table.writeUInt16LE(sizes.length, 4)
  let offset = table.length
  for (let i = 0; i < sizes.length; i++) {
    const n = sizes[i], p = 6 + i * 16, frame = frames[i]
    table[p] = table[p + 1] = n % 256
    table.writeUInt16LE(1, p + 4); table.writeUInt16LE(32, p + 6)
    table.writeUInt32LE(frame.length, p + 8); table.writeUInt32LE(offset, p + 12)
    offset += frame.length
  }
  return Buffer.concat([table, ...frames])
}

function writeWeb() {
  const save = (name, bytes) => writeFileSync(new URL('../assets/' + name, import.meta.url), bytes)
  for (const tone of ['light', 'dark']) {
    save('signature-' + tone + '.svg', artwork('signature', tone, 'master', 160))
    save('tab-' + tone + '.png', raster(artwork('tab', tone, 'micro'), 32))
    save('seal-micro-' + tone + '.svg', artwork('symbol', tone, 'micro', 20))
  }
  for (const size of [48, 192, 512]) {
    save('app-' + size + '.png', raster(artwork('app', 'light', size === 48 ? 'compact' : 'master'), size))
  }
  writeFileSync(new URL('../../../distribution/windows/pair.ico', import.meta.url), desktopIcon())
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  if (process.argv[2] !== '--write-web') throw Error('Expected --write-web')
  writeWeb()
}
