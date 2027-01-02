/** Stopped native package transaction. Qualification source scope only; not
 * wired to Carrier. The adapter must hold its exclusive owner lifetime lease.
 * One intent path; schema 1 inert candidate is deliberately NOT convertible. */
import {mkdirSync,readdirSync,openSync,writeFileSync,closeSync,fsyncSync} from 'node:fs'
import {join,dirname} from 'node:path'
import {pathToFileURL} from 'node:url'
import {isDeepStrictEqual as equal} from 'node:util'
import {authenticatePublisherPredecessor,planReleaseUpdate,isMacSourceQualification,isAnyMacSourceQualification,isCanonicalMacSourceQualification,isCanonicalWindowsQualification,isCanonicalWindowsQualificationChangeSet} from './release-contract.mjs'
import {stageLocalPluginObjects,verifyLocalPluginObjects,readUpdatePhysical,updatePhysicalDirectory,verifyCanonicalWindowsBaseline,canonicalWindowsQualificationRows} from './local-source.mjs'
import {readIntent,parseIntentRaw,replaceIntent,syncIntentDirectory,intentAbsent,digestIntent} from './intent-journal.mjs'
import {requireWindowsUpdateRevisionPublication,inspectWindowsUpdateRevisionSnapshot,windowsUpdateRevisionDirectory,windowsUpdateAdmissionLeaf,inspectWindowsUpdateStagePaths} from './windows-update-publication.mjs'
import {readStandardArchiveMemberRoster,inspectStandardArchiveMembers} from '../../apps/pair-web/standard-archive-roster.mjs'
import {modelsSeedOrder,modelsSeedJournal,assertCanonicalFreshSeedCompatibility} from '../../apps/pair-web/standard-profile-seeds.mjs'
const check=(v,code)=>{if(!v)throw Object.assign(Error(code),{code})}
const hex=x=>typeof x==='string'&&/^[a-f0-9]{64}$/.test(x)
const exact=(v,keys)=>v&&typeof v==='object'&&!Array.isArray(v)&&Object.keys(v).sort().join('|')===keys.sort().join('|')
const phases=['preparing','prepared','applying','native-verified','rollback-verified','rolled-back','ready','blocked','live-staged']
const valid=v=>exact(v,['schema','kind','phase','generation','attempt','source','target','verified','reason'])&&v.schema===2&&v.kind==='PAIR-startup-candidate-qualification'&&phases.includes(v.phase)&&/^[a-f0-9-]{36}$/.test(v.generation)&&v.generation===v.attempt?.generation
const read=(r,meter,windowsPublication)=>readIntent(r,valid,meter,windowsPublication),replace=(root,r,phase,fields={},meter,windowsPublication)=>replaceIntent(root,{...r.v,phase,...fields},r.digest,valid,meter,windowsPublication)
const projection=x=>({sequence:x.sequence,releaseSha256:x.releaseSha256})
function windowsSnapshot(input){
 const {profileRoot,catalogRoot,catalogManifestSha256,stageInput,windowsPublication}=input
 check(isCanonicalWindowsQualification(stageInput.installed)&&isCanonicalWindowsQualification(stageInput.trust)&&stageInput.windowsMetadataBinding,'PAIR_UPDATE_WIN_REVISION_ORIGIN')
 const snapshot=windowsPublication!==undefined?requireWindowsUpdateRevisionPublication(windowsPublication,profileRoot,stageInput.windowsMetadataBinding).inspect(stageInput.readMeter):
   inspectWindowsUpdateRevisionSnapshot({catalogRoot,catalogManifestSha256,profileRoot,binding:stageInput.windowsMetadataBinding,meter:stageInput.readMeter})
 return {snapshot,journal:parseIntentRaw(snapshot.intent,valid),high:JSON.parse(snapshot.highWater)}
}
export async function runStoppedPluginUpdate(input,{assertOwnerHeld,withNativeProfileLock,inspectExact,mutateNative,probeCold,checkpoint=()=>{}}){
 const {stateRoot,profile,stageInput,highWaterPath,attempt}=input
 check(isMacSourceQualification(stageInput.installed)&&hex(attempt?.priorStamp)&&hex(attempt?.targetStamp)&&hex(attempt?.preservedStamp)&&attempt?.priorStamp!==attempt?.targetStamp,'PAIR_UPDATE_ORCHESTRATOR_QUALIFICATION_ONLY')
 check(attempt?.dataCompatibility==='exact-reviewed-meeting-successor-fixture','PAIR_UPDATE_ORCHESTRATOR_COMPATIBILITY')
 assertOwnerHeld();updatePhysicalDirectory(profile);updatePhysicalDirectory(dirname(stateRoot));if(intentAbsent(stateRoot)){mkdirSync(stateRoot,{mode:0o700});syncIntentDirectory(dirname(stateRoot))}
 updatePhysicalDirectory(stateRoot)
 const durableHighWater=()=>{let parsed;try{parsed=JSON.parse(readUpdatePhysical(dirname(highWaterPath),'high-water.json',1024*1024))}catch{check(false,'PAIR_UPDATE_HIGHWATER_REQUIRED')}check(equal(parsed,stageInput.highWater),'PAIR_UPDATE_HIGHWATER_REQUIRED')}
 const stagePath=join(stateRoot,attempt.generation)
 const verifyStage=r=>{durableHighWater();const verified=verifyLocalPluginObjects({...stageInput,sourceRoot:stagePath,nowMs:Date.now()});check(verified.releaseSha256===r.v.target.releaseSha256&&equal(verified.source,r.v.source)&&equal(verified,r.v.verified),'PAIR_UPDATE_ORCHESTRATOR_STAGE');return verified}
 const current=async()=>{assertOwnerHeld();durableHighWater();const c=await inspectExact();if(c?.preservedStamp!==attempt.preservedStamp)return 'unknown';if(c?.stamp===attempt.priorStamp&&c.noNativeRun===true)return 'old';if(c?.stamp===attempt.targetStamp&&c.noNativeRun===true)return 'target';return 'unknown'}
 const block=(r,reason)=>replace(stateRoot,r,'blocked',{reason})
 let r=await withNativeProfileLock(join(profile,'package.json'),async()=>{
  assertOwnerHeld();durableHighWater();let r=read(stateRoot)
  if(!r){
   check(readdirSync(stateRoot).length===0&&await current()==='old','PAIR_UPDATE_ORCHESTRATOR_PRIOR');r=replaceIntent(stateRoot,{schema:2,kind:'PAIR-startup-candidate-qualification',phase:'preparing',generation:attempt.generation,attempt,source:projection(stageInput.installed),target:projection(stageInput.highWater),verified:null,reason:null},null,valid)
   mkdirSync(stagePath,{mode:0o700});syncIntentDirectory(stateRoot)
   const verified=stageLocalPluginObjects({...stageInput,nowMs:Date.now()},stagePath)
   for(const dir of [join(stagePath,'objects','sha256'),join(stagePath,'objects'),stagePath,stateRoot])syncIntentDirectory(dir)
   r=replace(stateRoot,r,'prepared',{verified});verifyStage(r);checkpoint('prepared')
  }
  check(equal(r.v.attempt,attempt)&&equal(r.v.source,projection(stageInput.installed))&&equal(r.v.target,projection(stageInput.highWater)),'PAIR_UPDATE_ORCHESTRATOR_ATTEMPT')
  if(r.v.phase==='blocked')return r
  if(r.v.phase==='preparing')return block(r,'stage-interrupted')
  try{verifyStage(r)}catch{return block(r,'stage-invalid')}
  const observed=await current()
  if(r.v.phase==='ready'||r.v.phase==='native-verified')return observed==='target'?r:block(r,'target-not-exact')
  if(r.v.phase==='prepared'&&observed!=='old')return block(r,'prior-not-exact')
  if(r.v.phase==='applying'&&observed==='target')return replace(stateRoot,r,'native-verified')
  if(observed!=='old')return block(r,'mixed-or-unknown')
  if(r.v.phase==='applying'&&!(await inspectExact()).noMutationStarted)return block(r,'prior-with-operation-history')
  if(r.v.phase==='prepared')r=replace(stateRoot,r,'applying')
  checkpoint('applying')
  try{await mutateNative({stagePath,verified:r.v.verified})}catch{return block(r,'native-manager-failed')}
  checkpoint('native-mutated') // actual manager returned, intent still applying
  if(await current()!=='target')return block(r,'target-not-exact')
  return replace(stateRoot,r,'native-verified')
 },{waitMs:1000})
 if(r.v.phase==='blocked'||r.v.phase==='ready')return r.v
 check(r.v.phase==='native-verified','PAIR_UPDATE_ORCHESTRATOR_PHASE')
 assertOwnerHeld();let healthy=false;try{healthy=await probeCold({intentDigest:r.digest,phase:r.v.phase})===true}catch{}
 // Native Web startup must use its own lock; outer owner remains held.
 return (await withNativeProfileLock(join(profile,'package.json'),async()=>{
  assertOwnerHeld();const now=read(stateRoot);check(now?.digest===r.digest,'PAIR_UPDATE_STARTUP_CONFLICT')
  if(!healthy)return block(now,'native-health-failed')
  try{verifyStage(now)}catch{return block(now,'stage-invalid')}
  if(await current()!=='target')return block(now,'target-not-exact-after-health')
  return replace(stateRoot,now,'ready')
 },{waitMs:1000})).v
}

/** Live source-only staging. Same intent and generation as stopped updater;
 * this fixture attempt is deliberately not a stopped mutation permit. A later
 * production admission must bind exact stopped owner/profile evidence before
 * adopting it; not implemented here. Never calls a native installer. */
export function stageLivePluginCandidate({stateRoot,stageInput,highWaterPath,generation,previousReady,terminalReady,windowsPublication}){
 const windows=isCanonicalWindowsQualification(stageInput.installed)
 const profileRoot=dirname(stateRoot)
 if(windows){
  check(isCanonicalWindowsQualification(stageInput.trust)&&!previousReady&&!terminalReady&&
    stateRoot===join(profileRoot,'.enterprise-update-qualification')&&highWaterPath===join(profileRoot,windowsUpdateRevisionDirectory)&&
    /^[a-f0-9]{8}-[a-f0-9]{4}-4[a-f0-9]{3}-[89ab][a-f0-9]{3}-[a-f0-9]{12}$/.test(generation),'PAIR_UPDATE_ORCHESTRATOR_QUALIFICATION_ONLY')
  requireWindowsUpdateRevisionPublication(windowsPublication,profileRoot);check(stageInput.windowsMetadataBinding,'PAIR_UPDATE_WIN_REVISION_ORIGIN')
 }else check(windowsPublication===undefined&&isAnyMacSourceQualification(stageInput.installed)&&/^[a-f0-9-]{36}$/.test(generation),'PAIR_UPDATE_ORCHESTRATOR_QUALIFICATION_ONLY')
 updatePhysicalDirectory(profileRoot)
 const selected=windows?windowsSnapshot({profileRoot,stageInput,windowsPublication}):null
 if(intentAbsent(stateRoot)){check(!selected?.journal,'PAIR_UPDATE_STARTUP_CONFLICT');mkdirSync(stateRoot,{mode:0o700});if(!windows)syncIntentDirectory(profileRoot)}
 updatePhysicalDirectory(stateRoot)
 const prior=selected?selected.journal:read(stateRoot,stageInput.readMeter)
 if(windows)check(!prior&&readdirSync(stateRoot).length===0,'PAIR_UPDATE_STARTUP_CONFLICT')
 const high=selected?selected.high:JSON.parse(readUpdatePhysical(dirname(highWaterPath),'high-water.json',1024*1024,undefined,stageInput.readMeter));check(equal(high,stageInput.highWater),'PAIR_UPDATE_HIGHWATER_REQUIRED')
 if(prior&&terminalReady){
  check(!previousReady&&terminalReady.profileRoot===dirname(stateRoot),'PAIR_CANONICAL_CURRENT_READY')
  const current=verifyCanonicalCurrentReady({...terminalReady,requireCurrent:true})
  archiveCanonicalCurrentReady(terminalReady,stageInput.readMeter)
  check(prior.digest===current.selection.intentDigest&&prior.v.generation!==generation&&equal(stageInput.installed,current.installed)&&
    equal(stageInput.trust,terminalReady.proof.stageInput.trust)&&high.sequence>prior.v.target.sequence,'PAIR_CANONICAL_CURRENT_READY')
 }else if(prior){
  check(process.env.PAIR_M29_CANONICAL_RESTART_QUALIFICATION==='1'&&previousReady&&isCanonicalMacSourceQualification(stageInput.installed),'PAIR_UPDATE_STARTUP_CONFLICT')
  const lineage=verifyCanonicalPreviousReady({stateRoot,previousReady,requireCurrent:true})
  check(prior.digest===lineage.intentDigest&&prior.v.generation!==generation&&equal(projection(stageInput.installed),prior.v.target)&&equal(stageInput.trust,previousReady.stageInput.trust)&&
    equal(stageInput.installed.components.map(canonicalRow),lineage.rows)&&high.sequence>prior.v.target.sequence,'PAIR_CANONICAL_PREVIOUS_READY')
  // Preserve the old exact journal and all archive objects at their existing
  // physical paths: the currently installed native package may reference them.
  const name='ready-'+prior.v.generation+'.json',path=join(stateRoot,name),raw=readUpdatePhysical(stateRoot,'intent.json',1024*1024)
  check(digestIntent(raw)===prior.digest,'PAIR_UPDATE_STARTUP_CONFLICT')
  if(intentAbsent(path)){const fd=openSync(path,'wx',0o600);try{writeFileSync(fd,raw);fsyncSync(fd)}finally{closeSync(fd)};syncIntentDirectory(stateRoot)}
  check(digestIntent(readUpdatePhysical(stateRoot,name,1024*1024))===prior.digest,'PAIR_CANONICAL_PREVIOUS_READY')
 }else check(!previousReady&&!terminalReady&&readdirSync(stateRoot).length===0,'PAIR_UPDATE_STARTUP_CONFLICT')
 const attempt={generation,kind:terminalReady?'live-source-only-next-unqualified':'live-source-only',stopAuthorized:false},journal=replaceIntent(stateRoot,{schema:2,kind:'PAIR-startup-candidate-qualification',phase:'preparing',generation,attempt,source:projection(stageInput.installed),target:projection(high),verified:null,reason:null},prior?.digest??null,valid,stageInput.readMeter,windowsPublication),stagePath=join(stateRoot,generation)
 try{
  mkdirSync(stagePath,{mode:0o700});if(!windows)syncIntentDirectory(stateRoot)
  const verified=stageLocalPluginObjects({...stageInput,nowMs:Date.now()},stagePath)
  check(equal(verified,verifyLocalPluginObjects({...stageInput,sourceRoot:stagePath,nowMs:Date.now()})),'PAIR_UPDATE_ORCHESTRATOR_STAGE')
  if(windows){
   // The native Win file/ACL/identity proof is deliberately not POSIX
   // directory fsync. A partial/missing stage never satisfies selection.
   const receipt=windowsPublication.confirmStagedGeneration(generation,verified,high)
   check(receipt.generation===generation&&receipt.releaseSha256===verified.releaseSha256&&receipt.installAuthorized===false,'PAIR_UPDATE_ORCHESTRATOR_STAGE')
  }else for(const dir of [join(stagePath,'objects','sha256'),join(stagePath,'objects'),stagePath,stateRoot])syncIntentDirectory(dir)
  return replace(stateRoot,journal,'live-staged',{verified},stageInput.readMeter,windowsPublication).v
 }catch(e){if(e?.code!=='PAIR_UPDATE_WIN_PUBLICATION_UNKNOWN')replace(stateRoot,journal,'blocked',{reason:'stage-invalid'},stageInput.readMeter,windowsPublication);throw e}
}
export function inspectLivePluginCandidate(stateRoot,meter,windowsPublication){
 updatePhysicalDirectory(dirname(stateRoot))
 if(windowsPublication!==undefined){
  const prior=read(stateRoot,meter,windowsPublication)
  if(intentAbsent(stateRoot)){check(!prior,'PAIR_UPDATE_STARTUP_CONFLICT');return null}
  updatePhysicalDirectory(stateRoot)
  check(prior||readdirSync(stateRoot).length===0,'PAIR_UPDATE_STARTUP_CONFLICT')
  return prior?.v??null
 }
 if(intentAbsent(stateRoot))return null
 updatePhysicalDirectory(stateRoot)
 const prior=read(stateRoot,meter)
 check(prior||readdirSync(stateRoot).length===0,'PAIR_UPDATE_STARTUP_CONFLICT')
 return prior?.v??null
}

/** Cold successor row selection for the exact reviewed Mac source fixture.
 * Requires the live orchestrator's observed digest and trusted immutable
 * fixture attempt. Never turns live staging or a caller-supplied row into
 * install authority. Production and Windows have no call path to this seam. */
export async function selectColdMeetingQualification({stateRoot,stageInput,highWaterPath,attempt,baseline,expectedIntentDigest,phase,readApprovedSuccessor,assertOwnerHeld,qualificationOnly}){
 const approved={id:'@pair/meeting-notes',fromVersion:'0.4.0-rc.1-pair.4',fromSha:'ae2e04e3e1974ced4abb32f6b0da395357027f658511c5667b1f47b8d2c64fcd',version:'0.4.0-rc.1-pair.5',bytes:1238263,sha256:'f114933f3fa10f563a8e6ffed3cf6ce4c688d28f627194a3b60265ce5533ec8e',memberRosterSha256:'34103c97079b5bbba43c035cdebbd6cc55b3c444d1d0be29b45a58a6e9a3c7aa',memberCount:881}
 const demand=(v)=>check(v,'PAIR_UPDATE_COLD_SUCCESSOR_UNQUALIFIED')
 demand(qualificationOnly===true&&process.platform==='darwin'&&process.arch==='arm64'&&isMacSourceQualification(stageInput.installed)&&hex(expectedIntentDigest)&&['native-verified','ready'].includes(phase))
 assertOwnerHeld();updatePhysicalDirectory(stateRoot)
 demand(attempt?.dataCompatibility==='exact-reviewed-meeting-successor-fixture'&&hex(attempt.priorStamp)&&hex(attempt.targetStamp)&&hex(attempt.preservedStamp)&&attempt.priorStamp!==attempt.targetStamp)
 const r=read(stateRoot),prior=projection(stageInput.installed),target=projection(stageInput.highWater)
 demand(r?.digest===expectedIntentDigest&&r.v.phase===phase&&equal(r.v.attempt,attempt)&&equal(r.v.source,prior)&&equal(r.v.target,target))
 const stored=JSON.parse(readUpdatePhysical(dirname(highWaterPath),'high-water.json',1024*1024))
 demand(equal(stored,stageInput.highWater))
 const verified=verifyLocalPluginObjects({...stageInput,sourceRoot:join(stateRoot,attempt.generation),nowMs:Date.now()})
 demand(equal(verified,r.v.verified)&&verified.releaseSha256===target.releaseSha256&&equal(verified.source,prior))
 // Baseline is the original sealed five-row catalog, not a regenerated
 // target catalog or mutated seed journal. Every old signed row must agree.
 demand(baseline.catalogSha256==='06aa52aa41cad1fb1a3b6e759b18ae077deb1fecb6c0ff28fdf4ef39d8e8a55a'&&baseline.packages.length===5&&stageInput.installed.components.length===5)
 for(const row of baseline.packages){const p=stageInput.installed.components.filter(x=>x.id===row.name);demand(p.length===1&&p[0].version===row.version&&p[0].artifact.sha256===row.sha256&&p[0].artifact.bytes===row.bytes&&p[0].manifestSha256===row.memberRosterSha256)}
 const old=baseline.packages.find(x=>x.name===approved.id),changes=verified.verifiedChanged
 demand(old?.version===approved.fromVersion&&old.sha256===approved.fromSha&&changes.length===1)
 const change=changes[0]
 demand(change.id===approved.id&&change.version===approved.version&&change.bytes===approved.bytes&&change.artifactSha256===approved.sha256&&change.memberRosterSha256===approved.memberRosterSha256)
 const row=await readApprovedSuccessor()
 demand(row.name===approved.id&&row.version===approved.version&&row.bytes===approved.bytes&&row.sha256===approved.sha256&&row.memberRosterSha256===approved.memberRosterSha256&&row.memberCount===approved.memberCount)
 // The pinned approved-source reader regenerates full roster against exact
 // manifest + locale changes in the private cache. Actual selected installed
 // members are then verified by the shared native resolver before cold boot.
 assertOwnerHeld();demand(read(stateRoot)?.digest===expectedIntentDigest)
 const roster=readStandardArchiveMemberRoster({rosterBytes:Buffer.from(JSON.stringify(row.roster)+'\n'),expectedName:approved.id,expectedVersion:approved.version,expectedArchiveSha256:approved.sha256,expectedRosterSha256:approved.memberRosterSha256,expectedMemberCount:approved.memberCount})
 const selected=Object.freeze({...row,roster})
 return Object.freeze({catalogSha256:baseline.catalogSha256,generation:attempt.generation,releaseSha256:verified.releaseSha256,packages:Object.freeze(baseline.packages.map(x=>x.name===approved.id?selected:x)),installAuthorized:false,productionQualified:false})
}


/** Current six-package synthetic Darwin qualification only. This is the same
 * durable intent and original native manager operation, not a second installer,
 * a Windows route, or permission to mutate an installed user's profile. */
export const canonicalMeeting=Object.freeze({
 id:'@pair/meeting-notes',
 prior:Object.freeze({id:'@pair/meeting-notes',version:'0.4.0-rc.1-pair.7',bytes:1232173,archiveSha256:'33ca87599fe5e88357a7fd5c27054f989a719fc257dd9b70e7e48d152d60bc71',memberRosterSha256:'d68de305325135298f3ea7187feb27e48749f3465902a73013fa90ae5431bf46'}),
 target:Object.freeze({id:'@pair/meeting-notes',version:'0.4.0-rc.1-pair.8',bytes:1232173,archiveSha256:'f9931124c4418aa86e607aa924e4c61df0af1b7e4e3074a420ba93a60b2b834f',memberRosterSha256:'278270f23fa7d0481a3805952217249e5a62a438d9dd9d5a23bff9bd12482a0b'}),
})
export const canonicalMeetingNext=Object.freeze({id:canonicalMeeting.id,prior:canonicalMeeting.target,
 target:Object.freeze({id:canonicalMeeting.id,version:'0.4.0-rc.1-pair.9',bytes:1232173,archiveSha256:'70518a62f9ea393d4c5bbb937a78cc4816c3046287b3328709c0ac390d3711b7',memberRosterSha256:'06e5040c0449d288150d763dc9bbf9d83917aa4f7b99aa1dc77f102ca1386852'})})
const canonicalRow=r=>({id:r.id,version:r.version,bytes:r.artifact.bytes,archiveSha256:r.artifact.sha256,memberRosterSha256:r.manifestSha256})
const canonicalTransition=installed=>{
 const row=installed.components.map(canonicalRow).find(r=>r.id===canonicalMeeting.id)
 if(equal(row,canonicalMeeting.prior))return canonicalMeeting
 check(process.env.PAIR_M29_CANONICAL_RESTART_QUALIFICATION==='1'&&equal(row,canonicalMeetingNext.prior),'PAIR_CANONICAL_STOPPED_COMPONENT_SCOPE')
 return canonicalMeetingNext
}

const canonicalRows=(stageInput,verified)=>{
 const transition=canonicalTransition(stageInput.installed),prior=stageInput.installed.components.map(canonicalRow),change=verified.verifiedChanged[0]
 // The signed staged object's artifactSha256 is the exact same original
 // archive hash carried by the installed native catalog's archiveSha256.
 check(verified.verifiedChanged.length===1&&exact(change,['id','version','bytes','artifactSha256','memberRosterSha256']),'PAIR_CANONICAL_STOPPED_COMPONENT_SCOPE')
 const staged={id:change.id,version:change.version,bytes:change.bytes,archiveSha256:change.artifactSha256,memberRosterSha256:change.memberRosterSha256}
 check(equal(prior.map(r=>r.id),modelsSeedOrder)&&equal(prior.find(r=>r.id===transition.id),transition.prior)&&
       equal(staged,transition.target),'PAIR_CANONICAL_STOPPED_COMPONENT_SCOPE')
 return {prior,target:prior.map(r=>r.id===transition.id?transition.target:r),transition}
}
// Only callers which already proved an exact durable terminal journal may
// authenticate historical provenance. The original signed issue time is not
// release eligibility, and never reaches live staging or the native mutator.
function verifyCanonicalHistoricalStage(stateRoot,generation,input,includePlan=false){
 const sourceRoot=join(stateRoot,generation),nowMs=Date.now()
 const channelEnvelope=readUpdatePhysical(sourceRoot,'channel.json',1024*1024)
 const predecessor=authenticatePublisherPredecessor({channelEnvelope,trust:input.trust,installed:input.installed,highWater:input.highWater,nowMs})
 check(equal(predecessor.predecessorHighWater,input.highWater)&&predecessor.clientEligible===false&&predecessor.installAuthorized===false&&predecessor.activationAuthorized===false,'PAIR_CANONICAL_HISTORICAL_STAGE')
 // The unchanged physical verifier authenticates both envelopes again and
 // requires the exact durable high-water, including the original channel SHA.
 const verified=verifyLocalPluginObjects({...input,sourceRoot,nowMs:predecessor.issuedAt})
 if(!includePlan)return verified
 const releaseEnvelope=readUpdatePhysical(sourceRoot,'objects/sha256/'+verified.releaseSha256+'.json',1024*1024)
 const plan=planReleaseUpdate({channelEnvelope,releaseEnvelope,trust:input.trust,installed:input.installed,highWater:input.highWater,nowMs:predecessor.issuedAt})
 return {verified,plan}
}

/** Read the previously verified native .8 journal through its original
 * signed stage before allowing the one next local qualification successor.
 * Archived ready bytes are identical; prior artifact paths remain live. */
export function verifyCanonicalPreviousReady({stateRoot,previousReady,requireCurrent=false}){
 check(process.env.PAIR_M29_CANONICAL_RESTART_QUALIFICATION==='1'&&process.platform==='darwin'&&process.arch==='arm64'&&
   exact(previousReady,['generation','intentDigest','stageInput'])&&hex(previousReady.intentDigest)&&/^[a-f0-9-]{36}$/.test(previousReady.generation),'PAIR_CANONICAL_PREVIOUS_READY')
 updatePhysicalDirectory(stateRoot)
 const current=read(stateRoot),name='ready-'+previousReady.generation+'.json'
 let selectedPath
 if(current?.digest===previousReady.intentDigest)selectedPath='intent.json'
 else{check(!requireCurrent,'PAIR_CANONICAL_PREVIOUS_READY');selectedPath=name}
 const raw=readUpdatePhysical(stateRoot,selectedPath,1024*1024)
 check(digestIntent(raw)===previousReady.intentDigest,'PAIR_CANONICAL_PREVIOUS_READY')
 const r=JSON.parse(raw),a=r.attempt,input=previousReady.stageInput
 check(valid(r)&&r.phase==='ready'&&r.reason===null&&r.generation===previousReady.generation&&a?.kind==='owned-canonical-source-stop'&&
   a.stopAuthorized===true&&a.installAuthorized===false&&a.closure?.kind==='disposed'&&a.closure.participantId==='pair-native-profile'&&
   hex(a.closure.drainSha256)&&hex(a.closure.disposalSha256)&&hex(a.priorCatalogManifestSha256)&&hex(a.targetCatalogManifestSha256)&&
   a.binding?.generation===r.generation&&a.binding?.releaseSha256===r.target.releaseSha256&&hex(a.binding.priorProfileStamp)&&hex(a.priorMetadataStamp)&&hex(a.selectedProfileStamp)&&hex(a.selectedMetadataStamp)&&hex(a.preservedStamp)&&
   isCanonicalMacSourceQualification(input.installed)&&isCanonicalMacSourceQualification(input.trust)&&equal(r.source,projection(input.installed))&&equal(r.target,projection(input.highWater)),
   'PAIR_CANONICAL_PREVIOUS_READY')
 const verified=verifyCanonicalHistoricalStage(stateRoot,r.generation,input)
 const rows=canonicalRows(input,verified)
 check(rows.transition===canonicalMeeting&&equal(verified,r.verified)&&verified.releaseSha256===r.target.releaseSha256&&digestIntent(readUpdatePhysical(stateRoot,selectedPath,1024*1024))===previousReady.intentDigest,'PAIR_CANONICAL_PREVIOUS_READY')
 return Object.freeze({generation:r.generation,intentDigest:previousReady.intentDigest,releaseSha256:r.target.releaseSha256,rows:Object.freeze(rows.target),
   profileStamp:a.selectedProfileStamp,metadataStamp:a.selectedMetadataStamp,preservedStamp:a.preservedStamp,selectedCatalogManifestSha256:a.targetCatalogManifestSha256})
}
// A selected-catalog identity is not a replacement outer runtime manifest.
// The unchanged host seal and original v2 seed catalog remain separately
// pinned. Only the signed component selection has a different digest.
const windowsSelectedCatalog=(hostManifestSha256,seedCatalogSha256,rows)=>digestIntent(Buffer.from(JSON.stringify({
 kind:'pair-canonical-windows-selected-catalog',hostManifestSha256,seedCatalogSha256,rows
})))

function canonicalWindowsRows(stageInput,verified,baseline,catalogManifestSha256){
 const {prior,target,changed}=canonicalWindowsQualificationRows(stageInput.installed,verified)
 const priorCatalog=windowsSelectedCatalog(catalogManifestSha256,baseline.catalogSha256,prior)
 const targetCatalog=windowsSelectedCatalog(catalogManifestSha256,baseline.catalogSha256,target)
 return {prior,target,changed,priorCatalog,targetCatalog}
}
/** The live selection, stopped owner and cold verifier share the same exact
 * target archive derivation. The newly qualified two-package fixture has no
 * data migration claim: require byte-identical payload members and only the
 * manifest version changed. The original single Meeting scope is unchanged. */
export function readCanonicalWindowsTargetPackages({catalogRoot,baseline,stage,changed}){
 check(isCanonicalWindowsQualificationChangeSet(changed),'PAIR_CANONICAL_STOPPED_COMPONENT_SCOPE')
 return Object.freeze(changed.map(target=>{
   const bytes=readUpdatePhysical(stage,'objects/sha256/'+target.archiveSha256+'.tgz',96*1024*1024,{sha256:target.archiveSha256,bytes:target.bytes})
   const actual=inspectStandardArchiveMembers({archiveBytes:bytes,expectedName:target.id,expectedVersion:target.version,expectedArchiveSha256:target.archiveSha256,selected:['package.json']})
   const rosterBytes=actual.rosterBytes
   check(digestIntent(rosterBytes)===target.memberRosterSha256,'PAIR_UPDATE_LOCAL_ROSTER')
   const memberCount=JSON.parse(rosterBytes).memberCount,roster=readStandardArchiveMemberRoster({rosterBytes,expectedName:target.id,expectedVersion:target.version,
     expectedArchiveSha256:target.archiveSha256,expectedRosterSha256:target.memberRosterSha256,expectedMemberCount:memberCount})
   if(changed.length===2){
     const original=baseline.packages.find(row=>row.name===target.id)
     check(original&&equal(Object.keys(roster.files),Object.keys(original.roster.files))&&
       Object.entries(original.roster.files).every(([name,row])=>name==='package.json'||equal(row,roster.files[name])),'PAIR_CANONICAL_STOPPED_COMPONENT_SCOPE')
     const beforeBytes=readUpdatePhysical(catalogRoot,original.archive,96*1024*1024,{sha256:original.sha256,bytes:original.bytes})
     const before=inspectStandardArchiveMembers({archiveBytes:beforeBytes,expectedName:original.name,expectedVersion:original.version,expectedArchiveSha256:original.sha256,selected:['package.json']})
     const originalManifest=JSON.parse(before.selectedBytes.get('package.json')),targetManifest=JSON.parse(actual.selectedBytes.get('package.json'))
     check(equal({...originalManifest,version:target.version},targetManifest),'PAIR_CANONICAL_STOPPED_COMPONENT_SCOPE')
   }
   return Object.freeze({name:target.id,version:target.version,bytes:target.bytes,sha256:target.archiveSha256,memberRosterSha256:target.memberRosterSha256,
     memberCount,roster,path:join(stage,'objects','sha256',target.archiveSha256+'.tgz')})
 }))
}
function canonicalStoppedScope({qualificationOnly,profileRoot,profile,stateRoot,highWaterPath,stageInput,windowsPublication,carrierBase,catalogRoot,catalogManifestSha256}){
 if(isCanonicalWindowsQualification(stageInput.installed)){
  check(qualificationOnly===true&&isCanonicalWindowsQualification(stageInput.trust)&&profileRoot===join(carrierBase,'data','profile')&&
    profile===join(profileRoot,'profiles','web')&&stateRoot===join(profileRoot,'.enterprise-update-qualification')&&highWaterPath===join(profileRoot,windowsUpdateRevisionDirectory)&&
    catalogManifestSha256===stageInput.installed.host.manifestSha256,'PAIR_CANONICAL_STOPPED_QUALIFICATION_ONLY')
  requireWindowsUpdateRevisionPublication(windowsPublication,profileRoot);windowsSnapshot({profileRoot,catalogRoot,catalogManifestSha256,stageInput,windowsPublication})
  updatePhysicalDirectory(catalogRoot);updatePhysicalDirectory(profile);updatePhysicalDirectory(stateRoot)
  return
 }
 check(windowsPublication===undefined&&qualificationOnly===true&&process.env.PAIR_M28_CANONICAL_INSTALL_QUALIFICATION==='1'&&isCanonicalMacSourceQualification(stageInput.installed)&&
       isCanonicalMacSourceQualification(stageInput.trust)&&profile===join(profileRoot,'dsh/profiles/web')&&stateRoot===join(profileRoot,'.enterprise-update-qualification')&&
       highWaterPath===join(profileRoot,'high-water.json'),'PAIR_CANONICAL_STOPPED_QUALIFICATION_ONLY')
 updatePhysicalDirectory(profileRoot);updatePhysicalDirectory(profile);updatePhysicalDirectory(stateRoot)
}
function canonicalVerifiedStage(input,r,historical=false){
 const {stateRoot,stageInput,highWaterPath}=input
 const selected=isCanonicalWindowsQualification(stageInput.installed)?windowsSnapshot(input):null
 const high=selected?selected.high:JSON.parse(readUpdatePhysical(dirname(highWaterPath),'high-water.json',1024*1024))
 if(selected)check(selected.journal?.digest===r.digest,'PAIR_UPDATE_STARTUP_CONFLICT')
 check(equal(high,stageInput.highWater),'PAIR_UPDATE_HIGHWATER_REQUIRED')
 const verified=historical?verifyCanonicalHistoricalStage(stateRoot,r.v.generation,stageInput):verifyLocalPluginObjects({...stageInput,sourceRoot:join(stateRoot,r.v.generation),nowMs:Date.now()})
 check(equal(r.v.source,projection(stageInput.installed))&&equal(r.v.target,projection(high))&&
       equal(r.v.verified,verified)&&verified.releaseSha256===high.releaseSha256,'PAIR_CANONICAL_STOPPED_STAGE')
 if(isCanonicalWindowsQualification(stageInput.installed)){
  check(selected.snapshot.intent!==null,'PAIR_UPDATE_WIN_REVISION_INVALID')
  inspectWindowsUpdateStagePaths(input.profileRoot,r.v.generation,verified,high)
  const baseline=verifyCanonicalWindowsBaseline({catalogRoot:input.catalogRoot,catalogManifestSha256:input.catalogManifestSha256,installed:stageInput.installed})
  return {verified,rows:canonicalWindowsRows(stageInput,verified,baseline,input.catalogManifestSha256)}
 }
 return {verified,rows:canonicalRows(stageInput,verified)}
}
/** Read-only exact selected physical candidate for the existing native source
 * launcher. Consumes no authority and cannot install an archive. The parent
 * must independently own the original stopped transaction and exact digest. */
export function selectColdCanonicalMeetingQualification(input,args){return selectCanonicalCold(input,args)}
function selectCanonicalCold(input,{expectedIntentDigest,phase},terminal){
 canonicalStoppedScope(input)
 check(hex(expectedIntentDigest)&&['native-verified','rollback-verified','ready','rolled-back'].includes(phase),'PAIR_CANONICAL_COLD_SELECTION')
 const r=terminal?.record??read(input.stateRoot),attempt=r?.v.attempt
 check(r?.digest===expectedIntentDigest&&r.v.phase===phase&&attempt?.kind==='owned-canonical-source-stop'&&
       attempt.generation===r.v.generation&&hex(attempt.priorCatalogManifestSha256)&&hex(attempt.targetCatalogManifestSha256)&&
       attempt.binding?.generation===r.v.generation&&attempt.binding?.releaseSha256===r.v.target.releaseSha256&&attempt.closure?.kind==='disposed'&&
       attempt.closure.participantId==='pair-native-profile'&&hex(attempt.closure.drainSha256)&&hex(attempt.closure.disposalSha256)&&
       hex(attempt.binding.priorProfileStamp)&&hex(attempt.preservedStamp)&&hex(attempt.priorMetadataStamp)&&hex(attempt.selectedMetadataStamp)&&hex(attempt.selectedProfileStamp)&&
       attempt.stopAuthorized===true&&attempt.installAuthorized===false,'PAIR_CANONICAL_COLD_SELECTION')
 const historical=phase==='ready'||phase==='rolled-back'
 if(historical)check(r.v.reason===(phase==='ready'?null:'native-manager-restored-prior'),'PAIR_CANONICAL_COLD_SELECTION')
 const {rows}=terminal?terminal.verifiedScope:canonicalVerifiedStage(input,r,historical),rollback=phase==='rollback-verified'||phase==='rolled-back'
 if(rows.transition===canonicalMeetingNext){
  const lineage=verifyCanonicalPreviousReady({stateRoot:input.stateRoot,previousReady:input.previousReady})
  check(equal(lineage.rows,rows.prior)&&lineage.selectedCatalogManifestSha256===attempt.priorCatalogManifestSha256,'PAIR_CANONICAL_PREVIOUS_READY')
 }
 check((terminal?digestIntent(readUpdatePhysical(input.stateRoot,terminal.path,1024*1024)):read(input.stateRoot)?.digest)===r.digest,'PAIR_CANONICAL_COLD_SELECTION')
 return Object.freeze({kind:'pair-canonical-six-cold-selection',phase,generation:r.v.generation,releaseSha256:r.v.target.releaseSha256,
  intentDigest:r.digest,priorCatalogManifestSha256:attempt.priorCatalogManifestSha256,targetCatalogManifestSha256:attempt.targetCatalogManifestSha256,
  meetingVersion:(rollback?rows.transition.prior:rows.transition.target).version,rows:Object.freeze((rollback?rows.prior:rows.target).map(r=>Object.freeze({...r}))),
  preservedStamp:attempt.preservedStamp,priorMetadataStamp:attempt.priorMetadataStamp,selectedMetadataStamp:attempt.selectedMetadataStamp,
  selectedProfileStamp:attempt.selectedProfileStamp,installAuthorized:false,productionQualified:false})
}
/** Current installed native identity and historical ready provenance. This
 * reads only the existing terminal journal (or its exact archived bytes),
 * and never confers a stop or install permit. Source-only next preparation
 * must archive this record before advancing the observed publisher highwater. */
export function verifyCanonicalCurrentReady({profileRoot,proof,requireCurrent=false}){
 check(process.env.PAIR_M31_CANONICAL_STATUS_QUALIFICATION==='1'&&process.platform==='darwin'&&process.arch==='arm64'&&
   exact(proof,['generation','intentDigest','phase','stageInput','previousReady'])&&hex(proof.intentDigest)&&/^[a-f0-9-]{36}$/.test(proof.generation)&&
   ['ready','rolled-back'].includes(proof.phase),'PAIR_CANONICAL_CURRENT_READY')
 const stateRoot=join(profileRoot,'.enterprise-update-qualification'),highWaterPath=join(profileRoot,'high-water.json'),stageInput=proof.stageInput
 const input={qualificationOnly:true,profileRoot,profile:join(profileRoot,'dsh/profiles/web'),stateRoot,highWaterPath,stageInput,previousReady:proof.previousReady}
 canonicalStoppedScope(input)
 const current=read(stateRoot),path=current?.digest===proof.intentDigest?'intent.json':'ready-'+proof.generation+'.json'
 check(!requireCurrent||path==='intent.json','PAIR_CANONICAL_CURRENT_READY')
 const raw=readUpdatePhysical(stateRoot,path,1024*1024),v=JSON.parse(raw),digest=digestIntent(raw),record={v,digest}
 check(digest===proof.intentDigest&&valid(v)&&v.generation===proof.generation&&v.phase===proof.phase&&
   equal(v.source,projection(stageInput.installed))&&equal(v.target,projection(stageInput.highWater)),'PAIR_CANONICAL_CURRENT_READY')
 const high=JSON.parse(readUpdatePhysical(profileRoot,'high-water.json',1024*1024)),old=stageInput.highWater
 check(exact(high,Object.keys(old))&&['productId','channel','platform','arch'].every(k=>high[k]===old[k])&&Number.isSafeInteger(high.sequence)&&
   high.sequence>=old.sequence&&hex(high.channelSha256)&&hex(high.releaseSha256)&&(high.sequence!==old.sequence||equal(high,old)),'PAIR_UPDATE_HIGHWATER_REQUIRED')
 const {verified,plan}=verifyCanonicalHistoricalStage(stateRoot,v.generation,stageInput,true)
 check(equal(v.verified,verified)&&verified.releaseSha256===old.releaseSha256,'PAIR_CANONICAL_CURRENT_READY')
 const rows=canonicalRows(stageInput,verified),selection=selectCanonicalCold(input,{expectedIntentDigest:proof.intentDigest,phase:proof.phase},{record,path,verifiedScope:{verified,rows}})
 let installed=stageInput.installed
 if(selection.phase==='ready'){
  const descriptors=new Map([...plan.downloads,...plan.unchanged].map(({objectPath,...descriptor})=>[descriptor.id,descriptor]))
  installed={...installed,sequence:plan.sequence,releaseSha256:plan.releaseSha256,releaseVersion:plan.releaseVersion,
    host:descriptors.get(installed.host.id),components:installed.components.map(r=>descriptors.get(r.id))}
 }
 check(equal(installed.components.map(canonicalRow),selection.rows),'PAIR_CANONICAL_CURRENT_READY')
 return Object.freeze({selection,installed:structuredClone(installed),notes:plan.notes})
}
export function archiveCanonicalCurrentReady({profileRoot,proof},readMeter){
 check(process.env.PAIR_M31_CANONICAL_STATUS_QUALIFICATION==='1'&&process.platform==='darwin'&&process.arch==='arm64'&&
   hex(proof.intentDigest)&&/^[a-f0-9-]{36}$/.test(proof.generation)&&['ready','rolled-back'].includes(proof.phase),'PAIR_CANONICAL_CURRENT_READY')
 const stateRoot=join(profileRoot,'.enterprise-update-qualification'),current=read(stateRoot,readMeter)
 check(current?.digest===proof.intentDigest&&current.v.generation===proof.generation&&current.v.phase===proof.phase,'PAIR_CANONICAL_CURRENT_READY')
 const name='ready-'+proof.generation+'.json',path=join(stateRoot,name),raw=readUpdatePhysical(stateRoot,'intent.json',1024*1024,undefined,readMeter)
 check(digestIntent(raw)===proof.intentDigest,'PAIR_CANONICAL_CURRENT_READY')
 if(intentAbsent(path)){const fd=openSync(path,'wx',0o600);try{writeFileSync(fd,raw);fsyncSync(fd)}finally{closeSync(fd)};syncIntentDirectory(stateRoot)}
 check(digestIntent(readUpdatePhysical(stateRoot,name,1024*1024,undefined,readMeter))===proof.intentDigest,'PAIR_CANONICAL_CURRENT_READY')
}

/** Adopt the exact already signed live intent only by consuming the original
 * positive closed-child receipt in the SAME still held Carrier lease. The
 * original native profile file lock owns the actual manager run and its
 * rollback; a failed or mixed successor is never silently repaired here. */
export async function runOwnedCanonicalStoppedPluginUpdate(input,{withNativeProfileLock,inspectInstalled,mutateNative,probeCold,checkpoint=()=>{}}){
 canonicalStoppedScope(input)
 const {stateRoot,profile,profileRoot,stageInput,highWaterPath,priorCatalogManifestSha256,targetCatalogManifestSha256,windowsPublication}=input
 const windows=isCanonicalWindowsQualification(stageInput.installed)
 check(hex(priorCatalogManifestSha256)&&hex(targetCatalogManifestSha256)&&priorCatalogManifestSha256!==targetCatalogManifestSha256,'PAIR_CANONICAL_STOPPED_CATALOG')
 // On installed Windows the actual Carrier is not in the sealed runtime
 // directory. Import its exact original module instance, never a copy or a
 // caller-provided callback. Its private one-use map supplies the authority.
 const carrierModule=windows?pathToFileURL(join(input.carrierBase,'pair-carrier.mjs')).href:'../windows/pair-carrier.mjs'
 const {consumeOwnedCanonicalStoppedQualification}=await import(carrierModule)
 const transition=windows?undefined:canonicalTransition(stageInput.installed)
 if(transition===canonicalMeetingNext){
  const lineage=verifyCanonicalPreviousReady({stateRoot,previousReady:input.previousReady})
  check(equal(lineage.rows,stageInput.installed.components.map(canonicalRow))&&lineage.selectedCatalogManifestSha256===priorCatalogManifestSha256,'PAIR_CANONICAL_PREVIOUS_READY')
 }
 const stop=consumeOwnedCanonicalStoppedQualification({receipt:input.stopReceipt,lease:input.ownerLease,profileRoot,binding:input.binding,qualificationOnly:input.qualificationOnly})
 const owner=()=>stop.assertOwnerHeld()
 const observeCheckpoint=phase=>{try{checkpoint(phase)}catch{/* qualification observation only */}}
 owner();observeCheckpoint('stopped-authority-consumed')
 const locked=()=>{owner();check(readUpdatePhysical(profile,'package.json.lock',1024).toString('utf8')===process.pid+'\n','PAIR_CANONICAL_NATIVE_PROFILE_LOCK')}
 let transactionRows
 const observed=async(rows)=>{
  const value=await inspectInstalled(rows)
  const catalog=equal(rows,transactionRows.prior)?priorCatalogManifestSha256:equal(rows,transactionRows.target)?targetCatalogManifestSha256:null
  check(catalog,'PAIR_CANONICAL_NATIVE_INSTALLED_CLOSURE')
  check(value&&value.noNativeRun===true&&value.catalogManifestSha256===catalog&&equal(value.rows,rows)&&hex(value.profileStamp)&&hex(value.metadataStamp)&&hex(value.preservedStamp),'PAIR_CANONICAL_NATIVE_INSTALLED_CLOSURE')
  return value
 }
 const block=(r,reason)=>replace(stateRoot,r,'blocked',{reason},undefined,windowsPublication)
 let r=await withNativeProfileLock(join(profile,'package.json'),async()=>{
  locked();observeCheckpoint('native-profile-lock');const prior=read(stateRoot,undefined,windowsPublication)
  check(prior?.v.phase==='live-staged'&&prior.v.reason===null&&equal(prior.v.attempt,{generation:prior.v.generation,kind:'live-source-only',stopAuthorized:false})&&
        stop.binding.generation===prior.v.generation&&stop.binding.releaseSha256===prior.v.target.releaseSha256,'PAIR_CANONICAL_STOPPED_LIVE_INTENT')
  const {verified,rows}=canonicalVerifiedStage(input,prior)
  transactionRows=rows
  if(windows)check(rows.priorCatalog===priorCatalogManifestSha256&&rows.targetCatalog===targetCatalogManifestSha256,'PAIR_CANONICAL_STOPPED_CATALOG')
  const initial=await observed(rows.prior)
  check(initial.profileStamp===stop.binding.priorProfileStamp,'PAIR_CANONICAL_STOPPED_PRIOR_STAMP')
  locked();check(read(stateRoot,undefined,windowsPublication)?.digest===prior.digest,'PAIR_UPDATE_STARTUP_CONFLICT');observeCheckpoint('prior-installed-verified')
  const attempt={generation:prior.v.generation,kind:'owned-canonical-source-stop',binding:stop.binding,closure:stop.closure,
    priorCatalogManifestSha256,targetCatalogManifestSha256,preservedStamp:initial.preservedStamp,priorMetadataStamp:initial.metadataStamp,
    selectedMetadataStamp:null,selectedProfileStamp:null,stopAuthorized:true,installAuthorized:false}
  let journal=replace(stateRoot,prior,'applying',{attempt},undefined,windowsPublication);checkpoint('applying')
  let result
  try{locked();canonicalVerifiedStage(input,journal);result=await mutateNative({stagePath:join(stateRoot,journal.v.generation),verified,prior:rows.prior,target:rows.target})}catch{return block(journal,'native-manager-threw')}
  locked();check(read(stateRoot,undefined,windowsPublication)?.digest===journal.digest,'PAIR_UPDATE_STARTUP_CONFLICT')
  if(result?.exitCode!==0||result.timedOut||result.unmet){
   // Original native manager's failed compatibility check restores its own
   // old manifest/lock and frozen dependency tree. Claim rollback only if
   // actual return reports that restoration AND full actual prior closure
   // (not merely successful exit or same version string) independently agrees.
   let restored
   try{restored=await observed(rows.prior)}catch{return block(journal,'native-manager-failed-unknown')}
   if(restored.metadataStamp!==initial.metadataStamp||restored.preservedStamp!==initial.preservedStamp)return block(journal,'native-manager-failed-prior-not-exact')
   if(!String(result?.output??'').includes('restored package.json, pnpm-lock.yaml, and node_modules'))return block(journal,'native-manager-failed-prior-retained')
   return replace(stateRoot,journal,'rollback-verified',{attempt:{...attempt,selectedMetadataStamp:restored.metadataStamp,selectedProfileStamp:restored.profileStamp},reason:'native-manager-restored-prior'},undefined,windowsPublication)
  }
  checkpoint('native-mutated')
  let target;try{target=await observed(rows.target)}catch{return block(journal,'target-not-exact')}
  if(target.preservedStamp!==initial.preservedStamp||target.metadataStamp===initial.metadataStamp||target.profileStamp===initial.profileStamp)return block(journal,'target-preserved-closure-unconfirmed')
  return replace(stateRoot,journal,'native-verified',{attempt:{...attempt,selectedMetadataStamp:target.metadataStamp,selectedProfileStamp:target.profileStamp}},undefined,windowsPublication)
 },{waitMs:1000})
 if(r.v.phase==='blocked')return r.v
 owner();check(['native-verified','rollback-verified'].includes(r.v.phase),'PAIR_CANONICAL_STOPPED_PHASE');observeCheckpoint(r.v.phase)
 const selection=windows?inspectCanonicalWindowsColdCandidate({...input,profileDir:profile,expectedIntentDigest:r.digest,phase:r.v.phase}):selectColdCanonicalMeetingQualification(input,{expectedIntentDigest:r.digest,phase:r.v.phase})
 let healthy=false
 try{owner();healthy=await probeCold(selection)===true;owner()}catch{}
 // Probe uses native host's own file lock, never held through boot. Outer
 // actual Carrier lease stays held. A failed/unknown cold host isn't repaired.
 return (await withNativeProfileLock(join(profile,'package.json'),async()=>{
  locked();const now=read(stateRoot,undefined,windowsPublication);check(now?.digest===r.digest,'PAIR_UPDATE_STARTUP_CONFLICT')
  if(!healthy)return block(now,'native-health-failed')
  let actual
  try{canonicalVerifiedStage(input,now);actual=await observed(selection.rows)}catch{return block(now,'native-health-closure-unconfirmed')}
  if(actual.preservedStamp!==selection.preservedStamp||actual.metadataStamp!==selection.selectedMetadataStamp||actual.profileStamp!==selection.selectedProfileStamp)return block(now,'native-health-closure-changed')
  return replace(stateRoot,now,selection.phase==='rollback-verified'?'rolled-back':'ready',{},undefined,windowsPublication)
 },{waitMs:1000})).v
}

/** Exact fresh live-staged selection used by the existing held Carrier
 * before constructing its one-use native stop binding. No stop or mutation
 * authority is issued by these signed bytes or the intact seed journal. */
export function inspectCanonicalWindowsLiveStage({catalogRoot,catalogManifestSha256,profileDir,stateRoot,highWaterPath,stageInput,generation,releaseSha256,windowsPublication}){
 const profileRoot=dirname(dirname(profileDir))
 check(isCanonicalWindowsQualification(stageInput?.installed)&&isCanonicalWindowsQualification(stageInput?.trust)&&
   profileDir===join(profileRoot,'profiles','web')&&stateRoot===join(profileRoot,'.enterprise-update-qualification')&&
   highWaterPath===join(profileRoot,windowsUpdateRevisionDirectory)&&catalogManifestSha256===stageInput.installed.host.manifestSha256,'PAIR_CANONICAL_STOPPED_QUALIFICATION_ONLY')
 const selected=windowsSnapshot({profileRoot,catalogRoot,catalogManifestSha256,stageInput,windowsPublication})
 const baseline=verifyCanonicalWindowsBaseline({catalogRoot,catalogManifestSha256,installed:stageInput.installed})
 const seedBytes=readUpdatePhysical(profileDir,modelsSeedJournal,1024*1024),seed=assertCanonicalFreshSeedCompatibility({profileDir,verified:baseline})
 check(seed&&equal(JSON.parse(seedBytes),seed)&&equal(seed.fullOwners.map(row=>row.name),modelsSeedOrder),'PAIR_CANONICAL_STOPPED_STAGE')
 const r=selected.journal
 check(r?.v.phase==='live-staged'&&r.v.reason===null&&
   equal(r.v.attempt,{generation:r.v.generation,kind:'live-source-only',stopAuthorized:false})&&
   r.v.generation===generation&&r.v.target.releaseSha256===releaseSha256,'PAIR_CANONICAL_STOPPED_LIVE_INTENT')
 const {verified,rows}=canonicalVerifiedStage({profileRoot,stateRoot,stageInput,highWaterPath,catalogRoot,catalogManifestSha256,windowsPublication},r)
 if(rows.changed.length===2)readCanonicalWindowsTargetPackages({catalogRoot,baseline,stage:join(stateRoot,generation),changed:rows.changed})
 check(windowsSnapshot({profileRoot,catalogRoot,catalogManifestSha256,stageInput,windowsPublication}).snapshot.snapshotStamp===selected.snapshot.snapshotStamp&&equal(readUpdatePhysical(profileDir,modelsSeedJournal,1024*1024),seedBytes),'PAIR_CANONICAL_STOPPED_STAGE')
 return Object.freeze({kind:'pair-canonical-windows-live-stage',generation,releaseSha256,intentDigest:r.digest,
   originalSeedSha256:digestIntent(seedBytes),priorCatalogManifestSha256:rows.priorCatalog,targetCatalogManifestSha256:rows.targetCatalog,
   priorRows:Object.freeze(rows.prior.map(Object.freeze)),targetRows:Object.freeze(rows.target.map(Object.freeze)),verified,
   stopAuthorized:false,installAuthorized:false})
}

/** Read-only successor candidate for the original native Windows boot
 * verifier. The parent must independently hold the actual Carrier lease and
 * verify the exact terminal digest; no journal can mint native mutation
 * authority. This helper does not inspect or authorize installed owner bytes.
 * It preserves the original seed journal and never invokes the manager. */
export function inspectCanonicalWindowsColdCandidate({
 catalogRoot,catalogManifestSha256,profileDir,stateRoot,highWaterPath,stageInput,expectedIntentDigest,phase,windowsPublication
}){
 check(isCanonicalWindowsQualification(stageInput?.installed)&&isCanonicalWindowsQualification(stageInput?.trust)&&
   hex(expectedIntentDigest)&&['native-verified','rollback-verified','ready','rolled-back'].includes(phase),'PAIR_CANONICAL_WINDOWS_COLD_SELECTION')
 const home=dirname(dirname(profileDir))
 check(profileDir===join(home,'profiles','web')&&stateRoot===join(home,'.enterprise-update-qualification')&&highWaterPath===join(home,windowsUpdateRevisionDirectory),'PAIR_CANONICAL_WINDOWS_COLD_SELECTION')
 const selectedMetadata=windowsSnapshot({profileRoot:home,catalogRoot,catalogManifestSha256,stageInput,windowsPublication})
 updatePhysicalDirectory(profileDir)
 const baseline=verifyCanonicalWindowsBaseline({catalogRoot,catalogManifestSha256,installed:stageInput.installed})
 const seedBytes=readUpdatePhysical(profileDir,modelsSeedJournal,1024*1024)
 const seedJournal=assertCanonicalFreshSeedCompatibility({profileDir,verified:baseline})
 check(seedJournal!==null&&equal(JSON.parse(seedBytes),seedJournal)&&equal(seedJournal.fullOwners.map(row=>row.name),modelsSeedOrder),'PAIR_CANONICAL_WINDOWS_COLD_SELECTION')
 updatePhysicalDirectory(stateRoot)
 const r=selectedMetadata.journal,a=r?.v.attempt,uuid=x=>typeof x==='string'&&/^[a-f0-9]{8}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{12}$/.test(x)
 check(r?.digest===expectedIntentDigest&&r.v.phase===phase&&exact(a,['generation','kind','binding','closure','priorCatalogManifestSha256','targetCatalogManifestSha256','preservedStamp','priorMetadataStamp','selectedMetadataStamp','selectedProfileStamp','stopAuthorized','installAuthorized'])&&a.kind==='owned-canonical-source-stop'&&
   exact(a.binding,['runNonce','manifestSha256','generation','releaseSha256','priorProfileStamp'])&&uuid(a.binding.runNonce)&&
   exact(a.closure,['kind','participantId','epoch','drainSha256','disposalSha256'])&&uuid(a.closure.epoch)&&uuid(r.v.generation)&&
   a.generation===r.v.generation&&a.binding?.generation===r.v.generation&&a.binding?.releaseSha256===r.v.target.releaseSha256&&
   a.binding?.manifestSha256===catalogManifestSha256&&hex(a.binding?.priorProfileStamp)&&
   a.closure?.kind==='disposed'&&a.closure.participantId==='pair-native-profile'&&hex(a.closure.drainSha256)&&hex(a.closure.disposalSha256)&&
   hex(a.priorMetadataStamp)&&hex(a.selectedMetadataStamp)&&hex(a.selectedProfileStamp)&&hex(a.preservedStamp)&&
   a.stopAuthorized===true&&a.installAuthorized===false,'PAIR_CANONICAL_WINDOWS_COLD_SELECTION')
 const rollback=phase==='rollback-verified'||phase==='rolled-back',historical=phase==='ready'||phase==='rolled-back'
 check(r.v.reason===(rollback?'native-manager-restored-prior':null),'PAIR_CANONICAL_WINDOWS_COLD_SELECTION')
 const high=selectedMetadata.high
 check(equal(high,stageInput.highWater),'PAIR_UPDATE_HIGHWATER_REQUIRED')
 const stage=join(stateRoot,r.v.generation)
 const verified=historical?verifyCanonicalHistoricalStage(stateRoot,r.v.generation,stageInput):verifyLocalPluginObjects({...stageInput,sourceRoot:stage,nowMs:Date.now()})
 check(equal(r.v.source,projection(stageInput.installed))&&equal(r.v.target,projection(high))&&
   equal(r.v.verified,verified)&&verified.releaseSha256===high.releaseSha256,'PAIR_CANONICAL_STOPPED_STAGE')
 inspectWindowsUpdateStagePaths(home,r.v.generation,verified,high)
 const {prior,target,changed,priorCatalog,targetCatalog}=canonicalWindowsRows(stageInput,verified,baseline,catalogManifestSha256)
 check(a.priorCatalogManifestSha256===priorCatalog&&a.targetCatalogManifestSha256===targetCatalog&&priorCatalog!==targetCatalog,'PAIR_CANONICAL_STOPPED_CATALOG')
 const targets=readCanonicalWindowsTargetPackages({catalogRoot,baseline,stage,changed})
 const selected=rollback?baseline.packages:baseline.packages.map(row=>targets.find(next=>next.name===row.name)??row)
 check(windowsSnapshot({profileRoot:home,catalogRoot,catalogManifestSha256,stageInput,windowsPublication}).snapshot.snapshotStamp===selectedMetadata.snapshot.snapshotStamp&&equal(readUpdatePhysical(profileDir,modelsSeedJournal,1024*1024),seedBytes)&&equal(assertCanonicalFreshSeedCompatibility({profileDir,verified:baseline}),seedJournal),'PAIR_CANONICAL_WINDOWS_COLD_SELECTION')
 return Object.freeze({kind:'pair-canonical-windows-cold-candidate',phase,generation:r.v.generation,intentDigest:r.digest,metadataSnapshotStamp:selectedMetadata.snapshot.snapshotStamp,
   releaseSha256:verified.releaseSha256,priorCatalogManifestSha256:priorCatalog,targetCatalogManifestSha256:targetCatalog,
   selectedCatalogSha256:rollback?priorCatalog:targetCatalog,seedCatalogSha256:baseline.catalogSha256,
   rows:Object.freeze((rollback?prior:target).map(Object.freeze)),originalSeedSha256:digestIntent(seedBytes),packages:Object.freeze(selected),selectedProfileStamp:a.selectedProfileStamp,
   selectedMetadataStamp:a.selectedMetadataStamp,preservedStamp:a.preservedStamp,
   // The native observer separately proves these exact known generation
   // paths, not arbitrary user-supplied metadata or an unbounded directory.
   observedPaths:Object.freeze([
     {path:join(home,windowsUpdateAdmissionLeaf),kind:'file'},{path:highWaterPath,kind:'directory'},...selectedMetadata.snapshot.observed.map(name=>({path:join(highWaterPath,name),kind:'file'})),{path:stateRoot,kind:'directory'},
     {path:stage,kind:'directory'},{path:join(stage,'channel.json'),kind:'file'},{path:join(stage,'objects'),kind:'directory'},
     {path:join(stage,'objects','sha256'),kind:'directory'},
     {path:join(stage,'objects','sha256',verified.releaseSha256+'.json'),kind:'file'},
     ...targets.map(row=>({path:row.path,kind:'file'}))
   ].map(Object.freeze)),nativeReady:false,installAuthorized:false,productionQualified:false})
}
