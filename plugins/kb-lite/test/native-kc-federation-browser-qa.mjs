// Actual native original local personal/shared query + stock graph + actual
// current Pi tool use. All data synthetic, explicit native picker service.
import {readFile,writeFile,realpath,mkdir} from 'node:fs/promises'
import {join,dirname,basename,isAbsolute} from 'node:path'
import {fileURLToPath,pathToFileURL} from 'node:url'
import {createHash} from 'node:crypto'
import assert from 'node:assert/strict'
if(process.env.PAIR_NATIVE_QA_DISPOSABLE!=='YES'||process.env.PAIR_NATIVE_QA_KC_FEDERATION!=='YES')throw Error('DISPOSABLE_FEDERATION_REQUIRED')
const lab=fileURLToPath(new URL('../.lab/',import.meta.url)),job=await realpath(process.argv[2]??'');assert(dirname(job)===await realpath(lab)&&basename(job).startsWith('native-full-shell-'))
const info=JSON.parse(await readFile(join(job,'qa-origin.private.json'),'utf8'));assert(info.job===job&&new URL(info.origin).hostname==='127.0.0.1')
const out=join(job,'browser-proof');await mkdir(out,{recursive:true})
const root=join(job,'fixture-kc-original'),shared=join(job,'fixture-kc-shared'),path='wiki/concepts/calibration.md',sha=b=>createHash('sha256').update(b).digest('hex'),localSha=sha(await readFile(join(root,path))),sharedSha=sha(await readFile(join(shared,path))),rawSha=sha(await readFile(join(shared,'raw/secret.md')))
const pw=process.env.PAIR_TEST_PLAYWRIGHT_ENTRY,chrome=process.env.PAIR_TEST_CHROMIUM;assert(isAbsolute(pw)&&isAbsolute(chrome))
const {chromium}=await import(pathToFileURL(pw).href),browser=await chromium.launch({headless:true,executablePath:chrome,args:['--disable-background-networking','--disable-sync','--no-first-run']})
const checks=[],responses=[],errors=[],external=[];let page,stage='init'
try{
 page=await browser.newPage({viewport:{width:1440,height:900}});page.setDefaultTimeout(25000);page.on('pageerror',e=>errors.push(e.message));page.on('response',r=>{const u=new URL(r.url());if(u.pathname.includes('pair-kc'))responses.push([u.pathname,r.status()])})
 await page.route('**/*',r=>{const u=new URL(r.request().url());if(u.origin===info.origin||['blob:','data:'].includes(u.protocol))return r.continue();external.push(u.hostname);return r.abort()})
 const manage=async label=>{await page.getByText('库管理',{exact:false}).first().click();await page.getByRole('button',{name:'更多工具',exact:true}).click();await page.getByRole('button',{name:label,exact:true}).click()}
 await page.goto(info.url);await page.getByText('Default workspace',{exact:true}).first().waitFor();await page.getByText('New Session',{exact:true}).first().click();await page.waitForTimeout(1000);await page.getByText('Knowledge Lite',{exact:true}).click();await page.getByRole('button',{name:'在当前会话启用知识库'}).click();await page.getByRole('button',{name:'创建第一个知识库'}).click();await page.getByLabel('知识库名称').fill('KC 本机联合检索验收');await page.getByRole('button',{name:'创建',exact:true}).click();await page.getByText('还没有已登记的文档').waitFor()
 await manage('维护知识库');let d=page.getByRole('dialog',{name:'维护知识库'});await d.getByLabel('维护操作').selectOption('bind');await d.getByRole('button',{name:'选择本机目录'}).click();await d.getByText(root,{exact:true}).waitFor();await d.getByLabel('我确认打开所选知识库；获批改动将写回该目录').check();await d.getByRole('button',{name:'准备待审差异'}).click();d=page.getByRole('dialog',{name:'审阅草稿'});await d.getByRole('button',{name:'批准这批改动'}).waitFor();await page.waitForFunction(()=>[...document.querySelectorAll('button')].some(b=>b.textContent.trim()==='批准这批改动'&&!b.disabled));await d.getByRole('button',{name:'批准这批改动'}).click();await d.waitFor({state:'hidden'});await page.getByRole('status').filter({hasText:'本次审阅'}).waitFor()
 stage='joint';await manage('跨库检索');d=page.getByRole('dialog',{name:'跨库检索'})
 await d.getByRole('button',{name:'选择已授权的本机共享 KC 目录'}).click();await d.getByText(shared,{exact:true}).waitFor();assert.equal(await d.getByRole('button',{name:'启用本次本机联合检索'}).isEnabled(),false)
 await d.getByLabel(/我明确授权本任务读取选定共享/).check();await d.getByRole('button',{name:'启用本次本机联合检索'}).click();await d.getByLabel('跨库查询').fill('SYNTHETIC-BOTH calibration')
 const result=page.waitForResponse(r=>new URL(r.url()).pathname.endsWith('/kc/federation')&&r.request().postDataJSON()?.operation==='query');await d.getByRole('button',{name:'运行跨库查询'}).click()
 const q=await (await result).json();assert(q.results.some(x=>x.ref.origin==='local'&&x.ref.sha256===localSha));assert(q.results.some(x=>x.ref.origin==='shared'&&x.ref.sha256===sharedSha));assert.equal(q.remoteTierEnabled,false);assert.doesNotMatch(JSON.stringify(q),/SYNTH_HIDDEN/)
 const sharedRow=d.locator('article').filter({hasText:'共享模式'}).filter({has:page.getByText(path,{exact:true})});await sharedRow.getByRole('button',{name:'核对该笔记确切版本'}).click()
 const evidence=d.getByRole('region',{name:'联合检索精确来源'});await evidence.getByText(sharedSha,{exact:true}).waitFor();assert.match(await evidence.innerText(),/shared fixture/);await page.screenshot({path:join(out,'native-kc-federation-search-source.png')})
 const graph=page.waitForResponse(r=>new URL(r.url()).pathname.endsWith('/kc/federation')&&r.request().postDataJSON()?.operation==='graph');await d.getByRole('button',{name:'查看跨库关系图'}).click();const g=await (await graph).json()
 assert.equal(g.data.hasRemoteTier,false);assert.match(g.html,/connect-src 'none'/);assert(g.data.nodes.some(n=>n.ref.origin==='local'&&n.ref.sha256===localSha));assert(g.data.nodes.some(n=>n.ref.origin==='shared'&&n.ref.sha256===sharedSha));assert.doesNotMatch(JSON.stringify(g),/SYNTH_HIDDEN/)
 await d.locator('iframe[title="KC 离线关系图与 Wiki 阅读器"]').waitFor();await page.screenshot({path:join(out,'native-kc-federation-original-graph.png')});checks.push('actual original stock personal/shared joint query, exact distinct same-name note SHA/source and real stock local graph; no unrelated/raw bytes')
 stage='agent';await d.getByRole('button',{name:/保留本任务联合读取并返回/}).click();await d.waitFor({state:'hidden'})
 await page.getByText('New Session',{exact:true}).last().click();const input=page.getByRole('textbox',{name:/Message or run a task|Describe what you want to build/});await input.waitFor();await input.click();await page.keyboard.insertText('QA_ONLY_KC_FEDERATED 请使用已授权的本机原版联合检索，核对共享模式原文。');await input.press('Enter');await page.getByText('QA actual native federated query and shared note read complete.',{exact:false}).waitFor({timeout:45000})
 const proof=JSON.parse(await readFile(join(job,'deterministic-pi-model-receipt.json'),'utf8'));assert(proof.actualNativeTools.includes('pair_kb_lite_federated_query'));assert(proof.actualNativeTools.includes('pair_kb_lite_federated_read'));checks.push('actual current Pi uses scoped original joint query/read tools after explicit keep-for-task consent')
 stage='revoke';await page.getByText('Knowledge Lite',{exact:true}).click();await manage('跨库检索');d=page.getByRole('dialog',{name:'跨库检索'});await d.getByLabel('跨库查询').waitFor();await d.getByRole('button',{name:'关闭并撤销共享读取'}).click();await d.waitFor({state:'hidden'})
 await manage('跨库检索');d=page.getByRole('dialog',{name:'跨库检索'});await d.getByRole('button',{name:'选择已授权的本机共享 KC 目录'}).waitFor();assert.equal(await d.getByLabel('跨库查询').count(),0)
 assert.equal(sha(await readFile(join(root,path))),localSha);assert.equal(sha(await readFile(join(shared,path))),sharedSha);assert.equal(sha(await readFile(join(shared,'raw/secret.md'))),rawSha);checks.push('real native explicit revoke removes shared grant and UI, source roots read-only')
 await d.getByRole('button',{name:'关闭并撤销共享读取'}).click();assert.deepEqual(errors,[]);assert.deepEqual(external,[])
 const receipt={checks,localSha,sharedSha,rawSha,actualNativeTools:proof.actualNativeTools,responses,errors,external};await writeFile(join(out,'native-kc-federation-receipt.json'),JSON.stringify(receipt,null,2));console.log(JSON.stringify(receipt))
}catch(e){if(page)await page.screenshot({path:join(out,'native-kc-federation-incomplete-'+stage+'.png')}).catch(()=>{});console.error(stage,e);throw e}finally{await browser.close()}
