// Acceptance only. No product registration, grants, session selection or retries of a write.
import {setTimeout as delay} from 'node:timers/promises'
export async function readGlobalManagerState(){
 // This function is serialized by Playwright into the already-authenticated
 // product page after the real UI has obtained its manager lease.
 const r=await fetch('/api/pair-kc/v1/state',{method:'GET',credentials:'same-origin',cache:'no-store',redirect:'error',
  headers:{'x-pair-kc':'1',accept:'application/json','x-pair-kc-surface':'library-manager'}})
 if(!r.ok)throw Error('Manager state not admitted')
 const x=await r.json(),s=x?.scope
 if(s?.surface!=='library-manager'||typeof s.managerLeaseId!=='string'||!s.managerLeaseId||
    typeof s.grantGeneration!=='string'||!s.grantGeneration||
    ['sessionId','projectId','taskId'].some(k=>Object.hasOwn(s,k)))throw Error('Expected a profile-only library manager lease')
 return x
}
export const kbSteps=Object.freeze(['open-shell','shell-ready','standard-status','verify-native-owner','authority','open-manager','create-library','import-original',
 'selected-state','prepare-parser','review-draft','read-markdown','read-manifest','publish-reviewed','published-state','wiki-graph','browser-check','cold-library','cold-state'])
const refused=Object.freeze(['KC_SHARED_DOCUMENT_TOOLBOX_INCOMPATIBLE','WINDOWS_STORAGE_UNQUALIFIED','WINDOWS_STANDARD_OWNER_UNQUALIFIED',
 'WINDOWS_STANDARD_STORAGE_UNQUALIFIED','KC_STANDARD_SOURCE_UNAVAILABLE','KC_HOST_NOT_QUALIFIED'])
export const standardReasons=refused
const statusCodes=new Set(['http-401','http-403','http-404-nonempty','http-5xx','http-other','invalid-json','network-fetch','response-read','browser-evaluate','poll-timeout','unclassified',...refused])
const shellCodes=new Set(['shell-observe','poll-timeout'])
export function summarizeKbFailure(x){
 if(!x||!kbSteps.includes(x.step))return null
 const codes=x.step==='standard-status'?statusCodes:x.step==='shell-ready'?shellCodes:null
 return {step:x.step,...(codes&&x.code?{code:codes.has(x.code)?x.code:'unclassified'}:{})}
}
// Serialized into the local product page. Same waiting rules as the original
// check: only empty 404 and the two explicitly pending dependency states wait.
// Every other failure is terminal, even when its reason is unfamiliar.
export async function pollStandardKbStatus(knownReasons){
 let r
 try{r=await fetch('/api/pair-kc/standard/status',{method:'GET',credentials:'same-origin',cache:'no-store',redirect:'error',headers:{accept:'application/json'}})}catch{return 'network-fetch'}
 if(r.status===404){try{return (await r.text()).length===0?false:'http-404-nonempty'}catch{return 'response-read'}}
 if(!r.ok)return r.status===401?'http-401':r.status===403?'http-403':r.status>=500&&r.status<=599?'http-5xx':'http-other'
 let x;try{x=await r.json()}catch{return 'invalid-json'}
 if(x?.ready===true)return 'ready'
 if(x?.reason==='KC_SHARED_DOCUMENT_TOOLBOX_REQUIRED'||x?.reason==='KC_SHARED_DOCUMENT_TOOLBOX_CHECKING')return false
 return knownReasons.includes(x?.reason)?x.reason:'unclassified'
}

// If a complete next polling interval cannot fit, wait out the single
// deadline and stop. A fractional timer can wake early; it must not create
// a final extra read at a truncated remaining interval.
export async function waitForNextKbPoll(remaining,pollMs,wait=delay){
 const ms=remaining()
 if(ms<=0)return false
 if(pollMs>=ms){
  for(let left=ms;left>0;left=remaining())await wait(Math.ceil(left))
  return false
 }
 await wait(pollMs)
 return remaining()>0
}

// Observe the actual shell before probing its protected, read-only route.
// There is one deadline for both phases; a rejected browser read is terminal,
// not another pending status. No retained Playwright handle can outlive a
// navigation between the status probe and its primitive result.
export async function observeStandardKbStatus(observeShell,readStatus,{timeoutMs=120000,pollMs=125}={}){
 const deadline=performance.now()+timeoutMs,expired=Symbol('deadline')
 const remaining=()=>deadline-performance.now()
 async function within(operation){
  const ms=remaining()
  if(ms<=0)return expired
  let timer
  try{
   const value=await Promise.race([new Promise(resolve=>{timer=setTimeout(()=>resolve(expired),Math.ceil(ms))}),Promise.resolve().then(()=>operation(Math.ceil(ms)))])
   return remaining()<=0?expired:value
  }finally{clearTimeout(timer)}
 }
 const result=(step,code)=>({step,code})
 try{
  if(await within(observeShell)===expired)return result('shell-ready','poll-timeout')
 }catch{return result('shell-ready',remaining()<=0?'poll-timeout':'shell-observe')}
 for(;;){
  let value
  try{value=await within(readStatus)}catch{return result('standard-status',remaining()<=0?'poll-timeout':'browser-evaluate')}
  if(value===expired)return result('standard-status','poll-timeout')
  if(value!==false)return result('standard-status',value==='ready'||statusCodes.has(value)?value:'unclassified')
  // The *only* retry is the existing explicitly pending response. The next
  // iteration cannot issue a new read after the shared deadline elapses.
  if(!await waitForNextKbPoll(remaining,pollMs))return result('standard-status','poll-timeout')
 }
}
