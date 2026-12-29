import test from 'node:test'
import assert from 'node:assert/strict'
import {mkdtemp,rm,readFile,readdir} from 'node:fs/promises'
import {tmpdir} from 'node:os'
import {join} from 'node:path'
import {createLiteService} from '../host/lite-service.mjs'
import {createLiteRoute} from '../host/lite-route.mjs'
import {createServer} from 'node:http'
const owner={principal:'user-one',project:'project-one',session:'session-one',task:'task-one',grantGeneration:'g1'}
async function stage(t,{preSubmit=async()=>{},creationWarnings=[],afterCreate=()=>{}}={}){
  const root=await mkdtemp(join(tmpdir(),'pair-lite-host-fixture-'))
  t.after(()=>rm(root,{recursive:true,force:true}))
  const browser={},agent={},foreign={}
  const authority=new AbortController(),otherAuthority=new AbortController()
  const scopes=new Map([[browser,{...owner,signal:authority.signal}],[agent,{...owner,signal:authority.signal}],[foreign,{...owner,principal:'user-other',signal:otherAuthority.signal}]])
  const rows=new Map(),all=[],reads={count:0},modelHandoffs=[],approved=[]
  let n=0, human=true
  const handles=(entry)=>{
    const listEntry=()=>({id:entry.id,label:entry.label,generation:String(entry.generation),snapshotId:'snapshot-'+entry.generation,
      documents:[...entry.docs],activeDrafts:[...entry.drafts.keys()].map(draftId=>({draftId,status:entry.drafts.get(draftId)}))})
    return {id:entry.id,getState:async()=>listEntry(),publishedView:async()=>({root,snapshotId:'snapshot-'+entry.generation}),
      importFile:async({authorizedPath,fileName,guard})=>{await guard();const data=await readFile(authorizedPath);await guard();const out={docId:'doc-'+entry.docs.length,versionId:'v1',displayName:fileName,mime:'text/markdown',size:data.length,parseState:'ready'};entry.docs.push({docId:out.docId,title:fileName,activeVersionId:out.versionId,versions:[out]});return out},
      prepareDraft:async({docVersions,guard})=>{await guard();const draftId='draft-'+(++n);entry.drafts.set(draftId,'waiting-agent');return {draftId,stageRoot:'/never-in-ui',agentInstruction:'compile synthetic fixture',docVersions}},
      listDraftSources:async ({draftId:did})=>[{draftId:did,docId:'doc-0',versionId:'v1'}],
      readDraftSource:async()=>({text:'synthetic only'}),submitDraft:async({draftId,pages,guard})=>{await preSubmit(draftId);await guard();entry.drafts.set(draftId,'review');return {draftId,pages:pages.length}},
      previewDraft:async ({draftId:did})=>({draftId:did,reviewDigest:'a'.repeat(64),baseGeneration:entry.generation,changes:[],findings:[],canApprove:entry.drafts.get(did)==='review'}),
      approveDraft:async({draftId,reviewDigest,reviewer,guard})=>{await guard();assert.equal(reviewDigest,'a'.repeat(64));assert.equal(entry.drafts.get(draftId),'review');approved.push({draftId,reviewer});entry.drafts.delete(draftId);entry.generation++;return {approved:true}},
      rejectDraft:async ({draftId:did})=>{entry.drafts.delete(did)},
      history:async()=>[{snapshotId:'snapshot-'+entry.generation}],
      prepareRestore:async()=>{const draftId='restore-'+(++n);entry.drafts.set(draftId,'review');return {draftId}},
      resolveEvidence:async({docId,versionId,anchorId,guard})=>{await guard();return {docId,versionId,anchorId,locatorType:'line',locator:2,locatorQuality:'exact',displayName:'Synthetic',snippet:'proof',sourceSha256:'b'.repeat(64)}},
      openEvidence:async({guard})=>{await guard();return {bytes:Buffer.from('proof'),mediaType:'text/plain'}}}
  }
  const registry={
    listVaults:async({principal,project})=>all.filter(x=>x.principal===principal&&x.project===project).map(x=>({id:x.id,label:x.label})),
    createVault:async({vaultId,label,principal,project,guard})=>{await guard();const row={id:vaultId,label,principal,project,generation:1,docs:[],drafts:new Map()};rows.set(vaultId,row);all.push(row);afterCreate(authority);return {...handles(row),creationWarnings}},
    getVault:async({vaultId,principal,project})=>{const x=rows.get(vaultId);if(!x||x.principal!==principal||x.project!==project)throw Object.assign(new Error(),{code:'NOT_AUTHORIZED'});return handles(x)}
  }
  let readerClosed=0
  const service=createLiteService({registry,python:process.platform==='win32'?'C:\\fixture\\python.exe':'/fixture/python',upstream:root,
    platformCapabilities:{wikiRead:true,rawRead:true,ingest:true,review:true},tempRoot:root,resolveUiScope:ref=>ref===agent?null:scopes.get(ref),
    resolveAgentScope:ref=>ref===agent?scopes.get(ref):null,
    humanCapabilities:()=>({canApprove:true,canReject:true,canRestore:true}),humanApproval:async ({authority})=>human&&authority.principal==='user-one',authorizeSourceRead:async ({authority})=>authority.principal==='user-one',requestAgentBuild:async x=>{await x.bindAgent(agent);modelHandoffs.push(x.draftId)},
    makeReader:()=>{reads.count++;return {select:async()=>{},request:async()=>({result:{ok:true}}),graph:async()=>({nodes:1,edges:0,html:'synthetic'}),close:async()=>{readerClosed++}}}})
  t.after(()=>service.close())
  return {service,browser,agent,foreign,authority,otherAuthority,scopes,root,modelHandoffs,approved,reads,
    closedReaders:()=>readerClosed,denyHuman:()=>{human=false}}
}

test('scope-aware Host contract: create, real upload staging, draft handed to authorized Agent, approval only by verified human UI, snapshot reader changes',async t=>{
 const {service,browser,agent,foreign,root,modelHandoffs,approved,reads,closedReaders,denyHuman}=await stage(t)
 assert.deepEqual((await service.state(browser)).catalog,[])
 const first=await service.create(browser,{label:'Fixture one'})
 assert.ok(first.selectedVaultId);assert.equal(first.catalog.length,1)
 const second=await service.create(browser,{label:'Fixture two'})
 assert.equal(second.catalog.length,2);assert.notEqual(first.selectedVaultId,second.selectedVaultId)
 assert.deepEqual((await service.state(foreign)).catalog,[]);await assert.rejects(service.select(foreign,{vaultId:first.selectedVaultId}),{code:'NOT_AUTHORIZED'})
 await service.select(browser,{vaultId:first.selectedVaultId})
 const imported=await service.importDocument(browser,{fileName:'Evidence.md',bytes:Buffer.from('synthetic source')})
 assert.equal(imported.displayName,'Evidence.md');assert.deepEqual(await readdir(root),[])
 const d=await service.prepare(browser,{docVersions:[{docId:imported.docId,versionId:imported.versionId}]})
 assert.ok(d.draftId);assert.equal(d.stageRoot,undefined)
 const deadline=Date.now()+500;while(!modelHandoffs.length&&Date.now()<deadline)await new Promise(r=>setTimeout(r,2));assert.deepEqual(modelHandoffs,[d.draftId])
 assert.equal((await service.preview(browser,{draftId:d.draftId})).canApprove,false)
 await service.agentCall(agent,'pair_kb_lite_submit_draft',{draftId:d.draftId,pages:[{path:'wiki/gauge.md',markdown:'# Test'}]})
 assert.equal((await service.preview(browser,{draftId:d.draftId})).canApprove,true)
 await assert.rejects(service.agentCall(agent,'pair_kb_lite_approve',{draftId:d.draftId,reviewDigest:'a'.repeat(64)}),{code:'TOOL_NOT_AVAILABLE'})
 await service.graph(browser);assert.equal(reads.count,1)
 const published=await service.approve(browser,{draftId:d.draftId,reviewDigest:'a'.repeat(64)})
 assert.equal(published.vault.snapshotId,'snapshot-2');assert.equal(approved.length,1);assert.equal(closedReaders(),1)
 await service.graph(browser);assert.equal(reads.count,2)
 const ev=await service.evidence(browser,{docId:imported.docId,versionId:imported.versionId,anchorId:'line-2'})
 assert.equal(ev.locatorQuality,'exact');assert.equal(ev.locator,2)
 const restore=await service.restore(browser,{snapshotId:'snapshot-1'});denyHuman()
 await assert.rejects(service.approve(browser,{draftId:restore.draftId,reviewDigest:'a'.repeat(64)}),{code:'HUMAN_APPROVAL_REQUIRED'})
 await service.revoke(browser)
 await assert.rejects(service.graph(browser),{code:'VAULT_NOT_SELECTED'})
 assert.equal(closedReaders(),2)
})

test('create preserves only known post-commit warning codes on its receipt',async t=>{
 const warning='COMMIT_DURABILITY_UNCONFIRMED'
 const {service,browser}=await stage(t,{creationWarnings:[warning,'fixture/private/path',warning]})
 const result=await service.create(browser,{label:'Synthetic committed library'})
 assert.equal(result.committed,true);assert.ok(result.selectedVaultId)
 assert.deepEqual(result.warnings,[warning]);assert.doesNotMatch(JSON.stringify(result),/fixture\/private\/path/)
 const catalog=await service.state(browser);assert.equal(catalog.catalog.length,1)
})

test('selection lost after create returns no vault record or private metadata',async t=>{
 const {service,browser}=await stage(t,{creationWarnings:['COMMIT_BOUNDARY_RECEIPT_WARNING','synthetic private detail'],afterCreate:controller=>controller.abort()})
 const result=await service.create(browser,{label:'Synthetic committed library'})
 assert.deepEqual(result,{committed:true,scopeCurrent:false,warnings:['COMMIT_BOUNDARY_RECEIPT_WARNING']})
})

test('normal selected task change/closure discards task content and source selection',async t=>{
 const {service,browser,authority,scopes}=await stage(t)
 await service.create(browser,{label:'Fixture'});await service.graph(browser)
 const newAuthority=new AbortController();scopes.set(browser,{...owner,task:'task-two',grantGeneration:'g2',signal:newAuthority.signal});authority.abort()
 const st=await service.state(browser);assert.equal(st.selectedVaultId,null)
 await assert.rejects(service.graph(browser),{code:'VAULT_NOT_SELECTED'})
 await service.close();await assert.rejects(service.state(browser),{code:'SCOPE_REQUIRED'})
})

test('native-compatible HTTP adapter passes authenticated same-origin upload and read state; generic wrong caller is refused',async t=>{
 const {service,browser}=await stage(t)
 let origin;const route=createLiteRoute(service,()=>origin)
 const srv=createServer((req,res)=>route.handler(req,res,req.headers['x-fixture-actor']==='fixture'?browser:undefined))
 await new Promise(resolve=>srv.listen(0,'127.0.0.1',resolve));origin='http://127.0.0.1:'+srv.address().port
 t.after(()=>new Promise(resolve=>srv.close(resolve)))
 const api=origin+'/api/pair-kc/v1/'
 const headers={'x-fixture-actor':'fixture',origin,'x-pair-kc':'1','content-type':'application/json'}
 const post=async(path,data)=>{const s=await (await fetch(api+'scope',{headers})).json();return fetch(api+path,{method:'POST',headers,body:JSON.stringify({...data,ifScope:s.scope,expectedVaultId:s.selectedVaultId})})}
 assert.equal((await fetch(api+'state')).status,403)
 assert.equal((await fetch(api+'state',{headers})).status,200)
 let x=await post('create',{label:'Fixture via route'});assert.equal(x.status,200)
 const expected=await (await fetch(api+'scope',{headers})).json();x=await fetch(api+'documents/import',{method:'POST',headers:{...headers,'content-type':'application/octet-stream','x-pair-kc-filename':encodeURIComponent('Synthetic.md'),'x-pair-kc-expected-vault':expected.selectedVaultId,'x-pair-kc-if-scope':encodeURIComponent(JSON.stringify(expected.scope))},body:Buffer.from('# Test')})
 assert.equal(x.status,200);assert.equal((await x.json()).displayName,'Synthetic.md')
 assert.equal((await post('graph',{})).status,200)
 const ev=await post('evidence/open',{docId:'doc-0',versionId:'v1',anchorId:'anchor-1'});assert.equal(ev.status,200);assert.equal(await ev.text(),'proof')
})

test('Agent tools are mounted only on the bound Agent context and never contain a human approval tool',async ()=>{
 const {installLiteAgentTools}=await import('../host/lite-cordis.mjs')
 const defs=new Map(),agent={ctx:{tools:{register(def){defs.set(def.name,def);return ()=>defs.delete(def.name)}}}},calls=[]
 const stop=installLiteAgentTools({agent,defineTool:x=>x,service:{agentCall:async (...a)=>{calls.push(a[1]);return {ok:true}}}})
 assert.equal(defs.size,9);assert.equal([...defs.keys()].some(k=>/approve|publish/.test(k)),false)
 const query=defs.get('kc_query_vault'),signal=new AbortController().signal
 await assert.rejects(query.execute({query:'x'},{agent:{},signal}),{code:'SCOPE_REQUIRED'})
 assert.deepEqual(await query.execute({query:'x'},{agent,signal}),{ok:true})
 assert.deepEqual(calls,['kc_query_vault']);stop();assert.equal(defs.size,0)
 await assert.rejects(query.execute({query:'x'},{agent,signal}),{code:'SCOPE_REQUIRED'})
})


test('Agent submit retries only pre-write VAULT_BUSY on the same draft and stops on cancellation',async t=>{
 let attempts=[], mode='once', firstBusy
 const busy=()=>Object.assign(new Error('writer busy'),{code:'VAULT_BUSY'})
 const fixture=await stage(t,{preSubmit:async draftId=>{
  attempts.push(draftId)
  if(mode==='once'&&attempts.length===1)throw busy()
  if(mode==='always'){firstBusy?.();throw busy()}
  if(mode==='uncertain')throw Object.assign(new Error('unknown outcome'),{code:'UNKNOWN_WRITE'})
 }})
 const {service,browser,agent,modelHandoffs}=fixture
 await service.create(browser,{label:'Synthetic retry'})
 const imported=await service.importDocument(browser,{fileName:'Evidence.md',bytes:Buffer.from('synthetic source')})
 const prepare=async()=>{
  const d=await service.prepare(browser,{docVersions:[{docId:imported.docId,versionId:imported.versionId}]})
  const until=Date.now()+500
  while(!modelHandoffs.includes(d.draftId)&&Date.now()<until)await new Promise(r=>setTimeout(r,2))
  assert.ok(modelHandoffs.includes(d.draftId));return d
 }
 const args=d=>({draftId:d.draftId,pages:[{path:'wiki/gauge.md',markdown:'# Test'}]})
 const first=await prepare()
 const concurrent=service.agentCall(agent,'pair_kb_lite_submit_draft',args(first))
 await service.preview(browser,{draftId:first.draftId})
 await concurrent
 assert.deepEqual(attempts,[first.draftId,first.draftId])
 assert.equal((await service.preview(browser,{draftId:first.draftId})).canApprove,true)
 const second=await prepare();mode='always';attempts=[]
 const cancelled=new AbortController(), started=new Promise(r=>{firstBusy=r})
 const pending=service.agentCall(agent,'pair_kb_lite_submit_draft',args(second),cancelled.signal)
 const rejected=assert.rejects(pending)
 await started;cancelled.abort();await rejected
 assert.deepEqual(attempts,[second.draftId])
 assert.equal((await service.preview(browser,{draftId:second.draftId})).canApprove,false)
 const third=await prepare();mode='uncertain';attempts=[]
 await assert.rejects(service.agentCall(agent,'pair_kb_lite_submit_draft',args(third)),{code:'UNKNOWN_WRITE'})
 assert.deepEqual(attempts,[third.draftId])
 assert.equal((await service.preview(browser,{draftId:third.draftId})).canApprove,false)
})
