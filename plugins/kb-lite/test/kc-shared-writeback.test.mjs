import test from 'node:test'
import assert from 'node:assert/strict'
import * as fs from 'node:fs/promises'
import { join,dirname } from 'node:path'
import { tmpdir } from 'node:os'
import { canonicalDir,sha256,jsonBytes } from '../core/common.mjs'
import { canonicalDigest,readCanonicalTree,captureCanonicalDirectory } from '../core/kc-parity-vault.mjs'
import { createSharedKcWriteback } from '../core/kc-shared-writeback.mjs'
import { prepareLocalPatternWorkflow } from '../host/kc-local-workflows.mjs'
import { runOriginalKc } from '../runtime/kc-original-runner.mjs'
const python=process.env.PAIR_KC_PYTHON,upstream=process.env.PAIR_KC_UPSTREAM
const scope={principal:'synthetic-owner',project:'synthetic-project'}
const sourceSnapshotId='snap_share-synthetic'
const guard=()=>true
const note=(title,body)=>'---\ntitle: "'+title+'"\ntype: concept\ndescription: Synthetic local calibration pattern.\nupdated: 2026-12-26\nsources: ["https://example.invalid/reference"]\n---\n\n# '+title+'\n\n'+body+'\n'
async function fixture(t){
  assert.ok(python&&upstream)
  const root=await fs.realpath(await fs.mkdtemp(join(tmpdir(),'kc-shared-synthetic-')))
  const receipts=[];t.after(async()=>{for(const x of receipts.reverse())await x.dispose();await fs.rm(root,{recursive:true,force:true})})
  const local=join(root,'local'),target=join(root,'shared'),jobs=join(root,'jobs'),durable=join(root,'durable')
  for(const p of [local,target,jobs,durable])await fs.mkdir(p,{mode:0o700})
  const runtime={python,upstream}
  const run=(command,options,grant)=>runOriginalKc({kcRoot:upstream,pythonPath:python,stageRoot:local,sharedStageRoot:target,command,options,grant})
  assert.equal((await run('vault-init',{}, {writeStage:true,shared:true})).ok,true)
  assert.equal((await run('vault-sync-patterns',{operation:'init-repo'},{shared:true,writeSharedStage:true})).ok,true)
  const existing='wiki/concepts/already-shared.md'
  await fs.writeFile(join(target,existing),note('Already shared','Synthetic other shared concept retained.'))
  await fs.mkdir(join(target,'.git'),{recursive:true})
  await fs.writeFile(join(target,'.git','fixture-marker'),'GIT-CONTROL-UNCHANGED')
  const one='wiki/concepts/method-a.md',two='wiki/concepts/method-b.md'
  await fs.writeFile(join(local,one),note('Method A','Reusable synthetic timing calibration pattern for an arbitrary fixture.'))
  await fs.writeFile(join(local,two),note('Method B','Reusable synthetic measurement verification pattern for an arbitrary fixture.'))
  await fs.writeFile(join(local,'wiki/concepts/private-blocked.md'),note('Private blocked','A synthetic base salary budget.'))
  const targetPin=await canonicalDir(target),sourcePin=await canonicalDir(local)
  const before=join(jobs,'captured-shared-before');await fs.mkdir(before)
  const sourceBefore=canonicalDigest(await readCanonicalTree(local)),targetBefore=canonicalDigest(await readCanonicalTree(target,{excludeGit:true}))
  await captureCanonicalDirectory(runtime,targetPin,before,{guard})
  const ac=new AbortController()
  const workflow=await prepareLocalPatternWorkflow({kcRoot:upstream,pythonPath:python,jobRoot:jobs,vaultStageRoot:local,sharedStageRoot:before,operation:{kind:'share',allClean:true},signal:ac.signal,guard})
  receipts.push(workflow)
  assert.ok(workflow.applied.shared_count>=2,JSON.stringify(workflow.applied))
  assert.ok(!workflow.applied.shared.some(x=>x.source==='wiki/concepts/private-blocked.md'))
  const verifyOriginalCandidate=async()=>{
    if(canonicalDigest(await readCanonicalTree(local))!==sourceBefore)return null
    const actual=await workflow.verifyCandidate()
    return {...actual,sourceSnapshotId,sourceDigest:workflow.sourceDigest,scope,sourceRoots:[sourcePin]}
  }
  const active=await createSharedKcWriteback({transactionRoot:durable,runtime})
  const input={targetPin,scope,sourceSnapshotId,sourceDigest:workflow.sourceDigest,expectedBeforeDigest:workflow.destinationBeforeDigest,expectedAfterDigest:workflow.destinationAfterDigest,workflowReviewDigest:workflow.reviewDigest,candidateRoot:workflow.candidateRoot,verifyOriginalCandidate,signal:ac.signal,guard}
  const prepare=()=>active.prepare(input)
  const authorizeHuman=r=>r.scope.principal===scope.principal&&r.scope.project===scope.project&&r.existingRootUpdate===true
  const confirmExclusiveWindow=r=>({exclusive:true,noOtherKnownWriter:true,targetIdentity:r.targetIdentity})
  const approval=(r,extra={})=>({targetPin,scope,transactionId:r.transactionId,expectedReviewDigest:r.reviewDigest,reviewer:scope.principal,authorizeHuman,confirmExclusiveWindow,verifyOriginalCandidate,signal:ac.signal,guard,...extra})
  const recover=(r,choice,extra={})=>({...approval(r),choice,...extra})
  return {root,local,target,jobs,durable,active,runtime,workflow,scope,targetPin,sourcePin,one,two,existing,sourceBefore,targetBefore,input,prepare,approval,recover}
}
const targetDigest=async f=>canonicalDigest(await readCanonicalTree(f.target,{excludeGit:true}))
const marker=async f=>assert.equal(await fs.readFile(join(f.target,'.git','fixture-marker'),'utf8'),'GIT-CONTROL-UNCHANGED')
test('actual original stock sanitized share existing selected root: explicit human/exclusive grant, live source/target CAS, no Git writes',async t=>{
  const f=await fixture(t)
  const receipt=await f.prepare()
  assert.equal(receipt.status,'prepared');assert.equal(receipt.published,false)
  assert.equal(await targetDigest(f),f.targetBefore)
  assert.equal(canonicalDigest(await readCanonicalTree(f.local)),f.sourceBefore)
  await assert.rejects(f.active.approve(f.approval(receipt,{authorizeHuman:()=>false})),{code:'HUMAN_APPROVAL_REQUIRED'})
  await assert.rejects(f.active.approve(f.approval(receipt,{confirmExclusiveWindow:r=>({exclusive:true,noOtherKnownWriter:false,targetIdentity:r.targetIdentity})})),{code:'KC_SHARE_EXCLUSIVE_WINDOW_REQUIRED'})
  assert.equal((await f.active.status({targetPin:f.targetPin,scope,guard})).pending,false)
  await fs.writeFile(join(f.target,'unrelated-external.md'),'Unrelated external change.')
  await assert.rejects(f.active.approve(f.approval(receipt)),{code:'KC_SHARED_TARGET_CHANGED'})
  assert.equal(await fs.readFile(join(f.target,'unrelated-external.md'),'utf8'),'Unrelated external change.')
  await fs.unlink(join(f.target,'unrelated-external.md'))
  const old=await fs.readFile(join(f.local,f.one));await fs.appendFile(join(f.local,f.one),'Later source edit.')
  await assert.rejects(f.active.approve(f.approval(receipt)),{code:'KC_SHARE_SOURCE_CHANGED'})
  await fs.writeFile(join(f.local,f.one),old)
  // A source changed while a human was deciding must be detected inside the
  // lock before the external journal is created.
  await assert.rejects(f.active.approve(f.approval(receipt,{authorizeHuman:async()=>{await fs.appendFile(join(f.local,f.one),'Changed during approval.');return true}})),{code:'KC_SHARE_SOURCE_CHANGED'})
  await fs.writeFile(join(f.local,f.one),old)
  let exclusiveChecks=0
  await assert.rejects(f.active.approve(f.approval(receipt,{confirmExclusiveWindow:r=>({exclusive:true,noOtherKnownWriter:++exclusiveChecks===1,targetIdentity:r.targetIdentity})})),{code:'KC_SHARE_EXCLUSIVE_WINDOW_REQUIRED'})
  assert.equal((await f.active.status({targetPin:f.targetPin,scope,guard})).pending,false)
  assert.equal(await targetDigest(f),f.targetBefore)
  const approved=await f.active.approve(f.approval(receipt))
  assert.equal(approved.committed,true);assert.equal(approved.published,true)
  assert.equal(await targetDigest(f),receipt.afterDigest)
  for(const path of [f.one,f.two]){
    const original=await fs.readFile(join(f.workflow.candidateRoot,path))
    assert.deepEqual(await fs.readFile(join(f.target,path)),original)
  }
  await assert.rejects(fs.stat(join(f.target,'wiki/concepts/private-blocked.md')),{code:'ENOENT'})
  await marker(f);assert.equal(canonicalDigest(await readCanonicalTree(f.local)),f.sourceBefore)
  assert.equal((await f.active.status({targetPin:f.targetPin,scope,guard})).pending,false)
})
test('actual existing shared update interrupted after writes, restarted coordinator refuses unknown collision then completes exact mixed state',async t=>{
  const f=await fixture(t),receipt=await f.prepare()
  await assert.rejects(f.active.approve(f.approval(receipt,{commitBoundary:async()=>{throw Error('synthetic durable receipt failure')}})))
  const restarted=await createSharedKcWriteback({transactionRoot:f.durable,runtime:f.runtime})
  const beforeRecovery=await restarted.status({targetPin:f.targetPin,scope,guard})
  assert.equal(beforeRecovery.pending,true);assert.equal(beforeRecovery.reviewDigest,receipt.reviewDigest)
  // Simulate an actual interrupted mix after first applied change, with the
  // second approved addition not yet visible. An unrelated collision must
  // block recovery and must not be removed by the worker.
  await fs.unlink(join(f.target,f.two));await fs.writeFile(join(f.target,f.two),'Independent unexpected collision.')
  await assert.rejects(restarted.recover(f.recover(receipt,'complete')),{code:'KC_BOUND_EXTERNAL_CHANGED'})
  assert.equal(await fs.readFile(join(f.target,f.two),'utf8'),'Independent unexpected collision.')
  await fs.unlink(join(f.target,f.two))
  const done=await restarted.recover(f.recover(receipt,'complete'))
  assert.equal(done.recovered,true);assert.equal(done.committed,true)
  assert.equal(await targetDigest(f),receipt.afterDigest);await marker(f)
  assert.equal((await restarted.status({targetPin:f.targetPin,scope,guard})).pending,false)
})
test('actual same shared-root interrupted share explicit rollback restores exact previous tree, rejected candidate never writes',async t=>{
  const f=await fixture(t),receipt=await f.prepare()
  await assert.rejects(f.active.approve(f.approval(receipt,{commitBoundary:async()=>{throw Error('synthetic durable receipt failure')}})))
  const restarted=await createSharedKcWriteback({transactionRoot:f.durable,runtime:f.runtime})
  const rolled=await restarted.recover(f.recover(receipt,'rollback'))
  assert.equal(rolled.rolledBack,true);assert.equal(rolled.committed,false);assert.equal(rolled.recovered,true)
  assert.equal(await targetDigest(f),f.targetBefore);await marker(f)
  await assert.rejects(fs.stat(join(f.target,f.one)),{code:'ENOENT'})
  const another=await f.prepare()
  const rejected=await f.active.reject({targetPin:f.targetPin,scope,transactionId:another.transactionId,expectedReviewDigest:another.reviewDigest,guard})
  assert.equal(rejected.rejected,true);assert.equal(rejected.published,false)
  await assert.rejects(f.active.approve(f.approval(another)),{code:'APPROVAL_STALE'})
  assert.equal(await targetDigest(f),f.targetBefore)
})
test('shared target overlap and unknown durable journal refuse without deleting data or stealing locks',async t=>{
  const f=await fixture(t)
  await assert.rejects(f.active.prepare({...f.input,verifyOriginalCandidate:async()=>({...await f.input.verifyOriginalCandidate(),sourceRoots:[f.targetPin]})}),{code:'KC_SHARE_DIRECTORY_OVERLAP'})
  const prepared=await f.prepare()
  const targetKey='target_'+sha256(jsonBytes(f.targetPin.identity)),targetDir=join(f.durable,'targets',targetKey),active=join(targetDir,'active.json')
  const broken='{"type":"kc-shared-writeback-v1","transactionId":'
  await fs.writeFile(active,broken,{flag:'wx'})
  const state=await f.active.status({targetPin:f.targetPin,scope,guard})
  assert.equal(state.pending,true);assert.equal(state.invalid,true);assert.equal(state.requiresExplicitOfflineRecovery,true)
  await assert.rejects(f.active.approve(f.approval(prepared)),{code:'KC_SHARED_JOURNAL_INVALID'})
  await assert.rejects(f.active.recover(f.recover(prepared,'complete')),{code:'KC_SHARED_JOURNAL_INVALID'})
  assert.equal(await fs.readFile(active,'utf8'),broken)
  assert.equal(await targetDigest(f),f.targetBefore);await marker(f)
})
test('same target writer lock serializes competing reviewed updates and stale lock requires explicit stopped-writers proof',async t=>{
  const f=await fixture(t),a=await f.prepare(),b=await f.prepare()
  const key='target_'+sha256(jsonBytes(f.targetPin.identity)),lock=join(f.durable,'targets',key,'write-lock')
  await fs.mkdir(lock)
  await assert.rejects(f.active.approve(f.approval(a)),{code:'KC_SHARED_TARGET_BUSY'})
  await assert.rejects(f.active.recoverLock({targetPin:f.targetPin,scope,reviewer:scope.principal,confirmAllWritersStopped:()=>false,guard}),{code:'KC_SHARE_EXCLUSIVE_WINDOW_REQUIRED'})
  assert.ok((await fs.stat(lock)).isDirectory())
  const unlocked=await f.active.recoverLock({targetPin:f.targetPin,scope,reviewer:scope.principal,confirmAllWritersStopped:()=>true,guard})
  assert.equal(unlocked.recovered,true);await assert.rejects(fs.stat(lock),{code:'ENOENT'})
  let entered,release
  const atHuman=new Promise(resolve=>{entered=resolve}),barrier=new Promise(resolve=>{release=resolve})
  const first=f.active.approve(f.approval(a,{authorizeHuman:async()=>{entered();await barrier;return true}}))
  try{
    await atHuman
    await assert.rejects(f.active.approve(f.approval(b)),{code:'KC_SHARED_TARGET_BUSY'})
    assert.equal(await targetDigest(f),f.targetBefore)
  }finally{release()}
  assert.equal((await first).committed,true)
  // The second prepared candidate saw the old before tree. It cannot apply
  // after the first reviewed target update has committed.
  await assert.rejects(f.active.approve(f.approval(b)),{code:'KC_SHARED_TARGET_CHANGED'})
  assert.equal(await targetDigest(f),a.afterDigest)
  await marker(f)
})
test('failure to publish complete shared journal cannot begin external stock-sanitized writes',async t=>{
  const f=await fixture(t),receipt=await f.prepare()
  const key='target_'+sha256(jsonBytes(f.targetPin.identity)),active=join(f.durable,'targets',key,'active.json')
  const {default:promises}=await import('node:fs/promises'),{syncBuiltinESMExports}=await import('node:module')
  const originalRename=promises.rename
  const mock=t.mock.method(promises,'rename',async (from,to,...args)=>{
    if(to===active)throw Object.assign(new Error('Synthetic journal publication failure'),{code:'EIO'})
    return originalRename(from,to,...args)
  })
  syncBuiltinESMExports()
  try{await assert.rejects(f.active.approve(f.approval(receipt)),{code:'KC_SHARED_JOURNAL_PUBLICATION_FAILED'})}
  finally{mock.mock.restore();syncBuiltinESMExports()}
  assert.equal(await targetDigest(f),f.targetBefore);await marker(f)
  assert.equal((await f.active.status({targetPin:f.targetPin,scope,guard})).pending,false)
  // A normal retry with the same still-current exact review is permitted
  // because no external write and no authoritative journal began.
  const approved=await f.active.approve(f.approval(receipt))
  assert.equal(approved.committed,true);assert.equal(await targetDigest(f),receipt.afterDigest)
})
