import type { Context } from '@deepseek-ai/cordis'
export const METADATA_GENERATION: 5
export const METADATA_BACKEND: 'pair-session-metadata-v5'
export class SessionMetadataError extends Error { readonly code: string; constructor(code:string) }
/** Host-owned native profile lease; previously shipped old binaries do not honor it. */
export interface MetadataLease { release(): Promise<void> }
export interface MetadataPlan { readonly activationId:string; readonly snapshotSha256:string; readonly resuming:boolean }
export interface PreparedMetadata { readonly activationId:string }
export interface MetadataActivation { readonly activationId:string; readonly generation:5 }
/** Backend identity and actual validated current native inventory, not an authorization grant. */
export interface NativeLegacyInventory {
  readonly persistenceId: string | undefined
  list(): Promise<readonly { readonly header: { readonly id:string; readonly version:number } }[]>
}
export interface DomainConfig { backend: string; routes?: Record<string,string> }
export function requestNativeMetadataLeaseRelease(token:MetadataLease):Promise<void>
export function inspectNativeSessionHostProfile(root:string):Promise<Readonly<{kind:'legacy';generation:4}|{kind:'versioned';generation:5;activationId:string}>>
export function assertCompatibleMetadataProfile(root:string,supportedGeneration:4|5):Promise<4|5>
export function acquireMetadataLease(root:string):Promise<MetadataLease>
export function planMetadataActivation(token:MetadataLease,persistence:NativeLegacyInventory):Promise<MetadataPlan>
export function stageMetadataActivation(token:MetadataLease,plan:MetadataPlan):Promise<PreparedMetadata>
export function cancelPreparedMetadataActivation(token:MetadataLease,staged:PreparedMetadata):Promise<Readonly<{activationId:string;generation:4;cancelled:true}>>
export function commitMetadataActivation(token:MetadataLease,staged:PreparedMetadata):Promise<MetadataActivation>
export function mountSessionMetadataBackend(ctx:Context,token:MetadataLease,domainConfig:DomainConfig):Promise<{backend:'json';routes:Record<string,string>}>

/** Private B2.1e explicit V5 root activation, separate from the old metadata guard. */
export interface PreparedVersionedSessionRoot { readonly activationId:string; readonly resuming:boolean }
export function stageVersionedSessionRoot(token:MetadataLease):Promise<PreparedVersionedSessionRoot>
export function commitVersionedSessionRoot(token:MetadataLease,staged:PreparedVersionedSessionRoot):Promise<MetadataActivation>
export function mountVersionedSessionOwner(ctx:Context,token:MetadataLease,options?:{readonly receiptQualification?:import('@pair/session-authority/owner').ReceiptQualification;readonly legacyCompression?:'none'|'zstd'}):Promise<import('@pair/session-authority/owner').VersionedSessionOwner>
