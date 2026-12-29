import test from 'node:test'
import assert from 'node:assert/strict'
import {mkdtemp,rm,realpath} from 'node:fs/promises'
import {join} from 'node:path'
import {createRequire} from 'node:module'
import {pathToFileURL} from 'node:url'
import {installLiteAgentTools} from '../host/lite-cordis.mjs'
import {tmpdir} from 'node:os'
import {createLiteService} from '../host/lite-service.mjs'
import {createRegistry} from '../core/registry.mjs'
import {createFocusState,composeMiniGraph} from '../host/lite-focus.mjs'
const base={project:'demo-project',task:'demo-task',session:'demo-session',turnId:'turn-one',grantGeneration:'demo-grant'}
const doc='doc-one',path='wiki/review.md',otherPath='wiki/unrelated.md',vault='vault-one',snap='snapshot-one'
const v1='v-first',v2='v-second',file='Synthetic.pdf',secretBody='SYNTHETIC_EXCERPT_NOT_FOR_REPLAY'
const reference=(versionId=v1,anchorId='page-2')=>({docId:doc,versionId,anchorId})
const hash='a'.repeat(64)
const newRows=()=>[{docId:doc,title:'Synthetic drawing',activeVersionId:v2,versions:[v1,v2].map(versionId=>({versionId,displayName:file}))}]
function deferred(){let resolve;const promise=new Promise(r=>resolve=r);return {promise,resolve}}
const project=({focus,notes=[path],scope=base,snapshotId=snap})=>composeMiniGraph({records:focus.entries(),replay:focus.history?.(),sequence:focus.sequence,scope,vaultId:vault,snapshotId,selectionEpoch:2,graph:{nodes:notes.map(path=>({path})),edges:[]},noteRefs:notes.map(path=>({path,title:'Synthetic Wiki',refs:[]}))})
test('authorized view carries typed ordered, bounded, metadata-only receipts, independent search/read/cite counts',()=>{
 const f=createFocusState();f.reset(base,vault,snap,2)
 f.record({mark:'retrieved',callId:'search-1',path,label:'Note'})
 f.record({mark:'read',callId:'read-1',path,label:'Note',text:secretBody})
 f.record({mark:'read',callId:'read-1',path,label:'Note'}) // same result twice, one receipt
 f.record({mark:'retrieved',callId:'search-2',path,label:'Note'})
 f.record({mark:'selected',ref:reference(v1,'file'),label:'Doc title',displayName:file})
 f.record({mark:'selected',ref:reference(v2,'file'),label:'Doc title',displayName:file})
 f.record({mark:'read',callId:'evidence-1',ref:reference(),label:file})
 f.record({mark:'cited',callId:'answer-1',ref:reference(),label:file})
 const m=project({focus:f}),wiki=m.nodes.find(n=>n.notePath===path),src=m.nodes.find(n=>n.ref?.anchorId==='page-2')
 assert.equal(m.snapshotId,snap);assert.equal(m.scope.snapshotId,snap)
 assert.deepEqual(m.counts,{selected:2,retrieved:1,read:2,cited:1})
 assert.equal(wiki.displayMark,'read');assert.equal(wiki.mark,'retrieved')
 assert.deepEqual(wiki.activity,['retrieved','read']);assert.deepEqual(src.activity,['read','cited'])
 assert.equal(src.displayMark,'cited')
 assert.equal(m.nodes.filter(n=>n.ref?.anchorId==='file').every(n=>n.displayName===file),true)
 assert.equal(new Set(m.nodes.filter(n=>n.ref?.anchorId==='file').map(n=>n.id)).size,2)
 assert.deepEqual(m.replay.events.map(e=>e.mark),['retrieved','read','retrieved','selected','selected','read','cited'])
 assert.ok(m.replay.events.every((e,i,es)=>i===0||e.sequence>es[i-1].sequence))
 assert.deepEqual(Object.keys(m.replay.events[0]).sort(),['mark','nodeId','sequence'])
 assert.equal(JSON.stringify(m).includes(secretBody),false)
 assert.equal(JSON.stringify(m.replay).includes('search-1'),false)
 assert.equal(m.replay.truncated,false)
})
test('bounded retained history is explicit, filters to authorized nodes, clears on every authority/publication dimension',()=>{
 const f=createFocusState();f.reset(base,vault,snap,2)
 for(let i=0;i<160;i++)f.record({mark:'read',callId:'call-'+i,path})
 f.record({mark:'read',callId:'other-read',path:otherPath})
 const m=project({focus:f})
 assert.equal(m.replay?.truncated,true);assert.ok(m.replay.events.length<=128&&m.replay.events.length>0)
 assert.ok(m.replay.events.every(e=>m.nodes.some(n=>n.id===e.nodeId)));assert.equal(m.nodes.some(n=>n.notePath===otherPath),false)
 for(const [s,v,ss,e] of [[{...base,turnId:'turn-two'},vault,snap,2],[{...base,task:'new'},vault,snap,2],[{...base,session:'new'},vault,snap,2],[{...base,project:'new'},vault,snap,2],[{...base,grantGeneration:'new'},vault,snap,2],[base,'vault-two',snap,2],[base,vault,'snap-two',2],[base,vault,snap,3]]){
  f.reset(base,vault,snap,2);f.record({mark:'read',callId:'read-again',path});f.reset(s,v,ss,e)
  const out=project({focus:f,scope:s,snapshotId:ss})
  assert.deepEqual(out.replay,{events:[],truncated:false});assert.deepEqual(out.counts,{selected:0,retrieved:0,read:0,cited:0})
 }
})
test('view marks fixed node-budget eviction or suppression as partial; selection refresh does not generate endless hints',()=>{
 const f=createFocusState();f.reset(base,vault,snap,2)
 const notes=Array.from({length:45},(_,i)=>'wiki/focus-'+i+'.md')
 for(const p of notes)f.record({mark:'retrieved',path:p,callId:'query-1'})
 assert.equal(project({focus:f,notes}).replay?.truncated,true)
 const seq=f.sequence
 for(const p of notes)f.record({mark:'retrieved',path:p,callId:'query-1'})
 assert.equal(f.sequence,seq)
})
async function stage(t){
 const human={},agent={},signal=new AbortController().signal,scope={...base,principal:'owner',signal}
 const ctrl={snapshotId:snap,scope,fullReads:0,stateReads:0,rawReads:0,evidencePause:null,requestPause:null,contextPause:null,mod:null,deny:false}
 const notes=()=>[{path,title:'Approved Wiki',refs:[reference()],snapshotId:ctrl.snapshotId}]
 const reg={listVaults:async()=>[{id:vault,label:'Synthetic'}],getVault:async()=>({
  openedSnapshotId:ctrl.snapshotId,openedLabel:'Synthetic',
  getState:async()=>{ctrl.stateReads++;return {vaultId:vault,label:'Synthetic',snapshotId:ctrl.snapshotId,documents:newRows(),pendingDrafts:[]}},
  publishedView:async()=>{ctrl.fullReads++;return {root:process.cwd(),snapshotId:ctrl.snapshotId}},
  listNoteRefs:async()=>notes(),
  resolveEvidence:async(ref)=>{ctrl.rawReads++;if(ctrl.evidencePause)await ctrl.evidencePause();return {...reference(ref.versionId,ref.anchorId),sourceSha256:hash,displayName:file,locatorType:ref.anchorId==='file'?'file':'pdf-page',locatorQuality:ref.anchorId==='file'?'file-level':'exact',locator:{page:2},snippet:ref.anchorId==='file'?'':secretBody}},
  openEvidence:async()=>{ctrl.rawReads++;if(ctrl.evidencePause)await ctrl.evidencePause();return {bytes:Buffer.from('synthetic original'),mime:'application/pdf'}}
 })}
 const service=createLiteService({registry:reg,python:process.execPath,upstream:process.cwd(),tempRoot:tmpdir(),resolveUiScope:r=>r===human?ctrl.scope:null,resolveAgentScope:r=>r===agent?ctrl.scope:null,humanApproval:()=>false,authorizeSourceRead:async input=>{if(ctrl.grantPause)await ctrl.grantPause(input);return !ctrl.deny},
  platformCapabilities:{wikiRead:true,rawRead:true},p1Capabilities:{context:true,documentBinding:true},makeReader:()=>({select:async()=>{},close:async()=>{},miniGraph:async()=>{if(ctrl.contextPause)await ctrl.contextPause();return {nodes:notes().map(({path})=>({path})),edges:[]}},request:async(_p,input)=>{if(ctrl.requestPause)await ctrl.requestPause();if(ctrl.mod)return ctrl.mod;const name=input.params.name;return {result:{structuredContent:name==='kc_query_vault'?{results:[{rel_path:path,title:'Approved Wiki'}]}:{path:input.params.arguments.path,plane:'local',content:secretBody,frontmatter:{title:'Approved Wiki'}}}}}})})
 t.after(()=>service.close())
 const selected=await service.select(human,{vaultId:vault})
 const guard={ifScope:selected.scope,expectedVaultId:vault},rpc=(name,args)=>({method:'tools/call',params:{name,arguments:args}})
 return {service,ctrl,human,agent,call:async(name,args,id)=>{let confirmed
  const result=await service.agentCall(agent,name,args,undefined,id?{callId:id,whenAccepted:fn=>{confirmed=fn}}:undefined)
  if(confirmed)await confirmed();return result
 },ctx:(extra={})=>service.context(human,{...guard,hops:1,...extra}),guard,rpc}
}
test('only authorized successful Agent read creates read receipt; browsing, query and file metadata never claim an Agent read',async t=>{
 const {service:s,ctrl,human,call,ctx,guard,rpc}=await stage(t)
 await s.request(human,{...guard,rpc:rpc('kc_read_note',{path})})
 await s.evidence(human,{...guard,...reference()});await s.openEvidence(human,{...guard,...reference()})
 await call('kc_query_vault',{query:'fixture'},'search-1');let m=await ctx()
 assert.deepEqual(m.counts,{selected:0,retrieved:1,read:0,cited:0})
 await call('kc_read_note',{path},'read-1');await call('pair_kb_lite_evidence',reference(),'raw-1')
 await call('pair_kb_lite_evidence',reference(v1,'file'),'metadata-1')
 await call('kc_read_note',{path}); // no trusted tool call receipt
 ctrl.mod={result:{isError:true,structuredContent:{error:'not_found'}}};await call('kc_read_note',{path},'failure-1')
 ctrl.mod={result:{structuredContent:{path,plane:'local',content:'  '}}};await call('kc_read_note',{path},'empty-1')
 ctrl.mod={result:{structuredContent:{path:otherPath,plane:'local',content:'not requested'}}};await call('kc_read_note',{path},'wrong-1');ctrl.mod=null
 m=await ctx()
 assert.deepEqual(m.counts,{selected:0,retrieved:1,read:2,cited:0});assert.deepEqual(m.replay.events.map(e=>e.mark),['retrieved','read','read'])
 assert.equal(JSON.stringify(m).includes(secretBody),false)
 ctrl.scope={...ctrl.scope,turnId:'next-turn'}
 assert.deepEqual((await ctx()).replay,{truncated:false,events:[]})
})
test('read-only snapshot guard uses observed manifest stamp and rejects an old or concurrently superseded view; scope discovery never scans the snapshot tree',async t=>{
 const {service:s,ctrl,human,ctx,guard,rpc}=await stage(t)
 const full=ctrl.fullReads,state=ctrl.stateReads
 const stamp=await s.scope(human);assert.equal(stamp.snapshotId,snap);assert.equal(stamp.vaultLabel,'Synthetic');assert.equal(stamp.capabilities.documentBinding,true);assert.equal(ctrl.fullReads,full);assert.equal(ctrl.stateReads,state)
 const req=(name,body)=>s[name](human,{...guard,expectedSnapshotId:'old-snapshot',...body})
 await assert.rejects(req('request',{rpc:rpc('kc_read_note',{path})}),{code:'PUBLISHED_VIEW_CHANGED'})
 await assert.rejects(req('evidence',reference()),{code:'PUBLISHED_VIEW_CHANGED'})
 await assert.rejects(req('openEvidence',reference()),{code:'PUBLISHED_VIEW_CHANGED'});assert.equal(ctrl.rawReads,0)
 for(const fn of ['evidence','openEvidence','request']){
  ctrl.snapshotId=snap
  const hold=deferred(),entered=deferred(),p=async()=>{entered.resolve();await hold.promise}
  ctrl.evidencePause=p;ctrl.requestPause=p
  const operation=s[fn](human,{...guard,expectedSnapshotId:snap,...(fn==='request'?{rpc:rpc('kc_read_note',{path})}:reference())})
  await entered.promise;ctrl.snapshotId='snapped-'+fn;hold.resolve()
  await assert.rejects(operation,{code:'PUBLISHED_VIEW_CHANGED'});ctrl.evidencePause=null;ctrl.requestPause=null
 }
 assert.equal((await s.scope(human)).snapshotId,'snapped-request')
 assert.equal((await ctx()).snapshotId,'snapped-request')
 await s.revoke(human,guard);assert.equal((await s.scope(human)).snapshotId,null)
})
test('same source identity still has separate selected version metadata without repeated full state scans',async t=>{
 const {service:s,ctrl,human,guard}=await stage(t)
 const st=await s.selectDocuments(human,{mode:'documents',docVersions:[v1,v2].map(versionId=>({docId:doc,versionId})),...guard})
 const stateReads=ctrl.stateReads,g={ifScope:st.scope,expectedVaultId:vault}
 const x=await s.context(human,{...g,hops:1});const y=await s.context(human,{...g,hops:2})
 assert.equal(x.counts?.selected,2);assert.equal(x.selectedDocumentCount,2);assert.equal(x.vaultLabel,'Synthetic');assert.deepEqual(x.replay,y.replay);assert.equal(ctrl.stateReads,stateReads)
 assert.deepEqual(x.nodes.filter(n=>n.kind==='document').map(n=>[n.label,n.displayName,n.ref.versionId,n.versionLabel]).sort(),[v1,v2].map(v=>['Synthetic drawing',file,v,undefined]).sort())
})
test('real Core returns an immutable just-opened snapshot identifier only after normal owner/project validation',async t=>{
 const root=await realpath(await mkdtemp(join(tmpdir(),'pair-opened-stamp-')));t.after(()=>rm(root,{recursive:true,force:true}))
 const reg=await createRegistry({dataRoot:root,python:process.execPath,upstream:process.cwd()})
 const scope={vaultId:vault,principal:'owner',project:'project'},v=await reg.createVault({...scope,label:'Synthetic'}),view=await v.publishedView()
 const opened=await reg.getVault(scope);assert.equal(opened.openedSnapshotId,view.snapshotId);assert.throws(()=>{opened.openedSnapshotId='other'},TypeError);assert.equal(opened.openedLabel,'Synthetic');assert.throws(()=>{opened.openedLabel='changed'},TypeError)
 await assert.rejects(reg.getVault({...scope,principal:'another'}),{code:'VAULT_NOT_AUTHORIZED'})
 await assert.rejects(reg.getVault({...scope,project:'another'}),{code:'VAULT_NOT_AUTHORIZED'})
})
test('snapshot-pinned reads require the displayed turn even if project, task, grant and publication still match',async t=>{
 const {service:s,ctrl,human,guard,rpc}=await stage(t)
 const pin={...guard,expectedSnapshotId:snap}
 const {turnId,...notATurn}=guard.ifScope
 await assert.rejects(s.evidence(human,{...pin,ifScope:notATurn,...reference()}),{code:'STALE_TURN'})
 ctrl.scope={...ctrl.scope,turnId:'switched'}
 const stale=()=>s.request(human,{...pin,rpc:rpc('kc_read_note',{path})})
 await assert.rejects(stale(),{code:'STALE_TURN'})
 await assert.rejects(s.evidence(human,{...pin,...reference()}),{code:'STALE_TURN'})
 await assert.rejects(s.openEvidence(human,{...pin,...reference()}),{code:'STALE_TURN'})
 assert.equal(ctrl.rawReads,0)
})
test('unconfirmed tool reads never count as read; transient @mention does not cross a turn or a publication',async t=>{
 const {service:s,human,agent,ctrl,ctx,guard}=await stage(t)
 await s.selectContext(human,{vaultId:vault,docId:doc,versionId:v1,ifScope:guard.ifScope})
 const info=await s.agentCall(agent,'kc_read_note',{path},undefined,{callId:'body-only'})
 assert.ok(info.structuredContent.content);let v=await ctx();assert.equal(v.counts.read,0);assert.equal(v.counts.selected,1)
 ctrl.scope={...ctrl.scope,turnId:'another'};v=await ctx()
 assert.equal(v.counts.selected,0);assert.equal(v.counts.retrieved,0)
})
test('actual pinned RC4 ToolsService observes only the exact successful final model projection; post-execute redaction, block and value replacement do not mark read',
 {skip:!process.env.PAIR_LITE_NATIVE_PREFIX||!process.env.PAIR_KC_NATIVE_UPSTREAM},async t=>{
 const {service,agent,ctx:context,ctrl}=await stage(t),{PAIR_LITE_NATIVE_PREFIX:prefix,PAIR_KC_NATIVE_UPSTREAM:up}=process.env
 const r=createRequire(join(prefix,'package.json')),{Context}=await import(pathToFileURL(r.resolve('@deepseek-ai/cordis')))
 const load=async(pkg,folder,sub='')=>import(pathToFileURL(createRequire(join(up,'packages',folder,'package.json')).resolve('@deepseek-ai/'+pkg+sub)))
 const {SessionDataService}=await load('dsh-session-data','core/session-data'),{default:SessionProjections}=await load('dsh-session-projection','session/session-projection'),{default:SystemPrompt}=await load('dsh-system-prompt','core/system-prompt'),{default:ToolsService,defineTool}=await load('dsh-tools','core/tools'),{NativeToolRegistry}=await load('dsh-tools','core/tools','/pipeline'),{createScope}=await load('dsh-scope','core/scope')
 const host=new Context();t.after(()=>host.fiber.dispose());agent.id=ctrl.scope.session
 for(const plugin of [SessionDataService,SessionProjections,SystemPrompt,ToolsService])await host.plugin(plugin).await()
 await host.plugin({name:'context-receipt-test-owner',inject:['tools'],apply(c){const world=createScope(c,agent);agent.ctx=world.ctx;world.ctx.tools.setRoot(new NativeToolRegistry());const stop=installLiteAgentTools({agent,service,defineTool});c.effect(()=>stop)}}).await()
 // Ordinary per-tool post-processing policies authored through the actual official RC4 seam.
 host.on('tools/post-execute',(e,_r,next)=>e.callId==='masked'?{kind:'accept',content:[{type:'text',text:'redacted'}]}:
    e.callId==='replaced'?{kind:'accept',value:{structuredContent:{path,plane:'local',content:'other output'}}}:
    e.callId==='blocked'?{kind:'block',feedback:[{type:'text',text:'not returned'}]}:next())
 async function execute(name,id,args){return (await host.tools.execute({agent,signal:ctrl.scope.signal,calls:[{type:'tool-call',name,id,arguments:JSON.stringify(args)}]})).results[0].result}
 for(const id of ['masked','blocked','replaced']){const result=await execute('kc_read_note',id,{path});assert.equal(result.isError,id==='blocked')}
 assert.equal((await context()).counts.read,0)
 const accepted=await execute('kc_read_note','success',{path});assert.equal(accepted.isError,false);assert.equal(accepted.value.structuredContent.content,secretBody)
 const evidence=await execute('pair_kb_lite_evidence','source',reference());assert.equal(evidence.isError,false)
 const end=Date.now()+3000;let projected
 while(Date.now()<end){projected=await context();if(projected.counts.read===2)break;await new Promise(r=>setTimeout(r,10))}
 assert.deepEqual(projected.counts,{selected:0,retrieved:0,read:2,cited:0})
 assert.deepEqual(projected.replay.events.map(x=>x.mark),['read','read'])
 assert.ok(!JSON.stringify(projected).includes(secretBody))
})
test('idle context and a fresh turn with no sources return an authenticated empty scope without scanning the Wiki tree',async t=>{
 const {service:s,ctrl,ctx,human}=await stage(t)
 const before=ctrl.fullReads
 const initial=await ctx();assert.equal(initial.snapshotId,snap);assert.equal(initial.selectedDocumentCount,null)
 assert.deepEqual(initial.replay,{events:[],truncated:false});assert.equal(ctrl.fullReads,before)
 const st=await s.scope(human);assert.equal(st.scope.snapshotId,snap)
 ctrl.scope={...ctrl.scope,turnId:'fresh-turn'};await ctx()
 assert.equal(ctrl.fullReads,before)
})
test('a delayed policy-accepted receipt cannot replace a newer published view or remove its current explicit selection',async t=>{
 const {service:s,ctrl,human,agent,ctx,guard}=await stage(t)
 await ctx()
 let accepted
 await s.agentCall(agent,'pair_kb_lite_evidence',reference(),undefined,{callId:'late-result',whenAccepted:fn=>{accepted=fn}})
 assert.equal(typeof accepted,'function')
 const entering=deferred(),hold=deferred()
 ctrl.grantPause=async ({purpose,actor})=>{if(actor===agent&&purpose==='agent-evidence'){entering.resolve();await hold.promise}}
 const old=accepted();await entering.promise
 ctrl.snapshotId='updated-publication'
 await s.selectContext(human,{vaultId:vault,docId:doc,versionId:v2,ifScope:guard.ifScope})
 hold.resolve();await old
 const current=await ctx()
 assert.equal(current.snapshotId,'updated-publication')
 assert.deepEqual(current.counts,{selected:1,retrieved:0,read:0,cited:0})
 assert.deepEqual(current.replay.events.map(x=>x.mark),['selected'])
})
