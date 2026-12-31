import {test} from 'node:test'
import assert from 'node:assert/strict'
import {Context} from '@deepseek-ai/cordis'
import CandidateStore from '../../candidate-store/index.ts'
import PersistedSessionDataService from '@deepseek-ai/dsh-session-data-persisted'
import {buildSessionHeader} from '@deepseek-ai/dsh-session'
import {mountVersionedSessionOwner,acquireMetadataLease} from '../../native/index.mjs'
import {activateMetadata,activateRoot} from '../../native/owner-fixture.mjs'
import {seedLegacy} from '../../native/native-fixture.mjs'
import {mixedQualification} from '../../native/receipt-qualification-fixture.mjs'
import {mkdtemp,mkdir,realpath,rm} from 'node:fs/promises'
import {join} from 'node:path'
import {randomUUID} from 'node:crypto'

test('actual mounted owner disposal revokes live bound SessionStore entry',async t=>{
 const root=await realpath(await mkdtemp(join(process.env.C1_TEST_ROOT,'c29-lifetime-')))
 const profile=join(root,'profile')
 await mkdir(profile);await seedLegacy(profile)
 const lease=await acquireMetadataLease(profile)
 let ctx,writer
 try{
  await activateMetadata(profile,lease);await activateRoot(lease)
  ctx=new Context()
  await ctx.plugin(CandidateStore);await ctx.plugin(PersistedSessionDataService)
  const ownerFiber=ctx.plugin({name:'c29-native-owner',apply:async scope=>{await mountVersionedSessionOwner(scope,lease,{receiptQualification:mixedQualification})}})
  await ownerFiber.await()
  const sid='session-'+randomUUID(),binding=Object.freeze({engineId:'copilot-sdk',engineContractVersion:1,recoveryId:randomUUID()})
  const p=await ctx.sessions.prepareBound(await ctx.sessionPersistence.createNativePublication(buildSessionHeader(sid),binding))
  writer=p.writer;const session=p.session
  let disposed=0,reentrantClose
  ctx.on('session/disposed',s=>{if(s===session){disposed++;reentrantClose=writer.close()}})
  ctx.sessions.enter(session);ctx.sessions.announce(session)
  const {permit,scope}=await writer.beginAttempt('dispatch-intent')
  await writer.appendNative(permit,scope.revision,[{type:'turn/start',seq:0,time:Date.now(),data:{turn:1}}])
  assert.equal(session.seq,1)
  await ownerFiber.dispose()
  const live=ctx.sessions.get(sid)===session
  await assert.rejects(writer.nativeProjection(),/PAIR_SESSION_OWNER_CLOSED|PAIR_NATIVE_PUBLICATION_UNAVAILABLE|PAIR_BOUND_SESSION_UNAVAILABLE/)
  t.diagnostic(JSON.stringify({ownerDisposed:true,writerRevoked:true,entryStillLive:live,disposed}))
  assert.equal(live,false,'owner has released physical writer but SessionStore still claims live membership')
  assert.equal(disposed,1)
  await reentrantClose;await writer.close()
  assert.equal(disposed,1)
  assert.throws(()=>ctx.sessions.enter(session),/PAIR_BOUND_SESSION_REENTRY_UNQUALIFIED/)
 }finally{await writer?.close();await ctx?.fiber.dispose();await lease.release();await rm(root,{recursive:true,force:true})}
})

test('prepared bound object cannot enter after exact native owner has disposed',async t=>{
 const root=await realpath(await mkdtemp(join(process.env.C1_TEST_ROOT,'c29-lifetime-prepared-')))
 const profile=join(root,'profile');await mkdir(profile);await seedLegacy(profile)
 const lease=await acquireMetadataLease(profile);let ctx,writer
 try{
  await activateMetadata(profile,lease);await activateRoot(lease)
  ctx=new Context();await ctx.plugin(CandidateStore);await ctx.plugin(PersistedSessionDataService)
  const ownerFiber=ctx.plugin({name:'c29-native-owner',apply:async scope=>{await mountVersionedSessionOwner(scope,lease,{receiptQualification:mixedQualification})}})
  await ownerFiber.await()
  const sid='session-'+randomUUID(),binding=Object.freeze({engineId:'copilot-sdk',engineContractVersion:1,recoveryId:randomUUID()})
  const p=await ctx.sessions.prepareBound(await ctx.sessionPersistence.createNativePublication(buildSessionHeader(sid),binding))
  writer=p.writer
  await ownerFiber.dispose()
  let admitted=false
  try {ctx.sessions.enter(p.session);ctx.sessions.announce(p.session);admitted=true} catch(e) {t.diagnostic(String(e))}
  t.diagnostic(JSON.stringify({ownerDisposed:true,preparedEntryAdmitted:admitted}))
  assert.equal(admitted,false,'prepared bound object must never enter after owner closure')
 }finally{await writer?.close();await ctx?.fiber.dispose();await lease.release();await rm(root,{recursive:true,force:true})}
})

test('mounted owner dispose during admitted physical write waits then invalidates exact live entry',async t=>{
 const {open,readFile}=await import('node:fs/promises')
 const {generationLogPath}=await import('@deepseek-ai/dsh-session-persistence-jsonl/src/format.ts')
 const root=await realpath(await mkdtemp(join(process.env.C1_TEST_ROOT,'c29-lifetime-active-')))
 const profile=join(root,'profile');await mkdir(profile);await seedLegacy(profile)
 const lease=await acquireMetadataLease(profile);let ctx,writer
 try{
  await activateMetadata(profile,lease);await activateRoot(lease)
  ctx=new Context();await ctx.plugin(CandidateStore);await ctx.plugin(PersistedSessionDataService)
  const ownerFiber=ctx.plugin({name:'c29-native-owner',apply:async scope=>{await mountVersionedSessionOwner(scope,lease,{receiptQualification:mixedQualification})}})
  await ownerFiber.await()
  const sid='session-'+randomUUID(),binding=Object.freeze({engineId:'copilot-sdk',engineContractVersion:1,recoveryId:randomUUID()})
  const path=generationLogPath(join(profile,'sessions-v5'),undefined,sid,5,'none')
  const p=await ctx.sessions.prepareBound(await ctx.sessionPersistence.createNativePublication(buildSessionHeader(sid),binding))
  writer=p.writer;let disposed=0,published=0;ctx.on('session/disposed',s=>{if(s===p.session)disposed++});ctx.on('session/event',(s,e)=>{if(s===p.session)published++});ctx.sessions.enter(p.session);ctx.sessions.announce(p.session)
  const {permit,scope}=await writer.beginAttempt('dispatch-intent')
  const fd=await open(path,'r'), inode=(await fd.stat({bigint:true})).ino,proto=Object.getPrototypeOf(fd)
  await fd.close()
  const original=proto.sync,entered=Promise.withResolvers(),resume=Promise.withResolvers()
  proto.sync=async function(...a){ const v=await original.apply(this,a);if((await this.stat({bigint:true})).ino===inode){entered.resolve();await resume.promise}return v }
  try{
    const pending=writer.appendNative(permit,scope.revision,[{type:'turn/start',seq:0,time:Date.now(),data:{turn:1}}])
    await entered.promise
    assert.equal(p.session.seq,0);assert.equal(published,0)
    let closureComplete=false
    const closing=ownerFiber.dispose().then(()=>{closureComplete=true})
    await new Promise(r=>setImmediate(r))
    assert.equal(closureComplete,false)
    resume.resolve()
    const outcome=await pending.then(()=> 'resolved',e=>String(e.code??e))
    await closing
    const live=ctx.sessions.get(sid)===p.session
    const rows=(await readFile(path,'utf8')).trim().split('\n').slice(1).map(JSON.parse)
    assert.equal(rows.filter(row=>row.type==='pair/required-native-event').length,1)
    t.diagnostic(JSON.stringify({ownerDisposed:true,admittedOutcome:outcome,entryStillLive:live,disposed,published,seq:p.session.seq,physicalNativeRows:1}))
    assert.equal(live,false,'owner disposal after waiting for admitted mutation must remove live entry')
    assert.equal(disposed,1)
    assert.equal(outcome,'resolved');assert.equal(published,1);assert.equal(p.session.seq,1)
    await assert.rejects(writer.nativeProjection(),/PAIR_BOUND_SESSION_UNAVAILABLE/)
    assert.throws(()=>ctx.sessions.enter(p.session),/PAIR_BOUND_SESSION_REENTRY_UNQUALIFIED/)
  }finally{resume.resolve();proto.sync=original}
 }finally{await writer?.close();await ctx?.fiber.dispose();await lease.release();await rm(root,{recursive:true,force:true})}
})

test('actual lease close failure revokes bound native entry without hiding rejection',async t=>{
 const {SessionWriteLease}=await import('@deepseek-ai/dsh-session-persistence-jsonl/src/lease.ts')
 const root=await realpath(await mkdtemp(join(process.env.C1_TEST_ROOT,'c29-lifetime-close-fail-')))
 const profile=join(root,'profile');await mkdir(profile);await seedLegacy(profile)
 const lease=await acquireMetadataLease(profile);let ctx,writer,ownerFiber
 try{
  await activateMetadata(profile,lease);await activateRoot(lease)
  ctx=new Context();await ctx.plugin(CandidateStore);await ctx.plugin(PersistedSessionDataService)
  ownerFiber=ctx.plugin({name:'c29-native-owner',apply:async scope=>{await mountVersionedSessionOwner(scope,lease,{receiptQualification:mixedQualification})}})
  await ownerFiber.await()
  const sid='session-'+randomUUID(),binding=Object.freeze({engineId:'copilot-sdk',engineContractVersion:1,recoveryId:randomUUID()})
  const p=await ctx.sessions.prepareBound(await ctx.sessionPersistence.createNativePublication(buildSessionHeader(sid),binding))
  writer=p.writer;let disposed=0
  ctx.on('session/disposed',s=>{if(s===p.session)disposed++})
  ctx.sessions.enter(p.session);ctx.sessions.announce(p.session)
  const release=SessionWriteLease.prototype.release;let releases=0
  // Release real kernel descriptor, then make the native operation return a
  // failure, modeling uncertainty at the close boundary without leaking a lock.
  SessionWriteLease.prototype.release=async function(){await release.call(this);releases++;throw Error('synthetic lease release completion failure')}
  try{await assert.rejects(writer.close(),/PAIR_SESSION_LEASE_RELEASE_FAILED/)}
  finally{SessionWriteLease.prototype.release=release}
  assert.equal(releases,1);assert.equal(ctx.sessions.get(sid),undefined);assert.equal(disposed,1)
  await assert.rejects(writer.close(),/PAIR_SESSION_LEASE_RELEASE_FAILED/)
  await assert.rejects(writer.nativeProjection(),/PAIR_BOUND_SESSION_UNAVAILABLE/)
  assert.throws(()=>ctx.sessions.enter(p.session),/PAIR_BOUND_SESSION_REENTRY_UNQUALIFIED/)
  assert.equal(disposed,1)
  t.diagnostic(JSON.stringify({actualLeaseReleaseThenFailure:true,closeErrorPreserved:true,disposed:1,entryRevoked:true,reentryRejected:true}))
 }finally{
  // This intentionally poisoned owner retains its rejected close result;
  // Cordis may report it during disposal. The real kernel lease was released.
  await writer?.close().catch(()=>{})
  await ownerFiber?.dispose().catch(()=>{})
  await ctx?.fiber.dispose().catch(()=>{})
  // Exact owner close failed: metadata remains fail-closed until the isolated
  // child exits. The runner removes the scratch root only after child exit.
  await assert.rejects(lease.release(),/PAIR_METADATA_LEASE_IN_USE/)
 }
})

for(const mode of ['foreign-claim','foreign-prepared-entry'])test('actual distinct native owner and store deny '+mode,async t=>{
 const root=await realpath(await mkdtemp(join(process.env.C1_TEST_ROOT,'c29-foreign-')))
 const contexts=[],leases=[];let writer
 try{
  for(const suffix of ['a','b']){
   const profile=join(root,suffix)
   await mkdir(profile);await seedLegacy(profile);
   const lease=await acquireMetadataLease(profile);leases.push(lease)
   await activateMetadata(profile,lease);await activateRoot(lease)
   const c=new Context();contexts.push(c)
   await c.plugin(CandidateStore);await c.plugin(PersistedSessionDataService)
   const f=c.plugin({name:'c29-native-owner',apply:async scope=>{await mountVersionedSessionOwner(scope,lease,{receiptQualification:mixedQualification})}})
   await f.await()
  }
  const [a,b]=contexts,sid='session-'+randomUUID(),binding=Object.freeze({engineId:'copilot-sdk',engineContractVersion:1,recoveryId:randomUUID()})
  const claim=await a.sessionPersistence.createNativePublication(buildSessionHeader(sid),binding)
  const {generationLogPath}=await import('@deepseek-ai/dsh-session-persistence-jsonl/src/format.ts')
  const {readFile}=await import('node:fs/promises')
  const aPath=generationLogPath(join(root,'a','sessions-v5'),undefined,sid,5,'none')
  const bPath=generationLogPath(join(root,'b','sessions-v5'),undefined,sid,5,'none')
  const before=await readFile(aPath)
  let aEvents=0,bEvents=0,aCreated=0,bCreated=0,prepared
  a.on('session/event',()=>{aEvents++});b.on('session/event',()=>{bEvents++})
  a.on('session/created',()=>{aCreated++});b.on('session/created',()=>{bCreated++})
  assert.notEqual(a.sessionPersistence.identity,b.sessionPersistence.identity)
  if(mode==='foreign-claim'){
    await assert.rejects(b.sessions.prepareBound(claim),/PAIR_NATIVE_PUBLICATION_FOREIGN_OWNER/)
    // The foreign attempt must NOT consume the exact one-shot claim.
    prepared=await a.sessions.prepareBound(claim);writer=prepared.writer
  }else{
    prepared=await a.sessions.prepareBound(claim);writer=prepared.writer
    assert.throws(()=>b.sessions.enter(prepared.session),/PAIR_BOUND_SESSION_FOREIGN_STORE/)
  }
  assert.throws(()=>b.sessions.announce(prepared.session),/PAIR_BOUND_SESSION_FOREIGN_STORE/)
  assert.equal(b.sessions.get(sid),undefined);assert.equal(a.sessions.get(sid),undefined)
  assert.deepEqual(await readFile(aPath),before)
  assert.equal(aCreated,0);assert.equal(bCreated,0);assert.equal(aEvents,0);assert.equal(bEvents,0)
  await assert.rejects(readFile(bPath),{code:'ENOENT'})
  a.sessions.enter(prepared.session);a.sessions.announce(prepared.session)
  const {permit,scope}=await writer.beginAttempt('dispatch-intent')
  await writer.appendNative(permit,scope.revision,[{type:'turn/start',seq:0,time:Date.now(),data:{turn:1}}])
  assert.equal(a.sessions.get(sid),prepared.session);assert.equal(b.sessions.get(sid),undefined)
  assert.equal(aCreated,1);assert.equal(bCreated,0);assert.equal(aEvents,1);assert.equal(bEvents,0)
  const physical=await readFile(aPath)
  assert(physical.subarray(0,before.length).equals(before))
  assert.equal(physical.toString().trim().split('\n').slice(1).map(JSON.parse).filter(row=>row.type==='pair/required-native-event').length,1)
  await assert.rejects(readFile(bPath),{code:'ENOENT'})
  t.diagnostic(JSON.stringify({mode,distinctNativeOwner:true,foreignAdmitted:false,foreignLive:false,foreignPhysicalMutation:false,foreignClaimNotConsumed:true,aEvents,bEvents,aCreated,bCreated,physicalOwnerA:true,physicalOwnerB:false}))
 }finally{await writer?.close();for(const c of contexts.reverse())await c.fiber.dispose();for(const l of leases.reverse())await l.release();await rm(root,{recursive:true,force:true})}
})

test('same native Store refuses prepared Session after actual SessionData service replacement',async t=>{
 const {symbols}=await import('@deepseek-ai/cordis')
 const {generationLogPath}=await import('@deepseek-ai/dsh-session-persistence-jsonl/src/format.ts')
 const {readFile}=await import('node:fs/promises')
 const root=await realpath(await mkdtemp(join(process.env.C1_TEST_ROOT,'c29-data-origin-')))
 const profile=join(root,'profile');await mkdir(profile);await seedLegacy(profile)
 const lease=await acquireMetadataLease(profile);let ctx,writer
 try{
  await activateMetadata(profile,lease);await activateRoot(lease)
  ctx=new Context();await ctx.plugin(CandidateStore)
  let dataFiber=ctx.plugin(PersistedSessionDataService);await dataFiber.await()
  const ownerFiber=ctx.plugin({name:'c29-native-owner',apply:async scope=>{await mountVersionedSessionOwner(scope,lease,{receiptQualification:mixedQualification})}})
  await ownerFiber.await()
  const sid='session-'+randomUUID(),binding=Object.freeze({engineId:'copilot-sdk',engineContractVersion:1,recoveryId:randomUUID()})
  const p=await ctx.sessions.prepareBound(await ctx.sessionPersistence.createNativePublication(buildSessionHeader(sid),binding));writer=p.writer
  const priorData=ctx.sessionData[symbols.original],priorStore=ctx.sessions[symbols.original]
  const path=generationLogPath(join(profile,'sessions-v5'),undefined,sid,5,'none'),before=await readFile(path)
  let created=0,events=0;ctx.on('session/created',()=>{created++});ctx.on('session/event',()=>{events++})
  await dataFiber.dispose()
  dataFiber=ctx.plugin(PersistedSessionDataService);await dataFiber.await()
  assert.notEqual(ctx.sessionData[symbols.original],priorData)
  assert.equal(ctx.sessions[symbols.original],priorStore)
  assert.throws(()=>ctx.sessions.enter(p.session),/PAIR_BOUND_SESSION_FOREIGN_STORE/)
  assert.equal(ctx.sessions.get(sid),undefined);assert.equal(created,0);assert.equal(events,0)
  assert.deepEqual(await readFile(path),before);await writer.close();writer=undefined
  // A newly claimed preparation uses the actual new data instance.
  const owner=ctx.sessionPersistence,observation=await owner.resolveOwner(sid)
  const fresh=await ctx.sessions.prepareBound(await owner.openNativePublication(observation,{kind:'v5',id:sid,binding}))
  writer=fresh.writer;ctx.sessions.enter(fresh.session);ctx.sessions.announce(fresh.session)
  const {permit,scope}=await writer.beginAttempt('dispatch-intent')
  const committedReceipt=await writer.appendNative(permit,scope.revision,[{type:'turn/start',seq:0,time:Date.now(),data:{turn:1}}])
  assert.equal(fresh.session.seq,1);assert.equal(created,1);assert.equal(events,1)
  const committed=await readFile(path)
  await dataFiber.dispose()
  dataFiber=ctx.plugin(PersistedSessionDataService);await dataFiber.await()
  // A live stale consumer cannot write through a replaced state service.
  await assert.rejects(writer.appendNative(permit,committedReceipt.scope.revision,[{type:'user/message',seq:1,time:Date.now(),surfaceOp:'append',data:{id:'fixture-origin',role:'user',source:{kind:'user'},content:[{type:'text',text:'fixture'}]}}]),/PAIR_BOUND_SESSION_FOREIGN_STORE/)
  assert.equal(ctx.sessions.get(sid),undefined)
  assert.deepEqual(await readFile(path),committed)
  assert.equal(events,1)
  t.diagnostic(JSON.stringify({sameStore:true,actualDataReplaced:true,stalePreparationRefused:true,liveStaleOperationQuarantined:true,foreignMutation:false,freshPreparationWorked:true,created,events}))
 }finally{await writer?.close();await ctx?.fiber.dispose();await lease.release();await rm(root,{recursive:true,force:true})}
})
