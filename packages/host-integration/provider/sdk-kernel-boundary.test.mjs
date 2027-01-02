// Actual Provider implementation + extracted native Factory gate + genuine official SDK runtime.
// Host persistence/workspace/tool registry and LLM response are deterministic synthetic fixtures,
// not a substitute for the real Controller/Factory physical native product qualification.
import assert from 'node:assert/strict'
import {test} from 'node:test'
import {randomUUID} from 'node:crypto'
import {mkdtemp,mkdir,realpath,rm} from 'node:fs/promises'
import {join} from 'node:path'
import {Context,symbols} from '@deepseek-ai/cordis'
import * as runtime from '../../../plugins/copilot-kernel-runtime/index.mjs'
import {captureHostProductAdmission} from '../../agent-factory/copilot-engine/src/host-product-admission.mjs'
import {mountSdkLocalProductRoute} from './sdk-local-product-route.mjs'
const root=await realpath(process.env.PAIR_RUNTIME_TEST_ROOT)
const provider='qwen-bailian',model='fixture-model'
const body=()=>new Request('https://pair.invalid/v1/chat/completions',{method:'POST',headers:{'content-type':'application/json'},body:JSON.stringify({model:'pair-model',messages:[{role:'user',content:'synthetic'}],stream:true,stream_options:{include_usage:true}})})
test('actual Provider dispatch uses original host membership, receipt and tool authority before native stream',async()=>{
 const work=await mkdtemp(join(root,'sdk-kernel-boundary-')),runtimeCtx=new Context(),factoryLifetime=new AbortController()
 const state=join(work,'state');await mkdir(state)
 let mode='valid',streams=0,prepared=0,routeRef,settingsNs='alternate-provider-entry',prepareChangesReceipt=false,validFactory=true
 const hostSessionId='session-'+randomUUID(),sdkSessionId=randomUUID(),workspaceId='workspace-fixture'
 const services=new Map(),events=new Map()
 const entry={options:{id:settingsNs}},fiber={entry,assertActive(){}}
 const ctx={fiber,get:name=>services.get(name),on:(name,fn)=>events.set(name,fn),provide:(name,service)=>services.set(name,service)}
 const profile={},nativeUse={assertOpen(){},enter(){return ()=>{}}}
 Object.defineProperty(profile,Symbol.for('@pair/native-profile-credential-request-use/v1'),{value:nativeUse})
 const credentials={},row={provider,settingsNs,settingsPath:['providers',provider]},raw={models:[{id:model}]},all={[provider]:raw}
 const selected={},profiles=new Map([[provider,selected]]),snapshot={models:{getModels:()=>[{id:model,input:['text']}]}}
 const info={provider,id:model,name:'Fixture',inputModalities:['text'],context:{contextWindow:1024}}
 const llm={listConfigurableProviders:()=>[row],resolveModelInfo:async()=>info,prepareCall:async()=>{
  prepared++;if(prepareChangesReceipt)mode='schema'
  return {config:{provider,model},stream:async function*(){streams++;yield {type:'block-start',blockType:'text',index:0};yield {type:'text-delta',index:0,text:'synthetic response'};yield {type:'block-end',index:0,block:{type:'text',text:'synthetic response'}};yield {type:'finish',reason:{kind:'stop'}}}}
 }}
 services.set('profileContext',profile);services.set('credentials',credentials);services.set('llm',llm)
 const workspace={defaultEnvironmentId:'env',sessionIds:[hostSessionId]}
 const registry={get:id=>id===workspaceId?workspace:undefined,environments:{mainDirectory:()=>work},
  captureBoundTextMembership:()=>({workspaceId:mode==='foreign'?'foreign':workspaceId,cwd:work,directory:work}),assertBoundTextMembership(){}}
 const host={generation:5,sdkStatePath:()=>state,stateDirectory:async()=>state}
 const persistence={providerNativeSystemToolErrorsEnabled:true,createNativePublication(){},async resolveOwner(){
  return {owner:{kind:'v5',id:hostSessionId,binding:{engineId:'copilot-sdk',engineContractVersion:8,recoveryId:sdkSessionId,routeRef}},header:{id:hostSessionId,cwd:work},hostReceiptSchema:mode==='schema'?1:2}
 },async readBoundNativeProjection(){return {initialPermission:mode==='permission'?undefined:{},header:{id:hostSessionId,cwd:work}}}}
 const session={},agent={}
 const tool=Object.freeze(Object.defineProperty({name:'fixture_read',description:'Read',parameters:{type:'object'}},Symbol.for('@pair/native-sdk-text-tool/v1'),{value:true}))
 const factory=Object.freeze({qualifyHostProductRoute:(request,route,signal)=>{
  routeRef=route
  return captureHostProductAdmission(ctx,()=>{if(!validFactory||services.get('agentLoop')!==factory)throw Error('PAIR_SDK_LOCAL_PRODUCT_OWNER_WITHDRAWN')},factoryLifetime.signal,request,route,signal)
 }})
 let lease,leave
 try{
  await runtimeCtx.plugin(runtime)
  const r=runtimeCtx.get('pairCopilotRuntime');services.set('pairCopilotRuntime',Reflect.get(r,symbols.original)??r)
  services.set('pairNativeSessionHost',host);services.set('sessionPersistence',persistence);services.set('workspaceRegistry',registry)
  services.set('sessions',{get:()=>session,isReceiptBound:()=>mode!=='unbound'});services.set('agents',{get:()=>agent});services.set('tools',{getAll:()=>[tool],getRegistration:()=>tool})
  services.set('agentLoop',factory)
  mountSdkLocalProductRoute({ctx,config:{sdkHostProductText:true,providers:{get:()=>all}},own:()=>profiles,profiles:()=>profiles,adapter:{current:()=>snapshot,modelOf:()=>({id:model,input:['text'],api:'openai-completions',baseUrl:'http://127.0.0.1:1/v1',contextWindow:1024,maxTokens:128}),modelInfo:()=>info},beginNativeUse:()=>()=>{},runNativeUse:fn=>fn(),providers:new Set([provider])})
  const service=ctx.get('pairSdkTextPreviewRoute')
  const runtimeService=services.get('pairCopilotRuntime');services.delete('pairCopilotRuntime')
  assert.deepEqual(await service.discover(),{kind:'host-product',models:[{provider,model}],tools:false})
  await assert.rejects(service.open({provider,model,hostSessionId,sdkSessionId,workspaceId,contractVersion:3}),/PAIR_COPILOT_RUNTIME_UNAVAILABLE/)
  services.set('pairCopilotRuntime',runtimeService)
  const request={provider,model,hostSessionId,sdkSessionId,workspaceId,contractVersion:3}
  host.generation=4;await assert.rejects(service.open(request),/PAIR_SDK_LOCAL_PRODUCT_V5_REQUIRED/);host.generation=5
  // Directory still binds to actual registration entry; renaming only directory cannot claim the route.
  row.settingsNs='foreign-owner';await assert.rejects(service.discover(),/PAIR_SDK_LOCAL_PRODUCT_OWNER_CHANGED/);row.settingsNs=settingsNs
  lease=await service.open(request);leave=lease.beginNativeRequest()
  for(const [bad,error] of [['schema',/PAIR_SDK_LOCAL_PRODUCT_SESSION_REQUIRED/],['foreign',/PAIR_SDK_LOCAL_PRODUCT_WORKSPACE_ADMISSION_REQUIRED/],['permission',/PAIR_PERMISSION_BOOTSTRAP_REQUIRED/],['unbound',/PAIR_SDK_LOCAL_PRODUCT_SESSION_REQUIRED/]]){
   mode=bad;await assert.rejects(lease.infer(body()),error);assert.equal(prepared,0);assert.equal(streams,0)
  }
  mode='valid'
  const unregistered=Object.freeze({declarations:Object.freeze([{name:'not_registered',description:'Read',parameters:{type:'object'}}]),assertHistory:async()=>Object.freeze([])})
  await assert.rejects(lease.infer(body(),undefined,unregistered),/PAIR_SDK_HOST_TOOL_SELECTION_INVALID/);assert.equal(prepared,0);assert.equal(streams,0)
  prepareChangesReceipt=true
  await assert.rejects(lease.infer(body()),/PAIR_SDK_LOCAL_PRODUCT_SESSION_REQUIRED/);assert.equal(prepared,1);assert.equal(streams,0)
  prepareChangesReceipt=false;mode='valid'
  const response=await lease.infer(body());assert.match(await response.text(),/synthetic response/);assert.equal(streams,1)
  validFactory=false;await assert.rejects(lease.infer(body()),/PAIR_SDK_LOCAL_PRODUCT_OWNER_WITHDRAWN/);assert.equal(streams,1)
 }finally{leave?.();lease?.close();factoryLifetime.abort();await runtimeCtx.fiber.dispose();await rm(work,{recursive:true,force:true})}
})
