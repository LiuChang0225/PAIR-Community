/** Narrow SDK text-wire adapter only. No provider choice, transport, credentials,
 * authorization, model invocation or persistence. The calling native owner is
 * responsible for the exact leased session and for dispatch through LlmRuntime.
 * SDK 2.0.16's experimental request handler uses the fixed non-resolving URL. */
import {isDeepStrictEqual} from 'node:util'
export const SDK_HOST_CHAT_URL='https://pair.invalid/v1/chat/completions'
export const SDK_HOST_BASE_URL='https://pair.invalid/v1'
const MAX_BODY=2*1024*1024,MAX_OUTPUT=2*1024*1024,MAX_MESSAGES=1024
const encoder=new TextEncoder()
const fail=code=>{throw new Error(code)}
const object=v=>v!==null&&typeof v==='object'&&Object.getPrototypeOf(v)===Object.prototype
const exact=(v,keys)=>object(v)&&Object.keys(v).length===keys.length&&keys.every(k=>Object.hasOwn(v,k))
const toolName=n=>typeof n==='string'&&/^[A-Za-z_][A-Za-z0-9_-]{0,63}$/u.test(n)
const callId=n=>typeof n==='string'&&n.length>0&&n.length<=256&&!/[\x00-\x20\x7f]/u.test(n)
function approvedTools(declarations){
 if(!Array.isArray(declarations)||declarations.length>64)fail('PAIR_SDK_HOST_TOOL_DECLARATIONS_INVALID')
 const registry=new Map()
 for(const d of declarations){
  if(!object(d)||!toolName(d.name)||typeof d.description!=='string'||!object(d.parameters)||registry.has(d.name))
   fail('PAIR_SDK_HOST_TOOL_DECLARATIONS_INVALID')
  registry.set(d.name,{name:d.name,description:d.description,parameters:d.parameters})
 }
 return registry
}
const jsonArgs=value=>{
 if(typeof value!=='string'||encoder.encode(value).length>MAX_BODY)fail('PAIR_SDK_HOST_TOOL_ARGUMENTS_INVALID')
 let parsed;try{parsed=JSON.parse(value)}catch{fail('PAIR_SDK_HOST_TOOL_ARGUMENTS_INVALID')}
 if(!object(parsed))fail('PAIR_SDK_HOST_TOOL_ARGUMENTS_INVALID')
 return parsed
}

/** Accept only the observed streaming plain-text Chat dialect. Unknown roles,
 * content blocks, headers and tuning options are deliberately not approximated. */
export async function parseSdkChatRequest(request,expectedAlias,signal=request?.signal,toolAuthority){
 signal?.throwIfAborted()
 if(typeof expectedAlias!=='string'||!expectedAlias||request?.url!==SDK_HOST_CHAT_URL||
    request.method!=='POST'||!request.body||request.headers.get('content-type')?.split(';')[0].trim().toLowerCase()!=='application/json')
  fail('PAIR_SDK_HOST_REQUEST_UNQUALIFIED')
 for(const [name] of request.headers)
  if(!['content-type','user-agent','x-client-session-id','x-initiator','x-interaction-type'].includes(name))fail('PAIR_SDK_HOST_HEADER_UNQUALIFIED')
 const reader=request.body.getReader(),chunks=[]
 let bytes=0,completed=false
 const abort=()=>void reader.cancel().catch(()=>{})
 signal?.addEventListener('abort',abort,{once:true})
 try{
  while(true){
   signal?.throwIfAborted()
   const {value,done}=await reader.read()
   signal?.throwIfAborted()
   if(done){completed=true;break}
   if(!(value instanceof Uint8Array)||(bytes+=value.byteLength)>MAX_BODY)fail('PAIR_SDK_HOST_BODY_LIMIT')
   chunks.push(value)
  }
 }finally{
  signal?.removeEventListener('abort',abort)
  if(!completed)await reader.cancel().catch(()=>{})
  reader.releaseLock()
 }
 let body
 try{body=JSON.parse(new TextDecoder('utf-8',{fatal:true}).decode(Buffer.concat(chunks)))}
 catch{fail('PAIR_SDK_HOST_BODY_INVALID')}
 const tools=toolAuthority===undefined?undefined:approvedTools(toolAuthority.declarations)
 const expectedKeys=tools===undefined?['model','messages','stream','stream_options']:['model','messages','stream','stream_options','tools']
 if(object(body)&&Object.hasOwn(body,'parallel_tool_calls')&&body.parallel_tool_calls===false)expectedKeys.push('parallel_tool_calls')
 if(!exact(body,expectedKeys)||body.model!==expectedAlias||
    body.stream!==true||!exact(body.stream_options,['include_usage'])||body.stream_options.include_usage!==true||
    !Array.isArray(body.messages)||!body.messages.length||body.messages.length>MAX_MESSAGES)
  fail('PAIR_SDK_HOST_BODY_UNQUALIFIED')
 if(tools!==undefined){
  if(typeof toolAuthority.assertHistory!=='function'||!Array.isArray(body.tools)||body.tools.length!==tools.size)
   fail('PAIR_SDK_HOST_TOOL_DECLARATIONS_INVALID')
  const seen=new Set()
  for(const t of body.tools){
   const f=t?.function,d=tools.get(f?.name)
   if(!exact(t,['type','function'])||t.type!=='function'||!d||seen.has(f.name)||!isDeepStrictEqual(f,d))
    fail('PAIR_SDK_HOST_TOOL_DECLARATIONS_INVALID')
   seen.add(f.name)
  }
 }
 const seenCalls=new Set(),pending=new Map(),history=[]
 const messages=body.messages.map((m,i)=>{
  if(tools!==undefined&&m.role==='assistant'&&Object.hasOwn(m,'tool_calls')){
   if(!exact(m,['role','content','tool_calls'])||!(m.content===''||m.content===null)||!Array.isArray(m.tool_calls)||m.tool_calls.length!==1||pending.size)fail('PAIR_SDK_HOST_TOOL_HISTORY_INVALID')
   const calls=m.tool_calls.map(t=>{
    const f=t?.function
    if(!exact(t,['id','type','function'])||t.type!=='function'||!callId(t.id)||seenCalls.has(t.id)||!exact(f,['name','arguments'])||!tools.has(f.name))fail('PAIR_SDK_HOST_TOOL_HISTORY_INVALID')
    jsonArgs(f.arguments);seenCalls.add(t.id)
    const call=Object.freeze({id:t.id,name:f.name,arguments:f.arguments});pending.set(t.id,call);return call
   })
   return Object.freeze({role:m.role,text:m.content??'',toolCalls:Object.freeze(calls)})
  }
  if(tools!==undefined&&m.role==='tool'){
   if(!exact(m,['role','tool_call_id','content'])||!pending.has(m.tool_call_id)||typeof m.content!=='string')fail('PAIR_SDK_HOST_TOOL_HISTORY_INVALID')
   const call=pending.get(m.tool_call_id);pending.delete(m.tool_call_id)
   history.push(Object.freeze({...call,result:m.content}))
   return Object.freeze({role:'tool',callId:call.id,text:m.content})
  }
  if(pending.size)fail('PAIR_SDK_HOST_TOOL_HISTORY_INVALID')
  if(!exact(m,['role','content'])||typeof m.content!=='string'||!m.content.length||
     !['system','user','assistant'].includes(m.role)||(m.role==='system'&&i!==0))
   fail('PAIR_SDK_HOST_TEXT_ONLY')
  return Object.freeze({role:m.role,text:m.content})
 })
 if(pending.size||!(messages.at(-1).role==='user'||tools!==undefined&&messages.at(-1).role==='tool')||(messages[0].role==='system'&&messages.length<2)||
    messages[messages[0].role==='system'?1:0].role!=='user')fail('PAIR_SDK_HOST_HISTORY_UNQUALIFIED')
 // This trusted native host callback must bind every history result to its own
 // durable ToolRuntime receipt; parser syntax alone grants no tool authority.
 if(tools!==undefined){await toolAuthority.assertHistory(Object.freeze(history),signal);signal?.throwIfAborted()}
 return Object.freeze({model:expectedAlias,messages:Object.freeze(messages)})
}

const count=v=>Number.isSafeInteger(v)&&v>=0
function usageOf(u){
 if(!object(u)||!count(u.inputTokens)||!count(u.outputTokens)||
    ['cacheReadTokens','cacheWriteTokens','reasoningTokens','totalTokens'].some(k=>u[k]!==undefined&&!count(u[k])))
  fail('PAIR_SDK_HOST_USAGE_INVALID')
 const prompt=u.inputTokens+(u.cacheReadTokens??0)+(u.cacheWriteTokens??0),total=prompt+u.outputTokens
 if(!count(prompt)||!count(total)||u.totalTokens!==undefined&&u.totalTokens!==total)
  fail('PAIR_SDK_HOST_USAGE_INVALID')
 return {prompt_tokens:prompt,completion_tokens:u.outputTokens,total_tokens:total,
  ...(u.cacheReadTokens===undefined?{}:{prompt_tokens_details:{cached_tokens:u.cacheReadTokens}}),
  ...(u.reasoningTokens===undefined?{}:{completion_tokens_details:{reasoning_tokens:u.reasoningTokens}})}
}

/** Convert native text chunks to SSE without buffering an entire answer or
 * fabricating provider output, usage, or completion. A slow reader only pulls
 * one next frame at a time; caller abort and body cancellation release stream. */
export function sdkHostChatResponse(openStream,{model,signal,id,createdAt=Date.now(),toolAuthority}={}){
 if(typeof model!=='string'||!model||typeof id!=='string'||!id||
    typeof openStream!=='function')fail('PAIR_SDK_HOST_STREAM_UNQUALIFIED')
 const tools=toolAuthority===undefined?undefined:approvedTools(toolAuthority.declarations)
 const local=new AbortController(),combined=signal?AbortSignal.any([signal,local.signal]):local.signal
 const envelope={id,object:'chat.completion.chunk',created:Math.floor(createdAt/1000),model}
 const frame=v=>encoder.encode('data: '+JSON.stringify(v)+'\n\n')
 const delta=(data,finish_reason=null)=>frame({...envelope,choices:[{index:0,delta:data,finish_reason}]})
 let source
 async function* frames(){
  combined.throwIfAborted()
  yield delta({role:'assistant'})
  const stream=openStream(combined)
  if(!stream||typeof stream[Symbol.asyncIterator]!=='function')fail('PAIR_SDK_HOST_STREAM_UNQUALIFIED')
  source=stream[Symbol.asyncIterator]()
  const blocks=new Map(),callIds=new Set()
  let outputBytes=0,chunks=0,usage,finish,toolIndex=0
  try{
   while(true){
    combined.throwIfAborted()
    const item=await source.next()
    combined.throwIfAborted()
    if(item.done)break
    const e=item.value
    if(!object(e)||finish!==undefined||++chunks>65536)fail('PAIR_SDK_HOST_STREAM_INVALID')
    switch(e.type){
     case 'block-start':
      if(!(e.blockType==='text'||tools!==undefined&&e.blockType==='tool-call')||!count(e.index)||blocks.has(e.index)||blocks.size>=MAX_MESSAGES)
       fail('PAIR_SDK_HOST_OUTPUT_TEXT_ONLY')
      if(blocks.size&&[...blocks.values()].some(b=>b.type!==e.blockType))fail('PAIR_SDK_HOST_TOOL_STREAM_INVALID')
      blocks.set(e.index,{type:e.blockType,parts:[],ended:false});break
     case 'text-delta':{
      const b=blocks.get(e.index)
      if(!b||b.type!=='text'||b.ended||typeof e.text!=='string'||(outputBytes+=encoder.encode(e.text).length)>MAX_OUTPUT)
       fail('PAIR_SDK_HOST_STREAM_INVALID')
      if(e.text){b.parts.push(e.text);yield delta({content:e.text})}
      break}
     case 'tool-call-delta':{
      const b=blocks.get(e.index)
      if(!tools||!b||b.type!=='tool-call'||b.ended||!callId(e.id)||typeof e.argumentsDelta!=='string'||
         (outputBytes+=encoder.encode(e.argumentsDelta).length)>MAX_OUTPUT)fail('PAIR_SDK_HOST_TOOL_STREAM_INVALID')
      let first=false
      if(b.id===undefined){
       if(callIds.size!==0||!tools.has(e.name))fail('PAIR_SDK_HOST_TOOL_STREAM_INVALID')
       callIds.add(e.id);b.id=e.id;b.name=e.name;b.toolIndex=toolIndex++;first=true
      }else if(b.id!==e.id||e.name!==undefined&&e.name!==b.name)fail('PAIR_SDK_HOST_TOOL_STREAM_INVALID')
      b.parts.push(e.argumentsDelta)
      yield delta({tool_calls:[{index:b.toolIndex,...first?{id:b.id,type:'function'}:{},function:{...first?{name:b.name}:{},arguments:e.argumentsDelta}}]})
      break}
     case 'block-end':{
      const b=blocks.get(e.index)
      if(!b||b.ended||e.block?.type!==b.type)fail('PAIR_SDK_HOST_STREAM_INVALID')
      if(b.type==='text'){if(e.block.text!==b.parts.join(''))fail('PAIR_SDK_HOST_STREAM_INVALID')}
      else{if(!b.id||e.block.id!==b.id||e.block.name!==b.name||e.block.arguments!==b.parts.join(''))fail('PAIR_SDK_HOST_TOOL_STREAM_INVALID');jsonArgs(e.block.arguments)}
      b.ended=true;break}
     case 'usage':
      if(usage!==undefined)fail('PAIR_SDK_HOST_USAGE_INVALID')
      usage=usageOf(e.usage);break
     case 'finish':
      if([...blocks.values()].some(b=>!b.ended))fail('PAIR_SDK_HOST_STREAM_INVALID')
      if(e.reason?.kind==='stop'&&callIds.size===0)finish='stop'
      else if(e.reason?.kind==='max-tokens'&&callIds.size===0)finish='length'
      else if(tools&&e.reason?.kind==='tool-calls'&&callIds.size>0)finish='tool_calls'
      else fail('PAIR_SDK_HOST_PROVIDER_INCOMPLETE')
      break
     default:fail('PAIR_SDK_HOST_OUTPUT_TEXT_ONLY')
    }
   }
   if(finish===undefined)fail('PAIR_SDK_HOST_PROVIDER_INCOMPLETE')
   yield delta({},finish)
   if(usage!==undefined)yield frame({...envelope,choices:[],usage})
   yield encoder.encode('data: [DONE]\n\n')
  }finally{
   await source?.return?.()
  }
 }
 const iterator=frames()
 let controllerRef,releasePromise,finished=false
 const release=()=>{
  if(!releasePromise){
   finished=true
   signal?.removeEventListener('abort',onAbort)
   local.abort()
   releasePromise=iterator.return().catch(()=>{})
  }
  return releasePromise
 }
 const onAbort=()=>void release().then(()=>controllerRef.error(new Error('PAIR_SDK_HOST_ABORTED')))
 const body=new ReadableStream({
  start(controller){
   controllerRef=controller
   signal?.addEventListener('abort',onAbort,{once:true})
   if(signal?.aborted)onAbort()
  },
  async pull(controller){
   if(finished)return
   try{
    combined.throwIfAborted()
    const item=await iterator.next()
    if(finished)return
    if(item.done){finished=true;signal?.removeEventListener('abort',onAbort);controller.close()}
    else controller.enqueue(item.value)
   }catch{
    const aborted=combined.aborted
    await release()
    controller.error(new Error(aborted?'PAIR_SDK_HOST_ABORTED':'PAIR_SDK_HOST_PROVIDER_INCOMPLETE'))
   }
  },
  cancel:release,
 },{highWaterMark:0})
 return new Response(body,{status:200,headers:{'content-type':'text/event-stream; charset=utf-8','cache-control':'no-store'}})
}
