/** Same existing verified stage controller + exact native profile/client.
 * Explicit isolated source-only handoff; no new durable journal or install
 * authority. The qualification supervisor may authorize NEW subscriptions
 * on the same healthy live Host after actual finite old source terminals. */
import {randomUUID,createHash} from 'node:crypto'
import {readFileSync} from 'node:fs'
import {join} from 'node:path'
import {beginNativePlannedSessionUiHandoff,capturePlannedNativeBusinessQualification,captureNativeProductUpdateOwners,windowsNativeUpdateRootMatches,qualificationNativeDrainDiagnostic,createQualificationNativeDrainTrace} from './native-admission.mjs'
const originalSymbol=Symbol.for('cordis.original'),orig=x=>x?.[originalSymbol]??x
const refuse=()=>({phase:'refused',restartEligible:false,installAuthorized:false})
const uuid=x=>typeof x==='string'&&/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/.test(x)
// Closed diagnostic-only record of the original qualification arm throw.
// No grant, owner check, HTTP status or native behavior is changed.
const armFailures=new WeakMap()
const armFailureCodes=new Set(['PAIR_PLANNED_UPDATE_CLIENT_UNCONFIRMED','PAIR_PLANNED_UPDATE_UNBOUND_SOURCE','PAIR_PLANNED_UPDATE_UNKNOWN_OBSERVER','PAIR_PLANNED_UPDATE_OBSERVER_UNCONFIRMED','PAIR_PLANNED_UPDATE_OBSERVER_ROSTER','PAIR_PLANNED_UPDATE_BLANK_OWNER_UNCONFIRMED','PAIR_PLANNED_UPDATE_TRANSPORT_ROSTER','PAIR_UPDATE_WIN_PUBLICATION_UNKNOWN','PAIR_UPDATE_WIN_REVISION_INVALID','PAIR_UPDATE_WIN_REVISION_ORIGIN'])
export function qualificationHandoffArmDiagnostic(error){return error&&typeof error==='object'?armFailures.get(error):undefined}
function armRefusal(phase){const response=refuse();armFailures.set(response,Object.freeze({phase,code:'refused'}));return response}
// Pure UI projection only. The private mounted caller below separately owns
// the inherited Windows scope and exact original stop binding; these helpers
// cannot obtain that row or mint stop/retry authority.
export function canArmPlannedCarrierAttempt(row,windows){
 return !row||['refused','reopened'].includes(row.phase)&&!(windows&&row.carrierRequested===true)
}
export function projectCarrierLiveRefusal(row,binding,attemptId,reason){
 if(!row||row.carrierRequested!==true||row.carrierLiveRefusal||row.grant.attemptId!==attemptId||
   row.grant.stageGeneration!==binding?.generation||row.grant.releaseIdentity!==binding?.releaseSha256||!['unsupported-participant','admission-drain-failed'].includes(reason))return undefined
 if(!row.carrierClaimed){
  if(row.phase!=='carrier-authorized'||reason!=='unsupported-participant')return undefined
  return {phase:'refused',ended:false,carrierLiveRefusal:reason}
 }
 if(row.phase==='refused'&&row.ended===false||row.phase==='reopened'&&row.ended===true)return {phase:row.phase,ended:row.ended,carrierLiveRefusal:reason}
 return undefined
}
// Existing zero-input start-response transition. The mounted original
// Carrier owner supplies both live checks and its inherited send callback.
// No await between the positive confirmation, status pause and ready IPC.
export async function authorizeCarrierAfterStartResponse({web,row,stillStarting,confirm,notify}){
 while(web.inputActive!==0){if(!stillStarting()){row.phase='refused';return false}await new Promise(resolve=>setTimeout(resolve,5))}
 if(!confirm()){row.phase='refused';return false}
 row.phase='carrier-authorized';row.carrierRequested=true
 notify({type:'pair-runtime-update-ready',generation:row.grant.stageGeneration,releaseSha256:row.grant.releaseIdentity,attemptId:row.grant.attemptId})
 return true
}
export function carrierStatusReadPaused(row){
 return row?.carrierRequested===true&&['carrier-authorized','starting'].includes(row.phase)
}
// One row-owned continuation, no authentication/transport or stop authority
// of its own. Every positive callback is supplied by the original live owner.
export function createLateFinalReadContinuation(row,{current,samePeer,ownsCarrier,stageCurrent}){
 let late
 const ready=()=>row.phase==='finalizing'&&row.carrierClaimed===true&&!!late&&!late.accepted&&performance.now()<late.deadline&&current()
 const fail=()=>{
  if(!late||row.finalReadControlSealed)return
  clearTimeout(late.timer);late.request.reject(Error('PAIR_FINAL_AUTH_OWNER_UNCONFIRMED'));late.response.resolve(undefined)
  row.phase='unknown'
 }
 const valid=()=>!!late?.accepted&&performance.now()<late.deadline&&current()&&!late.accepted.req.aborted&&
   !late.accepted.req.socket.destroyed&&!late.accepted.res.destroyed&&!late.accepted.res.headersSent&&ownsCarrier(late.accepted.req.socket)
 return Object.freeze({
  ready,
  admission:()=>late?ready():undefined,
  mux:()=>ready()?late.mux:undefined,
  async wait(mux,deadlineAt){
   const deadline=Math.min(row.deadline,deadlineAt)
   if(row.phase!=='starting'||!row.carrierClaimed||late||!current()||!Number.isFinite(deadline)||deadline<=performance.now())throw Error('PAIR_FINAL_AUTH_OWNER_UNCONFIRMED')
   const request=Promise.withResolvers(),response=Promise.withResolvers()
   late={mux,request,response,deadline}
   row.lateRead=late;row.phase='finalizing';row.ended=true
   late.timer=setTimeout(fail,Math.max(1,Math.ceil(deadline-performance.now())))
   const {req,res}=await request.promise
   if(!valid())throw Error('PAIR_FINAL_AUTH_OWNER_UNCONFIRMED')
   return {req,res,valid}
  },
  async hold(peer,attemptId,req,res){
   if(!ready()||!samePeer(peer)||row.grant.attemptId!==attemptId||!stageCurrent()||!ready()||!samePeer(peer)||req.aborted||req.socket.destroyed||res.destroyed||res.headersSent||!ownsCarrier(req.socket))return undefined
   // Reservation is one-use and synchronous before the waiter wakes.
   late.accepted={req,res};late.request.resolve(late.accepted)
   return late.response.promise
  },
  complete(seal,project){
   if(row.phase!=='terminal'||late?.completionEntered||row.finalReadControlSealed||!valid())return false
   late.completionEntered=true
   if(seal(late.accepted.req,late.accepted.res)!==true||row.finalReadControlSealed!==true)return false
   clearTimeout(late.timer);late.response.resolve(project());return true
  },
  fail,
 })
}
export function createPlannedClientHandoff(ctx,controller){
 const profile=orig(ctx.get('profileContext')),gateway=orig(ctx.get('typertGateway')),web=orig(ctx.get('webServer'))
 if(!profile||!gateway||!web||typeof gateway.observePlannedUpdateClient!=='function')throw Error('PAIR_PLANNED_UPDATE_NATIVE_OWNER_UNAVAILABLE')
 // The public panel remains the same authorized owner until its exact final
 // response. Native update teardown must then live on the already existing
 // original profile root rather than read services through the retired UI fiber.
 const nativeCtx=process.env.PAIR_M25_NATIVE_ROOT_QUALIFICATION==='1'?ctx[Symbol.for('cordis.root')]:ctx
 if(!nativeCtx||process.env.PAIR_M25_NATIVE_ROOT_QUALIFICATION==='1'&&
    (orig(nativeCtx.fiber).uid!==0||orig(nativeCtx.get('profileContext'))!==profile||orig(nativeCtx.get('loader'))!==orig(ctx.get('loader'))||
     orig(nativeCtx.get('typertGateway'))!==gateway||orig(nativeCtx.get('webServer'))!==web))throw Error('PAIR_PLANNED_UPDATE_ROOT_OWNER_UNAVAILABLE')

 const deferCarrier=process.env.PAIR_M26_DEFER_CARRIER_QUALIFICATION==='1'&&process.env.PAIR_M26_FINAL_BUSINESS_QUALIFICATION==='1'
 const carrierFirst=process.env.PAIR_M27_CARRIER_FIRST_QUALIFICATION==='1'&&process.env.PAIR_M26_FINAL_BUSINESS_QUALIFICATION==='1'&&process.connected
 const profileId=randomUUID(),sameProfile=()=>orig(ctx.get('profileContext'))===profile&&orig(ctx.get('typertGateway'))===gateway&&orig(ctx.get('webServer'))===web
 let active
 const ownerMatches=(row,peer)=>row&&row.peer===orig(peer)&&!row.peer.signal.aborted&&sameProfile()
 const stageMatches=grant=>{const stage=controller.status();return stage.phase==='staged'&&stage.stageVerified===true&&stage.generation===grant.stageGeneration&&stage.releaseIdentity===grant.releaseIdentity&&stage.installAuthorized===false&&stage.restartEligible===false}
 const publicState=row=>({phase:row.phase==='carrier-prepared'?'terminal':row.phase==='carrier-authorized'?'starting':row.phase,...(row.phase==='carrier-prepared'?{awaitingCarrierOwner:true}:{}),grant:row.grant,...(row.ended===undefined?{}:{ended:row.ended}),...((row.phase==='terminal'&&typeof row.sealFinalReadControl==='function'&&!row.finalReadControlSealed||row.phase==='finalizing'&&row.lateRead&&!row.lateRead.accepted)?{finalReadEligible:true}:{}),restartEligible:false,installAuthorized:false})
 function currentTokenOwner(row){
  try{
   if(process.platform!=='win32'||!carrierFirst||active!==row||!ownerMatches(row,row.peer)||performance.now()>=row.deadline)return undefined
   const peerFiber=orig(row.peer.ctx.fiber),tokenRoot=orig(peerFiber.parent.fiber),entry=orig(tokenRoot.entry)
   const registry=[...nativeCtx.registry.values()].flatMap(runtime=>[...runtime.fibers]).map(orig)
   if(peerFiber.uid===null||peerFiber.state!==2||tokenRoot.uid===null||tokenRoot.state!==2||!registry.includes(peerFiber)||!registry.includes(tokenRoot)||
      entry?.id!=='include:authentication-token'||entry.options?.name!=='@deepseek-ai/dsh-host-authentication-token'||orig(entry.fiber?.ctx.fiber)!==tokenRoot)return false
   return Reflect.get(tokenRoot,Symbol.for('@pair/native-token-final-owner/v1'))
  }catch{return undefined}
 }
 function ownsRetainedStatusCarrier(row,socket){
  try{return carrierStatusReadPaused(row)&&currentTokenOwner(row)?.ownsLiveUpdateHttpCarrier(row.peer,socket)===true}catch{return false}
 }
 function lateReadReady(){return active?.lateContinuation?.ready()===true}
 // Once the late phase is entered, never fall back to an ordinary terminal
 // request, even if the held request vanished or the outcome is unknown.
 function lateReadAdmission(){return active?.lateContinuation?.admission()}
 function authorizeLateRead(request){
  const row=active
  if(!lateReadReady()||request.transport!=='http'||request.method!=='POST')return false
  const headers=request.headers
  if(!['127.0.0.1','::1','::ffff:127.0.0.1'].includes(request.socket?.remoteAddress)||!/^127\.0\.0\.1:[1-9][0-9]{0,4}$/.test(headers.host??'')||headers.origin!=='http://'+headers.host||headers['x-pair-update']!=='1'||headers['content-type']!=='application/json')return false
  return currentTokenOwner(row)?.prepareLateUpdateRead(row.peer,row.lateContinuation.mux(),{...request,url:request.url.href})===true
 }
 async function holdLateRead(peer,attemptId,req,res){
  return active?.lateContinuation?.hold(peer,attemptId,req,res)
 }
 function observeProductReadiness(){
  if(process.platform!=='win32'||!carrierFirst||!sameProfile())return {ready:false,missingKb:false}
  try{return captureNativeProductUpdateOwners(nativeCtx,originalSymbol).readiness()}catch{return {ready:false,missingKb:false}}
 }
 function arm(peer,{clientId,stageGeneration,releaseIdentity}){
  let phase='owner-input'
  try{
  if(!canArmPlannedCarrierAttempt(active,process.platform==='win32'))return armRefusal('active-attempt')
  if(!sameProfile()||!peer||peer.principal.kind!=='owner'||!uuid(clientId)||!uuid(stageGeneration)||typeof releaseIdentity!=='string'||!/^[a-f0-9]{64}$/.test(releaseIdentity))return armRefusal(phase)
  phase='native-client'
  const binding=gateway.observePlannedUpdateClient(orig(peer),clientId,process.env.PAIR_M19_QUALIFICATION==='1',process.env.PAIR_M21_TRANSPORT_QUALIFICATION==='1'&&process.env.PAIR_M19_JOINT_QUALIFICATION==='1')
  const grant=Object.freeze({attemptId:randomUUID(),profileId,stageGeneration,releaseIdentity,clientId,streams:binding.streams})
  phase='native-client-binding'
  if(!binding.valid())return armRefusal(phase)
  phase='stage-binding'
  if(!stageMatches(grant))return armRefusal(phase)
  phase='product-owners'
  const productOwners=carrierFirst?captureNativeProductUpdateOwners(nativeCtx,originalSymbol):undefined
  if(process.platform==='win32'&&carrierFirst&&!productOwners.readiness().ready)return armRefusal(phase)
  phase='business-owners'
  const jointBusiness=process.env.PAIR_M19_JOINT_QUALIFICATION==='1'?capturePlannedNativeBusinessQualification(nativeCtx,originalSymbol,productOwners,binding.omittedObservers):undefined
  const armedAt=performance.now()
  active={peer:orig(peer),grant,binding,jointBusiness,phase:'armed',armedAt,deadline:armedAt+20000,...(productOwners?{productOwners}:{})}
  return publicState(active)
  }catch(error){try{if(error&&typeof error==='object'){const code=error.code??error.message;armFailures.set(error,Object.freeze({phase,code:armFailureCodes.has(code)?code:'unclassified'}))}}catch{/* preserve original throw */}throw error}
 }
 function start(peer,{attemptId}){
  const row=active
  if(!ownerMatches(row,peer)||row.grant.attemptId!==attemptId||row.phase!=='armed'||performance.now()>=row.deadline||!row.binding.valid()||!stageMatches(row.grant))return {state:refuse()}
  row.phase='starting'
  let invoked=false
  return {state:publicState(row),afterResponse:()=>{
   if(invoked)return;invoked=true
   // The accepted authenticated start HTTP request is still a native input
   // obligation until its response handler actually finishes.
   void (async()=>{
    const stillStarting=()=>active===row&&row.phase==='starting'&&sameProfile()&&performance.now()<row.deadline
    const confirm=()=>active===row&&row.phase==='starting'&&ownerMatches(row,row.peer)&&row.binding.valid()&&stageMatches(row.grant)&&performance.now()<row.deadline
    if(carrierFirst){
     // Only the inherited original Carrier can begin the native gate.
     await authorizeCarrierAfterStartResponse({web,row,stillStarting,confirm,notify:message=>process.send(message)})
     return
    }
    while(web.inputActive!==0){if(!stillStarting()){row.phase='refused';return}await new Promise(resolve=>setTimeout(resolve,5))}
    if(!confirm()){row.phase='refused';return}
    const expected=row.jointBusiness?.expected??Object.fromEntries(['webServer','typertGateway','pluginManager','configEditor','hmr','loader','workspaceController','workspaceRegistry','storageDomain','deviceHub','sessionController'].map(name=>[name,orig(ctx.get(name))]))
    const result=await beginNativePlannedSessionUiHandoff({ctx:nativeCtx,expected,originalSymbol,qualificationOnly:true,timeoutMs:Math.max(1,Math.floor(row.deadline-performance.now())),jointBusiness:row.jointBusiness,planned:{grant:row.grant,finalPeer:row.peer,retainedSources:row.binding.retainedSources,retainedEndpoints:row.binding.retainedEndpoints,observers:row.binding.observers??[],finalStreams:row.binding.finalStreams??[],carrierFinal:row.binding.carrierFinal===true,omittedObservers:row.binding.omittedObservers??[],valid:()=>ownerMatches(row,row.peer)&&row.binding.valid(),reopenedScope:()=>ownerMatches(row,row.peer)&&row.binding.reopenedScope()}}).prepare({deferBusiness:deferCarrier})
    row.receipt=result.receipt
    if(result.ownedPreparation){row.ownedPreparation=result.ownedPreparation;row.ended=true;row.phase='carrier-prepared';return}
    if(result.receipt.kind==='retired-native-session-ui-followers-qualification'){
     row.reopen=result.reopen;row.sealFinalReadControl=result.sealFinalReadControl;row.ended=true;row.phase=process.env.PAIR_M21_TRANSPORT_QUALIFICATION==='1'&&result.receipt.jointBusiness?.kind==='unknown-grouped-native-business'?'unknown':'terminal'
    }else if(result.receipt.reopened===true){row.ended=false;row.phase='refused'}
    else row.phase='unknown'
   })().catch(()=>{row.phase='unknown'})
  }}
 }
 // Called only by the original native profile resolver handling the already
 // authenticated inherited Carrier stop binding; never a public HTTP action.
 function claimNativeCarrierParticipant(carrierBinding,callerRoot,canonicalScope){
  const row=active,root=orig(nativeCtx.fiber)
  // Fixed private qualification observation only. It cannot extend the arm
  // window, repair a stale binding or replace the canonical owner proof.
  const claimObservation=phase=>{
   if(process.platform!=='win32'||!carrierFirst||!row?.carrierRequested||row.claimObserved)return
   row.claimObserved=true
   try{process.send({type:'pair-runtime-update-handoff-claim',phase,elapsedMs:Math.round(performance.now()-row.armedAt)},()=>{})}catch{/* observation only */}
  }
  if(!carrierFirst||orig(callerRoot?.fiber)!==root||orig(callerRoot.get('profileContext'))!==profile||orig(callerRoot.get('loader'))!==orig(nativeCtx.get('loader'))||root.uid!==0||!row||row.phase!=='carrier-authorized'||row.carrierClaimed||!ownerMatches(row,row.peer)||!row.binding.valid()||!stageMatches(row.grant)||row.binding.carrierFinal!==true||!row.jointBusiness||!row.productOwners){claimObservation('owner-refused');return undefined}
  if(performance.now()>=row.deadline){claimObservation('expired');return undefined}
  if(carrierBinding.generation!==row.grant.stageGeneration||carrierBinding.releaseSha256!==row.grant.releaseIdentity){claimObservation('owner-refused');return undefined}
  // Current normal profile mounts exactly one additional in-memory native
  // picker entry through its original configured auto owner. Capture its
  // actual generated entry/fiber; never admit an arbitrary dynamic root.
  let pickerScope
  const configuredRosterMatches=()=>{
   try{
    const loader=orig(nativeCtx.get('loader')),include=orig(loader.resolve('include')),tree=orig(include.subtree),group=orig(tree.root)
    if(orig(loader.store.include)!==include||orig(include.parent)!==orig(loader.root)||include.options.name!=='cordis:include'||include.options.disabled===true||orig(tree.ctx.fiber.entry)!==include||orig(group.tree)!==tree)return false
    const expected=canonicalScope.configuredEntryRoster,rows=group.data
    if(!Array.isArray(expected)||!Array.isArray(rows)||rows.length!==expected.length||new Set(rows.map(x=>x.id)).size!==rows.length)return false
    const top=Object.values(tree.store).filter(entry=>orig(entry.parent)===group)
    if(top.length!==rows.length)return false
    const auto=orig(tree.store['directory-picker']),autoFiber=orig(auto?.fiber?.ctx.fiber),witness=autoFiber&&Object.getOwnPropertyDescriptor(autoFiber,Symbol.for('@pair/native-directory-picker-root/v1'))?.value
    const rootEntries=Object.entries(loader.store)
    if(!auto||auto.options.name!=='@deepseek-ai/dsh-host-directory-picker-auto'||auto.options.disabled===true||orig(auto.parent)!==group||orig(autoFiber?.entry)!==auto||!witness||witness.owner!==autoFiber||witness.ownerUid!==autoFiber.uid||typeof witness.valid!=='function'||!witness.valid())return false
    const pickerEntry=orig(witness.entry),pickerFiber=orig(witness.fiber?.ctx.fiber),picker=orig(nativeCtx.get('directoryPicker')),controller=orig(nativeCtx.get('directoryPickerController'))
    const controllerEntry=orig(tree.store['workspace-controller']),controllerRoot=orig(controllerEntry?.fiber?.ctx.fiber)
    const implementations=Reflect.ownKeys(orig(nativeCtx.reflect).store).map(key=>orig(nativeCtx.reflect).store[key])
    const pickerRows=implementations.filter(row=>row.name==='directoryPicker'),controllerRows=implementations.filter(row=>row.name==='directoryPickerController'),controllerFiber=orig(controllerRows[0]?.ctx.fiber)
    const belongsToController=()=>{const seen=new Set();for(let fiber=controllerFiber;fiber&&!seen.has(fiber);fiber=orig(fiber.parent?.fiber)){if(fiber===controllerRoot)return true;if(fiber.uid===0)return false;seen.add(fiber)}return false}
    if(rootEntries.length!==2||!pickerEntry||pickerEntry===include||pickerEntry.options?.name!=='@deepseek-ai/dsh-host-directory-picker-native'||Object.keys(pickerEntry.options).sort().join('|')!=='id|name'||orig(pickerEntry.parent)!==orig(loader.root)||orig(loader.store[pickerEntry.options.id])!==pickerEntry||orig(pickerEntry.fiber?.ctx.fiber)!==pickerFiber||orig(pickerFiber?.entry)!==pickerEntry||witness.fiberUid!==pickerFiber.uid)return false
    // Actual provider has one native consumer. Its admitted physical child
    // lifetime belongs to the existing launcher profile use ledger.
    if(!picker||typeof picker.nativeUpdateOwnerMatches!=='function'||!picker.nativeUpdateOwnerMatches(profile,pickerFiber,canonicalScope.kind==='pair-canonical-windows-root-qualification'?'win32':'darwin')||picker.capability().kind!=='native'||pickerRows.length!==1||orig(pickerRows[0].value)!==picker||orig(pickerRows[0].ctx.fiber)!==pickerFiber||pickerRows[0].dependents.size!==1||![...pickerRows[0].dependents].some(f=>orig(f)===controllerFiber)||!controller||!controllerRoot||orig(controllerFiber?.entry)!==controllerEntry||!belongsToController()||controllerRows.length!==1||orig(controllerRows[0].value)!==controller||orig(controllerRows[0].ctx.fiber)!==controllerFiber||controllerRows[0].dependents.size!==0)return false
    if(!autoFiber.getEffects().some(effect=>effect.label==='directory-picker-auto: backend entry'))return false
    if(!pickerScope)pickerScope={autoFiber,witness,pickerEntry,pickerFiber,picker,controllerFiber,controller,pickerRow:pickerRows[0],controllerRow:controllerRows[0]}
    else if(pickerScope.autoFiber!==autoFiber||pickerScope.witness!==witness||pickerScope.pickerEntry!==pickerEntry||pickerScope.pickerFiber!==pickerFiber||pickerScope.picker!==picker||pickerScope.controllerFiber!==controllerFiber||pickerScope.controller!==controller||pickerScope.pickerRow!==pickerRows[0]||pickerScope.controllerRow!==controllerRows[0])return false
    return rows.every((row,i)=>{
     const entry=orig(tree.store[row.id]),wanted=expected[i]
     return entry&&orig(entry.parent)===group&&entry.options===row&&wanted?.id===row.id&&wanted.name===row.name&&wanted.disabled===(row.disabled===true)
    })
   }catch{return false}
  }
  const canonicalValid=()=>(canonicalScope?.kind==='pair-canonical-mac-root-qualification'&&process.platform==='darwin'||canonicalScope?.kind==='pair-canonical-windows-root-qualification'&&windowsNativeUpdateRootMatches(nativeCtx,canonicalScope))&&canonicalScope.profileDir===profile.dir&&typeof canonicalScope.verify==='function'&&canonicalScope.verify(nativeCtx,carrierBinding)===true&&configuredRosterMatches()
  if(canonicalScope?!canonicalValid():createHash('sha256').update(readFileSync(join(profile.dir,'package.json'))).digest('hex')!==carrierBinding.priorProfileStamp){claimObservation('canonical-scope-refused');return undefined}
  row.carrierClaimed=true;claimObservation('accepted')
  const epoch=randomUUID(),planned={grant:row.grant,finalPeer:row.peer,ownsRetainedStatusCarrier:socket=>ownsRetainedStatusCarrier(row,socket),retainedSources:row.binding.retainedSources,retainedEndpoints:row.binding.retainedEndpoints,observers:row.binding.observers??[],finalStreams:row.binding.finalStreams??[],carrierFinal:row.binding.carrierFinal===true,omittedObservers:row.binding.omittedObservers??[],valid:()=>ownerMatches(row,row.peer)&&row.binding.valid(),reopenedScope:()=>ownerMatches(row,row.peer)&&row.binding.reopenedScope()}
  const lateWindows=canonicalScope?.kind==='pair-canonical-windows-root-qualification'&&process.platform==='win32'&&windowsNativeUpdateRootMatches(nativeCtx,canonicalScope)
  if(lateWindows){
   row.lateContinuation=createLateFinalReadContinuation(row,{
    current:()=>!!currentTokenOwner(row),samePeer:peer=>ownerMatches(row,peer),
    ownsCarrier:socket=>currentTokenOwner(row)?.ownsLiveUpdateHttpCarrier(row.peer,socket)===true,stageCurrent:()=>stageMatches(row.grant),
   })
   planned.awaitFinalRead=row.lateContinuation.wait
  }
  let entered=false,settled=false,prepared,result,rootWitness,rootTerminal,disposalEvidence
  // Private qualification evidence only: preserve original native witness
  // result before translating an unknown native closure to the public refusal.
  // No readiness input, public route, retry or second lifecycle authority.
  const nativeRootFacts=()=>{try{return {uid:root.uid,state:root.state,runtimeNull:root.runtime===null,runnerEpoch:root._runner.epoch,provisions:root.provisions.size,disposables:root._disposables.length,nativeOperations:root._updateNativeOperations,registryLiveFibers:[...nativeCtx.registry.values()].reduce((n,r)=>n+r.fibers.size,0)}}catch{return {observation:'native-root-facts-unavailable'}}}
  const rootCloseDiagnostic={closeEntered:false,ownerCloseEntered:false,ownerCloseSettled:false,confirmationEntered:false}
  row.rootCloseDiagnostic=rootCloseDiagnostic
  const hash=value=>createHash('sha256').update(JSON.stringify(value)).digest('hex')
  const drainTraceStart=performance.now(),acceptDrainTrace=createQualificationNativeDrainTrace()
  const observe=(phase,owner,receipt)=>{
   if(process.platform!=='win32'||!row.carrierClaimed||!row.carrierRequested)return
   const diagnostic=qualificationNativeDrainDiagnostic({phase,owner,elapsedMs:Math.round(performance.now()-drainTraceStart),kind:receipt?.kind,reason:receipt?.reason,reopened:receipt?.reopened,irreversible:receipt?.irreversible,missing:receipt?.actualProductOwnerMissing})
   if(!acceptDrainTrace(diagnostic))return
   try{process.send({type:'pair-runtime-update-handoff-drain',diagnostic},()=>{})}catch{/* actual native gate result unchanged */}
  }
  const requireBudget=signal=>{signal.throwIfAborted();if(performance.now()>=row.deadline)throw Error('PAIR_CARRIER_UPDATE_DEADLINE')}
  const waitFinal=(promise,signal)=>{requireBudget(signal);return new Promise((resolve,reject)=>{const abort=()=>reject(signal.reason);signal.addEventListener('abort',abort,{once:true});void promise.then(resolve,reject).finally(()=>signal.removeEventListener('abort',abort))})}
  return Object.freeze({id:'pair-native-profile',fence(deadlineAt){
   if(entered||active!==row||row.phase!=='carrier-authorized'||!Number.isFinite(deadlineAt)||deadlineAt<=performance.now()||!planned.valid()||!stageMatches(row.grant))throw Error('PAIR_CARRIER_ADMISSION_CHANGED')
   entered=true;row.deadline=deadlineAt;row.phase='starting';observe('fence-entry')
   const begin=beginNativePlannedSessionUiHandoff({ctx:nativeCtx,expected:row.jointBusiness.expected,originalSymbol,qualificationOnly:true,timeoutMs:Math.min(30000,Math.max(1,Math.floor(deadlineAt-performance.now()))),deadlineAt,jointBusiness:row.jointBusiness,planned,productOwners:row.productOwners,observe})
   return Object.freeze({epoch,async drain(signal){
    signal.throwIfAborted();try{result=await begin.prepare({deferBusiness:true,signal});row.receipt=result.receipt;observe('prepare-result',undefined,result.receipt);prepared=result.ownedPreparation;settled=true;signal.throwIfAborted()}catch(error){settled=true;throw error}
    if(!prepared||!prepared.valid())throw Error('PAIR_CARRIER_BUSINESS_PREPARATION_UNCONFIRMED')
    // The launcher-only scope validates actual canonical source/profile bytes
    // and mounted roster; it cannot substitute for native held owner gates.
    if(!canonicalValid())throw Error('PAIR_COMPLETE_NATIVE_ROOT_ADMISSION_UNQUALIFIED')
    observe('root-witness');rootWitness=prepared.prepareRootWitness(canonicalValid);requireBudget(signal)
    if(!rootWitness.valid()||!prepared.valid())throw Error('PAIR_NATIVE_ROOT_PREPARATION_CHANGED');observe('root-witness-ready')
    return hash({binding:carrierBinding,epoch,grant:row.grant,preparation:result.receipt.jointBusiness})
   },reopen(){
    observe('reopen')
    if(!settled)throw Error('PAIR_CARRIER_PREPARATION_STILL_PENDING')
    if(rootWitness&&!rootWitness.reopen())throw Error('PAIR_CARRIER_ROOT_PREPARATION_STALE')
    if(prepared){if(prepared.reopen()!==true)throw Error('PAIR_CARRIER_REOPEN_UNCONFIRMED');row.ended=true;row.phase='reopened'}
    else if(result?.reopen){if(result.reopen()!==true)throw Error('PAIR_CARRIER_REOPEN_UNCONFIRMED');row.ended=true;row.phase='reopened'}
    else if(result?.receipt.reopened===true){row.ended=false;row.phase='refused'}
    else throw Error('PAIR_CARRIER_REOPEN_UNCONFIRMED')
    observe('reopened')
   },async closeThroughOriginalOwner(close,signal){
    requireBudget(signal);observe('root-close-witness-check');if(!rootWitness?.valid())throw Error('PAIR_NATIVE_ROOT_PREPARATION_CHANGED')
    observe('root-close-business-check');if(!prepared?.valid())throw Error('PAIR_NATIVE_ROOT_PREPARATION_CHANGED')
    observe('root-close-canonical-check');if(!canonicalValid())throw Error('PAIR_NATIVE_ROOT_PREPARATION_CHANGED')
    observe('irreversible-entry');rootCloseDiagnostic.closeEntered=true;rootCloseDiagnostic.beforeNativeRootClose=nativeRootFacts()
    let terminal;try{terminal=await rootWitness.closeThroughOriginalOwner(async()=>{observe('root-witness-owner-enter')
     // One parent witness observes all original selected/remaining effects.
     // No panel-owned physical commit or re-acquisition exists in this route.
     const completed=await prepared.commit(signal);requireBudget(signal)
     if(completed.receipt.jointBusiness?.kind!=='retired-joined-native-selection-qualification'||completed.productRetired?.length!==4||typeof completed.sealFinalReadControl!=='function')throw Error('PAIR_CARRIER_NAMED_RETIREMENT_UNCONFIRMED')
     row.receipt=completed.receipt;row.sealFinalReadControl=completed.sealFinalReadControl;row.finalAuthReady=Promise.withResolvers();row.ended=true;row.phase='terminal'
     observe('final-auth-ready')
     if(row.lateRead&&!row.lateContinuation.complete((req,res)=>sealTerminalReadControlQualification(row.peer,row.grant.attemptId,req,res),()=>publicState(row)))throw Error('PAIR_FINAL_AUTH_OWNER_UNCONFIRMED')
     const pending=await waitFinal(row.finalAuthReady.promise,signal);requireBudget(signal);row.finalAuth=undefined
     observe('final-auth');const final=await pending.finish();requireBudget(signal)
     if(!final.actualNaturalNamedPeerRetired||!final.actualNativeHttpListenerClosed||!final.actualCompatibilityPeerClosed||!Array.isArray(final.actualNativeTransportRootsClosed)||final.actualNativeTransportRootsClosed.length!==4)throw Error('PAIR_CARRIER_FINAL_TRANSPORT_UNCONFIRMED')
     disposalEvidence={selected:completed.receipt.jointBusiness,productRetired:completed.productRetired,final};rootCloseDiagnostic.disposalEvidence=disposalEvidence;requireBudget(signal)
     observe('root-dispose');rootCloseDiagnostic.ownerCloseEntered=true
     try{await close();rootCloseDiagnostic.ownerCloseSettled=true}catch(error){
      try{rootCloseDiagnostic.ownerCloseError={name:error instanceof Error?error.name:'non-error',...typeof error?.code==='string'&&/^[A-Z0-9_:-]{1,100}$/.test(error.code)?{code:error.code}:{},...typeof error?.message==='string'&&/^PAIR_[A-Z0-9_-]{1,120}$/.test(error.message)?{message:error.message}:{}}}catch{rootCloseDiagnostic.ownerCloseError={name:'unavailable'}}
      throw error
     }finally{rootCloseDiagnostic.afterOwnerClose=nativeRootFacts()}
     requireBudget(signal)
    })}finally{row.lateContinuation?.fail()}
    observe('root-witness-result',undefined,terminal);rootCloseDiagnostic.originalNativeWitnessTerminal=terminal;rootCloseDiagnostic.afterNativeWitness=nativeRootFacts();rootCloseDiagnostic.deadlineRemainingMs=row.deadline-performance.now();requireBudget(signal)
    if(terminal.kind!=='closed-native-named-fiber-qualification'||!terminal.actualOwnedRootTerminal||root.uid!==null||root.provisions.size!==0||[...nativeCtx.registry.values()].some(runtime=>runtime.fibers.size>0))throw Error('PAIR_NATIVE_OWNED_ROOT_TERMINAL_UNCONFIRMED')
    rootTerminal=terminal
   },async confirmDisposed(signal){
    observe('root-confirm');rootCloseDiagnostic.confirmationEntered=true;requireBudget(signal);if(!rootTerminal||!disposalEvidence||root.uid!==null||root.provisions.size!==0||[...nativeCtx.registry.values()].some(runtime=>runtime.fibers.size>0))throw Error('PAIR_NATIVE_ROOT_TERMINAL_UNCONFIRMED')
    const digest=hash({binding:carrierBinding,epoch,rootTerminal,...disposalEvidence});requireBudget(signal);rootCloseDiagnostic.confirmationDigest=digest;observe('root-confirmed');return digest
   }})
  }})
 }
 // Only the original inherited Carrier's positively observed reversible
 // refusal can resolve an unclaimed starting row. Claimed rows must already
 // have completed their own native reopen; this cannot synthesize an END.
 function confirmCarrierLiveRefusal(callerRoot,binding,attemptId,reason,canonicalScope){
  const row=active
  if(process.platform!=='win32'||!carrierFirst||orig(callerRoot?.fiber)!==orig(nativeCtx.fiber)||!windowsNativeUpdateRootMatches(callerRoot,canonicalScope)||!row||!ownerMatches(row,row.peer))return false
  const projected=projectCarrierLiveRefusal(row,binding,attemptId,reason)
  if(!projected)return false
  Object.assign(row,projected);return true
 }
 function status(peer,{attemptId}){
  return ownerMatches(active,peer)&&active.grant.attemptId===attemptId?publicState(active):refuse()
 }
 function cancelArmed(peer,{attemptId}){
  const row=active
  if(!ownerMatches(row,peer)||row.grant.attemptId!==attemptId||row.phase!=='armed')return refuse()
  row.phase='refused';row.ended=false;return publicState(row)
 }
 // Native supervisor qualification seat only. No ordinary public route can
 // claim stopped authority or force a source whose original closure is unknown.
 function observeQualification(){return active&&{...publicState(active),receipt:active.receipt,...(active.rootCloseDiagnostic?{nativeRootCloseDiagnostic:active.rootCloseDiagnostic}:{}),...(active.carrierClaimed?{carrierOwned:true}:{}),...(active.phase==='carrier-authorized'?{nativePhase:'carrier-authorized'}:{}),...(active.ownedPreparation?{nativePhase:'carrier-prepared',sameHeldCarrierPreparationValid:active.ownedPreparation.valid(),carrierDeadline:active.ownedPreparation.deadline}: {})}}
 function cancelTerminalQualification(attemptId){
  const row=active
  if(!ownerMatches(row,row?.peer)||row.grant.attemptId!==attemptId||!['terminal','carrier-prepared'].includes(row.phase)||!(row.reopen||row.ownedPreparation)||!row.binding.reopenedScope()||!stageMatches(row.grant))return refuse()
  if(row.ownedPreparation){if(row.ownedPreparation.reopen()!==true)return refuse();row.ownedPreparation=undefined}
  else if(row.reopen()!==true)return refuse()
  row.phase='reopened';return publicState(row)
 }
 // Explicit isolated supervisor continuation only, after the actual final
 // status response settled. Do not conflate sealed status with root stop.
 function sealTerminalReadControlQualification(peer,attemptId,req,res){
  const row=active
  if(process.env.PAIR_M23_FINAL_AUTH_QUALIFICATION!=='1'||!ownerMatches(row,row?.peer)||
   row.grant.attemptId!==attemptId||!ownerMatches(row,peer)||row.phase!=='terminal'||typeof row.sealFinalReadControl!=='function'||
   row.finalReadControlSealed||!stageMatches(row.grant)||performance.now()>=row.deadline)return false
  const finalAuth=row.sealFinalReadControl(req,res)
  if(!finalAuth||typeof finalAuth.finish!=='function')return false
  row.finalReadControlSealed=true;row.finalAuth=finalAuth
  if(row.carrierClaimed)row.finalAuthReady?.resolve(finalAuth)
  return true
 }
 async function finishTerminalFinalAuthQualification(attemptId){
  const row=active
  if(process.env.PAIR_M23_FINAL_AUTH_QUALIFICATION!=='1'||!sameProfile()||row?.grant.attemptId!==attemptId||
   row.phase!=='terminal'||row.carrierClaimed||!row.finalReadControlSealed||!row.finalAuth||!stageMatches(row.grant)||performance.now()>=row.deadline)return refuse()
  const pending=row.finalAuth;row.finalAuth=undefined
  try{return await pending.finish()}catch(error){return {phase:'unknown',reason:String(error?.message??'final-auth-unconfirmed'),restartEligible:false,stopAuthorized:false,installAuthorized:false}}
 }
 return {arm,start,status,cancelArmed,observeProductReadiness,pauseOrdinaryStatus:()=>carrierFirst&&carrierStatusReadPaused(active),retainOrdinaryStatusCarrier:socket=>ownsRetainedStatusCarrier(active,socket),lateReadAdmission,authorizeLateRead,holdLateRead,observeQualification,cancelTerminalQualification,sealTerminalReadControlQualification,finishTerminalFinalAuthQualification,claimNativeCarrierParticipant,confirmCarrierLiveRefusal}
}
