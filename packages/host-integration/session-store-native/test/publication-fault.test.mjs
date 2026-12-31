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
import {generationLogPath} from '@deepseek-ai/dsh-session-persistence-jsonl/src/format.ts'
import {mkdtemp,mkdir,readFile,realpath,rm,open} from 'node:fs/promises'
import {join} from 'node:path'
import {randomUUID} from 'node:crypto'

for(const mode of ['before-write','after-fsync','projection-change','deferred-detach'])test('actual commit-first native owner '+mode,async t=>{
 const root=await realpath(await mkdtemp(join(process.env.C1_TEST_ROOT,'c29-fault-')))
 const profile=join(root,'profile')
 await mkdir(profile);await seedLegacy(profile)
 const lease=await acquireMetadataLease(profile)
 let ctx,writer
 const boot=async()=>{
  const c=new Context()
  await c.plugin(CandidateStore);await c.plugin(PersistedSessionDataService)
  await c.plugin({name:'c29-native-owner',apply:async scope=>{await mountVersionedSessionOwner(scope,lease,{receiptQualification:mixedQualification})}})
  return c
 }
 try{
  await activateMetadata(profile,lease);await activateRoot(lease)
  ctx=await boot()
  const sid='session-'+randomUUID(),binding=Object.freeze({engineId:'copilot-sdk',engineContractVersion:1,recoveryId:randomUUID()})
  const path=generationLogPath(join(profile,'sessions-v5'),undefined,sid,5,'none')
  const p=await ctx.sessions.prepareBound(await ctx.sessionPersistence.createNativePublication(buildSessionHeader(sid),binding))
  writer=p.writer;const session=p.session
  const events=[];let disposed=0
  ctx.on('session/event',(s,e)=>{if(s===session)events.push(e)})
  ctx.on('session/disposed',s=>{if(s===session)disposed++})
  const detach=ctx.sessions.enter(session);ctx.sessions.announce(session)
  const admitted=await writer.beginAttempt('dispatch-intent')
  const {permit}=admitted,rev=admitted.scope.revision
  const rows=[{type:'turn/start',seq:0,time:Date.now(),data:{turn:1}}]
  const prefix=await readFile(path)
  await assert.rejects(writer.appendNative({},rev,rows),/PAIR_RECEIPT_/)
  await assert.rejects(writer.appendNative(permit,'stale',rows),/PAIR_RECEIPT_/)
  await assert.rejects(writer.appendNative(permit,rev,[{type:'session/end-seed',seq:0,time:Date.now(),data:{}}]),/PAIR_BOUND_SESSION_EVENT_UNQUALIFIED/)
  assert.deepEqual(await readFile(path),prefix);assert.equal(session.seq,0)
  const fd=await open(path,'r'),inode=(await fd.stat({bigint:true})).ino,proto=Object.getPrototypeOf(fd)
  await fd.close()
  const origWrite=proto.write,origSync=proto.sync
  let count=0
  const entered=Promise.withResolvers(),resume=Promise.withResolvers()
  if(mode==='before-write')proto.write=async function(...args){
    if((await this.stat({bigint:true})).ino===inode){count++;throw Error('synthetic write failure')}
    return origWrite.apply(this,args)
  }
  else proto.sync=async function(...args){
    const result=await origSync.apply(this,args)
    if((await this.stat({bigint:true})).ino===inode){
      count++
      if(mode==='after-fsync')throw Error('synthetic post-fsync uncertainty')
      entered.resolve();await resume.promise
    }
    return result
  }
  try{
    const job=writer.appendNative(permit,rev,rows)
    if(mode==='projection-change'||mode==='deferred-detach'){
      await entered.promise
      assert.equal(session.seq,0);assert.equal(events.length,0)
      if(mode==='projection-change')ctx.sessions.registerMessageProjection({type:'plugin:fixture/c29-other',project:()=>new Map()})
      else detach()
      assert.equal(ctx.sessions.get(sid),session)
      resume.resolve()
    }
    if(mode==='deferred-detach')await job
    else await assert.rejects(job,/PAIR_NATIVE_PUBLICATION_UNCERTAIN/)
  }finally{resume.resolve();proto.write=origWrite;proto.sync=origSync}
  assert.equal(count,1)
  assert.equal(session.seq,mode==='deferred-detach'?1:0)
  assert.equal(events.length,mode==='deferred-detach'?1:0)
  assert.equal(disposed,1);assert.equal(ctx.sessions.get(sid),undefined)
  assert.throws(()=>ctx.sessions.enter(session),/PAIR_BOUND_SESSION_REENTRY_UNQUALIFIED/)
  const durable=await readFile(path)
  assert(durable.subarray(0,prefix.length).equals(prefix))
  assert.equal(durable.length===prefix.length,mode==='before-write')
  await writer.close();writer=undefined;await ctx.fiber.dispose()
  ctx=await boot()
  const cold=await ctx.sessions.prepareBound(await ctx.sessionPersistence.openNativePublication(await ctx.sessionPersistence.resolveOwner(sid),{kind:'v5',id:sid,binding}))
  writer=cold.writer;ctx.sessions.enter(cold.session);ctx.sessions.announce(cold.session)
  assert.equal(cold.session.seq,mode==='before-write'?0:1)
  assert.equal((await writer.receiptProjections()).at(-1).decision.status,'unresolved-no-replay')
  await assert.rejects(writer.beginAttempt('dispatch-intent'),/PAIR_RECEIPT_ACTIVE_ATTEMPT/)
  assert.deepEqual(await readFile(path),durable)
  t.diagnostic(JSON.stringify({mode,published:events.length,coldSeq:cold.session.seq,onePhysicalWriteAttempt:count===1,noReplay:true,foreignAndStaleRejected:true,unsupportedRejected:true}))
 }finally{await writer?.close();await ctx?.fiber.dispose();await lease.release();await rm(root,{recursive:true,force:true})}
})
