import test from 'node:test'
import assert from 'node:assert/strict'
import {fileURLToPath,pathToFileURL} from 'node:url'
import {join} from 'node:path'
import {mkdtemp,mkdir,writeFile,readFile,cp,rm,realpath,readdir} from 'node:fs/promises'
import {tmpdir} from 'node:os'
import {createServer} from 'node:http'
import {createOwner} from '../host/bridge.mjs'
const plugin=fileURLToPath(new URL('../',import.meta.url)),python=process.env.PAIR_KC_PYTHON,upstream=process.env.PAIR_KC_UPSTREAM??join(plugin,'vendor/knowledge-compiler')
const fixture=join(plugin,'test/fixtures/demo'),play=process.env.PAIR_TEST_PLAYWRIGHT_ENTRY,chrome=process.env.PAIR_TEST_CHROMIUM
const rpc=(method,params={})=>({jsonrpc:'2.0',id:1,method,params})
const call=(name,args={})=>rpc('tools/call',{name,arguments:args})
const content=r=>r.result.structuredContent
const RAW='PAIR_SYNTHETIC_RAW_ALLOWED_7C9E',EXCLUDED='PAIR_SYNTHETIC_RAW_EXCLUDED_F9EF',PURPOSE='PAIR_SYNTHETIC_FULL_PURPOSE_91C3'
async function setup(t){
 const root=await realpath(await mkdtemp(join(tmpdir(),'pair-kc-workbench-'))),jobs=join(root,'jobs'),vault=join(root,'vault')
 await mkdir(jobs);await cp(fixture,vault,{recursive:true});await writeFile(join(vault,'purpose.md'),`# Engineering purpose\n\n${PURPOSE}\n`)
 const gauge=join(vault,'wiki/gauge-c.md');await writeFile(gauge,(await readFile(gauge,'utf8'))+'\n\n| State | Result |\n| --- | --- |\n| C | Accepted |\n\n```mermaid\nflowchart LR\n A[Inspection] --> B[Review]\n```\n')
 await writeFile(join(vault,'log.md'),'# Local history\n\nOnly approved fixture history.\n')
 await writeFile(join(vault,'raw','allowed.md'),`# Explicitly granted source\n\n${RAW}\n`)
 await writeFile(join(vault,'raw','excluded.md'),`# Not granted source\n\n${EXCLUDED}\n`)
 const principal='synthetic-owner',project='scope',session='task',peer={}
 const scope={principal,project,session};const common={root:vault,principals:[principal],projects:[project]}
 const catalog=[{...common,id:'full',label:'Full local synthetic vault'},
  {...common,id:'restricted',label:'Selected versions',allowedNotes:['wiki/gauge-c.md']},
  {...common,id:'raw-authorized',label:'Explicit exact raw grant',allowedNotes:['wiki/gauge-c.md'],allowRaw:true,allowedRawNotes:['raw/allowed.md']}]
 const owner=createOwner({python,upstream,tempRoot:jobs,catalog,resolveScope:p=>p===peer?scope:null})
 t.after(async()=>{await owner.close();await rm(root,{recursive:true,force:true})})
 return {owner,peer,vault,jobs,root}
}
test('original MCP index, whole-vault root files, and explicit exact raw Markdown projection', {skip:!python},async t=>{
 const {owner,peer,vault,jobs}=await setup(t)
 await owner.select(peer,'full')
 const init=await owner.request(peer,rpc('initialize'));assert.deepEqual(init.result.capabilities.resources,{subscribe:false,listChanged:false})
 const resource=(await owner.request(peer,rpc('resources/list'))).result.resources;assert.deepEqual(resource.map(x=>x.uri),['okf://vault/index.md'])
 const read=async()=> (await owner.request(peer,rpc('resources/read',{uri:resource[0].uri}))).result.contents[0]
 assert.equal((await read()).text,await readFile(join(vault,'index.md'),'utf8'))
 assert.match(JSON.stringify(content(await owner.request(peer,call('kc_read_note',{path:'purpose.md'})))),new RegExp(PURPOSE))
 assert.ok(content(await owner.request(peer,call('kc_list_notes'))).notes.some(x=>x.path==='log.md'))
 await assert.rejects(owner.request(peer,call('kc_list_notes',{include_raw:true})),{code:'READ_SCOPE_ONLY'})
 await owner.select(peer,'restricted')
 assert.match((await read()).text,/wiki\/gauge-c/);assert.doesNotMatch((await read()).text,new RegExp(PURPOSE))
 await assert.rejects(owner.request(peer,call('kc_read_note',{path:'purpose.md'})),{code:'NOTE_OUTSIDE_SCOPE'})
 await owner.select(peer,'raw-authorized')
 const noRaw=JSON.stringify(content(await owner.request(peer,call('kc_list_notes'))));assert.ok(!noRaw.includes('raw/'))
 const withRaw=JSON.stringify(content(await owner.request(peer,call('kc_list_notes',{include_raw:true}))));assert.match(withRaw,/raw\/allowed\.md/);assert.doesNotMatch(withRaw,/raw\/excluded\.md/)
 const rawRead=JSON.stringify(content(await owner.request(peer,call('kc_read_note',{path:'raw/allowed.md'}))));assert.match(rawRead,new RegExp(RAW))
 await assert.rejects(owner.request(peer,call('kc_read_note',{path:'raw/excluded.md'})),{code:'NOTE_OUTSIDE_SCOPE'})
 const hits=content(await owner.request(peer,call('kc_query_vault',{query:RAW,include_raw:true})));assert.ok(hits.results.some(x=>x.rel_path==='raw/allowed.md'))
 const absent=content(await owner.request(peer,call('kc_query_vault',{query:EXCLUDED,include_raw:true})));assert.ok(!absent.results.some(x=>x.rel_path==='raw/excluded.md'))
 const normal=await owner.graph(peer),rawGraph=await owner.graph(peer,{includeRaw:true})
 assert.doesNotMatch(normal.html,new RegExp(RAW));assert.match(rawGraph.html,new RegExp(RAW));assert.doesNotMatch(rawGraph.html,new RegExp(EXCLUDED))
 await owner.revoke(peer);await assert.rejects(owner.request(peer,rpc('resources/read',{uri:resource[0].uri})),{code:'VAULT_NOT_SELECTED'})
 assert.deepEqual(await readdir(jobs),[])
})
test('graph empty-state count matches the published Wiki directory even for uppercase extensions', {skip:!python},async t=>{
 const {owner,peer,vault}=await setup(t);await writeFile(join(vault,'wiki','Upper.MD'),'# Visible Wiki page\n')
 await mkdir(join(vault,'wiki','.cache'));await writeFile(join(vault,'wiki','.cache','hidden.md'),'# Not listed\n')
 await mkdir(join(vault,'wiki','raw'));await writeFile(join(vault,'wiki','raw','private.md'),'# Not listed by default\n')
 await owner.select(peer,'full');const {notes}=content(await owner.request(peer,call('kc_list_notes')))
 const pages=notes.filter(n=>n.path.startsWith('wiki/')&&!['wiki/index.md','wiki/skill-impact.md'].includes(n.path))
 assert.ok(pages.some(n=>n.path==='wiki/Upper.MD'));assert.ok(!pages.some(n=>/hidden|private/.test(n.path)))
 assert.equal((await owner.graph(peer)).wikiPages,pages.length)
})
test('actual Chromium in PAIR-equivalent sandbox: original Search Hub, Reader, filter, 2D/3D and 21-note Sample round trip', {skip:!python||!play||!chrome,timeout:60000},async t=>{
 const {owner,peer}=await setup(t);await owner.select(peer,'restricted');const {html}=await owner.graph(peer)
 const {chromium}=await import(pathToFileURL(play));const browser=await chromium.launch({headless:true,executablePath:chrome})
 t.after(()=>browser.close())
 const page=await browser.newPage({viewport:{width:1360,height:870}}),errors=[],network=[]
 const escapeAttr=x=>x.replaceAll('&','&amp;').replaceAll('"','&quot;').replaceAll('<','&lt;').replaceAll('>','&gt;')
 const server=createServer((req,res)=>{if(req.url!=='/'){res.writeHead(404);res.end();return}res.writeHead(200,{'content-type':'text/html;charset=utf-8','cache-control':'no-store'});res.end('<!doctype html><iframe sandbox="allow-scripts" style="width:1340px;height:850px" title="KC scoped graph" srcdoc="'+escapeAttr(html)+'"></iframe>')})
 await new Promise(r=>server.listen(0,'127.0.0.1',r));t.after(()=>server.close());const local='http://127.0.0.1:'+server.address().port+'/'
 page.on('pageerror',e=>errors.push(e.message));page.on('request',r=>{if(/^https?:|^file:/i.test(r.url())&&r.url()!==local)network.push(r.url())});await page.route(/^https?:/i,r=>r.request().url()===local?r.continue():r.abort())
 await page.goto(local)
 const fr=page.frameLocator('iframe'),q=selector=>fr.locator(selector)
 // PAIR's scoped shell styles the actual buttons. Counts are not substituted for
 // published knowledge; its help and modes remain accessible and KC-owned.
 await q('#pair-camera-tools[aria-label="画布导航"] #btn-hop-1[aria-pressed="true"]').waitFor()
 assert.equal(await q('#search-input').getAttribute('aria-label'),'查找图谱节点')
 assert.equal(await q('#right-drawer').isVisible(),false)
 assert.match(await q('#visible-counts').innerText(),/个节点.*条关系/)
 const help=q('.pair-stats summary');await help.click()
 await q('.pair-stats[open] #controls-hint').waitFor();await help.click()
 assert.equal(await q('.pair-stats[open]').count(),0)
 await q('#btn-mode-search').click();await q('#fed-search-input').fill('violet gauge')
 await q('.fed-card-title').filter({hasText:/Gauge C/i}).first().click();await q('#inspector-markdown').filter({hasText:'VIOLET-37'}).waitFor()
 await q('#inspector-markdown table').filter({hasText:'Accepted'}).waitFor()
 await q('#inspector-markdown .md-mermaid-card svg').waitFor()
 // Drawer text and graph/filter swatches describe the same native note type.
 const badgeColor=await q('#inspector-badge').evaluate(el=>getComputedStyle(el).backgroundColor)
 assert.equal(badgeColor,'rgb(67, 116, 81)')
 await q('#btn-hop-2').click();assert.match(await q('#btn-hop-2').getAttribute('class'),/active/)
 await q('#btn-hop-1').click();assert.match(await q('#btn-hop-1').getAttribute('class'),/active/)
 if((await q('#left-dock').getAttribute('class')||'').includes('collapsed'))await q('#btn-toggle-filters').click()
 await q('#tag-select').selectOption('example');assert.equal(await q('#tag-select').inputValue(),'example')
 await q('#btn-clear-tag').click();assert.equal(await q('#tag-select').inputValue(),'')
 await q('#slider-label-lod').press('Home');assert.equal(await q('#val-label-lod').innerText(),'0%')
 await q('#chk-orphans').uncheck();await q('#chk-orphans').check()
 await q('#btn-mode-3d').click();assert.match(await q('#btn-mode-3d').getAttribute('class'),/active/)
 await q('#btn-mode-2d').click();assert.match(await q('#btn-mode-2d').getAttribute('class'),/active/)
 await q('#btn-isolate-node').click();await q('#btn-isolate-node').click()
 await q('#btn-toggle-sample').click();await q('#sample-mode-banner').waitFor({state:'visible'})
 await q('#btn-mode-search').click();await q('#fed-search-input').fill('BigQuery Partitioning and Clustering')
 await q('.fed-card-title').filter({hasText:/BigQuery Partitioning and Clustering/i}).first().click()
 await q('#inspector-markdown').filter({hasText:/partition/i}).waitFor()
 if(process.env.PAIR_KC_WORKBENCH_SCREENSHOTS){await mkdir(process.env.PAIR_KC_WORKBENCH_SCREENSHOTS,{recursive:true});await page.screenshot({path:join(process.env.PAIR_KC_WORKBENCH_SCREENSHOTS,'sample-original-reader.png')})}
 await q('#btn-return-my-vault').click();await q('#sample-mode-banner').waitFor({state:'hidden'})
 await q('#btn-mode-search').click();await q('#fed-search-input').fill('violet gauge')
 await q('.fed-card-title').filter({hasText:/Gauge C/i}).first().click();await q('#inspector-markdown').filter({hasText:'VIOLET-37'}).waitFor()
 if(process.env.PAIR_KC_WORKBENCH_SCREENSHOTS)await page.screenshot({path:join(process.env.PAIR_KC_WORKBENCH_SCREENSHOTS,'scoped-original-reader.png')})
 assert.deepEqual(network,[]);assert.deepEqual(errors,[])
})
test('scoped exported HTML opens as an independent local file and keeps original sample/reader offline', {skip:!python||!play||!chrome,timeout:60000},async t=>{
 const {owner,peer,root}=await setup(t);await owner.select(peer,'restricted');const {html}=await owner.graph(peer)
 const output=join(root,'scoped-synthetic-export.html');await writeFile(output,html,{mode:0o600});assert.equal(await readFile(output,'utf8'),html)
 const {chromium}=await import(pathToFileURL(play));const browser=await chromium.launch({headless:true,executablePath:chrome});t.after(()=>browser.close())
 const page=await browser.newPage({viewport:{width:1360,height:870}}),errors=[],network=[]
 page.on('pageerror',e=>errors.push(e.message));page.on('request',r=>{if(/^https?:/i.test(r.url()))network.push(r.url())});await page.route(/^https?:/i,r=>r.abort())
 await page.goto(pathToFileURL(output).href);const q=selector=>page.locator(selector)
 await q('#btn-mode-search').click();await q('#fed-search-input').fill('violet gauge');await q('.fed-card-title').filter({hasText:/Gauge C/i}).first().click();await q('#inspector-markdown').filter({hasText:'VIOLET-37'}).waitFor()
 await q('#btn-toggle-sample').click();await q('#sample-mode-banner').waitFor({state:'visible'});await q('#btn-return-my-vault').click();await q('#sample-mode-banner').waitFor({state:'hidden'})
 await q('#btn-mode-search').click();await q('#fed-search-input').fill('violet gauge');await q('.fed-card-title').filter({hasText:/Gauge C/i}).first().click();await q('#inspector-markdown .md-mermaid-card svg').waitFor()
 assert.deepEqual(network,[]);assert.deepEqual(errors,[])
})
