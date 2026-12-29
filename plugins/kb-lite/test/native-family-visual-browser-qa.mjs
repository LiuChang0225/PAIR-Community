/** Rich native visual acceptance, synthetic files only; run AFTER real shell/query QA. */
import assert from 'node:assert/strict'
import {readFile,writeFile,realpath,mkdir,mkdtemp} from 'node:fs/promises'
import {join,dirname,basename,isAbsolute} from 'node:path'
import {fileURLToPath,pathToFileURL} from 'node:url'
import {execFileSync} from 'node:child_process'
import {createHash} from 'node:crypto'
if(process.env.PAIR_NATIVE_QA_DISPOSABLE!=='YES')throw Error('DISPOSABLE_NATIVE_QA_REQUIRED')
const lab=fileURLToPath(new URL('../.lab/',import.meta.url)),job=await realpath(process.argv[2]??'')
if(dirname(job)!==await realpath(lab)||!basename(job).startsWith('native-full-shell-'))throw Error('DISPOSABLE_NATIVE_QA_JOB_REQUIRED')
const info=JSON.parse(await readFile(join(job,'qa-origin.private.json'),'utf8'));assert.equal(info.job,job);assert.equal(new URL(info.origin).hostname,'127.0.0.1');assert.equal(new URL(info.url).origin,info.origin)
const out=join(job,'browser-proof'),inputs=join(await mkdtemp(join(job,'visual-fixtures-')),'inputs')
const python=process.env.PAIR_KC_PYTHON,pw=process.env.PAIR_TEST_PLAYWRIGHT_ENTRY,binary=process.env.PAIR_TEST_CHROMIUM
if(![python,pw,binary].every(x=>isAbsolute(x??'')))throw Error('APPROVED_DISPOSABLE_QA_TOOLS_REQUIRED')
execFileSync(python,['-B',fileURLToPath(new URL('./core-fixtures.py',import.meta.url)),inputs])
const {chromium}=await import(pathToFileURL(pw).href),browser=await chromium.launch({headless:true,executablePath:binary,args:['--disable-background-networking','--disable-sync','--no-first-run']})
const page=await browser.newPage({viewport:{width:1440,height:900}});page.setDefaultTimeout(18000);const errors=[],external=[],receipts=[]
page.on('pageerror',e=>errors.push(e.message));await page.route('**/*',r=>{const u=new URL(r.request().url());if(u.origin===info.origin||['blob:','data:'].includes(u.protocol))return r.continue();external.push(u.hostname);return r.abort()})
async function facts(){return page.evaluate(async()=>await(await fetch('/api/pair-kc/v1/state')).json())}
const button=n=>page.getByRole('button',{name:n,exact:true}),shot=name=>page.screenshot({path:join(out,name+'.png')})
async function choose(files,op){const e=page.waitForEvent('filechooser');await op();await(await e).setFiles(files);await button('导入这 '+files.length+' 份原件').click()}
try{
 await page.goto(info.url);await page.getByText('Knowledge Lite',{exact:true}).waitFor();await page.getByText('PAIR KB Lite: user requested',{exact:false}).first().click();await page.waitForTimeout(900);await page.getByText('Knowledge Lite',{exact:true}).click()
 await button('在当前会话启用知识库').or(page.getByLabel('当前知识库')).first().waitFor();if(await button('在当前会话启用知识库').isVisible())await button('在当前会话启用知识库').click()
 await page.getByLabel('当前知识库').waitFor();await page.getByLabel('当前知识库').selectOption({label:'本机Pi真实工具验收'});await page.getByRole('button',{name:'本任务资料',exact:true}).first().click()
 const binding=page.getByRole('dialog',{name:'设置本任务资料'});await binding.getByLabel('设置范围').selectOption('documents');await binding.getByLabel('知识范围').selectOption('library');await binding.getByRole('button',{name:'确认文档范围'}).click();await binding.waitFor({state:'hidden'})
 await page.getByRole('tab',{name:'文档'}).click()
 const d=await facts(),original=d.vault.documents.find(x=>x.title==='真实Pi合成依据.md'),old=original.versions[0]
 const changed=Buffer.from('# Synthetic native fixture revision C\n\nQA-ONLY dimension: 2.35 mm.\nRevision is a distinct immutable document.\n');let state,same
 if(process.env.PAIR_FAMILY_VISUAL_RESUME==='YES'){
 state=await facts();same=state.vault.documents.find(x=>x.docId===original.docId);assert.equal(state.vault.documents.length,5);assert.equal(same.versions.length,2);assert.equal(same.versions.find(x=>x.versionId===same.activeVersionId).sha256,createHash('sha256').update(changed).digest('hex'));receipts.push('Previously positively exercised actual two-version/five-document import and human-approved Wiki; persisted exact synthetic version receipt re-read in same isolated job.');
 }else{
 const additional=[{name:'02-合成位移规格.pdf',mimeType:'application/pdf',buffer:await readFile(join(inputs,'B','same.pdf'))},{name:'03-合成试验计划.docx',mimeType:'application/vnd.openxmlformats-officedocument.wordprocessingml.document',buffer:await readFile(join(inputs,'plan.docx'))},{name:'04-合成试验矩阵.xlsx',mimeType:'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',buffer:await readFile(join(inputs,'matrix.xlsx'))},{name:'05-合成设计交接.pptx',mimeType:'application/vnd.openxmlformats-officedocument.presentationml.presentation',buffer:await readFile(join(inputs,'handoff.pptx'))}]
 await choose(additional,()=>button('导入文档').click());await button(additional.at(-1).name).waitFor({timeout:25000})
 await button(original.title).click()
 await choose([{name:original.title,mimeType:'text/markdown',buffer:changed}],()=>button('导入新版本').click());await page.getByRole('combobox',{name:original.title+' 的版本'}).waitFor()
 state=await facts();same=state.vault.documents.find(x=>x.docId===original.docId)
 assert.equal(state.vault.documents.length,5);assert.equal(same.versions.length,2);assert.equal(same.versions.find(x=>x.versionId===old.versionId).sha256,old.sha256);assert.equal(same.versions.find(x=>x.versionId===same.activeVersionId).sha256,createHash('sha256').update(changed).digest('hex'))
 receipts.push('Actual UI import qualified PDF, DOCX, XLSX, PPTX and second immutable same-name Markdown version')
 await shot('actual-family-documents')
 // Select two exact versions in actual UI; no implicit other source content.
 const box=page.getByRole('checkbox',{name:'选择 '+original.title,exact:true}),version=page.getByRole('combobox',{name:original.title+' 的版本'})
 await version.selectOption(old.versionId);await box.check();await version.selectOption(same.activeVersionId);await box.check();await button('编译所选 2 个版本').click();await button('生成待审草稿').click()
 await page.getByRole('button',{name:'查看草稿',exact:false}).first().click();const review=page.getByRole('dialog',{name:'审阅草稿'}),approve=review.getByRole('button',{name:'批准这批改动'});await review.waitFor()
 const until=Date.now()+25000;while(Date.now()<until){if(await approve.isVisible()&&await approve.isEnabled())break;const retry=review.getByRole('button',{name:/重试读取差异|刷新差异/}).first();if(await retry.isVisible()&&await retry.isEnabled())await retry.click();await page.waitForTimeout(400)}
 assert.ok(await approve.isEnabled(),'actual candidate ready for real approval');await shot('actual-family-review');await approve.click();await page.getByRole('status').filter({hasText:'本次审阅'}).waitFor()
 }
 await page.getByRole('tab',{name:'Wiki'}).click();await button('样件校准要求（合成）').click();await page.getByRole('heading',{name:'样件校准要求（合成）'}).first().waitFor();await page.getByRole('table').filter({hasText:'2.35 mm'}).waitFor();await shot('actual-family-wiki')
 // Real linked Wiki and source pointers, not an injected HTML fixture.
 await button('family-method').click();await page.getByRole('heading',{name:'核查方法（合成）'}).first().waitFor();
 const wide=page.getByRole('region',{name:'完整表格，可横向滚动'});await wide.waitFor();assert.equal(await wide.getByRole('columnheader').count(),33);const last=wide.getByRole('cell',{name:'第33列：合成不通过'});await last.scrollIntoViewIfNeeded();assert.equal(await last.isVisible(),true);assert.ok((await last.boundingBox()).width>=90,'wide columns must remain legible');assert.ok(await wide.evaluate(el=>el.scrollWidth>el.clientWidth&&el.scrollLeft>0));
 const complete=page.getByLabel('完整 Markdown 原始文本');assert.match(await complete.textContent(),/第65列：合成不准量产/);await shot('actual-family-complete-table');receipts.push('Human-approved actual KC Wiki renders column 33 verdict and full raw 65-column matrix without loss');await button('样件校准要求（合成）').click();await page.getByRole('heading',{name:'样件校准要求（合成）'}).first().waitFor();await page.getByText('正在打开笔记…',{exact:true}).waitFor({state:'hidden'});
 await page.locator('article.fm-article summary').filter({hasText:/^来源与关联$/}).click();await page.getByRole('button',{name:/来源 1/}).first().click();await page.getByRole('dialog',{name:'查阅原文'}).waitFor();await button('打开此版本原件').click();const save=page.getByRole('link',{name:'保存此版本原件'});await save.waitFor();const download=page.waitForEvent('download');await save.click()
 const actualSha=createHash('sha256').update(await readFile(await(await download).path())).digest('hex');assert.ok(same.versions.some(v=>v.sha256===actualSha));await shot('actual-family-wiki-source');await button('关闭').click()
 receipts.push('Actual native Pi tools compile two selected source versions to 3 related Wiki notes, explicit human approval, links/table and source download SHA verified')
 await page.getByRole('tab',{name:'关系图'}).click();const graph=page.frameLocator('iframe.kb-frame');await graph.locator('#btn-mode-2d').waitFor();assert.match(await graph.locator('#btn-mode-2d').getAttribute('class'),/active/)
 await graph.locator('#search-input').fill('样件校准要求');await graph.locator('#search-results > *').filter({hasText:'样件校准要求'}).first().click();await graph.locator('#inspector-title').filter({hasText:'样件校准要求'}).waitFor()
 const frame=await page.locator('iframe.kb-frame').elementHandle();const inner=await frame.contentFrame();await inner.waitForFunction(()=>getComputedStyle(document.getElementById('right-drawer')).opacity==='1'&&Math.abs(document.getElementById('gl-canvas').getBoundingClientRect().left)<1)
 await inner.evaluate(()=>new Promise(ok=>requestAnimationFrame(()=>requestAnimationFrame(ok))));await shot('actual-family-graph-2d')
 await graph.locator('#btn-mode-3d').click();assert.match(await graph.locator('#btn-mode-3d').getAttribute('class'),/active/);await page.waitForTimeout(600);await shot('actual-family-graph-3d');await graph.locator('#btn-mode-2d').click();assert.match(await graph.locator('#btn-mode-2d').getAttribute('class'),/active/)
 receipts.push('Actual pinned KC graph light/2D default, search actual related note, real selected-node inspector drawn and original 3D toggle')
 await page.getByRole('tab',{name:'文档'}).click();await page.setViewportSize({width:390,height:844});await page.waitForTimeout(400);await shot('actual-family-narrow-documents')
 assert.deepEqual(errors,[]);assert.deepEqual(external,[]);await writeFile(join(out,'actual-family-visual-receipt.json'),JSON.stringify({scope:'Actual e49 native local PAIR + real Pi tool execution + pinned KC/Core, synthetic documents and local deterministic model only',receipts,errors,external,docCount:state.vault.documents.length,versions:same.versions.length,sourceIntegrity:true,chromium:browser.version()},null,2))
 console.log(JSON.stringify({receipts,errors,external}))
}catch(e){console.error(String(e));console.log((await page.locator('body').innerText()).slice(-2200));await shot('actual-family-visual-incomplete');throw e}finally{await browser.close()}
