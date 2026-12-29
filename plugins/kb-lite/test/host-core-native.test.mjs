import test from 'node:test'
import assert from 'node:assert/strict'
import {createRequire} from 'node:module'
import {fileURLToPath,pathToFileURL} from 'node:url'
import {join} from 'node:path'
import {tmpdir} from 'node:os'
import {mkdtemp,realpath,mkdir,readFile,rm} from 'node:fs/promises'
import {execFileSync} from 'node:child_process'
import {randomUUID,createHash} from 'node:crypto'
import {createRegistry} from '../core/registry.mjs'
import {createLiteService} from '../host/lite-service.mjs'
import * as native from '../host/lite-cordis.mjs'
const here=fileURLToPath(new URL('../',import.meta.url))
const python=process.env.PAIR_KC_PYTHON,upstream=process.env.PAIR_KC_UPSTREAM
const nativeRoot=process.env.PAIR_LITE_NATIVE_PREFIX
const fixtureNative={skip:!nativeRoot||!python||!upstream}
test('actual Cordis + WebServer, official KC and real local Core: native library create, PDF import, scoped staged tool handoff, human review, original evidence and snapshot query (synthetic identity and editor, NOT actual Pi model)',fixtureNative,async t=>{
 const req=createRequire(join(nativeRoot,'package.json'))
 const {Context}=await import(pathToFileURL(req.resolve('@deepseek-ai/cordis')))
 const web=await import(pathToFileURL(req.resolve('@deepseek-ai/dsh-host-webserver')))
 const {defineTool}=await import(pathToFileURL(req.resolve('@deepseek-ai/dsh-tools')))
 const host=new Context();t.after(()=>host.fiber.dispose())
 const root=await realpath(await mkdtemp(join(tmpdir(),'pair-lite-native-core-')));t.after(()=>rm(root,{recursive:true,force:true}))
 const dataRoot=join(root,'data'),jobs=join(root,'jobs'),inputs=join(root,'inputs')
 await mkdir(dataRoot);await mkdir(jobs)
 execFileSync(python,['-B',join(here,'test/core-fixtures.py'),inputs])
 const registry=await createRegistry({dataRoot,python,upstream})
 const controller=new AbortController(),principal='fixture-user',project='fixture-project',session='fixture-session',task='fixture-task'
 const scope={principal,project,session,task,grantGeneration:'grant1',signal:controller.signal}
 const peer={id:'fixture-browser',signal:controller.signal},token=randomUUID()
 host.on('webserver/authorize',request=>request.headers['x-fixture-token']===token?{kind:'allow',peer}:{kind:'deny',status:401})
 await host.plugin(web.WebServer??web.default,{host:'127.0.0.1',port:0,compression:'none'}).await()
 const origin=host.get('webServer').getOrigin()
 const toolDefs=new Map(),agent={ctx:{tools:{register(def){toolDefs.set(def.name,def);return()=>toolDefs.delete(def.name)}}}}
 const sourceGrant=new Set(),pending=[]
 const service=createLiteService({registry,python,upstream,tempRoot:jobs,
   platformCapabilities:{wikiRead:true,rawRead:true,ingest:true,review:true},
   resolveUiScope:ref=>ref===peer&&!controller.signal.aborted?scope:null,
   resolveAgentScope:ref=>ref===agent&&!controller.signal.aborted?scope:null,
   humanCapabilities:()=>({canApprove:true,canReject:true,canRestore:true}),humanApproval:async ({peer:p,authority})=>p===peer&&authority===scope,
   authorizeSourceRead:async ({actor,docId,versionId,purpose})=>{
     const k=docId+'/'+versionId
     if(actor===peer&&purpose==='compile'){sourceGrant.add(k);return true}
     if(actor===peer&&purpose.startsWith('human-'))return sourceGrant.has(k)
     return actor===agent&&sourceGrant.has(k)
   },
   requestAgentBuild:async ({draftId,instruction,bindAgent})=>{await bindAgent(agent);pending.push({draftId,instruction})}
 })
 native.provideLiteService(host,service,{defineTool})
 const fiber=host.plugin(native);await fiber.await()
 const off=native.installLiteAgentTools({agent,service,defineTool});t.after(off)
 const endpoint=origin+'/api/pair-kc/v1/'
 const common={'x-fixture-token':token,'x-pair-kc':'1',origin,'content-type':'application/json'}
 const post=async (path,value)=>{const s=await (await fetch(endpoint+'scope',{headers:common})).json();const r=await fetch(endpoint+path,{method:'POST',headers:common,body:JSON.stringify({...value,ifScope:s.scope,expectedVaultId:s.selectedVaultId})});const body=await r.json();assert.equal(r.status,200,path+': '+JSON.stringify(body));return body}
 const get=async(path)=>{const r=await fetch(endpoint+path,{headers:common});assert.equal(r.status,200);return r.json()}
 const call=(name,args)=>service.agentCall(agent,name,args,controller.signal)
 const a=await post('create',{label:'IrisTray native fixture',templateId:'product-v1'})
 assert.equal(a.vault.templateId,'product-v1')
 const b=await post('create',{label:'Independent second library',templateId:'general-v1'})
 assert.equal(b.catalog.length,2);await post('select',{vaultId:a.selectedVaultId})
 const original=await readFile(join(inputs,'B','same.pdf'))
 const expected=await get('scope');const upload=await fetch(endpoint+'documents/import',{method:'POST',headers:{...common,'content-type':'application/octet-stream','x-pair-kc-filename':encodeURIComponent('fixture-spec.pdf'),'x-pair-kc-expected-vault':expected.selectedVaultId,'x-pair-kc-if-scope':encodeURIComponent(JSON.stringify(expected.scope))},body:original})
 const d=await upload.json();assert.equal(upload.status,200,JSON.stringify(d));assert.equal(d.parseState,'ready')
 const evidenceRef={docId:d.docId,versionId:d.versionId,anchorId:'page-2'}
 const prepare=await post('draft/prepare',{docVersions:[{docId:d.docId,versionId:d.versionId}],templateId:'product-v1'})
 const did=prepare.draftId;assert.ok(did)
 const limit=Date.now()+4000;while(!pending.length&&Date.now()<limit)await new Promise(r=>setTimeout(r,10))
 assert.equal(pending[0].draftId,did);assert.match(pending[0].instruction,/controlled ingest/)
 const evidence=await call('pair_kb_lite_read_draft_source',{draftId:did,...evidenceRef});assert.match(evidence.snippet,/2\.35 mm/)
 const note=['---','title: "IrisTray X slot specification"','type: concept','description: "Synthetic native scope sample"','status: stable','generated:','  by: "synthetic-host-fixture"','  at: "2026-12-25T00:00:00Z"','x-pair-product:','  product: "IrisTray"','  variant: "X"','  topic: "Requirement"','  conditions: "22 degrees C"','sources:','  - id: evidence-1','    resource: "/raw/'+d.docId+'/'+d.versionId+'.md"','x-pair-evidence:','  - docId: "'+d.docId+'"','    versionId: "'+d.versionId+'"','    anchorId: "page-2"','---','','# IrisTray X slot specification','','Synthetic fixture: current SR-08 limit is 2.35 mm.',''].join('\n')
 await call('pair_kb_lite_submit_draft',{draftId:did,pages:[{path:'wiki/concepts/slot.md',markdown:note}]})
 const preview=await post('draft/preview',{draftId:did});assert.equal(preview.canApprove,true,JSON.stringify(preview.findings))
 const stateBefore=await get('state')
 assert.ok(preview.changes.some(x=>x.path==='wiki/concepts/slot.md'))
 assert.equal(toolDefs.has('pair_kb_lite_approve'),false)
 const published=await post('draft/approve',{draftId:did,reviewDigest:preview.reviewDigest});assert.notEqual(published.vault.snapshotId,stateBefore.vault.snapshotId)
 const search=await post('wiki/rpc',{rpc:{jsonrpc:'2.0',id:3,method:'tools/call',params:{name:'kc_query_vault',arguments:{query:'IrisTray X slot specification'}}}})
 assert.equal(search.rpc.result.structuredContent.results[0].rel_path,'wiki/concepts/slot.md')
 const ev=await post('evidence/resolve',evidenceRef);assert.equal(ev.locator.page,2);assert.match(ev.snippet,/2\.35 mm/)
 const openScope=await get('scope');const originalResponse=await fetch(endpoint+'evidence/open',{method:'POST',headers:common,body:JSON.stringify({...evidenceRef,ifScope:openScope.scope,expectedVaultId:openScope.selectedVaultId})})
 assert.equal(originalResponse.status,200);assert.equal(createHash('sha256').update(Buffer.from(await originalResponse.arrayBuffer())).digest('hex'),ev.sourceSha256)
 const g=await post('graph',{});assert.ok(g.nodes>0);assert.match(g.html,/IrisTray/)
 await post('revoke',{});assert.equal((await fetch(endpoint+'graph',{method:'POST',headers:common,body:JSON.stringify({ifScope:openScope.scope,expectedVaultId:openScope.selectedVaultId})})).status,403)
 await fiber.dispose();assert.equal((await fetch(endpoint+'state',{headers:common})).status,404)
 await service.close()
})
