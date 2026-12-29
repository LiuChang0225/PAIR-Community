// Isolated owner + real Cordis, KC, Python, HTTP, native tool; no live model.
import test from 'node:test'
import assert from 'node:assert/strict'
import {createRequire} from 'node:module'
import {pathToFileURL} from 'node:url'
import {join} from 'node:path'
import {tmpdir} from 'node:os'
import {mkdtemp,realpath,mkdir,rm,writeFile} from 'node:fs/promises'
import {randomUUID,createHash} from 'node:crypto'
import {readFile,readdir} from 'node:fs/promises'
import * as native from '../host/pair-native-plugin.mjs'
const prefix=process.env.PAIR_LITE_NATIVE_PREFIX,python=process.env.PAIR_KC_PYTHON,upstream=process.env.PAIR_KC_UPSTREAM
test('canonical manager imports 258 distinct selected documents with bounded snapshots, replay, cold reopen and exact native evidence',
 {skip:!prefix||!python||!upstream,timeout:300000},async t=>{
 const req=createRequire(join(prefix,'package.json')),{Context}=await import(pathToFileURL(req.resolve('@deepseek-ai/cordis'))),web=await import(pathToFileURL(req.resolve('@deepseek-ai/dsh-host-webserver')))
 const ctx=new Context(),temp=await realpath(await mkdtemp(join(process.env.PAIR_KB_UNIFIED_TEST_ROOT??tmpdir(),'pair-native-batch-capacity-')))
 t.after(async()=>{await ctx.fiber.dispose();await rm(temp,{recursive:true,force:true})})
 const dataRoot=join(temp,'data');await mkdir(dataRoot)
 const owner='fixture-owner'
 const peer={id:'fixture-peer',ctx,principal:{kind:'owner'},interactions:'answer',signal:new AbortController().signal}
 const session={id:'real-session-fixture',header:{id:'real-session-fixture',origin:'user'}},workspace={id:'workspace-fixture',title:'Fixture workspace',sessionIds:[session.id]}
 const tools=new Map(),agent={id:session.id,session,model:{current:()=>({provider:'fixture',model:'fixture'})},ctx:{tools:{register(def){tools.set(def.name,def);return()=>tools.delete(def.name)}}},followup(){throw Error('No model requested')}}
 ctx.provide('sessions',{get:id=>id===session.id?session:undefined})
 ctx.provide('agents',{get:id=>id===session.id?agent:undefined})
 ctx.provide('workspaceRegistry',{get:id=>id===workspace.id?workspace:undefined,list:()=>[workspace],archivedSessionIds:[]})
 const nativeSkills=await import(pathToFileURL(req.resolve('@deepseek-ai/dsh-skill')))
 const scopeRequire=createRequire(req.resolve('@deepseek-ai/dsh-skill'))
 const {createScope}=await import(pathToFileURL(scopeRequire.resolve('@deepseek-ai/dsh-scope')))
 ctx.provide('tools',agent.ctx.tools)
 await ctx.plugin(nativeSkills.default).await()
 const agentFiber=ctx.plugin({name:'qualified-capacity-test-agent',inject:['skills','tools'],apply(c){agent.ctx=createScope(c,agent).ctx}})
 await agentFiber.await()
 ctx.on('webserver/authorize',()=>({kind:'allow',peer}))
 await ctx.plugin(web.WebServer??web.default,{host:'127.0.0.1',port:0,compression:'none'}).await()
 const config={personalMode:true,profileOwnerId:owner,unifiedProfileLibraries:true,dataRoot,python,upstream,nativeModuleRoot:prefix,platformCapabilities:{wikiRead:true,rawRead:true,ingest:true,review:true},p1Capabilities:{kcParity:true,context:true,documentBinding:true,projectBinding:true,taskBinding:true,listAvailableDocuments:true}}
 let fiber=ctx.plugin(native,config)
 await fiber.await()
 const origin=ctx.webServer.getOrigin(),api=origin+'/api/pair-kc/v1/',manager={'x-pair-kc-surface':'library-manager'},task={'x-pair-kc-session':session.id}
 async function ok(path,body,headers={}){
  const r=await fetch(api+path,body===undefined?{headers}:{method:'POST',headers:{origin,'x-pair-kc':'1','content-type':'application/json',...headers},body:JSON.stringify(body)})
  const x=await r.json();assert.equal(r.status,200,path+' '+JSON.stringify(x).slice(0,250));return x
 }
 await ok('authority/bind',{manager:true})
 let m=await ok('state',undefined,manager)
 const guardOf=s=>({ifScope:s.scope,expectedVaultId:s.selectedVaultId})
 m=await ok('create',{...guardOf(m),label:'Large canonical vault'},manager)
 const vaultId=m.selectedVaultId;assert.equal(m.vault.kcCanonical,true);assert.equal(m.capabilities.canImportBatch,true)
 const initialSnapshot=m.vault.snapshotId,sha=b=>createHash('sha256').update(b).digest('hex'),n=258,all=[]
 const make=i=>({fileName:'spec-'+String(i+1).padStart(3,'0')+'.md',data:Buffer.from('Synthetic canonical source '+(i+1)+' uniquely preserves evidence.\n')})
 async function upload(batchId,files,snapshotId,headers=manager){
   const head=Buffer.from(JSON.stringify({batchId,files:files.map(f=>({fileName:f.fileName,size:f.data.length}))})),n=Buffer.alloc(4);n.writeUInt32BE(head.length)
   const r=await fetch(api+'documents/import-batch',{method:'POST',headers:{origin,'x-pair-kc':'1',...headers,'content-type':'application/octet-stream','x-pair-kc-expected-vault':vaultId,'x-pair-kc-if-scope':encodeURIComponent(JSON.stringify(m.scope)),'x-pair-kc-expected-snapshot':snapshotId},body:Buffer.concat([n,head,...files.map(f=>f.data)])})
   return {status:r.status,body:await r.json()}
 }
 let snapshotId=initialSnapshot,i=0,chunks=0,last
 const started=Date.now()
 while(i<n){
   const start=i,files=Array.from({length:Math.min(n-i,16)},(_,j)=>make(i+j));i+=files.length
   if(i===n)files.push({fileName:'empty.md',data:Buffer.alloc(0)},{fileName:'unsupported.zzz',data:Buffer.from('unsupported')})
   const id=randomUUID(),baseSnap=snapshotId,r=await upload(id,files,baseSnap)
   assert.equal(r.status,200,JSON.stringify(r.body));assert.equal(r.body.committed,true);assert.equal(r.body.rows.length,files.length)
   for(const row of r.body.rows){
     if(row.index+start>=n){assert.equal(row.status,'rejected');assert.match(row.code,/^(INVALID_UPLOAD_SIZE|FILE_NOT_SUPPORTED)$/);assert(!row.docId);continue}
     assert.equal(row.status,'imported');assert.equal(row.sha256,sha(files[row.index].data));assert.equal(row.parseState,'ready');all.push(row)
   }
   snapshotId=r.body.snapshotId;assert.notEqual(snapshotId,baseSnap);chunks++
   last={id,baseSnap,files,rows:r.body.rows}
 }
 assert.equal(new Set(all.map(x=>x.docId)).size,n);assert.equal(chunks,17)
 const elapsed=Date.now()-started
 const q=await ok('documents/import-batch/status',{batchId:last.id,...guardOf(m)},manager)
 assert(q.found);assert.deepEqual(q.receipt.rows,last.rows)
 assert.equal((await ok('documents/import-batch/status',{batchId:randomUUID(),...guardOf(m)},manager)).found,false)
 const repeat=await upload(last.id,last.files,last.baseSnap)
 assert.equal(repeat.status,200);assert(repeat.body.replayed);assert.deepEqual(repeat.body.rows,last.rows)
 assert.equal((await upload(last.id,[make(0)],last.baseSnap)).body.error,'IMPORT_BATCH_CONFLICT')
 assert.equal((await upload(randomUUID(),[make(0)],initialSnapshot)).body.error,'PUBLISHED_VIEW_CHANGED')
 assert.equal((await upload(randomUUID(),[make(0)],snapshotId,task)).status,403)
 const folder=join(dataRoot,'vaults',vaultId),snapshotDir=join(folder,'snapshots')
 assert.equal((await readdir(snapshotDir)).length,chunks+1)
 assert.equal((await readdir(join(snapshotDir,initialSnapshot,'raw'))).filter(x=>x.endsWith('.md')).length,0)
 const expectedRaw='pair-'+all[n-1].docId+'-'+all[n-1].versionId+'.md'
 assert.equal(sha(await readFile(join(snapshotDir,snapshotId,'raw',expectedRaw))),sha(make(n-1).data))
 assert.equal((await readdir(join(snapshotDir,snapshotId,'raw'))).filter(x=>x.startsWith('pair-')).length,n)
 await fiber.dispose();fiber=ctx.plugin(native,config);await fiber.await()
 await ok('authority/bind',{manager:true});m=await ok('state',undefined,manager)
 m=await ok('select',{...guardOf(m),vaultId},manager);assert.equal(m.vault.snapshotId,snapshotId)
 assert.equal((await ok('documents/import-batch/status',{batchId:last.id,...guardOf(m)},manager)).found,true)
 t.diagnostic(JSON.stringify({canonical:true,registered:n,commits:chunks,snapshots:chunks+1,elapsedMs:elapsed,manifestBytes:(await readFile(join(folder,'manifests',JSON.parse(await readFile(join(folder,'CURRENT'),'utf8')).manifestId+'.json'))).length}))
 const refsIn=rows=>rows.flatMap(d=>d.versions.map(v=>({docId:d.docId,versionId:v.versionId})))
 assert.equal(refsIn(m.vault.documents).length,128);assert(m.vault.documentsTruncated)
 const managerRows=[...refsIn(m.vault.documents)]
 let cursor=m.vault.documentsNextCursor
 while(cursor){const page=await ok('context/managerDocuments',{...guardOf(m),cursor},manager);managerRows.push(...refsIn(page.documents));cursor=page.nextCursor}
 assert.equal(managerRows.length,258);assert.equal(new Set(managerRows.map(r=>r.docId+'/'+r.versionId)).size,258)
 const first=await ok('context/libraryChoices',{...guardOf(m),vaultId},manager)
 assert.equal(refsIn(first.documents).length,256);assert(first.nextCursor)
 const second=await ok('context/libraryChoices',{...guardOf(m),vaultId,cursor:first.nextCursor},manager)
 assert.equal(refsIn(second.documents).length,2);assert.equal(second.nextCursor,null)
 const ref=refsIn(second.documents).at(-1)
 assert.deepEqual(ref,{docId:all.at(-1).docId,versionId:all.at(-1).versionId})
 assert.equal(tools.size,0)
 const picked=await ok('authority/task/select',{...guardOf(m),confirmed:true,sessionId:session.id,workspaceId:workspace.id,vaultId,mode:'documents',docVersions:[ref]},manager)
 assert.deepEqual(picked.effectiveDocVersions,[ref])
 const scoped=await ok('state',undefined,task)
 assert.deepEqual(refsIn(scoped.vault.documents),[ref])
 const exact=scoped.vault.documents[0].versions[0]
 const evidence=await tools.get('pair_kb_lite_evidence').execute({...ref,anchorId:exact.anchors.find(x=>x.locatorType==='md-lines').anchorId},{agent,signal:new AbortController().signal,callId:'fixture-exact-late-version'})
 assert.equal(evidence.docId,ref.docId);assert.equal(evidence.versionId,ref.versionId);assert.match(evidence.snippet,/Synthetic canonical source 258/);assert.equal(evidence.sourceSha256,sha(make(257).data))
 assert.equal((await ok('scope',undefined,task)).selectedDocumentCount,1)
 await fiber.dispose()
})
