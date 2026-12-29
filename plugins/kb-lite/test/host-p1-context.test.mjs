import test from 'node:test'
import assert from 'node:assert/strict'
import {join} from 'node:path'
import {tmpdir} from 'node:os'
import {mkdtemp,realpath,mkdir,rm} from 'node:fs/promises'
import {createHash} from 'node:crypto'
import {createServer} from 'node:http'
import {createLiteRoute} from '../host/lite-route.mjs'
import {createRegistry} from '../core/registry.mjs'
import {createLiteService} from '../host/lite-service.mjs'
import {createProjectBindingStore} from '../host/project-bindings.mjs'
const python=process.env.PAIR_KC_PYTHON,upstream=process.env.PAIR_KC_UPSTREAM
const fixture={skip:!python||!upstream}
const ref=(d)=>({docId:d.docId,versionId:d.versionId,anchorId:'l-1-2'})
const page=(title,refs,body)=>[
 '---','title: '+JSON.stringify(title),'type: concept','description: '+JSON.stringify(title),'status: stable','generated:','  by: "synthetic-p1-contract"','  at: "2026-12-25T00:00:00Z"','sources:',
 ...refs.flatMap((r,i)=>['  - id: evidence-'+i,'    resource: "/raw/'+r.docId+'/'+r.versionId+'.md"']),
 'x-pair-evidence:',...refs.flatMap(r=>['  - docId: '+JSON.stringify(r.docId),'    versionId: '+JSON.stringify(r.versionId),'    anchorId: '+JSON.stringify(r.anchorId)]),'---','','# '+title,'',body,''].join('\n')
test('P1 actual KC/Core task document scope and bounded evidence focus, verified citation receipt, persisted project binding; synthetic authority only',fixture,async t=>{
 const temp=await realpath(await mkdtemp(join(tmpdir(),'pair-lite-p1-')));t.after(()=>rm(temp,{recursive:true,force:true}))
 const dataRoot=join(temp,'data'),jobs=join(temp,'jobs');await mkdir(dataRoot);await mkdir(jobs)
 const registry=await createRegistry({dataRoot,python,upstream}),projectBindings=await createProjectBindingStore({dataRoot})
 const user={},agent={},other={}
 const life1=new AbortController(),life2=new AbortController()
 const scope={principal:'fixture-owner',project:'fixture-project',session:'session-one',task:'task-one',grantGeneration:'grant-one',turnId:'turn-one',signal:life1.signal}
 const otherScope={...scope,session:'session-two',task:'task-two',grantGeneration:'grant-two',signal:life2.signal}
 const signals=new Map([[user,scope],[agent,scope],[other,otherScope]])
 const pending=[]
 const service=createLiteService({registry,python,upstream,tempRoot:jobs,projectBindings,platformCapabilities:{wikiRead:true,rawRead:true,ingest:true,review:true},
  p1Capabilities:{context:true,projectBinding:true,taskBinding:true,documentBinding:true,listAvailableDocuments:true,templateEdit:true,manualEdit:true,impact:true},
  resolveUiScope:p=>p!==agent?signals.get(p):null,resolveAgentScope:a=>a===agent?scope:null,
  humanCapabilities:()=>({canApprove:true,canReject:true,canRestore:true}),
  humanApproval:({peer})=>peer===user||peer===other,authorizeProjectBinding:async ({actor})=>actor===user,
  authorizeSourceRead:async ({authority})=>authority.principal==='fixture-owner',
  requestAgentBuild:async ({draftId,bindAgent})=>{await bindAgent(agent);pending.push(draftId)},
  verifyCitation:async ({proof,agent:a})=>a===agent&&proof?.type==='fixture-verified-citation'?{turnId:'turn-one',callId:'call-1',ref:proof.ref,notePath:proof.notePath}:null
 }); t.after(()=>service.close())
 const st=()=>service.state(user), call=(name,args,callId='call-1')=>service.agentCall(agent,name,args,life1.signal,{callId})
 const s1=await service.create(user,{label:'P1 synthetic',templateId:'general-v1'}),vaultId=s1.selectedVaultId
 const a=await service.importDocument(user,{fileName:'A.md',bytes:Buffer.from('alpha-widget\\nCalibration A\\n'.replaceAll('\\n','\n'))})
 const b=await service.importDocument(user,{fileName:'B.md',bytes:Buffer.from('bravo-widget\\nCalibration B\\n'.replaceAll('\\n','\n'))})
 const ar=ref(a),br=ref(b)
 const draft=await service.prepare(user,{docVersions:[{docId:a.docId,versionId:a.versionId},{docId:b.docId,versionId:b.versionId}]})
 const limit=Date.now()+3000;while(!pending.length&&Date.now()<limit)await new Promise(r=>setTimeout(r,10))
 assert.equal(pending[0],draft.draftId)
 await call('pair_kb_lite_submit_draft',{draftId:draft.draftId,pages:[
   {path:'wiki/concepts/a.md',markdown:page('Alpha calibration',[ar],'Alpha calibration A. [[b]]')},
   {path:'wiki/concepts/b.md',markdown:page('Bravo calibration',[br],'Bravo calibration B. [[a]]')},
   {path:'wiki/concepts/mixed.md',markdown:page('Mixed calibration',[ar,br],'Comparison of A and B.')} ]})
 const pre=await service.preview(user,{draftId:draft.draftId});assert.equal(pre.canApprove,true,JSON.stringify(pre.findings))
 const approved=await service.approve(user,{draftId:draft.draftId,reviewDigest:pre.reviewDigest});assert.equal(approved.committed,true)
 let state=await st()
 await service.selectLibrary(user,{for:'project',vaultId,ifScope:state.scope,expectedVaultId:vaultId})
 const auto=await service.state(other);assert.equal(auto.selectedVaultId,vaultId)
 state=await st()
 await service.selectDocuments(user,{mode:'documents',docVersions:[{docId:ar.docId,versionId:ar.versionId}],ifScope:state.scope,expectedVaultId:vaultId})
 state=await st();assert.equal(state.selectionMode,'documents');assert.deepEqual(state.vault.documents.map(d=>d.docId),[ar.docId])
 const listed=await call('kc_list_notes',{},'call-2')
 assert.deepEqual(listed.structuredContent.notes.filter(n=>n.path.startsWith('wiki/')).map(n=>n.path),['wiki/concepts/a.md'])
 await service.selectContext(user,{vaultId,docId:ar.docId,versionId:ar.versionId,ifScope:state.scope})
 await call('kc_query_vault',{query:'Alpha calibration'},'call-1')
 let focus=await service.context(user,{hops:1,ifScope:state.scope,expectedVaultId:vaultId})
 assert.ok(focus.nodes.some(n=>n.mark==='selected'&&n.ref?.docId===a.docId))
 assert.ok(focus.nodes.some(n=>n.mark==='retrieved'&&n.notePath==='wiki/concepts/a.md'))
 assert.equal(focus.nodes.some(n=>n.notePath==='wiki/concepts/b.md'||n.notePath==='wiki/concepts/mixed.md'),false)
 await call('pair_kb_lite_evidence',ar,'call-raw');focus=await service.context(user,{hops:1,ifScope:state.scope,expectedVaultId:vaultId});assert.ok(focus.nodes.some(n=>n.mark==='retrieved'&&n.ref?.anchorId===ar.anchorId))
 await service.recordCitation(agent,{type:'fixture-verified-citation',ref:ar,notePath:'wiki/concepts/a.md'})
 focus=await service.context(user,{hops:2,ifScope:state.scope,expectedVaultId:vaultId})
 assert.ok(focus.nodes.some(n=>n.mark==='cited'))
 const stream=service.contextHints(user,{ifScope:state.scope,expectedVaultId:vaultId})
 assert.equal(typeof (await stream.next()).value.sequence,'number')
 await stream.return()
 await service.selectDocuments(user,{mode:'documents',docVersions:[],ifScope:state.scope,expectedVaultId:vaultId})
 const closed=await call('kc_list_notes',{},'call-3');assert.equal(closed.structuredContent.notes.filter(n=>n.path.startsWith('wiki/')).length,0)
 state=await st();assert.equal(state.vault.documents.length,0)
 await service.revoke(user,{ifScope:state.scope,expectedVaultId:vaultId})
 assert.equal((await service.state(user)).selectedVaultId,null)
})

test('P1 lifecycle through actual KC and Host: archive/restore, explicitly selected excerpt with no published source until approval, authenticated scope and NDJSON hints',fixture,async t=>{
 const temp=await realpath(await mkdtemp(join(tmpdir(),'pair-lite-p1-lifecycle-')));t.after(()=>rm(temp,{recursive:true,force:true}))
 const dataRoot=join(temp,'data'),jobs=join(temp,'jobs');await mkdir(dataRoot);await mkdir(jobs)
 const registry=await createRegistry({dataRoot,python,upstream})
 const human={},agent={},other={},life=new AbortController(),otherLife=new AbortController()
 const scope={principal:'fixture-owner',project:'fixture-project',session:'session-one',task:'task-one',grantGeneration:'grant-one',turnId:'turn-one',signal:life.signal}
 const otherScope={...scope,task:'task-two',session:'session-two',grantGeneration:'grant-two',signal:otherLife.signal}
 const text='Fixture participant proposed a 7 mm reference coupon.\nThis is only a proposed discussion value.\n'
 const hash=createHash('sha256').update(text).digest('hex')
 const choice={selectionReceiptId:'selection-receipt-1',consentId:'consent-one',selectedText:text,provenance:{sessionOpaqueId:'session-one',selectionId:'excerpt-one',selectedAt:'2026-12-25T00:00:00.000Z',turnRefs:['turn-one'],excerptSha256:hash,approvedBy:'fixture-owner'}}
 let selected=false,currentScope=scope
 const handed=[]
 const service=createLiteService({registry,python,upstream,tempRoot:jobs,
  platformCapabilities:{wikiRead:true,rawRead:true,ingest:true,review:true},
  p1Capabilities:{context:true,documentBinding:true,documentLifecycle:true,distill:true,listAvailableDocuments:true},
  resolveUiScope:x=>x===human?currentScope:x===other?otherScope:null,resolveAgentScope:x=>x===agent?currentScope:null,
  humanCapabilities:()=>({canApprove:true,canReject:true,canRestore:true,canManageDocuments:true,canDistill:true}),
  humanApproval:({peer})=>peer===human,
  authorizeSourceRead:async ({authority})=>authority.principal===scope.principal,
  authorizeSessionSelection:async ({phase,authority,actor,selectionReceiptId,excerptSha256})=>{
    if(authority!==scope)return null
    if(phase==='preview'){selected=true;return choice}
    return selected&&selectionReceiptId===choice.selectionReceiptId&&excerptSha256===hash&&(actor===human||actor===agent)?choice:null
  },
  requestAgentBuild:async ({draftId,bindAgent})=>{await bindAgent(agent);handed.push(draftId)}
 });t.after(()=>service.close())
 const st=()=>service.state(human)
 const created=await service.create(human,{label:'Lifecycle fixture'}),vaultId=created.selectedVaultId
 const original=await service.importDocument(human,{fileName:'Fixture.md',bytes:Buffer.from('A fixture.\nTwo lines.\n')})
 let state=await st();assert.equal(state.capabilities.documentLifecycle,true);assert.equal(state.capabilities.distill,true)
 const arch=await service.prepareDocumentAction(human,{docId:original.docId,action:'archive',ifScope:state.scope,expectedVaultId:vaultId})
 const review=await service.previewDocumentAction(human,{draftId:arch.draftId,ifScope:state.scope,expectedVaultId:vaultId})
 assert.equal(review.canApprove,true);assert.equal(review.retainsOriginals,true)
 const retired=await service.approveDocumentAction(human,{draftId:arch.draftId,reviewDigest:review.reviewDigest,ifScope:state.scope,expectedVaultId:vaultId})
 assert.equal(retired.committed,true);assert.equal(retired.archived,true)
 state=await st();assert.equal(state.vault.archivedDocumentCount,1)
 assert.equal((await service.listAvailableDocuments(human,{ifScope:state.scope,expectedVaultId:vaultId})).documents.length,0)
 const kept=await service.evidence(human,{docId:original.docId,versionId:original.versionId,anchorId:'l-1-2',ifScope:state.scope,expectedVaultId:vaultId})
 assert.match(kept.snippet,/Two lines/);assert.equal(kept.archived,true)
 const restore=await service.prepareDocumentAction(human,{docId:original.docId,action:'restore',ifScope:state.scope,expectedVaultId:vaultId})
 const check=await service.previewDocumentAction(human,{draftId:restore.draftId,ifScope:state.scope,expectedVaultId:vaultId})
 assert.equal((await service.approveDocumentAction(human,{draftId:restore.draftId,reviewDigest:check.reviewDigest,ifScope:state.scope,expectedVaultId:vaultId})).archived,false)
 // Normal pending draft belongs only to the current task, even across another UI session within the explicit project.
 const scope2=await service.select(other,{vaultId});assert.equal(scope2.vault.activeDrafts.length,0)
 state=await st();const pick=await service.distillSelection(human,{ifScope:state.scope,expectedVaultId:vaultId})
 assert.equal(pick.selectedText,text);assert.equal(pick.excerptSha256,hash)
 const draft=await service.distillPrepare(human,{selectionReceiptId:pick.selectionReceiptId,excerptSha256:hash,ifScope:state.scope,expectedVaultId:vaultId})
 assert.equal(draft.mode,'distill');assert.equal(draft.draftCommitted,true)
 assert.equal((await service.state(other)).vault.activeDrafts.length,0)
 assert.equal((await st()).vault.documents.length,1)
 const deadline=Date.now()+3000;while(!handed.length&&Date.now()<deadline)await new Promise(r=>setTimeout(r,10))
 assert.equal(handed[0],draft.draftId)
 const sources=await service.agentCall(agent,'pair_kb_lite_list_draft_sources',{draftId:draft.draftId},life.signal)
 assert.equal(sources.length,1)
 const r={docId:sources[0].docId,versionId:sources[0].versionId,anchorId:sources[0].anchors.find(a=>a.anchorId!=='file').anchorId}
 const snippet=await service.agentCall(agent,'pair_kb_lite_read_draft_source',{draftId:draft.draftId,...r},life.signal)
 assert.match(snippet.snippet??snippet.text,/proposed/)
 await service.agentCall(agent,'pair_kb_lite_submit_draft',{draftId:draft.draftId,pages:[{path:'wiki/concepts/discussion.md',markdown:page('Synthetic discussion',[r],'A participant stated a proposal; this is not verified engineering fact.')}]},life.signal)
 const proposal=await service.preview(human,{draftId:draft.draftId,ifScope:state.scope,expectedVaultId:vaultId})
 assert.equal(proposal.canApprove,true,JSON.stringify(proposal.findings));assert.equal(proposal.distillation.selectedText,text)
 assert.equal((await st()).vault.documents.length,1)
 const approved=await service.approve(human,{draftId:draft.draftId,reviewDigest:proposal.reviewDigest,ifScope:state.scope,expectedVaultId:vaultId})
 assert.equal(approved.committed,true);assert.equal(approved.vault.documents.length,2)
 state=await st()
 // Use the actual HTTP route to check wire framing, not merely the direct iterator.
 let origin
 const route=createLiteRoute(service,()=>origin),server=createServer((req,res)=>void route.handler(req,res,human))
 await new Promise(resolve=>server.listen(0,'127.0.0.1',resolve));origin='http://127.0.0.1:'+server.address().port
 t.after(()=>new Promise(resolve=>server.close(resolve)))
 const stop=new AbortController()
 try{
  const response=await fetch(origin+'/api/pair-kc/v1/context/hints',{method:'POST',headers:{origin,'x-pair-kc':'1','content-type':'application/json'},body:JSON.stringify({ifScope:state.scope,expectedVaultId:vaultId}),signal:stop.signal})
  assert.equal(response.status,200)
  const reader=response.body.getReader(),first=await reader.read(),frame=new TextDecoder().decode(first.value)
  assert.ok(frame.endsWith('\n'));assert.equal(typeof JSON.parse(frame.trim()).sequence,'number')
  // A normal next turn closes the old hinted stream using valid HTTP framing.
  currentScope={...scope,turnId:'turn-two'}
  const finished=await Promise.race([reader.read(),new Promise((_,reject)=>setTimeout(()=>reject(Error('stream did not retire')),3500).unref())])
  assert.equal(finished.done,true);assert.equal(finished.value,undefined)
  const current=await st();assert.equal(current.scope.turnId,'turn-two')
 }finally{stop.abort()}
})
