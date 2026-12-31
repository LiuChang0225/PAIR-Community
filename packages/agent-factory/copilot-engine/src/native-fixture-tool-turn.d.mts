import type {FixtureEngine,FixtureRoute,NativeFixtureHostTool} from './engine.mjs'
import type {NativeTextWriter,TextOutcome} from './host-native-text-turn.mjs'
import type {ToolStep} from '@deepseek-ai/dsh-tools'
import type {ToolResultMessage} from '@deepseek-ai/dsh-llm'
export const nativeFixturePrompt:'FIXTURE:READ synthetic document doc-a'
type Admit=<T>(commit:()=>Promise<T>)=>Promise<T>
type AdmitStep=<T>(position:{turn:number;step:number},commit:()=>Promise<T>)=>Promise<T>
export type BoundApprovalOutcome='allowed-once'|'rejected'|'cancelled'|'unavailable'
export interface BoundApprovalAudit {asked(id:string,reason?:string):Promise<void>;decided(id:string,outcome:BoundApprovalOutcome):Promise<void>}
export interface BoundApprovalSeat {readonly signal:AbortSignal;assertCurrent():void;arm(request:object):void;consume(request:object,outcome:'allowed-once'|'rejected'):boolean;close():void}
type Witness=Readonly<{attemptId:string;callId:string;hasAnswer:true}>
export function createNativeFixtureToolBridge(input:{writer:NativeTextWriter;route:FixtureRoute;invokeTool(step:ToolStep,callId:string,args:string,signal:AbortSignal,assertTurn:()=>void,audit?:BoundApprovalAudit,seat?:BoundApprovalSeat):Promise<{message:ToolResultMessage;reads:1}>;assertTool(step:ToolStep,callId?:string):void;observeResultDispatch(input:{attemptId:string;callId:string}):Promise<Witness|undefined>;requiresApproval?:boolean}):Readonly<{
 hostTool:NativeFixtureHostTool
 run(input:{engine:FixtureEngine;toolStep:ToolStep;signal:AbortSignal;requestId?:string;admitPrefix:AdmitStep;admit:Admit;admitNext:AdmitStep;check:()=>void;approvalSeat?:BoundApprovalSeat}):Promise<TextOutcome>
}>
export function verifyColdNativeFixtureTool(view:Awaited<ReturnType<NativeTextWriter['nativeProjection']>>,history:readonly unknown[],attemptId:string,approval?:boolean):void
