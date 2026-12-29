// Actual native e49 PAIR task binding, @document and cross-plugin contextual graph.
// Requires test/native-pi-shell-browser-qa.mjs successful publication in the same disposable job.
import {readFile,writeFile,realpath,mkdir} from 'node:fs/promises'
import {join,dirname,isAbsolute,basename} from 'node:path'
import {fileURLToPath,pathToFileURL} from 'node:url'
import assert from 'node:assert/strict'
import {createHash} from 'node:crypto'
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
let page
try{
 page=await browser.newPage({viewport:{width:1440,height:900}});page.setDefaultTimeout(18000)
 const cite=process.env.PAIR_NATIVE_QA_CITATION==='YES'
 const mark=cite?'实际引用':'检索到'
 const errors=[],blocked=new Set(),responses=[],failed=[],declined=[]
 page.on('pageerror',e=>errors.push(e.message))
 page.on('response',r=>{const u=new URL(r.url());if(u.pathname.includes('pair-kc')){responses.push([u.pathname,r.status()]);if(r.status()>=400)void r.json().then(j=>declined.push([u.pathname,r.status(),typeof j.error==='string'?j.error:'declined'])).catch(()=>{})}})
 page.on('requestfailed',r=>{const u=new URL(r.url());if(u.pathname.includes('/pair-kc'))failed.push([u.pathname,r.failure()?.errorText])})
 await page.route('**/*',r=>{const u=new URL(r.request().url());if(u.origin===info.origin||['blob:','data:'].includes(u.protocol))return r.continue();blocked.add(u.hostname);return r.abort()})
 const facts=()=>page.evaluate(async()=>{const r=await fetch('/api/pair-kc/v1/state');return r.json()})
 await page.goto(info.url);await page.getByText('Knowledge Lite',{exact:true}).waitFor({timeout:20000});await page.waitForTimeout(1000)
 await page.getByText('PAIR KB Lite: user requested',{exact:false}).first().click();await page.waitForTimeout(1200)
 await page.getByText('Knowledge Lite',{exact:true}).click();await page.waitForTimeout(1500)
 if(await page.getByRole('button',{name:'在当前会话启用知识库'}).isVisible())await page.getByRole('button',{name:'在当前会话启用知识库'}).click()
 await page.getByLabel('当前知识库').waitFor()
 await page.getByLabel('当前知识库').selectOption({label:'本机Pi真实工具验收'})
 await page.getByRole('button',{name:'本任务资料',exact:true}).first().click()
 const d=page.getByRole('dialog',{name:'设置本任务资料'});await d.getByLabel('设置范围').selectOption('documents')
 await d.getByLabel('知识范围').selectOption('documents')
 await d.getByRole('checkbox',{name:'真实Pi合成依据.md'}).check()
 await d.getByRole('button',{name:'确认文档范围'}).click()
 await d.waitFor({state:'hidden'})
 const scope=await facts();assert.equal(scope.selectionMode,'documents');assert.equal(scope.effectiveDocVersions.length,1)
 await page.getByText('PAIR KB Lite: user requested',{exact:false}).first().click();await page.waitForTimeout(1500)
 const input=page.getByRole('textbox',{name:'Message or run a task, / commands, @ files or sessions'})
 await input.click()
 await input.press('ControlOrMeta+a');await input.press('Backspace')
 await input.pressSequentially('@')
 await page.keyboard.insertText('真实Pi')
 const candidate=page.getByRole('listbox').getByRole('option',{name:/真实Pi合成依据\.md/}).first()
 await candidate.waitFor({timeout:12000})
 const mentionReceipt=page.waitForResponse(r=>new URL(r.url()).pathname.endsWith('/context/select')&&r.status()===200)
 await candidate.click();await mentionReceipt
 await page.screenshot({path:join(out,'actual-e49-native-document-mention.png')})
 await input.press('End');await page.keyboard.insertText(' QA_ONLY_NATIVE_QUERY calibration QA_NATIVE_SLOW'+(cite?' QA_NATIVE_CITE':''))
 await input.press('Enter')
 const side=page.getByRole('complementary',{name:'知识上下文'})
 // Wait for an actual first query receipt in the new turn, then deliberately
 // inspect the selected immutable file while the synthetic model pauses.
 await side.locator('.kb-family-node-list').getByRole('button',{name:/Native QA calibration.*检索到/}).waitFor({timeout:15000})
 await side.locator('.kb-family-node-list').getByRole('button',{name:/真实Pi合成依据.*已选/}).last().click()
 const pinned=side.getByRole('region',{name:'原文证据'}),pinnedButton=pinned.getByRole('button',{name:'打开此版本原件'})
 await pinnedButton.waitFor();await pinnedButton.focus();const pinnedText=await pinned.innerText(),pinnedScroll=await side.evaluate(el=>el.scrollTop)
 await side.getByText('有新线索',{exact:false}).waitFor({timeout:15000})
 assert.equal(await pinned.innerText(),pinnedText);assert.equal(await side.evaluate(el=>el.scrollTop),pinnedScroll);assert.ok(await pinnedButton.evaluate(el=>document.activeElement===el),'real new tool receipt does not steal focus from human source')
 await page.screenshot({path:join(out,'actual-e49-context-pinned-new-leads.png')})
 await side.getByRole('button',{name:'回到实时'}).click()
 await page.getByText('QA ONLY: the approved synthetic calibration example is 2.35 mm',{exact:false}).first().waitFor({timeout:35000})
 const p=JSON.parse(await readFile(join(job,'deterministic-pi-model-receipt.json'),'utf8'))
 assert.ok(p.actualNativeTools.includes('kc_query_vault'));assert.ok(p.actualNativeTools.includes('kc_read_note'));assert.ok(p.actualNativeTools.includes('pair_kb_lite_evidence'));assert.ok(p.actualNativeTools.includes('actual separate QA Engineering plugin -> native ToolsService.execute(kc_read_note)'))
 console.log('chrome right scope', (await page.locator('body').innerText()).slice(-5000))
 await page.locator('.kb-family-node-list').getByText(mark,{exact:true}).first().waitFor({timeout:15000})
 if(cite){
  assert.ok(p.actualNativeTools.includes('pair_kb_lite_attach_evidence'))
  const context=await page.evaluate(async()=>{const s=await(await fetch('/api/pair-kc/v1/scope')).json();return (await fetch('/api/pair-kc/v1/context',{method:'POST',headers:{'x-pair-kc':'1','content-type':'application/json'},body:JSON.stringify({ifScope:s.scope,expectedVaultId:s.selectedVaultId,hops:1})})).json()})
  assert.ok(context.citationAttachment?.answerMessageId);assert.ok(Number.isSafeInteger(context.citationAttachment.answerSeq))
  assert.equal(context.citationAttachment.refs[0].sourceSha256,scope.vault.documents[0].versions[0].sha256)
  assert.ok(context.nodes.some(n=>n.displayMark==='cited'&&n.activity.includes('cited')))
  assert.ok(context.counts.read>0&&context.replay.events.some(e=>e.mark==='read'),'actual official post-policy read receipts')
  assert.ok(context.replay.events.some(e=>e.mark==='cited'),'actual final attachment receipt in bounded replay')
  await writeFile(join(out,'actual-native-context-usage.json'),JSON.stringify({counts:context.counts,replay:context.replay,scope:context.scope,nodes:context.nodes},null,2))
  await writeFile(join(out,'actual-native-citation-attachment.json'),JSON.stringify(context.citationAttachment,null,2))
  if(process.env.PAIR_NATIVE_QA_CITATION_FOOTER==='YES'){
   const footer=page.getByRole('region',{name:'本答复附用的知识依据'})
   await footer.waitFor({timeout:15000});assert.equal(await footer.count(),1)
   await footer.getByRole('button',{name:/真实Pi合成依据/}).click()
   const actual=page.getByRole('region',{name:'原文证据'});await actual.waitFor()
   assert.ok((await actual.innerText()).includes('2.35 mm'))
   await page.screenshot({path:join(out,'actual-native-citation-footer-source.png')})
   await page.getByRole('button',{name:'返回本轮证据'}).click()
   await page.screenshot({path:join(out,'actual-native-citation-footer.png')})
  }
 }
 await page.screenshot({path:join(out,'actual-e49-pi-cross-plugin-context.png')})
 await side.locator('.kb-family-node-list').getByRole('button',{name:new RegExp('真实Pi合成依据\\.md.*'+mark)}).last().click()
 await side.getByRole('button',{name:'打开此版本原件'}).click()
 const source=side.getByRole('link',{name:/保存此版本原件/});await source.waitFor()
 assert.ok((await side.innerText()).includes('2.35 mm'))
 const dl=page.waitForEvent('download');await source.click()
 assert.equal(createHash('sha256').update(await readFile(await(await dl).path())).digest('hex'),scope.vault.documents[0].versions[0].sha256)
 await page.screenshot({path:join(out,'actual-e49-native-context-source.png')})
 await page.getByText('New Session',{exact:true}).first().click()
 await page.waitForTimeout(1000)
 assert.equal(await side.getByRole('button',{name:/Native QA calibration/}).count(),0)
 assert.deepEqual(errors,[]);assert.deepEqual([...blocked],[])
 const report={checks:['actual product visible current task scoped document selection','explicit native @document selection and Host receipt','actual Pi native UI chat submission and tool result','actual separate native QA Engineering plugin invokes same real ToolsService',cite?'actual accepted root tool evidence and explicit citation attachment after completed final answer':'real contextual right panel shows retrieved evidence; no verified citation collector enabled','right-panel exact original download matches SHA','actual later successful tool receipt preserved human selected original/focus/scroll; live resumed explicitly','new native Session clears old contextual notes'],fixtureModel:true,cloudModelCalls:0,model:p,errors,blocked:[...blocked],responses,failed,declined}
 await writeFile(join(out,'actual-e49-pi-cross-plugin-receipt.json'),JSON.stringify(report,null,2));console.log(JSON.stringify(report))
}catch(e){console.error(String(e));if(page){console.log((await page.locator('body').innerText()).slice(-3500));await page.screenshot({path:join(out,'actual-e49-pi-query-incomplete.png')})}throw e}finally{await browser.close()}
