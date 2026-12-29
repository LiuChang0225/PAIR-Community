// Native user path: folder / existing-KC original → explicit SHA version → ordinary PAIR Agent.
// The source, picker and local inference adapter are disposable synthetic fixtures.
// Native Cordis, browser, session, review, files, API and queued tools are real. No external model.
import assert from 'node:assert/strict'
import {basename,dirname,join,isAbsolute} from 'node:path'
import {fileURLToPath,pathToFileURL} from 'node:url'
import {readFile,writeFile,realpath,mkdir} from 'node:fs/promises'
import {createHash} from 'node:crypto'
import {canonicalDigest,readCanonicalTree} from '../core/kc-parity-vault.mjs'
assert.equal(process.env.PAIR_NATIVE_QA_DISPOSABLE,'YES');assert.equal(process.env.PAIR_NATIVE_QA_FIXTURE_MODEL,'YES')
const job=await realpath(process.argv[2]),lab=await realpath(fileURLToPath(new URL('../.lab/',import.meta.url)))
assert.equal(dirname(job),lab);assert.match(basename(job),/^native-full-shell-/)
const mode=process.env.PAIR_TEST_RAW_PANEL_MODE;assert(['copy','bind'].includes(mode))
const {url,origin}=JSON.parse(await readFile(join(job,'qa-origin.private.json')))
assert.equal(new URL(url).hostname,'127.0.0.1');assert.equal(new URL(url).origin,origin)
const source=join(job,'fixture-kc-original');assert.equal(await realpath(source),source)
const fn='qa-integration-source.md',bytes=Buffer.from('Synthetic calibration only: 2.35 mm.\n'),sha=createHash('sha256').update(bytes).digest('hex')
await writeFile(join(source,'raw',fn),bytes,{flag:'wx'})
await writeFile(join(source,'raw','qa-skip.unknown'),'Synthetic unrecognized type',{flag:'wx'})
const digest=()=>readCanonicalTree(source).then(canonicalDigest),initialOriginal=await digest()
const screenshots=join(job,'browser-proof');await mkdir(screenshots,{recursive:true})
assert(isAbsolute(process.env.PAIR_TEST_PLAYWRIGHT_ENTRY)&&isAbsolute(process.env.PAIR_TEST_CHROMIUM))
const {chromium}=await import(pathToFileURL(process.env.PAIR_TEST_PLAYWRIGHT_ENTRY))
const browser=await chromium.launch({headless:true,executablePath:process.env.PAIR_TEST_CHROMIUM,args:['--disable-background-networking','--disable-sync','--no-first-run']})
const page=await browser.newPage({viewport:{width:1470,height:920},locale:'en-US',acceptDownloads:true});page.setDefaultTimeout(18000)
const bt=(name,box=page)=>box.getByRole('button',{name,exact:true}),dialog=name=>page.getByRole('dialog',{name})
const pathOf=r=>new URL(r.url()).pathname,op=r=>pathOf(r).split('/api/pair-kc/v1/')[1],recv=name=>page.waitForResponse(r=>op(r)===name&&r.request().method()==='POST')
const state=()=>page.evaluate(async()=>(await fetch('/api/pair-kc/v1/state')).json()),ss=label=>page.screenshot({path:join(screenshots,'native-raw-panel-'+mode+'-'+label+'.png')})
const rail=page.getByRole('complementary',{name:'知识库中的 PAIR 对话'}),valid=r=>assert.ok(r.ok(),'expected OK from '+op(r)+'; got '+r.status())
const writes=[],net=[],errors=[],checks=[];let A,B,ref,base,draft,phase='first use'
try{
 await page.route('**/*',r=>{const u=new URL(r.request().url());if(u.origin===origin||['blob:','data:','about:'].includes(u.protocol))return r.continue();net.push(u.hostname);return r.abort()})
 page.on('pageerror',e=>errors.push(e.message));page.on('request',r=>{if(r.method()==='POST')writes.push(op(r)||pathOf(r))})
 await page.goto(url);await page.getByText('Default workspace',{exact:true}).first().waitFor()
 A=await page.locator('[data-conversation-variant="main"][data-conversation-session]').first().getAttribute('data-conversation-session')
 await page.locator('button.pairKbLiteFooter').click()
 const choose=page.getByLabel('可管理的 PAIR 工作区'),bind=bt('在当前会话启用知识库'),newKb=bt('创建第一个知识库')
 await choose.or(bind).or(newKb).first().waitFor()
 if(await choose.isVisible()){await choose.selectOption({index:1});await bt('在此工作区管理知识库').click()}else if(await bind.isVisible())await bind.click()
 await newKb.waitFor();await bt('导入已有知识库').click();const adi=dialog('导入已有知识库')
 if(mode==='bind')await adi.getByRole('radio',{name:/绑定原目录/}).check()
 await bt('选择本机文件夹',adi).click();await adi.getByLabel('知识库名称').fill('Synthetic in-place '+mode);await adi.getByLabel('允许读取所选目录，生成预览').check()
 await bt('预览知识库',adi).click();await adi.getByText('查看目录与文件变更').waitFor();await adi.getByLabel('我已核对目录、变更和使用方式').check()
 await bt(mode==='bind'?'确认绑定原目录':'确认导入副本',adi).click();await bt('导入文件夹').waitFor()
 if(mode==='copy'){
  phase='reviewed folder intake';await bt('导入文件夹').click();const folder=dialog('导入文件夹');await bt('选择本机文件夹',folder).click()
  await folder.getByLabel('允许读取所选目录，生成预览').check();await bt('预览文件清单',folder).click();const review=dialog('审阅草稿')
  await bt('批准这批改动',review).click();await review.waitFor({state:'hidden'})
 }
 phase='explicit raw registration in actual UI';base=(await state()).vault.snapshotId
 await bt('库内其他文件').click();const panel=page.getByRole('region',{name:'库内其他文件'})
 const pick=panel.locator('article').filter({has:page.getByRole('checkbox',{name:'选择登记 '+fn,exact:true})}).filter({hasText:mode==='copy'?/raw\/folder_/:/raw\/qa-integration-source\.md/})
 assert(await panel.getByRole('checkbox',{name:'选择登记 qa-skip.unknown',exact:true}).first().isDisabled())
 await pick.getByRole('checkbox').check();const rr=recv('kc/raw-sources/register');await bt('登记所选原件',panel).click()
 const registered=await rr;valid(registered);const result=await registered.json();assert.equal(result.rows.length,1);assert.equal(result.rows[0].sha256,sha)
 assert.equal(result.docVersions.length,1);ref=result.docVersions[0];assert.deepEqual(result.docVersions,[{docId:result.rows[0].docId,versionId:result.rows[0].versionId}])
 await bt('使用这 1 个版本').click();const checked=page.getByRole('checkbox',{name:'选择 '+fn,exact:true});await checked.waitFor();assert(await checked.isChecked())
 assert.equal((await state()).vault.snapshotId,base);assert(!writes.some(x=>/files\/import|documents\/import|draft\/prepare|distill\/prepare/.test(x)))
 checks.push('registered exactly one immutable already-present original by UI; unsupported row disabled; neither files reuploaded nor wiki changed')
 phase='actual native B';const entry=bt('编译所选 1 份')
 if(mode==='bind'){assert(await entry.isDisabled());await bt('PAIR Agent').click();await rail.getByRole('button',{name:'更新 Wiki'}).click()}
 else await entry.click()
 await rail.waitFor();const emb=rail.locator('[data-conversation-variant="embedded"]');await emb.waitFor();B=await emb.getAttribute('data-conversation-session')
 assert(B&&B!==A);const scoped=await state();assert.deepEqual(scoped.effectiveDocVersions.map(({docId,versionId})=>({docId,versionId})),[ref]);assert.equal(scoped.scope.sessionId,B);assert.equal(scoped.vault.snapshotId,base)
 await rail.getByText('核对所选资料版本',{exact:true}).click();await rail.getByText(new RegExp(sha)).waitFor()
 if(mode==='bind'){
  await rail.getByText(/这个库绑定了原目录/).waitFor();assert.equal(await bt('生成待审草稿',rail).count(),0)
  await ss('bound-explained');checks.push('bound original stays queryable but ordinary write is explicitly unavailable, with copy alternative; no implicit write')
 }else{
  phase='explicit model task handoff';await ss('selected')
  const d=recv('draft/prepare');await bt('生成待审草稿',rail).click();const resp=await d;valid(resp);assert.deepEqual(resp.request().postDataJSON().docVersions,[ref]);draft=(await resp.json()).draftId;assert(draft)
  phase='review actual candidate with file-level original (never invent a page or line)'
  const panelMain=page.locator('section.kb-main').first()
  await panelMain.locator('.kb-reviewbar').getByRole('button',{name:/查看草稿|打开草稿/}).first().click()
  const rev=dialog('审阅草稿');await rev.waitFor();const approve=bt('批准这批改动',rev)
  const limit=Date.now()+40000
  while(Date.now()<limit){if(await approve.isVisible()&&await approve.isEnabled()&&(await rev.innerText()).includes('Native QA calibration'))break
   const refresh=rev.getByRole('button',{name:/刷新差异|重试读取差异/}).first();if(await refresh.isVisible()&&await refresh.isEnabled())await refresh.click()
   await page.waitForTimeout(400)
  }
  assert(await approve.isEnabled());const ev=rev.getByRole('button',{name:/来源 1/}).first();assert((await ev.getAttribute('title')).endsWith(ref.versionId+' · file'))
  await ev.click();const original=dialog('查阅原文');await original.getByText(/2\.35 mm/).first().waitFor()
  await bt('打开此版本原件',original).click();const dl=page.waitForEvent('download');await original.getByRole('link',{name:/保存此版本原件/}).click()
  const download=await dl;assert.equal(createHash('sha256').update(await readFile(await download.path())).digest('hex'),sha);await bt('关闭',original).click()
  assert.equal((await state()).vault.snapshotId,base);assert.equal(writes.filter(x=>x==='draft/prepare').length,1);assert.equal(writes.filter(x=>x==='draft/approve').length,1) // the earlier folder review only
  await ss('candidate');const reject=recv('draft/reject');await bt('拒绝草稿',rev).click();valid(await reject);await rev.waitFor({state:'hidden'});assert.equal((await state()).vault.snapshotId,base)
  const proof=JSON.parse(await readFile(join(job,'deterministic-pi-model-receipt.json')));assert.equal(proof.fixture,true)
  assert.deepEqual(proof.actualNativeTools.slice(0,4),['pair_kb_lite_list_draft_sources','pair_kb_lite_extract_draft_source','pair_kb_lite_read_draft_source','pair_kb_lite_submit_draft'])
  checks.push('native scoped B used real list, freely chosen extraction, exact read and submit on selected raw original; file-level provenance is explicit; download SHA exact; candidate rejected without publishing')
 }
 assert.equal(await digest(),initialOriginal);assert.deepEqual(errors,[]);assert.deepEqual(net,[])
 const receipt={mode,synthetic:true,localFixtureModel:true,cloudModelCalls:0,checks,sessionA:A,sessionB:B,selectedVersion:ref,originalSha256:sha,originalDirectoryUnchanged:true,baseSnapshotId:base,draft:draft??null,external:net,errors}
 await writeFile(join(screenshots,'native-raw-panel-'+mode+'.json'),JSON.stringify(receipt,null,2));console.log(JSON.stringify(receipt))
}catch(e){console.error(phase,e.message,(await page.locator('body').innerText().catch(()=>'')).slice(-2200));await ss('incomplete').catch(()=>{});throw e}finally{await browser.close()}
