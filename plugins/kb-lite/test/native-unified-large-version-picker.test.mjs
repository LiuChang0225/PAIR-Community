// Real registry corpus: 3 documents, 257 registered immutable versions,
// all within the existing 128-doc and 128-version-per-doc adapter limits.
// Native Cordis/WebServer + synthetic owner/workspace membership, no model.
import test from 'node:test'
import assert from 'node:assert/strict'
import {createRequire} from 'node:module'
import {pathToFileURL} from 'node:url'
import {join} from 'node:path'
import {tmpdir} from 'node:os'
import {mkdtemp,realpath,mkdir,rm,writeFile} from 'node:fs/promises'
import {createRegistry,PROFILE_LIBRARY_SCOPE} from '../core/registry.mjs'
import * as native from '../host/pair-native-plugin.mjs'
const prefix=process.env.PAIR_LITE_NATIVE_PREFIX,python=process.env.PAIR_KC_PYTHON,upstream=process.env.PAIR_KC_UPSTREAM
test('actual registered corpus >256 versions: manager page, native atomic Chat selection and exact evidence for later version',
 {skip:!prefix||!python||!upstream,timeout:240000},async t=>{
 const req=createRequire(join(prefix,'package.json')),{Context}=await import(pathToFileURL(req.resolve('@deepseek-ai/cordis'))),web=await import(pathToFileURL(req.resolve('@deepseek-ai/dsh-host-webserver')))
 const ctx=new Context(),temp=await realpath(await mkdtemp(join(process.env.PAIR_KB_UNIFIED_TEST_ROOT??tmpdir(),'pair-native-large-versions-')))
 t.after(async()=>{await ctx.fiber.dispose();await rm(temp,{recursive:true,force:true})})
 const dataRoot=join(temp,'data');await mkdir(dataRoot)
 const owner='fixture-owner',guard=()=>true,base=await createRegistry({dataRoot,python,upstream})
 const library=await base.createVault({label:'Many versions',principal:owner,project:PROFILE_LIBRARY_SCOPE,profileOwned:true,guard})
 const vaultId=(await library.getState({guard})).vaultId,source=join(temp,'synthetic.md')
 for(let d=0;d<3;d++){
  let docId
  for(let i=0;i<(d===2?85:86);i++){
   await writeFile(source,'Synthetic document '+d+' immutable version '+i+'\n')
   const v=await library.importFile({authorizedPath:source,fileName:'document-'+d+'.md',...(docId?{docId}:{}),guard})
   docId=v.docId
  }
 }
 const corpus=await library.getState({guard})
 assert.equal(corpus.documents.length,3);assert.equal(corpus.documents.reduce((n,d)=>n+d.versions.length,0),257)
 await base.closeKcOutputs()
 const peer={id:'fixture-peer',ctx,principal:{kind:'owner'},interactions:'answer',signal:new AbortController().signal}
 const session={id:'real-session-fixture',header:{id:'real-session-fixture',origin:'user'}},workspace={id:'workspace-fixture',title:'Fixture workspace',sessionIds:[session.id]}
 const tools=new Map(),agent={id:session.id,session,model:{current:()=>({provider:'fixture',model:'fixture'})},ctx:{tools:{register(def){tools.set(def.name,def);return()=>tools.delete(def.name)}}},followup(){throw Error('No model requested')}}
 ctx.provide('sessions',{get:id=>id===session.id?session:undefined})
 ctx.provide('agents',{get:id=>id===session.id?agent:undefined})
 ctx.provide('workspaceRegistry',{get:id=>id===workspace.id?workspace:undefined,list:()=>[workspace],archivedSessionIds:[]})
 ctx.provide('tools',{})
 ctx.on('webserver/authorize',()=>({kind:'allow',peer}))
 await ctx.plugin(web.WebServer??web.default,{host:'127.0.0.1',port:0,compression:'none'}).await()
 const fiber=ctx.plugin(native,{personalMode:true,profileOwnerId:owner,unifiedProfileLibraries:true,dataRoot,python,upstream,nativeModuleRoot:prefix,platformCapabilities:{wikiRead:true,rawRead:true,ingest:true,review:true},p1Capabilities:{context:true,documentBinding:true,projectBinding:true,taskBinding:true,listAvailableDocuments:true}})
 await fiber.await()
 const origin=ctx.webServer.getOrigin(),api=origin+'/api/pair-kc/v1/',manager={'x-pair-kc-surface':'library-manager'},task={'x-pair-kc-session':session.id}
 async function ok(path,body,headers={}){
  const r=await fetch(api+path,body===undefined?{headers}:{method:'POST',headers:{origin,'x-pair-kc':'1','content-type':'application/json',...headers},body:JSON.stringify(body)})
  const x=await r.json();assert.equal(r.status,200,path+' '+JSON.stringify(x).slice(0,250));return x
 }
 await ok('authority/bind',{manager:true})
 let m=await ok('state',undefined,manager)
 const guardOf=s=>({ifScope:s.scope,expectedVaultId:s.selectedVaultId})
 m=await ok('select',{...guardOf(m),vaultId},manager)
 const refsIn=rows=>rows.flatMap(d=>d.versions.map(v=>({docId:d.docId,versionId:v.versionId})))
 assert.equal(refsIn(m.vault.documents).length,128);assert(m.vault.documentsTruncated)
 const managerRows=[...refsIn(m.vault.documents)]
 let cursor=m.vault.documentsNextCursor
 while(cursor){const page=await ok('context/managerDocuments',{...guardOf(m),cursor},manager);managerRows.push(...refsIn(page.documents));cursor=page.nextCursor}
 assert.equal(managerRows.length,257);assert.equal(new Set(managerRows.map(r=>r.docId+'/'+r.versionId)).size,257)
 const first=await ok('context/libraryChoices',{...guardOf(m),vaultId},manager)
 assert.equal(refsIn(first.documents).length,256);assert(first.nextCursor)
 const second=await ok('context/libraryChoices',{...guardOf(m),vaultId,cursor:first.nextCursor},manager)
 assert.equal(refsIn(second.documents).length,1);assert.equal(second.nextCursor,null)
 const ref=refsIn(second.documents)[0]
 const exact=corpus.documents.find(x=>x.docId===ref.docId).versions.find(x=>x.versionId===ref.versionId)
 assert.equal(tools.size,0)
 const picked=await ok('authority/task/select',{...guardOf(m),confirmed:true,sessionId:session.id,workspaceId:workspace.id,vaultId,mode:'documents',docVersions:[ref]},manager)
 assert.deepEqual(picked.effectiveDocVersions,[ref])
 const scoped=await ok('state',undefined,task)
 assert.deepEqual(refsIn(scoped.vault.documents),[ref])
 const evidence=await tools.get('pair_kb_lite_evidence').execute({...ref,anchorId:exact.anchors.find(x=>x.locatorType==='md-lines').anchorId},{agent,signal:new AbortController().signal,callId:'fixture-exact-late-version'})
 assert.equal(evidence.docId,ref.docId);assert.equal(evidence.versionId,ref.versionId);assert.match(evidence.snippet,/Synthetic document .* immutable version/)
 assert.equal((await ok('scope',undefined,task)).selectedDocumentCount,1)
 await fiber.dispose()
})
