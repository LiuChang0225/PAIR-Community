// Verify the two synthetic libraries produced by native-library-intake-browser-qa
// after native-qa-reopen has restarted the normally stopped, same on-disk profile.
import assert from 'node:assert/strict'
import {readFile,writeFile,realpath} from 'node:fs/promises'
import {join,dirname,basename} from 'node:path'
import {fileURLToPath,pathToFileURL} from 'node:url'
import {canonicalDigest,readCanonicalTree} from '../core/kc-parity-vault.mjs'
const job=await realpath(process.argv[2]),base=await realpath(fileURLToPath(new URL('../.lab',import.meta.url)))
assert.equal(process.env.PAIR_NATIVE_QA_DISPOSABLE,'YES');assert.equal(dirname(job),base);assert.match(basename(job),/^native-full-shell-/)
const get=async name=>JSON.parse(await readFile(join(job,name),'utf8')),old=await get('native-first-use-receipt.json'),stop=await get('before-reopen-exit-receipt.json')
assert.deepEqual(stop,{found:true,requestedStop:true,code:0,signal:null})
const info=await get('qa-origin.private.json');assert.equal(info.job,job);assert.equal(new URL(info.url).hostname,'127.0.0.1');assert.equal(new URL(info.url).origin,info.origin)
const {chromium}=await import(pathToFileURL(process.env.PAIR_TEST_PLAYWRIGHT_ENTRY)),browser=await chromium.launch({headless:true,executablePath:process.env.PAIR_TEST_CHROMIUM,args:['--disable-background-networking','--disable-sync','--no-first-run']})
try{
 const page=await browser.newPage({viewport:{width:1440,height:900},locale:'en-US'}),errors=[],external=[],verified=[]
 await page.route('**/*',r=>{const u=new URL(r.request().url());if(u.origin===info.origin||['blob:','data:','about:'].includes(u.protocol))return r.continue();external.push(u.hostname);return r.abort()})
 page.on('pageerror',e=>errors.push(e.name+': '+e.message));page.setDefaultTimeout(16000)
 await page.goto(info.url);await page.getByText('Default workspace',{exact:true}).first().waitFor();await page.locator('button.pairKbLiteFooter').click()
 const ws=page.getByLabel('可管理的 PAIR 工作区'),sess=page.getByRole('button',{name:'在当前会话启用知识库'}),select=page.getByLabel('当前知识库')
 await ws.or(sess).or(select).first().waitFor()
 if(await ws.isVisible()){await ws.selectOption({index:1});await page.getByRole('button',{name:'在此工作区管理知识库'}).click()}else if(await sess.isVisible())await sess.click()
 await select.waitFor()
 for(const label of ['Copy fixture','Bound fixture']){
  const expected=old.snapshots[label];await select.selectOption({label})
  await page.getByRole('tab',{name:'Wiki',exact:true}).click()
  await page.getByRole('button',{name:'QA Calibrator',exact:true}).click()
  await page.locator('.fm-article').getByText(/VIOLETRAIN calibration window is 2.30 mm/).waitFor()
  const x=await page.evaluate(async()=>await(await fetch('/api/pair-kc/v1/state')).json())
  assert.deepEqual({id:x.selectedVaultId,snapshot:x.vault.snapshotId,generation:x.vault.generation,bound:x.vault.kcBound},expected)
  assert.equal(x.catalog.length,2);await page.locator('article.fm-article summary').filter({hasText:/^来源与关联$/}).click();await page.getByRole('button',{name:'核对来源',exact:true}).click()
  const source=page.getByRole('dialog',{name:'核对来源文件'});await source.locator('pre').filter({hasText:'Synthetic source: engineering review 2.30 mm'}).waitFor()
  await source.locator('footer').getByRole('button',{name:'关闭',exact:true}).click();verified.push(label)
 }
 assert.equal(canonicalDigest(await readCanonicalTree(join(job,'fixture-kc-original'))),old.sourceDigest);assert.deepEqual(errors,[]);assert.deepEqual(external,[])
 const receipt={priorNormalExit:stop.code,verified,idsAndSnapshotGenerationsPreserved:true,readStoredWiki:true,readDeclaredOriginal:true,externalOriginalUnchanged:true,errors,external}
 await writeFile(join(job,'cold-first-use-receipt.json'),JSON.stringify(receipt,null,2));console.log(JSON.stringify(receipt))
}finally{await browser.close()}
