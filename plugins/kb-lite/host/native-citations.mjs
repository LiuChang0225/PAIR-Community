// Transient source attachment collector. Native event metadata, not model prose,
// selects exact immutable source receipts. No transcript or original text is stored.
import {randomUUID} from 'node:crypto'
import {Fault} from './bridge.mjs'
const EVIDENCE='pair_kb_lite_evidence',ATTACH='pair_kb_lite_attach_evidence',TAG='pair-kb-lite-native-citation-v1'
const id=x=>typeof x==='string'&&/^[a-zA-Z0-9][a-zA-Z0-9_.:-]{0,127}$/.test(x)
const integer=x=>Number.isSafeInteger(x)&&x>=0
const sha=x=>typeof x==='string'&&/^[a-f0-9]{64}$/.test(x)
const fail=()=>{throw new Fault('CITATION_NOT_VERIFIED')}
const turn=x=>integer(x)?'turn-'+x:null
const sameAuthority=(a,b)=>!!a&&!!b&&!a.signal?.aborted&&!b.signal?.aborted&&a.surface!=='library-manager'&&['principal','project','task','session','grantGeneration','turnId','signal'].every(k=>a[k]===b[k])
const sameStamp=(a,b)=>sameAuthority(a.authority,b.authority)&&a.agent===b.agent&&a.vaultId===b.vaultId&&a.snapshotId===b.snapshotId&&a.selectionEpoch===b.selectionEpoch
const kindOf=name=>name===EVIDENCE?'evidence':name===ATTACH?'attachment':null
const fieldOf=name=>name===EVIDENCE?'citationCandidateId':'attachmentReceiptId'
const cleanEvidence=x=>{
 if(!x||![x.docId,x.versionId,x.anchorId].every(id)||!sha(x.sourceSha256)||typeof x.displayName!=='string'||x.displayName.length>256)return null
 const out=Object.fromEntries(['docId','versionId','anchorId','sourceSha256','displayName','locatorType','locatorQuality'].flatMap(k=>typeof x[k]==='string'&&x[k].length<=256?[[k,x[k]]]:[]))
 if(integer(x.locator))out.locator=x.locator
 else if(x.locator&&typeof x.locator==='object'&&!Array.isArray(x.locator))out.locator=Object.fromEntries(['display','lineStart','lineEnd','page','slide','paragraph','table','row','column','sheet','cell'].flatMap(k=>typeof x.locator[k]==='string'&&x.locator[k].length<=256||integer(x.locator[k])?[[k,x.locator[k]]]:[]))
 return Object.freeze(out)
}
export function citationMeta(name,value){
 const kind=kindOf(name),receiptId=kind&&value?.[fieldOf(name)]
 return kind&&id(receiptId)?{kind:TAG,phase:kind,receiptId}:null
}
const metadataMatches=(x,name,receiptId)=>x?.kind===TAG&&x.phase===kindOf(name)&&x.receiptId===receiptId

export function createNativeCitationCollector(ctx,{resolveAgentScope,publish}){
 if(typeof resolveAgentScope!=='function'||typeof publish!=='function'||!ctx?.agents||typeof ctx.on!=='function')fail()
 const states=new Map(),proofs=new WeakMap(),offs=[],tasks=new Set()
 let closed=false
 function active(agent){try{const a=resolveAgentScope(agent);return !closed&&agent?.session&&ctx.agents.get(agent.id)===agent&&agent.session.id===a?.session&&a?.signal instanceof AbortSignal&&!a.signal.aborted&&a.turnId&&a.surface!=='library-manager'?a:null}catch{return null}}
 function drop(session){
  const s=states.get(session);if(!s)return
  states.delete(session);clearTimeout(s.timer);s.authority.signal.removeEventListener('abort',s.abort);s.abortController.abort()
  s.calls.clear();s.candidates.clear();s.attachments.clear()
 }
 function current(s){return !!s&&Date.now()<s.expiresAt&&states.get(s.agent.session)===s&&!s.abortController.signal.aborted&&sameAuthority(s.authority,active(s.agent))}
 function stateFor(stamp,execution,name){
  const s=states.get(stamp.agent?.session),call=s?.calls.get(execution?.callId)
  if(!current(s)||s.ended||!sameAuthority(stamp.authority,s.authority)||!id(stamp.vaultId)||!id(stamp.snapshotId)||!integer(stamp.selectionEpoch)||
      execution?.agent!==s.agent||execution.rootCallId!==execution.callId||execution.parent!==undefined||typeof execution.token!=='symbol'||!execution.definition||execution.signal?.aborted||
      !call||call.name!==name||call.bound)return null
  return {s,call}
 }
 function pending(stamp,execution,name,value){
  const found=stateFor(stamp,execution,name);if(!found)return null
  const {s,call}=found,bucket=name===EVIDENCE?s.candidates:s.attachments
  if(bucket.size>=(name===EVIDENCE?64:12))return null
  const receiptId=randomUUID(),row={...stamp,name,callId:execution.callId,callSeq:call.seq,token:execution.token,definition:execution.definition,value,receiptId,accepted:false,admitted:false}
  bucket.set(receiptId,row);call.bound=row
  return receiptId
 }
 function candidate(input){
  const value=cleanEvidence(input.result)
  if(!value||value.anchorId==='file'||value.locatorQuality!=='exact')return null
  const {result,execution,...stamp}=input
  return pending(stamp,execution,EVIDENCE,value)
 }
 function choose(input){
  const {candidateIds,execution,...stamp}=input
  const found=stateFor(stamp,execution,ATTACH)
  if(!found||!Array.isArray(candidateIds)||candidateIds.length<1||candidateIds.length>12||new Set(candidateIds).size!==candidateIds.length||!candidateIds.every(id))fail()
  const selected=candidateIds.map(k=>found.s.candidates.get(k))
  if(selected.some(x=>!x?.admitted||!sameStamp(x,stamp)))fail()
  const attachmentId=pending(stamp,execution,ATTACH,selected.map(x=>x.value))
  if(!attachmentId)fail()
  return attachmentId
 }
 function accepted(exec,result){
  const s=states.get(exec?.agent?.session),row=s?.calls.get(exec?.callId)?.bound
  if(!current(s)||s.ended||!row||exec.agent!==s.agent||exec.parent!==undefined||exec.callId!==exec.rootCallId||exec.token!==row.token||exec.definition!==row.definition||exec.name!==row.name||
      exec.signal?.aborted||result?.isError!==false||result?.value?.[fieldOf(row.name)]!==row.receiptId||!metadataMatches(result.meta,row.name,row.receiptId))return
  // A policy replacement must not alter the validated immutable evidence identity.
  if(row.name===EVIDENCE){const x=cleanEvidence(result.value);if(!x||JSON.stringify(x)!==JSON.stringify(row.value))return}
  row.accepted=true
 }
 offs.push(ctx.on('tools/result',accepted))
 offs.push(ctx.on('session/event',(session,e)=>{
  if(closed||!session||!integer(e?.seq))return
  if(e.type==='turn/start'){
   drop(session)
   const agent=ctx.agents.get(session.id),authority=active(agent)
   if(agent?.session!==session||!authority||authority.turnId!==turn(e.data?.turn))return
   const s={agent,authority,turn:e.data.turn,expiresAt:Date.now()+30*60*1000,calls:new Map(),candidates:new Map(),attachments:new Map(),latest:null,final:null,ended:false,abortController:new AbortController()}
   s.abort=()=>drop(session);s.timer=setTimeout(s.abort,Math.max(1,s.expiresAt-Date.now()));s.timer.unref();states.set(session,s);authority.signal.addEventListener('abort',s.abort,{once:true});return
  }
  const s=states.get(session)
  if(!current(s)){drop(session);return}
  if(s.ended||e.data?.turn!==s.turn)return
  if(e.type==='tool/call'&&kindOf(e.data.name)&&id(e.data.callId)&&s.calls.size<128&&!s.calls.has(e.data.callId)){
   s.calls.set(e.data.callId,{seq:e.seq,name:e.data.name,bound:null});return
  }
  if(e.type==='tool/result'){
   const row=s.calls.get(e.data.message?.toolCallId)?.bound
   if(!row?.accepted||row.admitted||e.data.message?.isError===true||e.data.error||e.surfaceOp!=='append'||e.sourceEventSeqs?.length!==1||e.sourceEventSeqs[0]!==row.callSeq||e.seq<=row.callSeq||!metadataMatches(e.data.meta,row.name,row.receiptId))return
   row.admitted=true;row.resultSeq=e.seq
   if(row.name===ATTACH){s.latest=row;s.final=null}
   return
  }
  if(e.type==='assistant/message'){
   // Only the actual final assistant answer after the accepted attachment.
   // An intermediate tool call, interrupted message or reasoning-only block
   // is not a final answer. Inspect content *types*, not prose.
   const m=e.data.message
   s.final=s.latest&&e.seq>s.latest.resultSeq&&e.surfaceOp==='append'&&e.data.interrupted!==true&&m?.role==='assistant'&&id(m.id)&&Array.isArray(m.content)&&m.content.some(b=>b?.type==='text')&&!m.content.some(b=>b?.type==='tool-call')?{answerMessageId:m.id,answerSeq:e.seq}:null
   return
  }
  if(e.type==='turn/end'){
   s.ended=true
   if(e.data.reason?.kind!=='completed'||!s.latest||!s.final){drop(session);return}
   const row=s.latest,proof=Object.freeze(Object.create(null)),claim={s,row,answer:s.final,endSeq:e.seq}
   proofs.set(proof,claim)
   const task=Promise.resolve().then(()=>{if(current(s))return publish(s.agent,proof,s.abortController.signal)}).catch(()=>{}).finally(()=>{proofs.delete(proof);tasks.delete(task);if(states.get(session)===s)drop(session)})
   tasks.add(task)
  }
 }))
 offs.push(ctx.on('session/disposed',session=>drop(session)))
 offs.push(ctx.on('agent/disposed',({agent})=>{if(states.get(agent?.session)?.agent===agent)drop(agent.session)}))
 function verify({authority,agent,proof,signal}){
  const claim=proofs.get(proof)
  if(!claim||signal?.aborted||!current(claim.s)||claim.s.agent!==agent||!sameAuthority(claim.s.authority,authority)||claim.s.ended!==true||claim.s.latest!==claim.row||claim.s.final!==claim.answer)return null
  const {row,answer}=claim
  return {...answer,turnId:authority.turnId,callId:row.callId,vaultId:row.vaultId,snapshotId:row.snapshotId,selectionEpoch:row.selectionEpoch,refs:row.value.map(x=>({...x}))}
 }
 return Object.freeze({updateIdle:()=>states.size===0&&tasks.size===0,candidate,choose,verify,async close(){if(closed)return;closed=true;for(const s of [...states.keys()])drop(s);for(const off of offs.reverse())off?.();await Promise.allSettled([...tasks])}})
}
