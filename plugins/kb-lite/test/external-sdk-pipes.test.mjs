import test from 'node:test'
import assert from 'node:assert/strict'
import { spawn,execFileSync } from 'node:child_process'
import { mkdtemp,realpath,mkdir,rm } from 'node:fs/promises'
import { join } from 'node:path'
import { tmpdir } from 'node:os'
import { createHash } from 'node:crypto'
import { fileURLToPath } from 'node:url'
import { createRegistry } from '../core/registry.mjs'
import { createLiteService } from '../host/lite-service.mjs'
import { spawnScopedExternalMcp } from '../host/external-mcp.mjs'
const python=process.env.PAIR_KC_PYTHON,upstream=process.env.PAIR_KC_UPSTREAM
const sdk=process.env.PAIR_KC_MCP_SDK_PYTHON??python
let supported=false
if(sdk)try{execFileSync(sdk,['-B','-c','from mcp import ClientSession; from mcp.server.stdio import stdio_server'],{stdio:'ignore'});supported=true}catch{}
const skip=!python||!upstream||!supported?'Requires pinned KC Python/source and installed official MCP SDK':false
const script=fileURLToPath(new URL('./external-sdk-client.py',import.meta.url))
const version=d=>({docId:d.docId,versionId:d.versionId}),hash=b=>createHash('sha256').update(b).digest('hex')
const markdown=(d)=>['---','title: Delta socket calibration','type: concept','description: Delta socket calibration','status: stable','generated:','  by: "synthetic-editor"','  at: "2026-12-25T00:00:00Z"','sources:',
 '  - id: source','    resource: "/raw/'+d.docId+'/'+d.versionId+'.md"','x-pair-evidence:','  - docId: '+d.docId,'    versionId: '+d.versionId,'    anchorId: l-1-2','---','','# Delta socket calibration','','Reference is 4.75 mm.',''].join('\n')
test('Installed official MCP SDK ClientSession over real Host-owned stdio pipes uses the same KC/Core Wiki and exact original version', {skip,timeout:120000},async t=>{
 const root=await realpath(await mkdtemp(join(tmpdir(),'pair-kc-sdk-test-')))
 const dataRoot=join(root,'data'),jobs=join(root,'jobs');await mkdir(dataRoot);await mkdir(jobs)
 const registry=await createRegistry({dataRoot,python,upstream}),peer={},agent={},life=new AbortController(),grantLife=new AbortController()
 const authority={principal:'owner',project:'project',session:'session',task:'task',grantGeneration:'gen',turnId:'turn',signal:life.signal}
 const bound=[]
 const service=createLiteService({registry,python,upstream,tempRoot:jobs,platformCapabilities:{wikiRead:true,rawRead:true,ingest:true,review:true},p1Capabilities:{documentBinding:true},
  resolveUiScope:p=>p===peer?authority:null,resolveAgentScope:a=>a===agent?authority:null,humanApproval:({peer:p})=>p===peer,humanCapabilities:()=>({canApprove:true}),authorizeSourceRead:({actor})=>actor===peer||actor===agent,
  requestAgentBuild:async({draftId,bindAgent})=>{await bindAgent(agent);bound.push(draftId)}})
 let transport,child;t.after(async()=>{child?.kill();await transport?.close();await service.close();await rm(root,{recursive:true,force:true})})
 let state=await service.create(peer,{label:'Official external SDK synthetic vault',templateId:'general-v1'})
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
 const grant={grantId:'sdk-bound-pipe',principal:authority.principal,scope:state.scope,vaultId,snapshotId:state.vault.snapshotId,docVersions:state.effectiveDocVersions,rights:{read:true,evidence:true},signal:grantLife.signal,expiresAt:Date.now()+300000}
 transport=spawnScopedExternalMcp({service,peer,agent,grant,validateGrant:async p=>p.grantId===grant.grantId&&p.peer===peer&&p.agent===agent&&!grantLife.signal.aborted})
 child=spawn(sdk,['-B',script,'--bound-pipes',d.docId,d.versionId,hash(original)],{stdio:['pipe','pipe','pipe']})
 for(const s of [transport.stdin,transport.stdout,child.stdin,child.stdout])s.on('error',()=>{})
 transport.stdout.pipe(child.stdin);child.stdout.pipe(transport.stdin)
 let text='',proof=null
 const stopped=()=>{void transport.close()}
 child.stderr.on('data',b=>{
   text+=b.toString('utf8');if(text.length>256*1024){child.kill();stopped();return}
   const match=text.match(/PAIR_SDK_PROOF=(\{[^\r\n]*\})\r?\n/)
   if(match&&!proof){proof=JSON.parse(match[1]);stopped()}
 })
 const timer=setTimeout(()=>{child.kill('SIGKILL');stopped()},35000);timer.unref()
 const code=await new Promise((resolve,reject)=>{child.once('error',reject);child.once('close',resolve)}).finally(()=>clearTimeout(timer))
 await transport.close()
 assert.equal(code,0,text);assert.ok(proof,text)
 assert.equal(proof.sameSourceSha256,true);assert.equal(proof.protocol,'2025-06-18')
 assert.equal((await service.state(peer)).vault.snapshotId,state.vault.snapshotId)
 console.log(JSON.stringify({...proof,transport:'official ClientSession on native Host-owned private stdio pipes',standardCommandConnector:false,syntheticIdentity:true,actualModelCalls:0}))
})
