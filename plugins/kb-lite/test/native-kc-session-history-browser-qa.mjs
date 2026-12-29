// Actual native host/current Session selection for original KC distill workflow.
// Requires the preceding native Pi canonical upload/compile QA in same isolated job.
import {readFile,writeFile,realpath,mkdir} from 'node:fs/promises'
import {join,dirname,basename,isAbsolute} from 'node:path'
import {fileURLToPath,pathToFileURL} from 'node:url'
import {createHash} from 'node:crypto'
import assert from 'node:assert/strict'
if(process.env.PAIR_NATIVE_QA_DISPOSABLE!=='YES'||process.env.PAIR_NATIVE_QA_KC_HISTORY!=='YES')throw Error('DISPOSABLE_HISTORY_REQUIRED')
const lab=fileURLToPath(new URL('../.lab/',import.meta.url)),job=await realpath(process.argv[2]??'');assert(dirname(job)===await realpath(lab)&&basename(job).startsWith('native-full-shell-'))
const info=JSON.parse(await readFile(join(job,'qa-origin.private.json'),'utf8'));assert(info.job===job&&new URL(info.origin).hostname==='127.0.0.1')
const out=join(job,'browser-proof');await mkdir(out,{recursive:true})
const pw=process.env.PAIR_TEST_PLAYWRIGHT_ENTRY,chrome=process.env.PAIR_TEST_CHROMIUM;assert(isAbsolute(pw)&&isAbsolute(chrome))
const {chromium}=await import(pathToFileURL(pw).href),browser=await chromium.launch({headless:true,executablePath:chrome,args:['--disable-background-networking','--disable-sync','--no-first-run']})
const q1='QA_ONLY_DISTILL_INPUT Synthetic session discussion A: previous proposal 2.35 mm.',q2='QA_ONLY_DISTILL_INPUT Synthetic session discussion B: await human engineering review.',answer='QA fixture: no external model call.',errors=[],external=[],responses=[],checks=[];let page,stage='open'
try{
 page=await browser.newPage({viewport:{width:1440,height:900}});page.setDefaultTimeout(22000);page.on('pageerror',e=>errors.push(e.message));page.on('response',r=>{const u=new URL(r.url());if(u.pathname.includes('/pair-kc/'))responses.push([u.pathname,r.status()])})
 await page.route('**/*',r=>{const u=new URL(r.request().url());if(u.origin===info.origin||['blob:','data:'].includes(u.protocol))return r.continue();external.push(u.hostname);return r.abort()})
 const facts=()=>page.evaluate(async()=>await(await fetch('/api/pair-kc/v1/state')).json())
 await page.goto(info.url);await page.getByText('PAIR KB Lite: user requested',{exact:false}).first().waitFor();await page.getByText('PAIR KB Lite: user requested',{exact:false}).first().click();await page.waitForTimeout(800)
 const composer=page.getByRole('textbox',{name:'Message or run a task, / commands, @ files or sessions'})
 await composer.click();await page.keyboard.insertText(q1);await composer.press('Enter');await page.getByText(q1,{exact:true}).waitFor();await page.getByText(answer,{exact:true}).last().waitFor()
 await composer.click();await page.keyboard.insertText(q2);await composer.press('Enter');await page.getByText(q2,{exact:true}).waitFor();await page.waitForFunction(t=>document.body.innerText.split(t).length>=3,answer);await page.waitForTimeout(700)
 checks.push('actual historical own user and completed assistant turns from before this knowledge scope')
 stage='explicit-history';await page.getByText('Knowledge Lite',{exact:true}).click();await page.getByRole('button',{name:'在当前会话启用知识库'}).or(page.getByLabel('当前知识库')).first().waitFor();if(await page.getByRole('button',{name:'在当前会话启用知识库'}).isVisible())await page.getByRole('button',{name:'在当前会话启用知识库'}).click()
 await page.getByLabel('当前知识库').waitFor();await page.getByLabel('当前知识库').selectOption({label:'本机Pi真实工具验收'})
 const before=await facts();assert.equal(before.selectionMode,'library');assert.equal(before.capabilities.nativeHistoryDistill,true)
 await page.getByText('库管理',{exact:false}).first().click();await page.getByRole('button',{name:'沉淀当前会话'}).click()
 const modal=page.getByRole('dialog',{name:'沉淀当前会话'});await modal.waitFor()
 assert(!responses.some(x=>x[0].endsWith('/distill/history/open')),'No ambient history request before explicit user read')
 await modal.getByRole('button',{name:'读取当前会话的可选消息'}).click()
 const fields=modal.locator('textarea');await fields.first().waitFor()
 const values=await fields.evaluateAll(xs=>xs.map(x=>x.value));assert(values.includes(q1)&&values.includes(q2)&&values.includes(answer))
 const first=values.indexOf(q1),second=values.indexOf(q2),assistant=values.indexOf(answer)
 for(const i of [first,assistant,second])await fields.nth(i).locator('xpath=..').getByRole('checkbox',{name:'选择整段'}).check()
 await modal.getByRole('button',{name:'核对选中的会话文本'}).click()
 await modal.getByText('确认交给当前 Agent 的实际选段',{exact:true}).waitFor()
 const selected=await modal.locator('pre.kb-excerpt').innerText();assert(selected.includes(q1)&&selected.includes(q2)&&selected.includes(answer));assert(selected.includes('【用户')&&selected.includes('【助手'))
 const hash=createHash('sha256').update(selected,'utf8').digest('hex');await modal.getByText('SHA-256 '+hash,{exact:true}).waitFor()
 assert.equal((await facts()).vault.snapshotId,before.vault.snapshotId);assert(!responses.some(x=>x[0].endsWith('/distill/prepare')))
 await page.screenshot({path:join(out,'native-history-exact-selection.png')})
 checks.push('explicit multi-message user selection, canonical historical assistant text, exact combined SHA, no model dispatch before separate consent')
 stage='history-model-consent';await modal.getByRole('button',{name:'确认交给当前 Agent 编写待审草稿'}).click();await modal.waitFor({state:'hidden'})
 await page.getByRole('button',{name:'查看草稿',exact:false}).first().click();const review=page.getByRole('dialog',{name:'审阅草稿'}),approved=review.getByRole('button',{name:'批准这批改动'})
 await review.waitFor();const until=Date.now()+30000
 while(!await approved.isEnabled()&&Date.now()<until){await page.waitForTimeout(1200);const refresh=review.getByRole('button',{name:/刷新差异|重试读取/});if(await refresh.isVisible()&&await refresh.isEnabled())await refresh.click()}
 assert(await approved.isEnabled());assert.match(await review.innerText(),/Synthetic session discussion A/);assert.equal((await facts()).vault.snapshotId,before.vault.snapshotId)
 await page.screenshot({path:join(out,'native-history-review.png')});await approved.click();await review.waitFor({state:'hidden'});const after=await facts()
 assert.notEqual(after.vault.snapshotId,before.vault.snapshotId)
 const saved=after.vault.documents.flatMap(d=>d.versions).find(v=>v.sha256===hash);assert(saved);assert.deepEqual(errors,[]);assert.deepEqual(external,[])
 checks.push('actual current Pi Agent builds private distill candidate, separate human approval, exact multi-message selected text SHA in new immutable version')
 const proof={runtime:'actual native 625d + KC current task; deterministic local model, no network',checks,selectedSha256:hash,responses,errors,external};await writeFile(join(out,'native-kc-session-history-receipt.json'),JSON.stringify(proof,null,2));console.log(JSON.stringify(proof))
}catch(e){if(page)await page.screenshot({path:join(out,'native-history-incomplete-'+stage+'.png')}).catch(()=>{});console.error(stage,e);throw e}finally{await browser.close()}
