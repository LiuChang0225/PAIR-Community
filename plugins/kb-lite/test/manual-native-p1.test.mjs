async function openKBManagement(page){const menu=page.locator('details.fm-manage');if(!(await menu.evaluate(el=>el.open)))await menu.locator('summary').click()}
import test from 'node:test'
import assert from 'node:assert/strict'
import {createRequire} from 'node:module'
import {fileURLToPath,pathToFileURL} from 'node:url'
import {join} from 'node:path'
import {tmpdir} from 'node:os'
import {mkdtemp,realpath,mkdir,rm,readFile,writeFile} from 'node:fs/promises'
import {execFileSync} from 'node:child_process'
import {randomUUID,createHash} from 'node:crypto'
import {createRegistry} from '../core/registry.mjs'
import {createLiteService} from '../host/lite-service.mjs'
import * as native from '../host/lite-cordis.mjs'
const root=fileURLToPath(new URL('../',import.meta.url)),req=createRequire(import.meta.url)
const prefix=process.env.PAIR_LITE_NATIVE_PREFIX,python=process.env.PAIR_KC_PYTHON,upstream=process.env.PAIR_KC_UPSTREAM,react=process.env.PAIR_TEST_RC4_REACT
const skip=!prefix||!python||!upstream||!react
const assets=['client.rolldown-runtime.js','client.react.js','client.react-dom.js','client.react-dom-client.js','client.js']
test('P1 real Chromium + native Cordis WebServer and KC/Core: actual template/approval, manual edit/rejection, exact archive/restore and consent on synthetic excerpt. Synthetic role/slot/editor; NOT full PAIR runtime or a model',{skip,timeout:125000},async t=>{
 const r=createRequire(join(prefix,'package.json')), {Context}=await import(pathToFileURL(r.resolve('@deepseek-ai/cordis'))),
   web=await import(pathToFileURL(r.resolve('@deepseek-ai/dsh-host-webserver')))
 const {chromium}=req('playwright'),ctx=new Context()
 t.after(()=>ctx.fiber.dispose())
 const tmp=await realpath(await mkdtemp(join(tmpdir(),'pair-lite-browser-core-')));t.after(()=>rm(tmp,{recursive:true,force:true}))
 const dataRoot=join(tmp,'data'),jobs=join(tmp,'jobs'),inputs=join(tmp,'inputs')
 await mkdir(dataRoot);await mkdir(jobs);execFileSync(python,['-B',join(root,'test/core-fixtures.py'),inputs])
 const registry=await createRegistry({dataRoot,python,upstream})
 const life=new AbortController(),authority={principal:'browser-fixture-owner',project:'project-alpha',session:'alpha',task:'manager-fixture',grantGeneration:'g1',signal:life.signal}
 const peer={id:'fixture-peer',signal:life.signal},agent={},token=randomUUID(),grants=new Set()
 ctx.on('webserver/authorize',request=>request.headers['x-fixture-token']===token?{kind:'allow',peer}:{kind:'deny',status:401})
 await ctx.plugin(web.WebServer??web.default,{host:'127.0.0.1',port:0,compression:'none'}).await()
 const origin=ctx.get('webServer').getOrigin()
 let service,prepared=false;const receipts=[]
 const text='Synthetic conversation excerpt: a proposed calibration time is 9 minutes; not verified engineering evidence.',selectedSha=createHash('sha256').update(text).digest('hex');
 const choice={selectionReceiptId:'selection-receipt-lab',consentId:'consent-lab-text-1',selectedText:text,provenance:{sessionOpaqueId:'alpha',selectionId:'excerpt-lab-1',selectedAt:'2026-12-25T00:00:00.000Z',turnRefs:['synthetic-turn-1'],excerptSha256:selectedSha,approvedBy:authority.principal}};
 service=createLiteService({registry,python,upstream,tempRoot:jobs,
  platformCapabilities:{wikiRead:true,rawRead:true,ingest:true,review:true},p1Capabilities:{templateEdit:true,manualEdit:true,impact:true,documentLifecycle:true,distill:true},
  resolveUiScope:ref=>ref===peer&&!life.signal.aborted?authority:null,resolveAgentScope:a=>a===agent&&!life.signal.aborted?authority:null,
  humanCapabilities:()=>({canApprove:true,canReject:true,canRestore:true,canManageDocuments:true,canDistill:true}),
  authorizeSessionSelection:async({phase,authority:a,actor,selectionReceiptId,excerptSha256})=>{
   if(a!==authority)return null;
   if(phase==='preview'&&actor===peer){prepared=true;return choice}
   return prepared&&(actor===peer||actor===agent)&&selectionReceiptId===choice.selectionReceiptId&&excerptSha256===selectedSha?choice:null
  },humanApproval:({peer:p,authority:a})=>p===peer&&a===authority,
  authorizeSourceRead:async({actor,purpose,docId,versionId})=>{
    const k=docId+'/'+versionId;if(actor===peer&&purpose==='compile'){grants.add(k);return true}
    return grants.has(k)&&(actor===agent||actor===peer)
  },
  requestAgentBuild:async({draftId,bindAgent,signal})=>{
    // Deterministic test editor uses the actual native Host's scoped tool calls.
    // It intentionally is not a model/Agent content quality test.
    await bindAgent(agent)
    const list=await service.agentCall(agent,'pair_kb_lite_list_draft_sources',{draftId},signal)
    const doc=list[0],ref={docId:doc.docId,versionId:doc.versionId,anchorId:prepared?(doc.anchors.find(x=>x.locatorType!=='file'&&x.anchorId!=='file')||doc.anchors[0]).anchorId:'page-2'}
    const src=await service.agentCall(agent,'pair_kb_lite_read_draft_source',{draftId,...ref},signal)
    if(prepared){assert.ok((src.snippet??src.text).includes('proposed calibration'));}else assert.match(src.snippet,/2\.35 mm/)
    const markdown=['---','title: "实际合成验证要求"','type: concept','description: "Synthetic acceptance fixture"','status: stable','generated:','  by: "deterministic-test-editor"','  at: "2026-12-25T00:00:00Z"','x-pair-product:','  product: "IrisTray"','  variant: "X"','  topic: "Requirement"','  conditions: "22 C"','sources:','  - id: evidence-1','    resource: "/raw/'+ref.docId+'/'+ref.versionId+'.md"','x-pair-evidence:','  - docId: "'+ref.docId+'"','    versionId: "'+ref.versionId+'"','    anchorId: "page-2"','---','','# 实际合成验证要求','','这个合成样本规定 SR-08 上限为 2.35 mm。',''].join('\n')
    const resulting=prepared?markdown.replaceAll('实际合成验证要求','会话中的提议').replace('anchorId: "page-2"','anchorId: "'+ref.anchorId+'"').replace('这个合成样本规定 SR-08 上限为 2.35 mm。','会话记录提议九分钟。未经验证，不作为工程事实。'):markdown
    await service.agentCall(agent,'pair_kb_lite_submit_draft',{draftId,pages:[{path:prepared?'wiki/concepts/discussion.md':'wiki/concepts/spec.md',markdown:resulting}]},signal)
  }
 })
 native.provideLiteService(ctx,service);const fiber=ctx.plugin(native);await fiber.await()
 const staticRoutes=new Map([['/harness.js',join(root,'test/client-host-fixture.js')],['/client.js',join(root,'client/index.js')],...assets.map(f=>['/rc4/'+f,join(react,f)])])
 const html='<!doctype html><html lang="zh-CN"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>Actual Lite core · RC4 browser fixture</title></head><body style="margin:0"><main id="view" style="height:100vh"></main><script src="/harness.js"></script>'+assets.map(f=>'<script src="/rc4/'+f+'"></script>').join('')+'<script src="/client.js"></script><script>mountNativeFace()</script></body></html>'
 const staticDisposers=[ctx.get('webServer').register({kind:'exact',path:'/',auth:'required',handler:(_req,res)=>{res.writeHead(200,{'content-type':'text/html; charset=utf-8'});res.end(html)}})]
 for(const [path,file] of staticRoutes)staticDisposers.push(ctx.get('webServer').register({kind:'exact',path,auth:'required',handler:async(_req,res)=>{res.writeHead(200,{'content-type':'text/javascript; charset=utf-8'});res.end(await readFile(file))}}))
 t.after(()=>{for(const off of staticDisposers)off()})
 const browser=await chromium.launch({headless:true,...(process.env.PAIR_TEST_CHROMIUM?{executablePath:process.env.PAIR_TEST_CHROMIUM}:{})})
 t.after(()=>browser.close())
 const page=await browser.newPage({viewport:{width:1120,height:780},extraHTTPHeaders:{'x-fixture-token':token}})
 const errors=[],external=[],trace=[];let done=false
 t.after(async()=>{if(!done&&!page.isClosed()){const text=await page.locator('body').innerText().catch(()=>'<unavailable>');console.log('synthetic failure UI:',text.slice(0,2000));console.log('synthetic request trace',JSON.stringify(trace.slice(-16)))}})
 page.on('response',async r=>{const u=new URL(r.url());if(u.pathname.startsWith('/api/pair-kc/')){const before={path:u.pathname,status:r.status()};if(r.status()>=400)try{before.error=(await r.json()).error}catch{}trace.push(before)}})
 page.on('pageerror',e=>errors.push(e.message))
 await page.route('**/*',route=>{const url=route.request().url();if(url.startsWith(origin)||url.startsWith('blob:'))return route.continue();external.push(new URL(url).protocol);return route.abort()})
 await page.goto(origin);page.setDefaultTimeout(10000)
 try{
 await page.getByRole('button',{name:'创建第一个知识库'}).click()
 await page.getByLabel('知识库名称').fill('独立合成知识库')
 await page.getByRole('combobox',{name:'Wiki 模板'}).selectOption('product-v1')
 await page.getByRole('button',{name:'创建',exact:true}).click()
 await page.getByRole('heading',{name:'从一份原始资料开始'}).waitFor()
 const source=await readFile(join(inputs,'B','same.pdf'))
 const chooserP=page.waitForEvent('filechooser');await page.getByRole('button',{name:'导入文档',exact:true}).first().click();const chooser=await chooserP;await chooser.setFiles({name:'合成规格 B.pdf',mimeType:'application/pdf',buffer:source})
 await page.getByRole('button',{name:'导入这 1 份原件'}).click()
 await page.getByRole('button',{name:'合成规格 B.pdf',exact:true}).waitFor()
 await page.getByRole('checkbox',{name:'选择 合成规格 B.pdf'}).check()
 await page.getByRole('button',{name:'编译所选 1 份'}).click()
 await page.getByRole('button',{name:'生成待审草稿'}).click()
 await page.getByRole('button',{name:'查看草稿',exact:false}).waitFor()
 await page.getByRole('button',{name:'查看草稿',exact:false}).first().click()
 const reviewSel=()=>page.getByRole('dialog',{name:'审阅草稿'})
 const awaitReview=async()=>{const node=reviewSel(),deadline=Date.now()+13000;while(Date.now()<deadline){const accept=node.getByRole('button',{name:'批准这批改动'});if(await accept.count()&&await accept.isEnabled())return;const retry=node.getByRole('button',{name:'重试读取差异'});if(await retry.count()&&await retry.isEnabled()){if(!(await node.getByRole('alert').innerText()).includes('正在保存另一项操作'))throw Error('unexpected review failure: '+(await node.innerText()).slice(-340));await page.waitForTimeout(200);await retry.click();continue}const refresh=node.getByRole('button',{name:'刷新差异'});if(await refresh.count()&&await refresh.isEnabled())await refresh.click();await page.waitForTimeout(200)}throw Error('genuine review did not become approvable: '+(await node.innerText()).slice(-1000))}
 await awaitReview()
 if(process.env.PAIR_LITE_SCREENSHOTS){await mkdir(process.env.PAIR_LITE_SCREENSHOTS,{recursive:true});await page.screenshot({path:join(process.env.PAIR_LITE_SCREENSHOTS,'review-real-core.png')})}
 await page.getByRole('button',{name:'批准这批改动'}).click()
 await page.getByRole('status').filter({hasText:'本次审阅'}).waitFor()
 await page.getByRole('tab',{name:'Wiki'}).click()
 await page.getByRole('button',{name:'实际合成验证要求',exact:true}).click();await page.getByRole('heading',{name:'实际合成验证要求',exact:true}).first().waitFor()
 if(process.env.PAIR_LITE_SCREENSHOTS)await page.screenshot({path:join(process.env.PAIR_LITE_SCREENSHOTS,'wiki-real-core.png')})
 const snap=async(n)=>{if(process.env.PAIR_LITE_SCREENSHOTS){await mkdir(process.env.PAIR_LITE_SCREENSHOTS,{recursive:true});await page.screenshot({path:join(process.env.PAIR_LITE_SCREENSHOTS,n+'.png')})}}
 const facts=async()=>service.state(peer), data=await facts();assert.equal(data.vault.documents.length,1);const firstDoc=data.vault.documents[0],firstSnapshot=data.vault.snapshotId,exactVersion=firstDoc.activeVersionId;await page.locator('article.fm-article').getByLabel('页面操作',{exact:true}).click();const p=page.getByRole('button',{name:'提出修订'});await p.click()
 const ed=page.getByRole('dialog',{name:'提出 Wiki 修订'});await ed.getByLabel('修改内容').fill('# 人工核对（合成）\n\n本次提出的改动只作流程验证，不改原始测量。');await ed.getByRole('button',{name:'生成待审修订'}).click();await page.getByText('修订草稿已建立，请核对差异。').waitFor();await page.getByRole('button',{name:'查看草稿'}).click();await awaitReview();await reviewSel().getByText('本次提出的改动只作流程验证，不改原始测量。',{exact:false}).first().waitFor();await snap('01-manual-review-real');await reviewSel().getByRole('button',{name:'拒绝草稿'}).click();await page.getByText('已拒绝，正式 Wiki 没有变化。').waitFor();assert.equal((await facts()).vault.snapshotId,firstSnapshot);receipts.push('manual body changed only in private candidate; reject leaves same published snapshot');
 await openKBManagement(page);await page.getByRole('button',{name:'Wiki 模板',exact:true}).click();let tm=page.getByRole('dialog',{name:'Wiki 组织模板'});await tm.getByRole('button',{name:'新建模板',exact:true}).click();await tm.getByLabel('模板名称').fill('独立校验模板');await tm.getByLabel('模板标识').fill('sensor-qa');await tm.getByRole('button',{name:'添加字段'}).click();const f=tm.locator('fieldset').last();await f.getByLabel('名称',{exact:true}).fill('试验条件');await f.getByLabel('标识',{exact:true}).fill('conditions');await f.getByRole('checkbox',{name:'必填'}).check();await tm.getByRole('button',{name:'预览模板变更'}).click();await tm.getByRole('button',{name:'批准并保存模板版本'}).waitFor();await snap('02-template-review-real');await tm.getByRole('button',{name:'关闭',exact:true}).click();await page.getByRole('button',{name:'恢复模板待审草稿'}).click();await page.getByRole('button',{name:'恢复并查看差异'}).click();await tm.getByText('对现有页面的影响',{exact:true}).waitFor();await tm.getByRole('button',{name:'批准并保存模板版本'}).click();await tm.getByText('模板版本已保存',{exact:true}).waitFor();assert.equal((await facts()).vault.template.templateId,'product-v1');assert.equal((await facts()).vault.snapshotId,firstSnapshot);await tm.getByRole('button',{name:'关闭',exact:true}).click();receipts.push('template version registered after dedicated review/resume; active template and published snapshot unchanged');
 await page.getByRole('tab',{name:'文档',exact:true}).click();await page.getByRole('button',{name:firstDoc.title,exact:true}).click();await page.getByRole('button',{name:'查看此版本影响'}).click();const im=page.getByRole('dialog',{name:'原件版本影响'});await im.getByRole('button',{name:'实际合成验证要求',exact:true}).waitFor();await im.getByRole('button',{name:'关闭',exact:true}).click();receipts.push('version impact resolves to approved source-backed Wiki note');
 await page.getByRole('button',{name:firstDoc.title,exact:true}).click();await page.getByRole('button',{name:'归档此文档'}).click();const ar=page.getByRole('dialog',{name:'归档文档'});await ar.getByRole('button',{name:'预览归档影响'}).click();await ar.getByText('受影响的已发布页面',{exact:true}).waitFor();assert.equal((await facts()).vault.documents[0].archived,false);await snap('03-archive-preview-real');await ar.getByRole('button',{name:'关闭',exact:true}).click();await page.getByRole('button',{name:'恢复文档状态变更'}).click();await page.getByRole('button',{name:'恢复并查看差异'}).click();await ar.getByRole('button',{name:'批准归档'}).click();await page.getByRole('button',{name:'已归档 1'}).click();let archived=(await facts()).vault.documents[0];assert.equal(archived.archived,true);await page.getByRole('button',{name:firstDoc.title,exact:true}).click();await page.getByRole('button',{name:'恢复此文档'}).click();const ur=page.getByRole('dialog',{name:'恢复文档'});await ur.getByRole('button',{name:'预览恢复影响'}).click();await ur.getByRole('button',{name:'批准恢复'}).click();await page.getByRole('button',{name:'使用中 1'}).click();await page.getByRole('button',{name:firstDoc.title,exact:true}).waitFor();const after=(await facts()).vault;assert.equal(after.documents[0].archived,false);assert.equal(after.documents[0].activeVersionId,exactVersion);assert.equal(after.snapshotId,firstSnapshot);receipts.push('archive+restore two approvals; same immutable original version and published snapshot');
 assert.equal(prepared,false);await page.getByRole('button',{name:'从对话选段建草稿'}).click();const dr=page.getByRole('dialog',{name:'将当前选段整理为 Wiki 草稿'});await dr.getByText(text,{exact:true}).waitFor();assert.equal((await facts()).vault.documents.length,1);assert.equal((await facts()).activeDrafts.some(x=>x.mode==='distill'),false);await snap('04-explicit-excerpt-real');await dr.getByRole('button',{name:'同意，仅用此选段生成草稿'}).click();await page.getByRole('button',{name:'查看草稿'}).click();await awaitReview();await reviewSel().getByText('来源是当前对话选段，不是已验证的工程事实').waitFor();await reviewSel().getByText(text,{exact:true}).waitFor();assert.equal(await reviewSel().getByRole('button',{name:'来源 1'}).count(),0);assert.equal((await facts()).vault.documents.length,1);await snap('05-distill-review-real');await reviewSel().getByRole('button',{name:'批准这批改动'}).click();await page.getByRole('status').filter({hasText:'本次审阅'}).waitFor();const distillState=await facts();assert.equal(distillState.vault.documents.length,2);assert.notEqual(distillState.vault.snapshotId,firstSnapshot);receipts.push('distill private draft only after consent; review tracks exact selected excerpt and publication newly adds a source. No conversation scan or third-party size/model calls.');
 assert.equal(trace.filter(r=>r.status>=400).every(r=>r.status===429&&r.error==='VAULT_BUSY'),true);
 await openKBManagement(page);await page.getByRole('button',{name:'关闭此库'}).click()
 await page.getByRole('heading',{name:'知识库总览',exact:true}).waitFor()
 assert.equal(await page.locator('.fm-library-card[aria-current=true]').count(),0)
 assert.deepEqual(errors,[]);assert.deepEqual(external,[])
 if(process.env.PAIR_LITE_SCREENSHOTS)await writeFile(join(process.env.PAIR_LITE_SCREENSHOTS,'p1-real-core.json'),JSON.stringify({scope:'synthetic actor/peer/selection/editor/React slots, actual native RC4 Cordis WebServer, KC and Core; not full PAIR/real Agent',chromium:browser.version(),receipts,requests:trace,external,errors},null,2));console.log('P1 actual checks:',receipts);done=true;await page.close();await fiber.dispose();await service.close()
 }catch(err){console.log('synthetic failure UI', (await page.locator('body').innerText().catch(()=>'<unavailable>')).slice(0,2200));console.log('synthetic trace',JSON.stringify(trace.slice(-18)));throw err}
})
