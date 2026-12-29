/** Actual PAIR e49 browser + Pi native tools + local deterministic TEST model only.
 * Run AFTER native-pi-shell-browser-qa on a fresh disposable profile.
 */
import assert from 'node:assert/strict'
import {readFile,writeFile,realpath,mkdtemp} from 'node:fs/promises'
import {join,dirname,basename,isAbsolute} from 'node:path'
import {fileURLToPath,pathToFileURL} from 'node:url'
import {execFileSync} from 'node:child_process'
import {createHash} from 'node:crypto'
if(process.env.PAIR_NATIVE_QA_DISPOSABLE!=='YES')throw Error('DISPOSABLE_NATIVE_QA_REQUIRED')
const lab=fileURLToPath(new URL('../.lab/',import.meta.url)),job=await realpath(process.argv[2]??'')
if(dirname(job)!==await realpath(lab)||!basename(job).startsWith('native-full-shell-'))throw Error('DISPOSABLE_NATIVE_QA_JOB_REQUIRED')
const info=JSON.parse(await readFile(join(job,'qa-origin.private.json'),'utf8'));assert.equal(info.job,job);assert.equal(new URL(info.origin).hostname,'127.0.0.1');assert.equal(new URL(info.url).origin,info.origin)
const out=join(job,'browser-proof'),fixtureRoot=join(await mkdtemp(join(job,'native-agent-vision-')),'inputs')
const python=process.env.PAIR_KC_PYTHON,pw=process.env.PAIR_TEST_PLAYWRIGHT_ENTRY,binary=process.env.PAIR_TEST_CHROMIUM
if(![python,pw,binary].every(x=>isAbsolute(x??'')))throw Error('APPROVED_DISPOSABLE_QA_TOOLS_REQUIRED')
execFileSync(python,['-B',fileURLToPath(new URL('./core-vision-fixtures.py',import.meta.url)),fixtureRoot])
const deckName='QA-KC-Vision-deck.pptx',scanName='QA-KC-Vision-scan.pdf',deckMime='application/vnd.openxmlformats-officedocument.presentationml.presentation'
const oldBytes=await readFile(join(fixtureRoot,'visual-a.pptx')),newBytes=await readFile(join(fixtureRoot,'visual-b.pptx')),scanBytes=await readFile(join(fixtureRoot,'scan-only.pdf')),sha=x=>createHash('sha256').update(x).digest('hex')
const {chromium}=await import(pathToFileURL(pw).href),browser=await chromium.launch({headless:true,executablePath:binary,args:['--disable-background-networking','--disable-sync','--no-first-run']})
const page=await browser.newPage({viewport:{width:1440,height:900}}),errors=[],external=[],events=[]
page.setDefaultTimeout(20000)
page.on('pageerror',e=>errors.push(e.message));page.on('response',r=>{const u=new URL(r.url());if(u.origin===info.origin&&u.pathname.startsWith('/api/pair-kc/v1/'))events.push([u.pathname,r.status()])})
await page.route('**/*',r=>{const u=new URL(r.request().url());if(u.origin===info.origin||['blob:','data:'].includes(u.protocol))return r.continue();external.push(u.hostname);return r.abort()})
const button=n=>page.getByRole('button',{name:n,exact:true}),shot=name=>page.screenshot({path:join(out,name+'.png')})
async function facts(){return page.evaluate(async()=>await(await fetch('/api/pair-kc/v1/state')).json())}
async function choose(files,action){const e=page.waitForEvent('filechooser');await action();await(await e).setFiles(files);await button('导入这 '+files.length+' 份原件').click()}
try{
 await page.goto(info.url);await page.getByText('Knowledge Lite',{exact:true}).waitFor();await page.getByText('PAIR KB Lite: user requested',{exact:false}).first().click();await page.waitForTimeout(900);await page.getByText('Knowledge Lite',{exact:true}).click()
 await button('在当前会话启用知识库').or(page.getByLabel('当前知识库')).first().waitFor();if(await button('在当前会话启用知识库').isVisible())await button('在当前会话启用知识库').click()
 await page.getByLabel('当前知识库').waitFor();await page.getByLabel('当前知识库').selectOption({label:'本机Pi真实工具验收'})
 await page.getByRole('button',{name:'本任务资料',exact:true}).first().click();const binding=page.getByRole('dialog',{name:'设置本任务资料'})
 await binding.getByLabel('设置范围').selectOption('documents');await binding.getByLabel('知识范围').selectOption('library');await binding.getByRole('button',{name:'确认文档范围'}).click();await binding.waitFor({state:'hidden'})
 await page.getByRole('tab',{name:'文档'}).click()
 await choose([{name:deckName,mimeType:deckMime,buffer:oldBytes},{name:scanName,mimeType:'application/pdf',buffer:scanBytes}],()=>button('导入文档').click())
 await button(scanName).waitFor({timeout:30000})
 let data=await facts();assert.equal(data.capabilities.nativeSourceTools,true)
 const old=data.vault.documents.find(d=>d.title===deckName),initial=old.versions[0]
 assert.equal(initial.sha256,sha(oldBytes));assert.equal(initial.parseState,'failed')
 const scan=data.vault.documents.find(d=>d.title===scanName),sv=scan.versions[0];assert.equal(sv.sha256,sha(scanBytes));assert.equal(sv.parseState,'failed')
 await button(deckName).click();await choose([{name:deckName,mimeType:deckMime,buffer:newBytes}],()=>button('导入新版本').click())
 const version=page.getByRole('combobox',{name:deckName+' 的版本'});await version.waitFor();await version.selectOption(initial.versionId)
 data=await facts();const same=data.vault.documents.find(d=>d.docId===old.docId);assert.equal(same.versions.length,2);assert.equal(same.versions.find(v=>v.versionId===same.activeVersionId).sha256,sha(newBytes))
 const deckCheckbox=page.getByRole('checkbox',{name:'选择 '+deckName,exact:true}),scanCheckbox=page.getByRole('checkbox',{name:'选择 '+scanName,exact:true})
 assert.ok(await deckCheckbox.isEnabled());assert.ok(await scanCheckbox.isEnabled());await deckCheckbox.check();await scanCheckbox.check()
 await page.getByText('缓存不可用 · 可交给 Agent',{exact:true}).first().waitFor();await shot('native-agent-vision-raw-cache-selectable')
 const before=await facts();await button('编译所选 2 个版本').click()
 const consent=page.getByRole('dialog',{name:'交给当前 Agent 编译'});await consent.getByText(/由 Agent 选择 KC 提取助手/).waitFor();await consent.getByText(/普通 PAIR 会话附件/).waitFor();await shot('native-agent-vision-consent')
 await button('生成待审草稿').click()
 await page.getByRole('button',{name:'查看草稿',exact:false}).first().click();const review=page.getByRole('dialog',{name:'审阅草稿'}),approve=review.getByRole('button',{name:'批准这批改动'});await review.waitFor()
 const until=Date.now()+90000;while(Date.now()<until){if(await approve.isVisible()&&await approve.isEnabled())break;const retry=review.getByRole('button',{name:/重试读取差异|刷新差异/}).first();if(await retry.isVisible()&&await retry.isEnabled())await retry.click();await page.waitForTimeout(650)}
 assert.ok(await approve.isEnabled(),'actual native Agent chose and completed KC/exact original/stock Office/embedded image tools')
 const model=JSON.parse(await readFile(join(job,'deterministic-pi-model-receipt.json'),'utf8'));const used=model.nativeSourceReceipts
 assert.ok(used.some(r=>r.kind==='kc-invoked'&&r.sourceSha256===sha(oldBytes)&&r.extractionSha256&&r.extractorRevision))
 for(const [mime,file,animated] of [['image/png','diagram-a.png',false],['image/webp','animated.webp',true],['image/gif','animated.gif',true]]){
   const selectedAssetSha=sha(await readFile(join(fixtureRoot,file)))
   assert.ok(used.some(r=>r.kind==='embedded-image'&&r.sourceAssetMime===mime&&r.sourceSha256===sha(oldBytes)&&r.sourceAssetSha256===selectedAssetSha&&r.actualPinnedPiSerializer&&r.piProviderImageBytes>0&&(!animated||r.animated===true&&r.framePolicy==='first-frame'&&r.frameCoverage==='first-frame-only')),mime+' actual asset and native serializer proof missing')
 }
 assert.ok(used.some(r=>r.kind==='verbatim-original-native-handle'&&r.sourceSha256===sha(scanBytes)&&r.readOnly))
 assert.ok(used.some(r=>r.kind==='native-office-document-render'&&r.sourceSha256===sha(scanBytes)&&r.page===2&&r.actualPinnedPiSerializer&&r.piProviderImageBytes>0))
 assert.equal(used.some(r=>r.sourceSha256===sha(newBytes)),false,'new same-name version was NOT selected/delivered')
 assert.ok(model.actualNativeTools.includes('skill')&&model.actualNativeTools.includes('document_render'))
 const staged=await facts();assert.equal(staged.vault.snapshotId,before.vault.snapshotId);await shot('native-agent-vision-review')
 await approve.click();await page.getByRole('status').filter({hasText:'本次审阅'}).waitFor()
 await page.getByRole('tab',{name:'Wiki'}).click();await button('Native Agent vision QA').click();await page.getByRole('heading',{name:'Native Agent vision QA'}).first().waitFor();await shot('native-agent-vision-wiki')
 await page.locator('article.fm-article summary').filter({hasText:/^来源与关联$/}).click();await page.getByRole('button',{name:/来源 1/}).first().click();await page.getByRole('dialog',{name:'查阅原文'}).waitFor();await button('打开此版本原件').click();const save=page.getByRole('link',{name:'保存此版本原件'});await save.waitFor();const download=page.waitForEvent('download');await save.click();assert.equal(sha(await readFile(await(await download).path())),sha(oldBytes));await shot('native-agent-vision-source');await button('关闭').click()
 const after=await facts();assert.notEqual(after.vault.snapshotId,before.vault.snapshotId);assert.deepEqual(errors,[]);assert.deepEqual(external,[])
 const proof={scope:'actual isolated e49 product, real native Pi dispatch and attachment/Office tools, deterministic synthetic local model (not real vision)',selection:{selectedDeckSourceSha256:sha(oldBytes),unselectedNewDeckSourceSha256:sha(newBytes),selectedScanSourceSha256:sha(scanBytes),textUnavailableSourcesEligible:true},checks:['native UI consent selected originals and explains session attachment retention','Agent explicitly invokes KC helper','Agent opens exact immutable PDF as native read-only file handle and chooses ordinary Office skill/document_render page2','actual native attachment image reaches canonical local fixture and pinned Pi provider image serializer','embedded selected PNG/WebP/GIF original SHA verified; animated inputs explicitly native first-frame (not other same-name version)','human approval and source download exact old version SHA'],modelSourceReceipts:used,actualNativeTools:model.actualNativeTools,events,errors,external}
 await writeFile(join(out,'native-agent-directed-ingest-receipt.json'),JSON.stringify(proof,null,2));console.log(JSON.stringify(proof))
}catch(e){console.error(String(e));console.log((await page.locator('body').innerText()).slice(-2100));await shot('native-agent-vision-incomplete');throw e}finally{await browser.close()}
