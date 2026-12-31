import test from 'node:test'
import assert from 'node:assert/strict'
import {createRequire} from 'node:module'
import {pathToFileURL} from 'node:url'
import {join} from 'node:path'
import {tmpdir} from 'node:os'
import {mkdir,mkdtemp,realpath,rm,readFile,readdir} from 'node:fs/promises'
import {createHash} from 'node:crypto'
import http from 'node:http'
import * as native from '../host/pair-native-plugin.mjs'
const prefix=process.env.PAIR_LITE_NATIVE_PREFIX,python=process.env.PAIR_KC_PYTHON,upstream=process.env.PAIR_KC_UPSTREAM
const sha=b=>createHash('sha256').update(b).digest('hex')
const pause=ms=>new Promise(r=>setTimeout(r,ms))
test('actual native owner refuses a held body/reader without cancellation, then proves exact durable draft through original Cordis dispose', {skip:!prefix||!python||!upstream||process.platform!=='darwin',timeout:45000},async t=>{
 const req=createRequire(join(prefix,'package.json')),{Context}=await import(pathToFileURL(req.resolve('@deepseek-ai/cordis'))),web=await import(pathToFileURL(req.resolve('@deepseek-ai/dsh-host-webserver')))
 assert.equal(await realpath(upstream),upstream,'Use the physical KC donor path (macOS /private/tmp, not its /tmp alias)')
 const ctx=new Context(),temp=await realpath(await mkdtemp(join(tmpdir(),'pair-native-fence-')))
 t.after(async()=>{await ctx.fiber.dispose();await rm(temp,{recursive:true,force:true})})
 const dataRoot=join(temp,'data');await mkdir(dataRoot,{mode:0o700})
 const life=new AbortController(),peer={id:'owner-fence-peer',ctx,principal:{kind:'owner'},interactions:'answer',signal:life.signal}
 const session={id:'fixture-session',header:{id:'fixture-session'}},workspace={id:'fixture-workspace',title:'Synthetic workspace',sessionIds:[session.id]}
 const tools=new Map(),followups=[]
 let releaseDetached,detached
 const detachedGate=new Promise(r=>{releaseDetached=r})
 const agent={id:session.id,session,model:{current:()=>({provider:'fixture-loopback',model:'fixture-loopback'})},ctx:{tools:{register(v){tools.set(v.name,v);return()=>tools.delete(v.name)}}},followup(m){followups.push(m);detached=detachedGate.then(async()=>{try{await tools.get('kc_list_notes').execute({},{agent,signal:life.signal});return 'accepted'}catch(e){return e?.code}})}}
 let authorityLookups=0,admittedResolve,admittedImportResolve
 ctx.provide('sessions',{get:k=>k===session.id?session:undefined})
 ctx.provide('agents',{get:k=>k===session.id?agent:undefined})
 ctx.provide('workspaceRegistry',{get:k=>{admittedImportResolve?.();return k===workspace.id?workspace:undefined},list:()=>{authorityLookups++;admittedResolve?.();return[workspace]},archivedSessionIds:[]})
 ctx.provide('tools',{})
 ctx.on('webserver/authorize',()=>({kind:'allow',peer}))
 await ctx.plugin(web.WebServer??web.default,{host:'127.0.0.1',port:0,compression:'none'}).await()
 const f=ctx.plugin(native,{personalMode:true,dataRoot,python,upstream,nativeModuleRoot:prefix,platformCapabilities:{wikiRead:true,rawRead:true,ingest:true,review:true},p1Capabilities:{context:true,documentBinding:true,projectBinding:true,taskBinding:true}})
 await f.await()
 const origin=ctx.webServer.getOrigin(),api='/api/pair-kc/v1/'
 async function get(path){const r=await fetch(origin+api+path);const text=await r.text();return {status:r.status,body:text?JSON.parse(text):null}}
 async function post(path,body,extra={}){const r=await fetch(origin+api+path,{method:'POST',headers:{origin,'x-pair-kc':'1','content-type':'application/json',...extra},body:JSON.stringify(body)});return {status:r.status,body:await r.json()}}
 const owner=ctx.get('pairKbLiteOwner',false);assert.equal(ctx.get('pairKcOwned',false),undefined)
 const heldBody='{"sessionId":"'+session.id+'"}'
 const admitted=new Promise(r=>{admittedResolve=r})
 const held=http.request(origin+api+'authority/bind',{method:'POST',headers:{origin,'x-pair-kc':'1','content-type':'application/json'}})
 const received=new Promise((resolve,reject)=>{held.on('response',r=>{let text='';r.on('data',d=>text+=d);r.on('end',()=>resolve({status:r.statusCode,body:JSON.parse(text)}));r.on('error',reject)});held.on('error',reject)})
 held.write(heldBody.slice(0,5))
 await admitted
 // Matched red control: the original owner has no fence and accepts a
 // second real route (new getter) while a prior admitted body is held.
 if(typeof owner?.fenceForUpdate!=='function'){
  const before=authorityLookups,second=await get('authority/status')
  held.end(heldBody.slice(5));await received
  assert.equal(second.status,503,'unfenced original native owner admits new work while held')
  assert.equal(authorityLookups,before);return
 }
 let permit=owner.fenceForUpdate()
 assert.equal(permit.valid(),true);assert.equal(permit.quiet(),false,'accepted physical request is still running')
 const before=authorityLookups
 assert.equal((await get('authority/status')).status,503)
 assert.equal(authorityLookups,before,'new request rejected before authority/workspace getter')
 await assert.rejects(permit.drain(AbortSignal.timeout(1000)),/KC_UPDATE_BUSY/)
 held.end(heldBody.slice(5));const heldReply=await received;assert.equal(heldReply.status,200,JSON.stringify(heldReply.body))
 assert.equal(permit.valid(),true);assert.equal(permit.quiet(),false,'held accepted bind created its real retained lease')
 assert.ok(tools.has('kc_query_vault'))
 assert.equal((await get('authority/status')).status,503,'following independent root cannot inherit old lineage')
 permit.reopen();assert.equal(permit.valid(),false)
 admittedResolve=undefined
 let state=(await get('state')).body
 let r=await post('create',{label:'Synthetic update proof',ifScope:state.scope,expectedVaultId:null})
 assert.equal(r.status,200,JSON.stringify(r.body));state=r.body;const vaultId=state.selectedVaultId
 // The actual Lite route authenticates scope before reading this held upload.
 // Continue through its second service admission under the still-held fence.
 const importAdmitted=new Promise(r=>{admittedImportResolve=r})
 const upload=http.request(origin+api+'documents/import',{method:'POST',headers:{origin,'x-pair-kc':'1','content-type':'application/octet-stream','x-pair-kc-filename':'Synthetic.md','x-pair-kc-expected-vault':vaultId,'x-pair-kc-if-scope':encodeURIComponent(JSON.stringify(state.scope))}})
 const imported=new Promise((resolve,reject)=>{upload.on('response',r=>{let text='';r.on('data',b=>text+=b);r.on('end',()=>resolve({status:r.statusCode,body:JSON.parse(text)}));r.on('error',reject)});upload.on('error',reject)})
 upload.write('Synthetic ');await importAdmitted;admittedImportResolve=undefined
 permit=owner.fenceForUpdate();assert.equal(permit.quiet(),false)
 assert.equal((await get('scope')).status,503)
 upload.end('retained proof.');const doc=await imported;assert.equal(doc.status,200,JSON.stringify(doc.body));const d=doc.body
 assert.equal(permit.quiet(),false);permit.reopen()
 r=await post('draft/prepare',{docVersions:[{docId:d.docId,versionId:d.versionId}],ifScope:state.scope,expectedVaultId:vaultId});assert.equal(r.status,200,JSON.stringify(r.body))
 const draftId=r.body.draftId
 for(let i=0;i<100&&!followups.length;i++)await pause(10)
 assert.equal(followups.length,1)
 let observed
 for(let i=0;i<100;i++){observed=(await get('state')).body.vault.handoffStates.find(h=>h.draftId===draftId)?.status;if(observed==='agent-started')break;await pause(10)}
 assert.equal(observed,'agent-started')
 // Actual selected reader is held under this same owner after a real graph.
 assert.equal((await post('graph',{ifScope:state.scope,expectedVaultId:vaultId})).status,200)
 permit=owner.fenceForUpdate();assert.equal(permit.quiet(),false)
 await assert.rejects(permit.drain(AbortSignal.timeout(1000)),/KC_UPDATE_BUSY/)
 // A detached callback registered inside the real accepted followup inherits
 // its former async context, but not an active token after that job settles.
 releaseDetached();assert.equal(await detached,'SCOPE_REQUIRED','settled actual lineage cannot admit a later tool root')
 assert.ok(tools.has('kc_query_vault'));assert.equal(followups.length,1);permit.reopen()
 // Ordinary user unbind is the only cancellation/release: preserve durable
 // prepared draft, no explicit approval or deletion/publish.
 assert.equal((await post('authority/unbind',{})).status,200)
 await pause(100)
 assert.equal(tools.size,0)
 const manifestRoot=join(dataRoot,'vaults',vaultId),draft=join(manifestRoot,'drafts',draftId,'draft.json')
 const hashes=async()=>[sha(await readFile(join(manifestRoot,'CURRENT'))),sha(await readFile(draft))]
 const durable=await hashes()
 permit=owner.fenceForUpdate();assert.notEqual(permit.epoch,'');assert.equal(permit.valid(),true);assert.equal(permit.quiet(),true)
 const receipt=await permit.drain(AbortSignal.timeout(3000));assert.match(receipt,/^[a-f0-9]{64}$/);assert.deepEqual(await hashes(),durable)
 assert.equal((await get('authority/status')).status,503);await assert.rejects(permit.confirmDisposed(AbortSignal.timeout(500)),/KC_UPDATE_UNQUALIFIED/)
 // Use only the actual original native root effect disposal.
 await f.dispose()
 assert.equal((await get('authority/status')).status,404)
 const disposed=await permit.confirmDisposed(AbortSignal.timeout(3000));assert.match(disposed,/^[a-f0-9]{64}$/);assert.notEqual(disposed,receipt)
 assert.deepEqual(await hashes(),durable);assert.equal(followups.length,1);assert.throws(()=>permit.reopen(),/KC_UPDATE_UNQUALIFIED/)
})
