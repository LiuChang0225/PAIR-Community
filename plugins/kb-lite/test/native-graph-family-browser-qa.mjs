// Native release-host graph acceptance. Never point at an installed or personal profile.
// Prepare a disposable native-qa-launch.mjs job with one synthetic library, then run
// PAIR_NATIVE_QA_DISPOSABLE=YES node test/native-graph-family-browser-qa.mjs <job> <fixture-label>.
import assert from 'node:assert/strict'
import {readFile,writeFile,realpath,mkdir} from 'node:fs/promises'
import {join,dirname,basename,isAbsolute} from 'node:path'
import {pathToFileURL,fileURLToPath} from 'node:url'
import {createHash} from 'node:crypto'

assert.equal(process.env.PAIR_NATIVE_QA_DISPOSABLE,'YES')
const job=await realpath(process.argv[2]),label=process.argv[3]||'图谱体验验收'
assert.equal(dirname(job),await realpath(fileURLToPath(new URL('../.lab',import.meta.url))))
assert.ok(basename(job).startsWith('native-full-shell-'))
const info=JSON.parse(await readFile(join(job,'qa-origin.private.json'),'utf8'))
assert.equal(info.job,job);assert.equal(new URL(info.origin).hostname,'127.0.0.1');assert.equal(new URL(info.url).origin,info.origin)
const pw=process.env.PAIR_TEST_PLAYWRIGHT_ENTRY,bin=process.env.PAIR_TEST_CHROMIUM
assert.ok(isAbsolute(pw||'')&&isAbsolute(bin||''))
const {chromium}=await import(pathToFileURL(pw));const browser=await chromium.launch({headless:true,executablePath:bin,args:['--disable-background-networking','--disable-sync','--no-first-run']})
const out=join(job,'graph-family-proof');await mkdir(out,{recursive:true})
const errors=[],external=[],receipts=[]
try {
  const ctx=await browser.newContext({viewport:{width:1440,height:900},colorScheme:'light',locale:'en-US'})
  const page=await ctx.newPage();page.setDefaultTimeout(15000)
  page.on('pageerror',e=>errors.push(e.message))
  await ctx.route('**/*',r=>{
    const u=new URL(r.request().url());if(u.origin===info.origin||['blob:','data:'].includes(u.protocol))return r.continue()
    external.push(u.hostname);return r.abort()
  })
  const btn=name=>page.getByRole('button',{name,exact:true}),q=s=>page.frameLocator('iframe.kb-frame').locator(s)
  const shot=name=>page.screenshot({path:join(out,name+'.png'),animations:'disabled'})
  await page.goto(info.url);await btn('Knowledge Lite').click()
  const select=page.getByRole('combobox',{name:'当前知识库'}),scope=btn('在此工作区管理知识库'),bind=btn('在当前会话启用知识库')
  await select.or(scope).or(bind).first().waitFor()
  if(await scope.isVisible()){const workspaces=page.locator('section.kb-main select').first();await workspaces.selectOption({label:'default-workspace'});await scope.click()}
  else if(await bind.isVisible())await bind.click()
  await select.waitFor();await select.selectOption({label})
  await page.getByRole('tab',{name:'关系图'}).click();await q('#btn-mode-2d.active').waitFor()
  if(await q('#onboarding-card').isVisible())await q('#btn-dismiss-onboarding').click()
  await q('#btn-toggle-sample').click();await q('#sample-mode-banner.visible').waitFor()
  if(await q('#right-drawer:not(.collapsed)').isVisible())await q('#btn-close-drawer').click()
  const root=q('html'),epoch=await root.evaluate(()=>performance.timeOrigin)
  const mode=async(choice,scheme)=>{
    await btn('Settings').click();await btn(choice).click();await btn('Close').click()
    await q('html[data-theme="'+scheme+'"]').waitFor()
    assert.equal(await root.evaluate(()=>performance.timeOrigin),epoch)
  }
  const measure=async(name)=>{
    const r=await root.evaluate(()=>({scheme:document.documentElement.dataset.theme,canvas:getComputedStyle(document.documentElement).getPropertyValue('--bg-canvas').trim(),toolbar:getComputedStyle(document.querySelector('#top-bar')).backgroundColor,selected:document.querySelector('#inspector-title').textContent,counts:document.querySelector('#visible-counts').textContent,mode3D:document.querySelector('#btn-mode-3d').classList.contains('active'),width:innerWidth}))
    receipts.push({name,...r});await shot(name)
  }
  await q('.pair-stats summary').click();await q('details[open] #controls-hint').waitFor();await q('.pair-stats summary').click()
  await mode('Light','light');await measure('light-2d')
  await q('#search-input').fill('Cloud SQL for PostgreSQL');await q('#search-results > *').filter({hasText:'Cloud SQL for PostgreSQL'}).first().click()
  await q('#inspector-title').filter({hasText:'Cloud SQL for PostgreSQL'}).waitFor();assert.ok((await q('#inspector-markdown').innerText()).length>50)
  await q('#btn-hop-2').click();await q('#btn-hop-2[aria-pressed=true]').waitFor()
  await q('#btn-isolate-node').click();await q('#btn-mode-3d').click();await q('#btn-mode-3d[aria-pressed=true]').waitFor();await measure('light-3d-reader')
  await mode('Dark','dark');await q('#inspector-title').filter({hasText:'Cloud SQL for PostgreSQL'}).waitFor();await q('#btn-mode-3d[aria-pressed=true]').waitFor();await measure('dark-3d-reader')
  await q('#btn-mode-2d').click();await q('#btn-scope-global').click();await q('#btn-toggle-filters').click()
  await q('#chk-orphans').uncheck();await q('#chk-orphans').check();await q('#slider-label-lod').press('Home');await q('#val-label-lod').filter({hasText:'0%'}).waitFor();await q('#slider-label-lod').press('End');await q('#btn-toggle-filters').click()
  // With the native 2D simulation frozen, compare actual rendered label pixels:
  // opening a different materialized view must not be the reason zoom appears to work.
  await q('#btn-toggle-filters').click();await q('#chk-freeze').check();await q('#btn-toggle-filters').click()
  await q('#btn-reset-camera').click()
  const stage=await q('#gl-canvas').boundingBox();await page.mouse.move(stage.x+stage.width*.34,stage.y+stage.height*.61)
  const labelPixels=()=>q('#hud-canvas').evaluate(el=>{
    const bytes=el.getContext('2d').getImageData(0,0,el.width,el.height).data
    let sum=2166136261;for(let i=3;i<bytes.length;i+=16)sum=Math.imul(sum^bytes[i],16777619)
    return sum>>>0
  })
  const until=async fn=>{for(let i=0;i<24;i++){if(await fn())return;await page.waitForTimeout(50)}throw Error('native graph projection did not change')}
  // Wait for two consecutive stable frames before testing the wheel.
  let prev=await labelPixels();await until(async()=>{const cur=await labelPixels(),stable=cur===prev;prev=cur;return stable})
  const beforeZoom=prev;await page.mouse.wheel(0,-360);await until(async()=>await labelPixels()!==beforeZoom)
  const zoomed=await labelPixels();await q('#btn-reset-camera').click();await until(async()=>await labelPixels()!==zoomed)
  await q('#btn-mode-search').click();await q('#fed-search-input').fill('BigQuery Partitioning and Clustering');const hit=q('.fed-card-title').filter({hasText:/BigQuery Partitioning and Clustering/i}).first()
  await hit.waitFor();await measure('dark-search');await hit.click();await q('#inspector-markdown').filter({hasText:/partition/i}).waitFor()
  await page.setViewportSize({width:640,height:900});await q('#btn-hop-1').click();await q('#btn-hop-1[aria-pressed=true]').waitFor();await q('#sample-mode-banner.visible').waitFor();await measure('compact-reader')
  await page.setViewportSize({width:1440,height:900});await page.emulateMedia({colorScheme:'dark'});await mode('System','dark')
  await page.emulateMedia({colorScheme:'light'});await q('html[data-theme="light"]').waitFor();assert.equal(await root.evaluate(()=>performance.timeOrigin),epoch);await q('#inspector-title').filter({hasText:'BigQuery Partitioning and Clustering'}).waitFor();await measure('system-light-retained')
  await btn('导出 HTML').click();const dialog=page.getByRole('dialog',{name:'导出当前授权知识库图谱'})
  await dialog.waitFor();assert.match(await dialog.innerText(),/样例/)
  const next=page.waitForEvent('download');await dialog.getByRole('button',{name:'确认下载 HTML'}).click()
  const file=join(out,'synthetic-confirmed-export.html');await (await next).saveAs(file)
  const offline=await browser.newPage({viewport:{width:1200,height:800}})
  offline.on('pageerror',e=>errors.push(e.message));await offline.route(/^https?:/,r=>{external.push(new URL(r.request().url()).hostname);return r.abort()})
  await offline.goto(pathToFileURL(file).href);await offline.locator('#btn-toggle-theme').click();await offline.locator('html[data-theme="dark"]').waitFor()
  await offline.locator('#btn-toggle-sample').click();await offline.locator('#sample-mode-banner.visible').waitFor();await offline.locator('#btn-return-my-vault').click();await offline.locator('#sample-mode-banner').waitFor({state:'hidden'});await offline.close()
  assert.equal(await page.locator('iframe.kb-frame').getAttribute('sandbox'),'allow-scripts');assert.deepEqual(errors,[]);assert.deepEqual(external,[])
  const bytes=await readFile(file)
  await writeFile(join(out,'receipt.json'),JSON.stringify({scope:'Mac native PAIR, synthetic library plus KC public sample',receipts,errors,external,zoom:{frozen2DBefore:beforeZoom,afterWheel:zoomed},downloadBytes:bytes.length,downloadSha256:createHash('sha256').update(bytes).digest('hex')},null,2)+'\n')
  console.log('Graph family journey passed: 6 native states, actual offline export; no external requests or page errors.')
}finally{await browser.close()}
