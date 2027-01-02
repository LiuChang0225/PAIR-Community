// Official SDK process and actual engine adapter; synthetic Provider/host ToolRuntime.
// This tests transport-step consumption, not the physical native ToolRuntime/receipt store.
import assert from 'node:assert/strict'
import {test} from 'node:test'
import {randomUUID} from 'node:crypto'
import {mkdtemp,mkdir,realpath,rm} from 'node:fs/promises'
import {join} from 'node:path'
import {Context,symbols} from '@deepseek-ai/cordis'
import * as runtime from '../../../plugins/copilot-kernel-runtime/index.mjs'
import {openHostProductEngine} from './src/engine.mjs'
import {nativeSystemPolicy} from '@pair/session-authority/native-system-policy'
const root=await realpath(process.env.PAIR_RUNTIME_TEST_ROOT)
const key='pair_safe_echo',alias='pair-model',baseUrl='https://pair.invalid/v1'
const declaration=Object.freeze({name:key,description:'Echo a synthetic value',parameters:Object.freeze({type:'object',properties:{id:{type:'string'}},required:['id'],additionalProperties:false})})
const policy=nativeSystemPolicy([{name:'harness:identity',order:0,text:'Synthetic test, use the permitted tool if requested.'}])
const sse=(id,delta,finish)=>({id,object:'chat.completion.chunk',created:1,model:alias,choices:[{index:0,delta,finish_reason:finish??null}]})
function response(id,tool,text){
 const chunks=tool?[sse(id,{role:'assistant',tool_calls:[{index:0,id:'call_echo_'+id,type:'function',function:{name:tool,arguments:'{"id":"doc-a"}'}}]}),sse(id,{},'tool_calls')]:[sse(id,{role:'assistant',content:text}),sse(id,{},'stop')]
 return new Response(chunks.map(c=>'data: '+JSON.stringify(c)+'\n\n').join('')+'data: [DONE]\n\n',{headers:{'content-type':'text/event-stream'}})
}
async function fixture(scenario,run){
 const dir=await mkdtemp(join(root,'tool-isolation-')),ctx=new Context(),lifetime=new AbortController()
 const workspace=join(dir,'workspace'),baseDirectory=join(dir,'state');await mkdir(workspace);await mkdir(baseDirectory)
 const sessionId='session-'+randomUUID(),sdkSessionId=randomUUID(),provider='qwen-bailian',model='fixture',revision='a'.repeat(64)
 const binding=Object.freeze({sessionId,engineId:'copilot-sdk',engineContractVersion:8,sdkSessionId,routeId:'provider-preview',routeRevision:revision,modelId:model,routeRef:Object.freeze({provider,model,wireApi:'host-native',revision})})
 const route=Object.freeze({preview:true,hostInference:true,generalText:true,nativeTools:true,provider,sessionId,routeId:'provider-preview',revision,baseUrl,api:'host-native',model:Object.freeze({id:model,wireModel:model}),assertCurrent:async()=>{},assertCurrentNow:()=>{}})
 const entered=Promise.withResolvers()
 let step=1,preEffects=0,infer=0,approval=0,dispatch=0,handoff=0,post=0,checks=0,mode=scenario
 const lease=Object.freeze({kind:'host-product',hostSessionId:sessionId,sdkSessionId,route:binding.routeRef,signal:lifetime.signal,paths:()=>Object.freeze({baseDirectory,workspace}),prepareState:async()=>{},assertCurrentNow:()=>{},
  async infer(request,signal,authority){
   signal.throwIfAborted();assert.equal(request.url,baseUrl+'/chat/completions');assert.equal(request.headers.has('authorization'),false)
   const body=await request.json();assert.equal(body.model,alias);assert.deepEqual(body.tools.map(t=>t.function.name),[key]);assert.deepEqual(authority.declarations,[declaration])
   infer++;entered.resolve()
   if(mode==='cancel'){await new Promise((_,reject)=>{if(signal.aborted)reject(signal.reason);else signal.addEventListener('abort',()=>reject(signal.reason),{once:true})});throw Error('unexpected live request')}
   if(mode==='denied')return response('denied',key)
   if(mode==='unknown')return response('unknown','unregistered_tool')
   if(mode==='valid'&&step===1)return response('good',key)
   if(mode==='two-tools'&&step<=2){if(step===2)assert(body.messages.some(m=>m.role==='tool'&&m.content.includes('echo fixture result')));return response('good-'+step,key)}
   if(mode==='two-tools'){assert.equal(body.messages.filter(m=>m.role==='tool').length,2);return response('follow-two',null,'synthetic answer')}
   if(mode==='tool-error'&&step===1)return response('error',key)
   if(mode==='tool-error'){assert(body.messages.some(m=>m.role==='tool'&&m.content.includes('FS_NOT_FOUND')));return response('error-follow',null,'synthetic handled error')}
   if(mode==='valid'){assert(body.messages.some(m=>m.role==='tool'&&m.content.includes('echo fixture result')));return response('follow',null,'synthetic answer')}
   assert(body.messages.some(m=>m.role==='tool'&&m.content.includes('echo fixture result')))
   return response('resumed',null,'resumed answer')
  }})
 const owner=Object.freeze({kind:'host-product',owns:value=>value===lease})
 const admission={lookupRoute:()=>owner,lookupRuntime:()=>{const r=ctx.get('pairCopilotRuntime');return r&&(Reflect.get(r,symbols.original)??r)},lease}
 const hostTool={
  declarations:()=>Object.freeze([declaration]),
  currentModelStep(signal){signal.throwIfAborted();return step},
  async beforeModelRequest(signal){signal.throwIfAborted();preEffects++;const captured=step;return Object.freeze({step:captured,assertCurrent(s){s.throwIfAborted();assert.equal(step,captured);checks++},assertHistory:async()=>Object.freeze([])})},
  permission(context,signal){signal.throwIfAborted();assert.equal(context.tool,key);assert.deepEqual(context.arguments,{id:'doc-a'});approval++;return mode!=='denied'},
  async dispatch(context,signal){signal.throwIfAborted();assert.equal(context.tool,key);dispatch++;step++;return mode==='tool-error'?Object.freeze({textResultForLlm:'FS_NOT_FOUND',resultType:'failure',error:'FS_NOT_FOUND'}):'echo fixture result'},
  beforeHandoff(context,signal){signal.throwIfAborted();handoff++},
  postToolContext(context,result,signal){signal.throwIfAborted();assert.equal(result.textResultForLlm,'echo fixture result');post++;return ''}
 }
 const options={route,binding,baseDirectory,workspace,strictTool:true,nativeSystemPolicy:policy,hostTool}
 try{await ctx.plugin(runtime);await run({options,admission,entered:entered.promise,counts:()=>({step,preEffects,infer,approval,dispatch,handoff,post,checks}),resume(){step=1;mode='resume'}})}
 finally{lifetime.abort();await ctx.fiber.dispose();await rm(dir,{recursive:true,force:true})}
}
test('unknown SDK tool cannot consume the same native model-step witness twice',()=>fixture('unknown',async({options,admission,counts})=>{
 let engine
 try{
  engine=await openHostProductEngine(options,admission)
  await assert.rejects(engine.turn('synthetic unknown tool',{nativeContext:Object.freeze([])}))
  const result=counts();console.log('UNKNOWN_TOOL_COUNTS',JSON.stringify(result))
  assert.equal(result.infer,1);assert.equal(result.approval,0);assert.equal(result.dispatch,0);assert.equal(result.preEffects,1);assert.equal(result.checks,1)
 }finally{await engine?.close()}
}))
test('valid tool grants precisely the next native step, and cold resume starts a fresh turn',()=>fixture('valid',async({options,admission,counts,resume})=>{
 let engine
 try{
  engine=await openHostProductEngine(options,admission)
  assert.equal(await engine.turn('synthetic valid tool',{nativeContext:Object.freeze([])}),'synthetic answer')
  const warm=counts();console.log('VALID_TOOL_COUNTS',JSON.stringify(warm))
  assert.equal(warm.infer,2);assert.equal(warm.approval,1);assert.equal(warm.dispatch,1);assert.equal(warm.handoff,1);assert.equal(warm.post,1);assert.equal(warm.preEffects,2);assert.equal(warm.checks,2)
  await engine.close();engine=undefined;resume()
  engine=await openHostProductEngine({...options,resume:true},admission)
  assert((await engine.history({native:true})).some(e=>e.type==='tool.execution_complete'))
  assert.equal(await engine.turn('synthetic resumed turn',{nativeContext:Object.freeze([])}),'resumed answer')
  const cold=counts();assert.equal(cold.infer,3);assert.equal(cold.preEffects,3);assert.equal(cold.dispatch,1);assert.equal(cold.checks,3)
 }finally{await engine?.close()}
}))

test('two successive approved tools each consume a distinct native model step',()=>fixture('two-tools',async({options,admission,counts})=>{
 let engine
 try{
  engine=await openHostProductEngine(options,admission)
  assert.equal(await engine.turn('synthetic two tools',{nativeContext:Object.freeze([])}),'synthetic answer')
  const result=counts();console.log('TWO_TOOL_COUNTS',JSON.stringify(result));assert.equal(result.infer,3);assert.equal(result.preEffects,3);assert.equal(result.approval,2);assert.equal(result.dispatch,2);assert.equal(result.post,2);assert.equal(result.checks,3)
 }finally{await engine?.close()}
}))
test('a qualified native FS_NOT_FOUND result advances only its authorized next step',()=>fixture('tool-error',async({options,admission,counts})=>{
 let engine
 try{
  engine=await openHostProductEngine(options,admission)
  assert.equal(await engine.turn('synthetic missing tool fixture',{nativeContext:Object.freeze([])}),'synthetic handled error')
  const result=counts();console.log('ERROR_TOOL_COUNTS',JSON.stringify(result));assert.equal(result.infer,2);assert.equal(result.preEffects,2);assert.equal(result.approval,1);assert.equal(result.dispatch,1);assert.equal(result.post,0);assert.equal(result.checks,2)
 }finally{await engine?.close()}
}))

test('denied native tool cannot spend another model-step slot',()=>fixture('denied',async({options,admission,counts})=>{
 let engine
 try{
  engine=await openHostProductEngine(options,admission)
  await assert.rejects(engine.turn('synthetic denied tool',{nativeContext:Object.freeze([])}))
  const result=counts();assert.equal(result.infer,1);assert.equal(result.preEffects,1);assert.equal(result.approval,1);assert.equal(result.dispatch,0)
 }finally{await engine?.close()}
}))
test('cancellation during one in-flight model request cannot recycle its slot',()=>fixture('cancel',async({options,admission,entered,counts})=>{
 let engine
 try{
  engine=await openHostProductEngine(options,admission)
  const cancelled=new AbortController()
  const turn=engine.turn('synthetic cancel',{signal:cancelled.signal,nativeContext:Object.freeze([])})
  const rejection=assert.rejects(turn)
  await entered;cancelled.abort();await rejection
  const result=counts();assert.equal(result.infer,1);assert.equal(result.preEffects,1);assert.equal(result.dispatch,0)
 }finally{await engine?.close()}
}))
