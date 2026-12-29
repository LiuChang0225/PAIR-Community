import test from 'node:test'
import assert from 'node:assert/strict'
import { spawn } from 'node:child_process'
import { mkdtemp,realpath,mkdir,rm,lstat,access } from 'node:fs/promises'
import { join } from 'node:path'
import { tmpdir } from 'node:os'
import { createHash } from 'node:crypto'
import { fileURLToPath } from 'node:url'
import { createRegistry } from '../core/registry.mjs'
import { createLiteService } from '../host/lite-service.mjs'
import { offerExternalMcpConnection } from '../host/external-connector.mjs'
const python=process.env.PAIR_KC_PYTHON,upstream=process.env.PAIR_KC_UPSTREAM
const sdk=process.env.PAIR_KC_MCP_SDK_PYTHON??python
const skip=process.env.PAIR_KC_POSIX_CONNECTOR_QUALIFY!=='1'?'Requires explicit native POSIX local-socket qualification environment':!python||!upstream||!sdk||!['linux','darwin'].includes(process.platform)
const launcher=fileURLToPath(new URL('../scripts/lite-mcp-connect.mjs',import.meta.url))
const sdkProbe=fileURLToPath(new URL('./external-sdk-client.py',import.meta.url))
const version=d=>({docId:d.docId,versionId:d.versionId})
const hash=b=>createHash('sha256').update(b).digest('hex')
async function run(command,args){
 const child=spawn(command,args,{stdio:['ignore','pipe','pipe'],windowsHide:true})
 const stdout=[],stderr=[];let size=0
 for(const [stream,items] of [[child.stdout,stdout],[child.stderr,stderr]])stream.on('data',b=>{size+=b.length;if(size>256*1024)child.kill();else items.push(b)})
 const timeout=setTimeout(()=>child.kill('SIGKILL'),35000);timeout.unref()
 const code=await new Promise((resolve,reject)=>{child.once('error',reject);child.once('close',resolve)}).finally(()=>clearTimeout(timeout))
 return {code,stdout:Buffer.concat(stdout).toString('utf8'),stderr:Buffer.concat(stderr).toString('utf8')}
}
const markdown=(d)=>['---','title: Delta socket calibration','type: concept','description: Delta socket calibration','status: stable','generated:','  by: "synthetic-editor"','  at: "2026-12-25T00:00:00Z"','sources:',
 '  - id: source','    resource: "/raw/'+d.docId+'/'+d.versionId+'.md"','x-pair-evidence:','  - docId: '+d.docId,'    versionId: '+d.versionId,'    anchorId: l-1-2','---','','# Delta socket calibration','','Reference is 4.75 mm.',''].join('\n')
test('Normal official MCP SDK launches single-use POSIX connector and reaches the exact native approved original; expiration/reuse/exit close transient resources', {skip,timeout:120000},async t=>{
 const root=await realpath(await mkdtemp(join(tmpdir(),'pair-kc-posix-test-')))
 const dataRoot=join(root,'data'),jobs=join(root,'jobs');await mkdir(dataRoot);await mkdir(jobs)
 const registry=await createRegistry({dataRoot,python,upstream}),peer={},agent={},life=new AbortController(),grantLife=new AbortController()
 const authority={principal:'owner',project:'project',session:'session',task:'task',grantGeneration:'gen',turnId:'turn',signal:life.signal}
 const bound=[]
 const service=createLiteService({registry,python,upstream,tempRoot:jobs,platformCapabilities:{wikiRead:true,rawRead:true,ingest:true,review:true},p1Capabilities:{documentBinding:true},
  resolveUiScope:p=>p===peer?authority:null,resolveAgentScope:a=>a===agent?authority:null,humanApproval:({peer:p})=>p===peer,humanCapabilities:()=>({canApprove:true}),authorizeSourceRead:({actor})=>actor===peer||actor===agent,
  requestAgentBuild:async({draftId,bindAgent})=>{await bindAgent(agent);bound.push(draftId)}})
 const offers=[];t.after(async()=>{for(const o of offers)await o.close();await service.close();life.abort();await rm(root,{recursive:true,force:true})})
 const noInvite=await run(process.execPath,[launcher]);assert.equal(noInvite.code,2);assert.equal(noInvite.stdout,'')
 let state=await service.create(peer,{label:'External connector synthetic vault',templateId:'general-v1'})
 const vaultId=state.selectedVaultId,original=Buffer.from('Delta fixture\nDelta socket calibration is 4.75 mm.\n')
 const d=await service.importDocument(peer,{fileName:'delta.md',bytes:original})
 const draft=await service.prepare(peer,{docVersions:[version(d)]})
 for(let i=0;i<300&&!bound.includes(draft.draftId);i++)await new Promise(r=>setTimeout(r,10))
 assert.ok(bound.includes(draft.draftId))
 await service.agentCall(agent,'pair_kb_lite_submit_draft',{draftId:draft.draftId,pages:[{path:'wiki/concepts/delta.md',markdown:markdown(d)}]})
 const review=await service.preview(peer,{draftId:draft.draftId});assert.ok(review.canApprove)
 const accepted=await service.approve(peer,{draftId:draft.draftId,reviewDigest:review.reviewDigest});assert.ok(accepted.committed)
 state=await service.state(peer);await service.selectDocuments(peer,{mode:'documents',docVersions:[version(d)],ifScope:state.scope,expectedVaultId:vaultId})
 state=await service.state(peer)
 const granted=(gid,signal=grantLife.signal)=>({service,peer,agent,grant:{grantId:gid,principal:authority.principal,scope:state.scope,vaultId,snapshotId:state.vault.snapshotId,docVersions:state.effectiveDocVersions,rights:{read:true,evidence:true},signal,expiresAt:Date.now()+300000},
  validateGrant:async p=>p.grantId===gid&&p.peer===peer&&p.agent===agent&&!signal.aborted})
 const expired=await offerExternalMcpConnection(granted('unused'),{ttlMs:1000});offers.push(expired)
 const unused=await expired.exited;assert.equal(unused.accepted,false);assert.equal(unused.cleanupOk,true)
 await assert.rejects(access(expired.descriptorPath))
 const offer=await offerExternalMcpConnection(granted('official-sdk'),{ttlMs:60000});offers.push(offer)
 assert.equal((await lstat(offer.descriptorPath)).mode&0o777,0o600)
 assert.equal((await lstat(join(offer.descriptorPath,'..'))).mode&0o777,0o700)
 assert.equal((await lstat(join(offer.descriptorPath,'..','mcp.sock'))).mode&0o777,0o600)
 const sdkResult=await run(sdk,['-B',sdkProbe,offer.commandConfig.command,...offer.commandConfig.args,d.docId,d.versionId,hash(original)])
 assert.equal(sdkResult.code,0,sdkResult.stderr+' '+sdkResult.stdout)
 const proof=JSON.parse(sdkResult.stdout.trim());assert.equal(proof.sameSourceSha256,true);assert.equal(proof.protocol,'2025-06-18')
 const stopped=await offer.exited;assert.equal(stopped.accepted,true);assert.equal(stopped.cleanupOk,true)
 await assert.rejects(access(offer.descriptorPath))
 const replay=await run(process.execPath,[launcher,offer.descriptorPath]);assert.equal(replay.code,2);assert.equal(replay.stdout,'')
 // The native Host still owns the same library and can independently read its original.
 assert.equal((await service.state(peer)).vault.snapshotId,state.vault.snapshotId)
 const evidence=await service.agentCall(agent,'pair_kb_lite_evidence',{...version(d),anchorId:'l-1-2'})
 assert.equal(evidence.sourceSha256,hash(original))
 console.log(JSON.stringify({...proof,platform:process.platform,descriptorSingleUse:true,expiredUnusedCleanup:true,acceptedCleanup:true,syntheticIdentity:true,actualModelCalls:0}))
})
