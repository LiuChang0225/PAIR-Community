import type {FixtureEngine,FixtureRoute,NativeFixtureHostTool} from './engine.mjs'
import type {NativeTextWriter,TextOutcome} from './host-native-text-turn.mjs'
import type {BoundApprovalAudit,BoundApprovalSeat} from './native-fixture-tool-turn.mjs'
import type {ToolStep} from '@deepseek-ai/dsh-tools/pipeline'
import type {ToolExecutionResult,ToolErrorInfo} from '@deepseek-ai/dsh-tools'
import type {ToolResultMessage} from '@deepseek-ai/dsh-llm'
type Admit=<T>(commit:()=>Promise<T>)=>Promise<T>
type AdmitStep=<T>(position:{turn:number;step:number},commit:(nativeContext?:readonly unknown[],systemAdmission?:Readonly<{updates:readonly unknown[];policySha256:string}>)=>Promise<T>)=>Promise<T>
export function createNativeSdkToolTurn(input:{writer:NativeTextWriter;route:FixtureRoute;invokeTool(step:ToolStep,callId:string,name:string,args:string,signal:AbortSignal,assertTurn:()=>void,audit:BoundApprovalAudit,seat:BoundApprovalSeat):Promise<{message:ToolResultMessage;meta?:ToolExecutionResult['meta'];error?:ToolErrorInfo}>;assertTool(step:ToolStep):void}):Readonly<{
 hostTool:NativeFixtureHostTool
 run(input:{engine:FixtureEngine;toolStep:ToolStep;prompt:string;signal:AbortSignal;requestId?:string;admitPrefix:AdmitStep;admit:Admit;admitNext:AdmitStep;check:()=>void;approvalSeat?:BoundApprovalSeat;getEngine?:()=>FixtureEngine}):Promise<TextOutcome>
}>
export function verifyColdNativeSdkTool(view:Awaited<ReturnType<NativeTextWriter['nativeProjection']>>,history:readonly unknown[],attemptId:string):void
