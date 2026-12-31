import {test} from 'node:test'
import assert from 'node:assert/strict'
import {mkdtemp,mkdir,readFile,stat,readdir,writeFile,rename} from 'node:fs/promises'
import {join,basename} from 'node:path'
import {randomUUID} from 'node:crypto'
import {fork} from 'node:child_process'
import {fileURLToPath} from 'node:url'
import {once} from 'node:events'
import {Context} from '@deepseek-ai/cordis'
import {buildSessionHeader} from '@deepseek-ai/dsh-session'
import Storage from '@deepseek-ai/dsh-storage'
import { generationLogPath } from '@deepseek-ai/dsh-session-persistence-jsonl/src/format.ts'
import {acquireMetadataLease,assertCompatibleMetadataProfile,stageVersionedSessionRoot,commitVersionedSessionRoot,mountVersionedSessionOwner,mountSessionMetadataBackend} from './index.mjs'
import {persistence,storageAndWorkspace,seedLegacy,id} from './native-fixture.mjs'
import {activateMetadata,activateRoot,ownerContext} from './owner-fixture.mjs'
const scratch=process.env.PAIR_B21E_FIXTURE_ROOT
assert.ok(scratch)
const code=code=>({code})
const make=()=>mkdtemp(join(scratch,'owner-'))
const oldMeta=root=>join(root,'storages','workspace.json')
const newMeta=root=>join(root,'storages-session-v5','workspace.json')
const marker=root=>join(root,'.pair-session-owner-v5.active.json')
const intent=root=>join(root,'.pair-session-owner-v5.intent.json')
const b=()=>({engineId:'copilot-sdk',engineContractVersion:1,recoveryId:randomUUID()})
const start=(seq=0)=>({type:'turn/start',seq,time:2,data:{turn:1}})
const end=(seq=1)=>({type:'turn/end',seq,time:3,data:{turn:1,reason:{kind:'completed'}}})
const expectedV5=(id,binding)=>({kind:'v5',id,binding})
const expectedOld=id=>({kind:'legacy-v4-pi-only',id})
async function fixture(){
  const root=await make(),seed=await seedLegacy(root),lease=await acquireMetadataLease(root)
  try{await activateMetadata(root,lease);await activateRoot(lease)}
  finally{await lease.release()}
  return {root,seed}
}
async function child(mode,root,id='',binding={}){
  const child=fork(fileURLToPath(new URL('./owner-child.mjs',import.meta.url)),[mode,basename(root),id,JSON.stringify(binding)],{stdio:['ignore','pipe','pipe','ipc'],execArgv:['--experimental-transform-types']})
  let output='',timer
  child.stderr.on('data',v=>{output=(output+v).slice(-4000)})
  const exit=once(child,'exit')
  const message=await Promise.race([
    once(child,'message').then(x=>x[0]),exit.then(()=>{throw Error('child exited '+output)}),
    new Promise((_,reject)=>{timer=setTimeout(()=>reject(Error('child timeout '+output)),15000)})
  ]).catch(async e=>{child.kill('SIGKILL');await exit.catch(()=>{});throw e}).finally(()=>clearTimeout(timer))
  return {child,message,exit}
}
async function kill(c){if(c.child.exitCode===null&&c.child.signalCode===null)c.child.kill('SIGKILL');return c.exit}
function snapshotEvents(data){return data.snapshotEvents()}
test('one actual Cordis logical owner + native WorkspaceRegistry, both physical generations, typed admission, native legacy delete; V5 delete refuses',async t=>{
  const {root,seed}=await fixture(),oldWorkspace=await readFile(oldMeta(root)),oldLogs=await Promise.all(seed.paths.map(p=>readFile(p)))
  const sid=id(),binding=b(),header=buildSessionHeader(sid,{cwd:join(root,'project')})
  let lease=await acquireMetadataLease(root),ctx=await ownerContext(root,lease)
  const v5Path=generationLogPath(join(root,'sessions-v5'),header.cwd,sid,5,'none')
  try{
    const owner=ctx.sessionPersistence,reg=ctx.workspaceRegistry,ws=reg.get(seed.workspace)
    assert.equal(owner.persistenceId,JSON.stringify(['pair-versioned-jsonl-v4-v5',root]))
    assert.deepEqual(ws.sessionIds,[seed.ids[1],seed.ids[0]])
    const old=await owner.resolveOwner(seed.ids[0])
    assert.deepEqual(old.owner,{kind:'legacy-v4',id:seed.ids[0]})
    await assert.rejects(owner.openOwnedWriter(old,expectedV5(seed.ids[0],binding)),code('PAIR_SESSION_OWNER_MISMATCH'))
    const owned=await owner.createOwnedV5(header,binding)
    assert.deepEqual(owned.owner,expectedV5(sid,binding))
    try{await owned.handle.append([start(),end()]);await owned.handle.flush()}
    finally{await owned.handle.close()}
    assert.deepEqual((await owner.list()).map(x=>x.header.id).sort(),[...seed.ids,sid].sort())
    await assert.rejects(owner.create(buildSessionHeader(sid)),code('PAIR_SESSION_ID_CONFLICT'))
    await assert.rejects(owner.createOwnedV5(buildSessionHeader(seed.ids[0]),binding),code('PAIR_SESSION_ID_CONFLICT'))
    const observed=await owner.resolveOwner(sid)
    assert.deepEqual(observed.owner,expectedV5(sid,binding))
    await assert.rejects(owner.open(sid,'write'),code('PAIR_SESSION_V5_TYPED_ADMISSION_REQUIRED'))
    await assert.rejects(ctx.sessionData.open(sid,{mode:'write'}),code('PAIR_SESSION_V5_TYPED_ADMISSION_REQUIRED'))
    await assert.rejects(owner.openOwnedWriter({...observed},expectedV5(sid,binding)),code('PAIR_SESSION_OBSERVATION_INVALID'))
    await assert.rejects(owner.openOwnedWriter(observed,expectedV5(sid,b())),code('PAIR_SESSION_OWNER_MISMATCH'))
    await assert.rejects(owner.openOwnedWriter(observed,expectedV5(sid,{...binding,engineContractVersion:2})),code('PAIR_SESSION_OWNER_MISMATCH'))
    const invalidId=id()
    await assert.rejects(owner.createOwnedV5(buildSessionHeader(invalidId),{...binding,engineContractVersion:2}),code('PAIR_SESSION_ENGINE_UNSUPPORTED'))
    await assert.rejects(owner.create({...buildSessionHeader(invalidId),parentSession:sid,isSeeded:true}),code('PAIR_SESSION_V5_DERIVATION_UNQUALIFIED'))
    assert.equal(await owner.stat(invalidId),undefined)
    await assert.rejects(owner.openOwnedWriter(observed,expectedV5(id(),binding)),code('PAIR_SESSION_OWNER_MISMATCH'))
    const data=await ctx.sessionData.open(sid,{mode:'read'})
    try{assert.deepEqual(snapshotEvents(data),[start(),end()])}finally{await data.close()}
    const writer=await owner.openOwnedWriter(observed,expectedV5(sid,binding))
    const secondTurn=[{type:'turn/start',seq:2,time:4,data:{turn:2}},{type:'turn/end',seq:3,time:5,data:{turn:2,reason:{kind:'completed'}}}]
    try{await writer.handle.append(secondTurn);await owner.flush()}
    finally{await writer.handle.close()}
    await assert.rejects(owner.openOwnedWriter(observed,expectedV5(sid,binding)),code('PAIR_SESSION_OBSERVATION_CHANGED'))
    await ws.attachSession(sid);await reg.pinSession(sid)
    assert.ok(ws.sessionIds.includes(sid));assert.ok(reg.pinnedSessionIds.includes(sid))
    await ws.setTitle('combined authority')
    await assert.rejects(reg.deleteSession(sid),code('PAIR_SESSION_V5_DELETE_UNQUALIFIED'))
    assert.ok(ws.sessionIds.includes(sid))
    assert.deepEqual(await readFile(oldMeta(root)),oldWorkspace)
    for(let i=0;i<seed.paths.length;i++)assert.deepEqual(await readFile(seed.paths[i]),oldLogs[i])
    await assert.rejects(lease.release(),code('PAIR_METADATA_LEASE_IN_USE'))
  }finally{await ctx.fiber.dispose();await lease.release()}
  const durableV5=await readFile(v5Path)
  lease=await acquireMetadataLease(root);ctx=await ownerContext(root,lease)
  try{
    const owner=ctx.sessionPersistence,reg=ctx.workspaceRegistry,ws=reg.get(seed.workspace)
    assert.equal(ws.title,'combined authority');assert.equal(ws.defaultEnvironmentId,seed.environment)
    assert.ok(ws.sessionIds.includes(sid));assert.ok(reg.pinnedSessionIds.includes(sid))
    const obs=await owner.resolveOwner(sid)
    assert.deepEqual(obs.owner,expectedV5(sid,binding))
    const ro=await owner.open(sid,'read');try{assert.equal((await ro.read()).events.length,4)}finally{await ro.close()}
    const old=await owner.resolveOwner(seed.ids[0])
    const writer=await owner.openOwnedWriter(old,expectedOld(seed.ids[0]))
    try{assert.equal((await writer.handle.read()).events.length,1)}finally{await writer.handle.close()}
    const lock=await child('legacy-lock',root,seed.ids[0])
    try{await assert.rejects(owner.openOwnedWriter(await owner.resolveOwner(seed.ids[0]),expectedOld(seed.ids[0])))}
    finally{const [,signal]=await kill(lock);assert.equal(signal,'SIGKILL')}
    const writer2=await owner.openOwnedWriter(await owner.resolveOwner(seed.ids[0]),expectedOld(seed.ids[0]));await writer2.handle.close()
    assert.deepEqual(await reg.deleteSession(seed.ids[1]),[seed.ids[1]])
    assert.equal(await owner.stat(seed.ids[1]),undefined)
    assert.ok(!ws.sessionIds.includes(seed.ids[1]))
    assert.ok(ws.sessionIds.includes(sid));assert.deepEqual(await readFile(v5Path),durableV5)
    assert.deepEqual(await readFile(seed.paths[0]),oldLogs[0]);assert.deepEqual(await readFile(oldMeta(root)),oldWorkspace)
  }finally{await ctx.fiber.dispose();await lease.release()}
  t.diagnostic(JSON.stringify({oneVisibleNativeOwner:true,nativeRegistryBothFormats:true,nativeSessionDataReadV5:true,typedV5NoUntypedWrite:true,nativeOldLockCrossProcess:true,nativeV4Delete:true,v5DeleteRefuses:true,metadataColdMembership:true}))
})

test('real child dies after owner-root stage, same activation recovered; real child dies after durable V5 root claim before attach',async t=>{
  const root=await make(),seed=await seedLegacy(root),before=await readFile(oldMeta(root))
  let lease=await acquireMetadataLease(root),activation
  try{activation=await activateMetadata(root,lease)}finally{await lease.release()}
  const staged=await child('root-stage',root)
  try{
    assert.equal(staged.message.activationId,activation.activationId)
    await assert.rejects(acquireMetadataLease(root),code('PAIR_METADATA_LEASE_BUSY'))
    await assert.rejects(stat(marker(root)),{code:'ENOENT'})
    assert.ok(await stat(intent(root)))
    assert.deepEqual(await readdir(join(root,'sessions-v5')),[])
  }finally{const [,signal]=await kill(staged);assert.equal(signal,'SIGKILL')}
  lease=await acquireMetadataLease(root)
  try{
    const ctx=new Context()
    try{await assert.rejects(mountVersionedSessionOwner(ctx,lease),code('PAIR_METADATA_OWNER_ACTIVATION_PENDING'))}finally{await ctx.fiber.dispose()}
    const again=await stageVersionedSessionRoot(lease)
    assert.equal(again.resuming,true);assert.equal(again.activationId,activation.activationId)
    await commitVersionedSessionRoot(lease,again)
  }finally{await lease.release()}
  const markerBytes=await readFile(marker(root)),targetBytes=await readFile(newMeta(root))
  const sid=id(),binding=b(),durable=await child('durable-unassigned',root,sid,binding)
  try{
    assert.deepEqual(durable.message.owner,expectedV5(sid,binding))
    await assert.rejects(acquireMetadataLease(root),code('PAIR_METADATA_LEASE_BUSY'))
  }finally{const [,signal]=await kill(durable);assert.equal(signal,'SIGKILL')}
  lease=await acquireMetadataLease(root);const ctx=await ownerContext(root,lease)
  try{
    const owner=ctx.sessionPersistence,reg=ctx.workspaceRegistry,ws=reg.get(seed.workspace)
    assert.deepEqual((await owner.resolveOwner(sid)).owner,expectedV5(sid,binding))
    const reader=await owner.open(sid,'read')
    try{assert.deepEqual((await reader.read()).events,[])}finally{await reader.close()}
    assert.ok(!ws.sessionIds.includes(sid))
    assert.deepEqual(await readFile(newMeta(root)),targetBytes)
    assert.deepEqual(await readFile(marker(root)),markerBytes)
    assert.deepEqual(await readFile(oldMeta(root)),before)
    assert.ok((await owner.list()).some(x=>x.header.id===sid))
    await assert.rejects(owner.createOwnedV5(buildSessionHeader(sid),binding),code('PAIR_SESSION_ID_CONFLICT'))
  }finally{await ctx.fiber.dispose();await lease.release()}
  t.diagnostic(JSON.stringify({rootStageRealSIGKILL:true,sameActivationIdentityRecovered:true,rootMarkerLast:true,durableV5BeforeAttachSIGKILL:true,unassignedVisibleNoAutoAdopt:true,metadataByteIdentical:true}))
})

test('default guard still refuses V5, old direct duplicate and missing V4 reference refuse before native Registry can prune',async()=>{
  const {root,seed}=await fixture(),sid=id(),binding=b(),header=buildSessionHeader(sid)
  await assert.rejects(assertCompatibleMetadataProfile(root,5),code('PAIR_METADATA_V5_WRITER_UNSUPPORTED'))
  let lease=await acquireMetadataLease(root),ctx=await ownerContext(root,lease)
  try{const w=await ctx.sessionPersistence.createOwnedV5(header,binding);await w.handle.close();await ctx.workspaceRegistry.get(seed.workspace).attachSession(sid)}
  finally{await ctx.fiber.dispose();await lease.release()}
  const newBytes=await readFile(newMeta(root)),v5Path=generationLogPath(join(root,'sessions-v5'),undefined,sid,5,'none'),v5Bytes=await readFile(v5Path)
  // Previously shipped old binary does not honor new metadata/profile lease.
  // Sequential native fixture only: can create same ID in legacy root.
  const old=await persistence(root)
  try{const w=await old.sessionPersistence.create(header);await w.flush();await w.close()}
  finally{await old.fiber.dispose()}
  lease=await acquireMetadataLease(root);ctx=new Context()
  try{
    await assert.rejects(mountVersionedSessionOwner(ctx,lease),code('PAIR_METADATA_INVENTORY_UNQUALIFIED'))
    if(ctx.get('sessionPersistence'))await assert.rejects(ctx.sessionPersistence.createOwnedV5(buildSessionHeader(id()),b()),code('PAIR_SESSION_OWNER_CLOSED'))
    assert.equal(ctx.get('workspaceRegistry'),undefined)
  }finally{await ctx.fiber.dispose();await lease.release()}
  assert.deepEqual(await readFile(newMeta(root)),newBytes);assert.deepEqual(await readFile(v5Path),v5Bytes)
  const old2=await persistence(root)
  try{
    const d=await old2.sessionPersistence.reserveDeletion(sid);await d.delete()
    const missing=await old2.sessionPersistence.reserveDeletion(seed.ids[0]);await missing.delete()
  }finally{await old2.fiber.dispose()}
  lease=await acquireMetadataLease(root);ctx=new Context()
  try{
    await assert.rejects(mountVersionedSessionOwner(ctx,lease),code('PAIR_METADATA_SESSION_REFERENCE_MISSING'))
    // Recreating the missing old ID into the new root would silently inherit
    // its stale metadata. A failed owner preflight never gives write access.
    if(ctx.get('sessionPersistence')){
      await assert.rejects(ctx.sessionPersistence.createOwnedV5(buildSessionHeader(seed.ids[0]),b()),code('PAIR_SESSION_OWNER_CLOSED'))
      await assert.rejects(ctx.sessionPersistence.create(buildSessionHeader(seed.ids[0])),code('PAIR_SESSION_OWNER_CLOSED'))
    }
    assert.equal(ctx.get('workspaceRegistry'),undefined)
  }finally{await ctx.fiber.dispose();await lease.release()}
  assert.deepEqual(await readFile(newMeta(root)),newBytes);assert.deepEqual(await readFile(v5Path),v5Bytes)
})

test('foreign existing V5 root, stale root marker and metadata mount order refuse without recreate',async()=>{
  const root=await make();await seedLegacy(root)
  let lease=await acquireMetadataLease(root)
  try{
    await activateMetadata(root,lease)
    await mkdir(join(root,'sessions-v5'))
    await assert.rejects(stageVersionedSessionRoot(lease),code('PAIR_METADATA_OWNER_ACTIVATION_INVALID'))
    await assert.rejects(stat(intent(root)),{code:'ENOENT'})
  }finally{await lease.release()}
  const fresh=await fixture(),oldMarker=await readFile(marker(fresh.root))
  await rename(join(fresh.root,'sessions-v5'),join(fresh.root,'displaced-fixture-root'))
  await mkdir(join(fresh.root,'sessions-v5'))
  lease=await acquireMetadataLease(fresh.root);const ctx=new Context()
  try{
    await assert.rejects(mountVersionedSessionOwner(ctx,lease),code('PAIR_METADATA_OWNER_ACTIVATION_INVALID'))
    await assert.rejects(stageVersionedSessionRoot(lease),code('PAIR_METADATA_OWNER_ACTIVATION_INVALID'))
    assert.deepEqual(await readFile(marker(fresh.root)),oldMarker)
  }finally{await ctx.fiber.dispose();await lease.release()}
})

test('actual native live legacy SessionStore events retain old writer route through isolated native backend',async t=>{
  const {root,seed}=await fixture(),sid=id()
  const lease=await acquireMetadataLease(root),ctx=await ownerContext(root,lease)
  try{
    // Actual native SessionData -> SessionStore enter + announce -> original
    // JSONL tracker session/event -> session/flush. No Agent/model call.
    const data=await ctx.sessionData.create(buildSessionHeader(sid))
    const session=ctx.sessions.prepare(data,{mode:'create'}),leave=ctx.sessions.enter(session)
    try{
      ctx.sessions.announce(session)
      session.append('turn/start',{turn:1})
      session.append('turn/end',{turn:1,reason:{kind:'completed'}})
      assert.equal(await ctx.sessions.flush(session),true)
      const expected=session.data.snapshotEvents()
      const read=await ctx.sessionPersistence.open(sid,'read')
      try{assert.deepEqual((await read.read()).events,expected)}
      finally{await read.close()}
      assert.deepEqual((await ctx.sessionPersistence.resolveOwner(sid)).owner,{kind:'legacy-v4',id:sid})
    }finally{leave();await data.close()}
    const workspace=ctx.workspaceRegistry.get(seed.workspace)
    await workspace.attachSession(sid)
    const reservation=await ctx.sessionPersistence.reserveDeletion(sid)
    try{
      await assert.rejects(ctx.sessionPersistence.createOwnedV5(buildSessionHeader(sid),b()),code('PAIR_SESSION_ID_CONFLICT'))
      await assert.rejects(ctx.sessionPersistence.create(buildSessionHeader(sid)),code('PAIR_SESSION_ID_CONFLICT'))
    }finally{await reservation.release()}
    assert.ok(workspace.sessionIds.includes(sid))
    // No delete attempt: native reservation releases normally, existing
    // typed writer can reacquire the real kernel lock.
    const resumed=await ctx.sessionPersistence.openOwnedWriter(await ctx.sessionPersistence.resolveOwner(sid),expectedOld(sid))
    await resumed.handle.close()
  }finally{await ctx.fiber.dispose();await lease.release()}
  const again=await acquireMetadataLease(root),cold=await ownerContext(root,again)
  try{
    const w=cold.workspaceRegistry.get(seed.workspace);assert.ok(w.sessionIds.includes(sid))
    const read=await cold.sessionPersistence.open(sid,'read')
    try{assert.deepEqual((await read.read()).events.map(e=>e.type),['turn/start','turn/end'])}finally{await read.close()}
  }finally{await cold.fiber.dispose();await again.release()}
  t.diagnostic(JSON.stringify({actualSessionDataAndStoreLiveLegacy:true,actualNativeTrackerFlush:true,legacyDeletionClaimBlocksCrossRootCreate:true,coldLegacyMembership:true}))
})

test('pending native legacy creation and mutable caller input cannot redirect cross-root ownership',async()=>{
  const {root}=await fixture(),lease=await acquireMetadataLease(root),ctx=await ownerContext(root,lease)
  try{
    const owner=ctx.sessionPersistence,pendingId=id(),newId=id(),pending=await owner.create(buildSessionHeader(pendingId))
    try{
      assert.equal((await owner.stat(pendingId)).location,undefined,'native lazy V4 create retained')
      await assert.rejects(owner.createOwnedV5(buildSessionHeader(pendingId),b()),code('PAIR_SESSION_ID_CONFLICT'))
      const header=buildSessionHeader(newId),ownerBinding=b(),savedBinding={...ownerBinding}
      const creation=owner.createOwnedV5(header,ownerBinding)
      header.id=pendingId;ownerBinding.recoveryId=randomUUID()
      const created=await creation
      try{assert.deepEqual(created.owner,expectedV5(newId,savedBinding))}
      finally{await created.handle.close()}
      const obs=await owner.resolveOwner(newId),expected=expectedV5(newId,savedBinding)
      const reopening=owner.openOwnedWriter(obs,expected)
      expected.id=pendingId
      const reopened=await reopening
      try{assert.deepEqual(reopened.owner,expectedV5(newId,savedBinding))}finally{await reopened.handle.close()}
      await pending.flush()
    }finally{await pending.close()}
    assert.deepEqual((await owner.resolveOwner(pendingId)).owner,{kind:'legacy-v4',id:pendingId})
    const legacyNew=id(),mutable=buildSessionHeader(legacyNew)
    const creation=owner.create(mutable);mutable.id=newId
    const legacy=await creation
    try{assert.equal(legacy.id,legacyNew);await legacy.flush()}finally{await legacy.close()}
  }finally{await ctx.fiber.dispose();await lease.release()}
})

test('unreadable complete V5 row and incomplete candidate block original metadata/Registry mount; owner-only scope retains real profile lease',async()=>{
  const {root,seed}=await fixture(),sid=id(),header=buildSessionHeader(sid),binding=b()
  let lease=await acquireMetadataLease(root),ctx=await ownerContext(root,lease,{workspace:false})
  try{
    const w=await ctx.sessionPersistence.createOwnedV5(header,binding)
    try{await w.handle.append([start(),end()])}finally{await w.handle.close()}
    await assert.rejects(lease.release(),code('PAIR_METADATA_LEASE_IN_USE'))
  }finally{await ctx.fiber.dispose();await lease.release()}
  const p=generationLogPath(join(root,'sessions-v5'),undefined,sid,5,'none'),old=await readFile(p),metadata=await readFile(newMeta(root))
  for(const corrupt of [true,false]){
    let incompleteDir
    if(corrupt)await writeFile(p,Buffer.concat([old,Buffer.from('{invalid-complete-row}\n')]))
    else{await writeFile(p,old);incompleteDir=join(root,'sessions-v5','_no-cwd',id());await mkdir(incompleteDir)}
    lease=await acquireMetadataLease(root);ctx=new Context()
    try{
      await assert.rejects(mountVersionedSessionOwner(ctx,lease),code('PAIR_METADATA_INVENTORY_UNQUALIFIED'))
      assert.equal(ctx.get('workspaceRegistry'),undefined)
      if(ctx.get('sessionPersistence'))await assert.rejects(ctx.sessionPersistence.create(buildSessionHeader(id())),code('PAIR_SESSION_OWNER_CLOSED'))
      assert.deepEqual(await readFile(newMeta(root)),metadata)
      if(incompleteDir)assert.deepEqual(await readdir(incompleteDir),[])
    }finally{await ctx.fiber.dispose();await lease.release()}
  }
})

test('physical V4 deletion retires ID through native Registry forget, explicit release and mounted lifetime',async t=>{
  const {root,seed}=await fixture(),target=seed.ids[1],oldPath=seed.paths[1]
  const lease=await acquireMetadataLease(root),ctx=await ownerContext(root,lease)
  const owner=ctx.sessionPersistence,reg=ctx.workspaceRegistry,workspace=reg.get(seed.workspace)
  const proto=Object.getPrototypeOf(owner),original=proto.stat
  let entered,release,timer,deletion
  const reached=new Promise(resolve=>entered=resolve),gate=new Promise(resolve=>release=resolve)
  const outcome=p=>Promise.resolve(p).then(()=>({settled:'fulfilled'}),e=>({settled:'rejected',code:e.code}))
  try{
    assert.ok(workspace.sessionIds.includes(target));assert.ok(reg.pinnedSessionIds.includes(target))
    // Test-only hold of the actual WorkspaceRegistry forgetDeletedSessions
    // stat call AFTER native physical delete and BEFORE it decides whether
    // membership/pin should be removed. No replacement Registry or fs mock.
    proto.stat=async function(sid,options){
      if(sid===target){
        const missing=await stat(oldPath).then(()=>false,e=>{if(e.code==='ENOENT')return true;throw e})
        if(missing){entered();await gate}
      }
      return original.call(this,sid,options)
    }
    deletion=outcome(reg.deleteSession(target))
    await Promise.race([reached,new Promise((_,reject)=>{timer=setTimeout(()=>reject(Error('native metadata forget fixture deadline')),15000)})])
    clearTimeout(timer)
    await assert.rejects(stat(oldPath),{code:'ENOENT'})
    assert.ok(workspace.sessionIds.includes(target));assert.ok(reg.pinnedSessionIds.includes(target))
    const sameIdV5=outcome((async()=>{const x=await owner.createOwnedV5(buildSessionHeader(target),b());await x.handle.close()})())
    const sameIdV4=outcome((async()=>{const x=await owner.create(buildSessionHeader(target));try{await x.flush()}finally{await x.close()}})())
    const blocked=await Promise.all([sameIdV5,sameIdV4])
    const expected={settled:'rejected',code:'PAIR_SESSION_ID_CONFLICT'}
    assert.deepEqual(blocked,[expected,expected])
    release()
    assert.deepEqual(await deletion,{settled:'fulfilled'})
    assert.ok(!workspace.sessionIds.includes(target));assert.ok(!reg.pinnedSessionIds.includes(target))
    assert.equal(await owner.stat(target),undefined)
    // Even successful forget/release cannot unretire a used ID in this
    // mounted lifetime: native release alone cannot prove metadata cleanup
    // for every path. Both new owner entries remain closed.
    await assert.rejects(owner.createOwnedV5(buildSessionHeader(target),b()),code('PAIR_SESSION_ID_CONFLICT'))
    await assert.rejects(owner.create(buildSessionHeader(target)),code('PAIR_SESSION_ID_CONFLICT'))
    assert.equal(await owner.stat(target),undefined)
  }finally{
    clearTimeout(timer);release();proto.stat=original
    await deletion
    await ctx.fiber.dispose();await lease.release()
  }
  const coldLease=await acquireMetadataLease(root),cold=await ownerContext(root,coldLease)
  const binding=b()
  try{
    assert.ok(!cold.workspaceRegistry.get(seed.workspace).sessionIds.includes(target))
    assert.ok(!cold.workspaceRegistry.pinnedSessionIds.includes(target))
    assert.equal(await cold.sessionPersistence.stat(target),undefined)
    // A fresh independently preflighted owner may explicitly create a new
    // ordinary V5 record; this is not automatic adoption or restoration.
    const created=await cold.sessionPersistence.createOwnedV5(buildSessionHeader(target),binding)
    try{assert.deepEqual(created.owner,expectedV5(target,binding))}finally{await created.handle.close()}
    assert.ok(!cold.workspaceRegistry.get(seed.workspace).sessionIds.includes(target))
    assert.ok(!cold.workspaceRegistry.pinnedSessionIds.includes(target))
  }finally{await cold.fiber.dispose();await coldLease.release()}
  const anotherLease=await acquireMetadataLease(root),another=await ownerContext(root,anotherLease)
  try{
    assert.deepEqual((await another.sessionPersistence.resolveOwner(target)).owner,expectedV5(target,binding))
    assert.ok(!another.workspaceRegistry.get(seed.workspace).sessionIds.includes(target))
    assert.ok(!another.workspaceRegistry.pinnedSessionIds.includes(target))
  }finally{await another.fiber.dispose();await anotherLease.release()}
  t.diagnostic(JSON.stringify({actualNativePhysicalDeleteBeforeMetadataForget:true,sameIdBothCreatesRefusedMountedLifetime:true,oldPinMembershipRemoved:true,newExplicitOwnerOnlyAfterFreshPreflight:true,newExplicitOwnerUnassignedCold:true}))
})

test('registered native owner refuses every mutation while actual metadata reference preflight is in flight',async t=>{
  const {root,seed}=await fixture(),lease=await acquireMetadataLease(root),ctx=new Context()
  const {open}=await import('node:fs/promises'),fh=await open(newMeta(root),'r')
  const inode=(await fh.stat({bigint:true})).ino,proto=Object.getPrototypeOf(fh),original=proto.read
  await fh.close()
  const originalMetadata=await readFile(newMeta(root)),originalLegacy=await Promise.all(seed.paths.map(p=>readFile(p)))
  let entered,release,timer,mount,held=false
  const reached=new Promise(resolve=>entered=resolve),gate=new Promise(resolve=>release=resolve)
  const outcome=p=>Promise.resolve(p).then(()=>({settled:'fulfilled'}),e=>({settled:'rejected',code:e.code}))
  try{
    // Hold the actual activated workspace snapshot FileHandle.read, not a
    // fake inventory. The logical native service is already registered.
    proto.read=async function(...args){
      if(!held&&(await this.stat({bigint:true})).ino===inode&&ctx.get('sessionPersistence')!==undefined){
        held=true
        const r=await original.call(this,...args)
        entered();await gate
        return r
      }
      return original.call(this,...args)
    }
    mount=outcome(mountVersionedSessionOwner(ctx,lease))
    await Promise.race([reached,new Promise((_,reject)=>{timer=setTimeout(()=>reject(Error('owner preflight fixture deadline')),15000)})])
    clearTimeout(timer)
    const owner=ctx.sessionPersistence,prior=await owner.resolveOwner(seed.ids[0])
    const unavailable=code('PAIR_SESSION_OWNER_ACTIVATION_REQUIRED')
    const attempt=buildSessionHeader(id())
    await assert.rejects(owner.create(attempt),unavailable)
    await assert.rejects(owner.createOwnedV5(attempt,b()),unavailable)
    await assert.rejects(owner.open(seed.ids[0],'write'),unavailable)
    await assert.rejects(owner.openOwnedWriter(prior,expectedOld(seed.ids[0])),unavailable)
    await assert.rejects(owner.reserveDeletion(seed.ids[0]),unavailable)
    await assert.rejects(owner.flush(),unavailable)
    assert.deepEqual(await readFile(newMeta(root)),originalMetadata)
    for(let i=0;i<seed.paths.length;i++)assert.deepEqual(await readFile(seed.paths[i]),originalLegacy[i])
    assert.deepEqual(await readdir(join(root,'sessions-v5')),[])
    release()
    assert.deepEqual(await mount,{settled:'fulfilled'})
    const created=await owner.createOwnedV5(attempt,b())
    try{assert.equal(created.owner.id,attempt.id)}finally{await created.handle.close()}
  }finally{
    clearTimeout(timer);release();proto.read=original
    await mount
    await ctx.fiber.dispose();await lease.release()
  }
  t.diagnostic(JSON.stringify({actualRegisteredServiceBeforePreflight:true,allSixMutationEntrypointsRefused:true,actualReferencePreflightUnlocksExplicitAdmission:true}))
})

test('legacy-only guard refuses pending owner intent alone, even with absent V5 root',async()=>{
  const root=await make(),seed=await seedLegacy(root),lease=await acquireMetadataLease(root)
  try{
    await activateMetadata(root,lease)
    const staged=await stageVersionedSessionRoot(lease)
    // Synthetic crash cut equivalent to intent committed before mkdir: move
    // the empty staged root out of its fixed name, retaining the exact intent.
    const displaced=join(root,'empty-root-fixture');await rename(join(root,'sessions-v5'),displaced)
    assert.ok(await stat(intent(root)))
    await assert.rejects(stat(marker(root)),{code:'ENOENT'})
    await assert.rejects(assertCompatibleMetadataProfile(root,5),code('PAIR_METADATA_V5_WRITER_UNSUPPORTED'))
    const native=await persistence(root)
    try{
      await native.plugin(Storage)
      await assert.rejects(mountSessionMetadataBackend(native,lease,{backend:'json'}),code('PAIR_METADATA_V5_WRITER_UNSUPPORTED'))
      assert.equal(native.get('workspaceRegistry'),undefined)
    }finally{await native.fiber.dispose()}
    const resumed=await stageVersionedSessionRoot(lease)
    assert.equal(resumed.activationId,staged.activationId);assert.equal(resumed.resuming,true)
    await commitVersionedSessionRoot(lease,resumed)
    const ctx=await ownerContext(root,lease)
    try{assert.equal(ctx.workspaceRegistry.get(seed.workspace).sessionIds.length,2)}
    finally{await ctx.fiber.dispose()}
  }finally{await lease.release()}
})

test('committed owner marker with lost root and durable unassigned V5 never falls back to legacy or auto-recreates root',async()=>{
  const {root}=await fixture(),sid=id(),binding=b()
  let lease=await acquireMetadataLease(root),ctx=await ownerContext(root,lease,{workspace:false})
  try{const x=await ctx.sessionPersistence.createOwnedV5(buildSessionHeader(sid),binding);await x.handle.close()}
  finally{await ctx.fiber.dispose();await lease.release()}
  const markerBytes=await readFile(marker(root)),metadataBytes=await readFile(newMeta(root))
  const path=generationLogPath(join(root,'sessions-v5'),undefined,sid,5,'none'),bytes=await readFile(path)
  const displaced=join(root,'displaced-durable-v5-fixture')
  await rename(join(root,'sessions-v5'),displaced)
  lease=await acquireMetadataLease(root)
  try{
    await assert.rejects(assertCompatibleMetadataProfile(root,5),code('PAIR_METADATA_V5_WRITER_UNSUPPORTED'))
    const native=await persistence(root)
    try{
      await native.plugin(Storage)
      await assert.rejects(mountSessionMetadataBackend(native,lease,{backend:'json'}),code('PAIR_METADATA_V5_WRITER_UNSUPPORTED'))
      assert.equal(native.get('workspaceRegistry'),undefined)
    }finally{await native.fiber.dispose()}
    const fresh=new Context()
    try{await assert.rejects(mountVersionedSessionOwner(fresh,lease));await assert.rejects(stageVersionedSessionRoot(lease))}
    finally{await fresh.fiber.dispose()}
    await assert.rejects(stat(join(root,'sessions-v5')),{code:'ENOENT'})
    assert.deepEqual(await readFile(generationLogPath(displaced,undefined,sid,5,'none')),bytes)
    assert.deepEqual(await readFile(marker(root)),markerBytes);assert.deepEqual(await readFile(newMeta(root)),metadataBytes)
  }finally{await lease.release()}
})

test('native physical delete followed by metadata forget failure retires ID for live owner and cold stale-reference preflight refuses',async t=>{
  const {root,seed}=await fixture(),target=seed.ids[1],oldPath=seed.paths[1]
  const lease=await acquireMetadataLease(root),ctx=await ownerContext(root,lease)
  const owner=ctx.sessionPersistence,reg=ctx.workspaceRegistry,workspace=reg.get(seed.workspace)
  const proto=Object.getPrototypeOf(owner),original=proto.stat,metadataBefore=await readFile(newMeta(root))
  let hit=false
  const outcome=p=>Promise.resolve(p).then(()=>({settled:'fulfilled'}),e=>({settled:'rejected',code:e.code}))
  try{
    assert.ok(workspace.sessionIds.includes(target));assert.ok(reg.pinnedSessionIds.includes(target))
    // Actual native Registry forget phase, after real native physical rename
    // and removal. Only the fixture's stat response fails; no production
    // injection hook, no edited metadata bytes or fake Registry.
    proto.stat=async function(sid,options){
      if(sid===target&&!hit){
        const missing=await stat(oldPath).then(()=>false,e=>{if(e.code==='ENOENT')return true;throw e})
        if(missing){hit=true;throw Error('synthetic forgetDeletedSessions stat failure')}
      }
      return original.call(this,sid,options)
    }
    try{await assert.rejects(reg.deleteSession(target))}
    finally{proto.stat=original}
    assert.equal(hit,true);await assert.rejects(stat(oldPath),{code:'ENOENT'})
    assert.ok(workspace.sessionIds.includes(target));assert.ok(reg.pinnedSessionIds.includes(target))
    assert.deepEqual(await readFile(newMeta(root)),metadataBefore)
    assert.equal(await owner.stat(target),undefined)
    // Registry finally released its native reservation despite failed
    // metadata forget. No new owner may inherit the stale references.
    const sameIdV5=outcome((async()=>{const x=await owner.createOwnedV5(buildSessionHeader(target),b());await x.handle.close()})())
    const sameIdV4=outcome((async()=>{const x=await owner.create(buildSessionHeader(target));try{await x.flush()}finally{await x.close()}})())
    const refused={settled:'rejected',code:'PAIR_SESSION_ID_CONFLICT'}
    assert.deepEqual(await Promise.all([sameIdV5,sameIdV4]),[refused,refused])
    assert.equal(await owner.stat(target),undefined)
    assert.deepEqual(await readFile(newMeta(root)),metadataBefore)
  }finally{proto.stat=original;await ctx.fiber.dispose();await lease.release()}
  const nextLease=await acquireMetadataLease(root),fresh=new Context()
  try{
    await assert.rejects(mountVersionedSessionOwner(fresh,nextLease),code('PAIR_METADATA_SESSION_REFERENCE_MISSING'))
    assert.equal(fresh.get('workspaceRegistry'),undefined)
    if(fresh.get('sessionPersistence'))await assert.rejects(fresh.sessionPersistence.createOwnedV5(buildSessionHeader(target),b()),code('PAIR_SESSION_OWNER_CLOSED'))
    assert.deepEqual(await readFile(newMeta(root)),metadataBefore)
  }finally{await fresh.fiber.dispose();await nextLease.release()}
  t.diagnostic(JSON.stringify({actualPhysicalDeleteThenMetadataStatFailure:true,registryFinallyReleaseDoesNotUnretireId:true,bothCreatesRefusedLive:true,coldStaleRefsRefused:true}))
})
