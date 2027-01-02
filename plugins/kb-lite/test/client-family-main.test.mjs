import test from 'node:test'
import assert from 'node:assert/strict'
import {readFileSync} from 'node:fs'
import vm from 'node:vm'
const code=readFileSync(new URL('../client/index.js',import.meta.url),'utf8')
function factory(){const w={__ModuleLoader__:{load:m=>{w.run=m.factory}}};vm.runInNewContext(code.replace('  function Review(', '  window.family={mark:typeof FamilyMark==="function"?FamilyMark:null, kind:typeof familyKind==="function"?familyKind:null, version:typeof familyVersion==="function"?familyVersion:null, source:typeof familySourceLabel==="function"?familySourceLabel:null, draftSource:typeof familyCanCompileSource==="function"?familyCanCompileSource:null, cacheMark:typeof familyCacheMark==="function"?familyCacheMark:null, policy:documentPolicy, Markdown:typeof Markdown==="function"?Markdown:null,  graph:typeof familyGraphDoc==="function"?familyGraphDoc:null};\n  function Review('),{window:w,document:{},console,URL,Map,Set,Date,Intl,DOMException});w.run(()=>({Fragment:"Fragment",useState:x=>[x,()=>{}],useMemo:f=>f(),createElement(tag,props,...children){return {tag,props,children}}}));return w.family}
test('internal PAIR Folio uses a theme-aware original SVG and the localized Knowledge Base title; preserves home navigation',()=>{
  const render=factory().mark,home=()=>{},heading=render({onHome:home})
  assert.equal(heading.tag,'h1');assert.equal(heading.props['aria-label'],'知识库')
  const button=heading.children[0];assert.equal(button.tag,'button');assert.equal(button.props.onClick,home)
  assert.equal(button.children[0].children.length,2)
  const [svg,name]=button.children[0].children
  assert.equal(svg.tag,'svg');assert.equal(svg.props.viewBox,'0 0 32 32');assert.equal(svg.props['aria-hidden'],true)
  assert.equal(svg.props.focusable,'false');assert.equal(svg.children.length,4)
  assert.ok(svg.children.every(path=>path.tag==='path'&&typeof path.props.d==='string'&&path.props.d.length>20))
  assert.ok(svg.children.some(path=>path.props.fill==='currentColor'))
  assert.ok(svg.children.some(path=>path.props.fill?.startsWith('var(--pair-kb-leaf,')))
  assert.equal(name.children[0],'知识库')
  assert.match(code,/--pair-kb-leaf:var\(--kb-green,currentColor\)/)
  assert.match(code,/@media\(forced-colors:active\)\{\.kb-family \.fm-mark\{--pair-kb-leaf:currentColor\}/)
  assert.equal(render({}).children[0].tag,'Fragment')
})
test('folder groups use admitted source formats, honor the displayed version and distinguish same-name versions',()=>{const f=factory();assert.equal(f.kind({format:'pdf'}),'PDF');assert.equal(f.kind({format:'docx'}),'Word');assert.equal(f.kind({format:'xlsx'}),'Excel');assert.equal(f.kind({format:'pptx'}),'PowerPoint');assert.equal(f.kind({format:'md'}),'文本');assert.equal(f.kind({format:'binary'}),'其他');const d={docId:'same',title:'规范.pdf',activeVersionId:'C',versions:[{versionId:'B',displayName:'规范.pdf'},{versionId:'C',displayName:'规范.pdf'}]};assert.equal(f.version(d,'B').versionId,'B');assert.equal(f.version(d).versionId,'C');assert.equal(f.source([d],{docId:'same',versionId:'B',anchorId:'x'},0).name,'规范.pdf');assert.equal(f.source([d],{docId:'same',versionId:'B',anchorId:'x'},0).version,'B');assert.notEqual(f.source([d],{docId:'same',versionId:'unknown',anchorId:'x'},0).name,'规范.pdf')})
test('article table keeps literal user text safe; source links remain typed and graph stays authorized on demand',()=>{const f=factory();assert.match(code,/view==='graph'/);assert.match(code,/sandbox:'allow-scripts'/);assert.doesNotMatch(code,/dangerouslySetInnerHTML/);assert.equal(f.graph('<html>unsigned</html>'),'');})
import {spawnSync} from 'node:child_process'
import {fileURLToPath} from 'node:url'
test('pinned KC graph defaults to offline light 2D without modifying native serialized data, renderer, CSP or switches',{skip:!process.env.PAIR_TEST_KC_UPSTREAM},()=>{const res=spawnSync(process.env.PAIR_KC_PYTHON||'python3',['-I','-c',`
import importlib.util,sys,re,json
from pathlib import Path
sys.path.insert(0,str(Path(sys.argv[2])/'scripts'))
import vault_graph as kc
spec=importlib.util.spec_from_file_location('family_read',sys.argv[1]); adapter=importlib.util.module_from_spec(spec); spec.loader.exec_module(adapter)
data={'nodes':[{'label':'3D WebGL Orbit / 2D Obsidian · 原始标题'}],'edges':[]}
doc=adapter.offline_html(data,kc.render_graph_html,kc._serialize_graph_html_payload)
raw=kc._serialize_graph_html_payload(data)
assert doc.count('const INITIAL_GRAPH_DATA = '+raw+';')==1
assert 'mode3D: false,' in doc and 'id="btn-mode-2d" class="seg-btn active"' in doc
assert 'id="btn-mode-3d" class="seg-btn"' in doc and ':root:not([data-theme="dark"])' in doc
assert 'btn3D.addEventListener("click"' in doc and 'btn2D.addEventListener("click"' in doc
assert 'connect-src \\'none\\'' in doc and 'sandbox=' not in doc[:600]
assert re.match(r'^\\s*<!doctype html>\\s*<html lang="en">\\s*<head><meta http-equiv="Content-Security-Policy"',doc,re.I)
`,fileURLToPath(new URL('../runtime/read_adapter.py',import.meta.url)),process.env.PAIR_TEST_KC_UPSTREAM],{encoding:'utf8'});assert.equal(res.status,0,res.stderr)})

const nodes=(tree,predicate)=>Array.isArray(tree)?tree.flatMap(n=>nodes(n,predicate)):tree&&typeof tree==='object'?[...(predicate(tree)?[tree]:[]),...nodes(tree.children,predicate)]:[]
const literal=tree=>Array.isArray(tree)?tree.map(literal).join(''):tree&&typeof tree==='object'?literal(tree.children):typeof tree==='string'?tree:''
function table(width,value='终列工程判定：不通过'){const row=(cells)=>'| '+cells.join(' | ')+' |';return [row(Array.from({length:width},(_,i)=>'列 '+(i+1))),row(Array(width).fill('---')),row([...Array(width-1).fill('通过'),value])].join('\n')}
const node=(type,source,fields={})=>({type,position:{start:{offset:0},end:{offset:source.length}},...fields})
const tableNode=(s,sizes)=>node('table',s,{align:Array(sizes[0]).fill(null),children:sizes.map(n=>({type:'tableRow',children:Array.from({length:n},()=>({type:'tableCell',children:[]}))}))})
const decorate=(f,source,n,options={},parse=()=>{throw Error('unexpected reparse')})=>f.policy(source,options.notes??[],options.open,options.title,options.origin,options.onSource)({type:'root',children:[n]},parse)
test('native engineering guard retains all 33 normal cells and returns the complete source for 65/uneven/excess columns',()=>{
 const f=factory(),s=table(33),n=tableNode(s,[33,33]);assert.equal(decorate(f,s,n).has(n),false)
 for(const [text,sizes] of [[table(65,'第65列：不允许量产'),[65,65]],['| A | B |\n| --- | --- |\n| OK | NG | 补充说明 |',[2,3]]]){
  const n=tableNode(text,sizes),r=decorate(f,text,n).get(n);assert.match(literal(r),/原始表格/);assert.equal(literal(nodes(r,x=>x.tag==='pre')),text)
 }
 const huge='A'.repeat(192001)+'\n唯一最终判定：NG';assert.equal(literal(nodes(f.Markdown({text:huge}),n=>n.tag==='pre')),huge)
 const old='## 内容\n\n完整文本';assert.equal(literal(nodes(f.Markdown({text:old}),n=>n.tag==='pre')),old)
})
test('table alias uses the same native parse pass and preserves literal escaped GFM pipes',()=>{
 const f=factory(),s='| A | B |\n| --- | --- |\n| 7 \\| 8 | [[wiki/product/spec.md|规范]] |',t=tableNode(s,[2,3]),calls=[]
 const normalized=s.replace('md|规范','md\\|规范'),reparsed=tableNode(normalized,[2,2]);const m=decorate(f,s,t,{},txt=>{calls.push(txt);return {children:[reparsed]}})
 assert.deepEqual(calls,[normalized]);assert.equal(m.has(t),false);assert.equal(t.children[1].children.length,2)
})
test('only unique KC links in native prose become actions, never literal code, escaped forms or same-name versions',()=>{
 const f=factory(),notes=[{path:'wiki/a/spec.md'},{path:'wiki/b/spec.md'},{path:'wiki/c/other.md'}],opened=[]
 const s='[[spec]] [[wiki/b/spec.md|B版]] [[other]] \\[[other]]',n=node('text',s,{value:s.replace('\\[[','[[')}),result=decorate(f,s,n,{notes,open:p=>opened.push(p)}).get(n)
 const links=nodes(result,n=>n.tag==='button');assert.equal(links.length,2);assert.match(literal(result),/存在同名页面/);links.forEach(n=>n.props.onClick());assert.deepEqual(opened,['wiki/b/spec.md','wiki/c/other.md'])
 for(const type of ['code','inlineCode','inlineMath','html']){const n=node(type,'[[other]]',{value:'[[other]]'});assert.equal(decorate(f,n.value,n,{notes,open(){throw Error('literal')}}).has(n),false)}
})
test('stock KC relative encoded links match only the authorized canonical note, without an arbitrary stem fallback',()=>{
 const f=factory(),origin={path:'wiki/entities/BigQuery.md'},notes=[{path:'wiki/sources/Design Brief.md'},{path:'wiki/other/Design Brief.md'},{path:'wiki/entities/Sibling.md'}],opened=[]
 const opts={notes,open:p=>opened.push(p),origin}
 for(const url of ['../sources/Design%20Brief.md','./Sibling.md','Sibling.md','../../../etc/hosts','../../../../wiki/entities/Sibling.md','../sources%2FDesign%20Brief.md','%2e%2e/sources/Design%20Brief.md','/wiki/entities/Sibling.md','../other/Missing.md']){
  const n=node('link','',{url,children:[{type:'text',value:'阅读'}]});const item=decorate(f,'',n,opts).get(n)
  if(item.tag==='button')item.props.onClick()
 }
 assert.deepEqual(opened,['wiki/sources/Design Brief.md','wiki/entities/Sibling.md','wiki/entities/Sibling.md'])
})
test('inline and reference assets never pass to ambient fetch; only admitted KC source opens the approved resolver',()=>{
 const f=factory(),origin={path:'wiki/sources/report.md',frontmatter:{sources:[{id:'raw',resource:'/raw/foo.png'}]}},opened=[]
 for(const [url,enabled] of [['../../raw/foo.png',true],['https://example.invalid/p.png',false],['file:///private/missing.png',false],['/raw/../foo.png',false],['/raw/unlisted.png',false]]){
  const n=node('image','',{url,alt:'图'}),r=decorate(f,'',n,{origin,onSource:(...a)=>opened.push(a)}).get(n);assert.ok(r);assert.equal(nodes(r,x=>x.tag==='img').length,0)
  if(enabled)r.props.onClick();else assert.equal(nodes(r,x=>x.tag==='button').length,0)
 }
 assert.deepEqual(opened,[[origin,'/raw/foo.png']])
 const ref=node('imageReference','',{identifier:'X',alt:'参考图片'}),definition=node('definition','',{identifier:'x',url:'https://example.invalid/image.png'}),root={children:[ref,definition]}
 assert.equal(f.policy('',[],null,null,origin,null)(root).get(ref).tag,'span')
})

test('source cache failure does not disqualify an original when native source tools are authorized',()=>{
 const f=factory(),failed={versionId:'v1',parseState:'failed',coverage:{kind:'unavailable'},visualCoverage:{kind:'document-pages',totalPageCount:1}}
 assert.equal(typeof f.draftSource,'function');assert.equal(f.draftSource(failed,true),true);assert.equal(f.draftSource(failed,false),false)
 assert.equal(f.draftSource({versionId:'v2',parseState:'ready',coverage:{kind:'complete'}},false),true)
 assert.match(f.cacheMark(failed,true),/Agent/);assert.doesNotMatch(f.cacheMark(failed,true),/完成/)
 assert.match(f.cacheMark({parseState:'ready',coverage:{kind:'complete'}},true),/缓存/)
 assert.match(code,/会话附件/);assert.match(code,/撤销.*不会召回/);assert.match(code,/由 Agent 选择/)
})
