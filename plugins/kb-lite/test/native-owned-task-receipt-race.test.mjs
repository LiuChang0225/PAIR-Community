// Real native Cordis + WebServer, profile Registry and LiteService. Only the
// timing of delivery of an already resolved service receipt is controlled.
// Synthetic owner, sessions, workspace, and immutable Markdown originals.
import test from 'node:test'
import assert from 'node:assert/strict'
import {createRequire} from 'node:module'
import {pathToFileURL} from 'node:url'
import {join} from 'node:path'
import {tmpdir} from 'node:os'
import {mkdtemp,realpath,rm,writeFile} from 'node:fs/promises'
import {createRegistry,PROFILE_LIBRARY_SCOPE} from '../core/registry.mjs'
import {createProfileLibraryRegistry} from '../host/profile-library-registry.mjs'
import {createLiteService} from '../host/lite-service.mjs'
import {createNativePersonalAuthority,createNativeAuthorityRoute} from '../host/native-personal-authority.mjs'
const prefix=process.env.PAIR_LITE_NATIVE_PREFIX,python=process.env.PAIR_KC_PYTHON,upstream=process.env.PAIR_KC_UPSTREAM
const deferred=()=>{let release;const promise=new Promise(r=>{release=r});return {promise,release}}
test('last native authority task receipt cannot outlive a newer selection or changed Session membership',
 {skip:!prefix||!python||!upstream,timeout:30000},async t=>{
 const req=createRequire(join(prefix,'package.json')),{Context}=await import(pathToFileURL(req.resolve('@deepseek-ai/cordis'))),web=await import(pathToFileURL(req.resolve('@deepseek-ai/dsh-host-webserver')))
 const ctx=new Context(),dataRoot=await realpath(await mkdtemp(join(process.env.PAIR_KB_UNIFIED_TEST_ROOT??tmpdir(),'pair-owned-task-receipt-')))
 const principal='fixture-owner',guard=()=>true,base=await createRegistry({dataRoot,python,upstream})
 const registry=await createProfileLibraryRegistry({base,dataRoot})
 const vault=await base.createVault({label:'Actual fixtures',principal,project:PROFILE_LIBRARY_SCOPE,profileOwned:true,guard})
 const vaultId=(await vault.getState({guard})).vaultId,file=join(dataRoot,'synthetic.md'),refs=[]
 for(const label of ['First','Second']){await writeFile(file,label+' immutable fixture\n');const d=await vault.importFile({authorizedPath:file,fileName:label+'.md',guard});refs.push({docId:d.docId,versionId:d.versionId})}
 const peer={id:'fixture-peer',ctx,principal:{kind:'owner'},interactions:'answer',signal:new AbortController().signal}
 const sessions=new Map(['A','B'].map(id=>[id,{id,header:{id,origin:'user'}}])),a={id:'workspace-A',title:'A',sessionIds:['A']},b={id:'workspace-B',title:'B',sessionIds:['B']},workspaces=new Map([[a.id,a],[b.id,b]])
 ctx.provide('sessions',{get:id=>sessions.get(id)});ctx.provide('agents',{get:()=>undefined});ctx.provide('workspaceRegistry',{get:id=>workspaces.get(id),list:()=>[...workspaces.values()],archivedSessionIds:[]})
 ctx.on('webserver/authorize',()=>({kind:'allow',peer}))
 await ctx.plugin(web.WebServer??web.default,{host:'127.0.0.1',port:0,compression:'none'}).await()
 const authority=createNativePersonalAuthority(ctx,{profileOwnerId:principal,personalMode:true,unifiedProfileLibraries:true})
 const service=createLiteService({registry,python,upstream,resolveUiScope:authority.resolveUiScope,resolveAgentScope:authority.resolveAgentScope,humanApproval:()=>false,authorizeSourceRead:authority.authorizeSourceRead,unifiedProfileLibraries:true,p1Capabilities:{context:true,taskBinding:true,documentBinding:true},platformCapabilities:{wikiRead:true,rawRead:true}})
 let pending=null,mutate=null
 const delayed={...service,async scope(...args){const receipt=await service.scope(...args);if(pending&&receipt.scope.sessionId===pending.id){const p=pending;pending=null;p.entered.release(receipt);await p.resume.promise};if(mutate){const m=mutate;mutate=null;return m(receipt)}return receipt}}
 const origin=ctx.webServer.getOrigin(),dispose=ctx.webServer.register(createNativeAuthorityRoute(authority,()=>origin,{externalService:delayed}))
 t.after(async()=>{dispose();authority.close();await service.close();await base.closeKcOutputs();await ctx.fiber.dispose();await rm(dataRoot,{recursive:true,force:true})})
 async function post(path,body,manager=false){const r=await fetch(origin+'/api/pair-kc/v1/authority/'+path,{method:'POST',headers:{origin,'x-pair-kc':'1','content-type':'application/json',...(manager?{'x-pair-kc-surface':'library-manager'}:{})},body:JSON.stringify(body)});return {status:r.status,body:await r.json()}}
 assert.equal((await post('bind',{manager:true})).status,200)
 const m=await service.scope(authority.managerActor(peer))
 const choose=(id,workspaceId,docVersions)=>post('task/select',{confirmed:true,ifScope:m.scope,expectedVaultId:null,sessionId:id,workspaceId,vaultId,mode:'documents',docVersions},true)
 const hold=id=>{const p={id,entered:deferred(),resume:deferred()};pending=p;return p}
 // A genuine A receipt is already computed; B supersedes it before A's HTTP
 // response. Rejection of A must not revoke the newer B grant.
 let gate=hold('A'),first=choose('A',a.id,[refs[0]]);const stale=await gate.entered.promise
 assert.deepEqual(stale.effectiveDocVersions,[refs[0]])
 let second=await choose('B',b.id,[refs[1]])
 assert.equal(second.status,200);assert.deepEqual(second.body.effectiveDocVersions,[refs[1]])
 gate.resume.release();const old=await first
 assert.equal(old.status,422);assert.equal(old.body.error,'SCOPE_REVOKED')
 assert.equal(authority.resolveUiScope(peer).session,'B');assert.deepEqual((await service.scope(peer)).effectiveDocVersions,[refs[1]])
 // Same native Session moves to another Workspace during the last await.
 // The old receipt is invalid even without a competing HTTP request.
 gate=hold('A');first=choose('A',a.id,[refs[0]]);await gate.entered.promise
 a.sessionIds=[];b.sessionIds.push('A');gate.resume.release()
 assert.equal((await first).body.error,'SCOPE_REVOKED');assert.equal(authority.resolveUiScope(peer),null)
 // Return the right native lease but incorrect exact evidence selection from
 // the final service reader. Do not emit a misleading user-facing success.
 for(const invalid of [receipt=>({...receipt,effectiveDocVersions:[refs[1]]}),
   receipt=>({...receipt,selectedVaultId:'different-vault'}),receipt=>({...receipt,selectionMode:'library'}),
   receipt=>({...receipt,scope:{...receipt.scope,grantGeneration:'another-generation'}}),
   receipt=>({...receipt,scope:{...receipt.scope,projectId:a.id}})]){
  mutate=invalid;assert.equal((await choose('A',b.id,[refs[0]])).body.error,'SCOPE_REVOKED')
  assert.equal(authority.resolveUiScope(peer),null)
 }
 // Actual fresh successful selection after the move remains available. A
 // newer explicit selection of the SAME native session must win as well.
 gate=hold('A');first=choose('A',b.id,[refs[0]]);await gate.entered.promise
 second=await choose('A',b.id,[refs[1]])
 assert.equal(second.status,200);assert.equal(second.body.boundWorkspaceId,b.id);assert.deepEqual(second.body.effectiveDocVersions,[refs[1]])
 gate.resume.release();assert.equal((await first).body.error,'SCOPE_REVOKED')
 assert.equal(authority.resolveUiScope(peer).grantGeneration,second.body.scope.grantGeneration)
 assert.deepEqual((await service.scope(peer)).effectiveDocVersions,[refs[1]])
})
