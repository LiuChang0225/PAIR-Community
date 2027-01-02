// Isolated C1 SDK adapter prototype; deliberately not registered in the PAIR
// factory or production session writer. No credentials are read here.
import { randomUUID } from 'node:crypto';
import {isDeepStrictEqual} from 'node:util';
import { realpath } from 'node:fs/promises';
import {dirname,relative,isAbsolute,sep} from 'node:path';

export const engineIdentity = Object.freeze({
  engineId: 'copilot-sdk', engineContractVersion: 1, sdkVersion: '2.0.16', runtimeVersion: '1.0.129', runtimeProtocol:4,
});
const opaque = value => typeof value === "string" && /^[A-Za-z0-9_-]{1,100}$/u.test(value);
const providerId=value=>typeof value==='string'&&/^[a-zA-Z0-9][a-zA-Z0-9_.-]{0,63}$/u.test(value);
const internalBaseUrl='https://pair.invalid/v1',internalAlias='pair-model',internalChatUrl=internalBaseUrl+'/chat/completions';
const supportedApis = new Map([['openai-responses','responses'], ['openai-completions','completions']]);
const readTool = 'pair_read_fixture';
function requireBinding(route, binding) {
  if (!Object.isFrozen(route) || !Object.isFrozen(route?.model) || !Object.isFrozen(binding) || binding?.engineId !== engineIdentity.engineId ||
      ![1,2,3,4,5,6,7,8].includes(binding.engineContractVersion) ||
      !opaque(binding.sessionId) || !opaque(binding.sdkSessionId) ||
      !opaque(binding.routeId) || !opaque(binding.routeRevision) ||
      route?.sessionId !== binding.sessionId || route?.routeId !== binding.routeId ||
      route.revision !== binding.routeRevision ||
      route.model?.id !== binding.modelId || !(supportedApis.has(route.api)||route.hostInference===true&&route.api==='host-native') ||
      !(route.hostInference===true?providerId(route.provider):opaque(route.provider)) || (binding.engineContractVersion>=3?(typeof route.model.id!=='string'||!/^[a-zA-Z0-9][a-zA-Z0-9_.-]{0,127}$/u.test(route.model.id)):!opaque(route.model.id)) ||
      typeof route.model.wireModel !== 'string' || !route.model.wireModel ||
      (route.hostInference===true?'getBearerToken' in route:typeof route.getBearerToken !== 'function') || typeof route.assertCurrent !== 'function') {
    throw new Error('C1_ROUTE_BINDING_REQUIRED');
  }
  if(binding.engineContractVersion>=2){
    if(route.preview!==true||binding.routeRef?.provider!==route.provider||binding.routeRef.model!==route.model.id||
       binding.routeRef.wireApi!==route.api||binding.routeRef.revision!==route.revision||
       typeof route.assertCurrentNow!=='function'||(route.hostInference===true?(binding.engineContractVersion!==8||route.api!=='host-native'||!providerId(route.provider)):route.provider!=='opencode-go')||
       (binding.engineContractVersion===2?(route.api!=='openai-completions'||route.generalText!==undefined):route.generalText!==true)||(([4,7,8].includes(binding.engineContractVersion))!==(route.nativeTools===true)))
      throw Error('PAIR_SDK_PREVIEW_BINDING_INVALID')
  }else if(route.preview!==undefined||route.generalText!==undefined||route.nativeTools!==undefined)throw Error('PAIR_SDK_PREVIEW_BINDING_INVALID')
  // This PoC is intentionally fixture-only. Do not convert to arbitrary
  // profile URLs: production route admission is owned by the Provider group.
  if(route.hostInference===true){if(route.baseUrl!==internalBaseUrl)throw Error('PAIR_SDK_PRODUCT_STATE_INVALID');return}
  const url = new URL(route.baseUrl);
  if (url.protocol !== 'http:' || url.hostname !== '127.0.0.1' ||
      !url.port || url.pathname !== '/v1' || url.username || url.password ||
      url.search || url.hash) throw new Error('C1_LOOPBACK_ONLY');
}
export function bindFixtureRoute(route, sessionId, sdkSessionId = randomUUID()) {
  const result = Object.freeze({
    sessionId, engineId:engineIdentity.engineId,
    engineContractVersion:engineIdentity.engineContractVersion,
    sdkSessionId, routeId:route.routeId, routeRevision:route.revision, modelId:route.model.id,
  });
  requireBinding(route, result);
  return result;
}

export function bindProviderPreviewRoute(route,sessionId,sdkSessionId,routeRef,contractVersion=2){
 const binding=Object.freeze({sessionId,engineId:'copilot-sdk',engineContractVersion:contractVersion,sdkSessionId,
   routeId:route.routeId,routeRevision:route.revision,modelId:route.model.id,routeRef})
 requireBinding(route,binding);return binding
}

// Explicit service-backed fixture qualification. This does not grant a
// provider route, workspace, or native publication; all fixture gates below
// remain unchanged. The selected service must never fall back to direct import.
const hostFixtureRuntimeAdmissions=new WeakSet();
export function bindHostFixtureRuntime(lookup) {
  const service=lookup();
  const unavailable=()=>{throw Error('PAIR_COPILOT_RUNTIME_UNAVAILABLE')};
  if(!service||!Object.isFrozen(service)||!isDeepStrictEqual(service.identity,{
    sdkVersion:engineIdentity.sdkVersion,runtimeVersion:engineIdentity.runtimeVersion,runtimeProtocol:engineIdentity.runtimeProtocol,
  })||!(service.signal instanceof AbortSignal)||typeof service.assertCurrent!=='function'||typeof service.load!=='function')
    return unavailable();
  const assertCurrent=signal=>{
    signal?.throwIfAborted();
    if(lookup()!==service||service.signal.aborted)return unavailable();
    service.assertCurrent(signal);
  };
  assertCurrent();
  const admission=Object.freeze({signal:service.signal,assertCurrent,async load(signal){
    assertCurrent(signal);
    const sdk=await service.load(signal);
    assertCurrent(signal);
    return sdk;
  }});
  hostFixtureRuntimeAdmissions.add(admission);return admission;
}

// Product host owns state and route. Unlike the historical fixture entry,
// no environment path is accepted as permission. Only this exact live
// Provider lease and optional runtime may open its physical SDK state.
export async function openHostProductEngine(options,{lookupRuntime,lookupRoute,lease}){
  const routeOwner=lookupRoute(),runtime=bindHostFixtureRuntime(lookupRuntime)
  if(!routeOwner||routeOwner.kind!=='host-product'||lease?.kind!=='host-product'||!routeOwner.owns(lease)||
     'getBearerToken' in lease||typeof lease.paths!=='function'||typeof lease.prepareState!=='function'||typeof lease.infer!=='function'||options.binding.engineContractVersion!==8||options.route.hostInference!==true||options.route.api!=='host-native'||
     lease.hostSessionId!==options.binding.sessionId||lease.sdkSessionId!==options.binding.sdkSessionId||lease.route.revision!==options.binding.routeRevision)
    throw Error('PAIR_SDK_LOCAL_PRODUCT_OWNER_REQUIRED')
  const check=signal=>{
    signal?.throwIfAborted()
    if(lookupRoute()!==routeOwner||!routeOwner.owns(lease))throw Error('PAIR_SDK_LOCAL_PRODUCT_OWNER_WITHDRAWN')
    lease.assertCurrentNow(signal);runtime.assertCurrent(signal)
    const paths=lease.paths()
    if(paths.baseDirectory!==options.baseDirectory||paths.workspace!==options.workspace)throw Error('PAIR_SDK_PRODUCT_STATE_INVALID')
  }
  check(options.signal);await lease.prepareState(options.resume===true,options.signal);check(options.signal)
  return openBoundFixtureEngine(options,Object.freeze({signal:AbortSignal.any([runtime.signal,lease.signal]),assertCurrent:check,load:signal=>runtime.load(signal),infer:(request,signal,toolAuthority)=>lease.infer(request,signal,toolAuthority)}),true)
}
export function openFixtureEngine(options) {
  // The historical standalone isolated fixture is not an optional service
  // admission and has no production route.
  return openBoundFixtureEngine(options);
}
export function openServiceFixtureEngine(options,admission) {
  if(!hostFixtureRuntimeAdmissions.has(admission))throw Error('PAIR_COPILOT_RUNTIME_UNAVAILABLE');
  return openBoundFixtureEngine(options,admission);
}
async function openBoundFixtureEngine({route,binding,baseDirectory,workspace,hostTool,signal,resume=false,textOnly=false,strictTool=false,nativeSystemPolicy},admission,product=false) {
  requireBinding(route,binding);
  if(Boolean(route.hostInference)!==product)throw Error('PAIR_SDK_PRODUCT_OWNER_REQUIRED');
  const nativeContextPolicy=[5,6,7,8].includes(binding.engineContractVersion)?await import('@pair/session-authority/native-context'):undefined;
  if([2,3,5,6].includes(binding.engineContractVersion)&&(!textOnly||strictTool||hostTool!==undefined))throw Error('PAIR_SDK_PREVIEW_TEXT_ONLY')
  const systemConfig=binding.engineContractVersion>=6?(await import('@pair/session-authority/native-system-policy')).sdkNativeSystemConfig(nativeSystemPolicy):undefined;
  if(binding.engineContractVersion<6&&nativeSystemPolicy!==undefined)throw Error('PAIR_NATIVE_SYSTEM_POLICY_UNQUALIFIED');
  if(strictTool&&(textOnly||typeof hostTool?.dispatch!=='function'||typeof hostTool?.permission!=='function'||typeof hostTool?.beforeHandoff!=='function'))throw Error('C216_NATIVE_TOOL_REQUIRED');
  const nativeDeclarations=strictTool&&typeof hostTool.declarations==='function';
  if([4,7,8].includes(binding.engineContractVersion)&&!nativeDeclarations)throw Error('PAIR_SDK_NATIVE_TOOLS_REQUIRED');
  if([7,8].includes(binding.engineContractVersion)&&(typeof hostTool?.postToolContext!=='function'||typeof hostTool?.beforeModelRequest!=='function'))throw Error('PAIR_NATIVE_TOOL_CONTEXT_UNQUALIFIED');
  if(product&&typeof hostTool?.currentModelStep!=='function')throw Error('PAIR_NATIVE_TOOL_CONTEXT_UNQUALIFIED');
  if ((!textOnly&&!strictTool)&&(typeof hostTool?.authorize !== 'function' || typeof hostTool?.read !== 'function'))
    throw new Error('C1_HOST_TOOL_REQUIRED');
  if (typeof baseDirectory !== 'string' || typeof workspace !== 'string' ||
      await realpath(baseDirectory)!==baseDirectory || await realpath(workspace)!==workspace)
    throw new Error('C1_PHYSICAL_FIXTURE_PATH_REQUIRED');
  if(!product){
  const fixtureRoot=await realpath(process.env.C1_TEST_ROOT??'');
  const within=(path)=>{const r=relative(fixtureRoot,path);return r!==''&&!r.startsWith('..'+sep)&&r!=='..'&&!isAbsolute(r)};
  if(!within(baseDirectory)||!within(workspace)||dirname(baseDirectory)!==dirname(workspace)||
      baseDirectory===workspace||process.env.COPILOT_TELEMETRY_DISABLED!=='true')
    throw Error('C1_ISOLATED_FIXTURE_REQUIRED');
  }else{admission.assertCurrent(signal);if(baseDirectory===workspace)throw Error('PAIR_SDK_PRODUCT_STATE_INVALID')}
  // Optional private host receipt sink for the C2.4 qualification only.
  // It is not an alternate permission system or a production journal.
  const receiptSink=hostTool?.recordReceipt;
  if(receiptSink!==undefined&&typeof receiptSink!=='function')throw Error('C24_RECEIPT_SINK_INVALID');
  signal?.throwIfAborted();
  // The explicit service-backed path cannot fall back to the standalone
  // import. Neither path is a Host/Factory startup dependency.
  let sdk;
  if(admission){admission.assertCurrent(signal);sdk=await admission.load(signal);admission.assertCurrent(signal)}
  else {
    try { sdk=await import('@microsoft/copilot-sdk'); }
    catch { throw Error('PAIR_COPILOT_RUNTIME_UNAVAILABLE'); }
  }
  signal?.throwIfAborted();
  const {CopilotClient,RuntimeConnection,defineTool,CopilotRequestHandler}=sdk;
  if(typeof CopilotClient!=='function'||typeof RuntimeConnection?.forInProcess!=='function'||typeof defineTool!=='function')
    throw Error('PAIR_COPILOT_RUNTIME_UNAVAILABLE');
  let active, closed=false, terminal=false, session, closePromise;
  const lifetime = new AbortController();
  const boundSignal = AbortSignal.any([lifetime.signal,...signal?[signal]:[],...admission?[admission.signal]:[]]);
  if(product&&typeof CopilotRequestHandler!=='function')throw Error('PAIR_SDK_PRODUCT_TRANSPORT_UNAVAILABLE');
  const handler=product?new(class extends CopilotRequestHandler{
    async sendRequest(request,ctx){
      if(ctx.transport!=='http'||ctx.sessionId!==binding.sdkSessionId||request.method!=='POST'||request.url!==internalChatUrl||ctx.url!==internalChatUrl)throw Error('PAIR_SDK_PRODUCT_TRANSPORT_UNQUALIFIED');
      ctx.signal?.throwIfAborted()
      const turn=active
      if(!turn)throw Error('PAIR_NATIVE_TOOL_CONTEXT_UNQUALIFIED')
      const signal=AbortSignal.any([boundSignal,turn.signal,ctx.signal])
      try{
        // The native ToolRuntime already owns a.step. Read it without
        // observing/committing a receipt, then synchronously spend the one
        // transport slot before awaiting SDK callbacks or native evidence.
        const step=hostTool.currentModelStep(signal)
        if(!Number.isSafeInteger(step)||step<1||step!==(turn.modelRequestStep??0)+1)
          throw Error('PAIR_SDK_PRODUCT_DUPLICATE_REQUEST')
        turn.modelRequestStep=step
        const admitted=await beforeModelHandoff()
        signal.throwIfAborted()
        const witness=turn.modelStepWitness
        if(admitted!==turn||active!==turn||!witness||witness.step!==step||typeof witness.assertCurrent!=='function')
          throw Error('PAIR_SDK_PRODUCT_DUPLICATE_REQUEST')
        const declarations=hostTool.declarations()
        if(!Array.isArray(declarations)||!Object.isFrozen(declarations))throw Error('PAIR_SDK_NATIVE_TOOL_DECLARATIONS_REQUIRED')
        // Only a completed authorized native tool step advances a.step.
        if(!declarations.length&&step!==1)throw Error('PAIR_SDK_PRODUCT_DUPLICATE_REQUEST')
        const authority=declarations.length?Object.freeze({declarations,assertHistory:witness.assertHistory}):undefined
        const response=await admission.infer(request,signal,authority)
        await afterModelHandoff(turn);signal.throwIfAborted();return response
      }catch(error){
        // Abort admission synchronously; do not await abort within its
        // own awaited SDK transport callback, and never recycle a spent step.
        void abort().catch(()=>{});throw error
      }
    }
    async openWebSocket(){throw Error('PAIR_SDK_PRODUCT_TRANSPORT_UNQUALIFIED')}
  })():undefined;
  // Product SDK runs in its own official bundled child, not FFI inside the
  // credential-owning host. This explicit environment replaces inheritance;
  // never forward process.env, proxy variables or Provider credentials.
  if(product&&typeof RuntimeConnection.forSpawnedStdio!=='function')
    throw Error('PAIR_COPILOT_RUNTIME_UNAVAILABLE');
  const runtime=product?RuntimeConnection.forSpawnedStdio({
    baseDirectory,workingDirectory:baseDirectory,
    env:{HOME:baseDirectory,USERPROFILE:baseDirectory,TMPDIR:baseDirectory,
      TEMP:baseDirectory,TMP:baseDirectory,PATH:'',COPILOT_TELEMETRY_DISABLED:'true'},
  }):RuntimeConnection.forInProcess({baseDirectory});
  const client = new CopilotClient({
    mode: 'empty',
    runtime,
    github: {useLoggedInUser:false},
    observability:{logLevel:'warning'},
    ...handler?{models:{requestHandler:handler},
      network:{scope:'runtime',resolveProxy:async()=>{throw Error('PAIR_SDK_DIRECT_NETWORK_DENIED')}}}:{},
  });
  const assertLive = async () => {
    boundSignal.throwIfAborted();
    admission?.assertCurrent(boundSignal);
    if (closed || terminal) throw Error('C1_ENGINE_UNAVAILABLE');
    await route.assertCurrent(binding,boundSignal);
    boundSignal.throwIfAborted();admission?.assertCurrent(boundSignal);route.assertCurrentNow?.(binding,boundSignal)
  };
  const beforeModelHandoff=async()=>{
    await assertLive();
    if (active?.signal.aborted) throw Error('C1_TURN_CANCELLED');
    const turn=[7,8].includes(binding.engineContractVersion)?active:undefined;
    if([7,8].includes(binding.engineContractVersion)){
      if(!turn)throw Error('PAIR_NATIVE_TOOL_CONTEXT_UNQUALIFIED')
      try{
        if(!turn.contextHookSeen||!turn.contextTransformed)throw Error('PAIR_NATIVE_CONTEXT_TRANSFORM_MISMATCH')
        // The SDK delivers session events independently of its Provider
        // callback. Wait for this turn's exact native user witness rather
        // than rejecting a valid event that is still in transit.
        const witness=await turn.userWitness.promise
        turn.signal.throwIfAborted()
        if(active!==turn||!witness||witness!==turn.userEvidence||witness.clientTurnId!==turn.id||witness.content!==turn.prompt||
          !nativeContextPolicy.matchesNativeTransformedContext(turn.prompt,turn.contextText,witness.transformedContent))throw Error('PAIR_NATIVE_CONTEXT_TRANSFORM_MISMATCH')
        turn.modelStepWitness=await hostTool.beforeModelRequest(turn.signal);turn.signal.throwIfAborted();if(active!==turn)throw Error('PAIR_NATIVE_TOOL_CONTEXT_UNQUALIFIED')
      }catch(error){void abort().catch(()=>{});throw error}
    }
    return turn;
  };
  const afterModelHandoff=async turn=>{
    await assertLive();
    if (active?.signal.aborted) throw Error('C1_TURN_CANCELLED');
    route.assertCurrentNow?.(binding,active?.signal??boundSignal)
    // Provider credential issuance may await. Recheck the same live native
    // approval seat and declarations before returning authorization to SDK.
    if([7,8].includes(binding.engineContractVersion)){
      try{
        if(active!==turn)throw Error('PAIR_NATIVE_TOOL_CONTEXT_UNQUALIFIED')
        if(product){
          const witness=turn.modelStepWitness
          if(!witness||witness.step!==turn.modelRequestStep||typeof witness.assertCurrent!=='function')
            throw Error('PAIR_NATIVE_TOOL_CONTEXT_UNQUALIFIED')
          witness.assertCurrent(turn.signal)
        }else await hostTool.beforeModelRequest(turn.signal)
        turn.signal.throwIfAborted()
        if(active!==turn)throw Error('PAIR_NATIVE_TOOL_CONTEXT_UNQUALIFIED')
        route.assertCurrentNow?.(binding,turn.signal)
      }
      catch(error){void abort().catch(()=>{});throw error}
    }
  };
  const token=async({providerName,sessionId})=>{
    if(product||providerName!==route.provider||sessionId!==binding.sdkSessionId)throw Error('C1_TOKEN_WRONG_SESSION');
    const turn=await beforeModelHandoff();
    const value=await route.getBearerToken(binding,active?.signal??boundSignal);
    if(typeof value!=='string'||!value)throw Error('C1_TOKEN_UNAVAILABLE');
    await afterModelHandoff(turn);return value;
  };
  // The host registry's captured declarations are the sole source of custom
  // tool names and schemas. The SDK's approve-once is only callback admission;
  // actual dispatch approval remains the existing native ToolRuntime.
  const snapshotArgs=(args)=>{
    if(args===null||typeof args!=='object'||Array.isArray(args)||![Object.prototype,null].includes(Object.getPrototypeOf(args)))
      throw Error('PAIR_SDK_NATIVE_TOOL_ARGUMENTS_INVALID')
    const copy=structuredClone(args)
    if(!isDeepStrictEqual(JSON.parse(JSON.stringify(copy)),copy))throw Error('PAIR_SDK_NATIVE_TOOL_ARGUMENTS_INVALID')
    function freeze(v){if(v&&typeof v==='object'){for(const x of Object.values(v))freeze(x);Object.freeze(v)}return v}
    return freeze(copy)
  }
  const validCallId=x=>typeof x==='string'&&x.length>0&&x.length<=256&&!/[\x00-\x20\x7f]/u.test(x)
  const dynamicContext=(turn,tool,callId,args)=>Object.freeze({binding,turnId:turn.id,callId,tool,arguments:args})
  const projectNativeTools=(turn)=>{
    const declarations=hostTool.declarations()
    if(!Array.isArray(declarations)||!Object.isFrozen(declarations))throw Error('PAIR_SDK_NATIVE_TOOL_DECLARATIONS_REQUIRED')
    const names=new Set()
    const tools=declarations.map(d=>{
      if(!Object.isFrozen(d)||typeof d.name!=='string'||!(/^[a-zA-Z_][a-zA-Z0-9_-]{0,63}$/u.test(d.name))||
         names.has(d.name)||typeof d.description!=='string'||!d.parameters||typeof d.parameters!=='object'||Array.isArray(d.parameters))
        throw Error('PAIR_SDK_NATIVE_TOOL_DECLARATION_INVALID')
      names.add(d.name)
      return defineTool(d.name,{description:d.description,parameters:structuredClone(d.parameters),handler:async(args,invocation)=>{
        try{
          if(active!==turn||invocation?.sessionId!==binding.sdkSessionId||invocation.toolName!==d.name||
             invocation.agentId!==undefined||!validCallId(invocation.toolCallId))throw Error('PAIR_SDK_NATIVE_TOOL_INVOCATION_INVALID')
          const saved=turn.permissions.get(invocation.toolCallId)
          const requested=snapshotArgs(args)
          if(!saved||saved.tool!==d.name||saved.spent||!isDeepStrictEqual(requested,saved.arguments)||
             !isDeepStrictEqual(requested,snapshotArgs(invocation.arguments)))throw Error('PAIR_SDK_NATIVE_TOOL_INVOCATION_INVALID')
          saved.spent=true
          const signal=AbortSignal.any([turn.signal,...invocation.signal?[invocation.signal]:[]])
          await assertLive();signal.throwIfAborted()
          const context=dynamicContext(turn,d.name,invocation.toolCallId,requested)
          const value=await hostTool.dispatch(context,signal)
          await assertLive();signal.throwIfAborted()
          const qualifiedError=binding.engineContractVersion===8&&value!==null&&typeof value==='object'&&Object.isFrozen(value)&&Object.keys(value).length===3&&value.resultType==='failure'&&value.error==='FS_NOT_FOUND'&&typeof value.textResultForLlm==='string'&&value.textResultForLlm.length>0
          if(active!==turn||!(typeof value==='string'&&value||qualifiedError))throw Error('PAIR_SDK_NATIVE_TOOL_RESULT_INVALID')
          hostTool.beforeHandoff(context,signal)
          return value
        }catch{
          // Do not await the enclosing SDK abort from its own awaited handler.
          void abort().catch(()=>{})
          return {text:'Denied: native tool unavailable',resultType:'failure'}
        }
      }})
    })
    turn.declared=names
    return tools
  }
  const tool = defineTool(readTool, {
    description: 'Read the single synthetic document by its exact fixture identifier.',
    parameters: {type:'object',properties:{id:{type:'string',enum:['doc-a']}},required:['id'],additionalProperties:false},
    handler: async (args, invocation) => {
      if(strictTool){
        try{
          const turn=active;
          if(!turn||invocation?.sessionId!==binding.sdkSessionId||invocation.toolName!==readTool||
             invocation.agentId!==undefined||!opaque(invocation.toolCallId)||
             JSON.stringify(args)!=='{"id":"doc-a"}'||JSON.stringify(invocation.arguments)!=='{"id":"doc-a"}')
            throw Error('C216_SDK_TOOL_INVOCATION_INVALID');
          const callSignal=AbortSignal.any([turn.signal,...invocation.signal?[invocation.signal]:[]]);
          await assertLive();callSignal.throwIfAborted();
          const context=Object.freeze({binding,turnId:turn.id,callId:invocation.toolCallId,id:args.id,tool:readTool});
          const value=await hostTool.dispatch(context,callSignal);
          await assertLive();callSignal.throwIfAborted();
          if(active!==turn||typeof value!=='string'||!value)throw Error('C216_SDK_TOOL_RESULT_INVALID');
          hostTool.beforeHandoff(context,callSignal);
          return value;
        }catch{
          // Abort admission synchronously. Do not await the SDK abort from
          // inside its awaited handler, which may itself be awaiting return.
          void abort().catch(()=>{});
          return {text:'Denied: native fixture unavailable',resultType:'failure'};
        }
      }
      try {
        await assertLive();
        const turn=active;
        if(!turn||turn.signal.aborted||args?.id!=='doc-a'||
            (invocation?.sessionId!==undefined&&invocation.sessionId!==binding.sdkSessionId))
          return {text:'Denied: unapproved fixture or session',resultType:'failure'};
        if(await hostTool.authorize({binding,turnId:turn.id,tool:readTool,id:args.id},turn.signal)!==true)
          return {text:'Denied by host authority',resultType:'failure'};
        turn.signal.throwIfAborted();
        await assertLive();
        // Only the opt-in fixture receipt path requires the actual SDK call ID;
        // never synthesize it from the SDK turn ID or a tool name.
        const callId=invocation?.toolCallId;
        const context={binding,turnId:turn.id,id:args.id};
        if(receiptSink){
          if(!opaque(callId))throw Error('C24_TOOL_CALL_ID_REQUIRED');
          await receiptSink({...context,kind:'tool-intent',callId},turn.signal);
          turn.signal.throwIfAborted();await assertLive();
          if(await hostTool.authorize({binding,turnId:turn.id,tool:readTool,id:args.id},turn.signal)!==true)
            return {text:'Denied by host authority',resultType:'failure'};
          turn.signal.throwIfAborted();await assertLive();
          if(active!==turn)throw Error('C1_LATE_RESULT');
      if([5,6,7,8].includes(binding.engineContractVersion)&&(!turn.contextHookSeen||!turn.contextTransformed))throw Error('PAIR_NATIVE_CONTEXT_TRANSFORM_MISMATCH');
        }
        const value=await hostTool.read(context,turn.signal);
        turn.signal.throwIfAborted();
        if(receiptSink){
          if(typeof value!=='string'||!value)throw Error('C24_FULL_STRING_RECEIPT_REQUIRED');
          await receiptSink({...context,kind:'tool-full-receipt',callId,content:value,detailedContent:value},turn.signal);
          turn.signal.throwIfAborted();
        }
        await assertLive();
        if(active!==turn)throw Error('C1_LATE_RESULT');
      if([5,6,7,8].includes(binding.engineContractVersion)&&(!turn.contextHookSeen||!turn.contextTransformed))throw Error('PAIR_NATIVE_CONTEXT_TRANSFORM_MISMATCH');
        if(await hostTool.authorize({binding,turnId:turn.id,tool:readTool,id:args.id},turn.signal)!==true)
          return {text:'Denied by host authority',resultType:'failure'};
        turn.signal.throwIfAborted();
        await assertLive();
        if(active!==turn)throw Error('C1_LATE_RESULT');
      if([5,6,7,8].includes(binding.engineContractVersion)&&(!turn.contextHookSeen||!turn.contextTransformed))throw Error('PAIR_NATIVE_CONTEXT_TRANSFORM_MISMATCH');
        if(receiptSink){
          await receiptSink({...context,kind:'tool-authorized',callId},turn.signal);
          turn.signal.throwIfAborted();await assertLive();
          if(active!==turn)throw Error('C1_LATE_RESULT');
      if([5,6,7,8].includes(binding.engineContractVersion)&&(!turn.contextHookSeen||!turn.contextTransformed))throw Error('PAIR_NATIVE_CONTEXT_TRANSFORM_MISMATCH');
          // Persistence can itself wait. Recheck host permission again
          // before returning any result to SDK, even after durable witness.
          if(await hostTool.authorize({binding,turnId:turn.id,tool:readTool,id:args.id},turn.signal)!==true)
            return {text:'Denied by host authority',resultType:'failure'};
          turn.signal.throwIfAborted();await assertLive();
          if(active!==turn)throw Error('C1_LATE_RESULT');
      if([5,6,7,8].includes(binding.engineContractVersion)&&(!turn.contextHookSeen||!turn.contextTransformed))throw Error('PAIR_NATIVE_CONTEXT_TRANSFORM_MISMATCH');
        }
        return value;
      } catch { return {text:'Denied: unavailable or cancelled',resultType:'failure'}; }
    },
  });
  const selectionId=product?'pair-internal/'+internalAlias:route.provider+'/'+route.model.id;
  const opts = {
    model: selectionId,
    workingDirectory: workspace,
    configDirectory: baseDirectory,
    enableConfigDiscovery:false,
    github:{capi:{enabled:false},telemetryEnabled:false,fetchManagedSettings:false},
    inference:{
      ...product?{allowMultipleToolCalls:false}:{},
      providers:product?[{name:'pair-internal',type:'openai',baseUrl:internalBaseUrl,wireApi:'completions',transport:'http'}]:[{
        name:route.provider, type:'openai', baseUrl:route.baseUrl,
        wireApi:supportedApis.get(route.api), bearerTokenProvider:token,
      }],
      models:product?[{provider:'pair-internal',id:internalAlias,wireModel:internalAlias,name:internalAlias}]:[{provider:route.provider,id:route.model.id,wireModel:route.model.wireModel,
        ...(typeof route.model.modelId==='string'?{modelId:route.model.modelId}:{}),
        name:route.model.label??route.model.id}],
    },
    ...product?{agents:{includedBuiltinAgents:[]}}:{},
    tools:textOnly?{availableTools:[],excludedTools:['builtin:*','custom:*','mcp:*'],definitions:[],manageScheduleEnabled:false,...product?{largeOutput:{enabled:false}}:{}}:nativeDeclarations?{availableTools:['custom:*'],excludedTools:['builtin:*','mcp:*'],definitions:[],manageScheduleEnabled:false,...product?{largeOutput:{enabled:false}}:{}}:{availableTools:['custom:'+readTool],definitions:[tool],manageScheduleEnabled:false},
    // Host tool handler is the only path to synthetic data. No other grants.
    permissions:{onRequest:async(request,invocation)=>{
      const denied={kind:'reject',feedback:'C1 fixture: non-fixture or unavailable tool denied'};
      if(textOnly)return denied;
      if(nativeDeclarations){
        try{
          const turn=active;
          if(!turn||invocation?.sessionId!==binding.sdkSessionId||invocation.requiresHumanApproval===true||invocation.hostAutoApprovalAllowed!==true||
             request.kind!=='custom-tool'||!turn.declared?.has(request.toolName)||!validCallId(request.toolCallId)||
             turn.permissions.has(request.toolCallId))throw Error('PAIR_SDK_NATIVE_TOOL_PERMISSION_INVALID')
          const args=snapshotArgs(request.args)
          await assertLive();turn.signal.throwIfAborted()
          if(active!==turn||hostTool.permission(dynamicContext(turn,request.toolName,request.toolCallId,args),turn.signal)!==true)
            throw Error('PAIR_SDK_NATIVE_TOOL_PERMISSION_INVALID')
          turn.permissions.set(request.toolCallId,{tool:request.toolName,arguments:args,spent:false})
          return {kind:'approve-once'}
        }catch{void abort().catch(()=>{});return denied}
      }
      if(strictTool){
        try{
          const turn=active;
          if(!turn||invocation?.sessionId!==binding.sdkSessionId||
             invocation.requiresHumanApproval===true||invocation.hostAutoApprovalAllowed!==true||
             request.kind!=='custom-tool'||request.toolName!==readTool||
             !opaque(request.toolCallId)||JSON.stringify(request.args)!=='{"id":"doc-a"}')throw Error('C216_SDK_PERMISSION_UNQUALIFIED');
          await assertLive();turn.signal.throwIfAborted();
          if(hostTool.permission(Object.freeze({binding,turnId:turn.id,callId:request.toolCallId,id:'doc-a',tool:readTool}),turn.signal)!==true)
            throw Error('C216_SDK_PERMISSION_UNQUALIFIED');
          // This permits only calling the native adapter. Native ToolRuntime
          // executes its actual policy; this is not a grant to the tool body.
          return {kind:'approve-once'};
        }catch{void abort().catch(()=>{});return denied}
      }
      if(request.kind!=='custom-tool'||request.toolName!==readTool||!active||
          active.signal.aborted||invocation?.requiresHumanApproval===true)return denied;
      try{await assertLive();if(active?.signal.aborted!==false)return denied;return {kind:'approve-once'}}
      catch{return denied}
    }},
    ...systemConfig?{systemMessage:systemConfig}:{},
    skills:{enabled:false},
    extensions:{enabled:false},
    hooks:{enableRepositoryHooks:false,...product?{enableHostHooks:false}:{},...[7,8].includes(binding.engineContractVersion)?{
      onPostToolUse:async(input,invocation)=>{
        const turn=active
        try{
          if(!turn||invocation.sessionId!==binding.sdkSessionId||input.sessionId!==binding.sdkSessionId||!validCallId(input.toolCallId)||turn.signal.aborted)throw Error('PAIR_NATIVE_TOOL_CONTEXT_UNQUALIFIED')
          const saved=turn.permissions.get(input.toolCallId)
          if(!saved?.spent||saved.tool!==input.toolName||!isDeepStrictEqual(saved.arguments,snapshotArgs(input.toolArgs)))throw Error('PAIR_NATIVE_TOOL_CONTEXT_UNQUALIFIED')
          await assertLive();turn.signal.throwIfAborted()
          const accepted=hostTool.postToolContext(dynamicContext(turn,input.toolName,input.toolCallId,saved.arguments),input.toolResult,turn.signal)
          if(typeof accepted!=='string')throw Error('PAIR_NATIVE_TOOL_CONTEXT_UNQUALIFIED')
          return accepted?{additionalContext:accepted}:{}
        }catch(error){void abort().catch(()=>{});throw error}
      }
    }:{},...[5,6,7,8].includes(binding.engineContractVersion)?{
      onUserPromptSubmitted:async(input,invocation)=>{
        const turn=active;
        if(!turn||invocation.sessionId!==binding.sdkSessionId||input.prompt!==turn.prompt||turn.contextHookSeen||turn.signal.aborted)
          return {decision:'block',reason:'PAIR_NATIVE_CONTEXT_OWNER_REQUIRED'};
        try{await assertLive();if(active!==turn)throw Error('PAIR_NATIVE_CONTEXT_OWNER_REQUIRED');turn.signal.throwIfAborted();turn.contextHookSeen=true;
          return turn.contextText?{additionalContext:turn.contextText}:{};
        }catch{return {decision:'block',reason:'PAIR_NATIVE_CONTEXT_OWNER_REQUIRED'}}
      },
      onUserPromptTransformed:async(input,invocation)=>{
        const turn=active;
        if(!turn||invocation.sessionId!==binding.sdkSessionId||input.prompt!==turn.prompt||!turn.contextHookSeen||turn.contextTransformed||!nativeContextPolicy.matchesNativeTransformedContext(turn.prompt,turn.contextText,input.transformedPrompt)){
          void abort().catch(()=>{});throw Error('PAIR_NATIVE_CONTEXT_TRANSFORM_MISMATCH');
        }
        await assertLive();turn.signal.throwIfAborted();if(active!==turn)throw Error('PAIR_NATIVE_CONTEXT_OWNER_REQUIRED');turn.contextTransformed=true;
      }
    }:{}},
    events:{streaming:true,includeSubAgentStreamingEvents:false},
    state:{enableCrossSessionStore:false,infiniteSessions:{enabled:false}},
    execution:{autopilot:{continuationEnabled:false}},
  };
  try {
    await assertLive();route.assertCurrentNow?.(binding,boundSignal)
    await client.start();
    const runtimeStatus=await client.getStatus();
    if(runtimeStatus.version!==engineIdentity.runtimeVersion||
        runtimeStatus.protocolVersion!==engineIdentity.runtimeProtocol)
      throw Error('C1_RUNTIME_VERSION_MISMATCH');
    const auth=await client.getAuthStatus();
    if(auth.isAuthenticated!==false)throw Error('C1_AMBIENT_ACCOUNT_FORBIDDEN');
    await assertLive();route.assertCurrentNow?.(binding,boundSignal)
    session=resume?await client.resumeSession(binding.sdkSessionId,{...opts,allowTranscriptRecovery:false})
      :await client.createSession({...opts,sessionId:binding.sdkSessionId});
    if(session.sessionId!==binding.sdkSessionId)throw Error('C1_SESSION_ID_DRIFT');
    await assertLive();
  } catch(error) {
    lifetime.abort();
    const failures=[error];
    try{await session?.disconnect()}catch(cleanup){failures.push(cleanup)}
    try{await client.stop()}catch(cleanup){failures.push(cleanup)}
    if(failures.length>1)throw new AggregateError(failures,'C1_SDK_OPEN_AND_CLOSE_FAILED');
    throw error;
  }
  async function abort() {
    if (!active) return false;
    const owned=active;
    if(!owned.abortPromise){
      owned.controller.abort(Error('C1_TURN_CANCELLED'));
      terminal=true; // no new work on this handle until a fresh admitted resume
      owned.abortPromise=session.abort();
    }
    await owned.abortPromise;
    return true;
  }
  const onBoundAbort=()=>{if(active)void abort().catch(()=>{})};
  boundSignal.addEventListener('abort',onBoundAbort,{once:true});
  async function turn(prompt,{turnId=randomUUID(),onEvent=()=>{},onNativeEvent,signal:turnSignal,beforeSend,nativeContext}={}) {
    turnSignal?.throwIfAborted();
    if (active) throw Error('C1_ONE_WRITER');
    await assertLive();
    turnSignal?.throwIfAborted();
    if(active)throw Error('C1_ONE_WRITER');
    const controller=new AbortController();
    const turn={id:turnId,controller,signal:AbortSignal.any([boundSignal,controller.signal,...turnSignal?[turnSignal]:[]]),permissions:new Map()};
    if([5,6,7,8].includes(binding.engineContractVersion)){if(!Array.isArray(nativeContext)||!Object.isFrozen(nativeContext))throw Error('PAIR_NATIVE_CONTEXT_OWNER_REQUIRED');turn.prompt=prompt;turn.contextText=nativeContextPolicy.nativeAdditionalContext(nativeContext,binding.engineContractVersion>=6);turn.contextHookSeen=false;turn.contextTransformed=false;}
    else if(nativeContext!==undefined)throw Error('PAIR_NATIVE_CONTEXT_OWNER_REQUIRED');
    active=turn;
    const cancelTurn=()=>{if(active===turn)void abort().catch(()=>{})};
    turnSignal?.addEventListener('abort',cancelTurn,{once:true});
    const settleUserWitness=()=>turn.userWitness?.resolve(undefined)
    if([7,8].includes(binding.engineContractVersion)){
      turn.userWitness=Promise.withResolvers()
      turn.signal.addEventListener('abort',settleUserWitness,{once:true})
      if(turn.signal.aborted)settleUserWitness()
    }
    const off=session.on(event=>{
      if(active!==turn||turn.signal.aborted)return;
      if([7,8].includes(binding.engineContractVersion)&&event.type==='user.message'){
        if(event.data?.clientTurnId!==turn.id||event.data.content!==turn.prompt||!nativeContextPolicy.matchesNativeTransformedContext(turn.prompt,turn.contextText,event.data.transformedContent)||turn.userEvidence){void abort().catch(()=>{});return}
        turn.userEvidence=Object.freeze({clientTurnId:event.data.clientTurnId,content:event.data.content,transformedContent:event.data.transformedContent})
      }
      // Private exact-native evidence only; the existing UI stream unchanged.
      if((receiptSink||textOnly||strictTool)&&typeof onNativeEvent==='function')onNativeEvent(event);
      if([7,8].includes(binding.engineContractVersion)&&event.type==='user.message')turn.userWitness.resolve(turn.userEvidence);
      // A model can return an unexpected tool request even when no tools
      // were advertised. Abort the real SDK turn at that observed boundary;
      // no fallback stage or model retry, and all permissions still reject.
      if(textOnly&&['assistant.tool_call_delta','tool.execution_start','tool.execution_complete'].includes(event.type)){
        void abort().catch(()=>{});return;
      }
      if(['assistant.message_delta','assistant.message','tool.execution_start','tool.execution_complete','session.idle','session.error'].includes(event.type))
        onEvent(event.type,event.data);
    });
    try {
      if(nativeDeclarations){
        // Replace only this client's declarations while the SDK session is
        // idle. No mutation after the first model request of this turn.
        await session.setTools(projectNativeTools(turn))
        await assertLive()
      }
      if(binding.engineContractVersion===2)await assertLive()
      turn.signal.throwIfAborted();route.assertCurrentNow?.(binding,turn.signal)
      if(beforeSend!==undefined&&beforeSend()!==undefined)throw Error('PAIR_TEXT_SEND_GUARD_INVALID');
      turn.signal.throwIfAborted();
      const result=await session.sendAndWait({prompt,clientTurnId:turnId},30_000);
      turn.signal.throwIfAborted();
      await assertLive();
      if(active!==turn)throw Error('C1_LATE_RESULT');
      if([5,6,7,8].includes(binding.engineContractVersion)&&(!turn.contextHookSeen||!turn.contextTransformed))throw Error('PAIR_NATIVE_CONTEXT_TRANSFORM_MISMATCH');
      if(!result?.data||typeof result.data.content!=='string')throw Error('C1_NO_FINAL_RESPONSE');
      return result.data.content;
    } catch(error) {
      terminal=true;
      if(!turn.signal.aborted){turn.controller.abort();try{await session.abort()}catch{}}
      throw error;
    } finally {
      turnSignal?.removeEventListener('abort',cancelTurn);
      turn.signal.removeEventListener('abort',settleUserWitness);settleUserWitness();
      off();
      if(turn.abortPromise)try{await turn.abortPromise}catch{}
      if(active===turn)active=undefined;
    }
  }
  function close() {
    if(closePromise)return closePromise;
    closed=true;
    return closePromise=Promise.resolve().then(async()=>{
      const failures=[];
      if(active)try{await abort()}catch(error){failures.push(error)}
      boundSignal.removeEventListener('abort',onBoundAbort);
      lifetime.abort();
      try{await session.disconnect()}catch(error){failures.push(error)}
      try{await client.stop()}catch(error){failures.push(error)}
      if(failures.length===1)throw failures[0];
      if(failures.length>1)throw new AggregateError(failures,'C1_SDK_CLOSE_FAILED');
    });
  }
  async function history({native=false}={}) {
    if(native&&!receiptSink&&!textOnly&&!strictTool)throw Error('C24_PRIVATE_NATIVE_EVIDENCE_REQUIRED');
    await assertLive();
    const events=await session.getEvents();
    await assertLive();
    return native?events:events.filter(e=>['assistant.message','tool.execution_complete'].includes(e.type));
  }
  return Object.freeze({binding,turn,abort,close,history,...systemConfig?{systemPolicySha256:nativeSystemPolicy.sha256}:{}});
}
