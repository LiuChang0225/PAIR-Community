// Actual PAIR e49 browser journey; only disposable synthetic documents and
// explicitly typed synthetic message. No real conversation or provider access.
import {readFile,writeFile,realpath,mkdir} from 'node:fs/promises'
import {join,dirname,isAbsolute,basename} from 'node:path'
import {fileURLToPath,pathToFileURL} from 'node:url'
import {createHash} from 'node:crypto'
import assert from 'node:assert/strict'
if(process.env.PAIR_NATIVE_QA_DISPOSABLE!=='YES'||process.env.PAIR_NATIVE_QA_DISTILL!=='YES')throw Error('DISPOSABLE_NATIVE_QA_REQUIRED')
const lab=fileURLToPath(new URL('../.lab/',import.meta.url)),job=await realpath(process.argv[2]??'')
if(dirname(job)!==await realpath(lab)||!basename(job).startsWith('native-full-shell-'))throw Error('DISPOSABLE_NATIVE_QA_JOB_REQUIRED')
const info=JSON.parse(await readFile(join(job,'qa-origin.private.json'),'utf8'))
if(info.job!==job||new URL(info.origin).hostname!=='127.0.0.1'||new URL(info.url).origin!==info.origin)throw Error('DISPOSABLE_NATIVE_QA_ORIGIN_REQUIRED')
const out=join(job,'browser-proof');await mkdir(out,{recursive:true,mode:0o700})
const pw=process.env.PAIR_TEST_PLAYWRIGHT_ENTRY,binary=process.env.PAIR_TEST_CHROMIUM
if(!isAbsolute(pw??'')||!isAbsolute(binary??''))throw Error('APPROVED_NATIVE_QA_BROWSER_REQUIRED')
const {chromium}=await import(pathToFileURL(pw).href)
const browser=await chromium.launch({headless:true,executablePath:binary,args:['--disable-background-networking','--disable-sync','--no-first-run']})
const original='QA_ONLY_DISTILL_INPUT Synthetic collaboration example '+Date.now()+': proposed 2.35 mm gap. Not a verified engineering fact.'
const chosen='proposed 2.35 mm gap.'
const sha=text=>createHash('sha256').update(text,'utf8').digest('hex')
let page
try{
 page=await browser.newPage({viewport:{width:1440,height:900}});page.setDefaultTimeout(18000)
 const errors=[],blocked=new Set(),responses=[]
 page.on('pageerror',e=>errors.push(e.message));page.on('response',r=>{const u=new URL(r.url());if(u.pathname.includes('/pair-kc/'))responses.push([u.pathname,r.status()])})
 await page.route('**/*',r=>{const u=new URL(r.request().url());if(u.origin===info.origin||['blob:','data:'].includes(u.protocol))return r.continue();blocked.add(u.hostname);return r.abort()})
 const unified=process.env.PAIR_NATIVE_QA_PROFILE_LIBRARIES==='YES';let sessionId=null,dedicatedReview=false
 const facts=()=>page.evaluate(async id=>await(await fetch('/api/pair-kc/v1/state',{headers:id?{'x-pair-kc':'1','x-pair-kc-session':id}:{}})).json(),sessionId)
 const scope=()=>page.evaluate(async id=>await(await fetch('/api/pair-kc/v1/scope',{headers:id?{'x-pair-kc':'1','x-pair-kc-session':id}:{}})).json(),sessionId)
 const manager=()=>page.evaluate(async()=>await(await fetch('/api/pair-kc/v1/state',{headers:{'x-pair-kc':'1','x-pair-kc-surface':'library-manager'}})).json())
 const calls=async()=>{try{return JSON.parse(await readFile(join(job,'deterministic-pi-model-receipt.json'),'utf8')).actualNativeTools}catch(e){if(e.code==='ENOENT')return [];throw e}}
 await page.goto(info.url);await page.getByText('Knowledge Lite',{exact:true}).waitFor();await page.waitForTimeout(1000)
 if(unified){
  const chat=page.locator('[data-conversation-variant="main"][data-conversation-session]').first(),title='Private excerpt synthetic '+Date.now();await chat.waitFor();sessionId=await chat.getAttribute('data-conversation-session')
  await page.locator('button.pairKbLiteFooter').click();await page.getByRole('button',{name:/^(创建第一个知识库|新建知识库)$/}).first().click()
  await page.getByLabel('知识库名称').fill(title);await page.getByRole('dialog',{name:'新建知识库'}).getByRole('button',{name:'创建',exact:true}).click();await page.getByRole('button',{name:'导入文档',exact:true}).first().waitFor()
  await page.locator('[data-row-key="session:'+sessionId+'"]').click();await page.locator('button.pairKbChatSeat').click()
  const picker=page.getByRole('dialog',{name:'本次对话使用的知识库'});await picker.getByRole('radio',{name:title,exact:true}).check()
  await picker.getByRole('button',{name:'应用到本次对话',exact:true}).click();await page.getByRole('button',{name:'知识库：'+title,exact:true}).waitFor()
 }else{
 await page.getByText('PAIR KB Lite: user requested',{exact:false}).first().click();await page.waitForTimeout(1000)
 await page.getByText('Knowledge Lite',{exact:true}).click();await page.waitForTimeout(1000)
 if(await page.getByRole('button',{name:'在当前会话启用知识库'}).isVisible())await page.getByRole('button',{name:'在当前会话启用知识库'}).click()
 await page.getByLabel('当前知识库').waitFor();await page.getByLabel('当前知识库').selectOption({label:'本机Pi真实工具验收'})
 }
 const initial=await facts();assert.equal(initial.selectionMode,'library');assert.equal(initial.capabilities.distill,true);assert.equal((await scope()).capabilities.canDistill,true)
 if(!unified){await page.getByText('PAIR KB Lite: user requested',{exact:false}).first().click();await page.waitForTimeout(700)}
 const composer=unified?page.locator('[data-conversation-variant="main"] [contenteditable=true]').first():page.getByRole('textbox',{name:'Message or run a task, / commands, @ files or sessions'})
 await composer.click();await page.keyboard.insertText(original);await composer.press('Enter')
 const message=page.getByText(original,{exact:true});await message.waitFor()
 await page.getByText('QA fixture: no external model call.',{exact:true}).last().waitFor();await page.waitForTimeout(2000)
 const toolsBefore=(await calls()).length
 async function openSelectedMessage(){
  await message.hover()
  const action=message.locator('xpath=ancestor::*[.//button[@aria-label="沉淀选段" or @title="沉淀选段" or normalize-space(.)="沉淀选段"]][1]').getByRole('button',{name:'沉淀选段',exact:true})
  await action.click()
  const modal=page.getByRole('dialog',{name:'从此消息沉淀选段'});await modal.waitFor()
  const field=modal.getByRole('textbox',{name:'原始消息文本'})
  await field.waitFor();assert.equal(await field.inputValue(),original)
  // Simulate selecting a range in the dedicated exact canonical text field.
  await field.focus();await field.evaluate((el,start)=>{el.setSelectionRange(start,start)},original.indexOf(chosen))
  await page.keyboard.down('Shift');for(let i=0;i<chosen.length;i++)await page.keyboard.press('ArrowRight');await page.keyboard.up('Shift')
  const range=await field.evaluate(el=>[el.selectionStart,el.selectionEnd]);assert.deepEqual(range,[original.indexOf(chosen),original.indexOf(chosen)+chosen.length])
  await modal.getByText('已选 '+chosen.length+' 个文本单位',{exact:true}).waitFor()
  await modal.getByRole('button',{name:'确认此选段'}).click()
  const confirmation=page.getByRole('dialog',{name:'将当前选段整理为 Wiki 草稿'})
  await confirmation.getByText(chosen,{exact:true}).waitFor()
  return confirmation
 }
 const first=await openSelectedMessage()
 const cancelled=page.waitForResponse(r=>new URL(r.url()).pathname.endsWith('/distill/message/cancel')&&r.status()===200)
 await first.getByRole('button',{name:'取消',exact:true}).click();assert.equal((await (await cancelled).json()).cancelled,true)
 const afterCancel=await facts();assert.equal(afterCancel.vault.snapshotId,initial.vault.snapshotId);assert.equal(afterCancel.vault.documents.length,initial.vault.documents.length);assert.equal((await calls()).length,toolsBefore)
 const modal=await openSelectedMessage()
 await page.screenshot({path:join(out,'actual-native-selected-excerpt-confirm.png')})
 assert.equal((await facts()).vault.documents.length,initial.vault.documents.length);assert.equal((await calls()).length,toolsBefore)
 const prep=page.waitForResponse(r=>new URL(r.url()).pathname.endsWith('/distill/prepare')&&r.status()===200)
 await modal.getByRole('button',{name:'同意，生成待审草稿'}).click()
 const prepared=await (await prep).json();assert.ok(prepared.draftId);assert.equal(prepared.mode,'distill')
 const candidate=await facts();assert.equal(candidate.vault.snapshotId,initial.vault.snapshotId);assert.equal(candidate.vault.documents.length,initial.vault.documents.length)
 const deadline=Date.now()+30000
 while(Date.now()<deadline&&(await calls()).length<toolsBefore+3)await new Promise(r=>setTimeout(r,200))
 assert.ok((await calls()).slice(toolsBefore).includes('pair_kb_lite_submit_draft'))
 if(unified){
  const m=await manager();assert(!m.activeDrafts?.some(d=>d.draftId===prepared.draftId));assert(!JSON.stringify(m).includes(chosen));assert(!responses.some(q=>q[0].endsWith('/draft/manager-review')))
  if(await modal.isVisible()){const close=modal.getByRole('button',{name:/^(完成|关闭)$/}).last();if(await close.isVisible())await close.click()}
  await page.locator('button.pairKbChatSeat').click();await page.getByRole('button',{name:'审阅本会话选段草稿',exact:true}).click()
  const list=page.getByRole('dialog',{name:'本会话的选段草稿'});await list.waitFor();assert(!(await list.innerText()).includes(chosen))
  await list.getByRole('button',{name:/审阅选段草稿 1|查看刚创建的选段草稿/}).first().click();dedicatedReview=true
 }else{
 if(await modal.isVisible()){const close=modal.getByRole('button',{name:'关闭',exact:true});if(await close.isVisible())await close.click()}
 await page.getByText('Knowledge Lite',{exact:true}).click()
 await page.getByRole('button',{name:/查看(?:会话选段)?草稿/}).first().click()
 }
 const review=page.getByRole('dialog',{name:'审阅草稿'});await review.waitFor()
 const approve=review.getByRole('button',{name:'批准这批改动'})
 await approve.waitFor()
 if(!await approve.isEnabled()){const retry=review.getByRole('button',{name:/刷新差异|重试读取/}).first();if(await retry.isEnabled())await retry.click()}
 await assert.doesNotReject(async()=>{await page.waitForFunction(()=>[...document.querySelectorAll('button')].some(x=>x.textContent==='批准这批改动'&&!x.disabled),null,{timeout:15000})})
 assert.ok((await review.innerText()).includes(chosen));await page.screenshot({path:join(out,'actual-native-excerpt-human-review.png')})
 assert.equal((await facts()).vault.snapshotId,initial.vault.snapshotId)
 await approve.click();await page.getByRole('status').filter({hasText:unified?'已批准这份选段草稿':'本次审阅'}).waitFor()
 if(unified)await page.getByRole('dialog',{name:'本会话的选段草稿'}).getByRole('button',{name:'返回对话',exact:true}).click()
 const after=await facts(),version=after.vault.documents.flatMap(d=>d.versions).find(v=>v.sourceKind==='session-excerpt')
 assert.equal(after.vault.documents.length,initial.vault.documents.length+1);assert.equal(version.sha256,sha(chosen));assert.notEqual(after.vault.snapshotId,initial.vault.snapshotId)
 if(unified){
  const tasks=(await calls()).length,second=await openSelectedMessage(),next=page.waitForResponse(r=>new URL(r.url()).pathname.endsWith('/distill/prepare')&&r.ok())
  await second.getByRole('button',{name:'同意，生成待审草稿'}).click();const old=await(await next).json();assert.notEqual(old.draftId,prepared.draftId)
  const until=Date.now()+30000;while(Date.now()<until&&(await calls()).length<tasks+3)await new Promise(r=>setTimeout(r,150))
  if(await second.isVisible()){await second.getByRole('button',{name:/^(完成|关闭)$/}).last().click()}
  await page.locator('button.pairKbChatSeat').click();await page.getByRole('button',{name:'审阅本会话选段草稿'}).click()
  await page.getByRole('dialog',{name:'本会话的选段草稿'}).getByRole('button',{name:/审阅选段草稿 1/}).first().click()
  const dialog=page.getByRole('dialog',{name:'审阅草稿'});await dialog.getByRole('button',{name:'拒绝草稿'}).click()
  await page.getByRole('status').filter({hasText:'已拒绝草稿'}).waitFor();assert.equal((await facts()).vault.snapshotId,after.vault.snapshotId);assert(!(await facts()).activeDrafts.some(x=>x.draftId===old.draftId))
  assert(dedicatedReview);assert(!responses.some(q=>q[0].endsWith('/draft/manager-review')))
 }
 if(!unified&&process.env.PAIR_NATIVE_QA_KEEP_PENDING_DISTILL==='YES'){
  // A second separately confirmed private candidate is intentionally kept for
  // the actual native Stop/reopen refusal and explicit owner reject journey.
  await page.getByText('PAIR KB Lite: user requested',{exact:false}).first().click()
  await message.waitFor()
  const nextTools=(await calls()).length,second=await openSelectedMessage()
  const response=page.waitForResponse(r=>new URL(r.url()).pathname.endsWith('/distill/prepare')&&r.status()===200)
  await second.getByRole('button',{name:'同意，生成待审草稿'}).click()
  const fresh=await (await response).json();assert.ok(fresh.draftId&&fresh.draftId!==prepared.draftId)
  const until=Date.now()+30000;while(Date.now()<until&&(await calls()).length<nextTools+3)await new Promise(r=>setTimeout(r,200))
  const pending=await facts()
  assert.equal(pending.vault.snapshotId,after.vault.snapshotId);assert.equal(pending.vault.documents.length,after.vault.documents.length)
  assert.ok(pending.activeDrafts.some(x=>x.draftId===fresh.draftId))
  await writeFile(join(out,'actual-native-distill-private-reopen.json'),JSON.stringify({draftId:fresh.draftId,sessionId:pending.scope.sessionId,vaultId:pending.selectedVaultId,snapshotId:pending.vault.snapshotId,documents:pending.vault.documents.length},null,2))
 }
 assert.deepEqual(errors,[]);assert.deepEqual([...blocked],[])
 const report={checks:['actual native owner selects exact range from one typed synthetic user-role message','cancel receipt without publication or agent handoff','separate explicit confirmation before native draft handoff','actual Pi list/read/submit private candidate','same published snapshot until exact human review','new immutable excerpt source hash matches only selected text'],excerptSha256:sha(chosen),fixtureModel:true,cloudModelCalls:0,errors,blocked:[...blocked],responses}
 await writeFile(join(out,'actual-native-distill-receipt.json'),JSON.stringify(report,null,2));console.log(JSON.stringify(report))
}catch(e){if(page)await page.screenshot({path:join(out,'actual-native-distill-incomplete.png')});console.error(String(e));throw e}finally{await browser.close()}
