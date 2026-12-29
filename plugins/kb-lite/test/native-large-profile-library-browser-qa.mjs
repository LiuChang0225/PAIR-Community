// Actual PAIR Web shell + three synthetic documents and 257 independently
// registered immutable versions. No storage injection, simulated grant, third-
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
const title='Many versions synthetic '+Date.now(),filename=i=>i<3?'Spec-'+String.fromCharCode(65+i)+'-base.md':'Revision-'+String(i+1).padStart(3,'0')+'.md',content=i=>'# Specification '+i+'\n\nSynthetic verified value = '+i+'.\n'
const sha=i=>createHash('sha256').update(content(i)).digest('hex'),log=[],calls=[],net=new Set(),errors=[],responseJobs=[],imports=new Map()
let importHeaders=null,tail='',rightHash='',reg=null,ref=null,docTitle=''
const path=r=>new URL(r.url()).pathname,btn=(name,inNode=page)=>inNode.getByRole('button',{name,exact:true}),mark=x=>{log.push(x);console.log('PASS',x)}
const main=page.locator('[data-conversation-variant="main"][data-conversation-session]').first(),book=page.locator('button.pairKbChatSeat')
let stage='start'
try{
 await page.route('**/*',r=>{const u=new URL(r.request().url());if(u.origin===info.origin||['blob:','data:','about:'].includes(u.protocol))return r.continue();net.add(u.hostname);return r.abort()})
 page.on('pageerror',e=>errors.push(e.message.slice(0,500)));page.on('console',e=>{if(e.type()==='error'&&/slot entry crashed|TypeError:|React error/.test(e.text()))errors.push(e.text().split('\n')[0].slice(0,500))})
 page.on('request',r=>calls.push({path:path(r),session:r.headers()['x-pair-kc-session']??null}))
 page.on('response',r=>{if(path(r).endsWith('/documents/import'))responseJobs.push(r.json().then(x=>{if(x.committed||x.duplicate){const h=r.request().headers(),n=decodeURIComponent(h['x-pair-kc-filename']);imports.set(n,x);if(!importHeaders)importHeaders=Object.fromEntries(Object.entries(h).filter(([k])=>k.startsWith('x-pair-kc')||k==='content-type'));if(imports.size%64===0)console.log('Registered version',imports.size)}}).catch(()=>{}))})
 await page.goto(info.url);await main.waitFor();const A=await main.getAttribute('data-conversation-session')
 await page.locator('button.pairKbLiteFooter').click();await page.getByRole('button',{name:/^(创建第一个知识库|新建知识库)$/}).first().click()
 await page.getByLabel('知识库名称').fill(title);await btn('创建',page.getByRole('dialog',{name:'新建知识库'})).click()
 stage='register 257 immutable versions on three genuine documents'
 const file=page.waitForEvent('filechooser');await btn('导入文档').first().click()
 await(await file).setFiles(Array.from({length:3},(_,i)=>({name:filename(i),mimeType:'text/markdown',buffer:Buffer.from(content(i))})))
 await btn('导入这 3 份原件').click();await page.getByText(/本次已确认 3 份原件/).first().waitFor();await Promise.all(responseJobs)
 assert.equal(imports.size,3);assert.equal(importHeaders['x-pair-kc-surface'],'library-manager')
 const seed=[0,1,2].map(i=>imports.get(filename(i)))
 // Populate much older versions through exactly the owner-authorized, loopback
 // /documents/import endpoint and lease/snapshot headers observed from the genuine
 // UI upload above. No file-system editing, model, test plugin, fixture grant, or
 // server internals; one receipt/hash is checked for each version. Good coverage
 // beyond 256 remains possible without inventing 257 separate supported documents.
 for(let i=3;i<257;i++){
  const n=filename(i),d=seed[i%3].docId
  const r=await page.evaluate(async({h,n,d,bytes})=>{const r=await fetch('/api/pair-kc/v1/documents/import',{method:'POST',headers:{...h,'x-pair-kc-filename':encodeURIComponent(n),'x-pair-kc-doc-id':d},body:new TextEncoder().encode(bytes)})
   return {status:r.status,x:await r.json()}},{h:importHeaders,n,d,bytes:content(i)})
  assert.equal(r.status,200,'version '+i+': '+r.x?.error);assert.equal(r.x.committed,true);assert.equal(r.x.docId,d);assert.equal(r.x.sha256,sha(i))
 }
 await Promise.all(responseJobs);assert.equal(imports.size,257)
 assert.equal(new Set([...imports.values()].map(v=>v.docId)).size,3);assert.equal(new Set([...imports.values()].map(v=>v.versionId)).size,257)
 mark('three real documents with 86/86/85 immutable versions (257 total), all product import receipts / source SHA checked')
 // Read the version on page two before assigning any agent access; its immutable
 // version ID is generated by the product and is not assumed to match import order.
 await page.locator('[data-row-key="session:'+A+'"]').click();await book.click()
 let picker=page.getByRole('dialog',{name:'本次对话使用的知识库'})
 await picker.getByRole('radio',{name:title,exact:true}).check();await picker.getByRole('tab',{name:'选择文档',exact:true}).click()
 const more=btn('加载更多版本',picker);await more.waitFor();assert.equal(await picker.getByRole('checkbox').count(),256)
 const extra=page.waitForResponse(r=>path(r).endsWith('/context/libraryChoices')&&!!r.request().postDataJSON()?.cursor)
 await more.click();const raw=await(await extra).json();assert.equal(raw.nextCursor,null);assert.equal(raw.documents.length,1);assert.equal(raw.documents[0].versions.length,1)
 docTitle=raw.documents[0].title;const tailVersion=raw.documents[0].versions[0].versionId
 const found=Array.from(imports.entries()).find(([,v])=>v.docId===raw.documents[0].docId&&v.versionId===tailVersion);assert(found)
 ;[tail,reg]=found;rightHash=reg.sha256
 const option=()=>picker.getByRole('checkbox').filter({visible:true}).and(picker.getByLabel(new RegExp(tailVersion.slice(0,10))))
 await option().check();await picker.getByRole('searchbox',{name:'搜索文档或版本'}).fill(tail)
 const looked=page.waitForResponse(r=>path(r).endsWith('/context/libraryChoices')&&r.request().postDataJSON()?.query===tail)
 await btn('搜索',picker).click();await looked;assert(await option().isChecked());await btn('取消',picker).click()
 assert.equal(calls.filter(x=>x.path.endsWith('/authority/task/select')||x.path.endsWith('/evidence/open')).length,0)
 stage='manager global version search and exact original action'
 await page.locator('button.pairKbLiteFooter').click()
 let table=page.getByRole('region',{name:'文档清单分页'})
 if(!await table.isVisible()){const tile=page.locator('button.fm-library-card').filter({hasText:title});await tile.click()}
 await page.getByRole('tab',{name:'文档',exact:true}).click();await table.waitFor()
 await table.getByRole('searchbox',{name:'在全库查找文档或版本'}).fill(tail)
 const pageResponse=page.waitForResponse(r=>path(r).endsWith('/context/managerDocuments')&&r.request().postDataJSON().query===tail)
 await btn('查找文档',table).click();const meta=await(await pageResponse).json(),d=meta.documents.find(d=>d.docId===reg.docId),v=d?.versions.find(v=>v.versionId===reg.versionId)
 assert.equal(v?.sha256,rightHash);assert(v.anchors?.length);ref={docId:reg.docId,versionId:reg.versionId,anchorId:(v.anchors.find(x=>x.locatorType==='md-lines')??v.anchors[0]).anchorId}
 const row=page.getByRole('table',{name:'文档与版本'}).getByRole('row').filter({hasText:docTitle})
 const vers=row.getByRole('combobox');if(await vers.count())await vers.selectOption(reg.versionId)
 await btn(docTitle,row).click();const detail=page.getByRole('dialog',{name:docTitle,exact:true});await detail.waitFor();assert((await detail.innerText()).includes(rightHash.slice(0,16)));assert(await btn('查看此版本影响',detail).isVisible());await detail.getByRole('button',{name:'关闭',exact:true}).first().click()
 mark('manager can search all 257 versions and open the specific later original with version/impact actions intact')
 stage='ordinary exact grant and native mention'
 await page.locator('[data-row-key="session:'+A+'"]').click();await book.click();picker=page.getByRole('dialog',{name:'本次对话使用的知识库'})
 await picker.getByRole('radio',{name:title,exact:true}).check();await picker.getByRole('tab',{name:'选择文档',exact:true}).click()
 await btn('加载更多版本',picker).waitFor();assert.equal(await option().count(),0)
 await picker.getByRole('searchbox',{name:'搜索文档或版本'}).fill(tail);await btn('搜索',picker).click();await option().check()
 assert.equal(calls.filter(x=>x.path.endsWith('/authority/task/select')||x.path.endsWith('/evidence/open')).length,0)
 const applied=page.waitForResponse(r=>path(r).endsWith('/authority/task/select'));await btn('应用到本次对话',picker).click();const r=await applied,a=await r.json()
 assert.equal(r.status(),200);assert.equal(a.boundSessionId,A);assert.equal(a.selectionMode,'documents');assert.deepEqual(a.effectiveDocVersions,[{docId:reg.docId,versionId:reg.versionId}])
 await book.filter({hasText:title}).waitFor();mark('last exact version reachable by genuine search + second page; confirming creates one-document scope only')
 stage='actual scoped @ selection and original read'
 const ed=main.locator('[contenteditable=true]').first();await ed.click();await ed.pressSequentially('@');await page.keyboard.insertText(docTitle.split('.')[0])
 const mention=page.getByRole('listbox').getByRole('option',{name:new RegExp(docTitle)}).first(),selected=page.waitForResponse(r=>path(r).endsWith('/context/select')&&r.ok())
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
 assert.deepEqual(errors,[]);assert.deepEqual([...net],[]);assert.equal(calls.filter(x=>x.path.endsWith('/session/prompt')).length,0);mark('native @ resolves the authorized 257th version; actual task-scoped original download SHA matches, no model calls or browser errors')
 await writeFile(join(out,'unified-large-257-result.json'),JSON.stringify({checks:log,totalDocuments:3,totalVersions:257,sha256:rightHash,actor:A,docId:ref.docId,versionId:ref.versionId,errors},null,2),{mode:0o600})
}catch(e){console.error('FAIL',stage,String(e.message).replace(/https?:\/\/\S+/g,'[local URL]').slice(0,1300),'registered',imports.size);await page.screenshot({path:join(out,'unified-large-failure.png')});process.exitCode=1}
finally{await browser.close()}
