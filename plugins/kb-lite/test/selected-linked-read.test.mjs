import test from 'node:test'
import assert from 'node:assert/strict'
import {spawnSync} from 'node:child_process'
import {createHash} from 'node:crypto'
import {mkdir,mkdtemp,readFile,realpath,rm,writeFile,readdir} from 'node:fs/promises'
import {join} from 'node:path'
import {tmpdir} from 'node:os'
import {fileURLToPath} from 'node:url'
import {createRegistry} from '../core/registry.mjs'
import {canonicalDigest,readCanonicalTree} from '../core/kc-parity-vault.mjs'
import {createNativeKcDirectoryGrants} from '../host/native-kc-directory.mjs'
import {runOriginalKc} from '../runtime/kc-original-runner.mjs'

const python=process.env.PAIR_KC_PYTHON,upstream=process.env.PAIR_KC_UPSTREAM
const name='wiki/concepts/检具.md',title='Arbor calibration',hash=b=>createHash('sha256').update(b).digest('hex')
const guard=()=>true,scope={principal:'linked-owner',project:'reading-project',guard}
const here=fileURLToPath(import.meta.url)
async function cold({dir,vaultId,snapshotId,sourceHash,changed}){
 const r=await createRegistry({dataRoot:dir,python,upstream})
 try{
  const v=await r.getVault({...scope,vaultId}),state=await v.getState({guard})
  assert.equal(state.kcBound,true);assert.equal(state.kcWritebackPending,false);assert.equal(state.snapshotId,snapshotId)
  if(changed){await assert.rejects(v.publishedView({guard}),{code:'KC_BOUND_EXTERNAL_CHANGED'});return {conflict:true,pid:process.pid}}
  const p=await v.publishedView({guard});assert.equal(p.snapshotId,snapshotId)
  const query=await v.runKcRead({command:'vault-query',options:{query:title},guard})
  assert.equal(query.ok,true);assert.ok(query.data.results.some(row=>row.rel_path===name))
  assert.equal(hash(await readFile(join(p.root,...name.split('/')))),sourceHash)
  if(process.platform==='win32'){
   // A legitimate private preview does not authorize an unqualified mutation
   // of the linked original. Managed imports use their usual writable path.
   const draft=await v.prepareKcOperation({operation:{kind:'cli',command:'vault-extract',options:{ref:'raw/gauge.csv'}},guard})
   const review=await v.previewDraft({draftId:draft.draftId,guard});assert.equal(review.canApprove,true)
   await assert.rejects(v.approveDraft({draftId:draft.draftId,reviewDigest:review.reviewDigest,reviewer:scope.principal,guard}),{code:'KC_BOUND_OPERATION_UNQUALIFIED'})
   const unchanged=await v.getState({guard});assert.equal(unchanged.snapshotId,snapshotId);assert.equal(unchanged.kcWritebackPending,false)
  }
  return {read:true,pid:process.pid}
 }finally{await r.closeKcOutputs()}
}
if(process.argv[2]==='--linked-read-worker'){
 const chunks=[];for await(const c of process.stdin)chunks.push(c)
 process.stdout.write(JSON.stringify(await cold(JSON.parse(Buffer.concat(chunks)))))
}else test('open explicitly linked KC folder → approve initial binding → new PAIR process reads original and detects later ordinary source edits without overwriting',async t=>{
 assert.ok(python&&upstream,'Use the shipped shared interpreter and real pinned KC.')
 const base=await realpath(await mkdtemp(join(process.env.PAIR_TEST_SCRATCH||tmpdir(),'pair-linked-read-'))),dir=join(base,'registry'),original=join(base,'现有知识库'),tempRoot=join(base,'private')
 let r,picks,intake
 t.after(async()=>{try{picks?.close();await intake?.dispose();await r?.closeKcOutputs()}finally{await rm(base,{recursive:true,force:true})}})
 await Promise.all([dir,original,tempRoot].map(p=>mkdir(p)))
 const init=await runOriginalKc({kcRoot:upstream,pythonPath:python,stageRoot:original,command:'vault-init',options:{},grant:{writeStage:true}})
 assert.equal(init.ok,true);await init.dispose?.()
 const note='---\ntitle: Arbor calibration\ndescription: Synthetic shop note\ntype: concept\n---\n# Arbor calibration\n\nSynthetic threshold 1.20 mm.\n'
 await writeFile(join(original,...name.split('/')),note)
 await writeFile(join(original,'raw','gauge.csv'),'parameter,value\nthreshold,1.20\n')
 const before=canonicalDigest(await readCanonicalTree(original)),ctrl=new AbortController(),native={kind:'open-vault',scope:'selected-project/task',taskSignal:ctrl.signal,guard}
 picks=createNativeKcDirectoryGrants({getPicker:()=>({kind:'native',pick:async()=>original}),signal:ctrl.signal,importRuntime:{python,tempRoot}})
 const issued=await picks.pick(native);await assert.rejects(picks.take({...native,kind:'import-vault',directoryReceiptId:issued.directoryReceiptId}),{code:'KC_DIRECTORY_GRANT_REQUIRED'})
 const selected=await picks.take({...native,directoryReceiptId:issued.directoryReceiptId})
 if(process.platform==='win32'){assert.ok(selected.kcBoundSelection.windows.wiki);assert.equal(selected.kcImportSelection,undefined)}
 r=await createRegistry({dataRoot:dir,python,upstream})
 intake=await r.prepareNewLibrary({...scope,kind:'bind',label:'检具',ownerTask:'linked-task',authorizedDirectory:selected})
 assert.equal(intake.preview.canApprove,true);assert.equal((await r.listVaults(scope)).length,0)
 const ack=await intake.approve({reviewDigest:intake.preview.reviewDigest,guard,commitBoundary:commit=>commit()})
 assert.equal(ack.committed,true);const [state]=await r.listVaults(scope)
 assert.equal(state.kcBound,true);assert.equal(JSON.stringify(state).includes(original),false)
 assert.equal(canonicalDigest(await readCanonicalTree(original)),before)
 await intake.dispose();intake=null;await r.closeKcOutputs();r=null
 const location=join(dir,'vaults',ack.vaultId),pointer=await readFile(join(location,'CURRENT'))
 const call=changed=>{
  const result=spawnSync(process.execPath,[here,'--linked-read-worker'],{input:JSON.stringify({dir,vaultId:ack.vaultId,snapshotId:state.snapshotId,sourceHash:hash(note),changed}),encoding:'utf8',timeout:90000,windowsHide:true})
  assert.equal(result.status,0,result.stderr||result.error?.message||result.signal);return JSON.parse(result.stdout)
 }
 const first=call(false);assert.equal(first.read,true);assert.notEqual(first.pid,process.pid)
 assert.equal(canonicalDigest(await readCanonicalTree(original)),before)
 await writeFile(join(original,...name.split('/')),note+'An ordinary local author edit.\n')
 const after=canonicalDigest(await readCanonicalTree(original)),second=call(true)
 assert.equal(second.conflict,true);assert.notEqual(after,before);assert.deepEqual(await readFile(join(location,'CURRENT')),pointer)
 assert.equal(canonicalDigest(await readCanonicalTree(original)),after);assert.equal((await readdir(location)).includes('kc-writeback.json'),false)
})
