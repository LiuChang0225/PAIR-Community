/** Route-bound second-engine turn using the existing host writer, ToolStep
 * and approval authority. SDK completion is evidence of native SDK result
 * consumption, not a claim that arbitrary provider HTTP was observed. */
import {createHash} from 'node:crypto'
import {nativeAdditionalContext,matchesNativeTransformedContext,nativeToolResultWithContext} from '@pair/session-authority/native-context'
import {nativeSystemPolicyFromEvents} from '@pair/session-authority/native-system-policy'
import {isDeepStrictEqual as same} from 'node:util'
import {isGeneralProviderText} from '@pair/session-authority/text-policy'
const uuid=/^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/u
const check=(x,code)=>{if(!x)throw Error('PAIR_V4_'+code)}
const durable=e=>e&&e.ephemeral!==true&&e.checkpoint!==true&&!e.agentId
const ms=e=>{const n=Date.parse(e.timestamp);check(Number.isSafeInteger(n)&&n>=0,'EVENT_TIME');return n}
const one=(events,match,code)=>{const found=events.filter(match);check(found.length===1,code);return found[0]}
function sdkTrace(events,attemptId,prompt){
 check(Array.isArray(events)&&events.length<=4096,'EVENT_COUNT')
 check(!events.some(e=>['assistant.reasoning','assistant.reasoning_delta','session.error'].includes(e.type)),'UNSUPPORTED_EVENT')
 const map=new Map()
 for(const e of events){check(uuid.test(e?.id??'')&&!map.has(e.id),'EVENT_ID');map.set(e.id,e)}
 const user=one(events,e=>e.type==='user.message'&&e.data?.clientTurnId===attemptId,'USER_ID')
 check(durable(user)&&user.data.content===prompt&&typeof user.data.messageId==='string','USER')
 const starts=events.filter(e=>e.type==='assistant.turn_start')
 function chain(e,ancestor){
  const seen=new Set()
  while(e&&e!==ancestor){check(durable(e)&&!seen.has(e.id),'EVENT_CHAIN');seen.add(e.id);e=map.get(e.parentId)}
  check(e===ancestor,'EVENT_CHAIN')
 }
 function step(n){
  const start=starts[n-1];check(durable(start),'STEP_START');chain(start,user)
  const message=one(events,e=>e.type==='assistant.message'&&e.data?.turnId===start.data.turnId,'STEP_MESSAGE')
  check(durable(message)&&events.indexOf(user)<events.indexOf(start)&&events.indexOf(start)<events.indexOf(message)&&message.parentId===start.id&&message.data.originatingMessageId===user.data.messageId&&
    !message.data.reasoningText&&!message.data.reasoningBlocks&&!message.data.reasoningOpaque&&!message.data.fusion,'STEP_MESSAGE')
  return {start,message,chain}
 }
 return {user,starts,step,chain}
}
function toolStep(events,attemptId,prompt,n,context,cold=false){
 const trace=sdkTrace(events,attemptId,prompt),{start,message,chain}=trace.step(n)
 const requests=message.data.toolRequests
 // The existing SDK callback adapter and native ToolRuntime qualify one
 // active call at a time. Fail before any body on an unqualified parallel
 // or mixed assistant message; this is a transport limit, not tool policy.
 check(message.data.content===''&&Array.isArray(requests)&&requests.length===1,'TOOL_MESSAGE')
 const request=requests[0]
 const call=one(events,e=>e.type==='tool.execution_start'&&e.data?.toolCallId===context.callId,'TOOL_START')
 check(request.type==='function'&&request.toolCallId===context.callId&&request.name===context.tool&&same(request.arguments,context.arguments)&&
   durable(call)&&call.data.turnId===start.data.turnId&&call.parentId===message.id&&call.data.toolName===context.tool&&same(call.data.arguments,context.arguments),'TOOL_CORRELATION')
 chain(call,trace.user);check(events.indexOf(message)<events.indexOf(call),'TOOL_ORDER')
 if(cold)return {trace,start,message,call}
 const deltas=events.filter(e=>e.type==='assistant.tool_call_delta'&&e.data?.toolCallId===context.callId)
 check(deltas.length>0&&deltas.every(e=>e.ephemeral===true&&!e.agentId&&e.parentId===start.id&&events.indexOf(start)<events.indexOf(e)&&events.indexOf(e)<events.indexOf(message)&&e.data.toolName===context.tool&&typeof e.data.inputDelta==='string'),'TOOL_DELTAS')
 const args=deltas.map(e=>e.data.inputDelta),times=deltas.map(ms)
 check(same(JSON.parse(args.join('')),context.arguments)&&times.every((v,i)=>v>=ms(start)&&v<=ms(message)&&(!i||v>=times[i-1])),'TOOL_ARGUMENTS')
 return {trace,start,message,call,args:args.join(''),stream:[{type:'tool-call-chunks',index:0,time0:times[0],dt:times.slice(1).map((v,i)=>v-times[i]),id:context.callId,name:context.tool,args}]}
}
function observedTool(events,p,callId,value,cold=false,post){
 const complete=one(events,e=>e.type==='tool.execution_complete'&&e.data?.toolCallId===callId,'TOOL_COMPLETE')
 const end=one(events,e=>e.type==='assistant.turn_end'&&e.data?.turnId===p.start.data.turnId,'TOOL_END')
 let hookEnd,expected=value
 if(post){
  const hook=one(events,e=>e.type==='hook.start'&&e.data?.hookType==='postToolUse'&&e.data.input?.toolCallId===callId,'POST_HOOK_START')
  hookEnd=one(events,e=>e.type==='hook.end'&&e.data?.hookType==='postToolUse'&&e.data.hookInvocationId===hook.data.hookInvocationId,'POST_HOOK_END')
  const i=hook.data.input,o=hookEnd.data.output
  // SDK runtime v1.0.129 persists larger duplicated pre-hook result fields as
  // this exact byte-count marker. Cold only: the native receipt and exact
  // canonical adjacent completion below still bind the raw/transformed text.
  const hookText=i.toolResult?.textResultForLlm
  const persistedElision=cold&&hookEnd.parentId===hook.id&&complete.parentId===hookEnd.id&&hookText===`[copilot:elided textResultForLlm (${Buffer.byteLength(value,'utf8')} bytes) - duplicated pre-hook tool-result field; canonical data remains in adjacent tool and skill events]`
  check(durable(hook)&&durable(hookEnd)&&i.sessionId===post.sessionId&&i.toolName===post.tool&&same(i.toolArgs,post.arguments)&&i.toolResult?.resultType==='success'&&(hookText===value||persistedElision)&&hookEnd.data.success===true&&
   (post.text?same(o,{additionalContext:post.text}):o===undefined||same(o,{}))&&events.indexOf(p.call)<events.indexOf(hook)&&events.indexOf(hook)<events.indexOf(hookEnd)&&events.indexOf(hookEnd)<events.indexOf(complete),'POST_TOOL_CONTEXT')
  expected=nativeToolResultWithContext(value,post.tool,post.text)
 }
 check(durable(complete)&&durable(end)&&complete.data.success===true&&complete.data.turnId===p.start.data.turnId&&
  complete.data.result?.content===expected&&(complete.data.result.detailedContent===value||cold&&complete.data.result.detailedContent===undefined)&&
  end.parentId===complete.id&&events.indexOf(p.call)<events.indexOf(complete)&&events.indexOf(complete)<events.indexOf(end)&&ms(p.call)<=ms(complete)&&ms(complete)<=ms(end),'TOOL_OBSERVED')
 const trace=sdkTrace(events,p.trace.user.data.clientTurnId,p.trace.user.data.content)
 trace.chain(complete,p.call)
 return {complete,end,...hookEnd?{hookEventId:hookEnd.id,transformedResultSha256:createHash('sha256').update(expected).digest('hex')}:{} }
}
function observedFailure(events,p,callId,value,errorCode){
 const complete=one(events,e=>e.type==='tool.execution_complete'&&e.data?.toolCallId===callId,'ERROR_COMPLETE')
 const end=one(events,e=>e.type==='assistant.turn_end'&&e.data?.turnId===p.start.data.turnId,'ERROR_END')
 check(errorCode==='FS_NOT_FOUND'&&!events.some(e=>e.type==='hook.start'&&e.data?.hookType==='postToolUse'&&e.data.input?.toolCallId===callId)&&
  durable(complete)&&durable(end)&&complete.data.success===false&&complete.data.turnId===p.start.data.turnId&&
  same(complete.data.error,{message:errorCode,code:'failure'})&&complete.data.result?.content===value&&complete.data.result.detailedContent===undefined&&
  end.parentId===complete.id&&events.indexOf(p.call)<events.indexOf(complete)&&events.indexOf(complete)<events.indexOf(end)&&ms(p.call)<=ms(complete)&&ms(complete)<=ms(end),'ERROR_OBSERVED')
 const trace=sdkTrace(events,p.trace.user.data.clientTurnId,p.trace.user.data.content);trace.chain(complete,p.call)
 return {complete,end,transformedResultSha256:createHash('sha256').update(value).digest('hex')}
}
function finalStep(events,attemptId,prompt,n,answer,cold=false){
 const trace=sdkTrace(events,attemptId,prompt),{start,message}=trace.step(n)
 const end=one(events,e=>e.type==='assistant.turn_end'&&e.data?.turnId===start.data.turnId,'FINAL_END')
 check(trace.starts.length===n&&durable(end)&&events.indexOf(message)<events.indexOf(end)&&end.parentId===message.id&&message.data.content===answer&&Array.isArray(message.data.toolRequests)&&message.data.toolRequests.length===0&&ms(start)<=ms(message)&&ms(message)<=ms(end),'FINAL')
 if(cold)return {trace,start,message,end}
 const deltas=events.filter(e=>e.type==='assistant.message_delta'&&e.data?.messageId===message.data.messageId),times=deltas.map(ms)
 check(deltas.length>0&&deltas.every(e=>e.ephemeral===true&&!e.agentId&&e.parentId===start.id&&events.indexOf(start)<events.indexOf(e)&&events.indexOf(e)<events.indexOf(message)&&typeof e.data.deltaContent==='string'&&!e.data.fusion)&&
  deltas.map(e=>e.data.deltaContent).join('')===answer&&times.every((v,i)=>v>=ms(start)&&v<=ms(message)&&(!i||v>=times[i-1])),'FINAL_DELTAS')
 return {trace,start,message,end,stream:[{type:'text-chunks',index:0,time0:times[0],dt:times.slice(1).map((v,i)=>v-times[i]),texts:deltas.map(e=>e.data.deltaContent)}]}
}
const textBlock=text=>({type:'text',text})
export function createNativeSdkToolTurn({writer,route,invokeTool,assertTool}){
 let active
 const errors=writer.engineBinding.engineContractVersion===8,system=[7,8].includes(writer.engineBinding.engineContractVersion)
 const current=(a,s)=>{s?.throwIfAborted();check(active===a,'ACTIVE');a.check();assertTool(a.toolStep);a.approvalSeat?.assertCurrent()}
 const append=async(a,rows,s)=>{a.receipt=await writer.appendNative(a.permit,a.receipt.scope.revision,rows,{signal:s})}
 const receipt=async(a,e,s,terminal)=>{a.receipt=await writer.appendReceipt(a.permit,a.receipt.scope.revision,e,terminal,{signal:s})}
 const native=(a,type,time,data,surface=false,sourceEventSeqs)=>({type,seq:a.seq++,time,data,...surface?{surfaceOp:'append'}:{},...sourceEventSeqs?{sourceEventSeqs}:{}})
 const message=(id,content)=>({id,role:'assistant',source:{kind:'model',provider:route.provider,model:route.model.id},content})
 const context=(c,s)=>{
  const a=active,b=c?.binding
  check(a&&b&&b.engineId==='copilot-sdk'&&b.engineContractVersion===writer.engineBinding.engineContractVersion&&b.sessionId===writer.header.id&&b.sdkSessionId===writer.engineBinding.recoveryId&&
   b.routeRevision===route.revision&&b.modelId===route.model.id&&same(b.routeRef,writer.engineBinding.routeRef)&&c.turnId===a.attemptId&&typeof c.tool==='string'&&typeof c.callId==='string','CALL_BINDING')
  current(a,s);return a
 }
 // SDK callbacks and session event delivery are independent. A completed
 // native handoff does not authorize a later model request until its exact
 // live predecessor event evidence has arrived. The existing SDK turn
 // signal/deadline is the only wait bound; history is never a live witness.
 function priorEvidence(a,p){
  const callId=p.context.callId,turnId=p.sdk.start.data.turnId
  if(!a.events.some(e=>e.type==='tool.execution_complete'&&e.data?.toolCallId===callId)||
     !a.events.some(e=>e.type==='assistant.turn_end'&&e.data?.turnId===turnId))return false
  if(p.errorCode)return true
  const hook=a.events.find(e=>e.type==='hook.start'&&e.data?.hookType==='postToolUse'&&e.data.input?.toolCallId===callId)
  return !!hook&&a.events.some(e=>e.type==='hook.end'&&e.data?.hookType==='postToolUse'&&e.data.hookInvocationId===hook.data.hookInvocationId)
 }
 async function waitPriorEvidence(a,p,s){
  current(a,s);check(a.prior===p,'POST_TRANSPORT_PENDING')
  if(priorEvidence(a,p))return
  check(!a.observationWitness,'POST_TRANSPORT_PENDING')
  const {promise,resolve}=Promise.withResolvers()
  const wake=()=>{if(a.events.length>=4097||priorEvidence(a,p)||s.aborted)resolve()}
  a.observationWitness=wake
  s.addEventListener('abort',wake,{once:true})
  try{wake();await promise;current(a,s);check(a.prior===p&&priorEvidence(a,p),'POST_TRANSPORT_PENDING')}
  finally{s.removeEventListener('abort',wake);if(a.observationWitness===wake)a.observationWitness=undefined}
 }
 async function observePrior(a,s){
  if(!a.prior)return
  const p=a.prior
  if(system&&!p.errorCode)check(p.hookCalled,'POST_HOOK_REQUIRED')
  if(system)await waitPriorEvidence(a,p,s)
  const observed=p.errorCode?observedFailure(a.events,p.sdk,p.context.callId,p.value,p.errorCode):observedTool(a.events,p.sdk,p.context.callId,p.value,false,system?{sessionId:writer.engineBinding.recoveryId,tool:p.context.tool,arguments:p.context.arguments,text:p.nextContext}:undefined)
  await a.admit(async()=>{current(a,s);await receipt(a,p.errorCode?{kind:'tool-error-observed',callId:p.context.callId,sdkEventId:observed.complete.id,errorCode:p.errorCode,transformedResultSha256:observed.transformedResultSha256}:{kind:'tool-result-observed',callId:p.context.callId,sdkEventId:observed.complete.id,...system?{hookEventId:observed.hookEventId,transformedResultSha256:observed.transformedResultSha256}:{}},s);current(a,s)})
  a.lastEnd=observed.end;a.prior=undefined
 }
 // A pure read of the authoritative native step. No receipt history
 // is observed or committed by this check; duplicate SDK requests can
 // be rejected before the one-time beforeModelRequest admission.
 const modelTransportStep=s=>{
  const a=active;check(system&&a,'POST_TRANSPORT_ACTIVE');current(a,s)
  check(!a.inflight&&!a.permissions.size&&!a.transportObserving,'POST_TRANSPORT_PENDING')
  return a
 }
 const hostTool=Object.freeze({
  permission(c,s){
   const a=context(c,s);check(!a.inflight&&!a.permissions.has(c.callId),'DUPLICATE_PERMISSION')
   a.permissions.set(c.callId,c);return true
  },
  async dispatch(c,s){
   const a=context(c,s),permitted=a.permissions.get(c.callId)
   check(!a.inflight&&permitted&&permitted.tool===c.tool&&same(permitted.arguments,c.arguments),'DISPATCH')
   a.permissions.delete(c.callId);a.inflight=c
   try{
    if(system)check(!a.prior,'POST_TRANSPORT_GATE_REQUIRED');else await observePrior(a,s)
    const p=toolStep(a.events,a.attemptId,a.prompt,a.step,c)
    if(a.lastEnd)check(p.start.parentId===a.lastEnd.id,'STEP_PARENT')
    let callSeq
    await a.admit(async()=>{
     current(a,s)
     const assistant=native(a,'assistant/message',ms(p.message),{turn:a.turn,step:a.step,stream:p.stream,message:message(p.message.id,[{type:'tool-call',id:c.callId,name:c.tool,arguments:p.args}])},true)
     const call=native(a,'tool/call',ms(p.call),{turn:a.turn,step:a.step,callId:c.callId,name:c.tool,arguments:p.args});callSeq=call.seq
     await append(a,[assistant,call],s);current(a,s)
     await receipt(a,{kind:'tool-intent',callId:c.callId},s)
    })
    let askedId,decision
    const audit=Object.freeze({
     asked:(id,reason)=>a.admit(async()=>{
      current(a,s);check(!askedId&&uuid.test(id),'APPROVAL_ASK')
      await append(a,[native(a,'approval/asked',Date.now(),{id,toolName:c.tool,callId:c.callId,...reason===undefined?{}:{reason}})],s);current(a,s);askedId=id
     }),
     decided:(id,outcome)=>a.admit(async()=>{
      const signal=AbortSignal.any([s,a.approvalSeat.signal])
      current(a,signal);check(askedId===id&&!decision&&['allowed-once','rejected','cancelled','unavailable'].includes(outcome),'APPROVAL_DECIDE')
      await append(a,[native(a,'approval/decided',Date.now(),{id,outcome})],signal);current(a,signal);decision=outcome
     })
    })
    const result=await invokeTool(a.toolStep,c.callId,c.tool,p.args,s,()=>current(a,s),audit,a.approvalSeat)
    current(a,s)
    const failed=errors&&result?.message?.isError===true&&result.error?.code==='FS_NOT_FOUND'
    check((!askedId||decision==='allowed-once')&&result?.message?.toolCallId===c.callId&&result.message.source?.callId===c.callId&&
      (result.message.isError===false&&result.error===undefined||failed)&&result.message.content?.length===1&&result.message.content[0].type==='text'&&typeof result.message.content[0].text==='string'&&result.message.content[0].text.length>0,'NATIVE_RESULT')
    const value=result.message.content[0].text,errorCode=failed?result.error.code:undefined
    await a.admit(async()=>{
     current(a,s);await receipt(a,failed?{kind:'tool-error-receipt',callId:c.callId,content:value,errorCode}:{kind:'tool-full-receipt',callId:c.callId,content:value,detailedContent:value},s);current(a,s)
     await append(a,[native(a,'tool/result',Date.now(),{turn:a.turn,step:a.step,message:result.message,...(failed?{error:result.error}:{}),...(result.meta===undefined?{}:{meta:result.meta})},true,[callSeq]),native(a,'step/end',Date.now(),{turn:a.turn,step:a.step})],s)
    })
    a.step++
    let nextContext=''
    await a.admitNext({turn:a.turn,step:a.step},async(context)=>{
     current(a,s);if(system){check(Array.isArray(context)&&Object.isFrozen(context),'POST_NATIVE_CONTEXT_REQUIRED');nextContext=nativeAdditionalContext(context,true)}else check(context===undefined,'POST_NATIVE_CONTEXT_UNEXPECTED')
     const now=Date.now();await append(a,[native(a,'step/start',now,{turn:a.turn,step:a.step}),...system?context.map(m=>native(a,'user/message',now,m,true)):[]],s);current(a,s)
     if(failed)check(nextContext==='','ERROR_NATIVE_CONTEXT_UNSUPPORTED')
     await receipt(a,{kind:'tool-authorized',callId:c.callId},s)
    })
    a.prior={sdk:p,context:c,value,nextContext,hookCalled:false,errorCode};current(a,s);return failed?Object.freeze({textResultForLlm:value,resultType:'failure',error:errorCode}):value
   }finally{a.inflight=undefined}
  },
  beforeHandoff(c,s){const a=context(c,s);check(a.prior?.context===c,'HANDOFF')},
  postToolContext(c,result,s){
   check(system,'POST_TOOL_CONTEXT_LANE');const a=context(c,s),p=a.prior
   check(p&&!p.errorCode&&!p.hookCalled&&p.context.callId===c.callId&&p.context.tool===c.tool&&same(p.context.arguments,c.arguments)&&result?.resultType==='success'&&result.textResultForLlm===p.value,'POST_TOOL_CONTEXT_INPUT')
   p.hookCalled=true;return p.nextContext
  },
  currentModelStep(s){return modelTransportStep(s).step},
  async beforeModelRequest(s){
   const a=modelTransportStep(s)
   a.transportObserving=true
   try{
    if(a.prior)await observePrior(a,s);current(a,s)
    const step=a.step
    // The Provider codec can only consume the exact durable native tool history
    // at this admitted step; SDK request text is not its own authority.
    return Object.freeze({step,assertCurrent(signal){check(modelTransportStep(signal)===a&&a.step===step&&!a.prior,'POST_TRANSPORT_PENDING')},async assertHistory(history,signal){
     current(a,signal);check(a.step===step&&!a.prior,'POST_TRANSPORT_PENDING')
     const view=await writer.nativeProjection({signal});current(a,signal)
     check(a.step===step&&view.revision===a.receipt.scope.revision,'POST_TRANSPORT_PENDING')
     const calls=view.events.filter(e=>e.type==='tool/call')
     check(Array.isArray(history)&&history.length===calls.length,'MODEL_TOOL_HISTORY')
     const outcomes=[]
     for(const [i,row] of calls.entries()){
      const c=row.data,h=history[i],matched=view.receipts.filter(r=>r.entries.some(e=>e.kind==='tool-intent'&&e.callId===c.callId))
      const results=view.events.filter(e=>e.type==='tool/result'&&e.data.message.toolCallId===c.callId)
      check(matched.length===1&&results.length===1,'MODEL_TOOL_HISTORY')
      const r=matched[0],result=results[0].data,failed=result.message.isError===true
      const full=r.entries.find(e=>e.kind===(failed?'tool-error-receipt':'tool-full-receipt')&&e.callId===c.callId)
      const observed=r.entries.find(e=>e.kind===(failed?'tool-error-observed':'tool-result-observed')&&e.callId===c.callId)
      check(h?.id===c.callId&&h.name===c.name&&same(JSON.parse(h.arguments),JSON.parse(c.arguments))&&
        (failed?result.error?.code==='FS_NOT_FOUND'&&full?.errorCode==='FS_NOT_FOUND'&&observed?.errorCode==='FS_NOT_FOUND'&&h.result===full?.content:
          result.message.isError===false&&result.error===undefined&&full?.content===full?.detailedContent)&&
        result.message.content?.length===1&&result.message.content[0].type==='text'&&result.message.content[0].text===full?.content&&
        full&&observed&&r.entries.some(e=>e.kind==='tool-authorized'&&e.callId===c.callId)&&
        createHash('sha256').update(h.result).digest('hex')===observed.transformedResultSha256,'MODEL_TOOL_HISTORY')
      outcomes.push(Object.freeze({id:c.callId,isError:failed}))
     }
     return Object.freeze(outcomes)
    }})
   }finally{a.transportObserving=false}
  }
 })
 async function run({engine,toolStep,prompt,signal,requestId,admitPrefix,admit,admitNext,check:checkOwner,approvalSeat,getEngine}){
  check(!active&&[4,7,8].includes(writer.engineBinding.engineContractVersion)&&same(writer.engineBinding.routeRef,engine.binding.routeRef)&&isGeneralProviderText(prompt)&&uuid.test(requestId)&&approvalSeat,'BINDING')
  const prior=await writer.nativeProjection({signal});checkOwner()
  check(!prior.receipts.some(x=>x.decision.status!=='complete')&&!prior.events.some(e=>e.type==='user/message'&&e.data.source?.rpcId===requestId),'NO_REPLAY')
  const a={turn:prior.events.filter(e=>e.type==='turn/start').length+1,step:1,seq:prior.events.length,events:[],toolStep,check:checkOwner,admit,admitNext,prompt,approvalSeat,permissions:new Map()}
  await admitPrefix({turn:a.turn,step:1},async(nativeContext,systemAdmission)=>{
   checkOwner()
   let systemRows=[]
   if(system){
    check(Object.isFrozen(nativeContext)&&Array.isArray(nativeContext)&&systemAdmission&&Object.isFrozen(systemAdmission)&&Object.isFrozen(systemAdmission.updates)&&getEngine?.()?.systemPolicySha256===systemAdmission.policySha256,'SYSTEM_PREFIX')
    a.nativeContext=nativeContext;a.systemAdmission=systemAdmission
    const systemEvents=systemAdmission.updates.map(({message,intent})=>({type:'system/message',data:{turn:a.turn,step:1,message},...intent}))
    check(nativeSystemPolicyFromEvents([...prior.events,...systemEvents]).sha256===systemAdmission.policySha256,'SYSTEM_POLICY')
    systemRows=systemEvents
   }else check(nativeContext===undefined&&systemAdmission===undefined,'SYSTEM_PREFIX_UNEXPECTED')
   const r=await writer.beginAttempt('dispatch-intent',{signal});a.permit=r.permit;a.attemptId=r.scope.attemptId;a.receipt=r
   const now=Date.now()
   const head=native(a,'turn/start',now,{turn:a.turn}),systemPrefix=system?[native(a,'step/start',now,{turn:a.turn,step:1}),...systemRows.map(e=>({...e,seq:a.seq++,time:now}))]:[]
   await append(a,[head,...systemPrefix,native(a,'user/message',now,{id:'host-input-'+a.attemptId,role:'user',source:{kind:'user',rpcId:requestId},content:[textBlock(prompt)]},true),...system?nativeContext.map(m=>native(a,'user/message',now,m,true)):[native(a,'step/start',now,{turn:a.turn,step:1})]],signal)
   return a.receipt
  })
  active=a
  try{
   let answer
   try{const actual=system?getEngine?.():engine;check(actual&&same(writer.engineBinding.routeRef,actual.binding.routeRef),'ENGINE_BINDING');answer=await actual.turn(prompt,{turnId:a.attemptId,signal,...system?{nativeContext:a.nativeContext}:{},beforeSend:()=>current(a,signal),onNativeEvent:e=>{if(a.events.length<4097)a.events.push(structuredClone(e));a.observationWitness?.()}})}catch{
    return {state:'interrupted',decision:(await writer.receiptProjections()).at(-1).decision,observedEventTypes:a.events.map(e=>e.type)}
   }
   current(a,signal);check(isGeneralProviderText(answer)&&!a.inflight&&!a.permissions.size,'FINAL')
   if(system)check(!a.prior,'POST_TRANSPORT_GATE_REQUIRED');else await observePrior(a,signal)
   const final=finalStep(a.events,a.attemptId,prompt,a.step,answer)
   if(a.lastEnd)check(final.start.parentId===a.lastEnd.id,'FINAL_PARENT')
   await admit(async()=>{
    current(a,signal);await append(a,[native(a,'assistant/message',ms(final.message),{turn:a.turn,step:a.step,stream:final.stream,message:message(final.message.id,[textBlock(answer)])},true),native(a,'step/end',ms(final.end),{turn:a.turn,step:a.step}),native(a,'turn/end',ms(final.end),{turn:a.turn,reason:{kind:'completed'}})],signal)
    const view=await writer.nativeProjection({signal});current(a,signal)
    check(view.revision===a.receipt.scope.revision&&view.events.at(-1)?.type==='turn/end'&&view.receipts.at(-1).decision.status==='unresolved-no-replay','PHYSICAL_FINAL')
    let transformedSha256
    if(system){const u=final.trace.user.data;check(matchesNativeTransformedContext(prompt,nativeAdditionalContext(a.nativeContext,true),u.transformedContent),'USER_CONTEXT');transformedSha256=createHash('sha256').update(u.transformedContent).digest('hex')}
    await receipt(a,{kind:'terminal-committed',finalContent:answer,...system?{transformedSha256,systemPolicySha256:a.systemAdmission.policySha256}:{}},signal,'sdk-'+final.end.id)
   })
   check(a.receipt.decision.status==='complete','TERMINAL')
   return {state:'complete',finalContent:answer,nativeMessageEventId:final.message.id,nativeBoundaryEventId:final.end.id,deltaCount:final.stream[0].texts.length,observedEvents:a.events}
  }finally{active=undefined}
 }
 return Object.freeze({hostTool,run})
}
export function verifyColdNativeSdkTool(view,history,attemptId){
 const r=view.receipts.find(x=>x.scope.attemptId===attemptId)
 check(r?.decision.status==='complete'&&r.terminalEventId?.startsWith('sdk-'),'COLD_RECEIPT')
 const rows=view.order.filter(x=>x.kind==='native'&&x.attemptId===attemptId).map(x=>view.events[x.seq])
 const start=history.findIndex(e=>e.type==='user.message'&&e.data.clientTurnId===attemptId),end=history.findIndex(e=>e.id===r.terminalEventId.slice(4))
 check(start>=0&&end>start,'COLD_SCOPE')
 const errors=r.scope.binding.engineContractVersion===8,system=[7,8].includes(r.scope.binding.engineContractVersion),events=history.slice(start,end+1),human=system?rows.find(e=>e.type==='user/message'&&e.data.source.kind==='user'):rows[1],prompt=human.data.content[0].text,answer=r.entries.at(-1).finalContent
 if(system){
  const first=rows.findIndex(e=>e.type==='assistant/message'),context=rows.slice(rows.indexOf(human)+1,first).filter(e=>e.type==='user/message').map(e=>e.data),u=events[0]?.data
  check(matchesNativeTransformedContext(prompt,nativeAdditionalContext(context,true),u.transformedContent)&&createHash('sha256').update(u.transformedContent).digest('hex')===r.entries.at(-1).transformedSha256&&nativeSystemPolicyFromEvents(view.events.slice(0,rows.at(-1).seq+1)).sha256===r.entries.at(-1).systemPolicySha256,'COLD_SYSTEM_CONTEXT')
 }
 let previous,step=1
 for(const call of rows.filter(e=>e.type==='tool/call')){
  const c={callId:call.data.callId,tool:call.data.name,arguments:JSON.parse(call.data.arguments)}
  const p=toolStep(events,attemptId,prompt,step++,c,true)
  if(previous)check(p.start.parentId===previous.id,'COLD_STEP_PARENT')
  const failure=errors?r.entries.find(e=>e.kind==='tool-error-receipt'&&e.callId===c.callId):undefined
  const value=(failure??r.entries.find(e=>e.kind==='tool-full-receipt'&&e.callId===c.callId))?.content
  let post
  if(system){const i=rows.findIndex(e=>e.type==='step/start'&&e.data.step===call.data.step+1),n=rows.findIndex((e,j)=>j>i&&e.type==='assistant/message');const contexts=rows.slice(i+1,n<0?undefined:n).filter(e=>e.type==='user/message').map(e=>e.data);post={sessionId:r.scope.binding.recoveryId,tool:c.tool,arguments:c.arguments,text:nativeAdditionalContext(contexts,true)}}
  if(failure)check(post?.text==='','COLD_ERROR_CONTEXT')
  const actual=failure?observedFailure(events,p,c.callId,value,failure.errorCode):observedTool(events,p,c.callId,value,true,post)
  const observed=r.entries.find(e=>e.kind===(failure?'tool-error-observed':'tool-result-observed')&&e.callId===c.callId)
  check(observed?.sdkEventId===actual.complete.id&&(failure?observed.errorCode===failure.errorCode&&observed.transformedResultSha256===actual.transformedResultSha256:!system||observed.hookEventId===actual.hookEventId&&observed.transformedResultSha256===actual.transformedResultSha256)&&rows.find(e=>e.type==='assistant/message'&&e.data.step===call.data.step)?.data.message.id===p.message.id,'COLD_TOOL')
  previous=actual.end
 }
 const f=finalStep(events,attemptId,prompt,step,answer,true)
 if(previous)check(f.start.parentId===previous.id,'COLD_FINAL_PARENT')
 check(f.end.id===r.terminalEventId.slice(4)&&rows.at(-3)?.data.message.id===f.message.id,'COLD_FINAL')
}
