import test from 'node:test'
import assert from 'node:assert/strict'
import {mkdir,mkdtemp,readFile,readdir,realpath,rm,writeFile} from 'node:fs/promises'
import {join} from 'node:path'
import {fileURLToPath} from 'node:url'
import {spawnSync} from 'node:child_process'
import {tmpdir} from 'node:os'
import {createRegistry} from '../core/registry.mjs'
import * as registry from '../core/registry.mjs'
import {canonicalDigest,readCanonicalTree,copyJobEnvironment} from '../core/kc-parity-vault.mjs'
import {createNativeKcDirectoryGrants} from '../host/native-kc-directory.mjs'
import * as service from '../host/lite-service.mjs'

test('confirmed native selection exports the approved KC snapshot into a fresh named folder; never writes to the source or replaces a sibling',async t=>{
 const python=process.env.PAIR_KC_PYTHON,upstream=process.env.PAIR_KC_UPSTREAM
 assert.ok(python&&upstream,'Use the exact packaged shared interpreter and stock KC source.')
 const root=await realpath(await mkdtemp(join(process.env.PAIR_TEST_SCRATCH||tmpdir(),'pair-kc-selected-export-')))
 let grants,r
 t.after(async()=>{try{grants?.close();await r?.closeKcOutputs()}finally{await rm(root,{recursive:true,force:true})}})
 const data=join(root,'data'),target=join(root,'导出的资料 Ω'),tempRoot=join(root,'private')
 await Promise.all([data,target,tempRoot].map(p=>mkdir(p)));await writeFile(join(target,'已有资料.txt'),'不是导出数据，不能覆盖。')
 const c=new AbortController(),guard=()=>true,scope={principal:'export-owner',project:'export-project'},folderName='阅读副本 Ω'
 grants=createNativeKcDirectoryGrants({getPicker:()=>({kind:'native',pick:async()=>target}),signal:c.signal,importRuntime:{python,tempRoot}})
 async function select(){
   const req={scope:'export-project/task',kind:'export-vault',taskSignal:c.signal,guard}
   const pick=await grants.pick(req);assert.equal(pick.directoryLabel,'导出的资料 Ω')
   const grant=await grants.take({...req,directoryReceiptId:pick.directoryReceiptId})
   await assert.rejects(grants.take({...req,directoryReceiptId:pick.directoryReceiptId}),{code:'KC_DIRECTORY_GRANT_REQUIRED'})
   return grant
 }
 r=await createRegistry({dataRoot:data,python,upstream})
 const vault=await r.createVault({...scope,label:'实验资料',kcCanonical:true,template:'general-v1',guard,commitBoundary:commit=>commit()})
 const raw=join(root,'台架记录.txt');await writeFile(raw,'Synthetic bench result: 1.20 mm. 中文资料。\n')
 await vault.importFile({authorizedPath:raw,fileName:'台架记录.txt',guard,commitBoundary:commit=>commit()})
 const before=await vault.publishedView({guard}),original=await readCanonicalTree(before.root),digest=canonicalDigest(original)
 const receipt=await vault.exportKc({authorizedDirectory:await select(),folderName,guard})
 assert.equal(receipt.exported,true);assert.equal(receipt.snapshotId,before.snapshotId);assert.equal(receipt.name,folderName)
 assert.equal(receipt.fileCount,original.files.length);assert.equal(receipt.directoryCount,original.directories.length)
 const output=join(target,folderName)
 assert.equal(canonicalDigest(await readCanonicalTree(output)),digest)
 assert.equal(await readFile(join(target,'已有资料.txt'),'utf8'),'不是导出数据，不能覆盖。')
 assert.deepEqual((await readdir(target)).sort(),[folderName,'已有资料.txt'].sort())
 assert.ok(!(await readdir(output)).includes('PAIR-EXPORT-INCOMPLETE.txt'))
 await assert.rejects(vault.exportKc({authorizedDirectory:await select(),folderName,guard}))
 assert.equal(canonicalDigest(await readCanonicalTree(output)),digest);assert.equal(canonicalDigest(await readCanonicalTree(before.root)),digest)
 assert.equal((await vault.publishedView({guard})).snapshotId,before.snapshotId)
 if(process.platform==='win32')assert.deepEqual(receipt.warnings,['DIRECTORY_SYNC_UNCONFIRMED'])
})

test('user-facing export result keeps the returned counts and name, and only a known durability warning',()=>{
 const dto=service.kcExportReceipt({vaultId:'v1',snapshotId:'s1',snapshotDigest:'a'.repeat(64),name:'资料',fileCount:5,directoryCount:4,exported:true,warnings:['DIRECTORY_SYNC_UNCONFIRMED','other'],privateMachinePath:'/not-for-ui'})
 assert.deepEqual(dto,{vaultId:'v1',snapshotId:'s1',snapshotDigest:'a'.repeat(64),folderName:'资料',fileCount:5,directoryCount:4,exported:true,warnings:['DIRECTORY_SYNC_UNCONFIRMED']})
 assert.deepEqual(service.kcExportReceipt({...dto,name:'旧资料',scopeCurrent:false}),{exported:true,scopeCurrent:false})
})


test('Windows folder import/export child uses the same private PAIR operation job as Windows profile and temp, without inheriting personal paths',()=>{
 const job='D:\\PAIR-data\\fixture-job',env=copyJobEnvironment(job,'win32',{SystemRoot:'C:\\Windows',USERPROFILE:'personal',PATH:'user-tools'})
 assert.equal(env.HOME,job);assert.equal(env.USERPROFILE,job);assert.equal(env.TEMP,job);assert.equal(env.TMP,job)
 assert.equal(env.SystemRoot,'C:\\Windows');assert.equal(env.PATH,undefined);assert.equal(env.PYTHONPATH,undefined)
})


test('export readback compares complete file paths, sizes, hashes and empty directories, independent of enumeration order',()=>{
 const python=process.env.PAIR_KC_PYTHON;assert.ok(python)
 const script=fileURLToPath(new URL('../runtime/win_export_new_tree.py',import.meta.url))
 const program=[
  'import sys,json,runpy',
  'm=runpy.run_path(sys.argv[1]); equal=m["complete_inventory"]',
  'a={"path":"raw/台架.bin","size":17,"sha":"A"}; b={"path":"index.md","size":5,"sha":"B"}; files=[a,b];dirs=["raw","raw/空"]',
  'print(json.dumps([equal([b,a],list(reversed(dirs)),files,dirs),equal([dict(a,size=18),b],dirs,files,dirs),equal([dict(a,sha="C"),b],dirs,files,dirs),equal(files,dirs[:1],files,dirs)]))',
 ].join('\n')
 const result=spawnSync(python,['-I','-B','-X','utf8','-c',program,script],{encoding:'utf8',timeout:10000,windowsHide:true})
 assert.equal(result.status,0,result.stderr||result.error?.message);assert.deepEqual(JSON.parse(result.stdout),[true,false,false,false])
})

test('completed export remains completed when only private operation cleanup fails; incomplete exports never become success',async()=>{
 const receipt={exported:true,name:'资料',fileCount:4,directoryCount:2,warnings:['DIRECTORY_SYNC_UNCONFIRMED']}
 const cleanup=()=>Object.assign(new Error('private cleanup detail is not for the UI'),{code:'SCRATCH_CLEANUP_FAILED'})
 const jobAfterCleanup=async fn=>{await fn('private synthetic job');throw cleanup()}
 assert.deepEqual(await registry.withVerifiedExportScratch(jobAfterCleanup,async()=>receipt),{...receipt,warnings:['DIRECTORY_SYNC_UNCONFIRMED','SCRATCH_CLEANUP_FAILED']})
 assert.deepEqual(await registry.withVerifiedExportScratch(fn=>fn('private synthetic job'),async()=>receipt),receipt)
 await assert.rejects(registry.withVerifiedExportScratch(jobAfterCleanup,async()=>{throw Object.assign(new Error(),{code:'KC_EXPORT_INCOMPLETE'})}),{code:'KC_EXPORT_INCOMPLETE'})
 await assert.rejects(registry.withVerifiedExportScratch(jobAfterCleanup,async()=>({exported:false})),{code:'SCRATCH_CLEANUP_FAILED'})
 const delivered=service.kcExportReceipt({...receipt,warnings:['SCRATCH_CLEANUP_FAILED','arbitrary unknown error']})
 assert.deepEqual(delivered.warnings,['SCRATCH_CLEANUP_FAILED'])
 assert.deepEqual(service.kcExportReceipt({...receipt,scopeCurrent:false,warnings:['SCRATCH_CLEANUP_FAILED']}),{exported:true,scopeCurrent:false})
})
