// Test-only continuation of a known saved external proposal, never reissue
// connection or prepare draft if the earlier QA assertion stopped after revoke.
import {readFile,writeFile,realpath} from 'node:fs/promises'
import {join,dirname,isAbsolute,basename} from 'node:path'
import {fileURLToPath,pathToFileURL} from 'node:url'
import assert from 'node:assert/strict'
if(process.env.PAIR_NATIVE_QA_DISPOSABLE!=='YES')throw Error('DISPOSABLE_NATIVE_QA_REQUIRED')
const lab=fileURLToPath(new URL('../.lab/',import.meta.url)),job=await realpath(process.argv[2]??'')
if(dirname(job)!==await realpath(lab)||!basename(job).startsWith('native-full-shell-'))throw Error('DISPOSABLE_NATIVE_QA_JOB_REQUIRED')
const info=JSON.parse(await readFile(join(job,'qa-origin.private.json'),'utf8'))
if(info.job!==job||new URL(info.origin).hostname!=='127.0.0.1'||new URL(info.url).origin!==info.origin)throw Error('DISPOSABLE_NATIVE_QA_ORIGIN_REQUIRED')
const pw=process.env.PAIR_TEST_PLAYWRIGHT_ENTRY,binary=process.env.PAIR_TEST_CHROMIUM
if(!isAbsolute(pw??'')||!isAbsolute(binary??''))throw Error('APPROVED_NATIVE_QA_BROWSER_REQUIRED')
const {chromium}=await import(pathToFileURL(pw).href),out=join(job,'browser-proof')
const browser=await chromium.launch({headless:true,executablePath:binary,args:['--disable-background-networking','--disable-sync','--no-first-run']})
let page
try{
 page=await browser.newPage({viewport:{width:1440,height:900}});page.setDefaultTimeout(18000)
 const errors=[],blocked=new Set(),responses=[]
 page.on('pageerror',e=>errors.push(e.message));page.on('response',r=>{const u=new URL(r.url());if(u.pathname.includes('/pair-kc/'))responses.push([u.pathname,r.status()])})
 await page.route('**/*',r=>{const u=new URL(r.request().url());if(u.origin===info.origin||['blob:','data:'].includes(u.protocol))return r.continue();blocked.add(u.hostname);return r.abort()})
 const facts=()=>page.evaluate(async()=>await(await fetch('/api/pair-kc/v1/state')).json())
 const status=()=>page.evaluate(async()=>await(await fetch('/api/pair-kc/v1/authority/external/status')).json())
 const calls=async()=>JSON.parse(await readFile(join(job,'deterministic-pi-model-receipt.json'),'utf8')).actualNativeTools
 await page.goto(info.url);await page.getByText('Knowledge Lite',{exact:true}).waitFor();await page.waitForTimeout(1000)
 await page.getByText('PAIR KB Lite: user requested',{exact:false}).first().click();await page.waitForTimeout(1000)
 await page.getByText('Knowledge Lite',{exact:true}).click();await page.waitForTimeout(1000)
 if(await page.getByRole('button',{name:'在当前会话启用知识库'}).isVisible())await page.getByRole('button',{name:'在当前会话启用知识库'}).click()
 await page.getByLabel('当前知识库').waitFor();await page.getByLabel('当前知识库').selectOption({label:'本机Pi真实工具验收'})
 await page.getByRole('button',{name:'本任务资料',exact:true}).first().click()
 const full=page.getByRole('dialog',{name:'设置本任务资料'});await full.getByLabel('设置范围').selectOption('documents');await full.getByLabel('知识范围').selectOption('library');await full.getByRole('button',{name:'确认文档范围'}).click();await full.waitFor({state:'hidden'})
 const originals=(await facts()).vault.documents.map(d=>({docId:d.docId,versions:d.versions.map(v=>({versionId:v.versionId,sha256:v.sha256}))}))
 await page.getByRole('button',{name:'本任务资料',exact:true}).first().click()
 const selected=page.getByRole('dialog',{name:'设置本任务资料'});await selected.getByLabel('设置范围').selectOption('documents');await selected.getByLabel('知识范围').selectOption('documents');await selected.getByRole('checkbox',{name:'真实Pi合成依据.md'}).check();await selected.getByRole('button',{name:'确认文档范围'}).click();await selected.waitFor({state:'hidden'})
 const state=await facts(),pending=state.activeDrafts.filter(x=>x.mode==='compile')
 assert.equal((await status()).active,null);assert.equal(pending.length,1)
 const draftId=pending[0].draftId,modelBefore=(await calls()).length
 await page.getByRole('button',{name:/恢复待审草稿|查看草稿/}).first().click()
 const resume=page.getByRole('dialog',{name:'恢复待审草稿'})
 if(await resume.isVisible())await resume.getByRole('button',{name:'恢复并查看差异'}).click()
 const review=page.getByRole('dialog',{name:'审阅草稿'}),approve=review.getByRole('button',{name:'批准这批改动'})
 await review.waitFor();await approve.waitFor();assert.match(await review.innerText(),/External native synthetic proposal/)
 assert.equal((await facts()).vault.snapshotId,state.vault.snapshotId);assert.equal((await calls()).length,modelBefore)
 await page.screenshot({path:join(out,'actual-e49-external-build-human-review.png')})
 await approve.click();await page.getByRole('status').filter({hasText:'本次审阅'}).waitFor()
 const published=await facts();assert.notEqual(published.vault.snapshotId,state.vault.snapshotId);assert.deepEqual(published.effectiveDocVersions,state.effectiveDocVersions);assert.ok(!published.activeDrafts.some(x=>x.draftId===draftId))
 await page.getByRole('button',{name:'本任务资料',exact:true}).first().click()
 const again=page.getByRole('dialog',{name:'设置本任务资料'});await again.getByLabel('设置范围').selectOption('documents');await again.getByLabel('知识范围').selectOption('library');await again.getByRole('button',{name:'确认文档范围'}).click();await again.waitFor({state:'hidden'})
 assert.deepEqual((await facts()).vault.documents.map(d=>({docId:d.docId,versions:d.versions.map(v=>({versionId:v.versionId,sha256:v.sha256}))})),originals)
 assert.deepEqual(errors,[]);assert.deepEqual([...blocked],[]);assert.ok(!responses.some(([url])=>url.endsWith('/external/offer')||url.endsWith('/draft/prepare')))
 const result={checks:['same previously committed private external candidate after revoke','actual owner resumes review without new external invitation or draft creation','human exact digest approval publishes actual Wiki','native model not dispatched','all original source versions unchanged'],draftId,cloudModelCalls:0,errors,blocked:[...blocked],responses}
 await writeFile(join(out,'actual-e49-external-build-owner-review-continuation.json'),JSON.stringify(result,null,2));console.log(JSON.stringify(result))
}catch(e){if(page)await page.screenshot({path:join(out,'actual-e49-external-build-review-incomplete.png')});console.error(String(e));throw e}finally{await browser.close()}
