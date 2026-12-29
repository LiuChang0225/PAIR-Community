// Explicitly disposable local native browser acceptance. Only MODEL output is a fixture.
// Exercised product surfaces: actual RC4 PAIR Web/Pi, same session B, actual tools and immutable KC files.
import assert from 'node:assert/strict'
import {readFile,writeFile,realpath,mkdir} from 'node:fs/promises'
import {join,dirname,basename,isAbsolute} from 'node:path'
import {fileURLToPath,pathToFileURL} from 'node:url'
import {createHash} from 'node:crypto'
if(process.env.PAIR_NATIVE_QA_DISPOSABLE!=='YES'||process.env.PAIR_NATIVE_QA_FIXTURE_MODEL!=='YES')throw Error('EXPLICIT_DISPOSABLE_LOCAL_MODEL_ONLY')
const lab=await realpath(fileURLToPath(new URL('../.lab/',import.meta.url))),job=await realpath(process.argv[2]??'')
assert.equal(dirname(job),lab);assert.ok(basename(job).startsWith('native-full-shell-'))
const info=JSON.parse(await readFile(join(job,'qa-origin.private.json'),'utf8'));assert.equal(info.job,job);assert.equal(new URL(info.url).origin,info.origin);assert.equal(new URL(info.origin).hostname,'127.0.0.1')
const out=join(job,'browser-proof');await mkdir(out,{recursive:true,mode:0o700})
const pw=process.env.PAIR_TEST_PLAYWRIGHT_ENTRY,bin=process.env.PAIR_TEST_CHROMIUM
assert.ok(isAbsolute(pw)&&isAbsolute(bin))
const {chromium}=await import(pathToFileURL(pw).href)
const browser=await chromium.launch({headless:true,executablePath:bin,args:['--disable-background-networking','--disable-sync','--no-first-run']})
const page=await browser.newPage({viewport:{width:1440,height:900},acceptDownloads:true});page.setDefaultTimeout(16000)
const prepared=[],rejected=[],approved=[],previews=[],errors=[],external=[],checks=[]
const op=r=>new URL(r.url()).pathname.split('/api/pair-kc/v1/')[1]
const button=(n,root=page)=>root.getByRole('button',{name:n,exact:true}),facts=()=>page.evaluate(async()=>(await fetch('/api/pair-kc/v1/state')).json())
const waitResponse=(path)=>page.waitForResponse(r=>op(r)===path&&r.request().method()==='POST')
const review=page.getByRole('dialog',{name:'审阅草稿'}),panel=page.locator('section.kb-main[aria-label="知识库 Lite"]')
const rail=page.getByRole('complementary',{name:'知识库中的 PAIR 对话'}),shot=tag=>page.screenshot({path:join(out,'task-revision-'+tag+'.png')})
const filename='QA-KC-task-revision.md',bytes=Buffer.from('# Synthetic transfer\n\nThe synthetic threshold is 12.\n'),digest=createHash('sha256').update(bytes).digest('hex')
let phase='boot'
async function prepareFromDocs(){
 const c=page.getByRole('checkbox',{name:'选择 '+filename,exact:true});await c.waitFor()
 if(!await c.isChecked())await c.check()
 await button('编译所选 1 份',panel).click()
 const send=button('生成待审草稿',rail);await send.waitFor();assert.ok(await send.isEnabled())
 const resp=waitResponse('draft/prepare');await send.click();const r=await resp;assert.ok(r.ok(),'native draft prepare '+' '+r.status());return (await r.json()).draftId
}
async function reviewCandidate(id,marker){
 const bar=panel.locator('.kb-reviewbar'),open=bar.getByRole('button',{name:/查看草稿|打开草稿/}).first()
 await open.click();await review.waitFor()
 const approve=button('批准这批改动',review),limit=Date.now()+60000
 while(Date.now()<limit){
   if(await approve.isVisible()&&await approve.isEnabled()&&(await review.innerText()).includes(marker))break
   const refresh=review.getByRole('button',{name:/刷新差异|重试读取差异/}).first()
   if(await refresh.isVisible()&&await refresh.isEnabled())await refresh.click()
   await page.waitForTimeout(350)
 }
 assert.ok(await approve.isEnabled(),'ready for native human approval')
 const diff=previews.filter(x=>x.draftId===id&&x.canApprove).at(-1);assert.ok(diff,'actual preview for this exact candidate')
 for(const slug of ['threshold','verification']){
  const path='wiki/concepts/qa-revision-'+slug+'.md',row=review.locator('section').filter({has:review.page().getByText(path,{exact:true})}).last()
  assert.ok((await row.locator('pre').last().innerText()).includes(marker),'marker visible in '+path)
  await row.getByText('修改前',{exact:true}).waitFor();await row.getByText('修改后',{exact:true}).waitFor()
  const authority=diff.notes.find(n=>n.path===path).evidence[0];assert.ok(authority.anchorId&&authority.anchorId!=='file')
  const a=row.getByRole('button',{name:/来源 1/});assert.ok((await a.getAttribute('title')).includes(authority.versionId));await a.click()
  const source=page.getByRole('dialog',{name:'查阅原文'});await source.getByText(/synthetic threshold is 12/).first().waitFor()
  await button('关闭',source).click()
 }
 return diff
}
try{
 await page.route('**/*',r=>{const u=new URL(r.request().url());if(u.origin===info.origin||['data:','blob:','about:'].includes(u.protocol))return r.continue();external.push(u.hostname);return r.abort()})
 page.on('pageerror',e=>errors.push(e.message))
 page.on('response',async r=>{if(!r.ok())return;const x=op(r);try{if(x==='draft/preview')previews.push(await r.json());else if(x==='draft/prepare')prepared.push({input:r.request().postDataJSON(),output:await r.json()});else if(x==='draft/reject')rejected.push({input:r.request().postDataJSON(),output:await r.json()});else if(x==='draft/approve')approved.push({input:r.request().postDataJSON(),output:await r.json()})}catch{}})
 await page.goto(info.url);await page.getByText('Default workspace',{exact:true}).first().waitFor()
 const main=page.locator('[data-conversation-variant="main"][data-conversation-session]').first();await main.waitFor()
 const A=await main.getAttribute('data-conversation-session')
 await page.locator('button.pairKbLiteFooter').click()
 const choose=page.getByLabel('可管理的 PAIR 工作区'),enable=button('在当前会话启用知识库'),first=button('创建第一个知识库')
 await choose.or(enable).or(first).first().waitFor()
 if(await choose.isVisible()){await choose.selectOption({index:1});await button('在此工作区管理知识库').click()}else if(await enable.isVisible())await enable.click()
 await first.click();const create=page.getByRole('dialog');await create.getByLabel('知识库名称').fill('Synthetic task revision review');await button('创建',create).click()
 const chooser=page.waitForEvent('filechooser');await button('导入文档').click();await(await chooser).setFiles({name:filename,mimeType:'text/markdown',buffer:bytes});await button('导入这 1 份原件').click()
 await button('使用这 1 个版本').click();await page.getByRole('checkbox',{name:'选择 '+filename,exact:true}).waitFor()
 const before=await facts(),doc=before.vault.documents.find(d=>d.title===filename),ref={docId:doc.docId,versionId:doc.activeVersionId}
 assert.equal(doc.versions[0].sha256,digest)
 phase='first-compile';const one=await prepareFromDocs();const B=await page.locator('[data-conversation-variant="embedded"]').getAttribute('data-conversation-session');assert.ok(B&&B!==A)
 const firstReview=await reviewCandidate(one,'PROPOSED: threshold 12.');await shot('01-first-diff')
 assert.equal((await facts()).vault.snapshotId,before.vault.snapshotId);assert.equal(approved.length,0)
 checks.push('actual native B session gets exactly the selected source, two-page private draft shown with before/after and verified original line for both; no publication')
 phase='return-for-revision';await button('要求 Agent 修改',review).click();const rev=page.getByRole('dialog',{name:'要求 Agent 修改'})
 await rev.getByRole('textbox').fill('Separate the observation from verification. QA-REQUIRE-UNCERTAINTY');await shot('02-request-revision')
 const prep2=waitResponse('draft/prepare');await button('退回旧稿并生成新稿',rev).click()
 const twoResponse=await prep2;assert.ok(twoResponse.ok());const two=(await twoResponse.json()).draftId;assert.notEqual(one,two)
 assert.equal(rejected[0].input.draftId,one);assert.equal(rejected[0].input.ifReviewDigest,firstReview.reviewDigest)
 const same=await facts();assert.equal(same.scope.sessionId,B);assert.equal(same.vault.snapshotId,before.vault.snapshotId)
 assert(!same.activeDrafts.some(x=>x.draftId===one));assert(same.activeDrafts.some(x=>x.draftId===two))
 const revision=await reviewCandidate(two,'REVIEWED: verification remains open.');await shot('03-revised-diff')
 const payload=prepared.find(x=>x.output.draftId===two).input;assert.deepEqual(payload.docVersions,[ref]);assert.equal(payload.expectedSnapshotId,before.vault.snapshotId);assert.match(payload.revisionFeedback,/QA-REQUIRE-UNCERTAINTY/)
 checks.push('old reviewed digest rejected, old not actionable; replacement B kept exact source and base; reviewer feedback actually reached the local model; every page and source re-reviewed')
 phase='approval';const publication=waitResponse('draft/approve');await button('批准这批改动',review).click();const p=await publication;assert.ok(p.ok());assert.equal((await p.json()).committed,true);await review.waitFor({state:'hidden'})
 const final=await facts();assert.notEqual(final.vault.snapshotId,before.vault.snapshotId);assert.equal(approved.length,1);assert.equal(approved[0].input.draftId,two);assert.equal(approved[0].input.reviewDigest,revision.reviewDigest)
 checks.push('only explicit human approval published the replacement; rejected original never published')
 phase='separate-reject';const three=await prepareFromDocs();assert.notEqual(three,two);await reviewCandidate(three,'PROPOSED: threshold 12.')
 const cancellation=waitResponse('draft/reject');await button('拒绝草稿',review).click();assert.ok((await cancellation).ok());await review.waitFor({state:'hidden'})
 const last=await facts();assert.equal(last.vault.snapshotId,final.vault.snapshotId);assert.equal(approved.length,1);assert(!last.activeDrafts.some(x=>x.draftId===three))
 checks.push('ordinary reject leaves approved Wiki and exact snapshot unchanged')
 assert.deepEqual(external,[]);assert.deepEqual(errors,[]);const result={checks,sameNativeB:true,pagesPerCandidate:2,sourceDigest:digest,candidates:[one,two,three],approved:[two],lastPublishedSnapshot:final.vault.snapshotId,external,errors}
 await writeFile(join(out,'native-task-revision.json'),JSON.stringify(result,null,2));console.log(JSON.stringify(result))
}catch(e){console.error(phase,e.message,(await panel.innerText().catch(()=>'')).slice(-2200));await shot('incomplete-'+phase).catch(()=>{});throw e}finally{await browser.close()}
