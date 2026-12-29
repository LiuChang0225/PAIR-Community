/** Browser-safe schema-1 publication fields and parsing shared by Host and Client. @module */
import { z } from 'zod'
import type { ContentCatalog, ContentItemId } from './types.ts'

/** Schema-1 content identity shared with private installation records. */
export const legacyItemId = z.string().regex(/^[a-z0-9]+(?:-[a-z0-9]+)*$/).max(96).transform(value => value as ContentItemId)
/** Schema-1 bounded text shared by publication and installation configuration. */
export const legacyText = z.string().min(1).max(4096)
/** Schema-1 content versions shared with committed installation records. */
export const legacyVersion = z.string().regex(/^\d+\.\d+\.\d+(?:-[\w.-]+)?(?:\+[\w.-]+)?$/)

/** HTTP addresses exclude embedded credentials. */
export const contentHttpUrl = z.url().refine((value) => {
  const url = new URL(value)
  return (url.protocol === 'http:' || url.protocol === 'https:') && url.username === '' && url.password === ''
})

/** Publication fields reused by the Host's installation and snapshot validators. */
export const contentItemShape = {
  id: legacyItemId, name: legacyText, type: z.enum(['skill', 'mcp', 'agent', 'script']),
  integrationAuthor: z.string().max(4096).optional(),
  domain: z.enum(['SYS', 'SWE', 'MEE', 'EEE', 'SUP', 'MAN', 'GEN']),
  stage: z.enum([
    'requirement-analysis', 'architecture-design', 'detailed-design', 'implementation',
    'unit-verification', 'integration-verification', 'acceptance', 'general',
  ]),
  version: legacyVersion, owner: legacyText, authors: z.array(legacyText.trim().min(1)).min(1).max(64).optional(), description: legacyText,
  install: z.object({ kind: z.enum(['file', 'http']), path: legacyText }).strict(),
  source: contentHttpUrl.optional(), requires: z.array(z.enum(['python', 'node'])).optional(), tags: z.array(legacyText).max(64).optional(),
}

/** Validate a complete publication before any content generation can be committed.
 * @param value - Parsed publication JSON.
 * @returns The validated schema-version 1 catalog.
 */
export function parseCatalog(value: unknown): ContentCatalog {
  const catalog = z.object({ schemaVersion: z.literal(1), version: legacyVersion,
    items: z.array(z.object(contentItemShape).strict()).max(5000) }).strict().parse(value)
  if (new Set(catalog.items.map(entry => entry.id)).size !== catalog.items.length) throw new Error('duplicate content item')
  for (const entry of catalog.items) {
    if (entry.install.kind !== 'http') continue
    if (entry.type !== 'mcp') throw new Error('invalid remote content')
    contentHttpUrl.parse(entry.install.path)
  }
  return catalog
}
