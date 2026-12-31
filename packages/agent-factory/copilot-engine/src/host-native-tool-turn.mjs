/** C2.7 one synthetic read-only tool; no production registration or generic writer.
 * Official SDK callback receipt and token boundary are awaited qualification
 * synchronization seams. Only independent result-bearing HTTP evidence proves
 * dispatch, never the token callback itself.
 */
import {isDeepStrictEqual as same} from 'node:util'
import {setTimeout as delay} from 'node:timers/promises'
import {classifyObservedReceipt} from './receipt-bridge.mjs'
const prompt='FIXTURE:READ synthetic document doc-a',tool='pair_read_fixture',document='doc-a'
const uuid=/^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/u
const check=(x,c)=>{if(!x)throw Error('C27_'+c)}
const ms=e=>{const n=Date.parse(e.timestamp);check(Number.isSafeInteger(n)&&n>=0,'TIME');return n}
const textBlock=text=>({type:'text',text})
const one=(events,type)=>{const found=events.filter(e=>e.type===type);check(found.length===1,'EVENT_COUNT_'+type);return found[0]}
const durable=e=>e.ephemeral!==true&&e.checkpoint!==true&&!e.agentId
const getMap=events=>{check(events.length<=1024,'EVENT_LIMIT');const map=new Map();for(const e of events){check(uuid.test(e?.id??'')&&!map.has(e.id),'EVENT_ID');map.set(e.id,e)}return map}
function chain(map,child,ancestor){
 const seen=new Set()
 while(child&&child.id!==ancestor.id){check(durable(child)&&!seen.has(child.id),'PARENT_CHAIN');seen.add(child.id);child=map.get(child.parentId)}
 check(child===ancestor,'PARENT_CHAIN')
}
const select=(events,type)=>events.filter(e=>e.type===type)
const forbidden=new Set(['assistant.reasoning','assistant.reasoning_delta','session.error'])
function stablePrefix(events,attemptId){
 const map=getMap(events)
 check(!events.some(e=>forbidden.has(e.type)),'UNSUPPORTED_EVENT')
 const user=one(events.filter(e=>e.data?.clientTurnId===attemptId),'user.message')
 const start=select(events,'assistant.turn_start')[0],message=select(events,'assistant.message')[0],call=one(events,'tool.execution_start')
 check(start&&message&&[user,start,message,call].every(durable)&&user.data.content===prompt&&
  start.data.turnId===message.data.turnId&&call.data.turnId===message.data.turnId&&
  message.data.originatingMessageId===user.data.messageId&&message.parentId===start.id&&call.parentId===message.id&&
  message.data.content===''&&message.data.toolRequests.length===1,'PREFIX_BINDING')
 const requested=message.data.toolRequests[0],callId=requested.toolCallId
 check(typeof callId==='string'&&callId.length>0&&requested.name===tool&&requested.type==='function'&&
  same(requested.arguments,{id:document})&&call.data.toolCallId===callId&&call.data.toolName===tool&&same(call.data.arguments,requested.arguments),'TOOL_BINDING')
 chain(map,call,user)
 check(events.indexOf(user)<events.indexOf(start)&&events.indexOf(start)<events.indexOf(message)&&events.indexOf(message)<events.indexOf(call),'PREFIX_ORDER')
 return {map,user,start,message,call,callId}
}
export function livePrefix(events,attemptId){
 const p=stablePrefix(events,attemptId),deltas=select(events,'assistant.tool_call_delta')
 check(deltas.length===1&&deltas[0].ephemeral===true&&!deltas[0].agentId&&
  deltas[0].data.toolCallId===p.callId&&deltas[0].data.toolName===tool&&typeof deltas[0].data.inputDelta==='string'&&
  deltas[0].parentId===p.start.id&&ms(p.start)<=ms(deltas[0])&&ms(deltas[0])<=ms(p.message),'TOOL_DELTA_BINDING')
 const args=deltas[0].data.inputDelta
 check(same(JSON.parse(args),{id:document}),'TOOL_RAW_ARGUMENTS')
 return {...p,args,stream:[{type:'tool-call-chunks',index:0,time0:ms(deltas[0]),dt:[],id:p.callId,name:tool,args:[args]}]}
}
function settledStep(events,attemptId,value,cold=false){
 const p=stablePrefix(events,attemptId),complete=one(events,'tool.execution_complete'),end=select(events,'assistant.turn_end')[0],next=select(events,'assistant.turn_start')[1]
 check(end&&next&&[complete,end,next].every(durable)&&complete.data.toolCallId===p.callId&&complete.data.success===true&&
  complete.data.turnId===p.start.data.turnId&&complete.data.result.content===value&&
  (complete.data.result.detailedContent===value||(cold&&complete.data.result.detailedContent===undefined))&&
  end.data.turnId===p.start.data.turnId&&end.parentId===complete.id&&next.parentId===end.id&&next.data.turnId!==end.data.turnId&&
  ms(p.call)<=ms(complete)&&ms(complete)<=ms(end)&&ms(end)<=ms(next),'STEP_RESULT_BINDING')
 chain(p.map,complete,p.call)
 check(events.indexOf(p.call)<events.indexOf(complete)&&events.indexOf(complete)<events.indexOf(end)&&events.indexOf(end)<events.indexOf(next),'STEP_ORDER')
 return {...p,complete,end,next}
}
export function settledFinal(events,attemptId,value,answer,cold=false){
 const p=settledStep(events,attemptId,value,cold),messages=select(events,'assistant.message'),ends=select(events,'assistant.turn_end')
 check(messages.length===2&&ends.length===2&&select(events,'assistant.turn_start').length===2,'FINAL_STEP_COUNT')
 const message=messages[1],end=ends[1]
 check(durable(message)&&durable(end)&&message.parentId===p.next.id&&end.parentId===message.id&&
  message.data.originatingMessageId===p.user.data.messageId&&message.data.turnId===p.next.data.turnId&&end.data.turnId===p.next.data.turnId&&
  message.data.content===answer&&message.data.toolRequests.length===0&&ms(p.next)<=ms(message)&&ms(message)<=ms(end),'FINAL_BINDING')
 chain(p.map,end,p.user)
 check(events.indexOf(p.next)<events.indexOf(message)&&events.indexOf(message)<events.indexOf(end),'FINAL_ORDER')
 const ids={toolMessage:p.message.id,toolStart:p.call.id,toolResult:p.complete.id,stepEnd:p.end.id,stepStart:p.next.id,finalMessage:message.id,finalBoundary:end.id}
 if(cold)return {...p,finalMessage:message,finalEnd:end,ids}
 const deltas=select(events,'assistant.message_delta'),times=deltas.map(ms)
 check(deltas.length>0&&deltas.every(e=>e.ephemeral===true&&!e.agentId&&e.parentId===p.next.id&&e.data.messageId===message.data.messageId&&typeof e.data.deltaContent==='string')&&
  deltas.every(e=>events.indexOf(p.next)<events.indexOf(e)&&events.indexOf(e)<events.indexOf(message))&&deltas.map(e=>e.data.deltaContent).join('')===answer&&times.every((v,i)=>v>=ms(p.next)&&v<=ms(message)&&(!i||v>=times[i-1])),'FINAL_DELTAS')
 return {...p,finalMessage:message,finalEnd:end,ids,stream:[{type:'text-chunks',index:0,time0:times[0],dt:times.slice(1).map((v,i)=>v-times[i]),texts:deltas.map(e=>e.data.deltaContent)}]}
}

export function createNativeToolQualifier({writer,route,authorize,read,observeResultDispatch}){
 check(writer?.mixedQualification===true&&writer.engineBinding.engineId==='copilot-sdk'&&Object.isFrozen(route)&&
  route.sessionId===writer.header.id&&route.provider==='fixture'&&route.model?.id==='fixture-model','OWNER_BINDING')
 let active
 const requireActive=()=>{check(active,'NO_ACTIVE');return active}
 const native=(type,time,data,surface=false,sourceEventSeqs)=>({type,seq:active.seq++,time,data,...surface?{surfaceOp:'append'}:{},...sourceEventSeqs?{sourceEventSeqs}:{}})
 const appendNative=async rows=>{const a=requireActive();a.receipt=await writer.appendNative(a.permit,a.receipt.scope.revision,rows)}
 const appendReceipt=async(entry,terminalId)=>{const a=requireActive();a.receipt=await writer.appendReceipt(a.permit,a.receipt.scope.revision,entry,terminalId)}
 const message=(id,content)=>({id,role:'assistant',source:{kind:'model',provider:route.provider,model:route.model.id},content})
 const boundContext=({binding,turnId,id})=>{
  const a=requireActive()
  check(binding.sessionId===route.sessionId&&binding.sdkSessionId===writer.engineBinding.recoveryId&&binding.engineId===writer.engineBinding.engineId&&
   binding.engineContractVersion===writer.engineBinding.engineContractVersion&&turnId===a.attemptId&&id===document,'CALL_CONTEXT')
  return a
 }
 const hostTool=Object.freeze({
  authorize:async(context,signal)=>{boundContext(context);signal.throwIfAborted();return authorize(context,signal)},
  read:async(context,signal)=>{const a=boundContext(context);signal.throwIfAborted();check(a.stage==='intent','READ_BEFORE_INTENT');return read(context,signal)},
  recordReceipt:async({kind,callId,binding,turnId,id,...data},signal)=>{
   const a=boundContext({binding,turnId,id});signal.throwIfAborted()
   if(kind==='tool-intent'){
    check(a.stage===undefined,'DUPLICATE_INTENT')
    const p=livePrefix(a.events,a.attemptId);check(p.callId===callId,'CALL_ID')
    a.callId=callId
    const content=[{type:'tool-call',id:callId,name:tool,arguments:p.args}]
    const assistantRow=native('assistant/message',ms(p.message),{turn:a.turn,step:1,stream:p.stream,message:message(p.message.id,content)},true)
    const callRow=native('tool/call',ms(p.call),{turn:a.turn,step:1,callId,name:tool,arguments:p.args})
    a.callSeq=callRow.seq
    await appendNative([assistantRow,callRow]);await appendReceipt({kind,callId})
    a.stage='intent'
   }else if(kind==='tool-full-receipt'){
    check(a.stage==='intent'&&a.callId===callId&&typeof data.content==='string'&&data.content.length>0&&data.content===data.detailedContent,'FULL_RECEIPT')
    await appendReceipt({kind,callId,...data});a.value=data.content;a.stage='full'
   }else if(kind==='tool-authorized'){
    check(a.stage==='full'&&a.callId===callId,'AUTHORIZED_RECEIPT')
    await appendReceipt({kind,callId});a.stage='authorized'
   }else check(false,'RECEIPT_KIND')
  },
 })
 const wrapped=Object.freeze({...route,getBearerToken:async(binding,signal)=>{
  const a=requireActive();signal.throwIfAborted()
  if(a.tokens++===1){
   if(a.stage==='authorized'){
    // SDK event observer and awaited transport token callback are separate
    // channels; allow bounded arrival of already-emitted events.
    for(let i=0;i<100&&select(a.events,'assistant.turn_start').length<2;i++)await delay(5,undefined,{signal})
    const p=settledStep(a.events,a.attemptId,a.value)
    check(p.callId===a.callId,'SETTLED_CALL_ID')
    await appendNative([
     native('tool/result',ms(p.complete),{turn:a.turn,step:1,message:{id:p.complete.id,role:'tool',source:{kind:'tool',callId:p.callId},toolCallId:p.callId,content:[textBlock(a.value)],isError:false}},true,[a.callSeq]),
     native('step/end',ms(p.end),{turn:a.turn,step:1}),native('step/start',ms(p.next),{turn:a.turn,step:2}),
    ])
    a.stage='settled'
   }else {
    for(let i=0;i<100&&select(a.events,'tool.execution_complete').length===0;i++)await delay(5,undefined,{signal})
    const denied=one(a.events,'tool.execution_complete')
    // SDK 2.0.16 reports success=true for a *successfully returned SDK
    // handler envelope*, even if its application-level resultType is failure.
    // Qualify only the observed exact, non-source-bearing denial envelope.
    const envelope=JSON.stringify({text:'Denied by host authority',resultType:'failure'})
    check(a.stage==='intent'&&denied.data.success===true&&denied.data.toolCallId===a.callId&&
      denied.data.result?.content===envelope&&denied.data.result?.detailedContent===envelope,'UNAUTHORIZED_SECOND_REQUEST')
   }
  }else check(a.tokens===1,'EXTRA_REQUEST')
  signal.throwIfAborted();return route.getBearerToken(binding,signal)
 }})
 async function dispatchEvidence(a){
  if(a.stage!=='settled')return false
  const witness=await observeResultDispatch(a.attemptId)
  if(!witness)return false
  check(same(witness,{attemptId:a.attemptId,callId:a.callId,hasAnswer:true}),'HTTP_WITNESS')
  await appendReceipt({kind:'tool-result-dispatched',callId:a.callId});a.stage='dispatched';return true
 }
 async function run(engine){
  check(!active&&engine.binding.engineId===writer.engineBinding.engineId&&engine.binding.engineContractVersion===writer.engineBinding.engineContractVersion&&engine.binding.sessionId===writer.header.id&&engine.binding.sdkSessionId===writer.engineBinding.recoveryId&&
    engine.binding.routeId===route.routeId&&engine.binding.routeRevision===route.revision&&engine.binding.modelId===route.model.id,'ENGINE_BINDING')
  const prior=await writer.nativeProjection(),admitted=await writer.beginAttempt('dispatch-intent')
  active={receipt:admitted,permit:admitted.permit,attemptId:admitted.scope.attemptId,turn:prior.events.filter(e=>e.type==='turn/start').length+1,seq:prior.events.length,events:[],tokens:0}
  const a=active
  try{
   const time=Date.now()
   await appendNative([native('turn/start',time,{turn:a.turn}),native('user/message',time,{id:'host-input-'+a.attemptId,role:'user',source:{kind:'user'},content:[textBlock(prompt)]},true),native('step/start',time,{turn:a.turn,step:1})])
   let answer
   try{answer=await engine.turn(prompt,{turnId:a.attemptId,onNativeEvent:e=>{if(a.events.length<1025)a.events.push(structuredClone(e))}})}catch{}
   const dispatched=await dispatchEvidence(a)
   const observedOrder=a.events.filter(e=>['user.message','assistant.turn_start','assistant.tool_call_delta','assistant.message','tool.execution_start','tool.execution_complete','assistant.turn_end','assistant.message_delta'].includes(e.type)).map(e=>({type:e.type,id:e.id,parentId:e.parentId,...e.data.toolCallId?{callId:e.data.toolCallId}:{},...e.data.turnId!==undefined?{turnId:e.data.turnId}:{}}))
   if(!dispatched||typeof answer!=='string')return {state:'interrupted',observedOrder}
   const p=settledFinal(a.events,a.attemptId,a.value,answer)
   await appendNative([native('assistant/message',ms(p.finalMessage),{turn:a.turn,step:2,stream:p.stream,message:message(p.finalMessage.id,[textBlock(answer)])},true),
    native('step/end',ms(p.finalEnd),{turn:a.turn,step:2}),native('turn/end',ms(p.finalEnd),{turn:a.turn,reason:{kind:'completed'}})])
   const view=await writer.nativeProjection()
   check(view.revision===a.receipt.scope.revision&&view.receipts.at(-1).decision.status==='unresolved-no-replay'&&view.events.at(-1).type==='turn/end','NATIVE_TERMINAL')
   const proposed={seq:a.receipt.entries.length+1,kind:'terminal-committed',finalContent:answer}
   check(classifyObservedReceipt(a.receipt.scope,[...a.receipt.entries,proposed],a.events,p.finalEnd.id).status==='complete','REDUCER')
   await appendReceipt({kind:proposed.kind,finalContent:answer},'fixture-sdk-'+p.finalEnd.id)
   check(a.receipt.decision.status==='complete','HOST_TERMINAL_UNCONFIRMED')
   return {state:'complete',finalContent:answer,ids:p.ids,observedOrder}
  }finally{active=undefined}
 }
 return Object.freeze({route:wrapped,hostTool,run})
}
export function verifyColdToolCorrelation(view,history,attemptId){
 getMap(history)
 const receipt=view.receipts.find(p=>p.scope.attemptId===attemptId)
 check(receipt?.decision.status==='complete'&&receipt.terminalEventId?.startsWith('fixture-sdk-'),'COLD_RECEIPT')
 // Isolate exactly the one admitted turn by durable chain to SDK user event.
 const user=one(history.filter(e=>e.data?.clientTurnId===attemptId),'user.message'),endId=receipt.terminalEventId.slice(12)
 const begin=history.indexOf(user),end=history.findIndex(e=>e.id===endId)
 check(begin>=0&&end>begin,'COLD_SCOPE')
 const events=history.slice(begin,end+1),full=receipt.entries.find(e=>e.kind==='tool-full-receipt'),answer=receipt.entries.at(-1).finalContent
 const p=settledFinal(events,attemptId,full.content,answer,true)
 const rows=view.order.filter(x=>x.attemptId===attemptId&&x.kind==='native').map(x=>view.events[x.seq])
 check(rows.map(e=>e.type).join('|')==='turn/start|user/message|step/start|assistant/message|tool/call|tool/result|step/end|step/start|assistant/message|step/end|turn/end','COLD_NATIVE_ORDER')
 check(rows[3].data.message.id===p.message.id&&rows[4].data.callId===p.callId&&rows[5].data.message.id===p.complete.id&&
  same(rows[5].data.message.content,[textBlock(full.content)])&&rows[6].time===ms(p.end)&&rows[7].time===ms(p.next)&&rows[8].data.message.id===p.finalMessage.id&&
  same(rows[8].data.message.content,[textBlock(answer)])&&rows[10].time===ms(p.finalEnd),'COLD_NATIVE_CORRELATION')
 check(classifyObservedReceipt(receipt.scope,receipt.entries,events,p.finalEnd.id).status==='complete','COLD_REDUCER')
 return p.ids
}
