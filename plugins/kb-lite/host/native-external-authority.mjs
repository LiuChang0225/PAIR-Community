// Additive decorator for the actual native personal owner/task authority.
// No synthetic Session, no browser-supplied actor identity, no second KB state.
import {randomUUID} from 'node:crypto'
import {isAbsolute} from 'node:path'
import {Fault} from './bridge.mjs'
import {offerExternalMcpConnection} from './external-connector.mjs'
import {nativeStorageUnavailableReason} from './native-qualification.mjs'
import {isWindowsBoundExternalOffer} from './win-external-connector.mjs'

const deny=code=>{throw new Fault(code)}
const id=x=>typeof x==='string'&&/^[A-Za-z0-9][A-Za-z0-9_.:-]{0,127}$/.test(x)
const object=x=>!!x&&typeof x==='object'&&!Array.isArray(x)
const scopeKeys=['projectId','taskId','sessionId','grantGeneration','selectionEpoch']
const key=r=>JSON.stringify([r.docId,r.versionId])
const readRights=Object.freeze({read:true,evidence:true,draft:false,prepare:false,import:false})
const buildRights=Object.freeze({read:true,evidence:true,draft:true,prepare:true,import:false})
const buildTools=new Set(['pair_kb_lite_prepare_draft','pair_kb_lite_list_draft_sources','pair_kb_lite_read_draft_source','pair_kb_lite_submit_draft'])
const permitted=new Set(['initialize','ping','tools/list','resources/list','resources/read','pair_kb_lite_scope','kc_list_notes','kc_query_vault','kc_read_note','kc_lint_vault','kc_get_graph_summary','pair_kb_lite_evidence'])
function docSet(input){
  if(!Array.isArray(input)||input.length<1||input.length>64)deny('EXTERNAL_DOCUMENT_SELECTION_REQUIRED')
  const seen=new Set(),rows=[]
  for(const r of input){
    if(!object(r)||Object.keys(r).some(k=>!['docId','versionId'].includes(k))||!id(r.docId)||!id(r.versionId)||seen.has(key(r)))deny('EXTERNAL_DOCUMENT_SELECTION_REQUIRED')
    seen.add(key(r));rows.push(Object.freeze({docId:r.docId,versionId:r.versionId}))
  }
  return Object.freeze(rows)
}
function equalDocs(a,b){return a.length===b.length&&a.every(x=>b.some(y=>key(y)===key(x)))}
function sameDocs(a,b){try{return equalDocs(docSet(a),b)}catch{return false}}
function sameStamp(a,b){return object(a)&&object(b)&&a.surface!=='library-manager'&&b.surface!=='library-manager'&&scopeKeys.every(k=>a[k]===b[k])}
function stamp(x){
  if(!object(x)||x.surface==='library-manager'||!scopeKeys.slice(0,4).every(k=>id(x[k]))||!Number.isSafeInteger(x.selectionEpoch)||x.selectionEpoch<0)deny('EXTERNAL_SCOPE_REQUIRED')
  return Object.freeze(Object.fromEntries(scopeKeys.map(k=>[k,x[k]])))
}
function nativeTask(x){return !!x&&x.surface!=='library-manager'&&[x.principal,x.project,x.session,x.task,x.grantGeneration].every(id)&&x.signal instanceof AbortSignal&&!x.signal.aborted}
function sameNative(a,b){return nativeTask(a)&&nativeTask(b)&&['principal','project','session','task','grantGeneration','signal'].every(k=>a[k]===b[k])}
function sameRights(x,rights){return object(x)&&Object.keys(x).length===Object.keys(rights).length&&Object.keys(rights).every(k=>x[k]===rights[k])}
function hasRef(rows,r){return rows.some(x=>x.docId===r.docId&&x.versionId===r.versionId)}
function inputChoice(x){
  if(!object(x)||Object.keys(x).some(k=>!['confirmed','purpose','ifScope','expectedVaultId','expectedSnapshotId','expectedTemplateId','expectedTemplateVersion','docVersions'].includes(k))||
      x.confirmed!==true||x.purpose!==undefined&&!['read','build'].includes(x.purpose)||!id(x.expectedVaultId)||!id(x.expectedSnapshotId))deny('EXTERNAL_CONFIRMATION_REQUIRED')
  const purpose=x.purpose??'read'
  // Build is a separate opt-in, never inferred from the current selected source or template.
  if(purpose==='read'&&(Object.hasOwn(x,'expectedTemplateId')||Object.hasOwn(x,'expectedTemplateVersion')))deny('EXTERNAL_CONFIRMATION_REQUIRED')
  if(purpose==='build'&&(!id(x.expectedTemplateId)||!Number.isSafeInteger(x.expectedTemplateVersion)||x.expectedTemplateVersion<1))deny('EXTERNAL_CONFIRMATION_REQUIRED')
  return Object.freeze({purpose,scope:stamp(x.ifScope),vaultId:x.expectedVaultId,snapshotId:x.expectedSnapshotId,docVersions:docSet(x.docVersions),
    ...(purpose==='build'?{template:Object.freeze({templateId:x.expectedTemplateId,version:x.expectedTemplateVersion})}:{})})
}
function verifyState(state,native,choice){
  if(!nativeTask(native)||!state?.scope||state.scope.surface==='library-manager'||state.scope.projectId!==native.project||
      state.scope.taskId!==native.task||state.scope.sessionId!==native.session||state.scope.grantGeneration!==native.grantGeneration||
      !sameStamp(state.scope,choice.scope)||state.selectedVaultId!==choice.vaultId||state.vault?.snapshotId!==choice.snapshotId||
      state.selectionMode!=='documents'||!sameDocs(state.effectiveDocVersions,choice.docVersions)||
      state.capabilities?.readSupported!==true||state.capabilities?.rawRead!==true||
      choice.purpose==='build'&&(state.capabilities?.canApprove!==true||state.vault?.template?.templateId!==choice.template.templateId||state.vault?.template?.version!==choice.template.version)||
      !choice.docVersions.every(r=>state.vault?.documents?.some(d=>d.docId===r.docId&&d.archived!==true&&d.versions?.some(v=>v.versionId===r.versionId))))deny('EXTERNAL_SCOPE_MISMATCH')
}
const boundedSignal=(a,b)=>AbortSignal.any([a,...(b instanceof AbortSignal?[b]:[])])

/** Trusted profile composition only; qualified defaults false. Production
 * composition enables only a genuinely admitted local product. Windows
 * requires the actual live launcher context, not a flag or descriptor. A test may
 * inject an offer transport in an isolated fixture; HTTP/model never can.
 */
export function createNativeExternalAuthority(base,{qualified=false,buildQualified=false,windowsAdmission=null,offerConnection=offerExternalMcpConnection,grantTtlMs=15*60*1000,monitorMs=1000}={}){
  for(const method of ['status','resolveUiScope','resolveAgentScope','authorizeSourceRead','close'])
    if(typeof base?.[method]!=='function')deny('NATIVE_EXTERNAL_AUTHORITY_REQUIRED')
  if(typeof offerConnection!=='function'||!Number.isSafeInteger(grantTtlMs)||grantTtlMs<1000||grantTtlMs>30*60*1000||!Number.isSafeInteger(monitorMs)||monitorMs<100||monitorMs>5000)deny('NATIVE_EXTERNAL_AUTHORITY_REQUIRED')
  const supportedNow=()=>qualified===true&&(['darwin','linux'].includes(process.platform)||process.platform==='win32'&&!nativeStorageUnavailableReason(windowsAdmission)&&isWindowsBoundExternalOffer(offerConnection))
  const buildSupportedNow=()=>supportedNow()&&buildQualified===true
  const records=new Map(),byActor=new WeakMap(),knownActors=new WeakSet(),last=new WeakMap()
  let uncertainCleanup=false
  let closed=false,closing=null

  const ownerPeer=peer=>typeof base.ownerForActor==='function'?base.ownerForActor(peer):peer
  function actual(peer){
    try{const x=base.resolveUiScope(peer);return nativeTask(x)?x:null}catch{return null}
  }
  function alive(r){
    const current=actual(r.peer)
    if(!supportedNow()||closed||r.retired||r.controller.signal.aborted||records.get(r.owner)!==r||Date.now()>=r.expiresAt||!sameNative(current,r.native))return null
    return current // same base task lease/signal; not a new native session.
  }
  function retire(r,reason){
    if(!r)return Promise.resolve(null)
    if(r.retirement)return r.retirement
    // Status/actor lookup or the polling monitor may observe TTL expiry before
    // the timer fires. Report the same disposition regardless of observer order.
    if(reason==='scope-ended'&&Date.now()>=r.expiresAt)reason='expired'
    r.retired=true;r.status='closing';r.reason=reason
    clearTimeout(r.expiry);clearTimeout(r.monitor);r.native.signal.removeEventListener('abort',r.onBaseAbort)
    if(r.actor)byActor.delete(r.actor)
    r.controller.abort()
    // Keep the record reserved until actual dedicated connection/worker
    // cleanup completes. A new invitation cannot race old admitted work.
    r.retirement=(async()=>{
      let result=r.exitResult??null,cleanupOk=true
      try{
        const connection=r.connection??(r.offerPromise?await r.offerPromise.catch(()=>null):null)
        if(connection){await connection.close();result=await connection.exited}
      }catch{cleanupOk=false}
      if(result?.cleanupOk===false)cleanupOk=false
      if(!cleanupOk)uncertainCleanup=true
      const receipt={grantId:r.grantId,status:reason,accepted:r.accepted===true||result?.accepted===true,cleanupOk,closedAt:Date.now()}
      if(records.get(r.owner)===r)records.delete(r.owner)
      last.set(r.owner,{native:r.native,receipt})
      r.connection=null;r.offerPromise=null;r.service=null;r.actor=null
      return receipt
    })()
    return r.retirement
  }
  function getRecord(actor){
    const r=byActor.get(actor)
    if(!r)return null
    if(!alive(r)){void retire(r,'scope-ended');return null}
    return r
  }
  async function monitor(r){
    if(!alive(r)){void retire(r,Date.now()>=r.expiresAt?'expired':'scope-ended');return}
    try{
      const s=await r.service.scope(r.peer,r.controller.signal)
      if(!alive(r)||!sameStamp(s.scope,r.choice.scope)||s.selectedVaultId!==r.choice.vaultId)deny('EXTERNAL_SCOPE_MISMATCH')
      // Small scope stamp each time; full metadata only after revision changes
      // or periodically for a change committed from a different native view.
      if(s.sequence!==r.lastSequence||Date.now()-r.lastFull>=10000){
        const state=await r.service.state(r.peer,r.controller.signal)
        verifyState(state,alive(r),r.choice)
        r.lastSequence=state.sequence;r.lastFull=Date.now()
      }
    }catch{if(!r.retired)void retire(r,'scope-ended');return}
    if(!r.retired){r.monitor=setTimeout(()=>{void monitor(r)},monitorMs);r.monitor.unref()}
  }
  async function validateGrant(r,p){
    if(!alive(r)||p?.signal?.aborted||p?.grantId!==r.grantId||p?.principal!==r.native.principal||p?.peer!==r.peer||p?.agent!==r.actor||
      p?.vaultId!==r.choice.vaultId||p?.snapshotId!==r.choice.snapshotId||p?.expiresAt!==r.expiresAt||!sameStamp(p?.scope,r.choice.scope)||
      !sameDocs(p?.docVersions,r.choice.docVersions)||!sameRights(p?.rights,r.rights)||!(permitted.has(p?.toolName)||r.choice.purpose==='build'&&buildTools.has(p?.toolName))||!['before','after','notification'].includes(p?.phase))return false
    if(p.toolName==='pair_kb_lite_evidence'&&(!id(p.anchorId)||!hasRef(r.choice.docVersions,p)))return false
    if(r.choice.purpose==='build'){
      if(p.toolName==='pair_kb_lite_prepare_draft'&&!sameDocs(p.prepareDocVersions,r.choice.docVersions))return false
      if(buildTools.has(p.toolName)&&p.toolName!=='pair_kb_lite_prepare_draft'&&(!r.prepareAdmitted||!id(p.draftId)))return false
      if(p.toolName==='pair_kb_lite_read_draft_source'&&(!hasRef(r.choice.docVersions,p)||p.anchorId!==undefined&&!id(p.anchorId)))return false
      // Build must remain on the selected authorized *current template version*
      // as well as the approved snapshot. A stale receipt never follows a replacement.
      try{const state=await r.service.state(r.peer,boundedSignal(r.controller.signal,p.signal));verifyState(state,alive(r),r.choice)}catch{return false}
      if(!alive(r)||p.signal?.aborted)return false
      if(p.toolName==='pair_kb_lite_prepare_draft'&&p.phase==='before')r.prepareAdmitted=true
    }
    // The connector's own initial invitation preflight happens before
    // connection exists. A later real initialize call acknowledges claim.
    if(r.connection&&p.toolName==='initialize'&&p.phase==='before'){r.accepted=true;r.status='claimed'}
    return true
  }
  async function buildGrant(input,r){
    if(!alive(r)||r.choice.purpose!=='build'||!r.prepareAdmitted||input?.signal?.aborted||input?.peer!==r.peer||input.agent!==r.actor||input.grantId!==r.grantId||
        !sameNative(input.authority,r.native)||input.vaultId!==r.choice.vaultId||input.selectionEpoch!==r.choice.scope.selectionEpoch||!sameDocs(input.docVersions,r.choice.docVersions))return false
    // The trusted existing prepareExternalDraft and every draft tool invoke
    // this again, including the Core's serialized pre-commit validation. The
    // exact selected template/snapshot is not supplied by the external Agent.
    try{const state=await r.service.state(r.peer,boundedSignal(r.controller.signal,input.signal));verifyState(state,alive(r),r.choice)}catch{return false}
    return !!alive(r)&&!input.signal?.aborted
  }
  async function issueExternalConnection(peer,input,service,requestSignal){
    if(!supportedNow()||closed)deny('EXTERNAL_CONNECTOR_UNQUALIFIED')
    const choice=inputChoice(input),native=actual(peer)
    if(choice.purpose==='build'&&!buildSupportedNow())deny('EXTERNAL_BUILD_UNQUALIFIED')
    if(choice.purpose==='build'&&typeof service?.prepareExternalDraft!=='function')deny('EXTERNAL_BUILD_UNQUALIFIED')
    if(!native||requestSignal?.aborted||!service||typeof service.state!=='function'||typeof service.scope!=='function'||typeof service.agentCall!=='function')deny('EXTERNAL_SCOPE_REQUIRED')
    const owner=ownerPeer(peer)
    if(records.has(owner))deny('EXTERNAL_CONNECTION_ACTIVE')
    // Reserve per actual owner Peer synchronously before the first await.
    const controller=new AbortController(),r={owner,peer,native,choice,service,controller,grantId:randomUUID(),expiresAt:Date.now()+grantTtlMs,actor:null,status:'preparing',accepted:false,retired:false,connection:null,offerPromise:null,rights:choice.purpose==='build'?buildRights:readRights,prepareAdmitted:false}
    records.set(owner,r)
    r.onBaseAbort=()=>{void retire(r,'scope-ended')};native.signal.addEventListener('abort',r.onBaseAbort,{once:true})
    const onRequest=()=>{void retire(r,'cancelled')}
    requestSignal?.addEventListener('abort',onRequest,{once:true})
    r.expiry=setTimeout(()=>{void retire(r,'expired')},grantTtlMs);r.expiry.unref()
    try{
      if(!alive(r)||requestSignal?.aborted)deny('EXTERNAL_SCOPE_REQUIRED')
      const state=await service.state(peer,boundedSignal(controller.signal,requestSignal))
      verifyState(state,alive(r),choice)
      if(requestSignal?.aborted)deny('EXTERNAL_SCOPE_REQUIRED')
      r.lastSequence=state.sequence;r.lastFull=Date.now()
      r.actor=Object.freeze(Object.create(null));knownActors.add(r.actor);byActor.set(r.actor,r)
      const grant=Object.freeze({grantId:r.grantId,principal:native.principal,scope:choice.scope,vaultId:choice.vaultId,snapshotId:choice.snapshotId,
        docVersions:choice.docVersions,rights:r.rights,...(choice.purpose==='build'?{prepareDocVersions:choice.docVersions}:{}),signal:controller.signal,expiresAt:r.expiresAt})
      r.offerPromise=Promise.resolve().then(()=>offerConnection({service,peer,agent:r.actor,grant,validateGrant:p=>validateGrant(r,p)}))
      const offered=await r.offerPromise
      r.connection=offered
      if(!offered||typeof offered.close!=='function'||!offered.exited||typeof offered.exited.then!=='function'||
          !isAbsolute(offered.descriptorPath??'')||!Number.isSafeInteger(offered.claimBy)||offered.claimBy<=Date.now()||
          !object(offered.commandConfig)||!isAbsolute(offered.commandConfig.command??'')||!Array.isArray(offered.commandConfig.args)||
          offered.commandConfig.args.length!==2||!isAbsolute(offered.commandConfig.args[0]??'')||offered.commandConfig.args[1]!==offered.descriptorPath)deny('EXTERNAL_CONNECTOR_FAILED')
      void offered.exited.then(result=>{r.exitResult=result;return retire(r,'closed')},()=>retire(r,'failed'))
      const current=await service.state(peer,boundedSignal(controller.signal,requestSignal))
      verifyState(current,alive(r),choice)
      if(requestSignal?.aborted||r.retired)deny('EXTERNAL_SCOPE_REQUIRED')
      r.status='offered';r.lastSequence=current.sequence;r.lastFull=Date.now()
      r.monitor=setTimeout(()=>{void monitor(r)},monitorMs);r.monitor.unref()
      // Only the explicitly requested user command; never descriptor contents,
      // token, profile paths, provider keys, external actor or authority.
      return {grantId:r.grantId,status:r.status,purpose:choice.purpose,accepted:false,claimBy:offered.claimBy,expiresAt:r.expiresAt,
        commandConfig:{command:offered.commandConfig.command,args:[...offered.commandConfig.args]}}
    }catch(e){await retire(r,r.reason??'failed');throw e}
    finally{requestSignal?.removeEventListener('abort',onRequest)}
  }
  function statusExternal(peer){
    const owner=ownerPeer(peer);base.status(owner) // actual owner, exact task actor.
    const native=actual(peer),r=records.get(owner)
    if(r&&!alive(r)&&!r.retired)void retire(r,'scope-ended')
    const current=r&&native&&sameNative(native,r.native)?r:null,prior=last.get(owner)
    return {supported:supportedNow(),buildSupported:buildSupportedNow(),taskBound:!!native,active:current?{grantId:current.grantId,status:current.status,accepted:current.accepted,purpose:current.choice.purpose,claimBy:current.connection?.claimBy??null,expiresAt:current.expiresAt}:null,
      lastReceipt:native&&prior&&sameNative(native,prior.native)?prior.receipt:null}
  }
  async function revokeExternalConnection(peer,{grantId}={}){
    const owner=ownerPeer(peer);base.status(owner)
    if(!id(grantId))deny('EXTERNAL_SCOPE_REQUIRED')
    const r=records.get(owner),native=actual(peer)
    if(!r||r.grantId!==grantId||!sameNative(native,r.native))return {revoked:false}
    const receipt=await retire(r,'revoked')
    return {revoked:true,...receipt}
  }
  function close(){
    if(closing)return closing
    closed=true
    const pending=[...records.values()].map(r=>retire(r,'host-closed'))
    // Retire native owner leases too, but do not destroy the shared service;
    // native-bootstrap owns its shutdown after this async callback.
    let baseClosed
    try{baseClosed=base.close()}catch(e){baseClosed=Promise.reject(e)}
    closing=Promise.allSettled([...pending,baseClosed]).then(results=>({closed:true,cleanupOk:results.every(x=>x.status==='fulfilled'&&x.value?.cleanupOk!==false)}))
    return closing
  }
  return Object.freeze({...base,
    updateIdle:()=>!uncertainCleanup&&records.size===0&&base.updateIdle()===true,
    issueExternalConnection,statusExternal,revokeExternalConnection,
    isKnownExternalActor:actor=>knownActors.has(actor),
    isExternalActor(actor,scope){const r=getRecord(actor);return !!r&&sameNative(scope,r.native)},
    resolveAgentScope(actor){if(!knownActors.has(actor))return base.resolveAgentScope(actor);const r=getRecord(actor);return r?alive(r):null},
    authorizeSourceRead(input){
      if(!knownActors.has(input?.actor))return base.authorizeSourceRead(input)
      const r=getRecord(input.actor)
      return !!r&&!input.signal?.aborted&&input.kind==='agent'&&sameNative(input.authority,r.native)&&input.vaultId===r.choice.vaultId&&
        input.selectionEpoch===r.choice.scope.selectionEpoch&&sameDocs(input.selectedDocVersions,r.choice.docVersions)&&
        (['wiki-query','agent-evidence'].includes(input.purpose)||r.choice.purpose==='build'&&r.prepareAdmitted&&input.purpose==='agent-draft')&&hasRef(r.choice.docVersions,input)
    },
    // The read-only invitation can never acquire draft permission. The actual
    // external build grant is separately approved, one prepare via dispatcher,
    // and the existing service matches the internal draft ID to this exact actor.
    authorizeExternalAgent(input){
      if(!knownActors.has(input?.agent))return base.authorizeExternalAgent?.(input)??false
      const r=getRecord(input.agent)
      return r?.choice.purpose==='build'?buildGrant(input,r):false
    },
    close
  })
}
