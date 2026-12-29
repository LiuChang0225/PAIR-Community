// Actual PAIR shell + Cordis manager + stock KC. The trusted directory service
// in this disposable fixture only selects fixture-kc-original, not an OS dialog.
import assert from 'node:assert/strict'
import {readFile,writeFile,realpath,readdir} from 'node:fs/promises'
import {join,dirname,basename} from 'node:path'
import {fileURLToPath} from 'node:url'
import {createRequire} from 'node:module'
import {canonicalDigest,readCanonicalTree} from '../core/kc-parity-vault.mjs'
const job=await realpath(process.argv[2]),base=await realpath(fileURLToPath(new URL('../.lab',import.meta.url)))
assert.equal(process.env.PAIR_NATIVE_QA_DISPOSABLE,'YES');assert.equal(dirname(job),base);assert.match(basename(job),/^native-full-shell-/)
const {url,origin}=JSON.parse(await readFile(join(job,'qa-origin.private.json'),'utf8'))
assert.equal(new URL(url).hostname,'127.0.0.1');assert.equal(new URL(url).origin,origin)
const source=join(job,'fixture-kc-original'),sourceDigest=canonicalDigest(await readCanonicalTree(source)),files=(await readCanonicalTree(source)).files.length
const browser=await createRequire(import.meta.url)('playwright').chromium.launch({headless:true,executablePath:process.env.PAIR_TEST_CHROMIUM,args:['--disable-background-networking','--disable-sync','--no-first-run']})
const page=await browser.newPage({viewport:{width:1440,height:900},locale:'en-US'}),errors=[],trace=[],checks=[]
const snapshot=x=>({id:x.selectedVaultId,snapshot:x.vault.snapshotId,generation:x.vault.generation,bound:x.vault.kcBound});const snapshots={}
let stage='open'
try{
 await page.route('**/*',route=>{const u=new URL(route.request().url());return u.origin===origin||['blob:','data:'].includes(u.protocol)?route.continue():route.abort()})
 page.on('pageerror',e=>errors.push(e.name+': '+e.message))
 page.on('response',r=>{const path=new URL(r.url()).pathname;if(path.includes('pair-kc/')&&r.status()>=400)trace.push([path,r.status()])})
 page.setDefaultTimeout(12000)
 await page.goto(url)
 await page.getByText('Default workspace',{exact:true}).first().waitFor()
 await page.locator('button.pairKbLiteFooter').click()
 const choose=page.getByLabel('可管理的 PAIR 工作区'),bind=page.getByRole('button',{name:'在当前会话启用知识库'}),first=page.getByRole('button',{name:'创建第一个知识库'})
 await choose.or(bind).or(first).first().waitFor()
 if(await choose.isVisible()){await choose.selectOption({index:1});await page.getByRole('button',{name:'在此工作区管理知识库'}).click()}else if(await bind.isVisible())await bind.click()
 await first.waitFor()
 const home=()=>page.locator('button.fm-home').click()
 const state=()=>page.evaluate(async()=>await(await fetch('/api/pair-kc/v1/state')).json())
 const intake=()=>page.getByRole('button',{name:'导入已有知识库'}).click()
 async function chooseLibrary(name,mode){
   await intake();const dialog=page.getByRole('dialog',{name:'导入已有知识库'})
   if(mode==='bind')await dialog.getByRole('radio',{name:/绑定原目录/}).check()
   await dialog.getByRole('button',{name:'选择本机文件夹'}).click()
   await dialog.getByLabel('知识库名称').fill(name);await dialog.getByLabel('允许读取所选目录，生成预览').check()
   await dialog.getByRole('button',{name:'预览知识库'}).click();await dialog.getByText('查看目录与文件变更').waitFor()
   return dialog
 }
 stage='cancel';let d=await chooseLibrary('Cancelled fixture','import')
 assert.equal((await state()).catalog.length,0);await d.getByRole('button',{name:'取消'}).click()
 assert.equal((await state()).catalog.length,0);checks.push('abandoned preview creates no catalog entry')
 stage='copy';d=await chooseLibrary('Copy fixture','import');await d.getByLabel('我已核对目录、变更和使用方式').check()
 await d.getByRole('button',{name:'确认导入副本'}).click();await page.getByRole('button',{name:'导入文件夹'}).waitFor()
 assert.equal((await state()).catalog.length,1);assert.equal((await state()).vault.kcBound,false)
 await home();const card=page.locator('.fm-library-card');await card.getByText('1 份原件 · 1 篇知识页').waitFor();await card.getByText('可查阅',{exact:true}).waitFor();assert.ok(Number.isFinite(Date.parse(await card.locator('time').getAttribute('datetime'))))
 assert.equal(await card.count(),1);const width=(await card.boundingBox()).width;assert(width<=290&&width>=200);checks.push('approved independent copy: one compact card, physical raw=1 and real Wiki page=1')
 await page.screenshot({path:join(job,'first-use-single.png')});await card.click()
 stage='folder';await page.getByRole('button',{name:'导入文件夹'}).click()
 d=page.getByRole('dialog',{name:'导入文件夹'});await d.getByRole('button',{name:'选择本机文件夹'}).click()
 await d.getByLabel('允许读取所选目录，生成预览').check();await d.getByRole('button',{name:'预览文件清单'}).click()
 d=page.getByRole('dialog',{name:'审阅草稿'});await d.getByText('本批 '+files+' 份原件，排除 0 项。',{exact:false}).waitFor()
 assert.equal((await state()).vault.generation,1);await d.getByRole('button',{name:'批准这批改动'}).click()
 await d.waitFor({state:'hidden'});await page.getByRole('status').filter({hasText:'本次审阅'}).waitFor();assert.equal((await state()).vault.generation,2)
 await page.getByRole('button',{name:'查看库内原件'}).click();await page.getByRole('button',{name:'库内其他文件',pressed:true}).waitFor();await page.getByText(/未登记原件 14 · 已登记 0/).waitFor();checks.push('approved directory originals immediately discoverable without inventing PAIR document versions');
 snapshots['Copy fixture']=snapshot(await state());await home();await card.getByText((files+1)+' 份原件 · 1 篇知识页').waitFor();checks.push('folder submitted from Documents, all sources previewed before approval; no automatic Wiki changes')
 stage='bind';d=await chooseLibrary('Bound fixture','bind');await d.getByLabel('我已核对目录、变更和使用方式').check();await d.getByRole('button',{name:'确认绑定原目录'}).click()
 await page.getByRole('button',{name:'导入文件夹'}).waitFor()
 snapshots['Bound fixture']=snapshot(await state());assert.equal((await state()).vault.kcBound,true);assert.equal((await state()).catalog.length,2)
 assert.equal(canonicalDigest(await readCanonicalTree(source)),sourceDigest);await home()
 await card.filter({hasText:'Bound fixture'}).getByText('1 份原件 · 1 篇知识页').waitFor()
 await page.setViewportSize({width:390,height:844});await page.waitForTimeout(300)
 const b=await card.filter({hasText:'Bound fixture'}).boundingBox();assert(b&&b.width<=390)
 checks.push('explicit same-directory binding; synthetic external bytes unchanged; mobile card constrained')
 assert.deepEqual(errors,[])
 const receipt={checks,width,files,errors,negativeResponses:trace,sourceUnchanged:true,sourceDigest,snapshots}
 await writeFile(join(job,'native-first-use-receipt.json'),JSON.stringify(receipt,null,2));console.log(JSON.stringify(receipt))
}catch(e){const text=await page.locator('.pairKBLite.kb-main').first().innerText().catch(()=>'<no panel>');console.error(stage,JSON.stringify(trace.slice(-8)),text.slice(-1300));throw e}
finally{await browser.close()}
