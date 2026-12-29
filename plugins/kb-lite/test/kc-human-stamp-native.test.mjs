import test from 'node:test'
import assert from 'node:assert/strict'
import * as fs from 'node:fs/promises'
import { join } from 'node:path'
import { tmpdir } from 'node:os'
import { createRegistry } from '../core/registry.mjs'
import { canonicalDir,sha256 } from '../core/common.mjs'
import { runOriginalKc } from '../runtime/kc-original-runner.mjs'
const python=process.env.PAIR_KC_PYTHON,upstream=process.env.PAIR_KC_UPSTREAM
const scope={principal:'synthetic-reviewer',project:'synthetic-project'}
const guard=()=>true,target='wiki/concepts/stamp.md',future='wiki/concepts/future.md',source='raw/calibration.md'
const actor='human:'+scope.principal
const body='\r\n# Synthetic Calibration\r\n\r\nThe synthetic clearance is 2.35 mm.\r\n'
function note(title,generated,priorHuman=false){
  return '---\r\ntitle: '+title+'\r\ndescription: Synthetic test.\r\ntype: concept\r\nsources: [raw/calibration.md]\r\nupdated: 2026-12-26\r\ngenerated:\r\n  by: agent:synthetic\r\n  at: '+generated+'\r\nverified:\r\n  - by: tool/synthetic\r\n    at: 2020-01-02T00:00:00Z\r\n'+(priorHuman?'  - by: '+actor+'\r\n    at: 2020-01-02T00:00:00Z\r\n':'')+'---\r\n'+body
}
async function fixture(t){
  assert.ok(python&&upstream)
  const root=await fs.realpath(await fs.mkdtemp(join(tmpdir(),'kc-human-stamp-synthetic-')))
  t.after(()=>fs.rm(root,{recursive:true,force:true}))
  const original=join(root,'original'),dataRoot=join(root,'private')
  await fs.mkdir(original);await fs.mkdir(dataRoot)
  const init=await runOriginalKc({kcRoot:upstream,pythonPath:python,stageRoot:original,command:'vault-init',options:{},grant:{writeStage:true}})
  assert.equal(init.ok,true);await init.dispose?.()
  const initial=Buffer.from(note('Synthetic Calibration','2020-01-01T00:00:00Z',true)),futureInitial=Buffer.from(note('Future generated note','2099-01-01T00:00:00Z'))
  const raw=Buffer.from('Synthetic original source retained unchanged.\n')
  await fs.writeFile(join(original,target),initial);await fs.writeFile(join(original,future),futureInitial)
  await fs.writeFile(join(original,source),raw)
  const registry=await createRegistry({dataRoot,python,upstream}),vault=await registry.createVault({...scope,label:'Synthetic library',kcCanonical:true,guard})
  const bind=await vault.prepareBindOriginalVault({authorizedDirectory:await canonicalDir(original),guard})
  const review=await vault.previewDraft({draftId:bind.draftId,guard})
  assert.equal(review.canApprove,true)
  await vault.approveDraft({draftId:bind.draftId,reviewDigest:review.reviewDigest,reviewer:scope.principal,guard})
  const view=await vault.publishedView({guard})
  const read=(path=target,snapshotId=view.snapshotId)=>vault.readKcHumanStampTarget({notePath:path,expectedSnapshotId:snapshotId,guard})
  const before=await read()
  const proof={notePath:target,expectedSnapshotId:view.snapshotId,expectedNoteSha256:before.sha256,reviewer:scope.principal,ownerTask:'synthetic-task',guard}
  const prepare=(extra={})=>vault.prepareKcHumanStamp({...proof,authorizeHuman:()=>true,...extra})
  const draftRoot=join(dataRoot,'vaults',view.vaultId,'drafts')
  return {root,original,dataRoot,vault,view,read,before,prepare,proof,draftRoot,initial,futureInitial,raw}
}
test('stock approve-human requires real owner exact note review, refreshes stock actor only, body and original source retained until separately approved same-root commit',async t=>{
  const f=await fixture(t),count=(await fs.readdir(f.draftRoot)).length
  assert.deepEqual(f.before.bytes,f.initial);assert.equal(f.before.sha256,sha256(f.initial))
  await assert.rejects(f.vault.prepareKcOperation({...f.proof,operation:{kind:'cli',command:'vault-lint',options:{approveHuman:target}},authorizeHuman:()=>true}),{code:'KC_HUMAN_STAMP_UNQUALIFIED'})
  let queried=0
  for(const extra of [{reviewer:'other-human'},{authorizeHuman:undefined}]){
    await assert.rejects(f.prepare(extra),{code:'HUMAN_APPROVAL_REQUIRED'})
  }
  await assert.rejects(f.prepare({authorizeHuman:()=>false}),{code:'HUMAN_APPROVAL_REQUIRED'})
  await assert.rejects(f.prepare({expectedNoteSha256:'0'.repeat(64),authorizeHuman:()=>{queried++;return true}}),{code:'STATE_CHANGED'})
  await assert.rejects(f.prepare({expectedSnapshotId:'snap_stale-review',authorizeHuman:()=>{queried++;return true}}),{code:'STATE_CHANGED'})
  await assert.rejects(f.prepare({notePath:source,authorizeHuman:()=>{queried++;return true}}),{code:'KC_HUMAN_STAMP_NOTE_REQUIRED'})
  await assert.rejects(f.read('index.md'),{code:'KC_HUMAN_STAMP_NOTE_REQUIRED'})
  assert.equal(queried,0);assert.equal((await fs.readdir(f.draftRoot)).length,count)
  assert.deepEqual(await fs.readFile(join(f.original,target)),f.initial)
  // Stock actor receipt must be derived from the actual current principal,
  // not a caller-provided display name or the OS account.
  const stamp=await f.prepare({authorizeHuman:proof=>{
    queried++;assert.equal(proof.noteSha256,f.before.sha256);assert.equal(proof.notePath,target)
    assert.equal(proof.actor,actor);assert.equal(proof.principal,scope.principal);assert.equal(proof.snapshotId,f.view.snapshotId)
    return true
  },actor:'human:untrusted-caller'})
  assert.equal(queried,1);assert.equal(stamp.kcOperation.command,'vault-lint')
  const sr=stamp.kcOperation.humanReview
  assert.equal(sr.actor,actor);assert.equal(sr.noteSha256,f.before.sha256)
  assert.equal(sr.trustTier,'human-reviewed')
  assert.equal(sr.verified.filter(v=>v.by===actor).length,1);assert.equal(sr.verified.filter(v=>v.by==='tool/synthetic').length,1)
  assert.notEqual(sr.verified.find(v=>v.by===actor).at,'2020-01-02T00:00:00Z')
  assert.deepEqual(await fs.readFile(join(f.original,target)),f.initial)
  const review=await f.vault.previewDraft({draftId:stamp.draftId,guard})
  assert.equal(review.canApprove,true);assert.equal(review.changes.length,1);assert.equal(review.changes[0].path,target)
  assert.equal(review.changes[0].afterSha,sr.stampedNoteSha256)
  await assert.rejects(f.vault.approveDraft({draftId:stamp.draftId,reviewDigest:'wrong',reviewer:scope.principal,guard}),{code:'APPROVAL_STALE'})
  assert.deepEqual(await fs.readFile(join(f.original,target)),f.initial)
  const committed=await f.vault.approveDraft({draftId:stamp.draftId,reviewDigest:review.reviewDigest,reviewer:scope.principal,guard})
  assert.equal(committed.committed,true)
  const after=await fs.readFile(join(f.original,target))
  assert.equal(sha256(after),sr.stampedNoteSha256);assert.ok(after.toString().endsWith(body))
  assert.match(after.toString(),/\r\n  - by: "human:synthetic-reviewer"\r\n/)
  assert.deepEqual(await fs.readFile(join(f.original,source)),f.raw)
  assert.deepEqual(await fs.readFile(join(f.original,future)),f.futureInitial)
  const audit=await runOriginalKc({kcRoot:upstream,pythonPath:python,stageRoot:f.original,command:'vault-lint',options:{},grant:{}})
  assert.equal(audit.data.trust_tier_counts['human-reviewed'],1);await audit.dispose?.()
})
test('future generated timestamp retains actual original non-human-reviewed trust tier; stale physical source during confirmation rejects private candidate',async t=>{
  const f=await fixture(t),count=(await fs.readdir(f.draftRoot)).length
  await assert.rejects(f.prepare({authorizeHuman:async()=>{
    await fs.appendFile(join(f.original,target),'Later actual source edit.')
    return true
  }}),{code:'KC_BOUND_EXTERNAL_CHANGED'})
  assert.equal((await fs.readdir(f.draftRoot)).length,count)
  assert.match(await fs.readFile(join(f.original,target),'utf8'),/Later actual source edit/)
  await fs.writeFile(join(f.original,target),f.initial)
  const exact=await f.read(future)
  const stamp=await f.prepare({notePath:future,expectedNoteSha256:exact.sha256})
  assert.equal(stamp.kcOperation.humanReview.trustTier,'unverified')
  assert.equal(stamp.kcOperation.humanReview.verified.filter(v=>v.by===actor).length,1)
  assert.deepEqual(await fs.readFile(join(f.original,future)),f.futureInitial)
  const review=await f.vault.previewDraft({draftId:stamp.draftId,guard})
  assert.equal(review.canApprove,true);assert.equal(review.changes.length,1)
  const result=await f.vault.approveDraft({draftId:stamp.draftId,reviewDigest:review.reviewDigest,reviewer:scope.principal,guard})
  assert.equal(result.committed,true)
  const audit=await runOriginalKc({kcRoot:upstream,pythonPath:python,stageRoot:f.original,command:'vault-lint',options:{},grant:{}})
  assert.equal(audit.data.trust_tier_counts['unverified']>=1,true);await audit.dispose?.()
})
