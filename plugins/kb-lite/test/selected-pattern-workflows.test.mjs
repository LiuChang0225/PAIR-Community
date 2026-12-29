import test from 'node:test'
import assert from 'node:assert/strict'
import {mkdir,mkdtemp,realpath,writeFile,readdir,rm,readFile} from 'node:fs/promises'
import {join} from 'node:path'
import {spawnSync} from 'node:child_process'
import {tmpdir} from 'node:os'
import {createRegistry} from '../core/registry.mjs'
import {canonicalDigest,readCanonicalTree,nativeCopyProcessReceipt} from '../core/kc-parity-vault.mjs'
import {createNativeKcDirectoryGrants} from '../host/native-kc-directory.mjs'
import {createKcShareCandidates} from '../host/kc-share-candidates.mjs'

const python=process.env.PAIR_KC_PYTHON,upstream=process.env.PAIR_KC_UPSTREAM
const owner={principal:'pattern-owner',project:'pattern-project'},guard=()=>true
const notePath='wiki/concepts/method.md',note='---\ntitle: Fixture method\ndescription: Synthetic example\ntype: concept\nupdated: 2026-12-26\n---\n# Fixture method\n\nCalibrate the synthetic load at 2.35 mm.\n'
const digest=async root=>canonicalDigest(await readCanonicalTree(root))

test('stock pattern pull and share preview use independently selected sources, review before managed CURRENT, then publish only a confirmed new exchange copy',async t=>{
 assert.ok(python&&upstream,'Shipped shared Python and exact original KC are required.')
 const base=await realpath(await mkdtemp(join(process.env.PAIR_TEST_SCRATCH||tmpdir(),'pair-patterns-')))
 const origin=join(base,'共享来源'),share=join(base,'exchange'),out=join(base,'possible-output'),dir=join(base,'registry'),jobs=join(base,'private-jobs')
 let registry,picker,service,selected;const life=new AbortController(),task=new AbortController()
 t.after(async()=>{try{picker?.close();await service?.close();await registry?.closeKcOutputs()}finally{await rm(base,{recursive:true,force:true})}})
 await Promise.all([origin,share,out,dir,jobs].map(x=>mkdir(x)))
 await mkdir(join(origin,'wiki','concepts'),{recursive:true});await writeFile(join(origin,...notePath.split('/')),note)
 await writeFile(join(share,'original.bin'),Buffer.from([0,1,255]))
 const pickScope='selected-patterns',pickOpts={scope:pickScope,taskSignal:task.signal,guard}
 picker=createNativeKcDirectoryGrants({getPicker:()=>({kind:'native',pick:async()=>selected}),signal:life.signal,importRuntime:{python,tempRoot:jobs}})
 async function take(kind,path,other){selected=path;const {directoryReceiptId}=await picker.pick({kind,...pickOpts})
  if(other)await assert.rejects(picker.take({kind:other,directoryReceiptId,...pickOpts}),{code:'KC_DIRECTORY_GRANT_REQUIRED'})
  return picker.take({kind,directoryReceiptId,...pickOpts})
 }
 registry=await createRegistry({dataRoot:dir,python,upstream})
 const v=await registry.createVault({...owner,label:'Pattern test',guard})
 async function publish(draft){const review=await v.previewDraft({draftId:draft.draftId,guard});assert.equal(review.canApprove,true,JSON.stringify(review.findings))
  const r=await v.approveDraft({draftId:draft.draftId,reviewDigest:review.reviewDigest,reviewer:owner.principal,guard});assert.equal(r.committed,true)}
 await publish(await v.prepareKcOperation({operation:{kind:'init'},guard}))
 const baseState=await v.getState({guard}),originalDigest=await digest(origin)
 const pull=await take('pattern-pull',origin,'share-input')
 if(process.platform==='win32'){assert.ok(pull.kcPatternSelection?.windows?.base);assert.equal(pull.kcShareInputSelection,undefined)}
 const operation={kind:'pattern-pull',overwrite:false}
 const draft=await v.prepareKcOperation({operation,authorizedDirectory:pull,expectedSnapshotId:baseState.snapshotId,guard})
 assert.equal(draft.kcOperation.kind,'pattern-pull');assert.equal(draft.kcOperation.sourceDigest,originalDigest)
 assert.equal((await v.getState({guard})).snapshotId,baseState.snapshotId);await publish(draft)
 const local=await v.publishedView({guard});assert.notEqual(local.snapshotId,baseState.snapshotId);assert.equal(await digest(origin),originalDigest)
 assert.match(await readFile(join(local.root,...notePath.split('/')),'utf8'),/2\.35 mm/)
 const repeat=await v.prepareKcOperation({operation,authorizedDirectory:await take('pattern-pull',origin),expectedSnapshotId:local.snapshotId,guard})
 assert.equal(repeat.unchanged,true);assert.equal(repeat.draftId,undefined)
 const localDigest=await digest(local.root),shareDigest=await digest(share)
 const sharePin=await take('share-input',share,'pattern-pull'),destPin=await take('share-output',out)
 if(process.platform==='win32'){assert.ok(sharePin.kcShareInputSelection?.windows?.base);assert.equal(sharePin.kcPatternSelection,undefined)}
 service=createKcShareCandidates({kcRoot:upstream,pythonPath:python,jobRoot:jobs,signal:life.signal})
 const common={scope:pickScope,taskSignal:task.signal,guard,operation:{kind:'share',file:notePath},sourceSnapshotId:local.snapshotId,
  verifySourceCurrent:async ({sourceSnapshotId,sourceDigest})=>sourceSnapshotId===(await v.getState({guard})).snapshotId&&sourceDigest===localDigest,vaultStageRoot:local.root}
 async function fresh(name){const source=await take('share-input',share),target=await take('share-output',out,'export-vault')
  return service.prepare({...common,sharedDirectoryPin:source,destinationDirectoryPin:target,newName:name})}
 if(process.platform==='win32'){assert.ok(destPin.kcShareOutputSelection?.windows?.base);assert.equal(destPin.kcExportSelection,undefined)}
 const r=await service.prepare({...common,sharedDirectoryPin:sharePin,destinationDirectoryPin:destPin,newName:'ProposedExchange'})
 assert.equal(r.published,false);assert.equal(r.sharedSnapshotDigest,shareDigest)
 const planText=JSON.stringify({plan:r.plan,applied:r.applied})
 assert.equal(planText.includes(jobs),false);assert.equal(planText.includes(jobs.replaceAll('\\','/')),false)
 const candidate={candidateId:r.candidateId,scope:pickScope,guard}
 const page=await service.readInventory({...candidate,offset:0,limit:100})
 assert.ok(page.items.some(x=>x.path==='original.bin'&&x.origin==='retained-from-selected-shared-directory'))
 assert.ok(page.items.some(x=>x.path===notePath&&x.origin==='changed-by-original-share'))
 let called=false
 await assert.rejects(service.approve({...candidate,confirmedWholeCopy:false,reviewDigest:r.reviewDigest,humanApproval:async()=>{called=true;return true}}),{code:'KC_SHARE_HUMAN_APPROVAL_REQUIRED'});assert.equal(called,false)
 assert.equal((await service.cancel(candidate)).cancelled,true)
 assert.equal(await digest(share),shareDigest);assert.equal(await digest(origin),originalDigest);assert.equal(await digest(local.root),localDigest);assert.deepEqual(await readdir(out),[])
 const changed=await fresh('ReviewedExchange'),approved=row=>({scope:pickScope,guard,candidateId:row.candidateId,confirmedWholeCopy:true,reviewDigest:row.reviewDigest,humanApproval:async proof=>{
  assert.equal(proof.inventorySha256,row.inventorySha256);assert.equal(proof.sourceDigest,localDigest);assert.equal(proof.outputDirectoryPath,out);assert.equal(proof.outputName,row.outputName);return true}})
 const updated=Buffer.from([11,22,33]);await writeFile(join(share,'original.bin'),updated)
 await assert.rejects(service.approve(approved(changed)),{code:'KC_SHARE_SHARED_CHANGED'});assert.deepEqual(await readdir(out),[])
 assert.equal((await service.cancel({candidateId:changed.candidateId,scope:pickScope,guard})).cancelled,true)
 const revised=await digest(share),ready=await fresh('ReviewedExchange'),receipt=await service.approve(approved(ready))
 assert.equal(receipt.published,true);assert.equal(receipt.existingRootUpdated,false);assert.equal(receipt.status,'published-new-local-copy')
 assert.equal(receipt.fileCount,ready.outputFileCount);assert.equal(receipt.directoryCount,ready.outputDirectoryCount)
 if(process.platform==='win32')assert.ok(receipt.warnings.includes('DIRECTORY_SYNC_UNCONFIRMED'))
 const output=join(out,'ReviewedExchange');assert.equal(await digest(output),ready.outputSnapshotDigest)
 assert.deepEqual(await readFile(join(output,'original.bin')),updated);assert.match(await readFile(join(output,...notePath.split('/')),'utf8'),/2\.35 mm/)
 await assert.rejects(fresh('ReviewedExchange'),{code:'KC_SHARE_OUTPUT_EXISTS'})
 assert.equal(await digest(output),ready.outputSnapshotDigest);assert.equal(await digest(share),revised);assert.equal(await digest(origin),originalDigest);assert.equal(await digest(local.root),localDigest)
 assert.deepEqual(await readdir(out),['ReviewedExchange'])
})


test('native copy receipts distinguish normal successful completion from a failed child and keep its fixed business refusal',()=>{
 const made=(code,receipt)=>spawnSync(process.execPath,['-e',`process.stdout.write(JSON.stringify(${JSON.stringify(receipt)}));process.exitCode=${code}`],{encoding:'utf8',windowsHide:true})
 const completed={ok:true,files:[],directories:[],excluded:[]},refused={ok:false,error:'KC_DIRECTORY_CHANGED'}
 const parse=p=>nativeCopyProcessReceipt(p.status,p.signal,p.stdout)
 assert.deepEqual(parse(made(0,completed)),completed)
 assert.deepEqual(parse(made(1,completed)),{ok:false,error:'KC_DIRECTORY_COPY_FAILED'})
 assert.deepEqual(parse(made(1,refused)),refused)
 assert.deepEqual(nativeCopyProcessReceipt(null,'SIGTERM',JSON.stringify(completed)),{ok:false,error:'KC_DIRECTORY_COPY_FAILED'})
 assert.deepEqual(nativeCopyProcessReceipt(0,null,'not JSON'),{ok:false,error:'KC_DIRECTORY_COPY_FAILED'})
})
