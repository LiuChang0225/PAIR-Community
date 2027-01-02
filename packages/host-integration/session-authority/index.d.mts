import type { Buffer } from 'node:buffer'
import type { SessionHeader } from '@deepseek-ai/dsh-session'
export const V5_PHYSICAL_FORMAT: 5
export const V5_EVENT_SCHEMA: 4
export const MAX_V5_HEADER_BYTES: number
export class SessionAuthorityError extends Error {
  readonly code: string
  constructor(code: string)
}
export interface EngineBindingV1 {
  readonly engineId: 'pi' | 'copilot-sdk'
  readonly engineContractVersion: 1
  readonly recoveryId: string
}
export interface CopilotPreviewBindingV2 {
  readonly engineId:'copilot-sdk'
  readonly engineContractVersion:2
  readonly recoveryId:string
  readonly routeRef:Readonly<{provider:'opencode-go';model:string;wireApi:'openai-completions';revision:string}>
}
export interface CopilotGeneralBindingV3 {
 readonly engineId:'copilot-sdk'
 readonly engineContractVersion:3
 readonly recoveryId:string
 readonly routeRef:Readonly<{provider:'opencode-go';model:string;wireApi:'openai-completions'|'openai-responses';revision:string}>
}
export interface CopilotGeneralToolBindingV4 {
 readonly engineId:'copilot-sdk'
 readonly engineContractVersion:4
 readonly recoveryId:string
 readonly routeRef:CopilotGeneralBindingV3['routeRef']
}
export interface CopilotContextBindingV5 {
 readonly engineId:'copilot-sdk'
 readonly engineContractVersion:5
 readonly recoveryId:string
 readonly routeRef:CopilotGeneralBindingV3['routeRef']
}
export interface CopilotSystemContextBindingV6 {
 readonly engineId:'copilot-sdk'
 readonly engineContractVersion:6
 readonly recoveryId:string
 readonly routeRef:CopilotGeneralBindingV3['routeRef']
}
export interface CopilotSystemToolsBindingV7 extends Omit<CopilotSystemContextBindingV6,'engineContractVersion'> { readonly engineContractVersion:7 }
export type HostProviderRouteRef=Readonly<{provider:string;model:string;wireApi:'host-native';revision:string}>
export interface CopilotSystemToolErrorsBindingV8 extends Omit<CopilotSystemToolsBindingV7,'engineContractVersion'|'routeRef'> { readonly engineContractVersion:8;readonly routeRef:CopilotGeneralBindingV3['routeRef']|HostProviderRouteRef }
export type EngineBinding=EngineBindingV1|CopilotPreviewBindingV2|CopilotGeneralBindingV3|CopilotGeneralToolBindingV4|CopilotContextBindingV5|CopilotSystemContextBindingV6|CopilotSystemToolsBindingV7|CopilotSystemToolErrorsBindingV8
export function parseEngineBinding(input:unknown):Readonly<EngineBinding>
export function sameEngineBinding(a:unknown,b:unknown):boolean
export interface PhysicalV5Envelope {
  readonly physicalVersion: 5
  readonly eventSchema: 4
  /** Explicit synthetic receipt-only capability; absent on ordinary V5. */
  readonly hostReceiptSchema?: 1|2
  readonly logicalHeader: Readonly<SessionHeader>
  readonly engineBinding: Readonly<EngineBinding>
  readonly headerSha256: string
}
export function encodeV5Header(logicalHeader: SessionHeader, engineBinding: EngineBinding, hostReceiptSchema?: 1|2): Buffer
export function decodeV5Header(bytes: Uint8Array, expectedId: string): PhysicalV5Envelope
export function classifyPhysicalGeneration(store: 'legacy' | 'v5', version: number): 'native-legacy' | 'pair-v5'
export interface SessionLocation {
  readonly store: 'legacy' | 'v5'
  /** Native directory identity even when no valid header is readable. */
  readonly directoryId: string
}
export function assertV5Location(id: string, locations: readonly SessionLocation[], operation: 'create' | 'open'): void
export interface V5StorageObservation {
  readonly envelope: PhysicalV5Envelope
  readonly store: 'v5'
  readonly storeIdentity: string
  readonly revision: string
}
export function observeV5(envelope: PhysicalV5Envelope, storage: Omit<V5StorageObservation, 'envelope'>): V5StorageObservation
export function assertUnchangedV5(before: V5StorageObservation, after: V5StorageObservation): void
