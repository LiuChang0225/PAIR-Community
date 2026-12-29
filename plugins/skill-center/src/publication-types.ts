/** Reviewed publication identities and release records, independent of private installation state. @module */
import type { Branded } from '@deepseek-ai/dsh-brand'
import type { ContentCatalog, ContentItemId, EngineeringDomain, EngineeringStage } from './types.ts'

/** Canonical use-case identity, independent of delivery copies and UI cards. */
export type PublishedUseCaseId = Branded<'PairPublishedUseCaseId'>
/** Publisher-assigned entry identity within one use case. */
export type PublishedEntryId = Branded<'PairPublishedEntryId'>
/** Host-owned binding identity; catalog data cannot create its executable target. */
export type PublicationBindingId = Branded<'PairPublicationBindingId'>
/** Internal contributor identity; this record does not establish an account or authorization. */
export interface PublicationPerson { id: Branded<'PairPublicationPersonId'>
  name: string
  contact?: string | undefined }
/** Exact file bytes below a delivery root, using portable relative paths. */
export interface PublicationFile { path: string
  bytes: number
  sha256: string }
/** Required owning interface and optional features. */
export interface PublicationInterface { id: string
  major: number
  features: string[] }
/** Exact supported runtime target; no inferred version-range support. */
export interface PublicationTarget {
  pairVersion: string
  interfaces: PublicationInterface[]
  platform: { os: string
    arch: string }
}
/** One exact delivery and its reviewed authorship and compatibility. */
export interface PublishedItem {
  id: ContentItemId
  version: string
  name: string
  type: 'skill' | 'mcp' | 'web' | 'script' | 'plugin' | 'agent'
  domain: EngineeringDomain
  stage: EngineeringStage
  description: string
  attributionState: 'verified' | 'legacy-unverified'
  authors: PublicationPerson[]
  contributors: PublicationPerson[]
  maintainers: PublicationPerson[]
  upstream: { url: string
    version: string
    license: string }[]
  legacyImport?: { schemaVersion: 1
    catalogVersion: string
    itemId: ContentItemId } | undefined
  compatibility: { pairVersion: string
    interfaces: PublicationInterface[]
    platforms: PublicationTarget['platform'][]
    requires: ('node' | 'python')[] }
  delivery: { kind: 'files'
    root: string
    files: PublicationFile[] } | { kind: 'remote'
      url: string } | { kind: 'binding'
        id: PublicationBindingId
        sha256: string }
}
/** Reviewed invocation declaration; actual executors retain their own authorization and readiness checks. */
export type PublicationEntryTarget =
  | { kind: 'skill'
    name: string
    userInvocable: boolean
    modelInvocable: boolean }
  | { kind: 'mcp' }
  | { kind: 'web'
    url: string }
  | { kind: 'binding'
    bindingId: PublicationBindingId }
/** Bounded evidence for exact executable meaning, never a fleet-readiness claim. */
export interface PublicationEvidence {
  fingerprint: string
  target: PublicationTarget
  result: 'passed' | 'failed'
  scope: string
  checkedAt: string
  validUntil: string
  reference: string
  reviewer: PublicationPerson
}
/** Entry of a use case, referencing an exact delivery version. */
export interface PublishedEntry {
  id: PublishedEntryId
  itemId: ContentItemId
  itemVersion: string
  integration: { state: 'pending'
    reason: string } | { state: 'integrated'
      target: PublicationEntryTarget }
  technicalChecks: PublicationEvidence[]
}
/** Canonical task description shared by engineering discovery and release checks. */
export interface PublishedUseCase {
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
  entries: PublishedEntry[]
  businessReviews: (PublicationEvidence & { entryId: PublishedEntryId
    accepted: boolean })[]
}
/** Strict schema-2 source; the compatible schema-1 catalog is derived rather than independently authored. */
export interface PublishedCatalog { schemaVersion: 2
  version: string
  items: PublishedItem[]
  useCases: PublishedUseCase[] }
/** Byte-checked package input, not installation, execution, signing or publisher authentication. */
export interface ReleaseManifest {
  schemaVersion: 1
  stage: 'candidate'
  catalogVersion: string
  catalogSha256: string
  reviewRef: string
  checkedAt: string
  target: PublicationTarget
  /** Required carrier behavior; actual installation/upgrade acceptance belongs to the packaging owner. */
  selectionPolicy: { existingSelections: 'preserve'; newOptionalItems: 'uninstalled'; privateData: 'preserve' }
  items: { id: ContentItemId
    version: string
    fingerprint: string
    delivery: PublishedItem['delivery']
    legacyProjected: boolean }[]
  entries: { useCaseId: PublishedUseCaseId
    entryId: PublishedEntryId
    itemId: ContentItemId
    fingerprint: string
    technicalPassed: boolean
    businessValidated: boolean }[]
}
/** Fully checked source and its generated installation projection. */
export interface PreparedRelease { catalog: PublishedCatalog
  manifest: ReleaseManifest
  legacyCatalog: ContentCatalog }
/** Explicit file limits and runtime input for one release check. */
export interface PrepareReleaseOptions { root: string
  target: PublicationTarget
  at: string
  reviewRef: string
  limits: { maxFiles: number
    maxBytes: number } }
/** Stable expected release-check failures. */
export type PublicationProblem = 'invalid-publication' | 'incompatible' | 'resource-mismatch' | 'unverified-recommendation'
