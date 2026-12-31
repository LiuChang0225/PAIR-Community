import { test } from 'node:test'
import assert from 'node:assert/strict'
import { randomUUID } from 'node:crypto'
import { join,dirname } from 'node:path'
import { fileURLToPath } from 'node:url'
import { mkdtemp,mkdir,readFile,writeFile,appendFile,symlink,link,unlink,readdir } from 'node:fs/promises'
import { execFile,fork } from 'node:child_process'
import { promisify } from 'node:util'
import { once } from 'node:events'
import { Context } from '@deepseek-ai/cordis'
import * as Jsonl from '@deepseek-ai/dsh-session-persistence-jsonl'
import { buildSessionHeader,SessionSeq } from '@deepseek-ai/dsh-session'
import { eventLines,toHeaderLine,generationLogPath } from '@deepseek-ai/dsh-session-persistence-jsonl/src/format.ts'
import { openV5BodyStore,decodeV5Body,MAX_V5_LOG_BYTES } from './body.mjs'
import { encodeV5Header } from './index.mjs'
const fixture=process.env.PAIR_B21D_FIXTURE_ROOT
assert.ok(fixture)
const id=()=> 'session-'+randomUUID()
const binding=()=>({engineId:'copilot-sdk',engineContractVersion:1,recoveryId:randomUUID()})
const header=(id,cwd)=>({version:4,id,isSeeded:false,createdAt:1,...cwd===undefined?{}:{cwd}})
const row=(type,seq,time,data)=>({type,seq,time,data})
const begin=seq=>row('turn/start',seq,2,{turn:1})
const end=seq=>row('turn/end',seq,3,{turn:1,reason:{kind:'completed'}})
const error=code=>({name:'SessionAuthorityError',code})
const plain=bytes=>Buffer.from(bytes)
const childPath=join(dirname(fileURLToPath(import.meta.url)),'body-child.mjs')
async function setup(){
  const root=await mkdtemp(join(fixture,'body-'))
  await mkdir(join(root,'sessions'))
  await mkdir(join(root,'sessions-v5'))
  const config={profileRoot:root,legacyPersistenceId:JSON.stringify(['jsonl',join(root,'sessions')]),backend:'jsonl',compression:'none'}
  const store=await openV5BodyStore(config)
  const location=h=>generationLogPath(join(root,'sessions-v5'),h.cwd,h.id,5,'none')
  return {root,config,store,location}
}
async function inspectChild(root,id,b){
  const result=await promisify(execFile)(process.execPath,['--experimental-transform-types',childPath,'inspect',root,id,JSON.stringify(b)],{env:process.env,timeout:15000})
  return JSON.parse(result.stdout)
}
async function startChild(mode,root,id,b){
  const child=fork(childPath,[mode,root,id,JSON.stringify(b)],{stdio:['ignore','pipe','pipe','ipc'],execArgv:['--experimental-transform-types'],env:process.env})
  let output='';child.stderr.on('data',v=>{output=(output+v).slice(-4000)})
  let timer
  const exit=once(child,'exit')
  const ready=await Promise.race([once(child,'message').then(x=>x[0]),exit.then(()=>{throw Error('child exited before stage: '+output)}),
    new Promise((_,reject)=>{timer=setTimeout(()=>reject(Error('child stage timeout: '+output)),15000)})])
    .catch(async e=>{child.kill('SIGKILL');await exit.catch(()=>{});throw e}).finally(()=>clearTimeout(timer))
  return {child,ready,exit}
}

test('actual native V4 event codec and handle write full V5 body; independent cold reader and append; V4 stays unchanged',async t=>{
  const {root,store,config,location}=await setup(),h=header(id()),b=binding()
  const ctx=new Context();await ctx.plugin(Jsonl,{root:join(root,'sessions'),compression:'none'})
  const oldId=id()
  try{
    assert.equal(ctx.sessionPersistence.persistenceId,config.legacyPersistenceId)
    const old=await ctx.sessionPersistence.create(buildSessionHeader(oldId))
    try{await old.append([begin(0),end(1)]);await old.flush()}finally{await old.close()}
    const oldPath=(await ctx.sessionPersistence.stat(oldId)).location.path,oldBytes=await readFile(oldPath)
    await assert.rejects(store.inspect(oldId),error('PAIR_SESSION_FORMAT_ROOT_MISMATCH'))
    await assert.rejects(store.create(header(oldId),b),error('PAIR_SESSION_ID_CONFLICT'))
    const w=await store.create(h,b)
    try{
      assert.deepEqual(w.engineBinding,b)
      const empty=await store.inspect(h.id)
      assert.deepEqual(empty.events,[])
      await w.append([begin(0)])
      await w.append([end(1)])
      await w.flush()
      assert.deepEqual((await w.read(0)).events,[begin(0),end(1)])
    }finally{await w.close()}
    const raw=await readFile(location(h)), rows=raw.subarray(raw.indexOf(10)+1)
    assert.deepEqual(rows,Buffer.from(eventLines([begin(0),end(1)])+'\n'))
    const cold=await inspectChild(root,h.id,b)
    assert.deepEqual(cold.events,[begin(0),end(1)]);assert.deepEqual(cold.binding,b);assert.equal(cold.tornTailBytes,0)
    const coldStore=await openV5BodyStore(config)
    const observed=await coldStore.inspect(h.id)
    const second=await coldStore.openWrite(observed,b)
    try{
      assert.deepEqual((await second.read(1,1)).events,[end(1)])
      await second.append([row('turn/start',2,4,{turn:2}),row('turn/end',3,5,{turn:2,reason:{kind:'completed'}})])
    }finally{await second.close()}
    assert.equal((await inspectChild(root,h.id,b)).events.length,4)
    assert.deepEqual(await readFile(oldPath),oldBytes)
    assert.equal((await ctx.sessionPersistence.list()).length,1)
    assert.equal(await ctx.sessionPersistence.stat(h.id),undefined)
    const newest=await readFile(location(h))
    await assert.rejects(ctx.sessionPersistence.open(h.id,'write'))
    const deletion=await ctx.sessionPersistence.reserveDeletion(h.id)
    try{await deletion.delete()}finally{await deletion.release()}
    assert.deepEqual(await readFile(location(h)),newest)
    t.diagnostic(JSON.stringify({physicalVersion:5,eventSchema:4,nativeV4BodyByteParity:true,independentColdRead:true,nativeOldBytesUnchanged:true,nativeOldDeleteCannotReachSibling:true}))
  }finally{await ctx.fiber.dispose()}
})

test('true native write lease blocks other processes and same-id creation across project paths; kernel death releases it',async t=>{
  const {root,store,location}=await setup(),h=header(id()),b=binding()
  const child=await startChild('create',root,h.id,b)
  try{
    assert.equal(child.ready.phase,'held')
    const before=await store.inspect(h.id),raw=await readFile(location(h))
    await assert.rejects(store.openWrite(before,b),error('PAIR_SESSION_ALREADY_OWNED'))
    await assert.rejects(store.create(header(h.id,'/different-project'),binding()),error('PAIR_SESSION_ID_CONFLICT'))
    assert.deepEqual(await readFile(location(h)),raw)
    child.child.kill('SIGKILL');const [,signal]=await child.exit;assert.equal(signal,'SIGKILL')
    const resumed=await store.openWrite(await store.inspect(h.id),b)
    try{await resumed.append([begin(0),end(1)])}finally{await resumed.close()}
    assert.equal((await inspectChild(root,h.id,b)).events.length,2)
    t.diagnostic(JSON.stringify({nativeCrossProcessWriterContention:true,duplicateIdAcrossProject:true,kernelReleasesOnSIGKILL:true}))
  }finally{if(child.child.exitCode===null&&child.child.signalCode===null){child.child.kill('SIGKILL');await child.exit}}
})

test('partial native-handle append killed mid-write, preserve complete rows; explicit under-lease recovery and stale rejection',async t=>{
  const {root,store,location}=await setup(),h=header(id()),b=binding()
  const w=await store.create(h,b);await w.close()
  const prior=await store.inspect(h.id)
  const child=await startChild('interrupt',root,h.id,b)
  try{
    assert.equal(child.ready.phase,'partial')
    child.child.kill('SIGKILL');const [,signal]=await child.exit;assert.equal(signal,'SIGKILL')
    const raw=await readFile(location(h))
    const cold=await inspectChild(root,h.id,b)
    assert.deepEqual(cold.events,[begin(0)]);assert.ok(cold.tornTailBytes>0)
    await assert.rejects(store.openWrite(prior,b,{recoverIncompleteTail:true}),error('PAIR_SESSION_OBSERVATION_CHANGED'))
    const seen=await store.inspect(h.id)
    await assert.rejects(store.openWrite(seen,b),error('PAIR_SESSION_TORN_TAIL_REQUIRES_RECOVERY'))
    assert.deepEqual(await readFile(location(h)),raw)
    const recovery=await store.openWrite(seen,b,{recoverIncompleteTail:true})
    try{
      await assert.rejects(recovery.append([row('unknown-required',1,3,{x:1})]))
      assert.deepEqual(await readFile(location(h)),raw)
      await recovery.append([end(1)])
      await recovery.flush()
    }finally{await recovery.close()}
    const repaired=await inspectChild(root,h.id,b)
    assert.deepEqual(repaired.events,[begin(0),end(1)]);assert.equal(repaired.tornTailBytes,0)
    const final=await readFile(location(h));assert.deepEqual(final.subarray(0,seen.committedBytes),raw.subarray(0,seen.committedBytes))
    t.diagnostic(JSON.stringify({interruptedActualAppend:true,completePrefixPreserved:true,explicitTailRecovery:true,staleWriterRefused:true,validatedBeforeRepair:true}))
  }finally{if(child.child.exitCode===null&&child.child.signalCode===null){child.child.kill('SIGKILL');await child.exit}}
})

test('canonical complete-row corruption, mixed generation/compression, identity and owner failures refuse without writing',async()=>{
  const {root,store,config,location}=await setup(),h=header(id()),b=binding()
  const w=await store.create(h,b);try{await w.append([begin(0),end(1)])}finally{await w.close()}
  const path=location(h),original=await readFile(path)
  const observed=await store.inspect(h.id)
  await assert.rejects(store.openWrite(observed,binding()),error('PAIR_SESSION_OWNER_MISMATCH'))
  await assert.rejects(store.openWrite({...observed},b),error('PAIR_SESSION_OBSERVATION_INVALID'))
  assert.deepEqual(await readFile(path),original)
  for(const invalid of [
    Buffer.concat([original,plain('{bad JSON}\n')]),
    Buffer.concat([original,plain('{"type":"turn/start","seq":2,"seq":2,"time":4,"data":{"turn":2}}\n')]),
    Buffer.concat([original,plain('{"type":"future-required","seq":2,"time":4,"data":{}}\n')]),
    Buffer.concat([original,Buffer.from([0xff,10])]),
  ]){
    await writeFile(path,invalid)
    await assert.rejects(store.inspect(h.id))
    assert.deepEqual(await readFile(path),invalid)
  }
  await writeFile(path,original)
  // A valid native V4 header in the V5 root is still a physical version
  // mismatch, never auto-translated as V5; wrong bound id is equally refused.
  await writeFile(path,Buffer.concat([Buffer.from(JSON.stringify(toHeaderLine(h,0))+'\n'),original.subarray(original.indexOf(10)+1)]))
  await assert.rejects(store.inspect(h.id))
  await writeFile(path,Buffer.concat([encodeV5Header(header(id()),b),original.subarray(original.indexOf(10)+1)]))
  await assert.rejects(store.inspect(h.id),error('PAIR_SESSION_ID_MISMATCH'))
  const {open}=await import('node:fs/promises')
  const sparse=await open(path,'r+');try{await sparse.truncate(MAX_V5_LOG_BYTES+1)}finally{await sparse.close()}
  await assert.rejects(store.inspect(h.id),error('PAIR_SESSION_BODY_TOO_LARGE'))
  await writeFile(path,original)
  for(const [name,code] of [['session.v4.jsonl','PAIR_SESSION_FORMAT_ROOT_MISMATCH'],['session.v6.jsonl','PAIR_SESSION_FORMAT_ROOT_MISMATCH'],['session.v5.jsonl.zstd','PAIR_SESSION_COMPRESSION_UNSUPPORTED']]){
    const other=join(dirname(path),name);await writeFile(other,'synthetic')
    await assert.rejects(store.inspect(h.id),error(code));assert.deepEqual(await readFile(other),plain('synthetic'));await unlink(other)
  }
  const legacy=join(root,'sessions','_no-cwd');await mkdir(legacy);await mkdir(join(legacy,h.id.toUpperCase()))
  await assert.rejects(store.inspect(h.id),error('PAIR_SESSION_ID_CONFLICT'))
  assert.deepEqual(await readFile(path),original)
  await assert.rejects(openV5BodyStore({...config,compression:'zstd'}),error('PAIR_SESSION_COMPRESSION_UNSUPPORTED'))
  await assert.rejects(openV5BodyStore({...config,backend:'sqlite'}),error('PAIR_SESSION_BACKEND_UNSUPPORTED'))
  await assert.rejects(openV5BodyStore({...config,legacyPersistenceId:'custom'}),error('PAIR_SESSION_BACKEND_UNSUPPORTED'))
})

test('physical path and alias checks refuse unknown candidates; partial create preserved, no auto recreate or deletion',async()=>{
  const {root,store,location}=await setup(),h=header(id()),b=binding()
  const w=await store.create(h,b);await w.close()
  const path=location(h),original=await readFile(path)
  const other=join(root,'other-hardlink');await link(path,other)
  await assert.rejects(store.inspect(h.id),error('PAIR_SESSION_STORAGE_CHANGED'));await unlink(other)
  const missing=header(id()),dir=dirname(location(missing));await mkdir(dir)
  await assert.rejects(store.inspect(missing.id),error('PAIR_SESSION_BODY_INCOMPLETE'))
  await assert.rejects(store.create(missing,b),error('PAIR_SESSION_ID_CONFLICT'))
  assert.deepEqual(await readdir(dir),[])
  const alias=join(root,'sessions-v5','bad-project');await symlink(join(root,'sessions'),alias)
  await assert.rejects(store.inspect(h.id),error('PAIR_SESSION_PATH_UNQUALIFIED'))
  assert.deepEqual(await readFile(path),original)
})

test('canonical native full turn preserves user/assistant streamed content and tool-private receipt meta exactly across cold reopen',async t=>{
  const {root,store,location}=await setup(),h=header(id(),root),b={...binding(),engineId:'pi'}
  const text=value=>({type:'text',text:value})
  const toolCall={type:'tool-call',id:'synthetic-receipt',name:'fixture_read',arguments:'{"kind":"fixture-only"}'}
  const user={id:randomUUID(),role:'user',source:{kind:'user'},content:[text('问题与 evidence')]}
  const assistant={id:randomUUID(),role:'assistant',source:{kind:'model',provider:'fixture',model:'fixture'},content:[toolCall]}
  const tool={id:randomUUID(),role:'tool',source:{kind:'tool',callId:toolCall.id},toolCallId:toolCall.id,isError:false,content:[text('synthetic result')]}
  const final={id:randomUUID(),role:'assistant',source:{kind:'model',provider:'fixture',model:'fixture'},content:[text('答复与 evidence')]}
  const surface=(type,seq,time,data,sourceEventSeqs)=>({...row(type,seq,time,data),surfaceOp:'append',...(sourceEventSeqs?{sourceEventSeqs}:{})})
  const events=[
    row('turn/start',0,1,{turn:1}),
    surface('user/message',1,2,user),
    row('step/start',2,3,{turn:1,step:1}),
    surface('assistant/message',3,5,{turn:1,step:1,message:assistant,stream:[
      {type:'tool-call-chunks',time0:4,index:0,id:toolCall.id,name:toolCall.name,dt:[],args:[toolCall.arguments]},
      {type:'chunk',time:5,chunk:{type:'finish',reason:{kind:'tool-calls'}}},
    ]}),
    row('tool/call',4,6,{turn:1,step:1,callId:toolCall.id,name:toolCall.name,arguments:toolCall.arguments}),
    surface('tool/result',5,7,{turn:1,step:1,message:tool,meta:{fixture:'proof',detailedContent:{text:'keep exact detail',items:[1,2]}}},[4]),
    row('step/end',6,8,{turn:1,step:1}),
    row('step/start',7,9,{turn:1,step:2}),
    surface('assistant/message',8,12,{turn:1,step:2,message:final,stream:[
      {type:'text-chunks',time0:10,index:0,dt:[1],texts:['答复与 ','evidence']},
      {type:'chunk',time:12,chunk:{type:'finish',reason:{kind:'stop'}}},
    ]}),
    row('step/end',9,13,{turn:1,step:2}),
    row('turn/end',10,14,{turn:1,reason:{kind:'completed'}}),
  ]
  const w=await store.create(h,b)
  try{
    const first=w.append(events.slice(0,5))
    const second=w.append(events.slice(5))
    await Promise.all([first,second])
    await w.flush()
    const a=await w.read(0);assert.deepEqual(a.events,events);assert.ok(Object.isFrozen(a.events[5].data.meta.detailedContent))
  }finally{await w.close()}
  const raw=await readFile(location(h))
  assert.deepEqual(raw.subarray(raw.indexOf(10)+1),Buffer.from(eventLines(events)+'\n'))
  const cold=await inspectChild(root,h.id,b)
  assert.deepEqual(cold.events,events);assert.deepEqual(cold.binding,b)
  t.diagnostic(JSON.stringify({nativeLogicalEvents:events.length,toolReceiptMetaRetained:true,streamChunkBoundariesRetained:true,nativeQueuedAppends:true,engine:'pi'}))
})

test('canceled append and unsupported inherited seed leave body byte-identical; uncertain write must reopen, never replay',async()=>{
  const {root,store,location}=await setup(),h=header(id()),b=binding()
  const w=await store.create(h,b)
  const raw=await readFile(location(h))
  try{
    const ac=new AbortController();ac.abort()
    await assert.rejects(w.append([begin(0)],{signal:ac.signal}),error('PAIR_SESSION_CANCELLED'))
    await assert.rejects(w.append([{type:'session/end-seed',seq:0,time:1,data:{inherited:true}}]))
    assert.deepEqual(await readFile(location(h)),raw)
    // Fail actual physical write after one complete record landed. No user
    // action has been executed. This tests the host log's ambiguous boundary.
    const {open}=await import('node:fs/promises')
    const fh=await open(location(h),'r'),inode=(await fh.stat({bigint:true})).ino
    const proto=Object.getPrototypeOf(fh),original=proto.write;await fh.close()
    let entered,release,timer
    const reached=new Promise(resolve=>entered=resolve)
    const gate=new Promise(resolve=>release=resolve)
    proto.write=async function(buffer,offset,length,position){
      if((await this.stat({bigint:true})).ino===inode&&buffer instanceof Uint8Array){
        await original.call(this,buffer,offset,length,position)
        await this.sync()
        entered();await gate
        throw Error('synthetic post-write failure')
      }
      return original.call(this,buffer,offset,length,position)
    }
    try{
      const failed=assert.rejects(w.append([begin(0)]),error('PAIR_SESSION_APPEND_UNCERTAIN'))
      await Promise.race([reached,new Promise((_,reject)=>{timer=setTimeout(()=>reject(Error('write fixture deadline')),15000)})])
      const flush=assert.rejects(w.flush(),error('PAIR_SESSION_APPEND_UNCERTAIN'))
      const empty=assert.rejects(w.append([]),error('PAIR_SESSION_APPEND_UNCERTAIN'))
      release();await Promise.all([failed,flush,empty])
    }finally{clearTimeout(timer);release();proto.write=original}
    await assert.rejects(w.append([begin(0)]),error('PAIR_SESSION_APPEND_UNCERTAIN'))
    await assert.rejects(w.flush(),error('PAIR_SESSION_APPEND_UNCERTAIN'))
  }finally{await w.close()}
  const current=await store.inspect(h.id)
  assert.deepEqual(current.events,[begin(0)])
  assert.deepEqual((await inspectChild(root,h.id,b)).events,[begin(0)])
  const resumed=await store.openWrite(current,b)
  try{await resumed.append([end(1)])}finally{await resumed.close()}
  assert.deepEqual((await inspectChild(root,h.id,b)).events,[begin(0),end(1)])
})

test('hard stop before physical header publication; creation gate excludes competing project ID claim and preserves incomplete candidate',async t=>{
  const {root,store,location}=await setup(),h=header(id()),b=binding()
  const child=await startChild('create-pending',root,h.id,b)
  try{
    assert.equal(child.ready.phase,'before-publish')
    await assert.rejects(store.create(header(h.id,'/another-project'),binding()),error('PAIR_SESSION_ALREADY_OWNED'))
    await assert.rejects(store.inspect(h.id),error('PAIR_SESSION_BODY_INCOMPLETE'))
    const before=(await readdir(dirname(location(h)))).sort()
    assert.ok(before.some(name=>name.startsWith('.pair-v5-publish-')))
    child.child.kill('SIGKILL');const [,signal]=await child.exit;assert.equal(signal,'SIGKILL')
    await assert.rejects(store.create(header(h.id,'/another-project'),binding()),error('PAIR_SESSION_ID_CONFLICT'))
    await assert.rejects(store.inspect(h.id),error('PAIR_SESSION_BODY_INCOMPLETE'))
    assert.deepEqual((await readdir(dirname(location(h)))).sort(),before)
    t.diagnostic(JSON.stringify({actualCreationGateContention:true,hardStopBeforeHeaderPublication:true,incompleteClaimPreserved:true}))
  }finally{if(child.child.exitCode===null&&child.child.signalCode===null){child.child.kill('SIGKILL');await child.exit}}
})

test('queued flush and empty/nonempty append reject an earlier uncertain physical write; prior durable acknowledgments stay valid',async t=>{
  const {root,store,location}=await setup(),h=header(id()),b=binding()
  const w=await store.create(h,b)
  const {open}=await import('node:fs/promises')
  const fh=await open(location(h),'r'),inode=(await fh.stat({bigint:true})).ino
  const proto=Object.getPrototypeOf(fh),original=proto.write,originalRead=proto.read;await fh.close()
  let entered,release,readEntered,readRelease
  const readReached=new Promise(resolve=>readEntered=resolve),readGate=new Promise(resolve=>readRelease=resolve)
  const reached=new Promise(resolve=>entered=resolve)
  const gate=new Promise(resolve=>release=resolve)
  const result=p=>Promise.resolve(p).then(()=>({settled:'fulfilled'}),e=>({settled:'rejected',code:e.code}))
  let physicalWrites=0,timeout
  try{
    // Intercept the second actual physical write, after the first append
    // committed normally. Preserve that first acknowledgement even if a
    // later batch is uncertain. Do not change the product IO implementation.
    proto.write=async function(buffer,offset,length,position){
      if((await this.stat({bigint:true})).ino===inode&&buffer instanceof Uint8Array){
        physicalWrites++
        if(physicalWrites===2){
          await original.call(this,buffer,offset,length,position)
          await this.sync()
          entered()
          await gate
          throw Error('synthetic queued post-write failure')
        }
      }
      return original.call(this,buffer,offset,length,position)
    }
    const prior=result(w.append([begin(0)]))
    const priorBarrier=result(w.flush())
    const uncertain=result(w.append([end(1)]))
    await Promise.race([reached,new Promise((_,reject)=>{timeout=setTimeout(()=>reject(Error('write fixture deadline')),15000)})])
    clearTimeout(timeout)
    const queuedFlush=result(w.flush())
    const emptyAppend=result(w.append([]))
    // Native cursor remains at the prior successful row after uncertainty:
    // both the retry-shaped seq and the advancing seq must refuse. Neither
    // queued task may append another byte or get a successful acknowledgment.
    const sameSeq=result(w.append([end(1)]))
    const nextSeq=result(w.append([row('turn/start',2,4,{turn:2})]))
    // The writer read is not a queued mutation. Hold the actual read call
    // across the uncertain write's rejection; its old observation/error must
    // not escape as a successful writer read or retryable revision failure.
    proto.read=async function(...args){
      if((await this.stat({bigint:true})).ino===inode){
        const r=await originalRead.call(this,...args)
        readEntered();await readGate
        return r
      }
      return originalRead.call(this,...args)
    }
    const pendingRead=result(w.read(0))
    await Promise.race([readReached,new Promise((_,reject)=>{timeout=setTimeout(()=>reject(Error('read fixture deadline')),15000)})])
    clearTimeout(timeout)
    release()
    const failed={settled:'rejected',code:'PAIR_SESSION_APPEND_UNCERTAIN'}
    assert.deepEqual(await uncertain,failed)
    readRelease()
    assert.deepEqual(await Promise.all([prior,priorBarrier,uncertain,queuedFlush,emptyAppend,sameSeq,nextSeq,pendingRead]),[
      {settled:'fulfilled'},{settled:'fulfilled'},failed,failed,failed,failed,failed,failed,
    ])
    await assert.rejects(w.flush(),error('PAIR_SESSION_APPEND_UNCERTAIN'))
    assert.equal(physicalWrites,2)
  }finally{clearTimeout(timeout);release();readRelease();proto.write=original;proto.read=originalRead;await w.close()}
  const cold=await inspectChild(root,h.id,b)
  assert.deepEqual(cold.events,[begin(0),end(1)])
  assert.equal(cold.tornTailBytes,0)
  // Close really released the native lease; cold inspection is the sole
  // authority for the durable prefix, not retrying the ambiguous batch.
  const resumed=await store.openWrite(await store.inspect(h.id),b)
  try{await resumed.append([row('turn/start',2,4,{turn:2})])}finally{await resumed.close()}
  t.diagnostic(JSON.stringify({priorAppendAndFlushAcknowledged:true,queuedPoisonedBarriersRejected:true,queuedNonemptyAppendsRejected:true,inFlightWriterReadRejected:true,physicalWritesBeforeRecovery:2,coldRowsBeforeRecovery:2}))
})
