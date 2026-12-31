import type {CopilotPreviewBindingV2,CopilotGeneralBindingV3,CopilotGeneralToolBindingV4,CopilotContextBindingV5,CopilotSystemContextBindingV6,CopilotSystemToolsBindingV7,CopilotSystemToolErrorsBindingV8,parseEngineBinding} from '@pair/session-authority'
export interface ReceiptBindingV1 {
  readonly sessionId:string
  readonly engineId:'copilot-sdk'
  readonly engineContractVersion:1
  readonly recoveryId:string
}
export type ReceiptBinding=ReceiptBindingV1|Readonly<(CopilotPreviewBindingV2|CopilotGeneralBindingV3|CopilotGeneralToolBindingV4|CopilotContextBindingV5|CopilotSystemContextBindingV6|CopilotSystemToolsBindingV7|CopilotSystemToolErrorsBindingV8)&{sessionId:string}>
export interface ReceiptScope {
  readonly binding:ReceiptBinding
  readonly generation:string
  readonly attemptId:string
  readonly revision:string
}
export type HostEntry =
  | {readonly seq:number;readonly kind:'no-send-confirmed'|'dispatch-intent'}
  | {readonly seq:number;readonly kind:'tool-intent'|'tool-authorized'|'tool-result-dispatched';readonly callId:string}
  | {readonly seq:number;readonly kind:'tool-result-observed';readonly callId:string;readonly sdkEventId:string;readonly hookEventId?:string;readonly transformedResultSha256?:string}
  | {readonly seq:number;readonly kind:'tool-error-receipt';readonly callId:string;readonly content:string;readonly errorCode:'FS_NOT_FOUND'}
  | {readonly seq:number;readonly kind:'tool-error-observed';readonly callId:string;readonly sdkEventId:string;readonly errorCode:'FS_NOT_FOUND';readonly transformedResultSha256:string}
  | {readonly seq:number;readonly kind:'tool-full-receipt';readonly callId:string;readonly content:string;readonly detailedContent:string}
  | {readonly seq:number;readonly kind:'terminal-committed';readonly finalContent:string;readonly transformedSha256?:string;readonly systemPolicySha256?:string}
export type NativeEvidence =
  | {readonly eventId:string;readonly kind:'tool.execution_start';readonly callId:string}
  | {readonly eventId:string;readonly kind:'tool.execution_complete';readonly callId:string;readonly success:true;readonly content:string;readonly detailedContent:string|null}
  | {readonly eventId:string;readonly kind:'tool.execution_complete';readonly callId:string;readonly success:false;readonly errorCode:'FS_NOT_FOUND';readonly content:string;readonly detailedContent:null}
  | {readonly eventId:string;readonly kind:'assistant.turn_end'}
export interface HostReceiptProjection extends ReceiptScope {readonly entries:readonly HostEntry[]}
export interface NativeReceiptProjection extends ReceiptScope {
  readonly state:'found'|'not-found'|'unavailable'
  readonly events:readonly NativeEvidence[]
}
export interface ReceiptDecision {
  readonly status:'complete'|'not-started-confirmed'|'unresolved-no-replay'
  readonly reason:string
  readonly replayAllowed:false
}
/** Internal candidate; inputs have to be admitted by the actual host authority. */
export function reconcileReceipts(expected:ReceiptScope,host:HostReceiptProjection,native:NativeReceiptProjection,parsePreviewBinding?:typeof parseEngineBinding):Readonly<ReceiptDecision>
