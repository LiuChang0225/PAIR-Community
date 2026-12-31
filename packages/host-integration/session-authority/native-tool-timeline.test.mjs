import test from 'node:test'
import assert from 'node:assert/strict'
import {randomUUID,createHash} from 'node:crypto'
import {nativeSystemPolicy} from './native-system-policy.mjs'
import {nativeAdditionalContext,nativeToolResultWithContext} from './native-context.mjs'
import {validateGeneralProviderToolTimeline,projectReceiptRows,makeReceiptRow,decodeReceiptRow} from './receipt.mjs'
import {reconcileReceipts} from '../../agent-factory/copilot-engine/src/reconcile-receipts.mjs'
const route={provider:'opencode-go',model:'synthetic',wireApi:'openai-completions',revision:'a'.repeat(64)}
const attempt=randomUUID(),call='call-synthetic',approval=randomUUID(),sdk=randomUUID(),generation='b'.repeat(64)
const envelope={logicalHeader:{id:'session-'+randomUUID()},headerSha256:'c'.repeat(64),hostReceiptSchema:2,engineBinding:{engineId:'copilot-sdk',engineContractVersion:4,recoveryId:randomUUID(),routeRef:route}}
const name='lookup_material',args='{"material":"synthetic"}',value='synthetic material: steel',reply='The material is steel.'
function timeline(decision='allowed-once'){
 const events=[],rows=[],order=[]
 const event=(type,data,extra={})=>{const seq=events.length;events.push({type,seq,time:1,data,...extra});order.push({kind:'native',attemptId:attempt,seq});return seq}
 const receipt=(kind,fields={},terminalEventId)=>{const seq=rows.length+1;rows.push({attemptId:attempt,headerSha256:envelope.headerSha256,generation,entry:{seq,kind,...fields},...terminalEventId?{terminalEventId}:{}});order.push({kind:'receipt',attemptId:attempt,seq})}
 const assistant=(step,content,stream)=>event('assistant/message',{turn:1,step,message:{id:randomUUID(),role:'assistant',source:{kind:'model',provider:route.provider,model:route.model},content},stream})
 const pos=step=>({turn:1,step})
 receipt('dispatch-intent');event('turn/start',{turn:1})
 event('user/message',{id:'host-input-'+attempt,role:'user',source:{kind:'user',rpcId:randomUUID()},content:[{type:'text',text:'查材料'}]})
 event('step/start',pos(1))
 assistant(1,[{type:'tool-call',id:call,name,arguments:args}],[{type:'tool-call-chunks',id:call,name,args:[args]}])
 const callSeq=event('tool/call',{...pos(1),callId:call,name,arguments:args});receipt('tool-intent',{callId:call})
 event('approval/asked',{id:approval,toolName:name,callId:call})
 event('approval/decided',{id:approval,outcome:decision})
 if(decision==='allowed-once'){
  receipt('tool-full-receipt',{callId:call,content:value,detailedContent:value})
  event('tool/result',{...pos(1),message:{role:'tool',source:{kind:'tool',callId:call},toolCallId:call,isError:false,content:[{type:'text',text:value}]}},{sourceEventSeqs:[callSeq]})
  event('step/end',pos(1));event('step/start',pos(2));receipt('tool-authorized',{callId:call});receipt('tool-result-observed',{callId:call,sdkEventId:sdk})
  assistant(2,[{type:'text',text:reply}],[{type:'text-chunks',texts:[reply]}])
  event('step/end',pos(2));event('turn/end',{turn:1,reason:{kind:'completed'}});receipt('terminal-committed',{finalContent:reply},'sdk-'+randomUUID())
 }
 return {events,rows,order}
}
const qualifier=Object.freeze({schema:2,qualification:'C-provider-general-tools',reconcileReceipts})
const validate=({events,rows,order})=>validateGeneralProviderToolTimeline(envelope,events,rows,order)
test('V4 generic tool identity and physical approval/result prefix; old grammar does not authorize',()=>{
 const t=timeline();assert.doesNotThrow(()=>validate(t))
 assert.equal(projectReceiptRows(qualifier,envelope,t.rows,generation)[0].decision.status,'complete')
 const denied=timeline('rejected');assert.doesNotThrow(()=>validate(denied));assert.equal(projectReceiptRows(qualifier,envelope,denied.rows,generation)[0].decision.status,'unresolved-no-replay')
 for(const mutate of [
  x=>x.events.find(e=>e.type==='approval/decided').data.outcome='rejected',
  x=>x.events.find(e=>e.type==='tool/call').data.name='other_tool',
  x=>x.events.find(e=>e.type==='tool/result').sourceEventSeqs=[2],
  x=>x.rows.find(e=>e.entry.kind==='tool-result-observed').entry.sdkEventId='forged',
  x=>x.rows.find(e=>e.entry.kind==='tool-result-observed').entry.kind='tool-result-dispatched',
  x=>x.events.find(e=>e.type==='assistant/message').data.message.source.model='different',
 ]){const bad=structuredClone(t);mutate(bad);assert.throws(()=>validate(bad),{code:'PAIR_SESSION_V4_TOOL_TIMELINE_INVALID'})}
 assert.throws(()=>projectReceiptRows(qualifier,{...envelope,engineBinding:{...envelope.engineBinding,engineContractVersion:3}},t.rows,generation),{code:'PAIR_SESSION_V3_TEXT_ONLY'})
})

test('V7 system/context plus raw tool result, exact observed hook and transformed digest; no silent widening',()=>{
 const t=timeline(),e={...envelope,engineBinding:{...envelope.engineBinding,engineContractVersion:7}},policy=nativeSystemPolicy([{name:'harness:identity',order:-1000,text:'PAIR identity'}])
 const system={type:'system/message',data:{message:{role:'system',source:{kind:'system-prompt',sections:[{name:'harness:identity',order:-1000,state:'active',contentIndex:0}]},content:[{type:'text',text:'PAIR identity'}]}}}
 const ctx={type:'user/message',surfaceOp:'append',data:{id:randomUUID(),role:'user',source:{kind:'runtime-context',form:'snapshot',sections:[{name:'qualification',text:'new context'}]},content:[{type:'text',text:'<system-reminder>\nThe following information describes your current session:\n\nnew context\n</system-reminder>'}]}}
 const sequence=t.order.map(o=>o.kind==='native'?{event:t.events[o.seq]}:{receipt:t.rows.find(r=>r.entry.seq===o.seq)})
 const first=sequence.findIndex(x=>x.event?.type==='user/message'),human=sequence.splice(first,1)[0];sequence.splice(first+1,0,{event:system},human)
 const authorized=sequence.findIndex(x=>x.receipt?.entry.kind==='tool-authorized');sequence.splice(authorized,0,{event:ctx})
 const observed=t.rows.find(r=>r.entry.kind==='tool-result-observed'),digest=createHash('sha256').update(nativeToolResultWithContext(value,name,nativeAdditionalContext([ctx.data],true))).digest('hex');Object.assign(observed.entry,{hookEventId:randomUUID(),transformedResultSha256:digest})
 Object.assign(t.rows.at(-1).entry,{transformedSha256:'d'.repeat(64),systemPolicySha256:policy.sha256})
 const events=[],order=[];for(const x of sequence){if(x.event){x.event.seq=events.length;events.push(x.event);order.push({kind:'native',attemptId:attempt,seq:x.event.seq})}else order.push({kind:'receipt',attemptId:attempt,seq:x.receipt.entry.seq})}
 events.find(x=>x.type==='tool/result').sourceEventSeqs=[events.find(x=>x.type==='tool/call').seq]
 const q=Object.freeze({schema:2,qualification:'C-provider-native-system-tools',reconcileReceipts})
 validateGeneralProviderToolTimeline(e,events,t.rows,order);assert.equal(projectReceiptRows(q,e,t.rows,generation)[0].decision.status,'complete')
 const raw=makeReceiptRow(9,attempt,observed.entry.seq,{kind:'tool-result-observed',callId:call,sdkEventId:sdk,hookEventId:observed.entry.hookEventId,transformedResultSha256:digest},undefined,envelope.headerSha256,generation,7)
 assert.deepEqual(decodeReceiptRow(raw,9,7),raw);assert.throws(()=>decodeReceiptRow(raw,9,true))
 assert.throws(()=>validateGeneralProviderToolTimeline(envelope,events,t.rows,order))
 observed.entry.transformedResultSha256='e'.repeat(64);assert.throws(()=>validateGeneralProviderToolTimeline(e,events,t.rows,order),{code:'PAIR_SESSION_V7_SYSTEM_TOOL_TIMELINE_INVALID'})
 observed.entry.transformedResultSha256=digest;delete observed.entry.hookEventId;assert.throws(()=>validateGeneralProviderToolTimeline(e,events,t.rows,order),{code:'PAIR_SESSION_V7_SYSTEM_TOOL_TIMELINE_INVALID'})
})

test('V8 native expected failure receipt is typed, exact and cannot masquerade as V7 success or denied approval',()=>{
 const t=timeline(),e={...envelope,engineBinding:{...envelope.engineBinding,engineContractVersion:8}},policy=nativeSystemPolicy([{name:'harness:identity',order:-1000,text:'PAIR identity'}])
 const system={type:'system/message',data:{message:{role:'system',source:{kind:'system-prompt',sections:[{name:'harness:identity',order:-1000,state:'active',contentIndex:0}]},content:[{type:'text',text:'PAIR identity'}]}}}
 const sequence=t.order.map(o=>o.kind==='native'?{event:t.events[o.seq]}:{receipt:t.rows.find(r=>r.entry.seq===o.seq)})
 const first=sequence.findIndex(x=>x.event?.type==='user/message'),human=sequence.splice(first,1)[0];sequence.splice(first+1,0,{event:system},human)
 const full=t.rows.find(r=>r.entry.kind==='tool-full-receipt'),observed=t.rows.find(r=>r.entry.kind==='tool-result-observed')
 full.entry={seq:full.entry.seq,kind:'tool-error-receipt',callId:call,content:value,errorCode:'FS_NOT_FOUND'}
 observed.entry={seq:observed.entry.seq,kind:'tool-error-observed',callId:call,sdkEventId:sdk,errorCode:'FS_NOT_FOUND',transformedResultSha256:createHash('sha256').update(value).digest('hex')}
 Object.assign(t.rows.at(-1).entry,{transformedSha256:'d'.repeat(64),systemPolicySha256:policy.sha256})
 const event=t.events.find(x=>x.type==='tool/result');event.data.message.isError=true;event.data.error={name:'FsError',code:'FS_NOT_FOUND'}
 const events=[],order=[];for(const x of sequence){if(x.event){x.event.seq=events.length;events.push(x.event);order.push({kind:'native',attemptId:attempt,seq:x.event.seq})}else order.push({kind:'receipt',attemptId:attempt,seq:x.receipt.entry.seq})}
 event.sourceEventSeqs=[events.find(x=>x.type==='tool/call').seq]
 const q=Object.freeze({schema:2,qualification:'C-provider-native-system-tool-errors',reconcileReceipts})
 const validate=(v,rs,o)=>validateGeneralProviderToolTimeline(e,v,rs,o)
 validate(events,t.rows,order);assert.equal(projectReceiptRows(q,e,t.rows,generation)[0].decision.status,'complete')
 const raw=makeReceiptRow(9,attempt,observed.entry.seq,{kind:'tool-error-observed',callId:call,sdkEventId:sdk,errorCode:'FS_NOT_FOUND',transformedResultSha256:observed.entry.transformedResultSha256},undefined,envelope.headerSha256,generation,8)
 assert.deepEqual(decodeReceiptRow(raw,9,8),raw);assert.throws(()=>decodeReceiptRow(raw,9,7))
 assert.throws(()=>validateGeneralProviderToolTimeline({...e,engineBinding:{...e.engineBinding,engineContractVersion:7}},events,t.rows,order))
 for(const change of [
  (v,rs)=>{v.find(x=>x.type==='approval/decided').data.outcome='rejected'},
  (v,rs)=>{v.find(x=>x.type==='tool/result').data.error.code='FS_SANDBOX_DENIED'},
  (v,rs)=>{v.find(x=>x.type==='tool/result').data.message.isError=false},
  (v,rs)=>{rs.find(x=>x.entry.kind==='tool-error-observed').entry.transformedResultSha256='f'.repeat(64)},
  (v,rs)=>{rs.find(x=>x.entry.kind==='tool-error-observed').entry.kind='tool-result-observed'},
 ]){const v=structuredClone(events),rs=structuredClone(t.rows);change(v,rs);assert.throws(()=>validate(v,rs,order))}
 const context={type:'user/message',seq:events.find(x=>x.type==='assistant/message'&&x.data.step===2).seq,time:1,surfaceOp:'append',data:{id:randomUUID(),role:'user',source:{kind:'runtime-context',form:'snapshot',sections:[{name:'qualification',text:'new context'}]},content:[{type:'text',text:'<system-reminder>\nThe following information describes your current session:\n\nnew context\n</system-reminder>'}]}}
 const beforeAuth=order.findIndex(x=>x.kind==='receipt'&&x.seq===t.rows.find(r=>r.entry.kind==='tool-authorized').entry.seq),partial=order.slice(0,beforeAuth)
 const detached=structuredClone(events);detached.splice(context.seq,0,context);partial.push({kind:'native',attemptId:attempt,seq:context.seq})
 const receipts=t.rows.slice(0,t.rows.findIndex(r=>r.entry.kind==='tool-authorized'));assert.doesNotThrow(()=>validate(detached,receipts,partial))
 assert.throws(()=>validate(detached,t.rows,[...partial,...order.slice(beforeAuth)]))
})
