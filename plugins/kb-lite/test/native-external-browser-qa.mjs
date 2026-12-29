// Actual PAIR e49 native owner UI -> standard official MCP client -> explicit revoke.
// Synthetically compiled Wiki and original only, same disposable job after native-pi-shell-browser-qa.
// Never prints or captures the live command/descriptor/token. Package excludes tests.
import {readFile,writeFile,realpath,mkdir,access} from 'node:fs/promises'
import {join,dirname,basename,isAbsolute} from 'node:path'
import {fileURLToPath,pathToFileURL} from 'node:url'
import {spawn} from 'node:child_process'
import {createHash} from 'node:crypto'
import {createInterface} from 'node:readline'
import assert from 'node:assert/strict'
if(process.env.PAIR_NATIVE_QA_DISPOSABLE!=='YES')throw Error('DISPOSABLE_NATIVE_QA_REQUIRED')
const lab=fileURLToPath(new URL('../.lab/',import.meta.url)),job=await realpath(process.argv[2]??'')
if(dirname(job)!==await realpath(lab)||!basename(job).startsWith('native-full-shell-'))throw Error('DISPOSABLE_NATIVE_QA_JOB_REQUIRED')
const info=JSON.parse(await readFile(join(job,'qa-origin.private.json'),'utf8'))
if(info.job!==job||new URL(info.origin).hostname!=='127.0.0.1'||new URL(info.url).origin!==info.origin)throw Error('DISPOSABLE_NATIVE_QA_ORIGIN_REQUIRED')
const build=process.env.PAIR_NATIVE_QA_EXTERNAL_BUILD==='YES',suffix=build?'build':'read'
const out=join(job,'browser-proof');await mkdir(out,{recursive:true,mode:0o700})
const pw=process.env.PAIR_TEST_PLAYWRIGHT_ENTRY,binary=process.env.PAIR_TEST_CHROMIUM,python=process.env.PAIR_KC_MCP_SDK_PYTHON
if(![pw,binary,python].every(p=>isAbsolute(p??'')))throw Error('APPROVED_NATIVE_QA_BROWSER_AND_SDK_REQUIRED')
const {chromium}=await import(pathToFileURL(pw).href)
const browser=await chromium.launch({headless:true,executablePath:binary,args:['--disable-background-networking','--disable-sync','--no-first-run']})
let page,child
try {
 page=await browser.newPage({viewport:{width:1440,height:900}});page.setDefaultTimeout(18000)
 const errors=[],blocked=new Set(),responses=[],failed=[]
 page.on('pageerror',e=>errors.push(e.message))
 page.on('response',r=>{const u=new URL(r.url());if(u.pathname.includes('/api/pair-kc/'))responses.push([u.pathname,r.status()])})
 page.on('requestfailed',r=>{const u=new URL(r.url());if(u.pathname.includes('/api/pair-kc/'))failed.push([u.pathname,r.failure()?.errorText])})
 await page.route('**/*',r=>{const u=new URL(r.request().url());if(u.origin===info.origin||['blob:','data:'].includes(u.protocol))return r.continue();blocked.add(u.hostname);return r.abort()})
 const facts=()=>page.evaluate(async()=>{const r=await fetch('/api/pair-kc/v1/state');return r.json()})
 const status=()=>page.evaluate(async()=>{const r=await fetch('/api/pair-kc/v1/authority/external/status');return r.json()})
 await page.goto(info.url);await page.getByText('Knowledge Lite',{exact:true}).waitFor({timeout:20000});await page.waitForTimeout(1200)
 await page.getByText('PAIR KB Lite: user requested',{exact:false}).first().click();await page.waitForTimeout(1000)
 await page.getByText('Knowledge Lite',{exact:true}).click();await page.waitForTimeout(1500)
 if(await page.getByRole('button',{name:'在当前会话启用知识库'}).isVisible())await page.getByRole('button',{name:'在当前会话启用知识库'}).click()
 await page.getByLabel('当前知识库').waitFor();await page.getByLabel('当前知识库').selectOption({label:'本机Pi真实工具验收'})
 if(build){await page.getByRole('button',{name:'本任务资料',exact:true}).first().click();const whole=page.getByRole('dialog',{name:'设置本任务资料'});await whole.getByLabel('设置范围').selectOption('documents');await whole.getByLabel('知识范围').selectOption('library');await whole.getByRole('button',{name:'确认文档范围'}).click();await whole.waitFor({state:'hidden'})}
 const fullBefore=await facts(),allBefore=fullBefore.vault.documents.map(d=>({docId:d.docId,versions:d.versions.map(v=>({versionId:v.versionId,sha256:v.sha256}))}))
 await page.getByRole('button',{name:'本任务资料',exact:true}).first().click()
 const bounds=page.getByRole('dialog',{name:'设置本任务资料'});await bounds.getByLabel('设置范围').selectOption('documents')
 await bounds.getByLabel('知识范围').selectOption('documents')
 const sourceDoc=fullBefore.vault.documents.find(d=>d.title==='真实Pi合成依据.md');assert.ok(sourceDoc)
 const originalSha=createHash('sha256').update('# Synthetic native fixture\n\nQA-ONLY dimension: 2.35 mm.\n').digest('hex'),sourceVersion=sourceDoc.versions.find(v=>v.sha256===originalSha);assert.ok(sourceVersion)
 if(sourceDoc.versions.length>1){await bounds.locator('summary').filter({hasText:sourceDoc.title}).click();await bounds.getByRole('checkbox',{name:new RegExp(sourceVersion.versionId.slice(0,10))}).check()}else await bounds.getByRole('checkbox',{name:sourceDoc.title}).check()
 await bounds.getByRole('button',{name:'确认文档范围'}).click();await bounds.waitFor({state:'hidden'})
 const pre=await facts(),expected=pre.effectiveDocVersions[0]
 assert.equal(pre.capabilities.externalMcp,true);assert.equal(pre.selectionMode,'documents');assert.equal(pre.effectiveDocVersions.length,1);assert.equal(expected.versionId,sourceVersion.versionId)
 assert.equal((await status()).active,null)
 await page.getByRole('button',{name:'连接外部 Agent',exact:true}).click()
 const d=page.getByRole('dialog',{name:'连接外部 Agent'}),confirm=d.getByRole('button',{name:'确认生成连接配置'})
 await confirm.waitFor();assert.equal((await status()).active,null)
 if(build){assert.equal((await status()).buildSupported,true);await d.getByLabel('连接用途').selectOption('build');assert.match(await d.innerText(),/草稿/)}
 const callsBefore=JSON.parse(await readFile(join(job,'deterministic-pi-model-receipt.json'),'utf8')).actualNativeTools.length
 assert.ok((await d.innerText()).includes(build?'选中的原件提取内容可能被外部 Agent 发送给它使用的模型':'读取的内容可能被发送至该模型'))
 assert.ok((await d.innerText()).includes(build?'撤销无法收回已传送的内容':'不能收回已经返回的内容'))
 await page.screenshot({path:join(out,'actual-e49-external-'+suffix+'-consent.png')})
 await confirm.click()
 const configBox=d.getByRole('textbox',{name:'一次性本机 MCP 连接配置'})
 await configBox.waitFor()
 const config=JSON.parse(await configBox.inputValue())
 assert.deepEqual(Object.keys(config).sort(),['args','command'])
 assert.ok(isAbsolute(config.command));assert.ok(Array.isArray(config.args)&&config.args.length===2&&config.args.every(isAbsolute))
 assert.equal(basename(config.args[1]),'pair-kb-mcp.json')
 await access(config.args[1])
 const offered=await status();assert.equal(offered.active?.status,'offered');assert.equal(offered.active?.accepted,false);assert.equal(offered.active?.purpose,build?'build':'read')
 const sdkScript=fileURLToPath(new URL('./native-external-sdk-ui.py',import.meta.url))
 child=spawn(python,['-B',sdkScript],{stdio:['pipe','pipe','pipe'],windowsHide:true})
 const lines=createInterface({input:child.stdout,crlfDelay:Infinity}),proofs=[]
 let readyResolve,readyReject;const ready=new Promise((r,j)=>{readyResolve=r;readyReject=j})
 lines.on('line',line=>{try{const value=JSON.parse(line);proofs.push(value);if(value.sameSourceSha256===true)readyResolve(value)}catch{readyReject(Error('Unexpected SDK probe output'))}})
 let stderrCount=0;child.stderr.on('data',b=>{stderrCount+=b.byteLength;if(stderrCount>256*1024)child.kill('SIGTERM')})
 child.once('error',readyReject)
 const exit=new Promise(r=>child.once('close',(code,signal)=>{readyReject(Error('SDK exited before proof'));r({code,signal})}))
 child.stdin.write(JSON.stringify({command:config.command,args:config.args,purpose:build?'build':'read',expected:{...expected,sha256:pre.vault.documents[0].versions[0].sha256,template:pre.vault.template}})+'\n')
 const sdk=await Promise.race([ready,new Promise((_,j)=>setTimeout(()=>j(Error('Official MCP SDK proof timeout')),30000).unref())])
 assert.equal(sdk.protocol,'2025-06-18');assert.equal(sdk.tools.length,build?11:7);assert.equal(sdk.sameSourceSha256,true)
 await d.getByText(/已连接/).first().waitFor({timeout:12000})
 assert.equal(await configBox.count(),0)
 assert.equal(await d.getByText(/等待可信 Agent 领取/).count(),0)
 await page.screenshot({path:join(out,'actual-e49-external-'+suffix+'-connected.png')})
 assert.equal((await status()).active?.accepted,true)
 const revoke=page.waitForResponse(r=>new URL(r.url()).pathname.endsWith('/authority/external/revoke')&&r.status()===200)
 child.stdin.write('revoke requested by test operator\n')
 await d.getByRole('button',{name:'撤销连接',exact:true}).click()
 const revocation=await (await revoke).json();assert.equal(revocation.revoked,true);assert.equal(revocation.cleanupOk,true);assert.equal(revocation.accepted,true)
 await d.getByText(/连接已结束/).first().waitFor({timeout:12000})
 await page.screenshot({path:join(out,'actual-e49-external-'+suffix+'-revoked.png')})
 const done=await Promise.race([exit,new Promise((_,j)=>setTimeout(()=>j(Error('SDK exit timeout')),10000).unref())])
 assert.equal(done.code,0);assert.equal(done.signal,null);assert.ok(proofs.some(x=>x.oldConnectionClosed===true))
 await assert.rejects(access(config.args[1]));await assert.rejects(access(dirname(config.args[1])))
 const after=await facts(),retired=await status()
 assert.equal(retired.active,null);assert.equal(retired.lastReceipt.status,'revoked');assert.equal(retired.lastReceipt.cleanupOk,true)
 assert.deepEqual(after.effectiveDocVersions,pre.effectiveDocVersions);assert.equal(after.vault.snapshotId,pre.vault.snapshotId)
 if(build){
  assert.equal(sdk.privateCandidate,true);assert.equal(sdk.onePrepare,true);assert.ok(after.activeDrafts.some(x=>x.draftId===sdk.draftId))
  assert.equal(JSON.parse(await readFile(join(job,'deterministic-pi-model-receipt.json'),'utf8')).actualNativeTools.length,callsBefore)
  await d.getByRole('button',{name:'返回知识库'}).click()
  await writeFile(join(out,'actual-e49-external-build-private-sdk-before-review.json'),JSON.stringify({sdk,revocation:{revoked:revocation.revoked,cleanupOk:revocation.cleanupOk,accepted:revocation.accepted},sdkExit:done,snapshotUnchanged:true,draftRetained:true,modelDispatches:0},null,2))
  await page.getByRole('button',{name:/恢复待审草稿|查看草稿/}).first().click()
  const resume=page.getByRole('dialog',{name:'恢复待审草稿'})
  if(await resume.isVisible())await resume.getByRole('button',{name:'恢复并查看差异'}).click()
  const review=page.getByRole('dialog',{name:'审阅草稿'}),approve=review.getByRole('button',{name:'批准这批改动'})
  await review.waitFor();await approve.waitFor()
  if(!await approve.isEnabled()){const retry=review.getByRole('button',{name:/刷新差异|重试读取/}).first();if(await retry.isEnabled())await retry.click()}
  assert.match(await review.innerText(),/External native synthetic proposal/)
  assert.equal((await facts()).vault.snapshotId,pre.vault.snapshotId)
  await page.screenshot({path:join(out,'actual-e49-external-build-human-review.png')})
  await approve.click();await page.getByRole('status').filter({hasText:'本次审阅'}).waitFor()
  const published=await facts();assert.notEqual(published.vault.snapshotId,pre.vault.snapshotId);assert.deepEqual(published.effectiveDocVersions,pre.effectiveDocVersions)
  assert.ok(!published.activeDrafts.some(x=>x.draftId===sdk.draftId))
  // Explicit normal owner return to the whole library only after the external
  // connection is revoked: other original document versions were unchanged.
  await page.getByRole('button',{name:'本任务资料',exact:true}).first().click()
  const again=page.getByRole('dialog',{name:'设置本任务资料'})
  await again.getByLabel('设置范围').selectOption('documents')
  await again.getByLabel('知识范围').selectOption('library')
  await again.getByRole('button',{name:'确认文档范围'}).click();await again.waitFor({state:'hidden'})
  const allAfter=(await facts()).vault.documents.map(d=>({docId:d.docId,versions:d.versions.map(v=>({versionId:v.versionId,sha256:v.sha256}))}))
  assert.deepEqual(allAfter,allBefore)
 }
 assert.deepEqual(errors,[]);assert.deepEqual([...blocked],[])
 const report={checks:['actual user-selected native task+doc version','explicit native owner UI consent before offer','official external MCP SDK standard private local command',build?'11 exact-source tools, one private prepare/submit, no external approve/import, human approval after disconnect':'only 7 read/evidence tools and exact authorized source SHA','actual UI revoke closes live SDK and deletes one-use descriptor','ordinary native PAIR scope and snapshot retained after external revoke'],model:'deterministic synthetic fixture',realCloudModelCalls:0,sdk,revocation:{revoked:true,cleanupOk:true,accepted:true},sdkExit:done,errors,blocked:[...blocked],responses,failed}
 await writeFile(join(out,'actual-e49-native-external-'+suffix+'-owner-receipt.json'),JSON.stringify(report,null,2));console.log(JSON.stringify(report))
} catch(e){
 // Never print raw DOM or runtime configuration: it may contain a live
 // short-lived private descriptor. Only safe error category/message.
 console.error('EXTERNAL_NATIVE_QA_FAILED',e?.name)
 throw e
} finally{
 if(child&&child.exitCode===null){child.stdin.end();child.kill('SIGTERM')}
 await browser.close()
}
