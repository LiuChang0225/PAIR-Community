import test from 'node:test'
import assert from 'node:assert/strict'
import {readFileSync} from 'node:fs'
import vm from 'node:vm'
const src=readFileSync(new URL('../client/index.js',import.meta.url),'utf8')
function client(){
 const w={__ModuleLoader__:{load(m){w.run=m.factory}}}
 const harness=src.replace('  function Review(', '  window.fixture={familyIsKnowledgeNote,familyNoteList,Wiki,FamilyMoreTools};\n  function Review(')
 vm.runInNewContext(harness,{window:w,document:{},console,URL,Map,Set,Date,Intl,DOMException})
 w.run(()=>({Fragment:'Fragment',createElement:(tag,props,...children)=>({tag,props,children}),useRef:v=>({current:v}),useState:v=>[v,()=>{}]}))
 return w.fixture
}
const walk=(t,fn)=>Array.isArray(t)?t.flatMap(v=>walk(v,fn)):t&&typeof t==='object'?[...(fn(t)?[t]:[]),...walk(t.children,fn)]:[]
const body=t=>Array.isArray(t)?t.map(body).join(''):t&&typeof t==='object'?body(t.children):typeof t==='string'?t:''
test('ordinary nested indexes are real notes; stock scaffold and raw are never counted as knowledge',()=>{
 const {familyIsKnowledgeNote:isPage,familyNoteList:list,Wiki}=client()
 const paths=['purpose.md','wiki/skill-impact.md','wiki/index.md','wiki/design/index.md','wiki/design/log.md','wiki/process/phase.MD','raw/readme.md']
 assert.deepEqual(paths.map(isPage),[false,false,false,true,true,true,false])
 const notes=paths.map(path=>({path}));assert.deepEqual(list({total_notes:7,notes}),notes)
 for(const invalid of [{},null,{notes:[{}]},{notes:[],total_notes:2},{notes:' '}])assert.throws(()=>list(invalid),e=>e.code==='INVALID_RESPONSE')
 const absent=Wiki({notes:null,busy:false});assert.match(body(absent),/未能读取/);assert.doesNotMatch(body(absent),/没有已发布/)
 const blank=Wiki({notes:notes.slice(0,3),onDocuments:()=>{}});assert.equal(walk(blank,n=>n.props?.title==='当前范围还没有已发布的知识页').length,1)
 assert.match(body(blank),/库说明与索引（3）/)
 const regular=Wiki({notes});assert.equal(walk(regular,n=>n.props?.title==='当前范围还没有已发布的知识页').length,0);assert.match(body(regular),/3 篇知识页/)
})
test('advanced capabilities are grouped, gated and routed rather than replaced by dead links',()=>{
 const {FamilyMoreTools}=client(),cap={kcParity:true,kcShareCopy:true,kcFederation:true,kcWikiSkill:true}
 const opened=[],all=FamilyMoreTools({cap,vault:{},documentScope:false,canDistill:true,open:x=>opened.push(x)})
 const buttons=walk(all,n=>n.tag==='button');for(const b of buttons){assert.equal(b.props.disabled,false);b.props.onClick()}
 assert.deepEqual(opened,['kc-original','distill-history','kc-share-copy','kc-federation','kc-wikiskill'])
 const limited=FamilyMoreTools({cap:{kcParity:true},vault:{},busy:false,documentScope:true,canDistill:false})
 assert.equal(walk(limited,n=>n.tag==='button').length,1);assert.equal(walk(limited,n=>n.tag==='button')[0].props.disabled,true)
 const unsupported=FamilyMoreTools({cap:{},vault:null});assert.equal(walk(unsupported,n=>n.tag==='button').length,0)
 assert.match(body(unsupported),/Knowledge Compiler v1.4.7/);assert.doesNotMatch(body(all),/原版 KC/)
})
test('actual create receipt callbacks clear shared Knowledge context after selection changes without closing unrelated chat',()=>{
 // Mount the real Manager's initialized hooks and callback; no network, profile or replica of its receipt logic.
 const w={__ModuleLoader__:{load(m){w.run=m.factory}}}
 const source=src.replace('  function ManagerScope(', '  window.mountReceipt=ManagerScope;\n  function ManagerScope(')
   .replace('    function run(name,f,success,', '    window.receipt={finishCreate,scopeSnapshot,generation,heldAfterCommit};return null;\n    function run(name,f,success,')
 vm.runInNewContext(source,{window:w,document:{},console,URL,Map,Set,Date,Intl,DOMException})
 const updates=[]
 w.run(()=>({useState:v=>[v,x=>updates.push(x)],useRef:current=>({current}),useEffect:()=>{},useLayoutEffect:()=>{},useMemo:fn=>fn()}))
 for(const reader of [true,false]){
  let collapsed=0,notified=0
  w.mountReceipt({expectedSessionId:null,nativePanel:{reader,expanded:true,collapse:()=>{collapsed++}},notifyScope:()=>{notified++}})
  const r=w.receipt;r.scopeSnapshot.current='previous-synthetic-vault';r.generation.current=42
  r.finishCreate({committed:true,scopeCurrent:false,warnings:['COMMIT_DURABILITY_UNCONFIRMED']})
  assert.equal(r.heldAfterCommit.current,true);assert.equal(r.scopeSnapshot.current,'');assert.equal(r.generation.current,null)
  assert.equal(notified,1);assert.equal(collapsed,reader?1:0);assert.match(updates.at(-1),/知识库已创建.*无需重复创建/)
 }
})
