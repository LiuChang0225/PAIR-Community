// Actual native installer/product acceptance using the shipped, sealed Web UI
// and its actual carrier adapter. No fake backend, alternate product launch,
// permission or policy changes. Receipts exclude paths, cookies and tokens.
import assert from 'node:assert/strict'
import {createHash,randomUUID} from 'node:crypto'
import {createReadStream} from 'node:fs'
import {lstat,readFile,realpath,mkdir,writeFile,readdir} from 'node:fs/promises'
import {execFileSync,fork,spawn} from 'node:child_process'
import {join,dirname,resolve,relative,isAbsolute,sep} from 'node:path'
import {pathToFileURL,fileURLToPath} from 'node:url'
import {setTimeout as delay} from 'node:timers/promises'
import {connect} from 'node:net'
import {readGlobalManagerState,kbSteps,summarizeKbFailure,pollStandardKbStatus,standardReasons,observeStandardKbStatus} from './kb-gate-observer.mjs'
import {verifyWindowsStandardHost} from '../../plugins/kb-lite/scripts/verify-windows-standard-host.mjs'
import {createStartupObserver,summarizeExit,currentExitReceipt} from './startup-observer.mjs'


const sha=bytes=>createHash('sha256').update(bytes).digest('hex')
const same=(a,b)=>a.toLowerCase()===b.toLowerCase()
const within=(a,b)=>{const r=relative(a,b);return r===''||(!isAbsolute(r)&&r!=='..'&&!r.startsWith('..'+sep))}
const exists=async p=>lstat(p).then(()=>true,e=>{if(e.code==='ENOENT')return false;throw e})
const json=async p=>JSON.parse(await readFile(p,'utf8'))
async function exactFile(p,row){
 const s=await lstat(p);assert(s.isFile()&&!s.isSymbolicLink()&&same(await realpath(p),p));assert.equal(s.size,row.bytes)
 const h=createHash('sha256');for await(const b of createReadStream(p))h.update(b);assert.equal(h.digest('hex'),row.sha256)
}
function eventDeadline(p,ms,label){let t;return Promise.race([p,new Promise((_,rej)=>{t=setTimeout(()=>rej(Error(label)),ms)})]).finally(()=>clearTimeout(t))}
function childOutcome(c){return new Promise(r=>{c.once('error',()=>r({error:true}));c.once('close',(code,signal)=>r({code,signal}))})}
async function run(node,args,ms,env=process.env){
 const c=spawn(node,args,{stdio:['ignore','pipe','pipe'],windowsHide:true,shell:false,env});const ended=childOutcome(c)
 // Never print child output or kill a mutating installer/host on timeout.
 c.stdout.resume();c.stderr.resume();const o=await eventDeadline(ended,ms,'Ordinary child outcome timed out');assert.deepEqual(o,{code:0,signal:null})
}
async function fixtureRows(root){
 const rows=[]
 async function walk(path,prefix=''){
  const current=await lstat(path);assert(current.isDirectory()&&!current.isSymbolicLink()&&same(await realpath(path),path))
  for(const e of (await readdir(path,{withFileTypes:true})).sort((a,b)=>a.name<b.name?-1:a.name>b.name?1:0)){
   const p=join(path,e.name),rel=prefix+e.name
   if(e.isDirectory()){rows.push([rel+'/']);await walk(p,rel+'/')}
   else{assert(e.isFile());const f=await lstat(p);assert(f.isFile()&&!f.isSymbolicLink()&&same(await realpath(p),p));rows.push([rel,f.size,sha(await readFile(p))])}
  }
 }
 await walk(root);assert(rows.length>0);return rows
}
async function fixtureTree(root){return sha(JSON.stringify(await fixtureRows(root)))}
async function portReleased(port){return new Promise(ok=>{const s=connect({host:'127.0.0.1',port});s.setTimeout(1200);s.once('connect',()=>{s.destroy();ok(false)});s.once('error',e=>ok(e.code==='ECONNREFUSED'));s.once('timeout',()=>{s.destroy();ok(false)})})}

assert.equal(process.platform,'win32');assert.equal(process.arch,'x64');assert.equal(process.versions.node,'24.22.3')
const [carrierArg,deliveryArg,manifestArg,fixtureArg,scratchArg,receiptArg]=process.argv.slice(2)
assert.equal(process.argv.length,8);assert(carrierArg&&deliveryArg&&manifestArg&&fixtureArg&&scratchArg&&receiptArg)
const carrier=await realpath(carrierArg),scratch=resolve(scratchArg),receipt=resolve(receiptArg)
const installedBase=join(await realpath(process.env.LOCALAPPDATA),'PAIR-QA-'+randomUUID().slice(0,8))
assert(same(await realpath(process.execPath),join(carrier,'node.exe')),'Run with exact shipped Node')
assert(!await exists(scratch)&&!await exists(receipt)&&!await exists(installedBase));assert(same(await realpath(dirname(scratch)),dirname(scratch)))
assert(!within(carrier,scratch)&&!within(scratch,carrier)&&!within(scratch,receipt)&&!within(installedBase,receipt))
const delivery=await json(deliveryArg),descriptorBytes=await readFile(join(carrier,'carrier.json')),descriptor=JSON.parse(descriptorBytes)
const manifestBytes=await readFile(manifestArg),manifest=JSON.parse(manifestBytes)
assert.equal(delivery.kind,'PAIR-native-windows-delivery-candidate');assert.equal(descriptor.kind,'PAIR-Windows-one-click-carrier');assert.equal(descriptor.schema,1)
assert(/^[a-f0-9]{40}$/.test(process.env.PAIR_SOURCE_SHA??''));assert.equal(delivery.sourceRevision,process.env.PAIR_SOURCE_SHA);assert.equal(descriptor.carrierSourceRevision,delivery.sourceRevision)
assert.deepEqual(descriptor.release,delivery.release);assert.deepEqual(descriptor.files,delivery.files);assert.equal(manifest.pair,descriptor.release.pair);assert.equal(sha(manifestBytes),descriptor.release.manifestSha256)
assert.equal(manifest.platform,'win32');assert.equal(manifest.arch,'x64');assert.equal(manifest.releaseQualified,false)
assert.equal(manifest.platformScope,'win32-x64-rc3-standard-profile-candidate')
assert.equal(descriptor.release.profileMode,'standard-profile-v1')
assert.equal(manifest.profileStandardBundles.packages.length,5)
for(const row of manifest.profileStandardBundles.packages)assert(!manifest.packages.some(p=>p.name===row.name))
assert(manifest.nativeComponents?.documentProcessing&&!manifest.nativeComponents?.kbLite)
const snapshot={...descriptor.files,'carrier.json':{bytes:descriptorBytes.length,sha256:sha(descriptorBytes)}}
async function verifySource(){
 assert.deepEqual((await readdir(carrier)).sort(),Object.keys(snapshot).sort())
 for(const [name,row] of Object.entries(snapshot)){assert(/^[A-Za-z0-9._-]+$/.test(name)&&name!=='.'&&name!=='..');await exactFile(join(carrier,name),row)}
}
await verifySource()
const sealed=await import(pathToFileURL(join(carrier,'pair-carrier.mjs')))
assert.equal(sealed.sealedCarrier,true);assert.deepEqual(sealed.release,descriptor.release);assert.deepEqual(Object.keys(descriptor.files).sort(),[...sealed.distributionFiles].sort())
sealed.validateNodeProof(await json(join(carrier,'NODE-PROVENANCE.json')))
const launchers={'carrier.json':descriptorBytes}
for(const name of sealed.stableFiles)launchers[name]=await readFile(join(carrier,name))
const {createLocalSetupServer,createCarrierAdapter}=await import(pathToFileURL(join(carrier,'pair-install-web.mjs')))
const playwright=await realpath(process.env.PAIR_WEB_UI_PLAYWRIGHT),browserExe=await realpath(process.env.PAIR_WEB_UI_BROWSER)
const pkg=await json(join(playwright,'package.json'));assert.equal(pkg.name,'playwright-core');assert.equal(pkg.version,'1.61.1')
const {chromium}=await import(pathToFileURL(join(playwright,'index.mjs')))
await mkdir(scratch);const shortcutDir=join(scratch,'desktop'),runtimeRoot=join(scratch,'r');await mkdir(shortcutDir)
const shortcut=join(shortcutDir,'PAIR.lnk'),data=join(installedBase,'data'),profile=join(data,'profile'),docName='PAIR-synthetic-Office.docx'
const doc=await readFile(fixtureArg);assert.equal(doc.subarray(0,2).toString(),'PK');const docSha=sha(doc)
const checks=[],timings={},observations={explorerSetupDoubleClick:false,explorerShortcutDoubleClick:false,differentVersionUpdate:false,sharePointEnterprise:false,cloudModelCalls:0}
let browser,stage='open',activeHost=null
let kbProgress=null
const kbStep=step=>{assert(kbSteps.includes(step));kbProgress={step}}
const mark=name=>{kbProgress=null;stage=name;console.log('PAIR actual native product gate '+name)}
async function contextFor(origin){
 const ctx=await browser.newContext({locale:'en-US',viewport:{width:1440,height:900},acceptDownloads:true,serviceWorkers:'block'})
 let remote=0,errors=0
 await ctx.route('**/*',req=>{const u=new URL(req.request().url());if(u.origin===origin||['data:','blob:','about:'].includes(u.protocol))return req.continue();remote++;return req.abort()})
 const p=await ctx.newPage();p.setDefaultTimeout(60000);p.on('pageerror',()=>errors++)
 return {ctx,p,check(){assert.equal(remote,0);assert.equal(errors,0)}}
}
async function installer({mode,expected,cancel=false,sourceCarrier=carrier,sourceLaunchers=launchers}){
 // Same sealed adapter spawns ordinary verified carrier children; test only
 // renders actual Web UI using the server's private one-use bootstrap URL.
 const ui=sourceCarrier===carrier?{createLocalSetupServer,createCarrierAdapter}:await import(pathToFileURL(join(sourceCarrier,'pair-install-web.mjs')))
 const server=await ui.createLocalSetupServer({mode,html:sourceLaunchers['pair-install-ui.html'].toString('utf8'),adapter:ui.createCarrierAdapter({carrier:join(sourceCarrier,'pair-carrier.mjs'),base:installedBase,shortcutDir,launchers:sourceLaunchers}),initialRoot:mode==='setup'?runtimeRoot:null})
 let view,terminal=null
 try{
  view=await contextFor(server.origin);const p=view.p
  p.on('response',r=>{if(new URL(r.url()).pathname==='/api/progress'&&r.ok())void r.json().then(x=>{if(['completed','failed'].includes(x.operation?.status))terminal=x.operation}).catch(()=>{})})
  await p.goto(server.url,{waitUntil:'domcontentloaded'});await p.locator('#config').waitFor({state:'visible'});assert.equal(await p.locator('#heading').textContent(),expected)
  if(mode==='setup'){
   assert.equal(await p.locator('#root').inputValue(),runtimeRoot);assert(await p.locator('#shortcut').isChecked());await p.locator('#launchOffer').uncheck()
  }
  if(cancel){await p.locator('#cancel').click();await eventDeadline(server.done,15000,'Installer did not close normally');view.check();return}
  if(mode==='uninstall')await p.locator('#uninstallConfirm').check()
  const begin=performance.now();await p.locator('#primary').click()
  await p.waitForFunction(()=>['安装完成','卸载完成','当前版本已卸载','卸载检查完成','操作未完成'].includes(document.querySelector('#heading')?.textContent),{},{timeout:45*60_000})
  for(let i=0;!terminal&&i<30;i++)await delay(100)
  assert.equal(terminal?.status,'completed','Actual installer did not confirm native operation success')
  timings[stage]=Math.round(performance.now()-begin)
  if(mode==='setup'){assert.equal(terminal.result.installed,true);assert.equal(terminal.result.shortcutCreated,true)}
  else{assert.equal(terminal.result.uninstalled,true);assert.equal(terminal.result.runtimeRemoved,true);assert.equal(terminal.result.retainedProfile,true);assert.equal(terminal.result.shortcutRemoved,true);assert.equal(terminal.result.retainedRuntimeEntries,0);assert.deepEqual(terminal.result.skippedStableFiles,[])}
  await p.locator('#primary').click();await eventDeadline(server.done,15000,'Installer did not close normally');view.check()
 }finally{
  if(view)await view.ctx.close();if(!server.isBusy())server.close();else{
   // Wait for actual bounded operation; never interrupt or manufacture success.
   for(let n=0;n<3600&&server.isBusy();n++)await delay(1000)
   if(!server.isBusy())server.close()
  }
 }
}
async function checkInstalled(){
 const current=await json(join(installedBase,'current.json'));assert.equal(current.pair,descriptor.release.pair);assert.equal(current.manifestSha256,descriptor.release.manifestSha256);assert.equal(current.archiveSha256,descriptor.release.archiveSha256)
 assert(within(runtimeRoot,current.runtime)&&!same(runtimeRoot,current.runtime)&&!within(current.runtime,data));assert.equal(current.installVerification.policy,'full-install-verification');assert.equal(current.installVerification.manifestSha256,descriptor.release.manifestSha256)
 assert.equal(sha(await readFile(join(current.runtime,'pair-runtime-prototype.json'))),descriptor.release.manifestSha256)
 for(const name of [...sealed.stableFiles,'carrier.json'])await exactFile(join(installedBase,name),snapshot[name])
 const s=await lstat(shortcut);assert(s.isFile()&&!s.isSymbolicLink()&&s.size>0)
 // Read the actual native shortcut created by the carrier, without editing it
 // or invoking Explorer. Observe the existing exact target and arguments.
 const ps=join(process.env.ProgramFiles,'PowerShell','7','pwsh.exe')
 const link=JSON.parse(execFileSync(ps,['-NoLogo','-NoProfile','-NonInteractive','-Command',"$ErrorActionPreference='Stop'; $w=New-Object -ComObject WScript.Shell; $l=$w.CreateShortcut($env:PAIR_QA_LINK); @{target=$l.TargetPath; args=$l.Arguments; cwd=$l.WorkingDirectory; icon=$l.IconLocation} | ConvertTo-Json -Compress"],{env:{...process.env,PAIR_QA_LINK:shortcut},encoding:'utf8',stdio:['ignore','pipe','pipe'],windowsHide:true,timeout:15000,maxBuffer:65536}))
 assert(same(link.target,join(installedBase,'Start.bat'))&&same(link.cwd,installedBase));assert.equal(link.args,'--base \"'+installedBase+'\"');assert(same(link.icon,join(installedBase,'pair.ico')+',0'))
 return current
}
// Read only this synthetic installed owner's small exit receipt and do
// not interpret an earlier stop as the current startup's outcome.
async function readStartupExit(){
 try{
  const p=join(installedBase,'last-exit.json'),before=await lstat(p)
  if(!before.isFile()||before.isSymbolicLink()||before.nlink!==1||before.size>65536||!same(await realpath(p),p))return {status:'unavailable'}
  const bytes=await readFile(p),after=await lstat(p)
  if(bytes.length!==before.size||after.ino!==before.ino||after.dev!==before.dev||after.size!==before.size||after.mtimeMs!==before.mtimeMs)return {status:'unavailable'}
  return {status:'new',sha256:sha(bytes),row:summarizeExit(JSON.parse(bytes))}
 }catch(e){return {status:e?.code==='ENOENT'?'missing':'unavailable'}}
}
async function startHost(expectedPair=descriptor.release.pair){
 const begin=performance.now(),prior=await readStartupExit(),node=join(installedBase,'node.exe')
 const observer=createStartupObserver(event=>console.log('PAIR native startup marker '+JSON.stringify(event)))
 let phase='carrier-fork',outcome
 try{
  const child=fork(join(installedBase,'pair-carrier.mjs'),['start','--base',installedBase,'--no-open','--diagnostics'],{execPath:node,stdio:['ignore','pipe','pipe','ipc'],windowsHide:true})
  const ended=childOutcome(child);activeHost={child,ended,port:null,nonce:null}
  void ended.then(v=>{outcome=v})
  child.stdout.on('data',chunk=>observer.push('stdout',chunk));child.stderr.on('data',chunk=>observer.push('stderr',chunk))
  phase='readiness-frame'
  const ready=new Promise(ok=>child.on('message',m=>{if(m?.type==='pair-carrier-ready'&&typeof m.url==='string')ok(m.url)}))
  const url=await eventDeadline(Promise.race([ready,ended.then(()=>{throw Error('Actual host exited before normal ready')})]),23*60_000,'Actual host ready timeout')
  phase='readiness-url'
  const parsed=new URL(url);assert.equal(parsed.hostname,'127.0.0.1');assert.equal(parsed.protocol,'http:');assert(parsed.searchParams.has('token'));assert.equal(parsed.pathname,'/')
  phase='readiness-status'
  const s=await json(join(installedBase,'status.json'));assert.equal(s.state,'ready');assert.equal(s.pair,expectedPair);assert.equal(s.port,Number(parsed.port));assert.equal(s.ready,true)
  phase='ready'
  activeHost.port=Number(parsed.port);activeHost.nonce=s.nonce;timings[stage]=Math.round(performance.now()-begin)
  return url
 }catch(e){
  const exit=currentExitReceipt(prior,await readStartupExit())
  observations.startupFailure=observer.snapshot({phase,elapsedMs:Math.round(performance.now()-begin),childExit:outcome,...exit})
  console.error('PAIR native startup failure evidence '+JSON.stringify(observations.startupFailure))
  throw e
 }
}
async function stopHost(){
 const host=activeHost;if(!host)return;const begin=performance.now()
 if(host.child.exitCode!==null)throw Error('Actual host exited without requested ordinary stop')
 await run(join(installedBase,'node.exe'),[join(installedBase,'pair-carrier.mjs'),'stop','--base',installedBase],45_000)
 assert.deepEqual(await eventDeadline(host.ended,45_000,'Host exit not observed'),{code:0,signal:null})
 const exit=await json(join(installedBase,'last-exit.json'));assert.equal(exit.requested,true);assert.equal(exit.normal,true);assert.equal(exit.code,0);assert.equal(exit.signal,null)
 if(host.nonce)assert.equal(exit.nonce,host.nonce)
 if(host.port)assert(await portReleased(host.port));assert(!await exists(join(installedBase,'status.json')))
 timings[stage]=Math.round(performance.now()-begin);activeHost=null
}

async function observeSeedOwner(phase) {
 const owner=await json(join(profile,'pair-standard-profile-owner-receipt.json'))
 const status=await json(join(installedBase,'status.json'))
 assert.equal(owner.schema,1);assert.equal(owner.stage,'profile-resolved-before-native-activation')
 assert.equal(owner.pid,status.hostPid);assert.equal(owner.manifestSha256,descriptor.release.manifestSha256)
 assert.equal(owner.catalogSha256,manifest.profileStandardBundles.catalogSha256);assert.equal(owner.noInstallationFallback,true)
 for(const expected of manifest.profileStandardBundles.packages){
  const actual=owner.packages.find(x=>x.name===expected.name)
  assert(actual&&actual.version===expected.version&&actual.scope==='profile'&&actual.enabled===true)
  assert.equal(actual.archiveSha256,expected.sha256);assert.equal(actual.memberRosterSha256,expected.memberRosterSha256)
  assert(['full','root-only'].includes(actual.verification))
  if(phase==='first')assert.equal(actual.verification,'full')
 }
 const profileDir=join(profile,'profiles','web')
 const journal=await json(join(profileDir,'pair-standard-seeds-v1.json'))
 assert.equal(journal.state,'done')
 assert.equal(journal.catalogSha256,manifest.profileStandardBundles.catalogSha256)
 assert.equal(journal.fullOwners.length,5)
 for(const expected of manifest.profileStandardBundles.packages){
  assert.deepEqual(journal.fullOwners.find(row=>row.name===expected.name),{name:expected.name,version:expected.version,archiveSha256:expected.sha256,memberRosterSha256:expected.memberRosterSha256})
 }
 const bytes=await readFile(join(profileDir,'pair-standard-seeds-v1.json'))
 return sha(bytes)
}
async function kbState(p){return p.evaluate(readGlobalManagerState)}
async function openKb(url){
 kbStep('open-shell')
 const view=await contextFor(new URL(url).origin),p=view.p
 try{
  await p.goto(url,{waitUntil:'domcontentloaded'})
  // Observe the existing authenticated shell, without clicking or creating a
  // session/workspace, then poll the real protected route in that page. Share
  // the original 120s budget; do not wait through any terminal denial/error.
  kbStep('shell-ready')
  const status=await observeStandardKbStatus(
   ms=>p.getByRole('button',{name:/^(Engineering skills|研发技能)$/}).first().waitFor({timeout:ms}),
   ()=>p.evaluate(pollStandardKbStatus,standardReasons))
  if(status.code!=='ready'){kbProgress=status;throw Error('Actual standard KB admission refused')}
  kbStep('verify-native-owner')
  await verifyWindowsStandardHost({page:p,profileRoot:profile})
  kbStep('authority')
  const authority=await p.evaluate(async()=>{const r=await fetch('/api/pair-kc/v1/authority/status');if(!r.ok)throw Error('Native KB authority unavailable');return r.json()});assert.equal(authority.profileLibraries,true)
  kbStep('open-manager')
  await p.locator('button.pairKbLiteFooter').click()
  await p.getByRole('combobox',{name:'当前知识库'}).waitFor()
  assert.equal(await p.getByRole('button',{name:'在当前会话启用知识库'}).count(),0)
  return view
 }catch(e){await view.ctx.close();throw e}
}
async function observeModels(url) {
 const view=await contextFor(new URL(url).origin),p=view.p
 try{
  await p.goto(url);const b=name=>p.getByRole('button',{name}).first()
  const preview=p.getByRole('dialog').filter({hasText:/Preview notice|Preview release|预览版说明/}).last()
  if(await preview.isVisible()){await preview.getByRole('button',{name:/^(Continue|继续)$/}).click();await preview.waitFor({state:'hidden'})}
  const welcome=p.getByRole('dialog').filter({hasText:/Get started|Welcome|开始使用|Configure DeepSeek|配置官方/}).last()
  if(await welcome.isVisible()){const dismiss=welcome.getByRole('button',{name:/^(Close|Configure later|关闭|稍后配置)$/}).first();if(await dismiss.isVisible())await dismiss.click()}
  await b(/^Settings$|^设置$|^Account menu$|^账号菜单$|^账户菜单$/).click()
  const menu=p.getByRole('menuitem',{name:/Settings|设置/}).first(),nav=b(/^Models$|^模型$/)
  await Promise.race([menu.waitFor({timeout:3000}),nav.waitFor({timeout:3000})]).catch(()=>{})
  if(await menu.isVisible())await menu.click()
  await nav.click()
  const dlg=p.getByRole('dialog').last(),edit=name=>dlg.getByRole('button',{name:new RegExp('^(Edit |编辑 )'+name)}).first()
  await edit('Azure OpenAI').waitFor();await edit('GitHub Copilot').waitFor()
  await edit('Azure OpenAI').click()
  await dlg.locator('[data-pair-primary-route="azure"] [data-pair-azure-shared-flow]').waitFor()
  view.check()
 }finally{await view.ctx.close()}
}

async function meetingMetadataAndSkillCatalog(url) {
 const view=await contextFor(new URL(url).origin),p=view.p
 try {
  await p.goto(url)
  const nav=async name=>p.getByRole('button',{name,exact:true}).first().click()
  // This is a real, isolated user-owned recording record with no microphone,
  // chunks, or provider credentials. The normal create endpoint retains a
  // record even when recognition is unavailable; finish closes it immediately.
  const request=async(route,data)=>p.evaluate(async({route,data})=>{
    const response=await fetch('/api/pair-meetings/'+route,data===undefined?{}:{method:'POST',headers:{'Content-Type':'application/json','X-Pair-Meeting':'1'},body:JSON.stringify(data)})
    if(!response.ok)throw Error('Native meeting metadata request rejected')
    return response.json()
  },{route,data})
  const catalog=await request('catalog')
  assert.equal(catalog.providers.find(x=>x.id==='bailian')?.ready,false,'No configured cloud speech credential permitted in QA profile')
  assert.equal(catalog.records.length,0)
  const id=randomUUID(),title='PAIR offline synthetic meeting',edited='PAIR synthetic meeting title edited',notes='PAIR synthetic minutes only. No audio or model.'
  const created=await request('create',{id,title,mode:'microphone',provider:'bailian',language:'en'})
  assert.equal(created.id,id);assert.equal(created.samples,0);assert.equal(created.failure,'credential');assert.equal(created.transcription,'failed')
  const finished=await request('finish',{id})
  assert.equal(finished.phase,'completed');assert.equal(finished.samples,0);assert.equal(finished.nextSequence,0)
  await nav(/^(Meeting records|会议记录)$/)
  await p.getByRole('button').filter({hasText:title}).first().click()
  await p.getByRole('button',{name:/^(Edit title|编辑标题)$/}).click()
  await p.getByRole('textbox',{name:/^(Recording title|记录标题)$/}).fill(edited)
  await p.getByRole('button',{name:/^(Save changes|保存修改)$/}).click()
  await p.getByRole('button').filter({hasText:edited}).first().waitFor()
  await p.getByRole('tab',{name:/^(Minutes|会议纪要)$/}).click()
  await p.getByRole('button',{name:/^(Edit|编辑)$/}).first().click()
  await p.getByRole('textbox',{name:/^(Minutes|会议纪要)$/}).fill(notes)
  await p.getByRole('button',{name:/^(Save changes|保存修改)$/}).click()
  await p.getByText(notes,{exact:true}).waitFor()
  const read=await request('record/'+id)
  assert.equal(read.title,edited);assert.equal(read.notes,notes);assert.equal(read.samples,0);assert.equal(read.nextSequence,0)
  // Navigate away and back before deletion: the UI has to reopen the actual
  // retained row, not just display its unsaved local form.
  await nav(/^(Engineering skills|研发技能)$/)
  await p.getByRole('textbox',{name:/^(Search engineering content|搜索研发内容)$/}).waitFor()
  const nativeCatalog=await p.evaluate(async()=>{const r=await fetch('/api/pair-skills/state');if(!r.ok)throw Error('Native skill center state unavailable');return r.json()})
  assert(nativeCatalog.catalogVersion&&Array.isArray(nativeCatalog.items)&&!nativeCatalog.problem)
  const skill=nativeCatalog.items.find(i=>i.id==='requirements-parsing'&&i.type==='skill'),connector=nativeCatalog.items.find(i=>i.id==='filesystem-mcp'&&i.type==='mcp')
  assert(skill&&connector)
  await p.getByRole('textbox',{name:/^(Search engineering content|搜索研发内容)$/}).fill(skill.name)
  // Native search by displayed catalog name. Open only the catalog detail; do not click
  // install, enable, configure, refresh, submit, or connector execution.
  await p.getByText(skill.name,{exact:true}).first().click()
  const skillDetail=p.getByRole('dialog').last();await skillDetail.waitFor()
  assert((await skillDetail.innerText()).includes(skill.name),'Native skill detail differs from catalog')
  await skillDetail.getByRole('button',{name:/^(Close|Close details|关闭)$/}).first().click()
  await nav(/^(Connectors|连接器)$/)
  const search=p.getByRole('textbox',{name:/^(Search connectors, purposes, or authors|搜索连接器、用途或作者)$/})
  await search.waitFor();await search.fill(connector.name)
  await p.getByText(connector.name,{exact:true}).first().click()
  const connectorDetail=p.getByRole('complementary',{name:/^(Content details|内容详情)$/});await connectorDetail.waitFor();assert((await connectorDetail.innerText()).includes(connector.name))
  const after=await p.evaluate(async()=>{const r=await fetch('/api/pair-skills/state');if(!r.ok)throw Error('Native catalog no longer available');return r.json()})
  for(const previous of [skill,connector]){
   const current=after.items.find(i=>i.id===previous.id)
   assert(current);assert.deepEqual(current.installation,previous.installation);assert.equal(current.readiness,previous.readiness);assert.equal(current.toolCount,previous.toolCount)
  }
  await nav(/^(Meeting records|会议记录)$/)
  await p.getByRole('button').filter({hasText:edited}).first().click()
  await p.getByRole('tab',{name:/^(Minutes|会议纪要)$/}).click()
  await p.getByText(notes,{exact:true}).waitFor()
  await p.locator('[data-meeting-delete-id="'+id+'"]').click()
  const confirmation=p.getByRole('dialog',{name:/^(Delete this recording\?|删除这条记录？)$/})
  await confirmation.getByRole('button',{name:/^(Delete recording|删除记录)$/}).click();await confirmation.waitFor({state:'hidden'})
  assert(!(await request('catalog')).records.some(x=>x.id===id))
  view.check()
  checks.push('actual-meeting-zero-audio-metadata-create-edit-reopen-delete','actual-skill-connector-catalog-and-readonly-native-details')
 }finally{await view.ctx.close()}
}
const label='PAIR RC3 Native Synthetic Library'
function confirmedVersion(x){const d=x.vault?.documents?.find(d=>d.title===docName);assert(d);const v=d.versions.find(v=>v.sha256===docSha);assert(v);return v}
const known=(x,v)=>({id:x.selectedVaultId,snapshot:x.vault.snapshotId,generation:x.vault.generation,version:v.versionId,sha256:v.sha256})

let saved=null,failure=null,seedJournal=null
try{
 browser=await chromium.launch({headless:true,executablePath:browserExe,chromiumSandbox:true})
 mark('cancel-install');await installer({mode:'setup',expected:'安装 PAIR',cancel:true});assert(!await exists(installedBase));checks.push('cancel-before-mutation')
 mark('install');await installer({mode:'setup',expected:'安装 PAIR'});const installed=await checkInstalled();checks.push('actual-confirmed-web-install-and-shortcut-created')
 mark('start');const url=await startHost();checks.push('installed-sealed-supervisor-ready')
 mark('actual-five-profile-owner');seedJournal=await observeSeedOwner('first');checks.push('five-exact-profile-selected-full-closure-no-installation-fallback')
 mark('canonical-models');await observeModels(url);checks.push('actual-native-canonical-models-and-azure-shared-settings')
 mark('meeting-and-skill-connector');await meetingMetadataAndSkillCatalog(url)
 mark('global-kb-and-original');const view=await openKb(url),p=view.p
 try{
   kbStep('create-library')
   await p.getByRole('button',{name:'创建第一个知识库'}).click();await p.getByLabel('知识库名称').fill(label);await p.getByRole('button',{name:'创建',exact:true}).click()
   await p.getByText('还没有已登记的文档').waitFor()
   kbStep('import-original')
   const file=p.waitForEvent('filechooser');await p.getByRole('button',{name:'导入文档',exact:true}).first().click();await (await file).setFiles({name:docName,mimeType:'application/vnd.openxmlformats-officedocument.wordprocessingml.document',buffer:doc})
   await p.getByRole('button',{name:'导入这 1 份原件'}).click();await p.getByRole('checkbox',{name:'选择 '+docName}).waitFor()
   kbStep('selected-state')
   const initial=await kbState(p),v=confirmedVersion(initial);assert.equal(initial.capabilities.kcParity,true)
   kbStep('prepare-parser')
   await p.getByRole('button',{name:'保存通用解析成果（可选）'}).click();const parser=p.getByRole('dialog',{name:'通用解析成果'});await parser.getByText('SHA-256 '+docSha,{exact:true}).waitFor();await parser.getByLabel('确认仅对上述原件版本进行本机解析').check();await parser.getByRole('button',{name:'准备待审成果'}).click()
   kbStep('review-draft')
   const review=p.getByRole('dialog',{name:'审阅草稿'}),approve=review.getByRole('button',{name:'批准这批改动'});await approve.waitFor();assert.equal((await kbState(p)).vault.snapshotId,initial.vault.snapshotId)
   kbStep('read-markdown')
   assert.equal(await approve.isEnabled(),false);await review.getByRole('button',{name:'读取完整 Markdown'}).click();await review.locator('pre[aria-label="Markdown 当前完整页"]').filter({hasText:'PAIR Windows synthetic Office fixture.'}).waitFor()
   kbStep('read-manifest')
   await review.getByRole('button',{name:'读取完整 清单'}).click();await review.getByRole('button',{name:'完整 清单 已读取'}).waitFor();await review.getByRole('button',{name:'完整 Markdown 已读取'}).waitFor();await review.getByLabel('我已阅读完整 Markdown 与清单，并核对本次成果范围').check()
   kbStep('publish-reviewed')
   await approve.click();await review.waitFor({state:'hidden'});
   kbStep('published-state');const published=await kbState(p);assert.notEqual(published.vault.snapshotId,initial.vault.snapshotId)
   saved=known(published,confirmedVersion(published));assert.equal(saved.version,v.versionId)
   kbStep('wiki-graph')
   await p.getByRole('tab',{name:'Wiki',exact:true}).click();await p.getByRole('tab',{name:'关系图'}).click();await p.getByTitle('KC 离线关系图与 Wiki 阅读器').waitFor()
   kbStep('browser-check')
   view.check();checks.push('global-kb-original-approved-parser-wiki-graph-without-session')
 }finally{await view.ctx.close()}
 mark('stop');await stopHost();checks.push('ordinary-stop')
 mark('repair');await installer({mode:'setup',expected:'更新或修复 PAIR'});await checkInstalled();checks.push('web-same-version-repair')
 mark('cold-reopen');const second=await startHost();assert.equal(await observeSeedOwner('cold'),seedJournal)
 const reopened=await openKb(second)
 try{
  kbStep('cold-library')
  const p=reopened.p;await p.getByLabel('当前知识库').selectOption({label});await p.getByRole('tab',{name:'文档'}).click();await p.getByRole('checkbox',{name:'选择 '+docName}).waitFor()
  kbStep('cold-state')
  const state=await kbState(p);assert.deepEqual(known(state,confirmedVersion(state)),saved);reopened.check()
  checks.push('cold-profile-owner-and-global-original-preserved-no-reseed')
 }finally{await reopened.ctx.close()}
 mark('stop-reopened');await stopHost();checks.push('normal-reopened-stop')
 mark('uninstall');const personal=join(profile,'pair-kb-lite');assert(await exists(personal));const retained=await fixtureTree(personal)
 await installer({mode:'uninstall',expected:'卸载 PAIR'});assert(!await exists(installed.runtime));assert(!await exists(shortcut));assert(!await exists(join(installedBase,'current.json')))
 assert.equal(await fixtureTree(personal),retained);checks.push('actual-web-uninstall-retained-profile-and-removed-shortcut')
 mark('source-unchanged');await verifySource();assert.equal(sha(await readFile(fixtureArg)),docSha);checks.push('exact-distribution-source-and-fixture-unchanged')
}catch(e){failure=stage;if(kbProgress)observations.kbFailure=summarizeKbFailure(kbProgress);process.exitCode=1;console.error('PAIR actual RC3 native candidate gate failed: '+stage)}
finally{
 if(activeHost)try{await stopHost()}catch{observations.normalCleanupUnconfirmed=true;process.exitCode=1;failure??='normal-cleanup'}
 if(browser)await browser.close().catch(()=>{})
 const result={kind:'PAIR-actual-rc3-windows-standard-profile-lifecycle',sourceRevision:descriptor.release.pair,manifestSha256:descriptor.release.manifestSha256,archiveSha256:descriptor.release.archiveSha256,checks,timings,observations,failedPhase:failure,releaseQualified:false,enterpriseQualified:false}
 await writeFile(receipt,JSON.stringify(result,null,2)+'\n',{flag:'wx'});console.log(JSON.stringify(result))
}
