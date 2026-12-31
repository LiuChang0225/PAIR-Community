/** Explicit C216 native tool lane. Same commit-first writer, no token callback
 * persistence gate. Host result/next-step admission is prior to SDK handoff;
 * actual SDK completion and result-bearing HTTP evidence are verified later. */
import {isDeepStrictEqual as same} from 'node:util'
import {livePrefix,settledFinal} from './host-native-tool-turn.mjs'
import {classifyObservedReceipt} from './receipt-bridge.mjs'
import {fixtureToolName as tool,fixtureToolText as fixtureText} from '@pair/session-authority/owner'
const prompt='FIXTURE:READ synthetic document doc-a'
const fail=(code)=>{throw Error(code)}
const require=(x,c)=>{if(!x)fail('C216_'+c)}
const uuid=/^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/u
const time=e=>Date.parse(e.timestamp)
export const nativeFixturePrompt=prompt
export function createNativeFixtureToolBridge({writer,route,invokeTool,assertTool,observeResultDispatch,requiresApproval=false}){
 let active
 const check=(a,signal)=>{signal?.throwIfAborted();require(active===a,'ACTIVE');a.check();assertTool(a.toolStep,a.callId);if(a.approvalOutcome==='allowed-once')a.approvalSeat?.assertCurrent()}
 const context=(c,signal)=>{
  const a=active
  require(a&&c.binding.sessionId===writer.header.id&&c.binding.sdkSessionId===writer.engineBinding.recoveryId&&
   c.binding.engineId===writer.engineBinding.engineId&&c.binding.engineContractVersion===writer.engineBinding.engineContractVersion&&
   c.binding.routeId===route.routeId&&c.binding.routeRevision===route.revision&&c.binding.modelId===route.model.id&&
   c.turnId===a.attemptId&&(c.arguments===undefined?c.id==='doc-a':same(c.arguments,{id:'doc-a'}))&&c.tool===tool&&typeof c.callId==='string'&&c.callId.length>0,'BINDING')
  check(a,signal);return a
 }
 const native=(a,type,at,data,surface=false,sourceEventSeqs)=>({type,seq:a.seq++,time:at,data,...surface?{surfaceOp:'append'}:{},...sourceEventSeqs?{sourceEventSeqs}:{}})
 const append=async(a,rows,signal)=>{a.receipt=await writer.appendNative(a.permit,a.receipt.scope.revision,rows,{signal})}
 const receipt=async(a,entry,signal,terminal)=>{a.receipt=await writer.appendReceipt(a.permit,a.receipt.scope.revision,entry,terminal,{signal})}
 const assistant=(id,content)=>({id,role:'assistant',source:{kind:'model',provider:route.provider,model:route.model.id},content})
 const hostTool=Object.freeze({
  permission(c,signal){
   const a=context(c,signal)
   require(!a.callId&&!a.permissionId&&a.stage==='prefix','DUPLICATE_PERMISSION')
   a.permissionId=c.callId;return true
  },
  async dispatch(c,signal){
   const a=context(c,signal)
   require(a.stage==='prefix'&&a.permissionId===c.callId&&!a.callId,'DISPATCH')
   a.callId=c.callId
   const p=livePrefix(a.events,a.attemptId)
   require(p.callId===c.callId,'SDK_CALL_ID')
   // Actual model-requested call plus durable intent precede any native tool
   // policy/body, and use the existing workspace owner's serialized commit.
   await a.admit(async()=>{
    check(a,signal)
    const message=native(a,'assistant/message',time(p.message),{turn:a.turn,step:1,stream:p.stream,
      message:assistant(p.message.id,[{type:'tool-call',id:c.callId,name:tool,arguments:p.args}])},true)
    const call=native(a,'tool/call',time(p.call),{turn:a.turn,step:1,callId:c.callId,name:tool,arguments:p.args})
    a.callSeq=call.seq;await append(a,[message,call],signal);check(a,signal);await receipt(a,{kind:'tool-intent',callId:c.callId},signal)
   })
   a.stage='intent';check(a,signal)
   const audit=requiresApproval?Object.freeze({
    asked:async(id,reason)=>a.admit(async()=>{
     check(a,signal);require(a.stage==='intent'&&!a.approvalId&&uuid.test(id)&&typeof reason==='string','APPROVAL_ASK')
     await append(a,[native(a,'approval/asked',Date.now(),{id,toolName:tool,callId:c.callId,reason})],signal)
     check(a,signal);a.approvalId=id
    }),
    decided:async(id,outcome)=>a.admit(async()=>{
     // A genuine answer may be waiting behind an admitted history read.
     // Preserve the original exact owner stream's revocation at the actual
     // durable write edge, not only before/after the asynchronous append.
     const decisionSignal=AbortSignal.any([signal,a.approvalSeat.signal])
     check(a,decisionSignal);require(a.approvalId===id&&!a.approvalOutcome&&['allowed-once','rejected','cancelled','unavailable'].includes(outcome),'APPROVAL_DECISION')
     await append(a,[native(a,'approval/decided',Date.now(),{id,outcome})],decisionSignal)
     check(a,decisionSignal);a.approvalOutcome=outcome
    })
   }):undefined
   const result=await invokeTool(a.toolStep,c.callId,p.args,signal,()=>check(a,signal),audit,a.approvalSeat)
   if(requiresApproval)require(a.approvalOutcome==='allowed-once','APPROVAL_REQUIRED')
   check(a,signal)
   require(result?.message?.toolCallId===c.callId&&result.message.source?.callId===c.callId&&
    result.message.isError===false&&same(result.message.content,[{type:'text',text:fixtureText}])&&result.reads===1,'NATIVE_RESULT')
   a.value=fixtureText;a.result=result
   // Commit the actual native ToolRuntime result before exposing it to SDK.
   // A host result UUID/time is not an SDK completion event UUID/time.
   await a.admit(async()=>{
    check(a,signal)
    await receipt(a,{kind:'tool-full-receipt',callId:c.callId,content:a.value,detailedContent:a.value},signal)
    check(a,signal)
    await append(a,[native(a,'tool/result',Date.now(),{turn:a.turn,step:1,message:result.message},true,[a.callSeq]),
      native(a,'step/end',Date.now(),{turn:a.turn,step:1})],signal)
   })
   a.stage='result';check(a,signal)
   // Use actual native pre-step admission with empty claimed inbox; result
   // is already durable in the native surface. Commit next host step before
   // returning it to the SDK; do not claim the SDK emitted that step yet.
   await a.admitNext({turn:a.turn,step:2},async()=>{
    check(a,signal)
    await append(a,[native(a,'step/start',Date.now(),{turn:a.turn,step:2})],signal)
    check(a,signal)
    await receipt(a,{kind:'tool-authorized',callId:c.callId},signal)
   })
   a.stage='authorized';check(a,signal)
   return a.value
  },
  beforeHandoff(c,signal){
   const a=context(c,signal)
   require(a.stage==='authorized'&&a.callId===c.callId,'HANDOFF')
   a.stage='handed'
  }
 })
 async function run({engine,toolStep,signal,requestId,admitPrefix,admit,admitNext,check:checkOwner,approvalSeat}){
  require(!active&&writer.mixedQualification===true&&writer.engineBinding.engineId==='copilot-sdk'&&writer.engineBinding.engineContractVersion===1&&
   engine.binding.sessionId===writer.header.id&&engine.binding.engineId===writer.engineBinding.engineId&&
   engine.binding.engineContractVersion===writer.engineBinding.engineContractVersion&&engine.binding.sdkSessionId===writer.engineBinding.recoveryId&&
   Object.isFrozen(route)&&Object.isFrozen(route.model)&&route.sessionId===writer.header.id&&engine.binding.routeId===route.routeId&&
   engine.binding.routeRevision===route.revision&&engine.binding.modelId===route.model.id,'ENGINE')
  require(requestId===undefined||uuid.test(requestId),'REQUEST_ID')
  const prior=await writer.nativeProjection({signal});checkOwner()
  require(!prior.receipts.some(x=>x.decision.status!=='complete')&&
   !prior.events.some(e=>e.type==='user/message'&&requestId!==undefined&&e.data.source?.rpcId===requestId),'NO_REPLAY')
  const turn=prior.events.filter(e=>e.type==='turn/start').length+1
  const a={turn,seq:prior.events.length,events:[],toolStep,check:checkOwner,admit,admitNext,stage:'new',approvalSeat}
  const prefix=await admitPrefix({turn,step:1},async()=>{
   checkOwner()
   const r=await writer.beginAttempt('dispatch-intent',{signal})
   const now=Date.now();a.permit=r.permit;a.attemptId=r.scope.attemptId;a.receipt=r
   await append(a,[native(a,'turn/start',now,{turn}),
    native(a,'user/message',now,{id:'host-input-'+a.attemptId,role:'user',source:{kind:'user',...requestId===undefined?{}:{rpcId:requestId}},content:[{type:'text',text:prompt}]},true),
    native(a,'step/start',now,{turn,step:1})],signal)
   return a.receipt
  })
  require(prefix&&a.attemptId,'PREFIX')
  active=a;a.stage='prefix'
  try{
   let answer
   try{answer=await engine.turn(prompt,{turnId:a.attemptId,signal,beforeSend:()=>check(a,signal),
    onNativeEvent:e=>{if(a.events.length<1025)a.events.push(structuredClone(e))}})}catch{
    return {state:'interrupted',decision:(await writer.receiptProjections()).at(-1).decision,observedEventTypes:a.events.map(x=>x.type)}
   }
   check(a,signal);require(a.stage==='handed'&&a.events.length<=1024&&typeof answer==='string','SDK_FINAL')
   const actual=settledFinal(a.events,a.attemptId,a.value,answer)
   require(actual.callId===a.callId,'SDK_RESULT_CALL')
   const witness=await observeResultDispatch({attemptId:a.attemptId,callId:a.callId});check(a,signal)
   require(same(witness,{attemptId:a.attemptId,callId:a.callId,hasAnswer:true}),'MODEL_WITNESS')
   await admit(async()=>{
    check(a,signal)
    await receipt(a,{kind:'tool-result-dispatched',callId:a.callId},signal)
    check(a,signal)
    await append(a,[native(a,'assistant/message',time(actual.finalMessage),{turn,step:2,stream:actual.stream,
      message:assistant(actual.finalMessage.id,[{type:'text',text:answer}])},true),
      native(a,'step/end',time(actual.finalEnd),{turn,step:2}),
      native(a,'turn/end',time(actual.finalEnd),{turn,reason:{kind:'completed'}})],signal)
    const view=await writer.nativeProjection({signal});check(a,signal)
    require(view.revision===a.receipt.scope.revision&&view.receipts.at(-1).decision.status==='unresolved-no-replay'&&view.events.at(-1).type==='turn/end','NATIVE_FINAL')
    const proposed={seq:a.receipt.entries.length+1,kind:'terminal-committed',finalContent:answer}
    require(classifyObservedReceipt(a.receipt.scope,[...a.receipt.entries,proposed],a.events,actual.finalEnd.id).status==='complete','RECEIPT_REDUCER')
    await receipt(a,{kind:proposed.kind,finalContent:answer},signal,'fixture-sdk-'+actual.finalEnd.id)
   })
   require(a.receipt.decision.status==='complete','TERMINAL')
   return {state:'complete',finalContent:answer,nativeMessageEventId:actual.finalMessage.id,nativeBoundaryEventId:actual.finalEnd.id,
    deltaCount:actual.stream[0].texts.length,observedEvents:a.events,nativeToolCallId:a.callId,nativeToolReads:a.result.reads}
  }finally{active=undefined}
 }
 return Object.freeze({hostTool,run})
}
export function verifyColdNativeFixtureTool(view,history,attemptId,approval=false){
 const r=view.receipts.find(x=>x.scope.attemptId===attemptId)
 require(r?.decision.status==='complete'&&r.terminalEventId?.startsWith('fixture-sdk-'),'COLD_RECEIPT')
 require(Array.isArray(history)&&history.length<=1024&&history.every(x=>uuid.test(x?.id??''))&&new Set(history.map(x=>x.id)).size===history.length,'COLD_SDK_IDS')
 const users=history.filter(x=>x.type==='user.message'&&x.data?.clientTurnId===attemptId)
 require(users.length===1,'COLD_SCOPE')
 const user=users[0],end=history.findIndex(x=>x.id===r.terminalEventId.slice(12)),start=history.indexOf(user)
 require(start>=0&&end>start,'COLD_SCOPE')
 const full=r.entries.find(x=>x.kind==='tool-full-receipt'),answer=r.entries.at(-1).finalContent
 const a=settledFinal(history.slice(start,end+1),attemptId,full.content,answer,true)
 const rows=view.order.filter(x=>x.kind==='native'&&x.attemptId===attemptId).map(x=>view.events[x.seq]).filter(x=>!approval||!['approval/asked','approval/decided'].includes(x.type))
 require(rows.map(e=>e.type).join('|')==='turn/start|user/message|step/start|assistant/message|tool/call|tool/result|step/end|step/start|assistant/message|step/end|turn/end'&&
  rows[3].data.message.id===a.message.id&&rows[4].data.callId===a.callId&&rows[5].data.message.toolCallId===a.callId&&
  rows[5].data.message.id!==a.complete.id&&same(rows[5].data.message.content,[{type:'text',text:full.content}])&&
  rows[8].data.message.id===a.finalMessage.id&&same(rows[8].data.message.content,[{type:'text',text:answer}]),'COLD_NATIVE')
 require(classifyObservedReceipt(r.scope,r.entries,history.slice(start,end+1),a.finalEnd.id).status==='complete','COLD_REDUCER')
}
