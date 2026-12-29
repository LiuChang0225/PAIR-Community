import test from 'node:test'
import assert from 'node:assert/strict'
import {spawnSync} from 'node:child_process'
import {createHash} from 'node:crypto'
import {mkdir, mkdtemp, readFile, realpath, rm} from 'node:fs/promises'
import {join, isAbsolute} from 'node:path'
import {tmpdir} from 'node:os'
import {fileURLToPath} from 'node:url'
import {createRegistry} from '../core/registry.mjs'
import {prepareWindowsProfileStorage} from '../host/windows-profile-storage.mjs'

// Ordinary product transaction, never pointed at an installed profile or an external linked library.
const scope={principal:'reopen-fixture-owner',project:'reopen-fixture-project'}
const guard=()=>true
const publication=async commit=>{assert.equal(await guard(),true);await commit()}
const hash=bytes=>createHash('sha256').update(bytes).digest('hex')
const pagePath='wiki/concepts/reopen-calibration.md'
const pageTitle='Asterkin Calibration'
const text='Asterkin calibration: the synthetic limit is 1.20 mm.'
const python=process.env.PAIR_KC_PYTHON,upstream=process.env.PAIR_KC_UPSTREAM
const file=fileURLToPath(import.meta.url)
async function pointer(root,vaultId){
 const dir=join(root,'vaults',vaultId)
 const data=JSON.parse(await readFile(join(dir,'CURRENT'),'utf8'))
 assert.match(data.manifestId,/^[A-Za-z0-9_-]+$/)
 const manifest=await readFile(join(dir,'manifests',data.manifestId+'.json'))
 assert.equal(hash(manifest),data.sha256)
 return data
}
async function worker(action,base,input){
 assert.ok(python&&isAbsolute(python)&&upstream&&isAbsolute(upstream),'Use the exact PAIR shared Python and pinned KC source.')
 const profile=join(base,'profile'),dataRoot=join(profile,'pair-kb-lite')
 const own=new AbortController()
 // Each subprocess owns only this synthetic per-profile directory. The real
 // Windows observer is invoked without turning on native product admission.
 if(process.platform==='win32'){process.env.DSH_HOME=profile;process.env.PAIR_KB_LITE_DATA_ROOT=dataRoot}
 const profileStorage=process.platform==='win32'?await prepareWindowsProfileStorage({dataRoot,python,signal:own.signal}):null
 const registry=await createRegistry({dataRoot,python,upstream,profileStorage})
 try{
  if(action==='create'){
   const vault=await registry.createVault({...scope,label:'本地技术资料',template:'general-v1',kcCanonical:true,guard,commitBoundary:publication})
   const empty=await vault.getState({guard});assert.equal(empty.kcCanonical,true);assert.equal(empty.kcBound,false)
   const original=join(base,'标定说明.docx')
   const doc=spawnSync(python,['-I','-B','-X','utf8','-c','import sys; from docx import Document; d=Document(); d.add_paragraph(sys.argv[2]); d.save(sys.argv[1])',original,text],{encoding:'utf8',timeout:30000,windowsHide:true})
   assert.equal(doc.status,0,doc.stderr||doc.error?.message)
   const originalSha256=hash(await readFile(original))
   const imported=await vault.importFile({authorizedPath:original,fileName:'标定说明.docx',guard,commitBoundary:publication})
   assert.equal(imported.committed,true);assert.equal(imported.parseState,'ready');assert.equal(imported.sha256,originalSha256)
   const before=await vault.publishedView({guard})
   const markdown=['---','title: '+pageTitle,'description: Synthetic bench standard.','type: concept','sources: ['+JSON.stringify(imported.kcRawPath)+']','---','# '+pageTitle,'',text,''].join('\n')
   const draft=await vault.prepareKcOperation({operation:{kind:'skill-draft',changes:[{path:pagePath,markdown}]},expectedSnapshotId:before.snapshotId,ownerTask:'reopen-fixture-task',guard})
   const preview=await vault.previewDraft({draftId:draft.draftId,guard})
   assert.equal(preview.canApprove,true,JSON.stringify(preview.findings));assert.ok(preview.changes.some(c=>c.path===pagePath))
   assert.equal((await vault.publishedView({guard})).snapshotId,before.snapshotId)
   const committed=await vault.approveDraft({draftId:draft.draftId,reviewDigest:preview.reviewDigest,reviewer:scope.principal,guard,commitBoundary:publication})
   assert.equal(committed.committed,true)
   const now=await vault.publishedView({guard});assert.notEqual(now.snapshotId,before.snapshotId)
   assert.ok(Array.isArray(vault.creationWarnings));assert.equal(Object.isFrozen(vault.creationWarnings),true)
   if(process.platform==='win32')assert.ok(vault.creationWarnings.includes('COMMIT_DURABILITY_UNCONFIRMED'))
   return {pid:process.pid,vaultId:empty.vaultId,previous:before.snapshotId,snapshotId:now.snapshotId,pointer:await pointer(dataRoot,empty.vaultId),docId:imported.docId,versionId:imported.versionId,raw:imported.kcRawPath,originalSha256,pageHash:hash(Buffer.from(markdown))}
  }
  assert.equal(action,'reopen')
  const vault=await registry.getVault({vaultId:input.vaultId,...scope,guard})
  const state=await vault.getState({guard});assert.equal(state.kcCanonical,true);assert.equal(state.kcBound,false);assert.equal(state.kcWritebackPending,false);assert.equal(state.pendingDrafts.length,0)
  assert.equal(state.documents.length,1);assert.equal(state.documents[0].docId,input.docId);assert.equal(state.documents[0].versions.length,1);assert.equal(state.documents[0].activeVersionId,input.versionId)
  assert.deepEqual(await pointer(dataRoot,input.vaultId),input.pointer)
  const view=await vault.publishedView({guard});assert.equal(view.snapshotId,input.snapshotId);assert.notEqual(view.snapshotId,input.previous)
  const original=await vault.readKcSource({relativePath:input.raw,expectedSnapshotId:view.snapshotId,guard})
  assert.equal(original.sha256,input.originalSha256);assert.equal(hash(original.bytes),input.originalSha256)
  const page=await readFile(join(view.root,...pagePath.split('/')));assert.equal(hash(page),input.pageHash)
  const query=await vault.runKcRead({command:'vault-query',options:{query:pageTitle},guard})
  assert.equal(query.ok,true);assert.ok(query.data.results.some(r=>r.rel_path===pagePath))
  const history=await vault.history({guard});assert.ok(history.some(e=>e.snapshotId===input.previous))
  assert.deepEqual(await pointer(dataRoot,input.vaultId),input.pointer)
  return {pid:process.pid,sourceChecked:true,noteFound:true,snapshotId:view.snapshotId}
 }finally{await registry.closeKcOutputs();own.abort()}
}
if(process.argv[2]==='--managed-lifecycle-worker'){
 const chunks=[];for await(const chunk of process.stdin)chunks.push(chunk)
 const {action,base,input}=JSON.parse(Buffer.concat(chunks).toString('utf8'))
 process.stdout.write(JSON.stringify(await worker(action,base,input)))
}else test('managed KC: actual create → Word import → review/publication → new process sees exact source, Wiki search and CURRENT',async t=>{
 const qa=process.env.PAIR_TEST_SCRATCH||tmpdir()
 const base=await realpath(await mkdtemp(join(qa,'pair-managed-reopen-')))
 t.after(()=>rm(base,{recursive:true,force:true}))
 await mkdir(join(base,'profile'));await mkdir(join(base,'profile','pair-kb-lite'))
 const child=(action,input={})=>{
  const result=spawnSync(process.execPath,[file,'--managed-lifecycle-worker'],{input:JSON.stringify({action,base,input}),encoding:'utf8',timeout:90000,windowsHide:true})
  assert.equal(result.status,0,result.stderr||result.error?.message||result.signal)
  return JSON.parse(result.stdout)
 }
 const created=child('create'),reopened=child('reopen',created)
 assert.notEqual(created.pid,reopened.pid)
 assert.deepEqual(reopened,{pid:reopened.pid,sourceChecked:true,noteFound:true,snapshotId:created.snapshotId})
})
