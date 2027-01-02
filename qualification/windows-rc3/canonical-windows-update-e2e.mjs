// Runs only after the ordinary sealed native Setup/Start/Stop gate in the
// same Windows-2025 job. Reuses exact runtime and archive, never rebuilds or
// uploads. The separate rollback slot is freshly installed by ordinary Setup.
import assert from 'node:assert/strict'
import {execFileSync,fork} from 'node:child_process'
import {createHash} from 'node:crypto'
import {existsSync,lstatSync,readFileSync,realpathSync,writeFileSync} from 'node:fs'
import {join} from 'node:path'
import {pathToFileURL,fileURLToPath} from 'node:url'
import {qualificationSlot,prepareHostedUpdateFixture} from './canonical-update-fixture.mjs'
import {runNativeUpdateBrowser,verifyNativeColdBrowser,until,createCarrierUpdateHandoffObservation,classifyNativePreClickFailure,classifyNativePostClickFailure,nativePostClickFailure,assertNativeSessionFixtureWireContract} from './canonical-update-browser.mjs'
import {createStartupObserver,currentExitReceipt,observeStartupExitReceipt} from './startup-observer.mjs'

const [work]=process.argv.slice(2)
assert.equal(process.platform+'-'+process.arch+'-'+process.versions.node,'win32-x64-24.22.3')
assert.equal(process.env.GITHUB_ACTIONS,'true');assert.equal(process.env.RUNNER_ENVIRONMENT,'github-hosted')
assert.equal(process.env.GITHUB_REPOSITORY,'LiuChang0225/PAIR-Community')
assert(['pull_request','workflow_dispatch'].includes(process.env.GITHUB_EVENT_NAME))
assert.equal(work,'C:\\PAIR-QA');assert.equal(realpathSync(work),work)
assert(process.env.PAIR_CANONICAL_WINDOWS_UPDATE_FIXTURE===undefined,'No inherited fixture authority')
const root=realpathSync(fileURLToPath(new URL('../../',import.meta.url)))
const sha=b=>createHash('sha256').update(b).digest('hex'),json=p=>JSON.parse(readFileSync(p)),digest=x=>typeof x==='string'&&/^[a-f0-9]{64}$/.test(x)
const carrier=join(work,'c'),runtime=join(work,'r'),manifest=json(join(runtime,'pair-runtime-prototype.json'))
assert.equal(manifest.pair,process.env.PAIR_SOURCE_SHA);assert.equal(manifest.releaseQualified,false)
const localAppData=realpathSync(process.env.LOCALAPPDATA)
assert(!existsSync(join(localAppData,'PAIR')),'No ordinary user profile may exist')
const identity=json(join(work,'canonical-start-identity.json')),lock=json(join(work,'canonical-start-lock.json'))
assert.equal(identity.pairCommit,manifest.pair);assert.equal(lock.manifestSha256,sha(readFileSync(join(runtime,'pair-runtime-prototype.json'))))
const playwright=realpathSync(join(work,'b','upstream','node_modules','.pnpm','playwright-core@1.61.1','node_modules','playwright-core'))
const browserExe=realpathSync(join(process.env['ProgramFiles(x86)'],'Microsoft','Edge','Application','msedge.exe'))
assert.equal(json(join(playwright,'package.json')).name,'playwright-core')
assert.equal(json(join(playwright,'package.json')).version,'1.61.1')
assert(lstatSync(browserExe).isFile()&&!lstatSync(browserExe).isSymbolicLink())
const {chromium}=await import(pathToFileURL(join(playwright,'index.mjs')))
const generatedTypert=join(work,'b','upstream','packages','api','session-controller','lib','typert.host.js')
assert(lstatSync(generatedTypert).isFile()&&!lstatSync(generatedTypert).isSymbolicLink()&&realpathSync(generatedTypert)===generatedTypert)
const {TYPERT}=await import(pathToFileURL(generatedTypert).href);assertNativeSessionFixtureWireContract(TYPERT.invocations)
const run=(exe,args,timeout)=>execFileSync(exe,args,{cwd:root,windowsHide:true,timeout,maxBuffer:32*1024*1024})
const deadline=(promise,ms,reason)=>{let timer;return Promise.race([promise,new Promise((_,reject)=>{timer=setTimeout(()=>reject(Error(reason)),ms)})]).finally(()=>clearTimeout(timer))}
const paths=slot=>{
 const profile=join(slot.base,'data','profile')
 return {profile,seed:join(profile,'profiles','web','pair-standard-seeds-v2.json'),owner:join(profile,'pair-standard-profile-owner-receipt.json'),
  admission:join(profile,'pair-update-admission-v2.json'),metadataRoot:join(profile,'.pair-update-metadata-v2'),cwd:join(slot.base,'data','workspace'),status:join(slot.base,'status.json'),exit:join(slot.base,'last-exit.json')}
}
function verifyOwner(fixture,p,status,{seedSha,selected=false,terminal=false}){
 const owner=json(p.owner)
 assert.equal(status.state,'ready');assert.equal(owner.pid,status.hostPid);assert.equal(owner.schema,2)
 assert.equal(owner.manifestSha256,fixture.manifestSha256);assert.equal(owner.catalogSha256,fixture.catalogSha256);assert.equal(owner.noInstallationFallback,true)
 const expectedRows=(fixture.changes??[{prior:fixture.prior,target:fixture.target}]).map(row=>selected&&fixture.scenario==='success'?row.target:row.prior)
 assert.equal(owner.packages.length,6)
 for(const [i,x] of owner.packages.entries()){
  const r=manifest.profileStandardBundles.packages[i],component=expectedRows.find(row=>row.id===r.name),expected=component?
   {name:component.id,version:component.version,sha256:component.artifact.sha256,memberRosterSha256:component.manifestSha256}:r
  assert.deepEqual({name:x.name,version:x.version,archiveSha256:x.archiveSha256,memberRosterSha256:x.memberRosterSha256,scope:x.scope,enabled:x.enabled},
   {name:expected.name,version:expected.version,archiveSha256:expected.sha256,memberRosterSha256:expected.memberRosterSha256,scope:'profile',enabled:true})
 }
 const seed=json(p.seed);assert.equal(seed.kind,'canonical-fresh-schema2');assert.equal(seed.schema,2);assert.equal(seed.state,'done');assert.equal(seed.fullOwners.length,6)
 assert.equal(sha(readFileSync(p.seed)),seedSha)
 if(selected){
  const j=JSON.parse(fixture.metadata().intent)
  assert.equal(j.phase,fixture.scenario==='rollback'?'rolled-back':'ready');assert.equal(j.target.releaseSha256,fixture.releaseIdentity)
  assert.equal(owner.selectedCatalogSha256,fixture.scenario==='rollback'?j.attempt.priorCatalogManifestSha256:j.attempt.targetCatalogManifestSha256)
  assert.equal(owner.originalSeedSha256,seedSha);assert(digest(owner.updateIntentDigest))
  if(terminal)assert.equal(owner.updateIntentDigest,sha(fixture.metadata().intent))
 }else{
  assert.equal(fixture.metadata().intent,null);assert.equal(owner.selectedCatalogSha256,undefined);assert.equal(owner.updateIntentDigest,undefined)
 }
 return owner
}

async function withStart(fixture,p,fn,{firstAdmission=false}={}){
 const {slot}=fixture,entry=join(slot.base,'pair-carrier.mjs'),node=join(slot.base,'node.exe')
 assert(!existsSync(p.status));const prior=observeStartupExitReceipt(p.exit)
 const env={...process.env,PAIR_CANONICAL_WINDOWS_UPDATE_FIXTURE:'1'}
 delete env.PAIR_CANONICAL_WINDOWS_UPDATE_ADMIT_FIRST
 if(firstAdmission)env.PAIR_CANONICAL_WINDOWS_UPDATE_ADMIT_FIRST='1'
 const observer=createStartupObserver(marker=>console.log('PAIR native update startup marker '+JSON.stringify(marker))),handoff=createCarrierUpdateHandoffObservation()
 const child=fork(entry,['start','--base',slot.base,'--no-open','--diagnostics'],{execPath:node,env,stdio:['ignore','pipe','pipe','ipc'],windowsHide:true})
 child.stdout.on('data',b=>observer.push('stdout',b));child.stderr.on('data',b=>observer.push('stderr',b))
 let outcome=null,primaryError=false,phase='readiness',ready,completions=[],completionProofStage=null
 const begin=performance.now()
 const closed=new Promise(ok=>child.once('close',ok))
 const ended=new Promise(ok=>{child.once('exit',(code,signal)=>{outcome={code,signal};ok(outcome)});child.once('error',()=>{outcome={code:null,signal:null,processError:true};ok(outcome)})})
 const died=ended.then(async()=>{await deadline(closed,2000,'child stdio closure').catch(()=>{});throw Error('Native Carrier exited unexpectedly')})
 // Attach observation before any await. No direct invocation of Carrier's
 // update event; only the native panel on the actual authenticated page can.
 child.on('message',m=>{if(handoff.accept(m)){if(m?.type==='pair-carrier-update-handoff-drain')console.log('PAIR native Carrier drain '+JSON.stringify(handoff.lastDrain()));else{const {stages,claim,refusal}=handoff.snapshot();console.log('PAIR native Carrier handoff '+JSON.stringify({stages,claim,refusal}))}};if(m?.type==='pair-carrier-update-complete')completions.push({phase:m.phase,source:m.source,intentDigest:m.intentDigest,installAuthorized:m.installAuthorized})})
 const firstReady=new Promise(ok=>child.on('message',m=>{if(m?.type==='pair-carrier-ready')ok(m.url)}))
 try{
  ready=await deadline(Promise.race([firstReady,died]),23*60_000,'Native Carrier readiness deadline')
  const origin=new URL(ready).origin;assert(/^http:\/\/127\.0\.0\.1:[1-9]\d*$/.test(origin))
  const initial=json(p.status);assert.equal(initial.pid,child.pid);assert.equal(initial.pair,fixture.source);assert.equal(initial.state,'ready')
  phase='native-browser'
  const waitUpdateComplete=async()=>{
   const x=await Promise.race([died,until(()=>{if(outcome)throw Error('Native Carrier exited');handoff.result();return completions[0]},8*60_000,'Carrier native successor terminal')])
   completionProofStage='completion-identity'
   try{assert.equal(completions.length,1);assert.equal(x.source,fixture.source);assert.equal(x.phase,fixture.scenario==='rollback'?'rolled-back':'ready');assert.equal(x.installAuthorized,false);assert(digest(x.intentDigest))}catch{throw Error(nativePostClickFailure(completionProofStage))}
   completionProofStage='completion-digest'
   try{assert.equal(x.intentDigest,sha(fixture.metadata().intent))}catch{throw Error(nativePostClickFailure(completionProofStage))}
   completionProofStage=null
   return x
  }
  const result=await fn({url:ready,initial,waitUpdateComplete,completions})
  phase='complete'
  return result
 }catch(e){
  primaryError=true
  const observed=currentExitReceipt(prior,observeStartupExitReceipt(p.exit))
  console.error('PAIR native update failure '+JSON.stringify(observer.snapshot({phase:ready?'ready':'readiness-frame',elapsedMs:Math.round(performance.now()-begin),childExit:outcome,...observed,carrierHandoff:handoff.snapshot()})))
  if(completionProofStage)console.error('PAIR native completion proof incomplete '+JSON.stringify({stage:completionProofStage}))
  // No sensitive browser URL, response bodies or exception objects in CI log.
  throw Error('Native update fixture failed at '+phase,{cause:typeof e?.message==='string'&&(e.message.startsWith('Native browser deadline: ')||['Native Carrier reversible refusal: unsupported-participant','Native Carrier reversible refusal: admission-drain-failed','Native Carrier post-stop blocked','Native Carrier post-stop unknown'].includes(e.message))?e.message:classifyNativePreClickFailure(e?.message)??classifyNativePostClickFailure(e?.message)})
 }finally{
  try{
   if(ready)assert(child.exitCode===null&&child.signalCode===null,'Original Carrier ownership lost')
   if(child.exitCode===null&&child.signalCode===null){
    const status=existsSync(p.status)?json(p.status):null
    if(status?.pid===child.pid&&status.pair===fixture.source){
     run(node,[entry,'stop','--base',slot.base],45000)
     const stopped=await deadline(ended,45000,'Native ordinary stop deadline')
     if(ready){
      assert.deepEqual(stopped,{code:0,signal:null})
      const exit=json(p.exit);assert.equal(exit.nonce,status.nonce);assert.equal(exit.requested,true);assert.equal(exit.normal,true);assert.equal(exit.code,0);assert(!existsSync(p.status))
     }
    }else if(ready)assert.fail('Exact Carrier ownership lost')
   }
  }catch{
   console.error('PAIR native fixture ordinary cleanup unconfirmed')
   if(!primaryError)throw Error('Native fixture ordinary stop unconfirmed')
  }
 }
}

async function qualify(scenario){
 console.log('PAIR native update qualification scenario '+scenario)
 const slot=qualificationSlot({scenario,work,localAppData}),p=paths(slot)
 const userData=join(work,'update-browser-'+scenario)
 assert(!existsSync(userData));assert(!existsSync(slot.config));assert(!existsSync(slot.sourceRoot));assert(!existsSync(slot.targetRoot))
 if(scenario==='rollback'){
  assert(!existsSync(slot.base)&&!existsSync(slot.installRoot))
  run(join(carrier,'node.exe'),[join(carrier,'pair-carrier.mjs'),'setup','--base',slot.base,'--runtime-root',slot.installRoot,'--install-only','--no-shortcut'],1200000)
 }
 assert(!existsSync(p.status));assert(!existsSync(p.admission)&&!existsSync(p.metadataRoot))
 // The original standard seed is installed on first real Start. Success
 // already ran two ordinary baseline starts. The separate rollback slot must
 // also complete one ordinary Start/Stop before the gated update fixture.
 if(scenario==='rollback')await withOrdinaryBaseline(slot,p)
 const fixture={...await prepareHostedUpdateFixture({work,scenario,group:true}),scenario}
 const seedSha=sha(readFileSync(p.seed)),pointerSha=sha(readFileSync(join(slot.base,'current.json')))
 const selectedRuntime=json(join(slot.base,'current.json')).runtime,config=json(slot.config),configSha256=sha(readFileSync(slot.config))
 const ownerModule=await import(pathToFileURL(join(selectedRuntime,'distribution','enterprise-update','windows-update-owner.mjs')).href)
 const metadataModule=await import(pathToFileURL(join(selectedRuntime,'distribution','enterprise-update','windows-update-publication.mjs')).href)
 const binding=ownerModule.canonicalWindowsRevisionBinding({configSha256,manifestSha256:fixture.manifestSha256,seedSha256:seedSha,catalogSha256:fixture.catalogSha256,highWater:config.highWater})
 fixture.metadata=()=>metadataModule.inspectWindowsUpdateRevisionSnapshot({catalogRoot:selectedRuntime,catalogManifestSha256:fixture.manifestSha256,profileRoot:p.profile,binding})
 const nativeSourceRoot=join(work,'b','upstream','packages','session','session-persistence-jsonl','src');assert.equal(realpathSync(nativeSourceRoot),nativeSourceRoot)
 const otherArgs={chromium,browserExe,userData,profile:p.profile,cwd:p.cwd,fixture,scenario,nativeSourceRoot}
 const result=await withStart(fixture,p,async({url,initial,waitUpdateComplete})=>{
  const beforeOwner=verifyOwner(fixture,p,initial,{seedSha})
  const browser=await runNativeUpdateBrowser({...otherArgs,url,waitUpdateComplete})
  let successor
  try{const status=json(p.status);assert.equal(status.pid,initial.pid);assert.equal(status.nonce,initial.nonce);assert.notEqual(status.hostPid,initial.hostPid);assert.equal(status.port,initial.port)
   successor=verifyOwner(fixture,p,status,{seedSha,selected:true});assert.notEqual(successor.pid,beforeOwner.pid)}catch{throw Error(nativePostClickFailure('successor-owner'))}
  return {browser,selectedVersion:successor.packages.find(x=>x.name===fixture.target.id).version,selectedVersions:fixture.changes.map(row=>({id:row.target.id,version:successor.packages.find(x=>x.name===row.target.id).version})),selectedCatalogSha256:successor.selectedCatalogSha256,
   terminalIntentSha256:sha(fixture.metadata().intent)}
 },{firstAdmission:true})
 assert.equal(sha(readFileSync(join(slot.base,'current.json'))),pointerSha)
 const cold=await withStart(fixture,p,async({url,initial,completions})=>{
  try{const owner=verifyOwner(fixture,p,initial,{seedSha,selected:true,terminal:true})
   assert.equal(owner.selectedCatalogSha256,result.selectedCatalogSha256);assert.equal(sha(fixture.metadata().intent),result.terminalIntentSha256)}catch{throw Error(nativePostClickFailure('cold-owner'))}
  let confirmation
  try{confirmation=await verifyNativeColdBrowser({...otherArgs,url,prior:result.browser});assert.equal(completions.length,0,'Cold Start must not replay mutation')}catch(e){throw Error(classifyNativePostClickFailure(e?.message)??nativePostClickFailure('cold-browser'))}
  return confirmation
 })
 assert.equal(sha(readFileSync(join(slot.base,'current.json'))),pointerSha)
 assert.equal(result.browser.kbOriginalPreserved,true);assert.equal(cold.kbOriginalPreserved,true)
 const output={scenario,source:fixture.source,manifestSha256:fixture.manifestSha256,catalogSha256:fixture.catalogSha256,seedJournalSha256:seedSha,
  releaseIdentity:fixture.releaseIdentity,baselineMeeting:fixture.prior.version,targetMeeting:fixture.target.version,selectedMeeting:result.selectedVersion,selectedVersions:result.selectedVersions,
  ...result.browser.observed,kbOriginalPreserved:true,automaticReload:true,sameOriginDraft:true,realProfileOwners:6,ordinaryStopAndColdStart:true,
  terminalIntentSha256:result.terminalIntentSha256,selectedCatalogSha256:result.selectedCatalogSha256,unchangedHostPointer:true,
  dirtyMeetingMetadataAndPcm:true,actualBrowserNoSend:true,cold,releaseQualified:false,productionActivation:false,installAuthorized:false}
 return output
}
async function withOrdinaryBaseline(slot,p){
 // The same installed original Carrier, absent candidate overlay and
 // ordinary child env. It must prove real standard profile before publication.
 const node=join(slot.base,'node.exe'),entry=join(slot.base,'pair-carrier.mjs')
 const child=fork(entry,['start','--base',slot.base,'--no-open','--diagnostics'],{execPath:node,stdio:['ignore','pipe','pipe','ipc'],windowsHide:true})
 const observer=createStartupObserver(marker=>console.log('PAIR native rollback baseline '+JSON.stringify(marker)))
 child.stdout.on('data',b=>observer.push('stdout',b));child.stderr.on('data',b=>observer.push('stderr',b))
 const ended=new Promise(ok=>{child.once('exit',(code,signal)=>ok({code,signal}));child.once('error',()=>ok({code:null,processError:true}))})
 let ready=false
 try{
  await deadline(Promise.race([new Promise(ok=>child.on('message',m=>{if(m?.type==='pair-carrier-ready')ok()})),ended.then(()=>{throw Error('Rollback baseline exited')})]),23*60_000,'Rollback baseline readiness')
  const status=json(p.status),owner=json(p.owner);assert.equal(status.pid,child.pid);assert.equal(status.state,'ready');assert.equal(owner.pid,status.hostPid);assert.equal(owner.packages.length,6);assert.equal(owner.catalogSha256,manifest.profileStandardBundles.catalogSha256)
  assert.equal(json(p.seed).state,'done');ready=true
 }finally{
  if(child.exitCode===null&&child.signalCode===null&&existsSync(p.status)){
   const status=json(p.status);assert.equal(status.pid,child.pid);assert.equal(status.pair,manifest.pair)
   run(node,[entry,'stop','--base',slot.base],45000)
   const stopped=await deadline(ended,45000,'Rollback baseline ordinary stop')
   if(ready){assert.deepEqual(stopped,{code:0,signal:null});const exit=json(p.exit);assert.equal(exit.requested,true);assert.equal(exit.normal,true);assert.equal(exit.nonce,status.nonce);assert(!existsSync(p.status))}
  }
 }
}
const success=await qualify('success'),rollback=await qualify('rollback')
assert.equal(success.baselineMeeting,rollback.baselineMeeting);assert.equal(success.targetMeeting,rollback.targetMeeting)
assert.notEqual(success.releaseIdentity,rollback.releaseIdentity)
const result={scope:'native-disposable-canonical-windows-update',source:manifest.pair,ordinaryExistingBaseline:true,sameJobArchive:true,
 update:success,rollback,releaseQualified:false,productionActivation:false,installAuthorized:false}
writeFileSync(join(work,'canonical-windows-update-result.json'),JSON.stringify(result,null,2)+'\n',{flag:'wx'})
console.log('PAIR native canonical Windows update result '+JSON.stringify(result))
