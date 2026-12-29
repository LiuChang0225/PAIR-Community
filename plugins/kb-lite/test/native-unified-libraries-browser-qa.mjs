// Real, disposable native Mac PAIR shell. No external network, real model credentials, or live profile. Optional managed draft uses the local synthetic Pi model.
// Run after native-qa-launch.mjs. This observer does not inject a browser bridge or mutation helper.
import assert from 'node:assert/strict'
import {createHash} from 'node:crypto'
import {readFile,writeFile,realpath,mkdir} from 'node:fs/promises'
import {join,dirname,isAbsolute,basename} from 'node:path'
import {fileURLToPath,pathToFileURL} from 'node:url'
if(process.env.PAIR_NATIVE_QA_DISPOSABLE!=='YES')throw Error('DISPOSABLE_NATIVE_QA_REQUIRED')
const lab=await realpath(fileURLToPath(new URL('../.lab/',import.meta.url))), job=await realpath(process.argv[2]||'')
if(dirname(job)!==lab||!basename(job).startsWith('native-full-shell-'))throw Error('DISPOSABLE_NATIVE_QA_JOB_REQUIRED')
const info=JSON.parse(await readFile(join(job,'qa-origin.private.json'),'utf8'));assert.equal(info.job,job);assert.equal(new URL(info.url).origin,info.origin);assert.equal(new URL(info.origin).hostname,'127.0.0.1')
const pw=process.env.PAIR_TEST_PLAYWRIGHT_ENTRY,chrome=process.env.PAIR_TEST_CHROMIUM;assert(isAbsolute(pw)&&isAbsolute(chrome))
const {chromium}=await import(pathToFileURL(pw).href),browser=await chromium.launch({headless:true,executablePath:chrome,args:['--disable-sync','--disable-background-networking','--no-first-run']})
const out=join(job,'browser-proof');await mkdir(out,{recursive:true,mode:0o700})
const page=await browser.newPage({viewport:{width:1550,height:930},locale:'en-US',serviceWorkers:'block'})
const offline=new Set(),checks=[],pageErrors=[],calls=[],failures=[],path=r=>new URL(r.url()).pathname;page.setDefaultTimeout(15000)
const compile=process.env.PAIR_NATIVE_QA_UNIFIED_DRAFT==='YES',sample=Buffer.from('# Synthetic native fixture\n\nQA-ONLY dimension: 2.35 mm.\n')
const mark=msg=>{checks.push(msg);console.log('PASS',msg)}
const shot=name=>page.screenshot({path:join(out,'unified-'+name+'.png'),animations:'disabled'})
const by=(name,r=page)=>r.getByRole('button',{name,exact:true}),kb=page.locator('button.pairKbLiteFooter'),chat=page.locator('button.pairKbChatSeat')
const main=page.locator('[data-conversation-variant="main"][data-conversation-session]').first(),editor=main.locator('[contenteditable=true]').first()
const count=s=>calls.filter(c=>c.path.endsWith(s)).length
const safe=s=>String(s).replace(/https?:\/\/[^\s'")]+/g,'[local URL]').slice(0,2000)
let stage='native first use'
try{
 await page.route('**/*',r=>{const u=new URL(r.request().url());if(u.origin===info.origin||['blob:','data:','about:'].includes(u.protocol))return r.continue();offline.add(u.hostname);return r.abort()})
 page.on('request',r=>calls.push({path:path(r),session:r.headers()['x-pair-kc-session']??null,manager:r.headers()['x-pair-kc-surface']==='library-manager'}))
 page.on('pageerror',e=>pageErrors.push(safe(e.message)));page.on('console',e=>{if(e.type()==='error'&&/slot entry crashed|TypeError:|React error/.test(e.text()))pageErrors.push(safe(e.text().split('\n')[0]))})
 page.on('response',r=>{if(r.status()>=400&&path(r).includes('pair-kc'))failures.push({path:path(r),code:r.status()})})
 await page.goto(info.url);await main.waitFor();await chat.waitFor();const A=await main.getAttribute('data-conversation-session'),aDraft='Synthetic ordinary A draft'
 await editor.fill(aDraft);await editor.blur();const baseCreates=count('/session/create')
 await kb.click();await page.getByRole('button',{name:/^(创建第一个知识库|新建知识库)$/}).first().waitFor()
 assert.equal(await page.getByText('在当前会话启用知识库',{exact:true}).count(),0)
 assert.equal(count('/session/create'),baseCreates);assert.equal(count('/authority/task/select'),0);assert.equal(count('/authority/managed-workspace'),0)
 mark('native footer opens profile catalogue without acquiring a Chat grant or creating a workspace/session')
 await shot('management')
 stage='create and import through management'
 const label='Native Library '+Date.now();await page.getByRole('button',{name:/^(创建第一个知识库|新建知识库)$/}).first().click()
 await page.getByLabel('知识库名称').fill(label);await by('创建',page.getByRole('dialog',{name:'新建知识库'})).click()
 const importer=by('导入文档').first();await importer.waitFor();const chooser=page.waitForEvent('filechooser');await importer.click()
 await(await chooser).setFiles(['Spec-A.md','Keep-out.md'].map(name=>({name,mimeType:'text/markdown',buffer:name==='Spec-A.md'?sample:Buffer.from('# '+name+'\nSynthetic QA only.\n')})))
 await by('导入这 2 份原件').click();await page.getByRole('checkbox',{name:'选择 Spec-A.md',exact:true}).waitFor()
 assert.equal(count('/session/create'),baseCreates);assert.equal(count('/authority/managed-workspace'),0);mark('created unified vault and registered two synthetic originals without a task or Agent run')
 stage='open ordinary native Chat'
 await page.locator('[data-row-key="session:'+A+'"]').click();await chat.waitFor();assert.equal(await main.getAttribute('data-conversation-session'),A)
 assert.equal((await editor.innerText()).trim(),aDraft);await chat.click()
 let picker=page.getByRole('dialog',{name:'本次对话使用的知识库'});const dropdown=picker.getByRole('radio',{name:label,exact:true})
 await dropdown.check();await picker.getByRole('tab',{name:'选择文档',exact:true}).click()
 await picker.getByRole('checkbox',{name:/Spec-A/}).check();assert.equal(count('/authority/task/select'),0)
 mark('native composer picker reads choices without granting/reading originals; ordinary draft remains untouched')
 const apply=()=>by('应用到本次对话',picker)
 const save=page.waitForResponse(r=>path(r).endsWith('/authority/task/select')&&r.request().method()==='POST')
 await apply().click();const receipt=await save;assert.equal(receipt.status(),200);const a=await receipt.json(),body=receipt.request().postDataJSON()
 assert.equal(body.sessionId,A);assert.equal(body.workspaceId,a.boundWorkspaceId);assert.equal(a.scope.sessionId,A);assert.equal(a.selectionMode,'documents');assert.equal(body.docVersions.length,1);assert.deepEqual(a.effectiveDocVersions,body.docVersions)
 await page.getByRole('button',{name:new RegExp('知识库：'+label+' · 1 份文档')}).waitFor();mark('one atomic native session grant for exactly one immutable document version');await shot('chat-chip')
 stage='reopen selected Chat picker'
 const qStart=calls.length;await chat.click();await picker.getByRole('checkbox',{name:/Spec-A/}).waitFor();assert(await picker.getByRole('checkbox',{name:/Spec-A/}).isChecked());assert(!await picker.getByRole('checkbox',{name:/Keep-out/}).isChecked())
 assert(!calls.slice(qStart).some(v=>v.path.endsWith('/v1/state')));await by('取消',picker).click();mark('reopening selection uses metadata only and preserves the reviewed version')
 stage='native @document while evidence sidebar is collapsed'
 await editor.click();await editor.press('End');await page.keyboard.insertText(' ');await editor.pressSequentially('@');await page.keyboard.insertText('Spec-A')
 const mention=page.getByRole('listbox').getByRole('option',{name:/Spec-A/}).first();await mention.waitFor();assert.equal(await page.getByRole('listbox').getByRole('option',{name:/Keep-out/}).count(),0)
 const picked=page.waitForResponse(r=>path(r).endsWith('/context/select')&&r.ok());await mention.click();const pickedResult=await(await picked).json()
 assert.equal(pickedResult.scope.sessionId,A);assert.equal(pickedResult.versionId,body.docVersions[0].versionId);assert.equal(count('/session/prompt'),0)
 mark('@document from the native composer selects the actual authorized version, not a citation or a sent prompt')
 stage='distinct native workspace B and unbound Session'
 const bName='ordinary-B-'+Date.now(),bPath=join(job,bName);await mkdir(bPath,{mode:0o700})
 // Only seed the empty synthetic directory via the published Workspace command.
 // Chat selection, association and Session switching below use visible native UI.
 const prepared=await page.evaluate(async({directory})=>{const res=await fetch('/api/workspace/create',{method:'POST',headers:{'content-type':'application/json'},body:JSON.stringify({type:'client-request',rpcId:'workspace-fixture-B',method:'workspace/create',payload:{args:{request:{path:directory}}}})});return res.json()},{directory:bPath})
 assert.equal(prepared.result?.ok,true);const workspaceB=prepared.result.value.workspaceId??prepared.result.value.workspace?.workspaceId;assert.equal(typeof workspaceB,'string');assert.notEqual(workspaceB,a.boundWorkspaceId)
 const wrow=page.getByText(bName,{exact:true}).first();await wrow.hover()
 await by('Workspace actions for '+bName).click();await page.getByText('常用知识库',{exact:true}).click()
 const pd=page.getByRole('dialog',{name:'项目常用知识库'});await pd.getByLabel('知识库',{exact:true}).selectOption({label})
 const projectSaved=page.waitForResponse(r=>path(r).endsWith('/authority/project/association')&&r.request().postDataJSON().action==='set');await by('保存关联',pd).click();assert.equal((await(await projectSaved).json()).vaultId,a.selectedVaultId)
 await wrow.hover();await by('New session in '+bName).click();await page.waitForFunction(old=>{const n=document.querySelector('[data-conversation-variant="main"][data-conversation-session]');return n&&n.getAttribute('data-conversation-session')!==old},A)
 const B=await main.getAttribute('data-conversation-session');assert.notEqual(B,A);await by('选择知识库').waitFor();await chat.click()
 picker=page.getByRole('dialog',{name:'本次对话使用的知识库'});await picker.getByText(/来自项目的常用知识库/).waitFor()
 assert.equal(count('/authority/task/select'),1);assert.equal((await editor.innerText()).trim(),'');await by('取消',picker).click()
 mark('a second real workspace can nominate the same library; unbound Chat B receives no scope, draft, or disclosure from A')
 // The stock shell intentionally hides a blank Session after leaving it: do
 // not select a different "New Session" and pretend it was A. Verify an
 // independent exact selection in actual B, followed by explicit revocation.
 stage='bind another exact document in B'
 await chat.click();await picker.getByRole('tab',{name:'选择文档',exact:true}).click();await picker.getByRole('checkbox',{name:/Keep-out/}).check()
 const second=page.waitForResponse(r=>path(r).endsWith('/authority/task/select'));await apply().click()
 const rr=await second,bb=await rr.json();assert.equal(rr.status(),200);assert.equal(bb.scope.sessionId,B);assert.equal(bb.boundWorkspaceId,workspaceB)
 assert.equal(bb.effectiveDocVersions.length,1);assert.notEqual(bb.effectiveDocVersions[0].docId,body.docVersions[0].docId)
 await page.getByRole('button',{name:new RegExp('知识库：'+label+' · 1 份文档')}).waitFor();await chat.click();await picker.getByRole('checkbox',{name:/Keep-out/}).waitFor();assert(!await picker.getByRole('checkbox',{name:/Spec-A/}).isChecked())
 const revoke=page.waitForResponse(r=>path(r).endsWith('/authority/task/select'));await by('移除本次引用',picker).click()
 const removed=await revoke;assert.equal(removed.status(),200);assert.equal((await removed.json()).scope,null);await by('选择知识库').waitFor();mark('B explicitly chooses a different actual version, then removes only its own scope')
 stage='managed native background task'
 await kb.click();await page.getByRole('button',{name:/^(创建第一个知识库|新建知识库)$/}).first().waitFor()
 const tile=page.locator('.fm-library-card,.kb-library-card,button').filter({hasText:label}).filter({hasNot:page.locator('button')})
 await tile.first().click();const version=page.getByRole('checkbox',{name:'选择 Spec-A.md',exact:true});await version.check()
 const managedResponse=page.waitForResponse(r=>path(r).endsWith('/authority/managed-workspace')),bindResponse=page.waitForResponse(r=>path(r).endsWith('/authority/panel/bind'))
 const openTask=page.getByRole('button',{name:/交给 Agent 整理|编译所选 1 份/}).first();await openTask.click()
 const wsRes=await managedResponse,bind=await bindResponse;assert.equal(wsRes.status(),200);assert.equal(bind.status(),200);const w=await wsRes.json(),b=await bind.json()
 assert.equal(w.managed,true);assert.equal(w.label,'知识库 · '+label);assert.notEqual(a.boundWorkspaceId,w.workspaceId);assert.equal(b.boundWorkspaceId,w.workspaceId);assert.notEqual(b.boundSessionId,A);assert.deepEqual(b.target.docVersions,body.docVersions)
 const rail=page.getByRole('complementary',{name:'知识库中的 PAIR 对话'});await rail.waitFor();await by('生成待审草稿',rail).waitFor();assert.equal(await rail.locator('[data-conversation-session]').first().getAttribute('data-conversation-session'),b.boundSessionId)
 let draftId
 if(compile){
  stage='managed task native draft'
  const preparing=page.waitForResponse(r=>path(r).endsWith('/draft/prepare')&&r.request().method()==='POST')
  await by('生成待审草稿',rail).click();const pr=await preparing,j=await pr.json();assert.equal(pr.status(),200,JSON.stringify(j));assert.equal(pr.request().headers()['x-pair-kc-session'],b.boundSessionId);assert.deepEqual(pr.request().postDataJSON().docVersions,b.target.docVersions)
  draftId=j.draftId;assert.equal(typeof draftId,'string')
  await by('查看这份草稿',rail).waitFor();assert.equal(count('/draft/approve'),0)
 }
 await shot('managed-task');await by('收起知识库对话',rail).click();await version.waitFor();assert(!await rail.isVisible());await by('知识库').first().click()
 await by('新建知识库').first().waitFor();assert.equal(count('/authority/unbind'),0);mark('task uses its real stable named Workspace and separate native Session; collapsing returns to same profile catalogue without unbinding the task')
 if(compile){
  stage='cold manager reopening the actual managed candidate'
  // Leave the page entirely and discard its UI state/manager & task peer.
  // The host, not a volatile React ref, must know why this exact draft is
  // reviewable to the owner's manager without restoring the Agent grant.
  let proof;const until=Date.now()+60000
  while(Date.now()<until){try{proof=JSON.parse(await readFile(join(job,'deterministic-pi-model-receipt.json'),'utf8'))}catch{}
    if(proof?.actualNativeTools?.includes('pair_kb_lite_submit_draft'))break;await new Promise(r=>setTimeout(r,350))}
  assert(proof?.fixture);assert.deepEqual(proof.actualNativeTools.slice(0,3),['pair_kb_lite_list_draft_sources','pair_kb_lite_read_draft_source','pair_kb_lite_submit_draft'])
  const before=count('/draft/prepare');await page.reload();await kb.waitFor();await kb.click();await page.locator('button.fm-library-card').filter({hasText:label}).click()
  const resume=by('恢复待审草稿').first();await resume.waitFor();assert.equal(count('/draft/approve'),0);assert.equal(count('/draft/manager-review'),0)
  const claiming=page.waitForResponse(r=>path(r).endsWith('/draft/manager-review'));await resume.click();const claim=await claiming,c=await claim.json()
  assert.equal(claim.status(),200,JSON.stringify(c));assert.equal(c.draftId,draftId);assert.equal(c.sourceSessionId,b.boundSessionId);assert.equal(c.vaultId,a.selectedVaultId);assert.equal(claim.request().headers()['x-pair-kc-surface'],'library-manager')
  const dialog=page.getByRole('dialog',{name:'审阅草稿'});await dialog.waitFor();const approve=by('批准这批改动',dialog);await approve.waitFor()
  for(let i=0;i<5&&!await approve.isEnabled();i++){const refresh=dialog.getByRole('button',{name:/重试读取|刷新差异/}).first();if(await refresh.isVisible()&&await refresh.isEnabled())await refresh.click();await page.waitForTimeout(550)}
  assert(await approve.isEnabled());assert.equal(count('/draft/prepare'),before);assert.equal(count('/draft/approve'),0)
  await shot('human-preview');const publishing=page.waitForResponse(r=>path(r).endsWith('/draft/approve'))
  await approve.click();const published=await publishing,receipt=await published.json();assert.equal(published.status(),200,JSON.stringify(receipt));assert.equal(receipt.committed,true)
  assert.equal(published.request().postDataJSON().draftId,draftId);assert.match(published.request().postDataJSON().reviewDigest,/^[a-f0-9]{64}$/)
  await page.getByRole('tab',{name:'Wiki'}).click();await by('Native QA calibration').click();await page.getByRole('heading',{name:'Native QA calibration',exact:true}).first().waitFor()
  await page.locator('article.fm-article summary').filter({hasText:/^来源与关联$/}).click();await page.getByRole('button',{name:/^来源 1 · Spec-A\.md · 版本 /}).click();const origin=page.getByRole('dialog',{name:'查阅原文'})
  await by('打开此版本原件',origin).click();const file=origin.getByRole('link',{name:/保存此版本原件/});await file.waitFor();assert((await origin.innerText()).includes('2.35 mm'))
  const download=page.waitForEvent('download');await file.click();assert.equal(createHash('sha256').update(await readFile(await(await download).path())).digest('hex'),createHash('sha256').update(sample).digest('hex'));await shot('immutable-source')
  mark('actual native Pi local deterministic Agent reads the stated version and submits one candidate; after page reload explicit human review publishes it and resolves exact original SHA')
 }
 assert.deepEqual([...offline],[]);assert.deepEqual(pageErrors,[]);if(!compile)assert.equal(count('/session/prompt'),0);mark('no external request or browser error; no implicit Agent submission')
 await writeFile(join(out,'unified-libraries-result.json'),JSON.stringify({checks,fixture:'local synthetic, no cloud inference',pageErrors,blocked:[...offline],initialSession:A,managedWorkspace:w.workspaceId,managedSession:b.boundSessionId},null,2),{mode:0o600})
}catch(e){console.error('FAIL',stage,safe(e.message),JSON.stringify(failures.slice(-8)),JSON.stringify(pageErrors));await shot('failure');console.error('Accessible buttons:',JSON.stringify((await page.getByRole('button').allTextContents()).filter(Boolean).slice(-50)));process.exitCode=1}
finally{await browser.close()}
