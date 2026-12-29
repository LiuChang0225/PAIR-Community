// Actual native PAIR + original stock large read, page all bytes and explicit release.
// Only disposable synthetic fixtures. No real model/network or live user directory.
import {readFile,writeFile,realpath,mkdir,readdir} from 'node:fs/promises'
import {join,dirname,basename,isAbsolute} from 'node:path'
import {fileURLToPath,pathToFileURL} from 'node:url'
import {createHash} from 'node:crypto'
import assert from 'node:assert/strict'
if(process.env.PAIR_NATIVE_QA_DISPOSABLE!=='YES'||process.env.PAIR_NATIVE_QA_KC_OUTPUT!=='YES')throw Error('DISPOSABLE_ORIGINAL_OUTPUT_REQUIRED')
const lab=fileURLToPath(new URL('../.lab/',import.meta.url)),job=await realpath(process.argv[2]??'');assert(dirname(job)===await realpath(lab)&&basename(job).startsWith('native-full-shell-'))
const info=JSON.parse(await readFile(join(job,'qa-origin.private.json'),'utf8'));assert(info.job===job&&new URL(info.origin).hostname==='127.0.0.1')
const out=join(job,'browser-proof'),root=await realpath(join(job,'fixture-kc-original'));assert(dirname(root)===job);await mkdir(out,{recursive:true})
const sha=b=>createHash('sha256').update(b).digest('hex'),rawBefore=sha(await readFile(join(root,'raw/qa-raw.md')))
const refs=Array.from({length:10000},(_,i)=>'[[missing-synthetic-ref-'+String(i).padStart(5,'0')+'-'+('unique-fixture-'.repeat(4))+'x]]')
const notes=[]
for(let k=0;k<4;k++){
 const name='large-output-'+k+'.md',path=join(root,'wiki/concepts',name),content='---\ntitle: Large output '+k+'\ntype: concept\nstatus: stable\ndescription: Synthetic output fixture\nupdated: 2026-12-26\n---\n# Large output fixture '+k+'\n\n'+refs.slice(k*2500,(k+1)*2500).join('\n')+'\n'
 notes.push({path,sha:sha(content)});await writeFile(path,content,{flag:'wx',mode:0o600})
}
const pw=process.env.PAIR_TEST_PLAYWRIGHT_ENTRY,chrome=process.env.PAIR_TEST_CHROMIUM;assert(isAbsolute(pw)&&isAbsolute(chrome));const {chromium}=await import(pathToFileURL(pw).href),browser=await chromium.launch({headless:true,executablePath:chrome,args:['--disable-background-networking','--disable-sync','--no-first-run']})
const checks=[],responses=[],errors=[],external=[];let page,stage='bind'
try{
 page=await browser.newPage({viewport:{width:1440,height:900}});page.setDefaultTimeout(60000);page.on('pageerror',e=>errors.push(e.message));page.on('response',r=>{const u=new URL(r.url());if(u.pathname.includes('pair-kc'))responses.push([u.pathname,r.status()])})
 await page.route('**/*',r=>{const u=new URL(r.request().url());if(u.origin===info.origin||['blob:','data:'].includes(u.protocol))return r.continue();external.push(u.hostname);return r.abort()})
 const facts=()=>page.evaluate(async()=>await(await fetch('/api/pair-kc/v1/state')).json())
 const open=async mode=>{await page.getByText('库管理',{exact:false}).first().click();await page.getByRole('button',{name:'更多工具',exact:true}).click();await page.getByRole('button',{name:'维护知识库'}).click();const d=page.getByRole('dialog',{name:'维护知识库'});await d.getByLabel('维护操作').selectOption(mode);return d}
 const response=path=>page.waitForResponse(r=>new URL(r.url()).pathname.endsWith(path))
 await page.goto(info.url);await page.getByText('Default workspace',{exact:true}).first().waitFor();await page.getByText('New Session',{exact:true}).first().click();await page.waitForTimeout(1000);await page.getByText('Knowledge Lite',{exact:true}).click();await page.getByRole('button',{name:'在当前会话启用知识库'}).click();await page.getByRole('button',{name:'创建第一个知识库'}).click();await page.getByLabel('知识库名称').fill('KC 完整原版输出合成验收');await page.getByRole('button',{name:'创建',exact:true}).click();await page.getByText('还没有已登记的文档').waitFor()
 let d=await open('bind');await d.getByRole('button',{name:'选择本机目录'}).click();await d.getByText(root,{exact:true}).waitFor();await d.getByLabel('我确认打开所选知识库；获批改动将写回该目录').check();await d.getByRole('button',{name:'准备待审差异'}).click()
 const review=page.getByRole('dialog',{name:'审阅草稿'});await review.getByRole('button',{name:'批准这批改动'}).waitFor();await page.waitForFunction(()=>[...document.querySelectorAll('button')].some(b=>b.textContent.trim()==='批准这批改动'&&!b.disabled),{},{timeout:60000});await review.getByRole('button',{name:'批准这批改动'}).click();await review.waitFor({state:'hidden'});await page.getByRole('status').filter({hasText:'本次审阅'}).waitFor()
 const before=await facts();stage='large-read'
 d=await open('lint');const pending=response('/kc/read');await d.getByRole('button',{name:'运行只读健康审计'}).click();const r=await(await pending).json()
 assert.equal(r.truncated,true);assert(r.outputReceipt);assert.equal(r.outputReceipt.snapshotId,before.vault.snapshotId)
 const field=r.outputReceipt.fields.find(x=>x.field==='stdout');assert(field&&field.bytes>1024*1024)
 const area=d.getByRole('region',{name:'完整结果分页'});await area.waitFor();
 const readAll=async(field,label)=>{
  let offset=0,chunks=[],pages=0
  do{
   const res=response('/kc/output/page');await area.getByRole('button',{name:pages?'读取下一页':'读取完整'+label}).click();const got=await(await res).json()
   assert.equal(got.receiptId,r.outputReceipt.receiptId);assert.equal(got.sha256,field.sha256);assert.equal(got.offset,offset);assert.equal(got.totalBytes,field.bytes);assert.equal(got.field,field.field)
   const b=Buffer.from(got.data,'base64');chunks.push(b);assert.equal(got.nextOffset,offset+b.length<field.bytes?offset+b.length:null);offset=got.nextOffset;pages++;await area.getByRole('status').filter({hasText:'字节 '}).waitFor()
  }while(offset!==null)
  const bytes=Buffer.concat(chunks);assert.equal(bytes.length,field.bytes);assert.equal(sha(bytes),field.sha256);return {bytes,pages}
 }
 const full=await readAll(field,'标准输出 stdout');assert(full.bytes.toString().includes('missing-synthetic-ref-'))
 for(const other of r.outputReceipt.fields.filter(x=>x.field==='stderr')){const stderr=await readAll(other,'标准错误 stderr');assert.equal(sha(stderr.bytes),other.sha256)}
 await page.screenshot({path:join(out,'native-kc-original-complete-output.png')});checks.push('Actual original lint generates >1MiB result; native UI fetches every 64KiB byte page, complete SHA+size matches receipt; no draft')
 stage='release';const disposed=response('/kc/output/close');await area.getByRole('button',{name:'释放本机临时结果'}).click();assert.equal((await(await disposed).json()).disposed,true);await area.getByRole('status').filter({hasText:'已关闭本机临时结果'}).waitFor()
 const denied=await page.evaluate(async({scope,vault,snapshotId,receiptId,sha256})=>{const body={ifScope:scope,expectedVaultId:vault,expectedSnapshotId:snapshotId,receiptId,field:'stdout',expectedSha256:sha256,offset:0,maxBytes:65536},r=await fetch('/api/pair-kc/v1/kc/output/page',{method:'POST',headers:{'x-pair-kc':'1','content-type':'application/json'},body:JSON.stringify(body)});return {status:r.status,data:await r.json()}},{scope:before.scope,vault:before.selectedVaultId,snapshotId:before.vault.snapshotId,receiptId:r.outputReceipt.receiptId,sha256:field.sha256})
 assert(denied.status>=400);assert(['KC_RESULT_EXPIRED','KC_RESULT_UNAVAILABLE'].includes(denied.data.error));checks.push('Explicit temporary output release prevents further reads')
 stage='revoke-raw-view';await d.getByLabel('维护操作').selectOption('query')
 const rawChoice=d.getByLabel(/允许当前任务检索原文/),allow=response('/kc/raw-consent');await rawChoice.click();assert.equal((await(await allow).json()).rawConsent,true);await page.waitForFunction(()=>[...document.querySelectorAll('label')].some(l=>l.textContent.includes('允许当前任务检索原文')&&l.querySelector('input')?.checked))
 await d.getByLabel('查询内容或候选笔记标题').fill('Private QA document');const rawRead=response('/kc/read');await d.getByRole('button',{name:'开始检索'}).click();const rawResult=await(await rawRead).json();assert(JSON.stringify(rawResult).includes('qa-raw.md'))
 await d.getByRole('heading',{name:'操作结果'}).waitFor()
 const revoke=response('/kc/raw-consent');await rawChoice.click();assert.equal((await(await revoke).json()).rawConsent,false);await page.waitForFunction(()=>[...document.querySelectorAll('label')].some(l=>l.textContent.includes('允许当前任务检索原文')&&!l.querySelector('input')?.checked))
 await d.getByRole('heading',{name:'操作结果'}).waitFor({state:'hidden'});assert.equal(await d.getByText('raw/qa-raw.md',{exact:true}).count(),0)
 await d.getByRole('button',{name:'返回知识库'}).click();checks.push('Actual native explicit raw consent revocation clears the prior output from current open dialog')
 stage='agent';if(process.env.PAIR_NATIVE_QA_FIXTURE_MODEL==='YES'){
  await page.getByText('New Session',{exact:true}).last().click();const input=page.getByRole('textbox',{name:/Message or run a task|Describe what you want to build/});await input.fill('QA_ONLY_KC_OVERSIZED');await input.press('Enter')
  await page.getByText('QA actual native original oversized lint output page verified.',{exact:true}).waitFor({timeout:60000})
  const model=JSON.parse(await readFile(join(job,'deterministic-pi-model-receipt.json'),'utf8'));assert(model.actualNativeTools.includes('pair_kb_lite_original_read'));assert(model.actualNativeTools.includes('pair_kb_lite_original_output_page'));checks.push('Actual native Pi selected task invokes stock original read and scoped output page tool')
 }
 for(const n of notes)assert.equal(sha(await readFile(n.path)),n.sha);assert.equal(sha(await readFile(join(root,'raw/qa-raw.md'))),rawBefore)
 const after=await facts();assert.equal(after.vault.snapshotId,before.vault.snapshotId);assert.equal(after.vault.generation,before.vault.generation);assert.deepEqual(errors,[]);assert.deepEqual(external,[])
 const proof={checks,rawBefore,field,receivedBytes:full.bytes.length,receivedSha256:sha(full.bytes),pages:full.pages,unchangedSnapshot:before.vault.snapshotId,responses,errors,external};await writeFile(join(out,'native-kc-output-receipt.json'),JSON.stringify(proof,null,2));console.log(JSON.stringify(proof))
}catch(e){if(page)await page.screenshot({path:join(out,'native-kc-output-incomplete-'+stage+'.png')}).catch(()=>{});console.error(stage,e);throw e}finally{await browser.close()}
