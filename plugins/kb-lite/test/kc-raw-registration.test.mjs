import test from 'node:test'
import assert from 'node:assert/strict'
import * as fs from 'node:fs/promises'
import {join} from 'node:path'
import {tmpdir} from 'node:os'
import {createRegistry} from '../core/registry.mjs'
import {createLiteService} from '../host/lite-service.mjs'
import {canonicalDir,CoreFault,sha256} from '../core/common.mjs'
import {readCanonicalTree,canonicalDigest} from '../core/kc-parity-vault.mjs'
import {runOriginalKc} from '../runtime/kc-original-runner.mjs'
const python=process.env.PAIR_KC_PYTHON,upstream=process.env.PAIR_KC_UPSTREAM
const qualified={skip:!python||!upstream},guard=()=>true,commitBoundary=f=>f(),ownerTask='synthetic-task'
const scope={principal:'synthetic-owner',project:'synthetic-project',ownerTask,guard,commitBoundary}
async function fixture(t,kind,extra=[],documentArtifactVerifier){
 const root=await fs.realpath(await fs.mkdtemp(join(process.env.PAIR_TEST_SCRATCH??tmpdir(),'raw-register-')))
 const dataRoot=join(root,'data'),original=join(root,'original'),inputs=join(root,'inputs')
 for(const p of [dataRoot,original,inputs])await fs.mkdir(p)
 const r=await createRegistry({dataRoot,python,upstream,documentArtifactVerifier})
 t.after(async()=>{await r.closeKcOutputs();await fs.rm(root,{recursive:true,force:true})})
 const init=await runOriginalKc({kcRoot:upstream,pythonPath:python,stageRoot:original,command:'vault-init',options:{},grant:{writeStage:true}})
 assert.equal(init.ok,true);await init.dispose?.()
 const digits=Buffer.from('Synthetic selection evidence: OAK has 12 chambers.\n')
 const raw=join(original,'raw');await fs.mkdir(join(raw,'other'));await fs.mkdir(join(raw,'assets'),{recursive:true})
 for(const [path,value] of [['fresh.txt',digits],['other/twin.md',digits],['readings.csv','variant,count\nOAK,12\n'],['discarded.binary','bytes'],['empty.txt',''],['assets/attachment.txt','asset only'],...extra])await fs.writeFile(join(raw,path),value)
 const before=canonicalDigest(await readCanonicalTree(original))
 const pin=await canonicalDir(original)
 const c=await r.prepareNewLibrary({kind,label:'Actual '+kind,...scope,authorizedDirectory:pin})
 await c.approve({...scope,reviewDigest:c.preview.reviewDigest});await c.dispose()
 const vaultId=c.vaultId,v=await r.getVault({...scope,vaultId}),view=await v.publishedView({guard})
 const args={expectedSnapshotId:view.snapshotId,...scope}
 const inventory=()=>v.listKcRawSources({expectedSnapshotId:view.snapshotId,guard})
 const inv=await inventory(),choice=(path,rows=inv.rawSources)=>{const {sha256}=rows.find(x=>x.path===path);return {path,sha256}}
 const reg=(sources,extra)=>v.registerKcRawSources({...args,sources,...extra})
 return {r,v,view,root,dataRoot,original,inputs,digits,before,vaultId,reg,inventory,choice,args}
}
for(const kind of ['import','bind']){
 test(kind+': select exact physically admitted originals; no parser, new canonical file, or external edit; registered bytes are independent of the mutable source',qualified,async t=>{
  const f=await fixture(t,kind)
  const a=f.choice('raw/fresh.txt'),b=f.choice('raw/readings.csv'),unsupported=f.choice('raw/discarded.binary'),attachment=f.choice('raw/assets/attachment.txt'),empty=f.choice('raw/empty.txt')
  const first=await f.reg([a,b,unsupported,attachment,empty,a])
  assert.equal(first.committed,true);assert.deepEqual(first.rows.map(x=>x.status),['registered','registered','excluded','excluded','excluded','excluded'])
  assert.deepEqual(first.rows.slice(2).map(x=>x.reason),['FILE_NOT_SUPPORTED','NOT_ORIGINAL','EMPTY_SOURCE','DUPLICATE_SELECTION'])
  assert.equal(first.docVersions.length,2);assert.equal(first.snapshotId,f.view.snapshotId)
  const roster=await f.inventory();assert.equal(roster.counts.registeredOriginal,2);assert.equal(roster.rawSources.find(x=>x.path==='raw/other/twin.md').classification,'raw-original')
  const state=await f.v.getState({guard}),docs=state.documents
  assert.equal(docs.length,2);assert.equal((await f.v.overview({guard})).rawCount,5)
  const [aa,bb]=first.docVersions
  const va=docs.find(d=>d.docId===aa.docId).versions[0],vb=docs.find(d=>d.docId===bb.docId).versions[0]
  assert.equal(va.parseState,'ready');assert.equal(vb.parseState,'unparsed');assert.equal(va.kcInventorySource.path,'raw/fresh.txt');assert.equal(vb.kcInventorySource.sha256,b.sha256)
  for(const x of first.docVersions)assert.deepEqual(await fs.readdir(join(f.dataRoot,'vaults',f.vaultId,'sources',x.docId,x.versionId)),['anchors.json'])
  assert.deepEqual((await f.v.openEvidence({...aa,anchorId:'file',guard})).bytes,f.digits)
  assert.equal(sha256((await f.v.openEvidence({...bb,anchorId:'file',guard})).bytes),b.sha256)
  const again=await f.reg([a,b]);assert.equal(again.committed,false);assert.deepEqual(again.docVersions,first.docVersions);assert.equal(again.generation,first.generation)
  assert.deepEqual(again.rows.map(x=>x.status),['already-registered','already-registered'])
  assert.equal(canonicalDigest(await readCanonicalTree(f.original)),f.before);assert.equal(canonicalDigest(await readCanonicalTree(f.view.root)),f.before)
  if(kind==='bind'){
    await assert.rejects(f.v.prepareDraft({...scope,docVersions:[aa]}),{code:'KC_BOUND_OPERATION_UNQUALIFIED'})
    await fs.appendFile(join(f.original,'raw','fresh.txt'),'External mutation\n')
    await assert.rejects(f.reg([a]),{code:'KC_BOUND_EXTERNAL_CHANGED'})
  }else{
    const partial=await f.reg([f.choice('raw/other/twin.md')]);assert.notEqual(partial.docVersions[0].docId,aa.docId)
    assert.equal(partial.rows[0].sha256,a.sha256)
    await fs.appendFile(join(f.original,'raw','fresh.txt'),'External mutation\n')
    const avail=await f.reg([a]);assert.equal(avail.rows[0].status,'already-registered')
    const reopened=await f.r.getVault({...scope,vaultId:f.vaultId});assert.deepEqual((await reopened.openEvidence({...aa,anchorId:'file',guard})).bytes,f.digits)
    await assert.rejects(reopened.prepareDraft({...scope,docVersions:[bb]}),{code:'SOURCE_EXTRACTION_UNAVAILABLE'})
    const draft=await reopened.prepareDraft({...scope,docVersions:[bb],nativeRawDocVersions:[bb]})
    assert.equal(draft.selectedEvidence.length,1);assert.equal(draft.selectedEvidence[0].nativeRawResource,'/raw/readings.csv');assert.equal(draft.selectedEvidence[0].nativeRawRequired,true)
    assert.equal((await reopened.publishedView({guard})).snapshotId,first.snapshotId)
    assert.equal(canonicalDigest(await readCanonicalTree(f.view.root)),f.before)
  }
 })
}
test('exact batch preflight, revocation, aborted metadata commit and stale review fail closed; folder provenance is read from approved ingest receipt',qualified,async t=>{
 const f=await fixture(t,'import'),a=f.choice('raw/fresh.txt'),notSelected=f.choice('raw/other/twin.md')
 await assert.rejects(f.reg([a,{...notSelected,sha256:'0'.repeat(64)}]),{code:'KC_SOURCE_MISMATCH'})
 await assert.rejects(f.reg([a,{path:'raw/no-such-file.txt',sha256:a.sha256}]),{code:'KC_SOURCE_NOT_FOUND'})
 await assert.rejects(f.reg([a,{path:'raw/../../elsewhere.txt',sha256:a.sha256}]))
 await assert.rejects(f.reg([a],{guard:()=>false}),{code:'SCOPE_REVOKED'})
 await assert.rejects(f.reg([a],{expectedSnapshotId:'wrong'}),{code:'STATE_CHANGED'})
 await assert.rejects(f.reg([a],{commitBoundary:()=>{throw new CoreFault('SCOPE_REVOKED')}}),{code:'SCOPE_REVOKED'})
 const initialDocs=await f.v.listDocuments({guard});assert.deepEqual(initialDocs,[]);assert.deepEqual(await fs.readdir(join(f.dataRoot,'vaults',f.vaultId,'sources')),[])
 const aReg=await f.reg([a]);const draft=await f.v.prepareDraft({...scope,docVersions:aReg.docVersions})
 const initial=await f.v.getState({guard});assert.equal(initial.pendingDrafts.find(x=>x.draftId===draft.draftId).status,'draft')
 const otherReg=await f.reg([notSelected]);assert(!!otherReg.committed)
 await assert.rejects(f.v.resumeDraft({...scope,draftId:draft.draftId}),{code:'DRAFT_STALE'})
 await assert.rejects(f.v.approveDraft({...scope,draftId:draft.draftId,reviewer:scope.principal,reviewDigest:'a'.repeat(64)}))
 await fs.mkdir(join(f.inputs,'branch'));await fs.writeFile(join(f.inputs,'branch','report.txt'),'Synthetic folder item')
 const candidate=await f.v.prepareKcOperation({...scope,operation:{kind:'ingest-directory'},authorizedDirectory:await canonicalDir(f.inputs)})
 const proof=candidate.kcOperation.admittedSources.find(x=>x.relativeSource==='branch/report.txt');assert(proof)
 const pre=await f.v.previewDraft({...scope,draftId:candidate.draftId});assert(pre.canApprove)
 await f.v.approveDraft({...scope,draftId:candidate.draftId,reviewer:scope.principal,reviewDigest:pre.reviewDigest})
 const snapshotId=(await f.v.publishedView({guard})).snapshotId,newView={expectedSnapshotId:snapshotId}
 await assert.rejects(f.reg([a]),{code:'STATE_CHANGED'})
 const inventory=await f.v.listKcRawSources({...scope,...newView});const selected=inventory.rawSources.find(x=>x.path===proof.rawPath)
 assert.equal(selected.displayName,'report.txt')
 const folder=await f.reg([{path:selected.path,sha256:selected.sha256}],newView)
 const newDoc=(await f.v.listDocuments({guard})).find(d=>d.docId===folder.docVersions[0].docId)
 assert.equal(newDoc.versions[0].kcInventorySource.relativeSource,'branch/report.txt');assert.equal(newDoc.versions[0].sha256,sha256(Buffer.from('Synthetic folder item')))
 assert.equal(canonicalDigest(await readCanonicalTree(f.original)),f.before)
})
test('native management identity and exact read grants are separate; selection cannot publish or start a model',qualified,async t=>{
 const f=await fixture(t,'import'),life=new AbortController(),peer={},outsider={}
 let manage=true,sourceRead=false,handed=0,grants=0,canApprove=false
 const authority={principal:scope.principal,project:scope.project,session:'fixture-session',task:ownerTask,grantGeneration:'grant-1',signal:life.signal}
 const service=createLiteService({registry:f.r,python,upstream,tempRoot:f.root,p1Capabilities:{kcParity:true,documentBinding:true},nativeKc:{},platformCapabilities:{wikiRead:true,rawRead:true,ingest:true,review:true},
  resolveUiScope:x=>x===peer||x===outsider?authority:null,resolveAgentScope:()=>null,isKnownExternalActor:x=>x===outsider,
  humanApproval:()=>canApprove,humanCapabilities:()=>({canCompile:true,canManageDocuments:manage,canApprove}),
  authorizeSourceRead:()=>{grants++;return sourceRead},requestAgentBuild:async()=>{handed++}})
 t.after(async()=>{life.abort();await service.close()})
 const state=await service.select(peer,{vaultId:f.vaultId}),x={ifScope:state.scope,expectedVaultId:f.vaultId,expectedSnapshotId:f.view.snapshotId}
 assert.equal(state.capabilities.kcRawRegister,true)
 const args={...x,sources:[f.choice('raw/fresh.txt')]}
 const inventory=await service.kcRawSources(peer,x);assert.equal(inventory.rawSources.find(r=>r.path==='raw/discarded.binary').registrationReason,'FILE_NOT_SUPPORTED')
 await assert.rejects(service.kcRegisterRawSources(peer,{...args,expectedVaultId:'other'}),{code:'SCOPE_REVOKED'})
 await assert.rejects(service.kcRegisterRawSources(peer,{sources:args.sources}),{code:'INVALID_REQUEST'})
 await assert.rejects(service.kcRegisterRawSources(outsider,args),{code:'SCOPE_REQUIRED'})
 manage=false;await assert.rejects(service.kcRegisterRawSources(peer,args),{code:'HUMAN_APPROVAL_REQUIRED'})
 manage=true;const accepted=await service.kcRegisterRawSources(peer,args)
 assert.equal(accepted.committed,true);assert.equal(grants,0);assert.equal(handed,0)
 await assert.rejects(service.prepare(peer,{...x,docVersions:accepted.docVersions}),{code:'SOURCE_SCOPE_REQUIRED'})
 sourceRead=true;const draft=await service.prepare(peer,{...x,docVersions:accepted.docVersions})
 assert(draft.draftId);await service.resume(peer,{...x,draftId:draft.draftId})
 await assert.rejects(service.approve(peer,{...x,draftId:draft.draftId,reviewDigest:'a'.repeat(64)}),{code:'HUMAN_APPROVAL_REQUIRED'})
 await service.revoke(peer,x);await assert.rejects(service.kcRegisterRawSources(peer,args),{code:'SCOPE_REVOKED'})
 assert.equal((await f.v.publishedView({guard})).snapshotId,f.view.snapshotId)
})
test('selecting a prior source version keeps that exact reference and does not silently switch or reactivate the document',qualified,async t=>{
 const f=await fixture(t,'import'),picked=f.choice('raw/fresh.txt'),reg=await f.reg([picked]),old=reg.docVersions[0]
 const updated=join(f.inputs,'revision.txt');await fs.writeFile(updated,'New synthetic revision 2.')
 const newer=await f.v.importFile({authorizedPath:updated,fileName:'revision.txt',docId:old.docId,guard})
 const expectedSnapshotId=(await f.v.publishedView({guard})).snapshotId
 const oldAgain=await f.reg([picked],{expectedSnapshotId});assert.deepEqual(oldAgain.docVersions,[old]);assert.equal(oldAgain.rows[0].active,false);assert.equal(oldAgain.committed,false)
 const doc=(await f.v.getState({guard})).documents[0];assert.equal(doc.activeVersionId,newer.versionId)
 assert.deepEqual((await f.v.openEvidence({...old,anchorId:'file',guard})).bytes,f.digits)
 const draft=await f.v.prepareDraft({...scope,docVersions:[old]});assert.equal(draft.selectedEvidence[0].versionId,old.versionId)
})

// One small valid binary PDF, with known text, built locally without a new
// parser or a report-generation dependency.
function makePdf(){
 const stream='BT /F1 14 Tf 40 700 Td (Synthetic PDF measurement 2.40 mm) Tj ET'
 const objects=[
   '<< /Type /Catalog /Pages 2 0 R >>',
   '<< /Type /Pages /Kids [3 0 R] /Count 1 >>',
   '<< /Type /Page /Parent 2 0 R /MediaBox [0 0 612 792] /Resources << /Font << /F1 4 0 R >> >> /Contents 5 0 R >>',
   '<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica >>',
   '<< /Length '+Buffer.byteLength(stream)+' >>\nstream\n'+stream+'\nendstream'
 ]
 let bytes=Buffer.from('%PDF-1.4\n%âãÏÓ\n','latin1'),offsets=[0]
 for(const [index,body] of objects.entries()){offsets.push(bytes.length);bytes=Buffer.concat([bytes,Buffer.from((index+1)+' 0 obj\n'+body+'\nendobj\n')])}
 const xref=bytes.length
 return Buffer.concat([bytes,Buffer.from('xref\n0 6\n0000000000 65535 f \n'+offsets.slice(1).map(n=>String(n).padStart(10,'0')+' 00000 n \n').join('')+'trailer\n<< /Size 6 /Root 1 0 R >>\nstartxref\n'+xref+'\n%%EOF\n')])
}
test('actual Agent-chosen extraction of registered UTF-8 and binary PDF returns transient observations, not new approved coordinates; native-only CSV remains available',qualified,async t=>{
 const pdf=makePdf(),f=await fixture(t,'import',[['measurement.pdf',pdf]])
 const [txtChoice,pdfChoice,csvChoice]=['raw/fresh.txt','raw/measurement.pdf','raw/readings.csv'].map(path=>f.choice(path))
 const reg=await f.reg([txtChoice,pdfChoice,csvChoice]),[txt,pd,cs]=reg.docVersions
 const draft=await f.v.prepareDraft({...scope,docVersions:reg.docVersions,nativeRawDocVersions:[pd,cs]})
 const before=await f.v.getState({guard})
 const cacheTxt=await f.v.readDraftSource({draftId:draft.draftId,...txt,guard})
 const cachePdf=await f.v.readDraftSource({draftId:draft.draftId,...pd,guard})
 const invoke=(ref,other={})=>f.v.extractDraftSource({...scope,draftId:draft.draftId,...ref,...other})
 for(const [ref,choice,expected] of [[txt,txtChoice,/OAK has 12 chambers/],[pd,pdfChoice,/Synthetic PDF measurement 2.40 mm/]]){
   const result=await invoke(ref)
   assert.equal(result.mode,'invoked');assert.equal(result.anchorScope,'registered-file-only');assert.equal(result.citationAnchorId,'file')
   assert.equal(result.invokedAnchorsRegistered,false);assert.equal(result.verifiedAnchorCount,1);assert.ok(result.invokedAnchorCount>1)
   assert.equal(result.sourceSha256,choice.sha256);assert.equal(result.extractionSha256,sha256(Buffer.from(result.markdown)))
   assert.match(result.markdown,expected)
   assert.equal((await f.v.listAnchors({...ref,guard})).length,1)
   assert.deepEqual((await f.v.listDraftSources({draftId:draft.draftId,guard})).find(x=>x.docId===ref.docId).anchors.map(a=>a.anchorId),['file'])
   await assert.rejects(f.v.readDraftSource({draftId:draft.draftId,...ref,anchorId:'page-1',guard}),{code:'EVIDENCE_NOT_FOUND'})
   assert.equal(result.cachedExtractSha256,ref===txt?cacheTxt.extractionSha256:cachePdf.extractionSha256)
   if(ref===pd){assert.equal(result.visualCoverage.kind,'document-pages');assert.equal(result.visualCoverageIsTransient,true);assert.equal(result.visualCoverage.totalPageCount,1)}
   const vr=join(f.dataRoot,'vaults',f.vaultId,'sources',ref.docId,ref.versionId)
   assert.deepEqual(await fs.readdir(vr),['anchors.json'])
 }
 assert.equal((await f.v.readDraftOriginal({draftId:draft.draftId,...pd,guard})).bytes.equals(pdf),true)
 await assert.rejects(f.v.readDraftVisual({draftId:draft.draftId,...pd,anchorId:'page-1',guard}),{code:'EVIDENCE_NOT_FOUND'})
 await assert.rejects(invoke(cs),{code:'DRAFT_EXTRACTION_FORMAT_UNSUPPORTED'})
 assert.equal(sha256((await f.v.readDraftOriginal({draftId:draft.draftId,...cs,guard})).bytes),csvChoice.sha256)
 await assert.rejects(invoke(txt,{guard:()=>false}),{code:'SCOPE_REVOKED'})
 const controller=new AbortController();controller.abort();await assert.rejects(invoke(txt,{signal:controller.signal}),{code:'OPERATION_CANCELLED'})
 const after=await f.v.getState({guard});assert.deepEqual(after,before)
 assert.equal(canonicalDigest(await readCanonicalTree(f.view.root)),f.before)
 assert.deepEqual(await fs.readdir(join(f.dataRoot,'vaults',f.vaultId,'scratch')),[])
})
test('native Host tool returns file-only receipt to the actual bound compile scope and preserves permission checks',qualified,async t=>{
 const f=await fixture(t,'import',[['measurement.pdf',makePdf()]]),life=new AbortController(),peer={},agent={}
 const authority={principal:scope.principal,project:scope.project,session:'fixture-session',task:ownerTask,grantGeneration:'grant-1',turnId:'fixture-turn',signal:life.signal}
 let bound=false,allowed=true
 const service=createLiteService({registry:f.r,python,upstream,tempRoot:f.root,p1Capabilities:{kcParity:true,documentBinding:true},nativeKc:{},platformCapabilities:{wikiRead:true,rawRead:true,ingest:true,review:true},
  resolveUiScope:x=>x===peer?authority:null,resolveAgentScope:x=>x===agent?authority:null,humanApproval:()=>false,
  humanCapabilities:()=>({canCompile:true,canManageDocuments:true,canApprove:false}),authorizeSourceRead:()=>allowed,
  canUseNativeAgent:()=>true,authorizeNativeSourceTools:()=>({original:true,images:false,documentPages:false}),
  requestAgentBuild:async x=>{await x.bindAgent(agent);bound=true}})
 t.after(async()=>{life.abort();await service.close()})
 const state=await service.select(peer,{vaultId:f.vaultId}),x={ifScope:state.scope,expectedVaultId:f.vaultId,expectedSnapshotId:f.view.snapshotId}
 const registered=await service.kcRegisterRawSources(peer,{...x,sources:[f.choice('raw/fresh.txt'),f.choice('raw/measurement.pdf'),f.choice('raw/readings.csv')]})
 const d=await service.prepare(peer,{...x,docVersions:registered.docVersions})
 for(let i=0;i<250&&!bound;i++)await new Promise(r=>setTimeout(r,4))
 assert.equal(bound,true)
 const tool='pair_kb_lite_extract_draft_source',native={nativeSource:true},[txt,pdf,csv]=registered.docVersions
 const args=ref=>({draftId:d.draftId,...ref})
 await assert.rejects(service.agentCall(agent,tool,args(txt)),{code:'NATIVE_SOURCE_REQUIRED'})
 const result=await service.agentCall(agent,tool,args(pdf),undefined,native)
 assert.equal(result.anchorScope,'registered-file-only');assert.equal(result.citationAnchorId,'file');assert.equal(result.invokedAnchorsRegistered,false);assert.equal(result.visualCoverageIsTransient,true)
 assert.equal(result.verifiedAnchorCount,1);assert.equal(result.invokedAnchorCount,2);assert.match(result.markdown,/Synthetic PDF measurement/)
 await assert.rejects(service.agentCall(agent,tool,args(csv),undefined,native),{code:'DRAFT_EXTRACTION_FORMAT_UNSUPPORTED'})
 allowed=false
 await assert.rejects(service.agentCall(agent,tool,args(txt),undefined,native),{code:'SOURCE_SCOPE_REQUIRED'})
 assert.equal((await f.v.publishedView({guard})).snapshotId,f.view.snapshotId)
})

test('optional shared PDF processing can publish a separately reviewed derivative for a registered original without upgrading its citation coordinates',qualified,async t=>{
 const {createDocumentProcessor,verifyDocumentArtifact,documentArtifactManifestBytes}=await import('../../document-processing/host/document-processor.mjs')
 const pdf=makePdf(),f=await fixture(t,'import',[['measurement.pdf',pdf]],{verifyDocumentArtifact,documentArtifactManifestBytes})
 const jobs=join(f.root,'document-jobs');await fs.mkdir(jobs)
 const provider=createDocumentProcessor({pythonPath:python,jobRoot:jobs})
 t.after(async()=>{await provider.close()})
 const picked=f.choice('raw/measurement.pdf'),reg=await f.reg([picked]),selected=reg.docVersions[0],source={...selected,expectedSourceSha256:picked.sha256}
 const args={...scope,...source,expectedSnapshotId:f.view.snapshotId}
 const cand=await f.v.prepareDocumentArtifact({...args,verifyArtifact:({source,bytes,guard,signal})=>provider.process({source,bytes,processor:'pair-document-v1',options:{pages:[1]},guard,signal})})
 assert.equal(cand.published,false);assert.equal(cand.documentArtifact.evidencePolicy.commonIdsAreNotEvidenceIds,true)
 assert.equal(cand.documentArtifact.evidencePolicy.sourceEvidenceFallback,'existing-file-anchor-only')
 assert.equal((await f.v.listDocumentArtifacts(args)).artifacts.length,0)
 const prev=await f.v.previewDraft({...scope,draftId:cand.draftId})
 assert.equal(prev.canApprove,true,JSON.stringify(prev.findings))
 await assert.rejects(f.v.approveDraft({...scope,draftId:cand.draftId,reviewer:scope.principal,reviewDigest:'0'.repeat(64)}))
 assert.equal((await f.v.listDocumentArtifacts(args)).artifacts.length,0)
 await f.v.approveDraft({...scope,draftId:cand.draftId,reviewer:scope.principal,reviewDigest:prev.reviewDigest})
 const current={...args,expectedSnapshotId:(await f.v.publishedView({guard})).snapshotId}
 assert.notEqual(current.expectedSnapshotId,args.expectedSnapshotId)
 const list=await f.v.listDocumentArtifacts(current),artifact=list.artifacts[0]
 assert.equal(artifact.artifactId,cand.documentArtifact.artifactId);assert.equal(artifact.sourceSha256,sha256(pdf))
 const md=artifact.files.find(x=>x.kind==='markdown')
 const page=await f.v.readDocumentArtifact({...current,artifactId:artifact.artifactId,field:'markdown',expectedSha256:md.sha256})
 assert.match(Buffer.from(page.data,'base64').toString('utf8'),/Synthetic PDF measurement 2.40 mm/)
 assert.equal((await f.v.listAnchors({...selected,guard})).length,1)
 assert.equal((await f.v.openEvidence({...selected,anchorId:'file',guard})).bytes.equals(pdf),true)
 assert.equal(canonicalDigest(await readCanonicalTree(f.original)),f.before)
})
