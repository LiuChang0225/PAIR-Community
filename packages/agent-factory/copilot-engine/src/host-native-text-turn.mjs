/**
 * C2.6 one synthetic text-only SDK turn over the actual C25b native owner.
 * Not registered in Factory. No generic event producer, tool routing, retry,
 * account, credentials or persistence authority other than the admitted writer.
 */
import {isDeepStrictEqual} from 'node:util'
import {createHash} from 'node:crypto'
const fail=code=>{throw Error(code)}
const check=(value,code)=>{if(!value)fail(code)}
const uuid=/^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/u
const id=x=>typeof x==='string'&&uuid.test(x)
const ms=e=>{const value=Date.parse(e.timestamp);check(Number.isSafeInteger(value)&&value>=0,'C26_EVENT_TIME_INVALID');return value}
const textBlock=text=>({type:'text',text})
const terminalPrefix=version=>[3,5,6].includes(version)?'sdk-':'fixture-sdk-'
const supportedPrompts=new Set(['FIXTURE:WARMUP','FIXTURE:HOLD'])
const forbidden=new Set(['tool.execution_start','tool.execution_complete','assistant.tool_call_delta','assistant.reasoning','assistant.reasoning_delta','session.error'])
const durableEvent=e=>e.ephemeral!==true&&e.checkpoint!==true&&!e.agentId
function one(events,type){
 const values=events.filter(x=>x.type===type)
 check(values.length===1,'C26_EVENT_COUNT_INVALID')
 return values[0]
}
function actualIds(events){
 check(Array.isArray(events)&&events.length<=1024,'C26_EVENT_COLLECTION_INVALID')
 const map=new Map()
 for(const e of events){
  check(id(e?.id)&&!map.has(e.id),'C26_EVENT_ID_INVALID')
  map.set(e.id,e)
 }
 return map
}
function chainFrom(map,current,ancestor){
 // Durable native SDK events contain exact parent IDs. The chain must reach
 // the currently admitted user message, not an older turn with equal text.
 const seen=new Set()
 while(current&&current.id!==ancestor.id){
  check(!seen.has(current.id)&&durableEvent(current),'C26_EVENT_CHAIN_INVALID')
  seen.add(current.id);current=map.get(current.parentId)
 }
 check(current===ancestor,'C26_EVENT_CHAIN_INVALID')
}
function validateStable(events,attemptId,prompt,answer,expectedIds){
 const map=actualIds(events),user=one(events.filter(e=>e.data?.clientTurnId===attemptId),'user.message')
 check(durableEvent(user)&&user.data.content===prompt&&typeof user.data.messageId==='string'&&user.data.messageId.length>0,
       'C26_USER_BINDING_INVALID')
 const selected=expectedIds?events.filter(e=>e.id===expectedIds.messageId):events.filter(e=>e.type==='assistant.message')
 const message=one(selected,'assistant.message')
 const boundary=one(expectedIds?events.filter(e=>e.id===expectedIds.boundaryId):events,'assistant.turn_end')
 check(durableEvent(message)&&durableEvent(boundary)&&
   message.data.originatingMessageId===user.data.messageId&&message.data.content===answer&&
   Array.isArray(message.data.toolRequests)&&message.data.toolRequests.length===0&&
   !message.data.reasoningText&&!message.data.reasoningBlocks&&!message.data.reasoningOpaque&&!message.data.fusion&&
   typeof message.data.messageId==='string'&&message.data.messageId.length>0&&
   boundary.parentId===message.id&&boundary.data.turnId===message.data.turnId,
   'C26_TERMINAL_CORRELATION_INVALID')
 chainFrom(map,boundary,user)
 check(events.indexOf(user)<events.indexOf(message)&&events.indexOf(message)<events.indexOf(boundary),'C26_EVENT_ORDER_INVALID')
 return {user,message,boundary}
}
export function projectLiveText(events,answer,attemptId,prompt,acceptPrompt=supportedPrompts.has.bind(supportedPrompts)){
 check(acceptPrompt(prompt)&&id(attemptId)&&typeof answer==='string'&&answer.length>0&&answer.length<=1024*1024,
   'C26_INPUT_INVALID')
 check(!events.some(e=>forbidden.has(e.type)),'C26_TEXT_ONLY_REQUIRED')
 const stable=validateStable(events,attemptId,prompt,answer)
 const start=one(events,'assistant.turn_start'),{user,message,boundary}=stable
 check(durableEvent(start)&&start.data.turnId===message.data.turnId&&
   events.indexOf(user)<events.indexOf(start)&&events.indexOf(start)<events.indexOf(message),'C26_STEP_CORRELATION_INVALID')
 const deltas=events.filter(e=>e.type==='assistant.message_delta')
 check(deltas.length>0&&deltas.every(e=>e.ephemeral===true&&!e.agentId&&!e.data?.fusion&&
   e.data?.messageId===message.data.messageId&&typeof e.data.deltaContent==='string'&&
   events.indexOf(start)<events.indexOf(e)&&events.indexOf(e)<events.indexOf(message))&&
   deltas.map(e=>e.data.deltaContent).join('')===answer,'C26_DELTA_CORRELATION_INVALID')
 const times=deltas.map(ms)
 check(ms(start)<=times[0]&&times.at(-1)<=ms(message)&&ms(message)<=ms(boundary)&&
   times.every((v,i)=>i===0||v>=times[i-1]),'C26_DELTA_ORDER_INVALID')
 // Exact observed text chunks; not a fabricated provider stream. Only SDK's
 // text delta values/times are projected; raw SDK journal is still its own
 // internal history, not the PAIR host receipt authority.
 const stream=[{type:'text-chunks',time0:times[0],index:0,dt:times.slice(1).map((v,i)=>v-times[i]),texts:deltas.map(e=>e.data.deltaContent)}]
 return {message,boundary,stream}
}
function bound(engine,writer,route){
 const b=engine?.binding,w=writer?.engineBinding
 check(writer?.mixedQualification===true&&w?.engineId==='copilot-sdk'&&[1,2,3,5,6].includes(w.engineContractVersion)&&
   b?.sessionId===writer.header.id&&b.engineId===w.engineId&&b.engineContractVersion===w.engineContractVersion&&
   b.sdkSessionId===w.recoveryId&&Object.isFrozen(route)&&route.sessionId===b.sessionId&&
   route.routeId===b.routeId&&route.revision===b.routeRevision&&route.model?.id===b.modelId&&
   (w.engineContractVersion===1||isDeepStrictEqual(w.routeRef,b.routeRef)&&w.routeRef.provider===route.provider&&w.routeRef.model===route.model.id&&w.routeRef.wireApi===route.api&&w.routeRef.revision===route.revision),
   'C26_NATIVE_BINDING_INVALID')
}
function nativeRow(type,seq,time,data,surface=false){return {type,seq,time,...surface?{surfaceOp:'append'}:{},data}}
export async function runNativeTextTurn({engine,writer,route,prompt,signal,requestId,admitPrefix,admitCompletion,beforeSend,beforePublish,getEngine}){
 bound(engine,writer,route)
 const version=writer.engineBinding.engineContractVersion
 const acceptPrompt=[3,5,6].includes(version)?(await import('@pair/session-authority/text-policy')).isGeneralProviderText:supportedPrompts.has.bind(supportedPrompts)
 check(acceptPrompt(prompt),[3,5,6].includes(version)?'C26_TEXT_PROMPT_UNQUALIFIED':'C26_ONLY_SYNTHETIC_PROMPT')
 check(requestId===undefined||id(requestId),'PAIR_TEXT_REQUEST_ID_INVALID')
 signal?.throwIfAborted()
 const prior=await writer.nativeProjection({signal})
 signal?.throwIfAborted()
 // The exact native source row is also the RPC identity. Even a direct
 // internal caller of the awaited driver cannot dispatch a durable duplicate.
 if(requestId!==undefined&&prior.events.some(e=>e.type==='user/message'&&e.data.source?.rpcId===requestId))
   fail('PAIR_TEXT_REQUEST_ALREADY_DURABLE')
 // Durable native owner is sole dispatcher: unresolved cannot start a new
 // attempt, even if the SDK journal can be reopened or appears idle.
 const turn=prior.events.filter(e=>e.type==='turn/start').length+1,step=1
 let seq=prior.events.length
 const contextPolicy=[5,6].includes(version)?await import('@pair/session-authority/native-context'):undefined
 const systemPolicy=version===6?await import('@pair/session-authority/native-system-policy'):undefined
 const commitPrefix=async(nativeContext,systemAdmission)=>{
   if([5,6].includes(version)){check(Array.isArray(nativeContext)&&Object.isFrozen(nativeContext),'PAIR_NATIVE_CONTEXT_OWNER_REQUIRED');contextPolicy.nativeAdditionalContext(nativeContext,version===6)}else check(nativeContext===undefined,'PAIR_NATIVE_CONTEXT_OWNER_REQUIRED')
   if(version===6){check(systemAdmission&&Object.isFrozen(systemAdmission)&&Array.isArray(systemAdmission.updates)&&Object.isFrozen(systemAdmission.updates)&&getEngine?.()?.systemPolicySha256===systemAdmission.policySha256,'PAIR_NATIVE_SYSTEM_POLICY_UNQUALIFIED')}else check(systemAdmission===undefined,'PAIR_NATIVE_SYSTEM_POLICY_UNQUALIFIED')
   signal?.throwIfAborted()
   // Validate current static config against exact original native projected
   // section rows before the durable dispatch intent is admitted.
   const hostTime=Date.now(),prospectiveSystem=systemAdmission?.updates.map(({message,intent})=>({type:'system/message',data:{turn,step,message},...intent}))??[]
   if(version===6)check(systemPolicy.nativeSystemPolicyFromEvents([...prior.events,...prospectiveSystem]).sha256===systemAdmission.policySha256,'PAIR_NATIVE_SYSTEM_POLICY_UNQUALIFIED')
   const admitted=await writer.beginAttempt('dispatch-intent',{signal}),permit=admitted.permit,attemptId=admitted.scope.attemptId
   const head=nativeRow('turn/start',seq++,hostTime,{turn})
   const systemRows=version===6?[nativeRow('step/start',seq++,hostTime,{turn,step}),...prospectiveSystem.map(e=>({...e,seq:seq++,time:hostTime}))]:[]
   const input=nativeRow('user/message',seq++,hostTime,{id:'host-input-'+attemptId,role:'user',source:{kind:'user',...requestId===undefined?{}:{rpcId:requestId}},content:[textBlock(prompt)]},true)
   const receipt=await writer.appendNative(permit,admitted.scope.revision,[head,...systemRows,input,...nativeContext?.map(m=>nativeRow('user/message',seq++,hostTime,m,true))??[],...version===6?[]:[nativeRow('step/start',seq++,hostTime,{turn,step})]],{signal})
   return {permit,attemptId,receipt,nativeContext,systemAdmission}
 }
 const prefix=admitPrefix===undefined?await commitPrefix():await admitPrefix({turn,step},commitPrefix)
 const {permit,attemptId}=prefix
 let receipt=prefix.receipt
 const observedEvents=[]
 let answer,oversize=false
 try{
  signal?.throwIfAborted()
  const admittedEngine=version===6?getEngine?.():engine;bound(admittedEngine,writer,route)
  answer=await admittedEngine.turn(prompt,{turnId:attemptId,signal,beforeSend,...[5,6].includes(version)?{nativeContext:prefix.nativeContext}:{},onNativeEvent:e=>{
    if(observedEvents.length>=1024){oversize=true;return}
    observedEvents.push(structuredClone(e))
  }})
 }catch{
  // A cancellation, lost/disconnected response or native SDK error cannot
  // manufacture a host terminal. Preserve durable prefix and unresolved receipt.
  return Object.freeze({state:'interrupted',decision:(await writer.receiptProjections()).at(-1).decision,observedEventTypes:Object.freeze(observedEvents.map(e=>e.type))})
 }
 check(!oversize,'C26_EVENT_COLLECTION_INVALID')
 beforePublish?.()
 const projected=projectLiveText(observedEvents,answer,attemptId,prompt,acceptPrompt)
 const {message,boundary,stream}=projected
 const user=one(observedEvents.filter(e=>e.data?.clientTurnId===attemptId),'user.message')
 const transformedSha256=[5,6].includes(version)?(check(contextPolicy.matchesNativeTransformedContext(prompt,contextPolicy.nativeAdditionalContext(prefix.nativeContext,version===6),user.data.transformedContent),'PAIR_NATIVE_CONTEXT_TRANSFORM_MISMATCH'),createHash('sha256').update(user.data.transformedContent).digest('hex')):undefined
 // Native event ID equals the actual SDK final message event UUID (not
 // SDK's separate logical messageId, or a generated host guess). Terminal
 // receipt encodes actual SDK boundary UUID and follows all native writes.
 const commitCompletion=async()=>{
   beforePublish?.()
   const options=admitCompletion===undefined?undefined:{signal}
   receipt=await writer.appendNative(permit,receipt.scope.revision,[
    nativeRow('assistant/message',seq++,ms(message),{turn,step,stream,message:{
      id:message.id,role:'assistant',source:{kind:'model',provider:route.provider,model:route.model.id},content:[textBlock(answer)]}},true),
    nativeRow('step/end',seq++,ms(boundary),{turn,step}),
    nativeRow('turn/end',seq++,ms(boundary),{turn,reason:{kind:'completed'}}),
   ],options)
   // Re-observe actual native owner state after fsync/readback. The completed
   // native turn does not itself prove host receipt; last durable intent must
   // still be unresolved, and exact final native row present, before terminal.
   const beforeTerminal=await writer.nativeProjection(options)
   check(beforeTerminal.revision===receipt.scope.revision&&beforeTerminal.receipts.at(-1).decision.status==='unresolved-no-replay'&&
     beforeTerminal.events.at(-3)?.data?.message?.id===message.id&&
     isDeepStrictEqual(beforeTerminal.events.at(-3).data.stream,stream)&&beforeTerminal.events.at(-1)?.type==='turn/end',
     'C26_NATIVE_PERSISTENCE_UNCONFIRMED')
   beforePublish?.()
   const terminal=await writer.appendReceipt(permit,receipt.scope.revision,{kind:'terminal-committed',finalContent:answer,...[5,6].includes(version)?{transformedSha256,...version===6?{systemPolicySha256:prefix.systemAdmission.policySha256}:{}}:{}},terminalPrefix(version)+boundary.id,options)
   check(terminal.decision.status==='complete','C26_HOST_TERMINAL_UNCONFIRMED')
   return Object.freeze({state:'complete',finalContent:answer,nativeMessageEventId:message.id,
     nativeBoundaryEventId:boundary.id,deltaCount:stream[0].texts.length,observedEvents})
 }
 return admitCompletion===undefined?await commitCompletion():await admitCompletion(commitCompletion)
}
function verifyColdTextCorrelationImpl(view,actualSdkHistory,attemptId,policy,system){
 const receipt=view.receipts.find(p=>p.scope.attemptId===attemptId)
 const prefix=terminalPrefix(receipt?.scope.binding.engineContractVersion)
 check(receipt?.decision.status==='complete'&&receipt.terminalEventId?.startsWith(prefix)&&
   receipt.terminalEventId?.length===prefix.length+36,'C26_COLD_RECEIPT_UNQUALIFIED')
 const owned=view.order.filter(x=>x.attemptId===attemptId)
 check(owned[0]?.kind==='receipt'&&owned.at(-1)?.kind==='receipt','C26_COLD_ORDER_INVALID')
 const events=owned.filter(x=>x.kind==='native').map(x=>view.events[x.seq])
 const version=receipt.scope.binding.engineContractVersion,context=[]
 if(version===5){while(events[2]?.type==='user/message')context.push(events.splice(2,1)[0].data)}
 if(version===6){const step=events.splice(1,1)[0];check(step?.type==='step/start','C26_COLD_NATIVE_INVALID');while(events[1]?.type==='system/message')events.splice(1,1);while(events[2]?.type==='user/message')context.push(events.splice(2,1)[0].data);events.splice(2,0,step);check(system?.nativeSystemPolicyFromEvents(view.events.slice(0,events.at(-1).seq+1)).sha256===receipt.entries.at(-1).systemPolicySha256,'PAIR_NATIVE_SYSTEM_POLICY_UNQUALIFIED')}
 check(events.length===6&&events.map(e=>e.type).join('|')==='turn/start|user/message|step/start|assistant/message|step/end|turn/end'&&
   events[1].data.id==='host-input-'+attemptId&&events[5].data.reason.kind==='completed',
   'C26_COLD_NATIVE_INVALID')
 const prompt=events[1].data.content[0].text,answer=receipt.entries.at(-1).finalContent,native=events[3].data.message
 const expected={messageId:native.id,boundaryId:receipt.terminalEventId.slice(prefix.length)}
 check(id(expected.messageId)&&id(expected.boundaryId)&&isDeepStrictEqual(native.content,[textBlock(answer)]),
   'C26_COLD_NATIVE_CORRELATION_INVALID')
 const {user,message,boundary}=validateStable(actualSdkHistory,attemptId,prompt,answer,expected)
 if([5,6].includes(version)){check(policy?.matchesNativeTransformedContext(prompt,policy.nativeAdditionalContext(context,version===6),user.data.transformedContent)&&createHash('sha256').update(user.data.transformedContent).digest('hex')===receipt.entries.at(-1).transformedSha256,'PAIR_NATIVE_CONTEXT_TRANSFORM_MISMATCH')}
 check(events[3].time===ms(message)&&events[4].time===ms(boundary)&&events[5].time===ms(boundary)&&
   events[3].data.stream[0].texts.join('')===answer,'C26_COLD_CONTENT_INVALID')
 return expected
}

export function verifyColdTextCorrelation(view,actualSdkHistory,attemptId){return verifyColdTextCorrelationImpl(view,actualSdkHistory,attemptId)}
export async function verifyColdContextCorrelation(view,actualSdkHistory,attemptId){return verifyColdTextCorrelationImpl(view,actualSdkHistory,attemptId,await import('@pair/session-authority/native-context'),await import('@pair/session-authority/native-system-policy'))}
