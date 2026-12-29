// Full RC4/Pi browser and the explicit, synthetic, local test-only model: two actual native B turns.
// Requires the task UI and panel host patches together, in an isolated local QA profile.
import assert from 'node:assert/strict'
import {realpath,readFile,writeFile,mkdir} from 'node:fs/promises'
import {join,dirname,basename,isAbsolute} from 'node:path'
import {fileURLToPath,pathToFileURL} from 'node:url'

assert.equal(process.env.PAIR_NATIVE_QA_DISPOSABLE,'YES')
assert.equal(process.env.PAIR_NATIVE_QA_KC_PARITY,'YES');assert.equal(process.env.PAIR_NATIVE_QA_FIXTURE_MODEL,'YES')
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
const shot=name=>page.screenshot({path:join(out,'native-read-turn-'+name+'.png')})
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
  await button('PAIR Agent').click()
  const rail=page.getByRole('complementary',{name:'知识库中的 PAIR 对话'}),emb=rail.locator('[data-conversation-variant="embedded"]'),B=await emb.getAttribute('data-conversation-session')
  assert(B&&B!==A);const before=await state(),p=editor(emb),snapshot=before.vault.snapshotId
  assert.equal(before.scope.sessionId,B);assert.equal(before.activeDrafts.length,0)
  await rail.getByRole('button',{name:'查询与关系探索'}).click();await button('将查询放入对话',rail).click()
  await p.filter({hasText:'只做查询'}).waitFor();assert.match(await p.innerText(),/^【知识库只读查询】/)
  // Edit the existing native composer. Keep the visible first line and add a fixture instruction.
  await p.press('End');await p.press('ControlOrMeta+End');await p.press('Space');await p.pressSequentially('QA_ONLY_KB_TURN_READ')
  assert.match(await p.innerText(),/^【知识库只读查询】/);assert.equal((await state()).activeDrafts.length,0)
  await button('Send message',emb).click()
  await emb.getByText('Synthetic read complete; no knowledge changes.',{exact:true}).waitFor({timeout:45000})
  const afterRead=await state();assert.equal(afterRead.vault.snapshotId,snapshot);assert.equal(afterRead.activeDrafts.length,0)
  assert((await emb.innerText()).includes('QA_ONLY_KB_TURN_READ'))
  await shot('completed')
  // No new session, context grant or task mode required. Explicit normal next turn remains general.
  await p.fill('Please propose a private edit for human review. QA_ONLY_KB_TURN_WRITE')
  await button('Send message',emb).click()
  await emb.getByText('Synthetic follow-up proposed a private draft for human review.',{exact:true}).waitFor({timeout:45000})
  const afterWrite=await state();assert.equal(afterWrite.scope.sessionId,B);assert.equal(afterWrite.vault.snapshotId,snapshot);assert.equal(afterWrite.activeDrafts.length,1)
  assert.deepEqual(external,[]);assert.deepEqual(errors,[]);await shot('followup')
  const report={kind:'actual native B / test-only deterministic model',sameSession:true,readTool:'kc_list_notes',deniedPrivateProposalThisTurn:true,privateProposalsAfterRead:0,explicitFollowupPrivateProposals:1,publishedChanged:false,errors,external}
  await writeFile(join(out,'native-read-turn.json'),JSON.stringify(report,null,2));console.log(JSON.stringify(report))
}catch(e){await shot('incomplete').catch(()=>{});console.error(e.message,responses);throw e}finally{await browser.close()}
