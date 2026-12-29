import test from 'node:test'
import assert from 'node:assert/strict'
import {spawn} from 'node:child_process'
import {once} from 'node:events'
import * as fs from 'node:fs/promises'
import {join} from 'node:path'
import {tmpdir} from 'node:os'
import {createRegistry} from '../core/registry.mjs'
import {canonicalDir,sha256,jsonBytes} from '../core/common.mjs'
import {withBindingAdmissionLock} from '../core/binding-admission.mjs'
import {runOriginalKc} from '../runtime/kc-original-runner.mjs'
import {canonicalDigest,readCanonicalTree} from '../core/kc-parity-vault.mjs'
const python=process.env.PAIR_KC_PYTHON,upstream=process.env.PAIR_KC_UPSTREAM,principal='qa-person',project='qa-project',guard=()=>true,scope={principal,project,ownerTask:'qa-task',guard},normal=fn=>fn()
const deferred=()=>{let resolve;return {promise:new Promise(y=>{resolve=y}),resolve}}
async function fixture(t){
 const root=await fs.realpath(await fs.mkdtemp(join(tmpdir(),'pair-bind-admission-')))
 t.after(()=>fs.rm(root,{recursive:true,force:true}))
 const dataRoot=join(root,'registry'),source=join(root,'original');await fs.mkdir(dataRoot);await fs.mkdir(source)
 const init=await runOriginalKc({kcRoot:upstream,pythonPath:python,stageRoot:source,command:'vault-init',grant:{writeStage:true}})
 assert.ok(init.ok);await init.dispose?.()
 await fs.writeFile(join(source,'raw','admission.txt'),'synthetic source bytes\n')
 const before=canonicalDigest(await readCanonicalTree(source))
 const [a,b]=await Promise.all([createRegistry({dataRoot,upstream,python}),createRegistry({dataRoot,upstream,python})])
 t.after(()=>Promise.all([a.closeKcOutputs(),b.closeKcOutputs()]))
 const pin=await canonicalDir(source)
 async function candidate(r,entry,label){
   if(entry==='new'){
     const x=await r.prepareNewLibrary({kind:'bind',label,...scope,authorizedDirectory:pin})
     const approve=commitBoundary=>x.approve({guard,reviewDigest:x.preview.reviewDigest,commitBoundary})
     return {approve,dispose:x.dispose,vaultId:x.vaultId}
   }
   const v=await r.createVault({label,...scope,kcCanonical:true})
   const info=await v.getState({guard}),d=await v.prepareBindOriginalVault({authorizedDirectory:pin,...scope})
   const rev=await v.previewDraft({draftId:d.draftId,guard})
   const approve=commitBoundary=>v.approveDraft({draftId:d.draftId,reviewDigest:rev.reviewDigest,reviewer:principal,guard,commitBoundary})
   return {approve,dispose:async()=>{},vaultId:info.vaultId}
 }
 return {a,b,dataRoot,pin,candidate,before,source}
}
for(const [left,right] of [['new','new'],['new','legacy'],['legacy','new'],['legacy','legacy']]){
 test('concurrent '+left+' / '+right+' binding across registry instances cannot publish two writable owners',{skip:!python||!upstream,timeout:30000},async t=>{
   const f=await fixture(t),x=await f.candidate(f.a,left,'Left library'),y=await f.candidate(f.b,right,'Right library')
   t.after(()=>Promise.all([x.dispose(),y.dispose()]))
   const entered=deferred(),release=deferred();let visible=false
   const commit=x.approve(async fn=>{entered.resolve();await release.promise;const r=await fn();visible=true;return r})
   try{
     await Promise.race([entered.promise,commit.then(()=>{throw Error('no publication boundary')})])
     await assert.rejects(y.approve(normal),{code:'KC_BUSY'})
     assert.equal(visible,false)
   }finally{release.resolve()}
   const receipt=await commit;assert.equal(receipt.committed,true)
   await assert.rejects(x.approve(normal))
   await Promise.all([x.dispose(),y.dispose()])
   const listed=await f.a.listVaults(scope)
   assert.equal(listed.filter(v=>v.kcBound).length,1);assert.equal(listed.find(v=>v.kcBound).vaultId,x.vaultId)
   assert.equal(listed.length,1+(right==='legacy'?1:0)) // a user-created empty legacy library is not an orphan
   assert.ok((await fs.readdir(join(f.dataRoot,'vaults'))).every(x=>!x.startsWith('.intake-')))
   assert.equal(canonicalDigest(await readCanonicalTree(f.source)),f.before)
   // Independent copy of an already bound original remains supported.
   const c=await f.b.prepareNewLibrary({kind:'import',label:'Copy',...scope,authorizedDirectory:f.pin})
   await c.approve({reviewDigest:c.preview.reviewDigest,guard,commitBoundary:normal});await c.dispose()
   assert.equal((await f.b.listVaults(scope)).filter(v=>v.kcBound).length,1)
 })
}
test('an interrupted holder in another Node process leaves no stale lock or owner',{timeout:15000},async t=>{
 const home=await fs.realpath(await fs.mkdtemp(join(tmpdir(),'pair-bind-os-lock-')))
 t.after(()=>fs.rm(home,{recursive:true,force:true}));const pin=await canonicalDir(home)
 const lib=new URL('../core/binding-admission.mjs',import.meta.url).href
 const js=`import {withBindingAdmissionLock} from ${JSON.stringify(lib)};await withBindingAdmissionLock(JSON.parse(process.argv[1]),{guard:()=>true},async()=>{process.stdout.write("acquired\\n");await new Promise(()=>setInterval(()=>{},30000))})`
 const child=spawn(process.execPath,['--input-type=module','-e',js,JSON.stringify(pin)],{stdio:['ignore','pipe','pipe']})
 const ended=once(child,'exit');t.after(()=>child.kill('SIGKILL'))
 await Promise.race([once(child.stdout,'data'),ended.then(()=>{throw Error('unexpected child exit')})])
 await assert.rejects(withBindingAdmissionLock(pin,{guard},async()=>{throw Error('lock was not exclusive')}),{code:'KC_BUSY'})
 child.kill('SIGKILL');await ended
 assert.equal(await withBindingAdmissionLock(pin,{guard},async()=>42),42)
 const names=await fs.readdir(home);assert.deepEqual(names,['.kb-lite-binding-admission']);assert.equal((await fs.stat(join(home,names[0]))).size,0)
})
test('pre-summary published manifest distinguishes deferred verification, genuine empty and unavailable',{skip:!python||!upstream},async t=>{
 const {a,dataRoot}=await fixture(t),v=await a.createVault({label:'Historical',...scope,kcCanonical:true}),s=await v.getState({guard})
 // A synthetic old-format manifest and its legitimate pointer. Never mutate a real vault.
 const dir=join(dataRoot,'vaults',s.vaultId),ptr=JSON.parse(await fs.readFile(join(dir,'CURRENT'),'utf8')),mf=join(dir,'manifests',ptr.manifestId+'.json')
 const m=JSON.parse(await fs.readFile(mf,'utf8'));delete m.overviewCounts
 const bytes=jsonBytes(m);await fs.writeFile(mf,bytes);await fs.writeFile(join(dir,'CURRENT'),jsonBytes({...ptr,sha256:sha256(bytes)}))
 assert.deepEqual(await v.overview({guard,allowLegacyScan:false}),{status:'select'})
 const empty=await v.overview({guard});assert.equal(empty.pageCount,0);assert.equal(empty.rawCount,0)
 const original=join(dir,'snapshots',s.snapshotId,'wiki');await fs.rename(original,original+'-unavailable')
 await assert.rejects(v.overview({guard,allowLegacyScan:false}));await assert.rejects(v.overview({guard}))
})
test('unrelated process uses the same claim through the real legacy registry; denied and failed confirmations leave no new registration',{skip:!python||!upstream,timeout:30000},async t=>{
 const f=await fixture(t),failed=await f.candidate(f.a,'new','Failed publication')
 await assert.rejects(failed.approve(async()=>{throw Error('simulated admission failure')}))
 await failed.dispose();assert.deepEqual(await f.a.listVaults(scope),[])
 const primary=await f.candidate(f.a,'new','Winner')
 const v=await f.b.createVault({label:'Existing empty library',...scope,kcCanonical:true})
 const info=await v.getState({guard}),draft=await v.prepareBindOriginalVault({authorizedDirectory:f.pin,...scope})
 const preview=await v.previewDraft({draftId:draft.draftId,guard})
 const payload={dataRoot:f.dataRoot,python,upstream,vaultId:info.vaultId,principal,project,draftId:draft.draftId,reviewDigest:preview.reviewDigest}
 const lib=new URL('../core/registry.mjs',import.meta.url).href
 const js=`import {createRegistry} from ${JSON.stringify(lib)};const x=JSON.parse(process.argv[1]),guard=()=>true,reg=await createRegistry(x);try{const v=await reg.getVault({...x,guard});await v.approveDraft({...x,reviewer:x.principal,guard,commitBoundary:fn=>fn()});process.stdout.write("unexpected publication")}catch(e){process.stdout.write(e.code??"unknown")}finally{await reg.closeKcOutputs()}`
 const receipt=await primary.approve(async fn=>{
    const child=spawn(process.execPath,['--input-type=module','-e',js,JSON.stringify(payload)],{stdio:['ignore','pipe','inherit']})
    let msg='';child.stdout.on('data',x=>msg+=x)
    const [code]=await once(child,'close');assert.equal(code,0);assert.equal(msg,'KC_BUSY')
    return fn()
 })
 assert.ok(receipt.committed);await primary.dispose()
 const rows=await f.a.listVaults(scope);assert.equal(rows.length,2);assert.deepEqual(rows.filter(x=>x.kcBound).map(x=>x.vaultId),[primary.vaultId])
 assert.equal((await v.getState({guard})).generation,0)
 assert.ok((await fs.readdir(join(f.dataRoot,'vaults'))).every(x=>!x.startsWith('.intake-')))
})
test('review transport preserves deep paths and every exclusion; oversize dossier is refused, not counted as fully shown',async t=>{
 const {createLiteService}=await import('../host/lite-service.mjs'),acl={principal:'qa',project:'qa',session:'qa',task:'qa',grantGeneration:'test1',signal:new AbortController().signal}
 const deep='wiki/'+('nested/'.repeat(78))+'user-index.md',peer={};let clears=0
 let changes=[{path:deep,kind:'added'}]
 const registry={listVaults:async()=>[],getVault:async()=>null,prepareNewLibrary:async()=>({preview:{draftId:'qa-draft',reviewDigest:'a'.repeat(64),changes,kcOperation:{kind:'import',excluded:['.git']},canApprove:true},dispose:async()=>{clears++}})}
 const service=createLiteService({registry,python:process.execPath,upstream:tmpdir(),resolveUiScope:async()=>acl,resolveAgentScope:async()=>null,humanApproval:async()=>true,humanCapabilities:async()=>({canManageDocuments:true,canApprove:true}),platformCapabilities:{review:true,ingest:true,rawRead:true,wikiRead:true},p1Capabilities:{kcParity:true},nativeKc:{directory:{available:()=>true,take:async()=>({})}}})
 t.after(()=>service.close())
 const prepare=()=>service.kcLibraryIntake(peer,{action:'prepare',kind:'import',label:'Synthetic',directoryReceiptId:'fixture',confirmed:true})
 const ok=await prepare();assert.equal(ok.preview.changes[0].path,deep);assert.deepEqual(ok.preview.kcOperation.excluded,['.git'])
 await service.kcLibraryIntake(peer,{action:'cancel',intakeId:ok.intakeId});assert.equal(clears,1)
 changes=Array.from({length:513},(_,i)=>({path:'raw/test-'+i+'.md',kind:'added'}))
 await assert.rejects(prepare(),{code:'RESULT_TOO_LARGE'});assert.equal(clears,2)
})
