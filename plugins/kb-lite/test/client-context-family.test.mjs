import test from 'node:test'
import assert from 'node:assert/strict'
import {createServer} from 'node:http'
import {createHash} from 'node:crypto'
import {readFile} from 'node:fs/promises'
import {join} from 'node:path'
import {createRequire} from 'node:module'
const req=createRequire(import.meta.url), react=process.env.PAIR_TEST_RC4_REACT
const client=await readFile(new URL('../client/index.js',import.meta.url),'utf8'), fixture=await readFile(new URL('./client-host-fixture.js',import.meta.url),'utf8')
const raw=Buffer.from('# Synthetic C\n2.35 mm\n'),sha=createHash('sha256').update(raw).digest('hex'),ref={docId:'d',versionId:'c',anchorId:'line-2'},old={docId:'d',versionId:'b',anchorId:'line-2'}
const attachment={turnId:'turn-1',answerMessageId:'answer-one',answerSeq:42,refs:[{...ref,displayName:'规范.md',sourceSha256:sha,locatorType:'md-lines',locatorQuality:'exact',locator:{display:'第 2 行'}}]}
test('family context evidence-first, explicit citation linkage, same-scope pinned preview, true replay and snapshot invalidation',{skip:!react,timeout:40000},async t=>{
 const {chromium}=req('playwright'), assets=['client.rolldown-runtime.js','client.react.js','client.react-dom.js','client.react-dom-client.js','client.js']
 let seq=7,snapshot='s1',stamp={projectId:'p',taskId:'t',sessionId:'alpha',turnId:'turn-1',grantGeneration:1,selectionEpoch:1},contextSeen=0,readSeen=0,hints=null
 const nodes=()=>[
 {id:'c',kind:'document',label:'规范.md',mark:'cited',displayMark:'cited',activity:['read','cited'],versionLabel:'Rev C',ref},
 {id:'cfile',kind:'document',label:'规范.md',mark:'selected',displayMark:'selected',activity:['selected'],versionLabel:'Rev C',ref:{...ref,anchorId:'file'}},
 {id:'b',kind:'document',label:'规范.md',mark:'selected',displayMark:'selected',activity:['selected'],versionLabel:'Rev B',ref:old},
 {id:'w',kind:'wiki',label:'工程条目',mark:'retrieved',displayMark:'read',activity:['retrieved','read'],notePath:'wiki/条目.md'},
 ...(seq>7?[{id:'fresh',kind:'wiki',label:'新线索',mark:'retrieved',displayMark:'retrieved',activity:['retrieved'],notePath:'wiki/新线索.md'}]:[])]
 const events=()=>[{sequence:1,nodeId:'b',mark:'selected'},{sequence:2,nodeId:'cfile',mark:'selected'},{sequence:3,nodeId:'w',mark:'retrieved'},{sequence:4,nodeId:'w',mark:'read'},{sequence:5,nodeId:'c',mark:'read'},{sequence:6,nodeId:'c',mark:'cited'},...(seq>7?[{sequence:8,nodeId:'fresh',mark:'retrieved'}]:[])]
 const server=createServer(async (r,s)=>{const path=new URL(r.url,'http://local').pathname
  const send=x=>{s.writeHead(200,{'content-type':'application/json'});s.end(JSON.stringify(x))}
  if(path==='/'){s.writeHead(200,{'content-type':'text/html; charset=utf-8'});s.end('<html><meta charset="utf-8"><div id="view"></div><script src="/fixture.js"></script>'+assets.map(x=>'<script src="/react/'+x+'"></script>').join('')+'<script src="/plugin.js"></script><script>mountNativeFace();qa.area("chat")</script></html>');return}
  if(path==='/fixture.js'||path==='/plugin.js'){s.writeHead(200,{'content-type':'text/javascript; charset=utf-8'});s.end(path==='/fixture.js'?fixture:client);return}
  if(path.startsWith('/react/')&&assets.includes(path.slice(7))){s.writeHead(200,{'content-type':'text/javascript; charset=utf-8'});s.end(await readFile(join(react,path.slice(7))));return}
  const route=path.split('/v1/')[1];if(route==='scope'){send({scope:stamp,selectedVaultId:'v',snapshotId:snapshot,sequence:seq,capabilities:{canShowContext:true}});return}
  if(route==='context/hints'){hints=s;s.writeHead(200,{'content-type':'application/x-ndjson'});s.flushHeaders();s.write(JSON.stringify({sequence:seq})+'\n');s.on('close',()=>{if(hints===s)hints=null});return}
  const chunks=[];for await(const x of r)chunks.push(x);const data=JSON.parse(Buffer.concat(chunks).toString()||'{}')
  if(route==='context'){contextSeen++;send({scope:stamp,selectedVaultId:'v',snapshotId:snapshot,sequence:seq,nodes:snapshot==='s1'?nodes():[],edges:[{from:'w',to:'c',relation:'SOURCE_FOR'},{from:'w',to:'b',relation:'SOURCE_FOR'},{from:'w',to:'cfile',relation:'SOURCE_FOR'}],counts:{selected:2,retrieved:seq>7?2:1,read:2,cited:1},replay:{events:events(),truncated:false},...(snapshot==='s1'?{citationAttachment:attachment}:{})});return}
  if(route==='evidence/resolve'){readSeen++;assert.equal(data.expectedVaultId,'v');assert.equal(data.expectedSnapshotId,'s1');assert.equal(data.versionId,'c');send({...attachment.refs[0],snippet:'2.35 mm'});return}
  if(route==='evidence/open'){s.writeHead(200,{'content-type':'text/plain','content-length':raw.length});s.end(raw);return}
  s.writeHead(404,{'content-type':'application/json'});s.end(JSON.stringify({error:'NOT_FOUND'}))
 })
 await new Promise(ok=>server.listen(0,'127.0.0.1',ok));t.after(()=>{server.closeAllConnections();server.close()})
 const browser=await chromium.launch({headless:true,executablePath:process.env.PAIR_TEST_CHROMIUM});t.after(()=>browser.close())
 const page=await browser.newPage({viewport:{width:1440,height:900}}),errors=[],external=[];page.on('pageerror',x=>errors.push(x.message));const base='http://127.0.0.1:'+server.address().port
 await page.route('**/*',r=>{if(r.request().url().startsWith(base)||r.request().url().startsWith('blob:'))return r.continue();external.push(r.request().url());return r.abort()})
 await page.goto(base);const side=page.getByRole('complementary',{name:'知识上下文'}).last(),footer=page.getByRole('region',{name:'本答复附用的知识依据'})
 try{await side.getByText('本答复实际引用',{exact:true}).waitFor({timeout:10000});await footer.waitFor();assert.equal(await side.locator('.kb-family-miniGraph [data-kb-node]').count(),3,'same document+version anchors group in graph, B and C remain distinct');assert.equal(await side.locator('.kb-family-node-list').getByRole('button',{name:/规范.md/}).count(),2)}catch(e){console.log('DIAG',await page.locator('body').innerText(),errors,contextSeen);throw e}
 await footer.getByRole('button',{name:/规范.md/}).click()
 const source=side.getByRole('region',{name:'原文证据'}),open=source.getByRole('button',{name:'打开此版本原件'})
 await source.getByText('2.35 mm',{exact:true}).waitFor();await open.focus();await side.evaluate(el=>{el.style.height='420px';el.querySelector('.kb-family-reader').style.minHeight='620px';el.scrollTop=80});const before=await page.evaluate(()=>document.activeElement.textContent),scroll=await side.evaluate(el=>el.scrollTop);assert.equal(readSeen,1);assert.ok(scroll>0)
 seq=8;hints?.write(JSON.stringify({sequence:seq})+'\n');await side.getByText('有新线索',{exact:false}).waitFor()
 assert.equal(await source.getByText('2.35 mm',{exact:true}).count(),1);assert.equal(await page.evaluate(()=>document.activeElement.textContent),before);assert.equal(await side.evaluate(el=>el.scrollTop),scroll);assert.equal(readSeen,1)
 await side.getByRole('button',{name:'回到实时',exact:true}).click();await side.getByRole('tab',{name:'图谱'}).click();await side.getByRole('button',{name:'2 跳'}).click()
 await side.getByRole('button',{name:'回放上一步'}).click();await side.getByText('回放中',{exact:false}).waitFor();assert.equal(await side.getByRole('region',{name:'本答复实际引用'}).count(),0)
 await side.getByRole('button',{name:'回到实时',exact:true}).click();await side.getByRole('tab',{name:'证据'}).click();await footer.getByRole('button',{name:/规范.md/}).click();await source.waitFor()
 snapshot='s2';seq=9;hints?.write(JSON.stringify({sequence:seq})+'\n');await source.waitFor({state:'hidden'});assert.ok(contextSeen>1)
 assert.deepEqual(errors,[]);assert.deepEqual(external,[])
})
