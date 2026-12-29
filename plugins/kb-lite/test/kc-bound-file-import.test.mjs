import test from 'node:test'
import assert from 'node:assert/strict'
import * as fs from 'node:fs/promises'
import { join } from 'node:path'
import { tmpdir } from 'node:os'
import { createRegistry } from '../core/registry.mjs'
import { canonicalDir,sha256 } from '../core/common.mjs'
import { runOriginalKc } from '../runtime/kc-original-runner.mjs'
const python=process.env.PAIR_KC_PYTHON,upstream=process.env.PAIR_KC_UPSTREAM
const owner={principal:'synthetic-owner',project:'synthetic-project'},guard=()=>true
const first=Buffer.from('Synthetic PAIR source: clearance 2.35 mm.\nSecond line.\n'),second=Buffer.from('Synthetic PAIR new revision: clearance 2.40 mm.\nSecond line.\n')
const originalRaw=Buffer.from('Original KC raw source retained.\n')
async function fixture(t){
  assert.ok(python&&upstream)
  const root=await fs.realpath(await fs.mkdtemp(join(tmpdir(),'kc-bound-file-')));t.after(()=>fs.rm(root,{recursive:true,force:true}))
  const original=join(root,'original'),dataRoot=join(root,'data'),upload=join(root,'selected-upload.txt')
  await fs.mkdir(original);await fs.mkdir(dataRoot);await fs.writeFile(upload,first)
  const init=await runOriginalKc({kcRoot:upstream,pythonPath:python,stageRoot:original,command:'vault-init',grant:{writeStage:true}});assert.equal(init.ok,true);await init.dispose?.()
  await fs.writeFile(join(original,'raw','original.md'),originalRaw)
  const r=await createRegistry({dataRoot,python,upstream}),v=await r.createVault({...owner,label:'Synthetic bound import',kcCanonical:true,guard})
  const binding=await canonicalDir(original)
  const bind=await v.prepareBindOriginalVault({authorizedDirectory:binding,guard})
  const review=await v.previewDraft({draftId:bind.draftId,guard});assert.equal(review.canApprove,true)
  await v.approveDraft({draftId:bind.draftId,reviewDigest:review.reviewDigest,reviewer:owner.principal,guard})
  const view=await v.publishedView({guard}),prepare=(extra={})=>v.prepareKcFileImport({authorizedPath:upload,fileName:'selected.txt',expectedSnapshotId:view.snapshotId,ownerTask:'synthetic-import-task',guard,...extra})
  const preview=d=>v.previewDraft({draftId:d.draftId,guard})
  const approve=(d,p,extra={})=>v.approveDraft({draftId:d.draftId,reviewDigest:p.reviewDigest,reviewer:owner.principal,guard,...extra})
  const recover=(choice)=>v.recoverKcWriteback({choice,authorizedDirectory:binding,reviewer:owner.principal,guard})
  return {root,original,dataRoot,v,view,upload,prepare,preview,approve,recover}
}
test('actual bound single-file import private candidate, same-directory journal interrupted rollback and complete recover commits exact version/anchors, duplicate and later revision',async t=>{
  const f=await fixture(t)
  const draft=await f.prepare(),source=draft.kcOperation.fileImport
  assert.equal(draft.kcOperation.kind,'ingest-file');assert.equal(source.sha256,sha256(first))
  assert.equal(source.displayName,'selected.txt');assert.equal(source.size,first.length);assert.ok(source.anchorCount>0)
  assert.equal((await f.v.listDocuments({guard})).length,0)
  await assert.rejects(fs.access(join(f.original,source.kcRawPath)),{code:'ENOENT'})
  const review=await f.preview(draft);assert.equal(review.canApprove,true)
  assert.ok(review.changes.some(c=>c.path===source.kcRawPath&&c.afterSha===sha256(first)))
  await assert.rejects(f.approve(draft,review,{commitBoundary:async()=>{throw Error('Synthetic interrupted CURRENT')}}))
  assert.deepEqual(await fs.readFile(join(f.original,source.kcRawPath)),first)
  assert.equal((await f.v.recoveryStatus({guard})).kcWritebackPending,true)
  assert.equal((await f.recover('rollback')).rolledBack,true)
  await assert.rejects(fs.access(join(f.original,source.kcRawPath)),{code:'ENOENT'})
  assert.equal((await f.v.listDocuments({guard})).length,0)
  await assert.rejects(f.approve(draft,review,{commitBoundary:async()=>{throw Error('Synthetic interrupted CURRENT')}}))
  // Refuse CURRENT metadata completion if a reviewed sealed original was
  // changed while the actual physical raw write was pending recovery.
  const sealed=join(f.dataRoot,'vaults',f.view.vaultId,'sources',source.docId,source.versionId,'original.'+source.format)
  await fs.writeFile(sealed,'Synthetic changed recovery source.')
  await assert.rejects(f.recover('complete'),{code:'ORIGINAL_CHANGED'})
  assert.equal((await f.v.recoveryStatus({guard})).kcWritebackPending,true)
  await fs.writeFile(sealed,first)
  const recovered=await f.recover('complete');assert.equal(recovered.committed,true)
  assert.deepEqual(await fs.readFile(join(f.original,source.kcRawPath)),first)
  const docs=await f.v.listDocuments({guard});assert.equal(docs.length,1);assert.equal(docs[0].docId,source.docId);assert.equal(docs[0].activeVersionId,source.versionId)
  const anchors=await f.v.listAnchors({docId:source.docId,versionId:source.versionId,guard})
  assert.equal(anchors.length,source.anchorCount)
  const evidence=await f.v.openEvidence({docId:source.docId,versionId:source.versionId,anchorId:anchors[0].anchorId,guard})
  assert.deepEqual(evidence.bytes,first);assert.equal(evidence.evidence.sourceSha256,sha256(first))
  const latest=await f.v.publishedView({guard})
  await fs.writeFile(sealed,'Synthetic corrupted existing duplicate source.')
  await assert.rejects(f.prepare({docId:source.docId,expectedSnapshotId:latest.snapshotId}),{code:'ORIGINAL_CHANGED'})
  await fs.writeFile(sealed,first)
  const duplicate=await f.prepare({docId:source.docId,expectedSnapshotId:latest.snapshotId})
  assert.equal(duplicate.duplicate,true);assert.equal(duplicate.versionId,source.versionId);assert.equal(duplicate.draftId,undefined)
  await fs.writeFile(f.upload,second)
  await assert.rejects(f.prepare({docId:source.docId}),{code:'STATE_CHANGED'})
  const next=await f.prepare({docId:source.docId,expectedSnapshotId:latest.snapshotId})
  assert.equal(next.kcOperation.fileImport.docId,source.docId)
  assert.notEqual(next.kcOperation.fileImport.versionId,source.versionId)
  const p=await f.preview(next);assert.equal(p.canApprove,true)
  const published=await f.approve(next,p);assert.equal(published.committed,true)
  const current=await f.v.listDocuments({guard})
  assert.equal(current[0].activeVersionId,next.kcOperation.fileImport.versionId)
  assert.equal(current[0].versions.length,2)
  assert.deepEqual(await fs.readFile(join(f.original,source.kcRawPath)),first)
  assert.deepEqual(await fs.readFile(join(f.original,next.kcOperation.fileImport.kcRawPath)),second)
  assert.deepEqual(await fs.readFile(join(f.original,'raw','original.md')),originalRaw)
})
test('actual bound file admission revalidates sealed original bytes before human publication; tampered proposal cannot write source',async t=>{
  const f=await fixture(t),draft=await f.prepare(),source=draft.kcOperation.fileImport,versionRoot=join(f.dataRoot,'vaults',f.view.vaultId,'sources',source.docId,source.versionId)
  await fs.writeFile(join(versionRoot,'original.'+source.format),'Synthetic tampered sealed bytes.')
  await assert.rejects(f.preview(draft),{code:'ORIGINAL_CHANGED'})
  await assert.rejects(fs.access(join(f.original,source.kcRawPath)),{code:'ENOENT'})
  assert.equal((await f.v.listDocuments({guard})).length,0)
})
test('already committed bound import with exact residual cleanup journal verifies active document before clearing receipt',async t=>{
  const f=await fixture(t),draft=await f.prepare(),source=draft.kcOperation.fileImport,review=await f.preview(draft)
  const vaultRoot=join(f.dataRoot,'vaults',f.view.vaultId),journalPath=join(vaultRoot,'kc-writeback.json')
  let residual
  const committed=await f.approve(draft,review,{commitBoundary:async publish=>{
    // Capture actual complete journal at the precise CURRENT rename. The
    // synthetic fixture below replays its presence, not the raw write.
    residual=await fs.readFile(journalPath);await publish()
  }})
  assert.equal(committed.committed,true);assert.ok(residual)
  await assert.rejects(fs.access(journalPath),{code:'ENOENT'})
  await fs.writeFile(journalPath,residual)
  const sealed=join(vaultRoot,'sources',source.docId,source.versionId,'original.'+source.format)
  await fs.writeFile(sealed,'Synthetic changed active source.')
  await assert.rejects(f.recover('complete'),{code:'ORIGINAL_CHANGED'})
  assert.equal((await f.v.recoveryStatus({guard})).kcWritebackPending,true)
  await fs.writeFile(sealed,first)
  const recovered=await f.recover('complete')
  assert.equal(recovered.alreadyCommitted,true)
  const docs=await f.v.listDocuments({guard});assert.equal(docs.length,1);assert.equal(docs[0].versions.length,1)
  assert.deepEqual(await fs.readFile(join(f.original,source.kcRawPath)),first)
})
