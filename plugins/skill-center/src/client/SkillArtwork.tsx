/** Local line symbols for PAIR tools and original marks for reviewed third-party integrations. */
import type { ReactNode } from 'react'
import clsx from 'clsx'
import { IconSkillOutlineRegular } from '@deepseek-ai/dsh-client-ui-primitives'
import { toolArtworkFor } from './tool-artwork.ts'
import css from './SkillArtwork.module.css'

// One 24-unit drawing grid across the catalog. Bind to exact identities, never to search text.
const page = 'M13 2.5H6.5a2 2 0 0 0-2 2v15a2 2 0 0 0 2 2h11a2 2 0 0 0 2-2V9L13 2.5Zm0 0V7a2 2 0 0 0 2 2h4.5'
const chat = 'M8 18.5 3 22v-15a3 3 0 0 1 3-3h12a3 3 0 0 1 3 3v8.5a3 3 0 0 1-3 3H8Z'
const windowFrame = 'M4.5 4h15a2 2 0 0 1 2 2v12a2 2 0 0 1-2 2h-15a2 2 0 0 1-2-2V6a2 2 0 0 1 2-2Zm-2 4.5h19'
const glyphs = new Map<string, string>([
  ['weekly-report', 'M12.5 3H6a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h11a2 2 0 0 0 2-2v-5M2 7h4M2 12h4M2 17h4M10 14l.8-3.4 7.5-7.5a1.9 1.9 0 0 1 2.7 2.7l-7.5 7.5L10 14Z'],
  ['docx-processing', page + 'M8 9h1.5M8 13h8M8 17h8'],
  ['xlsx-processing', windowFrame + 'M9 8.5V20m6-11.5V20M2.5 14.2h19'],
  ['pptx-processing', 'M2 4h20M3.5 4v11a1 1 0 0 0 1 1h15a1 1 0 0 0 1-1V4M12 16v2l-4 4m4-4 4 4M8 12l3-3 2 2 3-3'],
  ['pdf-processing', page + 'M14 14a3 3 0 1 1-6 0 3 3 0 0 1 6 0Zm-.8 2.2 2.3 2.3'],
  ['requirements-parsing', 'M9 4H6a2 2 0 0 0-2 2v13a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V6a2 2 0 0 0-2-2h-3M9 2h6v4H9ZM8 11l1 1 2-2m2.5 1H16m-8 5 1 1 2-2m2.5 1H16'],
  ['code-review', 'm7 6-5 5 5 5m10-10 5 5-2 2M14 4l-5 15m5-2 3 3 5-5'],
  ['tdd', 'M8 3h8m-6 0v6L4.2 18.4A1.7 1.7 0 0 0 5.6 21h12.8a1.7 1.7 0 0 0 1.4-2.6L14 9V3m-6.2 10h8.4M10 16.8h.01m3.5 1h.01'],
  ['log-diagnosis', 'M2 12h5l3-9 4 18 3-9h5'],
  ['setup-matt-pocock-skills', 'M3 6h4m4 0h10M3 12h10m4 0h4M3 18h4m4 0h10M11 6a2 2 0 1 1-4 0 2 2 0 0 1 4 0Zm6 6a2 2 0 1 1-4 0 2 2 0 0 1 4 0Zm-6 6a2 2 0 1 1-4 0 2 2 0 0 1 4 0Z'],
  ['ask-matt', 'M7 20v-9a5 5 0 0 1 5-5h8m-4-4 4 4-4 4M7 14h10m-4-4 4 4-4 4'],
  ['grilling', chat + 'M9.4 9a2.7 2.7 0 1 1 4.2 2.2c-1 .6-1.6.9-1.6 2m0 2.5h.01'],
  ['grill-me', chat + 'M8 11h.01m4 0h.01m4 0h.01'],
  ['grill-with-docs', chat + 'M8 9h8M8 13h5'],
  ['domain-modeling', 'm12 3 10 5-10 5L2 8l10-5Zm-10 9 10 5 10-5M2 16l10 5 10-5'],
  ['to-spec', page + 'M8 13h8M8 17h5M2 8h7L6 5m3 3-3 3'],
  ['to-tickets', 'M3 5h18v5a2 2 0 0 0 0 4v5H3v-5a2 2 0 0 0 0-4V5Zm12 0v3m0 3v2m0 3v3'],
  ['implement', windowFrame + 'm6.5 12 2.5 2.5L6.5 17m5.5 0h5'],
  ['implement-spec', 'M12 3v5m-8 4v-2a2 2 0 0 1 2-2h12a2 2 0 0 1 2 2v2m-8-4v4M2 15h4v5H2Zm8 0h4v5h-4Zm8 0h4v5h-4Z'],
  ['prototype', windowFrame + 'M8 8.5V20m3.5-8h6m-6 4H15'],
  ['research', 'M17 10a7 7 0 1 1-14 0 7 7 0 0 1 14 0Zm-2 5 6 6M6.5 10a3.5 3.5 0 0 1 3.5-3.5'],
  ['codebase-design', 'M12 6Q8 3 2.5 4.5v15Q8 18 12 21q4-3 9.5-1.5v-15Q16 3 12 6Zm0 0v15M6 9l3 .5M15 9.5l3-.5'],
  ['improve-codebase-architecture', 'M3 3h7v7H3Zm0 11h7v7H3ZM14 14h7v7h-7Zm0-4 7-7m-6 0h6v6'],
  ['diagnosing-bugs', 'M7 10a5 5 0 0 1 10 0v6a5 5 0 0 1-10 0Zm0 0h10m-5 0v11M8 6 6 3m10 3 2-3M7 11 3 8m4 6H2m5 3-4 3m14-9 4-3m-4 6h5m-5 3 4 3'],
  ['pr', 'M8 5a2 2 0 1 1-4 0 2 2 0 0 1 4 0ZM6 7v10m2 2a2 2 0 1 1-4 0 2 2 0 0 1 4 0Zm12 0a2 2 0 1 1-4 0 2 2 0 0 1 4 0Zm-2-2V9a4 4 0 0 0-4-4h-3m3-3-3 3 3 3'],
  ['retro', 'M3 4v5h5M3 9a9 9 0 1 1 .6 8M12 7v5l3 2'],
  ['triage', 'M3 4h18v2l-7 8v5l-4 2v-7L3 6Z'],
  ['wayfinder', 'm3 5 6-2 6 2 6-2v16l-6 2-6-2-6 2Zm6-2v16m6-14v16'],
  ['wizard', 'm3 18 13-13 3 3L6 21Zm9-9 3 3M6 3v5M3.5 5.5h5M18 14v7m-3.5-3.5h7'],
  ['handoff', 'M3 12h18m-5-5 5 5-5 5M9 4H5a2 2 0 0 0-2 2v2m0 8v2a2 2 0 0 0 2 2h4'],
  ['bom-check', 'm3 7 9-5 9 5-9 5-9-5Zm0 0v10l9 5V12m9-5v5m-6 6 2 2 5-5'],
  ['filesystem-mcp', 'M3 8.5V6a2 2 0 0 1 2-2h5l2 2h7a2 2 0 0 1 2 2v.5M3 9h18a1 1 0 0 1 1 1.1l-1.3 9a1 1 0 0 1-1 .9H4.3a1 1 0 0 1-1-.9l-1.3-9A1 1 0 0 1 3 9Z'],
])

/** Keep reviewed tool artwork intact, including when a published tool has a separate local name. */
export function SkillArtwork({ id, skillName, size = 42, fallback }: {
  id: string
  skillName?: string | undefined
  size?: number
  fallback?: ReactNode
}): ReactNode {
  const artwork = toolArtworkFor(id, skillName)
  const path = glyphs.get(id)
  const symbol = size < 32 ? size : size === 36 ? 21 : Math.round(size * .54)
  return <span className={clsx(css.mark, artwork && css.brand, artwork?.tone === 'dark' && css.dark,
    artwork && artwork.marks.length > 1 && css.group, size < 32 && css.inline, size === 36 && !artwork && css.compact)}
    style={{ width: size, height: size }} aria-hidden="true">
    {artwork ? artwork.marks.map(mark => <img key={mark} src={`/pair/connectors/${mark}`} alt="" />)
      : path ? <svg width={symbol} height={symbol} viewBox="0 0 24 24" fill="none" stroke="currentColor"
        strokeWidth="1.55" strokeLinecap="round" strokeLinejoin="round" focusable="false"><path d={path} /></svg>
        : fallback ?? <IconSkillOutlineRegular size={symbol} />}
  </span>
}
