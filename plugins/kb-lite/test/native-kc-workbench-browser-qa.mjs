// Supplement to the native KC parity browser journey. Run only on an isolated
// complete synthetic PAIR job explicitly reserved for this test, never a user
// profile or the other team's currently running acceptance job.
import {readFile,writeFile,realpath,mkdir} from 'node:fs/promises'
import {join,dirname,isAbsolute,basename} from 'node:path'
import {fileURLToPath,pathToFileURL} from 'node:url'
import {createHash} from 'node:crypto'
import assert from 'node:assert/strict'
if(process.env.PAIR_NATIVE_QA_DISPOSABLE!=='YES'||process.env.PAIR_NATIVE_QA_KC_WORKBENCH!=='YES')throw Error('DISPOSABLE_NATIVE_WORKBENCH_REQUIRED')
const lab=fileURLToPath(new URL('../.lab/',import.meta.url)),job=await realpath(process.argv[2]??'')
if(dirname(job)!==await realpath(lab)||!basename(job).startsWith('native-full-shell-'))throw Error('DISPOSABLE_NATIVE_QA_JOB_REQUIRED')
const info=JSON.parse(await readFile(join(job,'qa-origin.private.json'),'utf8'))
assert(info.job===job&&new URL(info.origin).hostname==='127.0.0.1'&&new URL(info.url).origin===info.origin)
const out=join(job,'browser-proof'),root=join(job,'fixture-kc-original'),notePath=join(root,'wiki','concepts','calibrator.md'),rawPath=join(root,'raw','qa-raw.md')
await mkdir(out,{recursive:true});const sha=b=>createHash('sha256').update(b).digest('hex'),rawBefore=sha(await readFile(rawPath)),noteBefore=await readFile(notePath,'utf8')
assert.match(noteBefore,/VIOLETRAIN calibration window is 2\.35 mm\./,'Only the designated already approved synthetic fixture is eligible')
const pw=process.env.PAIR_TEST_PLAYWRIGHT_ENTRY,binary=process.env.PAIR_TEST_CHROMIUM;assert(isAbsolute(pw)&&isAbsolute(binary))
const {chromium}=await import(pathToFileURL(pw).href),browser=await chromium.launch({headless:true,executablePath:binary,args:['--disable-background-networking','--disable-sync','--no-first-run']})
const checks=[],errors=[],external=[],responses=[];let stage='entry',page
const observe=p=>{p.on('pageerror',e=>errors.push(e.message));p.on('response',r=>{const u=new URL(r.url());if(u.pathname.includes('pair-kc'))responses.push([u.pathname,r.status()])})}
try{
 page=await browser.newPage({viewport:{width:1440,height:900},acceptDownloads:true});page.setDefaultTimeout(16000);observe(page)
 await page.route('**/*',r=>{const u=new URL(r.request().url());if(u.origin===info.origin||['blob:','data:'].includes(u.protocol))return r.continue();external.push(u.protocol);return r.abort()})
 const facts=()=>page.evaluate(async()=>await(await fetch('/api/pair-kc/v1/state')).json())
 const graphFrame=()=>page.frameLocator('iframe.kb-frame'),openGraph=async()=>{await page.getByRole('tab',{name:'关系图'}).click();await page.getByTitle('KC 离线关系图与 Wiki 阅读器').waitFor()}
 const inspect=async(marker)=>{const g=graphFrame(),search=g.locator('#btn-mode-search');if(!(await search.getAttribute('class')||'').includes('active'))await search.click();await g.locator('#fed-search-input').fill('QA Calibrator');await g.locator('.fed-card-title').filter({hasText:'QA Calibrator'}).first().click();await g.locator('#inspector-markdown').filter({hasText:marker}).waitFor({timeout:12000})}
 const toolsDialog=async()=>{const main=page.locator('section[aria-label="知识库 Lite"]').first();await main.getByText('库管理',{exact:false}).first().click();await page.getByRole('button',{name:'更多工具',exact:true}).click();await main.getByRole('button',{name:'维护知识库'}).click();const d=page.getByRole('dialog',{name:'维护知识库'});await d.getByText('KC 1.4.7',{exact:true}).waitFor();return d}
 await page.goto(info.url);await page.getByText('Knowledge Lite',{exact:true}).waitFor();await page.getByText('Knowledge Lite',{exact:true}).click();await page.waitForTimeout(500)
 if(await page.getByRole('button',{name:'在当前会话启用知识库'}).isVisible())await page.getByRole('button',{name:'在当前会话启用知识库'}).click()
 await page.getByRole('combobox',{name:'当前知识库'}).waitFor()
 let initial=await facts();assert.equal(initial.capabilities.kcParity,true)
 if(!initial.selectedVaultId){const existing=initial.catalog?.find(x=>x.label==='KC 原生同目录合成验收');assert(existing,'Synthetic library from the base journey must exist');await page.getByRole('combobox',{name:'当前知识库'}).selectOption(existing.id);await page.waitForFunction(async()=>!!(await(await fetch('/api/pair-kc/v1/state')).json()).selectedVaultId);initial=await facts()}
 assert.equal(initial.vault.kcCanonical,true);assert.equal(initial.vault.kcBound,true);assert.equal(initial.vault.label,'KC 原生同目录合成验收')
 stage='native sample and export';await openGraph();await inspect('2.35 mm');await graphFrame().locator('#btn-toggle-sample').click();await graphFrame().locator('#sample-mode-banner').waitFor({state:'visible'})
 const exportButton=page.getByRole('button',{name:'导出 HTML',exact:true});await exportButton.click();const gd=page.getByRole('dialog',{name:'导出当前授权知识库图谱'});await gd.waitFor();assert.match(await gd.innerText(),/并非当前切换查看的样例/)
 const dp=page.waitForEvent('download');await gd.getByRole('button',{name:'确认下载 HTML'}).click();const downloaded=await dp,bytes=await readFile(await downloaded.path()),exportPath=join(out,'native-workbench-synthetic-export.html');assert.match(bytes.toString('utf8'),/QA Calibrator/);await writeFile(exportPath,bytes,{mode:0o600});assert.equal(sha(await readFile(exportPath)),sha(bytes));checks.push('actual native user-confirmed export includes current library even when sample viewed')
 stage='standalone actual download';const offline=await browser.newPage({viewport:{width:1360,height:870}});observe(offline);await offline.route(/^https?:/i,r=>{external.push(r.request().url().split(':')[0]);return r.abort()})
 await offline.goto(pathToFileURL(exportPath).href);await offline.locator('#btn-mode-search').click();await offline.locator('#fed-search-input').fill('QA Calibrator');await offline.locator('.fed-card-title').filter({hasText:'QA Calibrator'}).first().click();await offline.locator('#inspector-markdown').filter({hasText:'2.35 mm'}).waitFor();await offline.locator('#btn-toggle-sample').click();await offline.locator('#sample-mode-banner').waitFor({state:'visible'});await offline.locator('#btn-return-my-vault').click();await offline.locator('#sample-mode-banner').waitFor({state:'hidden'});await offline.close();checks.push('same downloaded bytes open as a standalone offline Chrome file and sample/reader work')
 stage='live approval from mounted graph';await graphFrame().locator('#btn-return-my-vault').click();await graphFrame().locator('#sample-mode-banner').waitFor({state:'hidden'});await inspect('2.35 mm')
 const d=await toolsDialog();await d.getByLabel('维护操作').selectOption('correct');await d.getByLabel('新的事实').fill('VIOLETRAIN calibration window is 2.40 mm.');await d.getByLabel('已过时的旧事实').fill('2.35 mm');await d.getByLabel('权威笔记（相对路径，例如 wiki/concepts/spec.md）').fill('wiki/concepts/calibrator.md')
 await d.getByRole('button',{name:'预览纠错方案'}).click();await d.getByText('操作结果',{exact:true}).waitFor();assert.equal(await readFile(notePath,'utf8'),noteBefore)
 await d.getByLabel('确认准备私有候选（未经单独审阅不发布）').check();await d.getByRole('button',{name:'准备待审差异'}).click();const review=page.getByRole('dialog',{name:'审阅草稿'});await review.waitFor();assert.equal(await readFile(notePath,'utf8'),noteBefore)
 await page.waitForFunction(()=>[...document.querySelectorAll('button')].some(b=>b.textContent.trim()==='批准这批改动'&&!b.disabled));await review.getByRole('button',{name:'批准这批改动'}).click();await page.getByRole('status').filter({hasText:'本次审阅'}).waitFor()
 const after=await facts();assert.notEqual(after.vault.snapshotId,initial.vault.snapshotId);assert.match(await readFile(notePath,'utf8'),/2\.40 mm/);assert.equal(sha(await readFile(rawPath)),rawBefore)
 // No intervening manual graph-tab click: this must be refreshed automatically
 // if the existing GraphFrame supports live approved snapshot replacement.
 await page.getByTitle('KC 离线关系图与 Wiki 阅读器').waitFor({timeout:15000});await inspect('2.40 mm');checks.push('native approved snapshot changed while graph mounted; automatic live refresh displays new source without manual tab')
 stage='external surface revoke';await exportButton.click();await gd.waitFor()
 // A second trusted surface in the same synthetic native task may explicitly
 // close its library while this modal is visible. Use the actual normal peer
 // request contract, no fake DOM status or direct data manipulation.
 const retired=await page.evaluate(async()=>{const x=await(await fetch('/api/pair-kc/v1/state')).json(),s=x.scope;if(!x.vault||s.surface==='library-manager')throw Error('synthetic task binding absent');const ifScope=Object.fromEntries(['projectId','taskId','sessionId','grantGeneration','selectionEpoch'].map(k=>[k,s[k]]));const r=await fetch('/api/pair-kc/v1/revoke',{method:'POST',headers:{'Content-Type':'application/json','X-Pair-KC':'1'},body:JSON.stringify({ifScope,expectedVaultId:x.selectedVaultId})});return {status:r.status,value:await r.json()}});assert.equal(retired.status,200)
 await gd.waitFor({state:'hidden',timeout:10000});await page.getByTitle('KC 离线关系图与 Wiki 阅读器').waitFor({state:'detached',timeout:10000});assert.equal((await facts()).selectedVaultId,null);checks.push('explicit real same-task revoke clears prior graph and open export dialog')
 assert.deepEqual(errors,[]);assert.deepEqual(external,[])
 const receipt={runtime:'actual isolated native PAIR product, stock pinned KC, synthetic physical vault',checks,downloadSha256:sha(bytes),rawSha256:rawBefore,initialSnapshotId:initial.vault.snapshotId,finalSnapshotId:after.vault.snapshotId,responses,errors,external};await writeFile(join(out,'native-kc-workbench-receipt.json'),JSON.stringify(receipt,null,2));console.log(JSON.stringify(receipt))
}catch(error){if(page&&!page.isClosed())await page.screenshot({path:join(out,'native-kc-workbench-incomplete-'+stage.replace(/[^a-z0-9]+/gi,'-')+'.png')}).catch(()=>{});const report={stage,checks,errors,external,responses};await writeFile(join(out,'native-kc-workbench-incomplete.json'),JSON.stringify(report,null,2));console.error(JSON.stringify(report));throw error}finally{await browser.close()}
