import test from 'node:test'
import assert from 'node:assert/strict'
import {createServer} from 'node:http'
import {createHash} from 'node:crypto'
import {readFile,mkdir} from 'node:fs/promises'
import {join} from 'node:path'
import {pathToFileURL} from 'node:url'
const lib=process.env.PAIR_TEST_RC4_REACT, playwright=process.env.PAIR_TEST_PLAYWRIGHT_MODULE, executable=process.env.PAIR_TEST_CHROME
const enabled=!!lib&&!!playwright&&!!executable
const client=new URL('../client/index.js',import.meta.url), harness=new URL('./client-host-fixture.js',import.meta.url)
const files=['client.rolldown-runtime.js','client.react.js','client.react-dom.js','client.react-dom-client.js','client.js']
const sha=b=>createHash('sha256').update(b).digest('hex')
const md=Buffer.from('x'.repeat(65535)+'精确分页终点\n'),manifest=Buffer.from('{"source":"synthetic exact old source","coverage":{"kind":"partial"}}')
const hash=sha(Buffer.from('old source')),currentHash=sha(Buffer.from('new source')),reviewDigest='c'.repeat(64),artifactId='artifact-'+'d'.repeat(64),root='raw/pair-artifacts/doc-A/version-old/'+artifactId+'/'
const source={sourceId:'doc-A',versionId:'version-old',sha256:hash,size:10,format:'pdf',displayName:'Synthetic.pdf'}
const artifact={schema:'pair.document-processing/v1',artifactId,docId:'doc-A',versionId:'version-old',sourceSha256:hash,sourceSize:10,processor:{id:'pair-document-v1',version:'0.1.0',options:{pages:[2]}},coverageKind:'partial',anchorCount:1,assetCount:0,evidencePolicy:{kind:'separate-common-locators',commonIdsAreNotEvidenceIds:true,sourceEvidenceFallback:'existing-file-anchor-only'},files:[{kind:'manifest',path:root+'manifest.json',mime:'application/json',sha256:sha(manifest),size:manifest.length},{kind:'markdown',path:root+'extracted.md',mime:'text/markdown',sha256:sha(md),size:md.length}]}
const version=(versionId,sha256,label)=>({versionId,sha256,size:10,displayName:'Synthetic.pdf',label,format:'pdf',parseState:'ready',coverage:{kind:'complete',warnings:[]},anchors:[]})
const versions=[version('version-old',hash,'旧版'),version('version-new',currentHash,'新版')]
const body=async req=>{let data='';for await(const c of req)data+=c;return data?JSON.parse(data):{}}
test('actual RC4 React Chromium fixture: optional exact old-version processing, full paged review/refresh gate, approved list and stale scope clear',{skip:!enabled,timeout:60000},async t=>{
 const {chromium}=await import(pathToFileURL(playwright)),calls=[],active={snapshot:'snapshot-1',seq:1,epoch:1,session:'alpha',pending:false,saved:false,approval:0}
 const state=()=>({catalog:[{id:'vault-A',label:'合成知识库'}],selectedVaultId:'vault-A',sequence:active.seq,scope:{projectId:'project-A',taskId:'task-A',sessionId:active.session,grantGeneration:1,selectionEpoch:active.epoch},selectionMode:'library',capabilities:{documentArtifact:true,canApprove:true,canReject:true,canCompile:true,canImport:true,formats:['pdf']},activeDrafts:active.pending?[{draftId:'draft-art',mode:'kc-native'}]:[],vault:{id:'vault-A',label:'合成知识库',kcCanonical:true,snapshotId:active.snapshot,generation:active.seq,documents:[{docId:'doc-A',title:'Synthetic.pdf',activeVersionId:'version-new',versions}]}})
 const preview=()=>({draftId:'draft-art',mode:'kc-native',canApprove:true,reviewDigest,baseSnapshotId:active.snapshot,baseGeneration:active.seq,changes:[],artifactChangesPaged:true,findings:[],kcOperation:{kind:'document-artifact',documentArtifact:artifact,originalSource:{path:'raw/source.pdf',sha256:hash,size:10},retainsOriginals:true}})
 const server=createServer(async(req,res)=>{try{const path=new URL(req.url,'http://127.0.0.1').pathname,send=(value,code=200)=>{res.writeHead(code,{'content-type':'application/json','cache-control':'no-store'});res.end(JSON.stringify(value))}
  if(path==='/'){res.setHeader('content-type','text/html; charset=utf-8');return res.end('<!doctype html><html lang="zh-CN"><meta charset="utf-8"><body style="margin:0"><main id="view" style="height:100vh"></main><script src="/harness.js"></script>'+files.map(f=>'<script src="/rc4/'+f+'"></script>').join('')+'<script src="/client.js"></script><script>mountNativeFace()</script></body></html>')}
  if(path==='/harness.js'||path==='/client.js'||path.startsWith('/rc4/')&&files.includes(path.slice(5))){res.setHeader('content-type','text/javascript');return res.end(await readFile(path==='/harness.js'?harness:path==='/client.js'?client:join(lib,path.slice(5))))}
  if(path==='/favicon.ico')return res.writeHead(204).end()
  const route=path.replace('/api/pair-kc/v1/',''),p=await body(req);calls.push({route,p})
  if(route==='authority/status')return send({},404)
  if(route==='state'||route==='scope')return send(state())
  if(route.startsWith('kc/document-artifact/')){assert.equal(p.docId,'doc-A');assert.equal(p.versionId,'version-old');assert.equal(p.expectedSourceSha256,hash);assert.equal(p.expectedSnapshotId,active.snapshot);assert.equal(p.expectedVaultId,'vault-A');assert.equal(p.ifScope.sessionId,active.session)}
  if(route==='kc/document-artifact/list')return send({snapshotId:active.snapshot,source,artifacts:active.saved?[artifact]:[]})
  if(route==='kc/document-artifact/prepare'){assert.deepEqual(p.options,{pages:[2]});assert.equal(p.confirmed,true);active.pending=true;active.seq++;return send({draftId:'draft-art',mode:'kc-native',documentArtifact:artifact,committed:false,published:false,draftCommitted:true})}
  if(route==='draft/preview')return send(preview())
  if(route==='kc/document-artifact/draft-page'||route==='kc/document-artifact/read'){
   const inDraft=route.endsWith('draft-page'),file=artifact.files.find(x=>x.kind===p.field),value=p.field==='markdown'?md:manifest
   assert.equal(p.expectedSha256,file.sha256);assert.equal(p.maxBytes,65536)
   if(inDraft){assert.equal(p.draftId,'draft-art');assert.equal(p.expectedReviewDigest,reviewDigest)}else assert.equal(p.artifactId,artifactId)
   const end=Math.min(value.length,p.offset+p.maxBytes)
   return send({artifactId,snapshotId:active.snapshot,field:p.field,mime:file.mime,encoding:'base64',data:value.subarray(p.offset,end).toString('base64'),offset:p.offset,nextOffset:end<value.length?end:null,totalBytes:value.length,sha256:file.sha256,...(inDraft?{draftId:p.draftId,reviewDigest}:{})})
  }
  if(route==='draft/approve'){assert.equal(p.draftId,'draft-art');assert.equal(p.reviewDigest,reviewDigest);active.approval++;active.saved=true;active.pending=false;active.snapshot='snapshot-2';active.seq++;return send({...state(),committed:true})}
  return send({},404)
 }catch(e){res.writeHead(500,{'content-type':'application/json'});res.end(JSON.stringify({error:'FIXTURE_FAILED',message:String(e)}))}})
 await new Promise(r=>server.listen(0,'127.0.0.1',r));t.after(()=>server.close())
 const origin='http://127.0.0.1:'+server.address().port
 const browser=await chromium.launch({headless:true,executablePath:executable,args:['--disable-background-networking','--disable-sync','--no-first-run']});t.after(()=>browser.close())
 const page=await browser.newPage({viewport:{width:1440,height:900}}),errors=[],external=[]
 page.on('pageerror',e=>errors.push(e.message))
 await page.route('**/*',r=>r.request().url().startsWith(origin+'/')?r.continue():(external.push(r.request().url()),r.abort()))
 await page.goto(origin);page.setDefaultTimeout(8000)
 const row=page.getByRole('row',{name:/Synthetic.pdf/});await row.waitFor()
 assert.equal(calls.filter(x=>x.route.startsWith('kc/document-artifact')).length,0)
 await row.getByLabel('Synthetic.pdf 的版本').selectOption('version-old')
 await row.getByRole('button',{name:'保存通用解析成果（可选）'}).click()
 const d=page.getByRole('dialog',{name:'通用解析成果'});await d.waitFor()
 await d.getByLabel('页码（留空为全部）').fill('2')
 const begin=d.getByRole('button',{name:'准备待审成果'});assert.equal(await begin.isDisabled(),true)
 await d.getByLabel('确认仅对上述原件版本进行本机解析').check();await begin.click()
 const review=page.getByRole('dialog',{name:'审阅草稿'});await review.getByRole('heading',{name:'通用解析成果 · 待审阅'}).waitFor()
 const approve=review.getByRole('button',{name:'批准这批改动'}),check=review.getByLabel('我已阅读完整 Markdown 与清单，并核对本次成果范围')
 assert.equal(await approve.isDisabled(),true);assert.equal(await check.isDisabled(),true)
 async function readAll(){
  await review.getByRole('button',{name:'读取完整 Markdown'}).click();await review.getByRole('button',{name:'继续读取 Markdown'}).click();await review.getByRole('button',{name:'完整 Markdown 已读取'}).waitFor()
  assert.match(await review.getByLabel('Markdown 当前完整页').textContent(),/精确分页终点/)
  await review.getByRole('button',{name:'读取完整 清单'}).click();await review.getByRole('button',{name:'完整 清单 已读取'}).waitFor()
  await check.check();assert.equal(await approve.isEnabled(),true)
 }
 await readAll();await review.getByRole('button',{name:'刷新差异'}).click()
 await review.getByRole('heading',{name:'通用解析成果 · 待审阅'}).waitFor();assert.equal(await approve.isDisabled(),true);assert.equal(await check.isDisabled(),true)
 await readAll()
 if(process.env.PAIR_TEST_ARTIFACT_SCREENSHOTS){await mkdir(process.env.PAIR_TEST_ARTIFACT_SCREENSHOTS,{recursive:true});await approve.scrollIntoViewIfNeeded();await page.screenshot({path:join(process.env.PAIR_TEST_ARTIFACT_SCREENSHOTS,'artifact-review.png')})}
 await approve.click();await page.getByText('本次审阅的改动已发布。',{exact:true}).waitFor();assert.equal(active.approval,1)
 await page.getByRole('row',{name:/Synthetic.pdf/}).getByLabel('Synthetic.pdf 的版本').selectOption('version-old')
 await page.getByRole('row',{name:/Synthetic.pdf/}).getByRole('button',{name:'保存通用解析成果（可选）'}).click()
 await d.getByRole('button',{name:'查看已保存成果'}).click()
 await d.getByRole('button',{name:'读取完整 Markdown'}).click();await d.getByRole('button',{name:'继续读取 Markdown'}).waitFor()
 assert.equal(calls.filter(x=>x.route==='kc/document-artifact/prepare').length,1)
 active.session='beta';active.epoch++;active.seq++;await page.evaluate(()=>qa.scope('beta'));await d.waitFor({state:'hidden'})
 assert.equal(await page.getByLabel('Markdown 当前完整页').count(),0)
 assert.deepEqual(errors,[]);assert.deepEqual(external,[])
})
