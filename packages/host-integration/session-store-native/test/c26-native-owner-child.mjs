import assert from 'node:assert/strict'
import {readFileSync} from 'node:fs'
import {Context} from '@deepseek-ai/cordis'
import {SessionProjectionRegistry} from '@deepseek-ai/dsh-session-projection'
import {z} from 'zod'
import CandidateStore,{appendPluginRecord} from '../../candidate-store/index.ts'
import PersistedSessionDataService from '@deepseek-ai/dsh-session-data-persisted'
import {mountVersionedSessionOwner} from '../../native/index.mjs'
import {readFile,realpath,open} from 'node:fs/promises'
import {join,relative,isAbsolute} from 'node:path'
import {createHash} from 'node:crypto'
import {buildSessionHeader} from '@deepseek-ai/dsh-session'
import {acquireMetadataLease} from '../../native/index.mjs'
import {seedLegacy} from '../../native/native-fixture.mjs'
import {activateMetadata,activateRoot,ownerContext} from '../../native/owner-fixture.mjs'
import {mixedQualification} from '../../native/receipt-qualification-fixture.mjs'
import {generationLogPath} from '@deepseek-ai/dsh-session-persistence-jsonl/src/format.ts'
import {bindFixtureRoute,openFixtureEngine} from '../src/engine.mjs'
import {runNativeTextTurn,verifyColdTextCorrelation,projectLiveText} from '../src/host-native-text-turn.mjs'

const [mode,root,baseUrl,api,sid,sdkId]=process.argv.slice(2)
const within=relative(await realpath(process.env.C1_TEST_ROOT),root)
assert(within&&!within.startsWith('..')&&!isAbsolute(within));assert.equal(await realpath(root),root)
assert(['create','cancel','inspect','fault','inspect-fault'].includes(mode))
const creating=['create','fault'].includes(mode)
const profile=join(root,'profile'),path=generationLogPath(join(profile,'sessions-v5'),undefined,sid,5,'none')
const binding=Object.freeze({engineId:'copilot-sdk',engineContractVersion:1,recoveryId:sdkId})
const route=Object.freeze({provider:'fixture',routeId:'fixture-route',revision:'r1',sessionId:sid,baseUrl,api,
 model:Object.freeze({id:'fixture-model',wireModel:'fixture-wire-alias',modelId:'gpt-5'}),
 assertCurrent:async(b,s)=>{s.throwIfAborted();assert.equal(b.sessionId,sid);assert.equal(b.sdkSessionId,sdkId)},
 getBearerToken:async(b,s)=>{s.throwIfAborted();assert.equal(b.sdkSessionId,sdkId);tokens++;return 'synthetic-c1-token'}})
let tokens=0,reads=0,approvals=0,lease,ctx,writer,engine
const forbiddenTool={authorize:async()=>{approvals++;return false},read:async()=>{reads++;throw Error('C26_TOOL_FORBIDDEN')},recordReceipt:async()=>{throw Error('C26_TOOL_RECEIPT_UNQUALIFIED')}}
const sha=bytes=>createHash('sha256').update(bytes).digest('hex')
try{
 if(creating){
  await seedLegacy(profile)
  lease=await acquireMetadataLease(profile)
  await activateMetadata(profile,lease);await activateRoot(lease)
 }else lease=await acquireMetadataLease(profile)
 ctx=new Context()
 await ctx.plugin(CandidateStore);await ctx.plugin(PersistedSessionDataService)
 await ctx.plugin(SessionProjectionRegistry)
 const count=await ctx.sessionProjections.register({key:'fixture-c29-count',stateSchema:z.number(),stateVersion:1,init:()=>0,apply:n=>n+1})
 await ctx.plugin({name:'c29-native-owner',apply:async scope=>{await mountVersionedSessionOwner(scope,lease,{receiptQualification:mixedQualification})}})
 const owner=ctx.sessionPersistence
 const claim=creating?await owner.createNativePublication(buildSessionHeader(sid),binding):
    await owner.openNativePublication(await owner.resolveOwner(sid),{kind:'v5',id:sid,binding})
 const prepared=await ctx.sessions.prepareBound(claim),session=prepared.session
 writer=prepared.writer
 await assert.rejects(ctx.sessions.prepareBound(claim),/PAIR_/)
 const published=[]
 let created=0,disposed=0
 ctx.on('session/created',s=>{if(s===session)created++})
 ctx.on('session/disposed',s=>{if(s===session)disposed++})
 ctx.on('session/event',(s,e)=>{
    if(s!==session)return
    try{
      const rows=readFileSync(path,'utf8').trim().split('\n').slice(1).map(JSON.parse)
      assert(rows.some(row=>row.type==='pair/required-native-event'&&row.event.seq===e.seq))
      assert(Object.isFrozen(e));assert(Object.isFrozen(e.data))
      assert.equal(s.eventAt(e.seq),e)
      assert.equal(s.readonlyView().eventAt(e.seq),e)
      published.push(e)
    }catch(error){published.push({error:String(error)})}
 })
 const before=session.seq
 ctx.sessions.enter(session);ctx.sessions.announce(session)
 assert.equal(created,1)
 assert.throws(()=>session.append([]),/PAIR_BOUND_SESSION_SYNC_APPEND_UNQUALIFIED/)
 assert.throws(()=>session.append('turn/start',{turn:1}),/PAIR_BOUND_SESSION_SYNC_APPEND_UNQUALIFIED/)
 assert.throws(()=>appendPluginRecord(session,'plugin:fixture/test',{}),/PAIR_BOUND_SESSION_SYNC_APPEND_UNQUALIFIED/)
 assert.equal(session.seq,before)
 assert.equal(writer.mixedQualification,true)
 engine=await openFixtureEngine({route,binding:bindFixtureRoute(route,sid,sdkId),baseDirectory:join(root,'state'),workspace:join(root,'workspace'),hostTool:forbiddenTool,resume:!creating})
 const response={mode,pid:process.pid}
 if(mode==='fault'){
  // Actual SDK returns and the actual native writer persists completed turn.
  // Inject only the subsequent terminal receipt write failure on this inode.
  const fd=await open(path,'r'),inode=(await fd.stat({bigint:true})).ino,proto=Object.getPrototypeOf(fd),original=proto.write
  await fd.close()
  let faultCount=0
  proto.write=async function(buffer,offset,length,position){
   if((await this.stat({bigint:true})).ino===inode&&buffer instanceof Uint8Array&&
      Buffer.from(buffer).includes(Buffer.from('"kind":"terminal-committed"'))){
    faultCount++;throw Error('C26 synthetic terminal receipt storage failure')
   }
   return original.call(this,buffer,offset,length,position)
  }
  try{
   await assert.rejects(runNativeTextTurn({engine,writer,route,prompt:'FIXTURE:WARMUP'}),/PAIR_SESSION_APPEND_UNCERTAIN/)
   assert.equal(faultCount,1)
   await assert.rejects(writer.flush(),/PAIR_BOUND_SESSION_UNAVAILABLE/)
  }finally{proto.write=original}
  const history=await engine.history({native:true})
  assert(history.some(e=>e.type==='assistant.message'&&e.data.content==='Warmup completed.'))
  response.terminalStorageFailure=true
  response.sdkReturnedFinal=true
 }else if(mode==='inspect-fault'){
  const prior=await writer.nativeProjection(),receipt=prior.receipts[0]
  assert.equal(receipt.decision.status,'unresolved-no-replay')
  assert.equal(prior.events.at(-1).type,'turn/end')
  assert.equal(receipt.terminalEventId,undefined)
  assert.equal(prior.order.length,7)
  const raw=await engine.history({native:true}),message=prior.events.at(-3).data.message
  assert.equal(raw.find(e=>e.id===message.id)?.data.content,'Warmup completed.')
  assert(raw.some(e=>e.type==='assistant.turn_end'&&e.parentId===message.id))
  assert.throws(()=>verifyColdTextCorrelation(prior,raw,receipt.scope.attemptId),/C26_COLD_RECEIPT_UNQUALIFIED/)
  const bytes=await readFile(path)
  await assert.rejects(runNativeTextTurn({engine,writer,route,prompt:'FIXTURE:WARMUP'}),/PAIR_RECEIPT_ACTIVE_ATTEMPT/)
  assert.deepEqual(await readFile(path),bytes)
  response.noReplay=true;response.nativeDoneHostUnresolved=true
 }else if(mode==='create'){
  const result=await runNativeTextTurn({engine,writer,route,prompt:'FIXTURE:WARMUP'})
  assert.equal(result.state,'complete')
  const view=await writer.nativeProjection(),receipt=view.receipts[0]
  assert.equal(receipt.decision.status,'complete');assert.equal(result.finalContent,'Warmup completed.')
  assert.equal(view.events.find(e=>e.type==='assistant/message').data.message.id,result.nativeMessageEventId)
  assert.deepEqual(view.order.map(x=>x.kind),['receipt','native','native','native','native','native','native','receipt'])
  assert.equal(receipt.terminalEventId,'fixture-sdk-'+result.nativeBoundaryEventId)
  const verified=verifyColdTextCorrelation(view,await engine.history({native:true}),receipt.scope.attemptId)
  assert.deepEqual(verified,{messageId:result.nativeMessageEventId,boundaryId:result.nativeBoundaryEventId})
  // Mutate only detached observations from the ACTUAL SDK turn: these are
  // negative tests, never passed to any writer or transport.
  const raw=result.observedEvents
  assert.throws(()=>projectLiveText([...raw,raw.find(e=>e.type==='assistant.turn_end')],result.finalContent,receipt.scope.attemptId,'FIXTURE:WARMUP'),/C26_/)
  const changed=structuredClone(raw);changed.find(e=>e.type==='assistant.turn_end').parentId=sid
  assert.throws(()=>projectLiveText(changed,result.finalContent,receipt.scope.attemptId,'FIXTURE:WARMUP'),/C26_/)
  assert.throws(()=>projectLiveText(raw,result.finalContent,sdkId,'FIXTURE:WARMUP'),/C26_/)
  // Exact synthetic raw event order, ID/parent and native physical order;
  // no tokens, bodies, customer paths or real account data in the receipt log.
  const observedOrder=raw.filter(e=>['user.message','assistant.turn_start','assistant.message_delta','assistant.message','assistant.turn_end'].includes(e.type)).map(e=>({
   type:e.type,id:e.id,parentId:e.parentId,...e.data.clientTurnId?{clientTurnId:e.data.clientTurnId}:{},
   ...e.data.messageId?{messageId:e.data.messageId}:{},...e.data.originatingMessageId?{originatingMessageId:e.data.originatingMessageId}:{},
   ...e.data.turnId!==undefined?{turnId:e.data.turnId}:{},
  }))
  const nativeOrder=view.order.map(x=>({ordinal:x.ordinal,kind:x.kind,seq:x.seq,attemptId:x.attemptId,
   type:x.kind==='native'?view.events[x.seq].type:receipt.entries[x.seq-1].kind,
   ...x.kind==='native'&&view.events[x.seq].data?.message?.id?{nativeMessageId:view.events[x.seq].data.message.id}:{},
   ...x.kind==='receipt'&&receipt.entries[x.seq-1].kind==='terminal-committed'?{terminalEventId:receipt.terminalEventId}:{},
  }))
  Object.assign(response,{decision:receipt.decision.status,physicalRows:view.order.length,nativeRows:view.events.length,
   nativeDeltaCount:result.deltaCount,actualOriginatingMessageMatched:true,duplicateAndStaleBoundaryRejected:true,
   observedOrder,nativeOrder})
 }else{
  const prior=await writer.nativeProjection(),receipt=prior.receipts[0]
  const raw=await engine.history({native:true})
  const ids=verifyColdTextCorrelation(prior,raw,receipt.scope.attemptId)
  const duplicated=[...raw,raw.find(e=>e.id===ids.boundaryId)]
  assert.throws(()=>verifyColdTextCorrelation(prior,duplicated,receipt.scope.attemptId),/C26_/)
  const stale=structuredClone(raw);stale.find(e=>e.id===ids.boundaryId).parentId=sid
  assert.throws(()=>verifyColdTextCorrelation(prior,stale,receipt.scope.attemptId),/C26_/)
  response.priorDecision=receipt.decision.status
  if(mode==='cancel'){
   const pending=runNativeTextTurn({engine,writer,route,prompt:'FIXTURE:HOLD'})
   const msg=await new Promise(r=>process.once('message',r));assert.equal(msg,'abort')
   assert.equal(await engine.abort(),true)
   const result=await pending
   assert.equal(result.state,'interrupted')
   assert.equal((await writer.nativeProjection()).receipts.at(-1).decision.status,'unresolved-no-replay')
   response.cancelDecision='unresolved-no-replay'
  }else{
   assert.equal(prior.receipts.at(-1).decision.status,'unresolved-no-replay')
   assert.equal(prior.receipts.at(-1).terminalEventId,undefined)
   const bytes=await readFile(path)
   await assert.rejects(runNativeTextTurn({engine,writer,route,prompt:'FIXTURE:WARMUP'}),/PAIR_RECEIPT_ACTIVE_ATTEMPT/)
   assert.deepEqual(await readFile(path),bytes)
   response.cancelDecision='unresolved-no-replay';response.noReplay=true
  }
 }
 assert.equal(reads,0);assert.equal(approvals,0)
 if(mode!=='fault')await writer.flush()
 assert.equal(published.length,session.seq-before)
 assert(published.every((e,i)=>e.seq===before+i&&!e.error),JSON.stringify(published))
 assert.equal(session.snapshotEvents().length,session.seq)
 assert.equal(count.stateOf(session),session.seq)
 assert.equal(session.deriveMessages().length,session.snapshotEvents().filter(e=>e.type==='user/message'||e.type==='assistant/message').length)
 await writer.close()
 assert.equal(disposed,1)
 response.published=published.length;response.actualSessionDataIdentity=true;response.syncAppendRejected=true
 Object.assign(response,{tokens,reads,approvals,physicalSha256:sha(await readFile(path))})
 console.log(JSON.stringify(response))
}finally{
 try{await engine?.close()}finally{try{await writer?.close()}finally{try{await ctx?.fiber.dispose()}finally{await lease?.release()}}}
 if(process.connected)process.disconnect()
}
