import {test} from 'node:test'
import assert from 'node:assert/strict'
import {Context} from '@deepseek-ai/cordis'
import CandidateStore,{Session,appendPluginRecord} from '../../candidate-store/index.ts'
import {ReadonlyArraySessionData} from '@deepseek-ai/dsh-session-data'
import PersistedSessionDataService from '@deepseek-ai/dsh-session-data-persisted'
import {buildSessionHeader} from '@deepseek-ai/dsh-session'
import {takeNativePublicationOwner,releaseNativePublicationClaim} from '@pair/session-authority/owner'
import {mountVersionedSessionOwner,acquireMetadataLease} from '../../native/index.mjs'
import {activateMetadata,activateRoot} from '../../native/owner-fixture.mjs'
import {seedLegacy} from '../../native/native-fixture.mjs'
import {mixedQualification} from '../../native/receipt-qualification-fixture.mjs'
import {generationLogPath} from '@deepseek-ai/dsh-session-persistence-jsonl/src/format.ts'
import {mkdtemp,mkdir,realpath,rm,readFile,open} from 'node:fs/promises'
import {join} from 'node:path'
import {randomUUID} from 'node:crypto'

test('actual foreign native boundary inventory: deny before any owner A file I/O',async t=>{
 const root=await realpath(await mkdtemp(join(process.env.C1_TEST_ROOT,'c29-boundary-')))
 const contexts=[],leases=[];let writer
 try{
  for(const suffix of ['a','b']){
   const profile=join(root,suffix);await mkdir(profile);await seedLegacy(profile)
   const lease=await acquireMetadataLease(profile);leases.push(lease)
   await activateMetadata(profile,lease);await activateRoot(lease)
   const c=new Context();contexts.push(c)
   await c.plugin(CandidateStore);await c.plugin(PersistedSessionDataService)
   const f=c.plugin({name:'c29-native-owner',apply:async scope=>{await mountVersionedSessionOwner(scope,lease,{receiptQualification:mixedQualification})}})
   await f.await()
  }
  const [a,b]=contexts,sid='session-'+randomUUID(),binding=Object.freeze({engineId:'copilot-sdk',engineContractVersion:1,recoveryId:randomUUID()})
  const claim=await a.sessionPersistence.createNativePublication(buildSessionHeader(sid),binding)
  const aPath=generationLogPath(join(root,'a','sessions-v5'),undefined,sid,5,'none')
  const bPath=generationLogPath(join(root,'b','sessions-v5'),undefined,sid,5,'none')
  let aEvents=0,bEvents=0,aCreated=0,bCreated=0,aDisposed=0,bDisposed=0,aFlushed=0,bFlushed=0
  a.on('session/event',()=>{aEvents++});b.on('session/event',()=>{bEvents++})
  a.on('session/created',()=>{aCreated++});b.on('session/created',()=>{bCreated++})
  a.on('session/disposed',()=>{aDisposed++});b.on('session/disposed',()=>{bDisposed++})
  a.on('session/flush',()=>{aFlushed++});b.on('session/flush',()=>{bFlushed++})
  const fd=await open(aPath,'r'),inode=(await fd.stat({bigint:true})).ino,proto=Object.getPrototypeOf(fd)
  await fd.close()
  const originalRead=proto.read,originalWrite=proto.write,originalSync=proto.sync
  const counts={read:0,write:0,sync:0},table=[]
  async function foreign(label,operation,pattern){
   counts.read=counts.write=counts.sync=0
   for(const [method,original] of [['read',originalRead],['write',originalWrite],['sync',originalSync]]){
    proto[method]=async function(...args){if((await this.stat({bigint:true})).ino===inode)counts[method]++;return original.apply(this,args)}
   }
   try{await assert.rejects(async()=>operation(),pattern)}
   finally{proto.read=originalRead;proto.write=originalWrite;proto.sync=originalSync}
   assert.deepEqual(counts,{read:0,write:0,sync:0},label)
   table.push(label)
  }
  const foreignStore=/PAIR_BOUND_SESSION_FOREIGN_STORE/
  const typedData=/PAIR_BOUND_SESSION_TYPED_DATA_REQUIRED/
  const foreignOwner=/PAIR_NATIVE_PUBLICATION_FOREIGN_OWNER/
  const before=await readFile(aPath)
  await foreign('prepareBound foreign claim',()=>b.sessions.prepareBound(claim),foreignOwner)
  await foreign('take foreign claim',()=>takeNativePublicationOwner(claim,b.sessionPersistence),foreignOwner)
  await foreign('release foreign claim',()=>releaseNativePublicationClaim(claim,b.sessionPersistence),foreignOwner)
  const prepared=await a.sessions.prepareBound(claim);writer=prepared.writer
  const session=prepared.session,raw=session.data,view=session.readonlyView()
  // The actual native read-only carrier is not another writable SessionData.
  for(const data of [raw,view]){
   await foreign('ordinary foreign prepare bound data/view',()=>b.sessions.prepare(data,{mode:'create'}),typedData)
   await foreign('ordinary own prepare bound data/view',()=>a.sessions.prepare(data,{mode:'create'}),typedData)
   await foreign('ordinary Session.fromData bound data/view',()=>Session.fromData(data,{mode:'create'}),typedData)
  }
  await foreign('raw sync append denied',()=>raw.append([]),/PAIR_BOUND_SESSION_SYNC_APPEND_UNQUALIFIED/)
  await foreign('native base append denied',()=>ReadonlyArraySessionData.prototype.append.call(raw,[]),/read-only/)
  await foreign('raw fork denied',()=>raw.fork('new-child',{}),/PAIR_BOUND_SESSION_FORK_UNQUALIFIED/)
  await foreign('view fork denied',()=>view.fork('new-child',{}),/PAIR_BOUND_SESSION_FORK_UNQUALIFIED/)
  await foreign('raw flush denied',()=>raw.flush(),/PAIR_BOUND_SESSION_TYPED_FLUSH_REQUIRED/)
  await foreign('raw close denied',()=>raw.close(),/PAIR_BOUND_SESSION_TYPED_CLOSE_REQUIRED/)
  await foreign('sync Session.append denied',()=>session.append([]),/PAIR_BOUND_SESSION_SYNC_APPEND_UNQUALIFIED/)
  await foreign('sync plugin record denied',()=>appendPluginRecord(session,'plugin:fixture/test',{}),/PAIR_BOUND_SESSION_SYNC_APPEND_UNQUALIFIED/)
  assert.equal(session.seq,0)
  await foreign('prepared foreign enter',()=>b.sessions.enter(session),foreignStore)
  await foreign('prepared foreign announce',()=>b.sessions.announce(session),foreignStore)
  await foreign('prepared foreign flush',()=>b.sessions.flush(session),foreignStore)
  await foreign('unentered own flush',()=>a.sessions.flush(session),/not live in this store/)
  assert.equal(a.sessions.get(sid),undefined);assert.equal(b.sessions.get(sid),undefined)
  assert.deepEqual(await readFile(aPath),before)
  const detach=a.sessions.enter(session)
  await foreign('pending foreign enter',()=>b.sessions.enter(session),foreignStore)
  await foreign('pending foreign announce',()=>b.sessions.announce(session),foreignStore)
  await foreign('pending foreign flush',()=>b.sessions.flush(session),foreignStore)
  await foreign('pending own flush',()=>a.sessions.flush(session),/before session\/created completes/)
  assert.equal(aCreated,0);assert.equal(bCreated,0);assert.equal(aEvents,0);assert.equal(bEvents,0)
  a.sessions.announce(session)
  const {permit,scope}=await writer.beginAttempt('dispatch-intent')
  const committed=await writer.appendNative(permit,scope.revision,[{type:'turn/start',seq:0,time:Date.now(),data:{turn:1}}])
  const bytes=await readFile(aPath)
  await foreign('live foreign enter',()=>b.sessions.enter(session),foreignStore)
  await foreign('live foreign announce',()=>b.sessions.announce(session),foreignStore)
  await foreign('live foreign flush exact reviewer red',()=>b.sessions.flush(session),foreignStore)
  for(const access of ['read','write']){
   await foreign('foreign SessionData.open '+access,()=>b.sessionData.open(sid,{mode:access}),/PAIR_SESSION_|not found/i)
   await foreign('foreign physical owner.open '+access,()=>b.sessionPersistence.open(sid,access),/PAIR_SESSION_|not found/i)
  }
  assert.equal(a.sessions.get(sid),session);assert.equal(b.sessions.get(sid),undefined)
  assert.equal(aCreated,1);assert.equal(bCreated,0);assert.equal(aEvents,1);assert.equal(bEvents,0)
  assert.equal(aFlushed,0);assert.equal(bFlushed,0);assert.equal(aDisposed,0);assert.equal(bDisposed,0)
  assert.deepEqual(await readFile(aPath),bytes);await assert.rejects(readFile(bPath),{code:'ENOENT'})
  // Positive exact owner continuation and flush still work: the foreign
  // calls did not trigger reads, poison A, or consume an admission.
  assert.equal(await a.sessions.flush(session),true);assert.equal(aFlushed,1);assert.equal(bFlushed,0)
  await writer.appendNative(permit,committed.scope.revision,[{type:'user/message',seq:1,time:Date.now(),surfaceOp:'append',data:{id:'fixture-boundary',role:'user',source:{kind:'user'},content:[{type:'text',text:'fixture'}]}}])
  assert.equal(aEvents,2);assert.equal(bEvents,0)
  // Pause the actual physical read during authorized flush. Detach while
  // waiting; after await the exact entry check prevents stale observer dispatch.
  const readStarted=Promise.withResolvers(),continueRead=Promise.withResolvers()
  let paused=false
  proto.read=async function(...args){
    if(!paused&&(await this.stat({bigint:true})).ino===inode){
      paused=true;readStarted.resolve();await continueRead.promise
    }
    return originalRead.apply(this,args)
  }
  try{
    const draining=a.sessions.flush(session)
    await readStarted.promise
    detach();detach()
    continueRead.resolve()
    await assert.rejects(draining,/not live in this store|PAIR_BOUND_SESSION_ENTRY_CHANGED/)
  }finally{continueRead.resolve();proto.read=originalRead}
  assert.equal(aFlushed,1);assert.equal(bFlushed,0)
  assert.equal(aDisposed,1);assert.equal(bDisposed,0)
  await foreign('detached foreign flush',()=>b.sessions.flush(session),foreignStore)
  await foreign('detached own flush',()=>a.sessions.flush(session),/not live in this store/)
  assert.equal(a.sessions.get(sid),undefined);assert.equal(b.sessions.get(sid),undefined)
  await writer.close();assert.equal(aDisposed,1)
  t.diagnostic(JSON.stringify({table,zeroOwnerAReadsWritesSyncOnDenied:true,pendingFlushObserverSuppressed:true,ownerAContinuation:true,aEvents,bEvents,aCreated,bCreated,aDisposed,bDisposed,aFlushed,bFlushed}))
 }finally{await writer?.close();for(const c of contexts.reverse())await c.fiber.dispose();for(const l of leases.reverse())await l.release();await rm(root,{recursive:true,force:true})}
})

test('actual Store fiber disposal closes its bound preparations while native owner remains',async t=>{
 const root=await realpath(await mkdtemp(join(process.env.C1_TEST_ROOT,'c29-store-lifetime-')))
 const profile=join(root,'profile');await mkdir(profile);await seedLegacy(profile)
 const lease=await acquireMetadataLease(profile);let ctx,writers=[]
 try{
  await activateMetadata(profile,lease);await activateRoot(lease)
  ctx=new Context();let storeFiber=ctx.plugin(CandidateStore);await storeFiber.await()
  await ctx.plugin(PersistedSessionDataService)
  const ownerFiber=ctx.plugin({name:'c29-native-owner',apply:async scope=>{await mountVersionedSessionOwner(scope,lease,{receiptQualification:mixedQualification})}})
  await ownerFiber.await()
  const owner=ctx.sessionPersistence,oldStore=ctx.sessions
  const ids=['live','prepared'].map(()=> 'session-'+randomUUID())
  const binding=()=>Object.freeze({engineId:'copilot-sdk',engineContractVersion:1,recoveryId:randomUUID()})
  const bindings=ids.map(binding)
  const [live,prepared]=await Promise.all(ids.map(async(id,i)=>oldStore.prepareBound(await owner.createNativePublication(buildSessionHeader(id),bindings[i]))))
  writers=[live.writer,prepared.writer]
  let disposed=0,events=0
  ctx.on('session/disposed',s=>{if(s===live.session)disposed++})
  ctx.on('session/event',s=>{if(s===live.session)events++})
  oldStore.enter(live.session);oldStore.announce(live.session)
  const {permit,scope}=await live.writer.beginAttempt('dispatch-intent')
  const path=generationLogPath(join(profile,'sessions-v5'),undefined,ids[0],5,'none')
  const fd=await open(path,'r'),inode=(await fd.stat({bigint:true})).ino,proto=Object.getPrototypeOf(fd);await fd.close()
  const sync=proto.sync,paused=Promise.withResolvers(),resume=Promise.withResolvers()
  proto.sync=async function(...args){const result=await sync.apply(this,args);if((await this.stat({bigint:true})).ino===inode){paused.resolve();await resume.promise}return result}
  try{
   const pending=live.writer.appendNative(permit,scope.revision,[{type:'turn/start',seq:0,time:Date.now(),data:{turn:1}}])
   await paused.promise
   let done=false
   const closing=storeFiber.dispose().then(()=>{done=true})
   await new Promise(resolve=>setImmediate(resolve))
   assert.equal(done,false);assert.equal(events,0)
   resume.resolve()
   // Actual Cordis withdraws the Store provider before teardown drains.
   // Durable owner readback wins; no publication into a withdrawn Store.
   await assert.rejects(pending,/PAIR_NATIVE_PUBLICATION_UNCERTAIN/);await closing
  }finally{resume.resolve();proto.sync=sync}
  assert.equal(events,0);assert.equal(disposed,1)
  const physical=(await readFile(path,'utf8')).trim().split('\n').slice(1).map(JSON.parse)
  assert.equal(physical.filter(row=>row.type==='pair/required-native-event').length,1)
  assert.equal(oldStore.get(ids[0]),undefined);assert.equal(ctx.get('sessions'),undefined)
  assert.equal(ctx.sessionPersistence.identity,owner.identity)
  assert.throws(()=>oldStore.enter(prepared.session),/PAIR_BOUND_SESSION_REENTRY_UNQUALIFIED|PAIR_BOUND_SESSION_FOREIGN_STORE/)
  await assert.rejects(live.writer.nativeProjection(),/PAIR_BOUND_SESSION_UNAVAILABLE/)
  await assert.rejects(prepared.writer.nativeProjection(),/PAIR_BOUND_SESSION_UNAVAILABLE/)
  // Lease actually released by old Store, same physical owner can reopen.
  storeFiber=ctx.plugin(CandidateStore);await storeFiber.await()
  assert.notEqual(ctx.sessions,oldStore)
  for(let i=0;i<ids.length;i++){
   const observation=await owner.resolveOwner(ids[i])
   const fresh=await ctx.sessions.prepareBound(await owner.openNativePublication(observation,{kind:'v5',id:ids[i],binding:bindings[i]}))
   writers.push(fresh.writer);ctx.sessions.enter(fresh.session);ctx.sessions.announce(fresh.session)
   assert.equal(fresh.session.seq,i===0?1:0)
   if(i===0)assert.equal((await fresh.writer.receiptProjections()).at(-1).decision.status,'unresolved-no-replay')
   await fresh.close()
  }
  t.diagnostic(JSON.stringify({storeDisposed:true,ownerRemained:true,preparedRevoked:true,admittedPhysicalCommitDrainedOnce:true,withdrawnStorePublicationQuarantined:true,events,disposed,coldReopenBoth:true}))
 }finally{for(const writer of writers)await writer.close();await ctx?.fiber.dispose();await lease.release();await rm(root,{recursive:true,force:true})}
})

test('Store disposal waits for already claimed native preparation, never exposes old data',async t=>{
 const root=await realpath(await mkdtemp(join(process.env.C1_TEST_ROOT,'c29-pending-prepare-')))
 const profile=join(root,'profile');await mkdir(profile);await seedLegacy(profile)
 const lease=await acquireMetadataLease(profile);let ctx,writer
 try{
  await activateMetadata(profile,lease);await activateRoot(lease)
  ctx=new Context();let storeFiber=ctx.plugin(CandidateStore);await storeFiber.await()
  await ctx.plugin(PersistedSessionDataService)
  await ctx.plugin({name:'c29-native-owner',apply:async scope=>{await mountVersionedSessionOwner(scope,lease,{receiptQualification:mixedQualification})}})
  const owner=ctx.sessionPersistence,oldStore=ctx.sessions,sid='session-'+randomUUID()
  const binding=Object.freeze({engineId:'copilot-sdk',engineContractVersion:1,recoveryId:randomUUID()})
  const claim=await owner.createNativePublication(buildSessionHeader(sid),binding)
  const path=generationLogPath(join(profile,'sessions-v5'),undefined,sid,5,'none')
  const before=await readFile(path)
  const fd=await open(path,'r'),inode=(await fd.stat({bigint:true})).ino,proto=Object.getPrototypeOf(fd);await fd.close()
  const original=proto.read,paused=Promise.withResolvers(),resume=Promise.withResolvers();let held=false
  proto.read=async function(...args){
   if(!held&&(await this.stat({bigint:true})).ino===inode){held=true;paused.resolve();await resume.promise}
   return original.apply(this,args)
  }
  try{
   const pending=oldStore.prepareBound(claim)
   const rejection=assert.rejects(pending,/PAIR_BOUND_SESSION_FOREIGN_STORE/)
   await paused.promise
   let done=false
   const closing=storeFiber.dispose().then(()=>{done=true})
   await new Promise(r=>setImmediate(r));assert.equal(done,false)
   resume.resolve()
   await rejection;await closing
  }finally{resume.resolve();proto.read=original}
  assert.equal(oldStore.get(sid),undefined);assert.deepEqual(await readFile(path),before)
  storeFiber=ctx.plugin(CandidateStore);await storeFiber.await()
  const observation=await owner.resolveOwner(sid)
  const fresh=await ctx.sessions.prepareBound(await owner.openNativePublication(observation,{kind:'v5',id:sid,binding}));writer=fresh.writer
  ctx.sessions.enter(fresh.session);ctx.sessions.announce(fresh.session)
  assert.equal(fresh.session.seq,0);assert.deepEqual(await readFile(path),before)
  t.diagnostic(JSON.stringify({pendingPrepareDrained:true,oldPreparationNeverEscaped:true,ownerLeaseReleased:true,freshColdReopen:true,physicalUnchanged:true}))
 }finally{await writer?.close();await ctx?.fiber.dispose();await lease.release();await rm(root,{recursive:true,force:true})}
})
