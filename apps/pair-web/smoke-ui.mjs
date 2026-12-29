/**
 * Local acceptance harness, NOT part of normal startup. Uses the official pinned
 * Playwright dependency and an installed Chromium. No browser profile is reused.
 * No models, real accounts, installs or filesystem mutations outside the dedicated build.
 */
import assert from 'node:assert/strict'
import {spawn} from 'node:child_process'
import {mkdir, readFile, readdir, stat, writeFile} from 'node:fs/promises'
import {existsSync} from 'node:fs'
import {dirname, join, resolve} from 'node:path'
import {fileURLToPath} from 'node:url'
import {createRequire} from 'node:module'
import {once} from 'node:events'
import {connect} from 'node:net'
import {setTimeout as sleep} from 'node:timers/promises'
import {createCliFixture,installAuthFixture,verifyAuthSettings} from './auth-settings-fixture.mjs'
const root=resolve(dirname(fileURLToPath(import.meta.url)),'../..')
assert.equal(process.platform,'darwin','This signal/normal-exit harness is implemented for macOS; follow the manual native Windows checks.')
const [w,outArg,flag,...extra]=process.argv.slice(2)
assert(w&&outArg&&!extra.length&&(flag===undefined||flag==='--auth-fixtures'),'Usage: node …/smoke-ui.mjs <prepared DISPOSABLE build> <new evidence directory> [--auth-fixtures]')
const work=resolve(w), out=resolve(outArg), upstream=join(work,'upstream')
assert(!existsSync(out),'Evidence output must be a new directory.')
assert(!existsSync(join(work,'profile')),'This smoke accepts only a new disposable profile.')
await mkdir(out,{recursive:true,mode:0o700})
const cli=flag==='--auth-fixtures'?await createCliFixture(out):undefined
const pnpmStore=join(upstream,'node_modules','.pnpm')
const pw=join(pnpmStore,'playwright@1.61.1','node_modules','playwright')
const {chromium}=createRequire(import.meta.url)(pw)
const isolated=join(work,'smoke-home'),tmp=process.env.PAIR_TEST_SHORT_TMPDIR||join(work,'smoke-tmp')
await mkdir(isolated,{mode:0o700});if(!existsSync(tmp))await mkdir(tmp,{mode:0o700})
// Keep only normal OS paths needed for launching an isolated native process.
const childEnv={HOME:isolated,USERPROFILE:isolated,DSH_HOME:join(work,'profile'),TMPDIR:tmp,TEMP:tmp,TMP:tmp,
  XDG_CONFIG_HOME:join(isolated,'config'),XDG_CACHE_HOME:join(isolated,'cache'),XDG_DATA_HOME:join(isolated,'data'),
  LOCALAPPDATA:join(isolated,'local'),APPDATA:join(isolated,'roaming'),LANG:'en_US.UTF-8',NO_COLOR:'1',
  PATH:cli?cli.dir+':'+process.env.PATH:process.env.PATH,
  ...(cli?{PAIR_FIXTURE_AZ_LOG:cli.log}:{})}
for(const key of ['SystemRoot','SystemDrive','COMSPEC','PATHEXT','NUMBER_OF_PROCESSORS']) if(process.env[key]) childEnv[key]=process.env[key]
const child=spawn(process.execPath,[join(root,'scripts','pair-web.mjs'),'start','--work',work],{cwd:root,env:childEnv,stdio:['ignore','pipe','pipe'],windowsHide:true})
let output='',browser,result,port
const scrub=s=>s.replace(/(https?:\/\/[^\s]*[?&#](?:token|key|auth)=)[^\s"'&]+/ig,'$1[redacted]').replace(/token=[^\s&"']+/ig,'token=[redacted]')
for(const stream of [child.stdout,child.stderr])stream.on('data',b=>{output=(output+b).slice(-45000)})
const ended=once(child,'exit')
try {
  let url
  for(let i=0;i<1500;i++) {
    url=output.match(/http:\/\/127\.0\.0\.1:\d+\/\?token=[\w-]+/)?.[0]
    if(url)break
    if(child.exitCode!==null)throw Error('Host exited before ready: '+scrub(output).slice(-2500))
    await sleep(100)
  }
  assert(url,'Native host did not announce local login URL: '+scrub(output).slice(-1500))
  const origin=new URL(url).origin; port=Number(new URL(url).port)
  browser=await chromium.launch({headless:true,...(process.env.PAIR_TEST_CHROMIUM?{executablePath:process.env.PAIR_TEST_CHROMIUM}:{}),
    args:['--disable-background-networking','--disable-sync']})
  const ctx=await browser.newContext({viewport:{width:1360,height:900},locale:'zh-CN',serviceWorkers:'block'})
  await ctx.route('**/*',route=>{const u=new URL(route.request().url())
    return u.origin===origin||u.protocol==='data:'||u.protocol==='blob:'?route.continue():route.abort()})
  const fixture=cli?await installAuthFixture(ctx,origin):undefined
  const page=await ctx.newPage(), errors=[]
  page.on('pageerror',e=>errors.push(e.name))
  page.setDefaultTimeout(24000)
  await page.goto(url,{waitUntil:'domcontentloaded'})
  const navSkill=page.getByRole('button',{name:/研发技能|Engineering skills/i}).first()
  await navSkill.waitFor()
  assert.match(await page.title(),/PAIR/i)
  const addWorkspace=page.getByRole('button',{name:/^(添加工作区|Add workspace)$/i}).first()
  assert(await addWorkspace.isEnabled(),'Native Add Workspace entry must remain available')
  await navSkill.click()
  const cards=page.locator('button[data-content-id]');await cards.first().waitFor()
  const count=await cards.count()
  assert.equal(count,32,'Wrong catalog for the pinned PAIR source baseline')
  await page.screenshot({path:join(out,'engineering.png'),animations:'disabled'})
  await page.getByRole('button',{name:/连接器|Connectors/i}).first().click()
  await page.getByRole('button',{name:/自定义连接器|Custom connector/i}).first().waitFor()
  await page.getByText(/本地文件访问 MCP|Local filesystem MCP|Filesystem MCP/i).first().waitFor()
  await page.screenshot({path:join(out,'connectors.png'),animations:'disabled'})
  await page.getByRole('button',{name:/会议记录|Meeting notes|会议纪要|Meeting minutes/i}).first().click()
  await page.getByText(/还没有录音记录|No recordings yet|No meeting recordings/i).first().waitFor()
  await page.screenshot({path:join(out,'meetings.png'),animations:'disabled'})
  // Verify the actual owner-facing settings, not only that a TSX source compiled.
  const footer=page.locator('[data-slot="settings.launcher"]')
  const settings=footer.locator('button[data-signed-out="true"]').filter({has:page.locator('svg')}).first()
  await settings.waitFor()
  assert.match(await settings.getAttribute('aria-label'),/^(设置|Settings)$/i)
  assert.equal(await settings.getAttribute('aria-haspopup'),'dialog','Settings must open the panel directly')
  assert.equal(await footer.getByRole('button',{name:/^(账号菜单|Account menu|更多|More)$/i}).count(),0,'Signed-out account More still visible')
  await page.screenshot({path:join(out,'settings-footer.png'),animations:'disabled'})
  await settings.focus()
  await page.keyboard.press('Enter')
  const dialog=page.getByRole('dialog').first()
  await dialog.waitFor()
  assert.equal(await page.getByRole('menuitem').count(),0,'Direct keyboard Settings must not open a menu')
  await page.keyboard.press('Escape')
  await dialog.waitFor({state:'hidden'})
  await page.getByRole('button',{name:/^(收起侧边栏|Collapse sidebar)$/i}).first().click()
  await footer.locator('button[data-signed-out="true"][data-collapsed="true"]').waitFor()
  assert.equal(await settings.getAttribute('data-collapsed'),'true','Rail must keep its accessible icon-only Settings')
  await page.screenshot({path:join(out,'settings-footer-collapsed.png'),animations:'disabled'})
  await settings.click()
  await dialog.waitFor()
  await page.keyboard.press('Escape')
  await dialog.waitFor({state:'hidden'})
  await page.getByRole('button',{name:/^(打开侧边栏|Open sidebar)$/i}).first().click()
  await settings.click()
  await dialog.waitFor()
  const general=dialog.getByRole('button',{name:/^(通用设置|General)$/i}).first()
  await general.click()
  assert.equal(await dialog.getByRole('switch',{name:/上传.*Session Log|Upload session log/i}).count(),0,'Session-log upload preference remains')
  assert.equal(await dialog.getByText(/在使用官方模型 API 时上传 Session Log|Upload session log when using the official model API/i).count(),0)
  // Test the actual settings rows in both schemes. A fill borrowed from another
  // theme token can be almost invisible in light mode and very obvious in dark.
  for(const scheme of ['light','dark']) {
    await page.emulateMedia({colorScheme:scheme})
    await page.waitForFunction(dark=>document.body.hasAttribute('data-ds-dark-theme')===dark,scheme==='dark')
    const surfaces=await dialog.evaluate(panel=>{
      const paint=node=>getComputedStyle(node).backgroundColor
      const paper=paint(panel)
      const clear='rgba(0, 0, 0, 0)'
      const groups=[...panel.querySelectorAll('[data-slot="settings.general.group"]')].map(slot=>slot.parentElement)
      const fields=[...panel.querySelectorAll('button[aria-haspopup]:not([aria-pressed])')]
        .filter(b=>b.closest('[data-slot="settings.general.group"]')&&b.getBoundingClientRect().width>0)
        .map(paint).filter(c=>c!==clear)
      return {groups:groups.length,flat:[panel.querySelector('nav'),...groups].every(n=>[clear,paper].includes(paint(n))),
        fields:new Set(fields).size,overflow:panel.scrollWidth-panel.clientWidth}
    })
    assert(surfaces.groups>0&&surfaces.flat,'Settings groups and navigation must share the window surface')
    assert(surfaces.fields<=1,'Inconsistent fills on idle settings controls')
    assert(surfaces.overflow<=1,'The settings shell must fit the viewport')
    await page.screenshot({path:join(out,scheme==='light'?'general-settings.png':'general-settings-dark.png'),animations:'disabled'})
  }
  await page.emulateMedia({colorScheme:'light'})
  await page.locator('body:not([data-ds-dark-theme])').waitFor()
  await dialog.getByRole('button',{name:/^(模型|Models)$/i}).click()
  assert.equal(await dialog.getByRole('button',{name:/远程连接|Remote connection/i}).count(),0,'PAIR settings still exposes the stock remote tab')
  for(const name of [/^GitHub Copilot$/i,/^Azure OpenAI$/i,/^Qwen AI$/i])await dialog.getByText(name).first().waitFor()
  await page.screenshot({path:join(out,'model-settings.png'),animations:'disabled'})
  // Provider auth remains available; do not click a real login control.
  const edit=(provider)=>dialog.getByRole('button',{name:new RegExp('(?:编辑|Edit).*'+provider,'i')}).first()
  await edit('GitHub Copilot').click()
  await dialog.getByText('本地账号记录仅表示已保存授权；通过测试选定模型确认调用权限。',{exact:true}).waitFor()
  await dialog.getByRole('button',{name:'检查账号记录',exact:true}).waitFor()
  await dialog.getByRole('button',{name:/^登录账号$|^Sign in$/i}).first().waitFor()
  let authFixtures
  if(fixture&&cli)authFixtures=await verifyAuthSettings({dialog,page,out,edit,fixture,cli})
  else {
    await dialog.getByRole('button',{name:/^取消$|^Cancel$/i}).last().click()
    await edit('Azure OpenAI').click()
    await dialog.getByText('Microsoft Entra 公司账号',{exact:true}).last().waitFor()
    await dialog.getByRole('button',{name:/^登录账号$|^Sign in$/i}).first().waitFor()
    await dialog.getByRole('button',{name:/^取消$|^Cancel$/i}).last().click()
  }
  await dialog.getByRole('button',{name:/添加模型提供商|Add (?:model )?provider/i}).first().click()
  const selector=dialog.getByRole('combobox').filter({has:page.locator('option[value="opencode-go"]')}).first()
  await selector.waitFor()
  assert.equal(await selector.locator('option[value="opencode-go"]').textContent(),'OpenCode Go')
  await selector.selectOption('opencode-go') // local unsaved draft; no API key, no model request
  await page.screenshot({path:join(out,'provider-catalog.png'),animations:'disabled'})
  assert.deepEqual(errors,[],'Browser reported an uncaught JS error')
  result={platform:process.platform,arch:process.arch,node:process.versions.node,actualHost:true,route:'/',title:await page.title(),engineeringCards:count,sidebar:['engineering','connectors','meetings'],settings:{primary:['GitHub Copilot','Azure OpenAI','Qwen AI'],add:'OpenCode Go',remoteTab:false,feedback:false,productSignIn:false,directSettings:true,keyboardSettings:true,collapsedSettings:true,sessionLogUploadPreference:false,providerSignInControls:true},pageErrors:errors,modelCalls:0,...(authFixtures?{authFixtures}:{})}
} catch(e) {console.error(scrub(String(e.message)).slice(0,4500));process.exitCode=1}
finally {
  if(browser)await browser.close()
  if(child.exitCode===null && !child.killed)child.kill('SIGTERM')
  const outcome=await Promise.race([ended.then(([code,signal])=>code===0&&!signal),sleep(20000,false,{ref:false})])
  if(!outcome){console.error('Native test host did not acknowledge normal stop.');process.exitCode=1}
  if(result&&outcome){
    const released=await new Promise(done=>{
      const s=connect({host:'127.0.0.1',port});s.setTimeout(1200)
      s.once('error',e=>{s.destroy();done(e.code==='ECONNREFUSED')})
      s.once('connect',()=>{s.destroy();done(false)})
      s.once('timeout',()=>{s.destroy();done(false)})
    })
    if(!released){console.error('The QA port is still open or its release is unverified.');process.exitCode=1}
    else {Object.assign(result,{normalStop:true,portReleased:true});await writeFile(join(out,'smoke.json'),JSON.stringify(result,null,2)+'\n');console.log(JSON.stringify(result))}
  }
}
