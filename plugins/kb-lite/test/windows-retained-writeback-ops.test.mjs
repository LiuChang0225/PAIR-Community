import test from 'node:test'
import assert from 'node:assert/strict'
import {mkdir,mkdtemp,writeFile,readFile,lstat,realpath,rm} from 'node:fs/promises'
import {join} from 'node:path'
import {tmpdir} from 'node:os'
import {spawnSync} from 'node:child_process'
import {fileURLToPath} from 'node:url'
import {canonicalDir,uuid} from '../core/common.mjs'
import {readCanonicalTree,canonicalChanges,reviewedWritebackChanges,canonicalDigest} from '../core/kc-parity-vault.mjs'
import {planWindowsRetainedWriteback,observeWindowsRetainedWriteback} from '../core/windows-writeback-plan.mjs'
import {observePickedWindowsKcImport} from '../host/bridge.mjs'
import {nativeStorageUnavailableReason} from '../host/native-qualification.mjs'

// No installed profile, real user path, permission or product admission.
// This is the pending implementation's ordinary native data operation proof,
// to run with the same shared interpreter in the complete Windows CI test.
test('actual Windows retained file and empty directory operations use one selected root and one same-volume area',
  {skip:process.platform!=='win32'},async t=>{
  assert.equal(nativeStorageUnavailableReason(),'WINDOWS_STORAGE_UNQUALIFIED')
  const python=process.env.PAIR_KC_PYTHON;assert.ok(python)
  const base=await realpath(await mkdtemp(join(await realpath(process.env.PAIR_TEST_SCRATCH||tmpdir()),'kc-retained-native-')))
  t.after(()=>rm(base,{recursive:true,force:true}))
  const selected=join(base,'selected'),candidate=join(base,'candidate'),privateDir=join(base,'private')
  for(const dir of [selected,candidate,privateDir])await mkdir(dir)
  for(const dir of [selected,candidate]){
    await mkdir(join(dir,'wiki'));await mkdir(join(dir,'wiki','concepts'))
    await writeFile(join(dir,'index.md'),'# Synthetic index\n')
    await writeFile(join(dir,'wiki','concepts','untouched.md'),'Keep the same note.\n')
  }
  await mkdir(join(selected,'wiki','concepts','old'))
  await writeFile(join(selected,'wiki','concepts','old','retired.md'),'Original retired note.\n')
  await writeFile(join(selected,'wiki','concepts','timing.md'),'Synthetic 2.30 mm.\n')
  await mkdir(join(candidate,'wiki','concepts','new'))
  await writeFile(join(candidate,'wiki','concepts','new','added.md'),'New note.\n')
  await mkdir(join(candidate,'wiki','concepts','new','nested'))
  await writeFile(join(candidate,'wiki','concepts','new','nested','addition.md'),'New nested note.\n')
  await writeFile(join(candidate,'wiki','concepts','timing.md'),'Synthetic 2.35 mm.\n')
  const oldFile=join(selected,'wiki','concepts','timing.md'),oldDir=join(selected,'wiki','concepts','old')
  const oldId=await lstat(oldFile,{bigint:true}),dirId=await lstat(oldDir,{bigint:true})
  const before=await readCanonicalTree(selected),after=await readCanonicalTree(candidate)
  const changes=reviewedWritebackChanges(canonicalChanges(before,after),{kind:'skill-draft'}).map(c=>({...c,temporary:c.directory?null:'.pair-kc-writeback-'+uuid('tmp')}))
  const plan=planWindowsRetainedWriteback(changes,before,after)
  const pin=await canonicalDir(selected),signal=new AbortController().signal
  pin.kcBoundSelection=await observePickedWindowsKcImport({python,tempRoot:privateDir,path:pin.path,signal})
  const afterTarget=await canonicalDir(candidate),runtime=fileURLToPath(new URL('../runtime/',import.meta.url))
  // Exact fixture intent, written before the backend creates its retained area.
  // This does not substitute for the shared production private publication gate.
  await writeFile(join(privateDir,'fixture-intent.json'),JSON.stringify({plan,changes}),{flag:'wx'})
  function run(choice,phase,prepared,expectedError=null){
    const receipt=spawnSync(python,['-I','-B','-X','utf8',join(runtime,'kc-writeback.py')],{
      cwd:privateDir,env:{SystemRoot:process.env.SystemRoot,HOME:privateDir,USERPROFILE:privateDir,TMP:privateDir,TEMP:privateDir},
      input:JSON.stringify({binding:pin,afterTarget,windowsPlan:plan,changes,purpose:'open-vault',choice,phase,prepared}),
      encoding:'utf8',timeout:90000,shell:false,windowsHide:true})
    if(expectedError){assert.notEqual(receipt.status,0);assert.equal(JSON.parse(receipt.stdout).error,expectedError);return}
    assert.equal(receipt.status,0,receipt.stderr||receipt.error?.message)
    const r=JSON.parse(receipt.stdout);assert.equal(r.ok,true)
    assert.deepEqual(r.warnings,['DIRECTORY_SYNC_UNCONFIRMED']);return r
  }
  const {prepared}=run('complete','prepare')
  await writeFile(join(privateDir,'fixture-area.json'),JSON.stringify(prepared),{flag:'wx'})
  assert.match(prepared.retentionIdentity.id,/^[a-f0-9]{32}$/)
  assert.ok(prepared.objects.every(x=>x.beforeId||x.afterId))
  const stageDir=plan.entries.find(c=>c.path==='wiki/concepts/new/'),stageNested=plan.entries.find(c=>c.path==='wiki/concepts/new/nested/')
  assert.equal(stageDir.stage.split('/').slice(0,-1).join('/'),'wiki/concepts')
  assert.equal(stageNested.stage,stageDir.stage+'/nested')
  assert.ok(prepared.objects.every(x=>!x.afterId||x.afterParentId))
  const stagedRootId=(await lstat(join(selected,...stageDir.stage.split('/')),{bigint:true})).ino
  run('complete','apply',prepared)
  assert.equal((await lstat(join(selected,'wiki','concepts','new'),{bigint:true})).ino,stagedRootId)
  const complete=observeWindowsRetainedWriteback(await readCanonicalTree(selected),before,after,changes,plan)
  assert.equal(canonicalDigest(complete.live),canonicalDigest(after))
  assert.deepEqual(complete.pendingGaps,[])
  const old=plan.entries.find(c=>c.path==='wiki/concepts/timing.md'),retained=await lstat(join(selected,...old.retainedBefore.split('/')),{bigint:true})
  assert.equal(retained.ino,oldId.ino)
  run('rollback','apply',prepared)
  const recovered=observeWindowsRetainedWriteback(await readCanonicalTree(selected),before,after,changes,plan)
  assert.equal(canonicalDigest(recovered.live),canonicalDigest(before))
  assert.equal((await lstat(oldFile,{bigint:true})).ino,oldId.ino)
  assert.equal((await lstat(oldDir,{bigint:true})).ino,dirId.ino)
  assert.equal((await readFile(oldFile,'utf8')),'Synthetic 2.30 mm.\n')
  // Fixture-only final acknowledgement and exact owned cleanup. The actual
  // product coordinator must separately observe the existing CURRENT/result.
  await writeFile(join(privateDir,'fixture-result.json'),JSON.stringify({choice:'rollback',digest:canonicalDigest(recovered.live)}),{flag:'wx'})
  assert.equal(run('rollback','cleanup',prepared).cleaned,true)
  assert.equal(canonicalDigest(await readCanonicalTree(selected)),canonicalDigest(before))
  // Ordinary unknown leftover directory in this isolated fixture. Even an
  // exact planned spelling and an empty object cannot serve as creation proof.
  const leftover=join(selected,plan.retainedRoot);await mkdir(leftover)
  const leftoverId=(await lstat(leftover,{bigint:true})).ino
  run('complete','prepare',undefined,'KC_WRITEBACK_STAGE_OWNERSHIP_UNCONFIRMED')
  assert.equal((await lstat(leftover,{bigint:true})).ino,leftoverId)
  assert.equal((await readFile(oldFile,'utf8')),'Synthetic 2.30 mm.\n')
  assert.equal(nativeStorageUnavailableReason(),'WINDOWS_STORAGE_UNQUALIFIED')
})
