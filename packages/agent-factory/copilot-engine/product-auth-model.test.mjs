// Real official SDK, synthetic trusted host lease only. No model account or remote inference.
import assert from 'node:assert/strict'
import {test} from 'node:test'
import {randomUUID} from 'node:crypto'
import {mkdtemp,mkdir,realpath,rm} from 'node:fs/promises'
import {join} from 'node:path'
import {Context,symbols} from '@deepseek-ai/cordis'
import * as runtime from '../../../plugins/copilot-kernel-runtime/index.mjs'
import {bindFixtureRoute,openHostProductEngine} from './src/engine.mjs'
import {nativeSystemPolicy} from '@pair/session-authority/native-system-policy'

const root=await realpath(process.env.PAIR_RUNTIME_TEST_ROOT)
const alias='pair-model',baseUrl='https://pair.invalid/v1'
const runtimeOf=ctx=>{const r=ctx.get('pairCopilotRuntime');return r&&(Reflect.get(r,symbols.original)??r)}
const policy=nativeSystemPolicy([{name:'harness:identity',order:0,text:'Synthetic test, return the answer.'}])
function response(text){
 const common={id:'chatcmpl-synthetic',object:'chat.completion.chunk',created:1,model:alias}
 const chunk=(delta,finish_reason=null)=>'data: '+JSON.stringify({...common,choices:[{index:0,delta,finish_reason}]})+'\n\n'
 return new Response(chunk({role:'assistant',content:text})+chunk({},'stop')+'data: [DONE]\n\n',{headers:{'content-type':'text/event-stream'}})
}
async function withLease(provider,callback,run){
 const dir=await mkdtemp(join(root,'auth-model-')),ctx=new Context()
 const baseDirectory=join(dir,'state'),workspace=join(dir,'workspace')
 await mkdir(baseDirectory);await mkdir(workspace)
 const sessionId='session-'+randomUUID(),sdkSessionId=randomUUID(),model='synthetic-model',revision='a'.repeat(64)
 const routeRef=Object.freeze({provider,model,wireApi:'host-native',revision})
 const binding=Object.freeze({sessionId,engineId:'copilot-sdk',engineContractVersion:8,sdkSessionId,routeId:'provider-preview',routeRevision:revision,modelId:model,routeRef})
 const lifetime=new AbortController()
 let live=true,queries=0,tokenCalls=0
 const check=()=>{if(!live)throw Error('PAIR_SDK_LOCAL_PRODUCT_OWNER_WITHDRAWN')}
 const route=Object.freeze({preview:true,hostInference:true,generalText:true,nativeTools:true,provider,sessionId,routeId:'provider-preview',revision,baseUrl,api:'host-native',
  model:Object.freeze({id:model,wireModel:model}),assertCurrent:async()=>check(),assertCurrentNow:check,
  ...(callback?{getBearerToken:async()=>{tokenCalls++;throw Error('unexpected token request')}}:{})})
 const lease=Object.freeze({kind:'host-product',hostSessionId:sessionId,sdkSessionId,route:routeRef,signal:lifetime.signal,
  paths:()=>Object.freeze({baseDirectory,workspace}),prepareState:async()=>check(),assertCurrentNow:check,
  async infer(request,signal,authority){
   signal.throwIfAborted();check();assert.equal(request.url,baseUrl+'/chat/completions');assert.equal(request.method,'POST')
   assert.equal(request.headers.has('authorization'),false);assert.equal(authority,undefined)
   const body=await request.json()
   assert.equal(body.model,alias);assert.equal(body.stream,true);assert.equal((body.tools??[]).length,0)
   assert(body.messages.some(m=>m.role==='user'&&typeof m.content==='string'&&m.content.includes('synthetic turn')))
   queries++;return response('synthetic answer '+queries)
  }})
 const owner=Object.freeze({kind:'host-product',owns:value=>live&&value===lease})
 const admission={lookupRoute:()=>owner,lookupRuntime:()=>runtimeOf(ctx),lease}
 const options={route,binding,baseDirectory,workspace,strictTool:true,nativeSystemPolicy:policy,hostTool:{
  declarations:()=>Object.freeze([]),permission:()=>{throw Error('unexpected permission')},dispatch:async()=>{throw Error('unexpected tool')},
  beforeHandoff:()=>{throw Error('unexpected tool handoff')},postToolContext:()=>{throw Error('unexpected tool context')},
  currentModelStep:signal=>{signal.throwIfAborted();return 1},
  beforeModelRequest:async signal=>{signal.throwIfAborted();return Object.freeze({step:1,assertCurrent:s=>s.throwIfAborted(),assertHistory:async rows=>{assert.deepEqual(rows,[]);return Object.freeze([])}})}
 }}
 try{
  await ctx.plugin(runtime)
  await run({options,admission,lease,owner,revoke:()=>{live=false;lifetime.abort()},queries:()=>queries,tokenCalls:()=>tokenCalls})
 }finally{await ctx.fiber.dispose();await rm(dir,{recursive:true,force:true})}
}
async function roundTrip({options,admission,queries,tokenCalls}){
 let engine
 try{
  engine=await openHostProductEngine(options,admission)
  assert.equal(await engine.turn('synthetic turn one',{nativeContext:Object.freeze([])}),'synthetic answer 1')
  await engine.close();engine=undefined
  engine=await openHostProductEngine({...options,resume:true},admission)
  const prior=await engine.history({native:true});assert(prior.some(e=>e.type==='assistant.message'&&e.data.content==='synthetic answer 1'))
  assert.equal(await engine.turn('synthetic turn two',{nativeContext:Object.freeze([])}),'synthetic answer 2')
  assert.equal(queries(),2);assert.equal(tokenCalls(),0)
 }finally{await engine?.close()}
}
// Optional current-baseline paired control. Not a permanent contract requiring acceptance of a token callback.
if(process.env.PAIR_A_LEGACY_SHAPE_CONTROL==='1')test('actual SDK temporary positive control: legacy-shaped callback never invoked',()=>withLease('qwen-bailian',true,roundTrip))
for(const provider of ['qwen-bailian','opencode-go','vendor.demo']){
 test('actual SDK host-native contract needs no credential callback: '+provider,()=>withLease(provider,false,async fixture=>{
  assert.equal('getBearerToken' in fixture.options.route,false);assert.equal('getBearerToken' in fixture.lease,false)
  await roundTrip(fixture)
 }))
}
test('legacy route still requires its own credential callback',()=>{
 const route=Object.freeze({provider:'fixture',sessionId:'session-fixture',routeId:'fixture-route',revision:'r1',baseUrl:'http://127.0.0.1:12345/v1',api:'openai-completions',model:Object.freeze({id:'model',wireModel:'model'}),assertCurrent:async()=>{}})
 assert.throws(()=>bindFixtureRoute(route,'session-fixture'),/C1_ROUTE_BINDING_REQUIRED/)
})
test('exact host runtime and route owner required before any model dispatch',()=>withLease('opencode-go',false,async ({options,admission,revoke,queries})=>{
 await assert.rejects(openHostProductEngine(options,{...admission,lookupRuntime:()=>undefined}),/PAIR_COPILOT_RUNTIME_UNAVAILABLE/)
 await assert.rejects(openHostProductEngine(options,{...admission,lookupRoute:()=>Object.freeze({kind:'host-product',owns:()=>false})}),/PAIR_SDK_LOCAL_PRODUCT_OWNER_REQUIRED/)
 revoke()
 await assert.rejects(openHostProductEngine(options,admission),/PAIR_SDK_LOCAL_PRODUCT_OWNER_REQUIRED/)
 assert.equal(queries(),0)
}))

test('host-native rejects credential-bearing route or lease before any token/inference',()=>withLease('opencode-go',false,async ({options,admission,lease,queries})=>{
 let callbackCalls=0
 const getBearerToken=async()=>{callbackCalls++;throw Error('unexpected credential access')}
 const route=Object.freeze({...options.route,getBearerToken})
 await assert.rejects(openHostProductEngine({...options,route},admission),/C1_ROUTE_BINDING_REQUIRED/)
 const credentialLease=Object.freeze({...lease,getBearerToken})
 const owner=Object.freeze({kind:'host-product',owns:value=>value===credentialLease})
 await assert.rejects(openHostProductEngine(options,{...admission,lease:credentialLease,lookupRoute:()=>owner}),/PAIR_SDK_LOCAL_PRODUCT_OWNER_REQUIRED/)
 assert.equal(callbackCalls,0);assert.equal(queries(),0)
}))
