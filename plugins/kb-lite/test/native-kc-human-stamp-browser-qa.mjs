// Native explicit user reads complete exact original OKF note, stock human
// stamp staged then separate approval against bound synthetic physical vault.
import {readFile,writeFile,realpath,mkdir} from 'node:fs/promises'
import {join,dirname,basename,isAbsolute} from 'node:path'
import {fileURLToPath,pathToFileURL} from 'node:url'
import {createHash} from 'node:crypto'
import assert from 'node:assert/strict'
if(process.env.PAIR_NATIVE_QA_DISPOSABLE!=='YES'||process.env.PAIR_NATIVE_QA_KC_STAMP!=='YES')throw Error('DISPOSABLE_HUMAN_STAMP_REQUIRED')
const lab=fileURLToPath(new URL('../.lab/',import.meta.url)),job=await realpath(process.argv[2]??'');assert(dirname(job)===await realpath(lab)&&basename(job).startsWith('native-full-shell-'))
const info=JSON.parse(await readFile(join(job,'qa-origin.private.json'),'utf8'));assert(info.job===job&&new URL(info.origin).hostname==='127.0.0.1')
const out=join(job,'browser-proof');await mkdir(out,{recursive:true})
const sha=b=>createHash('sha256').update(b).digest('hex')
const root=join(job,'fixture-kc-original'),rel='wiki/concepts/calibrator.md',initial=await readFile(join(root,rel)),raw=sha(await readFile(join(root,'raw/qa-raw.md')))
const pw=process.env.PAIR_TEST_PLAYWRIGHT_ENTRY,chrome=process.env.PAIR_TEST_CHROMIUM;assert(isAbsolute(pw)&&isAbsolute(chrome))
const {chromium}=await import(pathToFileURL(pw).href),browser=await chromium.launch({headless:true,executablePath:chrome,args:['--disable-background-networking','--disable-sync','--no-first-run']})
const checks=[],responses=[],errors=[],external=[];let page
try{
 page=await browser.newPage({viewport:{width:1440,height:900}});page.setDefaultTimeout(25000);page.on('pageerror',e=>errors.push(e.message));page.on('response',r=>{const u=new URL(r.url());if(u.pathname.includes('pair-kc'))responses.push([u.pathname,r.status()])})
 await page.route('**/*',r=>{const u=new URL(r.request().url());if(u.origin===info.origin||['blob:','data:'].includes(u.protocol))return r.continue();external.push(u.hostname);return r.abort()})
 await page.goto(info.url);await page.getByText('Default workspace',{exact:true}).first().waitFor();await page.getByText('New Session',{exact:true}).first().click();await page.waitForTimeout(1000);await page.getByText('Knowledge Lite',{exact:true}).click()
 await page.getByRole('button',{name:'在当前会话启用知识库'}).or(page.getByLabel('当前知识库')).first().waitFor();if(await page.getByRole('button',{name:'在当前会话启用知识库'}).isVisible())await page.getByRole('button',{name:'在当前会话启用知识库'}).click()
 await page.getByLabel('当前知识库').selectOption({label:'KC 原版共享合成库'})
 await page.getByText('库管理',{exact:false}).first().click();await page.getByRole('button',{name:'更多工具',exact:true}).click();await page.getByRole('button',{name:'维护知识库'}).click()
 const d=page.getByRole('dialog',{name:'维护知识库'});await d.getByLabel('维护操作').selectOption('human-stamp');await d.getByLabel('要核对的笔记（库内相对路径）').fill(rel)
 const prepare=d.getByRole('button',{name:'准备待审差异'});assert.equal(await prepare.isEnabled(),false)
 await d.getByRole('button',{name:'读取并核对完整笔记'}).click();await d.getByRole('heading',{name:'本次人工核对的精确笔记'}).waitFor();await d.getByText('SHA-256 '+sha(initial),{exact:true}).waitFor();assert.match(await d.innerText(),/VIOLETRAIN calibration window is 2\.30 mm/);await page.screenshot({path:join(out,'native-okf-human-exact-read.png')})
 await d.getByLabel(/我已亲自核对上述完整精确笔记/).check();await prepare.click();const review=page.getByRole('dialog',{name:'审阅草稿'});await review.getByRole('button',{name:'批准这批改动'}).waitFor();await page.waitForFunction(()=>[...document.querySelectorAll('button')].some(b=>b.textContent.trim()==='批准这批改动'&&!b.disabled));assert.equal(sha(await readFile(join(root,rel))),sha(initial))
 await page.screenshot({path:join(out,'native-okf-human-exact-review.png')});await review.getByRole('button',{name:'批准这批改动'}).click();await review.waitFor({state:'hidden'});await page.getByRole('status').filter({hasText:'本次审阅'}).waitFor()
 const final=await readFile(join(root,rel),'utf8');assert.notEqual(sha(final),sha(initial));assert.match(final,/verified:/);assert.match(final,/human:fixture-owner|human:pair-owner-/);assert.match(final,/VIOLETRAIN calibration window is 2\.30 mm/);assert.equal(final.split('---').slice(2).join('---'),initial.toString().split('---').slice(2).join('---'));assert.equal(sha(await readFile(join(root,'raw/qa-raw.md'))),raw)
 checks.push('actual native user complete exact note and stock original OKF human stamp private draft, separately reviewed publication same physical root; body and original raw unchanged')
 assert.deepEqual(errors,[]);assert.deepEqual(external,[]);const r={checks,noteBefore:sha(initial),noteAfter:sha(final),raw,responses,errors,external};await writeFile(join(out,'native-kc-human-stamp-receipt.json'),JSON.stringify(r,null,2));console.log(JSON.stringify(r))
}catch(e){if(page)await page.screenshot({path:join(out,'native-kc-human-stamp-incomplete.png')}).catch(()=>{});console.error(e);throw e}finally{await browser.close()}
