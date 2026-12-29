// Actual PAIR rc.4 Cordis, Chrome, native first-use UI and same-origin Host API.
// Picker is a disposable synthetic choice. No actual customer vault or LLM.
import assert from 'node:assert/strict'
import {basename,dirname,join} from 'node:path'
import {fileURLToPath,pathToFileURL} from 'node:url'
import {readFile,writeFile,realpath} from 'node:fs/promises'
import {canonicalDigest,readCanonicalTree} from '../core/kc-parity-vault.mjs'
const job=await realpath(process.argv[2]),lab=await realpath(fileURLToPath(new URL('../.lab',import.meta.url)))
assert.equal(process.env.PAIR_NATIVE_QA_DISPOSABLE,'YES');assert.equal(dirname(job),lab);assert.match(basename(job),/^native-full-shell-/)
const {url,origin}=JSON.parse(await readFile(join(job,'qa-origin.private.json')))
assert.equal(new URL(url).origin,origin);assert.equal(new URL(url).hostname,'127.0.0.1')
const source=join(job,'fixture-kc-original');assert.equal(await realpath(source),source)
await writeFile(join(source,'raw','fitting-data.csv'),'item,value\nOAK,12\n',{flag:'wx'})
await writeFile(join(source,'raw','keep-existing.privatebin'),'Synthetic unknown format',{flag:'wx'})
const digest=()=>readCanonicalTree(source).then(canonicalDigest),before=await digest()
const {chromium}=await import(pathToFileURL(process.env.PAIR_TEST_PLAYWRIGHT_ENTRY))
const browser=await chromium.launch({headless:true,executablePath:process.env.PAIR_TEST_CHROMIUM,args:['--disable-background-networking','--disable-sync','--no-first-run']})
const page=await browser.newPage({viewport:{width:1440,height:900},locale:'en-US'}),errors=[],external=[],checks=[]
page.setDefaultTimeout(20000)
const post=(route,input={})=>page.evaluate(async([route,input])=>{
 const s=await(await fetch('/api/pair-kc/v1/scope')).json(),r=await fetch('/api/pair-kc/v1/'+route,{method:'POST',headers:{'content-type':'application/json','x-pair-kc':'1'},body:JSON.stringify({ifScope:s.scope,expectedVaultId:s.selectedVaultId,...input})})
 return {code:r.status,value:await r.json()}
},[route,input])
const get=()=>page.evaluate(async()=>await(await fetch('/api/pair-kc/v1/state')).json())
let phase='first use'
try{
 await page.route('**/*',route=>{const u=new URL(route.request().url());if(['blob:','data:','about:'].includes(u.protocol)||u.origin===origin)return route.continue();external.push(u.hostname);return route.abort()})
 page.on('pageerror',e=>errors.push(e.name+': '+e.message))
 await page.goto(url);await page.getByText('Default workspace',{exact:true}).first().waitFor()
 await page.locator('button.pairKbLiteFooter').click()
 const choose=page.getByLabel('可管理的 PAIR 工作区'),bind=page.getByRole('button',{name:'在当前会话启用知识库'}),newLibrary=page.getByRole('button',{name:'创建第一个知识库'})
 await choose.or(bind).or(newLibrary).first().waitFor()
 if(await choose.isVisible()){await choose.selectOption({index:1});await page.getByRole('button',{name:'在此工作区管理知识库'}).click()}else if(await bind.isVisible())await bind.click()
 await newLibrary.waitFor()
 for(const mode of ['copy','bind']){
  phase=mode+' existing KC'
  if(mode==='bind')await page.locator('button.fm-home').click()
  await page.getByRole('button',{name:'导入已有知识库'}).click()
  const d=page.getByRole('dialog',{name:'导入已有知识库'})
  if(mode==='bind')await d.getByRole('radio',{name:/绑定原目录/}).check()
  await d.getByRole('button',{name:'选择本机文件夹'}).click()
  await d.getByLabel('知识库名称').fill('Register '+mode);await d.getByLabel('允许读取所选目录，生成预览').check()
  await d.getByRole('button',{name:'预览知识库'}).click();await d.getByText('查看目录与文件变更').waitFor()
  await d.getByLabel('我已核对目录、变更和使用方式').check();await d.getByRole('button',{name:mode==='bind'?'确认绑定原目录':'确认导入副本'}).click()
  await page.getByRole('button',{name:'导入文件夹'}).waitFor()
  let state=await get();assert.equal(state.vault.kcBound,mode==='bind');assert.equal(state.capabilities.kcRawRegister,true)
  if(mode==='copy'){
   phase='folder via management UI'
   await page.getByRole('button',{name:'导入文件夹'}).click();const folder=page.getByRole('dialog',{name:'导入文件夹'})
   await folder.getByRole('button',{name:'选择本机文件夹'}).click()
   await folder.getByLabel('允许读取所选目录，生成预览').check();await folder.getByRole('button',{name:'预览文件清单'}).click()
   const review=page.getByRole('dialog',{name:'审阅草稿'});await review.getByRole('button',{name:'批准这批改动'}).click();await review.waitFor({state:'hidden'});state=await get()
  }
  phase=mode+' exact selected batch'
  const x={expectedSnapshotId:state.vault.snapshotId},listing=await post('kc/raw-sources',x)
  assert.equal(listing.code,200,JSON.stringify(listing.value))
  const active=listing.value.rawSources.find(r=>mode==='copy'?r.path.startsWith('raw/folder_')&&r.displayName==='fitting-data.csv':r.path==='raw/qa-raw.md')
  const unsupported=listing.value.rawSources.find(r=>r.path==='raw/keep-existing.privatebin')
  assert(active?.registrationEligible);assert.equal(unsupported.registrationReason,'FILE_NOT_SUPPORTED')
  const pick=r=>({path:r.path,sha256:r.sha256}),body={...x,sources:[pick(active),pick(unsupported)]}
  const invalid=await post('kc/raw-sources/register',{...body,sources:[{...pick(active),sha256:'0'.repeat(64)}]})
  assert.notEqual(invalid.code,200);assert.equal(invalid.value.error,'KC_SOURCE_MISMATCH')
  assert.equal((await get()).vault.documentCount,0)
  const result=await post('kc/raw-sources/register',body);assert.equal(result.code,200,JSON.stringify(result));const got=result.value
  assert.deepEqual(got.rows.map(row=>row.status),['registered','excluded']);assert.equal(got.rows[1].reason,'FILE_NOT_SUPPORTED');assert.equal(got.docVersions.length,1)
  assert.equal(got.rows[0].displayName,active.displayName);assert.equal(got.snapshotId,x.expectedSnapshotId)
  const replay=await post('kc/raw-sources/register',body);assert.equal(replay.value.committed,false);assert.deepEqual(replay.value.docVersions,got.docVersions)
  state=await get();assert.equal(state.vault.documentCount,1);assert.equal(state.vault.activeDrafts.length,0);assert.equal(state.vault.snapshotId,x.expectedSnapshotId)
  const version=state.vault.documents[0].versions[0]
  assert.equal(version.sha256,active.sha256);assert.equal(version.versionId,got.docVersions[0].versionId);assert.equal(version.parseState,mode==='copy'?'unparsed':'ready')
  assert.equal(await digest(),before)
  checks.push({mode,selected:active.displayName,statuses:got.rows.map(r=>r.status),eligibleCount:got.docVersions.length,versionVerified:true,idempotent:true,withoutWikiChanges:true,originalUnchanged:true})
 }
 assert.deepEqual(errors,[]);assert.deepEqual(external,[])
 const receipt={native:'PAIR rc4, real Cordis/Chrome with synthetic picker and original KC',checks,errors,external}
 await writeFile(join(job,'native-raw-registration-receipt.json'),JSON.stringify(receipt,null,2));console.log(JSON.stringify(receipt))
}catch(e){console.error('native raw registration phase:',phase);throw e}
finally{await browser.close()}
