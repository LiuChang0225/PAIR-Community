import {readFileSync} from 'node:fs'
import {createRequire} from 'node:module'
import assert from 'node:assert/strict'
const {chromium} = createRequire(import.meta.url)(process.env.PLAYWRIGHT_DIR)
const url=readFileSync("host.log","utf8").match(/http:\/\/127\.0\.0\.1:\d+\/\?token=[\w-]+/)?.[0]
assert(url,"Mac ordinary Web failed to start")
const origin=new URL(url).origin
const browser = await chromium.launch({headless:true})
const page=await browser.newPage({viewport:{width:1380,height:920},locale:'zh-CN',colorScheme:"light",deviceScaleFactor:1})
let events=[], errors=[]
await page.route("**/*",route=>{const u=new URL(route.request().url());return u.origin===origin || u.protocol==='data:'||u.protocol==='blob:'?route.continue():route.abort()})
page.on('pageerror',e=>errors.push(e.name))
page.on('request',r=>{const path=new URL(r.url()).pathname;if(path.includes('pair-skills'))events.push([r.method(),path])})
page.setDefaultTimeout(7000)
const snap=async filename=>{await page.evaluate(()=>document.fonts.ready);await page.screenshot({path:filename+".png",animations:"disabled"})}
assert.equal(process.env.PAIR_SCRATCH_MARKETPLACE, '1', 'Use verify-mac.sh in an empty workspace')
try {
 await page.goto(url,{waitUntil:"domcontentloaded"})
 const nav=page.getByRole("button",{name:/研发技能|Engineering skills/i}).first()
 await nav.click()
 const cards=page.locator("button[data-content-id]")
 await cards.first().waitFor()
 console.log("cards "+await cards.count(),"errors:"+errors.length)
 await snap("candidate")
 await (await import('./check.mjs')).test({page,snap,events,errors,cards})
} catch(e) {
 console.error(e.name, e.message.replaceAll(/token=[^\s'"]+/g,'[redacted]').slice(0,500))
 process.exitCode=1
} finally { await browser.close() }
