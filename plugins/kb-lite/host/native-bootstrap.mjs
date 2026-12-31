import {AsyncLocalStorage} from 'node:async_hooks'
import {createHash,randomUUID} from 'node:crypto'
import {readFile,mkdir} from 'node:fs/promises'
import {join,isAbsolute} from 'node:path'
import {canonicalDir,directory} from '../core/common.mjs'
import {createKcShareCandidates} from './kc-share-candidates.mjs'
import {createNativeWikiSkill} from './kc-wikiskill-native.mjs'
import {createWikiSkillActivation} from './kc-wikiskill-activation.mjs'
import {createKcLocalFederation} from './kc-local-federation.mjs'
import {prepareWikiSkillPersistence} from './kc-wikiskill-persistence.mjs'
import {createNativeKcDirectoryGrants} from './native-kc-directory.mjs'
import {inspectOriginalKc,readOriginalSkill} from '../runtime/kc-original-runner.mjs'
import {installOriginalKcSkills} from './kc-native-skills.mjs'
import {createProfileLibraryRegistry} from './profile-library-registry.mjs'
import {createManagedLibraryWorkspace} from './managed-library-workspace.mjs'
import {createRegistry} from '../core/registry.mjs'
import {createProjectBindingStore} from './project-bindings.mjs'
import {createLiteService} from './lite-service.mjs'
import {provideLiteService,installLiteAgentTools} from './lite-cordis.mjs'
import {Fault} from './bridge.mjs'
import {nativeStorageUnavailableReason,nativeExistingWritebackUnavailableReason,matchesWindowsNativeProduct,resolveWindowsNativeProductAdmission} from './native-qualification.mjs'
import {createWindowsRetainedCoordinator} from './windows-retained-coordinator.mjs'
import {prepareWindowsProfileStorage} from './windows-profile-storage.mjs'
import {prepareWindowsPrivateStorage} from './windows-private-storage.mjs'
import {createNativeCitationCollector} from './native-citations.mjs'
import {createNativeMessageSelection} from './native-message-selection.mjs'
/**
 * Adapter for a trusted PAIR task-authority provider. PeerScope's connection
 * lifetime and owner principal are not by themselves a project/task grant.
 * No fallback to current cwd, any saved Session, or browser-provided principal.
 * A PAIR product composition must explicitly construct this with its own
 * current-task and local UI approval service.
 */
/** Actual native capabilities for the eligible current Agent. Idle UI state
 * never resolves a provider model; the visual tool rechecks its actual call.
 */
export async function nativeSourceCapabilities({ctx,authority,scope,active,docVersions=[],signal}){
  const none={original:false,images:false,documentPages:false}
  if(!scope||scope.signal?.aborted||signal?.aborted)return none
  const agent=await authority.currentEligibleAgent(scope)
  if(!agent||!active(scope,agent)||scope.signal?.aborted||signal?.aborted)return none
  const get=key=>agent.ctx?.get?.(key)??ctx.get?.(key)
  const attachments=get('attachments'),fs=get('fs')
  const original=typeof attachments?.saveFile==='function'&&typeof attachments?.fileHostPath==='function'&&typeof fs?.processPathFromHostPath==='function'
  if(original||!docVersions.length)return {original,images:false,documentPages:false}
  if(typeof attachments?.saveImage!=='function'||!Array.isArray(attachments?.imageLimits?.mediaTypes))return none
  const model=agent.model?.current?.(),llm=get('llm')
  if(!model?.provider||!model?.model||typeof llm?.resolveModelInfo!=='function')return none
  try{
    const info=await llm.resolveModelInfo(model.provider,model.model,signal)
    if(!active(scope,agent)||signal?.aborted||scope.signal?.aborted||!info?.inputModalities?.includes('image'))return none
    return {original:false,images:true,documentPages:attachments.imageLimits.mediaTypes.includes('image/png')&&typeof get('officeKit')?.renderImages==='function'}
  }catch{return none}
}
export async function installNativeLiteBootstrap(ctx,input){
  const windowsAdmission=process.platform==='win32'?await resolveWindowsNativeProductAdmission():null
  const unavailable=nativeStorageUnavailableReason(windowsAdmission)
  if(unavailable)throw new Fault(unavailable)
  if(windowsAdmission?.standardOwners){
    const {consumeWindowsStandardBootstrap}=await import('./pair-native-plugin.mjs')
    if(!consumeWindowsStandardBootstrap(ctx,input,windowsAdmission))throw new Fault('NATIVE_LITE_CONFIG_REQUIRED')
  }
  const {authority,dataRoot,python,upstream,platformCapabilities,p1Capabilities,unifiedProfileLibraries=false,defineTool,createUserMessage,externalMcpQualified=false,nativeMaskScanner=null,scopeOf=null,Context=null,FileSystemSkillProvider=null,nativeModuleRoot=null,verifiedSharedRuntime=null,windowsAdmission:mountedAdmission=null,sharedDocumentProcessing=null,standardLifecycle=null}=input??{}
  const methods=['resolveUiScope','resolveAgentScope','authorizeHumanApproval','humanCapabilities','authorizeSourceRead','currentEligibleAgent','bindCompileAgent']
  if(!authority||methods.some(k=>typeof authority[k]!=='function')||!ctx?.agents||typeof ctx.agents.get!=='function'||typeof defineTool!=='function'||typeof createUserMessage!=='function')throw new Fault('NATIVE_TASK_AUTHORITY_REQUIRED')
  const nativeIngestSkill=await readFile(new URL('../skills/pair-kb-lite-native-ingest/SKILL.md',import.meta.url),'utf8')
  const own=new AbortController()
  // This must be the same actual live launcher context obtained by the
  // ordinary plugin mount. Neither direct bootstrap calls nor a config
  // with matching strings can substitute an unverified shared component.
  if(process.platform==='win32'&&(mountedAdmission!==windowsAdmission||!sharedDocumentProcessing||
    !matchesWindowsNativeProduct(windowsAdmission,{dataRoot,nativeModuleRoot,upstream,python,verifiedSharedRuntime})))throw new Fault('NATIVE_LITE_CONFIG_REQUIRED')
  const profileStorage=process.platform==='win32'?await prepareWindowsProfileStorage({dataRoot,python,signal:own.signal}):null
  const privateRootStorage=profileStorage?await prepareWindowsPrivateStorage({dataRoot,transactionRoot:dataRoot,python,signal:own.signal}):null
  const privateRootPin=privateRootStorage?await canonicalDir(dataRoot):null
  const windowsRetained=process.platform==='win32'&&!nativeExistingWritebackUnavailableReason(windowsAdmission)?createWindowsRetainedCoordinator({dataRoot,nativeModuleRoot,python,windowsAdmission,signal:own.signal}):null
  const baseRegistry=await createRegistry({dataRoot,python,upstream,profileStorage,windowsRetained,...(sharedDocumentProcessing?{documentArtifactVerifier:sharedDocumentProcessing}:{})})
  const registry=unifiedProfileLibraries?await createProfileLibraryRegistry({base:baseRegistry,dataRoot,profileStorage}):baseRegistry
  const managedWorkspace=unifiedProfileLibraries?createManagedLibraryWorkspace(ctx,{dataRoot,profileStorage}):null
  let share=null,federation=null,wikiSkillPersistence=null
  if(p1Capabilities?.kcParity===true){const scratch=join(dataRoot,'kc-share-private');await mkdir(scratch,{recursive:true,mode:0o700});const pin=await canonicalDir(scratch);if(pin.path!==scratch)throw new Fault('KC_SHARE_DIRECTORY_GRANT_REQUIRED');const journal=join(dataRoot,'kc-shared-writeback');await mkdir(journal,{recursive:true,mode:0o700});const journalPin=await canonicalDir(journal);if(journalPin.path!==journal)throw new Fault('KC_SHARE_DIRECTORY_GRANT_REQUIRED');share=createKcShareCandidates({kcRoot:upstream,pythonPath:python,jobRoot:pin.path,transactionRoot:journalPin.path,signal:own.signal,windowsRetained})}
  if(p1Capabilities?.kcParity===true){
    const scratch=join(dataRoot,'kc-federation-private');await mkdir(scratch,{recursive:true,mode:0o700});const pin=await canonicalDir(scratch)
    if(pin.path!==scratch)throw new Fault('KC_FEDERATION_RUNTIME_UNAVAILABLE')
    federation=createKcLocalFederation({kcRoot:upstream,pythonPath:python,jobRoot:pin.path,signal:own.signal})
  }
  let wikiSkill=null
  if(p1Capabilities?.kcParity===true&&typeof nativeMaskScanner==='function'){
    const scratch=join(dataRoot,'kc-wikiskill-private');await mkdir(scratch,{recursive:true,mode:0o700});const pin=await canonicalDir(scratch)
    if(pin.path!==scratch)throw new Fault('KC_WIKISKILL_SCOPE_REQUIRED')
    wikiSkill=createNativeWikiSkill({kcRoot:upstream,pythonPath:python,jobRoot:pin.path,signal:own.signal,scanner:nativeMaskScanner});wikiSkillPersistence=input=>prepareWikiSkillPersistence({...input,kcRoot:upstream,pythonPath:python,jobRoot:pin.path,scanner:nativeMaskScanner})
  }
  const nativeKc=p1Capabilities?.kcParity===true?{
    share,wikiSkill,wikiSkillPersistence,federation,documentProcessor:sharedDocumentProcessing,
    directory:createNativeKcDirectoryGrants({importRuntime:{python,tempRoot:dataRoot},getPicker:()=>ctx.get?.('directoryPicker',false)?.capability?.()??ctx.directoryPicker?.capability?.(),signal:own.signal}),
    inspect:signal=>inspectOriginalKc({kcRoot:upstream,signal}),
    readSkill:(skill,signal)=>readOriginalSkill({kcRoot:upstream,skill,signal})
  }:null

  const projectBindings=p1Capabilities?.projectBinding===true?await createProjectBindingStore({dataRoot,profileStorage}):null
  const mounts=new Map(),mounting=new Map(),entrants=new Set()
  // Private exact-owner continuation lineage. New HTTP roots never borrow
  // another already admitted operation's context. An accepted body and its
  // real service/bind descendants may complete while a refused fence is held.
  // Detached callbacks lose admission once their actual operation settles.
  const continuation=new AsyncLocalStorage()
  let permit=null,ready=input.updateLifecycleManaged!==true,disposing=false,disposed=false,cleanupFailed=false,closeProof=null
  const alive=()=>ready&&!disposing&&!own.signal.aborted
  const rootAdmission=()=>alive()&&!permit
  const admission=()=>alive()&&(!permit||entrants.has(continuation.getStore()))
  const claim=(root=false)=>{
    if(!(root?rootAdmission():admission()))throw new Fault('SCOPE_REQUIRED')
    const token=Object.freeze({});entrants.add(token)
    return Object.freeze({run(fn){if(!entrants.has(token))throw new Fault('SCOPE_REQUIRED');return continuation.run(token,fn)},close(){entrants.delete(token)}})
  }
  async function runAdmitted(fn,root=false){
    const operation=claim(root)
    try{return await operation.run(fn)}finally{operation.close()}
  }
  const guardRoute=route=>({...route,async handler(req,res,peer){
    if(!rootAdmission()){res.writeHead(503,{'content-type':'application/json; charset=utf-8','cache-control':'no-store'});res.end(JSON.stringify({error:'SCOPE_REQUIRED'}));return}
    return runAdmitted(()=>route.handler(req,res,peer),true)
  }})
  const allQuiet=()=>!cleanupFailed&&entrants.size===0&&mounts.size===0&&mounting.size===0&&
    [authority,service,registry,...[managedWorkspace,nativeCitations,nativeMessageSelection,nativeKc?.directory,nativeKc?.share,nativeKc?.wikiSkill,nativeKc?.federation,nativeKc?.activation].filter(Boolean)].every(x=>x?.updateIdle?.()===true)
  const proofSha=(epoch,checkpoint,stage)=>createHash('sha256').update(JSON.stringify({epoch,checkpoint,stage})).digest('hex')
  const updateOwner=Object.freeze({
    fence(identity){
      if(!ready||disposing||permit)throw new Fault('KC_UPDATE_UNQUALIFIED')
      if(!identity())throw new Fault('KC_UPDATE_UNQUALIFIED')
      let checkpoint=null,revoked=false,draining=false
      const epoch=randomUUID()
      const valid=()=>!revoked&&!disposing&&!own.signal.aborted&&permit===issued&&identity()
      const quiet=()=>valid()&&allQuiet()
      const issued=Object.freeze({epoch,valid,quiet,
        async drain(signal){
          if(!(signal instanceof AbortSignal)||!quiet()||draining)throw new Fault('KC_UPDATE_BUSY')
          draining=true
          try{if(standardLifecycle)await standardLifecycle.confirmReady(signal);const state=await registry.updateCheckpoint(signal);signal.throwIfAborted();if(!quiet())throw new Fault('KC_UPDATE_BUSY');checkpoint=state;return proofSha(epoch,state,'durable')}
          finally{draining=false}
        },
        reopen(){
          if(revoked||disposing||permit!==issued||!identity())throw new Fault('KC_UPDATE_UNQUALIFIED')
          revoked=true;permit=null
        },
        async confirmDisposed(signal){
          if(!(signal instanceof AbortSignal)||revoked||permit!==issued||!checkpoint||!disposing||!disposed||!closeProof||cleanupFailed||!allQuiet())throw new Fault('KC_UPDATE_UNQUALIFIED')
          signal.throwIfAborted()
          // This path never dereferences disposed Cordis scopes or a replaced
          // service. Read from the same original registry's pinned roots.
          if(standardLifecycle)await standardLifecycle.confirmDisposed(signal)
          const state=await registry.updateCheckpoint(signal,{afterDisposal:true})
          if(state!==checkpoint||!allQuiet()||permit!==issued||!disposed)throw new Fault('KC_UPDATE_STATE_CHANGED')
          signal.throwIfAborted();return proofSha(epoch,state,'disposed')
        }})
      permit=issued;return issued
    }
  })
  const mountLifecycle=Object.freeze({
    ready(){ready=true},
    guardRoute,
    onAgentCreated(agent){if(admission()&&authority.onAgentCreated(agent))return bindActiveAgent(agent)},
    ownerClosing(){disposing=true;ready=false},
    ownerClosed(){disposed=true;closeProof=true},
    ownerFailed(){cleanupFailed=true;ready=false}
  })
  const hostAlive=()=>!own.signal.aborted&&!nativeStorageUnavailableReason(windowsAdmission)
  const active=(scope,a)=>!!scope&&!scope.signal?.aborted&&hostAlive()&&ctx.agents.get(scope.session)===a
  if(nativeKc?.wikiSkill&&typeof Context==='function'&&typeof FileSystemSkillProvider==='function'&&typeof scopeOf==='function'){
    const transactionRoot=join(dataRoot,'kc-wikiskill-activation')
    let pin,windowsJournalHost
    if(process.platform==='win32'){
      // The existing trusted launcher and verified shared runtime are the
      // only inputs. No arbitrary folder or callback from a request, no ACL
      // change: prepare an empty ordinary child, then observe real privacy.
      if(await profileStorage.recheck()!==true)throw new Fault('WINDOWS_PROFILE_STORAGE_UNAVAILABLE')
      pin=await directory(transactionRoot,{create:true})
      if(pin.path!==transactionRoot)throw new Fault('KC_WIKISKILL_ACTIVATION_UNQUALIFIED')
      const privateStorage=await prepareWindowsPrivateStorage({dataRoot,transactionRoot:pin.path,python:verifiedSharedRuntime.pythonPath,signal:own.signal})
      if(await profileStorage.recheck()!==true)throw new Fault('WINDOWS_PROFILE_STORAGE_UNAVAILABLE')
      windowsJournalHost=Object.freeze({nativeModuleRoot,privateStorage})
    }else{
      await mkdir(transactionRoot,{recursive:true,mode:0o700})
      pin=await canonicalDir(transactionRoot)
      if(pin.path!==transactionRoot)throw new Fault('KC_WIKISKILL_ACTIVATION_UNQUALIFIED')
    }
    nativeKc.activation=await createWikiSkillActivation({transactionRoot:pin.path,Context,FileSystemSkillProvider,scopeOf,profileSkillRoots:[],
      ...(windowsJournalHost?{windowsJournalHost}:{}),resolveAuthority:async({authorityRef:scope,signal})=>{
      if(!scope||scope.surface==='library-manager'||signal?.aborted)return null
      const agent=await authority.currentEligibleAgent(scope)
      if(!active(scope,agent)||scope.signal.aborted)return null
      const actual=await authority.resolveAgentScope(agent)
      if(!actual||actual.signal!==scope.signal||['principal','project','session','task','grantGeneration'].some(k=>actual[k]!==scope[k]))return null
      const working=agent.ctx.get('workingDirectory')
      if(!working?.ensure||working.host(agent.session)!==undefined)return null
      const cwd=await working.ensure(agent,signal)
      if(!active(scope,agent)||signal?.aborted||!isAbsolute(cwd))return null
      return {principal:actual.principal,project:actual.project,agent,cwd}
    }})
  }

  const disposeAgent=a=>{const off=mounts.get(a);if(off){mounts.delete(a);off()}}
  let service
  // Trusted actual native composition opt-in only; no external MCP receipts.
  const nativeCitations=p1Capabilities?.nativeCitation===true&&p1Capabilities?.context===true&&platformCapabilities?.rawRead===true?createNativeCitationCollector(ctx,{resolveAgentScope:agent=>authority.resolveAgentScope(agent),publish:(agent,proof,signal)=>service.recordCitation(agent,proof,signal)}):null
  const nativeMessageSelection=p1Capabilities?.nativeMessageDistill===true&&p1Capabilities?.distill===true&&typeof nativeMaskScanner==='function'?createNativeMessageSelection(ctx,{resolveUiScope:peer=>authority.resolveUiScope(peer),resolveAgentScope:agent=>authority.resolveAgentScope(agent),scan:nativeMaskScanner}):null
  async function bindActiveAgent(agent){
    return runAdmitted(async()=>{
    const scope=await authority.resolveAgentScope(agent)
    if(!active(scope,agent))throw new Fault('SCOPE_REQUIRED')
    if(!mounts.has(agent)){
      if(mounting.has(agent))return mounting.get(agent)
      const pending=(async()=>{
        const close=installLiteAgentTools({agent,service,defineTool,nativeCitationEnabled:!!nativeCitations,nativeKcEnabled:!!nativeKc,nativeDocumentProcessingEnabled:!!nativeKc?.documentProcessor})
        let closeSkills
        try{
          if(nativeKc)closeSkills=await installOriginalKcSkills({agent,kcRoot:upstream,signal:scope.signal,scopeOf})
          if(!active(scope,agent))throw new Fault('SCOPE_REVOKED')
          mounts.set(agent,()=>{closeSkills?.();close()})
          scope.signal.addEventListener('abort',()=>disposeAgent(agent),{once:true})
          return true
        }catch(e){closeSkills?.();close();throw e}
      })()
      mounting.set(agent,pending)
      try{return await pending}finally{if(mounting.get(agent)===pending)mounting.delete(agent)}
    }
    return true
    })
  }
  service=createLiteService({updateAdmission:admission,runUpdateAdmitted:runAdmitted,startUpdateOperation:claim,registry,python,upstream,platformCapabilities,p1Capabilities,projectBindings,externalMcpQualified,nativeKc,unifiedProfileLibraries,managedWorkspace,
    resolveUiScope:async peer=>{const scope=await authority.resolveUiScope(peer);return hostAlive()?scope:null},
    resolveAgentScope:async agent=>{const scope=await authority.resolveAgentScope(agent);return active(scope,agent)||authority.isExternalActor?.(agent,scope)===true?scope:null},
    authorizeNativeSourceTools:({authorityScope,docVersions,signal})=>nativeSourceCapabilities({ctx,authority,scope:authorityScope,active,docVersions,signal}),
    canUseNativeAgent:async scope=>{const agent=await authority.currentEligibleAgent(scope);return active(scope,agent)&&!!agent.model?.current?.()?.provider&&!!agent.model?.current?.()?.model},
    authorizeExternalAgent:typeof authority.authorizeExternalAgent==='function'?input=>authority.authorizeExternalAgent(input):null,
    isKnownExternalActor:typeof authority.isKnownExternalActor==='function'?actor=>authority.isKnownExternalActor(actor):null,
    humanCapabilities:async scope=>{const caps=await authority.humanCapabilities(scope);return nativeMessageSelection?{...caps,canDistill:caps?.canCompile===true&&scope.surface!=='library-manager'}:caps},
    humanApproval:input=>authority.authorizeHumanApproval(input),
    authorizeSourceRead:input=>authority.authorizeSourceRead(input),
    authorizeProjectBinding:typeof authority.authorizeProjectBinding==='function'?input=>authority.authorizeProjectBinding(input):null,
    verifyCitation:nativeCitations?input=>nativeCitations.verify(input):typeof authority.verifyCitation==='function'?input=>authority.verifyCitation(input):null,
    nativeCitations,
    nativeMessageSelection,
    authorizeSessionSelection:nativeMessageSelection?input=>nativeMessageSelection.resolve(input):typeof authority.authorizeSessionSelection==='function'?input=>authority.authorizeSessionSelection(input):null,
    requestAgentBuild:async ({internalAuthority:scope,draftId,instruction,mode,signal,bindAgent})=>{
      if(!signal||signal.aborted||own.signal.aborted)throw new Fault('SCOPE_REVOKED')
      const agent=await authority.currentEligibleAgent(scope)
      if(!agent||!active(scope,agent)||typeof agent.followup!=='function'||typeof agent.model?.current!=='function')throw new Fault('NATIVE_AGENT_REQUIRED')
      const model=agent.model.current();if(!model?.provider||!model?.model)throw new Fault('NATIVE_MODEL_REQUIRED')
      // Bind exactly the already selected real PAIR Agent, not a synthetic or model-supplied identity.
      await authority.bindCompileAgent(scope,agent,draftId,signal)
      if(!active(scope,agent)||signal.aborted)throw new Fault('SCOPE_REVOKED')
      await bindAgent(agent)
      await bindActiveAgent(agent)
      // Native followup uses the current eligible agent's existing selected model.
      // It does not copy/create a provider credential or inject the original document.
      const originalSkill=nativeKc?await nativeKc.readSkill(mode==='compile'?'ingest':mode==='wikiskill-dossier'?'wikiskill':'distill-session',signal):null
      if(signal.aborted||!active(scope,agent))throw new Fault('SCOPE_REVOKED')
      await agent.followup(createUserMessage({content:[{type:'text',text:
        'PAIR KB Lite: user requested a reviewed compile for draft '+draftId+
        (mode==='compile'?'. Use the native ingest skill and explicitly selected source versions. Choose available tools as appropriate; submit a private candidate only. Do not approve or publish.\n'+instruction+'\n\nNative task ingest skill:\n'+nativeIngestSkill:mode==='wikiskill-dossier'?'. Use only the explicitly selected redacted diagnosis suggestions; submit actual private pattern dossier/index/log changes via the requested tool. No raw transcript, install, activation or publication.\n'+instruction:'. Use the scoped excerpt and submit tools only. Do not approve or publish.\n'+instruction)+(originalSkill?'\n\nPinned original Knowledge Compiler '+originalSkill.id+' Skill (original source; execute only via the current PAIR authorized source/candidate tools; unsupported external/hook operations need separate user authorization):\n'+originalSkill.markdown:'')}],
        source:{kind:'user'}}))
    }
  })
  const offOwner=provideLiteService(ctx,service,{defineTool,updateOwner})
  const offAgent=typeof ctx.on==='function'?ctx.on('agent/disposed',({agent})=>disposeAgent(agent)):null
  const dispose=async()=>{own.abort();nativeKc?.directory.close();await nativeKc?.share?.close();await nativeKc?.wikiSkill?.close();await nativeKc?.federation?.close();for(const a of [...mounts.keys()])disposeAgent(a);nativeMessageSelection?.close();await nativeCitations?.close();await service.close();await registry.closeKcOutputs?.();if(typeof offAgent==='function')offAgent();if(typeof offOwner==='function')offOwner()}
  // Private composition callback for the Windows connector only. Reobserve
  // the same registry-bound physical profile, not a new root or a user path.
  // No identity data or filesystem capability is returned.
  const confirmExternalProfile=profileStorage?async()=>{
    if(!hostAlive())throw new Fault('SCOPE_REVOKED')
    if(await profileStorage.recheck()!==true||await privateRootStorage.verifyPrivateEntry({path:privateRootPin.path,kind:'directory',identity:privateRootPin.identity,signal:own.signal})!==true||!hostAlive())throw new Fault('SCOPE_REVOKED')
    return true
  }:null
  return Object.freeze({service,bindActiveAgent,disposeAgent,dispose,mountLifecycle,...(confirmExternalProfile?{confirmExternalProfile}:{})})
}
