// Maintainer-only source for the approved Windows icon B. No runtime/build
// dependency: use an already available Playwright module and Chrome binary.
//   node distribution/windows/pair-icon-source.mjs /path/to/playwright /path/to/chrome /new/output.ico
// Tested on macOS arm64, Playwright 1.61.1 + Chrome 159.0.8154.113. Re-render
// every target at native pixels, never resize the largest frame. Review any
// new renderer's byte changes before replacing the committed asset.
// Target-size union: https://learn.microsoft.com/en-us/windows/apps/design/style/iconography/app-icon-construction
// Preserve the original approved 128 px frame alongside standard sizes.
import assert from 'node:assert/strict'
import {createHash} from 'node:crypto'
import {mkdtemp,readFile,writeFile,rm} from 'node:fs/promises'
import {tmpdir} from 'node:os'
import {isAbsolute,join} from 'node:path'
import {createRequire} from 'node:module'
import {pathToFileURL} from 'node:url'

const [playwright,chrome,out,...extra]=process.argv.slice(2)
assert(!extra.length&&[playwright,chrome,out].every(p=>p&&isAbsolute(p)),'Provide absolute Playwright module, Chrome executable, new ICO output')
const {chromium}=createRequire(import.meta.url)(playwright)
const sizes=[16,20,24,30,32,36,40,48,60,64,72,80,96,128,256]
const sha=b=>createHash('sha256').update(b).digest('hex')
const logo=await readFile(new URL('../../plugins/brand/assets/pair-first-icon.png',import.meta.url))
assert.equal(sha(logo),'9382912ebc6a7205a41c7c79a228575da8c75f30dc6e696318e6d36eeab6a6f7','Approved PAIR mark changed; review icon design first')
const html=`<!doctype html><html><head><meta charset="utf-8"><style>
*{box-sizing:border-box}html,body{margin:0;background:transparent;width:100%;height:100%}body{display:flex;align-items:center;justify-content:center}.plate{width:90vmin;height:90vmin;border-radius:20%;display:flex;align-items:center;justify-content:center;overflow:hidden;background:linear-gradient(150deg,#ffffff,#f2f4f3);border:max(1px,.9vmin) solid #d8dfdc;box-shadow:0 2.5vmin 6vmin #00180d21}.plate img{width:81%;height:auto;display:block}
</style></head><body><div class="plate"><img alt="PAIR" src="brand.png"></div></body></html>
`
const scratch=await mkdtemp(join(tmpdir(),'pair-icon-'));let browser
try{
 await writeFile(join(scratch,'brand.png'),logo,{flag:'wx'})
 await writeFile(join(scratch,'icon-b.html'),html,{flag:'wx'})
 browser=await chromium.launch({executablePath:chrome,headless:true,args:['--disable-gpu']})
 const header=Buffer.alloc(6+16*sizes.length);header.writeUInt16LE(1,2);header.writeUInt16LE(sizes.length,4)
 const frames=[];let offset=header.length
 for(const [i,s] of sizes.entries()){
  const page=await browser.newPage({viewport:{width:s,height:s},deviceScaleFactor:1})
  let png
  try{
   await page.goto(pathToFileURL(join(scratch,'icon-b.html')).href)
   await page.evaluate(()=>document.querySelector('img').decode())
   png=await page.screenshot({omitBackground:true})
  } finally {await page.close()}
  assert.equal(png.subarray(0,8).toString('hex'),'89504e470d0a1a0a')
  assert.equal(png.readUInt32BE(16),s);assert.equal(png.readUInt32BE(20),s)
  assert.equal(png[24],8);assert.equal(png[25],6) // PNG RGBA 8-bit channels
  const row=6+16*i;header[row]=header[row+1]=s%256
  header.writeUInt16LE(1,row+4);header.writeUInt16LE(32,row+6)
  header.writeUInt32LE(png.length,row+8);header.writeUInt32LE(offset,row+12)
  offset+=png.length;frames.push(png)
 }
 const ico=Buffer.concat([header,...frames])
 await writeFile(out,ico,{flag:'wx'})
 console.log(JSON.stringify({frames:sizes,bytes:ico.length,sha256:sha(ico),chrome:browser.version()}))
} finally {if(browser)await browser.close();await rm(scratch,{recursive:true,force:true})}
