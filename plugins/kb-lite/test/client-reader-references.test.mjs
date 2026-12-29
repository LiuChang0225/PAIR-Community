import test from 'node:test'
import assert from 'node:assert/strict'
import vm from 'node:vm'
import {readFileSync} from 'node:fs'

test('reference disclosure preserves exact versions and distinguishes located anchors from KC declarations and file-only pointers',()=>{
  const source=readFileSync(new URL('../client/index.js',import.meta.url),'utf8')
  const window={__ModuleLoader__:{load(module){window.factory=module.factory}}}
  vm.runInNewContext(source.replace('  function ReaderReferences(', '  window.testReaderReferences=ReaderReferences;\n  function ReaderReferences('),{window,document:{},console,URL,Map,Set,Date,Intl,DOMException})
  window.factory(()=>({Fragment:'fragment',createElement:(tag,props,...children)=>({tag,props:props||{},children:children.flat(Infinity)})}))
  const exact={docId:'d',versionId:'old',anchorId:'p2'},file={docId:'d',versionId:'new',anchorId:'file'}
  const note={path:'wiki/guide.md',frontmatter:{'x-pair-evidence':[exact,file,exact],sources:['/raw/guide.md',{id:'web',resource:'https://example.invalid/manual'}]}}
  const docs=[{docId:'d',activeVersionId:'new',title:'Manual',versions:[{versionId:'old',displayName:'old.pdf',anchors:[{anchorId:'p2',locatorQuality:'exact',display:'第 2 页'}]},{versionId:'new',displayName:'updated.pdf',anchors:[{anchorId:'file',locatorQuality:'file'}]}]}]
  const events=[],render=(kv={})=>window.testReaderReferences({note,docs,locate:r=>events.push([r.versionId,r.anchorId]),...kv})
  const walk=n=>n&&typeof n==='object'&&n.tag?[n,...n.children.flatMap(walk)]:[]
  const tree=render({onKcSource:(n,r)=>events.push([n.path,r]),graph:()=>events.push('graph')})
  const nodes=walk(tree),disclosure=nodes.find(n=>n.tag==='details')
  assert.equal('open' in disclosure.props,false)
  assert.ok(nodes.some(n=>n.children.some(x=>typeof x==='string'&&x.includes('2 处 PAIR 原文引用（其中 1 处可核对为精确定位）'))))
  assert.deepEqual(events,[])
  const targets=nodes.filter(n=>n.props.className==='fm-source-row'&&n.tag==='button')
  assert.equal(targets.length,2)
  assert.match(targets[0].props['aria-label'],/old.pdf · 版本 old/);targets[0].props.onClick()
  const raw=nodes.filter(n=>n.children.includes('核对来源'));assert.equal(raw.length,1);raw[0].props.onClick()
  const route=nodes.filter(n=>n.children.includes('在图谱中查看关联'));assert.equal(route.length,1);route[0].props.onClick()
  assert.deepEqual(events,[['old','p2'],['wiki/guide.md','/raw/guide.md'],'graph'])
  assert.ok(!JSON.stringify(render()).includes('example.invalid'),'do not render declarations without the existing scoped source callback')
})
