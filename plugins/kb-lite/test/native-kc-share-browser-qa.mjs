// Actual native PAIR owner UI, stock KC original sanitizer, synthetic folder
// picker restricted to this disposable job. No external services/remote Git.
import {readFile,writeFile,realpath,mkdir,readdir,stat,unlink} from 'node:fs/promises'
import {join,dirname,basename,isAbsolute} from 'node:path'
import {fileURLToPath,pathToFileURL} from 'node:url'
import {createHash} from 'node:crypto'
import assert from 'node:assert/strict'
if(process.env.PAIR_NATIVE_QA_DISPOSABLE!=='YES'||process.env.PAIR_NATIVE_QA_KC_SHARE_FIXTURE!=='YES')throw Error('DISPOSABLE_SHARE_REQUIRED')
const lab=fileURLToPath(new URL('../.lab/',import.meta.url)),job=await realpath(process.argv[2]??'');assert(dirname(job)===await realpath(lab)&&basename(job).startsWith('native-full-shell-'))
const info=JSON.parse(await readFile(join(job,'qa-origin.private.json'),'utf8'));assert(info.job===job&&new URL(info.origin).hostname==='127.0.0.1')
const root=join(job,'fixture-kc-original'),shared=join(job,'fixture-kc-shared'),destination=join(job,'fixture-kc-output'),result=join(destination,'KC-reviewed-exchange'),out=join(job,'browser-proof');await mkdir(out,{recursive:true})
const sha=b=>createHash('sha256').update(b).digest('hex')
async function hashTree(root){const rows=[];async function walk(path,prefix=''){for(const e of (await readdir(path,{withFileTypes:true})).sort((a,b)=>a.name.localeCompare(b.name))){const rel=prefix+e.name,p=join(path,e.name);if(e.isDirectory())await walk(p,rel+'/');else if(e.isFile())rows.push([rel,sha(await readFile(p))]);else throw Error('SYNTHETIC_NONREGULAR_FILE')}}await walk(root);return sha(JSON.stringify(rows))}
const beforeRaw=sha(await readFile(join(root,'raw/qa-raw.md'))),beforeShared=await hashTree(shared),beforeSource=await hashTree(root)
const pw=process.env.PAIR_TEST_PLAYWRIGHT_ENTRY,chrome=process.env.PAIR_TEST_CHROMIUM;assert(isAbsolute(pw)&&isAbsolute(chrome))
const {chromium}=await import(pathToFileURL(pw).href),browser=await chromium.launch({headless:true,executablePath:chrome,args:['--disable-background-networking','--disable-sync','--no-first-run']})
const checks=[],responses=[],errors=[],external=[];let page,stage='bind'
try{
 page=await browser.newPage({viewport:{width:1440,height:900},acceptDownloads:true});page.setDefaultTimeout(25000);page.on('pageerror',e=>errors.push(e.message));page.on('response',r=>{const u=new URL(r.url());if(u.pathname.includes('pair-kc'))responses.push([u.pathname,r.status()])})
 await page.route('**/*',r=>{const u=new URL(r.request().url());if(u.origin===info.origin||['blob:','data:'].includes(u.protocol))return r.continue();external.push(u.hostname);return r.abort()})
 const facts=()=>page.evaluate(async()=>await(await fetch('/api/pair-kc/v1/state')).json())
 const main=page.locator('section[aria-label="知识库 Lite"]').first()
 const manage=async label=>{await main.getByText('库管理',{exact:false}).first().click();await page.getByRole('button',{name:'更多工具',exact:true}).click();await main.getByRole('button',{name:label,exact:true}).click()}
 await page.goto(info.url);await page.getByText('Default workspace',{exact:true}).first().waitFor();await page.getByText('New Session',{exact:true}).first().click();await page.waitForTimeout(1000);await page.getByText('Knowledge Lite',{exact:true}).click();await page.getByRole('button',{name:'在当前会话启用知识库'}).click();await page.getByRole('button',{name:'创建第一个知识库'}).click();await page.getByLabel('知识库名称').fill('KC 原版共享合成库');await page.getByRole('button',{name:'创建',exact:true}).click();await page.getByText('还没有已登记的文档').waitFor()
 await manage('维护知识库');let d=page.getByRole('dialog',{name:'维护知识库'});await d.getByLabel('维护操作').selectOption('bind');await d.getByRole('button',{name:'选择本机目录'}).click();await d.getByText(root,{exact:true}).waitFor();await d.getByLabel('我确认打开所选知识库；获批改动将写回该目录').check();await d.getByRole('button',{name:'准备待审差异'}).click();d=page.getByRole('dialog',{name:'审阅草稿'});const approve=d.getByRole('button',{name:'批准这批改动'});await approve.waitFor();await page.waitForFunction(()=>[...document.querySelectorAll('button')].some(b=>b.textContent.trim()==='批准这批改动'&&!b.disabled));await approve.click();await d.waitFor({state:'hidden'});await page.getByRole('status').filter({hasText:'本次审阅'}).waitFor();assert((await facts()).vault.kcBound)
 stage='raw';await page.getByRole('tab',{name:'文档'}).click();await page.getByRole('button',{name:'库内其他文件'}).click();const roster=page.getByRole('region',{name:'库内其他文件'});const row=roster.locator('article').filter({hasText:'raw/qa-raw.md'});await row.getByText('未登记版本的原件',{exact:false}).waitFor();await row.getByRole('button',{name:'核对文件'}).click();d=page.getByRole('dialog',{name:'核对来源文件'});await d.getByText(beforeRaw,{exact:true}).waitFor();const download=page.waitForEvent('download');await d.getByRole('button',{name:'下载此版本来源（SHA-256 校验）'}).click();assert.equal(sha(await readFile(await (await download).path())),beforeRaw);await page.screenshot({path:join(out,'native-unregistered-original-source.png')});await d.getByRole('button',{name:'关闭',exact:true}).first().click();checks.push('Native physical original raw inventory and exact SHA/download, no fabricated PAIR version')
 stage='share-copy';await manage('共享知识');d=page.getByRole('dialog',{name:'共享知识'})
 await d.getByRole('button',{name:'检查可共享的内容'}).click();await d.getByText('共享审计结果',{exact:true}).waitFor();assert.match(await d.innerText(),/blocked\.md/)
 await d.getByLabel('要共享的 Wiki 相对路径').fill('wiki/concepts/method.md')
 await d.getByRole('button',{name:'选择现有本机共享目录'}).click();await d.getByText(shared,{exact:true}).waitFor()
 await d.getByRole('button',{name:'选择新副本的本机输出父目录'}).click();await d.getByText(destination,{exact:true}).waitFor()
 await d.getByLabel(/确认仅准备本地私有候选/).check();await d.getByRole('button',{name:'准备共享草稿'}).click()
 await d.getByRole('heading',{name:'完整新副本的人工审阅'}).waitFor({timeout:60000})
 assert.equal(await stat(result).then(()=>true,()=>false),false);assert.equal(await hashTree(shared),beforeShared);assert.equal(await hashTree(root),beforeSource)
 await d.getByRole('button',{name:'查看预演计划'}).click();await d.getByRole('heading',{name:'共享预演详情'}).waitFor();await d.getByRole('button',{name:'查看应用详情'}).click();await d.getByRole('heading',{name:'应用到私有候选的详情'}).waitFor()
 const sourceChange=d.locator('.kb-source').filter({has:page.getByText('wiki/concepts/method.md',{exact:true})}).filter({has:page.getByRole('button',{name:'查看修改后'})})
 await sourceChange.getByRole('button',{name:'查看修改后'}).click();await d.getByRole('heading',{name:'修改后 wiki/concepts/method.md'}).waitFor()
 await page.screenshot({path:join(out,'native-share-copy-review.png')});await d.getByLabel(/我已核对完整输出清单和目标/).check();await d.getByRole('button',{name:'确认写入新本地共享副本'}).click()
 await d.getByRole('heading',{name:'新的本地共享副本已验证写入'}).waitFor({timeout:60000})
 const sanitized=await readFile(join(result,'wiki/concepts/method.md'),'utf8');assert.match(sanitized,/2\.35 mm/);assert.doesNotMatch(sanitized,/AcmeCorp|\/Users\/fixture/);assert.equal(await stat(join(result,'.git')).then(()=>true,()=>false),false);assert.equal(await hashTree(shared),beforeShared);assert.equal(await hashTree(root),beforeSource);assert.equal(await readFile(join(result,'wiki/patterns/existing.md'),'utf8'),await readFile(join(shared,'wiki/patterns/existing.md'),'utf8'))
 await page.screenshot({path:join(out,'native-share-copy-published.png')});checks.push('actual original audit and sanitized new local exchange, reviewed before publication, exact output + retained data; original/shared/.git unchanged')
 await d.getByRole('button',{name:'返回知识库'}).click()
 if(process.env.PAIR_NATIVE_QA_KC_SHARE_DIRECT==='YES'){
   async function prepareDirect(){
     await manage('共享知识');d=page.getByRole('dialog',{name:'共享知识'})
     await d.getByLabel('本地共享方式').selectOption('existing-local-shared-root');await d.getByLabel('要共享的 Wiki 相对路径').fill('wiki/concepts/method.md')
     await d.getByRole('button',{name:'选择现有本机共享目录'}).click();await d.getByText(shared,{exact:true}).waitFor()
     await d.getByLabel(/确认仅准备本地私有候选/).check();await d.getByRole('button',{name:'准备共享草稿'}).click()
     await d.getByRole('heading',{name:'现有共享目录的人工审阅'}).waitFor({timeout:60000})
   }
   async function cancelReviewed(){
     const response=page.waitForResponse(r=>new URL(r.url()).pathname.endsWith('/kc/share/cancel'));await d.getByRole('button',{name:'返回知识库'}).click()
     const reply=await response;assert.equal(reply.status(),200);assert.equal((await reply.json()).cancelled,true);await d.waitFor({state:'hidden'})
   }
   if(process.env.PAIR_NATIVE_QA_KC_SHARE_CANCEL==='YES'){
     stage='share-cancel';await prepareDirect();await cancelReviewed();assert.equal(await hashTree(shared),beforeShared);checks.push('actual explicit cancel of direct candidate rejects only private state, no live writes')
     stage='share-deny';await prepareDirect();const changed=join(shared,'synthetic-external-change.md');await writeFile(changed,'Synthetic independent local writer changed this target before consent.\n',{mode:0o600,flag:'wx'});const changedHash=await hashTree(shared)
     await d.getByLabel(/我已核对完整文件清单/).check();await d.getByLabel(/我已获得目标的独占写入窗口/).check();await d.getByRole('button',{name:'确认更新现有本地共享目录'}).click();await d.getByRole('alert').filter({hasText:'没有写入目录'}).waitFor();assert.equal(await hashTree(shared),changedHash);await cancelReviewed();await unlink(changed);assert.equal(await hashTree(shared),beforeShared);checks.push('actual external synthetic target change before consent: trusted no-admission response, visible error, explicit cancel, target untouched')
   }
   stage='share-existing';await prepareDirect()
   assert.equal(await hashTree(shared),beforeShared);assert.equal(await hashTree(root),beforeSource)
   await d.getByRole('button',{name:'查看预演计划'}).click();await d.getByRole('heading',{name:'共享预演详情'}).waitFor()
   await d.getByRole('button',{name:'查看应用详情'}).click();await d.getByRole('heading',{name:'应用到私有候选的详情'}).waitFor()
   await d.getByLabel(/我已核对完整文件清单/).check();const publish=d.getByRole('button',{name:'确认更新现有本地共享目录'})
   assert.equal(await publish.isEnabled(),false);await d.getByLabel(/我已获得目标的独占写入窗口/).check();await page.screenshot({path:join(out,'native-share-existing-review.png')});await publish.click()
   await d.getByRole('heading',{name:'现有本地共享目录已验证更新'}).waitFor({timeout:60000});assert.equal(await readFile(join(shared,'wiki/concepts/method.md'),'utf8'),sanitized);assert.equal(await readFile(join(shared,'.git','HEAD'),'utf8'),'synthetic not a real repository\n');assert.equal(await hashTree(root),beforeSource)
   await d.getByRole('button',{name:'返回知识库'}).click();checks.push('actual existing physical shared directory updates only after separate human and exclusive confirmation; same sanitized bytes, original source and protected .git unchanged')
   stage='share-status';await manage('共享知识');d=page.getByRole('dialog',{name:'共享知识'});await d.getByLabel('本地共享方式').selectOption('existing-local-shared-root');await d.getByRole('button',{name:'选择现有本机共享目录'}).click();await d.getByText(shared,{exact:true}).waitFor();await d.getByRole('button',{name:'检查此共享目录的待恢复事务'}).click();await d.getByText(/没有待恢复事务/).waitFor();await d.getByRole('button',{name:'返回知识库'}).click();checks.push('fresh actual picker and durable post-commit status report no pending shared transaction')
 }
 assert.deepEqual(errors,[]);assert.deepEqual(external,[])
 const receipt={runtime:'native PAIR + pinned KC, explicit synthetic directory service',checks,beforeRaw,beforeShared,beforeSource,outputDigest:await hashTree(result),responses,errors,external}
 await writeFile(join(out,'native-kc-share-receipt.json'),JSON.stringify(receipt,null,2));console.log(JSON.stringify(receipt))
}catch(e){if(page)await page.screenshot({path:join(out,'native-kc-share-incomplete-'+stage+'.png')}).catch(()=>{});console.error(stage,e);throw e}finally{await browser.close()}
