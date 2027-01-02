import type { Context } from '@deepseek-ai/cordis'
import type { SessionHeader,SessionEvent } from '@deepseek-ai/dsh-session'
import type { SessionPersistence, SessionHandle } from '@deepseek-ai/dsh-session-persistence'
import type { EngineBinding,EngineBindingV1 } from './index.mjs'
import type { ReceiptQualification, ReceiptWriter,NativeProjection } from './receipt.mjs'
export type { ReceiptQualification,ReceiptPermit,ReceiptProjection,ReceiptEntryInput,MixedReceiptWriter } from './receipt.mjs'
export type SessionOwner = Readonly<{kind:'legacy-v4';id:string}|{kind:'v5';id:string;binding:EngineBinding}>
export type ExpectedOwner = Readonly<{kind:'legacy-v4-pi-only';id:string}|{kind:'v5';id:string;binding:EngineBinding}>
export interface OwnerObservation {
  readonly owner:SessionOwner
  readonly header:Readonly<SessionHeader>
  readonly revision:string
  readonly tornTailBytes?:number
  readonly hostReceiptSchema?:1|2
}
export interface OwnedWriter {readonly owner:SessionOwner;readonly handle:SessionHandle}
export interface ReceiptOwnedWriter {readonly owner:SessionOwner;readonly handle:ReceiptWriter}
interface Options {readonly signal?:AbortSignal}
interface ProviderPreviewLease {
 readonly contractVersion?:2|3
 readonly sdkSessionId:string
 readonly hostSessionId:string
 readonly route:Readonly<{provider:string;model:string;wireApi:'openai-completions'|'openai-responses'|'host-native';revision:string;generalText?:true}>
 readonly signal:AbortSignal
 assertCurrentNow(signal?:AbortSignal):void
 assertUsable(signal?:AbortSignal):Promise<void>
}
interface PublicationOptions extends Options {readonly previewLease?:ProviderPreviewLease}
import type {NativePublicationClaim,NativePublicationOwner} from './native-publication.mjs'
export type {NativePublicationClaim,CommittedNativeEvents,CommittedNativeBatch,NativePublicationOwner} from './native-publication.mjs'
export function takeNativePublicationOwner(claim:NativePublicationClaim,expectedPersistence:SessionPersistence):NativePublicationOwner
export function releaseNativePublicationClaim(claim:NativePublicationClaim,expectedPersistence:SessionPersistence):Promise<void>
export interface VersionedSessionOwner extends SessionPersistence {
  readonly permissionBootstrapRequired:boolean
  readonly providerTextPreviewEnabled:boolean
  readonly providerGeneralTextEnabled:boolean
  readonly providerNativeContextEnabled:boolean
  readonly providerNativeSystemEnabled:boolean
 readonly providerNativeSystemToolsEnabled?:boolean
 readonly providerNativeSystemToolErrorsEnabled?:boolean
  readonly nativeToolFixtureEnabled:boolean
  readonly nativeApprovalFixtureEnabled:boolean
  readonly providerGeneralToolsEnabled:boolean
  initializeNativePermission(claim:NativePublicationClaim,options?:Options):Promise<void>
  createNativePublication(header:SessionHeader,binding:EngineBinding,options?:PublicationOptions):Promise<NativePublicationClaim>
  openNativePublication(observation:OwnerObservation,expected:ExpectedOwner,options?:PublicationOptions):Promise<NativePublicationClaim>
  resolveOwner(id:string,options?:Options):Promise<OwnerObservation>
  readBoundNativeProjection(id:string,options?:Options&{readonly settleReceipt?:true}):Promise<Readonly<NativeProjection&{header:Readonly<SessionHeader>;engineBinding:Readonly<EngineBinding>;ownerRevision?:string}>>
  createOwnedV5(header:SessionHeader,binding:EngineBindingV1,options?:Options):Promise<OwnedWriter>
  createReceiptV5(header:SessionHeader,binding:EngineBindingV1,options?:Options):Promise<ReceiptOwnedWriter>
  openReceiptWriter(observation:OwnerObservation,expected:ExpectedOwner,options?:Options):Promise<ReceiptOwnedWriter>
  openOwnedWriter(observation:OwnerObservation,expected:ExpectedOwner,options?:Options&{readonly recoverIncompleteTail?:boolean}):Promise<OwnedWriter>
}
export function createVersionedSessionOwner(ctx:Context,profileRoot:string,options?:{readonly receiptQualification?:ReceiptQualification;readonly legacyCompression?:'none'|'zstd'}):Promise<{readonly service:VersionedSessionOwner;readonly mixedQualification:boolean;activate():void;close():Promise<void>}>

export function isGeneralApprovalNativeEvent(event:SessionEvent):boolean
export function isGeneralToolNativeEvent(event:SessionEvent,allowError?:boolean):boolean
export function isSyntheticApprovalNativeEvent(event:SessionEvent):boolean
export function isSyntheticToolNativeEvent(event:SessionEvent):boolean
export const fixtureToolName:'pair_read_fixture'
export const fixtureApprovalReason:'C218 fixture requires explicit owner approval'
export const fixtureToolText:string
