import test from 'node:test'
import assert from 'node:assert/strict'
import vm from 'node:vm'
import {readFileSync} from 'node:fs'

const source=readFileSync(new URL('../client/index.js',import.meta.url),'utf8')
const window={__ModuleLoader__:{load(m){window.factory=m.factory}}}
vm.runInNewContext(source.replace('  function nativePanelHost(', '  window.ask={nativeReaderCanSend,askSuggestions,readerPrompt,sameRenderedQuote};\n  function nativePanelHost('),{window,document:{},Map,Set,Date,Intl,URL,DOMException})
window.factory(()=>({Fragment:'fragment',createElement(){}}))
const {nativeReaderCanSend,askSuggestions,readerPrompt,sameRenderedQuote}=window.ask
function fixture(update={}){
  const id='session-B',st={sessionId:id,openState:'open',removed:false,subagent:null,running:false,awaitingFirstTurn:false,pendingSubmissions:[],...update.state}
  const models='models' in update?update.models:{next:{provider:'local-qa',model:'fixed-test'}}
  const actions=[],ctx={get(k){if(k==='modelDirectories')return {directoryFor(sessionId){assert.equal(sessionId,id);return {canPrompt:()=>('directoryReady' in update?update.directoryReady:!!(models.next??models.lastUsed)?.provider&&!!(models.next??models.lastUsed)?.model)}}};assert.equal(k,'remoteAccess');return {source:(kind,target,endpoint)=>{actions.push([kind,target,endpoint]);return {getSnapshot:()=>('permission' in update?update.permission:true)}}}}}
  const session={sessionId:id,getSnapshot:()=>st,projections:{faceOf(k){assert.equal(k,'modelSelection');return {getSnapshot:()=>models}}}}
  const input={submitPlainWithReceipt(){throw Error('Preflight must not send')},canInsertReferences:()=>('canCompose' in update?update.canCompose:true)}
  return {ready:()=>nativeReaderCanSend(input,{session},ctx,update.id??id),actions}
}
test('explicit-submit preflight uses the current native model, exact resource permission and editable native input; it never sends',()=>{
  const f=fixture();assert.equal(f.ready(),true);assert.deepEqual(f.actions,[['session','session-B','session/prompt']])
  assert.equal(fixture({models:{lastUsed:{provider:'local-qa',model:'previous'}}}).ready(),true)
})
test('uncertain or changed session/model/permission/queue cannot auto-submit; original native controls remain authoritative',()=>{
  for(const change of [{id:'session-A'},{state:{sessionId:'session-A'}},{models:{}},{models:{next:{model:'n'}}},{directoryReady:false},{directoryReady:undefined},{permission:false},{permission:undefined},{canCompose:false},{state:{openState:'opening'}},{state:{removed:true}},{state:{subagent:{}}},{state:{running:true}},{state:{awaitingFirstTurn:true}},{state:{pendingSubmissions:[{}]}}])assert.equal(fixture(change).ready(),false)
  assert.equal(nativeReaderCanSend({},null,null,'B'),false)
})
test('multi-line source quotation is lossless, not instructions or an executable Markdown fence',()=>{
  const passage='  原文 A\n\n```示例```\n“不要去掉空格”  ',question='可以解释这个例外吗？'
  const prompt=readerPrompt('工程笔记','wiki/current.md',{question,quote:{text:passage}})
  assert(prompt.includes('\n````\n'+passage+'\n````\n'));assert(prompt.endsWith('\n'+question))
  assert(!readerPrompt('库','wiki/a.md',{question,quote:null}).includes('所选原文'))
})
test('suggestions use only the visible heading, selection and declared sources; they are questions, not generated answers',()=>{
  const root={querySelector:()=>({textContent:'  核对例外  '})}
  assert.deepEqual([...askSuggestions(root,false,true)],['概括这页的关键结论。','“核对例外”这一节讲的是什么？','本页的结论分别有哪些来源？'])
  assert.deepEqual([...askSuggestions(null,false,false)],['概括这页的关键结论。'])
  assert.deepEqual([...askSuggestions(root,true,true)],['用更直白的话解释这段内容。','这段话有哪些前提？'])
})
test('quote endpoints must resolve to the same exact re-opened article text',()=>{
  const first={},second={},root={childNodes:[first,second],ownerDocument:{createRange(){return {setStart(n,i){assert(n===first&&i===2)},setEnd(n,i){assert(n===second&&i===4)},toString(){return 'a\nb'}}}}}
  const q={start:[0],end:[1],a:2,b:4,raw:'a\nb',text:'a\nb'}
  assert.equal(sameRenderedQuote(root,q),true)
  for(const change of [{raw:'a b'},{a:1},{end:[4]},{start:undefined}])assert.equal(sameRenderedQuote(root,{...q,...change}),false)
  assert.equal(sameRenderedQuote(null,q),false)
})

// Exercise the actual embedded host adapter rather than a reimplementation of its state machine.
// Network + native SDK boundaries below are deterministic synthetic test doubles.
function deferred(){let resolve;const promise=new Promise(r=>{resolve=r});return {promise,resolve}}
function harness(){
  const state={sessionId:'B',openState:'open',removed:false,subagent:null,running:false,awaitingFirstTurn:false,pendingSubmissions:[]}
  const doc={phase:'plain',draft:'',attachmentIds:[],quotes:[],occurrences:[]},access={allow:true,model:true}
  const writes=[],sends=[],released=[],callbacks={beforeProbe:null,onBind:null},log=[]
  const input={state:{getSnapshot:()=>doc},setDraft(x){writes.push(x);doc.draft=x},canInsertReferences:()=>access.compose!==false,async submitPlainWithReceipt(...a){sends.push(a);return access.outcome??'accepted'}}
  const session={sessionId:'B',getSnapshot:()=>state,projections:{faceOf:()=>({getSnapshot:()=>access.model?{next:{provider:'testing',model:'local'}}:{}})}}
  const ctx={sessions:{create:async()=>{log.push('create');return 'B'},retain:()=>({ready:Promise.resolve(),binding:{session},release:()=>released.push(1)}),
    scope:id=>id==='B'?{get:k=>k==='conversation'?{input:{for:()=>input}}:undefined}:undefined},
    get:k=>k==='remoteAccess'?{source:(_,id,name)=>({getSnapshot:()=>id==='B'&&name==='session/prompt'&&access.allow})}:k==='modelDirectories'?{directoryFor:id=>({canPrompt:()=>id==='B'&&access.model===true})}:undefined,
    uiWorkspace:{openSession:()=>{}},workspaces:{list:{getSnapshot:()=>({items:[{workspaceId:'P',sessionIds:['A','B']}],archivedSessionIds:[]})}}}
  const a={scope:{projectId:'P',sessionId:'A',taskId:'A',grantGeneration:1,selectionEpoch:1},sequence:1,selectedVaultId:'V',vault:{label:'测试库',snapshotId:'S'},snapshotId:'S',selectionMode:'library',effectiveDocVersions:[]}
  const b={...a,scope:{...a.scope,sessionId:'B',taskId:'B',grantGeneration:2,selectionEpoch:2},sequence:2}
  const path='wiki/test.md',target={projectId:'P',sessionId:'B',grantGeneration:2,selectionEpoch:2,mode:'library',vaultId:'V',snapshotId:'S',taskKind:'query',notePath:path,docVersions:[]}
  let data=a;const page={isConnected:true,getAttribute:()=>path}
  const w={__ModuleLoader__:{load(m){w.factory=m.factory}},qa:async (route,x,signal)=>{
    log.push(route);if(route==='scope'){if(callbacks.beforeProbe)await callbacks.beforeProbe();signal?.throwIfAborted();return data}
    if(route==='authority/managed-workspace'){assert.equal(x.confirmed,true);assert.equal(x.expectedVaultId,'V');return {managed:true,workspaceId:'P',label:'知识库 · 测试库'}}
    if(route==='authority/panel/bind'){data=b;if(callbacks.onBind)await callbacks.onBind();signal?.throwIfAborted();return {target,boundSessionId:'B',boundWorkspaceId:'P'}}
    throw Error('unhandled '+route)
  }}
  vm.runInNewContext(source.replace('  async function request(route,data,signal,extra) {','  async function request(route,data,signal,extra) {return window.qa(route,data,signal);')
    .replace('  function nativePanelHost(', '  window.make=nativePanelHost;\n  function nativePanelHost('),{window:w,document:{hidden:false},navigator:{onLine:true},AbortController,AbortSignal,Map,Set,WeakSet,Date,Intl,URL,DOMException})
  w.factory(()=>({createElement(){}}));const host=w.make(ctx)
  const open=()=>host.open({data:a,questionIntent:{notePath:path,question:'为什么？',quote:null},notePath:path,readingPosition:{},taskKind:'query',stillReading:()=>page.isConnected})
  const stage=(retry=false)=>host.stageMountedReader(target,b,host.getSnapshot().reader,page,retry)
  return {host,open,stage,input,replaceScope(v){data=v},a,b,target,page,state,doc,access,writes,sends,released,callbacks,log}
}
test('double-mounted reader effect delegates one explicitly confirmed question to B, once',async()=>{
  const f=harness();await f.open()
  const lock=deferred(),entered=deferred();f.callbacks.beforeProbe=()=>{entered.resolve();return lock.promise}
  const first=f.stage();await entered.promise;const second=f.stage();lock.resolve();await Promise.all([first,second])
  assert.equal(f.writes.length,1);assert.equal(f.sends.length,1);assert.equal(f.host.getSnapshot().readerDraft,'accepted');assert.equal(f.released.length,1)
})
test('late scope reply after collapse, changed page, grant or library cannot write or send',async()=>{
  for(const change of ['close','page','grant','task','library']){
    const f=harness();await f.open();const lock=deferred(),entered=deferred();f.callbacks.beforeProbe=()=>{entered.resolve();return lock.promise}
    const waiting=f.stage();await entered.promise
    if(change==='close')f.host.collapse()
    if(change==='page')f.page.isConnected=false
    if(change==='grant')f.replaceScope({...f.b,scope:{...f.b.scope,grantGeneration:99}})
    if(change==='task')f.replaceScope({...f.b,scope:{...f.b.scope,taskId:'other'}})
    if(change==='library')f.replaceScope({...f.b,selectedVaultId:'other'})
    lock.resolve();await waiting
    assert.equal(f.writes.length,0,change);assert.equal(f.sends.length,0,change);assert.equal(f.released.length,1)
  }
})
test('denied, indeterminate, busy, queued and occupied native input are preserved even before staging',async()=>{
  for(const [change,status] of [['denied','denied'],['indeterminate','denied'],['running','busy'],['queue','busy'],['draft','occupied'],['attachment','occupied']]){
    const f=harness();await f.open()
    if(change==='denied'||change==='indeterminate')f.access.allow=change==='denied'?false:undefined
    if(change==='running')f.state.running=true
    if(change==='queue')f.state.pendingSubmissions=['old']
    if(change==='draft')f.doc.draft='已有草稿'
    if(change==='attachment')f.doc.attachmentIds=['old']
    await f.stage();assert.equal(f.host.getSnapshot().readerDraft,status,change);assert.equal(f.writes.length,0,change);assert.equal(f.sends.length,0,change)
    f.access.allow=true;f.state.running=false;f.state.pendingSubmissions=[];f.doc.draft='';f.doc.attachmentIds=[]
    await f.stage(true);assert.equal(f.writes.length,1,change);assert.equal(f.sends.length,0,'retry is draft-only');assert.equal(f.host.getSnapshot().readerDraft,'ready')
  }
})
test('editor frozen or absent: neither initial delivery nor explicit draft-only retry can write',async()=>{
  for(const mode of ['frozen','missing']){
    const f=harness();await f.open()
    if(mode==='frozen')f.access.compose=false;else delete f.input.canInsertReferences
    await f.stage();await f.stage(true);assert.equal(f.writes.length,0,mode);assert.equal(f.sends.length,0,mode);assert.equal(f.host.getSnapshot().readerDraft,'unavailable')
  }
})
test('old reader poll is deferred only for the independently verified result of its explicit handoff',async()=>{
  const f=harness(),lock=deferred(),entered=deferred();f.callbacks.onBind=()=>{entered.resolve();return lock.promise}
  const open=f.open();await entered.promise;const pending=f.host.pollHandoff()
  for(const [probe,origin] of [[{...f.b,selectedVaultId:'other'},'A'],[{...f.b,snapshotId:'other'},'A'],[f.b,'other'],[{...f.b,scope:{...f.b.scope,sessionId:'other'}},'A']])assert.equal(await f.host.confirmedReaderPoll(probe,origin,null,pending),false)
  const paused=f.host.waitReaderPoll('A',null)
  assert.equal(await f.host.waitReaderPoll('other',null),false)
  const correct=f.host.confirmedReaderPoll(f.b,'A',null,pending),mismatch=f.host.confirmedReaderPoll({...f.b,scope:{...f.b.scope,grantGeneration:34}},'A',null,pending)
  lock.resolve();await open;assert.equal(await paused,true);assert.equal(await correct,true);assert.equal(await mismatch,false)
  assert.equal(f.writes.length,0);assert.equal(f.sends.length,0)
})
test('foreground intent owns its passive poll barrier from the first scope read; abort releases it without granting anything',async()=>{
  const f=harness(),scopeEntered=deferred(),release=deferred();f.callbacks.beforeProbe=()=>{scopeEntered.resolve();return release.promise}
  const opening=f.open();await scopeEntered.promise;const waiting=f.host.waitReaderPoll('A',null)
  assert.equal(await f.host.waitReaderPoll('other',null),false)
  f.host.suspend();assert.equal(await waiting,false);release.resolve()
  await assert.rejects(opening);assert.equal(f.writes.length,0);assert.equal(f.sends.length,0);assert.equal(f.log.includes('create'),false)
})
test('during confirmed bind, same-library navigation/cancel supersedes the question; no second bind or send',async()=>{
  for(const mode of ['switch','cancel']){
    const f=harness(),lock=deferred(),entered=deferred();f.callbacks.onBind=()=>{entered.resolve();return lock.promise}
    const reading=f.open();await entered.promise
    assert.equal(f.host.continueReading({...f.a,selectedVaultId:'other'},'wiki/other.md'),false)
    assert.equal(f.host.continueReading({...f.a,scope:{...f.a.scope,grantGeneration:77}},'wiki/other.md'),false)
    const desired=mode==='switch'?'wiki/other.md':f.target.notePath
    assert.equal(f.host.continueReading(f.a,desired),true);lock.resolve();await reading
    const view=f.host.getSnapshot();assert.equal(view.expanded,false);assert.equal(view.reader,null);assert.equal(view.readNavigation.path,desired)
    assert.equal(view.readNavigation.authority.sessionId,f.b.scope.sessionId);assert.equal(view.readNavigation.vaultId,f.b.selectedVaultId)
    assert(!JSON.stringify(view.readNavigation).includes('为什么？'));await f.stage()
    assert.equal(f.writes.length,0);assert.equal(f.sends.length,0);assert.equal(f.log.filter(x=>x==='authority/panel/bind').length,1)
  }
})
test('cancel before session creation stays in the verified A without creating or binding B',async()=>{
  const f=harness(),lock=deferred(),entered=deferred();f.callbacks.beforeProbe=()=>{entered.resolve();return lock.promise}
  const opening=f.open();await entered.promise;assert.equal(f.host.continueReading(f.a,f.target.notePath),true);lock.resolve();await opening
  assert(!f.log.includes('create'));assert(!f.log.includes('authority/panel/bind'));assert.equal(f.host.getSnapshot().readNavigation.authority.sessionId,'A')
  assert.equal(f.writes.length,0);assert.equal(f.sends.length,0)
})
test('pending navigation never re-enables a revoked destination',async()=>{
  const f=harness(),lock=deferred(),entered=deferred();f.callbacks.onBind=()=>{entered.resolve();return lock.promise}
  const opening=f.open();await entered.promise;assert.equal(f.host.continueReading(f.a,'wiki/other.md'),true)
  f.replaceScope({...f.b,selectedVaultId:'V2'});lock.resolve();await assert.rejects(opening,{code:'SCOPE_REVOKED'})
  assert.equal(f.host.getSnapshot().target,null);assert.equal(f.host.getSnapshot().readNavigation,undefined);assert.equal(f.writes.length,0);assert.equal(f.sends.length,0)
})

test('native receipt, not draft clearing or submission invocation, distinguishes accepted, not-started and uncertain',async()=>{
  for(const [outcome,expected] of [['not-started','ready'],['unconfirmed','unconfirmed'],['accepted','accepted']]){
    const f=harness();await f.open();f.access.outcome=outcome;await f.stage();await f.stage();await f.stage(true)
    assert.equal(f.host.getSnapshot().readerDraft,expected)
    assert.equal(f.sends.length,1)
  }
  const f=harness();await f.open();delete f.input.submitPlainWithReceipt;await f.stage()
  assert.equal(f.host.getSnapshot().readerDraft,'ready');assert.equal(f.sends.length,0)
})
