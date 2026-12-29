// Resume only a known previously human-published synthetic all-phase QA vault.
// No document import, draft creation, approval, or original mutation is replayed.
import {readFile,writeFile,realpath} from 'node:fs/promises'
import {join,dirname,basename,isAbsolute} from 'node:path'
import {fileURLToPath,pathToFileURL} from 'node:url'
import {createHash} from 'node:crypto'
import assert from 'node:assert/strict'
if(process.env.PAIR_NATIVE_QA_DISPOSABLE!=='YES'||process.env.PAIR_NATIVE_QA_DOCUMENT_KC_RESUME!=='YES')throw Error('DISPOSABLE_SYNTHETIC_RESUME_REQUIRED')
const lab=fileURLToPath(new URL('../../kb-lite/.lab/',import.meta.url)),job=await realpath(process.argv[2]??'')
assert(dirname(job)===await realpath(lab)&&basename(job).startsWith('native-full-shell-'))
const info=JSON.parse(await readFile(join(job,'qa-origin.private.json'),'utf8'));assert(info.job===job&&new URL(info.origin).hostname==='127.0.0.1')
const out=join(job,'browser-proof'),prior=JSON.parse(await readFile(join(out,'native-shared-document-skills-all-receipt.json'),'utf8'))
assert(prior.phase==='all'&&prior.completed!==true&&prior.defaultPdfReceipt&&prior.nativeScriptReceipts?.length===4&&prior.genericReleased?.disposed===true)
const sha=x=>createHash('sha256').update(x).digest('hex')
const src=join(job,'workspaces/default-workspace/synthetic-documents/source.pdf'),hash=sha(await readFile(src));assert.equal(hash,prior.inputDigests['source.pdf'])
const model=JSON.parse(await readFile(join(job,'deterministic-pi-model-receipt.json'),'utf8'))
const kc=model.nativeSourceReceipts.find(x=>x.kind==='actual-kc-shared-and-stock-extract');assert(kc&&kc.sourceSha256===hash&&kc.committed===false&&kc.published===false)
const pw=process.env.PAIR_TEST_PLAYWRIGHT_ENTRY,chrome=process.env.PAIR_TEST_CHROMIUM;assert(isAbsolute(pw)&&isAbsolute(chrome))
const {chromium}=await import(pathToFileURL(pw).href),browser=await chromium.launch({headless:true,executablePath:chrome,args:['--disable-background-networking','--disable-sync','--no-first-run']})
let page;const errors=[],external=[],responses=[]
try{
 page=await browser.newPage({viewport:{width:1440,height:900}});page.setDefaultTimeout(25000);page.on('pageerror',e=>errors.push(e.message))
 page.on('response',r=>{const u=new URL(r.url());if(u.pathname.startsWith('/api/pair-kc/v1/'))responses.push([u.pathname,r.status()])})
 await page.route('**/*',r=>{const u=new URL(r.request().url());if(u.origin===info.origin||['blob:','data:'].includes(u.protocol))return r.continue();external.push(u.hostname);return r.abort()})
 const button=n=>page.getByRole('button',{name:n,exact:true}),facts=()=>page.evaluate(async()=>await(await fetch('/api/pair-kc/v1/state')).json()),session=page.getByText('QA_ONLY_SHARED_DOCUMENT_EXTRACT',{exact:true}).first()
 await page.goto(info.url);await session.waitFor();await session.click()
 await page.getByText('Knowledge Lite',{exact:true}).click()
 await button('在当前会话启用知识库').or(page.getByLabel('当前知识库')).first().waitFor()
 if(await button('在当前会话启用知识库').isVisible())await button('在当前会话启用知识库').click()
 const selector=page.getByLabel('当前知识库');await selector.waitFor();const value=await selector.inputValue();if(!value)await selector.selectOption({label:'共享文档解析合成验收'})
 await page.getByRole('tab',{name:'Wiki'}).click();await button('Native shared document QA').click()
 const before=await facts(),doc=before.vault.documents.find(d=>d.docId===kc.docId);assert.equal(before.vault.documents.length,1);assert.equal(doc.title,'QA-KC-Shared-Document.pdf');assert.equal(doc.activeVersionId,kc.versionId);assert.equal(doc.versions.find(v=>v.versionId===kc.versionId).sha256,hash)
 await page.getByRole('button',{name:/来源 1/}).first().click();const dialog=page.getByRole('dialog',{name:'查阅原文'});await dialog.getByText('PDF page 2',{exact:true}).waitFor()
 await dialog.getByText('Exact page two clearance 1.20 mm',{exact:true}).waitFor()
 const open=dialog.getByRole('button',{name:'打开此版本原件',exact:true});if(await open.count())await open.click()
 const save=dialog.getByRole('link',{name:/^保存此版本 (PDF|原件)$/});await save.waitFor()
 const download=page.waitForEvent('download');await save.click();assert.equal(sha(await readFile(await(await download).path())),hash)
 await page.screenshot({path:join(out,'native-kc-shared-document-source.png')});await dialog.getByRole('button',{name:'关闭'}).click()
 await session.click();const composer=page.getByRole('textbox',{name:/Message or run a task|Describe what you want to build/})
 await composer.click();await page.keyboard.insertText('QA_ONLY_SHARED_KC_QUERY');await composer.press('Enter')
 await page.getByText('QA actual original KC query returned the approved shared-document Wiki.',{exact:true}).last().waitFor({timeout:90000})
 const query=JSON.parse(await readFile(join(job,'deterministic-pi-model-receipt.json'),'utf8')).nativeSourceReceipts.find(x=>x.kind==='actual-shared-kc-original-query')
 assert.equal(query?.stockOriginalTool,true);assert.equal(query.path,'wiki/concepts/native-shared-document-qa.md')
 await page.screenshot({path:join(out,'native-kc-stock-original-query.png')});assert.deepEqual(errors,[]);assert.deepEqual(external,[])
 const proof={scope:'same already human-published synthetic vault; actual original PDF download and native stock KC query; no re-import/approval replay',kcReceipt:kc,publishedSnapshot:before.vault.snapshotId,originalDownloadSha256:hash,originalKcQueryReceipt:query,responses,errors,external,completed:true}
 await writeFile(join(out,'native-shared-document-kc-resume-receipt.json'),JSON.stringify(proof,null,2));console.log(JSON.stringify(proof))
}catch(e){if(page)await page.screenshot({path:join(out,'native-kc-resume-incomplete.png')}).catch(()=>{});throw e}finally{await browser.close()}
