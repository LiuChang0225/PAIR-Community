import test from 'node:test'
import assert from 'node:assert/strict'
import {createRequire} from 'node:module'
import {pathToFileURL} from 'node:url'
import {join} from 'node:path'
import {tmpdir} from 'node:os'
import {mkdir,mkdtemp,realpath,rm} from 'node:fs/promises'
import * as native from '../host/pair-native-plugin.mjs'
const prefix=process.env.PAIR_LITE_NATIVE_PREFIX,python=process.env.PAIR_KC_PYTHON,upstream=process.env.PAIR_KC_UPSTREAM
test('actual native RC4 wrapper and owner route: explicit Session/Workspace identity, actual native UserMessage and manager lease; synthetic registry/model', {skip:!prefix||!python||!upstream,timeout:45000},async t=>{
 const req=createRequire(join(prefix,'package.json')),{Context}=await import(pathToFileURL(req.resolve('@deepseek-ai/cordis'))),web=await import(pathToFileURL(req.resolve('@deepseek-ai/dsh-host-webserver')))
 const ctx=new Context(),temp=await realpath(await mkdtemp(join(tmpdir(),'pair-native-authority-')))
 t.after(()=>rm(temp,{recursive:true,force:true}));t.after(()=>ctx.fiber.dispose())
 const dataRoot=join(temp,'data');await mkdir(dataRoot)
 const connectionLife=new AbortController(),peer={id:'owner-peer',ctx,principal:{kind:'owner'},interactions:'answer',signal:connectionLife.signal}
 const session={id:'actual-synthetic-session',header:{id:'actual-synthetic-session'}},workspace={id:'actual-synthetic-workspace',title:'Synthetic workspace',sessionIds:[session.id]}
 const mountedTools=new Map(),messages=[]
 const agent={id:session.id,session,model:{current:()=>({provider:'fixture-model',model:'fixture-model'})},ctx:{tools:{register(tool){mountedTools.set(tool.name,tool);return ()=>mountedTools.delete(tool.name)}}},followup(message){messages.push(message)}}
 const sessionRecords=new Map([[session.id,session]]),agentRecords=new Map([[session.id,agent]]),workspaceRecords=new Map([[workspace.id,workspace]])
 ctx.provide('sessions',{get:id=>sessionRecords.get(id)})
 ctx.provide('agents',{get:id=>agentRecords.get(id)})
 ctx.provide('workspaceRegistry',{get:id=>workspaceRecords.get(id),list:()=>[...workspaceRecords.values()],archivedSessionIds:[]})
 ctx.provide('tools',{})
 ctx.on('webserver/authorize',()=>({kind:'allow',peer}))
 await ctx.plugin(web.WebServer??web.default,{host:'127.0.0.1',port:0,compression:'none'}).await()
 const f=ctx.plugin(native,{personalMode:true,dataRoot,python,upstream,nativeModuleRoot:prefix,platformCapabilities:{wikiRead:true,rawRead:true,ingest:true,review:true},p1Capabilities:{context:true,documentBinding:true,projectBinding:true,taskBinding:true}})
 await f.await()
 const origin=ctx.webServer.getOrigin(),api='/api/pair-kc/v1/'
 async function get(path){const r=await fetch(origin+api+path);const text=await r.text();console.log('native wrapper fixture',path,r.status,text.length);return {status:r.status,body:text?JSON.parse(text):null}}
 async function post(path,body){const r=await fetch(origin+api+path,{method:'POST',headers:{origin,'x-pair-kc':'1','content-type':'application/json'},body:JSON.stringify(body)});const text=await r.text();console.log('native wrapper fixture',path,r.status,text.length);return {status:r.status,body:text?JSON.parse(text):null}}
 assert.equal((await get('scope')).status,403)
 const status=(await get('authority/status')).body;assert.equal(status.supported,true);assert.deepEqual(status.workspaces,[{id:workspace.id,label:workspace.title}])
 const binding=await post('authority/bind',{sessionId:session.id});assert.equal(binding.status,200,JSON.stringify(binding.body));assert.equal(binding.body.boundSessionId,session.id)
 let state=(await get('state')).body;assert.equal(state.scope.sessionId,session.id);assert.equal(state.scope.projectId,workspace.id);assert.equal(state.capabilities.canCompile,true);assert.ok(mountedTools.has('kc_query_vault'));assert.ok(mountedTools.has('pair_kb_lite_submit_draft'))
 let result=await post('create',{label:'Synthetic vault',ifScope:state.scope,expectedVaultId:null})
 assert.equal(result.status,200,JSON.stringify(result.body));state=result.body;const vaultId=state.selectedVaultId
 const response=await fetch(origin+api+'documents/import',{method:'POST',headers:{origin,'x-pair-kc':'1','content-type':'application/octet-stream','x-pair-kc-filename':'Synthetic.md','x-pair-kc-expected-vault':vaultId,'x-pair-kc-if-scope':encodeURIComponent(JSON.stringify(state.scope))},body:'Synthetic drawing\nFixture dimension.\n'})
 assert.equal(response.status,200);const document=await response.json()
 result=await post('draft/prepare',{docVersions:[{docId:document.docId,versionId:document.versionId}],ifScope:state.scope,expectedVaultId:vaultId});assert.equal(result.status,200,JSON.stringify(result.body))
 const end=Date.now()+3000;while(!messages.length&&Date.now()<end)await new Promise(r=>setTimeout(r,15))
 assert.equal(messages.length,1)
 assert.equal(messages[0].role,'user');assert.ok(messages[0].id);assert.equal(messages[0].source.kind,'user');assert.match(messages[0].content[0].text,/draft/)
 assert.ok(!mountedTools.has('pair_kb_lite_approve'))
 // Moving to the user-selected library manager revokes the old session/Agent scope.
 assert.equal((await post('authority/bind',{workspaceId:workspace.id})).status,200)
 let manager=(await get('state')).body
 assert.equal(manager.scope.surface,'library-manager');assert.ok(manager.scope.managerLeaseId);assert.equal(manager.scope.projectId,workspace.id)
 assert.equal(manager.capabilities.canCompile,false);assert.equal(mountedTools.size,0)
 const picked=await post('select',{vaultId,ifScope:manager.scope,expectedVaultId:null});assert.equal(picked.status,200)
 manager=picked.body
 const rejected=await post('graph',{ifScope:{...manager.scope,managerLeaseId:'stale-manager-lease'},expectedVaultId:vaultId});assert.equal(rejected.status,403)
 assert.equal((await post('graph',{ifScope:manager.scope,expectedVaultId:vaultId})).status,200)
 // Neither the workspace manager nor adjacent ordinary Session A silently gains a new grant.
 const b={id:'fixture-B',header:{origin:'user'}},cross={id:'fixture-cross',header:{origin:'user'}}
 const other={id:'other-project',title:'Other fixture',sessionIds:[cross.id]}
 sessionRecords.set(b.id,b);sessionRecords.set(cross.id,cross);workspace.sessionIds.push(b.id);workspaceRecords.set(other.id,other)
 const toolsB=new Map()
 agentRecords.set(b.id,{...agent,id:b.id,session:b,ctx:{tools:{register(tool){toolsB.set(tool.name,tool);return()=>toolsB.delete(tool.name)}}}})
 const refs=[{docId:document.docId,versionId:document.versionId}],payload={confirmed:true,sessionId:b.id,taskKind:'query',ifScope:manager.scope,expectedVaultId:vaultId,expectedSnapshotId:manager.vault.snapshotId,docVersions:refs}
 for(const bad of [{confirmed:false},{sessionId:cross.id},{docVersions:[{...refs[0],versionId:'not-a-version'}]},{expectedSnapshotId:'stale'},{ifScope:{...manager.scope,selectionEpoch:manager.scope.selectionEpoch+1}}]){
   assert.notEqual((await post('authority/panel/bind',{...payload,...bad})).status,200)
   assert.equal((await get('state')).body.scope.managerLeaseId,manager.scope.managerLeaseId);assert.equal(toolsB.size,0)
 }
 const promoted=await post('authority/panel/bind',payload);assert.equal(promoted.status,200,JSON.stringify(promoted.body))
 const resultB=(await get('state')).body
 assert.equal(resultB.scope.sessionId,b.id);assert.equal(resultB.scope.projectId,workspace.id);assert.equal(resultB.selectionMode,'documents');assert.deepEqual(resultB.effectiveDocVersions,refs)
 assert.deepEqual(promoted.body.target,{vaultId,projectId:workspace.id,snapshotId:manager.vault.snapshotId,mode:'documents',docVersions:refs,taskKind:'query',sessionId:b.id,grantGeneration:resultB.scope.grantGeneration,selectionEpoch:resultB.scope.selectionEpoch})
 assert(toolsB.has('kc_query_vault'));assert.equal(mountedTools.size,0);assert.equal(messages.length,1)
 assert.equal((await post('authority/panel/bind',payload)).body.error,'SCOPE_REVOKED')
 const reopen=await post('authority/panel/bind',{...payload,taskKind:'check',ifScope:resultB.scope,docVersions:[]})
 assert.equal(reopen.status,200);assert.deepEqual(reopen.body.target.docVersions,refs);assert.equal(reopen.body.target.selectionEpoch,resultB.scope.selectionEpoch);assert.equal(reopen.body.target.grantGeneration,resultB.scope.grantGeneration)
 assert.equal(messages.length,1,'opening, reopening and changing the task kind must send nothing')
 await f.dispose();assert.equal((await get('authority/status')).status,404)
})

test('ordinary actual Mac kcParity host composes the existing private WikiSkill activation root; no session or Agent is implicitly bound', {skip:!prefix||!python||!upstream||process.platform!=='darwin',timeout:45000},async t=>{
 const req=createRequire(join(prefix,'package.json')),{Context}=await import(pathToFileURL(req.resolve('@deepseek-ai/cordis'))),web=await import(pathToFileURL(req.resolve('@deepseek-ai/dsh-host-webserver')))
 const ctx=new Context(),temp=await realpath(await mkdtemp(join(tmpdir(),'pair-native-wiki-activation-host-')))
 t.after(()=>rm(temp,{recursive:true,force:true}));t.after(()=>ctx.fiber.dispose())
 const dataRoot=join(temp,'data');await mkdir(dataRoot)
 const peer={id:'owner-peer',ctx,principal:{kind:'owner'},interactions:'answer',signal:new AbortController().signal}
 ctx.provide('sessions',{get:()=>undefined})
 ctx.provide('agents',{get:()=>undefined})
 ctx.provide('workspaceRegistry',{get:()=>undefined,list:()=>[],archivedSessionIds:[]})
 ctx.provide('tools',{})
 ctx.on('webserver/authorize',()=>({kind:'allow',peer}))
 await ctx.plugin(web.WebServer??web.default,{host:'127.0.0.1',port:0,compression:'none'}).await()
 const f=ctx.plugin(native,{personalMode:true,dataRoot,python,upstream,nativeModuleRoot:prefix,platformCapabilities:{wikiRead:true,rawRead:true,ingest:true,review:true},p1Capabilities:{kcParity:true,context:true}})
 await f.await()
 // The actual packaged native provider/Cordis bootstrap mounted the
 // original Mac activation service at exactly its existing owned directory.
 const transactionRoot=join(dataRoot,'kc-wikiskill-activation')
 assert.equal(await realpath(transactionRoot),transactionRoot)
 const {readdir}=await import('node:fs/promises')
 assert.deepEqual(await readdir(transactionRoot),[])
 const origin=ctx.webServer.getOrigin(),api='/api/pair-kc/v1/'
 const status=await fetch(origin+api+'authority/status')
 assert.equal(status.status,200);assert.equal((await status.json()).supported,true)
 // There is no current scoped Agent/lease merely because the app started.
 const scope=await fetch(origin+api+'scope');assert.equal(scope.status,403)
 await f.dispose()
})
