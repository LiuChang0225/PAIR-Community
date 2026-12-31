// Optional C2.4 bridge for the existing fixture engine. No storage, tool
// permissions, retry, or second Factory. The caller must be the host owner.
import {reconcileReceipts} from './reconcile-receipts.mjs'
const kinds=new Set(['tool.execution_start','tool.execution_complete','assistant.turn_end'])

// The actual SDK turn observer supplies event IDs. The host must durably
// correlate these to the attempt; never select by SDK turnId or callId alone.
export function projectObservedReceiptEvents(events,terminalEventId=null) {
 // SDK assistant.turn_end is a model step boundary, not a PAIR attempt
 // terminal. Only the exact host-correlated final boundary may enter C2.3.
 // Keep all raw observations separately, including intermediate boundaries.
 const relevant=events.filter(e=>kinds.has(e.type))
 const ids=new Set()
 for(const e of relevant){
  if(typeof e.id!=='string'||!e.id||ids.has(e.id))throw Error('C24_DUPLICATE_OR_MISSING_NATIVE_EVENT_ID')
  ids.add(e.id)
 }
 return relevant.filter(e=>e.type!=='assistant.turn_end'||e.id===terminalEventId).map(e=>{
  const base={eventId:e.id,kind:e.type}
  if(e.type==='assistant.turn_end')return base
  if(e.type==='tool.execution_start')return {...base,callId:e.data.toolCallId}
  return {...base,callId:e.data.toolCallId,success:e.data.success,
   content:e.data.result?.content,detailedContent:e.data.result?.detailedContent??null}
 })
}
export function classifyObservedReceipt(scope,entries,events,terminalEventId=null,state='found') {
 return reconcileReceipts(scope,{...scope,entries},{...scope,state,events:projectObservedReceiptEvents(events,terminalEventId)})
}
// Append intent BEFORE engine.turn. The engine/tool sink records only the
// facts it owns; caller's commitTerminal must validate actual result
// dispatch and durable terminal under its own authority, never merely from
// the returned SDK answer. Exceptions (including cancel) never commit.
export async function runReceiptTurn({engine,scope,prompt,appendDispatchIntent,commitTerminal}) {
 const admission=reconcileReceipts(scope,{...scope,entries:[]},{...scope,state:'unavailable',events:[]})
 if(admission.reason!=='missing-positive-dispatch-evidence')throw Error('C24_HOST_SCOPE_INVALID')
 if(engine.binding.sessionId!==scope.binding.sessionId||
    engine.binding.sdkSessionId!==scope.binding.recoveryId||
    engine.binding.engineId!==scope.binding.engineId||
    engine.binding.engineContractVersion!==scope.binding.engineContractVersion)
  throw Error('C24_HOST_SCOPE_MISMATCH')
 const events=[]
 await appendDispatchIntent(scope)
 let answer
 try {
  answer=await engine.turn(prompt,{turnId:scope.attemptId,onNativeEvent:e=>events.push(structuredClone(e))})
 }catch(error){
  // An interrupted SDK turn is not a proof of absence of effects.
  return {state:'interrupted',events}
 }
 await commitTerminal(scope,{answer,events})
 return {state:'returned',events}
}
