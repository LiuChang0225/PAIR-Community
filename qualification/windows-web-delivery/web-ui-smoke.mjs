/**
 * Real browser + existing local HTTP installer UI, synthetic adapter only.
 * No Windows carrier execution, file install, alternate installer, ACL or
 * policy changes. No remote pages, real user profile, token logs or product
 * release/acceptance claim.
 *
 * Use the existing pinned playwright-core 1.61.1 and approved local browser.
 * No browser installation or discovery. See README.
 */
import assert from 'node:assert/strict'
import {createHash} from 'node:crypto'
import {readFileSync,writeFileSync,realpathSync} from 'node:fs'
import {join,resolve} from 'node:path'
import {pathToFileURL} from 'node:url'
import {setTimeout as delay} from 'node:timers/promises'
import {createLocalSetupServer} from '../../distribution/windows/pair-install-web.mjs'

const pin = '1.61.1'
assert.equal(process.versions.node,'24.22.3','Use reviewed official Node version')
assert(process.env.PAIR_WEB_UI_PLAYWRIGHT && process.env.PAIR_WEB_UI_BROWSER && process.env.PAIR_WEB_UI_RECEIPT,
  'Explicit existing browser/dependency/receipt paths required')
const playwrightDir=realpathSync(resolve(process.env.PAIR_WEB_UI_PLAYWRIGHT))
const browserExecutable=realpathSync(resolve(process.env.PAIR_WEB_UI_BROWSER))
const pkg=JSON.parse(readFileSync(join(playwrightDir,'package.json'),'utf8'))
assert.equal(pkg.name,'playwright-core');assert.equal(pkg.version,pin)
const {chromium}=await import(pathToFileURL(join(playwrightDir,'index.mjs')))
const html=readFileSync(new URL('../../distribution/windows/pair-install-ui.html',import.meta.url),'utf8')
const sha=bytes=>createHash('sha256').update(bytes).digest('hex')
const root='D:\\PAIR'
const profile='C:\\Users\\Fixture\\AppData\\Local\\PAIR\\data'
const version='b97466c'
let browser, currentGroup='initialize'
const groups=[]
const noTokens='Source fixture failure; do not print browser URL, cookies, raw child or bootstrap session.'

const milestones=(emit,...stages)=>{for(const stage of stages)emit({stage})}
const common=emit=>milestones(emit,'install-lock','launcher-snapshot-done','snapshot-verified','manifest-verified')
const closeout=emit=>milestones(emit,'verify-done','pointer-selected','cleanup-done','install-done')
const text=async(p,id)=>p.locator('#'+id).textContent()
async function match(p,id,part){
  await p.waitForFunction(({id,part})=>document.getElementById(id)?.textContent?.includes(part),{id,part},{timeout:10000})
}
async function button(p,enabled){
  await p.waitForFunction(enabled=>document.getElementById('primary').disabled!==enabled,enabled,{timeout:10000})
}
function planData({root:loc=root,installed=false,stamp=null,enough=true,mode='setup'}={}){
  return {root:loc,installed,selectionStamp:stamp,profile,version,changedRecommended:false,
    canUninstall:installed,capacity:mode==='uninstall'?null:{
      enough,volumes:[{volume:loc.slice(0,3).toUpperCase(),available:enough?10_000_000_000:100_000,estimatedRequired:1_000_000_000}]
    }}
}
async function deadline(promise, milliseconds, message){
  let timer
  try{
    return await Promise.race([promise,new Promise((_,reject)=>{timer=setTimeout(()=>reject(Error(message)),milliseconds)})])
  }finally{clearTimeout(timer)}
}

async function group(name,{mode='setup',installed=false}={},fn){
  currentGroup=name
  let current=planData({installed,stamp:installed?'a'.repeat(64):null,mode})
  let finish, context,server,emit
  const completed=new Promise(ok=>{finish=ok})
  const trace={plans:[],executes:[],launches:0,externalRequests:0,pageErrors:0}
  const adapter={
    plan: async a=>{
      trace.plans.push(a)
      return planData({root:a.root??current.root,installed:current.installed,
        stamp:current.selectionStamp,enough:current.capacity?.enough??true,mode})
    },
    execute: async (plan,progress)=>{
      trace.executes.push(plan)
      emit=progress
      progress({stage:'verify',completed:1,total:2})
      return completed
    },
    launch: async()=>{trace.launches++}
  }
  try{
    server=await createLocalSetupServer({html,mode,adapter,initialRoot:mode==='setup'?root:null,idleMs:60000})
    assert.match(server.origin,/^http:\/\/127\.0\.0\.1:\d+$/)
    context=await browser.newContext({locale:'zh-CN',viewport:{width:1280,height:900},serviceWorkers:'block'})
    // This fresh fixture context may only request its own loopback server.
    // No policy modification and no request interception of installer APIs.
    await context.route('**/*',async route=>{
      const url=new URL(route.request().url())
      if(url.origin!==server.origin){trace.externalRequests++;return route.abort()}
      return route.continue()
    })
    const page=await context.newPage()
    page.on('pageerror',()=>trace.pageErrors++)
    await page.goto(server.url,{waitUntil:'domcontentloaded',timeout:10000})
    const loc=page.locator('#config')
    await loc.waitFor({state:'visible',timeout:10000})
    const fixture={page,trace,finish,emit:x=>{assert(emit);emit(x)},setPlan:x=>{current={...current,...x}}}
    await fn(fixture)
    // Actual closure through UI's local service, not merely hidden controls.
    await deadline(server.done,10000,'local close receipt timed out')
    assert.equal(trace.externalRequests,0,'No fixture page may request a remote origin')
    assert.equal(trace.pageErrors,0,'No page runtime errors')
    groups.push({name,plans:trace.plans.length,syntheticOperations:trace.executes.length,launchRequests:trace.launches,closed:true})
  }finally{
    // The only operation adapter is synthetic and has no process or file
    // side effects; resolve it to release the local listener on assertion
    // failure. Never interrupt a real carrier/Windows installation.
    finish({installed:true,version,shortcutCreated:true})
    if(context)await context.close().catch(()=>{})
    if(server){
      for(let i=0;i<100&&server.isBusy();i++)await delay(20)
      assert(!server.isBusy(),'Synthetic adapter did not settle in cleanup')
      server.close() // false is normal if the UI already closed it
      await deadline(server.done,10000,'Local synthetic listener close timed out')
    }
  }
}

try {
  // Fresh browser profile and normal sandbox; never use the user's profile
  // or change browser/OS security settings.
  browser=await chromium.launch({executablePath:browserExecutable,headless:true,chromiumSandbox:true})
  await group('new-install-plan-progress-explicit-launch',{},async ({page:p,trace,finish,setPlan})=>{
    await button(p,true);assert.equal(await text(p,'heading'),'安装 PAIR')
    assert.equal(await p.evaluate(()=>location.hash),'','Bootstrap fragment consumed')
    assert.equal(await p.evaluate(()=>localStorage.length+sessionStorage.length),0,'No persisted tokens/storage')
    const changed='E:\\PAIR 新版'
    await p.locator('#root').fill(changed)
    await button(p,false)
    setPlan({capacity:{enough:false}})
    await p.locator('#checkPath').click()
    await match(p,'planWarning','空间不足')
    await button(p,false);assert.equal(trace.executes.length,0)
    setPlan({capacity:{enough:true}})
    await p.locator('#checkPath').click();await button(p,true)
    await p.locator('#shortcut').uncheck();await button(p,false)
    await p.locator('#checkPath').click();await button(p,true)
    await p.locator('#shortcut').check();await button(p,false)
    await p.locator('#checkPath').click();await button(p,true)
    await p.locator('#primary').click()
    await match(p,'heading','正在安装或更新')
    await match(p,'progressText','1 / 2')
    assert.equal(trace.executes.length,1);assert.equal(trace.executes[0].root,changed);assert(trace.executes[0].createShortcut)
    assert.equal(trace.launches,0)
    assert.equal(await p.locator('#primary').isEnabled(),false)
    assert.equal(await p.locator('#cancel').isEnabled(),false)
    finish({installed:true,version,shortcutCreated:false})
    await match(p,'heading','安装完成');await match(p,'resultDetail','未确认桌面快捷方式')
    assert.match(await text(p,'resultDetail'),/本机 Start\.bat/)
    await match(p,'primary','启动 PAIR');assert.equal(trace.launches,0)
    await p.locator('#primary').click();await match(p,'operationMessage','已向本机发送启动 PAIR 的请求')
    assert.equal(trace.launches,1)
    await match(p,'primary','关闭');await p.locator('#primary').click()
  })

  await group('actual-installer-brand-and-measured-phase-feedback',{},async ({page:p,trace,finish,emit})=>{
    const screenshot=async(name)=>{if(process.env.PAIR_WEB_UI_SCREENSHOTS)await p.screenshot({path:join(realpathSync(process.env.PAIR_WEB_UI_SCREENSHOTS),name+'.png')})}
    await button(p,true);
    const brand=await p.locator('img.brand').getAttribute('src')
    assert.equal(brand,'data:image/png;base64,'+readFileSync(new URL('../../plugins/brand/assets/app-512.png',import.meta.url)).toString('base64'))
    const tab=await p.locator('link[rel="icon"]').getAttribute('href')
    assert.equal(tab,'data:image/png;base64,'+readFileSync(new URL('../../plugins/brand/assets/tab-light.png',import.meta.url)).toString('base64'))
    await screenshot('installer-config')
    await p.locator('#primary').click();await match(p,'heading','正在安装或更新')
    common(emit);await match(p,'overallText','已完成 4 个步骤')
    assert.equal(await p.locator('#overallProgress').getAttribute('value'),null)
    milestones(emit,'candidate-mkdir','extract-start');await match(p,'operationMessage','正在解压')
    await match(p,'overallText','已完成 4 / 10 个步骤（非耗时比例）')
    await match(p,'overallText','总计已用')
    await match(p,'overallText','总剩余时间：暂无法可靠估算')
    assert.equal(await p.locator('#operationProgress').getAttribute('value'),null)
    assert(!(await text(p,'progressText')).includes('预计'))
    await screenshot('installer-unknown')
    milestones(emit,'extract-done','realize-start')
    emit({stage:'realize-payload',completed:10000,total:87558,phaseElapsedMs:1000})
    await delay(2000)
    emit({stage:'realize-payload',completed:23000,total:87558,phaseElapsedMs:3000})
    await match(p,'progressText','组件校验 1/3')
    await match(p,'progressText','本阶段 26%')
    await match(p,'progressText','本阶段预计还需')
    await match(p,'overallText','已完成 5 / 10 个步骤（非耗时比例）')
    assert.equal(await p.locator('#overallProgress').getAttribute('value'),'5')
    assert.equal(await p.locator('#operationProgress').getAttribute('value'),'23000')
    await screenshot('installer-measured')
    emit({stage:'realize-aliases',completed:100,total:7021,phaseElapsedMs:100})
    await match(p,'progressText','组件校验 2/3')
    assert(!(await text(p,'progressText')).includes('预计'))
    emit({stage:'realize-installed',completed:87558,total:87558,phaseElapsedMs:1000})
    await match(p,'progressText','等待本阶段确认')
    assert.equal(await p.locator('#primary').isEnabled(),false)
    milestones(emit,'realize-done','verify-done','pointer-selected','shortcut-start');await match(p,'operationMessage','正在创建桌面快捷方式')
    assert.equal(await p.locator('#operationProgress').getAttribute('value'),null)
    assert(!(await text(p,'progressText')).includes('预计'))
    milestones(emit,'shortcut-done','cleanup-done','install-done')
    await match(p,'overallText','已完成 9 / 10 个步骤（非耗时比例）')
    assert.equal(await p.locator('#overallProgress').getAttribute('value'),'9')
    finish({installed:true,version,shortcutCreated:true})
    await match(p,'heading','安装完成')
    await match(p,'overallText','总流程已确认完成 · 10 / 10 个步骤 · 100%')
    await match(p,'resultDetail','总计已用')
    assert.equal(trace.executes.length,1);assert.equal(trace.launches,0)
    await screenshot('installer-complete')
    await p.locator('#cancel').click()
  })

  await group('update-repair-stale-plan-no-auto-launch',{installed:true},async ({page:p,trace,finish,setPlan,emit})=>{
    await button(p,true);await match(p,'heading','更新或修复');await match(p,'subtitle','保留个人数据')
    setPlan({selectionStamp:'b'.repeat(64)})
    await p.locator('#primary').click()
    await match(p,'capacity','请重新检查所选位置')
    await button(p,false);assert.equal(trace.executes.length,0)
    await p.locator('#checkPath').click();await button(p,true)
    await p.locator('#launchOffer').uncheck()
    await p.locator('#primary').click()
    await match(p,'heading','正在安装或更新')
    assert.equal(trace.executes.length,1);assert.equal(trace.executes[0].selectionStamp,'b'.repeat(64))
    common(emit);emit({stage:'existing-verify-start'})
    await match(p,'overallHeading','正在评估原版本')
    assert.equal(await p.locator('#overallProgress').getAttribute('value'),null)
    emit({stage:'existing-verify-done'});await match(p,'overallHeading','复用已校验版本')
    await match(p,'overallText','已完成 5 / 9 个步骤')
    closeout(emit);await match(p,'overallText','已完成 8 / 9 个步骤')
    finish({installed:true,version,shortcutCreated:true})
    await match(p,'heading','安装完成');await match(p,'primary','关闭')
    await match(p,'overallText','总流程已确认完成 · 9 / 9 个步骤 · 100%')
    assert.equal(trace.launches,0);await p.locator('#primary').click()
    assert.equal(trace.launches,0)
  })

  for(const invalid of [false,true])await group(invalid?'repair-fallback-incomplete-receipt':'repair-fallback-completed',{installed:true},async ({page:p,trace,finish,emit})=>{
    await button(p,true);await p.locator('#primary').click();await match(p,'heading','正在安装或更新')
    common(emit);emit({stage:'existing-verify-start'})
    await match(p,'overallHeading','正在评估原版本')
    emit({stage:'existing-verify-rejected'})
    await match(p,'overallHeading','原版本校验未通过，转新目录修复')
    await match(p,'overallText','已完成 5 / 11 个步骤')
    milestones(emit,'candidate-mkdir','extract-done','realize-done');closeout(emit)
    await match(p,'overallText','已完成 10 / 11 个步骤')
    assert.equal(await p.locator('#overallProgress').getAttribute('value'),'10')
    assert.equal(await p.locator('#primary').isEnabled(),false)
    finish(invalid?{installed:true}:{installed:true,version,shortcutCreated:true})
    if(invalid){
      await match(p,'heading','操作未完成');assert(!(await p.locator('#overallProgress').isVisible()))
      assert.equal(trace.launches,0);await p.locator('#primary').click()
    }else{
      await match(p,'heading','安装完成');await match(p,'overallText','总流程已确认完成 · 11 / 11 个步骤 · 100%')
      assert.equal(trace.launches,0);await p.locator('#cancel').click()
    }
  })

  await group('uninstall-confirmation-preserves-data-and-residual-tools',{mode:'uninstall',installed:true},async ({page:p,trace,finish,emit})=>{
    await match(p,'heading','卸载 PAIR');await match(p,'uninstallReady','已确认可卸载的版本')
    assert(await p.locator('#uninstallFields').isVisible())
    assert((await text(p,'uninstallFields')).includes('个人配置、会话、技能、MCP、工作区、历史版本及共享源'))
    await button(p,false);assert.equal(trace.executes.length,0)
    await p.locator('#uninstallConfirm').check();await button(p,true)
    await p.locator('#primary').click();await match(p,'heading','正在卸载')
    assert.equal(trace.executes.length,1);assert.equal(trace.executes[0].action,'uninstall')
    await match(p,'progressText','卸载 1/2')
    await match(p,'overallText','已完成 0 / 3 个步骤')
    emit({stage:'verify',completed:2,total:2})
    await match(p,'progressText','等待本阶段确认')
    await match(p,'overallText','已完成 0 / 3 个步骤')
    emit({stage:'remove'});await match(p,'overallText','已完成 1 / 3 个步骤')
    emit({stage:'remove',completed:1,total:10})
    await match(p,'progressText','卸载 2/2')
    await match(p,'progressText','本阶段 10%')
    await match(p,'overallText','已完成 1 / 3 个步骤')
    emit({stage:'remove',completed:10,total:10});await match(p,'overallText','已完成 2 / 3 个步骤')
    assert(!(await text(p,'progressText')).includes('预计'))
    finish({uninstalled:true,alreadyUninstalled:false,retainedProfile:true,retainedOldVersions:true,
      runtimeRemoved:true,retainedRuntimeEntries:0,retainedStableFiles:['node.exe','Uninstall.bat'],
      skippedStableFiles:[],shortcutRemoved:true})
    await match(p,'heading','当前版本已卸载');await match(p,'subtitle','个人数据和历史版本保留')
    await match(p,'overallText','总流程已确认完成 · 3 / 3 个步骤 · 100%')
    await match(p,'resultDetail','仍在使用的文件已保留')
    await match(p,'primary','关闭');assert.equal(trace.launches,0)
    await p.locator('#primary').click();assert.equal(trace.launches,0)
  })

  await group('cancel-before-confirmation',{},async ({page:p,trace})=>{
    await button(p,true);await p.locator('#cancel').click()
    await match(p,'heading','安装向导已结束')
    assert.equal(trace.executes.length,0);assert.equal(trace.launches,0)
  })

  await group('incomplete-install-receipt-does-not-offer-launch',{},async ({page:p,trace,finish})=>{
    await button(p,true);await p.locator('#primary').click()
    await match(p,'heading','正在安装或更新');assert.equal(trace.executes.length,1)
    finish({installed:true}) // missing actual version and shortcut receipt
    await match(p,'heading','操作未完成');await match(p,'primary','关闭')
    assert.equal(trace.launches,0);await p.locator('#primary').click()
  })

  const result={schema:'pair-existing-web-installer-synthetic-browser/v1',scope:'actual source UI + real local HTTP, synthetic adapter only',
    platform:process.platform,node:process.versions.node,playwright:pin,browserVersion:browser.version(),
    htmlSha256:sha(html),installerServerSha256:sha(readFileSync(new URL('../../distribution/windows/pair-install-web.mjs',import.meta.url))),
    testSourceSha256:sha(readFileSync(new URL(import.meta.url))),
    groups,realWindowsInstallation:false,productReleaseQualified:false,externalRequests:0}
  writeFileSync(resolve(process.env.PAIR_WEB_UI_RECEIPT),JSON.stringify(result,null,2)+'\n',{flag:'wx'})
  for(const group of groups)console.log('PASS '+group.name)
  console.log('Actual browser and loopback UI synthetic adapter only. No Windows or product release claim.')
}catch(e){
  // Never leak Playwright call logs, which can contain bootstrap session URLs.
  const line=String(e?.stack??'').match(/web-ui-smoke\.mjs:(\d+):\d+/)?.[1]
  console.error('Synthetic installer UI '+currentGroup+' failed ('+(e?.name==='AssertionError'?'assertion':e?.name==='TimeoutError'?'timeout':'fixture')+(line?' at source line '+line:'')+'). '+noTokens)
  process.exitCode=1
}finally{if(browser)await browser.close().catch(()=>{})}
