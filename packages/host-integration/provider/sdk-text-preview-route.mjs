// C226a: same canonical Provider owner, explicit synthetic developer preview.
// Never exports a general provider credential or enables SDK execution.
import {createHash,randomUUID} from 'node:crypto'
import {symbols} from '@deepseek-ai/cordis'
const fail=code=>{throw Error(code)}
const provider='opencode-go', reference='PAIR_SDK_PREVIEW_FIXTURE_KEY'
const synthetic='pair-sdk-preview-fixture-v1'
const uuid=/^[a-f0-9]{8}-[a-f0-9]{4}-4[a-f0-9]{3}-[89ab][a-f0-9]{3}-[a-f0-9]{12}$/u
const modelId=/^[a-zA-Z0-9][a-zA-Z0-9_.-]{0,127}$/u
const original=value=>value&&(Reflect.get(value,symbols.original)??value)
const hash=value=>createHash('sha256').update(JSON.stringify(value)).digest('hex')
const strictLoopback=value=>{
  if(typeof value!=='string'||!/^http:\/\/127\.0\.0\.1:[1-9][0-9]{0,4}\/v1$/u.test(value))fail('PAIR_SDK_PREVIEW_ENDPOINT_UNQUALIFIED')
  const u=new URL(value)
  if(!u.port||u.href!==value||Number(u.port)>65535)fail('PAIR_SDK_PREVIEW_ENDPOINT_UNQUALIFIED')
  return value
}
/** Called only from the actual canonical Provider's mounted owner closure. */
export function mountSdkTextPreviewRoute({ctx,config,own,profiles,adapter,resolveApiKey,beginNativeUse,runNativeUse}){
  if(config.sdkTextPreview!==true&&config.sdkGeneralText!==true)return
  const sharedNativeUse=typeof beginNativeUse==='function'&&typeof runNativeUse==='function'
  if(!sharedNativeUse&&(beginNativeUse!==undefined||runNativeUse!==undefined))fail('PAIR_SDK_PROFILE_USE_REQUIRED')
  // Old explicit preview profiles remain readable/qualifiable; V5 factory
  // requires the exact live native-use lease, never this legacy path.
  const use=sharedNativeUse?runNativeUse:operation=>operation()
  if(ctx.fiber.entry?.options.id!=='llm-pi-ai')fail('PAIR_SDK_PREVIEW_CANONICAL_ROW_REQUIRED')
  const owner=ctx.get('llm'),credential=ctx.get('credentials')
  if(!owner||!credential)fail('PAIR_SDK_PREVIEW_OWNER_REQUIRED')
  let epoch=0,closed=false
  const live=new Set()
  const invalidate=()=>{epoch++;for(const lease of live)lease.abort(Error('PAIR_SDK_PREVIEW_ROUTE_WITHDRAWN'));live.clear()}
  ctx.on('credentials/reference-updated',ref=>{if(ref===reference)invalidate()})
  // This preview's canonical opencode-go resolver consumes only the exact
  // credential reference above. Structured CredentialKey records (such as a
  // different device's browser-session grant) are a separate native namespace
  // and cannot change that reference. Owner/config/revision checks remain.
  ctx.on('internal/config',(fiber,next)=>{if(fiber===ctx.fiber)invalidate();return next()})
  ctx.on('dispose',()=>{closed=true;invalidate()})
  const active=()=>{
    ctx.fiber.assertActive()
    if(closed||(config.sdkTextPreview!==true&&config.sdkGeneralText!==true)||original(ctx.get('llm'))!==original(owner)||
      original(ctx.get('credentials'))!==original(credential)||original(ctx.get('pairSdkTextPreviewRoute'))!==service)
      fail('PAIR_SDK_PREVIEW_OWNER_WITHDRAWN')
  }
  const modeActive=version=>{active();if(version===2?config.sdkTextPreview!==true:version===3?config.sdkGeneralText!==true:true)fail('PAIR_SDK_PREVIEW_OWNER_WITHDRAWN')}
  const leases=new WeakSet()
  const service=Object.freeze({
    owns(lease){active();return leases.has(lease)},
    async discover(signal,contractVersion=2){return use(async()=>{
      modeActive(contractVersion);signal?.throwIfAborted()
      const configured=config.providers.get()[provider]?.models
      if(configured?.length!==1)fail('PAIR_SDK_PREVIEW_PROFILE_UNQUALIFIED')
      const lease=await service.open({provider,model:configured[0].id,sdkSessionId:randomUUID(),...contractVersion===3?{contractVersion}:{}},signal)
      try{await lease.assertUsable(signal);lease.assertCurrentNow(signal);return Object.freeze({provider,model:lease.route.model})}
      finally{lease.close()}
    })},
    async open(request,signal){return use(async()=>{
      const contractVersion=request?.contractVersion??2
      modeActive(contractVersion);signal?.throwIfAborted()
      if(!request||Object.keys(request).sort().join('|')!==['model','provider','sdkSessionId',
        ...Object.hasOwn(request,'contractVersion')?['contractVersion']:[],...Object.hasOwn(request,'expectedRevision')?['expectedRevision']:[],...Object.hasOwn(request,'hostSessionId')?['hostSessionId']:[]].sort().join('|')||
        Object.hasOwn(request,'hostSessionId')&&(typeof request.hostSessionId!=='string'||!request.hostSessionId.startsWith('session-')||!uuid.test(request.hostSessionId.slice(8)))||
        Object.hasOwn(request,'contractVersion')&&request.contractVersion!==3||request.provider!==provider||typeof request.model!=='string'||!modelId.test(request.model)||
        typeof request.sdkSessionId!=='string'||!uuid.test(request.sdkSessionId)||
        request.expectedRevision!==undefined&& (typeof request.expectedRevision!=='string'||!/^[0-9a-f]{64}$/u.test(request.expectedRevision)))
        fail('PAIR_SDK_PREVIEW_SELECTION_UNQUALIFIED')
      const selectedModel=request.model,sdkSessionId=request.sdkSessionId,hostSessionId=request.hostSessionId,capturedEpoch=epoch
      const all=config.providers.get(),raw=all[provider],selected=profiles().get(provider)
      if(!raw||!selected||own().get(provider)!==selected||raw.apiKeyEnv!==reference||
        (contractVersion===2?raw.api!=='openai-completions':!['openai-completions','openai-responses'].includes(raw.api))||Object.keys(raw.headers??{}).length||
        Object.keys(raw.modelOverrides??{}).length||raw.models?.length!==1||
        raw.models[0].id!==selectedModel||raw.models[0].input?.join(',')!=='text')
        fail('PAIR_SDK_PREVIEW_PROFILE_UNQUALIFIED')
      const baseUrl=strictLoopback(raw.baseURL)
      const snapshot=adapter.current(),descriptor=adapter.modelOf(snapshot,provider,selectedModel)
      if(descriptor.api!==raw.api||descriptor.baseUrl!==baseUrl||
        typeof descriptor.id!=='string'||!modelId.test(descriptor.id)||descriptor.input?.join(',')!=='text')
        fail('PAIR_SDK_PREVIEW_MODEL_UNQUALIFIED')
      const route=Object.freeze({provider,model:selectedModel,wireModel:descriptor.id,wireApi:descriptor.api,baseUrl,...contractVersion===3?{generalText:true}:{},
        revision:hash([provider,selectedModel,descriptor.id,descriptor.api,baseUrl,descriptor.contextWindow,descriptor.maxTokens])})
      if(request.expectedRevision!==undefined&&request.expectedRevision!==route.revision)
        fail('PAIR_SDK_PREVIEW_ROUTE_REVISION_CHANGED')
      let retired=false
      const lifetime=new AbortController()
      const check=(s)=>{
        modeActive(contractVersion);s?.throwIfAborted()
        if(retired||epoch!==capturedEpoch||config.providers.get()!==all||profiles().get(provider)!==selected||own().get(provider)!==selected||adapter.current()!==snapshot)
          fail('PAIR_SDK_PREVIEW_ROUTE_WITHDRAWN')
        const directory=owner.listConfigurableProviders().filter(row=>row.provider===provider)
        if(directory.length!==1||directory[0].settingsNs!=='llm-pi-ai'||directory[0].settingsPath?.join('.')!=='providers.opencode-go')
          fail('PAIR_SDK_PREVIEW_ROUTE_OWNER_CHANGED')
      }
      const prove=async(s)=>{
        check(s)
        const info=await owner.resolveModelInfo(provider,selectedModel,s)
        check(s)
        const exact=adapter.modelInfo(snapshot,provider,selectedModel)
        if(info.provider!==provider||info.id!==selectedModel||info.name!==exact.name||
          JSON.stringify(info.inputModalities)!==JSON.stringify(exact.inputModalities)||
          info.context?.contextWindow!==exact.context?.contextWindow)fail('PAIR_SDK_PREVIEW_ROUTE_OWNER_CHANGED')
      }
      await prove(signal)
      const tokenFor=async s=>use(async()=>{
        await prove(s)
        const token=await resolveApiKey(provider,selected,s)
        check(s)
        if(token!==synthetic)fail('PAIR_SDK_PREVIEW_SYNTHETIC_KEY_REQUIRED')
        await prove(s);check(s)
        return token
      })
      check(signal);live.add(lifetime)
      const admitted=Object.freeze({route,sdkSessionId,hostSessionId,...contractVersion===3?{contractVersion}: {},signal:lifetime.signal,
        assertCurrent:s=>use(()=>prove(s)),assertCurrentNow:check,
        ...sharedNativeUse?{beginNativeRequest(s){check(s);return beginNativeUse()}}:{},
        async assertUsable(s){await tokenFor(s);check(s)},
        async getBearerToken(invocation,s){
          if(invocation?.providerName!==provider||invocation?.sessionId!==sdkSessionId)fail('PAIR_SDK_PREVIEW_CALLBACK_MISMATCH')
          return tokenFor(s)
        },
        close(){retired=true;live.delete(lifetime);lifetime.abort(Error('PAIR_SDK_PREVIEW_ROUTE_WITHDRAWN'))}
      })
      leases.add(admitted);return admitted
    })}
  })
  ctx.provide('pairSdkTextPreviewRoute',service)
}
