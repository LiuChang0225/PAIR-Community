/** PAIR C2.11 explicit text command. One native Factory and physical receipt owner. */
import {randomUUID} from 'node:crypto'
import {symbols} from '@deepseek-ai/cordis'
import type {Context} from '@deepseek-ai/cordis'
import {RemoteError} from '@deepseek-ai/dsh-typert-protocol'
import {SessionTitleInvalidError} from '@deepseek-ai/dsh-session-title'
import type {Agent} from '@deepseek-ai/dsh-agent'
import type {ToolDefinition} from '@deepseek-ai/dsh-tools'
import type {SessionId,SessionEvent} from '@deepseek-ai/dsh-session'
import type {WorkspaceId} from '@deepseek-ai/dsh-workspace'
import type {BoundTextAdmissionRegistry} from '@deepseek-ai/dsh-workspace/native-text-admission'
import type {VersionedSessionOwner} from '@pair/session-authority/owner'
import type {EngineBinding,CopilotPreviewBindingV2,CopilotGeneralBindingV3,CopilotGeneralToolBindingV4,CopilotContextBindingV5,CopilotSystemContextBindingV6,CopilotSystemToolsBindingV7,CopilotSystemToolErrorsBindingV8} from '@pair/session-authority'
import type {TextFixturePlan,BoundApprovalSeat,NativeTextAgent,NativeAgentFactoryContract,PreviewService} from '@pair/agent-factory/native-contract'
import {isGeneralProviderText} from '@pair/session-authority/text-policy'
import {hasApiSessionSubagentOwner,type ApiSessionAgentController} from './agent.ts'
import {rejectLegacyBound} from './text-bound-guard.ts'

export type FixtureLane = 'native-read-fixture'
type ProviderLane='provider-text-preview'|'provider-general-text'|'provider-general-tools'|'provider-native-context'|'provider-native-system'|'provider-native-system-tools'|'provider-native-system-tool-errors'
type TextLane=FixtureLane|ProviderLane
const providerLane=(lane?:TextLane):lane is ProviderLane=>lane==='provider-text-preview'||lane==='provider-general-text'||lane==='provider-general-tools'||lane==='provider-native-context'||lane==='provider-native-system'||(lane==='provider-native-system-tools'||lane==='provider-native-system-tool-errors')
const generalLane=(lane?:TextLane)=>lane==='provider-general-text'||lane==='provider-general-tools'||lane==='provider-native-context'||lane==='provider-native-system'||(lane==='provider-native-system-tools'||lane==='provider-native-system-tool-errors')
const versionFor=(lane?:TextLane)=>lane==='provider-native-system-tool-errors'?8:lane==='provider-native-system-tools'?7:lane==='provider-native-system'?6:lane==='provider-native-context'?5:lane==='provider-general-tools'?4:lane==='provider-general-text'?3:lane==='provider-text-preview'?2:1
const providerLaneFor=(version:2|3|4|5|6|7|8):ProviderLane=>version===8?'provider-native-system-tool-errors':version===7?'provider-native-system-tools':version===6?'provider-native-system':version===5?'provider-native-context':version===4?'provider-general-tools':version===3?'provider-general-text':'provider-text-preview'
export type FixtureSelection = Readonly<{qualification?:FixtureLane}>
export type TextRequest = Readonly<{sessionId:SessionId;requestId:string;text:string}&FixtureSelection>
export type TextTarget = Readonly<{sessionId:SessionId}&FixtureSelection>
export type TextCreate = Readonly<{engine:'copilot-sdk';workspaceId?:WorkspaceId}&FixtureSelection>
type TextCreateInput=Readonly<{engine:'copilot-sdk';workspaceId?:WorkspaceId;provider?:string;model?:string;qualification?:TextLane}>
type TextTargetInput=Readonly<{sessionId:SessionId;qualification?:TextLane}>
type TextRequestInput=Readonly<{sessionId:SessionId;requestId:string;text:string;qualification?:TextLane}>

export type TextResult=Readonly<{requestId:string;state:'complete'|'unresolved';finalContent?:string}>
export type TextCapability = Readonly<{kind:'legacy-native';engine:'pi'}|{kind:'awaited-text-fixture';engine:'copilot-sdk';contractVersion:1;tools:false;queue:false;attachments:false;modelSwitch:false}|{kind:'awaited-native-read-fixture';engine:'copilot-sdk';contractVersion:1;tools:'fixture-read-only';queue:false;attachments:false;modelSwitch:false}>
export type TextDiscovery=Readonly<{engine:'copilot-sdk';kind:'awaited-text-fixture'|'awaited-native-read-fixture';contractVersion:1}>
/** Descriptive metadata only: never an execution permit or a persisted binding. */
export type ExecutionCapability = Readonly<{
  metadataVersion:1; engine:'pi'|'copilot-sdk'; engineContractVersion:1;
  profile:'legacy-native'|'qualified-text'|'qualified-fixed-read';
  state:'legacy-host-managed'|'archived'|'unresolved'|'observed-readable';
  text:'native-host'|'awaited-fixture'; tools:'native-host'|'fixed-read-fixture'|'unavailable';
  approval:'native-host'|'fixed-read-ask-once'|'unavailable';
  queue:'native-host'|'unavailable'; attachments:'native-host'|'unavailable';
  modelSwitch:'native-host'|'unavailable'; subagents:'native-host'|'unavailable';
  maintenance:'native-host'|'unavailable'; cancellation:'native-host'|'awaited-fixture';
  history:'native-host'|'durable-no-replay';
}>
export type TextHistory = Readonly<{engine:'copilot-sdk';contractVersion:1;qualification?:FixtureLane;revision:string;nativeEventCount:number;events:readonly SessionEvent[];attempts:readonly Readonly<{requestId?:string;text?:string;state:'complete'|'unresolved';finalContent?:string}>[]}>
export type ProviderPreviewHistory=Readonly<Omit<TextHistory,'contractVersion'|'qualification'>&{contractVersion:2;qualification:'provider-text-preview'}|Omit<TextHistory,'contractVersion'|'qualification'>&{contractVersion:3;qualification:'provider-general-text'}|Omit<TextHistory,'contractVersion'|'qualification'>&{contractVersion:4;qualification:'provider-general-tools'}|Omit<TextHistory,'contractVersion'|'qualification'>&{contractVersion:5;qualification:'provider-native-context'}|Omit<TextHistory,'contractVersion'|'qualification'>&{contractVersion:6;qualification:'provider-native-system'}|Omit<TextHistory,'contractVersion'|'qualification'>&{contractVersion:7;qualification:'provider-native-system-tools'}|Omit<TextHistory,'contractVersion'|'qualification'>&{contractVersion:8;qualification:'provider-native-system-tool-errors'}>
type AnyTextHistory=TextHistory|ProviderPreviewHistory
type BoundView=Awaited<ReturnType<VersionedSessionOwner['readBoundNativeProjection']>>&{engineBinding:EngineBinding}
type FixturePolicy=Readonly<{kind?:'host-product';qualification?:TextLane;plan?:(id:SessionId,binding:EngineBinding)=>TextFixturePlan;previewPaths?:Readonly<{baseDirectory:string;workspace:string}>;nativeToolEligibility?:(definition:ToolDefinition)=>boolean}>
// These services are intentionally host-only. Access their exact existing
// Cordis slots without adding them to stock Agent/Context public reflection.
const fixturePolicyOf=(ctx:Context):FixturePolicy|undefined=>Reflect.apply(ctx.get,ctx,['pairTextFixturePolicy']) as FixturePolicy|undefined
const previewServiceOf=(ctx:Context):PreviewService|undefined=>Reflect.apply(ctx.get,ctx,['pairSdkTextPreviewRoute']) as PreviewService|undefined
const textPolicyOf=(ctx:Context):FixturePolicy|undefined=>{const fixture=fixturePolicyOf(ctx);if(fixture)return fixture;const service=previewServiceOf(ctx);return service?.kind==='host-product'&&service.qualification==='provider-native-system-tool-errors'?service:undefined}
const nativeAgentOf=(ctx:Context,id:SessionId):NativeTextAgent|undefined=>ctx.agents.get(id) as NativeTextAgent|undefined
function nativeFactoryOf(ctx:Context):NativeAgentFactoryContract{
 const owner=Reflect.apply(ctx.get,ctx,['agentLoop']) as NativeAgentFactoryContract|undefined
 if(!owner||typeof owner.qualifyTextStart!=='function'||typeof owner.qualifyProviderPreviewStart!=='function')return refuse('PAIR_TEXT_FACTORY_UNAVAILABLE')
 return owner
}
const original=(obj:object)=>Reflect.get(obj,symbols.original)??obj
const refuse:(reason:string)=>never=(reason)=>{throw new RemoteError('gateway/bad-request',reason,{})}
// An unmounted developer capability is not an invalid selected session or
// revoked route. Use the native absent-Remote category understood by clients;
// actual mounted owner/credential/policy failures remain explicit refusal.
const unavailablePreview=(endpoint:string):never=>{throw new RemoteError('gateway/invocation-unavailable','PAIR_SDK_PREVIEW_PROFILE_INACTIVE',{endpoint})}
const nativeReadPrompt='FIXTURE:READ synthetic document doc-a'
const nativeReadAnswer='Fixture pressure limit is 12 kPa. [doc-a#P1-L3]'
const checked=(text:string,lane?:TextLane)=>generalLane(lane)?isGeneralProviderText(text):lane==='native-read-fixture'?text===nativeReadPrompt:text==='FIXTURE:WARMUP'||text==='FIXTURE:HOLD'
const uuid=/^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/u
function authorize(ctx:Context){
  // This is intentionally an owner-only qualification even if legacy grants
  // would admit a non-owner. Never resolve a session/route for a denied call.
  const invocation=ctx.invocation
  if(invocation?.peer.principal.kind!=='owner')return refuse('PAIR_TEXT_OWNER_REQUIRED')
  invocation.signal.throwIfAborted()
}
function readAttempts(view:BoundView,lane?:TextLane,approval=false):TextHistory['attempts']{
  return Object.freeze(view.receipts.map(receipt=>{
    const rows=view.order.filter(row=>row.kind==='native'&&row.attemptId===receipt.scope.attemptId)
    const native=rows.map(row=>{if(row.kind!=='native')refuse('PAIR_TEXT_RECEIPT_UNQUALIFIED');return view.events[row.seq]})
    // V4's physical codec validates the route, complete tool/approval blocks and
    // correlation, including interrupted prefixes. Project the same events, with
    // no synthetic result or fixed fixture step count.
    if(lane==='provider-general-tools'||lane==='provider-native-context'||lane==='provider-native-system'||(lane==='provider-native-system-tools'||lane==='provider-native-system-tool-errors')){
      if(receipt.entries[0]?.kind!=='dispatch-intent')refuse('PAIR_TEXT_RECEIPT_UNQUALIFIED')
      const event=(lane==='provider-native-system'||lane==='provider-native-system-tools'||lane==='provider-native-system-tool-errors')?native.find(e=>e?.type==='user/message'&&e.data.source.kind==='user'):native[1]
      const requestId=event?.type==='user/message'&&event.data.source.kind==='user'&&'rpcId' in event.data.source?event.data.source.rpcId:undefined
      const text=event?.type==='user/message'&&event.data.content[0]?.type==='text'?event.data.content[0].text:undefined
      if(((lane==='provider-native-system'||lane==='provider-native-system-tools'||lane==='provider-native-system-tool-errors')?Boolean(event):native.length>=2)&&(!text||!checked(text,lane)||!requestId||!uuid.test(requestId)))refuse('PAIR_TEXT_RECEIPT_UNQUALIFIED')
      const state=receipt.decision.status==='complete'?'complete' as const:'unresolved' as const
      const last=receipt.entries.at(-1),assistant=native.at(-3),ending=native.at(-1)
      if(state==='complete'&&(last?.kind!=='terminal-committed'||!receipt.terminalEventId?.startsWith('sdk-')||
        !uuid.test(receipt.terminalEventId.slice(4))||assistant?.type!=='assistant/message'||assistant.data.message.content[0]?.type!=='text'||
        assistant.data.message.content[0].text!==last.finalContent||ending?.type!=='turn/end'||ending.data.reason.kind!=='completed'))
        refuse('PAIR_TEXT_RECEIPT_UNQUALIFIED')
      return Object.freeze({...requestId===undefined?{}:{requestId},...text===undefined?{}:{text},state,
        ...state==='complete'&&last?.kind==='terminal-committed'?{finalContent:last.finalContent}:{}})
    }
    const tool=lane==='native-read-fixture'
    // Tool prefixes and exact call/result correlation were already verified by
    // the same owner's C216 physical codec before exposing this projection.
    const expected=tool?['turn/start','user/message','step/start','assistant/message','tool/call',...approval?['approval/asked','approval/decided']:[],'tool/result','step/end','step/start','assistant/message','step/end','turn/end']:['turn/start','user/message','step/start','assistant/message','step/end','turn/end']
    if((tool?native.length>expected.length:![0,3,6].includes(native.length))||native.some((row,index)=>row?.type!==expected[index])||
      receipt.entries[0]?.kind!=='dispatch-intent'||(!tool&&receipt.entries.some(row=>row.kind!=='dispatch-intent'&&row.kind!=='terminal-committed')))
      refuse('PAIR_TEXT_RECEIPT_UNQUALIFIED')
    const event=native[1]
    const requestId=event?.type==='user/message'&&event.data.source.kind==='user'&&'rpcId' in event.data.source?event.data.source.rpcId:undefined
    const text=event?.type==='user/message'&&event.data.content[0]?.type==='text'?event.data.content[0].text:undefined
    if((tool?native.length>=2:native.length>0)&&(!text||!checked(text,lane)||requestId!==undefined&&!uuid.test(requestId)))refuse('PAIR_TEXT_RECEIPT_UNQUALIFIED')
    const state=receipt.decision.status==='complete'?'complete' as const:'unresolved' as const
    const last=receipt.entries.at(-1),assistant=native[tool?(approval?10:8):3],ending=native[tool?(approval?12:10):5]
    if(state==='complete'&&(native.length!==expected.length||receipt.entries.length!==(tool?6:2)||last?.kind!=='terminal-committed'||
      !receipt.terminalEventId?.startsWith(lane==='provider-general-text'?'sdk-':'fixture-sdk-')||!uuid.test(receipt.terminalEventId.slice((lane==='provider-general-text'?'sdk-':'fixture-sdk-').length))||
      assistant?.type!=='assistant/message'||assistant.data.message.content[0]?.type!=='text'||
      assistant.data.message.content[0].text!==last.finalContent||(tool&&last.finalContent!==nativeReadAnswer)||ending?.type!=='turn/end'||ending.data.reason.kind!=='completed'))
      refuse('PAIR_TEXT_RECEIPT_UNQUALIFIED')
    return Object.freeze({...requestId===undefined?{}:{requestId},...text===undefined?{}:{text},state,
      ...state==='complete'&&last?.kind==='terminal-committed'?{finalContent:last.finalContent}:{}})
  }))
}
/** Owned by the existing SessionController. In-flight guards only prevent
 * duplicate concurrent callers; durable request decisions come from owner. */
export class TextCommands {
  private readonly pending=new Map<SessionId,({kind:'submit';requestId:string;text:string}|{kind:'title'})&{cancel:AbortController;owner:object;registry:object;qualification?:TextLane;policy:object}>()
  constructor(private readonly ctx:Context,private readonly agents?:ApiSessionAgentController){}
  private policy(lane?:TextLane){const p=textPolicyOf(this.ctx);return p?.qualification===lane&&(!lane||Object.isFrozen(original(p!)))?p:undefined}
  private owner(lane?:TextLane,historical=false):VersionedSessionOwner{
    // Wire presence never grants an optional engine or historical disclosure.
    if(!textPolicyOf(this.ctx))refuse('PAIR_TEXT_FIXTURE_UNAVAILABLE')
    if(lane!==undefined&&lane!=='native-read-fixture'&&!providerLane(lane))refuse('PAIR_TEXT_FIXTURE_UNAVAILABLE')
    const owner=this.ctx.get('sessionPersistence') as VersionedSessionOwner|undefined
    if(!owner||typeof owner.readBoundNativeProjection!=='function'||typeof owner.resolveOwner!=='function')refuse('PAIR_TEXT_OWNER_UNAVAILABLE')
    if(this.policy(lane)?.kind==='host-product'){if(lane!=='provider-native-system-tool-errors'||owner!.providerNativeSystemToolErrorsEnabled!==true)refuse('PAIR_SDK_PREVIEW_OWNER_REQUIRED');return owner!}
    if(historical&&providerLane(lane)&&lane!=='provider-native-system-tool-errors'&&owner!.providerNativeSystemToolErrorsEnabled===true&&this.policy('provider-native-system-tool-errors')?.previewPaths)return owner!
    if(historical&&providerLane(lane)&&lane!=='provider-native-system-tools'&&owner!.providerNativeSystemToolsEnabled===true&&this.policy('provider-native-system-tools')?.previewPaths)return owner!
    if(historical&&providerLane(lane)&&lane!=='provider-native-system'&&owner!.providerNativeSystemEnabled===true&&this.policy('provider-native-system')?.previewPaths)return owner!
    if(historical&&providerLane(lane)&&lane!=='provider-native-context'&&owner!.providerNativeContextEnabled===true&&this.policy('provider-native-context')?.previewPaths)return owner!
    if(historical&&(lane==='provider-text-preview'||lane==='provider-general-text')&&owner!.providerGeneralToolsEnabled===true&&
      this.policy('provider-general-tools')?.previewPaths&&typeof this.policy('provider-general-tools')?.nativeToolEligibility==='function')return owner!
    if(historical&&lane==='provider-text-preview'&&owner!.providerGeneralTextEnabled===true&&this.policy('provider-general-text')?.previewPaths)return owner!
    if(providerLane(lane)){
      if((lane==='provider-native-system-tool-errors'?owner!.providerNativeSystemToolErrorsEnabled!==true||typeof this.policy(lane)?.nativeToolEligibility!=='function':lane==='provider-native-system-tools'?owner!.providerNativeSystemToolsEnabled!==true||typeof this.policy(lane)?.nativeToolEligibility!=='function':lane==='provider-native-system'?owner!.providerNativeSystemEnabled!==true:lane==='provider-native-context'?owner!.providerNativeContextEnabled!==true:lane==='provider-general-tools'?owner!.providerGeneralToolsEnabled!==true||typeof this.policy(lane)?.nativeToolEligibility!=='function':lane==='provider-general-text'?owner!.providerGeneralTextEnabled!==true:owner!.providerTextPreviewEnabled!==true)||!this.policy(lane)?.previewPaths)refuse('PAIR_SDK_PREVIEW_OWNER_REQUIRED')
    }else if(lane==='native-read-fixture'){
      if(owner!.nativeToolFixtureEnabled!==true||!this.policy(lane))refuse('PAIR_NATIVE_READ_FIXTURE_UNAVAILABLE')
    }else if(owner!.nativeToolFixtureEnabled===true)refuse('PAIR_NATIVE_TOOL_FIXTURE_NO_PUBLIC_COMMAND')
    return owner!
  }
  private async view(ctx:Context,id:SessionId,signal:AbortSignal,dispatch=false,lane?:TextLane,settleReceipt=false):Promise<BoundView>{
    authorize(ctx);signal.throwIfAborted()
    if(dispatch&&this.ctx.workspaceRegistry.archivedSessionIds.includes(id))refuse('PAIR_TEXT_ARCHIVED')
    const owner=this.owner(lane,!dispatch),policyLane=providerLane(lane)&&lane!=='provider-native-system-tool-errors'&&owner.providerNativeSystemToolErrorsEnabled&&this.policy('provider-native-system-tool-errors')?'provider-native-system-tool-errors':providerLane(lane)&&lane!=='provider-native-system-tools'&&owner.providerNativeSystemToolsEnabled&&this.policy('provider-native-system-tools')?'provider-native-system-tools':providerLane(lane)&&lane!=='provider-native-system'&&owner.providerNativeSystemEnabled&&this.policy('provider-native-system')?'provider-native-system':providerLane(lane)&&lane!=='provider-native-context'&&owner.providerNativeContextEnabled&&this.policy('provider-native-context')?'provider-native-context':(lane==='provider-text-preview'||lane==='provider-general-text')&&owner.providerGeneralToolsEnabled&&this.policy('provider-general-tools')?'provider-general-tools':lane==='provider-text-preview'&&owner.providerGeneralTextEnabled&&this.policy('provider-general-text')?'provider-general-text':lane,policy=this.policy(policyLane)
    if(lane&&(!policy||!textPolicyOf(ctx)||original(textPolicyOf(ctx)!)!==original(policy)))refuse('PAIR_TEXT_FIXTURE_POLICY_CHANGED')
    if(original(ctx.sessionPersistence)!==original(owner))refuse('PAIR_TEXT_OWNER_CHANGED')
    const view=await owner.readBoundNativeProjection(id,{signal,...settleReceipt?{settleReceipt:true}: {}})
    signal.throwIfAborted();authorize(ctx)
    if(dispatch&&this.ctx.workspaceRegistry.archivedSessionIds.includes(id))refuse('PAIR_TEXT_ARCHIVED')
    if(original(this.owner(lane,!dispatch))!==original(owner)||original(ctx.sessionPersistence)!==original(owner))refuse('PAIR_TEXT_OWNER_CHANGED')
    if(lane&&(!this.policy(policyLane)||original(this.policy(policyLane)!)!==original(policy!)))refuse('PAIR_TEXT_FIXTURE_POLICY_CHANGED')
    if(view.engineBinding.engineContractVersion!==versionFor(lane))refuse('PAIR_SESSION_V2_EXECUTION_UNQUALIFIED')
    if(owner.permissionBootstrapRequired&&!view.initialPermission)refuse('PAIR_PERMISSION_BOOTSTRAP_REQUIRED')
    if(view.header.id!==id||hasApiSessionSubagentOwner({header:view.header}))refuse('PAIR_TEXT_SESSION_UNQUALIFIED')
    return view as BoundView
  }
  private plan(id:SessionId,binding:EngineBinding,lane?:TextLane):TextFixturePlan {
    const policy=this.policy(lane)
    if(!policy?.plan||binding.engineContractVersion!==1)refuse('PAIR_TEXT_FIXTURE_UNAVAILABLE')
    const plan=policy!.plan!(id,binding)
    if(Boolean(plan.toolFixture)!==(lane==='native-read-fixture'))refuse('PAIR_NATIVE_READ_FIXTURE_POLICY_MISMATCH')
    return plan
  }
  private async preview(ctx:Context,id:SessionId,selection:{provider:string;model:string},recoveryId:string,signal:AbortSignal,expected?:CopilotPreviewBindingV2|CopilotGeneralBindingV3|CopilotGeneralToolBindingV4|CopilotContextBindingV5|CopilotSystemContextBindingV6|CopilotSystemToolsBindingV7|CopilotSystemToolErrorsBindingV8,lane:ProviderLane='provider-text-preview',workspaceId?:WorkspaceId){
    const service=previewServiceOf(this.ctx),caller=previewServiceOf(ctx)
    const policy=this.policy(lane),product=policy?.kind==='host-product'
    if(!service||!caller||original(service)!==original(caller)||!policy||!product&&(!policy.previewPaths||!Object.isFrozen(policy.previewPaths)))return refuse('PAIR_SDK_PREVIEW_OWNER_REQUIRED')
    authorize(ctx);signal.throwIfAborted()
    const selectedWorkspace=product?(workspaceId??(this.ctx.workspaceRegistry as Context['workspaceRegistry']&BoundTextAdmissionRegistry).captureBoundTextMembership(id).workspaceId??undefined):undefined
    if(product&&!selectedWorkspace)refuse('PAIR_TEXT_WORKSPACE_UNQUALIFIED')
    const lease=await service.open({...selection,sdkSessionId:recoveryId,hostSessionId:id,...selectedWorkspace?{workspaceId:selectedWorkspace}:{},...generalLane(lane)?{contractVersion:3 as const}:{},...expected?{expectedRevision:expected.routeRef.revision}:{}},signal)
    try{
      await lease.assertUsable(signal);authorize(ctx);signal.throwIfAborted()
      const current=previewServiceOf(this.ctx),currentCaller=previewServiceOf(ctx)
      if(!current||!currentCaller||original(current)!==original(service)||original(currentCaller)!==original(service)||!current.owns(lease)||
        original(this.policy(lane)!)!==original(policy!))refuse('PAIR_SDK_PREVIEW_OWNER_CHANGED')
      lease.assertCurrentNow(signal)
      const r=lease.route
      const routeRef=Object.freeze({provider:r.provider,model:r.model,wireApi:r.wireApi,revision:r.revision})
      if((generalLane(lane)?(lease.contractVersion!==3||r.generalText!==true):lease.contractVersion===3||r.wireApi!=='openai-completions')||expected&&(expected.routeRef.wireApi!==r.wireApi||expected.routeRef.revision!==r.revision||expected.routeRef.provider!==r.provider||expected.routeRef.model!==r.model))refuse('PAIR_SDK_PREVIEW_ROUTE_CHANGED')
      const binding=Object.freeze({engineId:'copilot-sdk' as const,engineContractVersion:versionFor(lane),recoveryId,routeRef}) as CopilotPreviewBindingV2|CopilotGeneralBindingV3|CopilotGeneralToolBindingV4|CopilotContextBindingV5|CopilotSystemContextBindingV6|CopilotSystemToolsBindingV7|CopilotSystemToolErrorsBindingV8
      const paths=product?lease.paths?.():policy.previewPaths
      if(!paths||!Object.isFrozen(paths))return refuse('PAIR_SDK_PREVIEW_OWNER_REQUIRED')
      return {binding,lease,paths}
    }catch(error){lease.close();throw error}
  }
  async discoverPreview(ctx:Context,signal:AbortSignal,contractVersion:2|3|4|5|6|7|8=2){
    authorize(ctx);signal.throwIfAborted()
    const lane=providerLaneFor(contractVersion)
    if(textPolicyOf(this.ctx)?.qualification!==lane)return unavailablePreview('session/discoverProviderPreviewText')
    const owner=this.owner(lane),policy=this.policy(lane)
    const source=previewServiceOf(this.ctx),caller=previewServiceOf(ctx)
    if(!source||!caller||original(source)!==original(caller)||original(ctx.sessionPersistence)!==original(owner)||
       original(ctx.workspaceRegistry)!==original(this.ctx.workspaceRegistry)||!policy)return refuse('PAIR_SDK_PREVIEW_OWNER_REQUIRED')
    // Product discovery may read Provider metadata, but only the existing
    // native Factory can qualify use of the optional kernel on this host.
    const factory=policy.kind==='host-product'?nativeFactoryOf(ctx):undefined
    if(factory&&typeof factory.qualifyHostProductCatalogue!=='function')return refuse('PAIR_TEXT_FACTORY_UNAVAILABLE')
    const hostAdmission=await factory?.qualifyHostProductCatalogue(signal)
    const selection=generalLane(lane)?await source.discover(signal,3):await source.discover(signal)
    hostAdmission?.assertCurrent(signal)
    authorize(ctx);signal.throwIfAborted()
    const now=previewServiceOf(this.ctx),nowCaller=previewServiceOf(ctx)
    if(!now||!nowCaller||original(now)!==original(source)||original(nowCaller)!==original(source)||
       original(this.owner(lane))!==original(owner)||original(ctx.sessionPersistence)!==original(owner)||
       original(ctx.workspaceRegistry)!==original(this.ctx.workspaceRegistry)||original(this.policy(lane)!)!==original(policy))
      return refuse('PAIR_SDK_PREVIEW_OWNER_CHANGED')
    if(policy.kind==='host-product'){if(!('kind' in selection)||selection.kind!=='host-product'||contractVersion!==8)return refuse('PAIR_SDK_PREVIEW_OWNER_REQUIRED');return Object.freeze({...selection,engine:'copilot-sdk' as const,contractVersion:8 as const})}
    if('kind' in selection)return refuse('PAIR_SDK_PREVIEW_OWNER_REQUIRED')
    return Object.freeze({kind:lane,engine:'copilot-sdk' as const,contractVersion,...selection})
  }
  async capabilityPreview(ctx:Context,id:SessionId,signal:AbortSignal){
    authorize(ctx);signal.throwIfAborted()
    const lane=textPolicyOf(this.ctx)?.qualification
    if(!providerLane(lane))return unavailablePreview('session/capabilityProviderPreviewText')
    const owner=this.owner(lane),policy=this.policy(lane)
    const check=()=>{authorize(ctx);signal.throwIfAborted();if(original(this.owner(lane))!==original(owner)||
      original(ctx.sessionPersistence)!==original(owner)||!policy||original(this.policy(lane)!)!==original(policy))
      refuse('PAIR_TEXT_OWNER_CHANGED')}
    check();const seen=await owner.resolveOwner(id,{signal});check()
    if(seen.owner.id!==id||seen.header.id!==id)return refuse('PAIR_TEXT_SESSION_UNQUALIFIED')
    if(seen.owner.kind==='legacy-v4'&&seen.hostReceiptSchema===undefined&&!nativeAgentOf(ctx,id)?.textTurn)
      return Object.freeze({kind:'legacy-native' as const,engine:'pi' as const})
    if(lane!=='provider-text-preview'&&seen.owner.kind==='v5'&&seen.hostReceiptSchema===2&&
       (seen.owner.binding.engineContractVersion===2||lane==='provider-general-tools'&&seen.owner.binding.engineContractVersion===3||lane==='provider-native-context'&&[3,4].includes(seen.owner.binding.engineContractVersion)||lane==='provider-native-system'&&[3,4,5].includes(seen.owner.binding.engineContractVersion)||lane==='provider-native-system-tools'&&[3,4,5,6].includes(seen.owner.binding.engineContractVersion)||lane==='provider-native-system-tool-errors'&&[3,4,5,6,7].includes(seen.owner.binding.engineContractVersion))){
      const historicalVersion=seen.owner.binding.engineContractVersion
      if(historicalVersion===1)return refuse('PAIR_SESSION_V2_EXECUTION_UNQUALIFIED')
      const historicalLane=providerLaneFor(historicalVersion)
      const historical=await this.view(ctx,id,signal,false,historicalLane);check()
      if(historical.engineBinding.engineContractVersion!==historicalVersion)return refuse('PAIR_SESSION_V2_EXECUTION_UNQUALIFIED')
      const {provider,model}=historical.engineBinding.routeRef
      return Object.freeze({kind:historicalLane,engine:'copilot-sdk' as const,contractVersion:historicalVersion,provider,model,readOnly:true as const,tools:false as const,queue:false as const,attachments:false as const,modelSwitch:false as const})
    }
    if(seen.owner.kind!=='v5'||seen.owner.binding.engineContractVersion!==versionFor(lane)||seen.hostReceiptSchema!==2)
      return refuse('PAIR_SESSION_V2_EXECUTION_UNQUALIFIED')
    const view=await this.view(ctx,id,signal,false,lane);check()
    if(view.engineBinding.engineContractVersion!==2&&view.engineBinding.engineContractVersion!==3&&view.engineBinding.engineContractVersion!==4&&view.engineBinding.engineContractVersion!==5&&view.engineBinding.engineContractVersion!==6&&view.engineBinding.engineContractVersion!==7&&view.engineBinding.engineContractVersion!==8)return refuse('PAIR_SESSION_V2_EXECUTION_UNQUALIFIED')
    const binding=view.engineBinding,selection={provider:binding.routeRef.provider,model:binding.routeRef.model}
    const admitted=await this.preview(ctx,id,selection,binding.recoveryId,signal,binding,lane)
    try{check();admitted.lease.assertCurrentNow(signal)
      return Object.freeze({kind:lane,engine:'copilot-sdk' as const,contractVersion:versionFor(lane),
       ...selection,...policy?.kind==='host-product'?{hostProduct:true as const}:{},tools:policy?.kind!=='host-product'&&(lane==='provider-general-tools'||lane==='provider-native-system-tools'||lane==='provider-native-system-tool-errors'),queue:false as const,attachments:false as const,modelSwitch:false as const})
    }finally{admitted.lease.close()}
  }
  rejectLegacyBound(ctx:Context,id:SessionId|undefined):Promise<void>{return rejectLegacyBound(ctx,id)}
  async *follow(ctx:Context,request:TextTargetInput,signal:AbortSignal):AsyncIterable<AnyTextHistory>{
    const lane=request.qualification
    authorize(ctx)
    const owner=original(this.owner(lane,true))
    let dirty=true,notify:()=>void=()=>{},last:string|undefined
    const change=()=>{dirty=true;notify()}
    const off=this.ctx.on('session-persistence/flush',ids=>{if(ids.includes(request.sessionId))change()})
    signal.addEventListener('abort',change,{once:true})
    try{
      while(!signal.aborted){
        if(!dirty){await new Promise<void>(resolve=>{notify=resolve;if(dirty||signal.aborted)resolve()});notify=()=>{}}
        signal.throwIfAborted();dirty=false
        if(original(this.owner(lane,true))!==owner||original(ctx.sessionPersistence)!==owner)refuse('PAIR_TEXT_OWNER_CHANGED')
        let snapshot:AnyTextHistory
        try{snapshot=await this.history(ctx,request,signal)}
        catch(error){
          if((error as {code?:string})?.code!=='PAIR_NATIVE_PUBLICATION_BUSY')throw error
          // Existing publication owns the commit, not this observer. Retry
          // the observation only, never the task, after its flush notification.
          dirty=true;await new Promise(resolve=>setTimeout(resolve,10));continue
        }
        if(original(this.owner(lane,true))!==owner||original(ctx.sessionPersistence)!==owner)refuse('PAIR_TEXT_OWNER_CHANGED')
        if(snapshot.revision!==last){last=snapshot.revision;yield snapshot}
      }
    }finally{off();signal.removeEventListener('abort',change)}
  }
  async create(ctx:Context,request:TextCreateInput,signal:AbortSignal):Promise<TextTarget>{
    const lane=request.qualification
    authorize(ctx);signal.throwIfAborted()
    if(request.engine!=='copilot-sdk')refuse('PAIR_TEXT_ENGINE_UNSUPPORTED')
    const owner=this.owner(lane),registry=this.ctx.workspaceRegistry,policy=this.policy(lane)
    if(lane&&(!policy||!textPolicyOf(ctx)||original(textPolicyOf(ctx)!)!==original(policy)))refuse('PAIR_TEXT_FIXTURE_POLICY_CHANGED')
    const checkPolicy=()=>{if(lane&&(!this.policy(lane)||original(this.policy(lane)!)!==original(policy!)))refuse('PAIR_TEXT_FIXTURE_POLICY_CHANGED')}
    if(original(ctx.sessionPersistence)!==original(owner)||original(ctx.workspaceRegistry)!==original(registry))refuse('PAIR_TEXT_OWNER_CHANGED')
    const id=('session-'+randomUUID()) as SessionId
    const recoveryId=randomUUID(),preview=providerLane(lane)
    if(preview&&((policy?.kind==='host-product'?!/^[a-zA-Z0-9][a-zA-Z0-9_.-]{0,63}$/u.test(request.provider??''):request.provider!=='opencode-go')||typeof request.model!=='string'||!request.workspaceId))refuse('PAIR_SDK_PREVIEW_SELECTION_UNQUALIFIED')
    const selected=preview?await this.preview(ctx,id,{provider:request.provider!,model:request.model!},recoveryId,signal,undefined,lane,request.workspaceId):undefined
    const binding=selected?.binding??Object.freeze({engineId:'copilot-sdk' as const,engineContractVersion:1 as const,recoveryId})
    const plan=selected?undefined:this.plan(id,binding,lane),cwd=selected?.paths.workspace??plan!.workspace
    const workspace=request.workspaceId===undefined?undefined:ctx.workspaceRegistry.get(request.workspaceId)
    if(request.workspaceId!==undefined&&(!workspace||ctx.workspaceRegistry.environments.mainDirectory(workspace.defaultEnvironmentId)!==cwd)){
      selected?.lease.close();refuse('PAIR_TEXT_WORKSPACE_UNQUALIFIED')
    }
    const composition=(lane==='provider-native-system'||lane==='provider-native-system-tools'||lane==='provider-native-system-tool-errors')?await this.agents?.composeAgent(undefined):undefined
    if((lane==='provider-native-system'||lane==='provider-native-system-tools'||lane==='provider-native-system-tool-errors')&&!composition?.agentPreset)refuse('PAIR_NATIVE_SYSTEM_PRESET_REQUIRED')
    const invoke=()=>{
      if(selected){
        authorize(ctx);signal.throwIfAborted();checkPolicy();selected.lease.assertCurrentNow(signal)
        if(original(this.owner(lane))!==original(owner)||original(ctx.sessionPersistence)!==original(owner)||
          original(this.ctx.workspaceRegistry)!==original(registry)||original(ctx.workspaceRegistry)!==original(registry))
          refuse('PAIR_TEXT_OWNER_CHANGED')
      }
      return ctx.agents.create({sessionId:id,meta:{cwd,...composition?.agentPreset?{agentPreset:composition.agentPreset}:{}},...composition?{setup:composition.setup}:{},signal})
    }
    let handle
    try{handle=selected?await nativeFactoryOf(ctx).qualifyProviderPreviewStart(ctx,'create',id,binding,selected.lease,selected.paths,invoke):
      await nativeFactoryOf(ctx).qualifyTextStart(ctx,'create',id,binding,plan!,invoke)}
    catch(error){selected?.lease.close();throw error}
    try{
      signal.throwIfAborted();authorize(ctx);checkPolicy();selected?.lease.assertCurrentNow(signal)
      if(original(this.owner(lane))!==original(owner)||original(ctx.sessionPersistence)!==original(owner)||
        original(this.ctx.workspaceRegistry)!==original(registry)||original(ctx.workspaceRegistry)!==original(registry))
        refuse('PAIR_TEXT_OWNER_CHANGED')
      if(workspace){
        const current=ctx.workspaceRegistry.get(workspace.id)
        if(current!==workspace||ctx.workspaceRegistry.environments.mainDirectory(workspace.defaultEnvironmentId)!==cwd)
          refuse('PAIR_TEXT_SESSION_MEMBERSHIP_CHANGED')
        await workspace.attachSession(id);checkPolicy();selected?.lease.assertCurrentNow(signal)
        if(original(this.owner(lane))!==original(owner)||original(ctx.sessionPersistence)!==original(owner)||
          original(this.ctx.workspaceRegistry)!==original(registry)||original(ctx.workspaceRegistry)!==original(registry)||
          ctx.agents.get(id)!==handle.agent||ctx.sessions.get(id)!==handle.agent.session)refuse('PAIR_TEXT_OWNER_CHANGED')
        if(ctx.workspaceRegistry.get(workspace.id)!==workspace||!workspace.sessionIds.includes(id)||
          ctx.workspaceRegistry.environments.mainDirectory(workspace.defaultEnvironmentId)!==cwd)
          refuse('PAIR_TEXT_SESSION_MEMBERSHIP_CHANGED')
      }
    }catch(error){await handle.dispose();throw error}
    return {sessionId:id}
  }
  discover(ctx:Context,request:FixtureSelection={}):TextDiscovery{
    const lane=request.qualification
    authorize(ctx)
    if(!textPolicyOf(this.ctx))return unavailablePreview('session/discoverText')
    const owner=this.owner(lane)
    if(!this.policy(lane)||lane&&(!textPolicyOf(ctx)||original(textPolicyOf(ctx)!)!==original(this.policy(lane)!))||original(ctx.sessionPersistence)!==original(owner)||
      original(ctx.workspaceRegistry)!==original(this.ctx.workspaceRegistry))refuse('PAIR_TEXT_FIXTURE_UNAVAILABLE')
    return Object.freeze({kind:lane?'awaited-native-read-fixture':'awaited-text-fixture',engine:'copilot-sdk',contractVersion:1})
  }
  async capability(ctx:Context,request:TextTarget,signal:AbortSignal):Promise<TextCapability>{
    const lane=request.qualification
    authorize(ctx);signal.throwIfAborted()
    const owner=this.owner(lane)
    if(original(ctx.sessionPersistence)!==original(owner))refuse('PAIR_TEXT_OWNER_CHANGED')
    const id=request.sessionId
    const live=nativeAgentOf(ctx,id)
    if(live?.textTurn===undefined){
      const observed=await owner.resolveOwner(id,{signal})
      signal.throwIfAborted();authorize(ctx)
      if(original(this.owner(lane))!==original(owner)||original(ctx.sessionPersistence)!==original(owner)||observed.header.id!==id)refuse('PAIR_TEXT_OWNER_CHANGED')
      if(observed.owner.kind==='legacy-v4')return {kind:'legacy-native',engine:'pi'}
      if(observed.owner.binding.engineContractVersion!==1)refuse('PAIR_SESSION_V2_EXECUTION_UNQUALIFIED')
      if(![1,2].includes(observed.hostReceiptSchema??0)||observed.owner.binding.engineId!=='copilot-sdk')refuse('PAIR_TEXT_SESSION_UNQUALIFIED')
    }
    await this.view(ctx,id,signal,false,lane)
    return lane?{kind:'awaited-native-read-fixture',engine:'copilot-sdk',contractVersion:1,tools:'fixture-read-only',queue:false,attachments:false,modelSwitch:false}:{kind:'awaited-text-fixture',engine:'copilot-sdk',contractVersion:1,tools:false,queue:false,attachments:false,modelSwitch:false}
  }
  /** Owner-scoped, read-only observation. Existing execution admission remains authoritative. */
  async executionCapability(ctx:Context,request:TextTarget,signal:AbortSignal):Promise<ExecutionCapability>{
    authorize(ctx);signal.throwIfAborted()
    const id=request.sessionId,lane=request.qualification
    const owner=this.owner(lane),registry=this.ctx.workspaceRegistry,policy=this.policy(lane)
    const approval=owner.nativeApprovalFixtureEnabled===true
    const approvalService=approval?this.ctx.get('approval'):undefined
    const live=nativeAgentOf(ctx,id)
    const check=()=>{
      signal.throwIfAborted();authorize(ctx)
      if(!policy||!this.policy(lane)||original(this.policy(lane)!)!==original(policy)||
        !textPolicyOf(ctx)||original(textPolicyOf(ctx)!)!==original(policy))refuse('PAIR_TEXT_FIXTURE_POLICY_CHANGED')
      if(original(this.owner(lane))!==original(owner)||original(ctx.sessionPersistence)!==original(owner)||
        original(this.ctx.workspaceRegistry)!==original(registry)||original(ctx.workspaceRegistry)!==original(registry)||
        (owner.nativeApprovalFixtureEnabled===true)!==approval||ctx.agents.get(id)!==live)
        refuse('PAIR_TEXT_OWNER_CHANGED')
      if(approval&&(!approvalService||!ctx.get('approval')||original(ctx.get('approval')!)!==original(approvalService)||
        !this.ctx.get('approval')||original(this.ctx.get('approval')!)!==original(approvalService)))refuse('PAIR_TEXT_FIXTURE_POLICY_CHANGED')
    }
    check()
    const seen=await owner.resolveOwner(id,{signal})
    check()
    if(seen.header.id!==id||seen.owner.id!==id)refuse('PAIR_TEXT_SESSION_UNQUALIFIED')
    if(seen.owner.kind==='legacy-v4'){
      if(seen.hostReceiptSchema!==undefined||live?.textTurn)refuse('PAIR_TEXT_SESSION_UNQUALIFIED')
      return Object.freeze({metadataVersion:1,engine:'pi',engineContractVersion:1,profile:'legacy-native',
        state:'legacy-host-managed',text:'native-host',tools:'native-host',approval:'native-host',queue:'native-host',
        attachments:'native-host',modelSwitch:'native-host',subagents:'native-host',maintenance:'native-host',
        cancellation:'native-host',history:'native-host'})
    }
    const binding=seen.owner.binding
    if(![1,2].includes(seen.hostReceiptSchema??0)||binding.engineId!=='copilot-sdk'||binding.engineContractVersion!==1)
      refuse('PAIR_TEXT_SESSION_UNQUALIFIED')
    if(live&&(!live.textTurn||live.textTurn.tools!==(lane?'fixture-read-only':false)||
      Boolean(live.textTurn.takeApprovalAudit)!==approval||ctx.sessions.get(id)!==live.session))refuse('PAIR_TEXT_SESSION_UNQUALIFIED')
    const view=await this.view(ctx,id,signal,false,lane);check()
    if(view.engineBinding.engineId!==binding.engineId||view.engineBinding.engineContractVersion!==binding.engineContractVersion||
      view.engineBinding.recoveryId!==binding.recoveryId)refuse('PAIR_TEXT_SESSION_UNQUALIFIED')
    const attempts=readAttempts(view,lane,approval)
    const state=registry.archivedSessionIds.includes(id)?'archived':attempts.some(x=>x.state==='unresolved')?'unresolved':'observed-readable'
    return Object.freeze({metadataVersion:1,engine:'copilot-sdk',engineContractVersion:1,
      profile:lane?'qualified-fixed-read':'qualified-text',state,text:'awaited-fixture',
      tools:lane?'fixed-read-fixture':'unavailable',approval:lane&&approval?'fixed-read-ask-once':'unavailable',
      queue:'unavailable',attachments:'unavailable',modelSwitch:'unavailable',subagents:'unavailable',
      maintenance:'unavailable',cancellation:'awaited-fixture',history:'durable-no-replay'})
  }
  /** Native V8 rename is a title command, never a submitted model turn.
   * The same exact native resume path handles a cold owner and no dispatch. */
  async renameReceiptTitle(ctx:Context,id:SessionId,title:string):Promise<{title:string;seq:import('@deepseek-ai/dsh-session').SessionSeq}|undefined>{
    const current=nativeAgentOf(ctx,id)
    if(current&&!current.textTurn)return undefined
    const persistence=ctx.get('sessionPersistence') as VersionedSessionOwner|undefined
    const signal=ctx.invocation?.signal
    if(!current){
      if(!persistence?.resolveOwner)return undefined
      const seen=await persistence.resolveOwner(id,signal?{signal}:{}).catch(error=>{if((error as {code?:string})?.code==='PAIR_SESSION_NOT_FOUND')return undefined;throw error})
      if(!ctx.get('sessionPersistence')||original(ctx.get('sessionPersistence')!)!==original(persistence))refuse('PAIR_TEXT_OWNER_CHANGED')
      if(!seen||seen.hostReceiptSchema===undefined)return undefined
    }
    authorize(ctx)
    const lane='provider-native-system-tool-errors' as const,owner=this.owner(lane),registry=this.ctx.workspaceRegistry as Context['workspaceRegistry']&BoundTextAdmissionRegistry,policy=this.policy(lane)
    if(!signal||!policy||this.pending.has(id)||!persistence||original(persistence)!==original(owner)||typeof registry.captureBoundTextMembership!=='function')refuse('PAIR_NATIVE_TITLE_UNAVAILABLE')
    const titles=ctx.get('sessionTitle') as (Context['sessionTitle']&{renameReceiptBound?(session:Agent['session'],title:string,signal:AbortSignal):Promise<{title:string;eventSeq:import('@deepseek-ai/dsh-session').SessionSeq}>})|undefined
    if(!titles?.renameReceiptBound)refuse('PAIR_NATIVE_TITLE_UNAVAILABLE')
    const reservation={kind:'title' as const,cancel:new AbortController(),owner:original(owner),registry:original(registry),qualification:lane,policy:original(policy)}
    this.pending.set(id,reservation)
    const commandSignal=AbortSignal.any([signal,reservation.cancel.signal])
    try{
      const membership=registry.captureBoundTextMembership(id)
      const reassess=()=>{
        authorize(ctx);commandSignal.throwIfAborted()
        if(this.pending.get(id)!==reservation||original(this.owner(lane))!==reservation.owner||original(ctx.sessionPersistence)!==reservation.owner||
          original(this.ctx.workspaceRegistry)!==reservation.registry||original(ctx.workspaceRegistry)!==reservation.registry||
          !this.policy(lane)||original(this.policy(lane)!)!==reservation.policy||!textPolicyOf(ctx)||original(textPolicyOf(ctx)!)!==reservation.policy||
          !ctx.get('sessionTitle')||original(ctx.get('sessionTitle')!)!==original(titles))refuse('PAIR_NATIVE_TITLE_UNAVAILABLE')
        const now=registry.captureBoundTextMembership(id)
        if(now.workspaceId!==membership.workspaceId||now.cwd!==membership.cwd||now.directory!==membership.directory)refuse('PAIR_TEXT_SESSION_MEMBERSHIP_CHANGED')
      }
      const view=await this.view(ctx,id,commandSignal,true,lane)
      reassess()
      if(view.header.cwd!==membership.cwd||view.receipts.at(-1)?.decision.status==='unresolved-no-replay')refuse('PAIR_NATIVE_TITLE_UNAVAILABLE')
      const agent=await this.resumeBoundAgent(ctx,id,view,lane,commandSignal,reassess)
      reassess()
      if(agent.textTurn?.kind!=='copilot-sdk-provider-native-system-tools'||agent.textTurn.tools!==(policy?.kind==='host-product'?false:'native-scoped')||ctx.agents.get(id)!==agent||ctx.sessions.get(id)!==agent.session)refuse('PAIR_TEXT_AGENT_UNAVAILABLE')
      try{const accepted=await titles.renameReceiptBound(agent.session,title,commandSignal);return {title:accepted.title,seq:accepted.eventSeq}}
      catch(error){if(error instanceof SessionTitleInvalidError)throw new RemoteError('session/title-invalid',error.message,{sessionId:id});throw error}
    }finally{if(this.pending.get(id)===reservation)this.pending.delete(id)}
  }
  async history(ctx:Context,request:TextTargetInput,signal:AbortSignal,settleReceipt=false):Promise<AnyTextHistory>{
    const lane=request.qualification
    const view=await this.view(ctx,request.sessionId,signal,false,lane,settleReceipt)
    const attempts=readAttempts(view,lane,this.owner(lane,true).nativeApprovalFixtureEnabled)
    // No partial page or synthesized event; qualification deliberately bounded.
    if(view.events.length>120||(generalLane(lane)?Buffer.byteLength(JSON.stringify({events:view.events,attempts}),'utf8')>64*1024*1024:JSON.stringify(view.events).length>2*1024*1024)||
      view.events.some((event,index)=>event.seq!==index))refuse('PAIR_TEXT_HISTORY_UNQUALIFIED')
    return Object.freeze({engine:'copilot-sdk',contractVersion:versionFor(lane),...lane?{qualification:lane}:{},revision:view.revision,nativeEventCount:view.events.length,events:view.events,attempts}) as AnyTextHistory
  }
  private async resumeBoundAgent(ctx:Context,id:SessionId,view:BoundView,lane:TextLane|undefined,signal:AbortSignal,reassess:()=>void):Promise<NativeTextAgent>{
    let agent:NativeTextAgent|undefined=nativeAgentOf(ctx,id)
      if(!agent){
        const binding=view.engineBinding,composition=binding.engineContractVersion>=6?await this.agents?.composeAgent(view.header.agentPreset):undefined
        if(binding.engineContractVersion>=6&&(!view.header.agentPreset||composition?.agentPreset!==view.header.agentPreset))refuse('PAIR_NATIVE_SYSTEM_PRESET_REQUIRED')
        const invoke=()=>ctx.agents.resume({resumeSessionId:id,...composition?{setup:composition.setup}:{},signal:signal})
        if(binding.engineContractVersion===2||binding.engineContractVersion===3||binding.engineContractVersion===4||binding.engineContractVersion===5||binding.engineContractVersion===6||binding.engineContractVersion===7||binding.engineContractVersion===8){
          const selected=await this.preview(ctx,id,{provider:binding.routeRef.provider,model:binding.routeRef.model},binding.recoveryId,signal,binding,lane as ProviderLane)
          try{reassess();agent=(await nativeFactoryOf(ctx).qualifyProviderPreviewStart(ctx,'resume',id,binding,selected.lease,selected.paths,invoke)).agent}
          catch(error){selected.lease.close();throw error}
        }else agent=(await nativeFactoryOf(ctx).qualifyTextStart(ctx,'resume',id,binding,this.plan(id,binding,lane),invoke)).agent
      }
    return agent
  }
  async submit(ctx:Context,request:TextRequestInput,signal:AbortSignal):Promise<TextResult>{
    const lane=request.qualification
    authorize(ctx);signal.throwIfAborted()
    const {sessionId:id,requestId,text}=request
    if(!uuid.test(requestId)||!checked(text,lane))refuse('PAIR_TEXT_INVALID_REQUEST')
    if(this.pending.has(id))refuse('PAIR_TEXT_REQUEST_BUSY')
    const policy=this.policy(lane)
    if(!policy)refuse('PAIR_TEXT_FIXTURE_UNAVAILABLE')
    const pending={kind:'submit' as const,requestId,text,cancel:new AbortController(),owner:original(this.owner(lane)),registry:original(this.ctx.workspaceRegistry),...lane?{qualification:lane}:{},policy:original(policy!)}
    this.pending.set(id,pending)
    const turnSignal=AbortSignal.any([signal,pending.cancel.signal])
    try{
      const registry=this.ctx.workspaceRegistry as Context['workspaceRegistry']&BoundTextAdmissionRegistry
      if(original(ctx.workspaceRegistry)!==original(registry)||typeof registry.captureBoundTextMembership!=='function')
        refuse('PAIR_TEXT_NATIVE_WORKSPACE_REQUIRED')
      const membership=registry.captureBoundTextMembership(id)
      const assertOrigin=()=>{
        if(!this.policy(lane)||original(this.policy(lane)!)!==pending.policy||lane&&(!textPolicyOf(ctx)||original(textPolicyOf(ctx)!)!==pending.policy))refuse('PAIR_TEXT_FIXTURE_POLICY_CHANGED')
        if(original(this.owner(lane))!==pending.owner||original(ctx.sessionPersistence)!==pending.owner)refuse('PAIR_TEXT_OWNER_CHANGED')
        if(original(this.ctx.workspaceRegistry)!==pending.registry||original(ctx.workspaceRegistry)!==pending.registry)
          refuse('PAIR_TEXT_NATIVE_WORKSPACE_CHANGED')
      }
      const reassess=()=>{
        assertOrigin()
        if(original(this.ctx.workspaceRegistry)!==original(registry)||original(ctx.workspaceRegistry)!==original(registry))
          refuse('PAIR_TEXT_NATIVE_WORKSPACE_CHANGED')
        const current=registry.captureBoundTextMembership(id)
        if(current.workspaceId!==membership.workspaceId||current.cwd!==membership.cwd||current.directory!==membership.directory)
          refuse('PAIR_TEXT_SESSION_MEMBERSHIP_CHANGED')
      }
      const view=await this.view(ctx,id,turnSignal,true,lane),attempts=readAttempts(view,lane,this.owner(lane).nativeApprovalFixtureEnabled)
      reassess()
      if(view.header.cwd!==membership.cwd)refuse('PAIR_TEXT_SESSION_MEMBERSHIP_CHANGED')
      const matching=attempts.filter(x=>x.requestId===requestId)
      if(matching.length>1)refuse('PAIR_TEXT_DUPLICATE_RECEIPT')
      const prior=matching[0]
      if(prior){
        if(prior.text!==text)refuse('PAIR_TEXT_REQUEST_CONFLICT')
        return Object.freeze({requestId,state:prior.state,...prior.finalContent===undefined?{}:{finalContent:prior.finalContent}})
      }
      if(attempts.some(x=>x.state==='unresolved'))refuse('PAIR_TEXT_UNRESOLVED_NO_REPLAY')
      const agent=await this.resumeBoundAgent(ctx,id,view,lane,turnSignal,reassess)
      turnSignal.throwIfAborted();reassess()
      if(agent.textTurn?.tools!==(policy?.kind==='host-product'?false:(lane==='provider-general-tools'||lane==='provider-native-system-tools'||lane==='provider-native-system-tool-errors')?'native-scoped':lane==='native-read-fixture'?'fixture-read-only':false)||providerLane(lane)&&agent.textTurn?.kind!==((lane==='provider-native-system-tools'||lane==='provider-native-system-tool-errors')?'copilot-sdk-provider-native-system-tools':lane==='provider-general-tools'?'copilot-sdk-provider-general-tools':lane==='provider-native-system'?'copilot-sdk-provider-native-system':lane==='provider-native-context'?'copilot-sdk-provider-native-context':lane==='provider-general-text'?'copilot-sdk-provider-general-text':'copilot-sdk-provider-text-preview')||ctx.agents.get(id)!==agent||ctx.sessions.get(id)!==agent.session)refuse('PAIR_TEXT_AGENT_UNAVAILABLE')
      let approvalSeat:BoundApprovalSeat|undefined
      if(lane==='provider-general-tools'||lane==='provider-native-system-tools'||lane==='provider-native-system-tool-errors'||this.owner(lane).nativeApprovalFixtureEnabled){
        const gateway=ctx.typertGateway as typeof ctx.typertGateway&{qualifyBoundApprovalOwner(peer:NonNullable<Context['invocation']>['peer'],agent:Agent,signal:AbortSignal,lane?:'provider-general-tools'):typeof approvalSeat}
        if(original(this.ctx.typertGateway)!==original(gateway)||typeof gateway.qualifyBoundApprovalOwner!=='function')refuse('PAIR_BOUND_APPROVAL_GATEWAY_REQUIRED')
        approvalSeat=(lane==='provider-general-tools'||lane==='provider-native-system-tools'||lane==='provider-native-system-tool-errors')?gateway.qualifyBoundApprovalOwner(ctx.invocation!.peer,agent,turnSignal,'provider-general-tools'):gateway.qualifyBoundApprovalOwner(ctx.invocation!.peer,agent,turnSignal)
        if(!approvalSeat)refuse('PAIR_BOUND_APPROVAL_GATEWAY_REQUIRED')
      }
      try{await agent.textTurn!.submit(text,{requestId,signal:turnSignal,membership,...lane?{assertCurrent:()=>{authorize(ctx);assertOrigin()},...approvalSeat?{approvalSeat}:{}}:{}})}
      finally{approvalSeat?.close()}
      assertOrigin()
      // A response is not a receipt. Re-observe exact committed bytes, not
      // state of the SDK promise. Disconnect/cancellation never resubmits.
      const result=(await this.history(ctx,{sessionId:id,...lane?{qualification:lane}:{}},AbortSignal.any([signal,AbortSignal.timeout(30_000)]),true)).attempts.find(x=>x.requestId===requestId)
      assertOrigin()
      if(!result||result.text!==text)refuse('PAIR_TEXT_RECEIPT_UNCONFIRMED')
      return {requestId,state:result!.state,...result!.finalContent===undefined?{}:{finalContent:result!.finalContent}}
    }finally{if(this.pending.get(id)===pending)this.pending.delete(id)}
  }
  cancel(ctx:Context,request:Readonly<{sessionId:SessionId;requestId:string;qualification?:TextLane}>):Readonly<{requested:true}>{
    const lane=request.qualification
    authorize(ctx)
    if(original(ctx.sessionPersistence)!==original(this.owner(lane)))refuse('PAIR_TEXT_OWNER_CHANGED')
    const pending=this.pending.get(request.sessionId)
    if(!pending||pending.kind!=='submit'||pending.requestId!==request.requestId||pending.qualification!==lane||!this.policy(lane)||original(this.policy(lane)!)!==pending.policy)refuse('PAIR_TEXT_REQUEST_NOT_ACTIVE')
    if(pending!.owner!==original(this.owner(lane))||pending!.registry!==original(this.ctx.workspaceRegistry)||pending!.registry!==original(ctx.workspaceRegistry))
      refuse('PAIR_TEXT_OWNER_CHANGED')
    // Exact request scope, including pre-publication admission. A second
    // caller can never cancel a different job or arm an unrelated Agent.
    pending!.cancel.abort(Error('PAIR_COPILOT_TEXT_CANCELLED'))
    return {requested:true}
  }
}
