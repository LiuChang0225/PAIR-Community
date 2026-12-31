/** Lower Store-facing contract of the one actual native publication owner.
 * Runtime exports resolve to the existing owner.mjs and its original WeakMap. */
import type { SessionHeader, SessionEvent } from '@deepseek-ai/dsh-session'
import type { EngineBinding } from './index.mjs'
import type { ReceiptPermit,ReceiptProjection,ReceiptEntryInput,NativeProjection,NativeTitleMode } from './receipt.mjs'
export type { ReceiptQualification,ReceiptPermit,ReceiptProjection,ReceiptEntryInput,MixedReceiptWriter } from './receipt.mjs'
interface Options {readonly signal?:AbortSignal}
declare const publicationCapability:unique symbol
/** Runtime authenticity comes from the actual mounted owner's WeakMap. */
export interface NativePublicationClaim {readonly [publicationCapability]:true}
export interface CommittedNativeEvents {
  readonly sessionId:string
  readonly generation:string
  readonly headerSha256:string
  readonly revision:string
  readonly firstSeq:number
  readonly events:readonly SessionEvent[]
}
export interface CommittedNativeBatch extends CommittedNativeEvents { readonly receipt:ReceiptProjection }
export interface NativePublicationOwner {
  readonly header:Readonly<SessionHeader>
  readonly engineBinding:Readonly<EngineBinding>
  readonly hostReceiptSchema:1|2
  readonly nativeToolFixtureEnabled:boolean
  readonly nativeApprovalFixtureEnabled:boolean
  readonly providerGeneralToolsEnabled:boolean
  readonly providerNativeSystemEnabled:boolean
 readonly providerNativeSystemToolsEnabled?:boolean
 readonly providerNativeSystemToolErrorsEnabled?:boolean
  available():boolean
  onBeforeClose(callback:()=>Promise<void>):void
  onTerminated(callback:()=>void):void
  beginAttempt(kind:'dispatch-intent',options?:Options):Promise<Readonly<ReceiptProjection&{readonly permit:ReceiptPermit}>>
  beginAttempt(kind:'no-send-confirmed',options?:Options):Promise<ReceiptProjection>
  appendReceipt(permit:ReceiptPermit,revision:string,entry:ReceiptEntryInput,terminalEventId?:string,options?:Options):Promise<ReceiptProjection>
  nativeProjection(options?:Options&{readonly settleReceipt?:true}):Promise<NativeProjection>
  receiptProjections(options?:Options):Promise<readonly ReceiptProjection[]>
  commitNativeTitle(event:SessionEvent,mode:NativeTitleMode,previousTitleSeq:number|null,terminalAttemptId:string|null,publish:(committed:CommittedNativeEvents)=>void,options?:Options):Promise<void>
  commitNativeBatch(permit:ReceiptPermit,revision:string,events:readonly SessionEvent[],publish:(committed:CommittedNativeBatch)=>void,options?:Options):Promise<ReceiptProjection>
  flush(options?:Options):Promise<void>
  close():Promise<void>
}
// Store does not depend on persistence operations; the actual owner validates
// this exact native service object against its original one-shot claim.
export function takeNativePublicationOwner(claim:NativePublicationClaim,expectedPersistence:object):NativePublicationOwner
export function releaseNativePublicationClaim(claim:NativePublicationClaim,expectedPersistence:object):Promise<void>
export function isGeneralApprovalNativeEvent(event:SessionEvent):boolean
export function isGeneralToolNativeEvent(event:SessionEvent,allowError?:boolean):boolean
export function isSyntheticApprovalNativeEvent(event:SessionEvent):boolean
export function isSyntheticToolNativeEvent(event:SessionEvent):boolean
