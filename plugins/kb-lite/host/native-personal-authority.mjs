import {randomUUID} from 'node:crypto'
import {Fault} from './bridge.mjs'
const denied=code=>{throw new Fault(code)}
const id=x=>typeof x==='string'&&/^[a-zA-Z0-9][a-zA-Z0-9_.:-]{0,127}$/.test(x)
const managerHolderId=x=>typeof x==='string'&&/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/.test(x)
const legacyManagerHolder=Symbol('legacy-manager-holder')
const MAX_UNACKNOWLEDGED_MANAGER_CANCELLATIONS=1024
const loopback=origin=>{try{return ['127.0.0.1','localhost','[::1]'].includes(new URL(origin).hostname)}catch{return false}}
const docKey=(vault,epoch,doc,version)=>JSON.stringify([vault,epoch,doc,version])
const hasRef=(refs,doc,version)=>Array.isArray(refs)&&refs.some(r=>r.docId===doc&&r.versionId===version)
/** Local personal PAIR RC4 authority. The owner Peer is actual Host context identity,
 * not a browser claim. Project comes from the server's Workspace registry; a session
 * must be a live, active, top-level member. No implicit current/home/project fallback.
 * One explicit lease per actual browser Peer (PAIR RC4 currently shares browser Peer).
 */
export function createNativePersonalAuthority(ctx,{profileOwnerId='local-profile-owner',personalMode=false,unifiedProfileLibraries=false}={}){
  if(personalMode!==true||!id(profileOwnerId)||!ctx?.sessions||typeof ctx.sessions.get!=='function'||!ctx.agents||typeof ctx.agents.get!=='function'||!ctx.workspaceRegistry||typeof ctx.workspaceRegistry.list!=='function'||!ctx.webServer||typeof ctx.webServer.getOrigin!=='function'||!loopback(ctx.webServer.getOrigin()))denied('NATIVE_PERSONAL_MODE_REQUIRED')
  let closed=false
  const leases=new Map(),managerLeases=new Map(),managed=new Set(),leaseActors=new WeakMap(),managerActors=new WeakMap(),cancelledManagerHolders=new WeakMap(),managerCancellationExhausted=new WeakSet(),agentLeases=new WeakMap(),panelTurns=new WeakMap(),offs=[]
  const allLeases=()=>new Set([...leases.values(),...managerLeases.values(),...managed])
  const owner=peer=>!closed&&loopback(ctx.webServer.getOrigin())&&peer?.principal?.kind==='owner'&&peer.interactions==='answer'&&!!peer.ctx&&peer.signal instanceof AbortSignal&&!peer.signal.aborted
  const workspaces=()=>ctx.workspaceRegistry.list().filter(w=>id(w?.id)&&typeof w.title==='string')
  function retire(lease){if(!lease||lease.abort.signal.aborted)return;lease.abort.abort();lease.peer.signal.removeEventListener('abort',lease.onPeerAbort);if(leases.get(lease.peer)===lease)leases.delete(lease.peer);if(managerLeases.get(lease.peer)===lease)managerLeases.delete(lease.peer);managed.delete(lease);if(lease.actor)leaseActors.delete(lease.actor);if(lease.agent&&agentLeases.get(lease.agent)===lease)agentLeases.delete(lease.agent);lease.raw.clear()}
  function valid(l){
    if(!l||!owner(l.peer)||l.abort.signal.aborted)return false
    if(l.profileManager===true)return managerLeases.get(l.peer)===l
    if(leases.get(l.peer)!==l&&!managed.has(l))return false
    const workspace=ctx.workspaceRegistry.get(l.project)
    if(!workspace||workspace!==l.workspace)return false
    if(l.managedTask&&ctx.workspaceRegistry.environments?.mainDirectory(workspace.defaultEnvironmentId)!==l.managedCwd)return false
    if(l.surface==='library-manager')return true
    return ctx.sessions.get(l.sessionId)===l.sessionObject&&workspace.sessionIds.includes(l.sessionId)&&!ctx.workspaceRegistry.archivedSessionIds.includes(l.sessionId)&&l.sessionObject.header?.origin!=='subagent'
  }
  const leaseOfScope=scope=>[...allLeases()].find(l=>l.generation===scope?.grantGeneration&&l.abort.signal===scope?.signal&&l.project===scope.project&&l.sessionId===scope.session&&l.task===scope.task)
  function live(l){if(!valid(l)){retire(l);return null}return l}
  function currentScope(l){return {principal:profileOwnerId,...(l.profileManager?{}:{project:l.project,session:l.sessionId,task:l.task}),...(l.staging?{staging:true}:{}),...(l.managedTask?{managedTask:true}:{}),grantGeneration:l.generation,signal:l.abort.signal,...(l.turnId?{turnId:l.turnId}:{}),...(l.surface==='library-manager'?{surface:l.surface,managerLeaseId:l.managerLeaseId}:{})}}
  function activeAgent(l,a){return !!a&&valid(l)&&l.surface==='session'&&!l.staging&&(!unifiedProfileLibraries||l.granted===true)&&ctx.agents.get(l.sessionId)===a&&a.session===l.sessionObject&&a.id===l.sessionId}
  function associate(l,a){if(!activeAgent(l,a))denied('NATIVE_AGENT_REQUIRED');if(l.agent&&l.agent!==a)agentLeases.delete(l.agent);const old=agentLeases.get(a);if(old&&old!==l)retire(old);l.agent=a;agentLeases.set(a,l)}
  const sameActor=(l,ref)=>!!l&&owner(l.peer)&&(ref===l.actor||ref===l.peer&&leases.get(l.peer)===l)
  const leaveCurrent=l=>{if(!l)return;if(l.managedTask&&valid(l)&&!l.staging){if(leases.get(l.peer)===l)leases.delete(l.peer)}else retire(l)}
  function managerActor(peer){
    if(!unifiedProfileLibraries||!owner(peer))denied('SCOPE_REQUIRED')
    let actor=managerActors.get(peer)
    if(!actor){actor=Object.freeze({});managerActors.set(peer,actor)}
    return actor
  }
  function bindManager(peer,holder=legacyManagerHolder){
    const actor=managerActor(peer),former=live(managerLeases.get(peer))
    if(holder!==legacyManagerHolder&&(managerCancellationExhausted.has(peer)||cancelledManagerHolders.get(peer)?.has(holder)))denied('SCOPE_REVOKED')
    if(former){former.holders.add(holder);return {scope:currentScope(former),agent:null}}
    const l={peer,actor,profileManager:true,surface:'library-manager',holders:new Set([holder]),managerLeaseId:randomUUID(),generation:randomUUID(),abort:new AbortController(),raw:new Set(),agent:null}
    l.onPeerAbort=()=>retire(l);managerLeases.set(peer,l);leaseActors.set(actor,l);peer.signal.addEventListener('abort',l.onPeerAbort,{once:true})
    if(!valid(l)){retire(l);denied('SCOPE_REVOKED')}
    return {scope:currentScope(l),agent:null}
  }
  function releaseManagerHolder(peer,input){
    if(!unifiedProfileLibraries||!owner(peer))denied('SCOPE_REQUIRED')
    if(!input||!managerHolderId(input.managerHolderId)||
      Object.keys(input).some(k=>!['managerHolderId','managerLeaseId','grantGeneration'].includes(k))||
      Object.hasOwn(input,'managerLeaseId')!==Object.hasOwn(input,'grantGeneration')||
      Object.hasOwn(input,'managerLeaseId')&&(!id(input.managerLeaseId)||!id(input.grantGeneration)))denied('INVALID_SELECTION')
    const l=live(managerLeases.get(peer))
    // A cancellation may reach the owner before its delayed bind body. UUIDs
    // identify one acquisition only; remember only unacknowledged cancellations
    // for the lifetime of this actual Peer so late bind cannot leak a holder.
    if(!Object.hasOwn(input,'managerLeaseId')){
      let cancelled=cancelledManagerHolders.get(peer)
      if(!cancelled){cancelled=new Set();cancelledManagerHolders.set(peer,cancelled)}
      if(cancelled.size>=MAX_UNACKNOWLEDGED_MANAGER_CANCELLATIONS&&!cancelled.has(input.managerHolderId))managerCancellationExhausted.add(peer)
      else cancelled.add(input.managerHolderId)
    }
    if(!l||Object.hasOwn(input,'managerLeaseId')&&(input.managerLeaseId!==l.managerLeaseId||input.grantGeneration!==l.generation))return {cleared:true}
    l.holders.delete(input.managerHolderId)
    if(!l.holders.size)retire(l)
    return {cleared:true}
  }
  function hasManagerHolder(peer,stamp){
    if(!owner(peer)||!managerHolderId(stamp?.managerHolderId))return false
    const l=live(managerLeases.get(peer))
    return !!l&&l.managerLeaseId===stamp.managerLeaseId&&l.generation===stamp.grantGeneration&&l.holders.has(stamp.managerHolderId)
  }
  async function bind(peer,input,transition=null){
    if(!owner(peer)||!input||Object.hasOwn(input,'principal')||Object.hasOwn(input,'project')||Object.hasOwn(input,'path'))denied('SCOPE_REQUIRED')
    if(input.manager===true){if(transition||Object.keys(input).some(k=>!['manager','managerHolderId'].includes(k))||
      Object.hasOwn(input,'managerHolderId')&&!managerHolderId(input.managerHolderId))denied('INVALID_SELECTION')
      return bindManager(peer,input.managerHolderId??legacyManagerHolder)}
    if(Object.hasOwn(input,'managerHolderId'))denied('INVALID_SELECTION')
    const sessionChosen=id(input.sessionId)&&input.workspaceId===undefined&&input.manager===undefined,workspaceChosen=id(input.workspaceId)&&input.sessionId===undefined&&input.manager===undefined
    if(!sessionChosen&&!workspaceChosen)denied('INVALID_SELECTION')
    let workspace,sessionObject,sessionId,surface
    if(sessionChosen){
      sessionId=input.sessionId;sessionObject=ctx.sessions.get(sessionId)
      if(!sessionObject||sessionObject.header?.origin==='subagent'||ctx.workspaceRegistry.archivedSessionIds.includes(sessionId))denied('NATIVE_SESSION_REQUIRED')
      const candidates=workspaces().filter(w=>w.sessionIds.includes(sessionId))
      if(candidates.length!==1)denied('NATIVE_WORKSPACE_REQUIRED')
      workspace=candidates[0];surface='session'
    }else{
      workspace=ctx.workspaceRegistry.get(input.workspaceId)
      if(!workspace||!workspaces().includes(workspace))denied('NATIVE_WORKSPACE_REQUIRED')
      surface='library-manager';sessionId='manager-'+randomUUID()
    }
    const former=leases.get(peer)
    if(transition){
      const from=transition.from
      const source=from.profileManager?live(managerLeases.get(peer)):live(former)
      if(!source||source.generation!==from.generation||!sessionChosen||
        (from.profileManager?(!source.profileManager||transition.expectedWorkspaceId&&workspace.id!==transition.expectedWorkspaceId):source.project!==from.project||source.workspace!==workspace||source.sessionId!==from.session))denied('SCOPE_REVOKED')
    }
    if(!transition&&former&&valid(former)&&!former.staging&&former.workspace===workspace&&former.surface===surface&&
      (surface==='library-manager'||former.sessionObject===sessionObject))return {scope:currentScope(former),agent:former.agent}
    if(transition&&former?.sessionObject===sessionObject)retire(former)
    else leaveCurrent(former)
    // A deliberate new selection for an already managed Session replaces its
    // old grant rather than extending or retaining two overlapping grants.
    if(transition)for(const old of managed)if(old.peer===peer&&old.sessionObject===sessionObject)retire(old)
    if(!transition&&sessionChosen){const retained=[...managed].find(x=>x.peer===peer&&x.sessionObject===sessionObject&&live(x));if(retained){leases.set(peer,retained);return {scope:currentScope(retained),agent:retained.agent}}}
    const abort=new AbortController(),actor=unifiedProfileLibraries?Object.freeze({}):peer,l={peer,actor,managedTask:!!transition?.managedWorkspaceId,...(transition?.managedWorkspaceId?{managedCwd:ctx.workspaceRegistry.environments?.mainDirectory(workspace.defaultEnvironmentId)}:{}),granted:false,workspace,project:workspace.id,sessionObject,sessionId,task:sessionId,surface,staging:!!transition,generation:randomUUID(),managerLeaseId:surface==='library-manager'?randomUUID():null,abort,raw:new Set(),agent:null,turnId:sessionObject?panelTurns.get(sessionObject)?.turnId??null:null}
    l.onPeerAbort=()=>retire(l);leases.set(peer,l);if(actor!==peer)leaseActors.set(actor,l);if(l.managedTask)managed.add(l);peer.signal.addEventListener('abort',l.onPeerAbort,{once:true})
    if(!valid(l)){retire(l);denied('SCOPE_REVOKED')}
    if(surface==='session'){const actual=ctx.agents.get(sessionId);if(activeAgent(l,actual))associate(l,actual)}
    return {scope:currentScope(l),agent:l.agent}
  }
  offs.push(ctx.on('session/event',(session,event)=>{
    if(event?.type==='turn/start'&&Number.isSafeInteger(event.data?.turn)){
      const turnId='turn-'+event.data.turn,tracked=panelTurns.get(session)
      if(tracked){tracked.turnId=turnId;tracked.readOnly=false}
      for(const l of allLeases())if(l.surface==='session'&&l.sessionObject===session&&live(l))l.turnId=turnId
    }else if(event?.type==='user/message'&&event.surfaceOp==='append'){
      // Only a user-authored native message in a deliberately bound companion. Inspect
      // the first line only. Never infer intent from assistant/tool output or prior history.
      const tracked=panelTurns.get(session),m=event.data
      if(tracked?.turnId&&m?.role==='user'&&m.source?.kind==='user'&&Array.isArray(m.content)){
        const prefix=m.content.find(b=>b?.type==='text'&&typeof b.text==='string'&&b.text)?.text.slice(0,24)
        if(typeof prefix==='string'&&/^【知识库只读(?:查询|核查)】(?:\r?\n|$)/u.test(prefix))tracked.readOnly=true
      }
    }
  }))
  offs.push(ctx.on('session/disposed',session=>{for(const l of allLeases())if(l.sessionObject===session)retire(l)}))
  offs.push(ctx.on('workspace/session-archived',request=>{for(const l of allLeases())if(l.sessionId===request?.sessionId)retire(l)}))
  offs.push(ctx.on('agent/disposed',({agent})=>{const l=agentLeases.get(agent);if(l){agentLeases.delete(agent);if(l.agent===agent)l.agent=null;l.raw.clear();if(l.managedTask)retire(l)}}))
  const api={
    status(peer){
      if(!owner(peer))denied('SCOPE_REQUIRED')
      const l=live(leases.get(peer))
      return {supported:true,boundSessionId:l?.surface==='session'?l.sessionId:null,boundWorkspaceId:l?.project??null,canBindCurrentSession:true,canBindWorkspace:true,...(unifiedProfileLibraries?{managerBound:!!live(managerLeases.get(peer)),profileLibraries:true}:{}),workspaces:workspaces().slice(0,128).map(w=>({id:w.id,label:w.title.slice(0,160)}))}
    },
    bind,
    managerActor,
    releaseManagerHolder,
    hasManagerHolder,
    ownerForActor(ref){const l=leaseActors.get(ref);if(l&&valid(l))return l.peer;if(owner(ref))return ref;denied('SCOPE_REQUIRED')},
    actorForRequest(peer,headers={}){
      if(!owner(peer))denied('SCOPE_REQUIRED')
      const surface=headers['x-pair-kc-surface'],session=headers['x-pair-kc-session']
      if(surface!==undefined){
        if(surface!=='library-manager'||session!==undefined)denied('INVALID_SELECTION')
        const actor=managerActor(peer);if(!live(managerLeases.get(peer)))denied('SCOPE_REQUIRED')
        return actor
      }
      if(session!==undefined){
        if(!unifiedProfileLibraries||!id(session))denied('SCOPE_REQUIRED')
        const current=live(leases.get(peer))
        const l=current?.sessionId===session?current:[...managed].find(x=>x.peer===peer&&x.sessionId===session&&live(x))
        if(!l||l.surface!=='session'||l.staging)denied('SCOPE_REQUIRED')
        return l.actor
      }
      if(unifiedProfileLibraries&&live(leases.get(peer))?.staging)denied('SCOPE_REQUIRED')
      return peer
    },
    authorizeWorkspace(peer,workspaceId){if(!owner(peer)||!id(workspaceId)||!workspaces().some(w=>w.id===workspaceId))denied('NATIVE_WORKSPACE_REQUIRED');return true},
    workspaceAuthorization(peer,workspaceId){
      if(!owner(peer)||!id(workspaceId))denied('NATIVE_WORKSPACE_REQUIRED')
      const exact=ctx.workspaceRegistry.get(workspaceId)
      if(!exact||!workspaces().includes(exact))denied('NATIVE_WORKSPACE_REQUIRED')
      return ()=>{if(!owner(peer)||ctx.workspaceRegistry.get(workspaceId)!==exact||!workspaces().includes(exact))denied('SCOPE_REVOKED');return true}
    },
    workspaceForSession(peer,sessionId){
      if(!owner(peer)||!id(sessionId))denied('NATIVE_SESSION_REQUIRED')
      const session=ctx.sessions.get(sessionId),ws=workspaces().filter(w=>w.sessionIds.includes(sessionId))
      if(!session||session.header?.origin==='subagent'||ctx.workspaceRegistry.archivedSessionIds.includes(sessionId)||ws.length!==1)denied('NATIVE_SESSION_REQUIRED')
      return ws[0].id
    },
    beginOwnedTaskScope(peer,sessionId,managerScope,workspaceId){return bind(peer,{sessionId},{from:{profileManager:true,generation:managerScope.grantGeneration},expectedWorkspaceId:workspaceId})},
    beginManagedPanelScope(peer,sessionId,managerScope,workspaceId){return bind(peer,{sessionId},{from:{profileManager:true,generation:managerScope.grantGeneration},managedWorkspaceId:workspaceId,expectedWorkspaceId:workspaceId})},
    // In a companion handoff, no Agent receives a project-default or partial grant
    // between the old scope and the exact target being installed on the new lease.
    beginPanelScope(peer,sessionId,from){return bind(peer,{sessionId},{from:{generation:from.grantGeneration,project:from.project,session:from.session}})},
    revokeTask(peer,sessionId){
      if(!owner(peer)||!id(sessionId))denied('SCOPE_REQUIRED')
      for(const l of allLeases())if(l.peer===peer&&l.surface==='session'&&l.sessionId===sessionId)retire(l)
      return {cleared:true}
    },
    activatePanelScope(peer,scope){const l=live(leases.get(peer));if(!l||!l.staging||l.generation!==scope.grantGeneration)denied('SCOPE_REVOKED');l.staging=false;l.granted=true;const a=ctx.agents.get(l.sessionId);if(activeAgent(l,a))associate(l,a);return l.agent},
    observePanelSession(peer,scope){const l=live(leases.get(peer));if(!l||l.surface!=='session'||l.generation!==scope.grantGeneration)denied('SCOPE_REVOKED');if(!panelTurns.has(l.sessionObject))panelTurns.set(l.sessionObject,{turnId:l.turnId,readOnly:false})},
    unbind(peer){const l=leaseActors.get(peer)??leases.get(peer);if(l){if(!sameActor(l,peer))denied('SCOPE_REQUIRED');if(l.profileManager){l.holders.delete(legacyManagerHolder);if(!l.holders.size)retire(l)}else retire(l)}else if(!owner(peer))denied('SCOPE_REQUIRED');return {cleared:true}},
    resolveUiScope(peer){const l=live(leaseActors.get(peer)??leases.get(peer));return l?currentScope(l):null},
    resolveAgentScope(agent){const l=live(agentLeases.get(agent));if(!l||!activeAgent(l,agent))return null;const s=currentScope(l),p=panelTurns.get(l.sessionObject);return p?.readOnly&&p.turnId===s.turnId?{...s,kbReadOnlyTurn:true}:s},
    currentEligibleAgent(scope){const l=live(leaseOfScope(scope));if(!l||l.surface!=='session')return null;const a=ctx.agents.get(l.sessionId);return activeAgent(l,a)?a:null},
    bindCompileAgent(scope,agent,_draftId,signal){const l=live(leaseOfScope(scope));if(!l||signal?.aborted)denied('SCOPE_REVOKED');associate(l,agent)},
    humanCapabilities(scope){const l=live(leaseOfScope(scope));return {canApprove:!!l,canReject:!!l,canRestore:!!l,canManageDocuments:!!l,canCompile:l?.surface==='session',canDistill:false}},
    authorizeHumanApproval({peer,authority,draftId,reviewDigest,signal}){
      // Actual authenticated local owner invoking the dedicated human-only
      // UI action on the same explicit task lease. Core independently binds exact diff digest.
      const l=live(leaseOfScope(authority));return !!l&&sameActor(l,peer)&&!signal?.aborted&&id(draftId)&&/^[a-f0-9]{64}$/i.test(reviewDigest)
    },
    authorizeProjectBinding({authority,actor,signal}){const l=live(leaseOfScope(authority));return !!l&&sameActor(l,actor)&&!signal?.aborted},
    authorizeSourceRead({authority,actor,kind,vaultId,selectionEpoch,selectedDocVersions,docId,versionId,purpose,signal}){
      const l=live(leaseOfScope(authority))
      if(!l||signal?.aborted||![vaultId,docId,versionId].every(id)||!Number.isSafeInteger(selectionEpoch))return false
      const key=docKey(vaultId,selectionEpoch,docId,versionId)
      if(kind==='ui'&&sameActor(l,actor)){
        if(purpose==='compile'||purpose==='select-document'||purpose==='mention-document')l.raw.add(key)
        return true
      }
      if(kind==='agent'&&activeAgent(l,actor)&&agentLeases.get(actor)===l)
        return hasRef(selectedDocVersions,docId,versionId)||l.raw.has(key)
      return false
    },
    onAgentCreated(agent){
      const l=[...allLeases()].find(x=>x.surface==='session'&&x.sessionObject===agent?.session&&live(x))
      if(!l||!activeAgent(l,agent))return false
      associate(l,agent);return true
    },
    updateIdle(){return allLeases().size===0},
    close(){if(closed)return;for(const l of allLeases())retire(l);closed=true;for(const off of offs.reverse())if(typeof off==='function')off()}
  }
  return Object.freeze(api)
}
/** Actual owner-only native UI authority endpoint. Binding is a user click,
 * verified by the server Session/Workspace. It never creates a Session or
 * reads any history. A stale browser request must still obtain a fresh scope.
 */
export function createNativeAuthorityRoute(authority,getOrigin,{onBindAgent,externalService}={}){
  const prefix='/api/pair-kc/v1/authority/'
  const send=(res,status,body)=>{if(!res.headersSent&&!res.destroyed){res.writeHead(status,{'content-type':'application/json; charset=utf-8','cache-control':'no-store','x-content-type-options':'nosniff'});res.end(JSON.stringify(body))}}
  const revisions=new WeakMap()
  return {kind:'prefix',path:prefix.slice(0,-1),auth:'required',handler:async(req,res,peer)=>{
    const abort=new AbortController(),disconnected=()=>{if(!res.writableEnded)abort.abort()}
    req.once('aborted',disconnected);res.once('close',disconnected)
    const signal=AbortSignal.any([abort.signal,...(peer?.signal?[peer.signal]:[])])
    try{
      const origin=getOrigin(),u=new URL(req.url,origin)
      if(!loopback(origin)||req.headers.host!==new URL(origin).host||u.origin!==origin||!u.pathname.startsWith(prefix))return send(res,403,{error:'SCOPE_REQUIRED'})
      const op=u.pathname.slice(prefix.length)
      const holderMarker=req.headers['x-pair-kc-manager-holder']
      const possibleHolder=holderMarker==='1'&&req.method==='POST'&&(op==='bind'||op==='unbind')&&req.headers['x-pair-kc-surface']==='library-manager'&&req.headers['x-pair-kc-session']===undefined
      if(holderMarker!==undefined&&!possibleHolder)denied('INVALID_SELECTION')
      if(req.method==='GET'&&op==='status')return send(res,200,authority.status(peer))
      if(req.method==='GET'&&op==='external/status'){authority.status(peer);const actor=authority.actorForRequest(peer,req.headers);return send(res,200,typeof authority.statusExternal==='function'?await authority.statusExternal(actor):{supported:false,taskBound:false,active:null,lastReceipt:null})}
      if(req.method!=='POST'||req.headers.origin!==origin||req.headers['x-pair-kc']!=='1'||!String(req.headers['content-type']??'').startsWith('application/json'))return send(res,403,{error:'SCOPE_REQUIRED'})
      authority.status(peer) // Verify actual owner before reserving any binding operation.
      // Holder-scoped manager requests must not invalidate the independent
      // native Session/managed task intent or each other's accepted work.
      const intent=possibleHolder?null:(revisions.get(peer)??0)+1
      if(!possibleHolder)revisions.set(peer,intent)
      const chunks=[];let size=0
      for await(const chunk of req){size+=chunk.length;if(size>(['panel/bind','external/offer'].includes(op)?32768:4096))denied('REQUEST_TOO_LARGE');chunks.push(chunk)}
      if(signal.aborted||!possibleHolder&&revisions.get(peer)!==intent)denied('SCOPE_REVOKED')
      const body=JSON.parse(Buffer.concat(chunks).toString('utf8')||'{}')
      if(body&&Object.hasOwn(body,'managerHolderId')){
        if(!possibleHolder||!managerHolderId(body.managerHolderId))denied('INVALID_SELECTION')
        if(op==='unbind')return send(res,200,authority.releaseManagerHolder(peer,body))
        if(body.manager!==true||Object.keys(body).length!==2)denied('INVALID_SELECTION')
        const bound=await authority.bind(peer,body)
        const stamp={managerHolderId:body.managerHolderId,managerLeaseId:bound.scope.managerLeaseId,grantGeneration:bound.scope.grantGeneration}
        const scope=authority.resolveUiScope(authority.managerActor(peer))
        if(signal.aborted||!scope||scope.grantGeneration!==bound.scope.grantGeneration||!authority.hasManagerHolder(peer,stamp)){
          authority.releaseManagerHolder(peer,stamp);denied('SCOPE_REVOKED')
        }
        return send(res,200,{supported:true,manager:true,...stamp,boundSessionId:null,boundWorkspaceId:null})
      }
      if(possibleHolder)denied('INVALID_SELECTION')
      const actor=op==='bind'?peer:authority.actorForRequest(peer,req.headers)
      const manager=()=>{const from=authority.resolveUiScope(actor);if(!from||from.surface!=='library-manager'||from.project!==undefined||!body.ifScope||!Object.hasOwn(body,'expectedVaultId'))denied('SCOPE_REQUIRED');return from}
      const current=()=>revisions.get(peer)===intent&&!signal.aborted
      if(op==='managed-workspace'&&externalService?.managedLibraryTarget){
        manager()
        if(body.confirmed!==true||Object.keys(body).some(k=>!['confirmed','ifScope','expectedVaultId'].includes(k)))denied('INVALID_SELECTION')
        return send(res,200,await externalService.managedLibraryTarget(actor,body,signal))
      }
      if(op==='project/association'&&externalService?.projectAssociation){
        manager();const guard=authority.workspaceAuthorization(peer,body.workspaceId)
        return send(res,200,await externalService.projectAssociation(actor,body,signal,guard))
      }
      if(op==='legacy'&&externalService?.legacyLibrary){
        manager();const guard=authority.workspaceAuthorization(peer,body.workspaceId)
        return send(res,200,await externalService.legacyLibrary(actor,body,signal,guard))
      }
      if(op==='task/select'&&externalService?.ownedTaskTarget){
        const from=manager()
        if(body.confirmed!==true||!id(body.sessionId)||!id(body.workspaceId)||Object.keys(body).some(k=>!['confirmed','ifScope','expectedVaultId','sessionId','workspaceId','vaultId','mode','docVersions'].includes(k)))denied('INVALID_SELECTION')
        const workspaceId=authority.workspaceForSession(peer,body.sessionId)
        if(workspaceId!==body.workspaceId)denied('SCOPE_REVOKED')
        const target=await externalService.ownedTaskTarget(actor,body,signal)
        if(!current()||authority.workspaceForSession(peer,body.sessionId)!==workspaceId||authority.resolveUiScope(actor)?.grantGeneration!==from.grantGeneration)denied('SCOPE_REVOKED')
        if(target.vaultId===null){authority.revokeTask(peer,body.sessionId);return send(res,200,{boundSessionId:null,boundWorkspaceId:null,scope:null,selectedVaultId:null,selectionMode:'documents',effectiveDocVersions:[]})}
        let lease
        try{
          lease=(await authority.beginOwnedTaskScope(peer,body.sessionId,from,workspaceId)).scope
          if(!current()||authority.resolveUiScope(peer)?.grantGeneration!==lease.grantGeneration)denied('SCOPE_REVOKED')
          await externalService.ownedTaskAdopt(peer,lease,target,signal)
          if(!current()||authority.resolveUiScope(peer)?.grantGeneration!==lease.grantGeneration)denied('SCOPE_REVOKED')
          const agent=authority.activatePanelScope(peer,lease);if(agent&&onBindAgent)await onBindAgent(agent)
          if(!current()||authority.resolveUiScope(peer)?.grantGeneration!==lease.grantGeneration)denied('SCOPE_REVOKED')
          const state=await externalService.scope(peer,signal)
          // scope() performs asynchronous storage/authority reads. Its DTO can
          // have been computed before a newer owner intent or workspace move.
          // Recheck the actual native lease and the exact admitted selection
          // after that final await, before any success is observable.
          const live=authority.resolveUiScope(peer),receipt=state?.scope,refs=state?.effectiveDocVersions
          let sameWorkspace=false
          try{sameWorkspace=authority.workspaceForSession(peer,body.sessionId)===workspaceId}catch{}
          const exactRefs=Array.isArray(refs)&&refs.length===target.docVersions.length&&
            refs.every(r=>r&&id(r.docId)&&id(r.versionId))&&new Set(refs.map(r=>JSON.stringify([r.docId,r.versionId]))).size===refs.length&&
            target.docVersions.every(r=>hasRef(refs,r.docId,r.versionId))
          if(!current()||!live||live.grantGeneration!==lease.grantGeneration||live.signal!==lease.signal||live.staging===true||
             live.session!==body.sessionId||live.project!==workspaceId||live.task!==lease.task||!sameWorkspace||
             receipt?.grantGeneration!==lease.grantGeneration||receipt.sessionId!==body.sessionId||receipt.projectId!==workspaceId||receipt.taskId!==lease.task||
             !Number.isSafeInteger(receipt.selectionEpoch)||receipt.selectionEpoch<0||receipt.surface==='library-manager'||
             state.selectedVaultId!==target.vaultId||state.selectionMode!==target.mode||!exactRefs||state.kcWritebackPending===true)denied('SCOPE_REVOKED')
          return send(res,200,{boundSessionId:lease.session,boundWorkspaceId:lease.project,scope:receipt,selectedVaultId:state.selectedVaultId,selectionMode:state.selectionMode,effectiveDocVersions:refs})
        }catch(error){if(lease&&authority.resolveUiScope(peer)?.grantGeneration===lease.grantGeneration)authority.unbind(peer);throw error}
      }
      if(op==='panel/bind'&&externalService?.panelTarget&&authority.beginPanelScope){
        if(!body||body.confirmed!==true||!id(body.sessionId)||!body.ifScope||!Object.hasOwn(body,'expectedVaultId')||
            Object.keys(body).some(k=>!['confirmed','sessionId','ifScope','expectedVaultId','expectedSnapshotId','docVersions','taskKind','notePath'].includes(k)))denied('INVALID_SELECTION')
        const from=authority.resolveUiScope(actor)
        if(!from||from.grantGeneration!==body.ifScope.grantGeneration)denied('SCOPE_REVOKED')
        const profileManager=from.surface==='library-manager'&&from.project===undefined
        const workspaceId=profileManager?authority.workspaceForSession(peer,body.sessionId):undefined
        const target=await externalService.panelTarget(actor,body,signal,profileManager?{managedWorkspaceId:workspaceId}:{})
        if(!current())denied('SCOPE_REVOKED')
        const same=from.surface!=='library-manager'&&from.session===body.sessionId
        let lease
        try{
          lease=same?from:(await (profileManager?authority.beginManagedPanelScope(peer,body.sessionId,from,workspaceId):authority.beginPanelScope(peer,body.sessionId,from))).scope
          if(!current()||authority.resolveUiScope(peer)?.grantGeneration!==lease.grantGeneration)denied('SCOPE_REVOKED')
          const staged=await externalService.panelAdopt(peer,lease,target,signal)
          if(!current()||authority.resolveUiScope(peer)?.grantGeneration!==lease.grantGeneration)denied('SCOPE_REVOKED')
          if(!same){const agent=authority.activatePanelScope(peer,lease);if(agent&&onBindAgent)await onBindAgent(agent)}
          if(!current()||authority.resolveUiScope(peer)?.grantGeneration!==lease.grantGeneration)denied('SCOPE_REVOKED')
          authority.observePanelSession?.(peer,lease)
          return send(res,200,{boundSessionId:lease.session,boundWorkspaceId:lease.project,target:staged})
        }catch(e){
          if(!same&&lease&&authority.resolveUiScope(peer)?.grantGeneration===lease.grantGeneration)authority.unbind(peer)
          throw e
        }
      }
      if(op==='bind'){
        if(!body||typeof body!=='object'||Array.isArray(body)||Object.keys(body).some(k=>!['sessionId','workspaceId','manager'].includes(k)))denied('INVALID_SELECTION')
        const bound=await authority.bind(peer,body)
        // A failed scoped tool/Skill mount must not leave an apparently bound
        // task behind. Revoke only the exact lease still current, never a
        // concurrent user selection.
        if(bound.agent&&onBindAgent)try{await onBindAgent(bound.agent)}catch(error){
          if(authority.resolveUiScope(peer)?.grantGeneration===bound.scope.grantGeneration)authority.unbind(peer)
          throw error
        }
        const scope=authority.resolveUiScope(body.manager===true?authority.managerActor(peer):peer)
        if(revisions.get(peer)!==intent||!scope||scope.grantGeneration!==bound.scope.grantGeneration)denied('SCOPE_REVOKED')
        return send(res,200,{supported:true,...(body.manager===true?{manager:true}:{}),boundSessionId:scope.surface==='library-manager'?null:scope.session,boundWorkspaceId:scope.project??null})
      }
      if(op==='external/offer'&&typeof authority.issueExternalConnection==='function'&&externalService){
        const offered=await authority.issueExternalConnection(actor,body,externalService,signal)
        if(signal.aborted||revisions.get(peer)!==intent){if(offered?.grantId)await authority.revokeExternalConnection(actor,{grantId:offered.grantId}).catch(()=>{});return send(res,409,{error:'SCOPE_REVOKED'})}
        return send(res,200,offered)
      }
      if(op==='external/revoke'&&typeof authority.revokeExternalConnection==='function'){return send(res,200,await authority.revokeExternalConnection(actor,body))}
      if(op==='unbind')return send(res,200,authority.unbind(actor))
      return send(res,404,{error:'NOT_FOUND'})
    }catch(e){return send(res,422,{error:['DOCUMENT_NOT_FOUND','NOTE_OUTSIDE_SCOPE','SOURCE_SCOPE_REQUIRED','KC_NATIVE_SKILLS_DISCOVERY_INCOMPLETE','KC_NATIVE_SKILLS_COLLISION','KC_NATIVE_AGENT_SCOPE_REQUIRED','KC_SOURCE_MISMATCH','UNSUPPORTED_SCHEMA','SCOPE_REQUIRED','SCOPE_REVOKED','NATIVE_SESSION_REQUIRED','NATIVE_WORKSPACE_REQUIRED','INVALID_SELECTION','REQUEST_TOO_LARGE','NATIVE_AGENT_REQUIRED','MANAGED_WORKSPACE_NOT_OWNED','MANAGED_WORKSPACE_UNAVAILABLE','MANAGED_WORKSPACE_BUSY','VAULT_ALREADY_ADOPTED','VAULT_NOT_AUTHORIZED','APPROVAL_STALE','SOURCE_SCOPE_REQUIRED','DOCUMENT_NOT_FOUND','NATIVE_WORKSPACE_REQUIRED','FEATURE_NOT_QUALIFIED','EXTERNAL_CONFIRMATION_REQUIRED','EXTERNAL_DOCUMENT_SELECTION_REQUIRED','EXTERNAL_SCOPE_REQUIRED','EXTERNAL_SCOPE_MISMATCH','EXTERNAL_GRANT_REQUIRED','EXTERNAL_CONNECTOR_UNQUALIFIED','EXTERNAL_BUILD_UNQUALIFIED','EXTERNAL_CONNECTOR_FAILED','EXTERNAL_CONNECTION_ACTIVE','EXTERNAL_GRANT_EXPIRED','LOCAL_CONNECTOR_FAILED','LOCAL_CONNECTOR_PLATFORM_UNVERIFIED','LOCAL_CONNECTOR_PRIVATE_ROOT_REQUIRED','PUBLISHED_VIEW_CHANGED','LOCAL_CONNECTOR_UNAVAILABLE','LOCAL_CONNECTOR_PATH_TOO_LONG'].includes(e?.code)?e.code:'KC_AUTHORITY_FAILED'})}
    finally{req.off('aborted',disconnected);res.off('close',disconnected)}
  }}
}
