import test from 'node:test'
import assert from 'node:assert/strict'
import * as fs from 'node:fs/promises'
import {join} from 'node:path'
import {tmpdir} from 'node:os'
import {execFile} from 'node:child_process'
import {promisify} from 'node:util'
import {fileURLToPath} from 'node:url'
import {createRegistry} from '../core/registry.mjs'
import {sha256,canonicalDir} from '../core/common.mjs'
import {canonicalDigest,readCanonicalTree} from '../core/kc-parity-vault.mjs'
import {runOriginalKc} from '../runtime/kc-original-runner.mjs'
import {createDocumentProcessor,verifyDocumentArtifact,documentArtifactManifestBytes} from '../../document-processing/host/document-processor.mjs'

const python=process.env.PAIR_DOCUMENT_TEST_PYTHON??process.env.PAIR_KC_PYTHON,upstream=process.env.PAIR_KC_UPSTREAM
const scope={principal:'synthetic-owner',project:'synthetic-project'},ownerTask='synthetic-task',guard=()=>true
async function fixture(t,{bound=false}={}){
  assert.ok(python&&upstream,'actual qualified shared Python & original KC required')
  const root=await fs.realpath(await fs.mkdtemp(join(tmpdir(),'kc-shared-document-')))
  t.after(()=>fs.rm(root,{recursive:true,force:true}))
  const dataRoot=join(root,'registry'),jobRoot=join(root,'jobs'),documents=join(root,'fixtures')
  await fs.mkdir(dataRoot);await fs.mkdir(jobRoot)
  await promisify(execFile)(python,['-I','-B','-X','utf8',fileURLToPath(new URL('../../document-processing/test/fixtures.py',import.meta.url)),documents])
  const processor=createDocumentProcessor({pythonPath:python,jobRoot})
  const registry=await createRegistry({dataRoot,python,upstream,documentArtifactVerifier:{verifyDocumentArtifact,documentArtifactManifestBytes}})
  t.after(async()=>{await processor.close();await registry.closeKcOutputs()})
  const vault=await registry.createVault({...scope,label:'Synthetic actual original KC',kcCanonical:true,guard})
  const verify=(options={})=>input=>processor.process({...input,processor:'pair-document-v1',options})
  const publish=async draft=>{
    const preview=await vault.previewDraft({draftId:draft.draftId,guard})
    assert.equal(preview.canApprove,true,JSON.stringify(preview.findings))
    const committed=await vault.approveDraft({draftId:draft.draftId,reviewDigest:preview.reviewDigest,reviewer:scope.principal,guard})
    assert.equal(committed.committed,true);return {preview,committed}
  }
  let original,pin
  if(bound){
    original=join(root,'original');await fs.mkdir(original)
    const result=await runOriginalKc({kcRoot:upstream,pythonPath:python,stageRoot:original,command:'vault-init',options:{},grant:{writeStage:true}})
    assert.equal(result.ok,true);await result.dispose?.()
    pin=await canonicalDir(original)
    await publish(await vault.prepareKcOperation({operation:{kind:'bind'},authorizedDirectory:pin,ownerTask,guard}))
  }
  const importFile=async(format,{docId,path}={})=>{
    const authorizedPath=path??join(documents,'source.'+format),fileName='Synthetic source.'+format
    if(!bound)return vault.importFile({authorizedPath,fileName,docId,guard})
    const d=await vault.prepareKcFileImport({authorizedPath,fileName,docId,expectedSnapshotId:(await vault.getState({guard})).snapshotId,ownerTask,guard})
    await publish(d);return d.fileImport
  }
  const pages=async(receipt,field)=>{
    const meta=receipt.fields.find(x=>x.field===field),out=[]
    for(let offset=0;offset!==null;){
      const page=await vault.readKcOutput({receiptId:receipt.receiptId,draftId:receipt.draftId,field,expectedSnapshotId:receipt.snapshotId,expectedSha256:meta.sha256,ownerTask,offset,maxBytes:73,guard})
      out.push(Buffer.from(page.data,'base64'));offset=page.nextOffset
    }
    const bytes=Buffer.concat(out);assert.equal(sha256(bytes),meta.sha256);assert.equal(bytes.length,meta.bytes);return bytes
  }
  return {root,dataRoot,jobRoot,documents,registry,vault,verify,publish,importFile,original,pin,pages}
}
test('actual common PDF extractor is an optional selected-draft processing choice, not new publication or legacy anchor mutation',async t=>{
  const f=await fixture(t),first=await f.importFile('pdf')
  // Same document, independently registered physical second version.
  const changed=join(f.root,'second.pdf')
  await fs.writeFile(changed,Buffer.concat([await fs.readFile(join(f.documents,'source.pdf')),Buffer.from('\n% synthetic revision marker\n')]))
  const second=await f.importFile('pdf',{docId:first.docId,path:changed})
  assert.notEqual(first.sha256,second.sha256)
  const draft=await f.vault.prepareDraft({docVersions:[{docId:second.docId,versionId:second.versionId}],ownerTask,guard})
  const before=await f.vault.getState({guard}),anchors=await f.vault.listAnchors({docId:second.docId,versionId:second.versionId,guard})
  const stock=await f.vault.readDraftSource({draftId:draft.draftId,docId:second.docId,versionId:second.versionId,guard})
  const lifetime=new AbortController()
  const request={draftId:draft.draftId,docId:second.docId,versionId:second.versionId,expectedSourceSha256:second.sha256,ownerTask,taskSignal:lifetime.signal,guard,verifyArtifact:f.verify({pages:[2]})}
  const actual=await f.vault.processDraftDocumentArtifact(request)
  assert.equal(actual.published,false);assert.equal(actual.committed,false);assert.equal(actual.documentArtifact.coverageKind,'partial')
  assert.equal(actual.outputReceipt.kind,'document-artifact');assert.equal(actual.outputReceipt.draftId,draft.draftId)
  const manifest=JSON.parse((await f.pages(actual.outputReceipt,'manifest')).toString())
  const md=(await f.pages(actual.outputReceipt,'markdown')).toString()
  assert.equal(manifest.artifactId,actual.documentArtifact.artifactId)
  assert.equal(manifest.source.versionId,second.versionId);assert.equal(manifest.source.sha256,second.sha256)
  assert.deepEqual(manifest.anchors.filter(a=>a.locatorType==='pdf-page').map(a=>a.locator.page),[2])
  assert.match(md,/Exact page two clearance 1.20 mm/);assert.doesNotMatch(md,/Synthetic page one|Synthetic page three/)
  assert.deepEqual(await f.vault.listAnchors({docId:second.docId,versionId:second.versionId,guard}),anchors)
  assert.deepEqual(await f.vault.readDraftSource({draftId:draft.draftId,docId:second.docId,versionId:second.versionId,guard}),stock)
  const after=await f.vault.getState({guard})
  assert.equal(after.generation,before.generation);assert.equal(after.snapshotId,before.snapshotId);assert.deepEqual(after.pendingDrafts,before.pendingDrafts)
  await assert.rejects(f.vault.processDraftDocumentArtifact({...request,expectedSourceSha256:first.sha256}),{code:'DOCUMENT_ARTIFACT_SOURCE_MISMATCH'})
  await assert.rejects(f.vault.processDraftDocumentArtifact({...request,versionId:first.versionId,expectedSourceSha256:first.sha256}),{code:'SOURCE_NOT_IN_DRAFT_SCOPE'})
  await assert.rejects(f.vault.processDraftDocumentArtifact({...request,ownerTask:'other'}),{code:'DRAFT_NOT_AUTHORIZED'})
  await assert.rejects(f.vault.processDraftDocumentArtifact({...request,guard:()=>false}),{code:'SCOPE_REVOKED'})
  await assert.rejects(f.vault.processDraftDocumentArtifact({...request,verifyArtifact:async input=>{const r=await f.verify({pages:[2]})(input);return {...r,markdown:r.markdown+'unverified extra'}}}),{code:'DOCUMENT_ARTIFACT_INVALID'})
  const field=actual.outputReceipt.fields.find(x=>x.field==='markdown')
  await assert.rejects(f.vault.readKcOutput({receiptId:actual.outputReceipt.receiptId,field:'markdown',expectedSnapshotId:actual.outputReceipt.snapshotId,expectedSha256:field.sha256,ownerTask,guard}),{code:'KC_RESULT_MISMATCH'})
  lifetime.abort()
  await assert.rejects(f.vault.readKcOutput({receiptId:actual.outputReceipt.receiptId,draftId:draft.draftId,field:'markdown',expectedSnapshotId:actual.outputReceipt.snapshotId,expectedSha256:field.sha256,ownerTask,guard}),{code:'KC_RESULT_EXPIRED'})
})
test('actual common PPTX original raster and Markdown durable artifact require separate reviewed publication into same native directory, recovery and stock cache independent',async t=>{
  const f=await fixture(t,{bound:true}),version=await f.importFile('pptx')
  const initial=await f.vault.getState({guard}),sourceBefore=canonicalDigest(await readCanonicalTree(f.original))
  const old=await f.vault.listAnchors({docId:version.docId,versionId:version.versionId,guard})
  const originalBytes=await fs.readFile(join(f.original,version.kcRawPath))
  const input={docId:version.docId,versionId:version.versionId,expectedSourceSha256:version.sha256,expectedSnapshotId:initial.snapshotId,ownerTask,guard,verifyArtifact:f.verify({slides:[2],notes:true})}
  const first=await f.vault.prepareDocumentArtifact(input)
  assert.equal(first.published,false);assert.equal(first.documentArtifact.assetCount,1)
  assert.equal((await f.vault.listDocumentArtifacts(input)).artifacts.length,0)
  assert.equal(canonicalDigest(await readCanonicalTree(f.original)),sourceBefore)
  const rejected=await f.vault.previewDraft({draftId:first.draftId,guard})
  assert.equal(rejected.canApprove,true,JSON.stringify(rejected.findings))
  assert.ok(rejected.changes.find(x=>x.path.endsWith('extracted.md')).after.includes('Exact speaker note for slide two'))
  await f.vault.rejectDraft({draftId:first.draftId,guard})
  assert.equal(canonicalDigest(await readCanonicalTree(f.original)),sourceBefore)
  const d=await f.vault.prepareDocumentArtifact(input)
  const preview=await f.vault.previewDraft({draftId:d.draftId,guard})
  assert.equal(preview.canApprove,true,JSON.stringify(preview.findings))
  const interrupt=()=>f.vault.approveDraft({draftId:d.draftId,reviewDigest:preview.reviewDigest,reviewer:scope.principal,guard,commitBoundary:()=>{throw Error('synthetic CURRENT failure')}})
  await assert.rejects(interrupt())
  const pending=await f.vault.recoveryStatus({guard})
  assert.equal(pending.kcWritebackPending,true)
  assert.equal((await f.vault.recoverKcWriteback({choice:'rollback',authorizedDirectory:f.pin,reviewer:scope.principal,guard})).rolledBack,true)
  assert.equal(canonicalDigest(await readCanonicalTree(f.original)),sourceBefore)
  await assert.rejects(interrupt())
  const recovered=await f.vault.recoverKcWriteback({choice:'complete',authorizedDirectory:f.pin,reviewer:scope.principal,guard})
  assert.equal(recovered.committed,true)
  const latest={...input,expectedSnapshotId:recovered.snapshotId},approved=(await f.vault.listDocumentArtifacts(latest)).artifacts[0]
  assert.equal(approved.artifactId,d.documentArtifact.artifactId)
  const artifactPath=approved.files.find(e=>e.kind==='manifest').path
  for(const e of approved.files){
    const bytes=await fs.readFile(join(f.original,e.path))
    assert.equal(sha256(bytes),e.sha256)
    const field=e.kind==='asset'?e.path.split('/').at(-1):e.kind,out=[]
    for(let offset=0;offset!==null;){
      const page=await f.vault.readDocumentArtifact({...latest,artifactId:approved.artifactId,field,expectedSha256:e.sha256,offset,maxBytes:137})
      out.push(Buffer.from(page.data,'base64'));offset=page.nextOffset
    }
    assert.deepEqual(Buffer.concat(out),bytes)
  }
  const manifest=JSON.parse(await fs.readFile(join(f.original,artifactPath),'utf8'))
  assert.equal(manifest.assets[0].sha256,sha256(await fs.readFile(join(f.documents,'fixture-image.png'))))
  assert.deepEqual(await fs.readFile(join(f.original,version.kcRawPath)),originalBytes)
  assert.deepEqual(await f.vault.listAnchors({docId:version.docId,versionId:version.versionId,guard}),old)
  const duplicated=await f.vault.prepareDocumentArtifact(latest)
  assert.equal(duplicated.unchanged,true);assert.equal(duplicated.committed,false)
  // Real original stock extraction creates its own derived Markdown/cache,
  // never counterfeit or overwrites the reviewed shared artifact.
  const stock=await f.vault.prepareKcOperation({operation:{kind:'cli',command:'vault-extract',options:{ref:version.kcRawPath}},expectedSnapshotId:latest.expectedSnapshotId,ownerTask,guard})
  const p=await f.publish(stock)
  const cache=JSON.parse(await fs.readFile(join(f.original,'.ingest_cache.json'),'utf8'))
  assert.equal(cache[version.kcRawPath].sha256,version.sha256)
  assert.ok(!Object.keys(cache).some(k=>k.startsWith('raw/pair-artifacts/')))
  const actual=await f.vault.listDocumentArtifacts({...latest,expectedSnapshotId:p.committed.snapshotId})
  assert.equal(actual.artifacts[0].artifactId,approved.artifactId)
  const inventory=await f.vault.listKcRawSources({expectedSnapshotId:p.committed.snapshotId,guard})
  assert.equal(inventory.rawSources.find(x=>x.path.endsWith('extracted.md')).classification,'pair-common-derived')
  await assert.rejects(f.vault.listDocumentArtifacts(latest),{code:'STATE_CHANGED'})
})
test('unbound canonical reuse persists exact alternate artifact, imported copy does not become a trusted PAIR receipt',async t=>{
  const f=await fixture(t),v=await f.importFile('xlsx'),before=await f.vault.getState({guard})
  const request={docId:v.docId,versionId:v.versionId,expectedSourceSha256:v.sha256,expectedSnapshotId:before.snapshotId,ownerTask,guard,verifyArtifact:f.verify({sheets:['Other'],range:'A1:C4'})}
  const originalProviderResult=await f.verify({sheets:['Other'],range:'A1:C4'})({source:{sourceId:v.docId,versionId:v.versionId,sha256:v.sha256,size:v.size,format:v.format,displayName:v.displayName},bytes:await fs.readFile(join(f.documents,'source.xlsx')),guard})
  // Actual provider output from a different real source version is not a
  // permission to attach it to the current selected version.
  const secondPath=join(f.root,'second.xlsx')
  await fs.copyFile(join(f.documents,'source.xlsx'),secondPath)
  await fs.appendFile(secondPath,Buffer.from('\nSYNTHETIC VERSION MARKER'))
  const second=await f.importFile('xlsx',{docId:v.docId,path:secondPath})
  const next=await f.vault.getState({guard})
  await assert.rejects(f.vault.prepareDocumentArtifact({...request,versionId:second.versionId,expectedSourceSha256:second.sha256,expectedSnapshotId:next.snapshotId,verifyArtifact:()=>originalProviderResult}),{code:'DOCUMENT_ARTIFACT_SOURCE_MISMATCH'})
  // Explicit prior version selection remains allowed, with its true SHA and
  // immutable original. No silent fallback to the newest revision.
  const draft=await f.vault.prepareDocumentArtifact({...request,expectedSnapshotId:next.snapshotId})
  const {committed}=await f.publish(draft)
  const reopen=await f.registry.getVault({...scope,vaultId:committed.vaultId,guard})
  const approved=await reopen.listDocumentArtifacts({...request,expectedSnapshotId:committed.snapshotId})
  assert.equal(approved.artifacts[0].sourceSha256,v.sha256)
  assert.equal(approved.artifacts[0].versionId,v.versionId)
  assert.equal((await reopen.listDocumentArtifacts({...request,versionId:second.versionId,expectedSourceSha256:second.sha256,expectedSnapshotId:committed.snapshotId})).artifacts.length,0)
  const view=await reopen.publishedView({guard})
  const copy=join(f.root,'copy-parent');await fs.mkdir(copy)
  await reopen.exportKc({authorizedDirectory:await canonicalDir(copy),folderName:'relocated',guard})
  const other=await f.registry.createVault({...scope,label:'Explicitly imported original directory',kcCanonical:true,guard})
  const importDraft=await other.prepareKcOperation({operation:{kind:'import'},authorizedDirectory:await canonicalDir(join(copy,'relocated')),ownerTask,guard})
  const review=await other.previewDraft({draftId:importDraft.draftId,guard})
  assert.equal(review.canApprove,true,JSON.stringify(review.findings))
  const imported=await other.approveDraft({draftId:importDraft.draftId,reviewDigest:review.reviewDigest,reviewer:scope.principal,guard})
  const importedView=await other.publishedView({guard});assert.equal(importedView.snapshotDigest,view.snapshotDigest)
  const inventory=await other.listKcRawSources({expectedSnapshotId:imported.snapshotId,guard})
  assert.equal(inventory.rawSources.find(x=>x.path.endsWith('extracted.md')).classification,'raw-unverified-derived')
  await assert.rejects(other.listDocumentArtifacts({...request,expectedSnapshotId:imported.snapshotId}),{code:'EVIDENCE_NOT_FOUND'})
})
test('actual >1MiB shared DOCX derivative has complete review-bound pages without requiring huge inline response',async t=>{
  const f=await fixture(t),large=join(f.root,'large.docx')
  const code="from docx import Document\nimport sys,random,string\nrng=random.Random(42)\nd=Document()\nfor i in range(900):\n d.add_paragraph('Synthetic paragraph %04d: '%i+''.join(rng.choices(string.ascii_letters+' ',k=1300)))\nd.save(sys.argv[1])"
  await promisify(execFile)(python,['-I','-B','-X','utf8','-c',code,large])
  const version=await f.importFile('docx',{path:large}),state=await f.vault.getState({guard})
  const request={docId:version.docId,versionId:version.versionId,expectedSourceSha256:version.sha256,expectedSnapshotId:state.snapshotId,ownerTask,guard,verifyArtifact:f.verify()}
  const draft=await f.vault.prepareDocumentArtifact(request),preview=await f.vault.previewDraft({draftId:draft.draftId,guard})
  assert.equal(preview.canApprove,true,JSON.stringify(preview.findings))
  const file=draft.documentArtifact.files.find(f=>f.kind==='markdown')
  assert.ok(file.size>1024*1024,'actual common DOCX Markdown '+file.size)
  const pageArgs={draftId:draft.draftId,ownerTask,expectedSnapshotId:state.snapshotId,expectedReviewDigest:preview.reviewDigest,expectedSha256:file.sha256,field:'markdown',guard}
  await assert.rejects(f.vault.readDocumentArtifactDraft({...pageArgs,expectedReviewDigest:'wrong'}),{code:'APPROVAL_STALE'})
  await assert.rejects(f.vault.readDocumentArtifactDraft({...pageArgs,ownerTask:'other'}),{code:'DRAFT_NOT_AUTHORIZED'})
  await assert.rejects(f.vault.readDocumentArtifactDraft({...pageArgs,guard:()=>false}),{code:'SCOPE_REVOKED'})
  const pages=[]
  for(let offset=0;offset!==null;){
    const p=await f.vault.readDocumentArtifactDraft({...pageArgs,offset})
    assert.equal(p.reviewDigest,preview.reviewDigest);assert.equal(p.totalBytes,file.size);assert.equal(p.offset,offset)
    pages.push(Buffer.from(p.data,'base64'));offset=p.nextOffset
  }
  const data=Buffer.concat(pages)
  assert.equal(data.length,file.size);assert.equal(sha256(data),file.sha256)
  assert.match(data.toString('utf8'),/Synthetic paragraph 0899/)
  assert.equal((await f.vault.getState({guard})).generation,state.generation)
  await f.vault.rejectDraft({draftId:draft.draftId,guard})
  await assert.rejects(f.vault.readDocumentArtifactDraft(pageArgs),{code:'DRAFT_CLOSED'})
  console.log('Actual shared DOCX full reviewed payload: '+file.size+' bytes in '+pages.length+' exact pages.')
})
