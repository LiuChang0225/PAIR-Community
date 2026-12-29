import test from 'node:test'
import assert from 'node:assert/strict'
import { spawn } from 'node:child_process'
import { mkdtemp,realpath,mkdir,rm,lstat,access } from 'node:fs/promises'
import { join,dirname } from 'node:path'
import { tmpdir } from 'node:os'
import { createHash } from 'node:crypto'
import { createRequire } from 'node:module'
import { fileURLToPath,pathToFileURL } from 'node:url'
import { createRegistry } from '../../plugins/kb-lite/core/registry.mjs'
import { createLiteService } from '../../plugins/kb-lite/host/lite-service.mjs'
import { offerWindowsExternalMcpConnection } from '../../plugins/kb-lite/host/win-external-connector.mjs'
import { verifyKcLiteNativeStage } from '../../apps/pair-web/kb-lite-native.mjs'
import { verifyWindowsDocumentComponent } from '../../apps/pair-web/windows-document-runtime.mjs'
import { loadVerifiedWindowsStockSdk,checkExternalSdk } from './stock-sdk.mjs'
const python=process.env.PAIR_KC_PYTHON,upstream=process.env.PAIR_KC_UPSTREAM
const stockCore=process.env.PAIR_KC_WINDOWS_STOCK_CORE
const enabled=process.env.PAIR_KC_WINDOWS_CONNECTOR_QUALIFY==='1'
const skip=!enabled?'Native Windows synthetic W0 qualification was not requested':false
const sourceRoot=fileURLToPath(new URL('../../plugins/kb-lite',import.meta.url))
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
test('Actual Windows W0: normal official MCP SDK launches single-use owner/logon-private connector and reaches the exact native approved original; expiration/reuse/exit close transient resources', {skip,timeout:120000},async t=>{
 assert.equal(process.platform,'win32','This is a native Windows gate, not a mock')
 assert.ok(python&&upstream&&stockCore&&process.env.PAIR_KC_NATIVE_PLUGIN,'Provide qualified W0, pinned KC, verified historical stock core and exact current staged plugin for QA')
 const stage=(await verifyKcLiteNativeStage({sourceRoot,stagedRoot:process.env.PAIR_KC_NATIVE_PLUGIN})).root
 const launcher=join(stage,'runtime','win_external_stdio.py')
 const {offerWindowsExternalMcpConnection:offerNative,bindWindowsExternalOffer}=await import(pathToFileURL(join(stage,'host','win-external-connector.mjs')).href)
 const {prepareWindowsProfileStorage}=await import(pathToFileURL(join(stage,'host','windows-profile-storage.mjs')).href)
 const {nativeStorageUnavailableReason}=await import(pathToFileURL(join(stage,'host','native-qualification.mjs')).href)
 assert.equal(nativeStorageUnavailableReason(),'WINDOWS_STORAGE_UNQUALIFIED')
 const sdk=await loadVerifiedWindowsStockSdk(stockCore)
 const product=join(dirname(stockCore),'product'),host=dirname(dirname(stage))
 const cli=createRequire(join(host,'apps','cli','package.json')),stockCli=createRequire(join(stockCore,'upstream','apps','cli','package.json'))
 assert.equal(stockCli('@deepseek-ai/dsh-tool-workspace-dependencies/package.json').version,'0.4.0-rc.1')
 const {resolvePrimaryRuntime}=await import(pathToFileURL(stockCli.resolve('@deepseek-ai/dsh-tool-workspace-dependencies')).href)
 const {createSharedDocumentRuntime}=await import(pathToFileURL(cli.resolve('@pair/document-processing/runtime')).href)
 const {manifestSha256}=await verifyWindowsDocumentComponent(join(product,'native','document-processing'))
 const provider=createSharedDocumentRuntime({runtimeRoot:product,manifestSha256,resolvePrimaryRuntime})
 const verifiedRuntime=await provider.resolveVerified();assert.equal(verifiedRuntime.pythonPath,python)
 const root=await realpath(await mkdtemp(join(tmpdir(),'pair-kc-win-invitation-')))
 const life=new AbortController(),grantLife=new AbortController(),offers=[]
 let service=null
 const previousEnv=[process.env.DSH_HOME,process.env.PAIR_KB_LITE_DATA_ROOT]
 t.after(async()=>{
   try{for(const o of offers)await o.close();await service?.close()}
   finally{
     life.abort()
     for(const [i,k] of ['DSH_HOME','PAIR_KB_LITE_DATA_ROOT'].entries())previousEnv[i]===undefined?delete process.env[k]:process.env[k]=previousEnv[i]
     await rm(root,{recursive:true,force:true})
   }
 })
 const profile=join(root,'profile'),dataRoot=join(profile,'pair-kb-lite'),jobs=join(root,'jobs');await mkdir(profile);await mkdir(dataRoot);await mkdir(jobs)
 // Isolated process-local synthetic profile, exactly the existing launcher
 // shape. This does not mount the product or create a native owner Peer.
 process.env.DSH_HOME=profile;process.env.PAIR_KB_LITE_DATA_ROOT=dataRoot
 const profileStorage=await prepareWindowsProfileStorage({dataRoot,python,signal:life.signal})
 const nativeBinding=bindWindowsExternalOffer({verifiedRuntime,resolveVerified:()=>provider.resolveVerified(),privateRoot:dataRoot,
   confirmProfile:()=>profileStorage.recheck()})
 const offerExternalMcpConnection=async(config,opts)=>{
   await nativeBinding.confirm(config.grant.signal)
   return offerNative(config,{python,privateRoot:dataRoot,...opts})
 }
 const registry=await createRegistry({dataRoot,python,upstream,profileStorage}),peer={},agent={}
 const authority={principal:'owner',project:'project',session:'session',task:'task',grantGeneration:'gen',turnId:'turn',signal:life.signal}
 const bound=[]
 service=createLiteService({registry,python,upstream,tempRoot:jobs,platformCapabilities:{wikiRead:true,rawRead:true,ingest:true,review:true},p1Capabilities:{documentBinding:true},
  resolveUiScope:p=>p===peer?authority:null,resolveAgentScope:a=>a===agent?authority:null,humanApproval:({peer:p})=>p===peer,humanCapabilities:()=>({canApprove:true}),authorizeSourceRead:({actor})=>actor===peer||actor===agent,
  requestAgentBuild:async({draftId,bindAgent})=>{await bindAgent(agent);bound.push(draftId)}})
 const noInvite=await run(python,[launcher]);assert.equal(noInvite.code,2);assert.equal(noInvite.stdout,'')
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
 const expired=await offerExternalMcpConnection(granted('unused'),{ttlMs:5000});offers.push(expired)
 const unused=await expired.exited;assert.equal(unused.accepted,false);assert.equal(unused.cleanupOk,true)
 await assert.rejects(access(expired.descriptorPath),{code:'ENOENT'})
 const cancel=new AbortController()
 const unusedCancel=await offerExternalMcpConnection(granted('owner-revokes',cancel.signal),{ttlMs:60000});offers.push(unusedCancel)
 cancel.abort()
 assert.deepEqual(await unusedCancel.exited,{accepted:false,cleanupOk:true})
 await assert.rejects(access(unusedCancel.descriptorPath),{code:'ENOENT'})
 const offer=await nativeBinding.offer(granted('official-sdk'));offers.push(offer)
 assert.equal(offer.commandConfig.command,python)
 assert.deepEqual(offer.commandConfig.args,[launcher,offer.descriptorPath])
 assert.ok((await lstat(offer.descriptorPath)).isFile())
 const proof=await checkExternalSdk(sdk,offer.commandConfig,d.docId,d.versionId,hash(original));assert.equal(proof.sameSourceSha256,true);assert.equal(proof.protocol,'2025-06-18')
 const stopped=await offer.exited;assert.equal(stopped.accepted,true);assert.equal(stopped.cleanupOk,true)
 await assert.rejects(access(offer.descriptorPath),{code:'ENOENT'})
 const replay=await run(python,[launcher,offer.descriptorPath]);assert.equal(replay.code,2);assert.equal(replay.stdout,'')
 // The native Host still owns the same library and can independently read its original.
 assert.equal((await service.state(peer)).vault.snapshotId,state.vault.snapshotId)
 const evidence=await service.agentCall(agent,'pair_kb_lite_evidence',{...version(d),anchorId:'l-1-2'})
 assert.equal(evidence.sourceSha256,hash(original))
 assert.equal(nativeStorageUnavailableReason(),'WINDOWS_STORAGE_UNQUALIFIED')
 console.log(JSON.stringify({...proof,platform:process.platform,normalOwnerRevokeCleanup:true,descriptorSingleUse:true,expiredUnusedCleanup:true,acceptedCleanup:true,syntheticIdentity:true,actualModelCalls:0,stagedProductTransport:true,verifiedProfileRuntimeBinding:true,productOwnerUiQualified:false}))
})


test('source qualification cannot offer a Windows invitation on another OS',{skip:process.platform==='win32'},async()=>{
 await assert.rejects(offerWindowsExternalMcpConnection({},{}),e=>e.code==='LOCAL_CONNECTOR_PLATFORM_UNVERIFIED')
})
