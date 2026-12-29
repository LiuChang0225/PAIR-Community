// Native PAIR e49-compatible 625d product shell with exact staged plugin,
// pinned original KC, deterministic local model and a synthetic host picker
// service. No actual OS picker or real data/provider claims.
import {readFile,writeFile,realpath,mkdir} from 'node:fs/promises'
import {join,dirname,isAbsolute,basename} from 'node:path'
import {fileURLToPath,pathToFileURL} from 'node:url'
import {createHash} from 'node:crypto'
import assert from 'node:assert/strict'
if(process.env.PAIR_NATIVE_QA_DISPOSABLE!=='YES'||process.env.PAIR_NATIVE_QA_KC_PARITY!=='YES')throw Error('DISPOSABLE_NATIVE_QA_REQUIRED')
const lab=fileURLToPath(new URL('../.lab/',import.meta.url)),job=await realpath(process.argv[2]??'')
if(dirname(job)!==await realpath(lab)||!basename(job).startsWith('native-full-shell-'))throw Error('DISPOSABLE_NATIVE_QA_JOB_REQUIRED')
const info=JSON.parse(await readFile(join(job,'qa-origin.private.json'),'utf8'))
assert(info.job===job&&new URL(info.origin).hostname==='127.0.0.1'&&new URL(info.url).origin===info.origin)
const out=join(job,'browser-proof');await mkdir(out,{recursive:true})
const pw=process.env.PAIR_TEST_PLAYWRIGHT_ENTRY,binary=process.env.PAIR_TEST_CHROMIUM
assert(isAbsolute(pw)&&isAbsolute(binary))
const {chromium}=await import(pathToFileURL(pw).href)
const browser=await chromium.launch({headless:true,executablePath:binary,args:['--disable-background-networking','--disable-sync','--no-first-run']})
const errors=[],external=[],responses=[],checks=[],sha=b=>createHash('sha256').update(b).digest('hex')
const root=join(job,'fixture-kc-original'),rawBefore=sha(await readFile(join(root,'raw','qa-raw.md'))),sourceBefore=sha(await readFile(join(root,'wiki','concepts','calibrator.md')))
let stage='launch'
try{
 const page=await browser.newPage({viewport:{width:1440,height:900},acceptDownloads:true});page.setDefaultTimeout(20000)
 page.on('pageerror',e=>errors.push(e.message));page.on('response',r=>{const u=new URL(r.url());if(u.pathname.includes('pair-kc'))responses.push([u.pathname,r.status()])})
 await page.route('**/*',r=>{const u=new URL(r.request().url());if(u.origin===info.origin||['blob:','data:'].includes(u.protocol))return r.continue();external.push(u.hostname);return r.abort()})
 const facts=()=>page.evaluate(async()=>await(await fetch('/api/pair-kc/v1/state')).json())
 const main=page.getByRole('region',{name:'知识库 Lite'}).or(page.locator('section[aria-label="知识库 Lite"]').first())
 const toolsDialog=async()=>{await main.getByText('库管理',{exact:false}).first().click();await page.getByRole('button',{name:'更多工具',exact:true}).click();await main.getByRole('button',{name:'维护知识库'}).click();const d=page.getByRole('dialog',{name:'维护知识库'});await d.getByText('KC 1.4.7',{exact:true}).waitFor();return d}
 const review=async()=>{const d=page.getByRole('dialog',{name:'审阅草稿'}),b=d.getByRole('button',{name:'批准这批改动'});await b.waitFor();await page.waitForFunction(()=>[...document.querySelectorAll('button')].some(b=>b.textContent.trim()==='批准这批改动'&&!b.disabled));await page.screenshot({path:join(out,'native-kc-parity-'+stage+'-review.png')});await b.click();await d.waitFor({state:'hidden'});await page.getByRole('status').filter({hasText:'本次审阅'}).waitFor()}
 stage='bind-session';await page.goto(info.url);await page.getByText('Knowledge Lite',{exact:true}).waitFor();await page.getByText('Default workspace',{exact:true}).first().waitFor({timeout:20000});await page.getByText('Knowledge Lite',{exact:true}).click();await page.waitForTimeout(1400)
 if(!await page.getByRole('button',{name:'在当前会话启用知识库'}).isVisible()){await page.getByText('New Session',{exact:true}).first().click();await page.waitForTimeout(1000);await page.getByText('Knowledge Lite',{exact:true}).click()}
 await page.getByRole('button',{name:'在当前会话启用知识库'}).click();await page.getByRole('button',{name:'创建第一个知识库'}).waitFor()
 const bound=await facts();assert.equal(bound.capabilities.kcParity,true);assert.equal(bound.capabilities.kcDirectory,true)
 await page.getByRole('button',{name:'创建第一个知识库'}).click();await page.getByLabel('知识库名称').fill('KC 原生同目录合成验收');await page.getByRole('button',{name:'创建',exact:true}).click()
 await page.getByText('还没有已登记的文档').waitFor()
 assert.equal((await facts()).vault.kcCanonical,true)
 checks.push('native current session and genuine original init via user Create')
 stage='bind-existing';let d=await toolsDialog();await d.getByLabel('维护操作').selectOption('bind');await d.getByRole('button',{name:'选择本机目录'}).click()
 await d.getByText(root,{exact:true}).waitFor();await d.getByLabel('我确认打开所选知识库；获批改动将写回该目录').check()
 await d.getByRole('button',{name:'准备待审差异'}).click();await page.getByRole('dialog',{name:'审阅草稿'}).waitFor()
 assert.equal(sha(await readFile(join(root,'wiki','concepts','calibrator.md'))),sourceBefore)
 await review();assert.equal((await facts()).vault.kcBound,true)
 assert.equal(sha(await readFile(join(root,'wiki','concepts','calibrator.md'))),sourceBefore)
 checks.push('explicit trusted synthetic picker and reviewed bind to exact standalone KC physical directory; original unchanged')
 stage='source-follow';await page.getByRole('tab',{name:'Wiki'}).click();await page.getByRole('button',{name:'QA Calibrator',exact:true}).click();await page.getByRole('heading',{name:'QA Calibrator',exact:true}).waitFor()
 await page.locator('article.fm-article summary').filter({hasText:/^来源与关联$/}).click();await page.getByRole('button',{name:'核对来源',exact:true}).click();const source=page.getByRole('dialog',{name:'核对来源文件'});await source.getByText(rawBefore,{exact:true}).waitFor()
 const download=page.waitForEvent('download');await source.getByRole('button',{name:'下载此版本来源（SHA-256 校验）'}).click();const f=await download
 assert.equal(sha(await readFile(await f.path())),rawBefore)
 await page.screenshot({path:join(out,'native-kc-parity-source.png')});await source.getByRole('button',{name:'关闭',exact:true}).first().click()
 checks.push('original source relative path, checked original SHA and actual downloaded bytes')
 if(process.env.PAIR_NATIVE_QA_KC_REOPEN_ONLY==='YES'){
   await page.getByText('VIOLETRAIN calibration window is 2.35 mm.',{exact:false}).waitFor()
   checks.push('fresh native profile opens copied physical KC root, current corrected note and relative raw path')
 }else{
   stage='correction';d=await toolsDialog();await d.getByLabel('维护操作').selectOption('correct')
   await d.getByLabel('新的事实').fill('VIOLETRAIN calibration window is 2.35 mm.');await d.getByLabel('已过时的旧事实').fill('2.30 mm');await d.getByLabel('权威笔记（相对路径，例如 wiki/concepts/spec.md）').fill('wiki/concepts/calibrator.md')
   await d.getByRole('button',{name:'预览纠错方案'}).click();await d.getByText('操作结果',{exact:true}).waitFor()
   assert.equal(sha(await readFile(join(root,'wiki','concepts','calibrator.md'))),sourceBefore)
   await d.getByLabel('确认准备私有候选（未经单独审阅不发布）').check();await d.getByRole('button',{name:'准备待审差异'}).click()
   await page.getByRole('dialog',{name:'审阅草稿'}).waitFor();assert.equal(sha(await readFile(join(root,'wiki','concepts','calibrator.md'))),sourceBefore)
   await review();const text=await readFile(join(root,'wiki','concepts','calibrator.md'),'utf8')
   assert(text.includes('2.35 mm'));await page.getByText('VIOLETRAIN calibration window is 2.35 mm.',{exact:false}).waitFor();assert.equal(sha(await readFile(join(root,'raw','qa-raw.md'))),rawBefore)
   checks.push('actual original KC correction dry-run and private candidate; explicit human approval writes same physical directory and original raw SHA unchanged')
 }
 stage='graph';await page.getByRole('tab',{name:'关系图'}).click();await page.getByTitle('KC 离线关系图与 Wiki 阅读器').waitFor()
 await page.getByRole('button',{name:'导出 HTML',exact:true}).click();const gd=page.getByRole('dialog',{name:'导出当前授权知识库图谱'});await gd.waitFor()
 const download2=page.waitForEvent('download');await gd.getByRole('button',{name:'确认下载 HTML'}).click();const g=await download2;const graph=await readFile(await g.path(),'utf8');assert(graph.includes('QA Calibrator'))
 checks.push('actual native approved graph HTML export')
 assert.deepEqual(errors,[]);assert.deepEqual(external,[])
 const report={runtime:'native PAIR 625d, actual pinned KC, deterministic local model, isolated synthetic picker (not OS dialog)',checks,rawSha256:rawBefore,sourceBefore,sourceAfter:sha(await readFile(join(root,'wiki','concepts','calibrator.md'))),responses,errors,external}
 await writeFile(join(out,'native-kc-parity-receipt.json'),JSON.stringify(report,null,2));console.log(JSON.stringify(report))
}catch(e){const p=browser.contexts().flatMap(x=>x.pages())[0];if(p)await p.screenshot({path:join(out,'native-kc-parity-incomplete-'+stage+'.png')}).catch(()=>{});console.error(stage,e);throw e}finally{await browser.close()}
