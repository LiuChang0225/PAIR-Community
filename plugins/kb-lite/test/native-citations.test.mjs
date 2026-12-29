import test from 'node:test'
import assert from 'node:assert/strict'
import {createNativeCitationCollector,citationMeta} from '../host/native-citations.mjs'

function fixture(t){
 const listeners=new Map(),ctx={on(name,fn){if(!listeners.has(name))listeners.set(name,new Set());listeners.get(name).add(fn);return()=>listeners.get(name).delete(fn)}}
 const emit=(name,...args)=>{for(const fn of listeners.get(name)??[])fn(...args)}
 const session={id:'s'},agent={id:'s',session},life=new AbortController()
 let scope={principal:'p',project:'pr',task:'s',session:'s',grantGeneration:'g',turnId:'turn-1',signal:life.signal}
 ctx.agents={get:id=>id==='s'?agent:null}
 const recorded=[],collector=createNativeCitationCollector(ctx,{resolveAgentScope:a=>a===agent?scope:null,publish:async(a,proof,signal)=>{recorded.push(collector.verify({agent:a,authority:scope,proof,signal}));return {accepted:true}}})
 t.after(()=>collector.close())
 const stamp=()=>({authority:scope,agent,vaultId:'v',snapshotId:'snap',selectionEpoch:1})
 const ev=(type,seq,data,more={})=>emit('session/event',session,{type,seq,data,...more})
 const toolCall=(seq,callId,name)=>ev('tool/call',seq,{turn:1,step:0,callId,name})
 const execs=new Map(),execution=id=>{if(!execs.has(id))execs.set(id,{agent,callId:id,rootCallId:id,token:Symbol(id),definition:{},signal:life.signal});return execs.get(id)}
 const toolResult=(seq,callSeq,callId,name,value,isError=false)=>{const e=execution(callId);e.name=name;emit('tools/result',Object.freeze(e),Object.freeze({isError,value,meta:citationMeta(name,value)}));ev('tool/result',seq,{turn:1,step:0,message:{toolCallId:callId,isError},meta:citationMeta(name,value)}, {surfaceOp:'append',sourceEventSeqs:[callSeq]})}
 const evidence={docId:'d',versionId:'ver',anchorId:'page-1',sourceSha256:'a'.repeat(64),locatorType:'pdf-page',locatorQuality:'exact',locator:{page:1},displayName:'synthetic'}
 const candidate=()=>collector.candidate({...stamp(),result:evidence,execution:execution('read-1')})
 const choose=ids=>collector.choose({...stamp(),candidateIds:ids,execution:execution('attach-1')})
 const start=()=>ev('turn/start',1,{turn:1})
 const settle=()=>new Promise(r=>setImmediate(r))
 const final=()=>ev('assistant/message',6,{turn:1,step:2,message:{id:'final-1',role:'assistant',content:[{type:'text',text:'synthetic answer'}]}},{surfaceOp:'append'})
 return {scope,life,collector,recorded,start,toolCall,toolResult,candidate,choose,ev,settle,final,stamp,execution,evidence,setScope:x=>{scope=x}}
}
test('native source candidate requires actual successful result and attachment requires subsequent completed answer',async t=>{
 const f=fixture(t);f.start();f.toolCall(2,'read-1','pair_kb_lite_evidence')
 const candidate=f.candidate();assert.ok(candidate)
 f.toolCall(4,'attach-1','pair_kb_lite_attach_evidence')
 assert.throws(()=>f.choose([candidate]),{code:'CITATION_NOT_VERIFIED'})
 f.toolResult(3,2,'read-1','pair_kb_lite_evidence',{...f.evidence,citationCandidateId:candidate})
 const attachment=f.choose([candidate]);assert.ok(attachment)
 f.toolResult(5,4,'attach-1','pair_kb_lite_attach_evidence',{attachmentReceiptId:attachment})
 assert.equal(f.recorded.length,0)
 f.final();assert.equal(f.recorded.length,0)
 f.ev('turn/end',7,{turn:1,reason:{kind:'completed'}});await f.settle()
 assert.equal(f.recorded.length,1)
 assert.equal(f.recorded[0].answerMessageId,'final-1');assert.equal(f.recorded[0].answerSeq,6)
 assert.equal(f.recorded[0].snapshotId,'snap');assert.deepEqual(f.recorded[0].refs,[f.evidence])
})
test('mere retrieval, failed result and cancelled answer remain uncited',async t=>{
 const f=fixture(t);f.start();f.toolCall(2,'read-1','pair_kb_lite_evidence');const candidate=f.candidate()
 f.toolResult(3,2,'read-1','pair_kb_lite_evidence',{citationCandidateId:candidate},true)
 f.toolCall(4,'attach-1','pair_kb_lite_attach_evidence');assert.throws(()=>f.choose([candidate]),{code:'CITATION_NOT_VERIFIED'})
 f.final();f.ev('turn/end',7,{turn:1,reason:{kind:'aborted'}});await f.settle();assert.equal(f.recorded.length,0)
})
test('no root native call or revoked scope never admits a receipt',async t=>{
 const f=fixture(t);f.start()
 assert.equal(f.candidate(),null)
 f.toolCall(2,'read-1','pair_kb_lite_evidence')
 assert.equal(f.collector.candidate({...f.stamp(),result:f.evidence,execution:{...f.execution('read-1'),rootCallId:'other-call'}}),null)
 const id=f.candidate();f.toolResult(3,2,'read-1','pair_kb_lite_evidence',{...f.evidence,citationCandidateId:id});f.toolCall(4,'attach-1','pair_kb_lite_attach_evidence')
 const aid=f.choose([id]);f.toolResult(5,4,'attach-1','pair_kb_lite_attach_evidence',{attachmentReceiptId:aid});f.life.abort()
 f.final();f.ev('turn/end',7,{turn:1,reason:{kind:'completed'}});await f.settle();assert.equal(f.recorded.length,0)
})
test('policy-altered accepted evidence and missing later final answer do not attach',async t=>{
 const f=fixture(t);f.start();f.toolCall(2,'read-1','pair_kb_lite_evidence');const id=f.candidate()
 f.toolResult(3,2,'read-1','pair_kb_lite_evidence',{...f.evidence,sourceSha256:'b'.repeat(64),citationCandidateId:id})
 f.toolCall(4,'attach-1','pair_kb_lite_attach_evidence')
 assert.throws(()=>f.choose([id]),{code:'CITATION_NOT_VERIFIED'})
 f.ev('turn/end',7,{turn:1,reason:{kind:'completed'}});await f.settle();assert.equal(f.recorded.length,0)
})
test('attachment cannot reuse receipt for a new snapshot or substitute for missing final answer',async t=>{
 const f=fixture(t);f.start();f.toolCall(2,'read-1','pair_kb_lite_evidence');const id=f.candidate()
 f.toolResult(3,2,'read-1','pair_kb_lite_evidence',{...f.evidence,citationCandidateId:id})
 f.toolCall(4,'attach-1','pair_kb_lite_attach_evidence')
 assert.throws(()=>f.collector.choose({...f.stamp(),snapshotId:'new',candidateIds:[id],execution:f.execution('attach-1')}),{code:'CITATION_NOT_VERIFIED'})
 const aid=f.choose([id]);f.toolResult(5,4,'attach-1','pair_kb_lite_attach_evidence',{attachmentReceiptId:aid})
 f.ev('turn/end',7,{turn:1,reason:{kind:'completed'}});await f.settle();assert.equal(f.recorded.length,0)
})
