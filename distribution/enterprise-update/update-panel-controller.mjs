/** Fixed-scope, owner-only stage orchestration. No live restart authority. */
import {randomUUID,createHash} from 'node:crypto'
import {openSync,closeSync,fsyncSync,writeFileSync,renameSync} from 'node:fs'
import {join,dirname} from 'node:path'
import {isDeepStrictEqual as same} from 'node:util'
import {planReleaseUpdate,observeUpdateChannel,isAnyMacSourceQualification,isCanonicalWindowsQualification} from './release-contract.mjs'
import {verifyLocalPluginObjects,readUpdatePhysical,updatePhysicalDirectory} from './local-source.mjs'
import {syncIntentDirectory,intentAbsent,digestIntent} from './intent-journal.mjs'
import {stageLivePluginCandidate,inspectLivePluginCandidate,archiveCanonicalCurrentReady} from './startup-update.mjs'
import {requireWindowsUpdateRevisionPublication,windowsUpdateRevisionDirectory} from './windows-update-publication.mjs'
const sha=b=>createHash('sha256').update(b).digest('hex')
const readHigh=(p,meter,writer)=>JSON.parse(writer?writer.inspect(meter).highWater:readUpdatePhysical(dirname(p),'high-water.json',1024*1024,undefined,meter))
const writeHigh=(p,value,expected,meter,windowsPublication,mark=()=>{},expectedSnapshot)=>{const root=updatePhysicalDirectory(dirname(p));if(windowsPublication!==undefined){
 const writer=requireWindowsUpdateRevisionPublication(windowsPublication,root),current=writer.inspect(meter),raw=current.highWater
 if(!same(JSON.parse(raw),expected)||p!==join(root,windowsUpdateRevisionDirectory)||current.snapshotStamp!==expectedSnapshot)throw Error('PAIR_UPDATE_STATE')
 const bytes=Buffer.from(JSON.stringify(value)),published=writer.publish('high-water',bytes,sha(raw),expectedSnapshot,meter)
 mark('high-water-readback')
 if(published.digest!==sha(bytes)||!same(readHigh(p,meter,writer),value))throw Error('PAIR_UPDATE_STATE')
 return
 }if(!same(readHigh(p,meter),expected))throw Error('PAIR_UPDATE_STATE');const tmp=join(root,'.high-water-'+randomUUID()+'.partial'),fd=openSync(tmp,'wx',0o600);try{writeFileSync(fd,JSON.stringify(value));fsyncSync(fd)}finally{closeSync(fd)}if(!same(readHigh(p,meter),expected))throw Error('PAIR_UPDATE_STATE');renameSync(tmp,p);syncIntentDirectory(root)}
const failure=e=>{const code=e?.code??e?.message;return ['PAIR_UPDATE_LOCAL_INCOMPLETE','PAIR_UPDATE_INCOMPLETE'].includes(code)?'sync-incomplete':['PAIR_UPDATE_SIGNATURE','PAIR_UPDATE_TRUST','PAIR_UPDATE_RELEASE_PIN','PAIR_UPDATE_LOCAL_PIN','PAIR_UPDATE_LOCAL_ROSTER','PAIR_UPDATE_SCHEMA','PAIR_UPDATE_PARSE','PAIR_UPDATE_SCOPE'].includes(code)?'verification-failed':['PAIR_UPDATE_ROLLBACK','PAIR_UPDATE_EQUIVOCATION','PAIR_UPDATE_TIME'].includes(code)?'stale-feed':'unavailable'}
// Closed qualification diagnostics. Nothing in this projection grants a
// stage, native owner, restart or install. Unknown errors never expose text.
const metadataDiagnosticSteps=new Set(['source-dir','prior-high-water-read','channel-read','channel-auth','high-water-publish','high-water-readback','release-read','release-plan','channel-recheck'])
const metadataDiagnosticCodes=new Set([
 'PAIR_UPDATE_CATALOG','PAIR_UPDATE_COMPATIBILITY','PAIR_UPDATE_COMPONENT_SET','PAIR_UPDATE_EQUIVOCATION','PAIR_UPDATE_HIGHWATER_REQUIRED','PAIR_UPDATE_HOST_ADMISSION_REQUIRED',
 'PAIR_UPDATE_INCOMPLETE','PAIR_UPDATE_LOCAL_INCOMPLETE','PAIR_UPDATE_LOCAL_IO','PAIR_UPDATE_LOCAL_PATH','PAIR_UPDATE_LOCAL_PIN','PAIR_UPDATE_LOCAL_ROSTER','PAIR_UPDATE_PARSE',
 'PAIR_UPDATE_RELEASE_PIN','PAIR_UPDATE_ROLLBACK','PAIR_UPDATE_SCHEMA','PAIR_UPDATE_SCOPE','PAIR_UPDATE_SIGNATURE','PAIR_UPDATE_SOURCE','PAIR_UPDATE_STARTUP_CONFLICT','PAIR_UPDATE_STATE','PAIR_UPDATE_TIME','PAIR_UPDATE_TRUST','PAIR_UPDATE_VERSION',
 'PAIR_UPDATE_WIN_ACL','PAIR_UPDATE_WIN_ACL_CHANGED','PAIR_UPDATE_WIN_ACL_CLOSE','PAIR_UPDATE_WIN_BACKUP_CHANGED','PAIR_UPDATE_WIN_BACKUP_RETIRE','PAIR_UPDATE_WIN_CLOSE_UNKNOWN','PAIR_UPDATE_WIN_FILE_FLUSH',
 'PAIR_UPDATE_WIN_FINAL_PATH','PAIR_UPDATE_WIN_HANDLE_INFO','PAIR_UPDATE_WIN_IDENTITY_CHANGED','PAIR_UPDATE_WIN_METADATA','PAIR_UPDATE_WIN_NATIVE_DEPENDENCY','PAIR_UPDATE_WIN_NATIVE_OPEN','PAIR_UPDATE_WIN_NATIVE_PUBLICATION',
 'PAIR_UPDATE_WIN_OWNER_REQUIRED','PAIR_UPDATE_WIN_PATH_UNQUALIFIED','PAIR_UPDATE_WIN_PLATFORM_UNQUALIFIED','PAIR_UPDATE_WIN_PUBLICATION_UNKNOWN','PAIR_UPDATE_WIN_PUBLISHED_CHANGED','PAIR_UPDATE_WIN_REVISION_INVALID','PAIR_UPDATE_WIN_REVISION_ORIGIN','PAIR_UPDATE_WIN_REVISION_LIMIT','PAIR_UPDATE_WIN_STAGE_CHANGED','PAIR_UPDATE_WIN_VOLUME'])
const metadataNativePhases=new Set(['admit-parent','compare-prior','stage-file','replace-file','move-new','final-file-flush','verify-old-backup','read-published','retire-exact-backup','finish','revision-publication'])
export function qualificationMetadataDiagnostic(step,error){
 if(!metadataDiagnosticSteps.has(step))return undefined
 const code=error?.code??error?.message,native=metadataDiagnosticCodes.has(code)&&code.startsWith('PAIR_UPDATE_WIN_')
 return {step,code:metadataDiagnosticCodes.has(code)?code:'unclassified',
  ...(native&&metadataNativePhases.has(error?.phase)?{nativePhase:error.phase}:{}),
  ...(native&&metadataDiagnosticCodes.has(error?.causeCode)?{nativeCauseCode:error.causeCode}:{}),
  ...(native&&Number.isInteger(error?.win32Error)&&error.win32Error>=0&&error.win32Error<=0xffffffff?{win32Error:error.win32Error}:{})}
}
export function metadataNoticeFailure(step,error,windows){
 const diagnostic=windows?qualificationMetadataDiagnostic(step,error):undefined
 return {phase:failure(error),sourceReady:false,...diagnostic?{qualificationMetadataDiagnostic:diagnostic}:{}}
}
/** Counts actual completed bounded descriptor reads and attempts (including
 * absent targets), not network traffic, bytes written, or progress percent. */
function measured(operation){
 const start=performance.now(),io={metadataAttempts:0,metadataReads:0,metadataBytes:0,archiveAttempts:0,archiveReads:0,archiveBytes:0}
 const meter=(kind,event,bytes)=>{if(event==='attempt')io[kind+'Attempts']++;else{io[kind+'Reads']++;io[kind+'Bytes']+=bytes}}
 const result=operation(meter)
 return {...result,readMetrics:{...io,elapsedMs:Math.round((performance.now()-start)*1000)/1000}}
}
export function createUpdatePanelController({sourceRoot,stateRoot,highWaterPath,trust,installed,terminalReady,verifiedCurrent,assertInstalledCurrent,windowsPublication,windowsMetadataBinding}){
 const windows=isCanonicalWindowsQualification(installed),profileRoot=dirname(stateRoot)
 if(windows){
  if(!isCanonicalWindowsQualification(trust)||!windowsMetadataBinding||terminalReady||verifiedCurrent||stateRoot!==join(profileRoot,'.enterprise-update-qualification')||
     highWaterPath!==join(profileRoot,windowsUpdateRevisionDirectory)||typeof assertInstalledCurrent!=='function'||!assertInstalledCurrent())throw Error('PAIR_UPDATE_WIN_OWNER_REQUIRED')
  requireWindowsUpdateRevisionPublication(windowsPublication,profileRoot,windowsMetadataBinding);windowsPublication.inspect()
 }else if(windowsPublication!==undefined||!isAnyMacSourceQualification(installed)||!isAnyMacSourceQualification(trust))throw Error('qualified Mac source only')

 if(terminalReady){
  if(!verifiedCurrent||verifiedCurrent.selection.intentDigest!==terminalReady.proof.intentDigest||!same(verifiedCurrent.installed,installed)||!same(trust,terminalReady.proof.stageInput.trust)||typeof assertInstalledCurrent!=='function'||!assertInstalledCurrent())throw Error('PAIR_CANONICAL_CURRENT_READY')
 }
 const lastInstalled=verifiedCurrent?{lastResult:verifiedCurrent.selection.phase,installedComponents:verifiedCurrent.selection.rows.map(({id,version})=>({id,version})),lastChanged:{id:'@pair/meeting-notes',version:verifiedCurrent.selection.meetingVersion}}:{}
 const base={...lastInstalled,...terminalReady?{preparationOnly:true}:{},currentVersion:installed.releaseVersion,sourceLabel:'SharePoint 同步目录（验收环境）',qualificationOnly:true,restartEligible:false,installedChanged:false,nativeHealthConfirmed:false,installAuthorized:false}
 let snapshot={...base,phase:verifiedCurrent?(verifiedCurrent.selection.phase==='ready'?'current':'rolled-back'):'idle',sourceReady:false},plan=null,stageObserved=false
 // One preflight for every owner operation. Physical/journal conflicts are
 // local blocked state, never feed failures or an available plan. No repair.
 function blocked(reason){plan=null;return snapshot={...(reason==='installed-closure-changed'?{qualificationOnly:true,installAuthorized:false,restartEligible:false}:base),phase:'blocked',reason,sourceReady:false}}
 const readMeta=(root,rel,wanted,meter)=>readUpdatePhysical(root,rel,1024*1024,wanted,meter)
 function metadata(root,meter,advance,mark=()=>{}){
  mark('prior-high-water-read')
  const priorSnapshot=windows?windowsPublication.inspect(meter):null
  const old=priorSnapshot?JSON.parse(priorSnapshot.highWater):readHigh(highWaterPath,meter,windowsPublication)
  mark('channel-read')
  const channelEnvelope=readMeta(root,'channel.json',undefined,meter)
  mark('channel-auth')
  const obs=observeUpdateChannel({channelEnvelope,trust,installed,highWater:old,nowMs:Date.now()})
  // As before, authenticate/advance the monotonic observation before reading
  // release or artifacts. An incomplete newer feed must not admit a rollback.
  if(advance&&!same(old,obs.proposedHighWater)){mark('high-water-publish');if(terminalReady)archiveCanonicalCurrentReady(terminalReady,meter);writeHigh(highWaterPath,obs.proposedHighWater,old,meter,windowsPublication,mark,priorSnapshot?.snapshotStamp)}
  mark('high-water-readback')
  const highWater=readHigh(highWaterPath,meter,windowsPublication)
  if(!same(highWater,obs.proposedHighWater))throw Error('PAIR_UPDATE_STATE')
  mark('release-read')
  const releaseEnvelope=readMeta(root,obs.releaseObjectPath,{bytes:obs.releaseBytes,sha256:obs.releaseSha256},meter)
  mark('release-plan')
  const p=planReleaseUpdate({channelEnvelope,releaseEnvelope,installed,trust,highWater,nowMs:Date.now()})
  mark('channel-recheck')
  if(sha(readMeta(root,'channel.json',undefined,meter))!==sha(channelEnvelope))throw Error('PAIR_UPDATE_LOCAL_PIN')
  return {p,input:{sourceRoot:root,trust,installed,highWater,...windows?{windowsMetadataBinding}:{}}}
 }
 const descriptions=p=>p.downloads.map(r=>({id:r.id,oldVersion:installed.components.find(x=>x.id===r.id)?.version,version:r.version,bytes:r.artifact.bytes}))
 const releaseFields=p=>{const changed=descriptions(p);return {releaseIdentity:p.releaseSha256,releaseVersion:p.releaseVersion,metadataVerified:true,notes:p.notes,changed,totalBytes:changed.reduce((n,r)=>n+r.bytes,0)}}
 function expectedStage(p){return {releaseSha256:p.releaseSha256,source:p.source,verifiedChanged:p.downloads.map(r=>({id:r.id,version:r.version,bytes:r.artifact.bytes,artifactSha256:r.artifact.sha256,memberRosterSha256:r.manifestSha256})),changedArtifactBytesVerified:true,unchangedInstalledBytesVerified:false,nativeReady:false,installAuthorized:false,activationAuthorized:false}}
 function observeState(metadataOnly=false,meter){
  let prior;try{if((terminalReady||windows)&&!assertInstalledCurrent())return blocked('installed-closure-changed');if(windows)requireWindowsUpdateRevisionPublication(windowsPublication,profileRoot,windowsMetadataBinding);prior=inspectLivePluginCandidate(stateRoot,meter,windowsPublication)}catch{return blocked('local-intent-invalid')}
  if(!prior){if(terminalReady||stageObserved||snapshot.phase==='staged')return blocked('local-intent-missing');return null}
  if(prior.phase!=='live-staged'){
   if(terminalReady&&prior.phase===verifiedCurrent.selection.phase&&prior.generation===verifiedCurrent.selection.generation&&digestIntent(readUpdatePhysical(stateRoot,'intent.json',1024*1024,undefined,meter))===verifiedCurrent.selection.intentDigest)return null
   return blocked('existing-intent')
  }
  plan=null
  stageObserved=true
  try{
   if(!same(prior.attempt,{generation:prior.generation,kind:terminalReady?'live-source-only-next-unqualified':'live-source-only',stopAuthorized:false})||prior.reason!==null)throw Error('invalid staged intent')
   const stage=join(stateRoot,prior.generation),{p,input}=metadata(stage,meter,false)
   if(p.kind!=='plugin-update'||!same(prior.source,p.source)||!same(prior.target,{sequence:input.highWater.sequence,releaseSha256:input.highWater.releaseSha256})||!same(prior.verified,expectedStage(p)))throw Error('invalid staged intent')
   if(metadataOnly)return snapshot={...base,...releaseFields(p),phase:'staged-unverified',sourceReady:false,generation:prior.generation,pending:true,stageVerified:false}
   const verified=verifyLocalPluginObjects({...input,nowMs:Date.now(),readMeter:meter})
   if(!same(verified,prior.verified))throw Error('invalid staged intent')
   return snapshot={...base,...releaseFields(p),phase:'staged',sourceReady:true,generation:prior.generation,pending:true,stageVerified:true}
  }catch{return blocked('stage-invalid')}
 }
 function status(){return observeState()??snapshot}
 function selectedMetadata(meter,mark=()=>{}){
  mark('source-dir')
  updatePhysicalDirectory(sourceRoot)
  mark('channel-read')
  if(intentAbsent(join(sourceRoot,'channel.json')))return null
  return metadata(sourceRoot,meter,true,mark)
 }
 function noFeed(){plan=null;return snapshot={...base,phase:'no-feed',sourceReady:false}}
 function metadataResult(p){plan=null;return snapshot={...base,phase:p.kind==='current'?'current':'unsupported',sourceReady:false,notes:p.notes,metadataVerified:true}}
 // Read only signed metadata from source (and, if already staged, signed stage
 // metadata). Never invoke archive verification, publication or stage on poll.
 function notice(){return measured(meter=>{
  const prior=observeState(true,meter);if(prior)return prior
  let step
  try{
   const meta=selectedMetadata(meter,value=>{step=value});step=undefined;if(!meta)return noFeed()
   const {p,input}=meta
   if(p.kind!=='plugin-update')return metadataResult(p)
   const local=observeState(true,meter);if(local)return local
   if(plan&&snapshot.phase==='available'&&plan.v.releaseSha256===p.releaseSha256&&same(plan.input.highWater,input.highWater))return {...snapshot,sourceReady:false,metadataOnly:true}
   plan=null
   return snapshot={...base,...releaseFields(p),phase:'detected',sourceReady:false,stageVerified:false}
  }catch(e){plan=null;return snapshot={...base,...metadataNoticeFailure(step,e,windows)}}
 })}
 function check(meter,expectedIdentity){
  const prior=observeState(false,meter);if(prior)return prior
  plan=null
  try{
   const meta=selectedMetadata(meter);if(!meta)return noFeed()
   const {p,input}=meta
   if(p.kind!=='plugin-update')return metadataResult(p)
   if(expectedIdentity!==undefined&&expectedIdentity!==p.releaseSha256)return snapshot={...base,...releaseFields(p),phase:'stale-plan',sourceReady:false}
   const v=verifyLocalPluginObjects({...input,nowMs:Date.now(),readMeter:meter});if(v.releaseSha256!==p.releaseSha256)throw Error('PAIR_UPDATE_LOCAL_PIN')
   const state=observeState(false,meter);if(state)return state
   const id=sha(JSON.stringify({generation:randomUUID(),releaseSha256:v.releaseSha256,highWater:input.highWater,source:p.source}));plan={id,input,v};return snapshot={...base,...releaseFields(p),phase:'available',sourceReady:true,planId:id}
  }catch(e){return snapshot={...base,phase:failure(e),sourceReady:false}}
 }
 function prepare(id,meter){
  const prior=observeState(false,meter);if(prior)return prior
  if(!plan||plan.id!==id||snapshot.phase!=='available')return {...base,phase:'stale-plan',sourceReady:false}
  const found=plan;plan=null
  try{
   const verified=verifyLocalPluginObjects({...found.input,highWater:readHigh(highWaterPath,meter,windowsPublication),nowMs:Date.now(),readMeter:meter});if(!same(verified,found.v))throw Error('PAIR_UPDATE_LOCAL_PIN')
   const result=stageLivePluginCandidate({stateRoot,stageInput:{...found.input,readMeter:meter},highWaterPath,generation:randomUUID(),...terminalReady?{terminalReady}:{},windowsPublication})
   stageObserved=true;snapshot={...snapshot,phase:'staged',pending:true,stageVerified:true,restartEligible:false,generation:result.generation};delete snapshot.planId;return snapshot
  }catch(e){return observeState(false,meter)??(snapshot={...base,phase:failure(e),sourceReady:false})}
 }
 // One explicit, exact-release click. Read/check then prepare using the same
 // original plan and journal. No stop or native mutation action exists here.
 function prepareDetected(releaseIdentity){return measured(meter=>{
  const checked=check(meter,releaseIdentity)
  return checked.phase==='available'&&checked.releaseIdentity===releaseIdentity?prepare(checked.planId,meter):checked
 })}
 return {status,check:()=>check(),prepare:id=>prepare(id),notice,prepareDetected}
}
