/** The actual installed Windows Carrier/child qualification boundary.
 * No independent daemon, lock, user profile or distribution authority. */
import assert from 'node:assert/strict'
import {createHash} from 'node:crypto'
import {createRequire} from 'node:module'
import {lstatSync,realpathSync,readFileSync,writeFileSync,readdirSync} from 'node:fs'
import {join,dirname,sep} from 'node:path'
import {pathToFileURL} from 'node:url'
import {isDeepStrictEqual as equal} from 'node:util'
import {isCanonicalWindowsQualification} from './release-contract.mjs'
import {readUpdatePhysical,readQualificationKbSnapshotPhysical,updatePhysicalDirectory,verifyCanonicalWindowsBaseline,canonicalWindowsQualificationRows} from './local-source.mjs'
import {createWindowsUpdateRevisionPublication,inspectWindowsUpdateRevisionSnapshot,windowsUpdateRevisionDirectory,windowsUpdateAdmissionLeaf} from './windows-update-publication.mjs'
import {inspectCanonicalWindowsLiveStage,inspectCanonicalWindowsColdCandidate,readCanonicalWindowsTargetPackages} from './startup-update.mjs'
import {bindWindowsNativeUpdateRoot,resolveNativeProfileUpdateParticipant,windowsNativeUpdateRootMatches} from './native-admission.mjs'
export {qualificationNativeDrainDiagnostic,createQualificationNativeDrainTrace} from './native-admission.mjs'
import {ownedUpdateProfileHook} from './owned-profile-hook.mjs'
import {createUpdatePanelController} from './update-panel-controller.mjs'
import {assertCanonicalFreshSeedCompatibility,modelsSeedOrder} from '../../apps/pair-web/standard-profile-seeds.mjs'
import {createStandardNativeResolver,qualifyStandardNativeOwner,standardSeedManagerEnvironment} from '../../apps/pair-web/standard-profile-boot.mjs'
import {createWindowsStandardObserver,verifyInstalledStandardPackage,witnessInstalledStandardPackageManifest} from '../../apps/pair-web/standard-archive-roster.mjs'
const root='C:\\PAIR-QA'
const sha=b=>createHash('sha256').update(b).digest('hex'),hex=x=>typeof x==='string'&&/^[a-f0-9]{64}$/.test(x)
const uuid=x=>typeof x==='string'&&/^[a-f0-9]{8}-[a-f0-9]{4}-4[a-f0-9]{3}-[89ab][a-f0-9]{3}-[a-f0-9]{12}$/.test(x)
const exact=(v,keys)=>v&&typeof v==='object'&&!Array.isArray(v)&&Object.keys(v).sort().join('|')===[...keys].sort().join('|')
const absent=p=>{try{lstatSync(p);return false}catch(e){if(e?.code==='ENOENT')return true;throw e}}
const orig=x=>x?.[Symbol.for('cordis.original')]??x
const phases=['PAIR_M15_QUALIFICATION','PAIR_M19_QUALIFICATION','PAIR_M19_JOINT_QUALIFICATION','PAIR_M20_FINAL_QUALIFICATION','PAIR_M21_TRANSPORT_QUALIFICATION','PAIR_M23_FINAL_AUTH_QUALIFICATION','PAIR_M24_AUTONOMOUS_QUALIFICATION','PAIR_M25_NATIVE_ROOT_QUALIFICATION','PAIR_M26_FINAL_BUSINESS_QUALIFICATION','PAIR_M27_CARRIER_FIRST_QUALIFICATION','PAIR_M29_LIVE_BROWSER_QUALIFICATION']
function fixtureSlot(base){
 const local=realpathSync(process.env.LOCALAPPDATA),scenario=base===join(local,'PAIR-C')?'success':base===join(local,'PAIR-C-R')?'rollback':null
 assert(scenario)
 const suffix=scenario==='rollback'?'-rollback':''
 return {scenario,configFile:'canonical-update-owner'+suffix+'.json',overlayFile:'canonical-update-native'+suffix+'.patch.yml',sourceRoot:join(root,'update-source'+suffix)}
}
function fixturePlatform(base,runtime,manifestSha256){
 fixtureSlot(base)
 assert(process.platform==='win32'&&process.arch==='x64'&&process.connected&&process.env.PAIR_CANONICAL_WINDOWS_UPDATE_FIXTURE==='1'&&
  process.env.GITHUB_ACTIONS==='true'&&process.env.RUNNER_ENVIRONMENT==='github-hosted'&&process.env.GITHUB_REPOSITORY==='LiuChang0225/PAIR-Community'&&
  (process.env.GITHUB_EVENT_NAME==='pull_request'||process.env.GITHUB_EVENT_NAME==='workflow_dispatch')&&realpathSync(base)===base)
 updatePhysicalDirectory(root);updatePhysicalDirectory(runtime)
 const manifestBytes=readUpdatePhysical(runtime,'pair-runtime-prototype.json',64*1024*1024)
 assert.equal(sha(manifestBytes),manifestSha256)
 const manifest=JSON.parse(manifestBytes)
 assert(manifest.platformScope==='win32-x64-canonical-standard-profile-candidate'&&manifest.releaseQualified===false)
 // PR checkout may be the exact PR head rather than GitHub's merge SHA.
 assert(/^[a-f0-9]{40}$/.test(manifest.pair)&&process.env.PAIR_SOURCE_SHA===manifest.pair)
 return manifest
}
function readConfig(base,runtime,manifestSha256){
 const manifest=fixturePlatform(base,runtime,manifestSha256),slot=fixtureSlot(base)
 const raw=readUpdatePhysical(root,slot.configFile,1024*1024),v=JSON.parse(raw)
 assert(exact(v,['schema','kind','sourceRoot','trust','installed','highWater','scenario'])&&v.schema===1&&v.kind==='pair-canonical-windows-update-fixture'&&
  v.sourceRoot===slot.sourceRoot&&v.scenario===slot.scenario&&isCanonicalWindowsQualification(v.trust)&&isCanonicalWindowsQualification(v.installed)&&
  isCanonicalWindowsQualification(v.highWater)&&v.installed.host.manifestSha256===manifestSha256&&v.installed.host.sourceRevision===manifest.pair&&
  v.highWater.sequence===v.installed.sequence&&v.highWater.releaseSha256===v.installed.releaseSha256&&hex(v.highWater.channelSha256))
 updatePhysicalDirectory(v.sourceRoot)
 const baseline=verifyCanonicalWindowsBaseline({catalogRoot:runtime,catalogManifestSha256:manifestSha256,installed:v.installed})
 const pointer=JSON.parse(readUpdatePhysical(base,'current.json',1024*1024))
 assert(pointer.kind==='PAIR-selected-runtime'&&pointer.runtime===runtime&&pointer.manifestSha256===manifestSha256&&pointer.archiveSha256===v.installed.host.artifact.sha256)
 return {manifest,config:v,pin:sha(raw),baseline,slot}
}
const profileNames=['package.json','pnpm-lock.yaml','pnpm-workspace.yaml','cordis.patch.yml','pair-standard-seeds-v2.json']
function fileWitness(root,name,optional=false){
 const p=join(root,name);if(optional&&absent(p))return null
 const before=lstatSync(p,{bigint:true}),b=readUpdatePhysical(root,name,64*1024*1024),after=lstatSync(p,{bigint:true})
 assert(before.nlink===1n&&['dev','ino','birthtimeNs','size','mtimeNs'].every(k=>before[k]===after[k]))
 return {sha256:sha(b),dev:String(before.dev),ino:String(before.ino),birth:String(before.birthtimeNs),size:String(before.size),mtime:String(before.mtimeNs)}
}
const directoryWitness=p=>{updatePhysicalDirectory(p);const s=lstatSync(p,{bigint:true});assert(s.ino>0n);return [String(s.dev),String(s.ino),String(s.birthtimeNs)]}
export function canonicalWindowsProfileStamp(profileRoot){
 const profileDir=join(profileRoot,'profiles','web')
 const rows=profileNames.map(n=>[n,fileWitness(profileDir,n,['cordis.patch.yml','pnpm-workspace.yaml'].includes(n))])
 return sha(JSON.stringify({roots:[directoryWitness(profileRoot),directoryWitness(profileDir)],rows,homePatch:fileWitness(profileRoot,'cordis.patch.yml',true)}))
}
export function canonicalWindowsMetadataStamp(profileRoot){
 const profileDir=join(profileRoot,'profiles','web')
 return sha(JSON.stringify(['package.json','pnpm-lock.yaml','pnpm-workspace.yaml'].map(n=>[n,fileWitness(profileDir,n,n==='pnpm-workspace.yaml')?.sha256??null])))
}
export function canonicalWindowsRevisionBinding({configSha256,manifestSha256,seedSha256,catalogSha256,highWater}){
 assert([configSha256,manifestSha256,seedSha256,catalogSha256].every(hex))
 return Object.freeze({originDigest:sha(Buffer.from(JSON.stringify({kind:'pair-canonical-windows-metadata-origin/v2',configSha256,manifestSha256,seedSha256,catalogSha256}))),genesisHighWaterSha256:sha(Buffer.from(JSON.stringify(highWater)))})
}
export function assertWindowsFirstRevisionAdmission({seed,baseline,manifestSha256,prior}){
 assert(seed&&equal(seed.fullOwners.map(row=>row.name),modelsSeedOrder)&&seed.fullOwners.every((row,i)=>row.version===baseline.packages[i].version&&row.archiveSha256===baseline.packages[i].sha256&&row.memberRosterSha256===baseline.packages[i].memberRosterSha256)&&
  prior.schema===2&&prior.stage==='profile-resolved-before-native-activation'&&Number.isSafeInteger(prior.pid)&&prior.pid>0&&prior.noInstallationFallback===true&&
  prior.manifestSha256===manifestSha256&&prior.catalogSha256===baseline.catalogSha256&&!prior.updateIntentDigest&&
  prior.packages.length===modelsSeedOrder.length&&prior.packages.every((row,i)=>row.name===baseline.packages[i].name&&row.version===baseline.packages[i].version&&
   row.archiveSha256===baseline.packages[i].sha256&&row.memberRosterSha256===baseline.packages[i].memberRosterSha256&&row.scope==='profile'&&row.enabled===true))
 return true
}
function makeBoundary({base,runtime,manifestSha256,assertOwnerHeld,firstAdmission=false}){
 const {manifest,config,pin,baseline,slot}=readConfig(base,runtime,manifestSha256)
 const profileRoot=join(base,'data','profile'),profileDir=join(profileRoot,'profiles','web'),stateRoot=join(profileRoot,'.enterprise-update-qualification'),highWaterPath=join(profileRoot,windowsUpdateRevisionDirectory)
 updatePhysicalDirectory(profileDir)
 const check=()=>{assertOwnerHeld();assert.equal(sha(readUpdatePhysical(root,slot.configFile,1024*1024)),pin)}
 check()
 const seedBytes=readUpdatePhysical(profileDir,'pair-standard-seeds-v2.json',1024*1024)
 const binding=canonicalWindowsRevisionBinding({configSha256:pin,manifestSha256,seedSha256:sha(seedBytes),catalogSha256:baseline.catalogSha256,highWater:config.highWater})
 const consumeFreshAdmission=firstAdmission?()=>{
  check();assert(process.env.PAIR_CANONICAL_WINDOWS_UPDATE_ADMIT_FIRST==='1'&&absent(stateRoot))
  const seed=assertCanonicalFreshSeedCompatibility({profileDir,verified:baseline})
  assert(readUpdatePhysical(profileDir,'pair-standard-seeds-v2.json',1024*1024).equals(seedBytes))
  const prior=JSON.parse(readUpdatePhysical(profileRoot,'pair-standard-profile-owner-receipt.json',128*1024))
  assertWindowsFirstRevisionAdmission({seed,baseline,manifestSha256,prior})
 }:undefined
 const writer=createWindowsUpdateRevisionPublication({runtimeRoot:runtime,base,manifestSha256,assertOwnerHeld:check},{...binding,...consumeFreshAdmission?{consumeFreshAdmission}:{}})
 const stageInput=()=>({sourceRoot:config.sourceRoot,installed:config.installed,trust:config.trust,highWater:JSON.parse(writer.inspect().highWater),windowsMetadataBinding:binding})
 const common=()=>({catalogRoot:runtime,catalogManifestSha256:manifestSha256,profileDir,stateRoot,highWaterPath,stageInput:stageInput(),windowsPublication:writer})
 const live=(generation,releaseSha256)=>{check();return inspectCanonicalWindowsLiveStage({...common(),generation,releaseSha256})}
 const cold=(expectedIntentDigest,phase)=>{check();return inspectCanonicalWindowsColdCandidate({...common(),expectedIntentDigest,phase})}
 return {base,runtime,manifestSha256,manifest,config,pin,baseline,slot,profileRoot,profileDir,stateRoot,highWaterPath,writer,binding,check,stageInput,live,cold}
}
export function overlayBytes(runtime){
 const panel=pathToFileURL(join(runtime,'distribution','enterprise-update','native-panel','index.mjs')).href
 return Buffer.from(JSON.stringify([{insert:[{id:'pair-enterprise-update-qualification',name:panel,config:{qualificationOnly:true,windowsQualification:true}}]}]))
}
export function prepareWindowsCarrierUpdate({base,runtime,manifestSha256,assertOwnerHeld}){
 const firstAdmission=process.env.PAIR_CANONICAL_WINDOWS_UPDATE_ADMIT_FIRST==='1'
 const b=makeBoundary({base,runtime,manifestSha256,assertOwnerHeld,firstAdmission})
 const seed=assertCanonicalFreshSeedCompatibility({profileDir:b.profileDir,verified:b.baseline})
 assert(seed&&equal(seed.fullOwners.map(row=>row.name),modelsSeedOrder))
 const overlay=join(root,b.slot.overlayFile),bytes=overlayBytes(runtime)
 if(absent(overlay))writeFileSync(overlay,bytes,{flag:'wx'})
 assert(readUpdatePhysical(root,b.slot.overlayFile,1024*1024).equals(bytes))
 if(firstAdmission){
  assert(absent(join(b.profileRoot,windowsUpdateAdmissionLeaf))&&absent(b.highWaterPath)&&absent(b.stateRoot))
  const initial=b.writer.admitFresh(Buffer.from(JSON.stringify(b.config.highWater)))
  assert(initial.generation===1&&initial.intent===null&&equal(JSON.parse(initial.highWater),b.config.highWater))
 }
 const current=b.writer.inspect()
 if(current.intent===null&&!absent(b.stateRoot))assert(readdirSync(b.stateRoot).length===0)
 let initialSelection
 if(current.intent!==null){
  const raw=current.intent,journal=JSON.parse(raw),phase=journal.phase
  if(phase==='ready'||phase==='rolled-back'){
   const selected=b.cold(sha(raw),phase)
   initialSelection=Object.freeze({stageInput:b.stageInput(),expectedIntentDigest:selected.intentDigest,phase:selected.phase})
  }else if(phase==='live-staged')b.live(journal.generation,journal.target.releaseSha256)
  else throw Error('PAIR_CANONICAL_WINDOWS_UPDATE_INTENT_UNCONFIRMED')
 }
 return Object.freeze({...b,overlay,initialSelection,authorization(selectedUpdate,successor){b.check();return {configSha256:b.pin,base,selectedUpdate:selectedUpdate??initialSelection??null,successor:successor??null}}})
}
// Only the disposable fixture's bounded original primary session and Meeting
// bytes, plus immutable profile configuration. Derived caches and native
// lock files are not data. No arbitrary profile traversal or user file read.
function preservedStamp(profileRoot,includeKb=false){
 const rows=[],profileDir=join(profileRoot,'profiles','web')
 let bytes=0
 const file=(directory,name)=>{
  const raw=readUpdatePhysical(directory,name,16*1024*1024)
  bytes+=raw.length;assert(bytes<=32*1024*1024&&rows.length<1024)
  rows.push([directory.slice(profileRoot.length),name,sha(raw)]);return raw
 }
 for(const n of ['cordis.patch.yml','pair-standard-seeds-v2.json'])if(!absent(join(profileDir,n)))file(profileDir,n)
 if(!absent(join(profileRoot,'cordis.patch.yml')))file(profileRoot,'cordis.patch.yml')
 const sessions=join(profileRoot,'sessions'),meetings=join(profileRoot,'pair','meetings')
 updatePhysicalDirectory(sessions);updatePhysicalDirectory(meetings)
 let sessionCount=0,meetingCount=0
 const names=p=>{updatePhysicalDirectory(p);const x=readdirSync(p).sort();assert(x.length<=128);return x}
 for(const project of names(sessions)){
  const p=join(sessions,project);const info=lstatSync(p);if(!info.isDirectory())continue
  updatePhysicalDirectory(p)
  for(const id of names(p)){
   const dir=join(p,id);if(!lstatSync(dir).isDirectory())continue
   updatePhysicalDirectory(dir)
   for(const name of names(dir))if(/^session\.v[1-9][0-9]*\.jsonl(?:\.zstd)?$/.test(name)){file(dir,name);sessionCount++}
  }
 }
 for(const name of names(meetings)){
  if(/^[a-f0-9-]{36}\.json$/.test(name)){file(meetings,name);meetingCount++;continue}
  if(/^[a-f0-9-]{36}$/.test(name)){
   const dir=join(meetings,name);updatePhysicalDirectory(dir)
   for(const child of names(dir))if(/^\d+\.pcm$/.test(child))file(dir,child)
  }
 }
 assert(sessionCount>0&&meetingCount>0,'Actual fixture primary data required before update')
 if(includeKb)rows.push(['qualification-kb','committed-fixture',inspectQualificationKbRetainedBytes(profileRoot)])
 return sha(JSON.stringify(rows))
}
/** Bounded exact evidence for the one browser-created KB fixture, not a
 * general user-data scanner. Only the admitted disposable owner calls this
 * when the exact version-only two-component qualification is selected. */
export function inspectQualificationKbRetainedBytes(profileRoot){
 const vaults=join(profileRoot,'pair-kb-lite','vaults')
 const names=p=>{updatePhysicalDirectory(p);const x=readdirSync(p).sort();assert(x.length<=128);return x}
 const ids=names(vaults);assert.equal(ids.length,1);assert(/^[a-zA-Z0-9][a-zA-Z0-9_-]{0,127}$/.test(ids[0]))
 const vault=join(vaults,ids[0])
 assert.deepEqual(names(vault),['CURRENT','drafts','manifests','scratch','snapshots','sources'].sort())
 for(const transient of ['drafts','scratch'])assert.equal(names(join(vault,transient)).length,0)
 const rows=[];let bytes=0
 const file=(dir,name)=>{
   const read=dir.startsWith(join(vault,'snapshots')+sep)?readQualificationKbSnapshotPhysical:readUpdatePhysical
   const raw=read(dir,name,16*1024*1024);bytes+=raw.length
   assert(bytes<=32*1024*1024&&rows.length<1024);rows.push([dir.slice(vault.length),name,sha(raw)]);return raw
 }
 const pointer=JSON.parse(file(vault,'CURRENT'))
 assert(/^[a-zA-Z0-9][a-zA-Z0-9_-]{0,127}$/.test(pointer.manifestId)&&hex(pointer.sha256))
 const manifest=readUpdatePhysical(join(vault,'manifests'),pointer.manifestId+'.json',16*1024*1024)
 assert.equal(sha(manifest),pointer.sha256)
 const current=JSON.parse(manifest)
 assert.equal(current.vaultId,ids[0]);assert(Array.isArray(current.documents)&&current.documents.length===1,'Actual fixture original required')
 const doc=current.documents[0],version=doc.versions?.find(row=>row.versionId===doc.activeVersionId)
 assert(version&&hex(version.sha256))
 let originals=0
 const walk=(dir,depth=0)=>{
  assert(depth<8&&rows.length<1024);rows.push([dir.slice(vault.length),'directory'])
  for(const n of names(dir)){
   const p=join(dir,n),stat=lstatSync(p);assert(!stat.isSymbolicLink())
   if(stat.isDirectory())walk(p,depth+1)
   else {assert(stat.isFile());const raw=file(dir,n);if((dir.startsWith(join(vault,'sources'))||dir.startsWith(join(vault,'snapshots')))&&sha(raw)===version.sha256)originals++}
  }
 }
 for(const name of ['manifests','sources','snapshots'])walk(join(vault,name))
 assert(originals>0,'Actual fixture original bytes required')
 return sha(JSON.stringify(rows))
}
export async function createWindowsStoppedAdapters(b,live){
 b.check()
 const installAnchor=join(b.runtime,'upstream','apps','cli','package.json'),req=createRequire(installAnchor),load=n=>import(pathToFileURL(req.resolve(n)).href)
 const native=await load('@deepseek-ai/dsh-app-boot'),{Context}=await load('@deepseek-ai/cordis')
 const managerPath=req.resolve('@deepseek-ai/dsh-plugin-manager/operations'),manager=await import(pathToFileURL(managerPath).href)
 const managerRequire=createRequire(managerPath),{withFileLock}=await import(pathToFileURL(managerRequire.resolve('@deepseek-ai/dsh-atomic-write')).href)
 const pythonPath=join(b.runtime,'native','document-processing','dependencies','python','python.exe')
 const observer=await createWindowsStandardObserver({runtimeRoot:b.runtime,profileRoot:b.profileRoot,pythonPath,outerManifest:b.manifest})
 const stage=join(b.stateRoot,live.generation),selected=canonicalWindowsQualificationRows(b.config.installed,live.verified)
 assert(equal(selected.prior,live.priorRows)&&equal(selected.target,live.targetRows))
 const targets=readCanonicalWindowsTargetPackages({catalogRoot:b.runtime,baseline:b.baseline,stage,changed:selected.changed})
 const targetPaths=targets.map(row=>row.path)
 const context={profile:'web',dir:b.profileDir,home:b.profileRoot,cwd:join(b.base,'data','workspace'),installAnchor}
 let running=false
 const locked=()=>{b.check();assert.equal(readUpdatePhysical(b.profileDir,'package.json.lock',1024).toString('utf8'),process.pid+'\n')}
 const inspectInstalled=async rows=>{
  locked();assert(!running)
  const isPrior=equal(rows,live.priorRows);assert(isPrior||equal(rows,live.targetRows))
  const signal=AbortSignal.timeout(120000)
  for(const name of profileNames)if(!absent(join(b.profileDir,name)))await observer.observeWindowsPath({profileRoot:b.profileRoot,path:join(b.profileDir,name),kind:'file',mode:'profile-meta'})
  const resolver=createStandardNativeResolver({profileDir:b.profileDir,profileRoot:b.profileRoot,installAnchor,...native,Context,signal})
  try{
   await resolver.refresh()
   for(const row of b.baseline.packages){
    await resolver.assertNoFallback(row.name)
    const expected=(!isPrior?targets.find(candidate=>candidate.name===row.name):null)??row,selected=await resolver.findSelected(row.name)
    assert(selected?.enabled===true&&selected.scope==='profile'&&selected.bundle===true)
    const full=['@pair/document-processing','@pair/kb-lite','@pair/meeting-notes','@pair/llm-provider-models-ui'].includes(row.name)
    await qualifyStandardNativeOwner({row:expected,selected,profileDir:b.profileDir,full,signal,verifyInstalledStandardPackage,observeWindowsTree:observer.observeWindowsTree})
   }
   await resolver.assertNoFallback('@deepseek-ai/dsh-client-ui-settings-models',true)
  }finally{await resolver.dispose()}
  locked();assert(!running)
  return {rows,catalogManifestSha256:isPrior?live.priorCatalogManifestSha256:live.targetCatalogManifestSha256,
   profileStamp:canonicalWindowsProfileStamp(b.profileRoot),metadataStamp:canonicalWindowsMetadataStamp(b.profileRoot),preservedStamp:preservedStamp(b.profileRoot,targets.length===2),noNativeRun:true}
 }
 return Object.freeze({withNativeProfileLock:withFileLock,inspectInstalled,async mutateNative({stagePath,verified,prior,target:targetRows}){
  locked();assert(!running&&stagePath===stage&&equal(verified,live.verified)&&equal(prior,live.priorRows)&&equal(targetRows,live.targetRows))
  for(const [p,kind] of [[b.stateRoot,'directory'],[stage,'directory'],...targetPaths.map(path=>[path,'file'])])await observer.observeWindowsPath({profileRoot:b.profileRoot,path:p,kind,mode:'update-private'})
  assert.deepEqual(readCanonicalWindowsTargetPackages({catalogRoot:b.runtime,baseline:b.baseline,stage,changed:selected.changed}),targets)
  // Exactly one native transaction for the signed group. The rollback
  // scenario deliberately mismatches only its final (Meeting) expectation.
  const expected=targets.map((row,i)=>({name:row.name,version:b.config.scenario==='rollback'&&i===targets.length-1?prior.find(p=>p.id===row.name).version:row.version}))
  running=true
  try{return await manager.runProfilePnpm(context,['add',...targetPaths,'--offline','--ignore-scripts'],{command:process.execPath,args:[join(b.runtime,'upstream','node_modules','pnpm','bin','pnpm.cjs')],
    env:{...standardSeedManagerEnvironment(),DSH_HOME:b.profileRoot},execution:'service',outputBytes:4096,idleTimeoutMs:120000,lookupTimeoutMs:20000,lockWaitMs:30000,
    signal:AbortSignal.timeout(300000),expected:expected.length===1?expected[0]:expected})}
  finally{running=false}
 }})
}
/** Admission of the private authorization precedes even the native selected
 * seed/owner resolver. A syntactically valid signed stage alone is not boot
 * permission for a caller-supplied selection. */
export function admitWindowsChildAuthorization({runtime,work,manifestSha256,authorization}){
 assert(exact(authorization,['configSha256','base','selectedUpdate','successor'])&&hex(authorization.configSha256)&&work===join(authorization.base,'data'))
 const {config,pin,baseline}=readConfig(authorization.base,runtime,manifestSha256)
 assert.equal(pin,authorization.configSha256)
 const profileRoot=join(work,'profile'),profileDir=join(profileRoot,'profiles','web')
 const binding=canonicalWindowsRevisionBinding({configSha256:pin,manifestSha256,seedSha256:sha(readUpdatePhysical(profileDir,'pair-standard-seeds-v2.json',1024*1024)),catalogSha256:baseline.catalogSha256,highWater:config.highWater})
 const snapshot=inspectWindowsUpdateRevisionSnapshot({catalogRoot:runtime,catalogManifestSha256:manifestSha256,profileRoot,binding})
 const actualInput={sourceRoot:config.sourceRoot,installed:config.installed,trust:config.trust,highWater:JSON.parse(snapshot.highWater),windowsMetadataBinding:binding}
 if(authorization.selectedUpdate===null){
  assert.equal(authorization.successor,null)
  if(snapshot.intent!==null){const journal=JSON.parse(snapshot.intent)
   assert(journal.phase==='live-staged')
   inspectCanonicalWindowsLiveStage({catalogRoot:runtime,catalogManifestSha256:manifestSha256,profileDir,stateRoot:join(profileRoot,'.enterprise-update-qualification'),highWaterPath:join(profileRoot,windowsUpdateRevisionDirectory),stageInput:actualInput,generation:journal.generation,releaseSha256:journal.target.releaseSha256})
  }
  return undefined
 }
 const selected=authorization.selectedUpdate
 assert(exact(selected,['stageInput','expectedIntentDigest','phase'])&&hex(selected.expectedIntentDigest))
 assert(equal(selected.stageInput,actualInput))
 const historical=['ready','rolled-back'].includes(selected.phase)
 if(historical)assert.equal(authorization.successor,null)
 else{
  const successor=authorization.successor
  assert(['native-verified','rollback-verified'].includes(selected.phase)&&exact(successor,['attemptId','generation','releaseSha256','carrierGeneration','origin'])&&
    uuid(successor.attemptId)&&uuid(successor.generation)&&hex(successor.releaseSha256)&&uuid(successor.carrierGeneration)&&/^http:\/\/127\.0\.0\.1:[1-9][0-9]{0,4}$/.test(successor.origin))
 }
 const verified=inspectCanonicalWindowsColdCandidate({catalogRoot:runtime,catalogManifestSha256:manifestSha256,profileDir:join(profileRoot,'profiles','web'),
  highWaterPath:join(profileRoot,windowsUpdateRevisionDirectory),stateRoot:join(profileRoot,'.enterprise-update-qualification'),stageInput:actualInput,expectedIntentDigest:selected.expectedIntentDigest,phase:selected.phase})
 if(!historical)assert(verified.generation===authorization.successor.generation&&verified.releaseSha256===authorization.successor.releaseSha256)
 return selected
}
let activeChild
export function assertWindowsUpdatePanelRoster(rows,runtime){
 const rowsById=rows.filter(r=>r.id==='pair-enterprise-update-qualification')
 assert.equal(rowsById.length,1)
 assert(!rowsById[0].disabled&&rowsById[0].name===pathToFileURL(join(runtime,'distribution','enterprise-update','native-panel','index.mjs')).href)
}
export async function prepareWindowsChildUpdate({runtime,work,manifestSha256,authorization,ownerReceipt,packageManager,overlayPaths,cwd,releaseInheritedSupervisor}){
 let phase='AUTHORIZATION'
 try{
 assert(!activeChild&&exact(authorization,['configSha256','base','selectedUpdate','successor'])&&hex(authorization.configSha256)&&work===join(authorization.base,'data'))
 phase='BOUNDARY'
 const b=makeBoundary({base:authorization.base,runtime,manifestSha256,assertOwnerHeld:()=>assert(process.connected)})
 assert.equal(b.pin,authorization.configSha256)
 const overlay=join(root,b.slot.overlayFile)
 assert(readUpdatePhysical(root,b.slot.overlayFile,1024*1024).equals(overlayBytes(runtime)))
 phase='OWNER_RECEIPT'
 const expectedReceipt=ownerReceipt,installAnchor=join(runtime,'upstream','apps','cli','package.json')
 assert(expectedReceipt?.manifestSha256===manifestSha256&&expectedReceipt.pid===process.pid&&expectedReceipt.packages.length===6&&expectedReceipt.packages.every(x=>x.scope==='profile'&&x.enabled))
 const installedSelection=authorization.selectedUpdate?b.cold(authorization.selectedUpdate.expectedIntentDigest,authorization.selectedUpdate.phase):null
 const installedRows=installedSelection?installedSelection.rows:b.config.installed.components.map(x=>({id:x.id,version:x.version,archiveSha256:x.artifact.sha256,memberRosterSha256:x.manifestSha256}))
 assert(expectedReceipt.packages.every((row,i)=>row.name===installedRows[i].id&&row.version===installedRows[i].version&&row.archiveSha256===installedRows[i].archiveSha256&&row.memberRosterSha256===installedRows[i].memberRosterSha256))
 phase='ROSTER'
 const req=createRequire(installAnchor),native=await import(pathToFileURL(req.resolve('@deepseek-ai/dsh-app-boot')).href)
 const profile=native.loadProfileDirectory('dsh',b.profileDir,installAnchor),manifest=JSON.parse(readUpdatePhysical(b.profileDir,'package.json',1024*1024))
 const startedBundles=manifest.dsh.profile.bundles,allOverlays=[...overlayPaths,overlay]
 const expectedContext={name:'web',dir:b.profileDir,patchPath:profile.patchPath,installAnchor,cwd,home:b.profileRoot,startedBundles,overlayPaths:allOverlays,telemetryDisabledEnv:'1',telemetryModeEnv:'DISABLED'}
 const configuredEntryRoster=Object.freeze(native.composeEntries([native.readProfilePatches('dsh',expectedContext,profile)]).map(row=>Object.freeze({id:row.id??null,name:row.name??null,disabled:row.disabled===true})))
 assertWindowsUpdatePanelRoster(configuredEntryRoster,runtime)
 for(const name of phases)process.env[name]='1' // exact compatibility mode only inside actual admitted child; not the stop authority.
 // Existing native selected package roots/metadata stay exact during live
 // feed observation; ordinary welcome preference does not alter installation.
 phase='WITNESS_METADATA'
 const installedMetadata=canonicalWindowsMetadataStamp(b.profileRoot)
 phase='WITNESS_SEED'
 const seedPin=sha(readUpdatePhysical(b.profileDir,'pair-standard-seeds-v2.json',1024*1024))
 const selectedPackages=installedSelection?installedSelection.packages:b.baseline.packages
 const roles=['PROVIDER','DOCUMENT','KB','MEETING','SKILL','MODELS']
 const packageWitness=(mark=()=>{})=>{
  assert(selectedPackages.length===modelsSeedOrder.length)
  return expectedReceipt.packages.map((row,i)=>{
   mark('WITNESS_PROGRAM_'+roles[i])
   const selected=selectedPackages[i]
   assert(selected.name===modelsSeedOrder[i]&&selected.name===row.name&&selected.version===row.version&&selected.sha256===row.archiveSha256&&selected.memberRosterSha256===row.memberRosterSha256)
   return [row.name,witnessInstalledStandardPackageManifest({profileDir:b.profileDir,name:selected.name,version:selected.version,archiveSha256:selected.sha256,roster:selected.roster})]
  })
 }
 const installedPackages=packageWitness(next=>{phase=next})
 let adopted,stopBinding,controller
 const contextMatches=ctx=>{const actual=orig(ctx.get('profileContext'));return actual&&['name','dir','patchPath','installAnchor','home','telemetryDisabledEnv','telemetryModeEnv'].every(k=>actual[k]===expectedContext[k])&&equal(actual.startedBundles,startedBundles)&&equal(actual.overlayPaths,allOverlays)}
 const active=ctx=>{try{b.check();return adopted&&orig(ctx)===adopted.ctx&&orig(ctx.fiber)===adopted.root&&adopted.root.uid===0&&orig(ctx.get('loader'))===adopted.loader&&orig(ctx.get('profileContext'))===adopted.profile&&contextMatches(ctx)&&
   readUpdatePhysical(root,b.slot.overlayFile,1024*1024).equals(overlayBytes(runtime))&&canonicalWindowsMetadataStamp(b.profileRoot)===installedMetadata&&
   sha(readUpdatePhysical(b.profileDir,'pair-standard-seeds-v2.json',1024*1024))===seedPin&&equal(packageWitness(),installedPackages)&&equal(JSON.parse(readUpdatePhysical(b.profileRoot,'pair-standard-profile-owner-receipt.json',128*1024)),expectedReceipt)}catch{return false}}
 const scope=Object.freeze({kind:'pair-canonical-windows-root-qualification',profileDir:b.profileDir,configuredEntryRoster,
  active,verify(ctx,binding){try{return active(ctx)&&stopBinding&&equal(binding,stopBinding)&&binding.manifestSha256===manifestSha256&&binding.priorProfileStamp===canonicalWindowsProfileStamp(b.profileRoot)&&b.live(binding.generation,binding.releaseSha256).generation===binding.generation}catch{return false}}})
 const panelController=()=>{assert(adopted&&active(adopted.ctx))
  if(authorization.selectedUpdate){
   const selected=installedSelection
   return Object.freeze({status(){return {phase:'current',qualificationOnly:true,installAuthorized:false,restartEligible:false,installedComponents:selected.rows.map(({id,version})=>({id,version}))}},notice(){return this.status()},check(){return this.status()},prepare(){return this.status()},prepareDetected(){return this.status()}})
  }
  return controller??=createUpdatePanelController({sourceRoot:b.config.sourceRoot,stateRoot:b.stateRoot,highWaterPath:b.highWaterPath,trust:b.config.trust,installed:b.config.installed,
   windowsPublication:b.writer,windowsMetadataBinding:b.binding,assertInstalledCurrent:()=>active(adopted.ctx)})
 }
 const selection=()=>authorization.selectedUpdate?b.cold(authorization.selectedUpdate.expectedIntentDigest,authorization.selectedUpdate.phase):null
 activeChild=Object.freeze({b,scope,panelController,selection,selected:!!authorization.selectedUpdate,
  onOwnedProfile(ctx,shutdown){
   assert(!adopted&&contextMatches(ctx)&&orig(ctx.fiber).uid===0)
   adopted={ctx:orig(ctx),root:orig(ctx.fiber),loader:orig(ctx.get('loader')),profile:orig(ctx.get('profileContext'))}
   bindWindowsNativeUpdateRoot(ctx,scope,b.writer)
   if(authorization.selectedUpdate)return
   const receiveLiveRefusal=m=>{
    if(m?.type!=='pair-runtime-update-carrier-refused')return
    try{
     if(!stopBinding||!exact(m,['type','binding','attemptId','reason'])||!equal(m.binding,stopBinding)||!uuid(m.attemptId)||!['unsupported-participant','admission-drain-failed'].includes(m.reason)||!windowsNativeUpdateRootMatches(ctx,scope))return
     const handoff=orig(ctx.get('pairPlannedUpdateQualification'))
     if(handoff?.confirmCarrierLiveRefusal(ctx,stopBinding,m.attemptId,m.reason,scope)===true)process.removeListener('message',receiveLiveRefusal)
    }catch{/* no positive result from unknown or replaced owner */}
   }
   process.on('message',receiveLiveRefusal)
   const receive=m=>{
    if(m?.type!=='pair-runtime-update-prepare-binding')return
    try{
     assert(!stopBinding&&exact(m,['type','binding','deadlineMs'])&&Number.isSafeInteger(m.deadlineMs)&&m.deadlineMs>0&&m.deadlineMs<=120000&&
      exact(m.binding,['runNonce','manifestSha256','generation','releaseSha256','priorProfileStamp'])&&uuid(m.binding.runNonce)&&m.binding.manifestSha256===manifestSha256&&
      uuid(m.binding.generation)&&hex(m.binding.releaseSha256)&&m.binding.priorProfileStamp===canonicalWindowsProfileStamp(b.profileRoot))
     b.live(m.binding.generation,m.binding.releaseSha256);stopBinding=Object.freeze({...m.binding})
     const hook=ownedUpdateProfileHook(process,{binding:stopBinding,deadlineMs:m.deadlineMs,qualificationOnly:true,windowsScope:scope,releaseInheritedSupervisor,
      resolveParticipant:(ctx,binding)=>resolveNativeProfileUpdateParticipant(ctx,binding,scope)})
     hook(ctx,shutdown);process.removeListener('message',receive)
     process.send({type:'pair-runtime-update-binding-ready',binding:stopBinding})
    }catch{}
   }
   process.on('message',receive)
  }})
 return Object.freeze({overlay,onOwnedProfile:activeChild.onOwnedProfile,selected:activeChild.selected,signalNativeReady(port){
  if(!authorization.selectedUpdate||authorization.successor===null)return
  const selected=selection(),successor=authorization.successor
  assert(exact(successor,['attemptId','generation','releaseSha256','carrierGeneration','origin'])&&uuid(successor.attemptId)&&uuid(successor.carrierGeneration)&&
   selected.generation===successor.generation&&selected.releaseSha256===successor.releaseSha256&&successor.origin==='http://127.0.0.1:'+port&&active(adopted.ctx)&&
   selected.selectedProfileStamp===canonicalWindowsProfileStamp(b.profileRoot))
  process.send({type:'pair-runtime-update-native-ready',carrierGeneration:successor.carrierGeneration,generation:successor.generation,
   releaseSha256:successor.releaseSha256,intentDigest:selected.intentDigest,profileStamp:selected.selectedProfileStamp,origin:successor.origin})
 }})
 }catch(error){
  // Same inherited pre-host failure frame. The fixed phase contains no input,
  // path, credential or original exception text. Preserve the actual failure.
  if(process.connected&&hex(manifestSha256)){
   try{await new Promise(resolve=>process.send({type:'pair-runtime-standard-profile-failed',manifestSha256,code:'PAIR_RC3_UPDATE_CHILD_'+phase},()=>resolve()))}catch{}
  }
  throw error
 }
}
export function windowsChildUpdatePanel(){
 assert(activeChild&&process.platform==='win32'&&process.connected)
 return activeChild
}
