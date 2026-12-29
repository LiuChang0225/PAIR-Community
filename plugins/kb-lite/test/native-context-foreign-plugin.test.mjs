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
test('Another real native Cordis plugin -> agent-scoped DSH 0.4 RC1 ToolsService.execute -> official KC -> NDJSON hint -> PAIR KB Lite right tab twice bound to actual snapshot; synthetic task/user/editor/citation verifier, not full PAIR',{skip,timeout:125000},async t=>{
 const r=createRequire(join(prefix,'package.json')), {Context}=await import(pathToFileURL(r.resolve('@deepseek-ai/cordis'))),
   web=await import(pathToFileURL(r.resolve('@deepseek-ai/dsh-host-webserver')))
 const {chromium}=req('playwright'),ctx=new Context()
 t.after(()=>ctx.fiber.dispose())
 const tmp=await realpath(await mkdtemp(join(tmpdir(),'pair-lite-browser-core-')));t.after(()=>rm(tmp,{recursive:true,force:true}))
 const dataRoot=join(tmp,'data'),jobs=join(tmp,'jobs'),inputs=join(tmp,'inputs')
 await mkdir(dataRoot);await mkdir(jobs);execFileSync(python,['-B',join(root,'test/context-fixture.py'),inputs])
 const registry=await createRegistry({dataRoot,python,upstream})
 const life=new AbortController(),authority={principal:'browser-fixture-owner',project:'project-alpha',session:'alpha',task:'manager-fixture',turnId:'qa-review-turn',grantGeneration:'g1',signal:life.signal}
 const peer={id:'fixture-peer',signal:life.signal},agent={id:'alpha'},token=randomUUID(),grants=new Set()
 ctx.on('webserver/authorize',request=>request.headers['x-fixture-token']===token?{kind:'allow',peer}:{kind:'deny',status:401})
 await ctx.plugin(web.WebServer??web.default,{host:'127.0.0.1',port:0,compression:'none'}).await()
 const origin=ctx.get('webServer').getOrigin()
 let service,prepared=false,nativeProof=null,consultation=null,callsByConsumer=0;const receipts=[]
 const text='Synthetic conversation excerpt: a proposed calibration time is 9 minutes; not verified engineering evidence.',selectedSha=createHash('sha256').update(text).digest('hex');
 const choice={selectionReceiptId:'selection-receipt-lab',consentId:'consent-lab-text-1',selectedText:text,provenance:{sessionOpaqueId:'alpha',selectionId:'excerpt-lab-1',selectedAt:'2026-12-25T00:00:00.000Z',turnRefs:['synthetic-turn-1'],excerptSha256:selectedSha,approvedBy:authority.principal}};
 service=createLiteService({registry,python,upstream,tempRoot:jobs,
  platformCapabilities:{wikiRead:true,rawRead:true,ingest:true,review:true},p1Capabilities:{context:true,documentBinding:true,templateEdit:true,manualEdit:true,impact:true,documentLifecycle:true,distill:true},
  resolveUiScope:ref=>ref===peer&&!life.signal.aborted?authority:null,resolveAgentScope:a=>a===agent&&!life.signal.aborted?authority:null,
  humanCapabilities:()=>({canApprove:true,canReject:true,canRestore:true,canManageDocuments:true,canDistill:true}),
  authorizeSessionSelection:async({phase,authority:a,actor,selectionReceiptId,excerptSha256})=>{
   if(a!==authority)return null;
   if(phase==='preview'&&actor===peer){prepared=true;return choice}
   return prepared&&(actor===peer||actor===agent)&&selectionReceiptId===choice.selectionReceiptId&&excerptSha256===selectedSha?choice:null
  },humanApproval:({peer:p,authority:a})=>p===peer&&a===authority,
  verifyCitation:async ({proof,agent:caller,authority:auth})=>nativeProof&&proof===nativeProof&&caller===agent&&auth===authority&&consultation?.callId==='qa-consult-1'&&proof.callId===consultation.callId?{turnId:authority.turnId,callId:proof.callId,notePath:proof.notePath,ref:proof.ref,label:'被引用的合成原件'}:null,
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
 const load=async n=>{
  const name='@deepseek-ai/'+n
  try{return await import(pathToFileURL(r.resolve(name)))}catch(e){
    // The sealed native pnpm runtime need not expose every transitive package
    // as an application-root dependency. Resolve the same verified official
    // workspace package's own export for this test fixture only.
    const paths={'dsh-session-data':'packages/core/session-data','dsh-session-projection':'packages/session/session-projection','dsh-system-prompt':'packages/core/system-prompt','dsh-tools':'packages/core/tools','dsh-scope':'packages/core/scope'}
    const base=n.split('/')[0],workspace=process.env.PAIR_KC_NATIVE_UPSTREAM
    if(e?.code!=='MODULE_NOT_FOUND'||!workspace||!paths[base])throw e
    const manifest=join(workspace,paths[base],'package.json'),pkg=JSON.parse(await readFile(manifest,'utf8'))
    assert.equal(pkg.name,'@deepseek-ai/'+base);assert.equal(pkg.version,'0.4.0-rc.1')
    return import(pathToFileURL(createRequire(manifest).resolve(name)))
  }
 }
 const {SessionDataService}=await load('dsh-session-data'),{default:SessionProjections}=await load('dsh-session-projection'),{default:SystemPrompt}=await load('dsh-system-prompt'),{default:ToolsService,defineTool}=await load('dsh-tools'),{NativeToolRegistry}=await load('dsh-tools/pipeline'),{createScope}=await load('dsh-scope')
 for(const Plugin of [SessionDataService,SessionProjections,SystemPrompt,ToolsService])await ctx.plugin(Plugin).await()
 native.provideLiteService(ctx,service,{defineTool});const fiber=ctx.plugin(native);await fiber.await()
 const enrolled=ctx.plugin({name:'qa-agent-owner',inject:['tools'],apply(c){const world=createScope(c,agent);agent.ctx=world.ctx;world.ctx.tools.setRoot(new NativeToolRegistry());const off=native.installLiteAgentTools({agent,service,defineTool});c.effect(()=>off)}});await enrolled.await()
 const consumerFiber=ctx.plugin({name:'synthetic-engineering-review-plugin',inject:['tools','webServer'],apply(c){
   c.effect(()=>c.webServer.register({kind:'exact',path:'/qa-engineering-review/consult',auth:'required',handler:async(req,res)=>{
    if(req.method!=='POST'||req.headers.origin!==origin){res.writeHead(403);res.end();return}
    try{const id='qa-consult-'+(++callsByConsumer);const batch=await c.tools.execute({agent,signal:life.signal,calls:[{type:'tool-call',id,name:'kc_read_note',arguments:JSON.stringify({path:'wiki/concepts/spec.md'})}]});
    const result=batch.results[0];assert.equal(result.callId,id);assert.equal(result.result.isError,false,JSON.stringify(result.result));const v=result.result.value;assert.equal(v?.structuredContent?.path,'wiki/concepts/spec.md');consultation={callId:result.callId,path:v.structuredContent.path};
    res.writeHead(200,{'content-type':'application/json','cache-control':'no-store'});res.end('{"consulted":true}')
    }catch(e){console.log('native consumer error:',String(e.message).slice(0,320));res.writeHead(500);res.end('query unavailable')}
   }}))
 }});await consumerFiber.await()
 const staticRoutes=new Map([['/harness.js',join(root,'test/context-consumer-fixture.js')],['/client.js',join(root,'client/index.js')],...assets.map(f=>['/rc4/'+f,join(react,f)])])
 const html='<!doctype html><html lang="zh-CN"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>Actual Lite core · DSH 0.4 RC1 browser fixture</title></head><body style="margin:0"><main id="view" style="height:100vh"></main><script src="/harness.js"></script>'+assets.map(f=>'<script src="/rc4/'+f+'"></script>').join('')+'<script src="/client.js"></script><script>mountNativeFace()</script></body></html>'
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
 const facts=()=>service.state(peer),baseState=await facts(),doc=baseState.vault.documents[0];assert.ok(doc.activeVersionId)
 const side=()=>page.getByRole('complementary',{name:'知识上下文'}), getN=()=>page.evaluate(()=>qa.clock())
 const before=await getN();assert.equal(before,0);await page.evaluate(()=>qa.area('engineering'));await page.getByRole('heading',{name:'工程审阅插件（合成）'}).waitFor();assert.equal(await page.locator('.kb-miniGraph').count(),0)
 await page.getByRole('button',{name:'调用知识库查询依据'}).click();await side().getByRole('heading',{name:'知识上下文',exact:true}).waitFor();const read=side().locator('.kb-family-node-list').getByRole('button',{name:/实际合成验证要求.*(?:Agent 已读|检索到)/}).last();await read.waitFor();assert.equal(await side().locator('.kb-family-node-list .kb-context-mark').filter({hasText:'实际引用'}).count(),0);assert.equal(await getN(),1);assert.equal(callsByConsumer,1);await read.click();await side().getByRole('button',{name:'来源 1'}).waitFor()
 if(process.env.PAIR_LITE_SCREENSHOTS){await mkdir(process.env.PAIR_LITE_SCREENSHOTS,{recursive:true});await page.screenshot({path:join(process.env.PAIR_LITE_SCREENSHOTS,'01-other-plugin-retrieved.png')})}
 // This is a trusted test final-message collector fixture, not a message from the browser.
 await assert.rejects(service.recordCitation(agent,{type:'unverified-browser-text'},life.signal),e=>e.code==='CITATION_NOT_VERIFIED');
 nativeProof=Object.freeze({callId:consultation.callId,notePath:consultation.path,ref:{docId:doc.docId,versionId:doc.activeVersionId,anchorId:'page-2'}});await service.recordCitation(agent,nativeProof,life.signal)
 await side().getByText('有新线索',{exact:false}).waitFor();await side().getByRole('button',{name:'回到实时'}).click();const mark=side().locator('.kb-family-node-list').getByRole('button',{name:/实际合成验证要求.*实际引用/});await mark.waitFor();assert.equal(await getN(),1);await mark.click();await side().getByRole('button',{name:'来源 1'}).click()
 const dialog=side().getByRole('region',{name:'原文证据'});await dialog.waitFor();await dialog.getByText('2.35 mm.',{exact:false}).waitFor();await dialog.getByRole('button',{name:'打开此版本原件'}).click();const href=dialog.getByRole('link',{name:/保存此版本 (PDF|原件)|保存此版本原件/});await href.waitFor();const d=page.waitForEvent('download');await href.click();const orig=await readFile(await(await d).path());assert.equal(createHash('sha256').update(orig).digest('hex'),createHash('sha256').update(source).digest('hex'));await page.getByRole('heading',{name:'工程审阅插件（合成）'}).waitFor()
 if(process.env.PAIR_LITE_SCREENSHOTS)await page.screenshot({path:join(process.env.PAIR_LITE_SCREENSHOTS,'02-other-plugin-verified-cited.png')})
 receipts.push('Separate real Cordis plugin -> official DSH 0.4 RC1 agent-scoped ToolsService.execute / NativeToolRegistry/defineTool -> actual selected Wiki note. Current-task NDJSON hint auto-opens native UI once. Retrieval alone does not mark as cited. Synthetic trusted final-message receipt required; exact immutable original PDF page 2 bytes match.');
 await page.evaluate(()=>qa.area('engineering'));await page.getByRole('button',{name:'调用知识库查询依据'}).click();await page.waitForTimeout(500);assert.equal(callsByConsumer,2);assert.equal(await getN(),1);assert.equal(await side().count(),0);receipts.push('A repeated actual foreign-plugin read leaves manually collapsed right panel closed.');
 await page.evaluate(()=>qa.area('main'));await page.locator('.fm-manage>summary').click();await page.getByRole('button',{name:'关闭此库'}).waitFor()
 await page.getByRole('button',{name:'关闭此库'}).click()
 await page.getByRole('heading',{name:'知识库总览',exact:true}).waitFor()
 assert.equal(await page.locator('.fm-library-card[aria-current=true]').count(),0)
 assert.deepEqual(errors,[]);assert.deepEqual(external,[])
 if(process.env.PAIR_LITE_SCREENSHOTS)await writeFile(join(process.env.PAIR_LITE_SCREENSHOTS,'p1-native-cross-plugin.json'),JSON.stringify({scope:'real official Cordis/Tools/Scope/SystemPrompt/SessionData/Projections/NativeToolRegistry/Peer-protected WebServer/KC/Core and independent Cordis consumer. Synthetic Agent handle, actor/peer, reviewed note & trusted citation collector; UI slots fixture, not a real model or full PAIR shell.',crossPluginCalls:callsByConsumer,chromium:browser.version(),receipts,requests:trace,external,errors},null,2));console.log('P1 actual checks:',receipts);done=true;await page.close();await fiber.dispose();await service.close()
 }catch(err){console.log('synthetic failure UI', (await page.locator('body').innerText().catch(()=>'<unavailable>')).slice(0,2200));console.log('synthetic trace',JSON.stringify(trace.slice(-18)));throw err}
})
