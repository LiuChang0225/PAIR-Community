// Actual native 625d host, pinned upstream KC, synthetic sequential picker.
// Every mutation and approval uses the visible native PAIR UI. No remote/model calls.
import {readFile,writeFile,realpath,mkdir,readdir,stat} from 'node:fs/promises'
import {join,dirname,basename,isAbsolute} from 'node:path'
import {fileURLToPath,pathToFileURL} from 'node:url'
import {createHash} from 'node:crypto'
import assert from 'node:assert/strict'
if(process.env.PAIR_NATIVE_QA_DISPOSABLE!=='YES'||process.env.PAIR_NATIVE_QA_KC_EXTENDED_FIXTURE!=='YES')throw Error('DISPOSABLE_EXTENDED_REQUIRED')
const lab=fileURLToPath(new URL('../.lab/',import.meta.url)),job=await realpath(process.argv[2]??'')
assert(dirname(job)===await realpath(lab)&&basename(job).startsWith('native-full-shell-'))
const info=JSON.parse(await readFile(join(job,'qa-origin.private.json'),'utf8'));assert(info.job===job&&new URL(info.origin).hostname==='127.0.0.1')
const root=join(job,'fixture-kc-original'),sources=join(job,'fixture-kc-sources'),shared=join(job,'fixture-kc-shared'),out=join(job,'browser-proof');await mkdir(out,{recursive:true})
const sha=b=>createHash('sha256').update(b).digest('hex')
async function hashTree(root){
 const rows=[]
 async function walk(path,prefix=''){for(const e of (await readdir(path,{withFileTypes:true})).sort((a,b)=>a.name.localeCompare(b.name))){const rel=prefix+e.name,p=join(path,e.name);if(e.isDirectory())await walk(p,rel+'/');else if(e.isFile())rows.push([rel,sha(await readFile(p))]);else throw Error('SYNTHETIC_NONREGULAR_FILE')}}
 await walk(root);return sha(JSON.stringify(rows))
}
const rawHash=sha(await readFile(join(root,'raw/qa-raw.md'))),sourceHash=await hashTree(sources),sharedHash=await hashTree(shared)
const pw=process.env.PAIR_TEST_PLAYWRIGHT_ENTRY,chrome=process.env.PAIR_TEST_CHROMIUM;assert(isAbsolute(pw)&&isAbsolute(chrome))
const {chromium}=await import(pathToFileURL(pw).href),browser=await chromium.launch({headless:true,executablePath:chrome,args:['--disable-background-networking','--disable-sync','--no-first-run']})
const checks=[],responses=[],errors=[],external=[];let page,stage='open'
try{
 page=await browser.newPage({viewport:{width:1440,height:900}});page.setDefaultTimeout(20000);page.on('pageerror',e=>errors.push(e.message));page.on('response',r=>{const u=new URL(r.url());if(u.pathname.includes('pair-kc'))responses.push([u.pathname,r.status()])})
 await page.route('**/*',r=>{const u=new URL(r.request().url());if(u.origin===info.origin||['blob:','data:'].includes(u.protocol))return r.continue();external.push(u.hostname);return r.abort()})
 const facts=()=>page.evaluate(async()=>await(await fetch('/api/pair-kc/v1/state')).json())
 const main=page.locator('section[aria-label="知识库 Lite"]').first(),modal=()=>page.getByRole('dialog',{name:'审阅草稿'})
 const tools=async mode=>{await main.getByText('库管理',{exact:false}).first().click();await page.getByRole('button',{name:'更多工具',exact:true}).click();await main.getByRole('button',{name:'维护知识库'}).click();const d=page.getByRole('dialog',{name:'维护知识库'});await d.getByText('KC 1.4.7',{exact:true}).waitFor();await d.getByLabel('维护操作').selectOption(mode);return d}
 const approve=async()=>{const d=modal(),b=d.getByRole('button',{name:'批准这批改动'});await d.waitFor();await page.waitForFunction(()=>[...document.querySelectorAll('button')].some(b=>b.textContent.trim()==='批准这批改动'&&!b.disabled));await page.screenshot({path:join(out,'kc-extended-'+stage+'.png')});await b.click();await d.waitFor({state:'hidden'});await page.getByRole('status').filter({hasText:'本次审阅'}).waitFor()}
 const prepare=async d=>{await d.getByLabel('确认准备私有候选（未经单独审阅不发布）').check();await d.getByRole('button',{name:'准备待审差异'}).click()}
 const choose=async(d,path)=>{await d.getByRole('button',{name:'选择本机目录'}).click();await d.getByText(path,{exact:true}).waitFor()}
 await page.goto(info.url);await page.getByText('Default workspace',{exact:true}).first().waitFor();await page.getByText('New Session',{exact:true}).first().click();await page.waitForTimeout(1300);await page.getByText('Knowledge Lite',{exact:true}).click();await page.getByRole('button',{name:'在当前会话启用知识库'}).click();await page.getByRole('button',{name:'创建第一个知识库'}).click();await page.getByLabel('知识库名称').fill('KC 原版进阶合成库');await page.getByRole('button',{name:'创建',exact:true}).click();await page.getByText('还没有已登记的文档').waitFor()
 stage='bind';let d=await tools('bind');await choose(d,root);await d.getByLabel('我确认打开所选知识库；获批改动将写回该目录').check();await d.getByRole('button',{name:'准备待审差异'}).click();await approve();assert((await facts()).vault.kcBound)
 stage='purpose';const purposeBefore=await readFile(join(root,'purpose.md'),'utf8');d=await tools('purpose');await d.getByRole('button',{name:'读取当前目的'}).click();const editor=d.getByLabel('purpose.md');await editor.waitFor();assert.equal(await editor.inputValue(),purposeBefore);const newPurpose=purposeBefore+'\n## Synthetic QA purpose\nOnly synthetic calibration examples.\n';await editor.fill(newPurpose);await prepare(d);await modal().waitFor();assert.equal(await readFile(join(root,'purpose.md'),'utf8'),purposeBefore);await approve();assert.equal(await readFile(join(root,'purpose.md'),'utf8'),newPurpose);checks.push('original purpose.md exact frontmatter and reviewed same-directory modification')
 stage='query';d=await tools('query');await d.getByLabel('查询内容或候选笔记标题').fill('QA Calibrator');await d.getByLabel('入库前检查重复项').check();await d.getByRole('button',{name:'开始检索'}).click();await d.getByText('操作结果',{exact:true}).waitFor();assert.match(await d.innerText(),/Calibrator|exists|probable|unknown/);await d.getByRole('button',{name:'返回知识库'}).click();checks.push('original duplicate detection explicitly selected and actual result')
 stage='folder';d=await tools('ingest-directory');await choose(d,sources);await prepare(d);await modal().waitFor();assert(!(await readdir(join(root,'raw'))).some(x=>x.endsWith('readings.csv')));await approve()
 const rawRel='raw/'+(await readdir(join(root,'raw'))).find(x=>x.endsWith('readings.csv'));assert(rawRel.endsWith('readings.csv'));assert.equal(sha(await readFile(join(root,rawRel))),sha(await readFile(join(sources,'readings.csv'))));checks.push('explicit folder original registration in same physical vault only after human approval')
 stage='extract';d=await tools('extract');await d.getByLabel('原件范围（raw/all 或库内相对路径）').fill(rawRel);await d.getByLabel('Excel/CSV 最大行数（留空 = 默认值）').fill('155');await prepare(d);await modal().waitFor();assert.equal(await stat(join(root,rawRel.replace(/\.csv$/,'.md'))).then(()=>true,()=>false),false);await approve()
 const derivative=await readFile(join(root,rawRel.replace(/\.csv$/,'.md')),'utf8');assert.match(derivative,/sample-155/);assert.doesNotMatch(derivative,/sample-156/);const g=(await facts()).vault.generation
 stage='cached-noop';d=await tools('extract');await d.getByLabel('原件范围（raw/all 或库内相对路径）').fill(rawRel);await d.getByLabel('Excel/CSV 最大行数（留空 = 默认值）').fill('155');await prepare(d);await d.getByText('操作已完成，本次内容未变化', {exact:false}).waitFor();assert.equal((await facts()).vault.generation,g);await d.getByRole('button',{name:'返回知识库'}).click();checks.push('actual original CSV row option and cache no-op, no generated draft/approval for no-change')
 stage='pull';d=await tools('pattern-pull');await choose(d,shared);await prepare(d);await modal().waitFor()
 const receipts=modal().getByRole('button',{name:'读取完整执行记录'});await receipts.first().click();await modal().getByRole('button',{name:'完整回执已读取'}).waitFor();await receipts.first().click();await page.waitForFunction(()=>[...document.querySelectorAll('button')].filter(x=>x.textContent==='完整回执已读取').length===2)
 assert.equal(await stat(join(root,'wiki/concepts/shared-method.md')).then(()=>true,()=>false),false);await approve();assert.match(await readFile(join(root,'wiki/concepts/shared-method.md'),'utf8'),/SHARED-PATTERN-SNOWBERRY/)
 checks.push('actual original local shared pull, paged original plan and apply reviewed before native same-root publication')
 const g2=(await facts()).vault.generation
 stage='pull-noop';d=await tools('pattern-pull');await choose(d,shared);await prepare(d);await d.getByText('操作已完成，本次内容未变化',{exact:false}).waitFor();assert.equal((await facts()).vault.generation,g2);await d.getByRole('button',{name:'返回知识库'}).click();checks.push('same original shared pull no-op, shared unchanged')
 assert.equal(await hashTree(sources),sourceHash);assert.equal(await hashTree(shared),sharedHash);assert.equal(sha(await readFile(join(root,'raw/qa-raw.md'))),rawHash);assert.deepEqual(errors,[]);assert.deepEqual(external,[])
 const receipt={runtime:'native PAIR 625d + pinned KC, explicitly synthetic sequential directory service, deterministic local adapter',checks,rawHash,sourceHash,sharedHash,responses,errors,external}
 await writeFile(join(out,'native-kc-extended-receipt.json'),JSON.stringify(receipt,null,2));console.log(JSON.stringify(receipt))
}catch(e){if(page)await page.screenshot({path:join(out,'native-kc-extended-incomplete-'+stage+'.png')}).catch(()=>{});console.error(stage,e);throw e}finally{await browser.close()}
