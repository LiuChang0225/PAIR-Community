import test from 'node:test'
import assert from 'node:assert/strict'
import {readFile} from 'node:fs/promises'
import vm from 'node:vm'
const bundle=await readFile(new URL('../client/index.js',import.meta.url),'utf8')
function install(snapshot,request,react={}){
  let plugin;const effect=[],slots=new Map(),definitions=new Map(),styles=[],defs=new Map(),sources=new Map(),opens=[],listeners=new Set()
  const source={getSnapshot:()=>snapshot.sessionId,subscribe(f){listeners.add(f);return ()=>listeners.delete(f)}}, worker=new Map()
  const local={window:{__ModuleLoader__:{load(d){plugin=d}}},document:{hidden:false,createElement(){return{dataset:{},remove(){styles.pop()}}},head:{appendChild(s){styles.push(s)}}},navigator:{onLine:true},fetch:request,AbortController,DOMException,URL,Blob,Set,Map,console,setTimeout,clearTimeout}
  vm.runInNewContext(bundle,local)
  let current=null;const ctx={layout:{selectPanel(id){current=id},get active(){return current}},locale:{register(){return()=>{}},bind(){return String}},uiSession:{adapter:{current:{getSnapshot:()=>({key:snapshot.sessionId}),subscribe:()=>()=>{}}}},sidebarRight:{mounted:source,openTab(k){opens.push(k)}},sidebarRightTabs:{register(v){defs.set(v.kind,v);return()=>defs.delete(v.kind)}},slots:{inject(k,f){return f()},register(d,v){const key=d.name+':'+(d.key||d.id);slots.set(key,v);definitions.set(key,d);return()=>{slots.delete(key);definitions.delete(key)}}},inputTriggers:{registerSource(v){sources.set(v.name,v);return()=>sources.delete(v.name)}},get(k){return ctx[k]},reflect:{provide(k,v){ctx[k]=v;return()=>delete ctx[k]}},effect(f){let x=f();if(typeof x==='function')effect.push(x)},inject(keys,f){if(keys.every(k=>ctx[k]))f(ctx)}}
  assert.equal(plugin.id,'@pair/kb-lite');const native=plugin.factory(()=>react);native.apply(ctx);return{ctx,slots,definitions,styles,defs,sources,opens,listeners,dispose(){for(const d of effect.reverse())d()}}
}
const success=value=>({ok:true,status:200,json:async()=>value})
const scope={projectId:'p',taskId:'t',sessionId:'s',turnId:'1',grantGeneration:2,selectionEpoch:3}
test('one native library, independent right tab, no startup reads, cleanup and no standalone UI',async()=>{let calls=0;const a=install(scope,()=>{calls++;throw Error()});assert.deepEqual([...a.slots.keys()],['main:pair-kb-lite','sidebar.footer.action:pair-kb-lite','conversation.input.left:pair-kb-lite-library','sidebar.right.pane.tab:@pair/kb-lite/context','conversation.chat.turnTail:pair-kb-lite-citations','conversation.chat.user-actions:pair-kb-lite-distill-user','conversation.chat.assistant-actions:pair-kb-lite-distill-assistant']);assert.equal(a.defs.get('pair-kb-lite-context').keepMounted,false);assert.equal(a.sources.size,1);assert.equal(a.styles.length,1);assert.equal(calls,0);a.dispose();assert.equal(a.slots.size+a.styles.length+a.sources.size+a.listeners.size+a.defs.size,0);assert.equal(a.ctx.pairKbLiteUi,undefined)})
test('library footer uses the existing main panel, tracks navigation and stays accessible in icon-only mode',()=>{
  const h=(tag,props,...children)=>({tag,props,children}),app=install(scope,()=>{throw Error('footer must not read knowledge data')},{createElement:h})
  const seat='sidebar.footer.action:pair-kb-lite',definition=app.definitions.get(seat),View=app.slots.get(seat)
  const render=(wide,label)=>View({wide,t:k=>{assert.equal(k,'title');return label},
    usePanelInfo:select=>select({activePanelId:app.ctx.layout.active}),...definition.inject()})
  try{
    assert.equal(definition.locale,'pair-kb-lite');assert.ok(definition.order>0)
    assert.ok(app.slots.has('main:pair-kb-lite'));assert.ok(!app.slots.has('sidebar.panellist:pair-kb-lite'))
    const wide=render(true,'知识库 Lite');assert.equal(wide.tag,'button');assert.equal(wide.props.type,'button')
    assert.equal(wide.children[1].children[0],'知识库 Lite');assert.equal(wide.props['aria-current'],undefined)
    wide.props.onClick();assert.equal(app.ctx.layout.active,'pair-kb-lite');assert.equal(render(true,'知识库 Lite').props['aria-current'],'page')
    const rail=render(false,'Knowledge Lite');assert.equal(rail.children.filter(Boolean).length,1)
    assert.equal(rail.props['aria-label'],'Knowledge Lite');assert.equal(rail.props.title,'Knowledge Lite')
    app.ctx.layout.selectPanel(null);assert.equal(render(false,'Knowledge Lite').props['aria-current'],undefined)
    rail.props.onClick();assert.equal(app.ctx.layout.active,'pair-kb-lite')
  }finally{app.dispose();assert.equal(app.definitions.size,0)}
})
test('cross-plugin reveal: closed P1 never reads context; only scope/vault-bound snapshots reveal once per selection',async()=>{let grant=false,mismatch=false,seq=4,contextCalls=0,epoch=3;const a=install(scope,async(url,opts)=>{const s={...scope,selectionEpoch:epoch},stamp={projectId:s.projectId,taskId:s.taskId,sessionId:s.sessionId,grantGeneration:s.grantGeneration,selectionEpoch:epoch};if(url.endsWith('/scope'))return success({scope:s,selectedVaultId:'v',sequence:seq,capabilities:{canShowContext:grant}});assert.equal(url,'/api/pair-kc/v1/context');contextCalls++;assert.deepEqual(JSON.parse(opts.body),{hops:1,ifScope:stamp,expectedVaultId:'v'});assert.equal(opts.cache,'no-store');assert.equal(opts.credentials,'same-origin');return success({scope:{...s,vaultId:'v',sessionId:mismatch?'other':'s'},sequence:seq++,nodes:[{id:'1',label:'n',mark:'retrieved'}],edges:[]})});try{
  assert.equal(await a.ctx.pairKbLiteUi.revealForCurrentUse({nodes:[{mark:'cited'}]}),false);assert.equal(contextCalls,0);grant=true;mismatch=true;assert.equal(await a.ctx.pairKbLiteUi.revealForCurrentUse(),false);mismatch=false;assert.equal(await a.ctx.pairKbLiteUi.revealForCurrentUse(),true);assert.equal(await a.ctx.pairKbLiteUi.revealForCurrentUse(),true);assert.deepEqual(a.opens,['pair-kb-lite-context']);epoch++;assert.equal(await a.ctx.pairKbLiteUi.revealForCurrentUse(),true);assert.equal(a.opens.length,2)
}finally{a.dispose()}})
test('late cross-plugin network reply after task invalidation cannot open the tab',async()=>{let wake;const a=install(scope,async url=>url.endsWith('/scope')?success({scope,selectedVaultId:'v',capabilities:{canShowContext:true}}):new Promise(resolve=>{wake=()=>resolve(success({scope:{...scope,vaultId:'v'},sequence:4,nodes:[{id:'1',label:'n',mark:'cited'}],edges:[]}))}));const pending=a.ctx.pairKbLiteUi.revealForCurrentUse();for(let i=0;i<8&&!wake;i++)await Promise.resolve();assert.ok(wake);a.ctx.pairKbLiteUi.invalidate();wake();assert.equal(await pending,false);assert.equal(a.opens.length,0);a.dispose()})
test('@document: no source before explicit pick; only trusted selected receipt allows sending; stale/fake input rejected',async()=>{const s={...scope},routes=[],bodies=[];let denied=false;const a=install(s,async(url,opts)=>{
  routes.push(url);if(url.endsWith('/state'))return success({scope,capabilities:{mention:true},selectedVaultId:'v',vault:{documents:[{title:'F.md',docId:'d',activeVersionId:'ver'}]}})
  if(url.endsWith('/context/select')){const body=JSON.parse(opts.body);bodies.push(body);return success({selected:true,vaultId:'v',docId:'d',versionId:'ver',scope:denied?{...scope,grantGeneration:3}:scope,sequence:2})}
  if(url.endsWith('/scope'))return success({scope,selectedVaultId:'v',capabilities:{canShowContext:false}});throw Error()
});const src=a.sources.get('pair-kb-lite');try{
  assert.equal((await src.candidates({sessionId:'no'},{query:'',signal:new AbortController().signal})).length,0)
  const rows=await src.candidates({sessionId:'s'},{query:'F',signal:new AbortController().signal});assert.equal(rows.length,1);assert.deepEqual(routes,['/api/pair-kc/v1/state'])
  assert.equal(src.onPick({session:{sessionId:'s'},candidate:{value:'invented'}}),undefined)
  s.sessionId='new';assert.equal(src.onPick({session:{sessionId:'s'},candidate:rows[0]}),undefined)
  s.sessionId='s';const pick=src.onPick({session:{sessionId:'s'},candidate:rows[0]});assert.equal(pick.insert.ref,'pair-kb-lite:v/d@ver')
  assert.equal(await src.codec.serialize(pick.insert.ref,new AbortController().signal),pick.insert.ref)
  assert.deepEqual(bodies[0],{vaultId:'v',docId:'d',versionId:'ver',ifScope:{projectId:'p',taskId:'t',sessionId:'s',grantGeneration:2,selectionEpoch:3}})
  assert.equal(Object.keys(bodies[0]).includes('state'),false);assert.equal(src.codec.clipboardText('C:/private/abc'), '')
  denied=true;await assert.rejects(src.codec.serialize(pick.insert.ref),/读取权限/);await assert.rejects(src.codec.serialize('invented'),/重新 @/)
}finally{a.dispose()}})

test('@document restricted sets show exactly granted immutable versions, including previous revisions and the explicit empty set',async()=>{const pair=[{docId:'d',versionId:'old-a'},{docId:'d',versionId:'old-b'}],state={scope,capabilities:{mention:true},selectedVaultId:'v',selectionMode:'documents',effectiveDocVersions:pair,vault:{documents:[{docId:'d',title:'校准',activeVersionId:'active',versions:[{versionId:'old-a'},{versionId:'old-b'},{versionId:'active'}]}]}};const a=install(scope,async()=>success(state)),src=a.sources.get('pair-kb-lite'),args={query:'校',signal:new AbortController().signal};try{const values=Array.from(await src.candidates({sessionId:'s'},args),v=>v.value);assert.deepEqual(values,['pair-kb-lite:v/d@old-a','pair-kb-lite:v/d@old-b']);state.effectiveDocVersions=[];assert.equal((await src.candidates({sessionId:'s'},args)).length,0)}finally{a.dispose()}})
