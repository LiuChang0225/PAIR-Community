/** Private qualification-only contract; no SDK dependency or dispatch API. */
import type { SessionHeader, SessionEvent } from '@deepseek-ai/dsh-session'
import type { EngineBinding } from './index.mjs'
import type { HostEntry, ReceiptScope, ReceiptDecision, reconcileReceipts } from '../../agent-factory/copilot-engine/src/reconcile-receipts.mjs'
export interface ReceiptQualification {
  readonly schema:1|2
  readonly qualification:'C25a-synthetic-receipt-only'|'C25b-synthetic-mixed'|'C214-synthetic-mixed-control'|'C216-synthetic-mixed-control-tool'|'C218-synthetic-mixed-control-tool-approval'|'C226b2-provider-text-preview'|'C226b4-provider-general-text'|'C-provider-general-tools'|'C-provider-native-context'|'C-provider-native-system'|'C-provider-native-system-tools'|'C-provider-native-system-tool-errors'
  readonly reconcileReceipts:typeof reconcileReceipts
}
export type ReceiptEntryInput<T extends HostEntry=HostEntry> = T extends HostEntry ? Omit<T,'seq'> : never
export interface ReceiptRow {
  readonly type:'pair/required-receipt'
  readonly schema:1
  readonly ordinal:number
  readonly headerSha256:string
  readonly generation:string
  readonly attemptId:string
  readonly entry:Readonly<HostEntry>
  readonly terminalEventId?:string
}
export interface ReceiptProjection {
  readonly scope:Readonly<ReceiptScope>
  readonly entries:readonly HostEntry[]
  readonly decision:Readonly<ReceiptDecision>
  readonly terminalEventId?:string
}
declare const capability:unique symbol
/** Ephemeral in-memory synthetic append permission; never an SDK/tool grant. */
export interface ReceiptPermit {readonly [capability]:true}
interface Options {readonly signal?:AbortSignal}
interface ReceiptWriterBase {
  readonly receiptOnly:true
  readonly header:Readonly<SessionHeader>
  readonly engineBinding:Readonly<EngineBinding>
  beginAttempt(kind:'dispatch-intent',options?:Options):Promise<Readonly<ReceiptProjection&{readonly permit:ReceiptPermit}>>
  beginAttempt(kind:'no-send-confirmed',options?:Options):Promise<ReceiptProjection>
  appendReceipt(permit:ReceiptPermit,revision:string,entry:ReceiptEntryInput,terminalEventId?:string,options?:Options):Promise<ReceiptProjection>
  receiptProjections(options?:Options):Promise<readonly ReceiptProjection[]>
  append(...args:unknown[]):Promise<never>
  read(...args:unknown[]):Promise<never>
  flush(options?:Options):Promise<void>
  close():Promise<void>
}


/** Required PAIR physical wrapper around one canonical native codec row. */
export interface NativeRow {
  readonly type:'pair/required-native-event'
  readonly schema:1
  readonly ordinal:number
  readonly headerSha256:string
  readonly generation:string
  readonly attemptId:string
  readonly event: unknown
}
export interface PhysicalEventOrderItem {
  readonly kind:'native'|'receipt'
  readonly ordinal:number
  /** Native 0-based logical seq or the per-attempt receipt 1-based seq. */
  readonly seq:number
  readonly attemptId:string
}
export interface InitialPermissionRow {
  readonly type:'pair/required-control-batch'
  readonly schema:1
  readonly ordinal:1
  readonly headerSha256:string
  readonly generation:string
  readonly controlKind:'initial-permission'
  readonly controlId:string
  readonly events:readonly SessionEvent[]
}
export type NativeTitleMode='automatic'|'rename'|'refresh'
export type PhysicalOrderItem = Readonly<{kind:'title';ordinal:number;seq:number}> | PhysicalEventOrderItem | Readonly<{kind:'control';ordinal:1;firstSeq:0;eventCount:3;controlId:string}>
export interface NativeProjection {
  readonly initialPermission?:InitialPermissionRow
  readonly revision:string
  readonly receipts:readonly ReceiptProjection[]
  readonly events:readonly SessionEvent[]
  readonly order:readonly PhysicalOrderItem[]
}
export interface ReceiptOnlyWriter extends ReceiptWriterBase {
  readonly mixedQualification?:never
}
export interface MixedReceiptWriter extends ReceiptWriterBase {
  readonly mixedQualification:true
  /** Typed synthetic attempt only; no generic native session append. */
  appendNative(permit:ReceiptPermit,revision:string,events:readonly SessionEvent[],options?:Options):Promise<ReceiptProjection>
  nativeProjection(options?:Options):Promise<NativeProjection>
}
export type ReceiptWriter=ReceiptOnlyWriter|MixedReceiptWriter
