// Offline integration regression. This is an isolated React host fixture, not a
// production PAIR account. It uses the checked-in PAIR/DSH ThemePresenter,
// design tokens, real plugin components, and the vendored KC graph renderer.
import test from 'node:test'
import assert from 'node:assert/strict'
import {readFile} from 'node:fs/promises'
import {createServer} from 'node:http'
import {createRequire,stripTypeScriptTypes} from 'node:module'
import {fileURLToPath} from 'node:url'
import {join} from 'node:path'
import {spawnSync} from 'node:child_process'

const here=file=>new URL(file,import.meta.url)
const client=await readFile(here('../client/index.js'),'utf8')
const adapter=await readFile(here('../runtime/read_adapter.py'),'utf8')
test('the KB surfaces consume PAIR tokens; the sandbox receives an enum, never a capability',()=>{
  assert.doesNotMatch(client,/@media\s*\(prefers-color-scheme/)
  for(const token of ['bg-layer-1','label-primary','border-l3','button-primary-fill'])assert.ok(client.includes('--dsw-alias-'+token))
  assert.match(client,/contentWindow\?\.postMessage\(\{jsonrpc:'2.0',method:'ui\/notifications\/host-context-changed'/)
  assert.match(adapter,/event\.source !== window\.parent/)
  assert.match(adapter,/mode !== "dark" && mode !== "light"/)
})

const lib=process.env.PAIR_TEST_RC4_REACT
test('native theme projection: opposing OS, system changes, dialogs, right context, stable KC viewport and export', {
  skip:!lib && 'set PAIR_TEST_RC4_REACT to the pinned RC4 React library',timeout:45000
},async t=>{
  const {chromium}=createRequire(import.meta.url)(process.env.PAIR_TEST_PLAYWRIGHT_ENTRY||'playwright')
  const py=spawnSync(process.env.PAIR_KC_PYTHON||'python3',['-I','-B','-c',`
import importlib.util,json,sys
from pathlib import Path
root=Path(sys.argv[1])
sys.path.insert(0,str(root/'vendor/knowledge-compiler/scripts'))
import vault_graph as kc
spec=importlib.util.spec_from_file_location('read_adapter',root/'runtime/read_adapter.py')
ad=importlib.util.module_from_spec(spec);spec.loader.exec_module(ad)
sys.addaudithook(ad.forbid_network)
base=root/'vendor/knowledge-compiler/examples/starter-vault'
d=kc.build_vault_graph(base,ce_patterns_root=base/'synthetic-no-shared-catalog')
print(ad.offline_html(d,kc.render_graph_html,kc._serialize_graph_html_payload),end='')
`,fileURLToPath(here('../'))],{encoding:'utf8',maxBuffer:8*1024*1024})
  assert.equal(py.status,0,py.stderr)
  const host='../../../vendor/dsh/packages/client/'
  const present=stripTypeScriptTypes(await readFile(here(host+'ui-layout/src/client/theme-presenter.ts'),'utf8'))
  const tokens=await readFile(here(host+'ui-theme/src/styles/design-platform.css'))
  const bootstrap=(await readFile(here('./client-host-fixture.js'),'utf8')).split('window.mountNativeFace=')[0]
  // Anchor the actual module factory return, independently of the list of
  // required Cordis services. Host navigation may add a service without
  // changing the test-only component exports.
  const end=/^return\s+\{\s*inject:\s*\[[^\]\r\n]*\]\s*,\s*apply\s*\}\s*$/m
  assert.ok(end.test(client))
  const chunks=['client.rolldown-runtime.js','client.react.js','client.react-dom.js','client.react-dom-client.js','client.js']
  // All extra exports are confined to this in-memory test bundle.
  const assets=new Map([['/boot.js',bootstrap],['/kb.js',client.replace(end,'return {css,familyCss,GraphFrame,Dialog,FamilyMark,B}')],['/presenter.mjs',present],['/host.css',tokens],['/graph',py.stdout]])
  for(const name of chunks)assets.set('/rc4/'+name,await readFile(join(lib,name)))
  assets.set('/mount.mjs',`
import {ThemePresenter} from '/presenter.mjs';
const pref=new ThemePresenter(),os=matchMedia('(prefers-color-scheme:dark)');
let setting='system',override={};function update(){
 let colorScheme=setting==='system'?(os.matches?'dark':'light'):setting;
 pref.apply({preference:setting,fontSizes:{text:14,code:14,terminal:14},fontFamilies:{text:'',code:'',terminal:''},active:{colorScheme,tokens:override}});
}
window.chooseTheme=(s,o={})=>{setting=s;override=o;update()};os.addEventListener('change',update);update();
const {css,familyCss,GraphFrame,Dialog,FamilyMark,B}=require('@pair/kb-lite'), React=require('react'),h=React.createElement,html=await (await fetch('/graph')).text();
const root=require('react-dom/client').createRoot(document.querySelector('#test')),style=document.createElement('style');
style.textContent=css+familyCss;document.head.append(style);
function Shell(){const [open,set]=React.useState(false);
 return h(React.Fragment,null,
 h('section',{className:'pairKBLite kb-main kb-family'},h(FamilyMark,{}),h(B,{onClick:()=>set(true)},'Open dialog'),h(GraphFrame,{html,nodes:3,edges:2})),
 h('aside',{className:'pairKBLite kb-family-context'},h('button',{className:'kb-family-cite-card'},'Cited')),
 open&&h(Dialog,{title:'Theme test',onClose:()=>set(false)},h('pre',{className:'kb-excerpt'},'Synthetic text')))}
root.render(h(Shell))
`)
  const pageHtml='<!doctype html><html><head><link rel="stylesheet" href="/host.css"></head><body><div id="test"></div><script src="/boot.js"></script>'+chunks.map(n=>'<script src="/rc4/'+n+'"></script>').join('')+'<script src="/kb.js"></script><script type="module" src="/mount.mjs"></script></body></html>'
  const server=createServer((req,res)=>{const path=req.url
    if(path==='/'){res.setHeader('Content-Type','text/html;charset=utf-8');return res.end(pageHtml)}
    if(!assets.has(path)){res.writeHead(404);return res.end()}
    res.setHeader('Content-Type',path.endsWith('.css')?'text/css':path==='/graph'?'text/html;charset=utf-8':'text/javascript;charset=utf-8')
    res.end(assets.get(path))})
  await new Promise(r=>server.listen(0,'127.0.0.1',r));t.after(()=>{server.closeAllConnections();server.close()})
  const browser=await chromium.launch({headless:true,...(process.env.PAIR_TEST_CHROMIUM?{executablePath:process.env.PAIR_TEST_CHROMIUM}:{})});t.after(()=>browser.close())
  const page=await browser.newPage({colorScheme:'dark',viewport:{width:1280,height:900}})
  page.setDefaultTimeout(8000)
  const origin='http://127.0.0.1:'+server.address().port,errors=[],traffic=[]
  page.on('pageerror',e=>errors.push(e.message));page.on('request',r=>{if(!r.url().startsWith(origin))traffic.push(r.url())})
  await page.goto(origin);const iframe=page.locator('iframe.kb-frame'),g=page.frameLocator('iframe.kb-frame')
  await g.locator('#btn-mode-3d').waitFor();assert.equal(await iframe.getAttribute('sandbox'),'allow-scripts')
  const scheme=async (mode)=>{await g.locator('html[data-theme="'+mode+'"]').waitFor()}
  const panelInk=()=>page.locator('.pairKBLite.kb-family').evaluate(el=>getComputedStyle(el).color)
  // Start dark (system); choose explicit light while OS is still dark.
  await scheme('dark');await page.evaluate(()=>chooseTheme('light'));await scheme('light')
  const light=await panelInk()
  await g.locator('#btn-mode-3d').click();const epoch=await g.locator('html').evaluate(()=>performance.timeOrigin)
  await g.locator('#search-input').fill('Cloud SQL for PostgreSQL')
  await g.locator('#search-results > *').filter({hasText:'Cloud SQL for PostgreSQL'}).first().click()
  const selectedTitle=await g.locator('#inspector-title').textContent();assert.equal(selectedTitle,'Cloud SQL for PostgreSQL')
  await page.getByRole('button',{name:'Open dialog'}).click()
  await page.emulateMedia({colorScheme:'light'});await page.evaluate(()=>chooseTheme('dark',{'--dsw-alias-bg-layer-1':'rgb(24, 31, 28)'}))
  await scheme('dark');assert.notEqual(await panelInk(),light)
  for(const selector of ['.pairKBLite.kb-family','.kb-family-context','dialog.kb-dialog']) {
    assert.equal(await page.locator(selector).evaluate(el=>getComputedStyle(el).backgroundColor),'rgb(24, 31, 28)')
  }
  assert.match(await g.locator('#btn-mode-3d').getAttribute('class'),/active/)
  assert.equal(await g.locator('#inspector-title').textContent(),selectedTitle)
  assert.equal(await g.locator('html').evaluate(()=>performance.timeOrigin),epoch)
  const send=async (msg)=>page.locator('iframe').evaluate((el,v)=>el.contentWindow.postMessage(v,'*'),msg)
  const themeMsg=theme=>({jsonrpc:'2.0',method:'ui/notifications/host-context-changed',params:{theme}})
  await send(themeMsg('invalid'));await g.locator('html').evaluate((_,msg)=>window.postMessage(msg,'*'),themeMsg('light'))
  await g.locator('html').evaluate(()=>new Promise(r=>setTimeout(r,30)));await scheme('dark')
  await page.evaluate(()=>chooseTheme('system'));await scheme('light');await page.emulateMedia({colorScheme:'dark'});await scheme('dark')
  assert.equal(await page.locator('html').getAttribute('data-ds-theme-source'),'system')
  await page.getByRole('button',{name:'关闭',exact:true}).click()
  assert.equal(await g.locator('#btn-toggle-theme').isVisible(),false);assert.equal(await g.locator('#btn-toggle-theme').isDisabled(),true)
  const offline=await browser.newPage();await offline.goto(origin+'/graph');await offline.locator('#btn-toggle-theme').click()
  assert.equal(await offline.locator('html').getAttribute('data-theme'),'dark')
  assert.deepEqual(errors,[]);assert.deepEqual(traffic,[])
})
