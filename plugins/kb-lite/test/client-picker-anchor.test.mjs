import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import vm from 'node:vm'

const src=readFileSync(new URL('../client/index.js',import.meta.url),'utf8')
function placement(){
  const window={__ModuleLoader__:{load(m){window.factory=m.factory}}}
  const harness=src.replace('  function KnowledgePickerDialog(', '  window.pickerPlacement=pickerPlacement;\n  function KnowledgePickerDialog(')
  vm.runInNewContext(harness,{window,console,URL,Map,Set,Date,Intl,DOMException})
  window.factory(()=>({}))
  return window.pickerPlacement
}
const vp=(width,height,left=0,top=0)=>({width,height,left,top})
const anchor=(left,top,width=30,height=30)=>({left,top,right:left+width,bottom:top+height,width,height})
function inside(p,v){assert(p.left>=v.left&&p.top>=v.top);assert(p.left+p.width<=v.left+v.width);assert(p.top+p.height<=v.top+v.height)}
test('actual selector geometry honors trigger, chooses usable vertical side and clamps visual viewport',()=>{
  const place=placement(),v=vp(1440,900),a=anchor(700,650)
  const up=place(a,v)
  inside(up,v);assert.equal(up.side,'above');assert.equal(up.width,480);assert.equal(up.height,520);assert.equal(up.left,a.left);assert.equal(up.top+up.height,a.top-8)
  const compact=place(a,v,310);assert.equal(compact.height,310);assert.equal(compact.maxHeight,520);assert.equal(compact.top+compact.height,a.top-8)
  const b=anchor(1320,40),down=place(b,v)
  inside(down,v);assert.equal(down.side,'below');assert.equal(down.top,b.bottom+8);assert(down.left+down.width<=1424)
  const zoom=vp(360,500,40,70),small=place(anchor(360,280),zoom)
  inside(small,zoom);assert.equal(small.side,'overlap');assert.equal(small.width,328);assert.equal(small.height,468)
  const missing=place(null,v);inside(missing,v);assert.equal(missing.side,'overlap')
})
test('anchored consent remains the original native modal with focus and compact reduced-motion controls',()=>{
  assert.match(src,/el\.showModal\(\)/)
  assert.match(src,/anchorRef\.current/)
  assert.match(src,/el\.querySelector\('input\[type=search\]'\)\?\.focus/)
  assert.match(src,/visualViewport/)
  assert.match(src,/pairKbPickerOpen\{from\{opacity:0;transform:scale\(\.98\)\}/)
  assert.match(src,/animation:pairKbPickerOpen 180ms/)
  assert.match(src,/\.kb-picker-dialog \.kb-picker-row\{[^}]*min-height:53px;padding:7px 12px/)
  assert.match(src,/@media\(prefers-reduced-motion:reduce\)\{dialog\.kb-dialog\.kb-picker-dialog[^}]*animation:none/)
})
