/** Actual installed Pi, synthetic local model stream and scoped native executor.
 * This is an adapter contract test, not a real model or Cordis integration test. */
import assert from 'node:assert/strict'
import test from 'node:test'
import { join } from 'node:path'
import { readFile, realpath } from 'node:fs/promises'
import { pathToFileURL } from 'node:url'
import { drivePairTurn } from './factory/src/drive.mjs'
import { bindNativeToolStep } from './factory/src/native-tool-step.mjs'
import { createPairPiToolRound } from './factory/src/pair-pi-tool-round.ts'
import { createPiOnlyEngineRegistry } from './factory/src/engine-registry.ts'
const pi = await realpath(process.env.PAIR_FACTORY_TEST_PI ?? new URL('./build-deps/pi', import.meta.url))
for (const name of ['pi-agent-core','pi-ai','pi-schema']) {
  assert.equal(JSON.parse(await readFile(join(pi,'node_modules','@earendil-works',name,'package.json'),'utf8')).version,'1.12.0')
}
const {runAgentLoop, runAgentLoopContinue}=await import(pathToFileURL(join(pi,'node_modules/@earendil-works/pi-agent-core/dist/index.js')))
test('B1 Pi-only registry selects immutable session-local ownership and preserves constructor input', () => {
  const seen = []
  const registry = createPiOnlyEngineRegistry(input => { seen.push(input); return { id: input.id } })
  assert(Object.isFrozen(registry))
  const legacy = { kind: 'legacy-v4-pi-only' }
  const a = registry.selectForWrite('a', legacy)
  const b = registry.selectForWrite('b', legacy)
  assert.deepEqual(a.ownership,{ sessionId:'a',engineId:'pi',engineContractVersion:1 })
  assert.deepEqual(b.ownership,{ sessionId:'b',engineId:'pi',engineContractVersion:1 })
  assert(Object.isFrozen(a))
  assert(Object.isFrozen(a.ownership))
  assert.notEqual(a.ownership,b.ownership)
  assert.throws(()=>{a.ownership.sessionId='b'},TypeError)
  assert.throws(()=>{a.ownership.engineId='copilot-sdk'},TypeError)
  assert.throws(()=>a.create({id:'b',session:{id:'b'}}),/PAIR_FACTORY_ENGINE_SESSION_MISMATCH/)
  assert.throws(()=>a.create({id:'a',session:{id:'b'}}),/PAIR_FACTORY_ENGINE_SESSION_MISMATCH/)
  assert.equal(seen.length,0)
  const input={id:'a',session:{id:'a'},signal:new AbortController().signal}
  assert.deepEqual(a.create(input),{id:'a'})
  assert.equal(seen[0],input)
  assert.equal(registry.selectForWrite('a',legacy).ownership.engineId,'pi')
})
test('B1 refuses every persisted engine binding; no second engine may reach writer acquisition', async () => {
  let acquisitions=0, constructors=0
  const registry=createPiOnlyEngineRegistry(()=>{constructors++;throw new Error('unexpected engine construction')})
  // Mirror the actual startAgent order: admission before create/resume opens
  // a writer. These are synthetic admission cases, not a V4/V5 storage proof.
  const prewrite = async admission => {
    const selected=registry.selectForWrite('a',admission)
    acquisitions++
    return selected
  }
  const tag = (engineId,engineContractVersion,sessionId='a')=>({sessionId,engineId,engineContractVersion})
  for(const binding of [tag('pi',1),tag('copilot-sdk',1),tag('pi',2),tag('pi',1,'other'),undefined,null,{}]){
    await assert.rejects(prewrite({kind:'persisted-engine-binding',binding}),/PAIR_FACTORY_PERSISTED_ENGINE_BINDING_NOT_ENABLED/)
  }
  assert.equal(acquisitions,0)
  assert.equal(constructors,0)
  assert.equal((await prewrite({kind:'legacy-v4-pi-only'})).ownership.engineId,'pi')
  assert.equal(acquisitions,1)
})
const model={id:'offline-fixture',name:'offline-fixture',provider:'openai',api:'openai-completions',baseUrl:'http://127.0.0.1:1'}
const user = content => ({role:'user',content:[{type:'text',text:content}],timestamp:1})
const call = (id,args={value:id},name='lookup') => ({type:'toolCall',id,name,arguments:args})
const declarations=[{name:'lookup',description:'Synthetic read-only fixture'}]
const reply = (calls,{concluded=false,refused=false}={}) => ({concluded,results:calls.map(c=>({
  callId:c.id,result:{content:[{type:'text',text:refused?'refused':c.id}],isError:refused},
}))})
const assistant=(content,stopReason)=>({role:'assistant',content,api:model.api,provider:model.provider,model:model.id,
  usage:{input:1,output:1,cacheRead:0,cacheWrite:0,totalTokens:2,cost:{input:0,output:0,cacheRead:0,cacheWrite:0,total:0}},stopReason,timestamp:2})
function stream(message){
  const initial={...message,content:[]}
  return {result:async()=>message,async *[Symbol.asyncIterator](){
    yield {type:'start',partial:initial}
    yield message.stopReason==='error'?{type:'error',reason:'error',error:message}:{type:'done',reason:message.stopReason,message}
  }}
}
function harness(responses,{execute=async calls=>reply(calls),signal=new AbortController().signal,context={messages:[user('request')]},continuing=false,afterCapture}={}){
  const requests=[], batches=[],events=[],failed=[],finished=[], trace=[]
  const run=()=>drivePairTurn({
    ...(continuing?{runAgentLoopContinue}:{runAgentLoop}),context,model,signal,
    host:{async openStep(req){
      trace.push('open')
      const bridge=bindNativeToolStep({declarations,async execute(calls){
        trace.push('native');batches.push(structuredClone(calls));return await execute(calls)
      }},signal,(native,s)=>createPairPiToolRound(native,s,100))
      return {update:{context:{...req.context,tools:bridge.tools}},
        stream(_m,ctx,options){
          requests.push(structuredClone(ctx.messages));assert.equal(options.identity.client,'pi-agent-core')
          const next=responses[requests.length-1];assert.ok(next,'unexpected model continuation')
          if (next instanceof Error) throw next
          return stream(next)
        },
        onEvent(event){events.push(event.type);bridge.onEvent(event)
          if(event.type==='message_end'&&event.message.stopReason==='toolUse'){
            trace.push('advertised');afterCapture?.(event.message)
          }},
        async finish(result){finished.push(result);trace.push('finish');return bridge.finish()},
        async fail(error){failed.push(error);bridge.close(error);trace.push('fail')},
      }
    }},
  })
  return {run,requests,batches,events,failed,finished,trace}
}
test('real Pi single tool and second model step preserve native argument and turn ordering',async()=>{
  const h=harness([assistant([call('one',{nested:{quantity:3}})],'toolUse'),assistant([{type:'text',text:'complete'}],'stop')])
  const out=await h.run()
  assert.equal(h.requests.length,2)
  assert.deepEqual(h.batches,[[{type:'tool-call',id:'one',name:'lookup',arguments:'{"nested":{"quantity":3}}'}]])
  assert.deepEqual(h.trace,['open','advertised','native','finish','open','finish'])
  assert.equal(out.find(x=>x.role==='toolResult').toolCallId,'one')
  assert.ok(h.requests[1].some(x=>x.role==='toolResult'&&x.toolCallId==='one'))
})
test('real Pi parallel tool callbacks dispatch one native batch in advertised order; refusal is durable and concluded',async()=>{
  const h=harness([assistant([call('second'),call('first')],'toolUse')],{execute:async calls=>reply(calls,{concluded:true,refused:true})})
  const out=await h.run()
  assert.equal(h.requests.length,1)
  assert.deepEqual(h.batches[0].map(x=>x.id),['second','first'])
  assert.equal(h.batches.length,1)
  assert.deepEqual(out.filter(x=>x.role==='toolResult').map(x=>[x.toolCallId,x.isError]),[['second',true],['first',true]])
})
test('real Pi duplicate advertisement and changed callback args never dispatch a native batch',async t=>{
  await t.test('duplicate',async()=>{
    const h=harness([assistant([call('dup'),call('dup')],'toolUse')])
    await assert.rejects(h.run(),/invalid call/);assert.equal(h.batches.length,0);assert.equal(h.failed.length,1)
  })
  await t.test('mutated',async()=>{
    const h=harness([assistant([call('a',{value:'original'}),call('b')],'toolUse')],{
      afterCapture(message){message.content[0].arguments.value='changed'}
    })
    await assert.rejects(h.run(),/does not match/);assert.equal(h.batches.length,0);assert.equal(h.failed.length,1)
  })
})
test('native scope: raw snapshot/ordering immutable; duplicate callback and reordered outcomes rejected',async t=>{
  const s=new AbortController().signal
  let batches=[]
  const gen=execute=>createPairPiToolRound({declarations,execute},s,100)
  const r=gen(async calls=>{batches.push(calls);return reply(calls)})
  const p1=call('x',{n:{i:1}}),p2=call('y')
  r.capture([p1,p2]);p1.arguments.n.i=2
  const y=r.invoke(p2),x=r.invoke(call('x',{n:{i:1}}))
  await Promise.all([y,x]);assert.deepEqual(batches[0].map(c=>JSON.parse(c.arguments)),[{n:{i:1}},{value:'y'}]);r.close()
  await t.test('duplicate callback',async()=>{
    const r=gen(async calls=>{throw Error('must not dispatch')})
    r.capture([call('a'),call('b')])
    const waiting=r.invoke(call('a'));const duplicate=r.invoke(call('a'))
    for(const a of await Promise.allSettled([waiting,duplicate])) assert.equal(a.status,'rejected')
  })
  await t.test('reordered outcomes',async()=>{
    const r=gen(async calls=>reply([...calls].reverse()))
    r.capture([call('a'),call('b')])
    for(const a of await Promise.allSettled([r.invoke(call('a')),r.invoke(call('b'))])) {
      assert.equal(a.status,'rejected');assert.match(a.reason.message,/outcomes did not match/)
    }
  })
})
test('abort before opening or dispatch denies execution, and after dispatch native batch drains first',async t=>{
  await t.test('pre-open',async()=>{
    const ctl=new AbortController();ctl.abort()
    const h=harness([],{signal:ctl.signal});await assert.rejects(h.run(),{name:'AbortError'});assert.deepEqual(h.trace,[])
  })
  await t.test('pre-dispatch',async()=>{
    const ctl=new AbortController();let count=0
    const r=createPairPiToolRound({declarations,execute:async()=>{count++;throw Error('unexpected')}},ctl.signal,100)
    r.capture([call('a'),call('b')]);const first=r.invoke(call('a'))
    ctl.abort();await assert.rejects(first,{name:'AbortError'});await assert.rejects(r.invoke(call('b')),{name:'AbortError'});assert.equal(count,0)
  })
  await t.test('post-dispatch',async()=>{
    const ctl=new AbortController();const started=Promise.withResolvers(),drain=Promise.withResolvers()
    const r=createPairPiToolRound({declarations,execute:async calls=>{started.resolve();await drain.promise;return reply(calls)}},ctl.signal,100)
    r.capture([call('a')]);const done=r.invoke(call('a'));await started.promise;ctl.abort()
    let settled=false;const observed=done.finally(()=>{settled=true});await Promise.resolve();assert.equal(settled,false)
    drain.resolve();await assert.rejects(observed,{name:'AbortError'});r.close()
  })
})
test('native infrastructure error never becomes a second model retry; thrown and reported stream failures stop',async t=>{
  const h=harness([assistant([call('one')],'toolUse')],{execute:async()=>{throw new Error('native unavailable')}})
  await assert.rejects(h.run(),/native unavailable/);assert.equal(h.requests.length,1);assert.equal(h.failed.length,1)
  const rejected=harness([new Error('stream disconnected')]);await assert.rejects(rejected.run(),/stream disconnected/);assert.equal(rejected.failed.length,1)
  const reported=harness([assistant([],'error')]);const out=await reported.run()
  assert.equal(reported.requests.length,1);assert.equal(out.at(-1).stopReason,'error');assert.equal(reported.batches.length,0)
})
test('actual Pi continue from prior durable tool result, does not execute prior call again or mutate caller transcript',async()=>{
  const previous=[user('older'),assistant([call('prior')],'toolUse'),{role:'toolResult',toolCallId:'prior',toolName:'lookup',content:[{type:'text',text:'previous result'}],isError:false,timestamp:3}]
  const before=structuredClone(previous)
  const h=harness([assistant([{type:'text',text:'continue'}],'stop')],{context:{messages:previous},continuing:true})
  await h.run()
  assert.deepEqual(previous,before);assert.equal(h.batches.length,0);assert.equal(h.requests.length,1)
  assert.ok(h.requests[0].some(x=>x.role==='toolResult'&&x.toolCallId==='prior'))
})
test('unknown tool is passed only to native admission, never advertised by PAIR; native refusal concludes',async()=>{
  const h=harness([assistant([call('unknown',{value:1},'not-advertised')],'toolUse')],{
    execute:async calls=>{assert.equal(calls[0].name,'not-advertised');return reply(calls,{concluded:true,refused:true})},
  })
  const out=await h.run()
  assert.equal(h.requests.length,1)
  assert.ok(h.requests.every(messages=>messages.every(m=>!(m.toolsAdded??[]).some(t=>t.name==='not-advertised'))))
  assert.equal(out.find(x=>x.role==='toolResult').isError,true)
})
test('missing callback times out without dispatch; no unbounded wait or partial native write',async()=>{
  let count=0
  const r=createPairPiToolRound({declarations,execute:async()=>{count++;throw Error('unexpected')}},new AbortController().signal,15)
  r.capture([call('a'),call('missing')])
  await assert.rejects(r.invoke(call('a')),/callbacks did not arrive/)
  assert.equal(count,0)
})
