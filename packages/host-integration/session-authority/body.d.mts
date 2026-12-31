import type { SessionHeader, SessionEvent } from '@deepseek-ai/dsh-session'
import type { SessionHandleReadResult } from '@deepseek-ai/dsh-session-persistence'
import type { EngineBinding, EngineBindingV1, PhysicalV5Envelope, V5StorageObservation, SessionLocation } from './index.mjs'
import type { ReceiptQualification, ReceiptRow, ReceiptWriter, NativeRow, PhysicalOrderItem, NativeProjection } from './receipt.mjs'
export const MAX_V5_LOG_BYTES: number
export interface V5DecodedBody {
  readonly envelope: PhysicalV5Envelope
  readonly events: readonly SessionEvent[]
  readonly receiptRows?: readonly ReceiptRow[]
  readonly nativeRows?: readonly NativeRow[]
  readonly physicalOrder?: readonly PhysicalOrderItem[]
  readonly committedBytes: number
  readonly tornTailBytes: number
}
/** Canonical physical V5 header plus native strict, complete V4 body rows. */
export function decodeV5Body(bytes: Uint8Array,id: string,options?:{readonly receiptQualification?:ReceiptQualification}): V5DecodedBody
export interface V5BodySnapshot {
  readonly observation: V5StorageObservation
  readonly events: readonly SessionEvent[]
  readonly committedBytes: number
  readonly tornTailBytes: number
  readonly nativeProjection?: NativeProjection
}
interface Options { readonly signal?: AbortSignal }
interface RecoveryOptions extends Options {
  /** Explicitly permit physical repair of an incomplete final LF record at next valid append. */
  readonly recoverIncompleteTail?: boolean
}
export interface V5BodyWriter {
  readonly header: Readonly<SessionHeader>
  readonly engineBinding: Readonly<EngineBinding>
  append(events: readonly SessionEvent[],options?: Options):Promise<void>
  read(offset?:number,length?:number,options?:Options):Promise<SessionHandleReadResult>
  flush(options?:Options):Promise<void>
  close():Promise<void>
}
export interface V5BodyStore {
  rawInventory(options?:Options):Promise<readonly SessionLocation[]>
  inspect(id:string,options?:Options&{readonly includeNativeProjection?:boolean}):Promise<V5BodySnapshot>
  create(header:SessionHeader,binding:EngineBinding,options:Options&{readonly receiptOnly:true}):Promise<ReceiptWriter>
  create(header:SessionHeader,binding:EngineBindingV1,options?:Options):Promise<V5BodyWriter>
  openWrite(inspected:V5BodySnapshot,expectedBinding:EngineBinding,options:Options&{readonly receiptOnly:true}):Promise<ReceiptWriter>
  openWrite(inspected:V5BodySnapshot,expectedBinding:EngineBindingV1,options?:RecoveryOptions):Promise<V5BodyWriter>
}
export interface V5BodyStoreConfig {
  /** Existing canonical physical host-owned directory, not a user workspace. */
  readonly profileRoot:string
  readonly legacyPersistenceId:string
  readonly backend:'jsonl'
  readonly compression:'none'
  readonly receiptQualification?:ReceiptQualification
}
/** Candidate only. Caller must hold real profile lifecycle and authorize operations.
 * Unsupported platform/configuration, codec, identities and observations refuse.
 * No registry or permission, deletion, engine launch or fallback is provided.
 */
export function openV5BodyStore(config:V5BodyStoreConfig):Promise<V5BodyStore>
