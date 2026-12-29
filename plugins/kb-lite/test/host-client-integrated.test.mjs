async function openKBManagement(page){const menu=page.locator('details.fm-manage');if(!(await menu.evaluate(el=>el.open)))await menu.locator('summary').click()}
import test from 'node:test'
import assert from 'node:assert/strict'
import {createRequire} from 'node:module'
import {fileURLToPath,pathToFileURL} from 'node:url'
import {join} from 'node:path'
import {tmpdir} from 'node:os'
import {mkdtemp,realpath,mkdir,rm,readFile} from 'node:fs/promises'
import {execFileSync} from 'node:child_process'
import {randomUUID} from 'node:crypto'
import {createRegistry} from '../core/registry.mjs'
import {createLiteService} from '../host/lite-service.mjs'
import * as native from '../host/lite-cordis.mjs'
const root=fileURLToPath(new URL('../',import.meta.url)),req=createRequire(import.meta.url)
const prefix=process.env.PAIR_LITE_NATIVE_PREFIX,python=process.env.PAIR_KC_PYTHON,upstream=process.env.PAIR_KC_UPSTREAM,react=process.env.PAIR_TEST_RC4_REACT
const skip=!prefix||!python||!upstream||!react
const assets=['client.rolldown-runtime.js','client.react.js','client.react-dom.js','client.react-dom-client.js','client.js']
test('real Chromium + RC4 React slot fixture + actual official Cordis WebServer + actual KC/Core: interactive source-to-reviewed Wiki/original; synthetic Agent editor only, not complete PAIR shell or production model',{skip,timeout:90000},async t=>{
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
 let service
 service=createLiteService({registry,python,upstream,tempRoot:jobs,
  platformCapabilities:{wikiRead:true,rawRead:true,ingest:true,review:true},
  resolveUiScope:ref=>ref===peer&&!life.signal.aborted?authority:null,resolveAgentScope:a=>a===agent&&!life.signal.aborted?authority:null,
  humanCapabilities:()=>({canApprove:true,canReject:true,canRestore:true}),humanApproval:({peer:p,authority:a})=>p===peer&&a===authority,
  authorizeSourceRead:async({actor,purpose,docId,versionId})=>{
    const k=docId+'/'+versionId;if(actor===peer&&purpose==='compile'){grants.add(k);return true}
    return grants.has(k)&&(actor===agent||actor===peer)
  },
  requestAgentBuild:async({draftId,bindAgent,signal})=>{
    // Deterministic test editor uses the actual native Host's scoped tool calls.
    // It intentionally is not a model/Agent content quality test.
    await bindAgent(agent)
    const list=await service.agentCall(agent,'pair_kb_lite_list_draft_sources',{draftId},signal)
    const doc=list[0],ref={docId:doc.docId,versionId:doc.versionId,anchorId:'page-2'}
    const src=await service.agentCall(agent,'pair_kb_lite_read_draft_source',{draftId,...ref},signal)
    assert.match(src.snippet,/2\.35 mm/)
    const markdown=['---','title: "实际合成验证要求"','type: concept','description: "Synthetic acceptance fixture"','status: stable','generated:','  by: "deterministic-test-editor"','  at: "2026-12-25T00:00:00Z"','x-pair-product:','  product: "IrisTray"','  variant: "X"','  topic: "Requirement"','  conditions: "22 C"','sources:','  - id: evidence-1','    resource: "/raw/'+ref.docId+'/'+ref.versionId+'.md"','x-pair-evidence:','  - docId: "'+ref.docId+'"','    versionId: "'+ref.versionId+'"','    anchorId: "page-2"','---','','# 实际合成验证要求','','这个合成样本规定 SR-08 上限为 2.35 mm。',''].join('\n')
    await service.agentCall(agent,'pair_kb_lite_submit_draft',{draftId,pages:[{path:'wiki/concepts/spec.md',markdown}]},signal)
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
 await page.getByRole('button',{name:'批准这批改动'}).waitFor()
 // The synthetic editor may finish after opening; refresh explicit preview when needed.
 const deadline=Date.now()+12000
 while(await page.getByRole('button',{name:'批准这批改动'}).isDisabled()&&Date.now()<deadline){await page.waitForTimeout(600);await page.getByRole('button',{name:'刷新差异'}).click()}
 assert.equal(await page.getByRole('button',{name:'批准这批改动'}).isDisabled(),false)
 if(process.env.PAIR_LITE_SCREENSHOTS){await mkdir(process.env.PAIR_LITE_SCREENSHOTS,{recursive:true});await page.screenshot({path:join(process.env.PAIR_LITE_SCREENSHOTS,'review-real-core.png')})}
 await page.getByRole('button',{name:'批准这批改动'}).click()
 await page.getByRole('status').filter({hasText:'本次审阅'}).waitFor()
 await page.getByRole('tab',{name:'Wiki'}).click()
 await page.getByRole('button',{name:'实际合成验证要求',exact:true}).click();await page.getByRole('heading',{name:'实际合成验证要求',exact:true}).first().waitFor()
 if(process.env.PAIR_LITE_SCREENSHOTS)await page.screenshot({path:join(process.env.PAIR_LITE_SCREENSHOTS,'wiki-real-core.png')})
 await page.locator('article.fm-article summary').filter({hasText:/^来源与关联$/}).click();await page.getByRole('button',{name:'来源 1'}).click()
 await page.getByRole('dialog',{name:'查阅原文'}).waitFor()
 await page.getByRole('button',{name:'打开此版本原件'}).click()
 await page.getByRole('link',{name:/保存此版本 (PDF|原件)|保存此版本原件/}).waitFor()
 assert.equal(await page.getByText('PDF page 2',{exact:false}).count()>0,true);assert.equal(await page.getByText('2.35 mm.',{exact:false}).count()>0,true)
 if(process.env.PAIR_LITE_SCREENSHOTS)await page.screenshot({path:join(process.env.PAIR_LITE_SCREENSHOTS,'evidence-real-core.png')})
 await page.getByRole('button',{name:'关闭',exact:true}).click()
 await page.getByRole('tab',{name:'关系图'}).click()
 await page.getByTitle('KC 离线关系图与 Wiki 阅读器').waitFor()
 const g=page.frameLocator('iframe.kb-frame')
 await g.locator('#btn-mode-2d').click();assert.match(await g.locator('#btn-mode-2d').getAttribute('class'),/active/)
 await g.locator('#search-input').fill('实际合成验证要求')
 await g.locator('#search-results > *').filter({hasText:'实际合成验证要求'}).first().click()
 assert.equal(await g.locator('#inspector-title').textContent(),'实际合成验证要求')
 if(process.env.PAIR_LITE_SCREENSHOTS)await page.screenshot({path:join(process.env.PAIR_LITE_SCREENSHOTS,'graph-2d-real-core.png')})
 await g.locator('#btn-mode-3d').click();assert.match(await g.locator('#btn-mode-3d').getAttribute('class'),/active/)
 if(process.env.PAIR_LITE_SCREENSHOTS)await page.screenshot({path:join(process.env.PAIR_LITE_SCREENSHOTS,'graph-3d-real-core.png')})
 await openKBManagement(page);await page.getByRole('button',{name:'关闭此库'}).click()
 await page.getByRole('heading',{name:'知识库总览',exact:true}).waitFor()
 assert.equal(await page.locator('.fm-library-card[aria-current=true]').count(),0)
 assert.deepEqual(errors,[]);assert.deepEqual(external,[])
 done=true;await page.close();await fiber.dispose();await service.close()
 }catch(err){console.log('synthetic failure UI', (await page.locator('body').innerText().catch(()=>'<unavailable>')).slice(0,2200));console.log('synthetic trace',JSON.stringify(trace.slice(-18)));throw err}
})
