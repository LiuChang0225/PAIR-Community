/** PAIR qualification-only real SDK text Agent. No inbox queue, model override,
 * generic tool dispatch or pretending the old synchronous command is durable. */
import {symbols,type Context} from '@deepseek-ai/cordis'
import {agentEvents,assembleContextFor} from '@deepseek-ai/dsh-agent'
import {createUserMessage,createToolResultMessage} from '@deepseek-ai/dsh-llm'
import type {ToolCallId} from '@deepseek-ai/dsh-llm'
import type {ToolDefinition} from '@deepseek-ai/dsh-tools'
import {ToolStep} from '@deepseek-ai/dsh-tools/pipeline'
import {renderPrompt,renderContextSections} from '@deepseek-ai/dsh-system-prompt'
import {RuntimeContextProjection} from './runtime-context.ts'
import {nativeSystemPolicy,type NativeSystemPolicy} from '@pair/session-authority/native-system-policy'
import {captureNativeSdkToolStep,type NativeSdkToolStep} from './copilot-native-tool-step.ts'
import {fixtureToolText,fixtureToolName,fixtureApprovalReason} from '@pair/session-authority/owner'
import type {BoundApprovalAudit,BoundApprovalSeat,BoundApprovalOutcome} from '@pair/copilot-engine-poc/src/native-fixture-tool-turn.mjs'
import {createNativeSdkToolTurn,verifyColdNativeSdkTool} from '@pair/copilot-engine-poc/src/native-sdk-tool-turn.mjs'
import {createNativeFixtureToolBridge,nativeFixturePrompt,verifyColdNativeFixtureTool} from '@pair/copilot-engine-poc/src/native-fixture-tool-turn.mjs'
import type {BoundTextMembership,BoundTextAdmissionRegistry} from '../../../host-integration/workspace-registry-native/src/text-admission-contract.ts'
import type {Agent,AgentOptions,AgentStatus,AgentCancelCause,Model,Inbox} from '@deepseek-ai/dsh-agent'
import {createScope} from '@deepseek-ai/dsh-scope'
import type {Scope} from '@deepseek-ai/dsh-scope'
import type {Session,SessionId} from '@deepseek-ai/dsh-session'
import {bindFixtureRoute,bindProviderPreviewRoute,openFixtureEngine,openServiceFixtureEngine,bindHostFixtureRuntime,openHostProductEngine} from '@pair/copilot-engine-poc/src/engine.mjs'
import type {FixtureRoute,FixtureEngine,FixtureOpenOptions,HostFixtureRuntimeService} from '@pair/copilot-engine-poc/src/engine.mjs'
import {runNativeTextTurn,verifyColdTextCorrelation,verifyColdContextCorrelation} from '@pair/copilot-engine-poc/src/host-native-text-turn.mjs'
import type {NativeTextWriter,TextOutcome} from '@pair/copilot-engine-poc/src/host-native-text-turn.mjs'
import {isGeneralProviderText} from '@pair/session-authority/text-policy'
import {captureNativeContext,captureNativeContinuation} from '@pair/session-authority/native-context'
import type {EngineBinding,CopilotPreviewBindingV2,CopilotGeneralBindingV3,CopilotGeneralToolBindingV4,CopilotContextBindingV5,CopilotSystemContextBindingV6,CopilotSystemToolsBindingV7,CopilotSystemToolErrorsBindingV8} from '@pair/session-authority'

import type {TextFixturePlan,PreviewLease,PreviewService,AwaitedTextTurn,TextRequestAdmission} from '@pair/agent-factory/native-contract'
export type {TextFixturePlan,PreviewLease,PreviewService,AwaitedTextTurn} from '@pair/agent-factory/native-contract'
declare module '@deepseek-ai/cordis' {interface Context {readonly pairSdkTextPreviewRoute?:PreviewService;readonly pairCopilotRuntime?:HostFixtureRuntimeService}}
declare module '@deepseek-ai/dsh-agent' {interface Agent {readonly textTurn?:AwaitedTextTurn}}
const previewPlans=new WeakSet<object>()
const previewRuntimeSeats=new WeakMap<object,HostFixtureRuntimeService>()
const originalService=(value:object)=>Reflect.get(value,symbols.original)??value
const nativePolicyOf=(ctx:Context)=>{const fixture=ctx.get('pairTextFixturePolicy' as never) as unknown as {qualification?:string;nativeToolEligibility?:(definition:ToolDefinition)=>boolean}|undefined;if(fixture)return fixture;const route=ctx.get('pairSdkTextPreviewRoute');return route?.kind==='host-product'?route:undefined}
// A product tool must opt into this narrow transport from its actual
// registered definition owner. It is not an authorization or a name list.
const nativeSdkTextTool=(definition:ToolDefinition)=>Reflect.getOwnPropertyDescriptor(definition,Symbol.for('@pair/native-sdk-text-tool/v1'))?.value===true
const eligibilityOf=(policy:ReturnType<typeof nativePolicyOf>,product:boolean)=>product?nativeSdkTextTool:policy?.nativeToolEligibility
const runtimeOf=(ctx:Context):HostFixtureRuntimeService|undefined=>{
 const value=ctx.get('pairCopilotRuntime')
 return value?originalService(value) as HostFixtureRuntimeService:undefined
}
export function assertPreviewOwner(ctx:Context,plan:TextFixturePlan,signal?:AbortSignal){
 if(!plan.previewLease)return
 const current=ctx.get('pairSdkTextPreviewRoute')
 if(!current||!plan.previewOwner||originalService(current)!==originalService(plan.previewOwner)||!current.owns(plan.previewLease))
   fail('PAIR_SDK_PREVIEW_OWNER_WITHDRAWN')
 if(plan.nativeContextPolicy){const policy=nativePolicyOf(ctx);if(!policy||originalService(policy)!==plan.nativeContextPolicy||policy.qualification!==plan.nativeContextQualification)fail('PAIR_NATIVE_CONTEXT_OWNER_REQUIRED')}
 if(plan.nativeToolPolicy){
  const policy=nativePolicyOf(ctx)
  if(!policy||originalService(policy)!==plan.nativeToolPolicy.origin||policy.qualification!==(plan.nativeContextQualification==='provider-native-system-tool-errors'?'provider-native-system-tool-errors':plan.nativeContextQualification==='provider-native-system-tools'?'provider-native-system-tools':'provider-general-tools')||eligibilityOf(policy,plan.previewLease?.kind==='host-product')!==plan.nativeToolPolicy.eligible)
   fail('PAIR_SDK_NATIVE_TOOL_POLICY_WITHDRAWN')
 }
 const selectedRuntime=previewRuntimeSeats.get(plan)
 if(selectedRuntime){if(runtimeOf(ctx)!==selectedRuntime)fail('PAIR_COPILOT_RUNTIME_UNAVAILABLE');selectedRuntime.assertCurrent(signal)}
 plan.previewLease.assertCurrentNow(signal)
}
export function makeProviderPreviewPlan(ctx:Context,id:SessionId,binding:CopilotPreviewBindingV2|CopilotGeneralBindingV3|CopilotGeneralToolBindingV4|CopilotContextBindingV5|CopilotSystemContextBindingV6|CopilotSystemToolsBindingV7|CopilotSystemToolErrorsBindingV8,lease:PreviewLease,paths:{baseDirectory:string;workspace:string}):TextFixturePlan{
 const service=ctx.get('pairSdkTextPreviewRoute')
 if(!service||!service.owns(lease))return fail('PAIR_SDK_PREVIEW_OWNER_WITHDRAWN')
 const r=lease.route
 if((lease.contractVersion??2)!==(binding.engineContractVersion>=3?3:binding.engineContractVersion)||(binding.engineContractVersion>=3)!==(r.generalText===true))fail('PAIR_SDK_PREVIEW_BINDING_INVALID')
 const exact=(candidate:unknown)=>{
   const b=candidate as {sessionId:string;engineId:string;engineContractVersion:number;sdkSessionId:string;routeId:string;routeRevision:string;modelId:string;routeRef:(CopilotPreviewBindingV2|CopilotGeneralBindingV3|CopilotGeneralToolBindingV4|CopilotContextBindingV5|CopilotSystemContextBindingV6|CopilotSystemToolsBindingV7|CopilotSystemToolErrorsBindingV8)['routeRef']}
   if(!b||b.sessionId!==id||b.engineId!=='copilot-sdk'||b.engineContractVersion!==binding.engineContractVersion||b.sdkSessionId!==binding.recoveryId||
     b.routeId!=='provider-preview'||b.routeRevision!==r.revision||b.modelId!==r.model||b.routeRef?.provider!==r.provider||
     b.routeRef.model!==r.model||b.routeRef.wireApi!==r.wireApi||b.routeRef.revision!==r.revision)fail('PAIR_SDK_PREVIEW_CALLBACK_MISMATCH')
 }
 const common={preview:true as const,...binding.engineContractVersion>=3?{generalText:true as const}:{},...[4,7,8].includes(binding.engineContractVersion)?{nativeTools:true as const}:{},provider:r.provider,sessionId:id,routeId:'provider-preview',revision:r.revision,baseUrl:r.baseUrl,
   model:Object.freeze({id:r.model,wireModel:r.wireModel}),
   assertCurrent:async(b:unknown,signal:AbortSignal)=>{exact(b);await lease.assertCurrent(signal);lease.assertCurrentNow(signal)},
   assertCurrentNow:(b:unknown,signal:AbortSignal)=>{exact(b);lease.assertCurrentNow(signal)}}
 if(lease.kind==='host-product'&&binding.engineContractVersion!==8)fail('PAIR_SDK_PREVIEW_BINDING_INVALID')
 const route:FixtureRoute=lease.kind==='host-product'?
   Object.freeze({...common,hostInference:true as const,api:lease.route.wireApi,generalText:true as const,nativeTools:true as const}):
   Object.freeze({...common,api:lease.route.wireApi,
     getBearerToken:async(b:unknown,signal:AbortSignal)=>{exact(b);const key=await lease.getBearerToken({providerName:r.provider,sessionId:binding.recoveryId},signal);exact(b);lease.assertCurrentNow(signal);return key}})
 let nativeToolPolicy:TextFixturePlan['nativeToolPolicy']
 if([4,7,8].includes(binding.engineContractVersion)){
  const policy=nativePolicyOf(ctx)
  if(!policy||!Object.isFrozen(originalService(policy))||policy.qualification!==(binding.engineContractVersion===8?'provider-native-system-tool-errors':binding.engineContractVersion===7?'provider-native-system-tools':'provider-general-tools')||typeof eligibilityOf(policy,lease.kind==='host-product')!=='function')
   return fail('PAIR_SDK_NATIVE_TOOL_POLICY_REQUIRED')
  nativeToolPolicy=Object.freeze({origin:originalService(policy),eligible:eligibilityOf(policy,lease.kind==='host-product')!})
 }
 const contextQualification=binding.engineContractVersion===8?'provider-native-system-tool-errors':binding.engineContractVersion===7?'provider-native-system-tools':binding.engineContractVersion===6?'provider-native-system':'provider-native-context'
 const contextSeat=binding.engineContractVersion>=5?nativePolicyOf(ctx):undefined
 if(binding.engineContractVersion>=5&&(!contextSeat||!Object.isFrozen(originalService(contextSeat))||contextSeat.qualification!==contextQualification||typeof lease.beginNativeRequest!=='function'))fail('PAIR_NATIVE_CONTEXT_OWNER_REQUIRED')
 const plan=Object.freeze({...paths,route,previewLease:lease,previewOwner:service,...contextSeat?{nativeContextPolicy:originalService(contextSeat),nativeContextQualification:contextQualification}:{},...nativeToolPolicy?{nativeToolPolicy}:{}})
 // Capture the selected optional service at fixture admission; owner loss
 // cannot choose the old standalone import. Unregistered historical fixture
 // plans remain exactly that: private qualification, not product readiness.
 const selectedRuntime=runtimeOf(ctx)
 if(lease.kind==='host-product'&&(!selectedRuntime||binding.engineContractVersion!==8||service.kind!=='host-product'||!lease.paths||!lease.prepareState))fail('PAIR_COPILOT_RUNTIME_UNAVAILABLE')
 if(selectedRuntime){
  bindHostFixtureRuntime(()=>runtimeOf(ctx)===selectedRuntime?selectedRuntime:undefined)
  previewRuntimeSeats.set(plan,selectedRuntime)
 }
 previewPlans.add(plan);checkFixturePlan(plan,id,binding);return plan
}
const fail=(code:string):never=>{throw Error(code)}
const unsupported=():never=>fail('PAIR_COPILOT_TEXT_ONLY_SYNC_CONTROL_UNSUPPORTED')
export function checkFixturePlan(plan:TextFixturePlan,id:SessionId,binding:EngineBinding):FixtureRoute {
 const r=plan?.route
 if(binding.engineContractVersion!==1){
   const l=plan?.previewLease,ref=binding.routeRef
   if(!Object.isFrozen(plan)||!previewPlans.has(plan)||!l||!plan.previewOwner||!Object.isFrozen(l)||!plan.previewOwner.owns(l)||plan.toolFixture||
     (l.contractVersion??2)!==(binding.engineContractVersion>=3?3:binding.engineContractVersion)||(binding.engineContractVersion>=3)!==(l.route.generalText===true)||Boolean(plan.nativeToolPolicy)!==[4,7,8].includes(binding.engineContractVersion)||l.sdkSessionId!==binding.recoveryId||l.hostSessionId!==id||l.route.provider!==ref.provider||l.route.model!==ref.model||l.route.wireApi!==ref.wireApi||l.route.revision!==ref.revision||
     r.provider!==ref.provider||r.model.id!==ref.model||r.model.wireModel!==l.route.wireModel||r.api!==ref.wireApi||r.revision!==ref.revision||r.baseUrl!==l.route.baseUrl)
     fail('PAIR_SDK_PREVIEW_BINDING_INVALID')
   l.assertCurrentNow();bindProviderPreviewRoute(r,id,binding.recoveryId,ref,binding.engineContractVersion);return r
 }
 if(plan?.previewLease||plan?.previewOwner||plan?.nativeToolPolicy)fail('PAIR_SDK_PREVIEW_BINDING_INVALID')
 if(!Object.isFrozen(plan)||!r||!Object.isFrozen(r)||!Object.isFrozen(r.model)||r.sessionId!==id||
   binding.engineId!=='copilot-sdk'||r.provider!=='fixture'||r.routeId!=='fixture-route'||
   r.revision!=='r1'||r.model.id!=='fixture-model'||r.model.wireModel!=='fixture-wire-alias'||r.model.modelId!=='gpt-5')
  fail('PAIR_COPILOT_FIXTURE_ROUTE_UNQUALIFIED')
 if(plan.toolFixture&&(!Object.isFrozen(plan.toolFixture)||plan.toolFixture.kind!=='native-read-fixture'||typeof plan.toolFixture.observeResultDispatch!=='function'||plan.toolFixture.requiresApproval!==undefined&&plan.toolFixture.requiresApproval!==true))
  fail('PAIR_COPILOT_FIXTURE_TOOL_PLAN_UNQUALIFIED')
 bindFixtureRoute(r,id,binding.recoveryId)
 return r
}
export interface CopilotTextController {
 readonly agent:Agent&{fenceForUpdate():{busy:boolean;valid():boolean;reopen():void}}
 open(resume:boolean):Promise<void>
 stop():Promise<void>
}
type DriverInput=[Context,SessionId,Session,NativeTextWriter,EngineBinding,TextFixturePlan,AbortSignal,()=>void,()=>boolean]
export function createCopilotTextDriver(...input:DriverInput):CopilotTextController{return CopilotTextDriver.create(...input)}
class CopilotTextDriver implements Agent {
 readonly #scope:Scope
 readonly #loopCtx:Context
 readonly #writer:NativeTextWriter
 readonly #binding:EngineBinding
 readonly #plan:TextFixturePlan
 readonly #signal:AbortSignal
 readonly #assertOwner:()=>void
 readonly #lifecycleReady:()=>boolean
 readonly ctx:Context
 readonly options:AgentOptions
 readonly model:Model
 readonly inbox:Inbox
 readonly textTurn:AwaitedTextTurn
 readonly #events:ReturnType<typeof agentEvents>
 readonly #runtimeContext?:RuntimeContextProjection
 readonly #lifetime=new AbortController()
 readonly #toolDefinition:ToolDefinition|undefined
 readonly #toolService:Context['tools']|undefined
 #toolInvocation:{step:ToolStep;callId:string;name:string;reads:number;assertTurn:()=>void;audit?:BoundApprovalAudit;seat?:BoundApprovalSeat;taken?:boolean;approved?:boolean}|undefined
 #toolBridge:ReturnType<typeof createNativeFixtureToolBridge>|undefined
 #generalToolBridge:ReturnType<typeof createNativeSdkToolTurn>|undefined
 #nativeTools:NativeSdkToolStep|undefined
 #ready=false
 #retired=false
 #updateFenced=false
 #engine:FixtureEngine|undefined
 #opening:Promise<FixtureEngine>|undefined
 #work:Promise<TextOutcome>|undefined
 #turnAbort:AbortController|undefined
 #ending:Promise<void>|undefined
 #status:AgentStatus='idle'
 private constructor(loopCtx:Context,readonly id:SessionId,readonly session:Session,writer:NativeTextWriter,
  binding:EngineBinding,plan:TextFixturePlan,signal:AbortSignal,
  assertOwner:()=>void,lifecycleReady:()=>boolean){
  const route=checkFixturePlan(plan,id,binding)
  this.#loopCtx=loopCtx;this.#writer=writer;this.#binding=binding;this.#plan=plan
  this.#signal=signal;this.#assertOwner=assertOwner;this.#lifecycleReady=lifecycleReady
  this.#scope=createScope(loopCtx,this);this.ctx=this.#scope.ctx
  this.#events=agentEvents(loopCtx,this)
  if(binding.engineContractVersion>=6){if(binding.engineContractVersion===6)this.ctx.tools.restrict({allow:[]});this.#runtimeContext=new RuntimeContextProjection(this.ctx,session)}
  // Native archive follow-up is emitted after durable archive admission.
  // It closes the race where default archive sampled idle immediately
  // before this driver became running. Forced stop already uses native
  // AgentRegistry's workspace/session-stop provider.
  this.ctx.on('workspace/session-archived',({sessionId})=>{
    if(sessionId===this.id&&loopCtx.agents.get(this.id)===this&&
      loopCtx.sessions.get(this.id)===this.session&&this.status==='running')this.cancel({kind:'user'})
  })
  this.options=Object.freeze({provider:route.provider,model:route.model.id})
  this.model=Object.freeze({current:()=>Object.freeze({provider:route.provider,model:route.model.id}),select:unsupported})
  const empty=Object.freeze([])
  this.inbox=Object.freeze({nextTurn:empty,nextStep:empty,clear:unsupported,append:unsupported,prepend:unsupported,replace:unsupported,remove:unsupported,splice:unsupported})
  if(plan.toolFixture){
    // One scoped native definition. The stock registry, inherited mask and
    // real ToolRuntime continue to own all policy and execution.
    this.#toolService=loopCtx.tools
    this.ctx.tools.restrict({allow:[]})
    const definition:ToolDefinition=Object.freeze({
      name:fixtureToolName,description:'Read the single synthetic document by its exact fixture identifier.',
      parameters:{type:'object',properties:{id:{type:'string',enum:['doc-a']}},required:['id'],additionalProperties:false},
      output:{schema:{type:'string'},render:(_args:unknown,value:unknown)=>[{type:'text' as const,text:String(value)}]},
      execute:async(args,exec)=>{
        const call=this.#toolInvocation
        this.#assertLive();exec.signal.throwIfAborted()
        if(!call||call.reads!==0||exec.agent!==this||exec.definition!==definition||exec.toolStep!==call.step||
          exec.callId!==call.callId||JSON.stringify(args)!=='{"id":"doc-a"}')fail('PAIR_NATIVE_TOOL_BODY_UNQUALIFIED')
        call.assertTurn();this.#assertTool(call.step,call.callId)
        if(plan.toolFixture?.requiresApproval){if(!call.approved)fail('PAIR_NATIVE_APPROVAL_BODY_UNAUTHORIZED');call.seat!.assertCurrent()}
        call.reads++
        return fixtureToolText
      },
    })
    this.#toolDefinition=definition
    this.ctx.tools.register(definition)
    this.ctx.tools.guard(exec=>{
      const call=this.#toolInvocation
      if(!call||exec.agent!==this||exec.definition!==definition||exec.toolStep!==call.step||exec.callId!==call.callId)
        return 'PAIR_NATIVE_TOOL_CALL_UNQUALIFIED'
      try{this.#assertLive();exec.signal.throwIfAborted();call.assertTurn();this.#assertTool(call.step,call.callId)}
      catch{return 'PAIR_NATIVE_TOOL_SCOPE_REVOKED'}
    })
    this.#toolBridge=createNativeFixtureToolBridge({writer,route,assertTool:(step,callId)=>this.#assertTool(step,callId),
      invokeTool:(step,callId,args,signal,assertTurn,audit,seat)=>this.#invokeNativeTool(step,callId,args,signal,assertTurn,audit,seat),
      requiresApproval:plan.toolFixture.requiresApproval===true,observeResultDispatch:plan.toolFixture.observeResultDispatch})
  }
  if(plan.nativeToolPolicy){
    this.#generalToolBridge=createNativeSdkToolTurn({writer,route,assertTool:step=>{
      this.#assertLive()
      if(!this.#nativeTools||this.#nativeTools.toolStep!==step)fail('PAIR_SDK_NATIVE_TOOL_SCOPE_CHANGED')
      this.#nativeTools!.assertCurrent()
    },invokeTool:(step,callId,name,args,signal,assertTurn,audit,seat)=>this.#invokeGeneralNativeTool(step,callId,name,args,signal,assertTurn,audit,seat)})
  }
  this.textTurn=Object.freeze({kind:plan.previewLease?([7,8].includes(binding.engineContractVersion)?'copilot-sdk-provider-native-system-tools':binding.engineContractVersion===4?'copilot-sdk-provider-general-tools':binding.engineContractVersion===6?'copilot-sdk-provider-native-system':binding.engineContractVersion===5?'copilot-sdk-provider-native-context':binding.engineContractVersion===3?'copilot-sdk-provider-general-text':'copilot-sdk-provider-text-preview'):plan.toolFixture?'copilot-sdk-native-tool-qualification':'copilot-sdk-text-only-qualification',
    tools:plan.previewLease?.kind==='host-product'?false:plan.nativeToolPolicy?'native-scoped':plan.toolFixture?'fixture-read-only':false,durableInbox:false,modelSwitch:false,
    ...plan.toolFixture?.requiresApproval||plan.nativeToolPolicy?{takeApprovalAudit:(service:object,request:{agent:Agent;toolName:string;callId?:string;reason?:string})=>this.#takeApprovalAudit(service,request)}:{},
    submit:(prompt:string,request?:TextRequestAdmission)=>this.#submit(prompt,request)})
 }
 static create(...input:DriverInput):CopilotTextController{
   const agent=new CopilotTextDriver(...input)
   return Object.freeze({agent,open:(resume:boolean)=>agent.#open(resume),stop:()=>agent.#stop()})
 }
 /** Same reversible native Agent owner fence as Pi; no stop or writer authority. */
 fenceForUpdate(){
   if(this.#updateFenced)fail('PAIR_CORE_UPDATE_FENCED')
   this.#updateFenced=true
   const quiet=()=>this.#updateFenced&&this.#ready&&this.#lifecycleReady()&&
     !!this.#engine&&!this.#ending&&!this.#retired&&!this.#work&&!this.#turnAbort&&
     !this.#toolInvocation&&!this.#nativeTools&&!this.#signal.aborted&&!this.#lifetime.signal.aborted&&this.#status==='idle'
   const busy=!quiet()
   return Object.freeze({busy,valid:quiet,reopen:()=>{
     if(!this.#updateFenced)fail('PAIR_CORE_UPDATE_FENCED')
     this.#updateFenced=false
   }})
 }
 get status():AgentStatus{return this.#status}
 #setStatus(status:AgentStatus){if(this.#status!==status){this.#status=status;this.#events.emit('agent/status',{status})}}
 #assertLive(){
   this.#signal.throwIfAborted();this.#lifetime.signal.throwIfAborted()
   this.#assertOwner();assertPreviewOwner(this.#loopCtx,this.#plan,this.#signal)
   if(this.#retired)fail('PAIR_COPILOT_TEXT_DRIVER_RETIRED')
 }
 #assertTool(step?:ToolStep,callId?:string){
   this.#assertLive()
   const original=(value:object)=>Reflect.get(value,symbols.original)??value
   const service=this.#loopCtx.get('tools')
   if(!this.#toolDefinition||!this.#toolService||!service||original(service)!==original(this.#toolService))
     fail('PAIR_NATIVE_TOOL_REGISTRY_CHANGED')
   const tools=service.getAll(this)
   if(tools.length!==1||tools[0]!==this.#toolDefinition||service.get(fixtureToolName,this)!==this.#toolDefinition||
      step&&(step.agent!==this||step.declarations.length!==1||!step.declares(this.#toolDefinition)))
     fail('PAIR_NATIVE_TOOL_SCOPE_REVOKED')
   if(callId!==undefined&&this.#toolInvocation&&this.#toolInvocation.callId!==callId)fail('PAIR_NATIVE_TOOL_CALL_CHANGED')
 }
 #takeApprovalAudit(service:object,request:{agent:Agent;toolName:string;callId?:string;reason?:string}){
   const call=this.#toolInvocation
   const original=(v:object)=>Reflect.get(v,symbols.original)??v
   const current=this.#loopCtx.get('approval')
   if((!this.#plan.toolFixture?.requiresApproval&&!this.#plan.nativeToolPolicy)||!current||original(current)!==original(service)||
      !call?.audit||!call.seat||call.taken||request.agent!==this||request.toolName!==call.name||request.callId!==call.callId||
      (!this.#plan.nativeToolPolicy&&request.reason!==fixtureApprovalReason))return fail('PAIR_NATIVE_APPROVAL_CLAIM_INVALID')
   const assertCall=()=>{call.assertTurn();if(this.#plan.nativeToolPolicy){if(this.#nativeTools?.toolStep!==call.step)fail('PAIR_SDK_NATIVE_TOOL_SCOPE_CHANGED');this.#nativeTools!.assertCurrent()}else this.#assertTool(call.step,call.callId)}
   assertCall();call.taken=true
   const audit=call.audit,seat=call.seat
   let askedId:string|undefined,proved:'allowed-once'|'rejected'|undefined,decided=false
   const check=()=>{assertCall();if(this.#toolInvocation!==call||original(this.#loopCtx.get('approval')!)!==original(service))fail('PAIR_NATIVE_APPROVAL_CLAIM_CHANGED')}
   return Object.freeze({
    asked:async(id:string,reason?:string)=>{check();if(askedId||reason!==request.reason)fail('PAIR_NATIVE_APPROVAL_CLAIM_INVALID');await audit.asked(id,reason);check();askedId=id},
    arm:(req:object)=>{check();if(!askedId||Reflect.get(req,'approvalRequestId')!==askedId||Reflect.get(req,'agent')!==this||Reflect.get(req,'callId')!==call.callId)fail('PAIR_NATIVE_APPROVAL_CLAIM_INVALID');seat.arm(req)},
    consume:(req:object,outcome:'allowed-once'|'rejected')=>{check();if(!askedId||proved||decided||!seat.consume(req,outcome))return false;proved=outcome;return true},
    decided:async(id:string,outcome:BoundApprovalOutcome)=>{
      check();if(!askedId||id!==askedId||decided||(['allowed-once','rejected'].includes(outcome)&&proved!==outcome))fail('PAIR_NATIVE_APPROVAL_CLAIM_INVALID')
      if(outcome==='allowed-once')seat.assertCurrent()
      await audit.decided(id,outcome);check();decided=true
      if(outcome==='allowed-once'){seat.assertCurrent();call.approved=true}
    }
   })
 }
 async #invokeNativeTool(step:ToolStep,callId:string,args:string,signal:AbortSignal,assertTurn:()=>void,audit?:BoundApprovalAudit,seat?:BoundApprovalSeat){
   assertTurn();this.#assertTool(step,callId);signal.throwIfAborted()
   if(this.#toolInvocation||JSON.stringify(JSON.parse(args))!=='{"id":"doc-a"}')fail('PAIR_NATIVE_TOOL_CALL_UNQUALIFIED')
   const call={step,callId,name:fixtureToolName,reads:0,assertTurn,audit,seat,approved:false};this.#toolInvocation=call
   try{
     const authority=this.#nativeTools
     if(!authority||authority.toolStep!==step)fail('PAIR_SDK_NATIVE_TOOL_SCOPE_CHANGED')
     const outcome=await authority!.execute({callId,name:fixtureToolName,arguments:args},signal,()=>{assertTurn();this.#assertTool(step,callId)})
     signal.throwIfAborted();assertTurn();this.#assertTool(step,callId)
     const row=outcome.results[0]
     if(this.#plan.toolFixture?.requiresApproval){if(!call.approved)fail('PAIR_NATIVE_APPROVAL_BODY_UNAUTHORIZED');seat!.assertCurrent()}
     if(outcome.results.length!==1||outcome.additionalContexts.length||outcome.concluded||row?.callId!==callId||
       row.result.isError||row.result.content.length!==1||row.result.content[0].type!=='text'||row.result.content[0].text!==fixtureToolText||
       call.reads!==1)fail('PAIR_NATIVE_TOOL_RESULT_UNQUALIFIED')
     return {message:createToolResultMessage({callId:callId as ToolCallId,content:row.result.content,isError:false}),reads:1 as const}
   }finally{this.#toolInvocation=undefined}
 }
 async #invokeGeneralNativeTool(step:ToolStep,callId:string,name:string,args:string,signal:AbortSignal,assertTurn:()=>void,audit:BoundApprovalAudit,seat:BoundApprovalSeat){
   assertTurn();signal.throwIfAborted()
   if(this.#toolInvocation||!this.#nativeTools||this.#nativeTools.toolStep!==step)fail('PAIR_NATIVE_TOOL_CALL_UNQUALIFIED')
   const call={step,callId,name,reads:0,assertTurn,audit,seat,approved:false,taken:false};this.#toolInvocation=call
   try{
     const outcome=await this.#nativeTools!.execute({callId,name,arguments:args},signal,assertTurn)
     signal.throwIfAborted();assertTurn()
     const row=outcome.results[0]
     const error=row?.result.isError?row.result.error.info:undefined
     const expectedFailure=this.#binding.engineContractVersion===8&&row?.result.isError&&error?.code==='FS_NOT_FOUND'
     if(call.taken&&!call.approved||outcome.results.length!==1||outcome.additionalContexts.length||outcome.concluded||row?.callId!==callId||
       row.result.isError&&!expectedFailure||row.result.content.length!==1||row.result.content[0].type!=='text')fail('PAIR_NATIVE_TOOL_RESULT_UNQUALIFIED')
     return {message:createToolResultMessage({callId:callId as ToolCallId,content:row.result.content,isError:row.result.isError}),...(error===undefined?{}:{error}),...(row.result.meta===undefined?{}:{meta:row.result.meta})}
   }finally{this.#toolInvocation=undefined}
 }
 /** The original native SystemPrompt service and the actual scope/tool step
  * own assembly; static SDK policy is a projection, not another prompt engine. */
 async #assembleNativeSystem(signal:AbortSignal){
   this.#assertLive();signal.throwIfAborted()
   const owner=this.#loopCtx.get('systemPrompt');if(!owner)fail('PAIR_NATIVE_SYSTEM_POLICY_UNQUALIFIED')
   const general=[7,8].includes(this.#binding.engineContractVersion)
   const captured=general?(this.#nativeTools??captureNativeSdkToolStep(this.#loopCtx,this,this.#plan.nativeToolPolicy!.eligible,()=>this.#assertLive(),true)):undefined
   captured?.assertCurrent();const toolStep=captured?.toolStep??ToolStep.capture(this.#loopCtx.tools,this)
   if(!general&&toolStep.declarations.length)fail('PAIR_NATIVE_SYSTEM_TOOL_SCOPE_UNQUALIFIED')
   const selection=this.model.current()!,assembly=await owner.assemble({...assembleContextFor(this,signal),modelSelection:selection,toolStep})
   signal.throwIfAborted();this.#assertLive()
   const assertSystemOwner=()=>{const current=this.#loopCtx.get('systemPrompt');if(!current||originalService(current)!==originalService(owner))fail('PAIR_NATIVE_SYSTEM_OWNER_CHANGED')}
   assertSystemOwner();captured?.assertCurrent();if(!general&&assembly.tools.length||general&&(!captured||assembly.tools.length!==captured.declarations.length||assembly.tools.some(t=>!captured.declarations.some(d=>d.name===t.name))))fail('PAIR_NATIVE_SYSTEM_TOOL_SCOPE_UNQUALIFIED')
   const policy=nativeSystemPolicy(assembly.sections.filter(s=>!s.retire).map(s=>({name:s.name,order:s.order,text:renderPrompt({...assembly,sections:[s]})})))
   return {owner,assembly,selection,policy,assertSystemOwner}
 }
 #openFixture(options:FixtureOpenOptions):Promise<FixtureEngine>{
   const selectedRuntime=previewRuntimeSeats.get(this.#plan)
   if(this.#plan.previewLease?.kind==='host-product'){
     const lease=this.#plan.previewLease,owner=this.#plan.previewOwner!
     if(!selectedRuntime)fail('PAIR_COPILOT_RUNTIME_UNAVAILABLE')
     return openHostProductEngine(options,{lookupRuntime:()=>runtimeOf(this.#loopCtx)===selectedRuntime?selectedRuntime:undefined,lookupRoute:()=>{const current=this.#loopCtx.get('pairSdkTextPreviewRoute');return current&&originalService(current)===originalService(owner)?originalService(owner):undefined},lease})
   }
   if(!selectedRuntime)return openFixtureEngine(options)
   const admission=bindHostFixtureRuntime(()=>runtimeOf(this.#loopCtx)===selectedRuntime?selectedRuntime:undefined)
   return openServiceFixtureEngine(options,admission)
 }
 async #reconfigureNativeSystem(policy:NativeSystemPolicy,signal:AbortSignal,check:()=>void){
   const old=this.#engine;if(!old)fail('PAIR_NATIVE_SYSTEM_POLICY_UNQUALIFIED')
   if(old.systemPolicySha256===policy.sha256)return
   check();const prior=await this.#writer.nativeProjection({signal});check()
   if(prior.receipts.some(p=>p.decision.status!=='complete'))fail('PAIR_COPILOT_UNRESOLVED_NO_REPLAY')
   const history=await old.history({native:true});for(const p of prior.receipts){if([7,8].includes(this.#binding.engineContractVersion))verifyColdNativeSdkTool(prior,history,p.scope.attemptId);else await verifyColdContextCorrelation(prior,history,p.scope.attemptId)}
   check();await old.close();check();this.#engine=undefined
   const {route,baseDirectory,workspace}=this.#plan,b=this.#binding;if(b.engineContractVersion<6)fail('PAIR_NATIVE_SYSTEM_POLICY_UNQUALIFIED')
   this.#opening=this.#openFixture({route,binding:bindProviderPreviewRoute(route,this.id,b.recoveryId,b.routeRef,b.engineContractVersion),baseDirectory,workspace,signal:AbortSignal.any([this.#signal,this.#lifetime.signal]),resume:true,nativeSystemPolicy:policy,...[7,8].includes(b.engineContractVersion)?{strictTool:true as const,hostTool:this.#boundGeneralTool() }:{textOnly:true as const}})
   this.#engine=await this.#opening;check()
   const restored=await this.#engine.history({native:true});for(const p of prior.receipts){if([7,8].includes(this.#binding.engineContractVersion))verifyColdNativeSdkTool(prior,restored,p.scope.attemptId);else await verifyColdContextCorrelation(prior,restored,p.scope.attemptId)}
   check()
 }
 #boundGeneralTool(){
   const bridge=this.#generalToolBridge!;return Object.freeze({...bridge.hostTool,declarations:()=>{this.#assertLive();if(!this.#nativeTools)fail('PAIR_SDK_NATIVE_TOOL_SCOPE_CHANGED');this.#nativeTools!.assertCurrent();return this.#nativeTools!.declarations}})
 }
 /** Unpublished acquisition, exact host writer already admitted. */
 async #open(resume:boolean):Promise<void>{
   const leaveNative=this.#plan.previewLease?.beginNativeRequest?.(this.#signal)
   try{
   if(this.#opening)fail('PAIR_COPILOT_DRIVER_ALREADY_OPENED')
   this.#assertLive()
   // This call requires the native Session announced; factory calls it only
   // after the owned preparation is entered and announced, before Agent setup.
   const prior=await this.#writer.nativeProjection({signal:this.#signal})
   this.#assertLive()
   if(prior.receipts.some(p=>p.decision.status!=='complete'))fail('PAIR_COPILOT_UNRESOLVED_NO_REPLAY')
   if(!resume&&(prior.events.length!==(prior.initialPermission?3:0)||prior.receipts.length))fail('PAIR_COPILOT_CREATE_NOT_EMPTY')
   if(resume&&prior.events.some(e=>e.type==='assistant/message'&&
     (e.data.message.source.kind!=='model'||e.data.message.source.provider!==this.#plan.route.provider||
      e.data.message.source.model!==this.#plan.route.model.id)))fail('PAIR_COPILOT_COLD_ROUTE_MISMATCH')
   const {route,baseDirectory,workspace}=this.#plan
   const signal=AbortSignal.any([this.#signal,this.#lifetime.signal])
   if(this.#toolBridge)this.#assertTool()
   const systemPolicy=this.#binding.engineContractVersion>=6?(await this.#assembleNativeSystem(signal)).policy:undefined
   const common={route,binding:this.#binding.engineContractVersion!==1?bindProviderPreviewRoute(route,this.id,this.#binding.recoveryId,this.#binding.routeRef,this.#binding.engineContractVersion):bindFixtureRoute(route,this.id,this.#binding.recoveryId),baseDirectory,workspace,signal,resume}
   const toolBridge=this.#generalToolBridge??this.#toolBridge
   this.#opening=toolBridge?this.#openFixture({...common,strictTool:true,...systemPolicy?{nativeSystemPolicy:systemPolicy}:{},hostTool:Object.freeze({
     ...toolBridge.hostTool,declarations:()=>{
       this.#assertLive()
       if(!this.#nativeTools)fail('PAIR_SDK_NATIVE_TOOL_SCOPE_CHANGED')
       this.#nativeTools!.assertCurrent()
       return this.#nativeTools!.declarations
     }
   })}):
     this.#openFixture({...common,textOnly:true,...systemPolicy?{nativeSystemPolicy:systemPolicy}:{}})
   this.#engine=await this.#opening
   this.#assertLive()
   if(resume){
      const history=await this.#engine.history({native:true})
      for(const p of prior.receipts){
        if(this.#generalToolBridge){verifyColdNativeSdkTool(prior,history,p.scope.attemptId)}
        else if(p.entries.some(e=>e.kind==='tool-intent')){if(!this.#toolBridge)fail('PAIR_NATIVE_TOOL_HISTORY_UNQUALIFIED');verifyColdNativeFixtureTool(prior,history,p.scope.attemptId,this.#plan.toolFixture?.requiresApproval===true)}
        else if(this.#binding.engineContractVersion>=5)await verifyColdContextCorrelation(prior,history,p.scope.attemptId)
        else verifyColdTextCorrelation(prior,history,p.scope.attemptId)
      }
      this.#assertLive()
   }
   this.#ready=true
   }finally{leaveNative?.()}
 }
 #submit(prompt:string,request?:TextRequestAdmission):Promise<TextOutcome>{
   let leaveNative:(()=>void)|undefined
   try{
     if(this.#updateFenced)fail('PAIR_CORE_UPDATE_FENCED')
     this.#assertLive()
     if(!this.#ready||!this.#lifecycleReady()||this.#loopCtx.agents.get(this.id)!==this||
        this.#loopCtx.sessions.get(this.id)!==this.session)fail('PAIR_COPILOT_AGENT_NOT_PUBLISHED')
     if(this.#work)fail('PAIR_COPILOT_ONE_ACTIVE_TURN')
     if(this.#binding.engineContractVersion>=3?!isGeneralProviderText(prompt):this.#toolBridge?prompt!==nativeFixturePrompt:prompt!=='FIXTURE:WARMUP'&&prompt!=='FIXTURE:HOLD')fail(this.#binding.engineContractVersion>=3?'PAIR_COPILOT_GENERAL_TEXT_INVALID':'PAIR_COPILOT_ONLY_SYNTHETIC_PROMPT')
     request?.signal.throwIfAborted()
     if(this.#plan.toolFixture?.requiresApproval||this.#plan.nativeToolPolicy){if(!request?.approvalSeat)fail('PAIR_NATIVE_APPROVAL_SEAT_REQUIRED');request.approvalSeat.assertCurrent()}
     const original=(value:object)=>Reflect.get(value,symbols.original)??value
     const registry=this.#loopCtx.get('workspaceRegistry') as (Context['workspaceRegistry']&BoundTextAdmissionRegistry)|undefined
     const needsWorkspace=request!==undefined||this.session.header.cwd!==undefined
     if(needsWorkspace&&(!registry||typeof registry.admitBoundTextCommit!=='function'||
       typeof registry.captureBoundTextMembership!=='function'||typeof registry.assertBoundTextMembership!=='function'))
       fail('PAIR_TEXT_NATIVE_WORKSPACE_REQUIRED')
     const membership=needsWorkspace?(request?.membership??registry!.captureBoundTextMembership(this.id)):undefined
     const engine=this.#engine!
     const abort=new AbortController()
     const signal=AbortSignal.any([this.#signal,this.#lifetime.signal,abort.signal,...this.#plan.previewLease?[this.#plan.previewLease.signal]:[],...request?[request.signal]:[]])
     const check=()=>{
       this.#assertLive();signal.throwIfAborted();request?.assertCurrent?.()
       if(membership){
         const current=this.#loopCtx.get('workspaceRegistry')
         if(!current||original(current)!==original(registry!))fail('PAIR_TEXT_NATIVE_WORKSPACE_CHANGED')
         registry!.assertBoundTextMembership(this.session,membership,signal)
       }
     }
     check()
     const admitPrefix=async <T>(position:{turn:number;step:number},commit:(nativeContext?:readonly unknown[],systemAdmission?:Readonly<{updates:readonly unknown[];policySha256:string}>)=>Promise<T>)=>{
       check()
       if(this.#plan.previewLease){await this.#plan.previewLease.assertUsable(signal);check()}
       const proposed=createUserMessage({content:[{type:'text',text:prompt}],source:{kind:'user'}})
       const selection=this.model.current()!
       const system=this.#binding.engineContractVersion>=6?await this.#assembleNativeSystem(signal):undefined
       if(system)this.#runtimeContext!.restore(this.session)
       const projected=system?this.#runtimeContext!.project(renderContextSections(system.assembly)):undefined
       const decision=await this.#events.waterfall('agent/pre-step',{...position,messages:[proposed],signal,modelSelection:selection},
         async()=>({kind:'enter' as const,messages:projected?[proposed,projected]:[proposed]}))
       signal.throwIfAborted();check()
       if(this.#plan.previewLease){await this.#plan.previewLease.assertUsable(signal);check()}
       if(system){system.assertSystemOwner();await this.#reconfigureNativeSystem(system.policy,signal,check);check();system.assertSystemOwner()}
       if(this.#binding.engineContractVersion<5&&(decision.kind!=='enter'||decision.startsRequestSeries===true||
         decision.messages.length!==1||decision.messages[0]!==proposed))fail('PAIR_TEXT_NATIVE_PRESTEP_REFUSED')
       // Only the native dispatch prefix holds the original workspace queue.
       // All SDK/remote work starts outside it. Refresh the original runtime
       // context at this same stock-native request boundary, not at session open.
       const guarded=()=>{check();if(system){
         system.assertSystemOwner();if(decision.kind!=='enter')fail('PAIR_TEXT_NATIVE_PRESTEP_REFUSED')
         const refreshed=system.owner.refreshContext(system.assembly,{...assembleContextFor(this,signal),modelSelection:selection})
         const current=this.#runtimeContext!.project(renderContextSections(refreshed));let admitted=false
         const messages=decision.messages.flatMap(m=>{if(m.source.kind!=='runtime-context')return [m];if(current&&!admitted){admitted=true;return [current]}return []})
         if(current&&!admitted)messages.push(current)
         const nativeContext=captureNativeContext(proposed,{...decision,messages},true)
         const updates=Object.freeze([...system.assembly.systemUpdates(false)])
         return commit(nativeContext,Object.freeze({updates,policySha256:system.policy.sha256}))
       }
       const nativeContext=this.#binding.engineContractVersion===5?captureNativeContext(proposed,decision):undefined
       return commit(nativeContext)}
       return membership===undefined?await guarded():await registry!.admitBoundTextCommit(this.session,membership,signal,guarded)
     }
     const admitCompletion=async<T>(commit:()=>Promise<T>)=>{
       check()
       const guarded=()=>{check();return commit()}
       return membership===undefined?await guarded():await registry!.admitBoundTextCommit(this.session,membership,signal,guarded)
     }
     // Acquire the existing Provider admission before publishing any turn
     // state. A refused shared-profile lease leaves an idle, reusable driver.
     leaveNative=this.#plan.previewLease?.beginNativeRequest?.(signal)
     check()
     const {promise,resolve,reject}=Promise.withResolvers<TextOutcome>();this.#turnAbort=abort;this.#work=promise
     this.#setStatus('running')
     try{void this.#loopCtx.agents.withInitiator(this,async()=>{
       try{
         const toolBridge=this.#generalToolBridge??this.#toolBridge
         const outcome=toolBridge?await (async()=>{
           const nativeTools=captureNativeSdkToolStep(this.#loopCtx,this,this.#plan.nativeToolPolicy?.eligible??(definition=>definition===this.#toolDefinition),check,[7,8].includes(this.#binding.engineContractVersion))
           this.#nativeTools=nativeTools
           const toolStep=nativeTools.toolStep;if(!this.#generalToolBridge)this.#assertTool(toolStep)
           const admitNext=async<T>(position:{turn:number;step:number},commit:(context?:readonly unknown[])=>Promise<T>)=>{
             check()
             const system=[7,8].includes(this.#binding.engineContractVersion)?await this.#assembleNativeSystem(signal):undefined
             if(system){system.assertSystemOwner();if(system.policy.sha256!==this.#engine!.systemPolicySha256||system.assembly.systemUpdates(false).length)fail('PAIR_NATIVE_SYSTEM_CHANGED_DURING_TOOL_TURN');this.#runtimeContext!.restore(this.session)}
             const projected=system?this.#runtimeContext!.project(renderContextSections(system.assembly)):undefined
             const decision=await this.#events.waterfall('agent/pre-step',{...position,messages:[],signal,modelSelection:this.model.current()!},
              async()=>({kind:'enter' as const,messages:projected?[projected]:[]}))
             check()
             if(!system){if(decision.kind!=='enter'||decision.startsRequestSeries===true||decision.messages.length)fail('PAIR_NATIVE_TOOL_NEXT_STEP_REFUSED');return admitCompletion(()=>commit())}
             return admitCompletion(()=>{
               system.assertSystemOwner();this.#nativeTools!.assertCurrent()
               if(decision.kind!=='enter')fail('PAIR_NATIVE_TOOL_NEXT_STEP_REFUSED')
               const refreshed=system.owner.refreshContext(system.assembly,{...assembleContextFor(this,signal),modelSelection:this.model.current()!})
               const current=this.#runtimeContext!.project(renderContextSections(refreshed));let admitted=false
               const messages=decision.messages.flatMap(m=>{if(m.source.kind!=='runtime-context')return[m];if(current&&!admitted){admitted=true;return[current]}return[]})
               if(current&&!admitted)messages.push(current)
               return commit(captureNativeContinuation({...decision,messages}))
             })
           }
           const input={engine,toolStep,signal,admitPrefix,admit:admitCompletion,admitNext,check,...[7,8].includes(this.#binding.engineContractVersion)?{getEngine:()=>this.#engine!}:{},...request?{requestId:request.requestId,approvalSeat:request.approvalSeat}:{}}
           return this.#generalToolBridge?this.#generalToolBridge.run({...input,prompt}):this.#toolBridge!.run(input)
         })():await runNativeTextTurn({engine,writer:this.#writer,route:this.#plan.route,prompt,
           signal,admitPrefix,admitCompletion,beforeSend:check,beforePublish:check,...this.#binding.engineContractVersion===6?{getEngine:()=>this.#engine!}:{},
           ...request?{requestId:request.requestId}:{}})
         if(outcome.state!=='complete')this.#retired=true
         resolve(outcome)
       }catch(error){
         this.#retired=true
         const position=this.#loopCtx.agents.turnBoundaryOf(this.session)
         this.#events.emit('agent/error',{turn:position.lastTurn,step:0,error})
         reject(error)
       }finally{
         this.#nativeTools=undefined;this.#turnAbort=undefined;this.#work=undefined
         this.#setStatus('idle')
         leaveNative?.();leaveNative=undefined
       }
     })}catch(error){leaveNative?.();leaveNative=undefined;this.#retired=true;this.#turnAbort=undefined;this.#work=undefined;this.#setStatus('idle');reject(error)}
     return promise
   }catch(error){leaveNative?.();return Promise.reject(error)}
 }
 cancel(_cause:AgentCancelCause):void{
   if(this.#updateFenced)fail('PAIR_CORE_UPDATE_FENCED')
   if(this.#turnAbort&&!this.#turnAbort.signal.aborted)this.#turnAbort.abort(Error('PAIR_COPILOT_TEXT_CANCELLED'))
 }
 async whenIdle():Promise<void>{
   while(this.#work)try{await this.#work}catch{/* caller of submit retains actual outcome */}
 }
 /** No ordinary durable queue exists. Empty wake is a genuine no-op. */
 wake():void{}
 send=unsupported
 followup=unsupported
 steer=unsupported
 inject=unsupported
 runMaintenance=unsupported
 /** Stop admission and drain actual SDK work, then close SDK and scope.
  * Physical writer close remains entirely the factory/native owner's job. */
 #stop():Promise<void>{
   return this.#ending??=Promise.resolve().then(async()=>{
     this.#retired=true
     this.#lifetime.abort(Error('PAIR_COPILOT_TEXT_DRIVER_DISPOSED'))
     // Internal terminal disposal must not reenter public admission.
     if(this.#turnAbort&&!this.#turnAbort.signal.aborted)this.#turnAbort.abort(Error('PAIR_COPILOT_TEXT_CANCELLED'))
     await this.whenIdle()
     const errors:unknown[]=[]
     try{const engine=this.#engine??await this.#opening;await engine?.close()}catch(error){if(this.#engine)errors.push(error)}
     try{await this.#scope.dispose()}catch(error){errors.push(error)}
     this.#plan.previewLease?.close()
     if(errors.length)throw new AggregateError(errors,'PAIR_COPILOT_DRIVER_CLOSE_FAILED')
   })
 }
}
