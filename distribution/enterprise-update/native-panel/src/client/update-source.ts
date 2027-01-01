/** One UI observation per native client root, never a second update authority. */
export type Data={phase:string,nativeOwnerRosterReady?:boolean,nativeKbOwnerMissing?:boolean,nativeKbReadiness?:'pending'|'unavailable'|'unknown'|'ready',generation?:string,plannedHandoffQualification?:boolean,grant?:unknown,ended?:boolean,finalReadEligible?:boolean,finalReadAccepted?:boolean,successorQualification?:boolean,attemptId?:string,stageGeneration?:string,carrierGeneration?:string,installAuthorized?:boolean,currentVersion?:string,preparationOnly?:boolean,lastResult?:'ready'|'rolled-back',lastChanged?:{id:string,version:string},installedComponents?:{id:string,version:string}[],readMetrics?:{elapsedMs:number},sourceLabel?:string,sourceReady?:boolean,stageVerified?:boolean,metadataVerified?:boolean,planId?:string,releaseIdentity?:string,notes?:string,changed?:{id:string,oldVersion?:string,version:string,bytes:number}[],totalBytes?:number}
export type Action='status'|'notice'|'check'|'prepare'|'prepare-detected'|'handoff-arm'|'handoff-start'|'handoff-status'|'handoff-cancel'|'handoff-successor-status'
type Request=(action:Action,binding?:string|Record<string,unknown>,signal?:AbortSignal)=>Promise<Data>
type NativePlannedClient=()=>{clientId:string|undefined;arm(grant:unknown):boolean;resume(grant:unknown,ended:boolean):boolean}
type Snapshot={data:Data,busy:string,open:boolean,notice:string|null,planned?:string}
export function nativeKbReadiness(status:number,value:unknown):NonNullable<Data['nativeKbReadiness']>{
 if(status===404&&value==='')return 'pending'
 if(status!==200||!value||typeof value!=='object')return 'unknown'
 const row=value as {ready?:unknown;reason?:unknown}
 if(row.ready===true)return 'ready'
 if(row.reason==='KC_SHARED_DOCUMENT_TOOLBOX_REQUIRED'||row.reason==='KC_SHARED_DOCUMENT_TOOLBOX_CHECKING')return 'pending'
 if(['KC_SHARED_DOCUMENT_TOOLBOX_INCOMPATIBLE','WINDOWS_STORAGE_UNQUALIFIED','WINDOWS_STANDARD_OWNER_UNQUALIFIED','WINDOWS_STANDARD_STORAGE_UNQUALIFIED','KC_STANDARD_SOURCE_UNAVAILABLE','KC_HOST_NOT_QUALIFIED'].some(x=>x===row.reason))return 'unavailable'
 return 'unknown'
}
const eligible=(data:Data)=>['detected','available'].includes(data.phase)&&data.metadataVerified===true&&typeof data.releaseIdentity==='string'&&/^[a-f0-9]{64}$/.test(data.releaseIdentity)
const uuid=(value:unknown):value is string=>typeof value==='string'&&/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/.test(value)
type SuccessorBinding={attemptId:string,stageGeneration:string,releaseIdentity:string}
function successorMatches(data:Data,binding:SuccessorBinding):boolean{
 return (data.phase==='ready'||data.phase==='rolled-back')&&data.attemptId===binding.attemptId&&
  data.stageGeneration===binding.stageGeneration&&data.releaseIdentity===binding.releaseIdentity&&
  uuid(data.carrierGeneration)&&data.installAuthorized===false
}
export function createUpdateClientSource(request:Request,intervalMs=60_000,nativePlannedClient?:NativePlannedClient,reloadSameView?:()=>void){
 let state:Snapshot={data:{phase:'idle'},busy:'',open:false,notice:null},disposed=false,started=false,finalReadHeld=false
 const listeners=new Set<()=>void>(),seen=new Set<string>()
 let inFlight:Promise<void>|null=null,manual:Promise<void>|null=null,timer:ReturnType<typeof setTimeout>|undefined
 let ownerWaitUntil=0,ownerWaitStarted=false,ownerRead:AbortController|undefined
 const waiting=()=>state.open&&state.data.phase==='staged'&&state.data.stageVerified===true&&state.data.nativeOwnerRosterReady===false&&!state.planned
 const pollingOwner=()=>waiting()&&state.data.nativeKbReadiness!=='unavailable'&&performance.now()<ownerWaitUntil
 function schedule(){
  if(timer!==undefined)clearTimeout(timer)
  if(!started||disposed||finalReadHeld)return
  timer=setTimeout(()=>{timer=undefined;void poll().finally(schedule)},pollingOwner()?Math.min(5000,Math.max(1,ownerWaitUntil-performance.now())):intervalMs)
 }
 const update=(next:Partial<Snapshot>)=>{if(disposed)return;state={...state,...next};for(const f of listeners)f()}
 function received(data:Data){
  let notice=state.notice
  if(!eligible(data))notice=null
  else {
   const id=data.releaseIdentity!
   if(notice!==id)notice=null
   if(!seen.has(id)){seen.add(id);if(seen.size>64)seen.delete(seen.values().next().value!);notice=id}
  }
  update({data,notice})
  if(waiting()&&!ownerWaitStarted){ownerWaitStarted=true;ownerWaitUntil=performance.now()+120000;schedule()}
  else if(!waiting()||data.nativeKbReadiness==='unavailable')schedule()
 }
 function run(action:Action,binding?:string|Record<string,unknown>,signal?:AbortSignal){
  const promise=(async()=>{try{const data=await request(action,binding,signal);if(!signal?.aborted)received(data)}catch{if(signal?.aborted)return;if(action==='status'&&waiting())received({...state.data,nativeKbReadiness:'unknown'});else received({phase:'unavailable',...state.data.currentVersion===undefined?{}:{currentVersion:state.data.currentVersion}})}})()
  inFlight=promise
  void promise.finally(()=>{if(inFlight===promise)inFlight=null})
  return promise
 }
 function poll(){
  if(disposed||finalReadHeld||inFlight||manual)return Promise.resolve()
  if(pollingOwner()){
   const read=new AbortController();ownerRead=read
   const signal=AbortSignal.any([read.signal,AbortSignal.timeout(Math.max(1,Math.min(15000,Math.floor(ownerWaitUntil-performance.now()))))])
   return run('status',undefined,signal).finally(()=>{if(ownerRead===read)ownerRead=undefined})
  }
  if(['staged','staged-unverified','blocked'].includes(state.data.phase))return Promise.resolve()
  return run('notice')
 }
 function action(kind:Action,binding?:string|Record<string,unknown>){
  if(disposed||finalReadHeld)return Promise.resolve()
  if(manual)return manual
  update({busy:kind})
  const pending=(async()=>{await inFlight;if(!disposed)await run(kind,binding)})()
  manual=pending
  void pending.finally(()=>{if(manual===pending){manual=null;update({busy:''})}})
  return pending
 }
 async function beginHandoff(data:Data){
  if(disposed||finalReadHeld||manual||data.phase!=='staged'||data.stageVerified!==true||data.nativeOwnerRosterReady===false||data.plannedHandoffQualification!==true||!data.generation||!data.releaseIdentity)return
  let bridge:ReturnType<NativePlannedClient>|undefined
  try{bridge=nativePlannedClient?.()}catch{update({planned:'refused'});return}
  if(!bridge?.clientId){update({planned:'refused'});return}
  update({busy:'handoff',planned:'arming'})
  const pending=(async()=>{
   let grant:unknown
   try{
    const arm=await request('handoff-arm',{clientId:bridge.clientId,stageGeneration:data.generation,releaseIdentity:data.releaseIdentity})
    if(arm.phase!=='armed'||!bridge.arm(arm.grant)){if(arm.grant&&typeof (arm.grant as any).attemptId==='string')await request('handoff-cancel',{attemptId:(arm.grant as any).attemptId});update({planned:'refused'});return}
    grant=arm.grant
    const attemptId=(grant as {attemptId:string}).attemptId
    const started=await request('handoff-start',{attemptId})
    if(started.phase!=='starting'){bridge.resume(grant,false);update({planned:'refused'});return}
    update({planned:'waiting'})
    const deadline=Date.now()+25000
    while(!disposed&&Date.now()<deadline){
     await new Promise(resolve=>setTimeout(resolve,100))
     try{
      const current=await request('handoff-status',{attemptId})
      if(current.phase==='reopened'||current.phase==='refused'){
       if(bridge.resume(current.grant,current.ended===true)){update({planned:current.phase});return}
       update({planned:'unknown'});return
      }
      if((current.phase==='terminal'||current.phase==='finalizing')&&current.ended===true&&current.finalReadEligible===true){
       // Actual full physical terminal only; partial cancellations continue
       // ordinary polling. The existing authenticated status request owns
       // the standard Connection: close response, then no further old-host
       // traffic. Never claim next-carrier readiness or installation.
       if(JSON.stringify(current.grant)!==JSON.stringify(grant)){update({planned:'unknown'});return}
       finalReadHeld=true
       try{
        const final=await request('handoff-status',{attemptId,finalReadControl:true})
        if(final.phase==='terminal'&&final.finalReadAccepted===true&&JSON.stringify(final.grant)===JSON.stringify(grant)){
         update({planned:'waiting-restart'})
         // Only a trusted actual old native owner explicitly advertising the
         // successor handshake activates this bounded same-origin probe.
         // Ordinary loss and historical planned END keep their old behavior.
         if(final.successorQualification===true&&reloadSameView){
          const binding:SuccessorBinding={attemptId,stageGeneration:data.generation!,releaseIdentity:data.releaseIdentity!}
          const until=performance.now()+120000
          while(!disposed&&performance.now()<until){
           await new Promise(resolve=>setTimeout(resolve,500))
           if(disposed||performance.now()>=until)break
           try{
            const signal=AbortSignal.timeout(Math.max(1,Math.min(2000,Math.floor(until-performance.now()))))
            const next=await request('handoff-successor-status',binding,signal)
            if(disposed||performance.now()>=until)break; if(signal.aborted)continue
            if(successorMatches(next,binding)){
             update({planned:next.phase==='rolled-back'?'restoring-prior':'reconnecting'})
             reloadSameView()
             return
            }
           }catch{/* old listener fenced or between actual child generations */}
          }
          if(!disposed)update({planned:'unknown'})
         }
        }else update({planned:'unknown'})
       }catch{update({planned:'unknown'})}
       return
      }
      if(current.phase==='unknown'){update({planned:'unknown'});return}
     }catch{/* held original WebServer gate is not an authorized reopen */}
    }
    if(!disposed)update({planned:'unknown'})
   }catch{if(!disposed)update({planned:'unknown'})}
  })()
  manual=pending
  try{await pending}finally{if(manual===pending){manual=null;update({busy:''})}}
 }
 return {
  getSnapshot:()=>state,
  subscribe(f:()=>void){listeners.add(f);return()=>{listeners.delete(f)}},
  start(){if(started||disposed)return;started=true;void poll();schedule()},
  dispose(){disposed=true;ownerRead?.abort();if(timer!==undefined)clearTimeout(timer);listeners.clear()},
  poll,action,beginHandoff,
  open(){update({open:true});if(['staged','staged-unverified','idle'].includes(state.data.phase))void action('status')},
  close(){update({open:false});ownerRead?.abort();ownerWaitUntil=0;ownerWaitStarted=false;schedule()},
  dismiss(){update({notice:null})},
  prepare(data:Data){if(!eligible(data))return Promise.resolve();if(data.phase==='available'&&data.planId)return action('prepare',data.planId);return action('prepare-detected',data.releaseIdentity)}
 }
}
export type UpdateClientSource=ReturnType<typeof createUpdateClientSource>
