// Actual PAIR Mac web shell, isolated synthetic wiki, existing native conversation.
// No model adapter, external network, production profile, source or credential needed.
import assert from 'node:assert/strict'
import { mkdir, readFile, realpath, writeFile } from 'node:fs/promises'
import { basename, dirname, isAbsolute, join } from 'node:path'
import { fileURLToPath, pathToFileURL } from 'node:url'
import { createHash } from 'node:crypto'
const hash = bytes => createHash('sha256').update(bytes).digest('hex')
const root = await realpath(fileURLToPath(new URL('..', import.meta.url)))
const job = await realpath(process.argv[2])
assert.equal(process.env.PAIR_NATIVE_QA_DISPOSABLE, 'YES')
const fixtureConfigured=process.env.PAIR_NATIVE_QA_FIXTURE_MODEL==='YES'
const staleModel=process.env.PAIR_NATIVE_QA_STALE_MODEL==='YES',doubleClick=process.env.PAIR_NATIVE_QA_ASK_DOUBLE_CLICK==='YES',layoutCase=process.env.PAIR_NATIVE_QA_ASK_LAYOUT==='YES',interruptPrompt=process.env.PAIR_NATIVE_QA_ASK_INTERRUPTED==='YES'
assert(!staleModel||fixtureConfigured);assert(!layoutCase||fixtureConfigured&&!staleModel&&!interruptPrompt);assert(!interruptPrompt||fixtureConfigured&&!staleModel)
const fixtureMode=fixtureConfigured&&!staleModel
if(fixtureMode)assert.equal(process.env.PAIR_NATIVE_QA_ASK_LOCAL_SEND,'YES','explicit local-fixture send only')
assert.equal(dirname(job), await realpath(join(root, '.lab')))
assert.match(basename(job), /^native-full-shell-/)
const { origin, url, job: declaredJob } = JSON.parse(await readFile(join(job,'qa-origin.private.json')))
assert.equal(job, declaredJob); assert.equal(new URL(url).origin, origin); assert.equal(new URL(origin).hostname, '127.0.0.1')
const fixture = await realpath(join(job,'fixture-kc-original')), out = join(job,'reader-proof')
assert.equal(dirname(fixture), job); await mkdir(out,{recursive:true})
const library = '工程方法笔记', title = '测量窗口：先对齐，再比较', notePath = 'wiki/concepts/window.md'
const description='同一份测量记录，用不同时间窗汇总，可能得到相反结论。这篇笔记说明如何把两次观察放回相同条件。'
const chapters = ['先确认比较对象','把采样窗口对齐','记录例外，保留原文','核对后交接']
const markdown=[
  '# '+title,
  '## '+chapters[0],
  '比较两个读数之前，先写清楚三个条件：测了什么、从何时开始、持续了多久。缺少任何一项，数字相近也不代表条件相同。',
  '> 两次记录是否可比，取决于它们问的是不是同一个问题。',
  '## '+chapters[1],
  '以下是为说明方法设计的两组读数，并非真实项目参数。保留原始记录，不用汇总值替代它。',
  '| 观察项 | 第一组 | 第二组 |\n| --- | --- | --- |\n| 采样时长 | 12 秒 | 12 秒 |\n| 起点 | 稳定后 | 稳定后 |',
  '## '+chapters[2], '如果边界条件发生变化，分别描述两次观察，不要强行合并。',
  ...Array.from({length:20},(_,i)=>'观察记录 '+(i+1)+'：保留现场记下的时间窗、测量条件和原文编号。复核时逐项对照，不把尚未确认的解释写成结论。'),
  '## '+chapters[3], '交接时记录已确认项目和待核对项。另见 [[calibrator|校准笔记]]。'
].join('\n\n')
const related='窗口校对清单'
const wrap=(name,desc,body) => ['---','title: '+JSON.stringify(name),'description: '+JSON.stringify(desc),'type: concept','tags: [synthetic]','sources: [{id: workshop-notes, resource: /raw/qa-raw.md}]','updated: 2026-12-26','---',body,''].join('\n')
for(const [name,body] of [['window.md',wrap(title,description,markdown)],['review-checklist.md',wrap(related,'用于复查测量记录的合成清单。','# '+related+'\n\n参见 [[wiki/concepts/window|测量窗口]]。')]])
  await writeFile(join(fixture,'wiki','concepts',name),body,{flag:'wx',mode:0o600})
const clientFile=join(root,'client','index.js'), sourceBytes=await readFile(clientFile),sourceSha=hash(sourceBytes)
const pw=process.env.PAIR_TEST_PLAYWRIGHT_ENTRY, bin=process.env.PAIR_TEST_CHROMIUM
assert(isAbsolute(pw)&&isAbsolute(bin))
const {chromium}=await import(pathToFileURL(pw)); const browser=await chromium.launch({headless:true,executablePath:bin,args:['--disable-background-networking','--disable-sync','--no-first-run']})
const ctx=await browser.newContext({viewport:{width:1620,height:940},colorScheme:'light',locale:'en-US',reducedMotion:'reduce'})
const page=await ctx.newPage(); page.setDefaultTimeout(23000)
const errors=[], outside=[], requests=[], assets=[], assetReads=[], binds=[], snapshots=[];let interruptedPrompts=0
const delayBind=process.env.PAIR_NATIVE_QA_ASK_DELAY_BIND==='YES';const overlaps=[];let startedHolding;const held=new Promise(r=>{startedHolding=r});const navigationCase=process.env.PAIR_NATIVE_QA_ASK_NAV
if(navigationCase)assert(delayBind&&['switch','cancel'].includes(navigationCase))
const receipt={sourceSha,delayBind,kind:'native-mac-reader-synthetic',fixtureMode}
const button=(label,area=page)=>area.getByRole('button',{name:label,exact:true})
const state=()=>page.evaluate(async()=>{const r=await fetch('/api/pair-kc/v1/state');if(!r.ok)throw Error('bound state unavailable');return r.json()})
const screenshot=name=>page.screenshot({path:join(out,name+'.png'),animations:'disabled'})
const evidence=async(name,value)=>{snapshots.push([name,value]);await writeFile(join(out,'reader-evidence.json'),JSON.stringify({...receipt,snapshots},null,2))}
let stage='launch'
try {
  await ctx.route('**/*',r=>{const u=new URL(r.request().url());if(u.origin===origin||['blob:','data:','about:'].includes(u.protocol))return r.continue();outside.push(u.hostname);return r.abort()})
  if(delayBind)await page.addInitScript(()=>{
    const original=window.setInterval.bind(window);window.__pairQaPollTicks=0
    window.setInterval=(fn,ms,...a)=>typeof fn==='function'&&ms===2600?original(function(...xs){window.__pairQaPollTicks++;return fn.apply(this,xs)},ms,...a):original(fn,ms,...a)
  })
  if(interruptPrompt)await ctx.route('**/api/session/prompt',async route=>{interruptedPrompts++;await route.abort('connectionreset')})
  if(delayBind)await ctx.route('**/authority/panel/bind',async route=>{
    const response=await route.fetch({maxRedirects:0});assert.equal(response.status(),200)
    // Force the real backend's A→B commit to precede the reply by more than A's 2.6s poll.
    const target=(await response.json()).target,initial=await page.evaluate(()=>window.__pairQaPollTicks)
    const observed=await page.evaluate(async()=>{const r=await fetch('/api/pair-kc/v1/scope',{headers:{'x-pair-kc':'1'}});return (await r.json()).scope?.sessionId})
    assert.equal(observed,target.sessionId);startedHolding(target)
    await new Promise(resolve=>setTimeout(resolve,3800))
    await page.waitForFunction(i=>window.__pairQaPollTicks>i,initial,{timeout:6000})
    overlaps.push({ticks:(await page.evaluate(()=>window.__pairQaPollTicks))-initial,realCompanionScopeObserved:true})
    await route.fulfill({response})
  })
  page.on('pageerror',e=>errors.push(e.message));page.on('request',q=>requests.push(new URL(q.url()).pathname))
  page.on('response',r=>{
    const u=new URL(r.url())
    if(u.origin!==origin)return
    if(u.pathname.endsWith('/authority/panel/bind')&&r.ok())assetReads.push(r.json().then(x=>binds.push(x.target)))
    if(r.ok()&&(r.request().resourceType()==='script'||/(javascript|ecmascript)/i.test(r.headers()['content-type']||'')||/\.js($|\?)/i.test(r.url())))assetReads.push(r.body().then(buf=>{const start=buf.indexOf(sourceBytes);assets.push({path:u.pathname,hash:start>=0?hash(buf.subarray(start,start+sourceBytes.length)):hash(buf),embedded:start>=0,bytes:buf.length})},()=>{}))
  })
  await page.goto(url);await page.getByText('Default workspace',{exact:true}).first().waitFor()
  const main=page.locator('[data-conversation-variant="main"][data-conversation-session]').first()
  await main.waitFor()
  const A=await main.getAttribute('data-conversation-session');assert(A)
  if(staleModel){
    await page.getByRole('button',{name:'Set up a model'}).first().waitFor()
    const catalog=JSON.parse(await readFile(join(job,'official-local-model-catalog.json'),'utf8'))
    assert.deepEqual(catalog,{provider:'pair-kb-lite-local-qa',model:'deterministic-synthetic',actualAdapter:true,listed:false})
  }else if(fixtureMode){
    const chosen=main.getByRole('button',{name:/Select model.*QA local deterministic/i});
    await chosen.waitFor({timeout:15000});
    const catalog=JSON.parse(await readFile(join(job,'official-local-model-catalog.json'),'utf8'));
    assert.deepEqual(catalog,{provider:'pair-kb-lite-local-qa',model:'deterministic-synthetic',actualAdapter:true,listed:true});
  }
  await page.locator('button.pairKbLiteFooter').click()
  const choose=page.getByLabel('可管理的 PAIR 工作区'),bind=button('在当前会话启用知识库'),fresh=button('创建第一个知识库')
  await choose.or(bind).or(fresh).first().waitFor()
  if(await choose.isVisible()){await choose.selectOption({index:1});await button('在此工作区管理知识库').click()}else if(await bind.isVisible())await bind.click()
  await fresh.waitFor();stage='import through the native manager'
  await button('导入已有知识库').click();const dialog=page.getByRole('dialog',{name:'导入已有知识库'})
  await button('选择本机文件夹',dialog).click();await dialog.getByLabel('知识库名称').fill(library)
  await dialog.getByLabel('允许读取所选目录，生成预览').check();await button('预览知识库',dialog).click()
  await dialog.getByText('查看目录与文件变更').waitFor();await dialog.getByLabel('我已核对目录、变更和使用方式').check();await button('确认导入副本',dialog).click()
  await button('导入文件夹').waitFor();await page.getByRole('tab',{name:'Wiki',exact:true}).click()
  const article=page.locator('article.fm-article'),reader=article.locator('.kb-native-reading'),nativeTitle=article.getByRole('heading',{name:title,exact:true})
  const tree=page.getByRole('navigation',{name:'Wiki 目录'})
  await tree.getByRole('button',{name:new RegExp('window.md|'+title)}).first().click();await nativeTitle.waitFor()
  await reader.getByRole('heading',{name:chapters[0]}).waitFor();const old=await state();stage='verify exact loaded client'
  await Promise.all(assetReads)
  const served=assets.find(x=>x.hash===sourceSha)
  if(!served)console.error('KB bundle candidates',{scripts:assets.map(x=>x.path).slice(-15),other:Array.from(new Set(requests)).filter(x=>!x.startsWith('/api/')||/assets|module|entry|client/.test(x)).slice(-18)})
  assert( served, 'The loaded browser script is not byte-identical to the candidate client')
  await evidence('loaded',{sourceSha,asset:served.path,mainSeparate:!!A})
  stage='wide reader';const ask=button('Ask PAIR',article), outline=page.getByRole('navigation',{name:'本文目录'}),rail=page.getByRole('complementary',{name:'知识库中的 PAIR 对话'})
  const wrap=page.locator('section.fm-reading-mode > .kb-wrap'),portal=page.locator('[data-conversation-variant="embedded"]')
  const editor=portal.locator('[contenteditable=true]').first(),byline=article.locator('.fm-reader-lead')
  const settleSize=()=>page.evaluate(()=>new Promise(done=>{let last='',same=0;const step=()=>{const el=document.querySelector('.fm-reading-mode .kb-wrap'),a=el?.getBoundingClientRect(),sig=a?.x+':'+a?.width+':'+a?.height;if(last===sig)same++;else same=0;last=sig;if(same>18)done();else requestAnimationFrame(step)};step()}))
  await ask.waitFor();await byline.getByText(description,{exact:true}).waitFor()
  assert.equal(await button('Ask PAIR').count(),1);assert.equal(await button('PAIR Agent').count(),0)
  await outline.waitFor();assert.deepEqual(await outline.getByRole('button').allTextContents(),chapters)
  assert.equal(await nativeTitle.count(),1)
  const mainMeasurements=await article.evaluate(el=>{const title=el.querySelector('.fm-reader-title'),p=el.querySelector('.kb-native-reading p');return {width:el.clientWidth,proseWidth:p.getBoundingClientRect().width,titlePx:parseFloat(getComputedStyle(title).fontSize),bodyPx:parseFloat(getComputedStyle(p).fontSize),theme:document.documentElement.style.colorScheme}})
  assert.equal(mainMeasurements.bodyPx,17,'Native Markdown paragraph must use the desktop reader 17px token');assert(mainMeasurements.titlePx >= mainMeasurements.bodyPx*1.6);assert(mainMeasurements.proseWidth <= 760);assert.equal(mainMeasurements.theme,'light')
  assert.equal(await reader.locator('table tbody tr').count(),2)
  await screenshot('01-wide-reading');await evidence('wide',mainMeasurements)
  stage='original sources on demand';const refs=article.locator('summary',{hasText:/^来源与关联$/})
  await refs.waitFor();assert.equal(await refs.evaluate(e=>e.parentElement.open),false)
  await refs.click();await button('核对来源',article).click();const src=page.getByRole('dialog',{name:'核对来源文件'})
  await src.locator('pre').filter({hasText:'Synthetic source: engineering review'}).waitFor()
  await button('关闭',src).first().click()
  assert(await button('在图谱中查看关联',article).isVisible());await refs.click()
  // The graph itself remains the reference authority. Do not claim that a
  // collapsed footer contains backlinks unavailable in the authorized note DTO.
  const readOrigin=page.url();await outline.getByRole('button',{name:chapters[2]}).click()
  assert.equal(page.url(),readOrigin);await page.waitForFunction(()=>document.querySelector('.fm-reading-mode > .kb-wrap')?.scrollTop>120)
  const anchor=()=>reader.getByRole('heading',{name:chapters[2],exact:true}).evaluate(n=>Math.round(n.getBoundingClientRect().top))
  const beforeY=await anchor(),beforeTop=await wrap.evaluate(e=>e.scrollTop)
  assert(beforeY>=-8 && beforeY<650,'outlined section must actually be in view: '+beforeY);const initialCreates=requests.filter(x=>x==='/api/session/create').length
  const sheet=page.getByRole('dialog',{name:'询问 PAIR'}),question=sheet.getByRole('textbox',{name:'你的问题'}),handoff=sheet.getByRole('button',{name:'发送给 PAIR'})
  const promptOne='这里为什么要先对齐观察窗口？',selectedTerm='如果边界条件发生变化'
  async function openAsk(q){await ask.click();await sheet.waitFor();await question.fill(q);await handoff.click()}
  const countCreates=()=>requests.filter(x=>x==='/api/session/create').length
  stage='local Ask popover starts without a session or model';await ask.click();await sheet.waitFor()
  assert.equal(await portal.count(),0);assert.equal(await handoff.isDisabled(),true);assert.equal(countCreates(),initialCreates);assert.equal(binds.length,0)
  await question.fill('留在第一页，不要带到别的知识页');await tree.getByRole('button',{name:related,exact:true}).click();await sheet.waitFor({state:'detached'});await article.getByRole('heading',{name:related,exact:true}).waitFor();await ask.click();await question.waitFor()
  assert.equal(await question.inputValue(),'');assert.equal(await sheet.getByText(title,{exact:true}).count(),0);assert.equal(await portal.count(),0);assert.equal(binds.length,0)
  await question.press('Escape');await tree.getByRole('button',{name:new RegExp('window.md|'+title)}).first().click();await nativeTitle.waitFor();await outline.getByRole('button',{name:chapters[2]}).click();await ask.click();await sheet.waitFor()
  const logo=ask.locator('img.fm-pair-day');assert.equal(await logo.getAttribute('src'),'/pair/seal-micro-light.svg')
  await logo.evaluate(el=>el.decode());assert(await logo.evaluate(el=>el.naturalWidth>0),'actual PAIR brand image must be served')
  assert(await sheet.getByText(library,{exact:true}).isVisible());assert(await sheet.getByText(title,{exact:true}).isVisible())
  const suggested=sheet.getByRole('button',{name:'“'+chapters[0]+'”这一节讲的是什么？'});await suggested.click();assert.equal(await question.inputValue(),await suggested.innerText());assert.equal(countCreates(),initialCreates)
  await question.fill(promptOne);await question.press('Escape');await sheet.waitFor({state:'detached'});assert.equal(await ask.evaluate(e=>e===document.activeElement),true);assert.equal(await wrap.evaluate(e=>e.scrollTop),beforeTop)
  await ask.click();await sheet.waitFor();assert.equal(await question.inputValue(),promptOne);await screenshot('02a-popover')
  await question.press('Escape');await sheet.waitFor({state:'detached'})
  stage='selection asks for the exact selected excerpt';await reader.locator('p').filter({hasText:selectedTerm}).evaluate((p,t)=>{const text=p.firstChild,r=document.createRange(),from=text.textContent.indexOf(t);r.setStart(text,from);r.setEnd(text,from+t.length);const s=window.getSelection();s.removeAllRanges();s.addRange(r)},selectedTerm)
  const fromSelection=button('问这段',article);await fromSelection.waitFor();await fromSelection.click();await sheet.waitFor();assert.equal(await sheet.getByRole('blockquote').textContent(),selectedTerm);await screenshot('02b-selected-text')
  assert.equal(countCreates(),initialCreates);assert.equal(await portal.count(),0);assert.equal(binds.length,0)
  await question.fill(promptOne);stage='actual native Ask with article';if(doubleClick)await handoff.dblclick({delay:30});else await handoff.click()
  if(navigationCase){
    const t=await held;stage='physical navigation during the real foreground authority transfer'
    if(navigationCase==='switch')await tree.getByRole('button',{name:related,exact:true}).click()
    else await button('取消本次提问',article).click()
    const dest=navigationCase==='switch'?related:title
    await page.getByText('已取消本次提问，未发送。',{exact:true}).waitFor()
    await article.getByRole('heading',{name:dest,exact:true}).waitFor()
    assert.equal(await portal.count(),0);assert.equal(await page.getByRole('button',{name:'在当前会话启用知识库'}).count(),0)
    assert.equal(await tree.isVisible(),true);const rebound=await state();assert.equal(rebound.scope.sessionId,t.sessionId);assert.equal(rebound.selectedVaultId,old.selectedVaultId)
    assert(overlaps[0]?.ticks>0);assert.equal(requests.filter(x=>x==='/api/session/prompt').length,0);assert.deepEqual(outside,[]);assert.deepEqual(errors,[])
    await screenshot('06-cancelled-reading');await evidence('explicitNavigation',{gesture:navigationCase,sameVault:true,freshScope:true,chosenArticle:dest,noPrompt:true,noEnableOrSessionPanel:true,realPollTicks:overlaps[0].ticks})
    console.log('PASS real slow bind: user '+navigationCase+' retains library and chosen article; no model or second bind required.')
  }else{
  await portal.waitFor();await rail.waitFor()
  await nativeTitle.waitFor();await reader.getByRole('heading',{name:chapters[2]}).waitFor()
  if(delayBind){assert(overlaps[0]?.ticks>0);await evidence('verifiedOverlap',{...overlaps[0],minimumHeldMs:3800})}
  const B=await portal.getAttribute('data-conversation-session')
  assert(B&&B!==A);assert.equal(await rail.locator('[data-kb-native-agent]').getAttribute('data-kb-native-agent'),B)
  await editor.waitFor()
  if(interruptPrompt){
    stage='one synthetic prompt transport disconnect after explicit Ask'
    await rail.getByRole('status').filter({hasText:'尚未确认原生 PAIR 是否接纳'}).waitFor({timeout:25000})
    const prompt=(await editor.innerText()).trim();assert(prompt.includes(promptOne));assert(prompt.includes(selectedTerm))
    assert.equal(interruptedPrompts,1);assert.equal(await rail.getByText('原生 PAIR 已接纳本次问题',{exact:false}).count(),0)
    await page.waitForTimeout(3200);assert.equal(interruptedPrompts,1)
    assert.equal(await portal.getByText('QA fixture: no external model call.',{exact:true}).count(),0)
    assert.deepEqual(outside,[]);await screenshot('10-uncertain-host-transport')
    await evidence('uncertainReceipt',{realNativeInput:true,brokenLocalTransportOnly:true,oneAttempt:interruptedPrompts===1,stillEditableDraft:true,falseAcceptance:false,autoretry:false,outbound:outside.length,pageErrors:errors.length})
    console.log('PASS real native Host uncertainty accurately reported; original draft preserved and no autosend/retry by Ask.')
  }else if(fixtureMode){
    stage='explicit Ask reaches native submit once with a local-only QA adapter'
    const history=portal.locator('[data-chat-flow]').first(),fixtureAnswer='QA fixture: no external model call.'
    await rail.getByRole('status').filter({hasText:'原生 PAIR 已接纳本次问题'}).waitFor({timeout:12000})
    await history.getByText(fixtureAnswer,{exact:true}).waitFor({timeout:20000})
    assert((await history.innerText()).includes(promptOne));assert((await history.innerText()).includes(selectedTerm));assert.equal(await history.getByText(fixtureAnswer,{exact:true}).count(),1)
    assert.equal(requests.filter(x=>x==='/api/session/prompt').length,1);assert.equal(requests.filter(x=>x==='/api/session/create').length-initialCreates,1)
    await screenshot('05-native-local-fixture');await evidence('actualNativeSubmit',{onePrompt:true,doubleClick,explicit:true,scopedB:B!==A,questionAndExactQuote:true,localDeterministicAdapterOnly:true,outside:outside.length})
    assert.deepEqual(outside,[]);assert.deepEqual(errors,[])
    console.log('PASS explicit, single native PAIR submit to B; disposable deterministic local adapter, not a live model.')
    if(layoutCase){
    stage='native right sidebar default width, physical drag and persistence';
    await button('在主窗口打开',rail).click();
    await page.locator('[data-conversation-variant="main"][data-conversation-session="'+B+'"]').waitFor();
    const expand=page.locator('button[data-sidebar-right-expand]'),close=page.getByRole('button',{name:'Collapse right sidebar',exact:true}),bar=page.locator('[data-rightbar-col]');
    const width=()=>bar.evaluate(e=>Math.round(e.getBoundingClientRect().width));
    const targetWidth=async n=>await page.waitForFunction(n=>Math.abs(Math.round(document.querySelector('[data-rightbar-col]').getBoundingClientRect().width)-n)<=2,n,{timeout:5000});
    await page.setViewportSize({width:1280,height:900});await expand.waitFor();await expand.click();await targetWidth(371);
    const auto1280=await width();await page.setViewportSize({width:1500,height:900});await targetWidth(400);const auto1500=await width();
    await page.setViewportSize({width:1280,height:900});await targetWidth(371);
    const handle=page.locator('[data-side="rightbar"]');const box=await handle.boundingBox();
    assert(box);
    const x=box.x+box.width/2,y=Math.min(box.y+box.height/2,480);await page.mouse.move(x,y);await page.mouse.down();await page.mouse.move(x-99,y,{steps:14});await page.mouse.up();
    await targetWidth(470);const dragged=await width();await screenshot('08-native-rightbar-dragged');
    await close.click();await expand.waitFor();await expand.click();await targetWidth(470);
    await page.reload();await page.locator('[data-conversation-variant="main"]').first().waitFor();
    if(await expand.isVisible())await expand.click();
    await targetWidth(470);const persisted=await width();await screenshot('09-native-rightbar-reload');
    assert.deepEqual(outside,[]);assert.deepEqual(errors,[]);
    await evidence('rightbarNative',{auto1280,auto1500,dragged,persisted,ordinaryMainSession:true});
    console.log('PASS real adaptive right sidebar and physical drag persisted across browser reload.');
    }

  } else {
  await editor.filter({hasText:notePath}).waitFor()
  const prompt=(await editor.innerText()).trim();assert(prompt.includes(library));assert(prompt.includes(promptOne));assert(prompt.includes(selectedTerm));assert(!prompt.includes(description));assert(!prompt.includes('两次记录是否可比'))
  await button('Set up a model',portal).waitFor();await button('Send message',portal).waitFor();assert(await button('Send message',portal).isDisabled());await portal.locator('[data-pair-model-notice]').waitFor()
  assert.equal(await ask.getAttribute('aria-expanded'),'true');assert.equal(await outline.isVisible(),false);assert.equal(await rail.locator('.fm-page-task-label strong').textContent(),title);assert.equal(await rail.locator('.fm-page-task-label strong').getAttribute('title'),notePath)
  await Promise.all(assetReads);const freshState=await state(),binding=binds.at(-1)
  assert(binding);assert.equal(binding.notePath,notePath);assert.equal(binding.taskKind,'query')
  assert.equal(binding.sessionId,B);assert.equal(binding.projectId,old.scope.projectId);assert.equal(binding.vaultId,old.selectedVaultId);assert.equal(binding.snapshotId,old.vault.snapshotId)
  assert.equal(freshState.scope.sessionId,B);assert.equal(binding.grantGeneration,freshState.scope.grantGeneration);assert.equal(binding.selectionEpoch,freshState.scope.selectionEpoch)
  assert.deepEqual(binding.docVersions,old.selectionMode==='documents'?old.effectiveDocVersions:[])
  assert.equal(requests.filter(x=>x==='/api/session/create').length,initialCreates+1)
  await screenshot('02a-native-ask-same-paragraph');await evidence('ask',{localPopoverNoBinding:true,localPopoverNoSession:true,officialBrandAssets:true,localSuggestions:true,selectedQuoteExact:true,keyboardDismiss:true,questionDraftRoundTrip:true,sameLibrary:true,sameSnapshot:true,notePath:binding.notePath,mode:binding.mode,distinctFromMain:A!==B,nativeComposerPresent:true,unsentContextDraft:true})
  await button('收起知识库对话',rail).click();await rail.waitFor({state:'detached'});await outline.waitFor()
  await page.waitForFunction(({c,y})=>{const h=[...document.querySelectorAll('article .kb-native-reading :is(h2,h3)')].find(el=>el.textContent===c);return h&&Math.abs(h.getBoundingClientRect().top-y)<48},{c:chapters[2],y:beforeY},{timeout:5000})
  const afterY=await anchor(),afterTop=await wrap.evaluate(e=>e.scrollTop)
  assert(Math.abs(afterY-beforeY)<48);assert.equal(await ask.getAttribute('aria-expanded'),'false')
  await evidence('returned',{beforeY,afterY,beforeTop,afterTop,articleRetained:await nativeTitle.isVisible()})
  // Capture the normal product entry at page top as well as the retained paragraph.
  await wrap.evaluate(el=>el.scrollTo({top:0,behavior:'instant'}));await openAsk('请概括本页。');await portal.waitFor();await editor.filter({hasText:notePath}).waitFor()
  await nativeTitle.waitFor();await settleSize();await screenshot('02-native-ask')
  await button('收起知识库对话',rail).click();await rail.waitFor({state:'detached'})
  stage='narrow/dark native reader';await wrap.evaluate(el=>el.scrollTo({top:0,behavior:'instant'}));await button('Settings').click();await button('Dark').click();await button('Close').click()
  await page.waitForFunction(()=>document.documentElement.style.colorScheme==='dark'&&document.body.hasAttribute('data-ds-dark-theme'))
  await page.setViewportSize({width:430,height:870});await nativeTitle.waitFor();await settleSize()
  const narrowBounds=await article.evaluate(el=>{const rect=el.getBoundingClientRect(),p=getComputedStyle(el);const wrap=el.closest('.kb-wrap');return {left:rect.left,right:rect.right,width:rect.width,viewport:innerWidth,wrapWidth:wrap.clientWidth,scrollWidth:wrap.scrollWidth,foreground:p.color,theme:document.documentElement.style.colorScheme}})
  assert.equal(narrowBounds.theme,'dark');assert(narrowBounds.scrollWidth<=narrowBounds.wrapWidth+2);assert(narrowBounds.right<=430.5);assert.equal(await outline.isVisible(),false)
  await screenshot('03-narrow-dark');await evidence('narrow',narrowBounds)
  await ask.click();await sheet.waitFor();const night=sheet.locator('img.fm-pair-night');await night.evaluate(el=>el.decode())
  assert(await night.isVisible());assert.equal(await sheet.locator('img.fm-pair-day').isVisible(),false)
  const sf=await sheet.boundingBox();assert(sf&&sf.x>=0&&sf.x+sf.width<=431);await screenshot('03b-dark-popover')
  await question.fill('请核对本页。');await question.press('Control+Enter');await portal.waitFor();assert.equal(await portal.getAttribute('data-conversation-session'),B);await editor.waitFor()
  const frame=await rail.boundingBox();assert(frame&&frame.width<=430.5&&frame.x>=-1)
  await settleSize();await screenshot('04-narrow-dark-ask')
  stage='preserve user draft across article changes'
  const privateDraft='我还没发这条问题，请保留我的草稿。'
  await editor.fill(privateDraft);await editor.blur()
  await page.setViewportSize({width:1620,height:940});await settleSize()
  const beforeRebind=binds.length,secondPath='wiki/concepts/review-checklist.md'
  await tree.getByRole('button',{name:related,exact:true}).click()
  await article.getByRole('heading',{name:related,exact:true}).waitFor();await rail.waitFor({state:'detached'});await Promise.all(assetReads)
  assert.equal(binds.length,beforeRebind,'Merely reading a different article must not rebind Agent')
  await ask.click();await sheet.waitFor();assert.equal(await sheet.getByText(related,{exact:true}).count(),1);assert.equal(await question.inputValue(),'');assert.equal(await sheet.getByRole('blockquote').count(),0)
  await question.fill('第二页的问题，不覆盖草稿。');await handoff.click();await portal.waitFor();await editor.filter({hasText:privateDraft}).waitFor();await Promise.all(assetReads)
  assert.equal((await editor.innerText()).trim(),privateDraft);assert.equal(binds.at(-1).notePath,secondPath)
  assert.equal(binds.every(x=>x.sessionId===B&&x.vaultId===old.selectedVaultId),true)
  await rail.getByText('保留了原有草稿。',{exact:false}).waitFor()
  await evidence('previousDraft',{sameKBSession:true,otherPageBindsOnlyOnAsk:true,userTextIntact:true})
  await button('收起知识库对话',rail).click();await rail.waitFor({state:'detached'})
  stage='open graph and check true inbound edge'
  await refs.click();await button('在图谱中查看关联',article).click()
  await page.getByTitle('KC 离线关系图与 Wiki 阅读器').waitFor()
  const graph=page.frameLocator('iframe.kb-frame'),lookup=graph.locator('#btn-mode-search')
  if(await graph.locator('#onboarding-card').isVisible())await graph.locator('#btn-dismiss-onboarding').click()
  if(!(await lookup.getAttribute('class')||'').includes('active'))await lookup.click()
  await graph.locator('#fed-search-input').fill(title)
  await graph.locator('.fed-card-title').filter({hasText:title}).first().click()
  await graph.locator('#inspector-markdown').filter({hasText:chapters[0]}).waitFor()
  const incoming=await graph.locator('#list-inbound .conn-chip').allTextContents()
  assert(incoming.some(x=>x.includes(related)),'The original KC graph must identify the synthetic page that actually links here')
  await evidence('nativeGraphBacklinks',{graphOpensFromFooter:true,incoming})
  const writes=requests.filter(x=>/\/(?:prompt|submitPrompt|generate|draft\/prepare|distill\/prepare)$/.test(x))
  assert.deepEqual(writes,[]);assert.deepEqual(errors,[]);assert.deepEqual(outside,[])
  await evidence('final',{unsent:true,outboundAttempts:outside.length,pageErrors:errors.length,newSessionCount:requests.filter(x=>x==='/api/session/create').length-initialCreates})
  console.log('PASS exact Mac native reader, current-page Ask, source, bound unsent PAIR session, preserved reading position, responsive dark theme.')

  }
  }
} catch(e) {
  await screenshot('incomplete')
  console.error('Stage:',stage,'UI:',(await page.locator('body').innerText()).slice(-1900));throw e
} finally {await browser.close()}
