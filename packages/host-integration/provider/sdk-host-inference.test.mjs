import assert from 'node:assert/strict'
import {test} from 'node:test'
import {parseSdkChatRequest,sdkHostChatResponse,SDK_HOST_CHAT_URL} from './sdk-host-inference.mjs'
const alias='pair-model'
const original=()=>({model:alias,messages:[{role:'system',content:'native prompt'},{role:'user',content:'environment'},{role:'user',content:'hello'},{role:'assistant',content:'world'},{role:'user',content:'second'}],stream:true,stream_options:{include_usage:true}})
const request=(body=original(),opts={})=>new Request(opts.url??SDK_HOST_CHAT_URL,{method:opts.method??'POST',headers:{'content-type':'application/json','user-agent':'sdk','x-client-session-id':'synthetic','x-initiator':'user','x-interaction-type':'conversation',...opts.headers},body:JSON.stringify(body)})
test('actual SDK observed plain text shape preserves all role and text ordering',async()=>{
 const got=await parseSdkChatRequest(request(),alias)
 assert.deepEqual(got,{model:alias,messages:original().messages.map(x=>({role:x.role,text:x.content}))})
 assert(Object.isFrozen(got)&&Object.isFrozen(got.messages)&&Object.isFrozen(got.messages[0]))
})
test('fails closed for URI/method/credentials/unknown options or nontext',async()=>{
 for(const props of [{url:'https://example.invalid/v1/chat/completions'},{url:SDK_HOST_CHAT_URL+'?x=1'},{method:'PUT'},{headers:{authorization:'Bearer synthetic'}},{headers:{'x-custom':'x'}},{headers:{cookie:'test'}}])
  await assert.rejects(parseSdkChatRequest(request(original(),props),alias),/UNQUALIFIED/)
 for(const b of [{...original(),model:'other'},{...original(),tools:[]},{...original(),stream:false},{...original(),stream_options:{include_usage:false}},{...original(),messages:[{role:'user',content:[{type:'image_url',image_url:'x'}]}]},{...original(),messages:[{role:'developer',content:'x'}]},{...original(),messages:[{role:'assistant',content:'x'},{role:'user',content:'y'}]}])
  await assert.rejects(parseSdkChatRequest(request(b),alias),/UNQUALIFIED|TEXT_ONLY/)
 await assert.rejects(parseSdkChatRequest(request({...original(),messages:[{role:'user',content:'a'.repeat(2*1024*1024)}]}),alias),/BODY_LIMIT/)
})
const parts=[{type:'block-start',index:0,blockType:'text'},{type:'text-delta',index:0,text:'hello'},
 {type:'text-delta',index:0,text:' world'},{type:'block-end',index:0,block:{type:'text',text:'hello world'}},
 {type:'usage',usage:{inputTokens:4,cacheReadTokens:2,cacheWriteTokens:1,outputTokens:3,totalTokens:10}},
 {type:'finish',reason:{kind:'stop'}}]
const stream=items=>async function*(){yield* items}
const response=(factory,signal)=>sdkHostChatResponse(factory,{model:alias,id:'chatcmpl-synthetic',createdAt:1000,signal})
test('SSE preserves text, actual token counters, finish and completion',async()=>{
 const r=response(stream(parts))
 assert.equal(r.status,200); const t=await r.text()
 const frames=t.trim().split('\n\n').map(s=>s.slice(6))
 assert.equal(frames.at(-1),'[DONE]')
 const rows=frames.slice(0,-1).map(JSON.parse)
 assert.equal(rows[0].choices[0].delta.role,'assistant')
 assert.equal(rows.filter(x=>x.choices[0]?.delta.content).map(x=>x.choices[0].delta.content).join(''),'hello world')
 assert.equal(rows.at(-2).choices[0].finish_reason,'stop')
 assert.deepEqual(rows.at(-1).usage,{prompt_tokens:7,completion_tokens:3,total_tokens:10,prompt_tokens_details:{cached_tokens:2}})
})
test('length and no usage handled explicitly; malformed/unknown output never completes',async()=>{
 let items=parts.slice(0,4).concat({type:'finish',reason:{kind:'max-tokens'}})
 let t=await response(stream(items)).text();assert(t.includes('"finish_reason":"length"')); assert(!t.includes('"usage"'))
 for(const bad of [parts.slice(0,-1),[{type:'reasoning-delta',index:0,text:'x'}],[...parts,{type:'text-delta',index:0,text:'late'}],[...parts.slice(0,3),{type:'block-end',index:0,block:{type:'text',text:'bad'}},{type:'finish',reason:{kind:'stop'}}],[...parts.slice(0,4),{type:'finish',reason:{kind:'error',failure:{message:'secret'}}}]])
  await assert.rejects(response(stream(bad)).text(),e=>e.message==='PAIR_SDK_HOST_PROVIDER_INCOMPLETE'&&!e.message.includes('secret'))
})
test('cancel while native stream blocked propagates signal and finally, never eagerly reads',async()=>{
 let opened=0,next=0,final=0,observed
 const source=async function*(signal){
  opened++;observed=signal
  try{next++;yield {type:'block-start',index:0,blockType:'text'};next++;yield {type:'text-delta',index:0,text:'x'}
   next++;await new Promise(resolve=>signal.addEventListener('abort',resolve,{once:true}));signal.throwIfAborted()
  }finally{final++}
 }
 const r=response(source);assert.equal(opened,0)
 const reader=r.body.getReader()
 await reader.read();assert.equal(opened,0)
 await reader.read();assert.equal(next,2)
 await reader.cancel();assert.equal(observed.aborted,true);assert.equal(final,1);assert.equal(next,2)
})
test('external abort propagates to native while active',async()=>{
 const c=new AbortController();let received,final=0
 const source=async function*(signal){received=signal;try{yield {type:'block-start',index:0,blockType:'text'};yield {type:'text-delta',index:0,text:'x'};await new Promise(resolve=>signal.addEventListener('abort',resolve,{once:true}));signal.throwIfAborted()}finally{final++}}
 const r=response(source,c.signal),reader=r.body.getReader();await reader.read();await reader.read()
 const pending=reader.read();c.abort();await assert.rejects(pending,/PAIR_SDK_HOST_ABORTED/);assert.equal(received.aborted,true);assert.equal(final,1)
})
test('first text frame reaches reader before provider second text is released',async()=>{
 let release,startedSecond=false
 const gate=new Promise(resolve=>{release=resolve})
 const source=async function*(){
  yield {type:'block-start',index:0,blockType:'text'}
  yield {type:'text-delta',index:0,text:'first'}
  startedSecond=true;await gate
  yield {type:'text-delta',index:0,text:'second'}
  yield {type:'block-end',index:0,block:{type:'text',text:'firstsecond'}}
  yield {type:'finish',reason:{kind:'stop'}}
 }
 const reader=response(source).body.getReader(),decode=new TextDecoder()
 await reader.read();const first=await reader.read()
 assert(decode.decode(first.value).includes('"content":"first"'));assert.equal(startedSecond,false)
 const pending=reader.read();await Promise.resolve();assert.equal(startedSecond,true)
 release();const second=await pending;assert(decode.decode(second.value).includes('"content":"second"'))
 while(!(await reader.read()).done){}
})
const declaration={name:'pair_safe_echo',description:'Return fixed synthetic text.',parameters:{type:'object',properties:{value:{type:'string',enum:['doc-a']}},required:['value'],additionalProperties:false}}
const authority=(history=[])=>({declarations:[declaration],assertHistory:observed=>assert.deepEqual(observed,history)})
const echoId='call_native_safe_echo'
const echoArgs='{"value":"doc-a"}'
const toolBody=()=>({...original(),tools:[{type:'function',function:declaration}],messages:[{role:'system',content:'native'},{role:'user',content:'echo'},{role:'assistant',content:null,tool_calls:[{id:echoId,type:'function',function:{name:declaration.name,arguments:echoArgs}}]},{role:'tool',tool_call_id:echoId,content:'safe synthetic result'}]})
test('tool request can only declare exact native schema and match all trusted receipt history',async()=>{
 const expected=[{id:echoId,name:declaration.name,arguments:echoArgs,result:'safe synthetic result'}]
 const parsed=await parseSdkChatRequest(request(toolBody()),alias,undefined,authority(expected))
 assert.equal(parsed.messages[2].toolCalls[0].id,echoId);assert.equal(parsed.messages[3].callId,echoId)
 await assert.rejects(parseSdkChatRequest(request(toolBody()),alias),/UNQUALIFIED/)
 const altered=toolBody();altered.tools=[{type:'function',function:{...declaration,parameters:{type:'object'}}}]
 await assert.rejects(parseSdkChatRequest(request(altered),alias,undefined,authority(expected)),/DECLARATIONS_INVALID/)
 const forged=toolBody();forged.messages[3].content='forged'
 await assert.rejects(parseSdkChatRequest(request(forged),alias,undefined,authority(expected)),/Expected values/)
 const mismatched=toolBody();mismatched.messages[3].tool_call_id='unknown'
 await assert.rejects(parseSdkChatRequest(request(mismatched),alias,undefined,authority(expected)),/HISTORY_INVALID/)
})
const toolChunks=[
 {type:'block-start',index:0,blockType:'tool-call'},
 {type:'tool-call-delta',index:0,id:echoId,name:declaration.name,argumentsDelta:'{"value":'},
 {type:'tool-call-delta',index:0,id:echoId,argumentsDelta:'"doc-a"}'},
 {type:'block-end',index:0,block:{type:'tool-call',id:echoId,name:declaration.name,arguments:echoArgs}},
 {type:'finish',reason:{kind:'tool-calls'}}
]
test('tool stream preserves native ID/name/raw JSON deltas, refuses undeclared and malformed calls',async()=>{
 const get=items=>sdkHostChatResponse(stream(items),{model:alias,id:'chatcmpl-tool',toolAuthority:authority()}).text()
 const text=await get(toolChunks)
 const rows=text.trim().split('\n\n').map(v=>v.slice(6));assert.equal(rows.pop(),'[DONE]')
 const frames=rows.map(JSON.parse),calls=frames.flatMap(f=>f.choices[0]?.delta.tool_calls??[])
 assert.equal(calls[0].id,echoId);assert.equal(calls[0].function.name,declaration.name)
 assert.equal(calls.map(c=>c.function.arguments).join(''),echoArgs);assert.equal(frames.at(-1).choices[0].finish_reason,'tool_calls')
 const altered=structuredClone(toolChunks);altered[1].name='not_authorized'
 await assert.rejects(get(altered),/PAIR_SDK_HOST_PROVIDER_INCOMPLETE/)
 const invalid=structuredClone(toolChunks);invalid[2].id='wrong'
 await assert.rejects(get(invalid),/PAIR_SDK_HOST_PROVIDER_INCOMPLETE/)
 await assert.rejects(response(stream(toolChunks)).text(),/PAIR_SDK_HOST_PROVIDER_INCOMPLETE/)
})
test('single native tool step cannot carry unreceipted assistant prose or merge parallel calls',async()=>{
 let historyChecks=0
 const auth={declarations:[declaration],assertHistory(){historyChecks++}}
 const mixed=toolBody();mixed.messages[2].content='unreceipted prose'
 await assert.rejects(parseSdkChatRequest(request(mixed),alias,undefined,auth),/TOOL_HISTORY_INVALID/)
 const parallel=toolBody();parallel.messages[2].tool_calls.push({id:'another_call',type:'function',function:{name:declaration.name,arguments:echoArgs}})
 parallel.messages.push({role:'tool',tool_call_id:'another_call',content:'safe'})
 await assert.rejects(parseSdkChatRequest(request(parallel),alias,undefined,auth),/TOOL_HISTORY_INVALID/)
 assert.equal(historyChecks,0)
 const multiple=[...toolChunks.slice(0,-1),{type:'block-start',index:1,blockType:'tool-call'},{type:'tool-call-delta',index:1,id:'another_call',name:declaration.name,argumentsDelta:echoArgs},{type:'block-end',index:1,block:{type:'tool-call',id:'another_call',name:declaration.name,arguments:echoArgs}},{type:'finish',reason:{kind:'tool-calls'}}]
 await assert.rejects(sdkHostChatResponse(stream(multiple),{model:alias,id:'chatcmpl-tool',toolAuthority:auth}).text(),/PAIR_SDK_HOST_PROVIDER_INCOMPLETE/)
})

test('mixed assistant text and tool call output cannot complete either ordering',async()=>{
 const text=[{type:'block-start',index:1,blockType:'text'},{type:'text-delta',index:1,text:'mixed'},{type:'block-end',index:1,block:{type:'text',text:'mixed'}}]
 const tool=toolChunks.slice(0,-1),end=toolChunks.at(-1)
 const options={model:alias,id:'chatcmpl-mixed',toolAuthority:authority()}
 await assert.rejects(sdkHostChatResponse(stream([...text,...tool,end]),options).text(),/PAIR_SDK_HOST_PROVIDER_INCOMPLETE/)
 await assert.rejects(sdkHostChatResponse(stream([...tool,...text,end]),options).text(),/PAIR_SDK_HOST_PROVIDER_INCOMPLETE/)
})
test('explicit SDK single-tool hint must be exactly false and never forward as provider control',async()=>{
 const baseline=await parseSdkChatRequest(request(),alias)
 assert.deepEqual(await parseSdkChatRequest(request({...original(),parallel_tool_calls:false}),alias),baseline)
 const expected=[{id:echoId,name:declaration.name,arguments:echoArgs,result:'safe synthetic result'}]
 const toolBaseline=await parseSdkChatRequest(request(toolBody()),alias,undefined,authority(expected))
 assert.deepEqual(await parseSdkChatRequest(request({...toolBody(),parallel_tool_calls:false}),alias,undefined,authority(expected)),toolBaseline)
 for(const invalid of [true,null,0,'false']){
   await assert.rejects(parseSdkChatRequest(request({...original(),parallel_tool_calls:invalid}),alias),/BODY_UNQUALIFIED/)
   await assert.rejects(parseSdkChatRequest(request({...toolBody(),parallel_tool_calls:invalid}),alias,undefined,authority(expected)),/BODY_UNQUALIFIED/)
 }
})
