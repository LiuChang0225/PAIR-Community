// Opt-in: actual RC4 browser + Cordis guest. Never operates on an existing user's profile.
import assert from 'node:assert/strict'
import { readFile, realpath, writeFile } from 'node:fs/promises'
import { basename, dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { createRequire } from 'node:module'

const base=await realpath(fileURLToPath(new URL('../.lab/',import.meta.url)))
const job=await realpath(process.argv[2])
assert.equal(process.env.PAIR_NATIVE_QA_DISPOSABLE,'YES')
assert.equal(dirname(job),base)
assert.match(basename(job),/^native-full-shell-/)
const {url}=JSON.parse(await readFile(join(job,'qa-origin.private.json'),'utf8'))
const origin=new URL(url).origin
assert.equal(new URL(url).hostname,'127.0.0.1')
const {chromium}=createRequire(import.meta.url)(process.env.PAIR_TEST_PLAYWRIGHT_ENTRY||'playwright')
const browser=await chromium.launch({
  headless:true,...(process.env.PAIR_TEST_CHROMIUM?{executablePath:process.env.PAIR_TEST_CHROMIUM}:{}),
  args:['--disable-background-networking','--disable-sync','--no-first-run'],
})
try{
  const context=await browser.newContext({locale:'en-US',viewport:{width:1440,height:900},serviceWorkers:'block'})
  await context.route('**/*',route=>{
    const u=new URL(route.request().url())
    return u.origin===origin||['blob:','data:'].includes(u.protocol)?route.continue():route.abort()
  })
  const page=await context.newPage(),errors=[]
  page.on('pageerror',e=>errors.push(e.name+': '+e.message))
  page.setDefaultTimeout(15000)
  await page.goto(url)
  const sidebar=page.locator('[data-slot="sidebar"]').first()
  const footer=sidebar.locator('[data-slot="sidebar.footer.action"]').getByRole('button',{name:/^(Knowledge Lite|知识库 Lite)$/})
  const settings=sidebar.locator('[data-slot="sidebar.settings"]').getByRole('button',{name:/^(Settings|设置)$/})
  const panel=page.locator('section.kb-main[aria-label="知识库 Lite"]')
  const waitActive=active=>page.waitForFunction(want=>document.querySelector('button.pairKbLiteFooter')?.getAttribute('aria-current')===(want?'page':null),active)
  await footer.waitFor();await settings.waitFor()
  const label=await footer.getAttribute('aria-label')
  assert.equal(await sidebar.getByRole('button',{name:label,exact:true}).count(),1)
  const wide=await footer.boundingBox(),set=await settings.boundingBox()
  assert.ok(wide&&set&&wide.y+wide.height<=set.y+1,'footer precedes actual Settings button')
  assert.ok(Math.abs(wide.x-set.x)<5,'buttons share left edge')
  // Leave unrelated Cordis footer controls room if their plugin has pending work.
  // This checks layout using an additional synthetic seat occupant, not a mocked KB entry.
  const stacksPeer=await footer.evaluate(button=>{
    const slot=button.closest('[data-slot="sidebar.footer.action"]'),peer=document.createElement('button')
    peer.textContent='Synthetic peer';peer.style.cssText='display:block;width:100%;height:32px;flex:none'
    slot.prepend(peer)
    try{return peer.getBoundingClientRect().bottom<=button.getBoundingClientRect().top+1}
    finally{peer.remove()}
  })
  assert.equal(stacksPeer,true)
  const more=sidebar.getByRole('button',{name:/^(More|更多)$/}).first()
  if(await more.count()){
    await more.click();assert.equal(await page.getByRole('menuitem',{name:label,exact:true}).count(),0)
    await page.keyboard.press('Escape')
  }
  assert.equal(await footer.getAttribute('data-wide'),'true')
  assert.equal(await footer.getAttribute('aria-current'),null)
  await footer.click();await panel.waitFor();await waitActive(true)
  assert.equal(await panel.count(),1)
  await page.screenshot({path:join(job,'library-footer-wide.png')})
  // Use another navigation entry in the actual host. Merely opening Settings shows
  // a modal and intentionally does not deselect the underlying global panel.
  const other=sidebar.locator('nav button[aria-label="Plugins"], nav button[aria-label="插件"]').first()
  await other.click();await waitActive(false);await panel.waitFor({state:'hidden'})
  await footer.focus();await page.keyboard.press('Enter');await panel.waitFor();await waitActive(true)
  const toggle=sidebar.getByRole('button',{name:/^(Collapse sidebar|收起侧边栏)$/}).first()
  await toggle.click()
  const railButton=sidebar.locator('button.pairKbLiteFooter[data-wide="false"]')
  await railButton.waitFor({state:'attached'})
  assert.equal(await railButton.getAttribute('aria-label'),label)
  assert.equal(await railButton.getAttribute('title'),label)
  assert.equal(await railButton.innerText(),'')
  await page.waitForFunction(()=>!document.querySelector('[data-sidebar-animating]'))
  const rail=await railButton.boundingBox()
  if(rail&&rail.width>0){
    assert.ok(rail.width<=40&&rail.height>=32)
    await other.click();await waitActive(false)
    await railButton.focus();await page.keyboard.press('Space');await waitActive(true);await panel.waitFor()
    await page.screenshot({path:join(job,'library-footer-rail.png')})
  }
  assert.deepEqual(errors,[])
  const result={singleEntry:true,stacksPeer,wide,settings:set,accessibleName:label,selectedAfterClick:true,
    deselectedAfterLeaving:true,openedWithEnter:true,rail,compactTooltip:true,errors}
  await writeFile(join(job,'library-footer-receipt.json'),JSON.stringify(result,null,2))
  console.log(JSON.stringify(result))
}finally{await browser.close()}
