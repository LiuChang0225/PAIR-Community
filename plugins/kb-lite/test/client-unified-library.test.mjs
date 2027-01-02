import test from 'node:test'
import assert from 'node:assert/strict'
import vm from 'node:vm'
import {webcrypto} from 'node:crypto'
import {readFileSync} from 'node:fs'
const source=readFileSync(new URL('../client/index.js',import.meta.url),'utf8')
const ms={surface:'library-manager',managerLeaseId:'owner-lease',grantGeneration:'owner-generation',selectionEpoch:0}
const ts={sessionId:'A',projectId:'P',taskId:'A',grantGeneration:4,selectionEpoch:1}
const catalog=[{id:'V',label:'Engineering Library'}]
const docs=[{docId:'D',title:'Spec',activeVersionId:'v2',versions:[{versionId:'v2',label:'Current'},{versionId:'v1',label:'Previous'}]}]
const json=x=>JSON.parse(JSON.stringify(x))
const walk=(t,p)=>Array.isArray(t)?t.flatMap(v=>walk(v,p)):t&&typeof t==='object'?[...(p(t)?[t]:[]),...walk(t.children,p)]:[]
const words=x=>Array.isArray(x)?x.map(words).join(''):typeof x==='string'?x:x&&typeof x==='object'?words(x.children):''
function fixture({current=()=>true,existing=null,workspace='P',project=null,select,delayChoices,legacy,choicePage,managerDocs,managerBind}={}){
 let plugin,at=0,state=[],memo=[],effects=[],after=[]
 const calls=[],applied=[],closed=[],headers=[],w={__ModuleLoader__:{load:m=>{plugin=m}}}
 const equal=(a,b)=>a&&b&&a.length===b.length&&a.every((x,i)=>a[i]===b[i])
 const hooks={Fragment:'fragment',createElement:(tag,props,...children)=>({tag,props:props||{},children}),
  useState(v){const k=at++;if(!(k in state))state[k]=typeof v==='function'?v():v;return [state[k],x=>{state[k]=typeof x==='function'?x(state[k]):x}]},
  useRef(v){const k=at++;return state[k]??=( {current:v} )},useMemo(fn,deps){const k=at++;if(!memo[k]||!equal(memo[k][0],deps))memo[k]=[deps,fn()];return memo[k][1]},
  useEffect(fn,deps){const k=at++;if(effects[k]&&equal(effects[k].deps,deps))return;after.push(()=>{effects[k]?.end?.();effects[k]={deps,end:fn()}})}}
 hooks.useLayoutEffect=hooks.useEffect;hooks.useSyncExternalStore=(_subscribe,get)=>get()
 const fetch=async(url,opts)=>{const route=url.split('/v1/')[1],input=opts.body?JSON.parse(opts.body):undefined,mgr=opts.headers['x-pair-kc-surface']==='library-manager';assert.equal(opts.headers['x-pair-kc-manager-holder'],['authority/bind','authority/unbind'].includes(route)?'1':undefined)
   calls.push({route,input,mgr,session:opts.headers['x-pair-kc-session']});headers.push(opts.headers)
   let data,code=200
   if(route==='authority/bind'){assert(mgr);assert.equal(input.manager,true);assert.match(input.managerHolderId,/^[0-9a-f-]{36}$/);data={manager:true,managerHolderId:input.managerHolderId,managerLeaseId:ms.managerLeaseId,grantGeneration:ms.grantGeneration,boundSessionId:null,boundWorkspaceId:null};if(managerBind)await managerBind(input)}
   else if(route==='authority/unbind'){assert(mgr);assert.match(input.managerHolderId,/^[0-9a-f-]{36}$/);if(input.managerLeaseId){assert.equal(input.managerLeaseId,ms.managerLeaseId);assert.equal(input.grantGeneration,ms.grantGeneration)}data={cleared:true}}
   else if(route==='scope'&&mgr)data={scope:ms,selectedVaultId:null}
   else if(route==='scope'){assert.equal(opts.headers['x-pair-kc-session'],'A');if(existing)data=existing;else{code=403;data={error:'SESSION_NOT_BOUND'}}}
   else if(route==='state'){assert.equal(opts.headers['x-pair-kc-session'],'A');data=existing}
   else if(route==='context/libraryChoices'){assert(mgr);assert.deepEqual(input.ifScope,ms);data=choicePage&&input.vaultId?choicePage(input):{catalog,documents:input.vaultId?docs:[],truncated:false,nextCursor:null,snapshotId:input.vaultId?'snap':null};if(delayChoices&&input.vaultId)await delayChoices}
   else if(route==='context/managerDocuments'){assert(mgr);data=await managerDocs(input)}
   else if(route==='authority/project/association'){assert(mgr);data={workspaceId:input.workspaceId,vaultId:input.action==='get'?project:input.vaultId}}
   else if(route==='authority/task/select'){assert(mgr);data=select?await select(input):input.vaultId===null?{scope:null,selectedVaultId:null,boundSessionId:null,boundWorkspaceId:null}:{boundSessionId:'A',boundWorkspaceId:'P',scope:ts,selectedVaultId:input.vaultId,selectionMode:input.mode,effectiveDocVersions:input.docVersions}}
   else if(route==='authority/legacy'){assert(mgr);data=legacy(input)}else throw Error('unexpected '+route)
   return {ok:code===200,status:code,json:async()=>data}
 }
 vm.runInNewContext(source.replace('  const pickerCss=', '  window.controls={KnowledgePicker,useManagerInventory,LegacyLibraryImport,sameDocSet,Manager,ManagerAccess,sessionLeaseMatches,createManagerLease};\n  const pickerCss='),{window:w,document:{hidden:false},navigator:{onLine:true},fetch,URL,DOMException,Intl,AbortController,AbortSignal,setTimeout,clearTimeout,crypto:webcrypto})
 plugin.factory(()=>hooks)
 const render=(projectView=false)=>{at=0;const args={getCurrent:current,projectFor:typeof workspace==='function'?workspace:()=>workspace,onClose:()=>closed.push(true),onApplied:a=>applied.push(json(a)),...(projectView?{workspaceId:'P'}:{sessionId:'A'})}
   const tree=w.controls.KnowledgePicker(args);for(const f of after.splice(0))f();return tree}
 const managerRender=()=>{at=0;const tree=w.controls.ManagerAccess({expectedSessionId:null});for(const f of after.splice(0))f();return tree}
 const legacyRender=()=>{at=0;const args={data:{scope:ms,selectedVaultId:null},projects:{items:[{workspaceId:'P',title:'Review workspace'}],subscribe(){return ()=>{}},getSnapshot(){assert(this.items);return {items:this.items}}},onClose:()=>closed.push(true),onDone:a=>applied.push(json(a))};const tree=w.controls.LegacyLibraryImport(args);for(const f of after.splice(0))f();return tree}
 const next=()=>new Promise(r=>setImmediate(r))
 const dispose=()=>{for(const effect of effects)effect?.end?.()}
 const choose=(tree,label,value)=>{if(label==='允许使用的资料'){const tab=walk(tree,n=>n.props.role==='tab'&&n.props['data-mode']===value)[0];assert(tab,value);tab.props.onClick();return}
   if(label==='知识库'){const radio=walk(tree,n=>n.tag==='input'&&n.props.type==='radio'&&n.props.value===value)[0];if(radio){radio.props.onChange({target:{checked:true,value}});return}}
   const container=walk(tree,n=>n.tag==='label'&&n.children[0]===label)[0];assert(container,label);walk(container,n=>n.tag==='select')[0].props.onChange({target:{value}})}
 const button=(tree,name)=>{const b=walk(tree,n=>n.tag?.name==='B'&&(words(n.children)===name||n.props['aria-label']===name||name==='移除'&&n.props['aria-label']?.startsWith('移除 ')))[0];assert(b,name);return b}
 const inventory=base=>{at=0;const r=w.controls.useManagerInventory(base);for(const f of after.splice(0))f();return r}
 return {render,managerRender,legacyRender,inventory,next,choose,button,calls,applied,closed,dispose,w}
}
test('manager lease has no session/project IDs; a mixed stamp cannot become a manager',()=>{
 const f=fixture();assert(f.w.controls.sessionLeaseMatches(ms,null));assert(!f.w.controls.sessionLeaseMatches({...ms,sessionId:'A'},null));assert(!f.w.controls.sessionLeaseMatches(ts,null));assert(!f.w.controls.sessionLeaseMatches(ms,'A'))
})
test('picker discovery and document version toggling are metadata-only; confirmation sends exactly one pinned grant',async()=>{
 const f=fixture();try{
  f.render();await f.next();let t=f.render()
  f.choose(t,'知识库','V');t=f.render();f.choose(t,'允许使用的资料','documents');await f.next();t=f.render()
  assert.equal(f.calls.some(c=>c.route==='authority/task/select'),false);assert.equal(f.calls.some(c=>c.route==='state'),false)
  const cb=walk(t,n=>n.tag==='input'&&n.props.type==='checkbox')[1];cb.props.onChange({target:{checked:true}});t=f.render();const b=f.button(t,'应用到本次对话');assert.equal(b.props.disabled,false)
  b.props.onClick();b.props.onClick();await f.next();assert.equal(f.calls.filter(c=>c.route==='authority/task/select').length,1)
  const record=f.calls.findLast(c=>c.route==='authority/task/select');assert.deepEqual(record.input,{ifScope:ms,expectedVaultId:null,confirmed:true,sessionId:'A',workspaceId:'P',vaultId:'V',mode:'documents',docVersions:[{docId:'D',versionId:'v1'}]});assert.equal(f.applied[0].vaultLabel,'Engineering Library')
 }finally{f.dispose()}
})
test('explicit project default is suggested, never granted on open or cancel; clearing the association never creates a Session',async()=>{
 const f=fixture({project:'V'});try{f.render();await f.next();const t=f.render();assert.ok(words(t).includes('来自项目的常用知识库'));f.button(t,'取消').props.onClick();assert(!f.calls.some(c=>c.route==='authority/task/select'));assert.equal(f.closed.length,1)}finally{f.dispose()}
 const p=fixture({project:'V'});try{p.render(true);await p.next();let t=p.render(true);p.choose(t,'知识库','');t=p.render(true);p.button(t,'保存关联').props.onClick();await p.next();assert.equal(p.calls.findLast(c=>c.route==='authority/project/association').input.vaultId,null);assert(p.calls.every(c=>c.mgr));assert(!p.calls.some(c=>c.route==='authority/task/select'))}finally{p.dispose()}
})
test('wrong-session receipt, empty document selection and session switching never yield a confirmed reference',async()=>{
 let active=true;const f=fixture({current:()=>active,select:input=>({boundSessionId:'B',boundWorkspaceId:'P',scope:{...ts,sessionId:'B'},selectedVaultId:input.vaultId,selectionMode:'library',effectiveDocVersions:[]})})
 try{f.render();await f.next();let t=f.render();f.choose(t,'知识库','V');t=f.render();f.choose(t,'允许使用的资料','documents');await f.next();t=f.render();assert.equal(f.button(t,'应用到本次对话').props.disabled,true)
  f.choose(t,'允许使用的资料','library');t=f.render();f.button(t,'应用到本次对话').props.onClick();await f.next();assert.equal(f.applied.length,0);assert.equal(f.closed.length,0)
  active=false;t=f.render();f.button(t,'重新核对').props.onClick();await f.next();assert.equal(f.calls.filter(c=>c.route==='authority/task/select').length,1)
 }finally{f.dispose()}
})
test('explicit revocation clears only the true task, and a prior empty scope does not inherit the project again',async()=>{
 const f=fixture({project:'V',existing:{scope:ts,selectedVaultId:'V',selectionMode:'documents',selectedDocumentCount:1,selectedDocVersions:[{docId:'D',versionId:'v1'}]}})
 try{f.render();await f.next();const t=f.render();f.button(t,'移除本次引用').props.onClick();await f.next();const applied=f.calls.findLast(c=>c.route==='authority/task/select');assert.equal(applied.input.vaultId,null);assert.deepEqual(applied.input.docVersions,[]);assert.equal(f.applied[0].selectedVaultId,null)}finally{f.dispose()}
 const empty=fixture({project:'V',existing:{scope:ts,selectedVaultId:null}});try{empty.render();await empty.next();assert(!words(empty.render()).includes('来自项目的常用知识库'));assert(!empty.calls.some(c=>c.route==='authority/project/association'))}finally{empty.dispose()}
})
test('already selected Chat loads only stamps and choice metadata, never state; empty applies are disabled',async()=>{
 const f=fixture({existing:{scope:ts,selectedVaultId:'V',selectionMode:'documents',selectedDocumentCount:1,selectedDocVersions:[{docId:'D',versionId:'v1'}]}})
 try{f.render();await f.next();const t=f.render();assert.equal(walk(t,n=>n.tag==='input'&&n.props.checked).length,1);assert(!f.calls.some(c=>c.route==='state'))}finally{f.dispose()}
 const g=fixture();try{g.render();await g.next();const b=g.button(g.render(),'应用到本次对话');assert.equal(b.props.disabled,true);b.props.onClick();await g.next();assert(!g.calls.some(c=>c.route==='authority/task/select'))}finally{g.dispose()}
})
test('different workspaces are not interchangeable even for the same Session; duplicates do not make an exact set',async()=>{
 let project='P',done;const f=fixture({workspace:()=>project,select:input=>new Promise(r=>{done=()=>r({boundSessionId:'A',boundWorkspaceId:'P',scope:ts,selectedVaultId:input.vaultId,selectionMode:'library'})})})
 try{f.render();await f.next();let t=f.render();f.choose(t,'知识库','V');t=f.render();f.button(t,'应用到本次对话').props.onClick();await f.next();project='P2';done();await f.next();assert.equal(f.applied.length,0)
 const a={docId:'D',versionId:'v1'},b={docId:'D',versionId:'v2'};assert(!f.w.controls.sameDocSet([a,a],[a,b]));assert(!f.w.controls.sameDocSet([a],[a,a]));assert(f.w.controls.sameDocSet([a,b],[b,a]))
 }finally{f.dispose()}
})
test('legacy adoption needs explicit selected workspace, preview, digest and confirmation; no task grant',async()=>{
 const hx='a'.repeat(64),digest='b'.repeat(64)
 const f=fixture({legacy:i=>i.action==='list'?{catalog}:i.action==='preview'?{workspaceId:i.workspaceId,vaultId:i.vaultId,source:{label:'Engineering Library',commitId:'C',commitSha256:hx,snapshotId:'S',generation:2,kcBound:true},reviewDigest:digest}:{adopted:true,vaultId:i.vaultId,reviewDigest:i.reviewDigest}})
 try{let t=f.legacyRender();assert.equal(f.calls.length,0);f.choose(t,'原 PAIR 工作区','P');t=f.legacyRender();f.button(t,'查看该工作区的旧库').props.onClick();await f.next();t=f.legacyRender();f.choose(t,'旧版知识库','V');t=f.legacyRender();f.button(t,'核对导入范围').props.onClick();await f.next();t=f.legacyRender()
 assert.equal(f.button(t,'确认加入统一目录').props.disabled,true);assert(words(t).includes('旧任务的授权不会继承'));walk(t,n=>n.tag==='input'&&n.props.type==='checkbox')[0].props.onChange({target:{checked:true}});t=f.legacyRender();f.button(t,'确认加入统一目录').props.onClick();await f.next()
 assert.deepEqual(f.calls.map(x=>x.input.action),['list','preview','adopt']);assert.equal(f.calls.at(-1).input.reviewDigest,digest);assert.equal(f.applied[0].vaultId,'V')
 }finally{f.dispose()}
})

test('document 257, split-version pages and search are metadata-only; keep/remove exact choices across filters',async()=>{
 const first={docId:'d001',title:'Drawing 001',versions:[{versionId:'latest',label:'current'}]}
 const extra={docId:'d257',title:'Drawing 257',versions:[{versionId:'last',label:'release'}]}
 const results=(x,more=false)=>({catalog,documents:x,truncated:more,nextCursor:more?'cursor-256':null,snapshotId:'s1'})
 const f=fixture({choicePage:i=>i.query?results([extra]):i.cursor?(assert.equal(i.cursor,'cursor-256'),results([{...first,versions:[...first.versions,{versionId:'older',label:'previous'}]},extra])):results([first],true)})
 try{f.render();await f.next();let t=f.render();f.choose(t,'知识库','V');t=f.render();f.choose(t,'允许使用的资料','documents');await f.next();t=f.render()
 const cbs=()=>walk(t,n=>n.tag==='input'&&n.props.type==='checkbox')
 cbs()[0].props.onChange({target:{checked:true}});t=f.render();f.button(t,'加载更多版本').props.onClick();await f.next();t=f.render()
 assert.equal(cbs().length,3);assert.equal(cbs()[0].props.checked,true);assert.equal(cbs()[2].props.checked,false)
 const search=walk(t,n=>n.tag==='input'&&n.props.type==='search')[0];search.props.onChange({target:{value:'drawing 257'}});t=f.render()
 f.button(t,'搜索').props.onClick();await f.next();t=f.render();assert.equal(cbs().length,1)
 cbs()[0].props.onChange({target:{checked:true}});t=f.render();assert(words(t).includes('已选择 2 个版本'));assert.equal(f.calls.at(-1).input.query,'drawing 257');assert(!f.calls.at(-1).input.cursor)
 assert.equal(f.calls.filter(i=>i.route==='authority/task/select'||i.route==='state'||i.route.startsWith('evidence/')).length,0)
 f.button(t,'移除').props.onClick();t=f.render();f.button(t,'应用到本次对话').props.onClick();await f.next()
 const applied=f.calls.findLast(c=>c.route==='authority/task/select');assert.deepEqual(applied.input.docVersions,[{docId:'d257',versionId:'last'}]);assert.equal(applied.input.mode,'documents')
 }finally{f.dispose()}
})
test('stale cursor response or on-screen scope change cannot broaden or complete a staged selection',async()=>{
 let after=false,active=true
 const f=fixture({current:()=>active,choicePage:i=>({catalog,documents:docs,truncated:!i.cursor,nextCursor:i.cursor?null:'cursor-256',snapshotId:after?'changed':'same'})})
 try{f.render();await f.next();let t=f.render();f.choose(t,'知识库','V');t=f.render();f.choose(t,'允许使用的资料','documents');await f.next();t=f.render()
 walk(t,n=>n.tag==='input'&&n.props.type==='checkbox')[0].props.onChange({target:{checked:true}});t=f.render();after=true;f.button(t,'加载更多版本').props.onClick();await f.next();t=f.render()
 assert.equal(walk(t,n=>n.props.role==='alert').length,1);assert.equal(f.button(t,'应用到本次对话').props.disabled,true);active=false;f.button(t,'应用到本次对话').props.onClick();await f.next();assert(!f.calls.some(c=>c.route==='authority/task/select'));assert.equal(f.applied.length,0)
 }finally{f.dispose()}
})

test('manager inventory late metadata preserves document actions and does not reopen stale pages across vaults',async()=>{
 const first={docId:'D',title:'Spec',versions:[{versionId:'v2',sha256:'a'.repeat(64)}]}
 const far={docId:'D257',title:'Spec 257',versions:[{versionId:'v257',sha256:'d'.repeat(64),anchors:[{anchorId:'A257'}]}]}
 const base={scope:ms,selectedVaultId:'V',vault:{id:'V',generation:2,snapshotId:'s',documents:[first],documentsNextCursor:'page-128',documentsTruncated:true,documentCount:257}}
 let release
 const f=fixture({managerDocs:i=>i.query==='wait'?new Promise(r=>{release=r}):{documents:[far],nextCursor:null,snapshotId:'s',truncated:false,documentCount:257}})
 try{let t=f.inventory(base);assert(t.visible);t.load('',true);await f.next();t=f.inventory(base);assert.deepEqual(json(t.rows),[first,far]);assert.equal(f.calls.at(-1).input.cursor,'page-128')
 t.load('spec 257');await f.next();t=f.inventory(base);assert.deepEqual(json(t.rows),[far]);assert.equal(t.known.length,2);assert.equal(t.rows[0].versions[0].anchors[0].anchorId,'A257');assert(f.calls.every(x=>x.route==='context/managerDocuments'&&x.mgr))
 t.load('wait');await f.next();const nextVault={...base,selectedVaultId:'other',vault:{...base.vault,id:'other',documents:[],documentsNextCursor:null,documentsTruncated:false}};t=f.inventory(nextVault);assert.equal(t.rows.length,0);release({documents:[far],nextCursor:null,snapshotId:'s',truncated:false,documentCount:257});await f.next();assert.equal(f.inventory(nextVault).rows.length,0)
 }finally{f.dispose()}
})

test('document-only grant does not silently select whole library when opening whole-library tab',async()=>{
 const f=fixture({existing:{scope:ts,selectedVaultId:'V',selectionMode:'documents',selectedDocumentCount:1,selectedDocVersions:[{docId:'D',versionId:'v1'}]}})
 try{f.render();await f.next();let t=f.render();f.choose(t,'允许使用的资料','library');t=f.render()
 assert.equal(walk(t,n=>n.tag==='input'&&n.props.type==='radio'&&n.props.checked).length,0);assert.equal(f.button(t,'应用到本次对话').props.disabled,true)
 f.choose(t,'允许使用的资料','documents');await f.next();t=f.render();assert.equal(walk(t,n=>n.tag==='input'&&n.props.type==='checkbox'&&n.props.checked).length,1);assert(!f.calls.some(c=>c.route==='authority/task/select'))
 }finally{f.dispose()}
})

// The same actual module lifecycle is shared by ManagerAccess and KnowledgePicker.
test('manager holder cleanup is exact; separate consumers and stale closing cannot release a replacement',async()=>{
 const f=fixture();try{
  const manager=f.w.controls.createManagerLease(),picker=f.w.controls.createManagerLease(),s=new AbortController().signal
  await Promise.all([manager.acquire(s),picker.acquire(s)])
  const binds=f.calls.filter(x=>x.route==='authority/bind');assert.equal(binds.length,2);assert.notEqual(binds[0].input.managerHolderId,binds[1].input.managerHolderId)
  await picker.close();const releases=()=>f.calls.filter(x=>x.route==='authority/unbind')
  assert.deepEqual(releases().map(x=>x.input.managerHolderId),[binds[1].input.managerHolderId]);assert.equal(releases()[0].input.managerLeaseId,ms.managerLeaseId)
  await picker.acquire(s);const replacement=f.calls.filter(x=>x.route==='authority/bind').at(-1).input.managerHolderId;assert.notEqual(replacement,binds[1].input.managerHolderId)
  await manager.close();assert.deepEqual(releases().map(x=>x.input.managerHolderId),[binds[1].input.managerHolderId,binds[0].input.managerHolderId])
  await picker.close();assert.equal(releases().at(-1).input.managerHolderId,replacement)
 }finally{f.dispose()}
})
test('manager close while bind reply is held releases that exact holder after settlement, even when caller aborts',async()=>{
 let unblock,entered;const started=new Promise(r=>{entered=r});const f=fixture({managerBind:()=>{entered();return new Promise(r=>{unblock=r})}});try{
  const holder=f.w.controls.createManagerLease(),a=new AbortController();const pending=holder.acquire(a.signal);const rejected=assert.rejects(pending);await started
  const token=f.calls.find(x=>x.route==='authority/bind').input.managerHolderId;a.abort();const cleanup=holder.close();assert(!f.calls.some(x=>x.route==='authority/unbind'));unblock();await rejected;await cleanup
  const releases=f.calls.filter(x=>x.route==='authority/unbind');assert.equal(releases.length,1);assert.equal(releases[0].input.managerHolderId,token);assert.equal(releases[0].input.managerLeaseId,ms.managerLeaseId)
 }finally{f.dispose()}
})
test('lost bind response still releases exact owner token, and a real picker unmount releases its acquired holder',async()=>{
 const f=fixture({managerBind:()=>{throw Error('synthetic lost response')}});try{const h=f.w.controls.createManagerLease();await assert.rejects(h.acquire(new AbortController().signal));await f.next();const bind=f.calls.find(x=>x.route==='authority/bind'),release=f.calls.find(x=>x.route==='authority/unbind');assert.deepEqual(release.input,{managerHolderId:bind.input.managerHolderId})}finally{f.dispose()}
 const picker=fixture();try{picker.render();await picker.next();const token=picker.calls.find(x=>x.route==='authority/bind').input.managerHolderId;picker.dispose();await picker.next();const release=picker.calls.filter(x=>x.route==='authority/unbind');assert.equal(release.length,1);assert.equal(release[0].input.managerHolderId,token)}finally{picker.dispose()}
})

test('real ManagerAccess navigation unmount releases exactly its own profile holder',async()=>{
 const f=fixture();try{f.managerRender();await f.next();f.managerRender();const bind=f.calls.find(x=>x.route==='authority/bind');assert(bind);assert(f.calls.every(x=>x.mgr));f.dispose();await f.next();const released=f.calls.filter(x=>x.route==='authority/unbind');assert.equal(released.length,1);assert.deepEqual(released[0].input,{managerHolderId:bind.input.managerHolderId,managerLeaseId:ms.managerLeaseId,grantGeneration:ms.grantGeneration})}finally{f.dispose()}
})
