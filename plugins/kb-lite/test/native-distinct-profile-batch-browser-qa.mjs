// Actual PAIR Web shell + 258 distinct synthetic documents and 17 transparent
// native manager batches; lost-response recovery uses two more separate originals. No storage injection, simulated grant, third-
// party service, cloud model or other profile access.
import assert from 'node:assert/strict'
import {createHash} from 'node:crypto'
import {readFile,writeFile,realpath,mkdir} from 'node:fs/promises'
import {join,dirname,isAbsolute,basename} from 'node:path'
import {fileURLToPath,pathToFileURL} from 'node:url'
if(process.env.PAIR_NATIVE_QA_DISPOSABLE!=='YES')throw Error('DISPOSABLE_NATIVE_QA_REQUIRED')
const lab=await realpath(fileURLToPath(new URL('../.lab/',import.meta.url))),job=await realpath(process.argv[2]||'')
if(dirname(job)!==lab||!basename(job).startsWith('native-full-shell-'))throw Error('DISPOSABLE_NATIVE_QA_JOB_REQUIRED')
const info=JSON.parse(await readFile(join(job,'qa-origin.private.json'),'utf8'));assert.equal(info.job,job);assert.equal(new URL(info.url).origin,info.origin);assert.equal(new URL(info.origin).hostname,'127.0.0.1')
const pw=process.env.PAIR_TEST_PLAYWRIGHT_ENTRY,chrome=process.env.PAIR_TEST_CHROMIUM;assert(isAbsolute(pw)&&isAbsolute(chrome))
const {chromium}=await import(pathToFileURL(pw).href),browser=await chromium.launch({headless:true,executablePath:chrome,args:['--disable-sync','--disable-background-networking','--no-first-run']})
const out=join(job,'browser-proof');await mkdir(out,{recursive:true,mode:0o700})
const page=await browser.newPage({viewport:{width:1520,height:950},locale:'en-US',serviceWorkers:'block'});page.setDefaultTimeout(22000)
const title='Large distinct synthetic '+Date.now(),filename=i=>'Spec-'+('000'+i).slice(-3)+'.md',content=i=>'# Specification '+i+'\n\nSynthetic local proof for original '+i+'.\n'
const sha=i=>createHash('sha256').update(content(i)).digest('hex'),N=258,docs=Array.from({length:N},(_,i)=>({name:filename(i+1),mimeType:'text/markdown',buffer:Buffer.from(content(i+1))})),tail=filename(N),rightHash=sha(N)
const log=[],calls=[],net=new Set(),errors=[],responseJobs=[],imports=new Map(),blocks=[]
const path=r=>new URL(r.url()).pathname,btn=(name,inNode=page)=>inNode.getByRole('button',{name,exact:true}),mark=x=>{log.push(x);console.log('PASS',x)}
const main=page.locator('[data-conversation-variant="main"][data-conversation-session]').first(),book=page.locator('button.pairKbChatSeat')
let stage='start'
try{
 await page.route('**/*',r=>{const u=new URL(r.request().url());if(u.origin===info.origin||['blob:','data:','about:'].includes(u.protocol))return r.continue();net.add(u.hostname);return r.abort()})
 page.on('pageerror',e=>errors.push(e.message.slice(0,500)));page.on('console',e=>{if(e.type()==='error'&&/slot entry crashed|TypeError:|React error/.test(e.text()))errors.push(e.text().split('\n')[0].slice(0,500))})
 page.on('request',r=>calls.push({path:path(r),session:r.headers()['x-pair-kc-session']??null}))
 page.on('response',r=>{if(path(r).endsWith('/documents/import-batch'))responseJobs.push((async()=>{
  const x=await r.json(),body=r.request().postDataBuffer();assert.equal(r.status(),200);assert.equal(x.committed,true);assert(body)
  const header=JSON.parse(body.subarray(4,4+body.readUInt32BE(0)).toString('utf8'));assert.equal(x.batchId,header.batchId);assert.equal(x.rows.length,header.files.length)
  blocks.push(x.rows.length);for(const row of x.rows){assert.equal(row.status,'imported');const f=header.files[row.index];assert(f);imports.set(f.fileName,row)}
 })().then(()=>null,e=>e))})
 await page.goto(info.url);await main.waitFor();const A=await main.getAttribute('data-conversation-session')
 await page.locator('button.pairKbLiteFooter').click();await page.getByRole('button',{name:/^(创建第一个知识库|新建知识库)$/}).first().click()
 await page.getByLabel('知识库名称').fill(title);await btn('创建',page.getByRole('dialog',{name:'新建知识库'})).click()
 stage='import 258 distinct actual originals in UI'
 const f=page.waitForEvent('filechooser');await btn('导入文档').first().click();await(await f).setFiles(docs)
 await btn('导入这 258 份原件').click()
 await page.getByRole('progressbar',{name:'已核对原件数'}).waitFor()
 await page.getByText(/本次已确认 258 份原件/).first().waitFor({timeout:600000})
 for(const err of await Promise.all(responseJobs))if(err)throw err
 assert.equal(imports.size,N);assert.deepEqual(blocks,[...Array(16).fill(16),2])
 assert.equal(new Set([...imports.values()].map(x=>x.docId)).size,N)
 for(let i=1;i<=N;i++)assert.equal(imports.get(filename(i))?.sha256,sha(i))
 assert.equal(calls.filter(r=>r.path.endsWith('/documents/import')).length,0)
 const receipt=page.getByRole('region',{name:'原件登记结果'});await receipt.waitFor();assert.match(await receipt.innerText(),/新登记 258 份/);assert(!/跳过 [1-9]/.test(await receipt.innerText()))
 mark('258 distinct immutable originals through real file chooser, 17 scoped native batches, all 258 individual hashes verified')
 const reg=imports.get(tail)
 stage='manager original beyond second page'
 const inv=page.getByRole('region',{name:'文档清单分页'});await inv.waitFor()
 await inv.getByRole('searchbox',{name:'在全库查找文档或版本'}).fill(tail)
 const mp=page.waitForResponse(r=>path(r).endsWith('/context/managerDocuments')&&r.request().postDataJSON().query===tail)
 await btn('查找文档',inv).click();const meta=await(await mp).json(),d=meta.documents.find(d=>d.docId===reg.docId),v=d?.versions.find(v=>v.versionId===reg.versionId)
 assert.equal(meta.documentCount,N);assert.equal(v?.sha256,rightHash);assert(v.anchors?.length)
 const ref={docId:reg.docId,versionId:reg.versionId,anchorId:(v.anchors.find(x=>x.locatorType==='md-lines')??v.anchors[0]).anchorId}
 await btn(tail,page.getByRole('table',{name:'文档与版本'})).click()
 const detail=page.getByRole('dialog',{name:tail,exact:true});assert((await detail.innerText()).includes(rightHash.slice(0,16)));await btn('关闭',detail).first().click()
 mark('manager metadata catalog shows the full document count and searchable 258th original with exact SHA')
 stage='ordinary authorized search, paging and exact version'
 await page.locator('[data-row-key="session:'+A+'"]').click();await book.click()
 const picker=page.getByRole('dialog',{name:'本次对话使用的知识库'});await picker.waitFor()
 const apply=btn('应用到本次对话',picker),editor=main.locator('[contenteditable=true]').first();assert(await picker.getByRole('searchbox',{name:'搜索知识库'}).evaluate(e=>document.activeElement===e));assert(!await apply.isEnabled());assert.equal(await picker.getByRole('radio',{checked:true}).count(),0)
 await picker.getByRole('radio',{name:title,exact:true}).check();await page.screenshot({path:join(out,'picker-whole-library.png')})
 await picker.getByRole('tab',{name:'选择知识库',exact:true}).focus();await page.keyboard.press('ArrowRight');assert.equal(await picker.getByRole('tab',{name:'选择文档',exact:true}).getAttribute('aria-selected'),'true');const more=btn('加载更多版本',picker);await more.waitFor()
 assert.equal(await picker.getByRole('checkbox').count(),256);assert.equal(await picker.getByRole('checkbox',{name:new RegExp(tail)}).count(),0)
 const invBox=await picker.getByRole('tabpanel').boundingBox();await more.focus();await page.keyboard.press('Enter')
 const option=picker.getByRole('checkbox',{name:new RegExp(tail)});await option.waitFor();await page.waitForFunction(()=>document.activeElement?.getAttribute('type')==='checkbox'&&/Spec-25[78]/.test(document.activeElement.getAttribute('aria-label')||''));await option.check();const nextBox=await picker.getByRole('tabpanel').boundingBox();assert.equal(nextBox.height,invBox.height);assert.equal(nextBox.y,invBox.y)
 const sb=picker.getByRole('searchbox',{name:'搜索文档或版本'}),search=page.waitForResponse(r=>path(r).endsWith('/context/libraryChoices')&&r.request().postDataJSON()?.query===tail);await sb.fill(tail);await search
 await page.waitForFunction(()=>document.querySelectorAll('dialog.kb-picker-dialog input[type=checkbox]').length===1)
 assert(await option.isChecked());await page.screenshot({path:join(out,'picker-258th-exact-doc.png')})
 const beforeCancel=calls.filter(x=>x.path.endsWith('/authority/task/select')).length;await page.keyboard.press('Escape');await picker.waitFor({state:'hidden'});assert.equal(calls.filter(x=>x.path.endsWith('/authority/task/select')).length,beforeCancel)
 assert(await book.evaluate(e=>document.activeElement===e));mark('native picker opens unselected, keyboard mode, fixed-size paging, live search, Escape cancels and returns focus')
 await book.click();await picker.getByRole('radio',{name:title,exact:true}).check();await picker.getByRole('tab',{name:'选择文档'}).click()
 await picker.getByRole('searchbox',{name:'搜索文档或版本'}).fill(tail);await option.check();assert.equal(calls.filter(x=>x.path.endsWith('/authority/task/select')||x.path.endsWith('/evidence/open')).length,0)
 const applied=page.waitForResponse(r=>path(r).endsWith('/authority/task/select'));await btn('应用到本次对话',picker).click();const r=await applied,a=await r.json()
 assert.equal(r.status(),200);assert.equal(a.boundSessionId,A);assert.equal(a.selectionMode,'documents');assert.deepEqual(a.effectiveDocVersions,[{docId:reg.docId,versionId:reg.versionId}])
 await picker.waitFor({state:'hidden'});await book.filter({hasText:title}).waitFor();mark('last exact version reachable by genuine search + second page; confirming creates one-document scope only')
 await page.screenshot({path:join(out,'picker-confirmed-chip.png')});const confirmed=calls.filter(x=>x.path.endsWith('/authority/task/select')).length
 await book.click();await picker.getByRole('tab',{name:'选择知识库'}).click();assert.equal(await picker.getByRole('radio',{checked:true}).count(),0);assert(!await apply.isEnabled())
 await picker.getByRole('tab',{name:'选择文档'}).click();await picker.getByRole('searchbox',{name:'搜索文档或版本'}).fill(tail);await option.waitFor();assert(await option.isChecked())
 await option.uncheck();await btn('取消',picker).click();await picker.waitFor({state:'hidden'});assert.equal(calls.filter(x=>x.path.endsWith('/authority/task/select')).length,confirmed);assert(await book.filter({hasText:title}).isVisible())
 mark('previous exact scoped version reloads; switching to whole library has no implicit selection; cancelling edited choices leaves original authority intact')
 stage='actual scoped @ selection and original read'
 const ed=main.locator('[contenteditable=true]').first();await ed.click();await ed.pressSequentially('@');await page.keyboard.insertText('Spec-258')
 const mention=page.getByRole('listbox').getByRole('option',{name:/Spec-258/}).first(),selected=page.waitForResponse(r=>path(r).endsWith('/context/select')&&r.ok())
 await mention.click();const sel=await(await selected).json();assert.equal(sel.docId,reg.docId);assert.equal(sel.versionId,reg.versionId)
 // Read-only functional check using ONLY the actual native scope/immutable
 // anchor displayed above. Explicitly verify the response bytes, not merely
 // a token/database_row; no creation, broad grant, or alternate identity.
 const read=await page.evaluate(async({A,a,ref})=>{const params={...ref,expectedVaultId:a.selectedVaultId,ifScope:{sessionId:a.scope.sessionId,projectId:a.scope.projectId,taskId:a.scope.taskId,grantGeneration:a.scope.grantGeneration,selectionEpoch:a.scope.selectionEpoch}}
  const opts={method:'POST',headers:{'content-type':'application/json','x-pair-kc':'1','x-pair-kc-session':A},body:JSON.stringify(params)}
  const res=await fetch('/api/pair-kc/v1/evidence/resolve',opts);const loc=await res.json();if(!res.ok)return {ok:false,status:res.status,error:loc.error}
  const file=await fetch('/api/pair-kc/v1/evidence/open',opts);if(!file.ok)return {ok:false,status:file.status};const hash=await crypto.subtle.digest('SHA-256',await file.arrayBuffer());return {ok:true,sha:[...new Uint8Array(hash)].map(i=>i.toString(16).padStart(2,'0')).join(''),anchor:loc.anchorId}
 },{A,a,ref})
 assert.equal(read.ok,true,JSON.stringify(read));assert.equal(read.sha,rightHash);assert.equal(read.anchor,ref.anchorId)
 assert.deepEqual(errors,[]);assert.deepEqual([...net],[]);assert.equal(calls.filter(x=>x.path.endsWith('/session/prompt')).length,0);mark('native @ resolves the authorized 258th document; actual task-scoped original download SHA matches, no model calls or browser errors')
 const removeButton=page.getByRole('button',{name:'移除本次知识库引用',exact:true});await removeButton.click();const removeDialog=page.getByRole('dialog',{name:'移除本次知识库引用'});await btn('移除本次引用',removeDialog).waitFor()
 await btn('取消',removeDialog).click();await removeDialog.waitFor({state:'hidden'});assert(await book.filter({hasText:title}).isVisible());assert.equal(calls.filter(x=>x.path.endsWith('/authority/task/select')).length,confirmed)
 await removeButton.click();const revoke=page.waitForResponse(r=>path(r).endsWith('/authority/task/select'));await btn('移除本次引用',removeDialog).click();const revoked=await revoke;assert.equal(revoked.status(),200);assert.equal((await revoked.json()).scope,null);await page.getByRole('button',{name:'选择知识库',exact:true}).waitFor()
 mark('native reference chip remove explicitly confirms scoped revocation; cancellation cannot revoke')
 // Functional recovery test: deliberately lose only the *response* after the real
 // server has durably acknowledged a new chunk. This tests UI recovery, not an
 // actual network problem on an employee device.
 stage='human read-only reconciliation after interrupted response'
 await page.locator('button.pairKbLiteFooter').click();const card=page.locator('button.fm-library-card').filter({hasText:title});if(await card.isVisible())await card.click()
 await page.getByRole('tab',{name:'文档',exact:true}).click();let dropped=false
 const before=calls.filter(c=>c.path.endsWith('/documents/import-batch')).length
 await page.route('**/api/pair-kc/v1/documents/import-batch',async route=>{if(dropped)return route.continue();const r=await route.fetch();assert.equal(r.status(),200);const x=await r.json();assert.equal(x.committed,true);dropped=true;await route.abort('connectionfailed')})
 const choose=page.waitForEvent('filechooser');await btn('导入文档').first().click();await(await choose).setFiles([...([259,260].map(i=>({name:filename(i),mimeType:'text/markdown',buffer:Buffer.from(content(i))}))),{name:'empty.md',mimeType:'text/markdown',buffer:Buffer.alloc(0)},{name:'unsupported.zzz',mimeType:'application/octet-stream',buffer:Buffer.from('unsupported')}])
 await btn('导入这 4 份原件').click();const confirm=btn('核对这批导入结果');await confirm.waitFor();assert(dropped);assert.equal(calls.filter(x=>x.path.endsWith('/documents/import-batch/status')).length,0)
 const recovered=page.waitForResponse(r=>path(r).endsWith('/documents/import-batch/status')&&r.ok());await confirm.click();const status=await(await recovered).json()
 assert.equal(status.found,true);assert.equal(status.receipt.rows.filter(row=>row.status==='imported').length,2);await page.getByText(/本次已确认 2 份原件/).first().waitFor()
 assert.equal(calls.filter(c=>c.path.endsWith('/documents/import-batch')).length,before+1)
 const declined=status.receipt.rows.filter(x=>x.status==='rejected');assert.deepEqual(declined.map(x=>x.code).sort(),['FILE_NOT_SUPPORTED','INVALID_UPLOAD_SIZE'])
 const review=page.getByRole('region',{name:'原件登记结果'});assert.match(await review.innerText(),/跳过 2 份/);await review.locator('summary').click()
 assert.match(await review.innerText(),/empty.md .*文件为空/);assert.match(await review.innerText(),/unsupported.zzz .*此格式暂不支持登记/)
 mark('intentionally lost write response: stopped with no repeat; human read-only reconciliation recovered two imported and two specifically explained rejected rows exactly once')
 assert.deepEqual(errors,[]);assert.deepEqual([...net],[])
 await writeFile(join(out,'unified-distinct-258-result.json'),JSON.stringify({checks:log,fixtureTitle:title,totalDocuments:N,chunkSizes:blocks,sha256:rightHash,actor:A,docId:ref.docId,versionId:ref.versionId,recoveredWithoutRewrite:2,errors},null,2),{mode:0o600})
}catch(e){console.error('FAIL',stage,String(e.message).replace(/https?:\/\/\S+/g,'[local URL]').slice(0,1300),'registered',imports.size);await page.screenshot({path:join(out,'unified-distinct-258-failure.png')});process.exitCode=1}
finally{await browser.close()}
