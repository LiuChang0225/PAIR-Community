// Real Cordis 4.3 / WebServer / KB HTTP implementation, synthetic owner and
// Session/Workspace membership only. No external model or live user profile.
import test from 'node:test'
import assert from 'node:assert/strict'
import {createRequire} from 'node:module'
import {pathToFileURL} from 'node:url'
import {join} from 'node:path'
import {tmpdir} from 'node:os'
import {mkdir,mkdtemp,realpath,rm,cp,readFile,writeFile} from 'node:fs/promises'
import {createRegistry} from '../core/registry.mjs'
import {createManagedLibraryWorkspace} from '../host/managed-library-workspace.mjs'
import {createProfileLibraryRegistry} from '../host/profile-library-registry.mjs'
import {createNativePersonalAuthority} from '../host/native-personal-authority.mjs'
import * as native from '../host/pair-native-plugin.mjs'
import {createLiteService} from '../host/lite-service.mjs'
const prefix=process.env.PAIR_LITE_NATIVE_PREFIX,python=process.env.PAIR_KC_PYTHON,upstream=process.env.PAIR_KC_UPSTREAM
const manager={'x-pair-kc-surface':'library-manager'}
const session=id=>({'x-pair-kc-session':id})
test('unified profile manager, atomic Chat grants, managed background and explicit legacy adoption via native HTTP',
 {skip:!prefix||!python||!upstream,timeout:90000},async t=>{
 const req=createRequire(join(prefix,'package.json')),{Context}=await import(pathToFileURL(req.resolve('@deepseek-ai/cordis'))),web=await import(pathToFileURL(req.resolve('@deepseek-ai/dsh-host-webserver')))
 const ctx=new Context(),temp=await realpath(await mkdtemp(join(process.env.PAIR_KB_UNIFIED_TEST_ROOT??tmpdir(),'pair-native-unified-')))
 t.after(async()=>{await ctx.fiber.dispose();await rm(temp,{recursive:true,force:true})})
 const oldRoot=join(temp,'legacy-copy-source'),dataRoot=join(temp,'data');await mkdir(oldRoot)
 const old=await createRegistry({dataRoot:oldRoot,python,upstream})
 const guard=()=>true,owner='fixture-owner'
 const legacyA=await old.createVault({vaultId:'kb_oldA',label:'同名旧库',principal:owner,project:'workspace-A',guard})
 await old.createVault({vaultId:'kb_oldB',label:'同名旧库',principal:owner,project:'workspace-B',guard})
 const sample=join(temp,'legacy.md');await writeFile(sample,'Legacy source link: https://example.invalid/retained\n')
 await legacyA.importFile({authorizedPath:sample,fileName:'legacy.md',guard})
 const originalRows=await old.listVaults({principal:owner,project:'workspace-A',guard})
 await old.closeKcOutputs();await cp(oldRoot,dataRoot,{recursive:true})
 const peer={id:'real-owner-fixture',ctx,principal:{kind:'owner'},interactions:'answer',signal:new AbortController().signal}
 const foreign={id:'guest-fixture',ctx,principal:{kind:'guest'},interactions:'answer',signal:new AbortController().signal}
 let currentPeer=peer
 const records=new Map(),agents=new Map(),workspaces=new Map(),cwd=new Map(),toolMaps=new Map(),messages=[]
 function workspace(id,title,ids=[],path=undefined){
  const w={id,title,sessionIds:ids,defaultEnvironmentId:'env-'+id,async setTitle(next){this.title=next}}
  workspaces.set(id,w);cwd.set(w.defaultEnvironmentId,path);return w
 }
 const a=workspace('workspace-A','Workspace A'),b=workspace('workspace-B','Workspace B')
 function add(w,id){
  const s={id,header:{id,origin:'user'}},tools=new Map()
  records.set(id,s);w.sessionIds.push(id);toolMaps.set(id,tools)
  agents.set(id,{id,session:s,model:{current:()=>({provider:'fixture-model',model:'fixture-model'})},ctx:{tools:{register(v){tools.set(v.name,v);return()=>tools.delete(v.name)}}},followup(m){messages.push(m)}})
 }
 for(const [ws,ids] of [[a,['A1','A2']],[b,['B1','B2']]])for(const id of ids)add(ws,id)
 let workspaceCreates=0
 ctx.provide('sessions',{get:id=>records.get(id)})
 ctx.provide('agents',{get:id=>agents.get(id)})
 ctx.provide('workspaceRegistry',{get:id=>workspaces.get(id),list:()=>[...workspaces.values()],archivedSessionIds:[],environments:{mainDirectory:id=>cwd.get(id)},async create(path,title){
   const found=[...workspaces.values()].find(w=>cwd.get(w.defaultEnvironmentId)===path)
   if(found)return found
   return workspace('managed-'+(++workspaceCreates),title,[],path)
 }})
 ctx.provide('tools',{})
 ctx.on('webserver/authorize',()=>({kind:'allow',peer:currentPeer}))
 await ctx.plugin(web.WebServer??web.default,{host:'127.0.0.1',port:0,compression:'none'}).await()
 const config={personalMode:true,profileOwnerId:owner,unifiedProfileLibraries:true,dataRoot,python,upstream,nativeModuleRoot:prefix,platformCapabilities:{wikiRead:true,rawRead:true,ingest:true,review:true},p1Capabilities:{context:true,documentBinding:true,projectBinding:true,taskBinding:true,listAvailableDocuments:true}}
 let fiber=ctx.plugin(native,config);await fiber.await()
 const origin=ctx.webServer.getOrigin(),base=origin+'/api/pair-kc/v1/'
 async function call(path,body,headers={}){
  const r=await fetch(base+path,body===undefined?{headers}:{method:'POST',headers:{origin,'x-pair-kc':'1','content-type':'application/json',...headers},body:JSON.stringify(body)})
  return {status:r.status,body:r.headers.get('content-type')?.includes('json')?await r.json():null}
 }
 const ok=async(path,body,headers={})=>{const r=await call(path,body,headers);assert.equal(r.status,200,path+' '+JSON.stringify(r.body));return r.body}
 const mgr=()=>ok('state',undefined,manager)
 const guardOf=s=>({ifScope:s.scope,expectedVaultId:s.selectedVaultId})
 const noTask=id=>call('scope',undefined,session(id))
 assert.equal((await noTask('A1')).status,403)
 currentPeer=foreign;assert.notEqual((await call('authority/bind',{manager:true})).status,200);currentPeer=peer
 await ok('authority/bind',{manager:true})
 let m=await mgr()
 assert.equal(m.scope.surface,'library-manager');assert.equal(m.scope.projectId,undefined);assert.equal(m.scope.sessionId,undefined);assert.equal(m.scope.taskId,undefined)
 assert.equal(m.catalog.length,0);assert.equal(workspaceCreates,0)
 m=await ok('create',{label:'统一库',...guardOf(m)},manager)
 const vaultId=m.selectedVaultId
 const upload=await fetch(base+'documents/import',{method:'POST',headers:{origin,'x-pair-kc':'1',...manager,'content-type':'application/octet-stream','x-pair-kc-filename':'synthetic.md','x-pair-kc-expected-vault':vaultId,'x-pair-kc-if-scope':encodeURIComponent(JSON.stringify(m.scope))},body:'Synthetic fact 2.30 mm\n'})
 assert.equal(upload.status,200);const doc=await upload.json();m=await mgr()
 const refs=[{docId:doc.docId,versionId:doc.versionId}]
 const metadata=await ok('context/libraryChoices',{...guardOf(m),vaultId},manager);assert.equal(metadata.catalog.length,1);assert(metadata.documents.some(d=>d.docId===doc.docId))
 assert.equal((await noTask('A1')).status,403);assert.equal(toolMaps.get('A1').size,0)
 const choose=(sessionId,vault=vaultId,docVersions=refs)=>ok('authority/task/select',{confirmed:true,...guardOf(m),sessionId,workspaceId:sessionId.startsWith('A')?a.id:b.id,vaultId:vault,mode:'documents',docVersions},manager)
 let picked=await choose('A1');assert.equal(picked.selectedVaultId,vaultId);assert.deepEqual(picked.effectiveDocVersions,refs)
 assert.equal((await ok('scope',undefined,session('A1'))).scope.projectId,'workspace-A')
 assert.equal((await mgr()).scope.managerLeaseId,m.scope.managerLeaseId)
 picked=await choose('B1');assert.equal(picked.scope.projectId,'workspace-B');assert.deepEqual(picked.effectiveDocVersions,refs)
 assert.equal((await noTask('A1')).status,403);assert.equal(toolMaps.get('A1').size,0)
 assert.equal((await choose('A2',null,[])).scope,null)
 assert.equal((await noTask('A2')).status,403);assert.equal((await noTask('B1')).status,200)
 assert.equal(toolMaps.get('A2').size,0)
 assert.notEqual((await call('authority/task/select',{confirmed:true,...guardOf(m),sessionId:'B1',workspaceId:a.id,vaultId,mode:'documents',docVersions:refs},manager)).status,200)
 assert.equal((await noTask('B1')).status,200)
 // No raw document payload has been sent to a model.
 assert.equal(messages.length,0)
 const saved=await ok('authority/project/association',{...guardOf(m),workspaceId:b.id,action:'set',vaultId,confirmed:true},manager)
 assert.equal(saved.vaultId,vaultId)
 assert.equal((await ok('authority/project/association',{...guardOf(m),workspaceId:b.id,action:'get'},manager)).vaultId,vaultId)
 // A project association is recommendation only: a bare new bind has no
 // selected library and installs no knowledge tools, despite the saved default.
 await ok('authority/bind',{sessionId:'B2'})
 const bare=await ok('state',undefined,session('B2'))
 assert.equal(bare.projectDefaultId,vaultId);assert.equal(bare.selectedVaultId,null);assert.equal(toolMaps.get('B2').size,0)
 assert.equal((await noTask('B1')).status,403)

 // Managed cwd is a new, separate directory; repeat must use the same real Workspace.
 assert.equal(workspaceCreates,0)
 const managed=await ok('authority/managed-workspace',{...guardOf(m),confirmed:true},manager)
 assert.equal(workspaceCreates,1);assert.equal(managed.label,'知识库 · 统一库')
 const again=await ok('authority/managed-workspace',{...guardOf(m),confirmed:true},manager);assert.equal(again.workspaceId,managed.workspaceId);assert.equal(workspaceCreates,1)
 const ws=workspaces.get(managed.workspaceId);assert.equal(cwd.get(ws.defaultEnvironmentId),join(dataRoot,'managed-workspaces-v1',vaultId,'work'))
 add(ws,'managed-session')
 const panel=await ok('authority/panel/bind',{...guardOf(m),confirmed:true,sessionId:'managed-session',expectedSnapshotId:m.vault.snapshotId,taskKind:'compile',docVersions:refs},manager)
 assert.equal(panel.target.vaultId,vaultId);assert.equal(panel.target.sessionId,'managed-session')
 assert.equal((await noTask('managed-session')).status,200);assert(toolMaps.get('managed-session').size>0)
 const taskScoped=await ok('state',undefined,session('managed-session'))
 const oldManagerSequence=(await ok('scope',undefined,manager)).sequence
 const prepared=await ok('draft/prepare',{...guardOf(taskScoped),docVersions:refs},session('managed-session'))
 assert(prepared.draftId,'managed compile provenance must be persisted before task handoff')
 const pendingSequence=(await ok('scope',undefined,manager)).sequence
 assert(pendingSequence>oldManagerSequence)
 const waiting=(await mgr()).vault.activeDrafts.find(d=>d.draftId===prepared.draftId)
 assert(waiting?.managedTaskReview&&waiting.candidateReady===false)
 assert.notEqual((await call('draft/manager-review',{...guardOf(m),draftId:prepared.draftId,confirmed:true},manager)).status,200)
 const until=Date.now()+3000;while(messages.length<1&&Date.now()<until)await new Promise(ok=>setTimeout(ok,10))
 assert.equal(messages.length,1,'one synthetic native followup request, not a network model call')
 const anchorId=taskScoped.vault.documents.find(d=>d.docId===doc.docId).versions.find(v=>v.versionId===doc.versionId).anchors[0].anchorId
 const md=['---','title: Synthetic calibration','type: concept','description: Synthetic source test','status: stable','generated:','  by: synthetic','  at: "2026-12-28T00:00:00Z"','sources:',
  '  - id: evidence-one','    resource: "/raw/'+doc.docId+'/'+doc.versionId+'.md"','x-pair-evidence:',
  '  - docId: '+JSON.stringify(doc.docId),'    versionId: '+JSON.stringify(doc.versionId),'    anchorId: '+JSON.stringify(anchorId),'---','','# Synthetic calibration','Synthetic fact 2.30 mm',''].join('\n')
 const submit=toolMaps.get('managed-session').get('pair_kb_lite_submit_draft')
 assert.equal(typeof submit.execute,'function')
 const candidate=await submit.execute({draftId:prepared.draftId,pages:[{path:'wiki/concepts/calibration.md',markdown:md}]},{agent:agents.get('managed-session'),signal:new AbortController().signal,callId:'synthetic-compile'})
 assert(candidate)
 let managerPending=await mgr()
 assert(managerPending.vault.activeDrafts.some(d=>d.draftId===prepared.draftId&&d.managedTaskReview===true&&d.candidateReady===true&&d.sourceSessionId==='managed-session'))
 assert((await ok('scope',undefined,manager)).sequence>pendingSequence)
 assert.notEqual((await call('draft/preview',{...guardOf(managerPending),draftId:prepared.draftId},manager)).status,200)

 // Ordinary Session switch and browsing manager do not retire the expressly managed task.
 await choose('B2');assert.equal((await noTask('managed-session')).status,200)
 assert.deepEqual((await ok('scope',undefined,session('managed-session'))).effectiveDocVersions,refs)
 await ok('authority/unbind',{},session('managed-session'));assert.equal((await noTask('managed-session')).status,403);assert.equal(toolMaps.get('managed-session').size,0)
 // Legacy owner must choose an actual old Workspace and explicit exact receipt.
 assert.equal((await call('authority/legacy',{...guardOf(m),workspaceId:'no-such-workspace',action:'list'},manager)).status,422)
 let legacy=await ok('authority/legacy',{...guardOf(m),workspaceId:a.id,action:'list'},manager);assert.deepEqual(legacy.catalog.map(x=>x.id),['kb_oldA'])
 assert.notEqual((await call('authority/legacy',{...guardOf(m),workspaceId:a.id,action:'preview',vaultId:'kb_oldB'},manager)).status,200)
 const review=await ok('authority/legacy',{...guardOf(m),workspaceId:a.id,action:'preview',vaultId:'kb_oldA'},manager)
 assert.equal(review.source.commitSha256,originalRows[0].commitSha256)
 assert.notEqual((await call('authority/legacy',{...guardOf(m),workspaceId:a.id,action:'adopt',vaultId:'kb_oldA',confirmed:true,reviewDigest:'a'.repeat(64)},manager)).status,200)
 const adopted=await ok('authority/legacy',{...guardOf(m),workspaceId:a.id,action:'adopt',vaultId:'kb_oldA',confirmed:true,reviewDigest:review.reviewDigest},manager)
 assert.equal(adopted.vaultId,'kb_oldA');assert.equal(adopted.adopted,true)
 assert.notEqual((await call('authority/legacy',{...guardOf(m),workspaceId:a.id,action:'adopt',vaultId:'kb_oldA',confirmed:true,reviewDigest:review.reviewDigest},manager)).status,200)
 m=await mgr();assert(m.catalog.some(x=>x.id==='kb_oldA'));assert(!m.catalog.some(x=>x.id==='kb_oldB'))
 await fiber.dispose()
 // Reopen the exact same copied Profile. Neither original registry nor any
 // legacy bytes were copied over or rewritten by the adoption receipt.
 fiber=ctx.plugin(native,config);await fiber.await()
 await ok('authority/bind',{manager:true});m=await mgr()
 assert.deepEqual(new Set(m.catalog.map(x=>x.id)),new Set([vaultId,'kb_oldA']))
 assert.equal(await readFile(join(dataRoot,'vaults','kb_oldA','CURRENT'),'utf8'),await readFile(join(oldRoot,'vaults','kb_oldA','CURRENT'),'utf8'))
 m=await ok('select',{...guardOf(m),vaultId},manager)
 assert(m.vault.activeDrafts.some(d=>d.draftId===prepared.draftId&&d.managedTaskReview===true))
 assert.notEqual((await call('draft/preview',{...guardOf(m),draftId:prepared.draftId},manager)).status,200)
 const ready=await ok('draft/manager-review',{...guardOf(m),draftId:prepared.draftId,confirmed:true},manager)
 assert.equal(ready.sourceSessionId,'managed-session');assert(ready.reviewReady)
 const reviewDraft=await ok('draft/preview',{...guardOf(m),draftId:prepared.draftId},manager)
 assert(reviewDraft.canApprove,JSON.stringify(reviewDraft.findings))
 assert.notEqual((await call('draft/approve',{...guardOf(m),draftId:prepared.draftId,reviewDigest:'a'.repeat(64)},manager)).status,200)
 const published=await ok('draft/approve',{...guardOf(m),draftId:prepared.draftId,reviewDigest:reviewDraft.reviewDigest},manager)
 assert.equal(published.committed,true)
 assert.equal(messages.length,1)

 await fiber.dispose()
})


test('managed workspace marker rejects unrelated or ambiguous native path registration; mapped title can update without moving work',async t=>{
 const dataRoot=await realpath(await mkdtemp(join(process.env.PAIR_KB_UNIFIED_TEST_ROOT??tmpdir(),'pair-managed-guard-')))
 t.after(()=>rm(dataRoot,{recursive:true,force:true}))
 const rows=new Map(),paths=new Map();let creates=0
 function put(id,title,path){const w={id,title,defaultEnvironmentId:id,async setTitle(s){this.title=s}};rows.set(id,w);paths.set(id,path);return w}
 const ctx={workspaceRegistry:{list:()=>[...rows.values()],get:id=>rows.get(id),environments:{mainDirectory:id=>paths.get(id)},async create(path,title){const prior=[...rows.values()].find(w=>paths.get(w.id)===path);if(prior)return prior;return put('wk-'+(++creates),title,path)}}}
 const managed=createManagedLibraryWorkspace(ctx,{dataRoot}),o={principal:'fixture-owner',vaultId:'vault-one',label:'旧名',guard:()=>true}
 const first=await managed.ensure(o),cwd=paths.get(first.workspaceId)
 await writeFile(join(cwd,'artifact.txt'),'preserved')
 const renamed=await managed.ensure({...o,label:'新名'});assert.equal(renamed.workspaceId,first.workspaceId);assert.equal(renamed.label,'知识库 · 新名');assert.equal(await readFile(join(cwd,'artifact.txt'),'utf8'),'preserved')
 const foreign=put('other',"Other user's workspace",cwd)
 await assert.rejects(managed.ensure({...o,label:'禁止覆盖'}),e=>e.code==='MANAGED_WORKSPACE_NOT_OWNED')
 assert.equal(foreign.title,"Other user's workspace");assert.equal(rows.get(first.workspaceId).title,'知识库 · 新名')
 const next={...o,vaultId:'vault-two'}
 const unrelated=put('unrelated','Original title',join(dataRoot,'managed-workspaces-v1','vault-two','work'))
 await assert.rejects(managed.ensure(next),e=>e.code==='MANAGED_WORKSPACE_NOT_OWNED')
 assert.equal(unrelated.title,'Original title');assert.equal(creates,1)
})

test('a legacy adoption whose exact workspace authority disappears before commit never publishes an owner receipt',
 {skip:!python||!upstream},async t=>{
 const dataRoot=await realpath(await mkdtemp(join(process.env.PAIR_KB_UNIFIED_TEST_ROOT??tmpdir(),'pair-adopt-guard-')))
 t.after(()=>rm(dataRoot,{recursive:true,force:true}))
 const base=await createRegistry({dataRoot,python,upstream}),principal='fixture-owner',project='old-workspace'
 const old=await base.createVault({vaultId:'kb_old',label:'Legacy',principal,project,guard:()=>true})
 const registry=await createProfileLibraryRegistry({base,dataRoot})
 const o={principal,project,vaultId:'kb_old',guard:()=>true}
 const before=await old.getState({guard:()=>true}),draft=await registry.previewLegacy(o)
 await assert.rejects(registry.adoptLegacy({...o,confirmed:true,reviewDigest:draft.reviewDigest,commitBoundary:()=>{throw Error('workspace relation changed before rename')}}))
 assert.equal((await registry.listOwnedVaults({principal,guard:()=>true})).length,0)
 assert.equal((await old.getState({guard:()=>true})).commitSha256,before.commitSha256)
 await base.closeKcOutputs()
})


test('authorized metadata picker page #257 and title search without materializing raw knowledge or task grants',async t=>{
 const controller=new AbortController(),managerScope={principal:'fixture-owner',surface:'library-manager',managerLeaseId:'manager-live',grantGeneration:'manager-generation',signal:controller.signal},peer={}
 let commit='a'.repeat(64),sourceReads=0
 const vaultId='kb_many_docs',snapshotId='snap_1'
 const documents=Array.from({length:257},(_,i)=>{
   const n=String(i+1).padStart(3,'0')
   return {docId:'doc_'+n,title:'Synthetic '+n,activeVersionId:'version_'+n,versions:[{versionId:'version_'+n,displayName:'specification '+n+'.md'}]}
 })
 documents.push({docId:'doc_archived',title:'Archived',archived:true,versions:[{versionId:'version_archived'}]})
 const selected={openedSnapshotId:snapshotId,async getState(){return {vaultId,snapshotId,commitSha256:commit,documents}}}
 const catalog=[{vaultId,label:'Synthetic metadata'}]
 const registry={listVaults:async()=>catalog,listOwnedVaults:async()=>catalog,getVault:async()=>selected,getOwnedVault:async o=>{assert.equal(o.principal,managerScope.principal);if(o.vaultId!==vaultId)throw Error('VAULT_NOT_AUTHORIZED');return selected}}
 const service=createLiteService({registry,python:'/fixture/python',upstream:'/fixture/upstream',tempRoot:'/fixture/temp',resolveUiScope:p=>p===peer?managerScope:null,resolveAgentScope:()=>null,humanApproval:()=>false,
   authorizeSourceRead(){sourceReads++;throw Error('metadata must not read source')},unifiedProfileLibraries:true,platformCapabilities:{wikiRead:true,rawRead:true,review:true}})
 t.after(()=>service.close())
 const scoped=await service.scope(peer),args={ifScope:scoped.scope,expectedVaultId:null,vaultId}
 const first=await service.libraryChoices(peer,args)
 assert.equal(first.documents.length,256);assert(first.truncated);assert(first.nextCursor);assert.equal(first.snapshotId,snapshotId);assert(!first.documents.some(x=>x.docId==='doc_257'))
 const second=await service.libraryChoices(peer,{...args,cursor:first.nextCursor})
 assert.deepEqual(second.documents.map(x=>x.docId),['doc_257']);assert.equal(second.documents[0].versions[0].versionId,'version_257');assert.equal(second.nextCursor,null);assert.equal(second.truncated,false)
 const search=await service.libraryChoices(peer,{...args,query:'specification 257'})
 assert.deepEqual(search.documents.map(x=>x.docId),['doc_257'])
 const title=await service.libraryChoices(peer,{...args,query:'Synthetic 257'})
 assert.deepEqual(title.documents.map(x=>x.docId),['doc_257'])
 assert.equal((await service.scope(peer)).selectedVaultId,null);assert.equal(sourceReads,0)
 await assert.rejects(service.libraryChoices(peer,{...args,cursor:first.nextCursor,query:'257'}),e=>e.code==='INVALID_REQUEST')
 commit='b'.repeat(64) // raw document registration can change manifest before Wiki snapshot changes
 await assert.rejects(service.libraryChoices(peer,{...args,cursor:first.nextCursor}),e=>e.code==='PUBLISHED_VIEW_CHANGED')
 await assert.rejects(service.libraryChoices(peer,{...args,cursor:'invalid'}),e=>e.code==='INVALID_REQUEST')
 controller.abort();await assert.rejects(service.libraryChoices(peer,args));assert.equal(sourceReads,0)
})


test('managed draft admission receipt failure or revocation precedes private candidate publication',
 {skip:!python||!upstream},async t=>{
 const dataRoot=await realpath(await mkdtemp(join(process.env.PAIR_KB_UNIFIED_TEST_ROOT??tmpdir(),'pair-managed-admission-')))
 t.after(()=>rm(dataRoot,{recursive:true,force:true}))
 const base=await createRegistry({dataRoot,python,upstream}),principal='fixture-owner',project='old-workspace'
 const old=await base.createVault({label:'Synthetic',principal,project,guard:()=>true})
 const file=join(dataRoot,'fixture.md');await writeFile(file,'One synthetic line\n')
 const doc=await old.importFile({authorizedPath:file,fileName:'fixture.md',guard:()=>true}),refs=[{docId:doc.docId,versionId:doc.versionId}]
 const args={docVersions:refs,ownerTask:'real-task-fixture',requestedBy:principal,guard:()=>true}
 await assert.rejects(old.prepareDraft({...args,beforeDraftCommit:()=>{throw Error('receipt storage unavailable')}}),e=>e.code==='MANAGED_DRAFT_RECEIPT_UNAVAILABLE')
 assert.equal((await old.getState({guard:()=>true})).pendingDrafts.length,0)
 let receipt,live=true
 await assert.rejects(old.prepareDraft({...args,guard:()=>live,beforeDraftCommit:summary=>{receipt=summary;live=false}}),e=>e.code==='SCOPE_REVOKED')
 assert(receipt?.draftId);assert.equal((await old.getState({guard:()=>true})).pendingDrafts.length,0,'prepared provenance alone is never a visible candidate')
 const actual=await old.prepareDraft({...args,beforeDraftCommit:summary=>{receipt=summary}})
 assert.equal(actual.draftId,receipt.draftId);assert.equal((await old.getState({guard:()=>true})).pendingDrafts.length,1)
 await base.closeKcOutputs()
})
