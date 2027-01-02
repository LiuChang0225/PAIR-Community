/** Stable native host contract of the one optional second-kernel Factory.
 * Type-only package export: not another Agent, tool registry or credential owner. */
import type {Context} from '@deepseek-ai/cordis'
import type {Agent} from '@deepseek-ai/dsh-agent'
import type {ToolDefinition} from '@deepseek-ai/dsh-tools'
import type {SessionId} from '@deepseek-ai/dsh-session'
import type {BoundTextMembership} from '@deepseek-ai/dsh-workspace/native-text-admission'
import type {EngineBinding} from '@pair/session-authority'
import type {FixtureRoute} from './engine-types/engine.mjs'
import type {TextOutcome} from './engine-types/host-native-text-turn.mjs'
import type {BoundApprovalAudit,BoundApprovalSeat} from './engine-types/native-fixture-tool-turn.mjs'
export type {BoundApprovalSeat} from './engine-types/native-fixture-tool-turn.mjs'
export interface TextFixturePlan {
 readonly route:FixtureRoute
 readonly previewLease?:PreviewLease
 readonly previewOwner?:PreviewService
 readonly nativeContextPolicy?:object
 readonly nativeContextQualification?:'provider-native-context'|'provider-native-system'|'provider-native-system-tools'|'provider-native-system-tool-errors'
 readonly baseDirectory:string
 readonly workspace:string
 readonly nativeToolPolicy?:Readonly<{origin:object;eligible:(definition:ToolDefinition)=>boolean}>
 readonly toolFixture?:Readonly<{kind:'native-read-fixture';requiresApproval?:true;observeResultDispatch(input:{attemptId:string;callId:string}):Promise<Readonly<{attemptId:string;callId:string;hasAnswer:true}>|undefined>}>
}
export interface PreviewLease {
 readonly kind?:'host-product'
 readonly workspaceId?:string
 readonly cwd?:string
 paths?():Readonly<{workspace:string;baseDirectory:string}>
 prepareState?(resume:boolean,signal?:AbortSignal):Promise<void>
 infer?(request:Request,signal?:AbortSignal):Promise<Response>
 assertNativeSession?(signal?:AbortSignal):Promise<void>
 readonly route:Readonly<{provider:string;model:string;wireModel:string;wireApi:'openai-completions'|'openai-responses'|'host-native';baseUrl:string;revision:string;generalText?:true}>
 readonly contractVersion?:3
 readonly sdkSessionId:string
 readonly hostSessionId:SessionId
 readonly signal:AbortSignal
 beginNativeRequest?(signal?:AbortSignal):(()=>void)|undefined
 assertCurrent(signal?:AbortSignal):Promise<void>
 assertCurrentNow(signal?:AbortSignal):void
 assertUsable(signal?:AbortSignal):Promise<void>
 getBearerToken(invocation:{providerName:string;sessionId:string},signal?:AbortSignal):Promise<string>
 close():void
}
export interface PreviewService {
 readonly kind?:'host-product'
 readonly qualification?:'provider-native-system-tool-errors'
 readonly nativeToolEligibility?:(definition:ToolDefinition)=>boolean
 discover(signal?:AbortSignal,contractVersion?:2|3):Promise<Readonly<{provider:'opencode-go';model:string}>|Readonly<{kind:'host-product';models:readonly Readonly<{provider:string;model:string}>[];tools:false}>>
 open(request:{provider:string;model:string;sdkSessionId:string;hostSessionId:SessionId;expectedRevision?:string;contractVersion?:3;workspaceId?:string},signal?:AbortSignal):Promise<PreviewLease>
 owns(lease:PreviewLease):boolean
}
export type TextRequestAdmission=Readonly<{requestId:string;signal:AbortSignal;membership:Readonly<BoundTextMembership>;assertCurrent?:()=>void;approvalSeat?:BoundApprovalSeat}>
export interface AwaitedTextTurn {
 readonly kind:'copilot-sdk-text-only-qualification'|'copilot-sdk-native-tool-qualification'|'copilot-sdk-provider-text-preview'|'copilot-sdk-provider-general-text'|'copilot-sdk-provider-general-tools'|'copilot-sdk-provider-native-context'|'copilot-sdk-provider-native-system'|'copilot-sdk-provider-native-system-tools'
 readonly tools:false|'fixture-read-only'|'native-scoped'
 readonly durableInbox:false
 readonly modelSwitch:false
 /** Host-only service/active ToolRuntime claim, not a Remote or generic append. */
 takeApprovalAudit?(service:object,request:{agent:Agent;toolName:string;callId?:string;reason?:string}):BoundApprovalAudit&Pick<BoundApprovalSeat,'arm'|'consume'>
 submit(prompt:string,request?:TextRequestAdmission):Promise<TextOutcome>
}
export type NativeTextAgent=Agent&{readonly textTurn?:AwaitedTextTurn}

/** Existing native service methods used at the SessionController ingress. */
export interface NativeAgentFactoryContract {
 qualifyTextStart<T>(ownerCtx:Context,kind:'create'|'resume',id:SessionId,binding:EngineBinding,plan:TextFixturePlan,invoke:()=>Promise<T>):Promise<T>
 qualifyProviderPreviewStart<T>(ownerCtx:Context,kind:'create'|'resume',id:SessionId,binding:EngineBinding,lease:PreviewLease,paths:{baseDirectory:string;workspace:string},invoke:()=>Promise<T>):Promise<T>
}
