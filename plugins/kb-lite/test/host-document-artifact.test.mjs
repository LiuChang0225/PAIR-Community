import test from 'node:test'
import assert from 'node:assert/strict'
import * as fs from 'node:fs/promises'
import {join} from 'node:path'
import {tmpdir} from 'node:os'
import {execFileSync} from 'node:child_process'
import {createHash} from 'node:crypto'
import {fileURLToPath} from 'node:url'
import {createRegistry} from '../core/registry.mjs'
import {createLiteService} from '../host/lite-service.mjs'
import {createDocumentProcessor,verifyDocumentArtifact,documentArtifactManifestBytes} from '../../document-processing/host/document-processor.mjs'
const python=process.env.PAIR_DOCUMENT_TEST_PYTHON??process.env.PAIR_KC_PYTHON,upstream=process.env.PAIR_KC_UPSTREAM
const sha=b=>createHash('sha256').update(b).digest('hex')
test('Host native owner uses exact shared processor choice, same receipt/core review; no external access or stale source', {skip:!python||!upstream}, async t=>{
 const root=await fs.realpath(await fs.mkdtemp(join(tmpdir(),'pair-shared-host-')))
 const jobs=join(root,'jobs'),dataRoot=join(root,'data'),docs=join(root,'fixtures');await fs.mkdir(jobs);await fs.mkdir(dataRoot)
 execFileSync(python,['-I','-B',fileURLToPath(new URL('../../document-processing/test/fixtures.py',import.meta.url)),docs])
 const provider=createDocumentProcessor({pythonPath:python,jobRoot:jobs})
 const registry=await createRegistry({dataRoot,python,upstream,documentArtifactVerifier:{verifyDocumentArtifact,documentArtifactManifestBytes}})
 const life=new AbortController(),peer={},agent={},scope={principal:'owner',project:'project',session:'session',task:'task',grantGeneration:'grant',turnId:'turn',signal:life.signal}
 let granted=true,bound=false
 const service=createLiteService({registry,python,upstream,tempRoot:jobs,p1Capabilities:{kcParity:true,documentBinding:true},nativeKc:{documentProcessor:provider},platformCapabilities:{wikiRead:true,rawRead:true,ingest:true,review:true},resolveUiScope:x=>x===peer?scope:null,resolveAgentScope:x=>x===agent?scope:null,humanCapabilities:()=>({canApprove:true,canReject:true,canManageDocuments:true}),humanApproval:()=>true,authorizeSourceRead:()=>granted,requestAgentBuild:async({bindAgent})=>{await bindAgent(agent);bound=true}})
 t.after(async()=>{life.abort();await service.close();await registry.closeKcOutputs();await provider.close();await fs.rm(root,{recursive:true,force:true})})
 let state=await service.create(peer,{label:'Synthetic common document Host'})
 assert.equal(state.capabilities.documentArtifact,true)
 const pdf=await fs.readFile(join(docs,'source.pdf'))
 const version=await service.importDocument(peer,{fileName:'source.pdf',bytes:pdf})
 const source={docId:version.docId,versionId:version.versionId,expectedSourceSha256:sha(pdf)}
 state=await service.state(peer);const snapshot=state.vault.snapshotId
 const guard={...source,expectedSnapshotId:snapshot,ifScope:state.scope,expectedVaultId:state.vault.id}
 await assert.rejects(service.kcDocumentArtifactPrepare(peer,{...guard,options:{pages:[2]}}),{code:'DOCUMENT_ARTIFACT_GRANT_REQUIRED'})
 const candidate=await service.kcDocumentArtifactPrepare(peer,{...guard,confirmed:true,options:{pages:[2]}})
 assert.equal(candidate.published,false);assert.equal(candidate.committed,false)
 assert.equal((await service.kcDocumentArtifactList(peer,guard)).artifacts.length,0)
 let preview=await service.preview(peer,{draftId:candidate.draftId})
 assert.equal(preview.artifactChangesPaged,true);assert.equal(preview.baseSnapshotId,snapshot);assert.equal(preview.canApprove,true,JSON.stringify(preview.findings));assert.equal(preview.changes.length,0)
 const markdown=preview.kcOperation.documentArtifact.files.find(x=>x.kind==='markdown')
 const pageArgs={...guard,draftId:candidate.draftId,expectedReviewDigest:preview.reviewDigest,field:'markdown',expectedSha256:markdown.sha256,offset:0,maxBytes:65536}
 const p=await service.kcDocumentArtifactDraftPage(peer,pageArgs);assert.equal(sha(Buffer.from(p.data,'base64')),markdown.sha256)
 assert.match(Buffer.from(p.data,'base64').toString(),/1\.20 mm/)
 await assert.rejects(service.kcDocumentArtifactDraftPage(peer,{...pageArgs,expectedReviewDigest:'0'.repeat(64)}),{code:'APPROVAL_STALE'})
 granted=false;await assert.rejects(service.kcDocumentArtifactDraftPage(peer,pageArgs),{code:'SOURCE_SCOPE_REQUIRED'})
 granted=true
 state=await service.approve(peer,{draftId:candidate.draftId,reviewDigest:preview.reviewDigest});assert.equal(state.committed,true);assert.notEqual(state.vault.snapshotId,snapshot)
 const current={...guard,expectedSnapshotId:state.vault.snapshotId,ifScope:state.scope}
 const list=await service.kcDocumentArtifactList(peer,current)
 assert.equal(list.artifacts.length,1);assert.equal(list.artifacts[0].artifactId,candidate.documentArtifact.artifactId)
 const saved=await service.kcDocumentArtifactRead(peer,{...current,artifactId:candidate.documentArtifact.artifactId,field:'markdown',expectedSha256:markdown.sha256});assert.equal(saved.sha256,markdown.sha256)
 const dup=await service.kcDocumentArtifactPrepare(peer,{...current,confirmed:true,options:{pages:[2]}});assert.equal(dup.unchanged,true)
 const draft=await service.prepare(peer,{docVersions:[{docId:source.docId,versionId:source.versionId}]})
 for(let i=0;!bound&&i<200;i++)await new Promise(r=>setTimeout(r,10))
 assert.equal(bound,true)
 const params={draftId:draft.draftId,...source,options:{pages:[2]}}
 await assert.rejects(service.agentCall(agent,'pair_kb_lite_process_document',params,life.signal),{code:'NATIVE_SOURCE_REQUIRED'})
 const result=await service.agentCall(agent,'pair_kb_lite_process_document',params,life.signal,{nativeSource:true})
 assert.equal(result.published,false);assert.equal(result.outputReceipt.draftId,draft.draftId);assert.equal(result.documentArtifact.artifactId,candidate.documentArtifact.artifactId)
 const meta=result.outputReceipt.fields.find(x=>x.field==='markdown')
 const read={draftId:draft.draftId,receiptId:result.outputReceipt.receiptId,expectedSnapshotId:result.outputReceipt.snapshotId,field:'markdown',expectedSha256:meta.sha256}
 const r=await service.agentCall(agent,'pair_kb_lite_document_output_page',read,life.signal,{nativeSource:true});assert.equal(sha(Buffer.from(r.data,'base64')),meta.sha256)
 assert.equal((await service.state(peer)).vault.snapshotId,current.expectedSnapshotId)
 await service.agentCall(agent,'pair_kb_lite_document_output_close',read,life.signal,{nativeSource:true})
 await assert.rejects(service.agentCall(agent,'pair_kb_lite_document_output_page',read,life.signal,{nativeSource:true}))
 await service.revoke(peer,{});await assert.rejects(service.kcDocumentArtifactRead(peer,{...current,artifactId:candidate.documentArtifact.artifactId,field:'markdown',expectedSha256:markdown.sha256}),{code:'SCOPE_REVOKED'})
})
