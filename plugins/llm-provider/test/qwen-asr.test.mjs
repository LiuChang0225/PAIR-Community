import {test} from 'node:test'
import assert from 'node:assert/strict'
import {createQwenAsrService,qwenAsrRoute,qwenAsrDuration} from '../src/qwen-asr.mjs'
const profile={api:'openai-completions',baseURL:'https://test-workspace.cn-beijing.maas.aliyuncs.com/compatible-mode/v1',speechRecognitionModel:'qwen3-asr-flash',apiKeyEnv:'TEST_SECRET_REF'}
function wav(samples=160) {
 const b=Buffer.alloc(44+samples*2);b.write('RIFF');b.writeUInt32LE(b.length-8,4);b.write('WAVEfmt ',8)
 b.writeUInt32LE(16,16);b.writeUInt16LE(1,20);b.writeUInt16LE(1,22);b.writeUInt32LE(16000,24)
 b.writeUInt32LE(32000,28);b.writeUInt16LE(2,32);b.writeUInt16LE(16,34);b.write('data',36);b.writeUInt32LE(samples*2,40);return b
}
const signal=()=>new AbortController().signal
const record=async(service,caller=signal())=>{const ready=await service.status(caller);return service.transcribe({audio:wav(),language:'auto',generation:ready.generation},caller)}
const good=()=>new Response(JSON.stringify({choices:[{message:{content:'测试'}}]}),{status:200})
const setup=(overrides={})=>createQwenAsrService({getProfile:()=>profile,resolveApiKey:async (id,p)=>{
 assert.equal(id,'qwen-bailian');assert.equal(p,profile);return 'fixture-key'
},fetchImpl:async()=>good(),...overrides})
test('host-only exact Qwen model and WAV transport, no request during status',async()=>{
 let count=0
 const service=setup({fetchImpl:async(url,opts)=>{
   count++;assert.equal(url,profile.baseURL+'/chat/completions');assert.equal(opts.redirect,'error')
   assert.equal(opts.headers.Authorization,'Bearer fixture-key')
   const parsed=JSON.parse(opts.body)
   assert.equal(parsed.model,'qwen3-asr-flash');assert.equal(parsed.stream,false)
   const audio=parsed.messages[0].content[0];assert.equal(audio.type,'input_audio')
   assert.equal(audio.input_audio.data,'data:audio/wav;base64,'+wav().toString('base64'))
   assert.deepEqual(parsed.asr_options,{enable_itn:false});return good()
 }})
 const ready=await service.status()
 assert.equal(ready.configured,true);assert.equal(ready.model,'qwen3-asr-flash');assert.match(ready.generation,/^[0-9a-f-]{36}$/)
 assert.equal(count,0)
 const result=await service.transcribe({audio:wav(),language:'auto',generation:ready.generation},signal())
 assert.equal(result.text,'测试');assert.equal(result.audioSeconds,.01);assert.equal(count,1)
})
test('unapproved endpoints and other model families reject before credential lookup',async()=>{
 for(const baseURL of ['http://dashscope.aliyuncs.com/compatible-mode/v1','https://dashscope.aliyuncs.com.evil.invalid/compatible-mode/v1','https://test-workspace.cn-beijing.maas.aliyuncs.com:444/compatible-mode/v1','https://dashscope.aliyuncs.com/compatible-mode/v1?secret=1','https://coding.dashscope.aliyuncs.com/compatible-mode/v1']) {
  let count=0;const service=setup({getProfile:()=>({...profile,baseURL}),resolveApiKey:async()=>{count++;return 'bad'}})
  await assert.rejects(()=>service.transcribe({audio:wav()},signal()),{code:'sign-in-required'});assert.equal(count,0)
 }
 assert.throws(()=>qwenAsrRoute({...profile,speechRecognitionModel:'qwen-audio-3.1-asr-flash'}))
 assert.throws(()=>qwenAsrRoute({...profile,headers:{Authorization:'fixture'}}))
})
test('missing and changed profile, invalid audio, oversized audio never dispatch',async()=>{
 let count=0
 for(const service of [setup({getProfile:()=>undefined}),setup({resolveApiKey:async()=>undefined}),
 setup({getProfile:()=>({...profile})})]) {
  await assert.rejects(()=>service.transcribe({audio:wav()},signal()),{code:'sign-in-required'})
 }
 const service=setup({fetchImpl:async()=>{count++;return good()}})
 for(const audio of [Buffer.alloc(100),wav(16000*121),Buffer.alloc(4*1024*1024+2)]) {
  await assert.rejects(()=>service.transcribe({audio},signal()),{code:'invalid-audio'})
 }
 assert.equal(count,0)
 assert.equal(qwenAsrDuration(wav()),.01)
})
test('auth/error/response body redacted; HTTP dispatch exactly once',async()=>{
 for(const [status,code] of [[401,'api-key-invalid'],[403,'api-key-invalid'],[429,'rate-limited'],[402,'quota-exceeded'],[503,'service-unavailable'],[400,'service-error']]) {
   let count=0
   const service=setup({fetchImpl:async()=>{count++;return new Response('fixture-secret-audio', {status})}})
   await assert.rejects(()=>record(service),error=>error.code===code&&!error.message.includes('fixture-secret'))
   assert.equal(count,1)
 }
 for(const response of [new Response('private-raw'),new Response(JSON.stringify({choices:[{message:{content:'x'.repeat(1024*1024)}}]}))]) {
  await assert.rejects(()=>record(setup({fetchImpl:async()=>response})),{code:'service-error'})
 }
})
test('timeout, caller cancellation and transport error never trigger another dispatch',async()=>{
 const wait=async(_,opts)=>await new Promise((_,reject)=>opts.signal.addEventListener('abort',()=>reject(opts.signal.reason),{once:true}))
 const keepalive=setTimeout(()=>{},100)
 try {
   await assert.rejects(()=>record(setup({fetchImpl:wait,timeoutMs:5})),{code:'timeout'})
 }finally{clearTimeout(keepalive)}
 const ctrl=new AbortController()
 const pending=record(setup({fetchImpl:wait}),ctrl.signal);setTimeout(()=>ctrl.abort(),5)
 await assert.rejects(()=>pending,{name:'AbortError'})
 let count=0
 await assert.rejects(()=>record(setup({fetchImpl:async()=>{count++;throw new Error('secret audio')}})),error=>error.code==='service-error'&&!error.message.includes('secret'))
 assert.equal(count,1)
})

test('opaque generation pins recording to saved Qwen workspace, model and credential',async()=>{
 let current=profile,key='fixture-one',calls=0
 const svc=setup({getProfile:()=>current,resolveApiKey:async()=>key,fetchImpl:async()=>{calls++;return good()}})
 const ready=await svc.status()
 assert.equal(ready.generation,(await svc.status()).generation)
 await assert.rejects(()=>svc.transcribe({audio:wav()},signal()),{code:'service-error'})
 current={...profile,baseURL:'https://another-workspace.cn-beijing.maas.aliyuncs.com/compatible-mode/v1'}
 await assert.rejects(()=>svc.transcribe({audio:wav(),generation:ready.generation},signal()),{code:'service-error'})
 const second=await svc.status();assert.notEqual(second.generation,ready.generation)
 key='fixture-two'
 await assert.rejects(()=>svc.transcribe({audio:wav(),generation:second.generation},signal()),{code:'service-error'})
 const third=await svc.status()
 svc.invalidate()
 await assert.rejects(()=>svc.transcribe({audio:wav(),generation:third.generation},signal()),{code:'service-error'})
 assert.equal(calls,0)
 const last=await svc.status()
 assert.deepEqual(await svc.status(),last)
 assert.equal((await svc.transcribe({audio:wav(),generation:last.generation},signal())).text,'测试')
 assert.equal(calls,1)
})

test('invalidation queued immediately before dispatch retires the just-authorized generation',async()=>{
 let calls=0,reads=0,armed=false,svc
 svc=setup({getProfile:()=>{
   if(armed && ++reads===2)queueMicrotask(()=>svc.invalidate())
   return profile
 },fetchImpl:async()=>{calls++;return good()}})
 const ready=await svc.status()
 armed=true
 await assert.rejects(()=>svc.transcribe({audio:wav(),generation:ready.generation},signal()),{code:'service-error'})
 assert.equal(calls,0)
})
