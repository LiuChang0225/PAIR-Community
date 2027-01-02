// Real native UI observation. Only synthetic local meeting/session data,
// original browser controls for Prepare/Restart, no model/send or test relay.
import assert from 'node:assert/strict'
import {pollStandardKbStatus,standardReasons,readGlobalManagerState} from './kb-gate-observer.mjs'
import {createHash,randomUUID} from 'node:crypto'
import {lstatSync,readFileSync,readdirSync,realpathSync,openSync,closeSync,fstatSync,readSync,constants} from 'node:fs'
import {execFileSync} from 'node:child_process'
import {fileURLToPath} from 'node:url'
import {join} from 'node:path'
import {qualificationMetadataDiagnostic} from '../../distribution/enterprise-update/update-panel-controller.mjs'
import {createQualificationNativeDrainTrace} from '../../distribution/enterprise-update/native-admission.mjs'

const sha=b=>createHash('sha256').update(b).digest('hex')
const uuid=x=>typeof x==='string'&&/^[a-f0-9]{8}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{12}$/.test(x)
// Ordinary native SessionController.createMinted uses session-randomUUID().
// Do not confuse that owner identity with a Meeting or update grant UUID.
export const nativeSessionId=x=>typeof x==='string'&&/^session-[a-f0-9]{8}-[a-f0-9]{4}-4[a-f0-9]{3}-[89ab][a-f0-9]{3}-[a-f0-9]{12}$/.test(x)
// Native Pi uses session/prompt, and the alternate source session uses
// session/submitText. Count admission attempts at transport irrespective of
// success; primary byte equality alone misses a refused/replayed prompt.
const sendEndpoints=new Set(['session/prompt','session/submitText','session/send','session/sendMessage','session/followup','session/submitProviderPreviewText'])
export function isNativeSendEndpoint(endpoint){
 return typeof endpoint==='string'&&sendEndpoints.has(endpoint.startsWith('/api/')?endpoint.slice('/api/'.length):endpoint)
}
export function createNativeSendObserver(){
 let count=0
 const observe=(...endpoints)=>{if(!endpoints.some(isNativeSendEndpoint))return false;count++;return true}
 return Object.freeze({
  http(path){return typeof path==='string'&&path.startsWith('/api/')&&observe(path)},
  frame(frame){return observe(frame?.endpoint,frame?.method)},
  count:()=>count
 })
}
const sleep=ms=>new Promise(r=>setTimeout(r,ms))
export async function until(f,ms,label){
 const end=performance.now()+ms
 do{const x=await f();if(x)return x;await sleep(80)}while(performance.now()<end)
 throw Error('Native browser deadline: '+label)
}
// Closed read-only observation of the existing original Carrier IPC.
// A real reversible refusal is terminal for this one attempt, not an eight
// minute missing-completion timeout and never an install/change receipt.
const postStopHandoffStages=['post-stop-enter','stopped-authority-consumed','native-profile-lock','prior-installed-verified','applying','native-mutated','native-verified','rollback-verified','cold-start','cold-ready','terminal-verified','successor-ready-sent','post-stop-blocked','post-stop-unknown']
const carrierHandoffStages=['request-observed','live-stage-verified','adapters-prepared','binding-ready','handoff-stop-requested','live-refused',...postStopHandoffStages]
const carrierRefusalReasons=['unsupported-participant','admission-drain-failed']
export function createCarrierUpdateHandoffObservation(){
 const stages=[],drain=[],acceptDrain=createQualificationNativeDrainTrace({parentOutcomes:true});let refusal,claim,unknown,stopped=false,postStopOutcome
 return Object.freeze({
  accept(message){
   if(message?.type==='pair-carrier-update-handoff-stage'&&Object.keys(message).sort().join('|')==='elapsedMs|phase|type'&&carrierHandoffStages.includes(message.phase)&&(!postStopHandoffStages.includes(message.phase)||stopped)&&Number.isSafeInteger(message.elapsedMs)&&message.elapsedMs>=0&&message.elapsedMs<=20*60_000&&stages.length<carrierHandoffStages.length&&!stages.some(x=>x.phase===message.phase)&&(!stages.length||message.elapsedMs>=stages.at(-1).elapsedMs)){
    stages.push({phase:message.phase,elapsedMs:message.elapsedMs});if(stopped&&['post-stop-blocked','post-stop-unknown'].includes(message.phase)&&!postStopOutcome)postStopOutcome=message.phase;return true
   }
   if(message?.type==='pair-carrier-update-handoff-claim'&&Object.keys(message).sort().join('|')==='elapsedMs|phase|type'&&['owner-refused','expired','canonical-scope-refused','accepted'].includes(message.phase)&&Number.isSafeInteger(message.elapsedMs)&&message.elapsedMs>=0&&message.elapsedMs<=20*60_000&&claim===undefined){claim={phase:message.phase,elapsedMs:message.elapsedMs};return true}
   if(message?.type==='pair-carrier-update-handoff-drain'&&Object.keys(message).sort().join('|')==='diagnostic|type'){
    const diagnostic=acceptDrain(message.diagnostic)
    if(diagnostic){drain.push(diagnostic);if(diagnostic.phase==='stopped'&&diagnostic.kind==='owned-native-update-stopped-qualification')stopped=true;if(claim?.phase==='accepted'&&diagnostic.phase==='stop-result'&&diagnostic.kind==='unknown'&&diagnostic.reason==='native-dispose-unconfirmed')unknown=diagnostic.reason;return true}
   }
   if(message?.type==='pair-carrier-update-refused'&&Object.keys(message).sort().join('|')==='reason|type'&&carrierRefusalReasons.includes(message.reason)&&refusal===undefined){refusal=message.reason;return true}
   return false
  },
  result(){if(refusal)throw Error('Native Carrier reversible refusal: '+refusal);if(unknown)throw Error('Native Carrier stop unknown: '+unknown);if(postStopOutcome)throw Error(postStopOutcome==='post-stop-blocked'?'Native Carrier post-stop blocked':'Native Carrier post-stop unknown')},
  lastDrain(){return drain.at(-1)},snapshot(){return {stages:stages.slice(),claim:claim??null,refusal:refusal??null,drain:drain.slice()}}
 })
}
export const sameOriginDraftScope=(original,current)=>original===current?'same-origin-required':'unverified-different-origin'
const physicalBytes=(p,limit)=>{
 const s=lstatSync(p);assert(s.isFile()&&!s.isSymbolicLink()&&realpathSync(p)===p&&s.size<=limit)
 return readFileSync(p)
}
const physicalDirectory=p=>assert(lstatSync(p).isDirectory()&&!lstatSync(p).isSymbolicLink()&&realpathSync(p)===p)
export function meetingWitness(profile,id){
 assert(uuid(id));const dir=join(profile,'pair','meetings');physicalDirectory(dir);physicalDirectory(join(dir,id))
 const pcm=physicalBytes(join(dir,id,'0.pcm'),3200);assert.equal(pcm.length,3200);assert(pcm.every(x=>x===0))
 return {metadataSha256:sha(physicalBytes(join(dir,id+'.json'),1024*1024)),pcmSha256:sha(pcm),pcmBytes:pcm.length}
}
function sessionRawWitness(profile,id){
 assert(nativeSessionId(id));const root=join(profile,'sessions');physicalDirectory(root)
 const projects=readdirSync(root,{withFileTypes:true});assert(projects.length<=128)
 const matches=[]
 for(const d of projects){
  if(!d.isDirectory())continue
  const project=join(root,d.name);physicalDirectory(project)
  const dir=join(project,id)
  if(!readdirSync(project).includes(id))continue
  physicalDirectory(dir)
  for(const n of readdirSync(dir))if(/^session\.v[1-9][0-9]*\.jsonl(?:\.zstd)?$/.test(n)){
   const path=join(dir,n),before=lstatSync(path,{bigint:true})
   assert(before.isFile()&&!before.isSymbolicLink()&&before.nlink===1n&&realpathSync(path)===path&&before.size>0n&&before.size<=16n*1024n*1024n)
   const same=s=>['dev','ino','size','mtimeNs','ctimeNs','mode','nlink'].every(k=>s[k]===before[k])
   const stable=s=>{if(!same(s))throw Object.assign(Error('Native session sample changed'),{code:'PAIR_FIXTURE_SESSION_SAMPLE_CHANGED'})}
   const fd=openSync(path,constants.O_RDONLY|(process.platform==='win32'?0:constants.O_NOFOLLOW??0))
   let bytes
   try{stable(fstatSync(fd,{bigint:true}));bytes=Buffer.alloc(Number(before.size))
    let offset=0;while(offset<bytes.length){const n=readSync(fd,bytes,offset,bytes.length-offset,null);if(!n)throw Object.assign(Error('Native session sample changed'),{code:'PAIR_FIXTURE_SESSION_SAMPLE_CHANGED'});offset+=n}
    stable(fstatSync(fd,{bigint:true}));stable(lstatSync(path,{bigint:true}));assert(realpathSync(path)===path)
   }finally{closeSync(fd)}
   matches.push({witness:{name:n,sha256:sha(bytes),bytes:bytes.length},raw:bytes})
  }
 }
 assert.equal(matches.length,1,'Actual native original primary session must already exist')
 return matches[0]
}
export function sessionWitness(profile,id){return sessionRawWitness(profile,id).witness}
const decoder=fileURLToPath(new URL('./native-session-witness-decoder.mjs',import.meta.url))
export function nativeSessionCommitObservation(nativeSourceRoot,id,accepted,sample){
 try{
  const out=execFileSync(process.execPath,['--experimental-transform-types',decoder,nativeSourceRoot,sample.witness.name,id,String(accepted.seq),accepted.title],
   {input:sample.raw,encoding:'utf8',maxBuffer:4096,timeout:5000,windowsHide:true,stdio:['pipe','pipe','ignore']})
  const value=JSON.parse(out)
  assert(['pending','committed','resume-marker','wrong-rename','extra-after-rename','unqualified'].includes(value.state)&&Number.isSafeInteger(value.events)&&value.events>=0&&value.events<=4096)
  return {state:value.state,events:value.events,...['workspace-root','title','other'].includes(value.suffix)?{suffix:value.suffix}:{}}
 }catch{return {state:'unqualified',events:0}}
}
export function committedSessionWitness(profile,id,accepted,nativeSourceRoot){
 const sample=sessionRawWitness(profile,id),proof=nativeSessionCommitObservation(nativeSourceRoot,id,accepted,sample)
 return {sample,proof}
}
export function retainedSessionObservation(profile,id,baseline,nativeSourceRoot){
 try{
  const actual=sessionRawWitness(profile,id)
  if(actual.witness.name===baseline.sample.witness.name&&actual.witness.bytes===baseline.sample.witness.bytes&&actual.witness.sha256===baseline.sample.witness.sha256&&actual.raw.equals(baseline.sample.raw))return {exact:true}
  const prefix=actual.raw.length>baseline.sample.raw.length&&actual.raw.subarray(0,baseline.sample.raw.length).equals(baseline.sample.raw)
  const difference=actual.witness.name!==baseline.sample.witness.name?'generation':prefix?'prefix-extended':actual.raw.length===baseline.sample.raw.length?'same-size-bytes':'size'
  const proof=nativeSessionCommitObservation(nativeSourceRoot,id,baseline.accepted,actual)
  return {exact:false,difference,decoded:proof.state,...proof.suffix?{suffix:proof.suffix}:{}}
 }catch{return {exact:false,difference:'unqualified'}}
}
// The ordinary legacy Session restore constructor appends one untagged
// session/end-seed event when title was last. This is not a second baseline:
// original raw bytes are retained and the only possible extension is decoded
// strictly from that exact prefix, after a real selected activate follow.
export function observeSelectedResumeMarker(profile,id,baseline,nativeSourceRoot){
 try{
  const actual=sessionRawWitness(profile,id),prior=baseline.sample
  if(actual.witness.name!==prior.witness.name)return {state:'invalid',difference:'generation'}
  if(actual.raw.equals(prior.raw))return {state:'pending'}
  if(actual.raw.length<=prior.raw.length||!actual.raw.subarray(0,prior.raw.length).equals(prior.raw))return {state:'invalid',difference:'changed-prefix'}
  const proof=nativeSessionCommitObservation(nativeSourceRoot,id,baseline.accepted,actual)
  if(proof.state==='resume-marker')return {state:'confirmed',sample:actual}
  return {state:'invalid',difference:'prefix-extended',decoded:proof.state,...proof.suffix?{suffix:proof.suffix}:{}}
 }catch(e){return e?.code==='PAIR_FIXTURE_SESSION_SAMPLE_CHANGED'?{state:'pending'}:{state:'invalid',difference:'unqualified'}}
}
export function retainedSelectedResume(profile,id,baseline,resume,nativeSourceRoot){
 const observed=observeSelectedResumeMarker(profile,id,baseline,nativeSourceRoot)
 if(observed.state!=='confirmed')return {exact:false,state:observed.state}
 return {exact:observed.sample.witness.name===resume.witness.name&&observed.sample.raw.equals(resume.raw)}
}
function demandRetainedSession(profile,id,baseline,nativeSourceRoot,role,stage='retained'){
 const result=retainedSessionObservation(profile,id,baseline,nativeSourceRoot)
 if(!result.exact){console.error('PAIR native retained session '+JSON.stringify({role,stage,...result}));throw Error('Native post-click evidence: '+stage+'-'+role)}
}
export function observedPanelValue(path,value){
 // Never persist cookie, grant, raw request/response, browser URL or token.
 const incoming=value.qualificationMetadataDiagnostic
 const diagnostic=incoming&&qualificationMetadataDiagnostic(incoming.step,{code:incoming.code,phase:incoming.nativePhase,causeCode:incoming.nativeCauseCode,win32Error:incoming.win32Error})
 const metrics=Object.fromEntries(['metadataAttempts','metadataReads','metadataBytes','archiveAttempts','archiveReads','archiveBytes','elapsedMs'].flatMap(key=>{
  const n=value.readMetrics?.[key]
  return typeof n==='number'&&Number.isFinite(n)&&n>=0&&n<=Number.MAX_SAFE_INTEGER&&(key==='elapsedMs'||Number.isSafeInteger(n))?[[key,n]]:[]
 }))
 const action=path.slice(path.lastIndexOf('/')+1),arm=action==='handoff-arm'&&value.phase==='armed'&&uuid(value.grant?.attemptId)&&uuid(value.grant?.stageGeneration)&&releaseDigest(value.grant?.releaseIdentity)?value.grant:undefined
 return {action,phase:value.phase,releaseIdentity:action==='handoff-arm'?arm?.releaseIdentity:value.releaseIdentity,generation:value.generation,
  attemptId:action==='handoff-arm'?arm?.attemptId:value.attemptId,stageGeneration:action==='handoff-arm'?arm?.stageGeneration:value.stageGeneration,carrierGeneration:value.carrierGeneration,
  metadataVerified:value.metadataVerified,stageVerified:value.stageVerified,plannedHandoffQualification:value.plannedHandoffQualification,
  ...typeof value.nativeOwnerRosterReady==='boolean'?{nativeOwnerRosterReady:value.nativeOwnerRosterReady}:{},...typeof value.nativeKbOwnerMissing==='boolean'?{nativeKbOwnerMissing:value.nativeKbOwnerMissing}:{},
  ended:value.ended,finalReadEligible:value.finalReadEligible,finalReadAccepted:value.finalReadAccepted,successorQualification:value.successorQualification,
  installAuthorized:value.installAuthorized,changed:value.changed?.map(({id,version,oldVersion,bytes})=>({id,version,oldVersion,bytes})),
  totalBytes:value.totalBytes,...diagnostic?{qualificationMetadataDiagnostic:diagnostic}:{},...Object.keys(metrics).length?{readMetrics:metrics}:{}}
}
export function assertObservedHandoff({events,fixture,scenario}) {
 const registered=events.find(x=>x.action==='notice'&&x.phase==='detected'&&x.releaseIdentity===fixture.releaseIdentity)
 assert(registered?.metadataVerified===true,'Actual native update notice missing')
 const staged=events.find(x=>x.action==='prepare-detected'&&x.phase==='staged'&&x.releaseIdentity===fixture.releaseIdentity)
 assert(staged?.stageVerified===true&&staged.plannedHandoffQualification===true&&uuid(staged.generation))
 const changes=(fixture.changes??[{prior:fixture.prior,target:fixture.target}]).map(({prior,target})=>({id:target.id,version:target.version,oldVersion:prior.version,bytes:target.artifact.bytes}))
 assert.deepEqual(staged.changed,changes);assert.equal(staged.totalBytes,changes.reduce((n,row)=>n+row.bytes,0));assert.equal(staged.installAuthorized,false)
 assert.equal(events.filter(x=>x.action==='handoff-start'&&x.phase==='starting').length,1,'One actual panel restart only')
 const finalizing=events.filter(x=>x.action==='handoff-status'&&x.phase==='finalizing'&&x.ended===true&&x.finalReadEligible===true&&x.installAuthorized===false)
 assert.equal(finalizing.length,1,'One actual late final-read readiness required')
 const terminal=events.filter(x=>x.action==='handoff-status'&&x.phase==='terminal'&&x.ended===true&&x.finalReadAccepted===true&&x.successorQualification===true)
 assert.equal(terminal.length,1,'One actual native final-read/closed owner receipt required')
 const expected=scenario==='rollback'?'rolled-back':'ready'
 const arms=events.filter(x=>x.action==='handoff-arm'&&x.phase==='armed'),successors=events.filter(x=>x.action==='handoff-successor-status')
 assert.equal(arms.length,1);const arm=arms[0]
 assert(uuid(arm.attemptId)&&arm.stageGeneration===staged.generation&&arm.releaseIdentity===fixture.releaseIdentity)
 assert.equal(successors.length,1);const successor=successors[0]
 assert(successor.phase===expected&&successor.attemptId===arm.attemptId&&successor.stageGeneration===staged.generation&&successor.releaseIdentity===fixture.releaseIdentity&&uuid(successor.carrierGeneration)&&successor.installAuthorized===false)
 // Only the three read-only arm correlation fields are retained, never the
 // grant or its stream/peer authority. The successor must match all three.
 return {phase:expected,generation:staged.generation,attemptId:successor.attemptId,carrierGeneration:successor.carrierGeneration,
  changedBytes:staged.totalBytes,finalReadAccepted:true}
}

// Read-only bounded wire census. Track actual active native stream identities
// in memory; report only fixed endpoint categories/counts and booleans.
const handoffInitial=Object.freeze({'session/control':'baseline','session/follow':'snapshot','remoteAccess/follow':'baseline','pluginEvents/follow':'baseline','account/watch':'snapshot','connectorAccounts/watch':'item','sessionStatus/follow':'baseline','terminal/watch':'item','job/list':'rows','workspace/follow':'baseline','deviceHub/presence':'item','$events':'ready'})
const handoffEndpoints=Object.keys(handoffInitial)
const optionalWatches=['terminal/watch','job/list'],finalEndpoints=['workspace/follow','deviceHub/presence','$events']
const streamKey=x=>(typeof x==='string'&&x.length>0&&x.length<=128)||(Number.isSafeInteger(x)&&x>=0)
export function createNativeHandoffWireObservation(){
 const muxes=new Map();let overflow=false,seal
 const grantKey=grant=>grant&&uuid(grant.attemptId)&&uuid(grant.profileId)&&uuid(grant.stageGeneration)&&uuid(grant.clientId)&&typeof grant.releaseIdentity==='string'&&/^[a-f0-9]{64}$/.test(grant.releaseIdentity)&&grant.clientId===seal?.clientId&&Array.isArray(grant.streams)&&grant.streams.length===seal.roster.size&&new Set(grant.streams.map(x=>x.id)).size===seal.roster.size&&grant.streams.every(x=>seal.roster.get(x.id)===x.endpoint)?JSON.stringify([grant.attemptId,grant.profileId,grant.stageGeneration,grant.releaseIdentity,grant.clientId]):null
 return Object.freeze({
  open(epoch){if(muxes.size>=8||muxes.has(epoch)){overflow=true;return}muxes.set(epoch,new Map())},
  close(epoch){if(seal?.epoch===epoch){seal.closed=true;if(seal.remaining.size)seal.invalid=true}muxes.delete(epoch)},
  frame(epoch,direction,f){
   const rows=muxes.get(epoch)
   if(!rows||!f||!streamKey(f.streamId))return
   if(direction==='out'&&f.type==='open'){
    if(seal?.epoch===epoch)seal.invalid=true
    if(rows.size>=128||rows.has(f.streamId)){overflow=true;return}
    const endpoint=Object.hasOwn(handoffInitial,f.endpoint)?f.endpoint:'unexpected'
    const address=endpoint==='session/follow'?f.payload?.args?.request?.address?.sessionId:undefined
    rows.set(f.streamId,{endpoint,initial:false,selectedRequest:nativeSessionId(address)?address:undefined,activateRequested:endpoint==='session/follow'&&f.payload?.args?.request?.activate===true})
   }else if((direction==='out'&&f.type==='cancel')||(direction==='in'&&['end','error'].includes(f.type))){
    if(seal?.epoch===epoch){
     const endpoint=seal.remaining.get(f.streamId),grant=f.plannedUpdate
     const key=grantKey(grant)
     if(!endpoint||direction!=='in'||f.type!=='end'||!key||(seal.grant&&seal.grant!==key)||(finalEndpoints.includes(endpoint)&&[...seal.remaining.values()].some(x=>!finalEndpoints.includes(x)))||(endpoint==='$events'&&seal.remaining.size!==1))seal.invalid=true
     else{seal.grant=key;seal.remaining.delete(f.streamId);seal.ends.push(endpoint)}
    }
    rows.delete(f.streamId)
   }
   else if(direction==='in'&&f.type==='item'){
    const row=rows.get(f.streamId)
    if(!row||row.endpoint==='unexpected'||(f.value?.type??f.type)!==handoffInitial[row.endpoint])return
    row.initial=true
    if(row.endpoint==='session/follow'){const id=f.value.header?.id;row.selectedSnapshot=nativeSessionId(id)?id:undefined}
    if(row.endpoint==='$events'){row.clientReady=uuid(f.value.clientId);row.clientId=row.clientReady?f.value.clientId:undefined}
   }
  },
  snapshot(selected){
   const active=[...muxes.values()].flatMap(rows=>[...rows.values()])
   const missing=handoffEndpoints.filter(endpoint=>!optionalWatches.includes(endpoint)&&!active.some(row=>row.endpoint===endpoint))
   const missingOptional=optionalWatches.filter(endpoint=>!active.some(row=>row.endpoint===endpoint))
   const duplicate=handoffEndpoints.filter(endpoint=>active.filter(row=>row.endpoint===endpoint).length>1)
   const missingInitial=handoffEndpoints.filter(endpoint=>active.some(row=>row.endpoint===endpoint&&!row.initial))
   const follows=active.filter(row=>row.endpoint==='session/follow'),event=active.find(row=>row.endpoint==='$events')
   const selectedFollowMatch=nativeSessionId(selected)&&follows.length===1&&follows[0].selectedRequest===selected&&follows[0].selectedSnapshot===selected
   const eventClientReady=event?.clientReady===true,unexpectedStreams=active.filter(row=>row.endpoint==='unexpected').length
   const ready=!overflow&&muxes.size===1&&active.length===12-missingOptional.length&&!missing.length&&!duplicate.length&&!missingInitial.length&&!unexpectedStreams&&selectedFollowMatch&&eventClientReady
   return {ready,activeMuxes:muxes.size,activeStreams:active.length,missing,missingOptional,duplicate,missingInitial,unexpectedStreams,selectedFollowMatch,eventClientReady,overflow}
  },
  activatedFollow(selected,minEpoch){
   if(!nativeSessionId(selected)||!Number.isSafeInteger(minEpoch)||minEpoch<1||overflow||muxes.size!==1||!muxes.has(minEpoch))return false
   const active=[...muxes.get(minEpoch).values()].filter(row=>row.endpoint==='session/follow')
   return active.length===1&&active[0].activateRequested===true&&active[0].selectedRequest===selected&&active[0].selectedSnapshot===selected&&active[0].initial===true
  },
  seal(){if(seal||muxes.size!==1)return;const [epoch,rows]=muxes.entries().next().value;const roster=new Map([...rows].map(([id,row])=>[id,row.endpoint]));seal={epoch,roster,remaining:new Map(roster),ends:[],closed:false,invalid:overflow,grant:null,arm:null,clientId:[...rows.values()].find(row=>row.endpoint==='$events')?.clientId}},
  acceptArm(grant){if(!seal)return;const key=grantKey(grant);if(!key||seal.arm&&seal.arm!==key)seal.invalid=true;else seal.arm=key},
  terminal(){return {confirmed:!!seal&&!seal.invalid&&!!seal.arm&&seal.arm===seal.grant&&seal.closed&&seal.remaining.size===0&&seal.ends.at(-1)==='$events'&&finalEndpoints.every(x=>seal.ends.includes(x)),plannedEnds:seal?.ends.length??0,finalEnds:seal?.ends.filter(x=>finalEndpoints.includes(x)).length??0,originalMuxClosed:seal?.closed===true}}
 })
}
const handoffActions=new Set(['handoff-arm','handoff-start','handoff-final-read'])
const armDiagnosticPhases=new Set(['active-attempt','owner-input','native-client','native-client-binding','stage-binding','product-owners','business-owners'])
const armDiagnosticCodes=new Set(['refused','PAIR_PLANNED_UPDATE_CLIENT_UNCONFIRMED','PAIR_PLANNED_UPDATE_UNBOUND_SOURCE','PAIR_PLANNED_UPDATE_UNKNOWN_OBSERVER','PAIR_PLANNED_UPDATE_OBSERVER_UNCONFIRMED','PAIR_PLANNED_UPDATE_OBSERVER_ROSTER','PAIR_PLANNED_UPDATE_BLANK_OWNER_UNCONFIRMED','PAIR_PLANNED_UPDATE_TRANSPORT_ROSTER','PAIR_UPDATE_WIN_PUBLICATION_UNKNOWN','PAIR_UPDATE_WIN_REVISION_INVALID','PAIR_UPDATE_WIN_REVISION_ORIGIN'])
const handoffPhase=new Set(['armed','starting','refused','unknown','terminal'])
// Bounded, body-free observations of ordinary status polls (not explicit
// final read). A refused native status is meaningful even without JSON.
export function createNativeStatusHttpObservation(){
 let requests=0,networkFailures=0
 const responses={200:0,400:0,401:0,403:0,409:0,503:0,other:0}
 const bounded=n=>Math.min(512,n+1)
 return Object.freeze({
  request(){requests=bounded(requests)},
  response(status){if(!Number.isInteger(status)||status<100||status>599)return;const key=Object.hasOwn(responses,status)?status:'other';responses[key]=bounded(responses[key])},
  failed(){networkFailures=bounded(networkFailures)},
  snapshot(){return {requests,responses:{...responses},networkFailures}},
 })
}
export function createNativeHandoffHttpObservation(){
 const rows=Object.fromEntries([...handoffActions].map(action=>[action,{requests:0,responses:[],networkFailures:0}]))
 return Object.freeze({
  request(action){if(handoffActions.has(action))rows[action].requests=Math.min(9,rows[action].requests+1)},
  headers(action,status){
   if(!handoffActions.has(action)||!Number.isInteger(status)||status<100||status>599)return undefined
   const row=rows[action];if(row.responses.length>=8)return undefined
   row.responses.push({status,phase:'body-pending'});return row.responses.length-1
  },
  body(action,index,value){
   if(!handoffActions.has(action)||!Number.isInteger(index))return
   const row=rows[action],prior=row.responses[index];if(!prior||prior.phase!=='body-pending')return
   const phase=handoffPhase.has(value?.phase)?value.phase:'unclassified',d=value?.qualificationHandoffDiagnostic
   const diagnostic=d&&armDiagnosticPhases.has(d.phase)?{phase:d.phase,code:armDiagnosticCodes.has(d.code)?d.code:'unclassified'}:undefined
   row.responses[index]={status:prior.status,phase,...diagnostic?{diagnostic}:{}}
  },
  failed(action){if(handoffActions.has(action))rows[action].networkFailures=Math.min(9,rows[action].networkFailures+1)},
  result(action){const row=rows[action];const first=row?.responses[0];return first&&first.phase!=='body-pending'?first:row?.networkFailures?{networkFailed:true}:null},
  snapshot(){return Object.fromEntries(Object.entries(rows).map(([k,v])=>[k,{requests:v.requests,responses:v.responses.slice(),networkFailures:v.networkFailures}]))}
 })
}
const plannedLabels=Object.freeze({
 'Preparing a safe restart':'arming','正在准备安全重启':'arming','Waiting for existing work to finish safely':'waiting','等待原有工作安全结束':'waiting',
 'Restarting and updating; waiting for recovery':'waiting-restart','正在重启并更新，等待服务恢复':'waiting-restart',
 'Original session connection restored':'reopened','已恢复原有会话连接':'reopened','New version ready; restoring the session':'reconnecting','新版已就绪，正在恢复会话':'reconnecting',
 'Previous version ready; restoring the session':'restoring-prior','原版本已恢复，正在恢复会话':'restoring-prior','Update not executed':'refused','本次更新未执行':'refused','Recovery not yet confirmed':'unknown','恢复状态尚未确认':'unknown'
})
export function classifyVisiblePlannedStatus(texts){return texts.map(x=>typeof x==='string'&&Object.hasOwn(plannedLabels,x.trim())?plannedLabels[x.trim()]:undefined).find(Boolean)??'not-visible'}
// Independent Playwright body reads may settle after the browser's own fetch
// already enabled the button. Track only actual response headers observed
// before the enable sample; never wait for a new server request.
export function createStagedOwnerObservation(){
 let latest
 return Object.freeze({
  observe(action,body){
   if(!['status','prepare-detected'].includes(action))return
   latest=Promise.resolve(body).then(value=>value,()=>undefined)
  },
  async atEnabled(stage,timeoutMs=2000){
   const observed=latest
   if(!observed)return 'owner-response-unconfirmed'
   let timer
   try{
    const value=await Promise.race([observed,new Promise(resolve=>{timer=setTimeout(resolve,timeoutMs)})])
    if(!value||value.phase!=='staged'||value.generation!==stage.generation||value.releaseIdentity!==stage.releaseIdentity||value.stageVerified!==true)return 'owner-response-unconfirmed'
    return value.nativeOwnerRosterReady===true?'ready':'owner-roster-not-ready'
   }finally{clearTimeout(timer)}
  }
 })
}
const postClickReasons=new Set(['successor-observer-unavailable','carrier-completion','completion-identity','completion-digest','autonomous-reload','successor-response','handoff-receipts','final-read-http','completion-phase','wire-terminal','selected-draft','retained-meeting','retained-kb','retained-primary','retained-companion','selected-activation','preclick-primary-commit','preclick-companion-commit','preclick-primary','preclick-companion','no-send','successor-owner','cold-owner','cold-browser','cold-open','cold-same-origin-draft','cold-list','cold-list-primary','cold-list-companion','cold-selected-session','cold-meeting','cold-kb','cold-no-send'])
export function classifyNativePostClickFailure(message){
 for(const reason of postClickReasons)if(message==='Native post-click evidence: '+reason)return message
}
export function nativePostClickFailure(reason){return postClickReasons.has(reason)?'Native post-click evidence: '+reason:undefined}
const preClickReasons=new Set(['owner-response-unconfirmed','owner-roster-not-ready','kb-not-ready','kb-status-unconfirmed','authority-unconfirmed'])
export function nativePreClickFailure(reason){return preClickReasons.has(reason)?'Native pre-click evidence: '+reason:undefined}
const demandPreClick=(reason)=>{const code=nativePreClickFailure(reason);if(code)throw Error(code)}
export function classifyNativePreClickFailure(message){
 for(const reason of preClickReasons)if(message===nativePreClickFailure(reason))return message
}



// Observe only the existing successor request. Chromium's durable Network
// payload buffer survives the native client's immediate location.reload();
// ordinary Playwright response.json may lose that body at navigation.
// This neither intercepts traffic nor changes page JS, response or timing.
const successorPath='/api/pair-enterprise-update-qualification/handoff-successor-status'
const exactKeys=(v,keys)=>v&&typeof v==='object'&&!Array.isArray(v)&&Object.keys(v).sort().join('|')===keys.slice().sort().join('|')
const releaseDigest=x=>typeof x==='string'&&/^[a-f0-9]{64}$/.test(x)
const successorBinding=v=>exactKeys(v,['attemptId','stageGeneration','releaseIdentity'])&&uuid(v.attemptId)&&uuid(v.stageGeneration)&&releaseDigest(v.releaseIdentity)
const successorBody=(v,b)=>exactKeys(v,['phase','attemptId','stageGeneration','releaseIdentity','carrierGeneration','installAuthorized'])&&['ready','rolled-back'].includes(v.phase)&&
 v.attemptId===b.attemptId&&v.stageGeneration===b.stageGeneration&&v.releaseIdentity===b.releaseIdentity&&uuid(v.carrierGeneration)&&v.installAuthorized===false
export function createSuccessorNetworkObservation(origin,readBody){
 const target=origin+successorPath,rows=new Map(),successful=[];let invalid=false,requests=0,failures=0,reloadObserved=false,reloadBody,armed=false
 const bounded=n=>Math.min(256,n+1)
 function request(event){
  const r=event?.request;if(r?.url!==target||r.method!=='POST'){if(rows.has(event?.requestId))invalid=true;return}
  if(!armed||reloadObserved){invalid=true;return}
  requests=bounded(requests)
  const id=event.requestId
  if(typeof id!=='string'||id.length>128||rows.size>=256||rows.has(id)||requests>=256||event.redirectResponse){invalid=true;return}
  let binding
  try{if(typeof r.postData==='string'&&r.postData.length<=512){const v=JSON.parse(r.postData);if(successorBinding(v))binding=v}}catch{}
  if(!binding){invalid=true;return}
  rows.set(id,{binding,status:null,finished:false})
 }
 function response(event){
  const row=rows.get(event?.requestId)
  if(!row)return
  if(row.failed||row.status!==null||event.response?.url!==target||!Number.isInteger(event.response?.status)){invalid=true;return}
  row.status=event.response.status
  if(row.status===200){
   if(successful.length){invalid=true;return}
   const promise=Promise.withResolvers();row.result=promise;successful.push(promise.promise)
  }
 }
 async function finished(event){
  const id=event?.requestId,row=rows.get(id)
  if(!row)return
  if(row.failed||row.finished||row.status===null){invalid=true;return}
  row.finished=true
  if(row.status!==200)return
  try{
   const data=await readBody(id)
   if(typeof data?.body!=='string'||data.body.length>4096||typeof data.base64Encoded!=='boolean')throw Error('unconfirmed')
   const raw=data.base64Encoded?Buffer.from(data.body,'base64'):Buffer.from(data.body)
   if(raw.length>4096)throw Error('unconfirmed')
   const value=JSON.parse(raw.toString('utf8'))
   if(!successorBody(value,row.binding))throw Error('unconfirmed')
   row.result.resolve(observedPanelValue(successorPath,value))
  }catch{invalid=true;row.result?.resolve(undefined)}
 }
 function failed(event){
  const row=rows.get(event?.requestId);if(!row)return
  row.failed=true;failures=bounded(failures);if(row.status===200){invalid=true;row.result?.resolve(undefined)}
 }
 return Object.freeze({request,response,finished,failed,
  arm(){if(armed)invalid=true;else armed=true},
  markReload(){if(!armed)return;if(reloadObserved){invalid=true;return}reloadObserved=true;if(successful.length===1)reloadBody=successful[0]},
  async atReload(timeoutMs=2000){
   // Snapshot only the already-observed successful header, not future
   // responses. No body may be supplied by a request after navigation.
   if(invalid||!reloadObserved||!reloadBody||successful.length!==1)return undefined
   const body=reloadBody;let timer
   try{const value=await Promise.race([body,new Promise(resolve=>{timer=setTimeout(resolve,timeoutMs)})]);return !invalid&&value?value:undefined}
   finally{clearTimeout(timer)}
  },snapshot:()=>({requests,successfulHeaders:successful.length,failures,invalid})
 })
}
export async function observeSuccessorNetwork(ctx,p,origin){
 const session=await ctx.newCDPSession(p)
 // The pinned Chromium protocol supports durable messages. If unavailable
 // fail qualification, never silently fall back to an incomplete observer.
 await session.send('Network.enable',{maxPostDataSize:512,maxTotalBufferSize:1024*1024,maxResourceBufferSize:4096,enableDurableMessages:true})
 const observed=createSuccessorNetworkObservation(origin,id=>session.send('Network.getResponseBody',{requestId:id}))
 // Navigation and response headers share this CDP session's ordering.
 // The independent Playwright navigation/mux check remains unchanged.
 await session.send('Page.enable')
 session.on('Page.frameNavigated',event=>{if(!event.frame?.parentId)observed.markReload()})
 session.on('Network.requestWillBeSent',observed.request);session.on('Network.responseReceived',observed.response)
 session.on('Network.loadingFinished',event=>{void observed.finished(event)});session.on('Network.loadingFailed',observed.failed)
 return observed
}

async function openContext({chromium,browserExe,userData,url,observeSuccessor=false}){
 const origin=new URL(url).origin
 assert(/^http:\/\/127\.0\.0\.1:[1-9]\d*$/.test(origin))
 const ctx=await chromium.launchPersistentContext(userData,{headless:true,executablePath:browserExe,chromiumSandbox:true,
  args:['--disable-background-networking','--disable-sync','--disk-cache-size=1048576','--media-cache-size=1048576'],
  viewport:{width:1440,height:900},locale:'en-US',serviceWorkers:'block'})
 const p=ctx.pages()[0]??await ctx.newPage();p.setDefaultTimeout(60000)
 let successorNetwork
 try{if(observeSuccessor)successorNetwork=await observeSuccessorNetwork(ctx,p,origin)}catch{await ctx.close();throw Error('Native post-click evidence: successor-observer-unavailable')}
 const events=[],stagedOwner=createStagedOwnerObservation(),snapshots=new Map(),sendObserver=createNativeSendObserver(),handoffWire=createNativeHandoffWireObservation(),handoffHttp=createNativeHandoffHttpObservation(),statusHttp=createNativeStatusHttpObservation();let remote=0,physical=0,navigations=0,pageErrors=0
 const handoffAction=request=>{
  const u=new URL(request.url()),action=u.pathname.slice(u.pathname.lastIndexOf('/')+1)
  if(request.method()!=='POST'||u.origin!==origin||u.pathname!=='/api/pair-enterprise-update-qualification/'+action)return undefined
  if(action==='handoff-status'){
   try{const value=request.postDataJSON();return value?.finalReadControl===true?'handoff-final-read':undefined}catch{return undefined}
  }
  return handoffActions.has(action)&&action!=='handoff-final-read'?action:undefined
 }
 const ordinaryStatus=request=>request.method()==='POST'&&new URL(request.url()).origin===origin&&new URL(request.url()).pathname==='/api/pair-enterprise-update-qualification/handoff-status'&&handoffAction(request)!=='handoff-final-read'
 p.on('request',r=>{handoffHttp.request(handoffAction(r));if(ordinaryStatus(r))statusHttp.request()})
 p.on('requestfailed',r=>{handoffHttp.failed(handoffAction(r));if(ordinaryStatus(r))statusHttp.failed()})
 p.on('pageerror',()=>{pageErrors=Math.min(99,pageErrors+1)})
 await ctx.route('**/*',r=>{
  const u=new URL(r.request().url())
  if(u.origin===origin||['data:','blob:','about:'].includes(u.protocol)){
   if(sendObserver.http(u.pathname))return r.abort()
   return r.continue()
  }
  remote++;return r.abort()
 })
 await ctx.routeWebSocket(u=>u.origin!==origin.replace('http:','ws:'),ws=>{remote++;ws.close()})
 p.on('framenavigated',f=>{if(f===p.mainFrame())navigations++})
 p.on('websocket',s=>{
  const u=new URL(s.url())
  if(u.origin!==origin.replace('http:','ws:')||u.pathname!=='/api/remote.mux'){remote++;return}
  const epoch=++physical;handoffWire.open(epoch)
  s.on('close',()=>handoffWire.close(epoch))
  s.on('framesent',e=>{try{const f=JSON.parse(e.payload);sendObserver.frame(f);handoffWire.frame(epoch,'out',f)}catch{}})
  s.on('framereceived',e=>{try{const f=JSON.parse(e.payload);handoffWire.frame(epoch,'in',f);if(f.type==='item'&&f.value?.type==='snapshot'&&nativeSessionId(f.value.header?.id))snapshots.set(f.value.header.id,epoch)}catch{}})
 })
 p.on('response',r=>{
  const u=new URL(r.url())
  if(u.origin!==origin||!u.pathname.startsWith('/api/pair-enterprise-update-qualification/')||u.pathname===successorPath)return
  const action=handoffAction(r.request())
  if(ordinaryStatus(r.request()))statusHttp.response(r.status())
  if(!r.ok()&&!action)return
  // Non-2xx arm/start headers are retained even if body parsing never
  // completes. Ordinary successful observation remains the existing record.
  const index=action?handoffHttp.headers(action,r.status()):undefined
  const body=r.json().then(value=>{if(action)handoffHttp.body(action,index,value);if(action==='handoff-arm'&&r.ok()&&value?.phase==='armed')handoffWire.acceptArm(value.grant);if(r.ok()){assert(events.length<2048);const observed=observedPanelValue(u.pathname,value);events.push(observed);return observed}},()=>{if(action)handoffHttp.body(action,index,undefined)}).catch(()=>{})
  if(r.ok())stagedOwner.observe(u.pathname.slice(u.pathname.lastIndexOf('/')+1),body)
 })
 const stats=()=>({remote,sends:sendObserver.count(),physical,navigations})
 return {ctx,p,origin,events,successorNetwork,stagedOwner,snapshots,stats,handoffWire,handoffHttp,statusHttp,pageErrors:()=>pageErrors,check(){assert.equal(remote,0,'Unexpected nonlocal request');assert.equal(sendObserver.count(),0,'Unexpected model send/replay')}}
}
async function openNative(view,url){
 const p=view.p
 await p.goto(url)
 // Actual stock onboarding, never configure models.
 const preview=p.getByRole('dialog').filter({hasText:/Preview notice|Preview release|预览版说明/}).last()
 const welcome=p.getByRole('dialog').filter({hasText:/Get started|Welcome|开始使用|Configure DeepSeek|配置官方/}).last()
 for(let i=0;i<4;i++){
  const ready=await until(async()=>await preview.isVisible()?'preview':await welcome.isVisible()?'welcome':await p.locator('[data-composer-session]').first().isVisible()?'composer':false,60000,'native onboarding or composer')
  if(ready==='composer')return
  if(ready==='preview'){await preview.getByRole('button',{name:/^(Continue|继续)$/}).click();await preview.waitFor({state:'hidden'})}
  else{const dismiss=welcome.getByRole('button',{name:/^(Close|Configure later|关闭|稍后配置)$/}).first();await dismiss.click();await welcome.waitFor({state:'hidden'})}
 }
 throw Error('Native onboarding not settled')
}
const meetingRPC=(p,route,data,pcm=false)=>p.evaluate(async({route,data,pcm})=>{
 const r=await fetch('/api/pair-meetings/'+route,data===undefined?{credentials:'same-origin'}:{method:'POST',credentials:'same-origin',
  headers:{'Content-Type':pcm?'application/octet-stream':'application/json','X-Pair-Meeting':'1'},body:pcm?new Uint8Array(3200):JSON.stringify(data)})
 if(!r.ok)throw Error('Native meeting metadata request rejected')
 return r.json()
},{route,data,pcm})
// Typert uses the original declared parameter *name* as its strict wire
// argument. The ordinary native list method names its empty input _request;
// create and rename name theirs request. Never fall back/retry another shape.
export function nativeSessionFixtureArguments(method,request){
 assert(['create','rename','list'].includes(method)&&request&&typeof request==='object'&&!Array.isArray(request))
 return method==='list'?{_request:request}:{request}
}
export function assertNativeSessionFixtureWireContract(descriptors){
 assert(Array.isArray(descriptors))
 for(const method of ['create','rename','list']){
  const matches=descriptors.filter(x=>x.id==='@deepseek-ai/dsh-api-session-controller#session/'+method)
  assert.equal(matches.length,1);assert.deepEqual(matches[0].parameters.map(x=>x.name),Object.keys(nativeSessionFixtureArguments(method,{})))
 }
}
const sessionRPC=(p,method,request)=>p.evaluate(async({method,args,rpcId})=>{
 const endpoint='session/'+method
 const r=await fetch('/api/'+endpoint,{method:'POST',credentials:'same-origin',headers:{'Content-Type':'application/json'},
  body:JSON.stringify({type:'client-request',rpcId,method:endpoint,payload:{args}})})
 const value=await r.json()
 if(!r.ok||!value.result?.ok)throw Error('Native session metadata request rejected')
 return value.result.value
},{method,args:nativeSessionFixtureArguments(method,request),rpcId:randomUUID()})
const editorFor=(p,id)=>p.locator('[data-composer-session="'+id+'"] [contenteditable="true"][role="textbox"]').first()
const rowFor=(p,id)=>p.locator('[data-row-key="session:'+id+'"]')
async function storedDraft(p,id,draft){return await p.evaluate(({id,draft})=>{
 try{const s=JSON.parse(localStorage.getItem('dsh.conversation.'+id)??'null');return typeof s?.draft==='string'?s.draft===draft:s?.draft?.text===draft}catch{return false}
},{id,draft})}
async function assertSession(view,{id,draft},minEpoch,requireDraft){
 const {p,snapshots}=view,row=rowFor(p,id),editor=editorFor(p,id)
 await row.waitFor({timeout:60000})
 await until(async()=>await row.getAttribute('aria-selected')==='true'&&await editor.isVisible()&&(snapshots.get(id)??0)>=minEpoch,60000,'actual selected native session snapshot')
 if(requireDraft){
  assert.equal(await editor.innerText(),draft);assert(await storedDraft(p,id,draft))
 }
}
async function verifyMeeting(view,profile,record){
 const catalog=await meetingRPC(view.p,'catalog'),read=await meetingRPC(view.p,'record/'+record.id)
 assert.equal(catalog.records.length,1)
 assert.equal(catalog.records.filter(x=>x.id===record.id&&x.title===record.title).length,1)
 assert.equal(read.title,record.title);assert.equal(read.notes,record.notes);assert.equal(read.phase,'completed')
 assert.equal(read.samples,1600);assert.equal(read.nextSequence,1)
 assert.equal(read.revision,record.revision)
 assert.deepEqual(meetingWitness(profile,record.id),record.witness)
}
async function seedNative(view,profile,cwd,nativeSourceRoot){
 const {p}=view
 console.log('PAIR native browser: seed actual session metadata')
 const composer=p.locator('[data-composer-session]').first();await composer.waitFor()
 const id=await composer.getAttribute('data-composer-session');assert(nativeSessionId(id))
 const draft='PAIR UNSENT WINDOWS UPDATE DRAFT - KEEP EXACT',title='PAIR synthetic local session'
 // Existing ordinary native session API; title is metadata, never a model or
 // prompt. The additional ordinary session ensures a real multi-owner drain.
 const renamed=await sessionRPC(p,'rename',{sessionId:id,title});assert.equal(renamed.title,title);assert(Number.isSafeInteger(renamed.seq))
 const other=await sessionRPC(p,'create',{cwd});assert(nativeSessionId(other.sessionId)&&other.sessionId!==id)
 const otherTitle=await sessionRPC(p,'rename',{sessionId:other.sessionId,title:'PAIR synthetic companion session'});assert.equal(otherTitle.title,'PAIR synthetic companion session')
 console.log('PAIR native browser: create synthetic native PCM and metadata')
 const catalog=await meetingRPC(p,'catalog')
 assert.equal(catalog.providers.find(x=>x.id==='bailian')?.ready,false,'Cloud credentials forbidden')
 assert.equal(catalog.records.length,0)
 const record={id:randomUUID(),title:'PAIR synthetic update recording',notes:'Silent fixture PCM and local notes. No model.'}
 const created=await meetingRPC(p,'create',{id:record.id,title:record.title,mode:'microphone',provider:'bailian',language:'en'})
 assert.equal(created.id,record.id);assert.equal(created.samples,0);assert.equal(created.failure,'credential');assert.equal(created.transcription,'failed')
 const appended=await meetingRPC(p,'chunk/'+record.id+'/0',{},true)
 assert.equal(appended.samples,1600);assert.equal(appended.nextSequence,1)
 const finished=await meetingRPC(p,'finish',{id:record.id})
 assert.equal(finished.phase,'completed');assert.equal(finished.samples,1600);assert.equal(finished.nextSequence,1)
 const edited=await meetingRPC(p,'edit',{id:record.id,revision:finished.revision,patch:{notes:record.notes}})
 assert.equal(edited.notes,record.notes);record.revision=edited.revision;record.witness=meetingWitness(profile,record.id)
 await assertSession(view,{id,draft},1,false)
 await editorFor(p,id).fill(draft)
 await until(()=>storedDraft(p,id,draft),15000,'native draft persistence')
 await assertSession(view,{id,draft},1,true)
 const readPrimary=async(id,accepted,role)=>{
  let lastState='missing';try{const baseline=await until(()=>{
   try{
    const observed=committedSessionWitness(profile,id,accepted,nativeSourceRoot)
    lastState=observed.proof.state;if(observed.proof.state==='committed')return {sample:observed.sample,accepted:{seq:accepted.seq,title:accepted.title}}
    if(['pending','unqualified'].includes(observed.proof.state))return false
    console.error('PAIR native initial session '+JSON.stringify({role,state:observed.proof.state}))
    throw Error('Native post-click evidence: preclick-'+role+'-commit')
   }catch(e){if(e?.code==='ENOENT'||e?.code==='PAIR_FIXTURE_SESSION_SAMPLE_CHANGED'||e?.message==='Actual native original primary session must already exist')return false;throw e}
  },30000,'native '+role+' committed title')
  return baseline}catch{console.error('PAIR native initial session commitment unconfirmed '+JSON.stringify({role,lastState}));throw Error('Native post-click evidence: preclick-'+role+'-commit')}
 }
 const primary=await readPrimary(id,renamed,'primary'),companion=await readPrimary(other.sessionId,otherTitle,'companion')
 console.log('PAIR native initial committed session witnesses '+JSON.stringify({primary:true,companion:true}))
 await verifyMeeting(view,profile,record);view.check()
 return {session:{id,draft,primary,companionId:other.sessionId,companion},record}
}

const kbLabel='PAIR synthetic update library',kbDocument='rc5-update-fixture.txt',kbOriginal=Buffer.from('Synthetic PAIR KB original. No model or external data.\n'),kbSha=sha(kbOriginal)
async function openQualificationKb(view){
 const p=view.p
 await until(async()=>{const status=await p.evaluate(pollStandardKbStatus,standardReasons);if(status!==false&&status!=='ready')throw Error('Native KB qualification not ready');return status==='ready'},120000,'actual KB owner before library manager')
 await p.locator('button.pairKbLiteFooter').click()
 await p.getByRole('combobox',{name:'Current knowledge base',exact:true}).waitFor()
 return p
}
async function readQualificationKb(p){
 const state=await p.evaluate(readGlobalManagerState),doc=state.vault?.documents?.find(x=>x.title===kbDocument),version=doc?.versions?.find(x=>x.sha256===kbSha)
 assert(doc&&version&&state.selectedVaultId&&state.vault.snapshotId)
 return {vaultId:state.selectedVaultId,snapshotId:state.vault.snapshotId,generation:state.vault.generation,versionId:version.versionId,sha256:version.sha256}
}
async function seedQualificationKb(view,session){
 const p=await openQualificationKb(view)
 await p.getByRole('button',{name:'Create your first knowledge base',exact:true}).click();await p.getByLabel('知识库名称').fill(kbLabel);await p.getByRole('button',{name:'创建',exact:true}).click()
 await p.getByText('还没有已登记的文档').waitFor()
 const file=p.waitForEvent('filechooser');await p.getByRole('button',{name:'导入文档',exact:true}).first().click()
 await (await file).setFiles({name:kbDocument,mimeType:'text/plain',buffer:kbOriginal})
 await p.getByRole('button',{name:'导入这 1 份原件'}).click();await p.getByRole('checkbox',{name:'选择 '+kbDocument}).waitFor()
 const proof=await readQualificationKb(p)
 // The original selected session and draft must remain active before update.
 await rowFor(p,session.id).click();await assertSession(view,session,1,true)
 // Observe the actual UI lease cleanup; never unbind from the qualification
 // script or relax the update owner fence. No managed task grant is created.
 await until(async()=>p.evaluate(async()=>{const response=await fetch('/api/pair-kc/v1/authority/status',{credentials:'same-origin',cache:'no-store',redirect:'error',headers:{accept:'application/json'}});if(!response.ok)return false;return (await response.json()).managerBound===false}),15000,'actual KB manager holder released after navigation')
 return proof
}
async function verifyQualificationKb(view,expected){
 const p=await openQualificationKb(view)
 await p.getByRole('combobox',{name:'Current knowledge base',exact:true}).selectOption({label:kbLabel})
 await p.getByRole('tab',{name:'文档'}).click();await p.getByRole('checkbox',{name:'选择 '+kbDocument}).waitFor()
 assert.deepEqual(await readQualificationKb(p),expected)
}

export async function runNativeUpdateBrowser({chromium,browserExe,userData,url,profile,cwd,fixture,scenario,waitUpdateComplete,nativeSourceRoot}){
 const view=await openContext({chromium,browserExe,userData,url,observeSuccessor:true})
 let readiness,dialog,pageErrorsBeforeClick,proofStage='pre-click'
 try{
  await openNative(view,url)
  const seeded=await seedNative(view,profile,cwd,nativeSourceRoot)
  if(fixture.changes?.length===2)seeded.kb=await seedQualificationKb(view,seeded.session)
  console.log('PAIR native browser: wait native notice and prepare')
  const p=view.p,toast=p.getByRole('status').filter({hasText:/A PAIR update is available|PAIR 有新版本/})
  await toast.waitFor({timeout:100000})
  await toast.getByRole('button',{name:/^(Prepare update|准备更新包)$/}).click()
  dialog=p.getByRole('dialog',{name:/^(PAIR Update|PAIR 更新)$/})
  await dialog.waitFor()
  const restart=dialog.getByRole('button',{name:/^(Restart and update \(qualification\)|重启并更新（验收）)$/})
  await restart.waitFor({timeout:120000})
  for(const {prior,target} of fixture.changes??[{prior:fixture.prior,target:fixture.target}])await dialog.getByText(prior.version+' → '+target.version,{exact:true}).waitFor()
  const stage=await until(()=>view.events.find(x=>x.action==='prepare-detected'&&x.phase==='staged'),15000,'native panel staged response')
  const observeKb=async()=>{const value=await p.evaluate(pollStandardKbStatus,standardReasons).catch(()=> 'browser-evaluate');if(value!==false&&value!=='ready')console.log('PAIR native staged KB status '+JSON.stringify({category:standardReasons.includes(value)?value:'unconfirmed'}));if(value!==false&&value!=='ready')demandPreClick('kb-status-unconfirmed');return value}
  const roster=()=>view.events.filter(x=>['status','prepare-detected'].includes(x.action)&&x.phase==='staged').at(-1)?.nativeOwnerRosterReady
  const firstOwnerReady=roster(),firstEnabled=await restart.isEnabled(),firstProof=firstEnabled?view.stagedOwner.atEnabled(stage):undefined,firstKb=await observeKb()
  console.log('PAIR native staged owner readiness '+JSON.stringify({ownerReady:firstOwnerReady??false,buttonEnabled:firstEnabled,kb:firstKb===false?'pending':firstKb}))
  if(firstEnabled){
   const proof=await firstProof
   if(proof!=='ready')demandPreClick(proof??'owner-response-unconfirmed')
   if(firstKb!=='ready')demandPreClick('kb-not-ready')
  }
  let nextKbCheck=performance.now()+5000
  if(!firstEnabled)await until(async()=>{
   if(!(await restart.isEnabled())){if(performance.now()>=nextKbCheck){await observeKb();nextKbCheck=performance.now()+5000}return false}
   const proof=await view.stagedOwner.atEnabled(stage)
   if(proof!=='ready')demandPreClick(proof)
   if(await observeKb()!=='ready')demandPreClick('kb-not-ready')
   return true
  },120000,'advertised native owner readiness')
  const authority=await p.evaluate(async()=>{const r=await fetch('/api/pair-kc/v1/authority/status',{credentials:'same-origin',cache:'no-store',redirect:'error',headers:{accept:'application/json'}});if(!r.ok)return false;const x=await r.json();return x?.supported===true&&x?.profileLibraries===true}).catch(()=>false)
  if(authority!==true)demandPreClick('authority-unconfirmed')
  // The exact complete accepted-title baseline cannot silently advance
  // while the operator waits for the original native update banner.
  demandRetainedSession(profile,seeded.session.id,seeded.session.primary,nativeSourceRoot,'primary','preclick')
  demandRetainedSession(profile,seeded.session.companionId,seeded.session.companion,nativeSourceRoot,'companion','preclick')
  const before=view.stats();pageErrorsBeforeClick=view.pageErrors()
  const wireAtClick=view.handoffWire.snapshot(seeded.session.id)
  view.handoffWire.seal();view.successorNetwork.arm()
  readiness={...wireAtClick,buttonEnabled:true,enabledBeforeReady:!wireAtClick.ready}
  console.log('PAIR native browser restart readiness '+JSON.stringify(readiness))
  // Do not wait for extra source readiness or force/retry the button.
  // This pre-click census is observation only, not a qualification gate.
  console.log('PAIR native browser: click original restart once')
  await restart.click() // the one and only mutation request is the original UI
  const arm=await until(()=>view.handoffHttp.result('handoff-arm'),15000,'native handoff-arm request/response')
  assert(arm.status===200&&arm.phase==='armed','Original native handoff-arm refused or failed')
  const started=await until(()=>view.handoffHttp.result('handoff-start'),22000,'native handoff-start request/response')
  assert(started.status===200&&started.phase==='starting','Original native handoff-start refused or failed')
  console.log('PAIR native browser handoff first stages '+JSON.stringify(view.handoffHttp.snapshot()))
  proofStage='carrier-completion';const completion=await waitUpdateComplete()
  proofStage='autonomous-reload';await until(()=>view.stats().navigations>before.navigations&&view.stats().physical>before.physical,145000,'native autonomous browser reload')
  assert.equal(new URL(p.url()).origin,view.origin,'Native successor must preserve origin')
  proofStage='successor-response';const successor=await view.successorNetwork.atReload();assert(successor);view.events.push(successor)
  proofStage='handoff-receipts';const observed=assertObservedHandoff({events:view.events,fixture,scenario})
  proofStage='final-read-http';const finalReadHttp=view.handoffHttp.snapshot()['handoff-final-read'];assert.equal(finalReadHttp.requests,1,'One original final read request only');assert.equal(finalReadHttp.networkFailures,0);assert.deepEqual(finalReadHttp.responses,[{status:200,phase:'terminal'}])
  proofStage='completion-phase';assert.equal(completion.phase,observed.phase)
  proofStage='wire-terminal';const wireTerminal=view.handoffWire.terminal();assert(wireTerminal.confirmed&&wireTerminal.plannedEnds===wireAtClick.activeStreams&&wireTerminal.finalEnds===3,'Actual planned native physical end proof incomplete');console.log('PAIR native planned source terminal '+JSON.stringify(wireTerminal))
  proofStage='selected-draft';await assertSession(view,seeded.session,before.physical+1,true)
  proofStage='retained-meeting';await verifyMeeting(view,profile,seeded.record)
  proofStage='selected-activation'
  assert(view.handoffWire.activatedFollow(seeded.session.id,before.physical+1),'Actual selected native activation unconfirmed')
  proofStage='retained-primary'
  const resumed=await until(()=>{
   const observed=observeSelectedResumeMarker(profile,seeded.session.id,seeded.session.primary,nativeSourceRoot)
   if(observed.state==='pending')return false
   if(observed.state==='confirmed')return observed.sample
   console.error('PAIR native selected resume witness '+JSON.stringify({state:observed.state,difference:observed.difference,decoded:observed.decoded,suffix:observed.suffix}))
   throw Error(nativePostClickFailure('retained-primary'))
  },30000,'native selected committed resume marker')
  seeded.session.primaryResume=resumed
  proofStage='retained-companion';demandRetainedSession(profile,seeded.session.companionId,seeded.session.companion,nativeSourceRoot,'companion')
  if(seeded.kb){proofStage='retained-kb';await verifyQualificationKb(view,seeded.kb)}
  proofStage='no-send';view.check()
  console.log('PAIR native browser: actual selected draft and retained native bytes')
  return {seeded,origin:view.origin,observed,...seeded.kb?{kbOriginalPreserved:true}:{},automaticReload:true,sameOriginDraft:true,noSend:true,physicalConnections:view.stats().physical}
 }catch(e){
  const planned=dialog?classifyVisiblePlannedStatus(await dialog.getByRole('status').allTextContents().catch(()=>[])):'not-visible'
  console.error('PAIR native browser update proof incomplete '+JSON.stringify({proofStage,successorNetwork:view.successorNetwork.snapshot(),stats:view.stats(),events:view.events.slice(-20),readiness:readiness??null,handoff:view.handoffHttp.snapshot(),statusHttp:view.statusHttp.snapshot(),planned,pageErrors:view.pageErrors(),pageErrorsAfterClick:pageErrorsBeforeClick===undefined?null:view.pageErrors()-pageErrorsBeforeClick}))
  // Preserve original explicit terminal/deadline reasons; only otherwise
  // unclassified assertions get a fixed non-sensitive stage category.
  if(nativePostClickFailure(proofStage)&&!classifyNativePostClickFailure(e?.message)&&!['Native Carrier reversible refusal: unsupported-participant','Native Carrier reversible refusal: admission-drain-failed','Native Carrier stop unknown: native-dispose-unconfirmed','Native Carrier post-stop blocked','Native Carrier post-stop unknown'].includes(e?.message)&&!e?.message?.startsWith('Native browser deadline: '))throw Error(nativePostClickFailure(proofStage))
  throw e
 }finally{await view.ctx.close()}
}
export async function verifyNativeColdBrowser({chromium,browserExe,userData,url,profile,prior,nativeSourceRoot}){
 const view=await openContext({chromium,browserExe,userData,url})
 let proofStage='cold-open',draftScope=sameOriginDraftScope(prior.origin,view.origin)
 try{
  await openNative(view,url)
  const requireDraft=prior.origin===view.origin
  const row=rowFor(view.p,prior.seeded.session.id)
  // A new origin has no old navigation storage. The native session must still
  // be discoverable and readable; do not seed browser draft or claim its loss.
  if(requireDraft){proofStage='cold-same-origin-draft';await assertSession(view,prior.seeded.session,1,true)}
  else {
   // Blank rows outside the current Workspace selection are deliberately
   // hidden in native navigation. The ordinary native list and immutable
   // primary bytes still establish both sessions on a different origin.
   proofStage='cold-list';const listed=await sessionRPC(view.p,'list',{})
   proofStage='cold-list-primary';assert(listed.items.some(x=>x.sessionId===prior.seeded.session.id))
   proofStage='cold-list-companion';assert(listed.items.some(x=>x.sessionId===prior.seeded.session.companionId))
   if(await row.isVisible()){
    proofStage='cold-selected-session'
    if(await row.getAttribute('aria-selected')!=='true')await row.click()
    await assertSession(view,prior.seeded.session,1,false)
   }
  }
  proofStage='cold-meeting';await verifyMeeting(view,profile,prior.seeded.record)
  proofStage='retained-primary';const selectedRetained=retainedSelectedResume(profile,prior.seeded.session.id,prior.seeded.session.primary,prior.seeded.session.primaryResume,nativeSourceRoot)
  if(!selectedRetained.exact){console.error('PAIR native retained selected resume '+JSON.stringify(selectedRetained));throw Error(nativePostClickFailure('retained-primary'))}
  proofStage='retained-companion';demandRetainedSession(profile,prior.seeded.session.companionId,prior.seeded.session.companion,nativeSourceRoot,'companion')
  if(prior.seeded.kb){proofStage='cold-kb';await verifyQualificationKb(view,prior.seeded.kb)}
  proofStage='cold-no-send';view.check()
  return {meetingPreserved:true,...prior.seeded.kb?{kbOriginalPreserved:true}:{},primaryPreserved:true,companionPreserved:true,noSend:true,
   draftScope:sameOriginDraftScope(prior.origin,view.origin),draftPreserved:requireDraft?true:null}
 }catch(e){console.error('PAIR native browser cold proof incomplete '+JSON.stringify({proofStage,draftScope,stats:view.stats()}));throw Error(classifyNativePostClickFailure(e?.message)??nativePostClickFailure(proofStage))}
 finally{await view.ctx.close()}
}
