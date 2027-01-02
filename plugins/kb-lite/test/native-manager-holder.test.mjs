import test from 'node:test'
import assert from 'node:assert/strict'
import {randomUUID,createHash} from 'node:crypto'
import {createRequire} from 'node:module'
import {pathToFileURL} from 'node:url'
import {join} from 'node:path'
import {tmpdir} from 'node:os'
import {mkdir,mkdtemp,realpath,rm,readFile} from 'node:fs/promises'
import http from 'node:http'
import * as native from '../host/pair-native-plugin.mjs'
const prefix=process.env.PAIR_LITE_NATIVE_PREFIX,python=process.env.PAIR_KC_PYTHON,upstream=process.env.PAIR_KC_UPSTREAM
const manager={'x-pair-kc-surface':'library-manager'}
const holder={...manager,'x-pair-kc-manager-holder':'1'}
const pause=ms=>new Promise(r=>setTimeout(r,ms))
test('actual unified native KB manager holders survive separate consumers, retire exactly and preserve accepted request fence', {skip:!prefix||!python||!upstream,timeout:30000},async t=>{
 const req=createRequire(join(prefix,'package.json')),{Context}=await import(pathToFileURL(req.resolve('@deepseek-ai/cordis'))),web=await import(pathToFileURL(req.resolve('@deepseek-ai/dsh-host-webserver')))
 const ctx=new Context(),temp=await realpath(await mkdtemp(join(tmpdir(),'pair-manager-holder-')))
 t.after(async()=>{await ctx.fiber.dispose();await rm(temp,{recursive:true,force:true})})
 const dataRoot=join(temp,'data');await mkdir(dataRoot,{mode:0o700})
 const peer={id:'synthetic-owner',ctx,principal:{kind:'owner'},interactions:'answer',signal:new AbortController().signal}
 const other={...peer,id:'separate-owner',signal:new AbortController().signal},guest={...peer,principal:{kind:'guest'}}
 let currentPeer=peer,admittedResolve
 const session={id:'synthetic-session',header:{id:'synthetic-session',origin:'user'}},workspace={id:'synthetic-workspace',title:'Synthetic workspace',sessionIds:[session.id]}
 ctx.provide('sessions',{get:k=>k===session.id?session:undefined})
 ctx.provide('agents',{get:()=>undefined})
 ctx.provide('workspaceRegistry',{get:k=>k===workspace.id?workspace:undefined,list:()=>{admittedResolve?.();return[workspace]},archivedSessionIds:[]})
 ctx.provide('tools',{});ctx.on('webserver/authorize',()=>({kind:'allow',peer:currentPeer}))
 await ctx.plugin(web.WebServer??web.default,{host:'127.0.0.1',port:0,compression:'none'}).await()
 const f=ctx.plugin(native,{personalMode:true,unifiedProfileLibraries:true,dataRoot,python,upstream,nativeModuleRoot:prefix,platformCapabilities:{wikiRead:true,rawRead:true,ingest:true,review:true},p1Capabilities:{context:true,documentBinding:true,projectBinding:true,taskBinding:true,listAvailableDocuments:true}});await f.await()
 const origin=ctx.webServer.getOrigin(),base=origin+'/api/pair-kc/v1/'
 const call=async(path,body,headers={})=>{const r=await fetch(base+path,body===undefined?{headers}:{method:'POST',headers:{origin,'x-pair-kc':'1','content-type':'application/json',...headers},body:JSON.stringify(body)});return{status:r.status,body:await r.json()}}
 const ok=async(path,body,headers={})=>{const r=await call(path,body,headers);assert.equal(r.status,200,path+' '+JSON.stringify(r.body));return r.body}
 const stamp=x=>({managerHolderId:x.managerHolderId,managerLeaseId:x.managerLeaseId,grantGeneration:x.grantGeneration})
 const acquire=async id=>{const r=await ok('authority/bind',{manager:true,managerHolderId:id},holder);assert.equal(r.managerHolderId,id);assert.match(r.grantGeneration,/^[a-f0-9-]{36}$/);assert.match(r.managerLeaseId,/^[a-f0-9-]{36}$/);return r}
 const release=x=>ok('authority/unbind',stamp(x),holder)
 const state=()=>ok('state',undefined,manager)
 const owner=ctx.get('pairKbLiteOwner',false);assert.equal(typeof owner.fenceForUpdate,'function')
 const busy=()=>{const p=owner.fenceForUpdate();assert.equal(p.quiet(),false);p.reopen()}
 const quiet=async()=>{const p=owner.fenceForUpdate();for(let i=0;i<100&&!p.quiet();i++)await pause(10);assert.equal(p.quiet(),true);p.reopen()}
 const idA=randomUUID(),idB=randomUUID(),[a,b]=await Promise.all([acquire(idA),acquire(idB)])
 assert.equal(a.grantGeneration,b.grantGeneration);assert.equal(a.managerLeaseId,b.managerLeaseId)
 let s=await state();assert.equal(s.scope.managerLeaseId,a.managerLeaseId)
 busy()
 // Ordinary session unbind and foreign owner holder release do not retire manager.
 await ok('authority/bind',{sessionId:session.id});await ok('authority/unbind',{});assert.equal((await state()).scope.managerLeaseId,a.managerLeaseId)
 currentPeer=other;await release(a);currentPeer=guest;assert.notEqual((await call('authority/unbind',stamp(a),holder)).status,200);currentPeer=peer
 await release(a);assert.equal((await state()).scope.managerLeaseId,b.managerLeaseId);busy()
 s=await ok('create',{label:'Synthetic holder library',ifScope:s.scope,expectedVaultId:null},manager)
 const uploaded=await fetch(base+'documents/import',{method:'POST',headers:{origin,'x-pair-kc':'1',...manager,'content-type':'application/octet-stream','x-pair-kc-filename':'synthetic.md','x-pair-kc-expected-vault':s.selectedVaultId,'x-pair-kc-if-scope':encodeURIComponent(JSON.stringify(s.scope))},body:'Synthetic holder evidence.\n'})
 assert.equal(uploaded.status,200);const doc=await uploaded.json();s=await state();assert(s.vault.documents.some(x=>x.docId===doc.docId))
 await release(b);assert.equal((await call('state',undefined,manager)).status,403);await quiet()
 // Old stamped and token-only cleanup cannot revoke a replacement holder.
 const c=await acquire(randomUUID());assert.notEqual(c.managerLeaseId,b.managerLeaseId);assert.notEqual(c.grantGeneration,b.grantGeneration)
 await release(b);await ok('authority/unbind',{managerHolderId:a.managerHolderId},holder);assert.equal((await state()).scope.managerLeaseId,c.managerLeaseId)
 // Legacy bind/unbind claims only its own compatibility holder.
 await ok('authority/bind',{manager:true});await ok('authority/unbind',{},manager);assert.equal((await state()).scope.managerLeaseId,c.managerLeaseId)
 // Hold an actual accepted authority request body, cancel its not-yet-bound
 // holder independently, release the last live holder, then fence. The
 // original admitted route remains busy until its physical body settles.
 const late=randomUUID(),body=JSON.stringify({manager:true,managerHolderId:late})
 const admitted=new Promise(r=>{admittedResolve=r})
 const held=http.request(base+'authority/bind',{method:'POST',headers:{origin,'x-pair-kc':'1','content-type':'application/json',...holder}})
 const received=new Promise((resolve,reject)=>{held.on('response',r=>{let text='';r.on('data',d=>text+=d);r.on('end',()=>resolve({status:r.statusCode,body:JSON.parse(text)}));r.on('error',reject)});held.on('error',reject)})
 held.write(body.slice(0,5));await admitted;admittedResolve=undefined
 await ok('authority/unbind',{managerHolderId:late},holder);await release(c)
 const permit=owner.fenceForUpdate();assert.equal(permit.quiet(),false)
 assert.equal((await call('authority/status')).status,503)
 held.end(body.slice(5));const reply=await received;assert.notEqual(reply.status,200);assert.equal(reply.body.error,'SCOPE_REVOKED')
 for(let i=0;i<100&&!permit.quiet();i++)await pause(10)
 assert.equal(permit.quiet(),true);assert.match(await permit.drain(AbortSignal.timeout(3000)),/^[a-f0-9]{64}$/);permit.reopen()
 assert.equal((await call('state',undefined,manager)).status,403)
 const fresh=await acquire(randomUUID());assert.notEqual(fresh.managerLeaseId,c.managerLeaseId)
 // Observe the original real native IncomingMessage's async iterator. This is
 // called by Lite's bounded body reader only AFTER its actual scope check;
 // no injected authority or replacement route, bytes or result.
 let selected=await state()
 const vaultId=s.selectedVaultId
 selected=await ok('select',{vaultId,ifScope:selected.scope,expectedVaultId:selected.selectedVaultId},manager)
 const currentPath=join(dataRoot,'vaults',vaultId,'CURRENT')
 const manifestDigest=async()=>createHash('sha256').update(await readFile(currentPath)).digest('hex')
 const before=await manifestDigest()
 let bodyReadResolve
 const bodyRead=new Promise(r=>{bodyReadResolve=r})
 const off=ctx.on('webserver/request',(incoming,_res,next)=>{
   if(incoming.url==='/api/pair-kc/v1/documents/import'&&incoming.headers['x-pair-kc-filename']==='cancelled.md'){
     const original=incoming[Symbol.asyncIterator]
     incoming[Symbol.asyncIterator]=function(){bodyReadResolve();return original.call(this)}
   }
   return next()
 })
 const partial=http.request(base+'documents/import',{method:'POST',headers:{origin,'x-pair-kc':'1',...manager,'content-type':'application/octet-stream','x-pair-kc-filename':'cancelled.md','x-pair-kc-expected-vault':vaultId,'x-pair-kc-if-scope':encodeURIComponent(JSON.stringify(selected.scope))}})
 const finished=new Promise((resolve,reject)=>{partial.on('response',r=>{let text='';r.on('data',d=>text+=d);r.on('end',()=>resolve({status:r.statusCode,body:JSON.parse(text)}));r.on('error',reject)});partial.on('error',reject)})
 try{
   partial.write('Synthetic unpublished ');await bodyRead
   await release(fresh)
   const uploadPermit=owner.fenceForUpdate();assert.equal(uploadPermit.quiet(),false,'accepted actual import body remains busy after last holder release')
   await assert.rejects(uploadPermit.drain(AbortSignal.timeout(500)),/KC_UPDATE_BUSY/)
   partial.end('tail.\n');const rejected=await finished
   assert.equal(rejected.status,403);assert.equal(rejected.body.error,'SCOPE_REQUIRED')
   for(let i=0;i<100&&!uploadPermit.quiet();i++)await pause(10)
   assert.equal(uploadPermit.quiet(),true);assert.equal(await manifestDigest(),before,'releasing during accepted import must not publish CURRENT')
   assert.match(await uploadPermit.drain(AbortSignal.timeout(3000)),/^[a-f0-9]{64}$/);uploadPermit.reopen()
 }finally{if(typeof off==='function')off();partial.destroy()}
 const after=await acquire(randomUUID());selected=await state()
 selected=await ok('select',{vaultId,ifScope:selected.scope,expectedVaultId:selected.selectedVaultId},manager)
 assert.equal(selected.vault.documents.length,1);assert(selected.vault.documents.some(x=>x.docId===doc.docId));await release(after);await quiet()
 // Only the explicit holder marker gets independent ordering. A legacy
 // manager bind reserving an intent before its body is superseded by a
 // newer ordinary Session bind, exactly as in the original host.
 const legacyBody=JSON.stringify({manager:true})
 const legacyAdmitted=new Promise(r=>{admittedResolve=r})
 const legacy=http.request(base+'authority/bind',{method:'POST',headers:{origin,'x-pair-kc':'1','content-type':'application/json',...manager}})
 const legacyReply=new Promise((resolve,reject)=>{legacy.on('response',r=>{let text='';r.on('data',d=>text+=d);r.on('end',()=>resolve({status:r.statusCode,body:JSON.parse(text)}));r.on('error',reject)});legacy.on('error',reject)})
 legacy.write(legacyBody.slice(0,5));await legacyAdmitted;admittedResolve=undefined
 await ok('authority/bind',{sessionId:session.id})
 legacy.end(legacyBody.slice(5));const superseded=await legacyReply
 assert.equal(superseded.status,422);assert.equal(superseded.body.error,'SCOPE_REVOKED')
 assert.equal((await ok('authority/status')).managerBound,false)
 await ok('authority/unbind',{})
 // The marker is only valid for exact holder bind/release, never legacy
 // manager, ordinary Session authority, or malformed header values.
 for(const [path,body,headers] of [
   ['authority/bind',{manager:true},holder],
   ['authority/unbind',{},holder],
   ['authority/status',undefined,holder],
   ['authority/project/association',{},holder],
   ['authority/bind',{sessionId:session.id},holder],
   ['authority/bind',{manager:true,managerHolderId:randomUUID()},manager],
   ['authority/bind',{manager:true,managerHolderId:randomUUID()},{...holder,'x-pair-kc-manager-holder':'bad'}],
   ['authority/bind',{manager:true,managerHolderId:randomUUID()},{'x-pair-kc-manager-holder':'1'}]
 ])assert.notEqual((await call(path,body,headers)).status,200)
 await quiet()

})
