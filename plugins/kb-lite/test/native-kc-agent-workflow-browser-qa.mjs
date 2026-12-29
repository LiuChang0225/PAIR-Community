// Actual native KC Skill invocation + typed original query/correction by the
// real Pi Agent, deterministic local fixture only, human publication separate.
import {readFile,writeFile,realpath,mkdir} from 'node:fs/promises'
import {join,dirname,basename,isAbsolute} from 'node:path'
import {fileURLToPath,pathToFileURL} from 'node:url'
import assert from 'node:assert/strict'
if(process.env.PAIR_NATIVE_QA_DISPOSABLE!=='YES'||process.env.PAIR_NATIVE_QA_KC_AGENT!=='YES')throw Error('DISPOSABLE_ORIGINAL_AGENT_REQUIRED')
const lab=fileURLToPath(new URL('../.lab/',import.meta.url)),job=await realpath(process.argv[2]??'');assert(dirname(job)===await realpath(lab)&&basename(job).startsWith('native-full-shell-'))
const info=JSON.parse(await readFile(join(job,'qa-origin.private.json'),'utf8'));assert(info.job===job&&new URL(info.origin).hostname==='127.0.0.1')
const out=join(job,'browser-proof');await mkdir(out,{recursive:true});const pw=process.env.PAIR_TEST_PLAYWRIGHT_ENTRY,chrome=process.env.PAIR_TEST_CHROMIUM;assert(isAbsolute(pw)&&isAbsolute(chrome))
const {chromium}=await import(pathToFileURL(pw).href),browser=await chromium.launch({headless:true,executablePath:chrome,args:['--disable-background-networking','--disable-sync','--no-first-run']})
const checks=[],responses=[],errors=[],external=[];let page,stage='bind'
try{
 page=await browser.newPage({viewport:{width:1440,height:900}});page.setDefaultTimeout(22000);page.on('pageerror',e=>errors.push(e.message));page.on('response',r=>{const u=new URL(r.url());if(u.pathname.includes('/pair-kc/'))responses.push([u.pathname,r.status()])})
 await page.route('**/*',r=>{const u=new URL(r.request().url());if(u.origin===info.origin||['blob:','data:'].includes(u.protocol))return r.continue();external.push(u.hostname);return r.abort()})
 const facts=()=>page.evaluate(async()=>await(await fetch('/api/pair-kc/v1/state')).json())
 const session=page.getByText('PAIR KB Lite: user requested',{exact:false}).first();await page.goto(info.url);await session.waitFor();await session.click();await page.waitForTimeout(700);await page.getByText('Knowledge Lite',{exact:true}).click()
 await page.getByRole('button',{name:'在当前会话启用知识库'}).or(page.getByLabel('当前知识库')).first().waitFor();if(await page.getByRole('button',{name:'在当前会话启用知识库'}).isVisible())await page.getByRole('button',{name:'在当前会话启用知识库'}).click()
 await page.getByLabel('当前知识库').waitFor();await page.getByLabel('当前知识库').selectOption({label:'本机Pi真实工具验收'});await page.getByRole('button',{name:'库内其他文件'}).click()
 const raw=page.getByRole('region',{name:'库内其他文件'});await raw.getByText(/已登记 1/).waitFor();assert.equal(await raw.locator('article.fm-source-row').filter({hasText:'已登记原件'}).count(),0,'registered original not repeated as its own raw row');assert(await raw.getByText('已核验的 PAIR 提取结果',{exact:false}).count()>0,'verified derivative stays visible')
 checks.push('actual original raw roster lists true existing PAIR version once, derived records separate')
 const before=await facts();assert.equal(before.selectionMode,'library');assert(before.vault.kcCanonical)
 stage='agent';await session.click();await page.waitForTimeout(700);const input=page.getByRole('textbox',{name:'Message or run a task, / commands, @ files or sessions'})
 await input.click();await page.keyboard.insertText('QA_ONLY_KC_NATIVE_ORIGINAL，请按原版 Knowledge Compiler query / correct Skill 检索这份合成资料，准备修订但不得发布。');await input.press('Enter')
 await page.getByText('QA original KC query and correction candidate submitted. Human review is required.',{exact:false}).last().waitFor({timeout:45000})
 const model=JSON.parse(await readFile(join(job,'deterministic-pi-model-receipt.json'),'utf8'))
 assert(model.actualNativeTools.filter(x=>x==='skill').length>=2);assert(model.actualNativeTools.includes('pair_kb_lite_original_read'));assert(model.actualNativeTools.includes('pair_kb_lite_original_prepare'))
 assert.equal((await facts()).vault.snapshotId,before.vault.snapshotId)
 checks.push('actual native original query and correct Skill through Pi, original typed CLI query/plan/private apply, unchanged published snapshot')
 stage='review';await page.getByText('Knowledge Lite',{exact:true}).click();await page.getByRole('button',{name:'恢复待审草稿',exact:true}).or(page.getByRole('button',{name:'查看草稿',exact:true})).first().click()
 const resume=page.getByRole('dialog',{name:/恢复待审/});if(await resume.isVisible()){const b=resume.getByRole('button',{name:/恢复|确认/}).last();await b.click()}
 const review=page.getByRole('dialog',{name:'审阅草稿'});await review.waitFor();await page.waitForFunction(()=>[...document.querySelectorAll('button')].some(b=>b.textContent.trim()==='批准这批改动'&&!b.disabled))
 assert.match(await review.innerText(),/2.40 mm/);await page.screenshot({path:join(out,'native-original-agent-review.png')});await review.getByRole('button',{name:'批准这批改动'}).click();await review.waitFor({state:'hidden'})
 assert.notEqual((await facts()).vault.snapshotId,before.vault.snapshotId);await page.getByRole('tab',{name:'Wiki'}).click();await page.getByRole('button',{name:'Native QA calibration',exact:true}).click();await page.getByText('The explicitly selected synthetic fixture specifies 2.40 mm.',{exact:false}).waitFor()
 checks.push('original native Agent cannot publish; human actual exact review approves original CLI correction')
 const report={checks,model,fixtureModel:true,cloudModelCalls:0,responses,errors,external};assert.deepEqual(errors,[]);assert.deepEqual(external,[]);await writeFile(join(out,'native-kc-agent-workflow-receipt.json'),JSON.stringify(report,null,2));console.log(JSON.stringify(report))
}catch(e){if(page)await page.screenshot({path:join(out,'native-original-agent-incomplete-'+stage+'.png')}).catch(()=>{});console.error(stage,e);throw e}finally{await browser.close()}
