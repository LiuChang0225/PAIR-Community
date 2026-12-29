#!/usr/bin/env node
/** CI-only smoke of relocated native Win runtime. Synthetic picker selection and
 * authored Office fixture, no accounts/models/private content, no production profile. */
import assert from 'node:assert/strict'
import {fork} from 'node:child_process'
import {mkdir,readFile,writeFile} from 'node:fs/promises'
import {existsSync,realpathSync} from 'node:fs'
import {createRequire} from 'node:module'
import {pathToFileURL} from 'node:url'
import {join,dirname,resolve,relative,isAbsolute,sep,delimiter} from 'node:path'
import {setTimeout as sleep} from 'node:timers/promises'
import {connect} from 'node:net'
import {once} from 'node:events'
import {createHash} from 'node:crypto'
import {ownedPackageManager} from '../apps/pair-web/owned-package-manager.mjs'

assert.equal(process.platform,'win32');assert.equal(process.arch,'x64');assert.equal(process.versions.node,'24.22.3')
const [runtimeArg,buildArg,workArg,evidence,fixture]=process.argv.slice(2)
assert(runtimeArg&&buildArg&&workArg&&evidence&&fixture,'Expected relocated runtime, compiler-only test harness, empty work, new receipt, authored docx')
const runtime=realpathSync(runtimeArg),build=realpathSync(buildArg),work=resolve(workArg)
const inside=(a,b)=>{const r=relative(a,b);return r&&!isAbsolute(r)&&r!=='..'&&!r.startsWith('..'+sep)}
assert(!inside(runtime,build)&&!inside(build,runtime)&&!inside(runtime,work)&&!inside(work,runtime))
assert(!existsSync(work)&&!existsSync(evidence))
await mkdir(work,{recursive:false})
const home=join(work,'ci-home'),tmp=join(work,'temp'),selected=join(work,'picked-empty')
for(const p of [home,tmp,selected])await mkdir(p)
const sha=bytes=>createHash('sha256').update(bytes).digest('hex')
const fixtureBytes=await readFile(fixture)
assert.equal(fixtureBytes.subarray(0,2).toString(),'PK')
const docx=join(work,'fixture.docx');await writeFile(docx,fixtureBytes,{flag:'wx'})
// Only test harness Playwright comes from the build; host/Office module resolution
// must stay in the relocated runtime. No external test dependency is downloaded.
const requireBrowser=createRequire(join(build,'upstream/apps/web/package.json'))
const {chromium}=requireBrowser('playwright')
const manifestBytes=await readFile(join(runtime,'pair-runtime-prototype.json')),manifest=JSON.parse(manifestBytes),manifestSha256=sha(manifestBytes)
assert.equal(manifest.platformScope,'win32-x64-core-only-private-qualification')
assert.equal(manifest.releaseQualified,false);assert(!manifest.nativeComponents)
const ownedNode=join(runtime,'bin','node.exe')
assert.equal(realpathSync(process.execPath).toLowerCase(),realpathSync(ownedNode).toLowerCase(),'Smoke must run with included Node, not CI toolchain')
assert.equal(sha(await readFile(ownedNode)),manifest.files['bin/node.exe'].sha256)
assert.equal(sha(await readFile(join(runtime,'NODE-LICENSE.txt'))),manifest.files['NODE-LICENSE.txt'].sha256)
assert(!manifest.packages.some(p=>['@pair/kb-lite','@pair/document-processing'].includes(p.name)))
const env={HOME:home,USERPROFILE:home,LOCALAPPDATA:join(home,'local'),APPDATA:join(home,'roaming'),TEMP:tmp,TMP:tmp,
  PATH:[dirname(process.execPath),join(process.env.SystemRoot||'C:\\Windows','System32'),process.env.SystemRoot||'C:\\Windows'].join(delimiter),
  DSH_TELEMETRY_DISABLED:'1',DSH_TELEMETRY_MODE:'DISABLED',NO_COLOR:'1',LANG:'en_US.UTF-8'}
const manager=await ownedPackageManager({upstream:join(runtime,'upstream'),node:process.execPath,environment:env})
assert.equal(manager.command.toLowerCase(),ownedNode.toLowerCase())
assert(inside(runtime,realpathSync(manager.args[0])),'Owned pnpm resolves outside sealed runtime')
for(const k of ['SystemRoot','SystemDrive','COMSPEC','PATHEXT','NUMBER_OF_PROCESSORS','WINDIR'])if(process.env[k])env[k]=process.env[k]
// All browser network is loopback-only; native runtime has no configured account
// or credentials. Deny proxy is deliberately unbound to refuse accidental egress.
Object.assign(env,{HTTP_PROXY:'http://127.0.0.1:1',HTTPS_PROXY:'http://127.0.0.1:1',NO_PROXY:'localhost,127.0.0.1',NODE_USE_ENV_PROXY:'1'})
async function portReleased(port){
  return new Promise(done=>{const s=connect({host:'127.0.0.1',port});s.setTimeout(1200);s.once('connect',()=>{s.destroy();done(false)});s.once('error',e=>{s.destroy();done(e.code==='ECONNREFUSED')});s.once('timeout',()=>{s.destroy();done(false)})})
}
function forkHost(name){
  return fork(join(runtime,'pair-runtime-prototype.mjs'),['start','--runtime',runtime,'--work',join(work,name)],{cwd:work,env,stdio:['ignore','pipe','pipe','ipc'],windowsHide:true})
}
// Inherited supervisor can request stop before the host has mounted its
// handler. Verify real startup/queued shutdown, not just synthetic logic.
const early=forkHost('early-host'),earlyEnded=once(early,'exit')
let earlyOutput=''
for(const stream of [early.stdout,early.stderr])stream.on('data',b=>{earlyOutput=(earlyOutput+b).slice(-100000)})
early.send({type:'pair-runtime-stop'})
const earlyResult=await Promise.race([earlyEnded,sleep(200000,'timed-out',{ref:false})])
if(earlyResult==='timed-out'){early.kill();await earlyEnded.catch(()=>{});throw Error('Early supervisor stop timed out; forced cleanup not accepted')}
assert.equal(earlyResult[0],0,'Early inherited stop must exit normally')
assert.equal(earlyResult[1],null)
const earlyPort=earlyOutput.match(/http:\/\/127\.0\.0\.1:(\d+)\/\?token=/)?.[1]
if(earlyPort)assert(await portReleased(Number(earlyPort)),'Early stop left Web listener open')
const child=forkHost('host')
let output='',browser,port,result,problem
for(const stream of [child.stdout,child.stderr])stream.on('data',b=>{output=(output+b).slice(-100000)})
const ended=once(child,'exit')
const start=Date.now()
try{
  let url
  while(Date.now()-start<900000){
    url=output.match(/http:\/\/127\.0\.0\.1:\d+\/\?token=[\w-]+/)?.[0]
    if(url)break
    assert.equal(child.exitCode,null,'Local runtime exited before announcing ready')
    await sleep(100)
  }
  assert(url,'Relocated runtime never announced local Web URL')
  const origin=new URL(url).origin;port=Number(new URL(url).port)
  browser=await chromium.launch({channel:'msedge',headless:true,args:['--disable-background-networking','--disable-sync']})
  const ctx=await browser.newContext({viewport:{width:1360,height:900},locale:'zh-CN',serviceWorkers:'block'})
  const outside=[]
  await ctx.route('**/*',route=>{const u=new URL(route.request().url());if(u.origin===origin||u.protocol==='data:'||u.protocol==='blob:')return route.continue();outside.push(u.hostname);return route.abort()})
  let picks=0,created=false
  await ctx.route(url=>url.origin===origin&&url.pathname==='/api/directoryPicker/pick',async route=>{
    const req=route.request().postDataJSON();assert(typeof req.rpcId==='string'||typeof req.rpcId==='number');picks++
    await route.fulfill({json:{type:'server-response',rpcId:req.rpcId,result:{ok:true,value:selected}}})
  })
  const page=await ctx.newPage(),errors=[],promptRequests=[]
  page.on('pageerror',error=>errors.push(error.name))
  page.on('request',r=>{if(new URL(r.url()).pathname==='/api/session/prompt')promptRequests.push(1)})
  const initialDefaults=[],initialBlankSessions=[]
  page.on('response',async r=>{
    try{
      if(r.url().endsWith('/api/workspace/create')){
        const body=await r.json();created=body.result?.ok===true&&body.result?.value?.created===true
      }else if(r.url().endsWith('/api/workspace/initializeDefault')){
        const body=await r.json(),candidate=body.result?.value?.workspace
        if(body.result?.ok===true&&candidate?.workspaceId&&candidate?.path)initialDefaults.push(candidate)
      }else if(r.url().endsWith('/api/session/create')){
        const body=await r.json(),id=body.result?.value?.sessionId
        if(body.result?.ok===true&&typeof id==='string')initialBlankSessions.push(id)
      }
    }catch{/* The positive admission further below fails if no actual response completes. */}
  })
  page.setDefaultTimeout(40000)
  await page.goto(url,{waitUntil:'domcontentloaded'})
  const skills=page.getByRole('button',{name:/研发技能|Engineering skills/i}).first()
  await skills.waitFor();assert.match(await page.title(),/PAIR/i)
  // Actual first-open default RPC and real blank Session from the normal UI.
  // The per-user Host work root is isolated; the profile and host cwd are siblings.
  for(let i=0;i<400&&(!initialDefaults.length||!initialBlankSessions.length);i++)await sleep(100)
  assert(initialDefaults.length>0,'Default Workspace was not initialized by the eligible first-open UI')
  assert.equal(new Set(initialDefaults.map(x=>x.workspaceId)).size,1,'Concurrent initialization produced different default Workspaces')
  assert.equal(new Set(initialBlankSessions).size,1,'First-open automatic blank Session did not complete or was duplicated')
  const managed=join(work,'host','workspaces','default-workspace'),canonical=realpathSync(managed)
  assert.equal(initialDefaults[0].path.toLowerCase(),canonical.toLowerCase(),'Default Workspace is not the isolated app task directory')
  assert(!inside(join(work,'host','profile'),canonical),'Managed task directory must not reside in the profile')
  const main=page.locator('[data-conversation-variant="main"]').first(),editor=main.locator('[contenteditable=true][role=textbox]').first()
  await editor.waitFor();await page.getByRole('button',{name:/设置对话模型|Set up a model/i}).first().waitFor()
  const draft='PAIR QA: synthetic unconfigured local draft'
  await editor.fill(draft)
  const send=main.getByRole('button',{name:/^发送消息$|^Send message$/i}).first();await send.waitFor()
  assert(await send.isDisabled(),'Unconfigured native model must not send')
  await editor.press('Enter');await sleep(600)
  assert((await editor.innerText()).includes(draft),'Unconfigured native Enter lost the draft')
  assert.deepEqual(promptRequests,[],'No unconfigured Host prompt')
  const add=page.getByRole('button',{name:/^(添加工作区|Add workspace)$/i}).first()
  await add.click();await sleep(300)
  const menu=page.getByRole('menuitem',{name:/添加工作区|Add workspace/i}).first()
  if(await menu.isVisible())await menu.click()
  await page.getByText('picked-empty',{exact:true}).first().waitFor()
  for(let i=0;i<100&&!created;i++)await sleep(100)
  assert.equal(picks,1);assert(created,'Actual workspace registration did not succeed')
  // RC1 does not conflate a delayed registration with permission to navigate.
  // If the native adoption notice requires explicit Open, wait for its confirmed row.
  const openPending=page.getByRole('button',{name:/^(打开工作区|Open workspace)$/i}).first()
  if(await openPending.isVisible()){
    for(let i=0;i<100&&!await openPending.isEnabled();i++)await sleep(100)
    assert(await openPending.isEnabled(),'Confirmed registered workspace never appeared in native projection')
    await openPending.click()
  }
  assert.equal(picks,1,'Opening a confirmed workspace must not issue another picker request')
  await skills.click();await page.getByText('需求解析',{exact:true}).first().waitFor()
  await page.getByRole('button',{name:/^连接器$|^Connectors$/i}).first().click()
  await page.getByRole('heading',{name:/连接器|Connectors/i}).first().waitFor()
  await page.getByRole('button',{name:/会议记录|Meeting notes|会议纪要|Meeting minutes/i}).first().click()
  await page.getByText(/还没有录音记录|No recordings yet|No meeting recordings/i).first().waitFor()
  const footer=page.locator('[data-slot="settings.launcher"]')
  const settings=footer.locator('button[data-signed-out="true"]').filter({has:page.locator('svg')}).first()
  await settings.waitFor();assert.match(await settings.getAttribute('aria-label'),/^(设置|Settings)$/i)
  assert.equal(await settings.getAttribute('aria-haspopup'),'dialog')
  assert.equal(await footer.getByRole('button',{name:/^(账号菜单|Account menu|更多|More)$/i}).count(),0)
  await settings.click()
  const dialog=page.getByRole('dialog').first();await dialog.waitFor()
  await dialog.getByRole('button',{name:/^(通用设置|General)$/i}).first().click()
  assert.equal(await dialog.getByRole('switch',{name:/上传.*Session Log|Upload session log/i}).count(),0)
  assert.equal(await dialog.getByText(/在使用官方模型 API 时上传 Session Log|Upload session log when using the official model API/i).count(),0)
  for(const scheme of ['dark','light']){
    await page.emulateMedia({colorScheme:scheme})
    await page.waitForFunction(dark=>document.body.hasAttribute('data-ds-dark-theme')===dark,scheme==='dark')
  }
  await dialog.getByRole('button',{name:/^(模型|Models)$/i}).click()
  for(const name of [/^GitHub Copilot$/i,/^Azure OpenAI$/i,/^Qwen AI$/i])await dialog.getByText(name).first().waitFor()
  assert.equal(await dialog.getByRole('button',{name:/远程连接|Remote connection/i}).count(),0)
  await dialog.getByRole('button',{name:/添加模型提供商|Add (?:model )?provider/i}).first().click()
  await dialog.getByRole('combobox').filter({has:page.locator('option[value="opencode-go"]')}).first().waitFor()
  // Presence only: do not log in, enter an API key or send an inference request.
  assert.deepEqual(errors,[]);assert.deepEqual(outside,[]);assert.deepEqual(promptRequests,[])
  await browser.close();browser=undefined
  // Native installed Office engine, no model required. Build-only Playwright is
  // not used for conversion. Resolve from artifact's own Office package.
  const officeReq=createRequire(join(runtime,'upstream/packages/document/office-kit/package.json'))
  const kit=realpathSync(officeReq.resolve('@deepseek-ai/libreoffice-kit'))
  assert(inside(runtime,kit),'Office Kit resolved outside released runtime')
  const {createConverter}=await import(pathToFileURL(kit).href)
  const converter=await createConverter({timeoutMs:120000})
  const pdf=join(work,'fixture.pdf')
  try{
    const converted=await converter.render({inputPath:docx,outputPath:pdf})
    assert.equal(converted.pageCount,1);assert.equal((await readFile(pdf)).subarray(0,5).toString(),'%PDF-')
    assert.match(String(converted.backend),/native/i,'Office conversion must use installed native backend')
  }finally{await converter.dispose()}
  result={schema:'pair-win-relocated-runtime-smoke/v2',scope:'core-only; Windows KB Lite and shared document runtime on HOLD; not enterprise acceptance or release',manifestSha256,ownedNodeSha256:manifest.files['bin/node.exe'].sha256,pair:manifest.pair,dsh:manifest.dsh,provider:manifest.provider,
    platform:'win32-x64',node:process.versions.node,realHost:true,relocated:true,isolatedProfile:true,
    checks:{earlySupervisorStop:true,actualWeb:true,brand:true,skillsCatalog:true,connectorsPage:true,meetingRecordsPage:true,workspaceRegistration:true,managedDefaultWorkspace:true,firstOpenBlankSession:true,officeNativeFixture:true,ownedPnpmPhysical:true,settingsModels:true,directSettings:true,sessionLogUploadPreferenceAbsent:true,darkLight:true,unreadyDraftPreserved:true,unreadyHostPromptRequests:0},
    syntheticPickerSelection:true,nativeOsPicker:false,realCloudCredentials:false,modelCalls:0,
    fixtureSha256:sha(fixtureBytes),normalStop:false,portReleased:false,
    unverified:['Windows KB Lite / shared document runtime native platform qualification','Windows installer/update/uninstall/SharePoint lifecycle','optional Computer Use','corporate Windows native picker UI','real approved Azure/Copilot account/login','cloud inference','complete Creator lifecycle','full Office interaction through Agent','real microphone/audio']}
}catch(e){problem=e}
finally{
  if(browser)await browser.close()
  const stopAt=Date.now()
  // Exact launcher IPC-owned stop path. No public endpoint, no OS policy change.
  if(child.exitCode===null&&child.connected)child.send({type:'pair-runtime-stop'})
  const outcome=await Promise.race([ended,sleep(15000,'timed-out',{ref:false})])
  const stopMs=Date.now()-stopAt
  if(outcome==='timed-out'){
    child.kill();await ended.catch(()=>{});problem??=Error('Normal host stop timed out; forced cleanup not accepted')
  }else if(outcome[0]!==0||outcome[1]||stopMs>=5000)problem??=Error('Normal stop unsuccessful or exceeded upstream graceful-disposal timeout')
  if(port){
    const released=await portReleased(port)
    if(!released)problem??=Error('Runtime port release unverified')
    if(!problem&&result){result.normalStop=true;result.portReleased=true;result.stopElapsedMs=stopMs}
  }
}
if(problem||!result?.normalStop){
// Host stdout and errors may contain local login URL; never dump or upload them.
  console.error('Windows runtime smoke failed (no release evidence): '+String(problem?.name??'Error'))
  process.exitCode=1
}else{
  await writeFile(evidence,JSON.stringify(result,null,2)+'\n',{flag:'wx'})
  console.log(JSON.stringify(result))
}
