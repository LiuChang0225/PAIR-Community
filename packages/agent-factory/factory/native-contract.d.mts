/** Stable native host contract of the one optional second-kernel Factory.
 * Type-only package export: not another Agent, tool registry or credential owner. */
import type {Context} from '@deepseek-ai/cordis'
import type {Agent} from '@deepseek-ai/dsh-agent'
import type {ToolDefinition} from '@deepseek-ai/dsh-tools'
import type {SessionId} from '@deepseek-ai/dsh-session'
import type {BoundTextMembership} from '@deepseek-ai/dsh-workspace/native-text-admission'
import type {EngineBinding} from '@pair/session-authority'
import type {FixtureRoute,SDKToolAuthority,HostProductCatalogueAdmission,HostProductRouteAdmission,HostProductSelection,HostProductRouteFacts} from './engine-types/engine.mjs'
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
interface PreviewRouteFacts {
 readonly provider:string
 readonly model:string
 readonly wireModel:string
 readonly baseUrl:string
 readonly revision:string
 readonly generalText?:true
}
interface PreviewLeaseCommon {
 readonly route:Readonly<PreviewRouteFacts>
 readonly contractVersion?:3
 readonly sdkSessionId:string
 readonly hostSessionId:SessionId
 readonly signal:AbortSignal
 beginNativeRequest?(signal?:AbortSignal):(()=>void)|undefined
 assertCurrent(signal?:AbortSignal):Promise<void>
 assertCurrentNow(signal?:AbortSignal):void
 assertUsable(signal?:AbortSignal):Promise<void>
 close():void
}
export interface LegacyPreviewLease extends PreviewLeaseCommon {
 readonly kind?:never
 paths?:never
 readonly route:Readonly<PreviewRouteFacts&{wireApi:'openai-completions'|'openai-responses'}>
 getBearerToken(invocation:{providerName:string;sessionId:string},signal?:AbortSignal):Promise<string>
}
export interface HostNativePreviewLease extends PreviewLeaseCommon {
 readonly kind:'host-product'
 readonly workspaceId:string
 readonly cwd:string
 readonly route:Readonly<PreviewRouteFacts&{wireApi:'host-native';generalText:true}>
 readonly contractVersion:3
 paths():Readonly<{workspace:string;baseDirectory:string}>
 prepareState(resume:boolean,signal?:AbortSignal):Promise<void>
 infer(request:Request,signal:AbortSignal,toolAuthority?:SDKToolAuthority):Promise<Response>
 assertNativeSession(signal?:AbortSignal):Promise<void>
 beginNativeRequest(signal?:AbortSignal):()=>void
 getBearerToken?:never
}
export type PreviewLease=LegacyPreviewLease|HostNativePreviewLease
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
 qualifyHostProductCatalogue(signal?:AbortSignal):Promise<HostProductCatalogueAdmission>
 qualifyHostProductRoute(request:HostProductSelection,route:HostProductRouteFacts,signal?:AbortSignal):Promise<HostProductRouteAdmission>
 qualifyTextStart<T>(ownerCtx:Context,kind:'create'|'resume',id:SessionId,binding:EngineBinding,plan:TextFixturePlan,invoke:()=>Promise<T>):Promise<T>
 qualifyProviderPreviewStart<T>(ownerCtx:Context,kind:'create'|'resume',id:SessionId,binding:EngineBinding,lease:PreviewLease,paths:{baseDirectory:string;workspace:string},invoke:()=>Promise<T>):Promise<T>
}
