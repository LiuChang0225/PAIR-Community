/** Explicit RC5 local-BYOK candidate for the original canonical Provider owner.
 * No legacy fixture policy or credentials are accepted. This host-only lease is
 * not an Agent admission; the actual native Controller/Factory must separately
 * authorize the workspace, V5 publication and execution before dispatch. */
import {createHash,randomUUID} from 'node:crypto'
import {realpath,stat} from 'node:fs/promises'
import {isDeepStrictEqual} from 'node:util'
import {symbols} from '@deepseek-ai/cordis'
import {createSystemMessage,createAssistantMessage,createToolResultMessage} from '@deepseek-ai/dsh-llm'
import {parseSdkChatRequest,sdkHostChatResponse} from './sdk-host-inference.mjs'

const fail=code=>{throw Error(code)}
const safeProvider=/^[a-zA-Z0-9][a-zA-Z0-9_.-]{0,63}$/u
const internalBaseUrl='https://pair.invalid/v1',internalAlias='pair-model'
const original=value=>value&&(Reflect.get(value,symbols.original)??value)
const hash=value=>createHash('sha256').update(JSON.stringify(value)).digest('hex')
const uuid=/^[a-f0-9]{8}-[a-f0-9]{4}-4[a-f0-9]{3}-[89ab][a-f0-9]{3}-[a-f0-9]{12}$/u
const sessionId=value=>typeof value==='string'&&value.startsWith('session-')&&uuid.test(value.slice(8))
const modelId=/^[a-zA-Z0-9][a-zA-Z0-9_.-]{0,127}$/u
const credentialRef=/^[A-Za-z_][A-Za-z0-9_]{0,127}$/u
const routeOwnerSlot='pairSdkTextPreviewRoute'
const runtimeIdentity={sdkVersion:'2.0.16',runtimeVersion:'1.0.129',runtimeProtocol:4}
const strictNativeProfile=ctx=>{
  const profile=original(ctx.get('profileContext'))
  const nativeUse=profile&&Reflect.getOwnPropertyDescriptor(profile,Symbol.for('@pair/native-profile-credential-request-use/v1'))?.value
  if(!nativeUse||typeof nativeUse.assertOpen!=='function'||typeof nativeUse.enter!=='function')fail('PAIR_SDK_LOCAL_PRODUCT_PROFILE_REQUIRED')
  nativeUse.assertOpen()
  return {profile,nativeUse}
}
const engineOwners=ctx=>{
  const host=original(ctx.get('pairNativeSessionHost')),persistence=original(ctx.get('sessionPersistence')),workspace=original(ctx.get('workspaceRegistry'))
  // The actual canonical product V5 owner and its profile marker are prerequisites.
  // Never activate/migrate a profile here. Legacy V4 remains a valid Pi profile.
  if(host?.generation!==5||typeof persistence?.createNativePublication!=='function'||typeof persistence?.resolveOwner!=='function'||
     persistence.providerNativeSystemToolErrorsEnabled!==true||!workspace)fail('PAIR_SDK_LOCAL_PRODUCT_V5_REQUIRED')
  const runtime=original(ctx.get('pairCopilotRuntime'))
  if(!runtime||!Object.isFrozen(runtime)||!runtime.signal||runtime.signal.aborted||typeof runtime.load!=='function'||typeof runtime.assertCurrent!=='function'||
     !Object.keys(runtimeIdentity).every(key=>runtime.identity?.[key]===runtimeIdentity[key]))fail('PAIR_COPILOT_RUNTIME_UNAVAILABLE')
  runtime.assertCurrent()
  return {host,persistence,workspace,runtime}
}

export function mountSdkLocalProductRoute({ctx,config,own,profiles,adapter,beginNativeUse,runNativeUse,providers}){
  if(config.sdkHostProductText!==true)return
  if(config.sdkTextPreview===true||config.sdkGeneralText===true||ctx.get('pairTextFixturePolicy'))fail('PAIR_SDK_LOCAL_PRODUCT_FIXTURE_CONFLICT')
  if(!(providers instanceof Set)||ctx.fiber.entry?.options.id!=='llm-pi-ai'||typeof beginNativeUse!=='function'||typeof runNativeUse!=='function')fail('PAIR_SDK_LOCAL_PRODUCT_OWNER_REQUIRED')
  const profileSeat=strictNativeProfile(ctx)
  const llm=ctx.get('llm')
  if(!llm)fail('PAIR_SDK_LOCAL_PRODUCT_OWNER_REQUIRED')
  let credentialsOwner
  let epoch=0,closed=false
  const live=new Set(),leases=new WeakSet()
  const invalidate=()=>{
    epoch++
    for(const lifetime of live)lifetime.abort(Error('PAIR_SDK_LOCAL_PRODUCT_ROUTE_WITHDRAWN'))
    live.clear()
  }
  // Credential changes can revoke an admitted route. Over-invalidation
  // here is deliberate: no stale credential or route survives a native update.
  ctx.on('credentials/reference-updated',invalidate)
  ctx.on('credentials/record-updated',invalidate)
  ctx.on('internal/config',(fiber,next)=>{if(fiber===ctx.fiber)invalidate();return next()})
  ctx.on('dispose',()=>{closed=true;invalidate()})
  const active=signal=>{
    ctx.fiber.assertActive();signal?.throwIfAborted()
    const current=strictNativeProfile(ctx),credentials=original(ctx.get('credentials'))
    if(!credentials)fail('PAIR_SDK_LOCAL_PRODUCT_OWNER_REQUIRED')
    credentialsOwner??=credentials
    if(closed||config.sdkHostProductText!==true||config.sdkTextPreview===true||config.sdkGeneralText===true||ctx.get('pairTextFixturePolicy')||
        current.profile!==profileSeat.profile||current.nativeUse!==profileSeat.nativeUse||original(ctx.get('llm'))!==original(llm)||credentials!==credentialsOwner||
        original(ctx.get(routeOwnerSlot))!==service)fail('PAIR_SDK_LOCAL_PRODUCT_OWNER_WITHDRAWN')
  }
  const open=async(request,signal,discoverOnly=false)=>runNativeUse(async()=>{
    active(signal)
    const owners=engineOwners(ctx)
    try{await owners.runtime.load()}catch{fail('PAIR_COPILOT_RUNTIME_UNAVAILABLE')}
    active(signal);if(engineOwners(ctx).runtime!==owners.runtime)fail('PAIR_COPILOT_RUNTIME_UNAVAILABLE')
    const capturedEpoch=epoch
    if(!request||request.contractVersion!==3||!safeProvider.test(request.provider??'')||!providers.has(request.provider)||!modelId.test(request.model??'')||
        !uuid.test(request.sdkSessionId??'')||!sessionId(request.hostSessionId)||
        (request.expectedRevision!==undefined&&!/^[a-f0-9]{64}$/u.test(request.expectedRevision))||
        Object.keys(request).some(name=>!['provider','model','sdkSessionId','hostSessionId','contractVersion','expectedRevision','workspaceId'].includes(name)))
      fail('PAIR_SDK_LOCAL_PRODUCT_SELECTION_UNQUALIFIED')
    const provider=request.provider,selectedModel=request.model,sdkSessionId=request.sdkSessionId,hostSessionId=request.hostSessionId
    const workspace=discoverOnly?undefined:owners.workspace.get(request.workspaceId)
    const cwd=workspace?owners.workspace.environments.mainDirectory(workspace.defaultEnvironmentId):undefined
    if(!discoverOnly&&(!workspace||typeof cwd!=='string'||await realpath(cwd)!==cwd||!(await stat(cwd)).isDirectory()))fail('PAIR_SDK_LOCAL_PRODUCT_WORKSPACE_ADMISSION_REQUIRED')
    const all=config.providers.get(),raw=all[provider],selected=profiles().get(provider)
    if(!raw||!selected||own().get(provider)!==selected||Object.keys(raw.headers??{}).length)
      fail('PAIR_SDK_LOCAL_PRODUCT_PROFILE_UNQUALIFIED')
    const snapshot=adapter.current(),descriptor=adapter.modelOf(snapshot,provider,selectedModel)
    if(typeof descriptor.id!=='string'||!descriptor.id||!descriptor.input?.includes('text')||typeof descriptor.api!=='string')
      fail('PAIR_SDK_LOCAL_PRODUCT_MODEL_UNQUALIFIED')
    // SDK never receives the provider endpoint, credential or protocol.
    // Native route facts are nonsecret durable binding inputs only.
    const route=Object.freeze({provider,model:selectedModel,wireModel:descriptor.id,wireApi:'host-native',baseUrl:internalBaseUrl,generalText:true,
      revision:hash(['host-native-v1',provider,selectedModel,descriptor.id,descriptor.api,descriptor.baseUrl,raw,descriptor.contextWindow,descriptor.maxTokens])})
    if(request.expectedRevision!==undefined&&request.expectedRevision!==route.revision)fail('PAIR_SDK_LOCAL_PRODUCT_ROUTE_REVISION_CHANGED')
    const lifetime=new AbortController()
    const signalOf=AbortSignal.any([lifetime.signal,owners.runtime.signal])
    let retired=false,activeRequests=0
    const check=s=>{
      active(s);signalOf.throwIfAborted()
      const current=engineOwners(ctx)
      if(retired||current.host!==owners.host||current.persistence!==owners.persistence||current.workspace!==owners.workspace||current.runtime!==owners.runtime||
          capturedEpoch!==epoch||config.providers.get()!==all||profiles().get(provider)!==selected||own().get(provider)!==selected||adapter.current()!==snapshot)
        fail('PAIR_SDK_LOCAL_PRODUCT_ROUTE_WITHDRAWN')
      if(workspace&&(owners.workspace.get(request.workspaceId)!==workspace||owners.workspace.environments.mainDirectory(workspace.defaultEnvironmentId)!==cwd))fail('PAIR_SDK_LOCAL_PRODUCT_WORKSPACE_WITHDRAWN')
      const directory=llm.listConfigurableProviders().filter(row=>row.provider===provider)
      if(directory.length!==1||directory[0].settingsNs!=='llm-pi-ai'||directory[0].settingsPath?.join('.')!=='providers.'+provider)
        fail('PAIR_SDK_LOCAL_PRODUCT_OWNER_CHANGED')
    }
    const prove=async s=>{
      check(s)
      const info=await llm.resolveModelInfo(provider,selectedModel,s)
      check(s)
      const exact=adapter.modelInfo(snapshot,provider,selectedModel)
      if(info.provider!==provider||info.id!==exact.id||info.name!==exact.name||
          JSON.stringify(info.inputModalities)!==JSON.stringify(exact.inputModalities)||info.context?.contextWindow!==exact.context?.contextWindow)
        fail('PAIR_SDK_LOCAL_PRODUCT_OWNER_CHANGED')
    }
    const boundSession=async s=>{
      check(s)
      // A discovered configuration is not a credential handoff permit.
      // The same physical V5 owner must have admitted this exact new engine
      // identity before a token can be returned to the SDK callback.
      const observed=await owners.persistence.resolveOwner(hostSessionId,{signal:s})
      check(s)
      const binding=observed?.owner?.binding,ref=binding?.routeRef
      if(observed?.owner?.kind!=='v5'||observed.owner.id!==hostSessionId||observed.header?.id!==hostSessionId||
        observed.hostReceiptSchema!==2||binding?.engineId!=='copilot-sdk'||binding.engineContractVersion!==8||binding.recoveryId!==sdkSessionId||
        observed.header.cwd!==cwd||ref?.provider!==route.provider||ref.model!==route.model||ref.wireApi!==route.wireApi||ref.revision!==route.revision)
        fail('PAIR_SDK_LOCAL_PRODUCT_SESSION_REQUIRED')
      const membership=owners.workspace.captureBoundTextMembership(hostSessionId)
      if(membership.workspaceId!==request.workspaceId||membership.cwd!==cwd||membership.directory!==cwd||!workspace.sessionIds.includes(hostSessionId))fail('PAIR_SDK_LOCAL_PRODUCT_WORKSPACE_ADMISSION_REQUIRED')
      const projection=await owners.persistence.readBoundNativeProjection(hostSessionId,{signal:s})
      check(s)
      if(!projection.initialPermission||projection.header.id!==hostSessionId||projection.header.cwd!==cwd)fail('PAIR_PERMISSION_BOOTSTRAP_REQUIRED')
      const sessions=ctx.get('sessions'),session=sessions?.get(hostSessionId)
      if(!session||typeof sessions.isReceiptBound!=='function'||!sessions.isReceiptBound(session))fail('PAIR_SDK_LOCAL_PRODUCT_SESSION_REQUIRED')
      owners.workspace.assertBoundTextMembership(session,membership,s??signalOf)
    }
    await prove(signal);check(signal);live.add(lifetime)
    const lease=Object.freeze({kind:'host-product',route,sdkSessionId,hostSessionId,workspaceId:request.workspaceId,cwd,contractVersion:3,signal:signalOf,
      paths(){check();if(discoverOnly||typeof owners.host.sdkStatePath!=='function')fail('PAIR_SDK_LOCAL_PRODUCT_WORKSPACE_ADMISSION_REQUIRED');return Object.freeze({workspace:cwd,baseDirectory:owners.host.sdkStatePath(hostSessionId)})},
      async prepareState(resume,s){check(s);const state=await owners.host.stateDirectory(hostSessionId,lease,resume);check(s);if(state!==lease.paths().baseDirectory)fail('PAIR_SDK_PRODUCT_STATE_INVALID')},
      assertCurrent:s=>runNativeUse(()=>prove(s)),assertCurrentNow:check,
      async assertNativeSession(s){return runNativeUse(()=>boundSession(s))},
      beginNativeRequest(s){check(s);if(discoverOnly)fail('PAIR_SDK_LOCAL_PRODUCT_SESSION_REQUIRED');const leave=beginNativeUse();if(typeof leave!=='function')fail('PAIR_SDK_LOCAL_PRODUCT_PROFILE_REQUIRED');activeRequests++;let done=false;return()=>{if(done)return;done=true;activeRequests--;leave()}},
      async assertUsable(s){await prove(s);check(s)},
      // Product kernel may only dispatch through the original Provider owner;
      // it cannot obtain a bearer token or direct endpoint.
      async getBearerToken(){fail('PAIR_SDK_PRODUCT_DIRECT_CREDENTIAL_FORBIDDEN')},
      async infer(request,s,toolAuthority){
        if(discoverOnly||activeRequests!==1)fail('PAIR_SDK_LOCAL_PRODUCT_WORKSPACE_ADMISSION_REQUIRED')
        const combined=AbortSignal.any([signalOf,...s?[s]:[]])
        await boundSession(combined)
        if(toolAuthority){
          const agent=ctx.get('agents')?.get(hostSessionId),tools=ctx.get('tools')
          if(!agent||!tools||!Array.isArray(toolAuthority.declarations)||!Object.isFrozen(toolAuthority.declarations))
            fail('PAIR_SDK_HOST_TOOL_SELECTION_INVALID')
          const visible=tools.getAll(agent).filter(d=>Reflect.getOwnPropertyDescriptor(d,Symbol.for('@pair/native-sdk-text-tool/v1'))?.value===true)
          if(visible.length!==toolAuthority.declarations.length||visible.some((d,i)=>tools.getRegistration(d.name,agent)!==d||
              !isDeepStrictEqual({name:d.name,description:d.description,parameters:d.parameters},toolAuthority.declarations[i])))
            fail('PAIR_SDK_HOST_TOOL_SELECTION_INVALID')
        }
        // The durable native witness, never SDK message flags, identifies
        // the only supported error history (FS_NOT_FOUND).
        let toolResults
        const parserAuthority=toolAuthority&&Object.freeze({declarations:toolAuthority.declarations,async assertHistory(history,s){
          const outcomes=await toolAuthority.assertHistory(history,s)
          if(!Array.isArray(outcomes)||!Object.isFrozen(outcomes)||outcomes.length!==history.length||
             outcomes.some((o,i)=>!Object.isFrozen(o)||o.id!==history[i].id||typeof o.isError!=='boolean'))
            fail('PAIR_SDK_HOST_TOOL_HISTORY_INVALID')
          toolResults=new Map(outcomes.map(o=>[o.id,o.isError]))
        }})
        const body=await parseSdkChatRequest(request,internalAlias,combined,parserAuthority)
        if(toolAuthority&&!toolResults)fail('PAIR_SDK_HOST_TOOL_HISTORY_INVALID')
        const messages=body.messages.map(({role,text,toolCalls,callId})=>role==='system'?createSystemMessage(text):role==='assistant'?
          createAssistantMessage({content:[...text?[{type:'text',text}]:[],...(toolCalls??[]).map(c=>({type:'tool-call',id:c.id,name:c.name,arguments:c.arguments}))],source:{provider,model:selectedModel}}):
          role==='tool'?createToolResultMessage({callId,content:[{type:'text',text}],isError:toolResults.get(callId)}):
          Object.freeze({role:'user',content:[{type:'text',text}]}))
        await prove(combined)
        const prepared=await llm.prepareCall({provider,model:selectedModel},combined)
        await boundSession(combined);check(combined)
        if(prepared.config.provider!==provider||prepared.config.model!==selectedModel||activeRequests!==1)
          fail('PAIR_SDK_LOCAL_PRODUCT_OWNER_CHANGED')
        return sdkHostChatResponse(streamSignal=>{
          check(streamSignal);if(activeRequests!==1)fail('PAIR_SDK_LOCAL_PRODUCT_WORKSPACE_ADMISSION_REQUIRED')
          const upstream=prepared.stream({...prepared.config,messages,...toolAuthority?{tools:[...toolAuthority.declarations]}:{},signal:streamSignal,sessionId:hostSessionId})
          return (async function*(){for await(const chunk of upstream){check(streamSignal);if(activeRequests!==1)fail('PAIR_SDK_LOCAL_PRODUCT_WORKSPACE_ADMISSION_REQUIRED');yield chunk}})()
        },{model:internalAlias,signal:combined,id:'chatcmpl-pair-'+randomUUID(),createdAt:Date.now(),toolAuthority})
      },
      close(){retired=true;live.delete(lifetime);lifetime.abort(Error('PAIR_SDK_LOCAL_PRODUCT_ROUTE_WITHDRAWN'))}
    })
    leases.add(lease);return lease
  })
  const service=Object.freeze({kind:'host-product',qualification:'provider-native-system-tool-errors',
    owns(lease){active();return leases.has(lease)&&!lease.signal.aborted},
    async discover(signal,contractVersion=3){
      active(signal)
      if(contractVersion!==3)fail('PAIR_SDK_LOCAL_PRODUCT_SELECTION_UNQUALIFIED')
      // Catalogue discovery is existing owner metadata, never authentication.
      const rawProviders=config.providers.get(),snapshot=adapter.current(),found=[]
      for(const provider of Object.keys(rawProviders)){
        const selected=own().get(provider);if(!providers.has(provider)||!selected||selected!==profiles().get(provider)||Object.keys(rawProviders[provider]?.headers??{}).length)continue
        for(const model of snapshot.models.getModels(provider)){
          if(!model.input?.includes('text')||!modelId.test(model.id))continue
          const lease=await open({provider,model:model.id,sdkSessionId:randomUUID(),hostSessionId:'session-'+randomUUID(),contractVersion:3},signal,true)
          try{await lease.assertUsable(signal);lease.assertCurrentNow(signal);found.push(Object.freeze({provider,model:model.id}))}
          finally{lease.close()}
        }
      }
      active(signal);if(config.providers.get()!==rawProviders||adapter.current()!==snapshot)fail('PAIR_SDK_LOCAL_PRODUCT_ROUTE_WITHDRAWN')
      return Object.freeze({kind:'host-product',models:Object.freeze(found),tools:false})
    },
    open(request,signal){return open(request,signal)}
  })
  // The same native Provider service slot is owned by exactly one route
  // owner. A legacy qualification and this production candidate cannot coexist.
  ctx.provide(routeOwnerSlot,service)
}
