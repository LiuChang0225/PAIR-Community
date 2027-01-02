// QA-only observation of the sealed carrier's documented, fixed machine
// markers. Never store/print a raw stream, exception, bearer URL or provider
// data. Capturing an observation cannot authorize readiness or change an exit.
import {lstatSync,readFileSync,realpathSync} from 'node:fs'
import {createHash} from 'node:crypto'
const startupStages=new Set(['host-check-install-start','host-preflight-start','host-preflight-done','host-preflight-cancelled','host-verify-start','host-verify-done','host-verify-cancelled','host-start','host-ready','browser-open-start','browser-open-done','browser-open-failed','host-stop-start','host-exit'])
const profileStages=new Set(['prepare','install','verify','ready'])
const profileFailures=new Set([
 'PAIR_RC3_CANONICAL_REQUIRED_REPAIR','PAIR_RC3_CUSTOM_PNPM_CONFIG_REVIEW_REQUIRED','PAIR_RC3_EXPLICIT_LEGACY_OVERRIDE_REVIEW_REQUIRED',
 'PAIR_RC3_NATIVE_SEED_REPAIR_REQUIRED','PAIR_RC3_PROFILE_METADATA_CHANGED','PAIR_RC3_PROFILE_METADATA_UNQUALIFIED',
 'PAIR_RC3_PROFILE_OWNER_UNQUALIFIED','PAIR_RC3_PROFILE_PATH_UNQUALIFIED','PAIR_RC3_PROFILE_RECEIPT_UNQUALIFIED',
 'PAIR_RC3_PROFILE_STAGE_ORDER','PAIR_RC3_MODELS_COHORT_REVIEW_REQUIRED','PAIR_RC3_PROFILE_VERSION_REVIEW_REQUIRED','PAIR_RC3_SEED_UNQUALIFIED','PAIR_RC3_PROFILE_ADMISSION_FAILED',
 'PAIR_RC3_CHECKPOINT_PATH','PAIR_RC3_CHECKPOINT_NATIVE_IMPORT','PAIR_RC3_CHECKPOINT_PROFILE_STORAGE','PAIR_RC3_CHECKPOINT_SEED_CATALOG','PAIR_RC3_CHECKPOINT_PROFILE_INIT','PAIR_RC3_CHECKPOINT_PROFILE_RESOLUTION','PAIR_RC3_CHECKPOINT_SEED_CACHE','PAIR_RC3_CHECKPOINT_NATIVE_ADD','PAIR_RC3_CHECKPOINT_PACKAGE_CLOSURE','PAIR_RC3_CHECKPOINT_SHIM_REFERENCE','PAIR_RC3_CHECKPOINT_SEED_TRANSITION','PAIR_RC3_CHECKPOINT_OWNER_RECEIPT','PAIR_RC3_CHECKPOINT_CONTEXT_DISPOSE',
 'PAIR_RC3_UPDATE_CHILD_AUTHORIZATION','PAIR_RC3_UPDATE_CHILD_BOUNDARY','PAIR_RC3_UPDATE_CHILD_OWNER_RECEIPT','PAIR_RC3_UPDATE_CHILD_ROSTER','PAIR_RC3_UPDATE_CHILD_WITNESS','PAIR_RC3_UPDATE_CHILD_WITNESS_METADATA','PAIR_RC3_UPDATE_CHILD_WITNESS_SEED','PAIR_RC3_UPDATE_CHILD_WITNESS_PROGRAM_PROVIDER','PAIR_RC3_UPDATE_CHILD_WITNESS_PROGRAM_DOCUMENT','PAIR_RC3_UPDATE_CHILD_WITNESS_PROGRAM_KB','PAIR_RC3_UPDATE_CHILD_WITNESS_PROGRAM_MEETING','PAIR_RC3_UPDATE_CHILD_WITNESS_PROGRAM_SKILL','PAIR_RC3_UPDATE_CHILD_WITNESS_PROGRAM_MODELS'
])
const isClosedPackageFailure=code=>typeof code==='string'&&/^PAIR_RC3_CLOSURE_(PROVIDER|DOCUMENT|KB|MEETING|SKILL|MODELS)_(ROSTER|PROFILE_ROOT|STORE_ROOT|PACKAGE_ROOT|SELECTION|SHIMS_BEFORE|OBSERVE_BEFORE|TREE_SCAN|SHIMS_AFTER|OBSERVE_AFTER)_(REJECTED|CASE|PATH|TYPE_SIZE|CONTENT_IDENTITY|CHANGED|UNEXPECTED_DIR|UNEXPECTED_FILE|MISSING_MEMBER|SHIM_SHAPE|SHIM_COMPARE|OBSERVER_FAILED|OBSERVER_REJECTED|OBSERVER_PROTOCOL|IO_MISSING|IO_DENIED|IO_BUSY|IO_OTHER)$/.test(code)&&!/[^A-Z0-9_]/.test(code)
const knownProfileFailure=code=>profileFailures.has(code)||isClosedPackageFailure(code)
const verifyFailures=new Set(['manifest','content','missing','inventory','io','unknown'])
const timeouts=new Set(['seed-deadline','boot-deadline','verification-deadline','verification-stalled'])
const deliveryCategories=new Set(['already running or installing','setup-required','checksum mismatch','synced or invalid local path','stop-unconfirmed','unowned-launch-file','repair-path-occupied','insufficient-space','timeout','integrity-failure','matching-source-required','selection-changed','local-runtime-or-policy','browser-open-failure','local-operation-failed'])
const receiptFailures=new Set(['profile-admission','verification-protocol','verification-authorization','unconfirmed-verification-cancellation',...timeouts,...[...verifyFailures].map(k=>'verification-'+k)])
const validationStages=new Set(['carrier-fork','readiness-frame','readiness-url','readiness-status','ready'])
const signals=new Set(['SIGTERM','SIGKILL','SIGINT','SIGBREAK','SIGHUP'])
const int=(x,max)=>Number.isSafeInteger(x)&&x>=0&&x<=max
const code=x=>Number.isSafeInteger(x)&&x>=-2147483648&&x<=4294967295?x:null
const safeSet=(x,s)=>s.has(x)?x:'unclassified'
const array=(v,s,max)=>Array.isArray(v)?v.filter(x=>s.has(x)).slice(-max):[]
export function summarizeExit(row){
 if(!row||typeof row!=='object')return null
 return {code:code(row.code),signal:row.signal===null?null:safeSet(row.signal,signals),...(typeof row.error==='boolean'||typeof row.processError==='boolean'?{processError:typeof row.error==='boolean'?row.error:row.processError}:{}),
  ...(typeof row.requested==='boolean'?{requested:row.requested}:{}),...(typeof row.normal==='boolean'?{normal:row.normal}:{}),
  ...(Object.hasOwn(row,'startupFailure')?{startupFailure:row.startupFailure===null?null:safeSet(row.startupFailure,receiptFailures)}:{})}
}
export function currentExitReceipt(prior,last){
 const pin=v=>typeof v==='string'&&/^[0-9a-f]{64}$/.test(v)
 if(last?.status==='missing')return {receiptStatus:'missing',receipt:null}
 if(last?.status!=='new'||!pin(last.sha256)||!(prior?.status==='missing'||prior?.status==='new'&&pin(prior.sha256)))return {receiptStatus:'unavailable',receipt:null}
 if(last.sha256===prior.sha256)return {receiptStatus:'unchanged',receipt:null}
 return {receiptStatus:'new',receipt:summarizeExit(last.row)}
}
// Read only the actual small fixture-owned exit receipt. No raw record,
// nonce, filesystem path or error leaves this observer.
export function observeStartupExitReceipt(path){
 try{
  const before=lstatSync(path)
  if(!before.isFile()||before.isSymbolicLink()||before.nlink!==1||before.size>65536||realpathSync(path)!==path)return {status:'unavailable'}
  const bytes=readFileSync(path),after=lstatSync(path)
  if(bytes.length!==before.size||before.ino!==after.ino||before.dev!==after.dev||before.size!==after.size||before.mtimeMs!==after.mtimeMs)return {status:'unavailable'}
  return {status:'new',sha256:createHash('sha256').update(bytes).digest('hex'),row:summarizeExit(JSON.parse(bytes))}
 }catch(e){return {status:e?.code==='ENOENT'?'missing':'unavailable'}}
}
function validProgress(p){return int(p?.completed,2000000)&&int(p?.total,2000000)&&p.total>0&&p.completed<=p.total}
export function summarizeStartupDiagnostic(x){
 if(!x||typeof x!=='object')return null
 return {phase:safeSet(x.phase,validationStages),elapsedMs:int(x.elapsedMs,86400000)?x.elapsedMs:null,
  stages:array(x.stages,startupStages,32),profileStages:array(x.profileStages,profileStages,12),profileFailure:x.profileFailure===null?null:knownProfileFailure(x.profileFailure)?x.profileFailure:'unclassified',
  verifyFailure:x.verifyFailure===null?null:safeSet(x.verifyFailure,verifyFailures),timeout:x.timeout===null?null:safeSet(x.timeout,timeouts),
  failureStage:x.failureStage===null?null:safeSet(x.failureStage,startupStages),category:x.category===null?null:safeSet(x.category,deliveryCategories),
  protocolFailure:x.protocolFailure===true,progress:validProgress(x.progress)?{completed:x.progress.completed,total:x.progress.total}:null,
  childExit:summarizeExit(x.childExit),receipt:summarizeExit(x.receipt),receiptStatus:['new','unchanged','missing','unavailable'].includes(x.receiptStatus)?x.receiptStatus:'unavailable'}
}
export function createStartupObserver(onMilestone=()=>{}){
 const x={stages:[],profileStages:[],profileFailure:null,verifyFailure:null,timeout:null,failureStage:null,category:null,protocolFailure:false,progress:null}
 const timings=[]
 const streams=new Map(['stdout','stderr'].map(k=>[k,{line:'',skip:false}]))
 const append=(a,v,max)=>{a.push(v);if(a.length>max)a.shift()}
 const reported=new Set()
 const accepted=(kind,value)=>{const key=kind+':'+value;if(reported.size<64&&!reported.has(key)){reported.add(key);onMilestone({kind,value})}}
 function line(s){
  if(s.endsWith('\r'))s=s.slice(0,-1)
  let m
  if((m=/^PAIR_STAGE=([a-z-]+) elapsed-ms=([0-9]{1,8})$/.exec(s))&&startupStages.has(m[1])&&int(Number(m[2]),86400000)){append(x.stages,m[1],32);append(timings,{stage:m[1],elapsedMs:Number(m[2])},32);accepted('carrier-stage',m[1])}
  else if((m=/^PAIR_PROFILE_STAGE=([a-z]+)$/.exec(s))&&profileStages.has(m[1])){append(x.profileStages,m[1],12);accepted('profile-stage',m[1])}
  else if((m=/^PAIR_PROFILE_FAILURE=([A-Z0-9_]+)$/.exec(s))&&s==='PAIR_PROFILE_FAILURE='+m[1]&&knownProfileFailure(m[1])){x.profileFailure=m[1];accepted('profile-failure',m[1])}
  else if((m=/^PAIR_VERIFY_PROGRESS=([0-9]{1,7})\/([0-9]{1,7})$/.exec(s))){const p={completed:Number(m[1]),total:Number(m[2])};if(validProgress(p))x.progress=p}
  else if((m=/^PAIR_VERIFY_FAILED=([a-z]+)\. Run the approved Setup\.bat to verify\/repair the installation\.$/.exec(s))&&verifyFailures.has(m[1])){x.verifyFailure=m[1];accepted('verify-failure',m[1])}
  else if((m=/^PAIR_STARTUP_TIMEOUT=([a-z-]+); cancellation requested\.$/.exec(s))&&timeouts.has(m[1])){x.timeout=m[1];accepted('timeout',m[1])}
  else if((m=/^PAIR_FAILURE_STAGE=([a-z-]+)$/.exec(s))&&startupStages.has(m[1])){x.failureStage=m[1];accepted('failure-stage',m[1])}
  else if((m=/^PAIR_DIAGNOSTIC=([a-zA-Z -]+)$/.exec(s))&&deliveryCategories.has(m[1])){x.category=m[1];accepted('category',m[1])}
  else if(s==='PAIR_VERIFICATION_PROTOCOL_FAILED'){x.protocolFailure=true;accepted('verification-protocol','failed')}
 }
 return {
  push(stream,bytes){
   const p=streams.get(stream);if(!p)return
   // Machine markers are ASCII and one complete line. Discard overlong
   // lines until their actual newline, rather than parsing a suffix.
   for(const ch of bytes.toString()){
    if(ch==='\n'){if(!p.skip)line(p.line);p.line='';p.skip=false;continue}
    if(!p.skip){if(p.line.length>=256){p.skip=true;p.line=''}else p.line+=ch}
   }
  },
  timingSnapshot(){return timings.map(row=>({...row}))},
  snapshot(extra={}){return summarizeStartupDiagnostic({...x,...extra})}
 }
}
