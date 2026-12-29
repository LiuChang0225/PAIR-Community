import test from 'node:test'
import assert from 'node:assert/strict'
import {mkdtemp,mkdir,rename,realpath,rm,writeFile,readdir} from 'node:fs/promises'
import {tmpdir} from 'node:os'
import {join} from 'node:path'
import {createNativeKcDirectoryGrants} from '../host/native-kc-directory.mjs'
import {createSharedKcWriteback} from '../core/kc-shared-writeback.mjs'
test('native user picker grants exact physical directory and purpose, once, scoped and pinned',async()=>{
 const root=await mkdtemp(join(await realpath(process.env.PAIR_TEST_SCRATCH||tmpdir()),'kc-native-picker-'))
 try{
 const path=join(root,'owner-selected-vault')
 const populate=async()=>{await mkdir(path);if(process.platform==='win32'){await mkdir(join(path,'wiki'));await writeFile(join(path,'index.md'),'# Synthetic index\n')}}
 await populate()
 let importRuntime
 if(process.platform==='win32'){
   assert.ok(process.env.PAIR_KC_PYTHON)
   const tempRoot=join(root,'private');await mkdir(tempRoot)
   importRuntime={python:process.env.PAIR_KC_PYTHON,tempRoot}
 }
 const task=new AbortController(),life=new AbortController();let picked=0
 const owner=createNativeKcDirectoryGrants({getPicker:()=>({kind:'native',pick:async()=>{picked++;return path}}),signal:life.signal,importRuntime})
 const common={scope:'one-verified-session-lease',kind:'open-vault',taskSignal:task.signal,guard:async()=>true}
 const a=await owner.pick(common);assert.equal(picked,1);assert.equal(a.displayPath,path);assert.equal(a.kind,'open-vault')
 await assert.rejects(owner.take({...common,scope:'other',directoryReceiptId:a.directoryReceiptId}),/KC_DIRECTORY_GRANT_REQUIRED/)
 await assert.rejects(owner.take({...common,kind:'export-vault',directoryReceiptId:a.directoryReceiptId}),/KC_DIRECTORY_GRANT_REQUIRED/)
 const pin=await owner.take({...common,directoryReceiptId:a.directoryReceiptId});assert.equal(pin.path,path);assert.equal(pin.identity.length,2)
 await assert.rejects(owner.take({...common,directoryReceiptId:a.directoryReceiptId}),/KC_DIRECTORY_GRANT_REQUIRED/)
 const b=await owner.pick(common);await rename(path,join(root,'old'));await populate()
 await assert.rejects(owner.take({...common,directoryReceiptId:b.directoryReceiptId}),/KC_DIRECTORY_CHANGED/)
 const c=await owner.pick(common);task.abort()
 await assert.rejects(owner.take({...common,directoryReceiptId:c.directoryReceiptId}),/KC_DIRECTORY_GRANT_REQUIRED/)
 life.abort();assert.equal(owner.available(),false)
 }finally{await rm(root,{recursive:true,force:true})}
})


test('actual Windows recovery pick observes the original physical Wiki even while one own synthetic index is pending',
  {skip:process.platform!=='win32'},async t=>{
  assert.ok(process.env.PAIR_KC_PYTHON,'Use actual shared Python for the native fixture')
  const root=await realpath(await mkdtemp(join(await realpath(process.env.PAIR_TEST_SCRATCH||tmpdir()),'kc-recovery-picker-')))
  t.after(()=>rm(root,{recursive:true,force:true}))
  const path=join(root,'synthetic-vault'),scratch=join(root,'private')
  await mkdir(path);await mkdir(join(path,'wiki'));await mkdir(scratch)
  await writeFile(join(path,'index.md'),'# Synthetic temporary index\n')
  const lifetime=new AbortController(),task=new AbortController()
  const owner=createNativeKcDirectoryGrants({getPicker:()=>({kind:'native',pick:async()=>path}),
    signal:lifetime.signal,importRuntime:{python:process.env.PAIR_KC_PYTHON,tempRoot:scratch}})
  t.after(()=>lifetime.abort())
  const common={scope:'synthetic-owner-task',taskSignal:task.signal,guard:async()=>true}
  const open=await owner.pick({...common,kind:'open-vault'})
  const original=await owner.take({...common,kind:'open-vault',directoryReceiptId:open.directoryReceiptId})
  assert.ok(original.kcBoundSelection.windows.wiki)
  // Ordinary pending state in this test's own synthetic source; no external
  // writer/approval gate opened and no unknown target mutation.
  await rename(join(path,'index.md'),join(path,'pending-index.md'))
  const recover=await owner.pick({...common,kind:'recover-vault'})
  const selected=await owner.take({...common,kind:'recover-vault',directoryReceiptId:recover.directoryReceiptId})
  assert.deepEqual(selected.identity,original.identity)
  assert.deepEqual(selected.kcRecoverySelection,original.kcBoundSelection)
  assert.equal(selected.kcBoundSelection,undefined)
  assert.equal(selected.kcExportSelection,undefined)
})


test('actual Windows existing exchange writer remains unavailable before allocating an active transaction',
  {skip:process.platform!=='win32'},async t=>{
  assert.ok(process.env.PAIR_KC_PYTHON)
  const root=await realpath(await mkdtemp(join(await realpath(process.env.PAIR_TEST_SCRATCH||tmpdir()),'kc-shared-pending-')))
  t.after(()=>rm(root,{recursive:true,force:true}))
  const transactionRoot=join(root,'transactions');await mkdir(transactionRoot)
  const coordinator=await createSharedKcWriteback({transactionRoot,runtime:{python:await realpath(process.env.PAIR_KC_PYTHON)}})
  // The current native external writer is closed, even before a context can
  // create an active journal. A mere selection is not change authority.
  for(const method of ['prepare','approve','recover'])
    await assert.rejects(coordinator[method]({}),{code:'KC_SHARE_EXISTING_UPDATE_UNQUALIFIED'})
  assert.deepEqual(await readdir(join(transactionRoot,'targets')),[])
})
