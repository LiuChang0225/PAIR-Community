// Full RC4/Pi browser. After the unsent-draft check, sends only to the explicitly installed local deterministic QA adapter.
// Requires the task UI and panel host patches together, in an isolated local QA profile.
import assert from 'node:assert/strict'
import {realpath,readFile,writeFile,mkdir} from 'node:fs/promises'
import {join,dirname,basename,isAbsolute} from 'node:path'
import {fileURLToPath,pathToFileURL} from 'node:url'

assert.equal(process.env.PAIR_NATIVE_QA_DISPOSABLE,'YES')
assert.equal(process.env.PAIR_NATIVE_QA_KC_PARITY,'YES')
const lab=await realpath(fileURLToPath(new URL('../.lab/',import.meta.url)))
const job=await realpath(process.argv[2]);assert.equal(dirname(job),lab);assert.match(basename(job),/^native-full-shell-/)
const info=JSON.parse(await readFile(join(job,'qa-origin.private.json'),'utf8'))
assert.equal(info.job,job);assert.equal(new URL(info.origin).hostname,'127.0.0.1');assert.equal(new URL(info.url).origin,info.origin)
const pw=process.env.PAIR_TEST_PLAYWRIGHT_ENTRY,binary=process.env.PAIR_TEST_CHROMIUM
assert(isAbsolute(pw)&&isAbsolute(binary))
const {chromium}=await import(pathToFileURL(pw).href)
const browser=await chromium.launch({headless:true,executablePath:binary,args:['--disable-background-networking','--disable-sync','--no-first-run']})
const page=await browser.newPage({viewport:{width:1700,height:960},locale:'en-US'});page.setDefaultTimeout(20000)
const out=join(job,'browser-proof');await mkdir(out,{recursive:true})
const names=[],errors=[],external=[],requests=[],responses=[],binds=[]
const state=()=>page.evaluate(async()=>await(await fetch('/api/pair-kc/v1/state')).json())
const button=(name,root=page)=>root.getByRole('button',{name,exact:true})
const shot=name=>page.screenshot({path:join(out,'kb-native-panel-'+name+'.png')})
let stage='boot'
try {
  await page.route('**/*',route=>{const u=new URL(route.request().url());if(u.origin===info.origin||['data:','blob:','about:'].includes(u.protocol))return route.continue();external.push(u.hostname);return route.abort()})
  page.on('pageerror',e=>errors.push(e.message));page.on('request',r=>requests.push(new URL(r.url()).pathname))
  page.on('response',r=>{const p=new URL(r.url()).pathname;if(r.status()>=400)responses.push({path:p,status:r.status()});if(p==='/api/pair-kc/v1/authority/panel/bind'&&r.ok())void r.json().then(x=>binds.push(x.target))})
  await page.goto(info.url);await page.getByText('Default workspace',{exact:true}).first().waitFor()
  const main=page.locator('[data-conversation-variant="main"][data-conversation-session]').first();await main.waitFor()
  const A=await main.getAttribute('data-conversation-session'),adraft='A fixture private NOT for the KB conversation'
  const editor=root=>root.locator('[contenteditable=true]').first();await editor(main).fill(adraft);await editor(main).blur()
  await page.locator('button.pairKbLiteFooter').click()
  const choose=page.getByLabel('可管理的 PAIR 工作区'),bind=button('在当前会话启用知识库'),first=button('创建第一个知识库')
  await choose.or(bind).or(first).first().waitFor()
  if(await choose.isVisible()){await choose.selectOption({index:1});await button('在此工作区管理知识库').click()}else if(await bind.isVisible())await bind.click()
  await first.click();const dialog=page.getByRole('dialog');await dialog.getByLabel('知识库名称').fill('Panel QA');await button('创建',dialog).click()
  const beforeCreates=()=>requests.filter(p=>p==='/api/session/create').length
  await button('PAIR Agent').waitFor();const initialCreates=beforeCreates()
  stage='register two synthetic Markdown originals through browser'
  const take=page.waitForEvent('filechooser');await button('导入文档').click();await (await take).setFiles(['selected.md','other.md'].map(name=>({name,mimeType:'text/markdown',buffer:Buffer.from('# Fixture '+name+'\nJust synthetic text.\n')})))
  await button('导入这 2 份原件').click()
  const version=page.getByRole('checkbox',{name:'选择 selected.md',exact:true});await version.waitFor()
  await version.check()
  const full=await state();assert.equal(full.vault.documents.length,2);const doc=full.vault.documents.find(d=>d.title==='selected.md'),dst=full.vault.documents.find(d=>d.title==='other.md')
  const frozen={docId:doc.docId,versionId:doc.activeVersionId};assert(frozen.versionId&&dst.activeVersionId)
  assert.equal(beforeCreates(),initialCreates)
  stage='open scoped B in actual native PAIR conversation'
  await button('PAIR Agent').click()
  const embedded=page.locator('[data-conversation-variant="embedded"]');await embedded.waitFor()
  const B=await embedded.getAttribute('data-conversation-session');assert.notEqual(B,A);assert(B)
  const rail=page.getByRole('complementary',{name:'知识库中的 PAIR 对话'})
  assert.equal((await editor(embedded).innerText()).trim(),'')
  const exact=await state();assert.equal(exact.scope.sessionId,B);assert.equal(exact.vault.snapshotId,full.vault.snapshotId)
  assert.deepEqual(exact.effectiveDocVersions.map(({docId,versionId})=>({docId,versionId})),[frozen]);assert.equal(exact.vault.documents.some(d=>d.docId===dst.docId),false)
  assert.equal(beforeCreates(),initialCreates+1);assert.equal(binds[0].mode,'documents');names.push('A and B are distinct native sessions; no automatic B creation; exact selected original and library snapshot, no other source or A draft')
  const model=button('Select model',embedded),attachment=button('Add files or run commands',embedded);await model.waitFor();await attachment.waitFor();await button('Send message',embedded).waitFor()
  await attachment.click();await page.getByText('File',{exact:true}).waitFor()
  await page.keyboard.press('Escape');await model.click();assert.equal(await model.getAttribute('aria-expanded'),'true');await page.locator('[data-model-menu]').waitFor();await page.keyboard.press('Escape')
  await shot('bound-source');names.push('native editable composer, attachment action menu and model selector')
  stage='stage a query, retain B on closing, reopen and hand off'
  await rail.getByRole('button',{name:'查询与关系探索'}).click();await button('将查询放入对话',rail).click();await embedded.locator('[contenteditable=true]').filter({hasText:'只做查询'}).waitFor()
  const draft=(await editor(embedded).innerText()).trim();assert.match(draft,/查询/);assert(!draft.includes(adraft))
  for(const t of binds){assert.equal(t.sessionId,B);assert.equal(t.grantGeneration,exact.scope.grantGeneration);assert.equal(t.selectionEpoch,exact.scope.selectionEpoch);assert.equal(t.snapshotId,full.vault.snapshotId);assert.deepEqual(t.docVersions,[frozen])}
  await button('收起知识库对话',rail).click();await button('PAIR Agent').click();await embedded.waitFor()
  assert.equal(await embedded.getAttribute('data-conversation-session'),B);assert.equal((await editor(embedded).innerText()).trim(),draft)
  await button('在主窗口打开',rail).click();await main.waitFor();assert.equal(await main.getAttribute('data-conversation-session'),B);assert.equal((await editor(main).innerText()).trim(),draft)
  assert.equal(beforeCreates(),initialCreates+1);assert.equal(binds.some(t=>t.sessionId!==B),false)
  assert(!requests.some(p=>/\/(?:prompt|submitPrompt|generate|draft\/prepare|distill\/prepare)$/.test(p)))
  names.push('native B draft and scope across common tasks, collapse/reopen and main handoff; no send for the shortcut')
  await shot('main-handoff')

  // Re-open the same companion and explicitly send two synthetic messages. The
  // native Session and native tool executor are real; the LOCAL adapter alone
  // returns deterministic fixtures and rejects any other provider/model.
  assert.equal(process.env.PAIR_NATIVE_QA_FIXTURE_MODEL,'YES')
  stage='send from embedded B, see real native messages and scoped tool result'
  await page.locator('button.pairKbLiteFooter').click()
  await button('PAIR Agent').or(button('收起 Agent')).first().waitFor()
  if(await button('PAIR Agent').isVisible())await button('PAIR Agent').click()
  await embedded.waitFor();assert.equal(await embedded.getAttribute('data-conversation-session'),B)
  const history=embedded.locator('[data-chat-flow]')
  const sent='Synthetic panel conversation, from B only.'
  await editor(embedded).fill(sent);await button('Send message',embedded).click()
  await history.getByText(sent,{exact:true}).waitFor()
  await history.getByText('QA fixture: no external model call.',{exact:true}).waitFor()
  const queryMessage='QA_ONLY_NATIVE_PANEL_READ Verify the synthetic library without writing.'
  const responseText='QA native panel: real scoped query completed without external model.'
  await editor(embedded).fill(queryMessage);await button('Send message',embedded).click()
  await history.getByText(queryMessage,{exact:true}).waitFor()
  await history.getByText(responseText,{exact:true}).waitFor({timeout:30000})
  const proofFile=JSON.parse(await readFile(join(job,'deterministic-pi-model-receipt.json'),'utf8'))
  assert.equal(proofFile.fixture,true);assert.ok(proofFile.actualNativeTools.includes('kc_query_vault'))
  const executed=proofFile.nativeSourceReceipts.find(x=>x.kind==='actual-native-panel-read');assert(executed?.callId)
  // Expand the real native turn-process disclosure, not a custom tool log.
  const tool=embedded.locator('[data-chat-flow-kind="tool-call"]').filter({hasText:/kc_query_vault|knowledge|vault|query|search/i}).last()
  await tool.waitFor({state:'attached'});const turn=await tool.getAttribute('data-chat-turn');assert.match(turn,/^[0-9]+$/)
  const disclosure=embedded.locator('button[data-turn-process="'+turn+'"]')
  // The final text can arrive before the turn-end disclosure button mounts. Wait
  // for the exact settled tool turn; don't toggle an already-open process closed.
  await disclosure.waitFor();if(await disclosure.getAttribute('aria-expanded')==='false')await disclosure.click()
  // Native chat can additionally group tool calls beneath "Called tools". In
  // that preference state users open the matching group after opening the turn.
  const group=embedded.locator('[data-chat-group-key]').filter({has:page.locator('[data-chat-flow-kind="tool-call"][data-chat-turn="'+turn+'"]')}).last()
  if(await group.count()){
    const inner=group.locator('button[data-process-activity][aria-controls][aria-expanded]').first()
    if(await inner.isVisible()&&await inner.getAttribute('aria-expanded')==='false')await inner.click()
  }
  await tool.waitFor();assert.ok((await tool.innerText()).trim())
  const toolLabel=(await tool.innerText()).trim()
  assert.equal((await state()).vault.snapshotId,full.vault.snapshotId);assert.equal((await state()).activeDrafts.length,0)
  await shot('embedded-transcript-and-tool')
  await button('收起知识库对话',rail).click();await button('PAIR Agent').click()
  await embedded.waitFor();assert.equal(await embedded.getAttribute('data-conversation-session'),B)
  await history.getByText(responseText,{exact:true}).waitFor()
  await button('在主窗口打开',rail).click();await main.waitFor();assert.equal(await main.getAttribute('data-conversation-session'),B)
  await main.locator('[data-chat-flow]').getByText(sent,{exact:true}).waitFor()
  await main.locator('[data-chat-flow]').getByText(responseText,{exact:true}).waitFor()
  names.push('real native user, assistant and tool-call rendering, same B after collapse, and real native transcript after handoff')
  stage='refresh browser, continue explicit normal native B'
  await page.reload();await main.waitFor();assert.equal(await main.getAttribute('data-conversation-session'),B)
  await main.locator('[data-chat-flow]').getByText(sent,{exact:true}).waitFor()
  await main.locator('[data-chat-flow]').getByText(responseText,{exact:true}).waitFor()
  assert.equal(await main.locator('[data-chat-flow]').getByText(adraft,{exact:true}).count(),0)
  names.push('browser refresh reopens the explicitly chosen ordinary PAIR session with the same real transcript')
  await shot('native-restored-history')
  assert.equal(beforeCreates(),initialCreates+1)
  assert(!requests.some(p=>/\/(?:draft\/prepare|distill\/prepare)$/.test(p)))
  assert.equal(requests.filter(p=>p.endsWith('/api/pair-kc/v1/authority/panel/bind')).length,binds.length)
  assert.deepEqual(external,[]);assert.deepEqual(errors,[])
  const unexpected=responses.filter(r=>!['/api/pair-kc/v1/scope','/api/pair-kc/v1/selection'].includes(r.path)||r.status!==403)
  assert.deepEqual(unexpected,[])
  const proof={checks:names,nativeSessionA:A,nativeSessionB:B,source:frozen,snapshotId:full.vault.snapshotId,scopeGenerations:[...new Set(binds.map(t=>t.grantGeneration))],scopeEpochs:[...new Set(binds.map(t=>t.selectionEpoch))],normalSessionCreates:beforeCreates()-initialCreates,nativeBindings:binds.length,actualFixtureTool:executed.callId,nativeToolLabel:toolLabel,errors,external,nonSuccess:responses}
  await writeFile(join(out,'kb-native-panel.json'),JSON.stringify(proof,null,2));console.log(JSON.stringify(proof))
} catch(e){console.error('Native PAIR panel: '+stage,errors,responses.slice(-15),(await page.locator('body').innerText()).slice(-1400));throw e}
finally{await browser.close()}
