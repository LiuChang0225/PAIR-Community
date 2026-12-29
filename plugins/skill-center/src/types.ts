/** Published engineering content and local installation views shared by Host and Client. @module */
import type { Branded } from '@deepseek-ai/dsh-brand'
import type { CredentialRef } from '@deepseek-ai/dsh-credentials/types'
import type { PublicationTarget, PublishedEntryId, PublishedUseCaseId } from './publication-types.ts'

/** Stable identity assigned by the approved content publisher. */
export type ContentItemId = Branded<'PairContentItemId'>
/** Stable identity of one runtime application contribution. */
export type PairApplicationId = Branded<'PairApplicationId'>
/** Workbench availability reported by an application's own running service. */
export type PairApplicationStatus = 'starting' | 'ready' | 'unavailable'
/** Result of asking the Client layout to show an application's native panel. */
export type PairApplicationOpenResult = 'opened' | 'missing'
/** Native main-panel key carrying the layout Client's `MainPanelId` brand across Host and Client metadata. */
export type PairApplicationPanelId = Branded<'MainPanelId'>
/** Display metadata supplied by an enabled application plugin for discovery. */
export interface PairApplicationMetadata {
  /** Stable contributor-owned identity; the service brands it for views. */
  id: string
  name: { en: string; zh: string }
  description: { en: string; zh: string }
  domain: EngineeringDomain
  stage: EngineeringStage
  version: string
  /** Maintainer, independent of integration and original authors. */
  owner: string
  /** Integration credit supplied by the contributor; never inferred from maintainer or source. */
  integrationAuthor: string
  /** Original application authors only when actually supplied. */
  authors?: string[] | undefined
  /** Key of the native main panel that hosts the application workbench. */
  panelId: PairApplicationPanelId
}
/** One registered application joined with its current workbench availability. */
export interface PairApplicationView extends Omit<PairApplicationMetadata, 'id'> {
  id: PairApplicationId
  status: PairApplicationStatus
}
/** Secret-free runtime application discovery state. */
export interface PairApplicationList {
  applications: PairApplicationView[]
}
/** Engineering domain used by the PAIR content catalog. */
export type EngineeringDomain = 'SYS' | 'SWE' | 'MEE' | 'EEE' | 'SUP' | 'MAN' | 'GEN'
/** Cross-domain engineering stage; general content remains independently discoverable. */
export type EngineeringStage = 'requirement-analysis' | 'architecture-design' | 'detailed-design' | 'implementation' | 'unit-verification' | 'integration-verification' | 'acceptance' | 'general'
/** Approved entry in pair-content's schema-version 1 publication. */
export interface ContentItem {
  id: ContentItemId
  name: string
  type: 'skill' | 'mcp' | 'agent' | 'script'
  domain: EngineeringDomain
  stage: EngineeringStage
  version: string
  owner: string
  /** Original authors recorded by the publisher; not an integration credit inferred from the maintainer. */
  authors?: string[] | undefined
  /** Optional declared internal integration credit, separate from maintainer/source and identity verification. */
  integrationAuthor?: string | undefined
  description: string
  install: { kind: 'file' | 'http'; path: string }
  source?: string | undefined
  requires?: ('python' | 'node')[] | undefined
  tags?: string[] | undefined
  /** Added on this computer from a local directory, single SKILL.md or creation form; never a published record. */
  local?: true | undefined
}
/** Immutable approved publication loaded from a local content pack. */
export interface ContentCatalog {
  schemaVersion: 1
  version: string
  items: ContentItem[]
}
/** Deployment paths and limits; installation state lives outside the published content. */
export interface Config {
  /** Absolute directory containing the approved schema-version 1 publication. */
  contentRoot: string
  /** Private installation directory owned by one running Host. */
  dataDir: string
  /** Absolute platform default root authorized for empty initialization; a different contentRoot remains read-only. */
  initializeEmptyCatalogAt?: string
  /** Legacy explicit executable probe for non-document user/catalog Python
   * dependencies. Shared built-in document Skills use pairDocumentRuntime. */
  pythonCommand?: string
  /** Maximum runtime-probe duration in milliseconds. */
  runtimeProbeTimeoutMs?: number
  /** Maximum bytes of the complete published catalog JSON. */
  maxCatalogBytes?: number
  /** Maximum bytes of one complete management action JSON. */
  maxRequestBytes?: number
  /** Maximum bytes of a complete state record or HTTP snapshot. */
  maxResultBytes?: number
  /** Maximum total copied resource bytes for one Skill. */
  maxSkillBytes?: number
  /** Maximum resource-file count for one Skill. */
  maxSkillFiles?: number
  /** Browser polling interval in milliseconds while the management page is visible. */
  refreshIntervalMs?: number
  /** Maximum duration in milliseconds for one MCP tool invocation. */
  mcpToolCallTimeoutMs?: number
  /** Import formerly mounted Skills once, only when no local state file exists. */
  adoptExistingSkills?: boolean
}
/** Machine-readable reason shown through the receiving Client's dictionary. */
export type SkillCenterProblem = 'catalog-unavailable' | 'catalog-invalid' | 'state-invalid' | 'not-found' | 'unsupported' | 'resource-missing' | 'resource-invalid' | 'runtime-missing' | 'setup-required' | 'directory-relative' | 'directory-missing' | 'directory-not-directory' | 'directory-unreadable' | 'connection-failed' | 'connection-lost' | 'shutdown-unconfirmed' | 'skill-conflict' | 'operation-failed' | 'stopping'
/** User-configured connection, with secrets held by the credential service. */
export type ConnectorConfig =
  | { transport: 'filesystem'; directory: string }
  | { transport: 'stdio'; command: string; args: string[]; cwd: string }
  | { transport: 'streamable-http'; url: string; headerName: string; credentialConfigured?: boolean | undefined }
/** Installed version and selection restored on application restart. */
export interface Installation {
  id: ContentItemId
  version: string
  enabled: boolean
  installedAt: string
  item?: ContentItem | undefined
  resourceKey?: string | undefined
  skillName?: string | undefined
  invocation?: { modelInvocable: boolean; userInvocable: boolean } | undefined
  connector?: ConnectorConfig | undefined
  credentialRef?: CredentialRef | undefined
  /** Digest of the accepted local-add request for safe retry after an unknown response. */
  localRequestKey?: string | undefined
}
/** Local content selection, validated before any capability is mounted. */
export interface InstallationState {
  schemaVersion: 1
  installations: Installation[]
}
/** Form declared by a canonical schema-2 delivery. */
export type CapabilityForm = 'skill' | 'mcp' | 'web' | 'script' | 'plugin' | 'agent'
/** Bounded reviewed evidence recorded in the canonical publication. */
export interface DiscoveryEvidence {
  fingerprint: string
  target: PublicationTarget
  result: 'passed' | 'failed'
  scope: string
  checkedAt: string
  validUntil: string
  reference: string
  reviewer: string
}
/** One canonical delivery entry and its recorded evidence. */
export interface DiscoveryEntry {
  id: PublishedEntryId
  itemId: ContentItemId
  itemVersion: string
  form: CapabilityForm
  integration: 'pending' | 'integrated'
  targetKind?: 'skill' | 'mcp' | 'web' | 'binding' | undefined
  /** Declared registry name for an integrated Skill or MCP target. */
  targetName?: string | undefined
  fingerprint: string
  launch: 'catalog-form' | 'requires-binding' | 'unsupported'
  evidenceTarget: PublicationTarget
  runtimeMatched: boolean
  evaluatedAt: string
  technicalCurrent: boolean
  businessValidated: boolean
  technical: DiscoveryEvidence[]
  business: (DiscoveryEvidence & { accepted: boolean })[]
}
/** Canonical task definition from the reviewed publication. */
export interface DiscoveryUseCase {
  id: PublishedUseCaseId
  definitionVersion: string
  title: string
  summary: string
  inputs: string[]
  outputs: string[]
  scope: string[]
  usage: string
  lifecycle: 'active' | 'retired'
  maturity: 'trial' | 'recommended'
  entries: DiscoveryEntry[]
}
/** Canonical delivery metadata, including forms that cannot be installed locally. */
export interface DiscoveryItem {
  id: ContentItemId
  name: string
  type: CapabilityForm
  domain: EngineeringDomain
  stage: EngineeringStage
  version: string
  description: string
  attributionState: 'verified' | 'legacy-unverified'
  authors: string[]
  contributors: string[]
  maintainers: string[]
  upstream: { url: string; version: string; license: string }[]
  delivery: 'files' | 'remote' | 'binding'
  install?: { kind: 'file' | 'http'; path: string } | undefined
  installable: boolean
  useCaseIds: PublishedUseCaseId[]
}
/** Read-only canonical discovery data; absence means the source is a legacy schema-1 catalog. */
export interface DiscoveryProjection {
  source: 'schema-2'
  version: string
  items: DiscoveryItem[]
  useCases: DiscoveryUseCase[]
}
/** One publication entry joined with committed installation and live readiness. */
export interface ContentItemView extends ContentItem {
  installation?: Installation | undefined
  readiness: 'uninstalled' | 'disabled' | 'ready' | 'setup-required' | 'connecting' | 'error' | 'unsupported'
  problem?: SkillCenterProblem | undefined
  toolCount: number
  updateAvailable: boolean
  /** Actual MCP tool namespace used when preparing a task for this connector. */
  serverName?: string | undefined
}
/** Authenticated, secret-free state of the engineering skill center. */
export interface SkillCenterSnapshot {
  catalogVersion: string | null
  items: ContentItemView[]
  /** Canonical schema-2 discovery data; omitted for legacy schema-1 catalogs. */
  discovery?: DiscoveryProjection | undefined
  problem?: SkillCenterProblem | undefined
  refreshIntervalMs: number
}
/** Local Skill source accepted by the add operation. */
export type AddSkillSource =
  | { kind: 'directory'; directory: string }
  | { kind: 'file'; content: string }
  | { kind: 'create'; name: string; skillName: string; description: string; instructions: string }

/** Supported actions; installation and enablement are separate durable decisions. */
export type SkillCenterAction =
  | { action: 'create-connector'; id: ContentItemId; name: string; description: string; author: string; owner: string }
  | { action: 'add-skill'; id: ContentItemId; author: string; source: AddSkillSource }
  | { action: 'install' | 'uninstall'; id: ContentItemId }
  | { action: 'enable'; id: ContentItemId; enabled: boolean }
  | { action: 'configure'; id: ContentItemId; connector: ConnectorConfig; secret?: string | undefined }
  | { action: 'refresh' }
/** HTTP response for a rejected operation; its fields never contain credentials. */
export interface SkillCenterFailure {
  problem: SkillCenterProblem
}

export type { PublishedCatalog, PublishedUseCase, PublishedItem, PublishedEntry, PublishedUseCaseId, PublishedEntryId, PublicationPerson, PublicationBindingId, PublicationTarget, PublicationInterface, PublicationFile, PublicationEvidence, PrepareReleaseOptions, PreparedRelease, ReleaseManifest, PublicationProblem } from './publication-types.ts'
