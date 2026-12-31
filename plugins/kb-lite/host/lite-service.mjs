import { randomUUID, createHash } from 'node:crypto'
import {setTimeout as sleep} from 'node:timers/promises'
import {createFocusState,pathsFromToolResult,composeMiniGraph} from './lite-focus.mjs'
import { mkdtemp, rm, writeFile } from 'node:fs/promises'
import { join, isAbsolute, posix } from 'node:path'
import { tmpdir } from 'node:os'
import { Fault, createOwner } from './bridge.mjs'
import {readCanonicalTree,reviewedWritebackChanges} from '../core/kc-parity-vault.mjs'
import {secureRead,kcFederationRootsOverlap} from '../core/common.mjs'
import {rawRegistrationReason,checkRawSelection} from '../core/raw-registration.mjs'

const reject=code=>{throw new Fault(code)}
const id=x=>typeof x==='string'&&/^[a-zA-Z0-9][a-zA-Z0-9_.:-]{0,127}$/.test(x)
const needId=x=>id(x)?x:reject('INVALID_ID')
const label=x=>typeof x==='string'&&x.trim()&&x.length<=100?x.trim():reject('INVALID_LABEL')
const isProfileManager=x=>x?.surface==='library-manager'&&x.project===undefined&&x.session===undefined&&x.task===undefined
const thatScope=x=> {
  if(!x||![x.principal,x.grantGeneration].every(id)||!(x.signal instanceof AbortSignal)||x.signal.aborted)reject('SCOPE_REQUIRED')
  if(isProfileManager(x)){if(!id(x.managerLeaseId))reject('SCOPE_REQUIRED');return x}
  if(![x.project,x.session,x.task].every(id)||x.surface==='library-manager'&&!id(x.managerLeaseId))reject('SCOPE_REQUIRED')
  return x
}
const scopeKey=x=>isProfileManager(x)?JSON.stringify([x.principal,'profile-manager',x.managerLeaseId]):JSON.stringify([x.principal,x.project,x.session,x.task,x.surface==='library-manager'?x.managerLeaseId:null])
// Actual changes to private/published KB knowledge. Transient reads, evidence,
// document rendering and ordinary PAIR tools retain their existing capabilities.
const kbCandidateWrites=new Set(['pair_kb_lite_original_prepare','pair_kb_lite_skill_draft','pair_kb_lite_wikiskill_persist','pair_kb_lite_submit_draft'])
const publicScope=x=>({...(isProfileManager(x)?{}:{projectId:x.project,sessionId:x.session,taskId:x.task}),
  ...(id(x.turnId)?{turnId:x.turnId}:{}),...(x.surface==='library-manager'?{surface:x.surface,managerLeaseId:x.managerLeaseId}:{}),grantGeneration:x.grantGeneration})
const libraryScope=x=>({principal:x.principal,project:x.project})
const sameScope=(a,b)=>!!a&&!!b&&scopeKey(a)===scopeKey(b)&&a.grantGeneration===b.grantGeneration&&a.signal===b.signal
const setOfDocs=docs=>{
  if(!Array.isArray(docs)||!docs.length||docs.length>64)reject('DOCUMENT_SELECTION_REQUIRED')
  return docs.map(({docId,versionId})=>({docId:needId(docId),versionId:needId(versionId)}))
}
const plain=(x,max=1024)=>typeof x==='string'&&x.length<=max?x:undefined
const fields=(x,keys,max=1024)=>Object.fromEntries(keys.flatMap(k=>typeof x?.[k]==='string'&&x[k].length<=max||Number.isSafeInteger(x?.[k])||typeof x?.[k]==='boolean'?[[k,x[k]]]:[]))
// UI receives the approved named copy, accurate counts and known warnings, not internal paths.
export function kcExportReceipt(result){
  if(result?.exported!==true)reject('KC_EXPORT_INCOMPLETE')
  if(result.scopeCurrent===false)return {exported:true,scopeCurrent:false}
  return {...fields(result,['vaultId','snapshotId','fileCount','directoryCount','snapshotDigest','exported'],256),
    ...((typeof result.name==='string'&&result.name.length<=256)?{folderName:result.name}:{}),
    warnings:['DIRECTORY_SYNC_UNCONFIRMED','SCRATCH_CLEANUP_FAILED'].filter(code=>Array.isArray(result.warnings)&&result.warnings.includes(code))}
}
const list=(x,max=256)=>Array.isArray(x)&&x.length<=max?x:reject('RESULT_TOO_LARGE')
const locator=x=>fields(x,['display','lineStart','lineEnd','page','slide','paragraph','table','row','column','sheet','cell','shapeIdPath'],256)
const coverage=x=>({...fields(x,['kind','textOnly']),warnings:Array.isArray(x?.warnings)?list(x.warnings,128).map(w=>plain(w,200)).filter(Boolean):[]})
const visualMeta=x=>({...fields(x,['kind','page'],64)})
const assetMeta=x=>({...fields(x,['assetId','sha256','mime','size','width','height','animated','framePolicy'],128)})
const visualCoverage=x=>fields(x,['kind','assetCount','availableAnchorCount','omittedCount','totalPageCount','unmappedMediaCount','traversalLimited','understood'],64)
const anchor=x=>({...fields(x,['anchorId','locatorType','locatorQuality']),locator:typeof x?.locator==='number'?x.locator:locator(x?.locator),
  ...(x?.visual?{visual:visualMeta(x.visual)}:{}),...(x?.asset?{asset:assetMeta(x.asset)}:{})})
const shapeEvidence=e=>{
  if(!e||![e.docId,e.versionId,e.anchorId].every(id))reject('EVIDENCE_NOT_AVAILABLE')
  return {...anchor(e),...fields(e,['docId','versionId','displayName','sourceSha256','sourceKind','archived'],256),snippet:plain(e.snippet,8192)??''}
}
const shapeVersion=x=>({...fields(x,['versionId','displayName','sha256','size','format','mime','importedAt','parseState','anchorCount','duplicate','sourceKind'],256),
  sourceSha256:plain(x?.sha256,128),coverage:coverage(x?.coverage),...(x?.visualCoverage?{visualCoverage:visualCoverage(x.visualCoverage)}:{}),
  anchors:Array.isArray(x?.anchors)?list(x.anchors,128).map(anchor):[]})
const shapeDocument=x=>({...fields(x,['docId','title','activeVersionId','archived','archivedAt'],256),versions:list(x?.versions??[],128).map(shapeVersion)})
const shapeDraft=x=>({...fields(x,['draftId','baseGeneration','status','mode','createdAt','managedTaskReview','sourceSessionId','candidateReady'],256),
  template:fields(x?.template,['templateId','version']), selectedEvidence:list(x?.selectedEvidence??[],128).map(y=>({...fields(y,['docId','versionId','displayName','sourceSha256','sourceSize','anchorCount','nativeRawRequired'],256),coverage:coverage(y?.coverage),...(y?.visualCoverage?{visualCoverage:visualCoverage(y.visualCoverage)}:{})}))})
const ref=x=>fields(x,['docId','versionId','anchorId'],128)
const templateDto=x=>({...fields(x,['templateId','version','label','stock'],256),levels:list(x?.levels??[],32).map(y=>fields(y,['id','label'],256)),fields:list(x?.fields??[],128).map(y=>({...fields(y,['id','label','type','required'],256),...(Array.isArray(y.options)?{options:list(y.options,128).map(z=>plain(z,256)).filter(Boolean)}:{})}))})
function reviewView(x){
  if(!x||!id(x.draftId)||typeof x.reviewDigest!=='string')reject('INVALID_REVIEW_RESPONSE')
  const artifactChangesPaged=x.kcOperation?.kind==='document-artifact'
  if(artifactChangesPaged){
    // Core proves the exact derivative-only delta. Never inline or truncate
    // complete Markdown/manifest bytes; use the same reviewed digest's pages.
    reviewedWritebackChanges(x.changes,x.kcOperation)
    const files=new Map(x.kcOperation.documentArtifact.files.map(f=>[f.path,f]))
    for(const c of x.changes)if(!c.directory&&files.get(c.path)?.size!==c.afterSize)reject('INVALID_REVIEW_RESPONSE')
  }
  const changes=artifactChangesPaged?[]:list(x.changes??[],512).map(c=>{
    const out=fields(c,['path','kind','beforeSha','afterSha','beforeBytes','afterBytes','beforeSize','afterSize','binary','binaryOrNonNote','directory'],512)
    // Preserve the full portable path for every reviewed item (deep source
    // directories can legitimately exceed the short generic label budget).
    if(typeof c.path!=='string'||!c.path)reject('INVALID_REVIEW_RESPONSE')
    out.path=c.path
    // Never approve a truncated before/after delta: refuse over-limit review instead.
    for(const k of ['before','after'])if(c[k]!==undefined&&c[k]!==null){if(typeof c[k]!=='string'||Buffer.byteLength(c[k])>1024*1024)reject('RESULT_TOO_LARGE');out[k]=c[k]}
    return out
  })
  const notes=list(x.notes??[],512).map(n=>({...fields(n,['path','title'],256),evidence:list(n.evidence??[],256).map(ref)}))
  const findings=list(x.findings??[],4096).map(f=>typeof f==='string'?plain(f,300):fields(f,['path','code','count','message'],300))
  const view={...fields(x,['draftId','baseGeneration','reviewDigest','canApprove','status','draftCommitted']),changes,notes,findings,...(artifactChangesPaged?{artifactChangesPaged:true}:{}),...(x.kcOperation?{kcOperation:x.kcOperation}:{})}
  if(x.distillation){
    const d=x.distillation
    if(typeof d.selectedText!=='string'||Buffer.byteLength(d.selectedText)>256*1024||createHash('sha256').update(d.selectedText,'utf8').digest('hex')!==d.excerptSha256)reject('INVALID_REVIEW_RESPONSE')
    view.distillation={...fields(d,['docId','versionId','excerptSha256','retainsOriginals'],256),selectedText:d.selectedText,origin:{...fields(d.origin,['kind','selectionId','selectedAt','sessionOpaqueId','excerptSha256','approvedBy'],256),turnRefs:list(d.origin?.turnRefs??[],128).map(x=>needId(x))}}
  }
  if(Buffer.byteLength(JSON.stringify(view))>24*1024*1024)reject('RESULT_TOO_LARGE')
  return view
}
const supported=new Set(['.pdf','.docx','.xlsx','.pptx','.md','.txt'])
const nativeSupported=new Set([...supported,'.csv','.html','.mhtml','.xls'])
const inputName=(raw,formats=supported)=>{
  if(typeof raw!=='string'||raw.length<1||raw.length>180||/[\x00-\x1F/\\]/.test(raw)||raw==='.'||raw==='..'||raw.startsWith('.')||!formats.has(raw.slice(raw.lastIndexOf('.')).toLowerCase()))reject('FILE_NOT_SUPPORTED')
  return raw
}
async function raceAuth(action, signal){
  if(signal.aborted)reject('SCOPE_REVOKED')
  return new Promise((resolve,rejectPromise)=>{
    const abort=()=>{signal.removeEventListener('abort',abort);rejectPromise(new Fault('SCOPE_REVOKED'))}
    signal.addEventListener('abort',abort,{once:true})
    Promise.resolve().then(action).then(
      x=>{signal.removeEventListener('abort',abort);if(signal.aborted)rejectPromise(new Fault('SCOPE_REVOKED'));else resolve(x)},
      e=>{signal.removeEventListener('abort',abort);rejectPromise(e)}
    )
  })
}
/**
 * The only product Host service. Authentication, humans, and Agent identity are provided
 * by trusted Cordis bootstrap. It is deliberately unusable without those resolvers.
 * Registry owns source/Wiki transaction and authorization by principal/project.
 */
export function createLiteService({registry,python,upstream,resolveUiScope,resolveAgentScope,
    humanApproval,humanCapabilities=null,authorizeSourceRead=null,requestAgentBuild=null,projectBindings=null,authorizeProjectBinding=null,verifyCitation=null,nativeCitations=null,nativeMessageSelection=null,authorizeSessionSelection=null,authorizeExternalAgent=null,isKnownExternalActor=null,externalMcpQualified=false,canUseNativeAgent=null,authorizeNativeSourceTools=null,p1Capabilities={},tempRoot=tmpdir(),platformCapabilities={},
    maxFileBytes=32*1024*1024,makeReader=createOwner,nativeKc=null,unifiedProfileLibraries=false,managedWorkspace=null,updateAdmission=()=>true,runUpdateAdmitted=fn=>fn(),startUpdateOperation=()=>({run:fn=>fn(),close(){}})}){
  if(!registry||typeof registry.listVaults!=='function'||typeof registry.getVault!=='function'||
      typeof resolveUiScope!=='function'||typeof resolveAgentScope!=='function'||typeof humanApproval!=='function'||
      typeof makeReader!=='function'||!isAbsolute(tempRoot)||!isAbsolute(python)||!isAbsolute(upstream)
      ||!Number.isSafeInteger(maxFileBytes)||maxFileBytes<1024||maxFileBytes>128*1024*1024)reject('TRUSTED_CONFIGURATION_REQUIRED')
  const lifetime=new AbortController(),sessions=new Map(),actors=new WeakMap(),jobs=new Set(),tasks=new Set()
  // Real in-flight retirement/published-receipt work can outlive a request.
  // Keep it until the original promise settles, including failure.
  const retiring=new Set(),streams=new Set();let uncertainCleanup=false
  function trackedCleanup(p){
    retiring.add(p)
    void p.then(results=>{if(Array.isArray(results)&&results.some(r=>r?.status==='rejected'))uncertainCleanup=true;retiring.delete(p)},()=>{uncertainCleanup=true;retiring.delete(p)})
    return p
  }
  const sharedRevisions=new Map()
  const sharedKey=t=>JSON.stringify([t.scope.principal,t.e.vaultId])
  const markShared=(t,vaultId)=>{if(t.scope.managedTask===true&&vaultId){const key=JSON.stringify([t.scope.principal,vaultId]);sharedRevisions.set(key,(sharedRevisions.get(key)??0)+1)}}
  const visibleSequence=t=>t.e.revision+(isProfileManager(t.scope)&&t.e.vaultId?(sharedRevisions.get(sharedKey(t))??0):0)

  const cap=Object.freeze({wikiRead:platformCapabilities.wikiRead===true,rawRead:platformCapabilities.rawRead===true,ingest:platformCapabilities.ingest===true,review:platformCapabilities.review===true})
  const requireCap=k=>{if(!cap[k])reject('PLATFORM_READ_BOUNDARY_UNVERIFIED')}
  const kcEnabled=!!nativeKc&&p1Capabilities.kcParity===true
  const rawIntents=new WeakMap(),existingShareSelections=new WeakMap(),localFederationScopes=new WeakMap(),wikiPersistenceIntents=new WeakMap()
  const kcScopeStamp=t=>JSON.stringify([scopeKey(t.scope),t.scope.grantGeneration,t.e.vaultId,t.e.epoch])
  const intakes=new WeakMap()
  function dropIntake(e){
    const item=intakes.get(e);if(!item)return
    intakes.delete(e);clearTimeout(item.timer);item.abort.abort()
    if(!item.busy&&item.handle)return trackedCleanup(Promise.resolve().then(()=>item.handle.dispose()))
  }
  const rawAccepted=t=>rawIntents.get(t.e)===kcScopeStamp(t)
  const needKc=()=>{if(!kcEnabled)reject('FEATURE_NOT_QUALIFIED')}
  const nativeSelected=t=>{needKc();if(isKnownExternalActor?.(t.ref))reject('SCOPE_REQUIRED')}
  const resetKcResultScope=e=>{e.kcResultAbort?.abort();e.kcResultAbort=new AbortController()}
  const kcResultLifetime=t=>({ownerTask:ownerTask(t),taskSignal:AbortSignal.any([lifetime.signal,t.scope.signal,t.e.kcResultAbort.signal])})
  const publicOutputReceipt=r=>{
    if(!r)return {}
    if(!id(r.receiptId)||!id(r.snapshotId)||!Number.isSafeInteger(r.expiresAt)||!['original-cli','pattern-pull'].includes(r.kind)||!Array.isArray(r.fields)||!r.fields.length||r.fields.length>4)reject('KC_RESULT_MISMATCH')
    const seen=new Set(),result=r.fields.map(f=>{
      if(!['stdout','stderr','plan','applied'].includes(f?.field)||seen.has(f.field)||!Number.isSafeInteger(f.bytes)||f.bytes<0||!/^[a-f0-9]{64}$/.test(f.sha256||'')||f.originalSha256!==undefined&&(!/^[a-f0-9]{64}$/.test(f.originalSha256)||!Number.isSafeInteger(f.originalBytes)||f.originalBytes<0))reject('KC_RESULT_MISMATCH')
      seen.add(f.field);return fields(f,['field','bytes','sha256','originalBytes','originalSha256'],256)
    })
    return {outputReceipt:{receiptId:r.receiptId,snapshotId:r.snapshotId,expiresAt:r.expiresAt,kind:r.kind,fields:result}}
  }
  const directoryGrant=t=>({scope:kcScopeStamp(t),taskSignal:t.scope.signal,requestSignal:options(t).signal,guard:async()=>{await validate(t);return true}})
  const publicKcResult=r=>r?{...fields(r,['exitCode','ok','upstreamCommit'],256),...(r.data===undefined||r.data===null?{}:{data:r.data}),...(r.plan!==undefined?{plan:r.plan}:{}),...(r.applied!==undefined?{applied:r.applied}:{}),...(r.truncated===true||r.outputOverflow===true?{truncated:true}:{}),...fields(r,['stdoutBytes','stderrBytes']),...publicOutputReceipt(r.outputReceipt),...(r.artifactReceipt?{artifactReceipt:fields(r.artifactReceipt,['sha256','bytes','kind'],256)}:{})}:null
  function kcOptions(command,provided,write=false){
    if(!provided||typeof provided!=='object'||Array.isArray(provided))reject('INVALID_REQUEST')
    const names=command==='vault-query'&&!write?['query','limit','includeRaw','expandHops','checkDuplicate']:command==='vault-correct'?['fact','stale','target','replacement','mode','auto']:command==='vault-lint'?(write?['fix','migrateSources','migrateV03','portableLinks','strict','strictDrift','mentions','dedupManifest','applyManifest','approveHuman']:['strict','strictDrift','mentions']):command==='vault-eval'&&!write?['suite','scaleNodes','topologyOnly','failBelowMrr','failBelowMultihop','failBelowDupF1','failBelowDeprecationWin']:command==='vault-sanitize-check'?(write?['targets','strict','fix']:['targets','strict']):command==='vault-extract'&&write?['ref','force','maxRows','rebuildCache']:[]
    if(!names.length||Object.keys(provided).some(k=>!names.includes(k)))reject('INVALID_REQUEST')
    // The original typed runner validates field types, choices and actual
    // relative paths. No frontend argv, external URL, PR, or command line.
    return {...provided,...(command==='vault-correct'?{mode:write?'apply':'plan'}:{})}
  }
  const kcRawNeeded=(command,opts)=>opts.includeRaw===true||command==='vault-eval'&&(opts.topologyOnly!==true||opts.suite==='raw'||opts.suite?.startsWith?.('raw/'))||command==='vault-sanitize-check'&&Array.isArray(opts.targets)&&opts.targets.some(p=>p==='raw'||p?.startsWith?.('raw/'))
  const p1=Object.freeze({context:p1Capabilities.context===true&&cap.wikiRead,projectBinding:p1Capabilities.projectBinding===true&&!!projectBindings&&typeof authorizeProjectBinding==='function',taskBinding:p1Capabilities.taskBinding===true,documentBinding:p1Capabilities.documentBinding===true&&cap.wikiRead,listAvailableDocuments:p1Capabilities.listAvailableDocuments===true&&cap.wikiRead,templateEdit:p1Capabilities.templateEdit===true&&cap.review,manualEdit:p1Capabilities.manualEdit===true&&cap.review,impact:p1Capabilities.impact===true&&cap.rawRead,documentLifecycle:p1Capabilities.documentLifecycle===true&&cap.review&&cap.rawRead,distill:p1Capabilities.distill===true&&cap.review&&cap.rawRead&&typeof authorizeSessionSelection==='function'&&typeof requestAgentBuild==='function'})
  const needP1=k=>{if(!p1[k])reject('FEATURE_NOT_QUALIFIED')}
  function clearActor(ref,expectedKey){
    const key=actors.get(ref);if(expectedKey!==undefined&&key!==expectedKey)return
    actors.delete(ref);if(typeof isKnownExternalActor==='function'&&isKnownExternalActor(ref)===true)return
    const entry=sessions.get(key)
    // A stale UI actor cannot retire a still-live retained native task or a
    // newer task that has replaced this actor. Native lease abort owns disposal.
    if(entry&&(!entry.retainOnActorSwitch||entry.signal.aborted)){sessions.delete(key);void retire(entry)}
  }
  let closed=false
  const closeReader=entry=>{
    const r=entry.reader
    entry.reader=null
    if(!r)return Promise.resolve()
    r.abort.abort()
    return r.ready.then(owner=>owner.close(),()=>{})
  }
  const retire=entry=>{
    const fedScope=localFederationScopes.get(entry);localFederationScopes.delete(entry);wikiPersistenceIntents.delete(entry)
    const fedClose=fedScope?nativeKc?.federation?.retireScope(fedScope):null
    resetKcResultScope(entry);entry.epoch++;entry.revision++;entry.hint?.close();entry.hint=null;nativeMessageSelection?.retireLease(entry.signal)
    entry.vaultId=null;entry.docSelection=null;entry.acceptedPipe=null;entry.selectedLabels.clear();entry.focus.clear();entry.citationAttachment=null
    entry.drafts.clear()
    entry.evidence={sequence:0,events:[],nodes:[],edges:[]}
    return trackedCleanup(Promise.allSettled([closeReader(entry),dropIntake(entry),fedClose,...entry.commits]))
  }
  async function authority(ref,kind,signal){
    if(closed||!ref||typeof ref!=='object'||signal?.aborted)reject('SCOPE_REQUIRED')
    const stop=AbortSignal.any([lifetime.signal,AbortSignal.timeout(5000),...(signal?[signal]:[])])
    try{const res=await raceAuth(()=>kind==='agent'?resolveAgentScope(ref):resolveUiScope(ref),stop);return thatScope(res)}catch(e){if(!signal?.aborted&&!closed)clearActor(ref);throw e}
  }
  async function begin(ref,kind='ui',requestSignal){
    const scope=await authority(ref,kind,requestSignal), key=scopeKey(scope)
    const previous=actors.get(ref)
    if(previous&&previous!==key){
      const old=sessions.get(previous);if(old&&!old.retainOnActorSwitch){sessions.delete(previous);await retire(old)}
      await authority(ref,kind,requestSignal).then(now=>{if(!sameScope(now,scope))reject('SCOPE_REVOKED')})
    }
    let e=sessions.get(key)
    if(e&&(e.generation!==scope.grantGeneration||e.signal!==scope.signal)){sessions.delete(key);void retire(e);e=null}
    let created=false
    if(!e){
      created=true
      e={generation:scope.grantGeneration,signal:scope.signal,retainOnActorSwitch:scope.managedTask===true,kcResultAbort:new AbortController(),epoch:0,intent:0,revision:0,commits:new Set(),vaultId:null,docSelection:null,focus:createFocusState(),acceptedPipe:null,selectedLabels:new Map(),hint:null,reader:null,citationAttachment:null,drafts:new Map(),evidence:{sequence:0,events:[],nodes:[],edges:[]}}
      sessions.set(key,e)
      const bound=e
      scope.signal.addEventListener('abort',()=>{if(sessions.get(key)===bound){void retire(bound);sessions.delete(key)}},{once:true})
    }
    actors.set(ref,key)
    const t={ref,kind,requestSignal,scope,key,e,epoch:e.epoch,focusGeneration:e.focus.generation}
    check(t)
    if(created&&p1.projectBinding&&!unifiedProfileLibraries&&!isProfileManager(scope)&&scope.staging!==true){const saved=await projectBindings.get({...libraryScope(scope),...options(t)});await validate(t);if(saved&&e.intent===0&&e.vaultId===null){try{await registry.getVault({vaultId:saved,...libraryScope(scope),...options(t)});await validate(t);if(e.intent===0&&e.vaultId===null)e.vaultId=saved}catch(err){if(err?.code==='SCOPE_REVOKED')throw err}}}
    return t
  }
  function checkExpected(t,input={}){
    if(input.ifScope===undefined&&input.expectedVaultId===undefined)return
    const x=input.ifScope
    if(!x||x.projectId!==t.scope.project||x.sessionId!==t.scope.session||x.taskId!==t.scope.task||x.grantGeneration!==t.scope.grantGeneration||x.selectionEpoch!==t.e.epoch||input.expectedVaultId!==t.e.vaultId||(t.scope.surface==='library-manager'&&(x.surface!=='library-manager'||x.managerLeaseId!==t.scope.managerLeaseId))||(t.scope.surface!=='library-manager'&&x.surface==='library-manager'))reject('SCOPE_REVOKED')
  }
  function check(t){
    if(closed||t.requestSignal?.aborted||t.scope.signal.aborted||sessions.get(t.key)!==t.e||
      t.e.epoch!==t.epoch||t.e.generation!==t.scope.grantGeneration)reject('SCOPE_REVOKED')
  }
  async function validate(t,turn=false){
    check(t)
    const current=await authority(t.ref,t.kind,t.requestSignal)
    check(t)
    if(!sameScope(current,t.scope)||current.signal.aborted){clearActor(t.ref,t.key);reject('SCOPE_REVOKED')}
    if((turn||t.kbCandidateWrite)&&current.turnId!==t.scope.turnId)reject('STALE_TURN')
    if(t.kbCandidateWrite&&current.kbReadOnlyTurn===true)reject('KB_READ_TASK_ONLY')
  }
  async function commitBoundary(t,commitFn){
    if(typeof commitFn!=='function')reject('INVALID_COMMIT_BOUNDARY')
    await validate(t);check(t)
    const work=Promise.resolve(commitFn());t.e.commits.add(work)
    try{return await work}finally{t.e.commits.delete(work)}
  }
  const options=(t,beforeCommit)=>({signal:AbortSignal.any([lifetime.signal,t.scope.signal,...(t.requestSignal?[t.requestSignal]:[])]),guard:async()=>{await validate(t);return true},commitBoundary:async fn=>{if(beforeCommit)await beforeCommit();return commitBoundary(t,fn)}})
  // Persistent profile draft ownership is not a PAIR Session ID; read/auth leases remain ephemeral.
  const ownerTask=t=>isProfileManager(t.scope)?'pair-kb-profile-library-manager-v1':t.scope.task
  const fullLibrary=t=>{if(t.e.docSelection!==null)reject('FULL_LIBRARY_MANAGEMENT_REQUIRED')}
  const formatsFor=canonical=>cap.ingest?[...(kcEnabled&&canonical?nativeSupported:supported)].map(x=>x.slice(1)).filter(x=>Array.isArray(platformCapabilities.formats)?platformCapabilities.formats.includes(x):true):[]
  const templateOf=id=>id===undefined?undefined:['general-v1','product-v1'].includes(id)?id:reject('TEMPLATE_NOT_SUPPORTED')
  async function vaultOf(t){
    check(t)
    if(!t.e.vaultId)reject('VAULT_NOT_SELECTED')
    const current=await registry.getVault({vaultId:t.e.vaultId,...libraryScope(t.scope),...options(t)})
    await validate(t)
    return current
  }
  // An async operation that was admitted before a different turn/publication
  // became active may finish later, but must never roll the in-memory view back.
  function focusView(t,snapshotId){
    check(t);const f=t.e.focus
    if(f.generation!==t.focusGeneration&&!f.matches(t.scope,t.e.vaultId,snapshotId,t.e.epoch))reject('PUBLISHED_VIEW_CHANGED')
    f.reset(t.scope,t.e.vaultId,snapshotId,t.e.epoch);t.focusGeneration=f.generation
  }
  function focusRecord(t,entry){check(t);const changed=t.e.focus.record(entry);if(changed){t.e.revision++;t.e.hint?.notify()}}
  const taskContext=t=>p1.context&&t.scope.surface!=='library-manager'
  const versionKey=r=>JSON.stringify([r.docId,r.versionId])
  const versionLabels=(d,r)=>({label:plain(d.title,160),displayName:plain(r.displayName,160),versionLabel:plain(r.versionLabel,160)})
  const checkedSnapshot=(expected,actual)=>{
    if(expected!==undefined&&(!id(expected)||expected!==actual))reject('PUBLISHED_VIEW_CHANGED')
  }
  function checkPinnedTurn(t,input){
    if(input.expectedSnapshotId!==undefined&&(!input.ifScope||!Object.hasOwn(input.ifScope,'turnId')||(input.ifScope.turnId??null)!==(t.scope.turnId??null)))reject('STALE_TURN')
  }
  /** Stage only the resource identities. Native tools/result decides whether the actual
   * model-facing result survived PAIR policy. This function never receives the body. */
  function observeFocus(t,receipt,snapshotId,entries,limited=false){
    if(!entries.length)return
    const apply=(confirmed,loss=false)=>{
      focusView(t,snapshotId)
      for(const item of entries)focusRecord(t,{...item,mark:!confirmed&&item.mark==='read'?'retrieved':item.mark,callId:receipt.callId})
      if((limited||loss)&&t.e.focus.limit()){t.e.revision++;t.e.hint?.notify()}
    }
    // A direct service call proves a fetch, not delivery to a native model. External
    // MCP and human UI do not supply an internal call ID and never reach this path.
    if(typeof receipt.whenAccepted!=='function'){apply(false);return}
    receipt.whenAccepted(()=>{
      try{check(t)}catch{return}
      const pipe=t.e.acceptedPipe??={pending:0,tail:Promise.resolve(),lost:null}
      const stamp=JSON.stringify([t.epoch,t.scope.turnId,snapshotId])
      if(pipe.pending>=128){pipe.lost=stamp;return}
      pipe.pending++
      const commit=async()=>{
        await validate(t,true)
        const v=await vaultOf(t)
        if(v.openedSnapshotId!==snapshotId||t.e.acceptedPipe!==pipe)return
        const raw=entries.filter(x=>x.ref)
        for(const x of raw)await rawGrant(t,x.ref,'agent-evidence')
        if(raw.length&&(await vaultOf(t)).openedSnapshotId!==snapshotId)return
        await validate(t,true)
        if(t.e.acceptedPipe!==pipe)return
        const lost=pipe.lost===stamp
        if(lost)pipe.lost=null
        apply(true,lost)
      }
      // The official hook is non-blocking. Keep the small authorization confirmations
      // in native-result order and never let a stale/revoked callback poison the queue.
      pipe.tail=pipe.tail.then(commit).catch(()=>{}).finally(()=>{pipe.pending--})
      return trackedCleanup(pipe.tail)
    })
  }
  const displayCatalog=rows=>rows.map(v=>({id:v.id??v.vaultId,label:v.label}))
  const publicVault=(v,handoffStates)=>({id:v.id??v.vaultId,vaultId:v.vaultId??v.id,label:plain(v.label,160),generation:v.generation,kcCanonical:v.kcCanonical===true,kcBound:v.kcBound===true,kcWritebackPending:v.kcWritebackPending===true,kcWritebackInvalid:v.kcWritebackInvalid===true,...(v.kcWritebackPending===true?fields(v,['kcWritebackDraftId','kcWritebackReviewDigest'],256):{}),snapshotId:v.snapshotId,templateId:v.template?.templateId??v.templateId,templateVersion:v.template?.version??v.templateVersion,template:fields(v.template,['templateId','version']),documents:v.kcWritebackPending===true?[]:list(v.documents??[],128).map(shapeDocument),activeDrafts:v.kcWritebackPending===true?[]:list(v.pendingDrafts??v.activeDrafts??[],256).map(shapeDraft),handoffStates,documentCount:v.documentCount,archivedDocumentCount:v.archivedDocumentCount,warnings:Array.isArray(v.warnings)?list(v.warnings,32).map(w=>plain(w,100)).filter(Boolean):[]})
  async function nativeSourceCapabilities(t,docs=[]){
    if(typeof authorizeNativeSourceTools!=='function'||t.scope.surface==='library-manager'||!cap.rawRead)return {original:false,images:false,documentPages:false}
    let result
    try{result=await authorizeNativeSourceTools({authorityScope:t.scope,docVersions:docs,signal:options(t).signal})}catch{result=null}
    await validate(t)
    return {original:result?.original===true,images:result?.images===true,documentPages:result?.images===true&&result?.documentPages===true}
  }
  // Original OKF metadata uses relative/bundle-root links. Follow only an
  // exact resource declared by the authorized displayed note; never accept a
  // machine path or synthesize a PAIR docId/anchor for imported KC notes.
  function kcResourcePath(note,resource){
    if(typeof note!=='string'||!note.startsWith('wiki/')||typeof resource!=='string'||!resource||resource.length>8192)reject('KC_SOURCE_NOT_FOUND')
    let decoded
    try{decoded=decodeURIComponent(resource.split('#')[0])}catch{reject('KC_SOURCE_NOT_FOUND')}
    if(!decoded||decoded.includes('\\')||decoded.includes('\0')||/^[a-zA-Z][a-zA-Z0-9+.-]*:/.test(decoded)||decoded.startsWith('//'))reject('KC_SOURCE_NOT_FOUND')
    const result=decoded.startsWith('/raw/')?decoded.slice(1):decoded.startsWith('raw/')?decoded:posix.normalize(posix.join(posix.dirname(note),decoded))
    const path=posix.normalize(result)
    if(!path.startsWith('raw/')||!path.split('/').every(p=>p&&p!=='.'&&p!=='..'&&!p.startsWith('.')))reject('KC_SOURCE_NOT_FOUND')
    return path
  }
  async function kcNativeSource(t,input){
    nativeSelected(t);requireCap('rawRead');fullLibrary(t)
    const v=await vaultOf(t),expected=needId(input.expectedSnapshotId)
    checkedSnapshot(expected,v.openedSnapshotId)
    const response=await read(t,'rpc',{jsonrpc:'2.0',id:1,method:'tools/call',params:{name:'kc_read_note',arguments:{path:input.notePath}}},expected)
    const note=response?.result?.structuredContent
    if(note?.path!==input.notePath||!Array.isArray(note.frontmatter?.sources)||!note.frontmatter.sources.some(x=>typeof x==='string'?x===input.resource:x&&typeof x==='object'&&x.resource===input.resource))reject('KC_SOURCE_NOT_FOUND')
    const path=kcResourcePath(input.notePath,input.resource)
    const data=await v.readKcSource({relativePath:path,expectedSnapshotId:expected,...options(t)})
    await validate(t)
    if(data.path!==path||!(data.bytes instanceof Uint8Array)||data.bytes.length!==data.size||createHash('sha256').update(data.bytes).digest('hex')!==data.sha256)reject('KC_FILE_CHANGED')
    return data
  }
  // Native physical source inventory is not the PAIR version/anchor ledger.
  // A user-selected full library may reveal its metadata; no Agent raw consent
  // follows. Every content opening separately pins exact current path+SHA.
  async function kcRawRows(t,input){
    nativeSelected(t);fullLibrary(t);requireCap('rawRead')
    const v=await vaultOf(t),snapshot=needId(input.expectedSnapshotId)
    checkedSnapshot(snapshot,v.openedSnapshotId)
    if(typeof v.listKcRawSources!=='function')reject('FEATURE_NOT_QUALIFIED')
    const roster=await v.listKcRawSources({expectedSnapshotId:snapshot,...options(t)})
    await validate(t);if(roster.snapshotId!==snapshot||roster.vaultId!==t.e.vaultId||!Array.isArray(roster.rawSources))reject('INVALID_REQUEST')
    return {v,roster}
  }
  async function kcRawSource(t,input){
    const {v,roster}=await kcRawRows(t,input),row=roster.rawSources.find(x=>x.path===input.path&&x.sha256===input.expectedSha256)
    if(!row)reject('KC_SOURCE_NOT_FOUND')
    const result=await v.readKcSource({relativePath:row.path,expectedSnapshotId:roster.snapshotId,...options(t)})
    await validate(t);if(result.path!==row.path||result.sha256!==row.sha256||!(result.bytes instanceof Uint8Array)||result.bytes.length!==row.size||createHash('sha256').update(result.bytes).digest('hex')!==row.sha256)reject('KC_FILE_CHANGED')
    return result
  }
  const kcSourceDto=b=>({...fields(b,['path','displayName','sha256','size','mime','sourceKind','classification'],8192),...(b.derivedFrom?{derivedFrom:fields(b.derivedFrom,['path','sha256'],8192)}:{}),...(b.mime==='text/markdown'&&b.size<=1024*1024?{markdown:Buffer.from(b.bytes).toString('utf8')}:{})})
  async function managedReviewReceipt(t,summary){
    if(!unifiedProfileLibraries||!managedWorkspace||!isProfileManager(t.scope)||!summary||summary.mode!=='compile'||summary.requestedBy!==t.scope.principal||!id(summary.draftId)||!id(summary.ownerTask)||!t.e.vaultId)return null
    const r=await managedWorkspace.reviewReceipt({principal:t.scope.principal,vaultId:t.e.vaultId,draftId:summary.draftId,...options(t)})
    if(!r||r.sourceSessionId!==summary.ownerTask||r.baseSnapshotId!==summary.baseSnapshotId||
       !sameDocs((summary.selectedEvidence??[]).map(x=>({docId:x.docId,versionId:x.versionId})),r.docVersions))return null
    return r
  }
  async function stateFor(t){
    const catalog=displayCatalog(await registry.listVaults({...libraryScope(t.scope),...options(t)}))
    const hc=typeof humanCapabilities==='function'?await humanCapabilities(t.scope):{}
    const nativeEligible=typeof canUseNativeAgent==='function'?await canUseNativeAgent(t.scope)===true:hc?.canCompile!==false
    const nativeSources=nativeEligible?await nativeSourceCapabilities(t):{original:false,images:false,documentPages:false}
    const projectDefaultId=p1.projectBinding&&!isProfileManager(t.scope)?await projectBindings.get({...libraryScope(t.scope),...options(t)}):null
    await validate(t)
    let v,canRegisterRaw=false
    if(t.e.vaultId){
      const vault=await vaultOf(t);canRegisterRaw=typeof vault.registerKcRawSources==='function';v=await vault.getState({...options(t),...(t.e.docSelection!==null?{versionRefs:t.e.docSelection}:unifiedProfileLibraries?{metadataOnly:true}:{})});await validate(t)
      const pending=[]
      for(const d of v.pendingDrafts??v.activeDrafts??[]){
        if(d.requestedBy!==t.scope.principal)continue
        if(d.ownerTask===ownerTask(t)){pending.push(d);continue}
        const reviewed=await managedReviewReceipt(t,d)
        if(reviewed)pending.push({...d,managedTaskReview:true,sourceSessionId:reviewed.sourceSessionId})
      }
      v={...v,pendingDrafts:pending}
      const handoffStates=[...t.e.drafts].map(([draftId,d])=>({draftId,status:d.handoff??'waiting-agent'}))
      let page=null
      if(t.e.docSelection!==null){
        for(const doc of t.e.docSelection)await rawGrant(t,doc,'wiki-query')
        const selected=new Set(t.e.docSelection.map(x=>x.docId+'/'+x.versionId))
        v={...v,documents:v.documents.map(d=>({...d,activeVersionId:selected.has(d.docId+'/'+d.activeVersionId)?d.activeVersionId:null,versions:d.versions.filter(w=>selected.has(d.docId+'/'+w.versionId))})).filter(d=>d.versions.length),
          pendingDrafts:pending.filter(d=>['compile','manual'].includes(d.mode)&&d.selectedEvidence.every(x=>selected.has(x.docId+'/'+x.versionId)))}
        v.documentCount=v.documents.filter(d=>d.archived!==true).length;v.archivedDocumentCount=v.documents.length-v.documentCount
      }else if(unifiedProfileLibraries&&v.kcWritebackPending!==true){
        page=documentPage(v,{vaultId:t.e.vaultId},'manager')
        v={...v,documents:await hydratePage(t,vault,v,page)}
      }
      v=publicVault(v,handoffStates)
      if(page)v={...v,documentsTruncated:page.truncated,documentsNextCursor:page.nextCursor}
    }
    const recovery=v?.kcWritebackPending===true
    return {catalog,projectDefaultId,sequence:visibleSequence(t),kcWritebackPending:recovery,selectedVaultId:t.e.vaultId,selectionMode:t.e.docSelection===null?'library':'documents',effectiveDocVersions:t.e.docSelection??[],scope:{...publicScope(t.scope),selectionEpoch:t.e.epoch},capabilities:{profileLibraries:unifiedProfileLibraries,canStartLibraryAgentTask:unifiedProfileLibraries&&isProfileManager(t.scope)&&!!v&&!recovery&&cap.review&&cap.rawRead,
      canImportBatch:unifiedProfileLibraries&&isProfileManager(t.scope)&&cap.ingest&&hc?.canManageDocuments===true&&!recovery&&v?.kcCanonical===true&&v?.kcBound!==true&&t.e.docSelection===null,kcRawRegister:canRegisterRaw&&kcEnabled&&cap.ingest&&cap.rawRead&&!recovery&&hc?.canManageDocuments===true&&v?.kcCanonical===true&&t.e.docSelection===null,canOverview:kcEnabled&&cap.wikiRead&&cap.rawRead&&hc?.canManageDocuments===true&&t.e.docSelection===null,kcLibraryIntake:kcEnabled&&nativeKc.directory?.available()===true&&typeof registry.prepareNewLibrary==='function'&&cap.ingest&&cap.review&&hc?.canManageDocuments===true&&hc?.canApprove===true&&t.e.docSelection===null,canCreate:cap.review,canImport:cap.ingest&&!recovery,canCompile:!recovery&&cap.review&&cap.rawRead&&!!requestAgentBuild&&nativeEligible,
      canUseNativeAgent:!recovery&&cap.review&&cap.rawRead&&!!requestAgentBuild&&nativeEligible,canApprove:cap.review&&hc?.canApprove===true,canReject:cap.review&&hc?.canReject===true,canRestore:cap.review&&hc?.canRestore===true&&t.e.docSelection===null,readSupported:cap.wikiRead&&!recovery,rawRead:cap.rawRead&&!recovery,nativeSourceTools:!recovery&&nativeEligible&&nativeSources.original,externalMcp:!recovery&&externalMcpQualified===true&&cap.wikiRead&&cap.rawRead&&t.scope.surface!=='library-manager'&&t.e.docSelection!==null&&t.e.docSelection.length>0,canShowContext:!recovery&&taskContext(t),projectBinding:p1.projectBinding&&!isProfileManager(t.scope),taskBinding:p1.taskBinding&&!isProfileManager(t.scope),documentBinding:p1.documentBinding&&!isProfileManager(t.scope),canListAvailableDocuments:p1.listAvailableDocuments,templateEdit:p1.templateEdit&&t.e.docSelection===null,manualEdit:p1.manualEdit,impact:p1.impact,documentLifecycle:p1.documentLifecycle&&hc?.canManageDocuments===true&&t.e.docSelection===null,distill:p1.distill&&hc?.canDistill===true&&nativeEligible&&t.e.docSelection===null,nativeMessageDistill:!!nativeMessageSelection,nativeHistoryDistill:!recovery&&typeof nativeMessageSelection?.openHistory==='function'&&nativeEligible&&t.e.docSelection===null,kcParity:kcEnabled,kcDirectory:kcEnabled&&nativeKc.directory?.available()===true,kcShareCopy:kcEnabled&&!!nativeKc.share&&!recovery&&t.e.docSelection===null,kcShareExisting:kcEnabled&&typeof nativeKc.share?.prepareExisting==='function'&&typeof registry.knownBoundTargets==='function'&&hc?.canApprove===true&&hc?.canManageDocuments===true&&!recovery&&t.e.docSelection===null,kcFederation:kcEnabled&&!!nativeKc.federation&&!recovery&&t.e.docSelection===null&&!!v?.kcCanonical,kcWikiSkillPersist:kcEnabled&&typeof nativeKc.wikiSkill?.preparePersistenceInputs==='function'&&nativeEligible&&!!requestAgentBuild&&!!nativeKc.wikiSkillPersistence&&hc?.canCompile===true&&!recovery&&t.e.docSelection===null,kcWikiSkillActivate:kcEnabled&&!!nativeKc.activation&&nativeEligible&&hc?.canApprove===true&&!recovery&&t.e.docSelection===null,kcWikiSkill:kcEnabled&&nativeKc.wikiSkill?.available()===true&&hc?.canApprove===true&&!recovery&&t.e.docSelection===null,kcRawConsent:kcEnabled&&rawAccepted(t),documentArtifact:kcEnabled&&!!nativeKc.documentProcessor&&cap.rawRead&&cap.review&&hc?.canManageDocuments===true&&t.e.docSelection===null&&!recovery&&v?.kcCanonical===true,
      create:cap.review,import:cap.ingest&&!recovery,agent:!recovery&&cap.review&&cap.rawRead&&!!requestAgentBuild&&nativeEligible,mention:p1.context&&p1.documentBinding,edit:p1.manualEdit,templates:[{id:'general-v1',label:'通用知识'},{id:'product-v1',label:'产品知识'}],formats:formatsFor(v?.kcCanonical===true),maxFileBytes},...(v?{vault:v,activeDrafts:v.activeDrafts}:{})}
  }
  async function makeSelection(t,operation){
    const e=t.e, intent=++e.intent
    // Revoking first means a previous view never survives or silently follows a failed selection.
    const old=retire(e);t.epoch=e.epoch
    await old;await validate(t)
    if(e.intent!==intent)reject('SCOPE_REVOKED')
    const vaultId=await operation()
    await validate(t)
    if(e.intent!==intent)reject('SCOPE_REVOKED')
    e.vaultId=needId(vaultId);e.revision++
    return stateFor(t)
  }
  async function readerOf(t,v,wantsRaw=false){
    requireCap('wikiRead')
    if(t.e.docSelection!==null)for(const doc of t.e.docSelection)await rawGrant(t,doc,'wiki-query')
    const view=await v.publishedView(options(t));await validate(t)
    if(!view||!id(view.snapshotId)||!isAbsolute(view.root??view.vaultRoot??''))reject('PUBLISHED_VIEW_UNAVAILABLE')
    const root=view.root??view.vaultRoot
    let allowedNotes
    if(t.e.docSelection!==null){const entries=await noteRefs(t,v,view);allowedNotes=entries.map(x=>x.path)}
    let allowedRawNotes
    if(wantsRaw){
      nativeSelected(t);requireCap('rawRead')
      if(!rawAccepted(t)||typeof v.listKcRawNotes!=='function')reject('SOURCE_SCOPE_REQUIRED')
      const raw=await v.listKcRawNotes({...(t.e.docSelection===null?{}:{docVersions:t.e.docSelection}),...options(t)})
      await validate(t)
      if(raw.snapshotId!==view.snapshotId||!Array.isArray(raw.rawNotes))reject('PUBLISHED_VIEW_CHANGED')
      allowedRawNotes=raw.rawNotes.map(x=>x.path)
      if(t.e.docSelection!==null)for(const ref of raw.rawNotes){if(!ref.docId||!ref.versionId)reject('SOURCE_SCOPE_REQUIRED');await rawGrant(t,ref,'wiki-query')}
    }
    const tag=view.snapshotId+'|'+(allowedNotes===undefined?'whole':createHash('sha256').update(JSON.stringify(allowedNotes)).digest('hex'))+'|'+(wantsRaw?createHash('sha256').update(JSON.stringify(allowedRawNotes)).digest('hex'):'wiki-only')
    if(t.e.reader?.snapshotKey!==tag){
      await closeReader(t.e);await validate(t)
      if(!t.e.reader){
        const controller=new AbortController(),p={signal:controller.signal}
        // The original KC reader uses three opaque private identity keys. The
        // profile-manager lease has no native Session or Workspace; this
        // private bridge namespace is not exported to PAIR or Agent tools.
        const scope=isProfileManager(t.scope)?{principal:t.scope.principal,project:'profile-library-reader',session:t.scope.managerLeaseId}:{principal:t.scope.principal,project:t.scope.project,session:t.scope.session}
        const owner=makeReader({python,upstream,tempRoot,catalog:[{id:'published',label:'PAIR KB Lite Wiki',root,principals:[scope.principal],projects:[scope.project],...(allowedNotes===undefined?{}:{allowedNotes}),...(wantsRaw?{allowRaw:true,allowedRawNotes}:{})}],
          resolveScope:peer=>peer===p&&!controller.signal.aborted?scope:null})
        const ready=owner.select(p,'published').then(()=>owner).catch(async err=>{await owner.close();throw err})
        const record={snapshotId:view.snapshotId,snapshotKey:tag,p,abort:controller,ready}
        t.e.reader=record
      }
    }
    const current=t.e.reader;if(!current||current.snapshotKey!==tag)reject('PUBLISHED_VIEW_CHANGED');const owner=await current.ready
    await validate(t)
    if(t.e.reader!==current)reject('SCOPE_REVOKED')
    return {owner,p:current.p,snapshotId:view.snapshotId,record:current}
  }
  async function read(t,kind,input,expectedSnapshotId,onVerified){
    const v=await vaultOf(t)
    if(v.openedSnapshotId!==undefined)checkedSnapshot(expectedSnapshotId,v.openedSnapshotId)
    const args=input?.params?.arguments
    const wantsRaw=kind==='graph'?input?.includeRaw===true:kind==='rpc'&&(args?.include_raw===true||input?.params?.name==='kc_read_note'&&typeof args?.path==='string'&&args.path.startsWith('raw/'))
    const r=await readerOf(t,v,wantsRaw);checkedSnapshot(expectedSnapshotId,r.snapshotId)
    const out=kind==='rpc'?await r.owner.request(r.p,input):kind==='mini'?await r.owner.miniGraph(r.p,input):await r.owner.graph(r.p,{includeRaw:wantsRaw})
    const current=await v.publishedView(options(t));await validate(t,expectedSnapshotId!==undefined||!!onVerified)
    if(t.e.reader!==r.record||current.snapshotId!==r.snapshotId)reject('PUBLISHED_VIEW_CHANGED')
    if(kind==='rpc'&&input?.method==='tools/call'&&input.params?.name==='kc_list_notes'&&typeof v.listNoteRefs==='function'){
      const refs=await noteRefs(t,v,current);await validate(t);const payload=out?.result?.structuredContent;if(Array.isArray(payload?.notes))payload.notes=payload.notes.map(n=>{const x=refs.find(r=>r.path===n.path);return x?{...n,title:plain(x.title,200)}:n})
    }
    if(onVerified)onVerified(current.snapshotId,out)
    return out
  }
  async function withVaultPrewriteRetry(t,fn){
    // The Core refuses before acquiring its writer lock; bounded retry is only
    // for this pre-write busy result. Nothing retries a completed mutation.
    const deadline=Date.now()+5000
    while(true){
      await validate(t)
      try{return await fn()}catch(e){
        if(e?.code!=='VAULT_BUSY'||Date.now()>=deadline)throw e
        await sleep(120,undefined,{signal:options(t).signal})
      }
    }
  }
  async function actionAllowed(t,action){
    if(typeof humanCapabilities!=='function'||(await humanCapabilities(t.scope))?.[action]!==true)reject('HUMAN_APPROVAL_REQUIRED');await validate(t)
  }
  async function noteRefs(t,v,view){
    if(typeof v.listNoteRefs!=='function')reject('FEATURE_NOT_QUALIFIED')
    const rows=await v.listNoteRefs({...(t.e.docSelection===null?{}:{selectedDocVersions:t.e.docSelection}),...options(t)})
    if(t.e.docSelection!==null)for(const doc of t.e.docSelection)await rawGrant(t,doc,'wiki-query')
    await validate(t);if(!Array.isArray(rows)||rows.some(x=>x.snapshotId!==view.snapshotId))reject('PUBLISHED_VIEW_CHANGED');return rows
  }
  async function rawGrant(t,ref,purpose){
    check(t);const docId=needId(ref.docId),versionId=needId(ref.versionId)
    if(t.e.docSelection!==null&&purpose!=='select-document'&&!t.e.docSelection.some(x=>x.docId===docId&&x.versionId===versionId))reject('SOURCE_SCOPE_REQUIRED')
    if(typeof authorizeSourceRead!=='function')reject('SOURCE_SCOPE_REQUIRED')
    const allowed=await authorizeSourceRead({authority:t.scope,actor:t.ref,kind:t.kind,vaultId:t.e.vaultId,selectionEpoch:t.e.epoch,selectedDocVersions:t.e.docSelection,docId,versionId,purpose,signal:options(t).signal})
    await validate(t);if(allowed!==true)reject('SOURCE_SCOPE_REQUIRED')
  }
  async function selectionStamp(t){const v=await vaultOf(t),view=await v.publishedView(options(t));await validate(t);return {authority:t.scope,actor:t.ref,kind:t.kind,vaultId:t.e.vaultId,selectionEpoch:t.e.epoch,snapshotId:view.snapshotId,signal:options(t).signal}}
  async function checkSelectionStamp(t,stamp){const current=await selectionStamp(t);if(current.vaultId!==stamp.vaultId||current.selectionEpoch!==stamp.selectionEpoch||current.snapshotId!==stamp.snapshotId)reject('DISTILL_SELECTION_REQUIRED')}
  async function nativeDistillAllowed(t){needP1('distill');fullLibrary(t);await actionAllowed(t,'canDistill');if(!nativeMessageSelection||!t.e.vaultId||typeof canUseNativeAgent!=='function'||await canUseNativeAgent(t.scope)!==true)reject('DISTILL_SELECTION_REQUIRED');await validate(t)}
  async function sessionSelection(t,input,phase){
    needP1('distill');fullLibrary(t)
    if(typeof authorizeSessionSelection!=='function')reject('DISTILL_SELECTION_REQUIRED')
    if(phase==='preview'||phase==='prepare'||phase==='resume')await actionAllowed(t,'canDistill')
    const supplied=phase==='preview'?null:{selectionReceiptId:needId(input.selectionReceiptId),excerptSha256:input.excerptSha256}
    if(supplied&&!/^[a-f0-9]{64}$/.test(supplied.excerptSha256??''))reject('INVALID_REQUEST')
    const stamp=nativeMessageSelection?await selectionStamp(t):{authority:t.scope,actor:t.ref,kind:t.kind,vaultId:t.e.vaultId,signal:options(t).signal}
    const choice=await authorizeSessionSelection({phase,...stamp,...(supplied??{})})
    await validate(t,phase==='preview'||phase==='prepare');if(nativeMessageSelection)await checkSelectionStamp(t,stamp)
    if(!choice&&phase==='preview')return null
    if(!choice||!id(choice.selectionReceiptId)||!id(choice.consentId)||typeof choice.selectedText!=='string'||!choice.selectedText.trim()||Buffer.byteLength(choice.selectedText,'utf8')>256*1024||
      !choice.provenance||choice.provenance.approvedBy!==t.scope.principal||choice.provenance.excerptSha256!==createHash('sha256').update(choice.selectedText,'utf8').digest('hex')||
      (supplied&&(choice.selectionReceiptId!==supplied.selectionReceiptId||choice.provenance.excerptSha256!==supplied.excerptSha256)))reject('DISTILL_SELECTION_REQUIRED')
    return choice
  }
  async function distillGrant(t,d){
    if(!d.selectionReceiptId||!d.excerptSha256||!d.consentId)reject('DISTILL_CONSENT_REQUIRED')
    const choice=await sessionSelection(t,d,'revalidate')
    if(choice.consentId!==d.consentId)reject('DISTILL_CONSENT_REQUIRED')
  }
  async function draftGrant(t,d,purpose){
    if(d.managedReview){
      if(!isProfileManager(t.scope)||t.kind!=='ui'||!['human-review','compile'].includes(purpose))reject('DRAFT_NOT_IN_SCOPE')
      const v=await vaultOf(t),s=await v.getState(options(t));await validate(t)
      const summary=(s.pendingDrafts??[]).find(x=>x.draftId===d.managedReview.draftId)
      const reviewed=await managedReviewReceipt(t,summary)
      if(!reviewed||reviewed.receiptDigest!==d.managedReview.receiptDigest||summary.candidateReady!==true)reject('DRAFT_NOT_IN_SCOPE')
    }
    if(d.externalGrantId&&t.kind==='agent'){
      if(typeof authorizeExternalAgent!=='function'||await authorizeExternalAgent({authority:t.scope,peer:d.externalPeer,agent:t.ref,grantId:d.externalGrantId,vaultId:t.e.vaultId,selectionEpoch:t.e.epoch,docVersions:d.docVersions,signal:options(t).signal})!==true)reject('EXTERNAL_GRANT_REQUIRED')
      await validate(t)
    }
    if(d.kind==='distill')await distillGrant(t,d)
    else if(d.kind==='compile'||d.kind==='manual'||d.kind==='document-action')for(const x of d.docVersions??[])await rawGrant(t,x,purpose)
    else if(d.kind==='kc-native'&&d.documentArtifact){fullLibrary(t);requireCap('rawRead');await actionAllowed(t,'canManageDocuments');for(const x of d.docVersions)await rawGrant(t,x,purpose)}
    else fullLibrary(t)
  }
  async function docVersionsFor(t,v,docId){
    const x=(await v.getState(options(t))).documents.find(x=>x.docId===needId(docId));await validate(t)
    if(!x)reject('DOCUMENT_NOT_FOUND')
    return x.versions.map(w=>({docId:x.docId,versionId:needId(w.versionId)}))
  }
  async function preflightDraft(t,v,summary,input){
    const mode=summary.mode
    if(!['compile','manual','template-definition','restore','document-action','distill','kc-native'].includes(mode))reject('DRAFT_MODE_MISMATCH')
    if(mode==='kc-native'){nativeSelected(t);fullLibrary(t)}
    const d={kind:mode,docVersions:(summary.selectedEvidence??[]).map(x=>({docId:needId(x.docId),versionId:needId(x.versionId)})),agent:null,handoff:['compile','distill'].includes(mode)?'waiting-agent':'review'}
    if(mode==='kc-native'&&summary.kcOperation?.kind==='document-artifact'){
      if(!nativeKc?.documentProcessor)reject('FEATURE_NOT_QUALIFIED')
      const a=summary.kcOperation.documentArtifact
      d.documentArtifact=a
      d.docVersions=[{docId:needId(a.docId),versionId:needId(a.versionId)}]
    }
    if(mode==='distill'){
      const selected=await sessionSelection(t,input,'resume')
      if(createHash('sha256').update(selected.consentId,'utf8').digest('hex')!==summary.origin?.consentSha256)reject('DISTILL_CONSENT_REQUIRED')
      Object.assign(d,{selectionReceiptId:selected.selectionReceiptId,excerptSha256:selected.provenance.excerptSha256,consentId:selected.consentId})
    }
    if(mode==='document-action'){
      needP1('documentLifecycle');fullLibrary(t);await actionAllowed(t,'canManageDocuments')
      d.docVersions=await docVersionsFor(t,v,summary.documentAction?.docId)
    }
    if(mode==='template-definition')needP1('templateEdit')
    if(mode==='restore')await actionAllowed(t,'canRestore')
    await draftGrant(t,d,'compile')
    return d
  }
  const candidateWarnings=r=>({...(r?.draftCommitted===true?{draftCommitted:true}:{}),warnings:Array.isArray(r?.warnings)?list(r.warnings,32).map(w=>plain(w,100)).filter(Boolean):[]})
  async function afterCandidate(t,result){try{await validate(t);return true}catch(e){if(result?.draftCommitted===true)return false;throw e}}
  async function confirmDigest(t,peer,draftId,reviewDigest,action='canApprove'){
    if(typeof reviewDigest!=='string'||!/^[a-f0-9]{64}$/i.test(reviewDigest))reject('INVALID_REVIEW_DIGEST')
    await actionAllowed(t,action)
    const approved=await humanApproval({peer,authority:t.scope,draftId,reviewDigest,signal:options(t).signal})
    await validate(t);if(!approved)reject('HUMAN_APPROVAL_REQUIRED')
  }
  function agentDraft(t,draftId,agent){const d=t.e.drafts.get(draftOf(t,draftId));if(!['compile','distill'].includes(d.kind)||d.agent!==agent)reject('DRAFT_AGENT_NOT_BOUND');return d}
  function draftOf(t,draftId){
    const n=needId(draftId);if(!t.e.drafts.has(n))reject('DRAFT_NOT_IN_SCOPE')
    return n
  }
  async function handoff(t,draftId,draft,instruction){
    if(!requestAgentBuild||!['compile','distill'].includes(draft.kind))return
    const handoffToken={...t,requestSignal:undefined}
    const task=runUpdateAdmitted(async()=>{try{
      await validate(handoffToken);await draftGrant(handoffToken,draft,'compile');draft.handoff='agent-starting';t.e.revision++
      await requestAgentBuild({scope:publicScope(t.scope),internalAuthority:t.scope,draftId,mode:draft.kind,instruction,signal:AbortSignal.any([lifetime.signal,t.scope.signal]),bindAgent:async(agent)=>{const a=await authority(agent,'agent');await validate(handoffToken);await draftGrant(handoffToken,draft,'compile');if(!sameScope(a,t.scope))reject('SCOPE_REVOKED');draft.agent=agent}})
      await validate(handoffToken);draft.handoff='agent-started';t.e.revision++
    }catch{if(t.e.drafts.get(draftId)===draft){draft.handoff='agent-handoff-failed';t.e.revision++}}})
    jobs.add(task);void task.finally(()=>jobs.delete(task))
  }
  // Host-only transfer of a user-visible KB selection to a normal, explicitly
  // created native Session. No prompt, model call, publication, or path grant.
  const panelDocs=rows=>{
    if(!Array.isArray(rows)||rows.length>64)reject('INVALID_SELECTION')
    const seen=new Set()
    return rows.map(x=>{if(!x||Object.keys(x).sort().join(',')!=='docId,versionId')reject('INVALID_SELECTION')
      const r={docId:needId(x.docId),versionId:needId(x.versionId)},k=versionKey(r);if(seen.has(k))reject('INVALID_SELECTION');seen.add(k);return r})
  }
  const sameDocs=(a,b)=>a===null||b===null?a===b:a.length===b.length&&a.every(x=>b.some(y=>versionKey(x)===versionKey(y)))
  async function panelSources(t,v,target){
    const s=await v.getState({...options(t),metadataOnly:true,includeDrafts:false,versionRefs:target.docVersions});await validate(t);checkedSnapshot(target.snapshotId,s.snapshotId)
    if(s.kcWritebackPending===true)reject('PUBLISHED_VIEW_CHANGED')
    const labels=new Map()
    for(const r of target.docVersions){const doc=s.documents.find(d=>!d.archived&&d.docId===r.docId),ver=doc?.versions.find(x=>x.versionId===r.versionId)
      if(!ver)reject('DOCUMENT_NOT_FOUND')
      if(typeof authorizeSourceRead!=='function'||!await authorizeSourceRead({authority:t.scope,actor:t.ref,kind:'ui',vaultId:target.vaultId,selectionEpoch:t.e.epoch,selectedDocVersions:target.docVersions,...r,purpose:'list-document-candidate',signal:options(t).signal}))reject('SOURCE_SCOPE_REQUIRED')
      await validate(t);labels.set(versionKey(r),versionLabels(doc,ver))}
    if(target.notePath!==undefined){const rows=await v.listNoteRefs({...(target.mode==='documents'?{selectedDocVersions:target.docVersions}:{}),...options(t)})
      if(!Array.isArray(rows)||!rows.some(r=>r.path===target.notePath&&r.snapshotId===target.snapshotId))reject('NOTE_OUTSIDE_SCOPE')}
    await validate(t);checkedSnapshot(target.snapshotId,v.openedSnapshotId);return labels
  }
  // Metadata discovery is NOT a task grant. Cursor binds the exact owner-
  // authorized vault, current manifest/snapshot, and normalized search. A
  // cursor contains no raw content and is never reused as a scope credential.
  function documentPage(current,input,kind='metadata'){
    const manager=kind==='manager'
    const pageSize=manager?128:256

    const vaultId=needId(input.vaultId),snapshotId=needId(current.snapshotId),commit=plain(current.commitSha256,64)
    if(!commit||!/^[0-9a-f]{64}$/.test(commit))reject('PUBLISHED_VIEW_CHANGED')
    const q=input.query===undefined?'':input.query
    if(typeof q!=='string'||q.length>180||/[\x00-\x1f]/.test(q))reject('INVALID_REQUEST')
    const query=q.trim().normalize('NFKC').toLowerCase()
    if(query.length>180)reject('INVALID_REQUEST')
    let offset=0
    if(input.cursor!==undefined&&input.cursor!==null){
      if(typeof input.cursor!=='string'||input.cursor.length>2048||!/^[A-Za-z0-9_-]+$/.test(input.cursor))reject('INVALID_REQUEST')
      let saved;try{saved=JSON.parse(Buffer.from(input.cursor,'base64url').toString('utf8'))}catch{reject('INVALID_REQUEST')}
      if(!saved||Object.keys(saved).sort().join(',')!=='commit,kind,offset,query,snapshotId,vaultId'||saved.kind!==kind||saved.vaultId!==vaultId||saved.query!==query||
         !Number.isSafeInteger(saved.offset)||saved.offset<pageSize||saved.offset%pageSize!==0)reject('INVALID_REQUEST')
      if(saved.snapshotId!==snapshotId||saved.commit!==commit)reject('PUBLISHED_VIEW_CHANGED')
      offset=saved.offset
    }
    const compare=(a,b)=>a===b?0:a<b?-1:1
    const docs=(current.documents??[]).filter(d=>(manager||d.archived!==true)&&id(d.docId)).sort((a,b)=>compare(String(a.title??a.docId),String(b.title??b.docId))||compare(a.docId,b.docId))
    const documents=[];let count=0,more=false
    for(const d of docs){
      const title=plain(d.title,180)??d.docId,matchedTitle=!query||title.normalize('NFKC').toLowerCase().includes(query),versions=[]
      const sorted=(d.versions??[]).filter(vr=>id(vr.versionId)).sort((a,b)=>compare(a.versionId,b.versionId))
      for(const vr of sorted){
        const label=plain(vr.displayName,180)??vr.versionId
        if(!matchedTitle&&!label.normalize('NFKC').toLowerCase().includes(query))continue
        if(count++<offset)continue
        if(count>offset+pageSize){more=true;break}
        versions.push(manager?vr:{versionId:vr.versionId,label})
      }
      if(versions.length)documents.push(manager?{...d,versions}:{docId:d.docId,title,activeVersionId:sorted.some(vr=>vr.versionId===d.activeVersionId)?d.activeVersionId:null,versions})
      if(more)break
    }
    const nextCursor=more?Buffer.from(JSON.stringify({vaultId,snapshotId,commit,query,kind,offset:offset+pageSize})).toString('base64url'):null
    return {documents,truncated:more,nextCursor,snapshotId,documentCount:current.documentCount??docs.filter(d=>d.archived!==true).length}
  }
  async function hydratePage(t,v,state,page){
    const refs=page.documents.flatMap(d=>d.versions.map(w=>({docId:d.docId,versionId:w.versionId})))
    if(!refs.length)return []
    const exact=await v.getState({...options(t),versionRefs:refs,includeDrafts:false});await validate(t)
    if(exact.kcWritebackPending===true||exact.commitSha256!==state.commitSha256)reject('PUBLISHED_VIEW_CHANGED')
    const byId=new Map(exact.documents.map(d=>[d.docId,new Map(d.versions.map(w=>[w.versionId,w]))]))
    return page.documents.map(d=>({...d,versions:d.versions.map(w=>byId.get(d.docId)?.get(w.versionId)??reject('PUBLISHED_VIEW_CHANGED'))}))
  }
  async function metadataChoices(t,v,input){
    const current=await v.getState({...options(t),metadataOnly:true,includeDrafts:false});await validate(t)
    if(current.snapshotId!==v.openedSnapshotId)reject('PUBLISHED_VIEW_CHANGED')
    return documentPage(current,input,'metadata')
  }
  const api={
    async managerReview(peer,input,signal){
      if(!unifiedProfileLibraries||input.confirmed!==true)reject('INVALID_SELECTION')
      requireCap('review');const t=await begin(peer,'ui',signal);checkExpected(t,input);fullLibrary(t)
      if(!isProfileManager(t.scope))reject('SCOPE_REQUIRED')
      await actionAllowed(t,'canApprove')
      const v=await vaultOf(t),draftId=needId(input.draftId),current=await v.getState(options(t));await validate(t)
      const summary=(current.pendingDrafts??[]).find(d=>d.draftId===draftId&&d.status!=='stale')
      const reviewed=await managedReviewReceipt(t,summary)
      if(!reviewed)reject('DRAFT_NOT_IN_SCOPE')
      if(summary.candidateReady!==true)reject('MANAGED_DRAFT_NOT_READY')
      const d={kind:'compile',docVersions:reviewed.docVersions,agent:null,handoff:'review',managedReview:reviewed}
      await draftGrant(t,d,'human-review');await validate(t)
      t.e.drafts.set(draftId,d)
      return {reviewReady:true,draftId,vaultId:t.e.vaultId,sourceSessionId:reviewed.sourceSessionId}
    },
    async managerDocuments(peer,input,signal){
      if(!unifiedProfileLibraries)reject('FEATURE_NOT_QUALIFIED')
      const t=await begin(peer,'ui',signal);checkExpected(t,input)
      if(!isProfileManager(t.scope)||!input.ifScope||!input.expectedVaultId)reject('SCOPE_REQUIRED')
      const v=await vaultOf(t),current=await v.getState({...options(t),metadataOnly:true,includeDrafts:false});await validate(t)
      if(current.snapshotId!==v.openedSnapshotId||current.kcWritebackPending===true)reject('PUBLISHED_VIEW_CHANGED')
      const result=documentPage(current,{vaultId:t.e.vaultId,query:input.query,cursor:input.cursor},'manager')
      await validate(t)
      return {...result,documents:(await hydratePage(t,v,current,result)).map(shapeDocument)}
    },
    async libraryChoices(peer,input,signal){
      if(!unifiedProfileLibraries)reject('FEATURE_NOT_QUALIFIED')
      const t=await begin(peer,'ui',signal);checkExpected(t,input)
      if(!isProfileManager(t.scope))reject('SCOPE_REQUIRED')
      const catalog=displayCatalog(await registry.listOwnedVaults({...libraryScope(t.scope),...options(t)}))
      await validate(t)
      if(input.vaultId===undefined){if(input.query!==undefined||input.cursor!==undefined)reject('INVALID_REQUEST');return {catalog,documents:[],truncated:false,nextCursor:null,snapshotId:null}}
      const v=await registry.getOwnedVault({vaultId:needId(input.vaultId),...libraryScope(t.scope),...options(t)})
      return {catalog,...await metadataChoices(t,v,input)}
    },
    async ownedTaskTarget(peer,input,signal){
      if(!unifiedProfileLibraries||input.confirmed!==true)reject('INVALID_SELECTION')
      const t=await begin(peer,'ui',signal);checkExpected(t,input)
      if(!isProfileManager(t.scope)||!['library','documents'].includes(input.mode)||!Array.isArray(input.docVersions)||input.docVersions.length>64||input.mode==='library'&&input.docVersions.length)reject('INVALID_SELECTION')
      if(input.vaultId===null){if(input.docVersions.length)reject('INVALID_SELECTION');return {vaultId:null,mode:'documents',docVersions:[]}}
      const vaultId=needId(input.vaultId),v=await registry.getOwnedVault({vaultId,...libraryScope(t.scope),...options(t)})
      const refs=panelDocs(input.docVersions??[]),snapshotId=v.openedSnapshotId
      const target={vaultId,snapshotId,mode:input.mode,docVersions:refs}
      await panelSources(t,v,target);return target
    },
    async ownedTaskAdopt(peer,lease,target,signal){
      if(!unifiedProfileLibraries||lease.surface==='library-manager')reject('SCOPE_REQUIRED')
      const t=await begin(peer,'ui',signal);if(!sameScope(t.scope,lease)||lease.staging!==true)reject('SCOPE_REVOKED')
      if(target.vaultId!==null){
        const v=await registry.getOwnedVault({vaultId:target.vaultId,...libraryScope(t.scope),...options(t)})
        const labels=await panelSources(t,v,target)
        await validate(t)
        t.e.vaultId=target.vaultId;t.e.docSelection=target.mode==='documents'?target.docVersions:null;t.e.selectedLabels=labels;t.e.revision++
      }
      return {adopted:true}
    },
    async managedLibraryTarget(peer,input,signal){
      if(!unifiedProfileLibraries||input.confirmed!==true)reject('INVALID_SELECTION')
      const t=await begin(peer,'ui',signal);checkExpected(t,input)
      if(!isProfileManager(t.scope)||!t.e.vaultId)reject('SCOPE_REQUIRED')
      const v=await registry.getOwnedVault({vaultId:t.e.vaultId,...libraryScope(t.scope),...options(t)})
      const st=await v.getState(options(t));await validate(t)
      if(!managedWorkspace||st.kcWritebackPending===true)reject('MANAGED_WORKSPACE_UNAVAILABLE')
      const result=await managedWorkspace.ensure({principal:t.scope.principal,vaultId:t.e.vaultId,label:label(st.label),...options(t)})
      await validate(t);return result
    },
    async projectAssociation(peer,input,signal,validateWorkspace){
      if(!unifiedProfileLibraries||!p1.projectBinding)reject('FEATURE_NOT_QUALIFIED')
      const t=await begin(peer,'ui',signal);checkExpected(t,input)
      if(!isProfileManager(t.scope)||!id(input.workspaceId)||!['get','set'].includes(input.action))reject('INVALID_SELECTION')
      if(typeof validateWorkspace!=='function')reject('SCOPE_REQUIRED')
      const own=options(t),args={principal:t.scope.principal,project:input.workspaceId,...own,guard:async()=>await own.guard()&&await validateWorkspace()===true,
        commitBoundary:fn=>own.commitBoundary(()=>{if(validateWorkspace()!==true)reject('SCOPE_REVOKED');return fn()})}
      if(input.action==='get'){
        const vaultId=await projectBindings.get(args);await validate(t)
        if(vaultId!==null)try{await registry.getOwnedVault({vaultId,...libraryScope(t.scope),...options(t)})}catch(e){if(e?.code!=='VAULT_NOT_AUTHORIZED')throw e;return {workspaceId:input.workspaceId,vaultId:null}}
        return {workspaceId:input.workspaceId,vaultId}
      }
      if(input.confirmed!==true||!Object.hasOwn(input,'vaultId'))reject('INVALID_SELECTION')
      const vaultId=input.vaultId===null?null:needId(input.vaultId)
      if(vaultId!==null)await registry.getOwnedVault({vaultId,...libraryScope(t.scope),...options(t)})
      await validate(t);await projectBindings.set({...args,vaultId});await validate(t)
      return {workspaceId:input.workspaceId,vaultId}
    },
    async legacyLibrary(peer,input,signal,validateWorkspace){
      if(!unifiedProfileLibraries)reject('FEATURE_NOT_QUALIFIED')
      const t=await begin(peer,'ui',signal);checkExpected(t,input)
      if(!isProfileManager(t.scope)||!id(input.workspaceId))reject('SCOPE_REQUIRED')
      if(typeof validateWorkspace!=='function')reject('SCOPE_REQUIRED')
      const own=options(t),args={principal:t.scope.principal,project:input.workspaceId,...own,guard:async()=>await own.guard()&&await validateWorkspace()===true,
        commitBoundary:fn=>own.commitBoundary(()=>{if(validateWorkspace()!==true)reject('SCOPE_REVOKED');return fn()})}
      if(input.action==='list')return {catalog:displayCatalog(await registry.listLegacyVaults(args))}
      if(input.action==='preview'){const r=await registry.previewLegacy({...args,vaultId:needId(input.vaultId)});return {vaultId:r.vaultId,workspaceId:r.legacyProject,source:r.source,reviewDigest:r.reviewDigest}}
      if(input.action==='adopt')return registry.adoptLegacy({...args,vaultId:needId(input.vaultId),confirmed:input.confirmed,reviewDigest:input.reviewDigest})
      reject('INVALID_SELECTION')
    },
    async panelTarget(peer,input,signal,{managedWorkspaceId}={}){
      const t=await begin(peer,'ui',signal);checkExpected(t,input)
      if(!input.ifScope||!id(input.expectedVaultId)||!id(input.expectedSnapshotId)||!['free','compile','check','query','distill'].includes(input.taskKind))reject('INVALID_SELECTION')
      const supplied=panelDocs(input.docVersions),existing=t.e.docSelection
      if(existing!==null&&!supplied.every(r=>existing.some(e=>versionKey(e)===versionKey(r))))reject('SOURCE_SCOPE_REQUIRED')
      const refs=supplied.length?supplied:existing
      const target={vaultId:t.e.vaultId,...(isProfileManager(t.scope)?{}:{projectId:t.scope.project}),snapshotId:input.expectedSnapshotId,
        mode:refs===null?'library':'documents',docVersions:refs??[],taskKind:input.taskKind}
      if(input.notePath!==undefined){if(typeof input.notePath!=='string'||input.notePath.length>2048||!/^(?:wiki\/)?[^\x00-\x1f\\:]+\.md$/i.test(input.notePath)||input.notePath.startsWith('/')||input.notePath.split('/').some(p=>p==='..'||p==='.'||!p))reject('NOTE_OUTSIDE_SCOPE');target.notePath=input.notePath}
      const v=await vaultOf(t);await panelSources(t,v,target)
      if(isProfileManager(t.scope)){
        if(!unifiedProfileLibraries||!managedWorkspace||!id(managedWorkspaceId))reject('MANAGED_WORKSPACE_NOT_OWNED')
        await managedWorkspace.validate({principal:t.scope.principal,vaultId:t.e.vaultId,...options(t)},managedWorkspaceId)
        target.projectId=managedWorkspaceId
      }
      return target
    },
    async panelAdopt(peer,lease,target,signal){
      const t=await begin(peer,'ui',signal)
      if(!sameScope(t.scope,lease)||t.scope.surface==='library-manager'||t.scope.project!==target.projectId)reject('SCOPE_REVOKED')
      const v=await registry.getVault({vaultId:target.vaultId,...libraryScope(t.scope),...options(t)})
      if(lease.managedTask===true){if(!managedWorkspace)reject('MANAGED_WORKSPACE_NOT_OWNED');await managedWorkspace.validate({principal:t.scope.principal,vaultId:target.vaultId,...options(t)},t.scope.project)}
      const labels=await panelSources(t,v,target),docs=target.mode==='documents'?target.docVersions:null
      if(t.e.vaultId!==target.vaultId||!sameDocs(t.e.docSelection,docs)){
        const intent=++t.e.intent,closing=retire(t.e);t.epoch=t.e.epoch;await closing;await validate(t)
        // Recheck after retiring old context; publish vault and exact versions together.
        await panelSources(t,v,target)
        if(intent!==t.e.intent)reject('SCOPE_REVOKED')
        t.e.vaultId=target.vaultId;t.e.docSelection=docs;t.e.selectedLabels=labels;t.e.revision++
      }
      await validate(t)
      return {...target,sessionId:t.scope.session,grantGeneration:t.scope.grantGeneration,selectionEpoch:t.e.epoch}
    },
    async scope(peer,signal){
      const t=await begin(peer,'ui',signal);await validate(t)
      let canDistill=false
      if(nativeMessageSelection&&p1.distill&&t.e.vaultId&&t.e.docSelection===null){const caps=await humanCapabilities(t.scope);canDistill=caps?.canDistill===true&&await canUseNativeAgent(t.scope)===true;await validate(t)}
      const v=(taskContext(t)||kcEnabled||isProfileManager(t.scope))&&t.e.vaultId?await vaultOf(t):null
      const recovery=kcEnabled&&v&&typeof v.recoveryStatus==='function'?(await v.recoveryStatus(options(t))).kcWritebackPending===true:false
      const canShowContext=!recovery&&taskContext(t);if(recovery){canDistill=false;await closeReader(t.e);t.e.focus.clear();t.e.citationAttachment=null}
      await validate(t,true)
      const snapshotId=!recovery&&id(v?.openedSnapshotId)?v.openedSnapshotId:null
      return {scope:{...publicScope(t.scope),selectionEpoch:t.e.epoch,snapshotId},selectedVaultId:t.e.vaultId,snapshotId,selectionMode:t.e.docSelection===null?'library':'documents',selectedDocumentCount:t.e.docSelection?.length??null,...(!isProfileManager(t.scope)&&t.e.vaultId?{effectiveDocVersions:t.e.docSelection??[],selectedDocVersions:t.e.docSelection??[]}:{}),kcWritebackPending:recovery,
        vaultLabel:plain(v?.openedLabel,160)??null,sequence:visibleSequence(t),capabilities:{canShowContext,canDistill,taskBinding:canShowContext&&p1.taskBinding,documentBinding:canShowContext&&p1.documentBinding,projectBinding:canShowContext&&p1.projectBinding}}
    },
    async state(peer,signal){return stateFor(await begin(peer,'ui',signal))},
    async listTemplates(peer,input,signal){needP1('templateEdit');const t=await begin(peer,'ui',signal);checkExpected(t,input);fullLibrary(t);const v=await vaultOf(t),rows=await v.listTemplates(options(t));await validate(t);return {templates:list(rows,130).map(templateDto)}},
    async prepareTemplate(peer,input,signal){needP1('templateEdit');const t=await begin(peer,'ui',signal);checkExpected(t,input);fullLibrary(t);const v=await vaultOf(t)
      if(Buffer.byteLength(JSON.stringify(input.schema??{}))>32768)reject('REQUEST_TOO_LARGE')
      const d=await v.prepareTemplate({schema:input.schema,baseVersion:input.baseVersion,ownerTask:ownerTask(t),requestedBy:t.scope.principal,...options(t)});if(!await afterCandidate(t,d))return {draftCommitted:true,scopeCurrent:false}
      const draftId=needId(d.draftId);t.e.drafts.set(draftId,{kind:'template-definition'});t.e.revision++;return {...shapeDraft(d),...candidateWarnings(d)}
    },
    async previewTemplate(peer,input,signal){needP1('templateEdit');const t=await begin(peer,'ui',signal);checkExpected(t,input);fullLibrary(t);const v=await vaultOf(t),draftId=draftOf(t,input.draftId);if(t.e.drafts.get(draftId).kind!=='template-definition')reject('DRAFT_MODE_MISMATCH');const result=await withVaultPrewriteRetry(t,()=>v.previewTemplate({draftId,...options(t)}));if(!await afterCandidate(t,result))return {draftCommitted:true,scopeCurrent:false};return {...candidateWarnings(result),draftId,baseGeneration:result.baseGeneration,reviewDigest:result.reviewDigest,prior:result.prior?templateDto(result.prior):null,schema:templateDto(result.schema),activeTemplate:fields(result.activeTemplate,['templateId','version']),willActivate:false,impact:list(result.impact??[],2048).map(x=>fields(x,['path','code','message','count'],300)),findings:list(result.findings??[],2048).map(x=>fields(x,['path','code','message','count'],300)),canApprove:result.canApprove===true}},
    async approveTemplate(peer,input,signal){needP1('templateEdit');const t=await begin(peer,'ui',signal);checkExpected(t,input);fullLibrary(t);const v=await vaultOf(t),draftId=draftOf(t,input.draftId);if(t.e.drafts.get(draftId).kind!=='template-definition'||typeof input.reviewDigest!=='string'||!/^[a-f0-9]{64}$/.test(input.reviewDigest))reject('INVALID_REVIEW_DIGEST');await actionAllowed(t,'canApprove');const ok=await humanApproval({peer,authority:t.scope,draftId,reviewDigest:input.reviewDigest,signal:options(t).signal});await validate(t);if(!ok)reject('HUMAN_APPROVAL_REQUIRED');const receipt=await v.approveTemplate({draftId,reviewDigest:input.reviewDigest,reviewer:t.scope.principal,...options(t)});try{await validate(t);t.e.drafts.delete(draftId);t.e.revision++;const state=await stateFor(t);return {...state,committed:receipt.committed===true,warnings:receipt.warnings??[]}}catch(e){if(receipt.committed===true)return {committed:true,scopeCurrent:false};throw e}},
    async prepareDocumentAction(peer,input,signal){
      needP1('documentLifecycle');const t=await begin(peer,'ui',signal);checkExpected(t,input);fullLibrary(t);await actionAllowed(t,'canManageDocuments')
      const v=await vaultOf(t),docId=needId(input.docId)
      const d={kind:'document-action',docVersions:await docVersionsFor(t,v,docId),handoff:'review'}
      await draftGrant(t,d,'document-management')
      const result=await v.prepareDocumentAction({docId,action:input.action,ownerTask:ownerTask(t),requestedBy:t.scope.principal,...options(t,()=>draftGrant(t,d,'document-management'))})
      if(!await afterCandidate(t,result))return {draftCommitted:true,scopeCurrent:false}
      const draftId=needId(result.draftId);t.e.drafts.set(draftId,d);t.e.revision++
      return {...shapeDraft(result),...candidateWarnings(result)}
    },
    async previewDocumentAction(peer,input,signal){
      needP1('documentLifecycle');const t=await begin(peer,'ui',signal);checkExpected(t,input);fullLibrary(t);await actionAllowed(t,'canManageDocuments')
      const v=await vaultOf(t),draftId=draftOf(t,input.draftId),d=t.e.drafts.get(draftId)
      if(d.kind!=='document-action')reject('DRAFT_MODE_MISMATCH')
      await draftGrant(t,d,'document-management')
      const result=await withVaultPrewriteRetry(t,()=>v.previewDocumentAction({draftId,...options(t,()=>draftGrant(t,d,'document-management'))}))
      if(!await afterCandidate(t,result))return {draftCommitted:true,scopeCurrent:false}
      await draftGrant(t,d,'document-management')
      return {...fields(result,['draftId','mode','docId','action','title','baseGeneration','reviewDigest','retainsOriginals','canApprove','draftCommitted'],256),before:fields(result.before,['archived','archivedAt','activeVersionId']),after:fields(result.after,['archived','archivedAt','activeVersionId']),versions:list(result.versions??[],128).map(x=>fields(x,['versionId','sourceSha256','sourceIntegrity','parseState'],256)),impact:list(result.impact??[],2048).map(x=>({...fields(x,['path','title','snapshotId'],256),refs:list(x.refs??[],128).map(ref)})),findings:list(result.findings??[],128).map(x=>fields(x,['code','versionId'],256)),...candidateWarnings(result)}
    },
    async approveDocumentAction(peer,input,signal){
      needP1('documentLifecycle');const t=await begin(peer,'ui',signal);checkExpected(t,input);fullLibrary(t);await actionAllowed(t,'canManageDocuments')
      const v=await vaultOf(t),draftId=draftOf(t,input.draftId),d=t.e.drafts.get(draftId)
      if(d.kind!=='document-action')reject('DRAFT_MODE_MISMATCH')
      await draftGrant(t,d,'document-management');await confirmDigest(t,peer,draftId,input.reviewDigest)
      const result=await v.approveDocumentAction({draftId,reviewDigest:input.reviewDigest,reviewer:t.scope.principal,...options(t,async()=>{await actionAllowed(t,'canManageDocuments');await draftGrant(t,d,'document-management')})})
      try{await validate(t);t.e.drafts.delete(draftId);t.e.revision++
        return {...fields(result,['docId','action','archived','archivedAt','retainsOriginals','committed','generation','commitId','commitSha256'],256),warnings:result.warnings??[]}
      }catch(e){if(result.committed===true)return {committed:true,scopeCurrent:false};throw e}
    },
    async distillHistoryOpen(peer,input,signal){
      const t=await begin(peer,'ui',signal);checkExpected(t,input);await nativeDistillAllowed(t)
      if(input.confirmed!==true||typeof nativeMessageSelection.openHistory!=='function')reject('DISTILL_SELECTION_REQUIRED')
      const stamp=await selectionStamp(t);checkedSnapshot(input.expectedSnapshotId,stamp.snapshotId)
      const result=await nativeMessageSelection.openHistory({...stamp,confirmed:true});await checkSelectionStamp(t,stamp);return result
    },
    async distillHistoryPage(peer,input,signal){
      const t=await begin(peer,'ui',signal);checkExpected(t,input);await nativeDistillAllowed(t)
      if(typeof nativeMessageSelection.pageHistory!=='function')reject('FEATURE_NOT_QUALIFIED')
      const stamp=await selectionStamp(t);checkedSnapshot(input.expectedSnapshotId,stamp.snapshotId)
      const result=await nativeMessageSelection.pageHistory({...stamp,offerId:input.offerId,cursor:input.cursor});await checkSelectionStamp(t,stamp);return result
    },
    async distillHistorySelect(peer,input,signal){
      const t=await begin(peer,'ui',signal);checkExpected(t,input);await nativeDistillAllowed(t)
      if(typeof nativeMessageSelection.selectHistory!=='function')reject('FEATURE_NOT_QUALIFIED')
      const stamp=await selectionStamp(t),v=await vaultOf(t);checkedSnapshot(input.expectedSnapshotId,stamp.snapshotId)
      const x=await nativeMessageSelection.selectHistory({...stamp,offerId:input.offerId,selections:input.selections})
      const state=await v.getState(options(t));await checkSelectionStamp(t,stamp)
      return {available:true,selectionReceiptId:x.selectionReceiptId,excerptSha256:x.provenance.excerptSha256,selectedText:x.selectedText,vaultLabel:plain(state.label,160),vaultId:t.e.vaultId,sessionId:t.scope.session,selectedAt:plain(x.provenance.selectedAt,100)}
    },
    async distillMessageOpen(peer,input,signal){const t=await begin(peer,'ui',signal);checkExpected(t,input);await nativeDistillAllowed(t);const stamp=await selectionStamp(t);const result=await nativeMessageSelection.open({...stamp,messageId:input.messageId,seq:input.seq});await checkSelectionStamp(t,stamp);return result},
    async distillMessageCancel(peer,input,signal){const t=await begin(peer,'ui',signal);checkExpected(t,input);needP1('distill');if(!nativeMessageSelection)reject('DISTILL_SELECTION_REQUIRED');fullLibrary(t);const stamp=await selectionStamp(t);const result=nativeMessageSelection.cancel({...stamp,offerId:input.offerId,selectionReceiptId:input.selectionReceiptId});await checkSelectionStamp(t,stamp);return result},
    async distillMessageSelect(peer,input,signal){const t=await begin(peer,'ui',signal);checkExpected(t,input);await nativeDistillAllowed(t);const stamp=await selectionStamp(t),v=await vaultOf(t);const x=await nativeMessageSelection.select({...stamp,offerId:input.offerId,blockIndex:input.blockIndex,start:input.start,end:input.end});const state=await v.getState(options(t));await checkSelectionStamp(t,stamp);return {available:true,selectionReceiptId:x.selectionReceiptId,excerptSha256:x.provenance.excerptSha256,selectedText:x.selectedText,vaultLabel:plain(state.label,160),vaultId:t.e.vaultId,sessionId:t.scope.session,selectedAt:plain(x.provenance.selectedAt,100)}},
    async distillSelection(peer,input,signal){
      const t=await begin(peer,'ui',signal);checkExpected(t,input);const v=await vaultOf(t)
      const x=await sessionSelection(t,input,'preview');if(!x)return {available:false}
      const state=await v.getState(options(t));await validate(t)
      return {available:true,selectionReceiptId:x.selectionReceiptId,excerptSha256:x.provenance.excerptSha256,selectedText:x.selectedText,vaultLabel:plain(state.label,160),vaultId:t.e.vaultId,sessionId:t.scope.session,selectedAt:plain(x.provenance.selectedAt,100)}
    },
    async distillPrepare(peer,input,signal){
      const t=await begin(peer,'ui',signal);checkExpected(t,input);if(nativeMessageSelection)await nativeDistillAllowed(t);const v=await vaultOf(t),x=await sessionSelection(t,input,'prepare')
      const d={kind:'distill',docVersions:[],selectionReceiptId:x.selectionReceiptId,excerptSha256:x.provenance.excerptSha256,consentId:x.consentId,agent:null,handoff:'waiting-agent'}
      let result
      // VAULT_BUSY is emitted before Core enters the mutation; do not retry
      // any unknown candidate outcome or resurrect a spent confirmation.
      try{result=await v.prepareDistillation({selectedText:x.selectedText,provenance:x.provenance,consentId:x.consentId,ownerTask:ownerTask(t),requestedBy:t.scope.principal,...options(t,()=>distillGrant(t,d))})}
      catch(err){if(err?.code==='VAULT_BUSY')nativeMessageSelection?.release(x.selectionReceiptId);throw err}
      if(!await afterCandidate(t,result))return {draftCommitted:true,scopeCurrent:false}
      const draftId=needId(result.draftId);d.docVersions=result.selectedEvidence.map(x=>({docId:needId(x.docId),versionId:needId(x.versionId)}));t.e.drafts.set(draftId,d);t.e.revision++;void handoff(t,draftId,d,result.agentInstruction)
      return {draftId,mode:'distill',status:'waiting-agent',agentHandoff:{available:true,status:'pending'},...candidateWarnings(result)}
    },
    async versionImpact(peer,input,signal){needP1('impact');const t=await begin(peer,'ui',signal);checkExpected(t,input);const v=await vaultOf(t);await rawGrant(t,input,'human-evidence');const impact=await v.listVersionImpact({docId:needId(input.docId),versionId:needId(input.versionId),...options(t)});await rawGrant(t,input,'human-evidence');if(t.e.docSelection!==null){const view=await v.publishedView(options(t)),allowed=new Set((await noteRefs(t,v,view)).map(x=>x.path));impact.notes=impact.notes.filter(x=>allowed.has(x.path));if(!t.e.docSelection.some(x=>x.docId===input.docId&&x.versionId===impact.activeVersionId))impact.activeVersionId=null};await validate(t);return {...fields(impact,['docId','versionId','activeVersionId','sourceSha256','sourceIntegrity','needsReview','archived']),notes:list(impact.notes??[],384).map(n=>({...fields(n,['path','title','snapshotId'],256),refs:list(n.refs??[],128).map(ref)}))}},
    async manualPrepare(peer,input,signal){needP1('manualEdit');const t=await begin(peer,'ui',signal);checkExpected(t,input);const v=await vaultOf(t),docVersions=setOfDocs(input.docVersions);for(const x of docVersions)await rawGrant(t,x,'compile');const d=await v.prepareDraft({mode:'manual',notePath:input.notePath,baseSnapshotId:needId(input.baseSnapshotId),docVersions,ownerTask:ownerTask(t),requestedBy:t.scope.principal,...options(t,async()=>{for(const x of docVersions)await rawGrant(t,x,'compile')})});if(!await afterCandidate(t,d))return {draftCommitted:true,scopeCurrent:false};const draftId=needId(d.draftId);t.e.drafts.set(draftId,{kind:'manual',docVersions});t.e.revision++;return {...shapeDraft(d),...candidateWarnings(d)}},
    async manualSubmit(peer,input,signal){needP1('manualEdit');const t=await begin(peer,'ui',signal);checkExpected(t,input);const v=await vaultOf(t),draftId=draftOf(t,input.draftId),d=t.e.drafts.get(draftId);if(d.kind!=='manual')reject('DRAFT_MODE_MISMATCH');for(const x of d.docVersions)await rawGrant(t,x,'compile');const receipt=await v.submitManualDraft({draftId,notePath:input.notePath,baseSnapshotId:needId(input.baseSnapshotId),body:input.body,...options(t,()=>draftGrant(t,d,'compile'))});if(!await afterCandidate(t,receipt))return {draftCommitted:true,scopeCurrent:false};t.e.revision++;return {...shapeDraft(receipt),...candidateWarnings(receipt)}},
    async selectLibrary(peer,input,signal){
      if(input.for==='project')needP1('projectBinding');else if(input.for==='task')needP1('taskBinding');else reject('INVALID_SELECTION')
      const t=await begin(peer,'ui',signal);checkExpected(t,input);const newId=input.vaultId===null?null:needId(input.vaultId)
      if(newId!==null)await registry.getVault({vaultId:newId,...libraryScope(t.scope),...options(t)})
      await validate(t)
      if(input.for==='project'){
        if(!await authorizeProjectBinding({authority:t.scope,actor:t.ref,vaultId:newId,signal:options(t).signal}))reject('NOT_AUTHORIZED')
        await validate(t);await projectBindings.set({...libraryScope(t.scope),vaultId:newId,...options(t)});await validate(t)
      }
      if(newId===null){++t.e.intent;const done=retire(t.e);t.epoch=t.e.epoch;await done;await validate(t);return stateFor(t)}
      return makeSelection(t,async()=>newId)
    },
    async listAvailableDocuments(peer,input,signal){
      needP1('listAvailableDocuments');const t=await begin(peer,'ui',signal);checkExpected(t,input);const v=await vaultOf(t),current=await v.getState(options(t));await validate(t)
      let remaining=256;const documents=[];let truncated=false
      for(const d of current.documents.filter(d=>!d.archived)){const versions=[];for(const vr of d.versions){if(remaining--<=0){truncated=true;break}const allowed=await authorizeSourceRead?.({authority:t.scope,actor:t.ref,kind:'ui',vaultId:t.e.vaultId,selectionEpoch:t.e.epoch,selectedDocVersions:t.e.docSelection,docId:d.docId,versionId:vr.versionId,purpose:'list-document-candidate',signal:options(t).signal});await validate(t);if(allowed===true)versions.push({versionId:vr.versionId,label:plain(vr.displayName,180)})}if(versions.length)documents.push({docId:d.docId,title:plain(d.title,180),activeVersionId:versions.some(vr=>vr.versionId===d.activeVersionId)?d.activeVersionId:null,versions});if(truncated)break}
      return {documents,truncated}
    },
    async selectDocuments(peer,input,signal){
      needP1('documentBinding');const t=await begin(peer,'ui',signal);checkExpected(t,input);const v=await vaultOf(t)
      if(!['library','documents'].includes(input.mode)||!Array.isArray(input.docVersions)||input.docVersions.length>64)reject('INVALID_SELECTION')
      if(input.mode==='library'&&input.docVersions.length)reject('INVALID_SELECTION')
      const docs=input.mode==='library'?null:input.docVersions.map(x=>({docId:needId(x.docId),versionId:needId(x.versionId)}))
      const current=await v.getState(options(t));await validate(t)
      const labels=new Map()
      for(const x of docs??[]){
        const d=current.documents.find(d=>!d.archived&&d.docId===x.docId),vr=d?.versions.find(y=>y.versionId===x.versionId)
        if(!vr)reject('DOCUMENT_NOT_FOUND')
        await rawGrant(t,x,'select-document');labels.set(versionKey(x),versionLabels(d,vr))
      }
      resetKcResultScope(t.e);t.e.docSelection=docs;t.e.selectedLabels=labels;t.e.acceptedPipe=null;t.e.epoch++;t.epoch=t.e.epoch;nativeMessageSelection?.retireLease(t.e.signal);t.e.citationAttachment=null;t.e.focus.clear();t.e.hint?.close();t.e.hint=null;t.e.drafts.clear();t.e.revision++
      await closeReader(t.e);await validate(t);return stateFor(t)
    },
    async selectContext(peer,input,signal){
      needP1('context');needP1('documentBinding');const t=await begin(peer,'ui',signal);checkExpected(t,{...input,expectedVaultId:input.vaultId});const v=await vaultOf(t)
      const docId=needId(input.docId),versionId=needId(input.versionId),current=await v.getState(options(t));await validate(t)
      const doc=current.documents.find(d=>!d.archived&&d.docId===docId&&d.versions.some(y=>y.versionId===versionId));if(!doc)reject('DOCUMENT_NOT_FOUND')
      await rawGrant(t,{docId,versionId},'mention-document')
      const view=await v.publishedView(options(t));await validate(t,true);focusView(t,view.snapshotId)
      // Explicit @mention is turn/publication scoped, unlike the durable task document grant.
      focusRecord(t,{mark:'selected',...versionLabels(doc,doc.versions.find(x=>x.versionId===versionId)),ref:{docId,versionId,anchorId:'file'}})
      return {selected:true,vaultId:t.e.vaultId,docId,versionId,scope:{...publicScope(t.scope),selectionEpoch:t.e.epoch},sequence:t.e.focus.sequence}
    },
    async context(peer,input,signal){
      needP1('context');const t=await begin(peer,'ui',signal);if(!taskContext(t))reject('SCOPE_REQUIRED');checkExpected(t,input);const v=await vaultOf(t)
      const hops=input.hops??1;if(![1,2].includes(hops))reject('INVALID_FOCUS')
      // Empty turns do not require expensive content-tree hashes, note references or
      // the KC graph reader: no contents are being returned. The manifest stamp
      // and selection/authority were verified by vaultOf; real reads are unchanged.
      if(id(v.openedSnapshotId)){
        await validate(t,true);focusView(t,v.openedSnapshotId)
        if(!t.e.focus.size&&!t.e.docSelection?.length){
          const snapshotId=v.openedSnapshotId
          return {...composeMiniGraph({records:[],replay:t.e.focus.history(),scope:t.scope,vaultId:t.e.vaultId,snapshotId,
            selectionEpoch:t.e.epoch,sequence:t.e.focus.sequence}),vaultLabel:plain(v.openedLabel,160)??null,
            selectedDocumentCount:t.e.docSelection===null?null:0}
        }
      }
      const view=await v.publishedView(options(t));await validate(t,true);focusView(t,view.snapshotId)
      const refs=await noteRefs(t,v,view)
      for(const d of t.e.docSelection??[]){
        await rawGrant(t,d,'context-selection');await validate(t,true)
        focusRecord(t,{mark:'selected',...t.e.selectedLabels.get(versionKey(d)),ref:{...d,anchorId:'file'}})
      }
      // Capture all four together before async grant checks/projection. A concurrent tool
      // result gets a new sequence and will arrive on the next hint, never a torn response.
      const records=t.e.focus.entries(),sequence=t.e.focus.sequence,replay=t.e.focus.history()
      let attachment=t.e.citationAttachment
      const permittedPaths=new Set(refs.map(x=>x.path)),allowed=[]
      for(const e of records){if(e.ref){await rawGrant(t,e.ref,'context-selection');allowed.push(e)}else if(permittedPaths.has(e.path))allowed.push(e)}
      const sourceVersions=new Set(allowed.filter(x=>x.ref).map(x=>versionKey(x.ref)))
      const seeds=[...new Set([...allowed.filter(x=>x.path).map(x=>x.path),...refs.filter(n=>n.refs.some(ref=>sourceVersions.has(versionKey(ref)))).map(x=>x.path)])].slice(0,40)
      const graph=seeds.length?await read(t,'mini',{seeds,hops},view.snapshotId):{nodes:[],edges:[]}
      await validate(t,true)
      const response=composeMiniGraph({records:allowed,replay,graph,scope:t.scope,vaultId:t.e.vaultId,snapshotId:view.snapshotId,selectionEpoch:t.e.epoch,noteRefs:refs,sequence})
      response.vaultLabel=plain(v.openedLabel,160)??null
      response.selectedDocumentCount=t.e.docSelection===null?null:new Set(t.e.docSelection.map(versionKey)).size
      if(attachment&&(attachment.turnId!==t.scope.turnId||attachment.snapshotId!==view.snapshotId||attachment.selectionEpoch!==t.e.epoch||attachment.vaultId!==t.e.vaultId))attachment=null
      if(attachment&&attachment.turnId===t.scope.turnId&&attachment.snapshotId===view.snapshotId&&attachment.selectionEpoch===t.e.epoch&&attachment.vaultId===t.e.vaultId){
        for(const source of attachment.refs)await rawGrant(t,source,'human-evidence')
        await validate(t,true)
        response.citationAttachment={turnId:attachment.turnId,answerMessageId:attachment.answerMessageId,answerSeq:attachment.answerSeq,refs:attachment.refs}
      }
      // A full tree already passed publishedView at admission, and also on reader
      // exit for a nonempty graph. Reopen only the current manifest for delivery.
      if(v.openedSnapshotId!==undefined)checkedSnapshot(view.snapshotId,(await vaultOf(t)).openedSnapshotId)
      else if(attachment&&(await v.publishedView(options(t))).snapshotId!==view.snapshotId)reject('PUBLISHED_VIEW_CHANGED')
      await validate(t,true);return response
    },
    async *contextHints(peer,input,signal){
      needP1('context');const t=await begin(peer,'ui',signal);if(!taskContext(t))reject('SCOPE_REQUIRED');checkExpected(t,input);if(!t.e.vaultId)reject('VAULT_NOT_SELECTED')
      t.e.hint?.close();let ended=false,wake=null
      const local={notify(){wake?.();wake=null},close(){ended=true;this.notify()}}
      t.e.hint=local;const deadline=Date.now()+60000,combined=options(t).signal
      const abort=()=>local.close();combined.addEventListener('abort',abort,{once:true})
      let seqSent=false
      try{let seq=-1;while(!ended&&!combined.aborted&&Date.now()<deadline){await validate(t,true);if(t.e.hint!==local)break;const n=t.e.focus.sequence;if(n!==seq){seq=n;seqSent=true;yield {sequence:n}}
        await new Promise(resolve=>{const timer=setTimeout(()=>{wake=null;resolve()},1200);wake=()=>{clearTimeout(timer);resolve()}})
      }}catch(e){
        // An established content-free hint stream belongs to one turn/grant.
        // Ordinary task/turn transitions terminate it cleanly; the browser must
        // re-read the authorized stamp before subscribing to another stream.
        if(seqSent&&['SCOPE_REQUIRED','SCOPE_REVOKED','STALE_TURN','VAULT_CHANGED','AUTHORITY_LOST'].includes(e?.code))return
        if(combined.aborted&&seqSent)return
        throw e
      }finally{local.close();combined.removeEventListener('abort',abort);if(t.e.hint===local)t.e.hint=null}
    },
    async create(peer,input,signal){
      requireCap('review');const t=await begin(peer,'ui',signal);checkExpected(t,input)
      let created=false,warnings=[]
      const vaultId=randomUUID()
      try{const state=await makeSelection(t,async()=>{
        const vault=await registry.createVault({...(kcEnabled?{kcCanonical:true}:{}),vaultId,label:label(input.label),...libraryScope(t.scope),...(input.templateId===undefined?{}:{template:templateOf(input.templateId)}),...options(t)})
        created=true
        // Only the committed publication receipt's public codes cross the UI boundary.
        const codes=Array.isArray(vault?.creationWarnings)?vault.creationWarnings:[]
        warnings=['COMMIT_DURABILITY_UNCONFIRMED','COMMIT_BOUNDARY_RECEIPT_WARNING','COMMIT_TEMP_CLEANUP_FAILED'].filter(code=>codes.includes(code))
        return vaultId
      });return {...state,committed:true,...(warnings.length?{warnings}:{})}}catch(e){if(created)return {committed:true,scopeCurrent:false,...(warnings.length?{warnings}:{})};throw e}
    },
    async select(peer,input,signal){
      const t=await begin(peer,'ui',signal),vaultId=needId(input.vaultId);checkExpected(t,input)
      return makeSelection(t,async()=>{await registry.getVault({vaultId,...libraryScope(t.scope),...options(t)});await validate(t);return vaultId})
    },
    async revoke(peer,input={},signal){
      const t=await begin(peer,'ui',signal);checkExpected(t,input);++t.e.intent
      const closing=retire(t.e);t.epoch=t.e.epoch;await closing;await validate(t)
      return stateFor(t)
    },
    // Normal PAIR-owned, unbound canonical manager only. Existing externally
    // bound KC vaults still use the reviewed one-file writeback transaction.
    async importBatchStatus(peer,input,signal){
      const t=await begin(peer,'ui',signal);checkExpected(t,input)
      if(!unifiedProfileLibraries||!isProfileManager(t.scope)||!input.ifScope||!input.expectedVaultId)reject('SCOPE_REQUIRED')
      fullLibrary(t);requireCap('ingest');await actionAllowed(t,'canManageDocuments')
      const v=await vaultOf(t),r=await v.importBatchStatus({batchId:input.batchId,...options(t)})
      await validate(t);return r
    },
    async importDocuments(peer,{batchId,files,expectedVaultId,expectedScope,expectedSnapshotId},signal){
      requireCap('ingest');const t=await begin(peer,'ui',signal)
      if(!unifiedProfileLibraries||!isProfileManager(t.scope)||!expectedVaultId||!expectedScope||!id(expectedSnapshotId))reject('SCOPE_REQUIRED')
      checkExpected(t,{expectedVaultId,ifScope:expectedScope});fullLibrary(t);await actionAllowed(t,'canManageDocuments')
      const v=await vaultOf(t),opts=options(t,()=>actionAllowed(t,'canManageDocuments'))
      if(!Array.isArray(files)||!files.length||files.length>16||!files.every(f=>Buffer.isBuffer(f?.bytes)&&typeof f.fileName==='string'&&f.fileName.length<=240)||
        files.reduce((n,f)=>n+f.bytes.length,0)>Math.min(maxFileBytes,32*1024*1024))reject('REQUEST_TOO_LARGE')
      const job=await mkdtemp(join(tempRoot,'pair-kb-lite-batch-')),staged=[]
      let response
      try{
        for(const [index,f] of files.entries()){
          await validate(t)
          const size=f.bytes.length,sha256=createHash('sha256').update(f.bytes).digest('hex')
          const row={fileName:f.fileName,size,sha256}
          try{inputName(f.fileName,nativeSupported);if(!formatsFor(true).includes(f.fileName.slice(f.fileName.lastIndexOf('.')+1).toLowerCase()))reject('FILE_NOT_SUPPORTED')}
          catch(e){if(e?.code!=='FILE_NOT_SUPPORTED')throw e;row.rejectedCode='FILE_NOT_SUPPORTED'}
          if(size<1)row.rejectedCode='INVALID_UPLOAD_SIZE'
          if(!row.rejectedCode){row.authorizedPath=join(job,'original-'+index);await writeFile(row.authorizedPath,f.bytes,{flag:'wx',mode:0o600})}
          staged.push(row)
        }
        const r=await v.importFiles({batchId,expectedSnapshotId,files:staged,...opts})
        try{await validate(t);if(r.committed&&!r.replayed)t.e.revision++;response=r}
        catch(e){if(!r.committed)throw e;response={batchId,committed:true,scopeCurrent:false}}
      }finally{
        try{await rm(job,{recursive:true,force:true,maxRetries:4,retryDelay:50})}
        catch{if(response)response={...response,warnings:[...(response.warnings??[]),'PRIVATE_SCRATCH_CLEANUP_FAILED']}}
      }
      return response
    },
    async importDocument(peer,{fileName,bytes,docId,expectedVaultId,expectedScope,expectedSnapshotId},signal){
      requireCap('ingest');const t=await begin(peer,'ui',signal)
      if(expectedVaultId!==undefined&&t.e.vaultId!==expectedVaultId)reject('SCOPE_REVOKED')
      if(expectedScope&&(expectedScope.projectId!==t.scope.project||expectedScope.sessionId!==t.scope.session||expectedScope.taskId!==t.scope.task||expectedScope.grantGeneration!==t.scope.grantGeneration||expectedScope.selectionEpoch!==t.e.epoch||(t.scope.surface==='library-manager'&&(expectedScope.surface!=='library-manager'||expectedScope.managerLeaseId!==t.scope.managerLeaseId))||(t.scope.surface!=='library-manager'&&expectedScope.surface==='library-manager')))reject('SCOPE_REVOKED')
      const v=await vaultOf(t),state=kcEnabled?await v.getState({...options(t),versionRefs:[],includeDrafts:false}):null
      const name=inputName(fileName,state?.kcCanonical===true?nativeSupported:supported)
      if(!formatsFor(state?.kcCanonical===true).includes(name.slice(name.lastIndexOf('.')+1).toLowerCase()))reject('FILE_NOT_SUPPORTED')
      if(!Buffer.isBuffer(bytes)||bytes.length<1||bytes.length>maxFileBytes)reject('INVALID_UPLOAD_SIZE')
      const job=await mkdtemp(join(tempRoot,'pair-kb-lite-import-'))
      let response,operationError
      try{
        await validate(t)
        const path=join(job,'source'+name.slice(name.lastIndexOf('.')).toLowerCase())
        await writeFile(path,bytes,{flag:'wx',mode:0o600});await validate(t)
        const common={authorizedPath:path,fileName:name,...(docId===undefined?{}:{docId:needId(docId)}),...options(t)}
        let result
        if(state?.kcBound===true){
          nativeSelected(t);fullLibrary(t);requireCap('review');await actionAllowed(t,'canManageDocuments')
          if(typeof v.prepareKcFileImport!=='function')reject('FEATURE_NOT_QUALIFIED')
          if(typeof expectedSnapshotId!=='string'||expectedSnapshotId!==v.openedSnapshotId)reject('PUBLISHED_VIEW_CHANGED')
          result=await v.prepareKcFileImport({...common,expectedSnapshotId,ownerTask:ownerTask(t),requestedBy:t.scope.principal})
          if(result.draftCommitted===true){
            if(!await afterCandidate(t,result))response={draftCommitted:true,scopeCurrent:false}
            else {const draftId=needId(result.draftId);t.e.drafts.set(draftId,{kind:'kc-native',docVersions:[],agent:null,handoff:'review'});t.e.revision++;response={...shapeDraft(result),draftCommitted:true,published:false,committed:false,fileImport:{docId:result.fileImport.docId,...shapeVersion(result.fileImport)},...candidateWarnings(result)}}
          }
        }else result=await v.importFile(common)
        if(!response)try{await validate(t);t.e.revision++;response={docId:result.docId,...shapeVersion(result),...fields(result,['committed','generation','commitId','commitSha256']),warnings:Array.isArray(result.warnings)?list(result.warnings,32).map(w=>plain(w,100)).filter(Boolean):[]}
          if(result?.duplicate===true){const current=await v.getState(options(t));await validate(t);response.activeVersionId=current.documents.find(d=>d.docId===result.docId)?.activeVersionId??null}
        }catch(e){if(result?.committed===true)response={committed:true,scopeCurrent:false};else throw e}
      }catch(e){operationError=e}
      try{await rm(job,{recursive:true,force:true,maxRetries:5,retryDelay:100})}catch{if(response)response.warnings=[...(response.warnings??[]),'PRIVATE_SCRATCH_CLEANUP_FAILED'];else operationError=operationError??new Fault('PRIVATE_SCRATCH_CLEANUP_FAILED')}
      if(operationError)throw operationError
      return response
    },
    async prepare(peer,input,signal){
      const feedback=input.revisionFeedback
      if(feedback!==undefined&&(typeof feedback!=='string'||!feedback.trim()||feedback.length>2000))reject('INVALID_REQUEST')
      requireCap('review');requireCap('rawRead');const t=await begin(peer,'ui',signal);checkExpected(t,input);if(typeof canUseNativeAgent==='function'&&!await canUseNativeAgent(t.scope))reject('NATIVE_AGENT_REQUIRED');await validate(t);const v=await vaultOf(t),pinnedVaultId=t.e.vaultId,docVersions=setOfDocs(input.docVersions)
      for(const ref of docVersions)await rawGrant(t,ref,'compile')
      const current=await v.getState(options(t));await validate(t)
      let templateChoice={}
      if(input.templateId!==undefined){const target=p1.templateEdit?needId(input.templateId):templateOf(input.templateId);const same=current.template?.templateId===target
        if(input.templateVersion===undefined){if(!same)reject('TEMPLATE_VERSION_REQUIRED')}
        else{if(!Number.isSafeInteger(input.templateVersion)||input.templateVersion<1)reject('TEMPLATE_VERSION_REQUIRED');templateChoice={templateId:target,templateVersion:input.templateVersion}}}
      const selectedMeta=docVersions.map(ref=>{const d=current.documents?.find(doc=>doc.docId===ref.docId),v=d?.versions?.find(x=>x.versionId===ref.versionId);return {...ref,...fields(v,['format','parseState'],64),...(v?.visualCoverage?{visualCoverage:visualCoverage(v.visualCoverage)}:{})}})
      const rawCandidates=selectedMeta.filter(x=>['failed','unparsed'].includes(x.parseState))
      const sourceEligibility=rawCandidates.length?await nativeSourceCapabilities(t,rawCandidates):{original:false,images:false,documentPages:false}
      const nativeRawDocVersions=rawCandidates.filter(x=>sourceEligibility.original||(sourceEligibility.images&&x.visualCoverage?.kind==='embedded-images'&&x.visualCoverage.availableAnchorCount>0)||(sourceEligibility.documentPages&&x.visualCoverage?.kind==='document-pages'&&x.visualCoverage.availableAnchorCount>0)).map(ref=>({docId:ref.docId,versionId:ref.versionId}))
      const beforeDraftCommit=t.scope.managedTask===true?async summary=>{
        if(!managedWorkspace||!sameDocs(summary.selectedEvidence.map(x=>({docId:x.docId,versionId:x.versionId})),docVersions))reject('MANAGED_DRAFT_RECEIPT_UNAVAILABLE')
        await managedWorkspace.recordReview({principal:t.scope.principal,vaultId:pinnedVaultId,workspaceId:t.scope.project,sourceSessionId:t.scope.session,draftId:needId(summary.draftId),baseSnapshotId:needId(summary.baseSnapshotId),docVersions,...options(t)})
        await validate(t)
      }:undefined
      const p=await v.prepareDraft({docVersions,...(beforeDraftCommit?{beforeDraftCommit}:{}),...(input.expectedSnapshotId!==undefined?{baseSnapshotId:needId(input.expectedSnapshotId)}:{}),...(nativeRawDocVersions.length?{nativeRawDocVersions}:{}),...templateChoice,ownerTask:ownerTask(t),requestedBy:t.scope.principal,...options(t,async()=>{
        for(const ref of docVersions)await rawGrant(t,ref,'compile')
        if(nativeRawDocVersions.length){
          const caps=await nativeSourceCapabilities(t,rawCandidates)
          for(const ref of nativeRawDocVersions){const x=rawCandidates.find(y=>y.docId===ref.docId&&y.versionId===ref.versionId)
            if(!(caps.original||(caps.images&&x.visualCoverage?.kind==='embedded-images'&&x.visualCoverage.availableAnchorCount>0)||(caps.documentPages&&x.visualCoverage?.kind==='document-pages'&&x.visualCoverage.availableAnchorCount>0)))reject('NATIVE_SOURCE_REQUIRED')}
        }})})
      if(p.draftCommitted===true)markShared(t,pinnedVaultId)
      if(!await afterCandidate(t,p))return {draftCommitted:true,scopeCurrent:false,...(beforeDraftCommit?{reviewProvenance:'recorded'}:{})}
      const did=needId(p.draftId)
      const draft={docVersions,kind:'compile',handoff:'waiting-agent',agent:null};t.e.drafts.set(did,draft)
      const hint={draftId:did,status:'waiting-agent',agentHandoff:{available:!!requestAgentBuild,status:requestAgentBuild?'pending':'unavailable'}}
      t.e.revision++;void handoff(t,did,draft,p.agentInstruction+(feedback?'\n\nReviewer feedback for this new PRIVATE draft (does not grant new sources, actions or publication): '+JSON.stringify(feedback.trim()):''))
      return {...hint,...candidateWarnings(p)}
    },
    async prepareExternalDraft(peer,input,agent,signal){
      requireCap('review');requireCap('rawRead')
      if(typeof authorizeExternalAgent!=='function')reject('EXTERNAL_GRANT_REQUIRED')
      const t=await begin(peer,'ui',signal);checkExpected(t,input);const v=await vaultOf(t),docVersions=setOfDocs(input.docVersions),grantId=needId(input.externalGrantId),pinnedVaultId=t.e.vaultId
      if(t.e.docSelection===null)reject('EXTERNAL_GRANT_REQUIRED')
      const match=new Set(t.e.docSelection.map(x=>x.docId+'/'+x.versionId))
      if(docVersions.some(x=>!match.has(x.docId+'/'+x.versionId)))reject('SOURCE_SCOPE_REQUIRED')
      const a=await authority(agent,'agent',signal);await validate(t)
      if(!sameScope(a,t.scope))reject('EXTERNAL_GRANT_REQUIRED')
      const allowed=async()=>{
        if(await authorizeExternalAgent({authority:t.scope,peer,agent,grantId,vaultId:pinnedVaultId,selectionEpoch:t.e.epoch,docVersions,signal:options(t).signal})!==true)reject('EXTERNAL_GRANT_REQUIRED')
        await validate(t);for(const x of docVersions)await rawGrant(t,x,'compile')
      }
      // External one-use build admission is not ownership. Preserve the exact
      // managed candidate's review provenance before its private commit, while
      // the actual task, granted actor, selected versions and owner are live.
      // This receipt carries no external credential or permission to publish.
      const beforeDraftCommit=t.scope.managedTask===true?async summary=>{
        if(!managedWorkspace||summary.mode!=='compile'||summary.requestedBy!==t.scope.principal||summary.ownerTask!==t.scope.task||summary.baseSnapshotId!==v.openedSnapshotId||
           !sameDocs(summary.selectedEvidence.map(x=>({docId:x.docId,versionId:x.versionId})),docVersions))reject('MANAGED_DRAFT_RECEIPT_UNAVAILABLE')
        await allowed()
        await managedWorkspace.recordReview({principal:t.scope.principal,vaultId:pinnedVaultId,workspaceId:t.scope.project,sourceSessionId:t.scope.session,draftId:needId(summary.draftId),baseSnapshotId:needId(summary.baseSnapshotId),docVersions,externalGrantId:grantId,...options(t)})
        await allowed()
      }:undefined
      await allowed()
      const result=await v.prepareDraft({docVersions,ownerTask:ownerTask(t),requestedBy:t.scope.principal,...(beforeDraftCommit?{beforeDraftCommit}:{}),...options(t,allowed)})
      if(result.draftCommitted===true)markShared(t,pinnedVaultId)
      if(!await afterCandidate(t,result))return {draftCommitted:true,scopeCurrent:false,...(beforeDraftCommit?{reviewProvenance:'recorded'}:{})}
      try{await allowed()}catch(e){if(result?.draftCommitted===true)return {draftCommitted:true,scopeCurrent:false,...(beforeDraftCommit?{reviewProvenance:'recorded'}:{})};throw e}
      const draftId=needId(result.draftId);t.e.drafts.set(draftId,{docVersions,kind:'compile',agent,handoff:'external-agent-bound',externalGrantId:grantId,externalPeer:peer});t.e.revision++
      // Trusted in-process dispatcher only; browser has no route to this method.
      return {draftId,mode:'compile',status:'waiting-agent',agentInstruction:plain(result.agentInstruction,64000),...candidateWarnings(result),agentHandoff:{available:true,status:'external-agent-bound'}}
    },
    async resume(peer,input,signal){
      requireCap('review');const t=await begin(peer,'ui',signal);checkExpected(t,input);const v=await vaultOf(t),draftId=needId(input.draftId)
      const pending=(await v.getState(options(t))).pendingDrafts??[];await validate(t)
      const former=pending.find(d=>d.draftId===draftId&&d.ownerTask===ownerTask(t)&&d.requestedBy===t.scope.principal&&d.status!=='stale')
      if(!former)reject('DRAFT_NOT_IN_SCOPE')
      const draft=await preflightDraft(t,v,former,input)
      const p=await v.resumeDraft({draftId,ownerTask:ownerTask(t),requestedBy:t.scope.principal,...(draft.kind==='distill'?{distillConsentId:draft.consentId}:{}),...options(t,()=>draftGrant(t,draft,'compile'))})
      if(!await afterCandidate(t,p))return {draftCommitted:true,scopeCurrent:false}
      if(p.mode!==draft.kind)reject('DRAFT_MODE_MISMATCH')
      t.e.drafts.set(draftId,draft);t.e.revision++
      if(['compile','distill'].includes(p.mode)&&input.restartAgent===true)void handoff(t,draftId,draft,p.agentInstruction)
      return {draftId,mode:p.mode,status:p.status??'waiting-agent',agentHandoff:{available:!!requestAgentBuild},...candidateWarnings(p)}
    },
    async preview(peer,input,signal){const t=await begin(peer,'ui',signal);checkExpected(t,input);const v=await vaultOf(t),draftId=draftOf(t,input.draftId),d=t.e.drafts.get(draftId)
      if(['template-definition','document-action'].includes(d.kind))reject('DRAFT_MODE_MISMATCH')
      await draftGrant(t,d,'human-review')
      const r=await withVaultPrewriteRetry(t,()=>v.previewDraft({draftId,...options(t,()=>draftGrant(t,d,'human-review'))}))
      if(!await afterCandidate(t,r))return {draftCommitted:true,scopeCurrent:false}
      await draftGrant(t,d,'human-review');return {...reviewView(r),...(d.documentArtifact?{baseSnapshotId:v.openedSnapshotId}:{}),...candidateWarnings(r)}
    },
    async approve(peer,input,signal){
      requireCap('review');const t=await begin(peer,'ui',signal);checkExpected(t,input);const v=await vaultOf(t),draftId=draftOf(t,input.draftId)
      if(typeof input.reviewDigest!=='string'||!/^[a-f0-9]{64}$/i.test(input.reviewDigest))reject('INVALID_REVIEW_DIGEST')
      await actionAllowed(t,'canApprove')
      const approved=await humanApproval({peer,authority:t.scope,draftId,reviewDigest:input.reviewDigest,signal:options(t).signal})
      await validate(t)
      if(!approved)reject('HUMAN_APPROVAL_REQUIRED')
      const d=t.e.drafts.get(draftId);if(!d)reject('DRAFT_NOT_IN_SCOPE')
      if(['document-action','template-definition'].includes(d.kind))reject('DRAFT_MODE_MISMATCH')
      await draftGrant(t,d,'human-review')
      const receipt=await v.approveDraft({draftId,reviewDigest:input.reviewDigest,reviewer:t.scope.principal,...options(t,()=>draftGrant(t,d,'human-review'))})
      // The atomic publication may have completed just before the scope was retired.
      // Acknowledge the known completion only; never return newly revoked content or imply rollback.
      try{await validate(t);if(d.kind==='distill'&&receipt?.approved===true)nativeMessageSelection?.release(d.selectionReceiptId);t.e.drafts.delete(draftId);t.e.revision++;await closeReader(t.e);await validate(t)}catch(err){if(receipt?.approved===true)return {committed:true,scopeCurrent:false};throw err}
      try{const state=await stateFor(t);return {...state,committed:receipt?.approved===true,warnings:Array.isArray(receipt?.warnings)?list(receipt.warnings,32).map(w=>plain(w,100)).filter(Boolean):[]}}catch(e){if(receipt?.approved===true)return {committed:true,scopeCurrent:false};throw e}
    },
    async reject(peer,input,signal){
      requireCap('review');const t=await begin(peer,'ui',signal);checkExpected(t,input);const v=await vaultOf(t),draftId=needId(input.draftId)
      if(!t.e.drafts.has(draftId)){fullLibrary(t);const pending=(await v.getState(options(t))).pendingDrafts??[];await validate(t);if(!pending.some(d=>d.draftId===draftId&&d.mode==='distill'&&d.ownerTask===ownerTask(t)&&d.requestedBy===t.scope.principal))reject('DRAFT_NOT_IN_SCOPE')}
      const prior=t.e.drafts.get(draftId)
      await actionAllowed(t,'canReject')
      if(prior?.managedReview)await draftGrant(t,prior,'human-review')
      const result=await v.rejectDraft({draftId,...(input.ifReviewDigest===undefined?{}:{expectedReviewDigest:input.ifReviewDigest}),...options(t,prior?.managedReview?()=>draftGrant(t,prior,'human-review'):undefined)})
      if(prior?.kind==='distill'&&result.rejected===true)nativeMessageSelection?.release(prior.selectionReceiptId)
      if(!await afterCandidate(t,result))return {draftCommitted:true,scopeCurrent:false}
      t.e.drafts.delete(draftId);t.e.revision++
      try{return {...await stateFor(t),...candidateWarnings(result)}}catch(e){if(result?.draftCommitted===true)return {draftCommitted:true,scopeCurrent:false};throw e}
    },
    async history(peer,input={},signal){const t=await begin(peer,'ui',signal);checkExpected(t,input);const v=await vaultOf(t);fullLibrary(t);const snapshots=await v.history(options(t));await validate(t);return {snapshots:list(snapshots,2048).map(x=>({...fields(x,['generation','snapshotId','updatedAt']),event:fields(x.event,['kind','docId','versionId','draftId','reviewer','parseState'])}))}},
    async restore(peer,input,signal){
      requireCap('review');const t=await begin(peer,'ui',signal);checkExpected(t,input);const v=await vaultOf(t)
      fullLibrary(t);await actionAllowed(t,'canRestore');const p=await v.prepareRestore({snapshotId:needId(input.snapshotId),ownerTask:ownerTask(t),requestedBy:t.scope.principal,...options(t)});if(!await afterCandidate(t,p))return {draftCommitted:true,scopeCurrent:false}
      const draftId=needId(p.draftId);t.e.drafts.set(draftId,{kind:'restore'});t.e.revision++
      return {draftId,status:'review',...candidateWarnings(p)}
    },
    async kcInfo(peer,input,signal){
      const t=await begin(peer,'ui',signal);checkExpected(t,input);nativeSelected(t)
      const info=await nativeKc.inspect(options(t).signal);await validate(t)
      return {version:info.version,commit:info.commit,entrypoints:info.entrypoints,skills:info.skills,source:info.source,optional:info.optional,directoryPicker:nativeKc.directory?.available()===true}
    },
    async kcRawConsent(peer,input,signal){
      const t=await begin(peer,'ui',signal);checkExpected(t,input);nativeSelected(t);requireCap('rawRead');await vaultOf(t);await actionAllowed(t,'canManageDocuments')
      if(typeof input.allowed!=='boolean'||input.allowed&&input.confirmed!==true)reject('INVALID_REQUEST')
      if(input.allowed)rawIntents.set(t.e,kcScopeStamp(t));else{rawIntents.delete(t.e);resetKcResultScope(t.e)}
      t.e.revision++;await closeReader(t.e);await validate(t)
      return {rawConsent:rawAccepted(t),scope:publicScope(t.scope)}
    },
    async kcOverview(peer,input,signal){
      const t=await begin(peer,'ui',signal);checkExpected(t,input);nativeSelected(t);fullLibrary(t)
      requireCap('rawRead');requireCap('wikiRead');await actionAllowed(t,'canManageDocuments')
      // Catalog membership alone is not permission to read another task's
      // content. Only the project-level manager can see nonselected counts.
      const catalog=await registry.listVaults({...libraryScope(t.scope),...options(t)})
      const cards=[]
      for(const v of catalog){
        const id=v.vaultId
        if(t.scope.surface!=='library-manager'&&t.e.vaultId!==id){cards.push({id,status:'select'});continue}
        try{
          const vault=await registry.getVault({vaultId:id,...libraryScope(t.scope),...options(t)})
          const row=await vault.overview({...options(t),allowLegacyScan:t.e.vaultId===id})
          if(row.status==='select'){cards.push({id,status:'select'});continue}
          cards.push({id,status:'ready',...fields(row,['snapshotId','rawCount','otherRawCount','pageCount','templateId','templateLabel','updatedAt','kcBound'])})
        }catch(e){await validate(t);cards.push({id,status:'unavailable'})}
      }
      await actionAllowed(t,'canManageDocuments');return {cards}
    },
    async kcLibraryIntake(peer,input,signal){
      const t=await begin(peer,'ui',signal);checkExpected(t,input);nativeSelected(t);fullLibrary(t)
      requireCap('review');requireCap('ingest')
      await actionAllowed(t,'canManageDocuments')
      if(typeof registry.prepareNewLibrary!=='function')reject('FEATURE_NOT_QUALIFIED')
      if(!nativeKc.directory?.available())reject('NATIVE_KC_DIRECTORY_UNAVAILABLE')
      let item=intakes.get(t.e)
      if(input.action==='prepare'){
        if(!['import','bind'].includes(input.kind)||input.confirmed!==true)reject('INVALID_REQUEST')
        if(item&&item.scope!==kcScopeStamp(t)){await dropIntake(t.e);item=null}
        if(item)reject('KC_BUSY')
        const selected=await nativeKc.directory.take({kind:input.kind==='bind'?'open-vault':'import-vault',directoryReceiptId:input.directoryReceiptId,...directoryGrant(t)})
        await validate(t);if(intakes.has(t.e))reject('KC_BUSY')
        item={scope:kcScopeStamp(t),id:randomUUID(),abort:new AbortController(),busy:true}
        intakes.set(t.e,item)
        item.timer=setTimeout(()=>{if(intakes.get(t.e)===item)void Promise.resolve(dropIntake(t.e)).catch(()=>{})},5*60_000);item.timer.unref?.()
        try{
          const base=options(t)
          item.handle=await registry.prepareNewLibrary({kind:input.kind,label:label(input.label),template:templateOf(input.templateId),...libraryScope(t.scope),ownerTask:ownerTask(t),authorizedDirectory:selected,guard:base.guard,signal:AbortSignal.any([base.signal,item.abort.signal])})
          await validate(t);if(intakes.get(t.e)!==item)reject('SCOPE_REVOKED')
          const preview=reviewView(item.handle.preview)
          item.busy=false
          return {intakeId:item.id,preview}
        }catch(e){item.busy=false;if(intakes.get(t.e)===item)await dropIntake(t.e);else await item.handle?.dispose();throw e}
      }
      if(!item||item.scope!==kcScopeStamp(t)||item.id!==input.intakeId)reject('DRAFT_NOT_IN_SCOPE')
      if(item.busy)reject('KC_BUSY')
      if(input.action==='cancel'){await dropIntake(t.e);return {cancelled:true}}
      if(input.action!=='approve'||input.confirmed!==true||item.handle.preview.reviewDigest!==input.reviewDigest)reject('INVALID_REVIEW_DIGEST')
      item.busy=true;let disposed=false
      async function grant(){await actionAllowed(t,'canManageDocuments');await actionAllowed(t,'canApprove')
        if(item.abort.signal.aborted||intakes.get(t.e)!==item||kcScopeStamp(t)!==item.scope)reject('SCOPE_REVOKED')
        return true}
      try{
        await grant()
        const ok=await humanApproval({peer,authority:t.scope,draftId:item.handle.preview.draftId,reviewDigest:input.reviewDigest,signal:options(t).signal})
        if(ok!==true)reject('HUMAN_APPROVAL_REQUIRED')
        const base=options(t,grant)
        const receipt=await item.handle.approve({reviewDigest:input.reviewDigest,...base,signal:AbortSignal.any([base.signal,item.abort.signal]),guard:grant})
        clearTimeout(item.timer);intakes.delete(t.e)
        // A cleanup error after the atomic publication cannot undo that receipt.
        disposed=true;try{await item.handle.dispose()}catch{receipt.warnings.push('INTAKE_CLEANUP_REQUIRED')}
        try{await validate(t);const state=await makeSelection(t,async()=>receipt.vaultId);return {...state,committed:true,warnings:receipt.warnings}}
        catch{return {committed:true,scopeCurrent:false}}
      }finally{if(intakes.get(t.e)===item){clearTimeout(item.timer);intakes.delete(t.e)}
        if(!disposed)await item.handle.dispose()}
    },
    async kcPickDirectory(peer,input,signal){
      const t=await begin(peer,'ui',signal);checkExpected(t,input);nativeSelected(t);await actionAllowed(t,'canManageDocuments');fullLibrary(t)
      if(!nativeKc.directory?.available())reject('NATIVE_KC_DIRECTORY_UNAVAILABLE')
      return nativeKc.directory.pick({kind:input.kind,...directoryGrant(t)})
    },
    async kcCancelDirectory(peer,input,signal){const t=await begin(peer,'ui',signal);checkExpected(t,input);nativeSelected(t);return nativeKc.directory.cancel({scope:kcScopeStamp(t),directoryReceiptId:input.directoryReceiptId})},
    async kcFederation(peer,input,signal){
      const t=await begin(peer,'ui',signal);checkExpected(t,input);nativeSelected(t);fullLibrary(t);requireCap('wikiRead')
      const fed=nativeKc.federation;if(!fed)reject('FEATURE_NOT_QUALIFIED')
      const v=await vaultOf(t);if(input.operation!=='revoke'&&input.expectedSnapshotId!==v.openedSnapshotId)reject('PUBLISHED_VIEW_CHANGED')
      const scope=kcScopeStamp(t),snapshotId=v.openedSnapshotId
      const common={scope,snapshotId,taskSignal:t.scope.signal,requestSignal:options(t).signal,guard:async()=>{await validate(t);fullLibrary(t);if((await vaultOf(t)).openedSnapshotId!==snapshotId)reject('PUBLISHED_VIEW_CHANGED');return true}}
      if(input.operation==='open'){
        if(input.confirmed!==true)reject('HUMAN_APPROVAL_REQUIRED')
        const source=await v.publishedShareView(options(t))
        const selected=await nativeKc.directory.take({kind:'federation-shared',directoryReceiptId:input.directoryReceiptId,...directoryGrant(t)})
        // The bound physical personal root and private projection must not
        // overlap the selected shared tree. Stock projection itself remains read-only.
        if(source.sourceRoots.some(p=>p.identity.join(':')===selected.identity.join(':')||kcFederationRootsOverlap(p.path,selected.path)))reject('KC_FEDERATION_SOURCE_OVERLAP')
        localFederationScopes.set(t.e,scope)
        const result=await fed.open({...common,vaultStageRoot:source.root,sharedDirectory:selected});await validate(t);return result
      }
      if(input.operation==='revoke'){const result=await fed.revoke(common);localFederationScopes.delete(t.e);return result}
      if(input.operation==='status')return fed.status(common)
      const args={...common,grantId:needId(input.grantId)}
      const result=input.operation==='query'?await fed.query({...args,query:input.query,limit:input.limit}):input.operation==='graph'?await fed.graph(args):input.operation==='read'?await fed.readNote({...args,ref:input.ref,offset:input.offset,maxBytes:input.maxBytes}):reject('INVALID_REQUEST')
      await validate(t);return result
    },
    async kcWikiSkillSelect(peer,input,signal){
      const t=await begin(peer,'ui',signal);checkExpected(t,{ifScope:input.expectedScope,expectedVaultId:input.expectedVaultId});nativeSelected(t);fullLibrary(t);requireCap('review');await actionAllowed(t,'canManageDocuments')
      const wiki=nativeKc.wikiSkill;if(wiki?.available()!==true||input.confirmedRedacted!==true)reject('FEATURE_NOT_QUALIFIED')
      const result=await wiki.selectFile({scope:kcScopeStamp(t),taskSignal:t.scope.signal,...options(t),role:input.role,fileName:input.fileName,bytes:input.bytes,confirmedRedacted:true,
        authorizeSelection:proof=>humanApproval({peer,authority:t.scope,draftId:'wikiskill-file-'+randomUUID(),reviewDigest:proof.sha256,signal:options(t).signal})})
      await validate(t);return result
    },
    async kcWikiSkill(peer,input,signal){
      const t=await begin(peer,'ui',signal);checkExpected(t,input);nativeSelected(t);fullLibrary(t);requireCap('review');await actionAllowed(t,'canManageDocuments')
      const wiki=nativeKc.wikiSkill;if(wiki?.available()!==true)reject('FEATURE_NOT_QUALIFIED')
      const opts={scope:kcScopeStamp(t),...options(t)}
      const authorizer=async proof=>{
        await validate(t);await actionAllowed(t,'canApprove')
        // Authorize exactly this recorded user-selected input/receipt, no model
        // dispatch or global activation. Client never supplies a callback.
        const {signal:_ignored,...record}=proof
        return humanApproval({peer,authority:t.scope,draftId:'wikiskill-'+randomUUID(),reviewDigest:createHash('sha256').update(JSON.stringify(record)).digest('hex'),signal:options(t).signal})
      }
      const op=input.operation;let result
      if(typeof op==='string'&&op.startsWith('activation-')){
        const activation=nativeKc.activation
        if(!activation||t.scope.surface==='library-manager'||typeof canUseNativeAgent!=='function'||await canUseNativeAgent(t.scope)!==true)reject('KC_WIKISKILL_ACTIVATION_UNQUALIFIED')
        const v=await vaultOf(t);checkedSnapshot(input.expectedSnapshotId,v.openedSnapshotId)
        const args={...options(t),authorityRef:t.scope},wikiContext={...opts,taskSignal:t.scope.signal}
        if(op==='activation-targets')result={targets:await activation.listTargets(args)}
        else{
          const targetId=needId(input.targetId),base={...args,targetId}
          if(op==='activation-history')result={history:await activation.history(base)}
          else if(op==='activation-prepare'){
            if(input.confirmed!==true)reject('HUMAN_APPROVAL_REQUIRED')
            result=await activation.prepare({...base,wikiSkill:wiki,wikiContext,evaluationId:needId(input.evaluationId),reviewId:needId(input.reviewId),expectedEvaluationDigest:input.expectedEvaluationDigest,expectedReviewReceiptDigest:input.expectedReviewReceiptDigest,authorizeSelection:authorizer})
          }else{
            const record={...base,activationId:needId(input.activationId)}
            if(op==='activation-status')result=await activation.status(record)
            else if(op==='activation-version')result=await activation.readVersion({...record,role:input.role,offset:input.offset,maxBytes:input.maxBytes})
            else if(op==='activation-activate'||op==='activation-rollback'){
              if(input.confirmed!==true)reject('HUMAN_APPROVAL_REQUIRED')
              const change={...record,reviewDigest:input.reviewDigest,authorizeHuman:authorizer}
              // Actual native current policy and CAS are enforced again by the adapter.
              result=op==='activation-activate'?await activation.activate({...change,wikiSkill:wiki,wikiContext}):await activation.rollback(change)
            }else reject('INVALID_REQUEST')
          }
        }
      }else if(op==='persistence-start'){
        if(input.confirmed!==true||input.confirmedModelDisclosure!==true||typeof wiki.preparePersistenceInputs!=='function'||typeof nativeKc.wikiSkillPersistence!=='function'||!requestAgentBuild||typeof canUseNativeAgent!=='function'||await canUseNativeAgent(t.scope)!==true)reject('KC_WIKISKILL_PERSISTENCE_GRANT_REQUIRED')
        await actionAllowed(t,'canCompile');const v=await vaultOf(t)
        if(input.expectedSnapshotId!==v.openedSnapshotId||typeof v.prepareWikiSkillPersistence!=='function')reject('PUBLISHED_VIEW_CHANGED')
        const old=wikiPersistenceIntents.get(t.e);if(old&&['authoring','staging'].includes(old.phase))reject('KC_BUSY')
        const stable={...t,requestSignal:undefined},snapshotId=v.openedSnapshotId
        const lease=await wiki.preparePersistenceInputs({scope:kcScopeStamp(t),taskSignal:t.scope.signal,diagnosisId:needId(input.diagnosisId),evaluationId:needId(input.evaluationId),
          expectedDiagnosisDigest:input.expectedDiagnosisDigest,expectedEvaluationDigest:input.expectedEvaluationDigest,selectedProposalIds:input.selectedProposalIds,signal:options(t).signal,
          guard:async()=>{await validate(stable);fullLibrary(stable);return (await vaultOf(stable)).openedSnapshotId===snapshotId},authorizePersistence:authorizer})
        const requestId=randomUUID(),intent={id:requestId,stamp:kcScopeStamp(t),snapshotId,lease,phase:'authoring',agent:null}
        wikiPersistenceIntents.set(t.e,intent)
        const work=runUpdateAdmitted(async()=>{try{
          await validate(stable)
          const current=()=>wikiPersistenceIntents.get(t.e)===intent&&intent.phase==='authoring'
          if(!current())reject('SCOPE_REVOKED')
          await requestAgentBuild({scope:publicScope(t.scope),internalAuthority:t.scope,draftId:requestId,mode:'wikiskill-dossier',instruction:lease.redactedAgentInstruction+'\nUse pair_kb_lite_wikiskill_context to retrieve exact current complete index.md and log.md before appending. Submit the proposed pattern dossier and complete updated index/log using pair_kb_lite_wikiskill_persist with requestId '+requestId+'. The stock evaluator owns the impact ledger; do not propose raw, installed Skill edits, or ledger changes. Do not publish.',signal:AbortSignal.any([lifetime.signal,t.scope.signal]),
            bindAgent:async agent=>{const a=await authority(agent,'agent');await validate(stable);if(!current()||!sameScope(a,t.scope))reject('SCOPE_REVOKED');intent.agent=agent}})
        }catch{if(wikiPersistenceIntents.get(t.e)===intent&&intent.phase==='authoring')intent.phase='failed'}})
        jobs.add(work);void work.finally(()=>jobs.delete(work));result={requestId,phase:intent.phase}
      }else if(op==='persistence-status'||op==='persistence-cancel'){
        const intent=wikiPersistenceIntents.get(t.e)
        if(!intent||intent.id!==input.requestId||intent.stamp!==kcScopeStamp(t))reject('DRAFT_NOT_IN_SCOPE')
        if(op==='persistence-cancel'){
          if(intent.phase==='staging')reject('KC_BUSY')
          if(intent.phase==='authoring')intent.phase='cancelled'
        }
        result={requestId:intent.id,phase:intent.phase,...(intent.draft?{draft:intent.draft}:{})}
      }else if(op==='describe')result=await wiki.describe()
      else if(op==='diagnose'||op==='evaluate'){
        if(input.confirmed!==true)reject('HUMAN_APPROVAL_REQUIRED')
        result=op==='diagnose'?await wiki.diagnose({...opts,transcriptId:needId(input.transcriptId),errorsId:input.errorsId===undefined?undefined:needId(input.errorsId),authorizeDiagnosis:authorizer}):
          await wiki.evaluate({...opts,baselineId:needId(input.baselineId),candidateId:needId(input.candidateId),suiteId:needId(input.suiteId),diagnosisId:input.diagnosisId===undefined?undefined:needId(input.diagnosisId),...(input.applyImpact===true?{applyImpact:true}:{}),maxBytes:input.maxBytes,authorizeEvaluation:authorizer})
      }else if(op==='review'||op==='rollback'){
        if(input.confirmed!==true)reject('HUMAN_APPROVAL_REQUIRED')
        result=op==='review'?await wiki.review({...opts,candidateId:needId(input.candidateId),reviewDigest:input.reviewDigest,decision:input.decision,humanApproval:authorizer}):
          await wiki.rollbackReview({...opts,reviewId:needId(input.reviewId),receiptDigest:input.receiptDigest,humanApproval:authorizer})
      }else if(op==='cancel-selection')result=await wiki.cancelSelection({...opts,selectionId:needId(input.selectionId)})
      else{
        const fn=({preview:'preview',report:'readReport',version:'readVersion',ledger:'readLedgerChange',cancel:'cancel'})[op];if(!fn)reject('INVALID_REQUEST')
        result=await wiki[fn]({...opts,candidateId:needId(input.candidateId),offset:input.offset,maxBytes:input.maxBytes,role:input.role,path:input.path,side:input.side})
      }
      await validate(t);return result
    },
    async kcShareAudit(peer,input,signal){
      const t=await begin(peer,'ui',signal);checkExpected(t,input);nativeSelected(t);fullLibrary(t);requireCap('review');await actionAllowed(t,'canManageDocuments')
      if(!nativeKc.share)reject('FEATURE_NOT_QUALIFIED')
      const v=await vaultOf(t),source=await v.publishedView(options(t));checkedSnapshot(input.expectedSnapshotId,source.snapshotId)
      const audit=await nativeKc.share.audit({scope:kcScopeStamp(t),taskSignal:t.scope.signal,signal:options(t).signal,guard:options(t).guard,vaultStageRoot:source.root})
      try{
        // Complete actual audit output through existing per-response review budget.
        // Refuse an oversized inline projection rather than silently omit rows.
        const chunks=[];let offset=0,total=0,r
        do{r=await audit.readReport({offset,maxBytes:64*1024});const bytes=Buffer.from(r.data,'base64');chunks.push(bytes);total+=bytes.length;if(total>24*1024*1024)reject('RESULT_TOO_LARGE');offset=r.nextOffset}while(offset!==null)
        const bytes=Buffer.concat(chunks);if(createHash('sha256').update(bytes).digest('hex')!==audit.reportSha256)reject('KC_FILE_CHANGED')
        await validate(t);checkedSnapshot(source.snapshotId,(await vaultOf(t)).openedSnapshotId)
        return {report:JSON.parse(bytes.toString('utf8')),reportSha256:audit.reportSha256}
      }finally{await audit.dispose()}
    },
    async kcSharePrepare(peer,input,signal){
      const t=await begin(peer,'ui',signal);checkExpected(t,input);nativeSelected(t);fullLibrary(t);requireCap('review');await actionAllowed(t,'canManageDocuments')
      if(!nativeKc.share||input.confirmed!==true||!input.operation||input.operation.kind!=='share')reject('FEATURE_NOT_QUALIFIED')
      const v=await vaultOf(t),direct=input.mode==='existing-local-shared-root'
      if(input.mode!==undefined&&!direct&&input.mode!=='new-local-exchange-copy')reject('INVALID_REQUEST')
      if(direct&&(!nativeKc.share.prepareExisting||typeof v.publishedShareView!=='function'||typeof registry.knownBoundTargets!=='function'))reject('FEATURE_NOT_QUALIFIED')
      const source=direct?await v.publishedShareView(options(t)):await v.publishedView(options(t));checkedSnapshot(input.expectedSnapshotId,source.snapshotId)
      if(direct&&input.expectedSnapshotId!==source.snapshotId)reject('PUBLISHED_VIEW_CHANGED')
      const shared=await nativeKc.directory.take({kind:'share-input',directoryReceiptId:input.sharedReceiptId,...directoryGrant(t)})
      const common={scope:kcScopeStamp(t),taskSignal:t.scope.signal,signal:options(t).signal,guard:options(t).guard,sourceSnapshotId:source.snapshotId,vaultStageRoot:source.root,sharedDirectoryPin:shared,operation:input.operation}
      let result
      if(direct){
        // A registered binding is a known writer even if currently idle. We
        // cannot lock external apps; user must later confirm an exclusive window.
        const peers=await registry.knownBoundTargets({targetPin:shared,...options(t)});if(peers?.scanComplete!==true||peers.knownBoundTarget!==false)reject('KC_SHARE_KNOWN_BOUND_WRITER')
        result=await nativeKc.share.prepareExisting({...common,ownerScope:libraryScope(t.scope),verifySourceCurrent:async ({sourceSnapshotId,sourceDigest})=>{
          await validate(t);const now=await (await vaultOf(t)).publishedShareView(options(t))
          return now.snapshotId===sourceSnapshotId&&now.root===source.root&&now.sourceDigest===sourceDigest?{sourceSnapshotId:now.snapshotId,sourceDigest:now.sourceDigest,scope:libraryScope(t.scope),sourceRoots:now.sourceRoots}:null}})
      }else{
        const destination=await nativeKc.directory.take({kind:'share-output',directoryReceiptId:input.destinationReceiptId,...directoryGrant(t)})
        result=await nativeKc.share.prepare({...common,destinationDirectoryPin:destination,newName:input.newName,
          verifySourceCurrent:async ({sourceSnapshotId})=>{await validate(t);const now=await (await vaultOf(t)).publishedView(options(t));return now.snapshotId===sourceSnapshotId&&now.root===source.root}})
      }
      await validate(t);return result
    },
    async kcShareRead(peer,input,signal){
      const t=await begin(peer,'ui',signal);checkExpected(t,input);nativeSelected(t);fullLibrary(t);requireCap('review');await actionAllowed(t,'canManageDocuments')
      if(!nativeKc.share)reject('FEATURE_NOT_QUALIFIED')
      const op=({preview:'preview',inventory:'readInventory',changes:'readChanges',output:'readOutput',change:'readChange',original:'readOriginalResult'})[input.operation]
      if(!op)reject('INVALID_REQUEST')
      const r=await nativeKc.share[op]({candidateId:needId(input.candidateId),scope:kcScopeStamp(t),...options(t),offset:input.offset,limit:input.limit,path:input.path,side:input.side,maxBytes:input.maxBytes,field:input.field})
      await validate(t);return r
    },
    async kcShareApprove(peer,input,signal){
      const t=await begin(peer,'ui',signal);checkExpected(t,input);nativeSelected(t);fullLibrary(t);requireCap('review');await actionAllowed(t,'canApprove')
      if(!nativeKc.share)reject('FEATURE_NOT_QUALIFIED')
      const candidateId=needId(input.candidateId),direct=input.mode==='existing-local-shared-root'
      const human=proof=>humanApproval({peer,authority:t.scope,draftId:candidateId,reviewDigest:proof.reviewDigest,signal:options(t).signal})
      let result
      try{if(direct){
        if(input.confirmedExclusive!==true||input.confirmedDirect!==true||typeof nativeKc.share.approveExisting!=='function')reject('HUMAN_APPROVAL_REQUIRED')
        result=await nativeKc.share.approveExisting({candidateId,scope:kcScopeStamp(t),ownerScope:libraryScope(t.scope),reviewer:t.scope.principal,...options(t),reviewDigest:input.reviewDigest,humanApproval:human,
          confirmExclusiveWindow:async proof=>{await validate(t);const peers=await registry.knownBoundTargets({targetPin:proof.targetPin,...options(t)})
            return peers?.scanComplete===true&&peers.knownBoundTarget===false?{exclusive:true,noOtherKnownWriter:true,targetIdentity:proof.targetPin.identity}:null}})
      }else{
        if(input.confirmedWholeCopy!==true)reject('HUMAN_APPROVAL_REQUIRED')
        result=await nativeKc.share.approve({candidateId,scope:kcScopeStamp(t),...options(t),reviewDigest:input.reviewDigest,confirmedWholeCopy:true,humanApproval:human})
      }
      }catch(error){
        // Only an exact trusted private-row disposition establishes that no
        // write was admitted. Unknown transport/operation outcomes stay unknown.
        const disposition=await nativeKc.share.approvalDisposition?.({candidateId,scope:kcScopeStamp(t),ownerScope:libraryScope(t.scope),reviewDigest:input.reviewDigest,...options(t)}).catch(()=>null)
        if(!disposition)throw error
        const failureCode=typeof error?.code==='string'&&/^[A-Z0-9_]{1,80}$/.test(error.code)?error.code:'KC_REQUEST_FAILED'
        result={...disposition,failureCode}
      }
      try{await validate(t);return result}catch(error){if(result.published===true||result.published===null)return {...fields(result,['status','published','existingRootUpdated']),scopeCurrent:false};throw error}
    },
    async kcShareStatus(peer,input,signal){
      const t=await begin(peer,'ui',signal);checkExpected(t,input);nativeSelected(t);fullLibrary(t);requireCap('review');await actionAllowed(t,'canManageDocuments')
      if(typeof nativeKc.share?.statusExisting!=='function')reject('FEATURE_NOT_QUALIFIED')
      const targetPin=await nativeKc.directory.take({kind:'share-input',directoryReceiptId:input.sharedReceiptId,...directoryGrant(t)})
      const status=await nativeKc.share.statusExisting({scope:kcScopeStamp(t),ownerScope:libraryScope(t.scope),taskSignal:t.scope.signal,sharedDirectoryPin:targetPin,...options(t)})
      await validate(t)
      const selectionId=randomUUID();existingShareSelections.set(t.e,{id:selectionId,stamp:kcScopeStamp(t),targetPin,status,deadline:Date.now()+120_000})
      return {...status,selectionId}
    },
    async kcShareRecover(peer,input,signal){
      const t=await begin(peer,'ui',signal);checkExpected(t,input);nativeSelected(t);fullLibrary(t);requireCap('review');await actionAllowed(t,'canApprove')
      if(typeof nativeKc.share?.recoverExisting!=='function')reject('FEATURE_NOT_QUALIFIED')
      const row=existingShareSelections.get(t.e)
      if(!row||row.id!==input.selectionId||row.stamp!==kcScopeStamp(t)||row.deadline<=Date.now()||
        row.status.pending!==true||row.status.invalid===true||row.status.scopeAuthorized===false||row.status.locked===true||
        !['complete','rollback'].includes(input.choice)||input.reviewDigest!==row.status.reviewDigest||input.confirmedRecovery!==true||input.confirmedExclusive!==true)reject('HUMAN_APPROVAL_REQUIRED')
      existingShareSelections.delete(t.e)
      const result=await nativeKc.share.recoverExisting({scope:kcScopeStamp(t),ownerScope:libraryScope(t.scope),taskSignal:t.scope.signal,sharedDirectoryPin:row.targetPin,reviewer:t.scope.principal,...options(t),choice:input.choice,reviewDigest:input.reviewDigest,
        humanApproval:proof=>humanApproval({peer,authority:t.scope,draftId:needId(row.status.transactionId),reviewDigest:proof.reviewDigest,signal:options(t).signal}),
        confirmExclusiveWindow:async proof=>{await validate(t);const peers=await registry.knownBoundTargets({targetPin:proof.targetPin,...options(t)})
          return peers?.scanComplete===true&&peers.knownBoundTarget===false?{exclusive:true,noOtherKnownWriter:true,targetIdentity:proof.targetPin.identity}:null}})
      try{await validate(t);return result}catch(error){return {...fields(result,['status','published','existingRootUpdated','recovered']),scopeCurrent:false}}
    },
    async kcShareCancel(peer,input,signal){
      const t=await begin(peer,'ui',signal);checkExpected(t,input);nativeSelected(t);fullLibrary(t);requireCap('review');if(!nativeKc.share)reject('FEATURE_NOT_QUALIFIED')
      const opts={candidateId:needId(input.candidateId),scope:kcScopeStamp(t),...options(t)}
      if(input.mode==='existing-local-shared-root'){
        if(typeof nativeKc.share.cancelExisting!=='function')reject('FEATURE_NOT_QUALIFIED')
        // Private rejection is safe even if the selected source changed;
        // scoped direct cancellation must not invoke the generic source check.
        return nativeKc.share.cancelExisting({...opts,ownerScope:libraryScope(t.scope)})
      }
      if(input.mode!==undefined&&input.mode!=='new-local-exchange-copy')reject('INVALID_REQUEST')
      return nativeKc.share.cancel(opts)
    },
    async kcDedupRead(peer,input,signal){
      const t=await begin(peer,'ui',signal);checkExpected(t,input);nativeSelected(t);fullLibrary(t);requireCap('wikiRead');await actionAllowed(t,'canApprove')
      const v=await vaultOf(t);if(typeof v.readKcDedupManifest!=='function')reject('FEATURE_NOT_QUALIFIED')
      if(input.expectedSnapshotId!==v.openedSnapshotId)reject('PUBLISHED_VIEW_CHANGED')
      const result=await v.readKcDedupManifest({manifestPath:input.manifestPath,expectedSnapshotId:input.expectedSnapshotId,allowRaw:cap.rawRead&&rawAccepted(t),offset:input.offset,limit:input.limit,...options(t)})
      await validate(t);return result
    },
    async kcDedupApply(peer,input,signal){
      const t=await begin(peer,'ui',signal);checkExpected(t,input);nativeSelected(t);fullLibrary(t);requireCap('review');await actionAllowed(t,'canApprove')
      const v=await vaultOf(t);if(typeof v.prepareKcDedupApply!=='function')reject('FEATURE_NOT_QUALIFIED')
      if(input.confirmed!==true||input.expectedSnapshotId!==v.openedSnapshotId)reject('HUMAN_APPROVAL_REQUIRED')
      const result=await v.prepareKcDedupApply({manifestPath:input.manifestPath,expectedSnapshotId:input.expectedSnapshotId,expectedManifestSha256:input.expectedManifestSha256,approvedProposalIds:input.approvedProposalIds,reviewer:t.scope.principal,ownerTask:ownerTask(t),allowRaw:cap.rawRead&&rawAccepted(t),...options(t),...kcResultLifetime(t),
        authorizeHuman:proof=>humanApproval({peer,authority:t.scope,draftId:'kc-dedup-'+randomUUID(),reviewDigest:createHash('sha256').update(JSON.stringify([proof.vaultId,proof.snapshotId,proof.manifestPath,proof.manifestSha256,proof.selectedProposals,proof.approvedProposalIds])).digest('hex'),signal:options(t).signal})})
      if(!await afterCandidate(t,result))return {draftCommitted:true,scopeCurrent:false}
      if(result?.unchanged===true)return {...fields(result,['unchanged','committed','published','baseGeneration','baseSnapshotId'],256),originalResult:publicKcResult(result.originalResult)}
      const draftId=needId(result.draftId);t.e.drafts.set(draftId,{kind:'kc-native',docVersions:[],agent:null,handoff:'review'});t.e.revision++
      return {...shapeDraft(result),originalResult:publicKcResult(result.originalResult),...candidateWarnings(result)}
    },
    async kcHumanStampRead(peer,input,signal){
      const t=await begin(peer,'ui',signal);checkExpected(t,input);nativeSelected(t);fullLibrary(t);requireCap('wikiRead');await actionAllowed(t,'canApprove')
      const v=await vaultOf(t);if(typeof v.readKcHumanStampTarget!=='function')reject('FEATURE_NOT_QUALIFIED')
      if(input.expectedSnapshotId!==v.openedSnapshotId)reject('PUBLISHED_VIEW_CHANGED')
      const data=await v.readKcHumanStampTarget({notePath:input.notePath,expectedSnapshotId:input.expectedSnapshotId,...options(t)})
      const offset=input.offset??0,limit=input.maxBytes??65536
      if(!Number.isSafeInteger(offset)||offset<0||offset>data.size||!Number.isSafeInteger(limit)||limit<1||limit>65536||!(data.bytes instanceof Uint8Array)||data.bytes.length!==data.size||createHash('sha256').update(data.bytes).digest('hex')!==data.sha256)reject('KC_FILE_CHANGED')
      if(input.expectedNoteSha256!==undefined&&data.sha256!==input.expectedNoteSha256)reject('KC_FILE_CHANGED')
      const page=Buffer.from(data.bytes.subarray(offset,offset+limit)),end=offset+page.length
      await validate(t);return {path:data.path,snapshotId:data.snapshotId,sha256:data.sha256,totalBytes:data.size,offset,nextOffset:end<data.size?end:null,encoding:'base64',data:page.toString('base64')}
    },
    async kcHumanStampPrepare(peer,input,signal){
      const t=await begin(peer,'ui',signal);checkExpected(t,input);nativeSelected(t);fullLibrary(t);requireCap('review');await actionAllowed(t,'canApprove')
      const v=await vaultOf(t);if(typeof v.prepareKcHumanStamp!=='function')reject('FEATURE_NOT_QUALIFIED')
      if(input.confirmed!==true||input.expectedSnapshotId!==v.openedSnapshotId)reject('HUMAN_APPROVAL_REQUIRED')
      const result=await v.prepareKcHumanStamp({notePath:input.notePath,expectedSnapshotId:input.expectedSnapshotId,expectedNoteSha256:input.expectedNoteSha256,reviewer:t.scope.principal,ownerTask:ownerTask(t),...options(t),...kcResultLifetime(t),
        authorizeHuman:proof=>humanApproval({peer,authority:t.scope,draftId:'kc-stamp-'+randomUUID(),reviewDigest:createHash('sha256').update(JSON.stringify([proof.vaultId,proof.snapshotId,proof.notePath,proof.noteSha256,proof.actor])).digest('hex'),signal:options(t).signal})})
      if(!await afterCandidate(t,result))return {draftCommitted:true,scopeCurrent:false}
      const draftId=needId(result.draftId);t.e.drafts.set(draftId,{kind:'kc-native',docVersions:[],agent:null,handoff:'review'});t.e.revision++
      return {...shapeDraft(result),originalResult:publicKcResult(result.originalResult),...candidateWarnings(result)}
    },
    async kcPurpose(peer,input,signal){
      const t=await begin(peer,'ui',signal);checkExpected(t,input);nativeSelected(t);fullLibrary(t);requireCap('wikiRead')
      const v=await vaultOf(t);checkedSnapshot(input.expectedSnapshotId,v.openedSnapshotId)
      if(typeof v.readKcPurpose!=='function')reject('FEATURE_NOT_QUALIFIED')
      const data=await v.readKcPurpose({expectedSnapshotId:input.expectedSnapshotId,...options(t)})
      await validate(t);if(data.path!=='purpose.md'||!(data.bytes instanceof Uint8Array)||data.bytes.length!==data.size||createHash('sha256').update(data.bytes).digest('hex')!==data.sha256)reject('KC_FILE_CHANGED')
      // Same existing native note transport limit, never truncate editable text.
      if(data.size>1024*1024)reject('RESULT_TOO_LARGE')
      return {path:data.path,sha256:data.sha256,markdown:Buffer.from(data.bytes).toString('utf8')}
    },
    async kcRead(peer,input,signal){const t=await begin(peer,'ui',signal);checkExpected(t,input);nativeSelected(t);fullLibrary(t);const v=await vaultOf(t);requireCap('wikiRead')
      checkedSnapshot(input.expectedSnapshotId,v.openedSnapshotId)
      const command=input.command,opts=kcOptions(command,input.options??{},false)
      if(opts.includeRaw===true){requireCap('rawRead');if(!rawAccepted(t))reject('SOURCE_SCOPE_REQUIRED')}
      // Stock retrieval evaluation loads raw when not topology-only;
      // explicit raw scope is required for that or a raw-selected suite/target.
      const rawNeeded=kcRawNeeded(command,opts)
      if(rawNeeded){requireCap('rawRead');if(!rawAccepted(t))reject('SOURCE_SCOPE_REQUIRED')}
      const outputLifetime=kcResultLifetime(t),result=await v.runKcRead({command,options:opts,allowRaw:rawNeeded,expectedSnapshotId:v.openedSnapshotId,...options(t),...outputLifetime});await validate(t)
      if(rawNeeded&&(!rawAccepted(t)||outputLifetime.taskSignal.aborted))reject('SOURCE_SCOPE_REQUIRED')
      return publicKcResult(result)
    },
    async kcPrepare(peer,input,signal){
      const t=await begin(peer,'ui',signal);checkExpected(t,input);nativeSelected(t);fullLibrary(t);requireCap('review');await actionAllowed(t,'canManageDocuments')
      const v=await vaultOf(t),operation=input.operation
      if(input.confirmed!==true||!operation||!['init','import','bind','ingest-directory','pattern-pull','skill-draft','cli'].includes(operation.kind))reject('INVALID_REQUEST')
      checkedSnapshot(input.expectedSnapshotId,v.openedSnapshotId)
      let task={kind:operation.kind},directory
      if(['import','bind','ingest-directory','pattern-pull'].includes(operation.kind)){
        requireCap('ingest')
        directory=await nativeKc.directory.take({kind:operation.kind==='bind'?'open-vault':operation.kind==='import'?'import-vault':operation.kind,directoryReceiptId:input.directoryReceiptId,...directoryGrant(t)})
        if(operation.kind==='pattern-pull'){if(typeof operation.overwrite!=='boolean'||Object.keys(operation).some(k=>!['kind','overwrite'].includes(k)))reject('INVALID_REQUEST');task={kind:'pattern-pull',overwrite:operation.overwrite}}
      }else if(operation.kind==='skill-draft'){
        if(!Array.isArray(operation.changes)||operation.changes.length!==1||operation.changes[0]?.path!=='purpose.md'||typeof operation.changes[0]?.markdown!=='string')reject('INVALID_REQUEST')
        task={kind:'skill-draft',changes:operation.changes}
      }else if(operation.kind==='cli')task={kind:'cli',command:operation.command,options:kcOptions(operation.command,operation.options??{},true)}
      if(operation.kind==='bind'&&typeof v.prepareBindOriginalVault!=='function')reject('FEATURE_NOT_QUALIFIED')
      const rawNeeded=task?.kind==='cli'&&kcRawNeeded(task.command,task.options)
      if(rawNeeded){requireCap('rawRead');if(!rawAccepted(t))reject('SOURCE_SCOPE_REQUIRED')}
      const result=operation.kind==='bind'?await v.prepareBindOriginalVault({expectedSnapshotId:input.expectedSnapshotId,authorizedDirectory:directory,ownerTask:ownerTask(t),requestedBy:t.scope.principal,...options(t)}):await v.prepareKcOperation({expectedSnapshotId:input.expectedSnapshotId,operation:task,allowRaw:rawNeeded,...(directory?{authorizedDirectory:directory}:{}),ownerTask:ownerTask(t),requestedBy:t.scope.principal,...options(t),...kcResultLifetime(t)})
      if(!await afterCandidate(t,result))return {draftCommitted:true,scopeCurrent:false}
      if(result?.unchanged===true)return {...fields(result,['unchanged','committed','published','baseGeneration','baseSnapshotId'],256),originalResult:publicKcResult(result.originalResult)}
      const draftId=needId(result.draftId);t.e.drafts.set(draftId,{kind:'kc-native',docVersions:[],agent:null,handoff:'review'})
      t.e.revision++;return {...shapeDraft(result),originalResult:publicKcResult(result.originalResult),...candidateWarnings(result)}
    },
    async kcDocumentArtifactPrepare(peer,input,signal){
      const t=await begin(peer,'ui',signal);checkExpected(t,input);nativeSelected(t);fullLibrary(t);requireCap('review');requireCap('rawRead');await actionAllowed(t,'canManageDocuments')
      if(input.confirmed!==true||!nativeKc.documentProcessor)reject('DOCUMENT_ARTIFACT_GRANT_REQUIRED')
      const v=await vaultOf(t),r={docId:needId(input.docId),versionId:needId(input.versionId)},expectedSnapshotId=needId(input.expectedSnapshotId)
      checkedSnapshot(expectedSnapshotId,v.openedSnapshotId)
      const grant=()=>rawGrant(t,r,'human-original')
      await grant()
      const result=await v.prepareDocumentArtifact({...r,expectedSourceSha256:input.expectedSourceSha256,expectedSnapshotId,ownerTask:ownerTask(t),
        verifyArtifact:({source,bytes,signal,guard})=>nativeKc.documentProcessor.process({source,bytes,processor:'pair-document-v1',options:input.options??{},signal,guard:async()=>{await grant();return await guard()===true}}),
        ...options(t,grant)})
      if(!await afterCandidate(t,result))return {draftCommitted:true,scopeCurrent:false}
      await grant()
      if(result.unchanged===true)return {unchanged:true,committed:false,published:true,documentArtifact:result.documentArtifact}
      const draftId=needId(result.draftId)
      t.e.drafts.set(draftId,{kind:'kc-native',docVersions:[r],documentArtifact:result.documentArtifact,agent:null,handoff:'review'})
      t.e.revision++;return {...shapeDraft(result),documentArtifact:result.documentArtifact,committed:false,published:false,...candidateWarnings(result)}
    },
    async kcDocumentArtifactList(peer,input,signal){
      const t=await begin(peer,'ui',signal);checkExpected(t,input);nativeSelected(t);requireCap('rawRead');requireCap('wikiRead')
      if(!nativeKc.documentProcessor)reject('FEATURE_NOT_QUALIFIED')
      const v=await vaultOf(t),r={docId:needId(input.docId),versionId:needId(input.versionId)},expectedSnapshotId=needId(input.expectedSnapshotId)
      checkedSnapshot(expectedSnapshotId,v.openedSnapshotId);await rawGrant(t,r,'human-evidence')
      const result=await v.listDocumentArtifacts({...r,expectedSnapshotId,expectedSourceSha256:input.expectedSourceSha256,...options(t)})
      await rawGrant(t,r,'human-evidence');checkedSnapshot(expectedSnapshotId,(await vaultOf(t)).openedSnapshotId);return result
    },
    async kcDocumentArtifactRead(peer,input,signal){
      const t=await begin(peer,'ui',signal);checkExpected(t,input);nativeSelected(t);requireCap('rawRead');requireCap('wikiRead')
      if(!nativeKc.documentProcessor)reject('FEATURE_NOT_QUALIFIED')
      const v=await vaultOf(t),r={docId:needId(input.docId),versionId:needId(input.versionId)},expectedSnapshotId=needId(input.expectedSnapshotId)
      checkedSnapshot(expectedSnapshotId,v.openedSnapshotId);await rawGrant(t,r,'human-evidence')
      const result=await v.readDocumentArtifact({...r,expectedSnapshotId,expectedSourceSha256:input.expectedSourceSha256,artifactId:needId(input.artifactId),field:input.field,expectedSha256:input.expectedSha256,offset:input.offset,maxBytes:input.maxBytes,...options(t)})
      await rawGrant(t,r,'human-evidence');checkedSnapshot(expectedSnapshotId,(await vaultOf(t)).openedSnapshotId);return result
    },
    async kcDocumentArtifactDraftPage(peer,input,signal){
      const t=await begin(peer,'ui',signal);checkExpected(t,input);nativeSelected(t);fullLibrary(t);requireCap('review')
      const v=await vaultOf(t),draftId=draftOf(t,input.draftId),d=t.e.drafts.get(draftId),a=d.documentArtifact,expectedSnapshotId=needId(input.expectedSnapshotId)
      if(!a||d.kind!=='kc-native'||a.docId!==input.docId||a.versionId!==input.versionId||a.sourceSha256!==input.expectedSourceSha256)reject('DOCUMENT_ARTIFACT_GRANT_REQUIRED')
      checkedSnapshot(expectedSnapshotId,v.openedSnapshotId);await draftGrant(t,d,'human-review')
      const result=await v.readDocumentArtifactDraft({draftId,ownerTask:ownerTask(t),expectedSnapshotId,expectedReviewDigest:input.expectedReviewDigest,field:input.field,expectedSha256:input.expectedSha256,offset:input.offset,maxBytes:input.maxBytes,...options(t)})
      await draftGrant(t,d,'human-review');return result
    },
    async kcOutputPage(peer,input,signal){
      const t=await begin(peer,'ui',signal);checkExpected(t,input);nativeSelected(t);fullLibrary(t);requireCap('wikiRead')
      const v=await vaultOf(t);checkedSnapshot(needId(input.expectedSnapshotId),v.openedSnapshotId)
      if(typeof v.readKcOutput!=='function')reject('FEATURE_NOT_QUALIFIED')
      const r=await v.readKcOutput({receiptId:needId(input.receiptId),field:input.field,offset:input.offset,maxBytes:input.maxBytes,expectedSha256:input.expectedSha256,expectedSnapshotId:input.expectedSnapshotId,ownerTask:ownerTask(t),...options(t)})
      await validate(t);checkedSnapshot(input.expectedSnapshotId,(await vaultOf(t)).openedSnapshotId);return r
    },
    async kcOutputClose(peer,input,signal){
      const t=await begin(peer,'ui',signal);checkExpected(t,input);nativeSelected(t);fullLibrary(t);requireCap('wikiRead')
      const v=await vaultOf(t);checkedSnapshot(needId(input.expectedSnapshotId),v.openedSnapshotId)
      if(typeof v.disposeKcOutput!=='function')reject('FEATURE_NOT_QUALIFIED')
      const r=await v.disposeKcOutput({receiptId:needId(input.receiptId),expectedSnapshotId:input.expectedSnapshotId,ownerTask:ownerTask(t),...options(t)})
      await validate(t);return r
    },
    async kcPatternResult(peer,input,signal){
      const t=await begin(peer,'ui',signal);checkExpected(t,input);nativeSelected(t);fullLibrary(t);requireCap('review')
      const v=await vaultOf(t);checkedSnapshot(input.expectedSnapshotId,v.openedSnapshotId)
      const draftId=draftOf(t,input.draftId),draft=t.e.drafts.get(draftId)
      if(draft.kind!=='kc-native'||typeof v.readKcPatternResult!=='function')reject('DRAFT_NOT_IN_SCOPE')
      const r=await v.readKcPatternResult({draftId,field:input.field,offset:input.offset,maxBytes:input.maxBytes,expectedWorkflowReviewDigest:input.expectedWorkflowReviewDigest,...options(t)})
      await validate(t);return r
    },
    async kcRecover(peer,input,signal){
      const t=await begin(peer,'ui',signal);checkExpected(t,input);nativeSelected(t);fullLibrary(t);requireCap('review');await actionAllowed(t,'canApprove')
      const v=await vaultOf(t)
      if(input.confirmed!==true||!['complete','rollback'].includes(input.choice)||typeof v.recoverKcWriteback!=='function')reject('INVALID_REQUEST')
      const status=await v.recoveryStatus(options(t))
      await validate(t)
      if(status.kcWritebackPending!==true||status.kcWritebackDraftId!==input.draftId||status.kcWritebackReviewDigest!==input.reviewDigest)reject('REVIEW_CHANGED')
      if(!await humanApproval({peer,authority:t.scope,draftId:input.draftId,reviewDigest:input.reviewDigest,signal:options(t).signal}))reject('HUMAN_APPROVAL_REQUIRED')
      const directory=await nativeKc.directory.take({kind:'recover-vault',directoryReceiptId:input.directoryReceiptId,...directoryGrant(t)})
      const result=await v.recoverKcWriteback({choice:input.choice,authorizedDirectory:directory,reviewer:t.scope.principal,...options(t)})
      t.e.revision++;await closeReader(t.e);await validate(t)
      return {...await stateFor(t),recoveryReceipt:fields(result,['committed','recovered','choice','generation','snapshotId','kcWritebackPending'],256)}
    },
    async kcRawSources(peer,input,signal){
      const t=await begin(peer,'ui',signal);checkExpected(t,input);const {roster}=await kcRawRows(t,input)
      const offset=input.offset??0
      if(!Number.isSafeInteger(offset)||offset<0||offset>roster.rawSources.length)reject('INVALID_REQUEST')
      const page=roster.rawSources.slice(offset,offset+100).map(row=>{const reason=rawRegistrationReason(row,formatsFor(true),maxFileBytes);return {registrationEligible:!reason,...(reason?{registrationReason:reason}:{}),...fields(row,['path','displayName','size','sha256','mime','classification'],8192),...(row.pairRef?{pairRef:fields(row.pairRef,['docId','versionId','displayName','active','archived'],256)}:{}),...(row.derivedFrom?{derivedFrom:fields(row.derivedFrom,['path','sha256'],8192)}:{})}})
      return {...fields(roster,['snapshotId','snapshotDigest','cacheStatus'],256),counts:roster.counts,offset,nextOffset:offset+page.length<roster.rawSources.length?offset+page.length:null,rawSources:page}
    },
    async kcRegisterRawSources(peer,input,signal){
      const t=await begin(peer,'ui',signal)
      if(!input?.ifScope||!input.expectedVaultId||Object.keys(input).some(k=>!['ifScope','expectedVaultId','expectedSnapshotId','sources'].includes(k)))reject('INVALID_REQUEST')
      checkExpected(t,input);checkRawSelection(input.sources)
      const grant=async()=>{nativeSelected(t);fullLibrary(t);requireCap('ingest');requireCap('rawRead');await actionAllowed(t,'canManageDocuments')}
      await grant()
      const v=await vaultOf(t),expectedSnapshotId=needId(input.expectedSnapshotId)
      checkedSnapshot(expectedSnapshotId,v.openedSnapshotId)
      if(typeof v.registerKcRawSources!=='function')reject('FEATURE_NOT_QUALIFIED')
      const result=await v.registerKcRawSources({expectedSnapshotId,sources:input.sources,formats:formatsFor(true),maxBytes:maxFileBytes,ownerTask:ownerTask(t),requestedBy:t.scope.principal,...options(t,grant)})
      try{await grant()}catch(e){if(result.committed===true)return {committed:true,scopeCurrent:false};throw e}
      if(result.vaultId!==t.e.vaultId||result.snapshotId!==expectedSnapshotId||result.rows?.length!==input.sources.length||!Array.isArray(result.docVersions))reject('INVALID_REQUEST')
      if(result.committed)t.e.revision++
      return {vaultId:result.vaultId,snapshotId:result.snapshotId,generation:result.generation,committed:result.committed===true,
        rows:result.rows.map((x,i)=>{if(x.path!==input.sources[i].path||x.sha256!==input.sources[i].sha256)reject('INVALID_REQUEST');return fields(x,['path','sha256','displayName','status','reason','docId','versionId','active'],8192)}),
        docVersions:result.docVersions.map(x=>({docId:needId(x.docId),versionId:needId(x.versionId)})),warnings:result.warnings??[]}
    },
    async kcRawSource(peer,input,signal){const t=await begin(peer,'ui',signal);checkExpected(t,input);return kcSourceDto(await kcRawSource(t,input))},
    async kcOpenRawSource(peer,input,signal){const t=await begin(peer,'ui',signal);checkExpected(t,input);return kcRawSource(t,input)},
    async kcSource(peer,input,signal){const t=await begin(peer,'ui',signal);checkExpected(t,input);return kcSourceDto(await kcNativeSource(t,input))},
    async kcOpenSource(peer,input,signal){const t=await begin(peer,'ui',signal);checkExpected(t,input);return kcNativeSource(t,input)},
    async kcExport(peer,input,signal){
      const t=await begin(peer,'ui',signal);checkExpected(t,input);nativeSelected(t);fullLibrary(t);await actionAllowed(t,'canManageDocuments')
      if(input.confirmed!==true)reject('INVALID_REQUEST')
      const v=await vaultOf(t),directory=await nativeKc.directory.take({kind:'export-vault',directoryReceiptId:input.directoryReceiptId,...directoryGrant(t)})
      const result=await v.exportKc({authorizedDirectory:directory,folderName:input.folderName,...options(t)})
      try{await validate(t)}catch(e){if(result?.exported===true)return {exported:true,scopeCurrent:false};throw e}
      return kcExportReceipt(result)
    },
    async request(peer,input,signal){const t=await begin(peer,'ui',signal);checkExpected(t,input);checkPinnedTurn(t,input);return read(t,'rpc',input.rpc??input,input.expectedSnapshotId)},
    async graph(peer,input={},signal){const t=await begin(peer,'ui',signal);checkExpected(t,input);return read(t,'graph',{includeRaw:input.includeRaw===true},input.expectedSnapshotId)},
    async evidence(peer,data,signal){
      requireCap('rawRead');const t=await begin(peer,'ui',signal);checkExpected(t,data);checkPinnedTurn(t,data);const v=await vaultOf(t);checkedSnapshot(data.expectedSnapshotId,v.openedSnapshotId)
      await rawGrant(t,data,'human-evidence')
      const e=await v.resolveEvidence({docId:needId(data.docId),versionId:needId(data.versionId),anchorId:needId(data.anchorId),...options(t)})
      await rawGrant(t,data,'human-evidence')
      if(data.expectedSnapshotId!==undefined){checkedSnapshot(data.expectedSnapshotId,(await vaultOf(t)).openedSnapshotId);await validate(t,true)}
      return shapeEvidence(e)
    },
    async openEvidence(peer,data,signal){
      requireCap('rawRead');const t=await begin(peer,'ui',signal);checkExpected(t,data);checkPinnedTurn(t,data);const v=await vaultOf(t);checkedSnapshot(data.expectedSnapshotId,v.openedSnapshotId)
      await rawGrant(t,data,'human-original')
      const e=await v.openEvidence({docId:needId(data.docId),versionId:needId(data.versionId),anchorId:needId(data.anchorId),...options(t)})
      await rawGrant(t,data,'human-original')
      if(data.expectedSnapshotId!==undefined){checkedSnapshot(data.expectedSnapshotId,(await vaultOf(t)).openedSnapshotId);await validate(t,true)}
      return e // trusted core transport bytes, exclusively for the protected native response
    },
    async agentCall(agent,name,args,signal,receipt){
      const t=await begin(agent,'agent',signal);if(receipt?.expected)checkExpected(t,receipt.expected)
      t.kbCandidateWrite=kbCandidateWrites.has(name)
      if(t.kbCandidateWrite&&t.scope.kbReadOnlyTurn===true)reject('KB_READ_TASK_ONLY')
      const v=await vaultOf(t)
      let result
      if(name==='pair_kb_lite_original_skill'){
        nativeSelected(t)
        const item=await nativeKc.readSkill(args.skill,options(t).signal);await validate(t)
        result={id:item.id,path:item.path,sha256:item.sha256,markdown:item.markdown}
      }else if(name==='pair_kb_lite_original_read'){
        nativeSelected(t);fullLibrary(t);const command=args.command,opts=kcOptions(command,args.options??{},false)
        const rawNeeded=kcRawNeeded(command,opts)
        if(rawNeeded){requireCap('rawRead');if(!rawAccepted(t))reject('SOURCE_SCOPE_REQUIRED')}
        const outputLifetime=kcResultLifetime(t);result=publicKcResult(await v.runKcRead({command,options:opts,allowRaw:rawNeeded,expectedSnapshotId:v.openedSnapshotId,...options(t),...outputLifetime}));await validate(t);if(rawNeeded&&(!rawAccepted(t)||outputLifetime.taskSignal.aborted))reject('SOURCE_SCOPE_REQUIRED')
      }else if(name==='pair_kb_lite_original_output_page'){
        nativeSelected(t);fullLibrary(t);requireCap('wikiRead')
        if(typeof v.readKcOutput!=='function')reject('FEATURE_NOT_QUALIFIED')
        checkedSnapshot(needId(args.snapshotId),v.openedSnapshotId)
        const page=await v.readKcOutput({receiptId:needId(args.receiptId),field:args.field,offset:args.offset,maxBytes:args.maxBytes??16384,expectedSha256:args.sha256,expectedSnapshotId:args.snapshotId,ownerTask:ownerTask(t),...options(t)})
        await validate(t);checkedSnapshot(args.snapshotId,(await vaultOf(t)).openedSnapshotId)
        let text=null;try{text=new TextDecoder('utf-8',{fatal:true}).decode(Buffer.from(page.data,'base64'))}catch{}
        result={...page,...(text===null?{textBoundary:'Page bytes split a UTF-8 character or contain non-UTF-8 bytes; use exact base64 or smaller overlapping byte reads.'}:{text})}
      }else if(name==='pair_kb_lite_federated_query'||name==='pair_kb_lite_federated_read'){
        nativeSelected(t);fullLibrary(t);requireCap('wikiRead')
        const fed=nativeKc.federation;if(!fed)reject('FEATURE_NOT_QUALIFIED')
        const snapshotId=v.openedSnapshotId,scope=kcScopeStamp(t)
        const common={scope,snapshotId,taskSignal:t.scope.signal,requestSignal:options(t).signal,guard:async()=>{await validate(t);fullLibrary(t);return (await vaultOf(t)).openedSnapshotId===snapshotId}}
        const grant=await fed.status(common);if(grant.connected!==true)reject('KC_FEDERATION_GRANT_REQUIRED')
        if(name==='pair_kb_lite_federated_query')result=await fed.query({...common,grantId:grant.grantId,query:args.query,limit:args.limit})
        else{const page=await fed.readNote({...common,grantId:grant.grantId,ref:args.ref,offset:args.offset,maxBytes:args.maxBytes});let markdown=null
          try{markdown=new TextDecoder('utf-8',{fatal:true}).decode(Buffer.from(page.data,'base64'))}catch{}
          result={...page,origin:page.ref.origin,markdown,textBoundaryValid:markdown!==null,...(markdown===null?{notice:'This exact byte page crosses an UTF-8 character boundary; use the base64 bytes or adjust the page range before quoting.'}:{})}
          if(markdown!==null){delete result.data;delete result.encoding}}
        await validate(t)
      }else if(name==='pair_kb_lite_wikiskill_context'){
        nativeSelected(t);fullLibrary(t);requireCap('wikiRead')
        const intent=wikiPersistenceIntents.get(t.e)
        if(!intent||intent.id!==args.requestId||intent.phase!=='authoring'||intent.agent!==agent||intent.stamp!==kcScopeStamp(t)||v.openedSnapshotId!==intent.snapshotId)reject('KC_WIKISKILL_PERSISTENCE_GRANT_REQUIRED')
        const source=await v.publishedShareView(options(t)),tree=await readCanonicalTree(source.root,options(t)),files=[]
        for(const path of ['index.md','log.md']){
          const row=tree.files.find(f=>f.path===path);if(!row)reject('KC_FILE_CHANGED')
          // Original stock MCP note read supports up to 1 MiB. Preserve
          // frontmatter/newlines here for the exact append workflow.
          if(row.size>1024*1024)reject('RESULT_TOO_LARGE')
          const bytes=row.bytes??await secureRead(row.sourcePath,row.size)
          if(bytes.length!==row.size||createHash('sha256').update(bytes).digest('hex')!==row.sha)reject('KC_FILE_CHANGED')
          files.push({path,sha256:row.sha,markdown:new TextDecoder('utf-8',{fatal:true}).decode(bytes)})
        }
        await validate(t);if((await vaultOf(t)).openedSnapshotId!==intent.snapshotId)reject('PUBLISHED_VIEW_CHANGED')
        result={requestId:intent.id,snapshotId:intent.snapshotId,files}
      }else if(name==='pair_kb_lite_wikiskill_persist'){
        nativeSelected(t);fullLibrary(t);requireCap('review');await actionAllowed(t,'canManageDocuments')
        const intent=wikiPersistenceIntents.get(t.e)
        if(!intent||intent.id!==args.requestId||intent.phase!=='authoring'||intent.agent!==agent||intent.stamp!==kcScopeStamp(t)||v.openedSnapshotId!==intent.snapshotId||!id(receipt?.callId))reject('KC_WIKISKILL_PERSISTENCE_GRANT_REQUIRED')
        // Claim the explicit one-shot request before any asynchronous staging.
        intent.phase='staging'
        let inputs
        try{
          const still=async()=>{await validate(t);fullLibrary(t);return wikiPersistenceIntents.get(t.e)===intent&&intent.phase==='staging'&&(await vaultOf(t)).openedSnapshotId===intent.snapshotId}
          inputs=await intent.lease.recheck({signal:options(t).signal,guard:still})
          const changes=args.changes
          if(!Array.isArray(changes)||changes.some(x=>!x||typeof x.path!=='string'||typeof x.markdown!=='string'||Object.keys(x).some(k=>!['path','markdown'].includes(k))))reject('INVALID_REQUEST')
          const normalized=changes.map(c=>({path:c.path,markdown:c.markdown}))
          const proof={kind:'native-agent',proposalId:receipt.callId,diagnosisReviewDigest:inputs.diagnosisProof.reviewDigest,changeDigest:createHash('sha256').update(JSON.stringify(normalized,null,2)+'\n').digest('hex')}
          const candidate=await v.prepareWikiSkillPersistence({expectedSnapshotId:intent.snapshotId,ownerTask:ownerTask(t),requestedBy:t.scope.principal,...options(t),
            prepareOriginalCandidate:source=>nativeKc.wikiSkillPersistence({vaultStageRoot:source.sourceRoot,expectedSnapshotId:source.sourceSnapshotId,expectedSnapshotDigest:source.sourceDigest,
              diagnosisProof:inputs.diagnosisProof,evaluationProof:inputs.evaluationProof,evaluationReportBytes:inputs.evaluationReportBytes,selectedEvaluationInputs:inputs.selectedEvaluationInputs,dossierChanges:normalized,dossierProof:proof,
              selectionProof:{selectedProposalIds:intent.lease.selectedProposalIds,selectedProposalsSha256:intent.lease.selectedProposalsSha256,instructionSha256:intent.lease.instructionSha256},
              signal:source.signal,guard:still,verifyCurrentSource:async x=>{if(!await still())return false;const current=await (await vaultOf(t)).publishedShareView({signal:source.signal,guard:still});return current.root===source.sourceRoot&&current.snapshotId===x.snapshotId&&current.sourceDigest===x.snapshotDigest&&x.snapshotId===source.sourceSnapshotId&&x.snapshotDigest===source.sourceDigest},
              verifyReceipts:async binding=>await still()&&binding.dossier.proposalId===proof.proposalId&&binding.dossier.changeDigest===proof.changeDigest&&await inputs.verifyReceipts(binding,{signal:source.signal,guard:still}),
              authorizePersistence:async()=>await still()})})
          if(!await afterCandidate(t,candidate))return {draftCommitted:true,scopeCurrent:false}
          const draftId=needId(candidate.draftId);t.e.drafts.set(draftId,{kind:'kc-native',docVersions:[],agent:null,handoff:'review'});t.e.revision++
          result={...shapeDraft(candidate),...candidateWarnings(candidate)};intent.phase='candidate';intent.draft=result
        }catch(error){intent.phase='failed';throw error}finally{
          // Fresh host-only evaluator copies never return via tool response.
          inputs?.evaluationReportBytes?.fill(0);for(const f of Object.values(inputs?.selectedEvaluationInputs??{}))f.bytes?.fill(0)
        }
      }else if(name==='pair_kb_lite_original_prepare'||name==='pair_kb_lite_skill_draft'){
        nativeSelected(t);fullLibrary(t);requireCap('review');await actionAllowed(t,'canManageDocuments')
        const operation=name==='pair_kb_lite_skill_draft'?{kind:'skill-draft',changes:args.changes}:{kind:'cli',command:args.command,options:kcOptions(args.command,args.options??{},true)}
        if(operation.command==='vault-extract'){requireCap('rawRead');if(!rawAccepted(t))reject('SOURCE_SCOPE_REQUIRED')}
        const rawNeeded=operation.kind==='cli'&&kcRawNeeded(operation.command,operation.options)
        if(rawNeeded){requireCap('rawRead');if(!rawAccepted(t))reject('SOURCE_SCOPE_REQUIRED')}
        const candidate=await v.prepareKcOperation({operation,allowRaw:rawNeeded,ownerTask:ownerTask(t),requestedBy:t.scope.principal,...options(t),...kcResultLifetime(t)})
        if(!await afterCandidate(t,candidate))return {draftCommitted:true,scopeCurrent:false}
        if(candidate?.unchanged===true)return {...fields(candidate,['unchanged','committed','published','baseGeneration','baseSnapshotId'],256),originalResult:publicKcResult(candidate.originalResult)}
        const draftId=needId(candidate.draftId);t.e.drafts.set(draftId,{kind:'kc-native',docVersions:[],agent:null,handoff:'review'});t.e.revision++
        result={...shapeDraft(candidate),originalResult:publicKcResult(candidate.originalResult),...candidateWarnings(candidate)}
      }else if(name.startsWith('kc_')){
        if(!['kc_list_notes','kc_query_vault','kc_read_note','kc_lint_vault','kc_get_graph_summary'].includes(name))reject('READ_SCOPE_ONLY')
        const rpc={jsonrpc:'2.0',id:1,method:'tools/call',params:{name,arguments:args||{}}}
        const observe=taskContext(t)&&id(receipt?.callId)&&id(t.scope.turnId)&&['kc_query_vault','kc_read_note'].includes(name)
        const response=await read(t,'rpc',rpc,undefined,observe?(snapshotId,out)=>{
          const found=pathsFromToolResult(name,args,out.result)
          if(!found.length)return
          observeFocus(t,receipt,snapshotId,found.map(n=>({mark:name==='kc_read_note'?'read':'retrieved',...n})),name==='kc_query_vault'&&out.result.structuredContent.results.length>25)
        }:undefined);result=response.result
      }else if(name==='pair_kb_lite_list_draft_sources'){
        requireCap('rawRead');const d=agentDraft(t,args.draftId,agent);await draftGrant(t,d,'agent-draft')
        result=await v.listDraftSources({draftId:draftOf(t,args.draftId),...options(t)})
      }else if(name==='pair_kb_lite_read_draft_source'){
        requireCap('rawRead');const d=agentDraft(t,args.draftId,agent);if(!d.docVersions.some(x=>x.docId===args.docId&&x.versionId===args.versionId))reject('SOURCE_SCOPE_REQUIRED');await draftGrant(t,d,'agent-draft')
        result=await v.readDraftSource({draftId:draftOf(t,args.draftId),docId:needId(args.docId),versionId:needId(args.versionId),...(args.anchorId===undefined?{}:{anchorId:needId(args.anchorId)}),...(args.offset===undefined?{}:{offset:args.offset}),...(args.limit===undefined?{}:{limit:args.limit}),...options(t)});await draftGrant(t,d,'agent-draft')
      }else if(['pair_kb_lite_process_document','pair_kb_lite_document_output_page','pair_kb_lite_document_output_close'].includes(name)){
        requireCap('rawRead')
        if(receipt?.nativeSource!==true||!nativeKc?.documentProcessor)reject('NATIVE_SOURCE_REQUIRED')
        const draftId=draftOf(t,args.draftId),d=agentDraft(t,draftId,agent)
        if(d.kind!=='compile'||d.externalGrantId)reject('NATIVE_SOURCE_REQUIRED')
        const revalidate=async()=>{await draftGrant(t,d,'agent-draft');await validate(t,true);if(agentDraft(t,draftId,agent)!==d)reject('DRAFT_NOT_IN_SCOPE')}
        await revalidate()
        if(name==='pair_kb_lite_process_document'){
          const r={docId:needId(args.docId),versionId:needId(args.versionId)}
          if(!d.docVersions.some(x=>x.docId===r.docId&&x.versionId===r.versionId))reject('SOURCE_SCOPE_REQUIRED')
          result=await v.processDraftDocumentArtifact({draftId,...r,expectedSourceSha256:args.expectedSourceSha256,...kcResultLifetime(t),...options(t),guard:async()=>{await revalidate();return true},
            verifyArtifact:({source,bytes,signal,guard})=>nativeKc.documentProcessor.process({source,bytes,processor:'pair-document-v1',options:args.options??{},signal,guard:async()=>{await revalidate();return await guard()===true}})})
        }else{
          const argsPinned={draftId,receiptId:needId(args.receiptId),ownerTask:ownerTask(t),expectedSnapshotId:needId(args.expectedSnapshotId),...options(t),guard:async()=>{await revalidate();return true}}
          checkedSnapshot(argsPinned.expectedSnapshotId,v.openedSnapshotId)
          if(name==='pair_kb_lite_document_output_close')result=await v.disposeKcOutput(argsPinned)
          else{
            result=await v.readKcOutput({...argsPinned,field:args.field,expectedSha256:args.expectedSha256,offset:args.offset,maxBytes:args.maxBytes})
            if(['manifest','markdown'].includes(args.field))try{result={...result,text:new TextDecoder('utf-8',{fatal:true}).decode(Buffer.from(result.data,'base64'))}}catch{}
          }
        }
        await revalidate()
      }else if(name==='pair_kb_lite_open_draft_original'||name==='pair_kb_lite_extract_draft_source'){
        // Whole-file native view/extraction is an explicit choice by the bound
        // compile Agent only. Do not expose a filesystem root, raw bytes, or tool
        // to the external read/build MCP connector.
        requireCap('rawRead')
        if(receipt?.nativeSource!==true)reject('NATIVE_SOURCE_REQUIRED')
        const draftId=draftOf(t,args.draftId),d=agentDraft(t,draftId,agent)
        if(d.kind!=='compile'||d.externalGrantId)reject('NATIVE_SOURCE_REQUIRED')
        const r={docId:needId(args.docId),versionId:needId(args.versionId)}
        if(!d.docVersions.some(x=>x.docId===r.docId&&x.versionId===r.versionId))reject('SOURCE_SCOPE_REQUIRED')
        const revalidate=async()=>{await draftGrant(t,d,'agent-draft');await validate(t,true);if(agentDraft(t,draftId,agent)!==d)reject('DRAFT_NOT_IN_SCOPE')}
        await revalidate()
        if(name==='pair_kb_lite_extract_draft_source'){
          if(typeof v.extractDraftSource!=='function')reject('DRAFT_EXTRACTION_UNAVAILABLE')
          const extracted=await v.extractDraftSource({draftId,...r,...(args.offset===undefined?{}:{offset:args.offset}),...(args.limit===undefined?{}:{limit:args.limit}),...options(t),guard:async()=>{await revalidate();return true}})
          await revalidate()
          if(extracted?.mode!=='invoked'||extracted.docId!==r.docId||extracted.versionId!==r.versionId||typeof extracted.markdown!=='string'||extracted.markdown.length>64000||!/^([a-f0-9]{64})$/.test(extracted.sourceSha256??'')||!/^([a-f0-9]{64})$/.test(extracted.extractionSha256??''))reject('DRAFT_EXTRACTION_UNAVAILABLE')
          result={...fields(extracted,['docId','versionId','displayName','sourceSha256','sourceSize','mode','extractorRevision','extractionSha256','cachedExtractSha256','verifiedAnchorCount','anchorScope','invokedAnchorCount','citationAnchorId','cachedProjection','invokedAnchorsRegistered','visualCoverageIsTransient','offset','nextOffset','truncated'],256),markdown:extracted.markdown,nextOffset:Number.isSafeInteger(extracted.nextOffset)?extracted.nextOffset:null,coverage:coverage(extracted.coverage),...(extracted.visualCoverage?{visualCoverage:visualCoverage(extracted.visualCoverage)}:{})}
        }else{
          const original=receipt.original
          if(typeof original?.preflight!=='function'||typeof original?.attach!=='function'||typeof v.readDraftOriginal!=='function')reject('NATIVE_SOURCE_REQUIRED')
          await original.preflight({signal:options(t).signal});await revalidate()
          const read=await v.readDraftOriginal({draftId,...r,...options(t),guard:async()=>{await revalidate();return true}})
          await revalidate()
          const e=shapeEvidence(read?.evidence),bytes=read?.bytes,sourceSize=read?.evidence?.sourceSize
          if(e.docId!==r.docId||e.versionId!==r.versionId||e.anchorId!=='file'||e.locatorType!=='file'||!/^([a-f0-9]{64})$/.test(e.sourceSha256??'')||!(bytes instanceof Uint8Array)||bytes.byteLength>maxFileBytes||sourceSize!==bytes.byteLength||createHash('sha256').update(bytes).digest('hex')!==e.sourceSha256)reject('ORIGINAL_CHANGED')
          if(typeof read.mime!=='string'||read.mime.length>120||!e.displayName||!(kcEnabled?nativeSupported:supported).has(e.displayName.slice(e.displayName.lastIndexOf('.')).toLowerCase())||/[\\/\x00-\x1f]/.test(e.displayName))reject('ORIGINAL_CHANGED')
          result=await original.attach({evidence:{...e,sourceSize,mime:read.mime},bytes,revalidate,signal:options(t).signal});await revalidate()
        }
      }else if(name==='pair_kb_lite_read_draft_image'){
        // Native-only tool; external MCP and UI never receive original visual bytes or private paths.
        requireCap('rawRead');const visual=receipt?.visual
        if(typeof visual?.preflight!=='function'||typeof visual?.render!=='function')reject('NATIVE_VISION_REQUIRED')
        const draftId=draftOf(t,args.draftId),d=agentDraft(t,draftId,agent)
        if(d.kind!=='compile'||d.externalGrantId)reject('NATIVE_VISION_REQUIRED')
        const sourceRef={docId:needId(args.docId),versionId:needId(args.versionId),anchorId:needId(args.anchorId)}
        if(!d.docVersions.some(x=>x.docId===sourceRef.docId&&x.versionId===sourceRef.versionId))reject('SOURCE_SCOPE_REQUIRED')
        const revalidate=async()=>{await draftGrant(t,d,'agent-draft');await validate(t,true);if(agentDraft(t,draftId,agent)!==d)reject('DRAFT_NOT_IN_SCOPE')}
        await revalidate()
        // Refuse a text-only/unknown model before reading an asset or rendering a document.
        await visual.preflight({signal:options(t).signal})
        await revalidate()
        const listSources=await v.listDraftSources({draftId,...options(t)})
        const chosen=listSources.find(x=>x.docId===sourceRef.docId&&x.versionId===sourceRef.versionId)
        const item=chosen?.anchors?.find(a=>a.anchorId===sourceRef.anchorId)
        if(!chosen||!item?.visual||!['pptx-image','pdf-page'].includes(item.locatorType)||item.locatorQuality!=='exact'||!/^([a-f0-9]{64})$/.test(chosen.sourceSha256??''))reject('VISUAL_SOURCE_NOT_AVAILABLE')
        const evidence=shapeEvidence({...item,...sourceRef,displayName:chosen.displayName,sourceSha256:chosen.sourceSha256,sourceKind:chosen.sourceKind})
        const embedded=evidence.visual.kind==='embedded-image'
        const page=evidence.visual.kind==='document-page'&&evidence.locatorType==='pdf-page'?evidence.visual.page:null
        if(embedded){
          // Core sealed the admitted asset; actual native attachment limits are
          // checked by the renderer before reading bytes, not by a second fixed limit.
          const a=evidence.asset
          if(!a||evidence.locatorType!=='pptx-image'||!['image/png','image/jpeg','image/webp','image/gif'].includes(a.mime)||!/^([a-f0-9]{64})$/.test(a.sha256??'')||a.assetId!=='asset-'+a.sha256||!Number.isSafeInteger(a.size)||a.size<1||![a.width,a.height].every(n=>Number.isSafeInteger(n)&&n>0)||((a.animated!==undefined||a.framePolicy!==undefined)&&(typeof a.animated!=='boolean'||a.framePolicy!=='first-frame')))reject('VISUAL_SOURCE_NOT_AVAILABLE')
        }else if(!Number.isSafeInteger(page)||page<1||page!==evidence.locator.page||!Number.isSafeInteger(chosen.sourceSize)||chosen.sourceSize<1||chosen.sourceSize>maxFileBytes)reject('VISUAL_SOURCE_NOT_AVAILABLE')
        // The office provider requests the exact authorized immutable PDF version only after
        // its native queue admits a bounded one-page render; no buffered PDF is enqueued.
        let started=false,loaded=false
        const load=async (signal=options(t).signal,maxBytes=maxFileBytes)=>{
          if(started)reject('VISUAL_SOURCE_CHANGED');started=true
          const combined=AbortSignal.any([options(t).signal,signal]);combined.throwIfAborted();await revalidate()
          const read=await v.readDraftVisual({draftId,...sourceRef,...options(t),signal:combined,guard:async()=>{combined.throwIfAborted();await revalidate();return true}})
          await revalidate();combined.throwIfAborted()
          const returned=shapeEvidence(read?.evidence),bytes=read?.bytes
          if(!Buffer.isBuffer(bytes)&&!(bytes instanceof Uint8Array))reject('VISUAL_SOURCE_CHANGED')
          if(JSON.stringify(anchor(returned))!==JSON.stringify(anchor(evidence))||returned.docId!==evidence.docId||returned.versionId!==evidence.versionId||returned.sourceSha256!==evidence.sourceSha256||bytes.byteLength>maxBytes||bytes.byteLength<1)reject('VISUAL_SOURCE_CHANGED')
          const contentSha=createHash('sha256').update(bytes).digest('hex')
          if(embedded?(read.mime!==evidence.asset.mime||contentSha!==evidence.asset.sha256||bytes.byteLength!==evidence.asset.size):
             (read.mime!=='application/pdf'||read.render?.page!==page||contentSha!==evidence.sourceSha256||bytes.byteLength!==chosen.sourceSize))reject('VISUAL_SOURCE_CHANGED')
          loaded=true;return {bytes,mime:read.mime}
        }
        await revalidate();result=await visual.render({evidence,sourceSize:chosen.sourceSize,page,load,revalidate,signal:options(t).signal});await revalidate();if(!loaded)reject('VISUAL_SOURCE_CHANGED')
      }else if(name==='pair_kb_lite_submit_draft'){
        requireCap('review');const d=agentDraft(t,args.draftId,agent);await draftGrant(t,d,'agent-draft')
        if(!Array.isArray(args.pages)||args.pages.length>128)reject('INVALID_DRAFT_PAGES')
        const pages=args.pages.map(p=>({path:p.path,markdown:p.markdown}))
        const deletePaths=args.deletePaths===undefined?[]:list(args.deletePaths,128).map(p=>{if(typeof p!=='string'||p.length>240)reject('INVALID_DRAFT_PAGES');return p})
        if(Buffer.byteLength(JSON.stringify(pages))>2*1024*1024)reject('DRAFT_TOO_LARGE')
        const pinnedVaultId=t.e.vaultId
        const submitted=await withVaultPrewriteRetry(t,()=>v.submitDraft({draftId:draftOf(t,args.draftId),pages,deletePaths,...options(t,()=>draftGrant(t,d,'agent-draft'))}))
        if(submitted.draftCommitted===true)markShared(t,pinnedVaultId)
        if(!await afterCandidate(t,submitted))return {draftCommitted:true,scopeCurrent:false}
        result={...shapeDraft(submitted),...candidateWarnings(submitted)};t.e.revision++
      }else if(name==='pair_kb_lite_evidence'){
        requireCap('rawRead');await rawGrant(t,args,'agent-evidence')
        result=shapeEvidence(await v.resolveEvidence({docId:needId(args.docId),versionId:needId(args.versionId),anchorId:needId(args.anchorId),...options(t)}));await rawGrant(t,args,'agent-evidence')
        if(taskContext(t)&&id(receipt?.callId)&&id(t.scope.turnId)){
          const view=await v.publishedView(options(t));await validate(t,true)
          if(v.openedSnapshotId!==undefined)checkedSnapshot(v.openedSnapshotId,view.snapshotId)
          const exactSource=result.docId===args.docId&&result.versionId===args.versionId&&result.anchorId===args.anchorId&&/^[a-f0-9]{64}$/.test(result.sourceSha256??'')
          if(!exactSource)reject('EVIDENCE_NOT_AVAILABLE')
          if(result.anchorId!=='file'&&result.locatorType&&result.locatorType!=='file'&&result.locatorQuality&&result.locatorQuality!=='file-level'&&result.snippet.trim())
            observeFocus(t,receipt,view.snapshotId,[{mark:'read',ref:ref(result),label:result.displayName,displayName:result.displayName}])
          if(nativeCitations&&receipt.nativeExecution){const citationCandidateId=nativeCitations.candidate({authority:t.scope,agent,vaultId:t.e.vaultId,snapshotId:view.snapshotId,selectionEpoch:t.e.epoch,result,execution:receipt.nativeExecution});if(citationCandidateId)result={...result,citationCandidateId}}
        }
      }else if(name==='pair_kb_lite_attach_evidence'){
        if(!nativeCitations||!receipt?.nativeExecution||!p1.context)reject('CITATION_NOT_VERIFIED')
        const view=await v.publishedView(options(t));await validate(t,true)
        const attachmentReceiptId=nativeCitations.choose({authority:t.scope,agent,vaultId:t.e.vaultId,snapshotId:view.snapshotId,selectionEpoch:t.e.epoch,candidateIds:args.candidateIds,execution:receipt.nativeExecution})
        result={attachmentReceiptId,attachedAfterCompletedAnswer:true}
      }else reject('TOOL_NOT_AVAILABLE')
      await validate(t);return result
    },
    async recordCitation(agent,proof,signal){
      needP1('context');const t=await begin(agent,'agent',signal),v=await vaultOf(t)
      if(typeof verifyCitation!=='function'||!t.scope.turnId)reject('CITATION_NOT_VERIFIED')
      const cite=await verifyCitation({authority:t.scope,agent,proof,signal:options(t).signal});await validate(t,true)
      if(!cite||cite.turnId!==t.scope.turnId||!id(cite.callId))reject('CITATION_NOT_VERIFIED')
      if(nativeCitations){
        if(cite.vaultId!==t.e.vaultId||cite.selectionEpoch!==t.e.epoch||!id(cite.snapshotId)||!id(cite.answerMessageId)||!Number.isSafeInteger(cite.answerSeq)||cite.answerSeq<0||
          !Array.isArray(cite.refs)||cite.refs.length<1||cite.refs.length>12)reject('CITATION_NOT_VERIFIED')
        const view=await v.publishedView(options(t));if(view.snapshotId!==cite.snapshotId)reject('PUBLISHED_VIEW_CHANGED')
        const sources=[]
        for(const source of cite.refs){
          await rawGrant(t,source,'agent-evidence')
          const actual=shapeEvidence(await v.resolveEvidence({...ref(source),...options(t)}))
          if(actual.sourceSha256!==source.sourceSha256||actual.locatorQuality!=='exact'||actual.anchorId==='file')reject('CITATION_NOT_VERIFIED')
          await rawGrant(t,source,'agent-evidence')
          const {snippet,...metadata}=actual;sources.push(metadata)
        }
        if((await v.publishedView(options(t))).snapshotId!==view.snapshotId)reject('PUBLISHED_VIEW_CHANGED')
        await validate(t,true)
        focusView(t,view.snapshotId)
        for(const source of sources)focusRecord(t,{mark:'cited',callId:cite.callId,ref:ref(source),label:source.displayName,displayName:source.displayName})
        t.e.citationAttachment={turnId:cite.turnId,answerMessageId:cite.answerMessageId,answerSeq:cite.answerSeq,vaultId:cite.vaultId,snapshotId:cite.snapshotId,selectionEpoch:cite.selectionEpoch,refs:sources}
        t.e.revision++;t.e.hint?.notify()
        return {accepted:true}
      }
      if(cite.ref){await rawGrant(t,cite.ref,'agent-evidence');await v.resolveEvidence({...cite.ref,...options(t)})};const view=await v.publishedView(options(t));const refs=await noteRefs(t,v,view);await validate(t,true);if(cite.notePath&&!refs.some(n=>n.path===cite.notePath))reject('NOTE_OUTSIDE_SCOPE');focusView(t,view.snapshotId);focusRecord(t,{mark:'cited',callId:cite.callId,path:cite.notePath,ref:cite.ref,label:cite.label});if(cite.notePath&&cite.ref)focusRecord(t,{mark:'cited',callId:cite.callId,ref:cite.ref,label:cite.label});await validate(t,true);return {accepted:true}
    },
    async close(){if(closed)return;closed=true;lifetime.abort();const old=[...sessions.values()];sessions.clear();const stopping=Promise.allSettled([...old.map(retire),...jobs,...tasks,...retiring]);await raceAuth(()=>stopping,AbortSignal.timeout(10000)).catch(()=>reject('LITE_CLOSE_PENDING'))},
    updateIdle(){return !uncertainCleanup&&sessions.size===0&&jobs.size===0&&tasks.size===0&&retiring.size===0&&streams.size===0},
    diagnostics(){return {scopes:sessions.size,readers:[...sessions.values()].filter(x=>x.reader).length,agentHandoffs:jobs.size}}
  }
  const exposed={}
  for(const [name,fn] of Object.entries(api)){
    if(['close','diagnostics','updateIdle'].includes(name)){exposed[name]=fn;continue}
    if(name==='contextHints'){
      exposed[name]=async function*(...args){
        if(closed||!updateAdmission())reject('SCOPE_REQUIRED')
        const operation=startUpdateOperation(),stream={};streams.add(stream)
        const source=fn(...args)
        try{for(;;){const step=await operation.run(()=>source.next());if(step.done)return;yield step.value}}
        finally{try{await operation.run(()=>source.return())}finally{streams.delete(stream);operation.close()}}
      }
      continue
    }
    exposed[name]=(...args)=>{if(closed||!updateAdmission())return Promise.reject(new Fault('SCOPE_REQUIRED'));const p=runUpdateAdmitted(()=>Promise.resolve().then(()=>fn(...args)));tasks.add(p);return p.finally(()=>tasks.delete(p))}
  }
  return Object.freeze(exposed)
}
