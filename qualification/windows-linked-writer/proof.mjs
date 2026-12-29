// Qualification only: literal synthetic local fixture. No product route, library
// path arguments, profile, authorization, ACL/policy change or production gate.
// The controlled self-exit is not an OS crash or a power-loss simulation.
import assert from 'node:assert/strict'
import * as fs from 'node:fs/promises'
import { constants, writeSync } from 'node:fs'
import { basename, dirname, isAbsolute, join } from 'node:path'
import { tmpdir } from 'node:os'
import { fileURLToPath, pathToFileURL } from 'node:url'
import { createRequire } from 'node:module'
import { createHash, randomUUID } from 'node:crypto'
import { spawnSync } from 'node:child_process'

const win=process.platform==='win32'
assert.ok(['darwin-arm64','win32-x64'].includes(process.platform+'-'+process.arch))
assert.equal(process.versions.node,'24.22.3')
const env=process.env
assert.ok(isAbsolute(env.PAIR_LITE_NATIVE_PREFIX??''))
assert.ok(isAbsolute(env.PAIR_KC_NATIVE_UPSTREAM??''))
const prefix=await fs.realpath(env.PAIR_LITE_NATIVE_PREFIX)
const upstream=await fs.realpath(env.PAIR_KC_NATIVE_UPSTREAM)
assert.equal(prefix,await fs.realpath(join(upstream,'apps/cli')))
const source=fileURLToPath(new URL('../../',import.meta.url))
const script=fileURLToPath(import.meta.url)
const require=createRequire(join(prefix,'package.json'))
const key='@deepseek-ai/dsh-session-persistence-jsonl'
const meta=require(key+'/package.json')
assert.equal(meta.version,'0.4.0-rc.1')
assert.equal(meta.license,'MIT')
assert.equal(meta.exports['./src/*'],'./src/*')
const sha=bytes=>createHash('sha256').update(bytes).digest('hex')
const json=value=>Buffer.from(JSON.stringify(value,null,2)+'\n')
const sourceBytes=await fs.readFile(join(source,'vendor/dsh/packages/session/session-persistence-jsonl/src/win32.ts'))
const helperPath=await fs.realpath(require.resolve(key+'/src/win32.ts'))
const packedSha=sha(await fs.readFile(helperPath))
assert.equal(packedSha,sha(sourceBytes))
const stock=await import(pathToFileURL(helperPath))
assert.equal(typeof stock.publishNewFileWin32,'function')
assert.equal(typeof stock.ensureDurableDirectoryWin32,'function')

const names=Object.freeze({edit:'timing.md',retire:'retired.md',add:'new.md',unrelated:'untouched.md'})
const before=Buffer.from('# Timing\nNominal window 2.30 mm.\n')
const after=Buffer.from('# Timing\nNominal window 2.35 mm.\n')
const retired=Buffer.from('# Prior method\nKeep this original for rollback.\n')
const addition=Buffer.from('# New method\nSynthetic engineering note.\n')
const keep=Buffer.from('# Unrelated\nPreserve this exact note.\n')
const expected=kind=>Object.fromEntries([
  [names.edit,sha(kind==='old'?before:after)],
  [names.retire,kind==='new'?null:sha(retired)],
  [names.add,kind==='new'?sha(addition):null],
  [names.unrelated,sha(keep)],
])
const original=expected('old'),candidate=expected('new')
const mixed={...original,[names.edit]:sha(after)}
const approved=Object.freeze({type:'synthetic-two-note-reviewed-delta/v1',original,candidate,
  backups:['edit-before.md','retired-before.md','edit-after.md','added-after.md'],
  reviewer:'synthetic-fixture-reviewer'})
const reviewDigest=sha(json(approved))

async function inspectFile(path){
  const s=await fs.lstat(path,{bigint:true}).catch(e=>{if(e.code==='ENOENT')return null;throw e})
  if(!s)return null
  assert.ok(s.isFile()&&!s.isSymbolicLink()&&s.nlink===1n)
  assert.equal(await fs.realpath(path),path)
  return {sha:sha(await fs.readFile(path)),birth:String(s.birthtimeNs)}
}
async function physicalDir(path){
  const s=await fs.lstat(path,{bigint:true})
  assert.ok(s.isDirectory()&&!s.isSymbolicLink())
  assert.equal(await fs.realpath(path),path)
}
async function fresh(path,bytes){
  const h=await fs.open(path,'wx',0o600)
  try{await h.writeFile(bytes);await h.sync()}finally{await h.close()}
}
async function syncMacDir(path){
  if(win)return
  const h=await fs.open(path,'r');try{await h.sync()}finally{await h.close()}
}
async function moveNew(from,to){
  assert.equal(dirname(from),dirname(to),'same-fixture-parent only')
  assert.equal(await inspectFile(to),null)
  const old=await inspectFile(from);assert.ok(old)
  if(win)await stock.publishNewFileWin32(from,to)
  else{await fs.link(from,to);await fs.unlink(from);await syncMacDir(dirname(to))}
  assert.equal(await inspectFile(from),null)
  assert.deepEqual(await inspectFile(to),old)
}
async function publishRecord(dir,label,data){
  assert.ok(['intent','complete','rollback'].includes(label))
  const stage=join(dir,label+'.stage'),dest=join(dir,label+'.json')
  await fresh(stage,json(data))
  await moveNew(stage,dest)
  assert.deepEqual(await fs.readFile(dest),json(data))
}
async function roster(dir){
  const items={}
  for(const name of Object.values(names))items[name]=(await inspectFile(join(dir,name)))?.sha??null
  return items
}
async function state(dir){
  return {live:await roster(dir),backup:(await inspectFile(join(dir,'edit-before.md')))?.sha??null,
    retiredBackup:(await inspectFile(join(dir,'retired-before.md')))?.sha??null}
}
async function nativeReplace(dir){
  const old=join(dir,names.edit),staged=join(dir,'edit-stage.md'),backup=join(dir,'edit-before.md')
  const initial=await inspectFile(old),next=await inspectFile(staged)
  assert.equal(initial.sha,sha(before));assert.equal(next.sha,sha(after))
  assert.equal(await inspectFile(backup),null)
  if(win){
    // One literal ordinary operation on the fixture's own files. Reuse the
    // package's existing Koffi dependency; never export a new filesystem API.
    const requireStock=createRequire(helperPath)
    const koffi=requireStock('koffi')
    const kernel=koffi.load('kernel32.dll')
    const replace=kernel.func('__stdcall','ReplaceFileW','int',['str16','str16','str16','uint','void*','void*'])
    const error=kernel.func('__stdcall','GetLastError','uint',[])
    // Default metadata-preserving operation, with a retained named backup.
    // No unsupported flag, ignore-error flag, additional permissions or retry.
    if(!replace(old,staged,backup,0,null,null))throw Error('ordinary synthetic replacement failed: '+error())
  }else{
    // Independent POSIX comparison for the state-machine test only.
    // This is not a Windows call or a claim of identical metadata semantics.
    await fs.copyFile(old,backup,constants.COPYFILE_EXCL)
    const kept=await fs.open(backup,'r+');try{await kept.sync()}finally{await kept.close()}
    await fs.rename(staged,old);await syncMacDir(dir)
  }
  const result=await inspectFile(old),retained=await inspectFile(backup)
  assert.equal(result.sha,sha(after));assert.equal(retained.sha,sha(before))
  assert.equal(await inspectFile(staged),null)
  return {creationTimeObservedDistinct:initial.birth!==next.birth,
    creationTimePreserved:initial.birth===result.birth}
}
async function finishDelta(dir){
  const current=await state(dir)
  assert.deepEqual(current,{live:mixed,backup:sha(before),retiredBackup:null})
  await moveNew(join(dir,'add-stage.md'),join(dir,names.add))
  // Preserve original physical note until the observed transaction outcome.
  await moveNew(join(dir,names.retire),join(dir,'retired-before.md'))
  assert.deepEqual(await state(dir),{live:candidate,backup:sha(before),retiredBackup:sha(retired)})
}
async function assertIntent(dir){
  assert.deepEqual(await fs.readFile(join(dir,'intent.json')),json({approved,reviewDigest}))
}
async function perform(dir,mode){
  await assertIntent(dir)
  let metadata=null
  if(mode==='before')return {metadata,observed:await state(dir)}
  if(mode==='mid'||mode==='all'){
    metadata=await nativeReplace(dir)
    if(win){
      assert.equal(metadata.creationTimeObservedDistinct,true,'ordinary fixture must meaningfully observe different creation times')
      assert.equal(metadata.creationTimePreserved,true)
    }
    if(mode==='all')await finishDelta(dir)
    return {metadata,observed:await state(dir)}
  }
  if(mode==='complete'){
    const current=await state(dir)
    if(current.backup===null){
      assert.deepEqual(current,{live:original,backup:null,retiredBackup:null})
      metadata=await nativeReplace(dir)
      if(win)assert.deepEqual(metadata,{creationTimeObservedDistinct:true,creationTimePreserved:true})
    }
    await finishDelta(dir)
    const observed=await state(dir)
    await publishRecord(dir,'complete',{reviewDigest,observed})
    return {metadata,observed}
  }
  assert.equal(mode,'rollback')
  const current=await state(dir)
  assert.deepEqual(current,{live:candidate,backup:sha(before),retiredBackup:sha(retired)})
  // Rollback of a completely applied, but not yet acknowledged fixture. Keep
  // the prior approved candidate too. No deleting/reconstructing original data.
  await moveNew(join(dir,names.edit),join(dir,'edit-after.md'))
  await moveNew(join(dir,'edit-before.md'),join(dir,names.edit))
  await moveNew(join(dir,names.add),join(dir,'added-after.md'))
  await moveNew(join(dir,'retired-before.md'),join(dir,names.retire))
  const observed=await state(dir)
  assert.deepEqual(observed,{live:original,backup:null,retiredBackup:null})
  assert.equal((await inspectFile(join(dir,'edit-after.md'))).sha,sha(after))
  assert.equal((await inspectFile(join(dir,'added-after.md'))).sha,sha(addition))
  await publishRecord(dir,'rollback',{reviewDigest,observed})
  return {metadata,observed}
}
const args=process.argv.slice(2)
if(args.length){
  assert.equal(args.length,2);assert.equal(args[0],'--owned-fixture-worker')
  const mode=args[1]
  const dir=await fs.realpath(process.cwd())
  // No library argument; only our newly created fixture selected by parent.
  assert.match(basename(dirname(dir)),/^pair-linked-proof-[A-Za-z0-9]+$/)
  assert.ok(['before','mid','all'].includes(basename(dir)))
  await physicalDir(dir)
  const marker=await fs.readFile(join(dir,'fixture.id'),'utf8')
  assert.match(marker,/^[a-f0-9-]{36}$/)
  assert.equal(marker,env.PAIR_SYNTHETIC_NONCE)
  if(mode==='observe'){
    await assertIntent(dir)
    const observed=await state(dir)
    const completed=await inspectFile(join(dir,'complete.json')),rolledBack=await inspectFile(join(dir,'rollback.json'))
    if(completed)assert.deepEqual(await fs.readFile(join(dir,'complete.json')),json({reviewDigest,observed}))
    if(rolledBack)assert.deepEqual(await fs.readFile(join(dir,'rollback.json')),json({reviewDigest,observed}))
    console.log(JSON.stringify({observed,completed:!!completed,rolledBack:!!rolledBack}))
  }else{
    assert.ok(['before','mid','all','complete','rollback'].includes(mode))
    if(['before','mid','all'].includes(mode)){
      await publishRecord(dir,'intent',{approved,reviewDigest})
      const proof=await perform(dir,mode)
      writeSync(1,JSON.stringify(proof)+'\n')
      process.exit(91) // this isolated worker intentionally skips normal close
    }
    console.log(JSON.stringify(await perform(dir,mode)))
  }
}else{
  const root=await fs.realpath(await fs.mkdtemp(join(await fs.realpath(tmpdir()),'pair-linked-proof-')))
  const cases=[]
  try{
    for(const which of ['before','mid','all']){
      const dir=join(root,which),nonce=randomUUID()
      if(win)await stock.ensureDurableDirectoryWin32(dir)
      else await fs.mkdir(dir,{mode:0o700})
      await physicalDir(dir)
      await fresh(join(dir,'fixture.id'),Buffer.from(nonce))
      for(const [name,bytes] of [[names.edit,before],[names.retire,retired],[names.unrelated,keep]])await fresh(join(dir,name),bytes)
      await new Promise(r=>setTimeout(r,100))
      await fresh(join(dir,'edit-stage.md'),after)
      await fresh(join(dir,'add-stage.md'),addition)
      const childEnv={PAIR_LITE_NATIVE_PREFIX:prefix,PAIR_KC_NATIVE_UPSTREAM:upstream,PAIR_SYNTHETIC_NONCE:nonce,
        ...(win?{SystemRoot:env.SystemRoot??env.SYSTEMROOT}:{})}
      function run(mode,status=0){
        const child=spawnSync(process.execPath,[script,'--owned-fixture-worker',mode],
          {cwd:dir,env:childEnv,encoding:'utf8',timeout:45000,windowsHide:true,shell:false})
        assert.equal(child.status,status,(child.error?.message??'')+' '+child.stderr)
        return JSON.parse(child.stdout)
      }
      const interrupted=run(which,91)
      const observed=run('observe')
      assert.deepEqual(observed.observed,interrupted.observed)
      assert.deepEqual(observed.observed.live,which==='before'?original:which==='mid'?mixed:candidate)
      assert.equal(observed.completed,false);assert.equal(observed.rolledBack,false)
      const action=which==='all'?'rollback':'complete'
      const resolved=run(action),reopened=run('observe')
      assert.deepEqual(reopened.observed,resolved.observed)
      assert.deepEqual(reopened.observed.live,action==='complete'?candidate:original)
      assert.equal(reopened.completed,action==='complete');assert.equal(reopened.rolledBack,action==='rollback')
      assert.deepEqual(run('observe'),reopened,'repeated fresh observation is read-only and stable')
      cases.push({controlledExit:which,observedState:which==='before'?'old':which==='mid'?'mixed':'new',
        explicitResolution:action,liveRosterMatches:true,originalDataRetained:true,unrelatedUnchanged:true,
        immutableIntentAndOutcome:true,replaceCreationTimeObservation:interrupted.metadata??resolved.metadata})
    }
  }finally{await fs.rm(root,{force:true,recursive:true})} // sole newly generated fixture
  console.log(JSON.stringify({
    scope:'ordinary owned synthetic process interruption/data consistency; not product qualification',
    platform:process.platform+'-'+process.arch,node:process.versions.node,
    stockPackage:key+'@'+meta.version,stockSourceSha256:packedSha,
    nativeOperations:win?'stock Windows new-name publication; standard Windows ReplaceFileW with retained original backup':'POSIX comparison only (no Windows calls)',
    actualWindowsObserved:win,tokenType:'not asserted by this fixture; use native runner evidence',
    cases,
    realLinkedRegistryInvoked:false,realSharedCoordinatorInvoked:false,
    allMetadataPreservationQualified:false,windowsStorageQualified:false,powerLossQualified:false,productActivationChanged:false
  },null,2))
}
