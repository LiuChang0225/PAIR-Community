import test from 'node:test'
import assert from 'node:assert/strict'
import * as fs from 'node:fs/promises'
import { join } from 'node:path'
import { tmpdir } from 'node:os'
import { fileURLToPath } from 'node:url'
import { canonicalDir,sha256 } from '../core/common.mjs'
import { canonicalDigest,readCanonicalTree } from '../core/kc-parity-vault.mjs'
import { createRegistry } from '../core/registry.mjs'
import { runOriginalKc } from '../runtime/kc-original-runner.mjs'
import { createKcShareCandidates } from '../host/kc-share-candidates.mjs'
const kcRoot=fileURLToPath(new URL('../vendor/knowledge-compiler/',import.meta.url)),pythonPath=process.env.PAIR_KC_PYTHON
const ownerScope={principal:'synthetic-user',project:'synthetic-project'}
const note=(title,body)=>'---\ntitle: "'+title+'"\ntype: concept\ndescription: Synthetic test.\nupdated: 2026-12-26\nsources: ["https://example.invalid/reference"]\n---\n\n# '+title+'\n\n'+body+'\n'
const path='wiki/concepts/calibration.md',blocked='wiki/concepts/private.md',existing='wiki/patterns/retained.md'
const digest=async p=>canonicalDigest(await readCanonicalTree(p,{excludeGit:true}))
async function fixture(t){
  assert.ok(pythonPath&&process.platform==='darwin')
  const root=await fs.realpath(await fs.mkdtemp(join(tmpdir(),'kc-existing-host-synthetic-')))
  const [original,shared,jobs,durable,dataRoot]=['source','shared','jobs','durable','data'].map(p=>join(root,p))
  for(const p of [original,shared,jobs,durable,dataRoot])await fs.mkdir(p,{mode:0o700})
  const run=(command,options,grant)=>runOriginalKc({kcRoot,pythonPath,stageRoot:original,sharedStageRoot:shared,command,options,grant})
  assert.equal((await run('vault-init',{},{writeStage:true,shared:true})).ok,true)
  assert.equal((await run('vault-sync-patterns',{operation:'init-repo'},{shared:true,writeSharedStage:true})).ok,true)
  await fs.writeFile(join(original,path),note('Calibration','Synthetic calibration 2.35 mm.'))
  await fs.writeFile(join(original,blocked),note('Private','Synthetic base salary budget.'))
  await fs.writeFile(join(shared,existing),note('Shared reference','Retained synthetic text.'))
  await fs.mkdir(join(shared,'.git'),{recursive:true});await fs.writeFile(join(shared,'.git','HEAD'),'Synthetic .git metadata unchanged.')
  const registry=await createRegistry({dataRoot,python:pythonPath,upstream:kcRoot}),state={allowed:true,current:true,exclusive:true},guard=()=>state.allowed
  const vault=await registry.createVault({...ownerScope,label:'Synthetic source library',kcCanonical:true,guard})
  const bind=await vault.prepareBindOriginalVault({authorizedDirectory:await canonicalDir(original),guard})
  const reviewed=await vault.previewDraft({draftId:bind.draftId,guard})
  assert.equal(reviewed.canApprove,true)
  await vault.approveDraft({draftId:bind.draftId,reviewDigest:reviewed.reviewDigest,reviewer:ownerScope.principal,guard})
  const view=await vault.publishedShareView({guard})
  assert.equal(view.kcBound,true);assert.equal(view.sourceRoots.length,2)
  assert.deepEqual(view.sourceRoots[1],await canonicalDir(original))
  const services=[],make=()=>{const owner=new AbortController(),task=new AbortController(),service=createKcShareCandidates({kcRoot,pythonPath,jobRoot:jobs,transactionRoot:durable,signal:owner.signal});services.push(service);return {owner,task,service}}
  t.after(async()=>{for(const s of services)await s.close();await fs.rm(root,{recursive:true,force:true})})
  const live=make(),sharedDirectoryPin=await canonicalDir(shared)
  const commonFor=(target=live)=>({scope:'synthetic-task',ownerScope,taskSignal:target.task.signal,guard,sharedDirectoryPin})
  const prepare=(extra={})=>live.service.prepareExisting({...commonFor(),sourceSnapshotId:view.snapshotId,vaultStageRoot:view.root,
    verifySourceCurrent:async ({sourceSnapshotId,sourceDigest})=>{
      if(!state.current)return null
      const now=await vault.publishedShareView({guard})
      if(now.snapshotId!==sourceSnapshotId||now.sourceDigest!==sourceDigest)return null
      return {...now,sourceSnapshotId:now.snapshotId,scope:ownerScope}
    },operation:{kind:'share',allClean:true},...extra})
  const req=(r,extra={})=>({...commonFor(),candidateId:r.candidateId,...extra})
  const confirmExclusiveWindow=async proof=>{
    const known=await registry.knownBoundTargets({targetPin:proof.targetPin,guard})
    return {exclusive:state.exclusive,noOtherKnownWriter:known.scanComplete&&!known.knownBoundTarget,targetIdentity:proof.targetIdentity}
  }
  const approve=(r,extra={})=>live.service.approveExisting(req(r,{reviewDigest:r.reviewDigest,reviewer:ownerScope.principal,
    humanApproval:proof=>proof.reviewDigest===r.reviewDigest&&proof.outputDirectoryPath===shared&&proof.candidateId===r.candidateId,
    confirmExclusiveWindow,...extra}))
  const recovery=(target,r,choice,extra={})=>({...commonFor(target),reviewDigest:r.reviewDigest,choice,reviewer:ownerScope.principal,humanApproval:proof=>proof.reviewDigest===r.reviewDigest&&proof.outputDirectoryPath===shared&&proof.choice===choice,confirmExclusiveWindow,...extra})
  return {root,original,shared,jobs,durable,dataRoot,registry,vault,view,state,make,...live,commonFor,prepare,req,approve,recovery,targetBefore:await digest(shared),sourceBefore:await digest(original)}
}
test('native adapter exact existing root: true source physical pin, original sanitized diff/inventory and explicit human/exclusive controls, keep Git/raw/source unchanged',async t=>{
  const f=await fixture(t)
  assert.deepEqual(await f.registry.knownBoundTargets({targetPin:await canonicalDir(f.original),guard:()=>true}),{knownBoundTarget:true,scanComplete:true})
  assert.deepEqual(await f.registry.knownBoundTargets({targetPin:await canonicalDir(f.shared),guard:()=>true}),{knownBoundTarget:false,scanComplete:true})
  await assert.rejects(f.prepare({sharedDirectoryPin:await canonicalDir(f.original)}),{code:'KC_SHARE_DIRECTORY_OVERLAP'})
  const r=await f.prepare()
  assert.equal(r.mode,'existing-local-shared-root');assert.equal(r.published,false);assert.equal(r.requiresExclusiveWindow,true)
  assert.equal(r.outputDirectoryPath,f.shared);assert.equal(r.beforeDigest,f.targetBefore)
  assert.ok(r.transactionId&&r.reviewDigest);assert.ok(r.changes.some(c=>c.path===path))
  assert.equal(await digest(f.shared),f.targetBefore)
  await assert.rejects(f.service.preview(f.req(r,{scope:'different-task'})),{code:'KC_SHARE_CANDIDATE_UNAVAILABLE'})
  const preview=await f.service.preview(f.req(r));assert.equal(preview.reviewDigest,r.reviewDigest)
  const out=await f.service.readOutput(f.req(r,{path}));const exact=Buffer.from(out.data,'base64')
  assert.equal(sha256(exact),out.sha256);assert.match(exact.toString(),/2\.35 mm/)
  assert.equal((await f.service.readChange(f.req(r,{path,side:'after'}))).sha256,out.sha256)
  assert.ok((await f.service.readOriginalResult(f.req(r,{field:'applied'}))).data)
  await assert.rejects(f.service.approve(f.req(r,{reviewDigest:r.reviewDigest,confirmedWholeCopy:true,humanApproval:()=>true})),{code:'KC_SHARE_HUMAN_APPROVAL_REQUIRED'})
  await assert.rejects(f.approve(r,{humanApproval:()=>false}),{code:'HUMAN_APPROVAL_REQUIRED'})
  const denial=await f.service.approvalDisposition(f.req(r,{reviewDigest:r.reviewDigest}));assert.equal(denial.published,false);assert.equal(denial.safeCancel,true);assert.equal(denial.status,'not-admitted');await assert.rejects(f.service.approvalDisposition(f.req(r,{reviewDigest:'0'.repeat(64)})),{code:'KC_SHARE_CANDIDATE_UNAVAILABLE'})
  f.state.exclusive=false;await assert.rejects(f.approve(r),{code:'KC_SHARE_EXCLUSIVE_WINDOW_REQUIRED'});f.state.exclusive=true
  f.state.current=false;await assert.rejects(f.approve(r),{code:'KC_SHARE_SOURCE_CHANGED'});f.state.current=true
  await fs.appendFile(join(f.shared,existing),'\nLater external edit.');await assert.rejects(f.approve(r),{code:'KC_SHARED_TARGET_CHANGED'})
  assert.match(await fs.readFile(join(f.shared,existing),'utf8'),/Later external edit/)
  await fs.writeFile(join(f.shared,existing),note('Shared reference','Retained synthetic text.'))
  const done=await f.approve(r)
  assert.equal(done.status,'published-existing-local-shared-root');assert.equal(done.existingRootUpdated,true);assert.equal(done.published,true)
  assert.deepEqual(await fs.readFile(join(f.shared,path)),exact)
  assert.equal(await digest(f.shared),r.afterDigest);assert.equal(await digest(f.original),f.sourceBefore)
  assert.equal(await fs.readFile(join(f.shared,'.git','HEAD'),'utf8'),'Synthetic .git metadata unchanged.')
  await assert.rejects(fs.access(join(f.shared,blocked)),{code:'ENOENT'})
  assert.equal((await f.service.statusExisting(f.commonFor())).pending,false)
  assert.deepEqual(await fs.readdir(f.jobs),[])
})
test('native direct candidate cancellation with stale source, journal uncertain receipt, fresh owner re-pick and exact rollback',async t=>{
  const f=await fixture(t),r=await f.prepare()
  f.state.current=false
  assert.equal((await f.service.approvalDisposition(f.req(r,{reviewDigest:r.reviewDigest}))).safeCancel,true)
  const cancel=await f.service.cancelExisting(f.req(r));assert.equal(cancel.cancelled,true)
  f.state.current=true;assert.equal(await digest(f.shared),f.targetBefore)
  const candidate=await f.prepare()
  const interrupted=await f.approve(candidate,{commitBoundary:async()=>{throw Error('synthetic local receipt failure')}})
  await assert.rejects(f.service.approvalDisposition(f.req(candidate,{reviewDigest:candidate.reviewDigest})),{code:'KC_SHARE_CANDIDATE_UNAVAILABLE'})
  assert.equal(interrupted.published,null);assert.equal(interrupted.requiresExplicitRecovery,true)
  await f.service.close()
  const newOwner=f.make(),status=await newOwner.service.statusExisting(f.commonFor(newOwner))
  assert.equal(status.pending,true);assert.equal(status.reviewDigest,candidate.reviewDigest);assert.equal(status.locked,false)
  await assert.rejects(newOwner.service.recoverExisting(f.recovery(newOwner,candidate,'rollback',{humanApproval:()=>false})),{code:'HUMAN_APPROVAL_REQUIRED'})
  // A normal native owner close cancels a genuinely suspended recovery
  // confirmation, awaits the lock release and leaves durable pending state.
  let entered,release
  const pendingConfirm=new Promise(ok=>{release=ok}),started=new Promise(ok=>{entered=ok})
  const attempt=newOwner.service.recoverExisting(f.recovery(newOwner,candidate,'rollback',{confirmExclusiveWindow:async()=>{entered();await pendingConfirm;return null}}))
  const failed=assert.rejects(attempt,{code:'OPERATION_CANCELLED'})
  await started;await newOwner.service.close();await failed;release()
  const reopened=f.make()
  const pending=await reopened.service.statusExisting(f.commonFor(reopened))
  assert.equal(pending.pending,true);assert.equal(pending.locked,false)
  f.state.current=false
  const back=await reopened.service.recoverExisting(f.recovery(reopened,candidate,'rollback'))
  assert.equal(back.rolledBack,true);assert.equal(back.existingRootUpdated,false)
  assert.equal(await digest(f.shared),f.targetBefore)
  assert.equal((await reopened.service.statusExisting(f.commonFor(reopened))).pending,false)
  await assert.rejects(fs.access(join(f.shared,path)),{code:'ENOENT'})
})
test('registry reserves inactive bound aliases conservatively and refuses exclusivity during unknown registry writer',async t=>{
  const f=await fixture(t)
  const pin=await canonicalDir(f.shared)
  const known=await f.registry.knownBoundTargets({targetPin:pin,guard:()=>true});assert.equal(known.scanComplete,true)
  const root=join(f.dataRoot,'vaults',f.view.vaultId)
  await fs.mkdir(join(root,'write-lock'));assert.equal((await f.registry.knownBoundTargets({targetPin:pin,guard:()=>true})).scanComplete,false)
  await fs.rmdir(join(root,'write-lock'))
  const child=join(f.original,'wiki');const nested=await f.registry.knownBoundTargets({targetPin:await canonicalDir(child),guard:()=>true})
  assert.deepEqual(nested,{knownBoundTarget:true,scanComplete:true})
  await fs.writeFile(join(f.dataRoot,'vaults','unknown-registry-entry'),'synthetic damaged root')
  assert.equal((await f.registry.knownBoundTargets({targetPin:pin,guard:()=>true})).scanComplete,false)
})
