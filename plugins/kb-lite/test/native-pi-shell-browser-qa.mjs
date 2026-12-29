// Actual e49 native PAIR UI proof: deterministic synthetic fixture and explicit disposable profile only.
// Not a runtime file; package manifest excludes tests. Run after native-qa-launch reports ready.
import {readFile,writeFile,realpath,mkdir} from 'node:fs/promises'
import {join,dirname,isAbsolute,basename} from 'node:path'
import {fileURLToPath,pathToFileURL} from 'node:url'
import {createHash} from 'node:crypto'
import assert from 'node:assert/strict'
if(process.env.PAIR_NATIVE_QA_DISPOSABLE!=='YES')throw Error('DISPOSABLE_NATIVE_QA_REQUIRED')
const lab=fileURLToPath(new URL('../.lab/',import.meta.url)), job=await realpath(process.argv[2]??'')
if(dirname(job)!==await realpath(lab)||!basename(job).startsWith('native-full-shell-'))throw Error('DISPOSABLE_NATIVE_QA_JOB_REQUIRED')
const info=JSON.parse(await readFile(join(job,'qa-origin.private.json'),'utf8'))
if(info.job!==job||new URL(info.origin).hostname!=='127.0.0.1'||new URL(info.url).origin!==info.origin)throw Error('DISPOSABLE_NATIVE_QA_ORIGIN_REQUIRED')
const out=join(job,'browser-proof');await mkdir(out,{recursive:true,mode:0o700})
const pw=process.env.PAIR_TEST_PLAYWRIGHT_ENTRY,binary=process.env.PAIR_TEST_CHROMIUM
if(!isAbsolute(pw??'')||!isAbsolute(binary??''))throw Error('APPROVED_NATIVE_QA_BROWSER_REQUIRED')
const {chromium}=await import(pathToFileURL(pw).href)
const browser=await chromium.launch({headless:true,executablePath:binary,args:['--disable-background-networking','--disable-sync','--no-first-run']})
try{
 const page=await browser.newPage({viewport:{width:1440,height:900}});page.setDefaultTimeout(12000)
 const errors=[],blocked=new Set(),responses=[],timing=[],started=Date.now(),requests=new Map()
 const rec=(r,event,extra={})=>{const u=new URL(r.url());if(!u.pathname.includes('/api/pair-kc/'))return;const seq=requests.get(r)||requests.size+1;requests.set(r,seq);let draftId;if(u.pathname.includes('/draft/'))try{draftId=r.postDataJSON()?.draftId}catch{};timing.push({seq,path:u.pathname,tMs:Date.now()-started,event,...(draftId?{draftId}:{}),...extra})}
 page.on('request',r=>rec(r,'request'));page.on('requestfinished',r=>rec(r,'finished'));page.on('requestfailed',r=>rec(r,'failed',{error:r.failure()?.errorText}))
 page.on('pageerror',e=>errors.push(e.message))
 page.on('response',r=>{const u=new URL(r.url());if(u.pathname.includes('pair-kc')){responses.push([u.pathname,r.status()]);rec(r.request(),'response',{status:r.status()})}})
 await page.route('**/*',r=>{const u=new URL(r.request().url());if(u.origin===info.origin||['blob:','data:'].includes(u.protocol))return r.continue();blocked.add(u.hostname);return r.abort()})
 const facts=()=>page.evaluate(async()=>{const r=await fetch('/api/pair-kc/v1/state');return r.json()})
 await page.goto(info.url);await page.getByText('Knowledge Lite',{exact:true}).waitFor({timeout:20000});await page.getByText('Default workspace',{exact:true}).first().waitFor({timeout:20000});await page.waitForTimeout(1400)
 await page.getByText('Knowledge Lite',{exact:true}).click();await page.waitForTimeout(1000)
 if(!await page.getByRole('button',{name:'在当前会话启用知识库'}).isVisible()){
   await page.getByText('New Session',{exact:true}).first().click();await page.waitForTimeout(1200);await page.getByText('Knowledge Lite',{exact:true}).click()
 }
 await page.getByRole('button',{name:'在当前会话启用知识库'}).click();await page.getByRole('button',{name:'创建第一个知识库'}).waitFor({timeout:20000})
 const bound=await facts();assert.ok(bound.scope?.sessionId);assert.equal(bound.scope?.surface,undefined);assert.equal(bound.capabilities.canCompile,true)
 await page.getByRole('button',{name:'创建第一个知识库'}).click();await page.getByLabel('知识库名称').fill('本机Pi真实工具验收')
 await page.getByRole('combobox',{name:'Wiki 模板'}).selectOption('product-v1');await page.getByRole('button',{name:'创建',exact:true}).click()
 await page.getByText('从一份原始资料开始').waitFor()
 const bytes=Buffer.from('# Synthetic native fixture\n\nQA-ONLY dimension: 2.35 mm.\n')
 const chooser=page.waitForEvent('filechooser');await page.getByRole('button',{name:'导入文档',exact:true}).first().click();await (await chooser).setFiles({name:'真实Pi合成依据.md',mimeType:'text/markdown',buffer:bytes})
 await page.getByRole('button',{name:'导入这 1 份原件'}).click()
 await page.getByRole('checkbox',{name:'选择 真实Pi合成依据.md'}).check()
 const before=await facts();assert.equal(before.vault.documents.length,1);assert.equal(before.vault.documents[0].versions[0].sha256,createHash('sha256').update(bytes).digest('hex'))
 await page.getByRole('button',{name:'编译所选 1 份'}).click()
 await page.getByRole('button',{name:'生成待审草稿'}).click()
 await page.getByRole('button',{name:'查看草稿',exact:false}).first().click()
 await page.getByRole('dialog',{name:'审阅草稿'}).waitFor()
 const approvedButton=page.getByRole('button',{name:'批准这批改动'})
 let firstRead=true
 try{await approvedButton.waitFor({timeout:19000})}catch(e){firstRead=false}
 if(!await approvedButton.isVisible()||!await approvedButton.isEnabled()){
   await page.screenshot({path:join(out,'actual-e49-pi-fresh-first-preview.png')})
   const previewState=(await page.getByRole('dialog',{name:'审阅草稿'}).innerText())
   console.log('first preview status',previewState.slice(0,1200))
   // This is a single explicit user retry of the same read, never a new draft.
   const retry=page.getByRole('button',{name:/重试读取|刷新差异/}).first()
   if(await retry.isVisible()&&await retry.isEnabled())await retry.click()
   try{
    // The original preparation preview may be visible before the real Agent's
    // final proposal writes. Keep the native peer alive and re-read the exact
    // same draft on an explicit bounded retry, never prepare/submit again.
    const until=Date.now()+30000
    while(!await approvedButton.isEnabled()&&Date.now()<until){await page.waitForTimeout(1500);const again=page.getByRole('button',{name:/重试读取|刷新差异/}).first();if(await again.isVisible()&&await again.isEnabled())await again.click()}
    assert.ok(await approvedButton.isEnabled())
   }catch(e){
    await page.screenshot({path:join(out,'actual-e49-pi-fresh-failed-preview.png')})
    await writeFile(join(out,'actual-e49-pi-fresh-timing.json'),JSON.stringify({firstRead,timing,responses,errors,blocked:[...blocked]},null,2))
    console.log('body', (await page.locator('body').innerText()).slice(-1600));throw e
   }
 }
 await page.screenshot({path:join(out,'actual-e49-pi-fresh-review.png')})
 const staged=await facts();assert.equal(staged.vault.snapshotId,before.vault.snapshotId)
 await approvedButton.click();await page.getByRole('status').filter({hasText:'本次审阅'}).waitFor()
 await page.getByRole('tab',{name:'Wiki'}).click();await page.getByRole('button',{name:'Native QA calibration',exact:true}).click();await page.getByRole('heading',{name:'Native QA calibration',exact:true}).first().waitFor()
 await page.screenshot({path:join(out,'actual-e49-pi-fresh-wiki.png')})
 await page.locator('article.fm-article summary').filter({hasText:/^来源与关联$/}).click();await page.getByRole('button',{name:'来源 1'}).click();await page.getByRole('dialog',{name:'查阅原文'}).waitFor()
 await page.getByRole('button',{name:'打开此版本原件'}).click()
 const save=page.getByRole('link',{name:/保存此版本原件/})
 await save.waitFor()
 assert.ok((await page.getByRole('dialog',{name:'查阅原文'}).innerText()).includes('2.35 mm'))
 const download=page.waitForEvent('download');await save.click();assert.equal(createHash('sha256').update(await readFile(await(await download).path())).digest('hex'),createHash('sha256').update(bytes).digest('hex'))
 await page.screenshot({path:join(out,'actual-e49-pi-fresh-source.png')})
 await page.getByRole('button',{name:'关闭',exact:true}).click()
 const after=await facts();assert.notEqual(before.vault.snapshotId,after.vault.snapshotId)
 const proof=JSON.parse(await readFile(join(job,'deterministic-pi-model-receipt.json'),'utf8'))
 assert.equal(proof.fixture,true);assert.deepEqual(proof.actualNativeTools.slice(0,3),['pair_kb_lite_list_draft_sources','pair_kb_lite_read_draft_source','pair_kb_lite_submit_draft'])
 const receipt={checks:['actual e49 product Session owner binding','actual official Pi agent native followup with deterministic local adapter','native list/read/submit tools executed with actual selected immutable source','visible exact human approval','published actual Wiki and exact original file downloaded, SHA matches'],model:proof,cloudModelCalls:0,firstRead,errors,blocked:[...blocked],responses,timing}
 assert.deepEqual(errors,[]);assert.deepEqual([...blocked],[])
 await writeFile(join(out,'actual-e49-pi-fresh-review-receipt.json'),JSON.stringify(receipt,null,2));console.log(JSON.stringify(receipt))
 // Current session and library may now be reopened by a separate actual-browser fixture.
}catch(e){console.error(String(e));throw e}finally{await browser.close()}
