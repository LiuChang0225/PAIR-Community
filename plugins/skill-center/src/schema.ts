/** Validation of publisher, durable-file and HTTP inputs without evaluating source code. @module */
import { z } from 'zod'
import { contentHttpUrl as httpUrl, contentItemShape, parseCatalog as parsePublication,
  legacyItemId as id, legacyText as text, legacyVersion as version } from './catalog-schema.ts'
import type { CredentialRef } from '@deepseek-ai/dsh-credentials/types'
import type { ContentCatalog, InstallationState, PairApplicationId, PairApplicationList, PairApplicationPanelId, SkillCenterAction, SkillCenterSnapshot } from './types.ts'
import type { PublishedEntryId, PublishedUseCaseId } from './publication-types.ts'

const problem = z.enum(['catalog-unavailable', 'catalog-invalid', 'state-invalid', 'not-found', 'unsupported', 'resource-missing', 'resource-invalid', 'runtime-missing', 'setup-required', 'directory-relative', 'directory-missing', 'directory-not-directory', 'directory-unreadable', 'connection-failed', 'connection-lost', 'shutdown-unconfirmed', 'skill-conflict', 'operation-failed', 'stopping'])
const connector = z.discriminatedUnion('transport', [
  z.object({ transport: z.literal('filesystem'), directory: text }).strict(),
  z.object({ transport: z.literal('stdio'), command: text, args: z.array(z.string().max(4096)).max(128), cwd: text }).strict(),
  z.object({ transport: z.literal('streamable-http'), url: httpUrl, headerName: z.string().regex(/^[A-Za-z][A-Za-z0-9-]*$/).max(128), credentialConfigured: z.boolean().optional() }).strict(),
])
const item = z.object({ ...contentItemShape, local: z.literal(true).optional() }).strict()
const localized = z.object({ en: text, zh: text }).strict()
const applicationKey = z.string().regex(/^[a-z0-9]+(?:-[a-z0-9]+)*$/).max(96)
const applicationId = applicationKey.transform(value => value as PairApplicationId)
const applicationPanelId = applicationKey.transform(value => value as PairApplicationPanelId)
const application = z.object({
  id: applicationId, name: localized, description: localized,
  domain: z.enum(['SYS', 'SWE', 'MEE', 'EEE', 'SUP', 'MAN', 'GEN']), stage: z.enum(['requirement-analysis', 'architecture-design', 'detailed-design', 'implementation', 'unit-verification', 'integration-verification', 'acceptance', 'general']),
  version, owner: text, integrationAuthor: text, authors: z.array(text).max(64).optional(), panelId: applicationPanelId,
  status: z.enum(['starting', 'ready', 'unavailable']),
}).strict()
const installation = z.object({
  id, version, enabled: z.boolean(), installedAt: text,
  item: item.optional(), resourceKey: z.string().regex(/^[a-f0-9]{64}$/).optional(),
  skillName: z.string().regex(/^[a-z0-9]+(?:-[a-z0-9]+)*$/).optional(), connector: connector.optional(),
  invocation: z.object({ modelInvocable: z.boolean(), userInvocable: z.boolean() }).strict().optional(),
  localRequestKey: z.string().regex(/^[a-f0-9]{64}$/).optional(),
  credentialRef: z.string().regex(/^PAIR_MCP_[A-F0-9]{24}_[A-F0-9]{24}$/).transform(value => value as CredentialRef).optional(),
}).strict()
const identifier = z.string().regex(/^[a-z0-9]+(?:-[a-z0-9]+)*$/).max(96)
const publishedEntryId = identifier.transform(value => value as PublishedEntryId)
const publishedUseCaseId = identifier.transform(value => value as PublishedUseCaseId)
const evidenceTarget = z.object({ pairVersion: version,
  interfaces: z.array(z.object({ id: identifier, major: z.number().int().positive(), features: z.array(identifier) }).strict()),
  platform: z.object({ os: identifier, arch: identifier }).strict() }).strict()
const discoveryEvidence = z.object({
  fingerprint: z.string().regex(/^[a-f0-9]{64}$/), target: evidenceTarget,
  result: z.enum(['passed', 'failed']), scope: text, checkedAt: text, validUntil: text, reference: text, reviewer: text,
}).strict()
const discoveryEntry = z.object({
  id: publishedEntryId, itemId: id, itemVersion: version, form: z.enum(['skill', 'mcp', 'web', 'script', 'plugin', 'agent']),
  integration: z.enum(['pending', 'integrated']),
  targetKind: z.enum(['skill', 'mcp', 'web', 'binding']).optional(), targetName: text.optional(),
  fingerprint: z.string().regex(/^[a-f0-9]{64}$/), evidenceTarget, runtimeMatched: z.boolean(), evaluatedAt: text,
  technicalCurrent: z.boolean(), businessValidated: z.boolean(),
  launch: z.enum(['catalog-form', 'requires-binding', 'unsupported']),
  technical: z.array(discoveryEvidence),
  business: z.array(discoveryEvidence.extend({ accepted: z.boolean() }).strict()),
}).strict()
const discovery = z.object({
  source: z.literal('schema-2'), version,
  items: z.array(z.object({
    id, name: text, type: z.enum(['skill', 'mcp', 'web', 'script', 'plugin', 'agent']),
    domain: z.enum(['SYS', 'SWE', 'MEE', 'EEE', 'SUP', 'MAN', 'GEN']),
    stage: z.enum(['requirement-analysis', 'architecture-design', 'detailed-design', 'implementation',
      'unit-verification', 'integration-verification', 'acceptance', 'general']),
    version, description: text, attributionState: z.enum(['verified', 'legacy-unverified']),
    authors: z.array(text), contributors: z.array(text), maintainers: z.array(text),
    upstream: z.array(z.object({ url: httpUrl, version: text, license: text }).strict()),
    delivery: z.enum(['files', 'remote', 'binding']),
    install: z.object({ kind: z.enum(['file', 'http']), path: text }).strict().optional(), installable: z.boolean(),
    useCaseIds: z.array(publishedUseCaseId),
  }).strict()).max(5000),
  useCases: z.array(z.object({
    id: publishedUseCaseId, definitionVersion: version, title: text, summary: text,
    inputs: z.array(text), outputs: z.array(text), scope: z.array(text), usage: text,
    lifecycle: z.enum(['active', 'retired']), maturity: z.enum(['trial', 'recommended']),
    entries: z.array(discoveryEntry),
  }).strict()).max(5000),
}).strict()

/** Validate the publication through the shared plain-Node parser.
 * @param value - Parsed publication JSON.
 * @returns The validated schema-version 1 catalog.
 */
export function parseCatalog(value: unknown): ContentCatalog {
  return parsePublication(value)
}

/** Validate private installation records before restoring any capability.
 * @param value - Parsed state file.
 * @returns The complete validated local selection.
 */
export function parseInstallations(value: unknown): InstallationState {
  const state = z.object({ schemaVersion: z.literal(1), installations: z.array(installation).max(5000) }).strict().parse(value)
  if (new Set(state.installations.map(entry => entry.id)).size !== state.installations.length) throw new Error('duplicate installation')
  return state
}

/** Validate a browser action at the authenticated HTTP entry.
 * @param value - Parsed request JSON.
 * @returns One supported action.
 */
export function parseAction(value: unknown): SkillCenterAction {
  return z.discriminatedUnion('action', [
    z.object({ action: z.literal('create-connector'), id: id.refine(value => /^local-connector-[a-f0-9-]{36}$/.test(value)),
      name: text.trim().min(1), description: text.trim().min(1), author: text.trim().min(1), owner: text.trim().min(1) }).strict(),
    z.object({ action: z.literal('add-skill'), id: id.refine(value => /^local-skill-[a-f0-9-]{36}$/.test(value)),
      author: text.trim().min(1), source: z.discriminatedUnion('kind', [
        z.object({ kind: z.literal('directory'), directory: text }).strict(),
        z.object({ kind: z.literal('file'), content: z.string().min(1) }).strict(),
        z.object({ kind: z.literal('create'), name: text.trim().min(1),
          skillName: z.string().regex(/^[a-z0-9]+(?:-[a-z0-9]+)*$/).max(96),
          description: text.trim().min(1), instructions: z.string().min(1) }).strict(),
      ]) }).strict(),
    z.object({ action: z.literal('install'), id }).strict(),
    z.object({ action: z.literal('uninstall'), id }).strict(),
    z.object({ action: z.literal('enable'), id, enabled: z.boolean() }).strict(),
    z.object({ action: z.literal('configure'), id, connector, secret: z.string().max(16384).optional() }).strict(),
    z.object({ action: z.literal('refresh') }).strict(),
  ]).parse(value)
}

/** Validate the bounded runtime application discovery response.
 * @param value - Parsed HTTP response JSON.
 * @returns Secret-free application metadata and workbench availability.
 */
export function parseApplications(value: unknown): PairApplicationList {
  return z.object({ applications: z.array(application).max(1000) }).strict().parse(value)
}

/** Validate Host responses before the browser can present readiness or configuration.
 * @param value - Parsed HTTP response JSON.
 * @returns Secret-free authoritative state.
 */
export function parseSnapshot(value: unknown): SkillCenterSnapshot {
  return z.object({
    catalogVersion: version.nullable(), refreshIntervalMs: z.number().int().positive(), problem: problem.optional(),
    discovery: discovery.optional(),
    items: z.array(item.extend({ installation: installation.optional(), readiness: z.enum(['uninstalled', 'disabled', 'ready', 'setup-required', 'connecting', 'error', 'unsupported']), problem: problem.optional(), toolCount: z.number().int().nonnegative(), updateAvailable: z.boolean(), serverName: z.string().regex(/^[A-Za-z0-9_-]{1,32}$/).optional() }).strict()).max(5000),
  }).strict().parse(value)
}
