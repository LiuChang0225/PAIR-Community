/** Exact bounded SDK fixture interface; not a production provider route. */
export interface FixtureBinding {
 readonly sessionId:string
 readonly engineId:'copilot-sdk'
 readonly engineContractVersion:1
 readonly sdkSessionId:string
 readonly routeId:string
 readonly routeRevision:string
 readonly modelId:string
}
export type PreviewBinding=Readonly<Omit<FixtureBinding,'engineContractVersion'>&{engineContractVersion:2|3|4|5|6|7|8;routeRef:import('@pair/session-authority').CopilotPreviewBindingV2['routeRef']|import('@pair/session-authority').CopilotGeneralBindingV3['routeRef']|import('@pair/session-authority').HostProviderRouteRef}>
interface FixtureRouteCommon {
 readonly preview?:true
 readonly generalText?:true
 readonly nativeTools?:true
 assertCurrentNow?(binding:FixtureBinding|PreviewBinding,signal:AbortSignal):void
 readonly provider:string
 readonly sessionId:string
 readonly routeId:string
 readonly revision:string
 readonly baseUrl:string
 readonly model:Readonly<{id:string;wireModel:string;modelId?:string;label?:string}>
 assertCurrent(binding:FixtureBinding|PreviewBinding,signal:AbortSignal):Promise<void>
}
export interface LegacyFixtureRoute extends FixtureRouteCommon {
 readonly api:'openai-completions'|'openai-responses'
 readonly hostInference?:never
 getBearerToken(binding:FixtureBinding|PreviewBinding,signal:AbortSignal):Promise<string>
}
export interface HostNativeFixtureRoute extends FixtureRouteCommon {
 readonly api:'host-native'
 readonly hostInference:true
 readonly preview:true
 readonly generalText:true
 readonly nativeTools:true
 getBearerToken?:never
}
export type FixtureRoute=LegacyFixtureRoute|HostNativeFixtureRoute
export type SDKToolHistoryRow=Readonly<{id:string;name:string;arguments:string;result:string}>
export type SDKToolHistoryOutcome=Readonly<{id:string;isError:boolean}>
export interface SDKToolAuthority {
 readonly declarations:readonly Readonly<import('@deepseek-ai/dsh-llm').ToolSchema>[]
 assertHistory(history:readonly SDKToolHistoryRow[],signal:AbortSignal):Promise<readonly SDKToolHistoryOutcome[]>
}
export interface HostProductSelection {
 readonly hostSessionId:string; readonly sdkSessionId:string; readonly workspaceId:string
}
export interface HostProductRouteFacts {
 readonly provider:string; readonly model:string; readonly wireApi:'host-native'; readonly revision:string
}
export interface HostProductCatalogueAdmission {
 readonly signal:AbortSignal
 assertCurrent(signal?:AbortSignal):void
}
export interface HostProductRouteAdmission extends HostProductCatalogueAdmission {
 readonly cwd:string
 paths():Readonly<{workspace:string;baseDirectory:string}>
 prepareState(lease:object,resume:boolean,signal?:AbortSignal):Promise<void>
 assertBoundSession(signal?:AbortSignal):Promise<void>
 assertTools(authority:SDKToolAuthority|undefined,signal?:AbortSignal):void
}
/** Only a trusted native lease may supply host inference; never a credential callback. */
export interface HostProductEngineLease {
 readonly kind:'host-product'
 readonly hostSessionId:string
 readonly sdkSessionId:string
 readonly signal:AbortSignal
 readonly route:Readonly<{revision:string}>
 paths():Readonly<{workspace:string;baseDirectory:string}>
 prepareState(resume:boolean,signal?:AbortSignal):Promise<void>
 assertCurrentNow(signal?:AbortSignal):void
 infer(request:Request,signal:AbortSignal,toolAuthority?:SDKToolAuthority):Promise<Response>
 getBearerToken?:never
}
export interface FixtureEngine {
 readonly binding:FixtureBinding|PreviewBinding
 readonly systemPolicySha256?:string
 turn(prompt:string,options?:{turnId?:string;signal?:AbortSignal;onNativeEvent?:(event:unknown)=>void;beforeSend?:()=>void;nativeContext?:readonly unknown[]}):Promise<string>
 abort():Promise<boolean>
 close():Promise<void>
 history(options?:{native?:boolean}):Promise<readonly unknown[]>
}
export function bindFixtureRoute(route:FixtureRoute,sessionId:string,sdkSessionId?:string):FixtureBinding
export function bindProviderPreviewRoute(route:FixtureRoute,sessionId:string,sdkSessionId:string,routeRef:PreviewBinding['routeRef'],contractVersion?:2|3|4|5|6|7|8):PreviewBinding


export interface NativeFixtureInvocation {readonly binding:FixtureBinding|PreviewBinding;readonly turnId:string;readonly callId:string;readonly id?:string;readonly tool:string;readonly arguments?:Readonly<Record<string,unknown>>}
export interface NativeFixtureHostTool {
 /** Optional existing host ToolStep declarations; supplied only while an admitted turn is active. */
 declarations?():readonly Readonly<import('@deepseek-ai/dsh-llm').ToolSchema>[]
 permission(context:NativeFixtureInvocation,signal:AbortSignal):boolean
 dispatch(context:NativeFixtureInvocation,signal:AbortSignal):Promise<string|Readonly<{textResultForLlm:string;resultType:'failure';error:'FS_NOT_FOUND'}>>
 beforeHandoff(context:NativeFixtureInvocation,signal:AbortSignal):void
 postToolContext?(context:NativeFixtureInvocation,result:unknown,signal:AbortSignal):string
 /** Pure read of the host-owned admitted step; product lane only. */
 currentModelStep?(signal:AbortSignal):number
 beforeModelRequest?(signal:AbortSignal):Promise<Readonly<{step:number;assertCurrent(signal:AbortSignal):void;assertHistory(history:readonly Readonly<{id:string;name:string;arguments:string;result:string}>[],signal:AbortSignal):Promise<readonly Readonly<{id:string;isError:boolean}>[]>}>>
}
export type FixtureOpenOptions = {route:FixtureRoute;binding:FixtureBinding|PreviewBinding;baseDirectory:string;workspace:string;signal?:AbortSignal;resume?:boolean;nativeSystemPolicy?:import('@pair/session-authority/native-system-policy').NativeSystemPolicy}&({textOnly:true}|{strictTool:true;hostTool:NativeFixtureHostTool})
export interface HostFixtureRuntimeService {
 readonly identity:Readonly<{sdkVersion:string;runtimeVersion:string;runtimeProtocol:number}>
 readonly signal:AbortSignal
 assertCurrent(signal?:AbortSignal):void
 load(signal?:AbortSignal):Promise<unknown>
}
export interface HostFixtureRuntimeAdmission {
 readonly signal:AbortSignal
 assertCurrent(signal?:AbortSignal):void
 load(signal?:AbortSignal):Promise<unknown>
}
export function bindHostFixtureRuntime(lookup:()=>HostFixtureRuntimeService|undefined):HostFixtureRuntimeAdmission
export function openServiceFixtureEngine(options:FixtureOpenOptions,admission:HostFixtureRuntimeAdmission):Promise<FixtureEngine>
export function openFixtureEngine(options:FixtureOpenOptions):Promise<FixtureEngine>

export function openHostProductEngine(options:FixtureOpenOptions,admission:{lookupRuntime:()=>HostFixtureRuntimeService|undefined;lookupRoute:()=>object|undefined;lease:HostProductEngineLease}):Promise<FixtureEngine>
