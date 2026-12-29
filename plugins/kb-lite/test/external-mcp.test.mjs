import test from 'node:test'
import assert from 'node:assert/strict'
import {join} from 'node:path'
import {tmpdir} from 'node:os'
import {mkdtemp,realpath,mkdir,rm} from 'node:fs/promises'
import {createHash} from 'node:crypto'
import {createInterface} from 'node:readline'
import {execFileSync} from 'node:child_process'
import {fileURLToPath} from 'node:url'
import {createRegistry} from '../core/registry.mjs'
import {createLiteService} from '../host/lite-service.mjs'
import {createExternalMcpDispatcher,spawnScopedExternalMcp} from '../host/external-mcp.mjs'
const python=process.env.PAIR_KC_PYTHON,upstream=process.env.PAIR_KC_UPSTREAM
const enabled={skip:!python||!upstream,timeout:120000}
const hash=b=>createHash('sha256').update(b).digest('hex')
const v=d=>({docId:d.docId,versionId:d.versionId})
const ref=d=>({...v(d),anchorId:'l-1-2'})
const note=(title,refs,body)=>['---','title: '+JSON.stringify(title),'type: concept','description: '+JSON.stringify(title),'status: stable',
'generated:','  by: "external-mcp-synthetic-editor"','  at: "2026-12-25T00:00:00Z"','sources:',...refs.flatMap((r,i)=>['  - id: evidence-'+i,'    resource: "/raw/'+r.docId+'/'+r.versionId+'.md"']),
'x-pair-evidence:',...refs.flatMap(r=>['  - docId: '+JSON.stringify(r.docId),'    versionId: '+JSON.stringify(r.versionId),'    anchorId: '+JSON.stringify(r.anchorId)]),'---','','# '+title,'',body,''].join('\n')
function client(transport){
  let sequence=0
  const waiting=new Map()
  const lines=createInterface({input:transport.stdout,crlfDelay:Infinity})
  lines.on('line',line=>{
    const r=JSON.parse(line),p=waiting.get(r.id)
    if(p){waiting.delete(r.id);clearTimeout(p.timer);p.resolve(r)}
  })
  void transport.exited.then(()=>{for(const [k,p] of waiting){clearTimeout(p.timer);p.reject(Error('stdio closed'));waiting.delete(k)}})
  const req=(method,params={})=>new Promise((resolve,reject)=>{
    const id=++sequence,timer=setTimeout(()=>{waiting.delete(id);reject(Error('MCP response timeout'))},15000)
    waiting.set(id,{resolve,reject,timer});transport.stdin.write(JSON.stringify({jsonrpc:'2.0',id,method,params})+'\n',e=>{if(e){clearTimeout(timer);waiting.delete(id);reject(e)}})
  })
  const notify=(method,params={})=>transport.stdin.write(JSON.stringify({jsonrpc:'2.0',method,params})+'\n')
  return {req,notify,async start(){const h=await req('initialize',{protocolVersion:'2025-06-18',capabilities:{},clientInfo:{name:'synthetic-stdio-client',version:'1'}});assert.equal(h.result?.protocolVersion,'2025-06-18',JSON.stringify(h));notify('notifications/initialized');return req('tools/list')},
   async call(name,arguments_={}){const r=await req('tools/call',{name,arguments:arguments_});assert.ok(r.result,JSON.stringify(r));return r.result},
   close:async()=>{await transport.close();lines.close()}}
}
const payload=r=>{assert.notEqual(r.isError,true,JSON.stringify(r));return r.structuredContent??JSON.parse(r.content[0].text)}
const denied=r=>assert.equal(r.isError,true,JSON.stringify(r))
test('Direct standalone command refuses absent inherited native Host IPC; no arbitrary CLI root arguments',()=>{
 const script=fileURLToPath(new URL('../scripts/lite-mcp.mjs',import.meta.url))
 try{execFileSync(process.execPath,[script],{encoding:'utf8',stdio:['ignore','pipe','pipe']});assert.fail('standalone command must fail closed')}
 catch(e){assert.equal(e.status,2);assert.equal(e.stdout,'');assert.match(e.stderr,/authorized native Host connection/)}
})
test('Actual stdio handshake and scoped KC/Core read/citation, picked import, external draft-only proposal, native human approval, changed scope denial and unload',enabled,async t=>{
 const root=await realpath(await mkdtemp(join(tmpdir(),'pair-kc-external-synthetic-')));t.after(()=>rm(root,{recursive:true,force:true}))
 const dataRoot=join(root,'data'),tempRoot=join(root,'jobs');await mkdir(dataRoot);await mkdir(tempRoot)
 const registry=await createRegistry({dataRoot,python,upstream})
 const peer={},agent={},life=new AbortController()
 const scope={principal:'synthetic-owner',project:'synthetic-project',session:'external-session',task:'external-task',grantGeneration:'grant-current',turnId:'turn-current',signal:life.signal}
 const bound=[]
 let allowedExternalGrant=null
 const service=createLiteService({registry,python,upstream,tempRoot,platformCapabilities:{wikiRead:true,rawRead:true,ingest:true,review:true},
  p1Capabilities:{documentBinding:true,listAvailableDocuments:true},resolveUiScope:p=>p===peer?scope:null,
  resolveAgentScope:a=>a===agent?scope:null,humanApproval:({peer:p})=>p===peer,humanCapabilities:()=>({canApprove:true,canReject:true}),
  authorizeSourceRead:async ({actor})=>actor===peer||actor===agent,
  authorizeExternalAgent:async input=>allowedExternalGrant!==null&&input.grantId===allowedExternalGrant&&input.agent===agent&&input.peer===peer,
  requestAgentBuild:async ({draftId,bindAgent})=>{await bindAgent(agent);bound.push(draftId)}})
 const clients=[];t.after(async()=>{for(const c of clients)await c.close();await service.close()})
 let state=await service.create(peer,{label:'Synthetic external vault',templateId:'general-v1'}),vaultId=state.selectedVaultId
 const originalA=Buffer.from('Neutral fixture A\nAlpha calibration limit 2.35 mm.\n')
 const a=await service.importDocument(peer,{fileName:'a.md',bytes:originalA})
 const b=await service.importDocument(peer,{fileName:'b.md',bytes:Buffer.from('Neutral fixture B\nBravo independent requirement 7 mm.\n')})
 const seed=await service.prepare(peer,{docVersions:[v(a),v(b)]})
 for(let i=0;i<300&&!bound.includes(seed.draftId);i++)await new Promise(r=>setTimeout(r,10))
 assert.ok(bound.includes(seed.draftId))
 await service.agentCall(agent,'pair_kb_lite_submit_draft',{draftId:seed.draftId,pages:[
  {path:'wiki/concepts/alpha.md',markdown:note('Alpha calibration',[ref(a)],'Alpha calibration limit 2.35 mm.')},
  {path:'wiki/concepts/bravo.md',markdown:note('Bravo requirement',[ref(b)],'Bravo independent requirement 7 mm.')} ]})
 const p=await service.preview(peer,{draftId:seed.draftId});assert.equal(p.canApprove,true,JSON.stringify(p.findings))
 const approved=await service.approve(peer,{draftId:seed.draftId,reviewDigest:p.reviewDigest});assert.ok(approved.committed)
 state=await service.state(peer)
 await service.selectDocuments(peer,{mode:'documents',docVersions:[v(a)],ifScope:state.scope,expectedVaultId:vaultId})
 state=await service.state(peer)
 const snapshotId=state.vault.snapshotId,seen=[]
 const makeGrant=(gid,extra={})=>{
   const controller=new AbortController()
   const grant={grantId:gid,principal:scope.principal,scope:state.scope,vaultId,snapshotId:state.vault.snapshotId,docVersions:state.effectiveDocVersions,rights:{read:true,evidence:true},expiresAt:Date.now()+300000,signal:controller.signal,...extra}
   const validateGrant=async x=>{seen.push([x.grantId,x.toolName,x.phase]);return !controller.signal.aborted&&x.grantId===gid&&x.peer===peer&&x.agent===agent&&x.vaultId===vaultId}
   return {controller,grant,validateGrant}
 }
 assert.throws(()=>createExternalMcpDispatcher({service,peer,agent}),{code:'EXTERNAL_GRANT_REQUIRED'})
 const mismatched=makeGrant('whole-library-false',{docVersions:[v(a),v(b)]})
 const direct=createExternalMcpDispatcher({service,peer,agent,...mismatched})
 assert.equal((await direct.dispatch({jsonrpc:'2.0',id:1,method:'initialize',params:{protocolVersion:'2025-06-18'}})).error.message,'EXTERNAL_SCOPE_MISMATCH')
 direct.close()
 const picked=Buffer.from('Human selection: prepared original C.\nNo automatic knowledge claims.\n')
 const pickup=makeGrant('read-and-import',{rights:{read:true,evidence:true,import:true},imports:[{receiptId:'picked-c',fileName:'c.md',bytes:picked,sha256:hash(picked)}]})
 const c=client(spawnScopedExternalMcp({service,peer,agent,...pickup}));clients.push(c)
 assert.throws(()=>createExternalMcpDispatcher({service,peer,agent,...pickup}),{code:'EXTERNAL_GRANT_REQUIRED'})
 const list=await c.start(),names=list.result.tools.map(x=>x.name)
 assert.ok(names.includes('kc_query_vault')&&names.includes('pair_kb_lite_evidence')&&names.includes('pair_kb_lite_import_selected'))
 assert.equal(names.some(x=>/approve|publish|revoke|selectLibrary|filesystem/.test(x)),false)
 const resources=(await c.req('resources/list')).result.resources;assert.deepEqual(resources.map(x=>x.uri),['okf://vault/index.md'])
 const index=(await c.req('resources/read',{uri:resources[0].uri})).result.contents[0];assert.match(index.text,/alpha\.md|alpha/);assert.doesNotMatch(index.text,/bravo/i);assert.equal(index.mimeType,'text/markdown')
 assert.equal((await c.req('resources/read',{uri:'okf://vault/purpose.md'})).error.code,-32602)
 const info=payload(await c.call('pair_kb_lite_scope'));assert.equal(info.snapshotId,snapshotId);assert.deepEqual(info.docVersions,[v(a)]);assert.deepEqual(info.template,{templateId:'general-v1',version:1})
 const notes=payload(await c.call('kc_list_notes')).notes.filter(n=>n.path.startsWith('wiki/'))
 assert.deepEqual(notes.map(x=>x.path),['wiki/concepts/alpha.md'])
 const hits=payload(await c.call('kc_query_vault',{query:'Alpha calibration',limit:8,expand_hops:0}))
 assert.ok(hits.results.some(x=>(x.path??x.rel_path).includes('alpha.md')))
 assert.equal(payload(await c.call('kc_query_vault',{query:'Bravo independent requirement'})).results.length,0)
 const n=payload(await c.call('kc_read_note',{path:'wiki/concepts/alpha.md'}));assert.match(n.content??n.markdown,/2\.35 mm/)
 assert.equal(n.frontmatter['x-pair-evidence'][0].docId,a.docId)
 const evidence=payload(await c.call('pair_kb_lite_evidence',ref(a)));assert.equal(evidence.sourceSha256,hash(originalA));assert.match(evidence.snippet,/2\.35 mm/)
 denied(await c.call('pair_kb_lite_evidence',ref(b)))
 denied(await c.call('kc_read_note',{path:'wiki/concepts/bravo.md'}))
 const graph=payload(await c.call('kc_get_graph_summary'));assert.ok(!JSON.stringify(graph).includes('bravo.md'))
 const lint=payload(await c.call('kc_lint_vault'));assert.ok(lint)
 denied(await c.call('pair_kb_lite_import_selected',{receiptId:'picked-c',fileName:'different.md'}))
 const imported=payload(await c.call('pair_kb_lite_import_selected',{receiptId:'picked-c'}));assert.equal(imported.committed,true)
 assert.equal(imported.sha256,hash(picked))
 denied(await c.call('pair_kb_lite_import_selected',{receiptId:'picked-c'}))
 const original=await registry.getVault({vaultId,principal:scope.principal,project:scope.project})
 assert.equal((await original.listDocuments()).length,3)
 assert.equal((await original.openEvidence({...v(imported),anchorId:'file'})).bytes.equals(picked),true)
 assert.equal((await original.publishedView()).snapshotId,snapshotId)
 denied(await c.call('pair_kb_lite_evidence',{...v(imported),anchorId:'file'}))
 assert.deepEqual(payload(await c.call('pair_kb_lite_scope')).docVersions,[v(a)])
 await c.close()
 // A permission loss after the native commit must produce only an honest
 // minimal receipt, not leaked doc details or fabricated rollback/retry.
 const another=Buffer.from('Second explicitly picked original, receipt test.\n')
 const afterConsent=makeGrant('after-commit-retired',{rights:{import:true},imports:[{receiptId:'picked-d',fileName:'d.md',bytes:another,sha256:hash(another)}]})
 const retainedTransport=spawnScopedExternalMcp({service,peer,agent,...afterConsent,validateGrant:async x=>x.toolName==='pair_kb_lite_import_selected'&&x.phase==='after'?false:afterConsent.validateGrant(x)})
 const retained=client(retainedTransport);clients.push(retained)
 await retained.start()
 assert.deepEqual(payload(await retained.call('pair_kb_lite_import_selected',{receiptId:'picked-d'})),{committed:true,scopeCurrent:false})
 await retainedTransport.exited // actual stale child retired after minimal receipt
 assert.ok((await original.listDocuments()).some(d=>d.versions.some(v=>v.sha256===hash(another))))
 await retained.close()
 // On 5612888 the real Host prepares and binds a synthetic external actor in
 // the existing handoff. On the revised native composition use the actual new
 // trusted prepareExternalDraft hook instead; no test-only public route.
 state=await service.state(peer)
 let draftId,proposal,proposalTransport
 const hasPrepare=typeof service.prepareExternalDraft==='function'
 if(hasPrepare){
   allowedExternalGrant='external-prepare'
   const draftGrant=makeGrant(allowedExternalGrant,{rights:{read:true,evidence:true,draft:true,prepare:true},prepareDocVersions:[v(a)]})
   proposalTransport=spawnScopedExternalMcp({service,peer,agent,...draftGrant});proposal=client(proposalTransport);clients.push(proposal)
   assert.ok((await proposal.start()).result.tools.some(x=>x.name==='pair_kb_lite_prepare_draft'))
   const oldHanded=bound.length
   const prep=payload(await proposal.call('pair_kb_lite_prepare_draft'));assert.equal(prep.draftCommitted,true);draftId=prep.draftId
   assert.equal(bound.length,oldHanded);assert.match(prep.agentInstruction,/PAIR KB Lite controlled ingest/)
   denied(await proposal.call('pair_kb_lite_prepare_draft'))
 }else{
   const prep=await service.prepare(peer,{docVersions:[v(a)],ifScope:state.scope,expectedVaultId:vaultId})
   draftId=prep.draftId
   for(let i=0;i<300&&!bound.includes(draftId);i++)await new Promise(r=>setTimeout(r,10))
   assert.ok(bound.includes(draftId));state=await service.state(peer)
   const draftGrant=makeGrant('native-prebound-draft',{rights:{read:true,evidence:true,draft:true},drafts:[{draftId,docVersions:[v(a)]}]})
   proposalTransport=spawnScopedExternalMcp({service,peer,agent,...draftGrant});proposal=client(proposalTransport);clients.push(proposal)
   await proposal.start()
 }
 const ds=payload(await proposal.call('pair_kb_lite_list_draft_sources',{draftId}));assert.deepEqual((ds.items??ds).map(v),[v(a)])
 const source=payload(await proposal.call('pair_kb_lite_read_draft_source',{draftId,...ref(a)}));assert.match(source.snippet,/2\.35 mm/)
 denied(await proposal.call('pair_kb_lite_read_draft_source',{draftId,...ref(b)}))
 const draftPath='wiki/concepts/alpha-note.md'
 const submitted=payload(await proposal.call('pair_kb_lite_submit_draft',{draftId,pages:[{path:draftPath,markdown:note('Alpha note',[ref(a)],'The same selected Alpha limit remains 2.35 mm.')}]}))
 assert.equal(submitted.draftCommitted,true);assert.notEqual(submitted.committed,true)
 denied(await proposal.call('draft/approve',{draftId}))
 assert.equal((await original.publishedView()).snapshotId,snapshotId)
 assert.equal(payload(await proposal.call('kc_list_notes')).notes.some(x=>x.path===draftPath),false)
 const review=await service.preview(peer,{draftId,...{ifScope:state.scope,expectedVaultId:vaultId}});assert.equal(review.canApprove,true,JSON.stringify(review.findings))
 const native=await service.approve(peer,{draftId,reviewDigest:review.reviewDigest,ifScope:state.scope,expectedVaultId:vaultId});assert.equal(native.committed,true)
 denied(await proposal.call('kc_list_notes')) // exact old published snapshot grant cannot follow approval
 await proposalTransport.exited // retired without waiting for grant TTL
 await proposal.close()
 state=await service.state(peer);assert.notEqual(state.vault.snapshotId,snapshotId)
 const next=makeGrant('reissued-after-native-review')
 const freshTransport=spawnScopedExternalMcp({service,peer,agent,...next}),fresh=client(freshTransport);clients.push(fresh)
 await fresh.start()
 assert.equal(payload(await fresh.call('kc_list_notes')).notes.some(x=>x.path===draftPath),true)
 next.controller.abort();await freshTransport.exited
 await fresh.close()
 assert.ok(seen.some(x=>x[1]==='pair_kb_lite_submit_draft'&&x[2]==='after'))
 console.log(JSON.stringify({baseline:'5612888 core/native service',transport:'real stdio child / inherited IPC',prepareHook:hasPrepare?'actual explicit external draft hook':'actual native prebound draft (external prepare hook pending)',sourceHashesVerified:2,nativeHumanApproval:true,modelCalls:0,thirdPartyRequests:0}))
})
