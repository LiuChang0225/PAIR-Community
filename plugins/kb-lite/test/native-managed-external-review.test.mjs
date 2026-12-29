// Real Cordis + native HTTP + actual KC registry and one-use external stdio.
// Official stock MCP SDK is loaded only from a qualified local package fixture.
// All data and owner/session/workspace membership below are synthetic.
import test from 'node:test'
import assert from 'node:assert/strict'
import {createRequire} from 'node:module'
import {pathToFileURL,fileURLToPath} from 'node:url'
import {join} from 'node:path'
import {tmpdir} from 'node:os'
import {mkdtemp,realpath,rm,mkdir,readFile,access} from 'node:fs/promises'
import {createHash} from 'node:crypto'
import {stageKcLiteNativePlugin,verifyKcLiteNativeStage} from '../../../apps/pair-web/kb-lite-native.mjs'
import {loadPhysicalStockSdk} from '../../../qualification/windows-external-connector/stock-sdk.mjs'
const prefix=process.env.PAIR_LITE_NATIVE_PREFIX,python=process.env.PAIR_KC_PYTHON,upstream=process.env.PAIR_KC_UPSTREAM,stockRoot=process.env.PAIR_KC_STOCK_SDK_ROOT
const sha=bytes=>createHash('sha256').update(bytes).digest('hex')
test('actual native owner managed external build: durable candidate survives connector revoke, task closure and cold reopen; only explicit human review publishes',
 {skip:!prefix||!python||!upstream||!stockRoot||process.platform!=='darwin',timeout:120000},async t=>{
 const req=createRequire(join(prefix,'package.json')),{Context}=await import(pathToFileURL(req.resolve('@deepseek-ai/cordis'))),web=await import(pathToFileURL(req.resolve('@deepseek-ai/dsh-host-webserver')))
 const ctx=new Context(),temp=await realpath(await mkdtemp(join(process.env.PAIR_KB_UNIFIED_TEST_ROOT??tmpdir(),'pair-managed-external-review-')))
 const dataRoot=join(temp,'data');await mkdir(dataRoot)
 // Exercise the physically staged native package, including its exact pinned
 // vendor. Source-path loading would miss a packaging roster omission.
 const repo=fileURLToPath(new URL('../../../',import.meta.url)),stage=join(temp,'native-plugin')
 const staged=await stageKcLiteNativePlugin({root:repo,upstream:temp,outDir:stage,expose:false})
 assert.deepEqual(await verifyKcLiteNativeStage({sourceRoot:join(repo,'plugins/kb-lite'),stagedRoot:stage}),staged)
 const native=await import(pathToFileURL(join(stage,'host/pair-native-plugin.mjs')).href)
 const owner='fixture-owner',peer={id:'fixture-peer',ctx,principal:{kind:'owner'},interactions:'answer',signal:new AbortController().signal},session={id:'managed-external',header:{id:'managed-external',origin:'user'}},workspaces=new Map(),dirs=new Map()
 // External connector must not require or create an additional native model.
 ctx.provide('sessions',{get:id=>id===session.id?session:undefined});ctx.provide('agents',{get:()=>undefined})
 ctx.provide('workspaceRegistry',{get:id=>workspaces.get(id),list:()=>[...workspaces.values()],archivedSessionIds:[],environments:{mainDirectory:id=>dirs.get(id)},async create(path,title){const w={id:'managed-workspace',title,defaultEnvironmentId:'env-managed',sessionIds:[session.id],async setTitle(next){this.title=next}};workspaces.set(w.id,w);dirs.set(w.defaultEnvironmentId,path);return w}})
 ctx.provide('tools',{});ctx.on('webserver/authorize',()=>({kind:'allow',peer}))
 await ctx.plugin(web.WebServer??web.default,{host:'127.0.0.1',port:0,compression:'none'}).await()
 const config={personalMode:true,profileOwnerId:owner,unifiedProfileLibraries:true,dataRoot,python,upstream:staged.upstreamRoot,nativeModuleRoot:prefix,externalLocalConnectorQualified:true,externalLocalBuildQualified:true,platformCapabilities:{wikiRead:true,rawRead:true,ingest:true,review:true},p1Capabilities:{kcParity:true,context:true,documentBinding:true,projectBinding:true,taskBinding:true,listAvailableDocuments:true}}
 let fiber=ctx.plugin(native,config);await fiber.await()
 t.after(async()=>{await ctx.fiber.dispose();await rm(temp,{recursive:true,force:true})})
 const origin=ctx.webServer.getOrigin(),api=origin+'/api/pair-kc/v1/',manager={'x-pair-kc-surface':'library-manager'},task={'x-pair-kc-session':session.id}
 async function call(path,body,headers={}){const r=await fetch(api+path,body===undefined?{headers}:{method:'POST',headers:{origin,'x-pair-kc':'1','content-type':'application/json',...headers},body:JSON.stringify(body)});return {status:r.status,body:await r.json()}}
 async function ok(path,body,headers={}){const r=await call(path,body,headers);assert.equal(r.status,200,path+' '+JSON.stringify(r.body).slice(0,250));return r.body}
 const scopeOf=s=>({ifScope:s.scope,expectedVaultId:s.selectedVaultId}),mgr=()=>ok('state',undefined,manager)
 await ok('authority/bind',{manager:true});let m=await mgr();m=await ok('create',{...scopeOf(m),label:'Synthetic external managed library'},manager)
 const vaultId=m.selectedVaultId,original=Buffer.from('Synthetic managed external source\nLocal spacer clearance 2.75 mm.\n')
 const upload=await fetch(api+'documents/import',{method:'POST',headers:{origin,'x-pair-kc':'1',...manager,'content-type':'application/octet-stream','x-pair-kc-filename':'synthetic.md','x-pair-kc-expected-vault':vaultId,'x-pair-kc-if-scope':encodeURIComponent(JSON.stringify(m.scope))},body:original})
 assert.equal(upload.status,200);const d=await upload.json(),ref={docId:d.docId,versionId:d.versionId},source={...ref,anchorId:'l-1-2'}
 m=await mgr();const before=m.vault.snapshotId,baseSequence=m.sequence
 const managed=await ok('authority/managed-workspace',{...scopeOf(m),confirmed:true},manager)
 assert.equal(managed.workspaceId,'managed-workspace')
 await ok('authority/panel/bind',{...scopeOf(m),confirmed:true,sessionId:session.id,expectedSnapshotId:before,taskKind:'compile',docVersions:[ref]},manager)
 const state=await ok('state',undefined,task)
 const offered=await ok('authority/external/offer',{confirmed:true,purpose:'build',...scopeOf(state),expectedSnapshotId:state.vault.snapshotId,expectedTemplateId:state.vault.template.templateId,expectedTemplateVersion:state.vault.template.version,docVersions:[ref]},task)
 const stock=JSON.parse(await readFile(join(stockRoot,'pair-runtime-prototype.json'),'utf8')),{Client,StdioClientTransport}=await loadPhysicalStockSdk(stockRoot,stock)
 const client=new Client({name:'pair-managed-external-review-qa',version:'1.0.0'},{capabilities:{},supportedProtocolVersions:['2025-06-18'],versionNegotiation:{mode:'legacy'}})
 const transport=new StdioClientTransport({command:offered.commandConfig.command,args:offered.commandConfig.args,stderr:'pipe'});transport.stderr?.resume();t.after(()=>client.close().catch(()=>{}))
 const request=(method,params)=>client.request({method,...(params&&{params})},{signal:AbortSignal.timeout(15000)})
 const tool=async(name,args={})=>{const r=await request('tools/call',{name,arguments:args});assert.notEqual(r.isError,true,JSON.stringify(r).slice(0,250));return r.structuredContent??JSON.parse(r.content[0].text)}
 await client.connect(transport,{signal:AbortSignal.timeout(15000)});assert.equal(client.getNegotiatedProtocolVersion(),'2025-06-18')
 const names=(await request('tools/list')).tools.map(x=>x.name);assert.equal(names.length,11);assert(!names.some(x=>/approve|publish|import/.test(x)))
 const prep=await tool('pair_kb_lite_prepare_draft');assert(prep.draftCommitted)
 const draftId=prep.draftId,waiting=await mgr()
 const receipt=JSON.parse(await readFile(join(dataRoot,'managed-workspaces-v1',vaultId,'review-receipts',draftId+'.json'),'utf8'));assert.equal(receipt.kind,'prepared-managed-external-compile');assert.equal(receipt.externalGrantId,offered.grantId);assert.equal(receipt.draftId,draftId);assert.equal(receipt.sourceSessionId,session.id);assert.equal(receipt.baseSnapshotId,before);assert.deepEqual(receipt.docVersions,[ref])
 assert(waiting.sequence>baseSequence,'manager observes prepared external candidate')
 assert(waiting.vault.activeDrafts.some(x=>x.draftId===draftId&&x.managedTaskReview===true&&x.candidateReady===false))
 assert.notEqual((await call('draft/manager-review',{...scopeOf(waiting),draftId,confirmed:true},manager)).status,200)
 const read=await tool('pair_kb_lite_evidence',source);assert.equal(read.sourceSha256,sha(original));assert.match(read.snippet,/2\.75 mm/)
 const markdown=['---','title: Managed external evidence','type: concept','description: Synthetic fixture','status: stable','generated:','  by: fixture','  at: "2026-12-28T00:00:00Z"','sources:',`  - id: exact\n    resource: "/raw/${ref.docId}/${ref.versionId}.md"`,'x-pair-evidence:',`  - docId: ${ref.docId}\n    versionId: ${ref.versionId}\n    anchorId: ${source.anchorId}`,'---','','# Managed external evidence','Local spacer clearance 2.75 mm.',''].join('\n')
 const candidate=await tool('pair_kb_lite_submit_draft',{draftId,pages:[{path:'wiki/concepts/managed-external.md',markdown}]});assert(candidate.draftCommitted);assert(!candidate.committed)
 const pending=await mgr();assert(pending.sequence>waiting.sequence);assert.equal(pending.vault.snapshotId,before)
 assert(pending.vault.activeDrafts.some(x=>x.draftId===draftId&&x.managedTaskReview===true&&x.candidateReady===true&&x.sourceSessionId===session.id))
 const revoked=await ok('authority/external/revoke',{grantId:offered.grantId},task);assert(revoked.revoked&&revoked.cleanupOk)
 assert.equal((await ok('authority/external/status',undefined,task)).active,null)
 await assert.rejects(access(offered.commandConfig.args[1]));await assert.rejects(request('tools/list'));await client.close()
 await ok('authority/unbind',{},task);assert.notEqual((await call('scope',undefined,task)).status,200)
 assert.notEqual((await call('draft/preview',{...scopeOf(await mgr()),draftId},manager)).status,200)
 // Reopen the same actual profile without an external invitation or Session.
 await fiber.dispose();fiber=ctx.plugin(native,config);await fiber.await();await ok('authority/bind',{manager:true});m=await mgr();m=await ok('select',{...scopeOf(m),vaultId},manager)
 assert.equal(m.vault.snapshotId,before);assert(m.vault.activeDrafts.some(x=>x.draftId===draftId&&x.managedTaskReview===true&&x.candidateReady===true))
 const other=await ok('create',{...scopeOf(m),label:'Unrelated owner library'},manager);assert.notEqual((await call('draft/manager-review',{...scopeOf(other),draftId,confirmed:true},manager)).status,200)
 m=await ok('select',{...scopeOf(other),vaultId},manager)
 assert.notEqual((await call('draft/preview',{...scopeOf(m),draftId},manager)).status,200)
 const claimed=await ok('draft/manager-review',{...scopeOf(m),draftId,confirmed:true},manager);assert(claimed.reviewReady&&claimed.sourceSessionId===session.id)
 const preview=await ok('draft/preview',{...scopeOf(m),draftId},manager);assert(preview.canApprove,JSON.stringify(preview.findings))
 assert.notEqual((await call('draft/approve',{...scopeOf(m),draftId,reviewDigest:'a'.repeat(64)},manager)).status,200)
 assert((await ok('draft/approve',{...scopeOf(m),draftId,reviewDigest:preview.reviewDigest},manager)).committed)
 const published=await mgr();assert.notEqual(published.vault.snapshotId,before);assert(!published.vault.activeDrafts.some(x=>x.draftId===draftId))
 await fiber.dispose()
})
