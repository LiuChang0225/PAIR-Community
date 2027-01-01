/** Explicit qualification patch only; native host authentication, no Agent tool. */
import {createUpdatePanelController} from '../update-panel-controller.mjs'
import {createPlannedClientHandoff,qualificationHandoffArmDiagnostic} from '../planned-client-handoff.mjs'
import {windowsNativeUpdateRootMatches} from '../native-admission.mjs'
import {selectColdCanonicalMeetingQualification,verifyCanonicalCurrentReady} from '../startup-update.mjs'
import {readUpdatePhysical} from '../local-source.mjs'
import {dirname} from 'node:path'
import {windowsChildUpdatePanel,canonicalWindowsProfileStamp} from '../windows-update-owner.mjs'
// The historical Mac source-profile implementation is intentionally not
// included in a sealed Windows runtime. The native Windows owner supplies
// its own verified installed-profile evidence through the same panel.
const {canonicalPriorProfileStamp,inspectCanonicalUpdateInstalledSix,createCanonicalInstalledPreferenceWitness} =
 process.platform==='darwin'?await import('../../../apps/pair-web/canonical-source-profile.mjs'):{}

const prefix='/api/pair-enterprise-update-qualification'
export const inject=['webServer']
const reply=(res,status,value)=>{const encoded=JSON.stringify(value);res.writeHead(status,{'Content-Type':'application/json; charset=utf-8','Cache-Control':'no-store','X-Content-Type-Options':'nosniff','Content-Length':Buffer.byteLength(encoded)});res.end(encoded)}
const isLocal=req=>['127.0.0.1','::1','::ffff:127.0.0.1'].includes(req.socket.remoteAddress)&&/^127\.0\.0\.1:[1-9][0-9]{0,4}$/.test(req.headers.host??'')
async function input(req,max=256){let n=0;const chunks=[];for await(const chunk of req){n+=chunk.length;if(n>max)throw Error('invalid');chunks.push(chunk)}return Buffer.concat(chunks).toString('utf8')}
// The same native-panel exact authenticated status route. The Windows
// original Carrier row alone suppresses its own ordinary polls after the
// zero-input/start-response transition and before the existing full fence.
// No ordinary business request, owner scope or terminal read is changed.
export function registerNativeHandoffStatus(scope,handoff,windows,successorMatches){
 if(handoff&&process.env.PAIR_M19_JOINT_QUALIFICATION==='1'){
  const route={kind:'exact',path:prefix+'/handoff-status',auth:'required',handler:async(req,res,peer)=>{
   if(peer?.principal.kind!=='owner'||!isLocal(req))return reply(res,403,{error:'owner-required'})
   if(req.method!=='POST'||req.headers.origin!=='http://'+req.headers.host||req.headers['x-pair-update']!=='1'||req.headers['content-type']!=='application/json')return reply(res,403,{error:'same-origin-required'})
   try{const args=JSON.parse(await input(req,512));if(!args||typeof args!=='object'||Array.isArray(args)||typeof args.attemptId!=='string')throw Error('invalid')
    if(Object.keys(args).length===2&&args.finalReadControl===true&&process.env.PAIR_M23_FINAL_AUTH_QUALIFICATION==='1'){
     let state=handoff.status(peer,args)
     if(windows&&state.phase==='finalizing'){
      state=await handoff.holdLateRead(peer,args.attemptId,req,res)
      if(state?.phase!=='terminal')return reply(res,409,{phase:'unknown',restartEligible:false,installAuthorized:false})
     }else if(state.phase!=='terminal'||handoff.sealTerminalReadControlQualification(peer,args.attemptId,req,res)!==true)return reply(res,409,{phase:'refused',restartEligible:false,installAuthorized:false})
     const successorQualification=successorMatches(state.grant)===true
     return reply(res,200,{...state,finalReadEligible:false,finalReadAccepted:true,...successorQualification?{successorQualification:true}:{}})
    }
    if(Object.keys(args).length!==1)throw Error('invalid')
    return reply(res,200,handoff.status(peer,args))
   }catch{return reply(res,400,{error:'invalid-request'})}
  }}
  scope.effect(()=>scope.webServer.registerUpdateReadControl(route,()=>{const state=handoff.observeQualification();return ['terminal','carrier-prepared'].includes(state?.phase)||(!windows&&state?.carrierOwned===true&&state.phase==='starting')},windows,()=>windows&&handoff.pauseOrdinaryStatus()===true,socket=>windows&&handoff.retainOrdinaryStatusCarrier(socket)===true,()=>windows?handoff.lateReadAdmission?.():undefined,request=>windows&&handoff.authorizeLateRead?.(request)===true),'pair-enterprise-update-qualification: exact read-only status')
 }
}
export function apply(ctx,config){
 const windows=process.platform==='win32'&&process.arch==='x64'&&config?.qualificationOnly===true&&config.windowsQualification===true
 const winOwner=windows?windowsChildUpdatePanel():undefined
 if(!windows&&(process.platform!=='darwin'||process.arch!=='arm64'||config?.qualificationOnly!==true||process.env.PAIR_M2D_QUALIFICATION!=='1'))throw Error('qualification only')
 const controller=windows?Object.freeze(Object.fromEntries(['status','notice','check','prepare','prepareDetected'].map(name=>[name,(...args)=>winOwner.panelController()[name](...args)]))):config.currentReady?undefined:createUpdatePanelController(config)
 if(config.currentReady&&(!process.connected||process.env.PAIR_M31_CANONICAL_STATUS_QUALIFICATION!=='1'))throw Error('current native qualification owner required')
 const enabled=windows?!winOwner.selected:!config.currentReady&&config.plannedHandoffQualification===true&&process.env.PAIR_M15_QUALIFICATION==='1'
 function mount(scope){
 const handoff=enabled?createPlannedClientHandoff(scope,controller):undefined
 // All owner-visible stage readouts (including one-click Prepare) carry
 // the same actual handoff capability as Status. This is not a stop grant.
 const panelReadout=state=>{
  if(!handoff||(windows&&!windowsNativeUpdateRootMatches(scope,winOwner.scope)))return state
  if(windows&&state.phase==='staged'&&state.stageVerified===true){
   const readiness=handoff.observeProductReadiness()
   return {...state,plannedHandoffQualification:true,nativeOwnerRosterReady:readiness.ready,nativeKbOwnerMissing:readiness.missingKb}
  }
  return {...state,plannedHandoffQualification:true}
 }
 let currentController
 const getController=()=>{
  if(controller)return controller
  if(!currentController)currentController=(async()=>{
   // Original mounted native profile is the only source of identity. This
   // exact historical proof is launch-owned configuration, never HTTP input.
   const profile=scope.get('profileContext'),profileRoot=dirname(profile.home),{proof,catalogRoot,priorCatalogRoot}=config.currentReady
   const terminalReady={profileRoot,proof},current=verifyCanonicalCurrentReady(terminalReady),selection=current.selection
   const catalogManifestSha256=selection.phase==='ready'?selection.targetCatalogManifestSha256:selection.priorCatalogManifestSha256
   const verified=await inspectCanonicalUpdateInstalledSix({work:dirname(profileRoot),catalogRoot,catalogManifestSha256,priorCatalogRoot,
     priorCatalogManifestSha256:selection.priorCatalogManifestSha256,qualificationOnly:true,historicalReady:{proof,phase:proof.phase}})
   const observeInstalled=await createCanonicalInstalledPreferenceWitness({profileDir:profile.dir,home:profile.home,anchor:profile.installAnchor})
   const assertInstalledCurrent=()=>{try{return scope.get('profileContext')===profile&&profile.dir===verified.profileDir&&observeInstalled().immutableInstalledStamp===verified.immutableInstalledStamp}catch{return false}}
   if(!assertInstalledCurrent())throw Error('current native qualification owner changed')
   return createUpdatePanelController({...config,installed:current.installed,terminalReady,verifiedCurrent:current,assertInstalledCurrent})
  })()
  return currentController
 }
 // The fixture supervisor can authorize same-host source-only cancellation;
 // not an Agent tool or ordinary product activation.
 if(handoff)scope.provide('pairPlannedUpdateQualification',handoff)
 // Same original inherited Carrier channel. Only its actual armed old
 // attempt may advertise successor polling; only the new native process
 // with the exact selected signed terminal journal may answer ready.
 let successorArm,successorReady
 const successorEnabled=windows?process.connected:!config.currentReady&&process.env.PAIR_M29_CANONICAL_RESTART_QUALIFICATION==='1'&&process.connected&&config.previousReady
 const uuid=x=>typeof x==='string'&&/^[a-f0-9]{8}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{12}$/.test(x),hex=x=>typeof x==='string'&&/^[a-f0-9]{64}$/.test(x)
 const exact=(v,keys)=>v&&typeof v==='object'&&!Array.isArray(v)&&Object.keys(v).sort().join('|')===[...keys].sort().join('|')
 const successorFields=m=>uuid(m.attemptId)&&uuid(m.generation)&&hex(m.releaseSha256)&&uuid(m.carrierGeneration)
 const receiveSuccessor=m=>{
   if(!successorEnabled)return
   if(m?.type==='pair-runtime-update-successor-arm'){
    if(successorArm||successorReady||!exact(m,['type','attemptId','generation','releaseSha256','carrierGeneration'])||!successorFields(m))return
    const state=handoff?.observeQualification(),g=state?.grant
    if(state?.nativePhase!=='carrier-authorized'||g?.attemptId!==m.attemptId||g?.stageGeneration!==m.generation||g?.releaseIdentity!==m.releaseSha256)return
    successorArm=Object.freeze({...m});return
   }
   if(m?.type!=='pair-runtime-update-successor-ready'||successorArm||successorReady||!exact(m,['type','attemptId','generation','releaseSha256','carrierGeneration','intentDigest','phase'])||!successorFields(m)||!hex(m.intentDigest)||!['ready','rolled-back'].includes(m.phase))return
   try{
    if(windows){
     if(!winOwner.selected)return
     const selected=winOwner.b.cold(m.intentDigest,m.phase)
     if(selected.generation!==m.generation||selected.releaseSha256!==m.releaseSha256||selected.selectedProfileStamp!==canonicalWindowsProfileStamp(winOwner.b.profileRoot))return
     successorReady=Object.freeze({...m});return
    }
    const profile=scope.get('profileContext'),profileRoot=dirname(profile.home),highWater=JSON.parse(readUpdatePhysical(dirname(config.highWaterPath),'high-water.json',1024*1024))
    const selection=selectColdCanonicalMeetingQualification({qualificationOnly:true,profileRoot,profile:profile.dir,stateRoot:config.stateRoot,highWaterPath:config.highWaterPath,previousReady:config.previousReady,stageInput:{sourceRoot:config.sourceRoot,installed:config.installed,trust:config.trust,highWater}},{expectedIntentDigest:m.intentDigest,phase:m.phase})
    if(selection.generation!==m.generation||selection.releaseSha256!==m.releaseSha256||selection.selectedProfileStamp!==canonicalPriorProfileStamp({profileDir:profile.dir,home:profile.home}))return
    successorReady=Object.freeze({...m})
   }catch{}
 }
 registerNativeHandoffStatus(scope,handoff,windows,g=>!!successorArm&&g?.attemptId===successorArm.attemptId&&g?.stageGeneration===successorArm.generation&&g?.releaseIdentity===successorArm.releaseSha256)
 scope.effect(()=>{
 const dispose=scope.webServer.register({kind:'prefix',path:prefix,auth:'required',handler:async(req,res,peer)=>{
  if(peer?.principal.kind!=='owner'||!isLocal(req))return reply(res,403,{error:'owner-required'})
  const path=req.url
  let active
  try{active=controller??await getController()}catch{return reply(res,409,{phase:'blocked',reason:'installed-closure-unconfirmed',installAuthorized:false,restartEligible:false})}
  if(req.method==='GET'&&path===prefix+'/status')return reply(res,200,panelReadout(active.status()))
  if(req.method!=='POST'||req.headers.origin!=='http://'+req.headers.host||req.headers['x-pair-update']!=='1'||req.headers['content-type']!=='application/json')return reply(res,403,{error:'same-origin-required'})
  try{const args=JSON.parse(await input(req,handoff?512:256));if(!args||typeof args!=='object'||Array.isArray(args))throw Error('invalid')
   if(path===prefix+'/handoff-successor-status'&&successorEnabled&&exact(args,['attemptId','stageGeneration','releaseIdentity'])){
    const selected=successorReady
    if(!selected||args.attemptId!==selected.attemptId||args.stageGeneration!==selected.generation||args.releaseIdentity!==selected.releaseSha256)return reply(res,409,{phase:'waiting',installAuthorized:false})
    return reply(res,200,{phase:selected.phase,attemptId:selected.attemptId,stageGeneration:selected.generation,releaseIdentity:selected.releaseSha256,carrierGeneration:selected.carrierGeneration,installAuthorized:false})
   }
   if(handoff&&path===prefix+'/handoff-arm'&&Object.keys(args).length===3){
    const result=handoff.arm(peer,args),diagnostic=windows?qualificationHandoffArmDiagnostic(result):undefined
    return reply(res,200,diagnostic?{...result,qualificationHandoffDiagnostic:diagnostic}:result)
   }
   if(handoff&&path===prefix+'/handoff-start'&&Object.keys(args).length===1&&typeof args.attemptId==='string'){
    const result=handoff.start(peer,args)
    if(result.afterResponse)res.once('finish',result.afterResponse)
    return reply(res,200,result.state)
   }
   if(handoff&&path===prefix+'/handoff-status'&&Object.keys(args).length===1&&typeof args.attemptId==='string')return reply(res,200,handoff.status(peer,args))
   if(handoff&&path===prefix+'/handoff-cancel'&&Object.keys(args).length===1&&typeof args.attemptId==='string')return reply(res,200,handoff.cancelArmed(peer,args))
   if(path===prefix+'/notice'&&Object.keys(args).length===0)return reply(res,200,panelReadout(active.notice()))
   if(path===prefix+'/prepare-detected'&&Object.keys(args).length===1&&typeof args.releaseIdentity==='string'&&/^[a-f0-9]{64}$/.test(args.releaseIdentity))return reply(res,200,panelReadout(active.prepareDetected(args.releaseIdentity)))
   if(path===prefix+'/check'&&Object.keys(args).length===0)return reply(res,200,panelReadout(active.check()))
   if(path===prefix+'/prepare'&&Object.keys(args).length===1&&typeof args.planId==='string'&&/^[a-f0-9]{64}$/.test(args.planId))return reply(res,200,panelReadout(active.prepare(args.planId)))
   return reply(res,400,{error:'invalid-action'})
  }catch(error){
   const diagnostic=windows&&path===prefix+'/handoff-arm'?qualificationHandoffArmDiagnostic(error):undefined
   return reply(res,400,{error:'invalid-request',...diagnostic?{qualificationHandoffDiagnostic:diagnostic}:{}})
 }
 }})
 if(successorEnabled)process.on('message',receiveSuccessor)
 return()=>{if(successorEnabled)process.removeListener('message',receiveSuccessor);successorArm=undefined;successorReady=undefined;return dispose()}
 },'pair-enterprise-update-qualification: owner route')
 }
 if(enabled)ctx.inject(process.env.PAIR_M20_FINAL_QUALIFICATION==='1'?['typertGateway','configEditor','hmr','loader','workspaceController','workspaceRegistry','storageDomain','deviceHub']:['typertGateway',...(process.env.PAIR_M19_JOINT_QUALIFICATION==='1'?[]:['sessionController']),'configEditor','hmr','loader','workspaceController','workspaceRegistry','storageDomain','deviceHub','pluginManager'],mount)
 else mount(ctx)
}
