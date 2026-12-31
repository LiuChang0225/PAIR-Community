// Explicitly selected native visible messages/ranges. History is read only on
// an owner-authorized UI action; no ambient enumeration or transcript cache.
import {randomUUID,createHash} from 'node:crypto'
import {Fault} from './bridge.mjs'
const id=x=>typeof x==='string'&&/^[A-Za-z0-9][A-Za-z0-9_.:-]{0,127}$/.test(x)
const integer=n=>Number.isSafeInteger(n)&&n>=0
const sha=x=>createHash('sha256').update(x,'utf8').digest('hex')
const fail=(code='DISTILL_SELECTION_REQUIRED')=>{throw new Fault(code)}
const size=x=>Buffer.byteLength(x,'utf8')
const limit=256*1024
// Bounded asynchronous event ranges; review pages are a UI privacy/resource
// boundary, NOT a truncation of the user's durable session or selected source.
const historyWindow=512,historyOfferRows=512,historySelections=64
const same=(a,b)=>!!a&&!!b&&a.surface!=='library-manager'&&b.surface!=='library-manager'&&a.signal instanceof AbortSignal&&!a.signal.aborted&&['principal','project','task','session','grantGeneration','signal'].every(k=>a[k]===b[k])
const sameStamp=(a,b)=>same(a.authority,b.authority)&&a.vaultId===b.vaultId&&a.snapshotId===b.snapshotId&&a.selectionEpoch===b.selectionEpoch
const suspectedCredential=text=>/\b(?:authorization\s*:\s*(?:bearer|basic)|(?:api[_ -]?key|access[_ -]?token|secret[_ -]?key|password|passwd|client[_ -]?secret|private[_ -]?key)\s*[:=]|begin [a-z ]*private key)/i.test(text)
const surrogateSplit=(s,n)=>n>0&&n<s.length&&s.charCodeAt(n-1)>=0xd800&&s.charCodeAt(n-1)<=0xdbff&&s.charCodeAt(n)>=0xdc00&&s.charCodeAt(n)<=0xdfff
export function createNativeMessageSelection(ctx,{resolveUiScope,resolveAgentScope,scan}){
 if(typeof scan!=='function'||typeof resolveUiScope!=='function'||typeof resolveAgentScope!=='function'||!ctx?.sessions||typeof ctx.on!=='function')fail()
 let closed=false
 const offers=new Map(),choices=new Map(),finals=new Map(),offs=[]
 function usable(input){
  if(closed||input.signal?.aborted||!id(input.vaultId)||!id(input.snapshotId)||!integer(input.selectionEpoch))fail()
  const native=input.kind==='ui'?resolveUiScope(input.actor):input.kind==='agent'?resolveAgentScope(input.actor):null
  const current=ctx.sessions.get(input.authority?.session)
  if(!same(input.authority,native)||!current||current.header?.origin==='subagent'||typeof current.readEvents!=='function'||typeof current.isOwnSeq!=='function')fail()
  if(input.kind==='agent'&&(ctx.agents.get(native.session)!==input.actor||input.actor.session!==current))fail()
  return current
 }
 function clear(rec,map){
  if(map.get(rec.id)!==rec)return
  map.delete(rec.id);rec.authority.signal.removeEventListener('abort',rec.abort)
  if(rec.timer)clearTimeout(rec.timer)
 }
 function register(map,rec,ttl){
  rec.abort=()=>clear(rec,map);map.set(rec.id,rec);rec.authority.signal.addEventListener('abort',rec.abort,{once:true})
  if(ttl){rec.expiresAt=Date.now()+ttl;rec.timer=setTimeout(rec.abort,ttl);rec.timer.unref()}
 }
 const stamp=input=>({authority:input.authority,vaultId:input.vaultId,snapshotId:input.snapshotId,selectionEpoch:input.selectionEpoch})
 // Track only metadata of actual live completed assistant messages. Do not
 // inspect old transcript or infer a completed turn from rendered text.
 offs.push(ctx.on('session/event',(session,event)=>{
  if(closed||!session||!integer(event?.seq))return
  const agent=ctx.agents?.get(session.id),authority=agent&&resolveAgentScope(agent)
  if(!authority||authority.signal?.aborted||authority.surface==='library-manager'||agent.session!==session)return
  let state=finals.get(session)
  if(!state||!same(state.authority,authority)){
   if(state)state.authority.signal.removeEventListener('abort',state.abort)
   state={authority,turn:null,pending:null,completed:new Map()}
   state.abort=()=>{if(finals.get(session)===state)finals.delete(session)}
   finals.set(session,state);authority.signal.addEventListener('abort',state.abort,{once:true})
  }
  if(event.type==='turn/start'){state.turn=event.data?.turn;state.pending=null}
  else if(event.type==='assistant/message'&&event.data?.turn===state.turn){
   const m=event.data.message
   state.pending=event.surfaceOp==='append'&&event.data.interrupted!==true&&m?.role==='assistant'&&id(m.id)&&Array.isArray(m.content)&&m.content.some(b=>b?.type==='text')&&!m.content.some(b=>b?.type==='tool-call')?{messageId:m.id,seq:event.seq}:null
  }else if(event.type==='turn/end'&&event.data?.turn===state.turn){
   if(event.data.reason?.kind==='completed'&&state.pending){if(state.completed.size>=32)state.completed.delete(state.completed.keys().next().value);state.completed.set(state.pending.seq,state.pending.messageId)}
   state.turn=null;state.pending=null
  }
 }))
 offs.push(ctx.on('session/disposed',session=>{const state=finals.get(session);if(state){state.authority.signal.removeEventListener('abort',state.abort);finals.delete(session)}}))
 function safeText(text){try{return !suspectedCredential(text)&&!scan(text)}catch{return false}}
 function visibleBlocks(m){
  const blocks=m.content.flatMap((b,blockIndex)=>b?.type==='text'&&typeof b.text==='string'&&b.text.length?[{blockIndex,text:b.text}]:[])
  if(!blocks.length||blocks.length>64||blocks.reduce((n,b)=>n+size(b.text),0)>limit)fail('DISTILL_MESSAGE_UNAVAILABLE')
  if(!safeText(blocks.map(b=>b.text).join(''))||blocks.some(b=>!safeText(b.text)))fail('DISTILL_MESSAGE_UNAVAILABLE')
  return blocks
 }
 // Official Session.readEvents() is an immutable half-open range. Do not call
 // deprecated eventAt/snapshotEvents/ownEvents, deriveMessages, or read outside
 // the user-confirmed own prefix. Reconstruct completion metadata only.
 async function boundedHistory(input,session,from,to){
  if(!integer(from)||!integer(to)||to<from||to-from>historyWindow||from<session.inheritedEventCount||to>session.seq)fail('DISTILL_HISTORY_UNAVAILABLE')
  if(from===to)return []
  const events=await session.readEvents(from,to)
  if(usable(input)!==session||!Array.isArray(events)||events.length!==to-from||events.some((e,i)=>e?.seq!==from+i||!session.isOwnSeq(e.seq)))fail('DISTILL_HISTORY_UNAVAILABLE')
  return events
 }
 function historyRows(events,onlySeq){
  const rows=[]
  let turn=null,omittedIncomplete=0,omittedUnsafe=0
  function add(event,m,role,proof){
   if(onlySeq!==undefined&&event.seq!==onlySeq)return
   if(!id(m?.id)||!Array.isArray(m.content)){omittedUnsafe++;return}
   try{
    const blocks=visibleBlocks(m)
    rows.push({messageId:m.id,seq:event.seq,role,blocks,...(proof?{proof}:{})})
   }catch{omittedUnsafe++}
  }
  for(const event of events){
   const d=event.data
   if(event.type==='user/message'&&event.surfaceOp==='append'&&d?.role==='user'&&d.source?.kind==='user')add(event,d,'user')
   if(event.type==='turn/start'){
    if(turn?.candidate)omittedIncomplete++
    turn=integer(d?.turn)?{turn:d.turn,startSeq:event.seq,step:null,stepClosed:false,candidate:null}:null
    continue
   }
   if(!turn||d?.turn!==turn.turn){
    if(event.type==='assistant/message'&&event.surfaceOp==='append')omittedIncomplete++
    continue
   }
   if(event.type==='step/start'){
    turn.step=integer(d.step)?d.step:null;turn.stepClosed=false;turn.candidate=null
   }else if(event.type==='step/end'){
    if(turn.step!==null&&d.step===turn.step)turn.stepClosed=true
    else{turn.step=null;turn.stepClosed=false;turn.candidate=null}
   }else if(event.type==='assistant/message'){
    const m=d.message
    // Mirrors native chat's finalized own append and turn-tail's closing
    // answer boundary, conservatively requiring its actual step start/end.
    turn.candidate=turn.step!==null&&!turn.stepClosed&&d.step===turn.step&&event.surfaceOp==='append'&&d.interrupted!==true&&m?.role==='assistant'&&m.source?.kind==='model'&&id(m.id)&&Array.isArray(m.content)&&m.content.some(b=>b?.type==='text'&&typeof b.text==='string'&&b.text.trim())&&!m.content.some(b=>b?.type==='tool-call')?{event,m}:null
   }else if(event.type==='tool/call'||event.type==='tool/result'||event.type==='llm/retry'||event.type==='llm/retry-started'||event.type==='assistant/attempt'){
    turn.candidate=null
   }else if(event.type==='turn/end'){
    if(d.reason?.kind==='completed'&&turn.stepClosed&&turn.candidate){
     const {event:final,m}=turn.candidate
     add(final,m,'assistant',{turn:turn.turn,from:turn.startSeq,to:event.seq+1})
    }else if(turn.candidate)omittedIncomplete++
    turn=null
   }
  }
  if(turn?.candidate)omittedIncomplete++
  rows.sort((a,b)=>a.seq-b.seq)
  return {rows,omittedIncomplete,omittedUnsafe}
 }
 function historyLive(input,rec,session){
  if(usable(input)!==session||offers.get(rec.id)!==rec||!sameStamp(rec,input)||Date.now()>=rec.expiresAt)fail('DISTILL_SELECTION_REQUIRED')
 }
 async function historyPage(input,rec,session){
  historyLive(input,rec,session)
  const end=rec.before
  if(!integer(session.inheritedEventCount)||!integer(session.seq)||session.inheritedEventCount>session.seq||session.seq<rec.head||session.inheritedEventCount!==rec.ownStart)fail('DISTILL_HISTORY_UNAVAILABLE')
  const from=Math.max(rec.ownStart,end-historyWindow)
  const events=await boundedHistory(input,session,from,end)
  historyLive(input,rec,session)
  // End the next page before the first fully observed turn start, rather than
  // bisecting an ordinary turn. If the window has no start, a longer/open
  // straddling turn remains explicitly incomplete (no unbounded backscan).
  const firstStart=from>rec.ownStart?events.find(e=>e.type==='turn/start'):null
  const begin=firstStart?.seq??from
  const projected=historyRows(events.filter(e=>e.seq>=begin))
  let remaining=limit,earliest=begin,selectionLimit=false
  const page=[]
  for(const row of [...projected.rows].reverse()){
   // Exact UTF-8 JSON representation including escaped characters; no silent
   // omission of safe earlier rows. They become the next explicit page.
   const publicRow={messageId:row.messageId,seq:row.seq,role:row.role,blocks:row.blocks}
   const n=size(JSON.stringify(publicRow))+1
   if(n>limit){projected.omittedUnsafe++;continue}
   if(n>remaining){earliest=page.at(-1)?.seq??begin;break}
   if(rec.rows.size>=historyOfferRows){selectionLimit=true;break}
   remaining-=n;page.push(publicRow)
   rec.rows.set(row.seq,{messageId:row.messageId,seq:row.seq,role:row.role,...(row.proof?{proof:row.proof}:{}),blockHashes:row.blocks.map(b=>({blockIndex:b.blockIndex,hash:sha(b.text)}))})
  }
  page.reverse()
  rec.before=earliest
  rec.cursor=earliest>rec.ownStart&&rec.rows.size<historyOfferRows?randomUUID():null
  return {offerId:rec.id,messages:page,...(rec.cursor?{nextCursor:rec.cursor}:{}),expiresAt:rec.expiresAt,
   window:{fromSeq:earliest,toSeqExclusive:end,omittedIncomplete:projected.omittedIncomplete,omittedUnsafe:projected.omittedUnsafe,...(selectionLimit||rec.rows.size>=historyOfferRows&&earliest>rec.ownStart?{selectionLimit:true}:{})}}
 }
 async function openHistory(input){
  const session=usable(input)
  if(input.kind!=='ui'||input.confirmed!==true||!integer(session.seq)||!integer(session.inheritedEventCount)||session.inheritedEventCount>session.seq)fail('DISTILL_HISTORY_UNAVAILABLE')
  for(const rec of offers.values())if(same(rec.authority,input.authority))clear(rec,offers)
  if(offers.size>=32)fail()
  const rec={...stamp(input),kind:'history',id:randomUUID(),head:session.seq,ownStart:session.inheritedEventCount,before:session.seq,cursor:null,rows:new Map(),busy:true}
  register(offers,rec,120000)
  try{return await historyPage(input,rec,session)}catch(err){clear(rec,offers);throw err}finally{rec.busy=false}
 }
 async function pageHistory(input){
  const session=usable(input),rec=offers.get(input.offerId)
  if(input.kind!=='ui'||rec?.kind!=='history'||rec.busy||!id(input.cursor)||input.cursor!==rec.cursor)fail()
  historyLive(input,rec,session)
  rec.busy=true;rec.cursor=null
  try{return await historyPage(input,rec,session)}catch(err){clear(rec,offers);throw err}finally{rec.busy=false}
 }
 async function historyExact(input,part){
  const session=usable(input)
  if(!integer(session.inheritedEventCount)||!integer(session.seq)||!session.isOwnSeq(part.seq))fail('DISTILL_MESSAGE_UNAVAILABLE')
  let visible
  if(part.role==='assistant'){
   const proof=part.proof
   if(!proof||!integer(proof.from)||!integer(proof.to)||proof.to-proof.from>historyWindow)fail('DISTILL_MESSAGE_UNAVAILABLE')
   const found=historyRows(await boundedHistory(input,session,proof.from,proof.to),part.seq).rows.find(r=>r.seq===part.seq&&r.messageId===part.messageId&&r.role==='assistant'&&r.proof?.from===proof.from&&r.proof?.to===proof.to&&r.proof?.turn===proof.turn)
   if(!found)fail('DISTILL_MESSAGE_UNAVAILABLE')
   visible=found
  }else{
   const [e]=await boundedHistory(input,session,part.seq,part.seq+1)
   const m=e?.data
   if(e?.type!=='user/message'||e.surfaceOp!=='append'||m?.role!=='user'||m.source?.kind!=='user'||m.id!==part.messageId||!Array.isArray(m.content))fail('DISTILL_MESSAGE_UNAVAILABLE')
   visible={role:'user',blocks:visibleBlocks(m)}
  }
  return visible
 }
 async function historyExcerpt(input,record){
  const chunks=[];let total=0,previousSeq=-1,visible
  // Selected parts are sorted by canonical seq, so a repeated block/range
  // reuses only its request-local verified message, never a transcript cache.
  // Only selected immutable ranges are read again. Do not trust browser text.
  for(const p of record.parts){
   if(previousSeq!==p.seq){visible=await historyExact(input,p);previousSeq=p.seq}
   const x=rangeOf(visible,p)
   total+=size(x.selectedText);if(total>limit)fail('DISTILL_SELECTION_TOO_LARGE')
   chunks.push({part:p,text:x.selectedText})
  }
  if(!safeText(chunks.map(x=>x.text).join(''))||!safeText(chunks.map(x=>x.text).join('\n')))fail('DISTILL_MESSAGE_UNAVAILABLE')
  const selectedText=chunks.map(({part,text})=>`【${part.role==='user'?'用户':'助手'} · 消息 #${part.seq}】\n${text}`).join('\n\n')
  if(size(selectedText)>limit)fail('DISTILL_SELECTION_TOO_LARGE')
  if(!selectedText.trim()||!safeText(selectedText))fail('DISTILL_MESSAGE_UNAVAILABLE')
  return {selectedText,hash:sha(selectedText)}
 }
 async function selectHistory(input){
  const session=usable(input),offered=offers.get(input.offerId)
  if(input.kind!=='ui'||offered?.kind!=='history'||offered.busy||!Array.isArray(input.selections)||!input.selections.length||input.selections.length>historySelections||choices.size>=64)fail()
  historyLive(input,offered,session)
  const parts=input.selections.map(p=>{
   if(!p||!id(p.messageId)||![p.seq,p.blockIndex,p.start,p.end].every(integer)||p.start>=p.end)fail()
   const row=offered.rows.get(p.seq),block=row?.blockHashes.find(b=>b.blockIndex===p.blockIndex)
   if(!row||row.messageId!==p.messageId||!block)fail()
   return {messageId:row.messageId,seq:row.seq,role:row.role,...(row.proof?{proof:row.proof}:{}),blockIndex:p.blockIndex,blockHash:block.hash,start:p.start,end:p.end}
  }).sort((a,b)=>a.seq-b.seq||a.blockIndex-b.blockIndex||a.start-b.start||a.end-b.end)
  for(let i=1;i<parts.length;i++){const a=parts[i-1],b=parts[i];if(a.seq===b.seq&&a.blockIndex===b.blockIndex&&a.end>b.start)fail()}
  clear(offered,offers)
  const rec={...stamp(input),kind:'history',id:randomUUID(),consentId:randomUUID(),parts,selectedAt:new Date().toISOString(),admitted:false}
  const text=await historyExcerpt(input,rec);rec.excerptSha256=text.hash
  usable(input)
  for(const c of choices.values())if(!c.admitted&&same(c.authority,input.authority))clear(c,choices)
  register(choices,rec,120000)
  return response(rec,text.selectedText)
 }
 async function exact(input,loc){
  const session=usable(input)
  if(!id(loc.messageId)||!integer(loc.seq)||!session.isOwnSeq(loc.seq))fail('DISTILL_MESSAGE_UNAVAILABLE')
  const events=await session.readEvents(loc.seq,loc.seq+1);usable(input)
  const e=events?.[0]
  if(events.length!==1||e?.seq!==loc.seq||e.surfaceOp!=='append'||!session.isOwnSeq(loc.seq))fail('DISTILL_MESSAGE_UNAVAILABLE')
  const m=e.type==='user/message'?e.data:e.type==='assistant/message'?e.data?.message:null
  if(m?.id!==loc.messageId||!Array.isArray(m.content))fail('DISTILL_MESSAGE_UNAVAILABLE')
  const user=e.type==='user/message'&&m.role==='user'&&m.source?.kind==='user'
  const live=finals.get(session)
  const assistant=e.type==='assistant/message'&&m.role==='assistant'&&e.data.interrupted!==true&&same(input.authority,live?.authority)&&live.completed.get(loc.seq)===loc.messageId
  if(!user&&!assistant)fail('DISTILL_MESSAGE_UNAVAILABLE')
  const blocks=visibleBlocks(m)
  usable(input)
  return {role:user?'user':'assistant',blocks}
 }
 async function open(input){
  usable(input);if(input.kind!=='ui')fail()
  const messageId=input.messageId,seq=input.seq,visible=await exact(input,{messageId,seq})
  if(offers.size>=32)fail('DISTILL_SELECTION_REQUIRED')
  // One unconsumed offer per live lease; no old text is stored.
  for(const rec of offers.values())if(same(rec.authority,input.authority))clear(rec,offers)
  const rec={...stamp(input),id:randomUUID(),messageId,seq,role:visible.role,blockHashes:visible.blocks.map(b=>({blockIndex:b.blockIndex,hash:sha(b.text)}))}
  register(offers,rec,120000)
  return {offerId:rec.id,messageId,seq,role:visible.role,blocks:visible.blocks,expiresAt:rec.expiresAt}
 }
 function rangeOf(visible,record){
  const b=visible.blocks.find(b=>b.blockIndex===record.blockIndex)
  if(!b||visible.role!==record.role||sha(b.text)!==record.blockHash||!integer(record.start)||!integer(record.end)||record.start>=record.end||record.end>b.text.length||surrogateSplit(b.text,record.start)||surrogateSplit(b.text,record.end))fail('DISTILL_MESSAGE_UNAVAILABLE')
  const selectedText=b.text.slice(record.start,record.end)
  if(!selectedText.trim()||size(selectedText)>limit)fail('DISTILL_MESSAGE_UNAVAILABLE')
  return {selectedText,hash:sha(selectedText)}
 }
 async function excerpt(input,record){return record.kind==='history'?historyExcerpt(input,record):rangeOf(await exact(input,record),record)}
 async function select(input){
  usable(input);if(input.kind!=='ui')fail()
  const offered=offers.get(input.offerId)
  if(!offered||offered.kind==='history'||Date.now()>=offered.expiresAt||!sameStamp(input,offered)||!integer(input.blockIndex)||!integer(input.start)||!integer(input.end)||choices.size>=64)fail()
  // Consume offer before asynchronous selection; any second operation must
  // reopen explicitly, not duplicate an unknown outcome.
  clear(offered,offers)
  const block=offered.blockHashes.find(b=>b.blockIndex===input.blockIndex)
  if(!block)fail()
  const rec={...stamp(input),id:randomUUID(),consentId:randomUUID(),messageId:offered.messageId,seq:offered.seq,role:offered.role,blockIndex:input.blockIndex,blockHash:block.hash,start:input.start,end:input.end,selectedAt:new Date().toISOString(),admitted:false}
  const text=await excerpt(input,rec);rec.excerptSha256=text.hash
  for(const c of choices.values())if(!c.admitted&&same(c.authority,input.authority))clear(c,choices)
  register(choices,rec,120000)
  return response(rec,text.selectedText)
 }
 function response(r,selectedText){
  return {selectionReceiptId:r.id,consentId:r.consentId,selectedText,provenance:{sessionOpaqueId:r.authority.session,selectionId:r.id,selectedAt:r.selectedAt,approvedBy:r.authority.principal,excerptSha256:r.excerptSha256,turnRefs:r.kind==='history'?r.parts.map(p=>p.role+'-seq-'+p.seq+'-block-'+p.blockIndex+'-range-'+p.start+'-'+p.end):[r.role+'-message-'+r.messageId,'seq-'+r.seq,'block-'+r.blockIndex+'-range-'+r.start+'-'+r.end]}}
 }
 async function resolve(input){
  usable(input)
  const phase=input.phase
  let rec
  if(phase==='preview'&&input.kind==='ui')rec=[...choices.values()].find(x=>!x.admitted&&sameStamp(x,input)&&Date.now()<x.expiresAt)
  else rec=choices.get(input.selectionReceiptId)
  if(!rec&&phase==='preview')return null
  if(!rec||!sameStamp(input,rec)||phase!=='preview'&&input.excerptSha256!==rec.excerptSha256||!rec.admitted&&Date.now()>=rec.expiresAt)fail('DISTILL_CONSENT_REQUIRED')
  if(phase==='prepare'){
   if(input.kind!=='ui')fail('DISTILL_CONSENT_REQUIRED')
   if(rec.admitted)fail('DISTILL_CONSENT_ALREADY_USED')
   rec.admitted=true;if(rec.timer){clearTimeout(rec.timer);rec.timer=null}
  }else if(phase==='revalidate'||phase==='resume'){if(!rec.admitted)fail('DISTILL_CONSENT_REQUIRED')}
  else if(phase!=='preview')fail('DISTILL_CONSENT_REQUIRED')
  let x;try{x=await excerpt(input,rec)}catch(err){if(phase==='prepare')clear(rec,choices);throw err}
  if(x.hash!==rec.excerptSha256||choices.get(rec.id)!==rec){if(phase==='prepare')clear(rec,choices);fail('DISTILL_CONSENT_REQUIRED')}
  return response(rec,x.selectedText)
 }
 function cancel(input){
  usable(input);if(input.kind!=='ui'||(id(input.offerId)===id(input.selectionReceiptId)))fail()
  const map=id(input.offerId)?offers:choices,rec=map.get(input.offerId??input.selectionReceiptId)
  if(!rec||rec.admitted||!sameStamp(rec,input))return {cancelled:false}
  clear(rec,map);return {cancelled:true}
 }
 return Object.freeze({updateIdle:()=>offers.size===0&&choices.size===0&&finals.size===0,open,select,openHistory,pageHistory,selectHistory,resolve,cancel,retireLease:signal=>{for(const r of offers.values())if(r.authority.signal===signal)clear(r,offers);for(const r of choices.values())if(r.authority.signal===signal)clear(r,choices)},release:id=>{const r=choices.get(id);if(r)clear(r,choices)},close(){if(closed)return;closed=true;for(const r of offers.values())clear(r,offers);for(const r of choices.values())clear(r,choices);for(const state of finals.values())state.authority.signal.removeEventListener('abort',state.abort);finals.clear();for(const off of offs.reverse())off?.()}})
}
