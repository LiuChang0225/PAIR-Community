import {test} from 'node:test'
import assert from 'node:assert/strict'
import {mkdtemp,mkdir,readFile,stat,readdir,symlink,writeFile,unlink} from 'node:fs/promises'
import {join,basename} from 'node:path'
import {execFile,spawn} from 'node:child_process'
import {promisify} from 'node:util'
import {fileURLToPath} from 'node:url'
import {once} from 'node:events'
import { persistence, storageAndWorkspace, seedLegacy, otherSpec, cacheSpec } from './native-fixture.mjs'
import {
  acquireMetadataLease,assertCompatibleMetadataProfile,planMetadataActivation,stageMetadataActivation,
  commitMetadataActivation,mountSessionMetadataBackend,METADATA_BACKEND
} from './index.mjs'
const scratch=process.env.PAIR_B21C_FIXTURE_ROOT
assert.ok(scratch)
const make=()=>mkdtemp(join(scratch,'metadata-'))
const marker=root=>join(root,'.pair-session-metadata-v5.active.json')
const intent=root=>join(root,'.pair-session-metadata-v5.intent.json')
const target=root=>join(root,'storages-session-v5','workspace.json')
const source=root=>join(root,'storages','workspace.json')
const childScript=fileURLToPath(new URL('./activation-child.mjs',import.meta.url))
const code=code=>({code})
async function activate(root,ctx,lease){
  const p=await planMetadataActivation(lease,ctx.sessionPersistence)
  return commitMetadataActivation(lease,await stageMetadataActivation(lease,p))
}
async function stopChild(child){if(child.exitCode===null&&child.signalCode===null){const ended=once(child,'close');child.kill('SIGKILL');await ended}}
async function holdChild(root,mode){
  const child=spawn(process.execPath,[childScript,basename(root),mode],{stdio:['ignore','pipe','pipe','ipc']})
  try{
    const ready=await new Promise((resolve,reject)=>{
      const timer=setTimeout(()=>reject(Error('fixture child timed out')),10000)
      child.once('message',message=>{clearTimeout(timer);resolve(message)})
      child.once('error',e=>{clearTimeout(timer);reject(e)})
      child.once('exit',code=>{clearTimeout(timer);reject(Error('fixture child exited '+code))})
    })
    return {child,ready}
  }catch(e){await stopChild(child);throw e}
}

test('native named backend, original WorkspaceRegistry, cold route and old delete isolation',async t=>{
  const root=await make(),seed=await seedLegacy(root)
  const oldWorkspace=await readFile(source(root)),oldLogs=await Promise.all(seed.paths.map(p=>readFile(p)))
  const oldCacheDir=join(root,'storages','session_projcache','sessions')
  const cacheFiles=await readdir(oldCacheDir);assert.equal(cacheFiles.length,1)
  const oldCache=await readFile(join(oldCacheDir,cacheFiles[0]))
  assert.equal(await assertCompatibleMetadataProfile(root,4),4)
  let lease=await acquireMetadataLease(root),ctx=await persistence(root)
  try{
    const pl=await planMetadataActivation(lease,ctx.sessionPersistence)
    assert.equal(pl.resuming,false);await assert.rejects(stat(intent(root)),{code:'ENOENT'})
    await assert.rejects(stageMetadataActivation(lease,{...pl}),code('PAIR_METADATA_PLAN_REQUIRED'))
    const stage=await stageMetadataActivation(lease,pl)
    assert.deepEqual(await readFile(target(root)),oldWorkspace)
    await assert.rejects(assertCompatibleMetadataProfile(root,5),code('PAIR_METADATA_ACTIVATION_PENDING'))
    const receipt=await commitMetadataActivation(lease,stage);assert.equal(receipt.activationId,pl.activationId)
    await assert.rejects(assertCompatibleMetadataProfile(root,4),code('PAIR_METADATA_DOWNGRADE_UNSUPPORTED'))
    assert.equal(await assertCompatibleMetadataProfile(root,5),5)
    assert.deepEqual(await readFile(source(root)),oldWorkspace)
    // Actual native JsonStorageBackend, DomainFacility, WorkspaceRegistry.
    const reg=await storageAndWorkspace(ctx,root,lease)
    assert.ok(ctx.storage.backend.get(METADATA_BACKEND))
    const ws=reg.get(seed.workspace)
    assert.equal(ws.defaultEnvironmentId,seed.environment)
    assert.deepEqual(ws.sessionIds,[seed.ids[1],seed.ids[0]])
    assert.ok(reg.pinnedSessionIds.includes(seed.ids[1]))
    await assert.rejects(lease.release(),code('PAIR_METADATA_LEASE_IN_USE'))
    const cache=await ctx.storageDomain.open(cacheSpec)
    assert.equal(cache.table('sessions').get(seed.ids[0]),undefined,'new derived cache not copied')
    await cache.table('sessions').put(seed.ids[1],{identity:{createdAt:seed.headers[1].createdAt,formatVersion:4,isSeeded:false,inheritedEventCount:0},rows:{}})
    await cache.close()
    assert.equal((await readdir(join(root,'storages-session-v5','session_projcache','sessions'))).length,1)
    assert.deepEqual(await readFile(join(oldCacheDir,cacheFiles[0])),oldCache)
    await ws.setTitle('new authority')
    const other=await ctx.storageDomain.open(otherSpec)
    await other.global.set({initialized:true,workspaceIds:[],archivedSessionIds:[],pinnedSessionIds:[seed.ids[0]]})
    await other.close()
    assert.ok(JSON.parse(await readFile(join(root,'storages','fixture_other.json'),'utf8')).global.pinnedSessionIds.includes(seed.ids[0]))
    await assert.rejects(stat(join(root,'storages-session-v5','fixture_other.json')),{code:'ENOENT'})
    assert.deepEqual(await readFile(source(root)),oldWorkspace)
    for(let i=0;i<seed.paths.length;i++)assert.deepEqual(await readFile(seed.paths[i]),oldLogs[i])
  }finally{await ctx.fiber.dispose();await lease.release()}
  const newBytes=await readFile(target(root)),receiptBytes=await readFile(marker(root))
  lease=await acquireMetadataLease(root);ctx=await persistence(root)
  try{
    await assert.rejects(planMetadataActivation(lease,ctx.sessionPersistence),code('PAIR_METADATA_ALREADY_ACTIVE'))
    const reg=await storageAndWorkspace(ctx,root,lease)
    assert.equal(reg.get(seed.workspace).title,'new authority')
    const w=await ctx.sessionPersistence.open(seed.ids[0],'write');await w.close()
  }finally{await ctx.fiber.dispose();await lease.release()}
  // This old host is deliberately sequential and unsupported after activation.
  ctx=await persistence(root)
  try{
    const reg=await storageAndWorkspace(ctx,root)
    await reg.get(seed.workspace).setTitle('old-only rename')
    await reg.deleteSession(seed.ids[0])
    await assert.rejects(stat(seed.paths[0]),{code:'ENOENT'})
  }finally{await ctx.fiber.dispose()}
  // New authority must refuse before WorkspaceRegistry opens/prunes unknown refs.
  lease=await acquireMetadataLease(root);ctx=await persistence(root)
  try{
    // Direct host contribution before the domain opens; avoid an unresolved
    // injected fixture fiber on expected mount refusal.
    const {default:Storage}=await import('@deepseek-ai/dsh-storage')
    await ctx.plugin(Storage)
    await assert.rejects(mountSessionMetadataBackend(ctx,lease,{backend:'json'}),code('PAIR_METADATA_SESSION_REFERENCE_MISSING'))
    assert.equal(ctx.get('workspaceRegistry'),undefined)
    assert.deepEqual(await readFile(target(root)),newBytes)
    assert.deepEqual(await readFile(marker(root)),receiptBytes)
  }finally{await ctx.fiber.dispose();await lease.release()}
  t.diagnostic(JSON.stringify({actualNamedNativeBackend:true,nativeWorkspaceRegistryCold:true,legacyWorkspaceAndV4UnchangedBeforeOldDelete:true,derivedCacheSeparateAndOtherDomainLegacy:true,oldV4ActuallyDeleted:true,missingReferenceRefusedBeforeMount:true,activeMarkerUnchanged:true,productionV5:false}))
})

test('actual process death after staged snapshot: kernel exclusion, pending refusal and exact recovery',async t=>{
  const root=await make();await seedLegacy(root)
  const old=await readFile(source(root))
  const {child,ready}=await holdChild(root,'stage')
  try{
    await assert.rejects(acquireMetadataLease(root),code('PAIR_METADATA_LEASE_BUSY'))
    const result=await promisify(execFile)(process.execPath,[childScript,basename(root),'contend'],{timeout:10000})
    assert.equal(result.stdout.trim(),'busy')
    assert.deepEqual(await readFile(target(root)),old)
    await assert.rejects(stat(marker(root)),{code:'ENOENT'})
    await assert.rejects(assertCompatibleMetadataProfile(root,4),code('PAIR_METADATA_ACTIVATION_PENDING'))
  }finally{await stopChild(child)}
  assert.equal(child.signalCode,'SIGKILL')
  const lease=await acquireMetadataLease(root),ctx=await persistence(root)
  try{
    const plan=await planMetadataActivation(lease,ctx.sessionPersistence)
    assert.equal(plan.resuming,true);assert.equal(plan.activationId,ready.activationId)
    const stage=await stageMetadataActivation(lease,plan)
    const receipt=await commitMetadataActivation(lease,stage)
    assert.equal(receipt.activationId,ready.activationId)
    assert.equal(await assertCompatibleMetadataProfile(root,5),5)
    assert.deepEqual(await readFile(source(root)),old)
    assert.deepEqual(await readFile(target(root)),old)
  }finally{await ctx.fiber.dispose();await lease.release()}
  t.diagnostic(JSON.stringify({actualKernelContention:true,realChildKilledAfterStage:true,markerAbsentUntilCommit:true,sameActivationIdRecovered:true,originalSnapshotAndLegacyBytesEqual:true}))
})

test('source revision change before staging and after pending snapshot refuses, no overwrite',async()=>{
  const root=await make(),seed=await seedLegacy(root)
  let lease=await acquireMetadataLease(root),ctx=await persistence(root),old
  try{
    const plan=await planMetadataActivation(lease,ctx.sessionPersistence)
    old=await persistence(root)
    try{const reg=await storageAndWorkspace(old,root);await reg.get(seed.workspace).setTitle('changed after plan')}finally{await old.fiber.dispose()}
    await assert.rejects(stageMetadataActivation(lease,plan),code('PAIR_METADATA_SNAPSHOT_CHANGED'))
    await assert.rejects(stat(intent(root)),{code:'ENOENT'})
    const fresh=await planMetadataActivation(lease,ctx.sessionPersistence)
    await stageMetadataActivation(lease,fresh)
  }finally{await ctx.fiber.dispose();await lease.release()}
  const staged=await readFile(target(root))
  old=await persistence(root)
  try{const reg=await storageAndWorkspace(old,root);await reg.get(seed.workspace).setTitle('changed after staging')}finally{await old.fiber.dispose()}
  lease=await acquireMetadataLease(root);ctx=await persistence(root)
  try{
    await assert.rejects(planMetadataActivation(lease,ctx.sessionPersistence),code('PAIR_METADATA_SNAPSHOT_CHANGED'))
    await assert.rejects(stat(marker(root)),{code:'ENOENT'})
    assert.deepEqual(await readFile(target(root)),staged)
  }finally{await ctx.fiber.dispose();await lease.release()}
})

test('unsupported custom/SQLite/V5 and foreign root refuse before migration; no malformed marker fallback',async()=>{
  const root=await make();await seedLegacy(root);const before=await readFile(source(root))
  const lease=await acquireMetadataLease(root)
  let ctx=await persistence(root,join(root,'custom-sessions'))
  try{
    await assert.rejects(planMetadataActivation(lease,ctx.sessionPersistence),code('PAIR_METADATA_NATIVE_STORE_UNSUPPORTED'))
    await assert.rejects(planMetadataActivation(lease,{persistenceId:'sqlite',list(){throw Error('unexpected SQLite read')}}),code('PAIR_METADATA_NATIVE_STORE_UNSUPPORTED'))
  }finally{await ctx.fiber.dispose()}
  await mkdir(join(root,'sessions-v5'))
  await assert.rejects(assertCompatibleMetadataProfile(root,4),code('PAIR_METADATA_V5_WRITER_UNSUPPORTED'))
  await assert.rejects(assertCompatibleMetadataProfile(root,5),code('PAIR_METADATA_V5_WRITER_UNSUPPORTED'))
  ctx=await persistence(root)
  try{
    await assert.rejects(planMetadataActivation(lease,ctx.sessionPersistence),code('PAIR_METADATA_V5_WRITER_UNSUPPORTED'))
    await assert.rejects(stat(intent(root)),{code:'ENOENT'})
    await assert.rejects(stat(marker(root)),{code:'ENOENT'})
    assert.deepEqual(await readFile(source(root)),before)
  }finally{await ctx.fiber.dispose();await lease.release()}
  const alias=root+'-alias';await symlink(root,alias)
  await assert.rejects(acquireMetadataLease(alias),code('PAIR_METADATA_PATH_UNQUALIFIED'))
})

test('foreign target, malformed marker and absent committed workspace never fall back to legacy',async()=>{
  const malformed=await make()
  await writeFile(marker(malformed),'null\n')
  await assert.rejects(assertCompatibleMetadataProfile(malformed,5),code('PAIR_METADATA_ACTIVATION_INVALID'))
  const foreign=await make()
  await mkdir(join(foreign,'storages-session-v5'))
  await assert.rejects(assertCompatibleMetadataProfile(foreign,4),code('PAIR_METADATA_ACTIVATION_INVALID'))
  const root=await make();await seedLegacy(root)
  const lease=await acquireMetadataLease(root),ctx=await persistence(root)
  try{await activate(root,ctx,lease)}finally{await ctx.fiber.dispose();await lease.release()}
  const previous=await readFile(source(root))
  await unlink(target(root)) // deliberate synthetic corruption only
  await assert.rejects(assertCompatibleMetadataProfile(root,5),code('PAIR_METADATA_ACTIVATION_INVALID'))
  await assert.rejects(assertCompatibleMetadataProfile(root,4),code('PAIR_METADATA_ACTIVATION_INVALID'))
  assert.deepEqual(await readFile(source(root)),previous)
})

test('legacy revision changes during native inventory observation: snapshot rejected before any intent',async()=>{
  const root=await make(),seed=await seedLegacy(root)
  const lease=await acquireMetadataLease(root),ctx=await persistence(root)
  try{
    let changed=false
    const injectedInventory={
      persistenceId:ctx.sessionPersistence.persistenceId,
      list:async()=>{
        const rows=await ctx.sessionPersistence.list()
        const old=await persistence(root)
        try{
          const reg=await storageAndWorkspace(old,root)
          await reg.get(seed.workspace).setTitle('changed during inventory')
          changed=true
        }finally{await old.fiber.dispose()}
        return rows
      }
    }
    await assert.rejects(planMetadataActivation(lease,injectedInventory),code('PAIR_METADATA_SNAPSHOT_CHANGED'))
    assert.equal(changed,true);await assert.rejects(stat(intent(root)),{code:'ENOENT'})
    await assert.rejects(stat(target(root)),{code:'ENOENT'})
  }finally{await ctx.fiber.dispose();await lease.release()}
})
