async function openKBManagement(page){const menu=page.locator('details.fm-manage');if(!(await menu.evaluate(el=>el.open)))await menu.locator('summary').click()}
// Real-host journey. No mocked routes, native slots, model output or timers.
// This test is intentionally skipped without a disposable, explicitly named local QA host.
import test from 'node:test'
import assert from 'node:assert/strict'
import {createHash,randomUUID} from 'node:crypto'
import {createRequire} from 'node:module'
import {readFile,writeFile,mkdir} from 'node:fs/promises'
import {join} from 'node:path'
function twoPagePdf(){const chunks=['%PDF-1.4\n'],offset=[0];const objs=['<< /Type /Catalog /Pages 2 0 R >>','<< /Type /Pages /Kids [3 0 R 4 0 R] /Count 2 >>','<< /Type /Page /Parent 2 0 R /MediaBox [0 0 280 180] /Resources << /Font << /F1 5 0 R >> >> /Contents 6 0 R >>','<< /Type /Page /Parent 2 0 R /MediaBox [0 0 280 180] /Resources << /Font << /F1 5 0 R >> >> /Contents 7 0 R >>','<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica >>',...['First fixture page.','Isolated second-page evidence.'].map(t=>{const stream='BT /F1 12 Tf 30 90 Td ('+t+') Tj ET\n';return '<< /Length '+Buffer.byteLength(stream)+' >>\nstream\n'+stream+'endstream'})];let n=Buffer.byteLength(chunks[0]);objs.forEach((obj,i)=>{offset.push(n);const chunk=(i+1)+' 0 obj\n'+obj+'\nendobj\n';chunks.push(chunk);n+=Buffer.byteLength(chunk)});chunks.push('xref\n0 '+(objs.length+1)+'\n0000000000 65535 f \n',...offset.slice(1).map(pos=>String(pos).padStart(10,'0')+' 00000 n \n'),'trailer\n<< /Size '+(objs.length+1)+' /Root 1 0 R >>\nstartxref\n'+n+'\n%%EOF\n');return Buffer.from(chunks.join(''))}
const require=createRequire(import.meta.url)
const allow=process.env.PAIR_KB_LITE_QA_DISPOSABLE==='YES'
const originText=process.env.PAIR_KB_LITE_QA_ORIGIN
const project=process.env.PAIR_KB_LITE_QA_PROJECT, task=process.env.PAIR_KB_LITE_QA_TASK
const skip=!(allow&&originText&&project&&task)&&'requires an approved disposable RC4 PAIR host, synthetic project/task and native Agent'
test('REAL PAIR RC4 + native agent: user management entry → reviewed Wiki → original version → normal close', {skip,timeout:240000},async t=>{
 const origin=new URL(originText);assert.deepEqual([origin.protocol,origin.hostname,origin.search,origin.hash,origin.username,origin.password,origin.pathname],['http:','127.0.0.1','','','','','/'])
 assert.ok(origin.port&&Number(origin.port)>1024)
 assert.match(project,/^(qa|test|synthetic)[-_a-zA-Z0-9.:]*$/i);assert.match(task,/^(qa|test|synthetic)[-_a-zA-Z0-9.:]*$/i)
 const cfg={headless:true};if(process.env.PAIR_TEST_CHROMIUM)cfg.executablePath=process.env.PAIR_TEST_CHROMIUM
 const browser=await require('playwright').chromium.launch(cfg);t.after(()=>browser.close())
 // Fresh browser, never the user's browser profile. No raw tokens/URL access keys, no auth overrides.
 const ctx=await browser.newContext();const page=await ctx.newPage();page.setDefaultTimeout(12000)
 const trace={kind:'actual isolated host/visible UI',version:browser.version(),steps:[],calls:[],externalBrowserRequests:[],scriptErrors:[]}
 page.on('request',r=>{let u;try{u=new URL(r.url())}catch{return}
  if(['http:','https:'].includes(u.protocol)&&u.origin!==origin.origin)trace.externalBrowserRequests.push(u.hostname)
  if(u.origin===origin.origin&&u.pathname.startsWith('/api/pair-kc/v1/'))trace.calls.push({method:r.method(),route:u.pathname.slice('/api/pair-kc/v1/'.length)})
 });page.on('pageerror',e=>trace.scriptErrors.push(e.name))
 const out=process.env.PAIR_TEST_SCREENSHOTS
 if(out)await mkdir(out,{recursive:true})
 t.after(async()=>{if(out)await writeFile(join(out,'real-host.json'),JSON.stringify(trace,null,2))})
 const mark=async(name)=>{trace.steps.push(name);if(out)await page.screenshot({path:join(out,'native-'+String(trace.steps.length).padStart(2,'0')+'-'+name+'.png')})}
 const loader=await page.goto(origin.origin,{waitUntil:'domcontentloaded'});assert.ok(loader&&loader.ok())
 const state=()=>page.evaluate(async()=>{const r=await fetch('/api/pair-kc/v1/state',{credentials:'same-origin',headers:{'x-pair-kc':'1'},redirect:'error',cache:'no-store'});if(!r.ok)throw Error('QA state not authorized: '+r.status);return r.json()})
 const initial=await state();assert.equal(initial.scope?.projectId,project);assert.equal(initial.scope?.taskId,task)
 assert.ok(initial.capabilities?.canCreate===true||initial.capabilities?.create===true);assert.equal(initial.catalog.length,0,'Use a fresh dedicated test project with an empty catalog; no user data.')
 const left=page.getByRole('button',{name:'知识库 Lite',exact:true}).or(page.getByRole('link',{name:'知识库 Lite',exact:true})).or(page.getByRole('tab',{name:'知识库 Lite',exact:true}))
 await left.first().click();await page.getByRole('heading',{name:'知识库 Lite'}).waitFor();await mark('native-library')
 const marker='QA-'+randomUUID().slice(0,8),title='KB Lite '+marker
 const file=marker+'.md',bytes=Buffer.from('# 合成验收资料 '+marker+'\n\n在校准演示中，验收代码为 '+marker+'。这不是产品数据。\n'),digest=createHash('sha256').update(bytes).digest('hex')
 await openKBManagement(page);await page.getByRole('button',{name:'新建库',exact:true}).click();await page.getByLabel('知识库名称').fill(title)
 await page.getByLabel('Wiki 模板').selectOption('product-v1');await page.getByRole('button',{name:'创建',exact:true}).click()
 await page.getByRole('button',{name:'导入文档',exact:true}).first().waitFor();const launched=await state();assert.equal(launched.scope?.taskId,task);assert.equal(launched.vault?.template?.templateId||launched.vault?.templateId,'product-v1')
 const chooser=page.waitForEvent('filechooser');await page.getByRole('button',{name:'导入文档',exact:true}).first().click();await (await chooser).setFiles({name:file,mimeType:'text/markdown',buffer:bytes})
 await page.getByRole('button',{name:'导入这 1 份原件'}).click();await page.getByRole('button',{name:file,exact:true}).waitFor();await mark('import')
 await page.getByRole('button',{name:file,exact:true}).click()
 const version=(await state()).vault.documents.find(d=>d.title===file);const v=version.versions.find(x=>x.versionId===version.activeVersionId)
 assert.equal(v.sha256,digest);assert.ok(v.anchors.some(a=>a.locatorType==='md-lines'&&a.locatorQuality==='exact'),'exact immutable Markdown evidence anchor')
 await page.getByRole('button',{name:'关闭',exact:true}).click()
 // A real 2-page PDF must return an exact immutable page locator. No assertion about a third-party PDF viewer drawing it.
 const pdf=twoPagePdf(),pdfName=marker+'.pdf',pd=createHash('sha256').update(pdf).digest('hex');const pc=page.waitForEvent('filechooser');await page.getByRole('button',{name:'导入文档',exact:true}).first().click();await (await pc).setFiles({name:pdfName,mimeType:'application/pdf',buffer:pdf});await page.getByRole('button',{name:'导入这 1 份原件'}).click();await page.getByRole('button',{name:pdfName,exact:true}).click()
 const pdfDoc=(await state()).vault.documents.find(x=>x.title===pdfName), pv=pdfDoc.versions.find(x=>x.versionId===pdfDoc.activeVersionId);assert.equal(pv.sha256,pd)
 const pa=pv.anchors.find(a=>a.locatorType==='pdf-page'&&a.locatorQuality==='exact'&&a.locator?.page===2);assert.ok(pa,'newly imported original must expose real page 2 anchor');await page.getByRole('dialog',{name:pdfName}).getByRole('button',{name:pa.display||pa.locator.display||'第 2 页',exact:true}).click()
 const pdialog=page.getByRole('dialog',{name:'查阅原文'});await pdialog.getByRole('button',{name:'打开此版本原件'}).click();assert.match(await pdialog.getByRole('link',{name:'用本机查看器打开 PDF'}).getAttribute('href'),/#page=2$/);const savePdf=page.waitForEvent('download');await pdialog.getByRole('link',{name:'保存此版本 PDF'}).click();assert.equal(createHash('sha256').update(await readFile(await(await savePdf).path())).digest('hex'),pd)
 await mark('pdf-page-locator-and-immutable-bytes');await pdialog.getByRole('button',{name:'关闭',exact:true}).click()
 await page.getByRole('checkbox',{name:'选择 '+file}).check();await page.getByRole('button',{name:'编译所选 1 份'}).click()
 const compile=page.getByRole('button',{name:'生成待审草稿'});assert.equal(await compile.isEnabled(),true,'actual scoped native Agent must be available')
 await compile.click();await page.getByRole('button',{name:'查看草稿'}).first().click();await page.getByRole('dialog',{name:'审阅草稿'}).waitFor()
 const submit=page.getByRole('button',{name:'批准这批改动'});const deadline=Date.now()+120000
 for(;;){if(await submit.isEnabled())break;if(Date.now()>=deadline)throw Error('No real Agent-produced reviewable candidate within 120s; not a pass')
  await new Promise(r=>setTimeout(r,2500));const refresh=page.getByRole('button',{name:'刷新差异'});if(await refresh.isEnabled())await refresh.click()
 }
 const review=page.getByRole('dialog',{name:'审阅草稿'});assert.ok((await review.innerText()).includes(marker),'reviewed changes must actually contain the synthetic assertion')
 const refclick=review.getByRole('button',{name:/来源 [0-9]+/}).first();await refclick.click();const proof=page.getByRole('dialog',{name:'查阅原文'});await proof.waitFor()
 assert.ok((await proof.innerText()).includes(file));assert.ok((await proof.innerText()).includes(v.versionId))
 await proof.getByRole('button',{name:'打开此版本原件'}).click()
 const save=proof.getByRole('link',{name:'保存此版本原件'});const down=page.waitForEvent('download');await save.click()
 assert.equal(createHash('sha256').update(await readFile(await (await down).path())).digest('hex'),digest)
 await proof.getByRole('button',{name:'关闭',exact:true}).click();await mark('review-original');await submit.click()
 await page.getByRole('status').filter({hasText:'本次审阅的改动已发布。'}).waitFor()
 await page.getByRole('tab',{name:'Wiki',exact:true}).click();await page.locator('.kb-tree .kb-note').first().waitFor()
 await page.getByRole('tab',{name:'关系图',exact:true}).click();await page.getByTitle('KC 离线关系图与 Wiki 阅读器').waitFor();await mark('wiki-graph')
 await openKBManagement(page);await page.getByRole('button',{name:'关闭此库',exact:true}).click();await page.getByText('已关闭。原始资料没有被删除。').waitFor();assert.equal((await state()).selectedVaultId,null)
 assert.equal(trace.externalBrowserRequests.length,0);assert.equal(trace.scriptErrors.length,0);await mark('revoke')
})
