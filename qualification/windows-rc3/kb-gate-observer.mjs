// Acceptance only. No product registration, grants, session selection or retries of a write.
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
export const kbSteps=Object.freeze(['open-shell','standard-status','verify-native-owner','authority','open-manager','create-library','import-original',
 'selected-state','prepare-parser','review-draft','read-markdown','read-manifest','publish-reviewed','published-state','wiki-graph','browser-check','cold-library','cold-state'])
const refused=Object.freeze(['KC_SHARED_DOCUMENT_TOOLBOX_INCOMPATIBLE','WINDOWS_STORAGE_UNQUALIFIED','WINDOWS_STANDARD_OWNER_UNQUALIFIED',
 'WINDOWS_STANDARD_STORAGE_UNQUALIFIED','KC_STANDARD_SOURCE_UNAVAILABLE','KC_HOST_NOT_QUALIFIED'])
export const standardReasons=refused
const statusCodes=new Set(['http-401','http-403','http-404-nonempty','http-5xx','http-other','invalid-json','unclassified',...refused])
export function summarizeKbFailure(x){
 if(!x||!kbSteps.includes(x.step))return null
 return {step:x.step,...(x.step==='standard-status'&&x.code?{code:statusCodes.has(x.code)?x.code:'unclassified'}:{})}
}
// Serialized into the local product page. Same waiting rules as the original
// check: only empty 404 and the two explicitly pending dependency states wait.
// Every other failure is terminal, even when its reason is unfamiliar.
export async function pollStandardKbStatus(knownReasons){
 const r=await fetch('/api/pair-kc/standard/status')
 if(r.status===404)return (await r.text()).length===0?false:'http-404-nonempty'
 if(!r.ok)return r.status===401?'http-401':r.status===403?'http-403':r.status>=500&&r.status<=599?'http-5xx':'http-other'
 let x;try{x=await r.json()}catch{return 'invalid-json'}
 if(x?.ready===true)return 'ready'
 if(x?.reason==='KC_SHARED_DOCUMENT_TOOLBOX_REQUIRED'||x?.reason==='KC_SHARED_DOCUMENT_TOOLBOX_CHECKING')return false
 return knownReasons.includes(x?.reason)?x.reason:'unclassified'
}
