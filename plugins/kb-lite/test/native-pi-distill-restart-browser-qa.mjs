// Actual normally restarted disposable native PAIR test profile.
// Lost consent may not reveal/reconstruct a private candidate or auto-resume.
import {readFile,writeFile,realpath} from 'node:fs/promises'
import {join,dirname,isAbsolute,basename} from 'node:path'
import {fileURLToPath,pathToFileURL} from 'node:url'
import assert from 'node:assert/strict'
if(process.env.PAIR_NATIVE_QA_DISPOSABLE!=='YES'||process.env.PAIR_NATIVE_QA_DISTILL!=='YES')throw Error('DISPOSABLE_NATIVE_QA_REQUIRED')
const lab=fileURLToPath(new URL('../.lab/',import.meta.url)),job=await realpath(process.argv[2]??'')
if(dirname(job)!==await realpath(lab)||!basename(job).startsWith('native-full-shell-'))throw Error('DISPOSABLE_NATIVE_QA_JOB_REQUIRED')
const info=JSON.parse(await readFile(join(job,'qa-origin.private.json'),'utf8'))
if(info.job!==job||new URL(info.origin).hostname!=='127.0.0.1'||new URL(info.url).origin!==info.origin)throw Error('DISPOSABLE_NATIVE_QA_ORIGIN_REQUIRED')
const previous=JSON.parse(await readFile(join(job,'before-reopen-exit-receipt.json'),'utf8'))
assert.equal(previous.code,0);assert.equal(previous.requestedStop,true)
const out=join(job,'browser-proof'),pending=JSON.parse(await readFile(join(out,'actual-native-distill-private-reopen.json'),'utf8'))
const pw=process.env.PAIR_TEST_PLAYWRIGHT_ENTRY,binary=process.env.PAIR_TEST_CHROMIUM
if(!isAbsolute(pw??'')||!isAbsolute(binary??''))throw Error('APPROVED_NATIVE_QA_BROWSER_REQUIRED')
const {chromium}=await import(pathToFileURL(pw).href)
const browser=await chromium.launch({headless:true,executablePath:binary,args:['--disable-background-networking','--disable-sync','--no-first-run']})
let page
try{
 page=await browser.newPage({viewport:{width:1440,height:900}});page.setDefaultTimeout(20000)
 const errors=[],blocked=new Set(),responses=[]
 page.on('pageerror',e=>errors.push(e.message));page.on('response',r=>{const u=new URL(r.url());if(u.pathname.includes('/pair-kc/'))responses.push([u.pathname,r.status()])})
 await page.route('**/*',r=>{const u=new URL(r.request().url());if(u.origin===info.origin||['blob:','data:'].includes(u.protocol))return r.continue();blocked.add(u.hostname);return r.abort()})
 const facts=()=>page.evaluate(async()=>await(await fetch('/api/pair-kc/v1/state')).json())
 await page.goto(info.url);await page.getByText('Knowledge Lite',{exact:true}).waitFor();await page.waitForTimeout(1000)
 await page.getByText('PAIR KB Lite: user requested',{exact:false}).first().click();await page.waitForTimeout(1000)
 await page.getByText('Knowledge Lite',{exact:true}).click();await page.waitForTimeout(1000)
 if(await page.getByRole('button',{name:'在当前会话启用知识库'}).isVisible())await page.getByRole('button',{name:'在当前会话启用知识库'}).click()
 await page.getByLabel('当前知识库').waitFor();await page.getByLabel('当前知识库').selectOption({label:'本机Pi真实工具验收'})
 const before=await facts();assert.equal(before.scope.sessionId,pending.sessionId);assert.equal(before.selectedVaultId,pending.vaultId);assert.equal(before.vault.snapshotId,pending.snapshotId);assert.equal(before.vault.documents.length,pending.documents);assert.ok(before.activeDrafts.some(x=>x.draftId===pending.draftId))
 await page.getByRole('button',{name:'查看会话选段草稿',exact:true}).first().click()
 await page.getByText('会话选段草稿暂不可审阅',{exact:false}).waitFor()
 assert.equal(await page.getByRole('button',{name:'批准这批改动'}).count(),0)
 await page.screenshot({path:join(out,'actual-native-restart-consent-unavailable.png')})
 await page.getByRole('button',{name:'拒绝这份私有草稿',exact:true}).click()
 await page.getByRole('button',{name:'确认拒绝草稿',exact:true}).click()
 await page.waitForTimeout(600)
 const after=await facts();assert.equal(after.vault.snapshotId,pending.snapshotId);assert.equal(after.vault.documents.length,pending.documents);assert.ok(!after.activeDrafts.some(x=>x.draftId===pending.draftId))
 assert.deepEqual(errors,[]);assert.deepEqual([...blocked],[])
 assert.ok(!responses.some(([path,status])=>path.endsWith('/draft/approve')&&status===200||path.endsWith('/distill/prepare')&&status===200))
 const report={checks:['actual normal native PAIR Stop and reopen same disposable profile','same owner Session and private candidate retained','lost original consent refuses candidate content/review/publication','explicit owner reject succeeds without old source re-export','published snapshot/document count unchanged'],cloudModelCalls:0,errors,blocked:[...blocked],responses}
 await writeFile(join(out,'actual-native-distill-restart-receipt.json'),JSON.stringify(report,null,2));console.log(JSON.stringify(report))
}catch(e){if(page)await page.screenshot({path:join(out,'actual-native-distill-restart-incomplete.png')});console.error(String(e));throw e}finally{await browser.close()}
