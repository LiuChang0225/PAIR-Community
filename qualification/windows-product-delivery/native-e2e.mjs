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
import {verifyWindowsOwnerExternalBuild} from './external-owner.mjs'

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
async function fixtureTree(root){
 const rows=[]
 async function walk(path,prefix=''){
  const current=await lstat(path);assert(current.isDirectory()&&!current.isSymbolicLink()&&same(await realpath(path),path))
  for(const e of (await readdir(path,{withFileTypes:true})).sort((a,b)=>a.name<b.name?-1:a.name>b.name?1:0)){
   const p=join(path,e.name),rel=prefix+e.name
   if(e.isDirectory()){rows.push([rel+'/']);await walk(p,rel+'/')}
   else{assert(e.isFile());const f=await lstat(p);assert(f.isFile()&&!f.isSymbolicLink()&&same(await realpath(p),p));rows.push([rel,f.size,sha(await readFile(p))])}
  }
 }
 await walk(root);assert(rows.length>0);return sha(JSON.stringify(rows))
}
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
assert(!['win32-x64-core-only-private-qualification','win32-x64-core-plus-document-private-qualification','win32-x64-full-source-assembly-private-qualification'].includes(manifest.platformScope))
for(const name of ['@pair/kb-lite','@pair/document-processing'])assert.equal(manifest.packages.filter(p=>p.name===name).length,1)
assert(manifest.nativeComponents?.kbLite&&manifest.nativeComponents?.documentProcessing)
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
const checks=[],timings={},observations={explorerSetupDoubleClick:false,explorerShortcutDoubleClick:false,differentVersionUpdate:false,sharePointEnterprise:false,cloudModel:false,ownerExternalBuildConsent:false,externalDraftOnlyNoAutoPublish:false,externalBuildRevocation:false,agentWikiCompilation:false,ownerSelectedLibraryRevoke:false,officialProductSdk:false,exactSourceEvidence:false,privateCandidateRetained:false,onePrepare:false,localSyntheticAgent:false,cloudModelCalls:0}
let browser,stage='open',activeHost=null
const mark=name=>{stage=name;console.log('PAIR actual native product gate '+name)}
async function contextFor(origin){
 const ctx=await browser.newContext({locale:'en-US',viewport:{width:1440,height:900},acceptDownloads:true,serviceWorkers:'block'})
 let remote=0,errors=0
 await ctx.route('**/*',req=>{const u=new URL(req.request().url());if(u.origin===origin||['data:','blob:','about:'].includes(u.protocol))return req.continue();remote++;return req.abort()})
 const p=await ctx.newPage();p.setDefaultTimeout(60000);p.on('pageerror',()=>errors++)
 return {ctx,p,check(){assert.equal(remote,0);assert.equal(errors,0)}}
}
async function installer({mode,expected,cancel=false}){
 // Same sealed adapter spawns ordinary verified carrier children; test only
 // renders actual Web UI using the server's private one-use bootstrap URL.
 const server=await createLocalSetupServer({mode,html:launchers['pair-install-ui.html'].toString('utf8'),adapter:createCarrierAdapter({carrier:join(carrier,'pair-carrier.mjs'),base:installedBase,shortcutDir,launchers}),initialRoot:mode==='setup'?runtimeRoot:null})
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
async function startHost(){
 const begin=performance.now(),node=join(installedBase,'node.exe'),child=fork(join(installedBase,'pair-carrier.mjs'),['start','--base',installedBase,'--no-open'],{execPath:node,stdio:['ignore','pipe','pipe','ipc'],windowsHide:true})
 const ended=childOutcome(child);activeHost={child,ended,port:null,nonce:null};child.stdout.resume();child.stderr.resume()
 const ready=new Promise(ok=>child.on('message',m=>{if(m?.type==='pair-carrier-ready'&&typeof m.url==='string')ok(m.url)}))
 const url=await eventDeadline(Promise.race([ready,ended.then(()=>{throw Error('Actual host exited before normal ready')})]),15*60_000,'Actual host ready timeout')
 const parsed=new URL(url);assert.equal(parsed.hostname,'127.0.0.1');assert.equal(parsed.protocol,'http:');assert(parsed.searchParams.has('token'));assert.equal(parsed.pathname,'/')
 const s=await json(join(installedBase,'status.json'));assert.equal(s.state,'ready');assert.equal(s.pair,descriptor.release.pair);assert.equal(s.port,Number(parsed.port));assert.equal(s.ready,true)
 activeHost.port=Number(parsed.port);activeHost.nonce=s.nonce;timings[stage]=Math.round(performance.now()-begin)
 return url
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
async function kbState(p){return p.evaluate(async()=>{const r=await fetch('/api/pair-kc/v1/state');if(!r.ok)throw Error('State not admitted');return r.json()})}
async function openKb(url,first){
 const view=await contextFor(new URL(url).origin),p=view.p
 try{
  await p.goto(url,{waitUntil:'domcontentloaded'});await p.getByText('Default workspace',{exact:true}).first().waitFor()
  if(first)await p.getByText('New Session',{exact:true}).first().click()
  const status=await p.evaluate(async()=>{const r=await fetch('/api/pair-kc/v1/authority/status');if(!r.ok)throw Error('Owner status unavailable');return r.json()})
  assert.equal(status.supported,true,'Actual native product authority not supported')
  await p.locator('button.pairKbLiteFooter').click()
  const enable=p.getByRole('button',{name:'在当前会话启用知识库'})
  const manager=p.getByLabel('可管理的 PAIR 工作区'),select=p.getByLabel('当前知识库'),create=p.getByRole('button',{name:'创建第一个知识库'})
  // First acceptance is tied to an actual native task session; a workspace
  // manager is not an interchangeable owner grant for external build. The
  // cold reopen may use the normal existing manager or task session.
  if(first)await enable.or(select).or(create).first().waitFor();else await enable.or(manager).or(select).or(create).first().waitFor()
  if(await enable.isVisible())await enable.click();else if(!first&&await manager.isVisible()){await manager.selectOption({index:1});await p.getByRole('button',{name:'在此工作区管理知识库'}).click()}
  await p.waitForFunction(async(requireSession)=>{const r=await fetch('/api/pair-kc/v1/authority/status');if(!r.ok)return false;const x=await r.json();return x.supported===true&&(requireSession?!!x.boundSessionId:!!(x.boundWorkspaceId||x.boundSessionId))},first,{timeout:60000})
  return view
 }catch(e){await view.ctx.close();throw e}
}
const label='PAIR Native Synthetic Library'
function confirmedVersion(x){const d=x.vault?.documents?.find(d=>d.title===docName);assert(d);const v=d.versions.find(v=>v.sha256===docSha);assert(v);return v}
const known=(x,v)=>({id:x.selectedVaultId,snapshot:x.vault.snapshotId,generation:x.vault.generation,version:v.versionId,sha256:v.sha256})
let saved=null,failure=null
try{
 browser=await chromium.launch({headless:true,executablePath:browserExe,chromiumSandbox:true})
 mark('cancel-install');await installer({mode:'setup',expected:'安装 PAIR',cancel:true});assert(!await exists(installedBase));checks.push('cancel-before-mutation')
 mark('install');await installer({mode:'setup',expected:'安装 PAIR'});const installed=await checkInstalled();checks.push('actual-confirmed-web-install-and-shortcut-created')
 // Same physically verified staged shared Python and private observer; this
 // is a separate ordinary capability receipt, never a grant to the product.
 mark('actual-ordinary-private-profile');const privateReceipt=join(dirname(receipt),'ordinary-profile-proof.json')
 await run(join(installedBase,'node.exe'),[fileURLToPath(new URL('../windows-private-storage/ordinary-profile-proof.mjs',import.meta.url)),privateReceipt],120_000,{...process.env,PAIR_PRIVATE_PLUGIN_ROOT:join(installed.runtime,'upstream','.pair-plugins','kb-lite'),PAIR_KC_PYTHON:join(installed.runtime,'native','document-processing','dependencies','python','python.exe')})
 const proof=await json(privateReceipt);assert.equal(proof.currentProfilePrivacyObserved,true);assert.equal(proof.emptyOpenFilePrivacyObserved,true);assert.equal(typeof proof.tokenElevated,'boolean');assert.equal(proof.releaseQualified,false);observations.tokenElevated=proof.tokenElevated;checks.push('actual-native-ordinary-private-profile-and-empty-file')
 mark('start');const url=await startHost();checks.push('installed-sealed-supervisor-ready')
 mark('knowledge-core');const view=await openKb(url,true),p=view.p
 try{
  await p.getByRole('button',{name:'创建第一个知识库'}).click();await p.getByLabel('知识库名称').fill(label);await p.getByRole('button',{name:'创建',exact:true}).click();await p.getByText('还没有已登记的文档').waitFor()
  const file=p.waitForEvent('filechooser');await p.getByRole('button',{name:'导入文档',exact:true}).first().click();await (await file).setFiles({name:docName,mimeType:'application/vnd.openxmlformats-officedocument.wordprocessingml.document',buffer:doc})
  await p.getByRole('button',{name:'导入这 1 份原件'}).click();await p.getByRole('checkbox',{name:'选择 '+docName}).waitFor()
  let initial=await kbState(p);assert.equal(initial.capabilities.kcParity,true);const v=confirmedVersion(initial)
  await p.getByRole('button',{name:'保存通用解析成果（可选）'}).click();const parser=p.getByRole('dialog',{name:'通用解析成果'});await parser.getByText('SHA-256 '+docSha,{exact:true}).waitFor();await parser.getByLabel('确认仅对上述原件版本进行本机解析').check();await parser.getByRole('button',{name:'准备待审成果'}).click()
  const review=p.getByRole('dialog',{name:'审阅草稿'}),approve=review.getByRole('button',{name:'批准这批改动'});await approve.waitFor();assert.equal((await kbState(p)).vault.snapshotId,initial.vault.snapshotId)
  assert.equal(await approve.isEnabled(),false);await review.getByRole('button',{name:'读取完整 Markdown'}).click();await review.locator('pre[aria-label="Markdown 当前完整页"]').filter({hasText:'PAIR Windows synthetic Office fixture.'}).waitFor()
  await review.getByRole('button',{name:'读取完整 清单'}).click();await review.getByRole('button',{name:'完整 清单 已读取'}).waitFor();await review.getByRole('button',{name:'完整 Markdown 已读取'}).waitFor();await review.getByLabel('我已阅读完整 Markdown 与清单，并核对本次成果范围').check();assert.equal((await kbState(p)).vault.snapshotId,initial.vault.snapshotId)
  await approve.click();await review.waitFor({state:'hidden'});await p.getByRole('status').filter({hasText:'本次审阅'}).waitFor();const published=await kbState(p);assert.notEqual(published.vault.snapshotId,initial.vault.snapshotId);saved=known(published,confirmedVersion(published));assert.equal(saved.version,v.versionId)
  await p.getByRole('tab',{name:'Wiki',exact:true}).click();await p.getByRole('heading',{name:'当前范围还没有已发布的知识页'}).waitFor()
  await p.getByRole('tab',{name:'关系图'}).click();await p.getByTitle('KC 离线关系图与 Wiki 阅读器').waitFor();view.check();checks.push('actual-owner-scope-managed-vault-original-review-approved-parser-artifact-and-wiki-graph')
  // Same real installed owner session and its exact selected Word original.
  // The synthetic local SDK actor has no model credentials, does not publish,
  // and is granted and revoked through the normal owner UI.
  mark('external-owner-build-draft-revoke')
  const external=await verifyWindowsOwnerExternalBuild({page:p,runtimeRoot:installed.runtime,profileRoot:profile,manifest,docName,docSha})
  for(const key of ['ownerExternalBuildConsent','externalDraftOnlyNoAutoPublish','externalBuildRevocation','officialProductSdk','exactSourceEvidence','privateCandidateRetained','onePrepare','localSyntheticAgent'])assert.equal(external[key],true)
  assert.equal(external.tools,11);assert.equal(external.cloudModelCalls,0)
  assert.deepEqual(known(await kbState(p),confirmedVersion(await kbState(p))),saved)
  view.check();Object.assign(observations,external);checks.push('actual-owner-consented-external-synthetic-draft-no-auto-publication-and-revocation')
 }finally{await view.ctx.close()}
 mark('stop');await stopHost();checks.push('normal-stop')
 mark('repair');await installer({mode:'setup',expected:'更新或修复 PAIR'});await checkInstalled();checks.push('actual-same-version-web-repair')
 mark('cold-reopen');const second=await startHost();const reopened=await openKb(second,false)
 try{
  const p=reopened.p;await p.getByLabel('当前知识库').selectOption({label});await p.getByRole('tab',{name:'文档'}).click();await p.getByRole('checkbox',{name:'选择 '+docName}).waitFor();const before=await kbState(p);assert.deepEqual(known(before,confirmedVersion(before)),saved)
  // Revocation of the owner-selected library is a normal independent UI
  // action. It proves neither an external build grant nor an Agent/model call.
  await p.locator('details.fm-manage > summary').filter({hasText:'库管理'}).click();await p.getByRole('button',{name:'关闭此库'}).click()
  await p.waitForFunction(async(epoch)=>{const r=await fetch('/api/pair-kc/v1/state');if(!r.ok)return false;const x=await r.json();return x.selectedVaultId==null&&x.vault==null&&x.scope?.selectionEpoch>epoch},before.scope.selectionEpoch)
  const closed=await kbState(p);assert.equal(closed.selectedVaultId,null);assert.equal(closed.vault,undefined);assert.deepEqual(closed.effectiveDocVersions,[]);assert(closed.catalog.some(v=>v.id===saved.id))
  await p.getByLabel('当前知识库').selectOption({label});await p.getByRole('tab',{name:'文档'}).click();await p.getByRole('checkbox',{name:'选择 '+docName}).waitFor();const reselected=await kbState(p);assert.deepEqual(known(reselected,confirmedVersion(reselected)),saved);assert(reselected.scope.selectionEpoch>closed.scope.selectionEpoch)
  observations.ownerSelectedLibraryRevoke=true;checks.push('actual-owner-library-revoke-and-explicit-reselection-no-data-change')
  await p.getByRole('button',{name:'保存通用解析成果（可选）'}).click();const dialog=p.getByRole('dialog',{name:'通用解析成果'});await dialog.getByRole('button',{name:'查看已保存成果'}).click();await dialog.getByRole('button',{name:'读取完整 Markdown'}).click();await dialog.locator('pre[aria-label="Markdown 当前完整页"]').filter({hasText:'PAIR Windows synthetic Office fixture.'}).waitFor();reopened.check();checks.push('same-profile-cold-reopen-original-and-approved-parser-output')}
 finally{await reopened.ctx.close()}
 mark('stop-reopened');await stopHost();checks.push('normal-reopened-stop')
 mark('uninstall');const personal=join(profile,'pair-kb-lite');assert(await exists(personal));const preserved=await lstat(personal,{bigint:true}),personalDigest=await fixtureTree(personal);await installer({mode:'uninstall',expected:'卸载 PAIR'});assert(!await exists(installed.runtime));assert(!await exists(shortcut));assert(!await exists(join(installedBase,'current.json')));const after=await lstat(personal,{bigint:true});assert.equal(after.ino,preserved.ino);assert.equal(after.dev,preserved.dev);assert.equal(await fixtureTree(personal),personalDigest);checks.push('actual-confirmed-web-uninstall-retained-profile-and-shortcut-removed')
 mark('source-unchanged');await verifySource();assert.equal(sha(await readFile(fixtureArg)),docSha);checks.push('exact-distribution-source-and-synthetic-fixture-unchanged')
}catch(e){failure=stage;process.exitCode=1;console.error('PAIR actual native product gate failed: '+stage)}
finally{
 if(activeHost)try{await stopHost()}catch{observations.normalCleanupUnconfirmed=true;process.exitCode=1;failure??='normal-cleanup'}
 if(browser)await browser.close().catch(()=>{})
 const result={kind:'PAIR-actual-native-windows-product-lifecycle',sourceRevision:descriptor.release.pair,manifestSha256:descriptor.release.manifestSha256,archiveSha256:descriptor.release.archiveSha256,checks,timings,observations,failedPhase:failure,releaseQualified:false,productActivationChanged:false}
 await writeFile(receipt,JSON.stringify(result,null,2)+'\n',{flag:'wx'});console.log(JSON.stringify(result))
}
