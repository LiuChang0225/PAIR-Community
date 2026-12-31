import type {ReceiptScope,HostEntry,NativeEvidence,ReceiptDecision} from './reconcile-receipts.mjs'
/** Private projection of native events; only exact host-correlated terminal ID
 * may represent an attempt boundary. Other SDK turn_end events are steps. */
export interface ObservedNativeEvent {readonly id:string;readonly type:string;readonly data?:unknown}
export interface FixtureEngine {
 readonly binding:{readonly sessionId:string;readonly sdkSessionId:string;readonly engineId:'copilot-sdk';readonly engineContractVersion:1}
 turn(prompt:string,options:{turnId:string;onNativeEvent:(event:ObservedNativeEvent)=>void}):Promise<string>
}
export function projectObservedReceiptEvents(events:readonly ObservedNativeEvent[],terminalEventId?:string|null):NativeEvidence[]
export function classifyObservedReceipt(scope:ReceiptScope,entries:readonly HostEntry[],events:readonly ObservedNativeEvent[],terminalEventId?:string|null,state?:'found'|'not-found'|'unavailable'):Readonly<ReceiptDecision>
export function runReceiptTurn(input:{
 engine:FixtureEngine;scope:ReceiptScope;prompt:string;
 appendDispatchIntent:(scope:ReceiptScope)=>Promise<void>;
 commitTerminal:(scope:ReceiptScope,result:{answer:string;events:readonly ObservedNativeEvent[]})=>Promise<void>
}):Promise<{state:'returned'|'interrupted';events:readonly ObservedNativeEvent[]}>
