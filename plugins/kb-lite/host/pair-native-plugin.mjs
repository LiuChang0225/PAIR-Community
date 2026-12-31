import {createNativePersonalAuthority,createNativeAuthorityRoute} from './native-personal-authority.mjs'
import {installNativeLiteBootstrap} from './native-bootstrap.mjs'
import {nativeStorageUnavailableReason,mountUnavailableNativeLite,resolveWindowsNativeProductAdmission,matchesWindowsNativeProduct} from './native-qualification.mjs'
import {loadQualifiedNativeMaskScanner} from './native-mask-scanner.mjs'
import {createNativeExternalAuthority} from './native-external-authority.mjs'
import {bindWindowsExternalOffer} from './win-external-connector.mjs'
import {createLiteRoute} from './lite-route.mjs'
import {createRequire} from 'node:module'
import {join,isAbsolute} from 'node:path'
import {pathToFileURL} from 'node:url'
const version=s=>typeof s==='string' && /^\d+\.\d+(?:\.\d+)?$/.test(s) ? s.split('.').map(Number) : []
export function supportsKc147(verified) {
  const physical=verified?.workspaceDependencies?.pythonDistributions
  if(!physical || !isAbsolute(verified?.pythonPath??'') || !/^[a-f0-9]{64}$/.test(verified?.manifestSha256??''))return false
  // PEP 503 permits case/dash/underscore differences: macOS and Windows
  // sealed runtime descriptors use different spellings for PyYAML in practice.
  const deps=Object.create(null)
  for(const [key,value] of Object.entries(physical)){
    const normalized=key.toLowerCase().replace(/[-_.]+/g,'-')
    if(Object.hasOwn(deps,normalized)&&deps[normalized]!==value)return false
    deps[normalized]=value
  }
  const [py,pyMinor]=version(verified.pythonVersion),[yaml]=version(deps.pyyaml),[pdf,pdfMinor]=version(deps.pypdf)
  const range=(s,lo,loMinor,hi)=>{const [a,b]=version(s);return a<hi && (a>lo||a===lo&&b>=loMinor)}
  return py===3&&pyMinor>=10&&yaml>=6&&pdf===7&&pdfMinor>=2&&
    range(deps['python-docx'],1,0,2)&&range(deps['python-pptx'],0,6,2)&&
    (version(deps['python-pptx'])[0]>=1||version(deps['python-pptx'])[1]>6||version(deps['python-pptx'])[2]>=21)&&
    range(deps.openpyxl,3,1,4)
}
export const name='pair-kb-lite-native'
export const inject=['agents','sessions','workspaceRegistry','webServer','tools']
/** Explicit opt-in native PAIR product entry. Config belongs only in an approved
 * profile composition; browser/Agent cannot change dataRoot, Python or peer dependency root.
 * Native exports resolve from the trusted current RC1 runtime, no duplicate framework.
 */
const registeredBootstrap=new WeakMap()
export function consumeWindowsStandardBootstrap(ctx,input,admission){
 const g=registeredBootstrap.get(input)
 if(!g||g.ctx!==ctx||g.admission!==admission||g.signal.aborted)return false
 registeredBootstrap.delete(input);return true
}
export async function apply(ctx,config){
  // Unqualified Windows must fail before reading any configuration (including
  // standard-bundle opt-in). A standard owner is admitted only by the live carrier.
  const windowsAdmission=process.platform==='win32'?await resolveWindowsNativeProductAdmission():null
  const unavailable=nativeStorageUnavailableReason(windowsAdmission)
  if(unavailable){mountUnavailableNativeLite(ctx,unavailable);return {ready:false,reason:unavailable}}
  // DSH ClientModules discovers web surfaces only for a package-root Loader
  // row. Keep the original explicitly configured native row unchanged; the
  // packaged marker selects the standard adapter and accepts no path overrides.
  if(config?.standardBundle===true){
    if(Object.keys(config).length!==1)throw Error('NATIVE_LITE_CONFIG_REQUIRED')
    const {apply:mountStandard}=await import('./standard-plugin.mjs')
    const child=ctx.inject(windowsAdmission?.standardOwners?['profileContext','pluginPackages']:['profileContext'],scope=>mountStandard(scope))
    await child.await()
    return
  }
  if(windowsAdmission?.standardOwners){
    const {consumeWindowsStandardMount}=await import('./standard-plugin.mjs')
    if(!consumeWindowsStandardMount(ctx,config,windowsAdmission))throw Error('NATIVE_LITE_CONFIG_REQUIRED')
  }
  if(!config||config.personalMode!==true||![config.dataRoot,config.upstream,config.nativeModuleRoot].every(x=>typeof x==='string'&&isAbsolute(x)))throw Error('NATIVE_LITE_CONFIG_REQUIRED')
  if(process.platform==='win32'&&(config.sharedDocumentRuntime!==true||config.profileOwnerId!=='local-profile-owner'||
    !matchesWindowsNativeProduct(windowsAdmission,{dataRoot:config.dataRoot,nativeModuleRoot:config.nativeModuleRoot,upstream:config.upstream})))throw Error('NATIVE_LITE_CONFIG_REQUIRED')
  const {consumeStandardLifecycle}=await import('./standard-plugin.mjs')
  const standardLifecycle=consumeStandardLifecycle(ctx,config)
  if(config.sharedDocumentRuntime===true){
    if(config.python!==undefined)throw Error('NATIVE_LITE_CONFIG_REQUIRED')
    // The ordinary product Loader row injects both shared services into
    // this very fiber. Waiting a nested fiber's await() does not wait for
    // future dependency arrival (Cordis 4.3 settles pending fibers).
    const scope=ctx
    const runtime=scope.get('pairDocumentRuntime',false),processing=scope.get('pairDocumentProcessing',false)
    if(typeof runtime?.resolveVerified!=='function'||!processing)throw Error('NATIVE_LITE_SHARED_RUNTIME_REQUIRED')
    const verified=await scope.get('pairDocumentRuntime').resolveVerified()
    scope.fiber.signal.throwIfAborted()
    // Recheck the *final* resolution before mounting, even through the legacy
    // baked-in profile. A valid historical 1.4.6 receipt is not KC 1.4.7 parity.
    if(!supportsKc147(verified))throw Error('KC_SHARED_DOCUMENT_TOOLBOX_INCOMPATIBLE')
    await mount(scope,{...config,python:verified.pythonPath},processing,verified,windowsAdmission,standardLifecycle)
    return
  }
  // Explicit isolated developer configurations remain supported; the sealed
  // native product never supplies a plugin-owned interpreter or uses this path.
  if(typeof config.python!=='string'||!isAbsolute(config.python))throw Error('NATIVE_LITE_CONFIG_REQUIRED')
  await mount(ctx,config,null,null,null,standardLifecycle)
}
async function mount(ctx,config,sharedDocumentProcessing,verifiedSharedRuntime=null,windowsAdmission=null,standardLifecycle=null){
  if(process.platform==='win32'&&(!sharedDocumentProcessing||!matchesWindowsNativeProduct(windowsAdmission,{...config,verifiedSharedRuntime})))throw Error('NATIVE_LITE_CONFIG_REQUIRED')
  const require=createRequire(join(config.nativeModuleRoot,'package.json'))
  if(require('@deepseek-ai/cordis/package.json').version!=='4.3.0'||require('@deepseek-ai/dsh-tools/package.json').version!=='0.4.0-rc.1'||require('@deepseek-ai/dsh-llm/package.json').version!=='0.4.0-rc.1')throw Error('NATIVE_LITE_VERSION_REQUIRED')
  const {defineTool}=await import(pathToFileURL(require.resolve('@deepseek-ai/dsh-tools')))
  const {createUserMessage}=await import(pathToFileURL(require.resolve('@deepseek-ai/dsh-llm')))
  // Resolve scope identity through the same ordinary native Skills importer.
  // The CLI's dependency directory need not expose all transitive packages.
  let scopeOf,Context,FileSystemSkillProvider
  if(config.p1Capabilities?.kcParity===true){
    const skillRequire=createRequire(require.resolve('@deepseek-ai/dsh-skill'))
    if(skillRequire('@deepseek-ai/dsh-scope/package.json').version!=='0.4.0-rc.1')throw Error('NATIVE_LITE_VERSION_REQUIRED')
    ;({scopeOf}=await import(pathToFileURL(skillRequire.resolve('@deepseek-ai/dsh-scope'))))
    if(require('@deepseek-ai/dsh-skill-filesystem/package.json').version!=='0.4.0-rc.1')throw Error('NATIVE_LITE_VERSION_REQUIRED')
    ;({Context}=await import(pathToFileURL(require.resolve('@deepseek-ai/cordis'))))
    ;({FileSystemSkillProvider}=await import(pathToFileURL(require.resolve('@deepseek-ai/dsh-skill-filesystem'))))
  }

  // Wire the private transport only to this trusted shared-runtime/profile
  // composition. No browser or Agent can supply the executable or scratch
  // directory. Registry bootstrap owns this existing PAIR data directory.
  // No invitation is created unless the existing owner authority admits it.
  let boot
  const windowsBinding=process.platform==='win32'&&matchesWindowsNativeProduct(windowsAdmission,{...config,verifiedSharedRuntime})
    ? bindWindowsExternalOffer({
        verifiedRuntime:verifiedSharedRuntime,
        resolveVerified:()=>ctx.get('pairDocumentRuntime').resolveVerified(),
        privateRoot:config.dataRoot,
        confirmProfile:async()=>typeof boot?.confirmExternalProfile==='function'&&await boot.confirmExternalProfile()
      })
    : null
  // Availability is not an invitation: the normal owner must still bind an
  // eligible current task and explicitly confirm the selected document set
  // and separate read/build purpose before a local transport is started.
  const externalMcpQualified=!!windowsBinding||(process.platform==='darwin'&&config.externalLocalConnectorQualified===true)
  const authority=createNativeExternalAuthority(createNativePersonalAuthority(ctx,{profileOwnerId:config.profileOwnerId,personalMode:true,unifiedProfileLibraries:config.unifiedProfileLibraries===true}),{
    qualified:externalMcpQualified,buildQualified:externalMcpQualified&&(!!windowsBinding||config.externalLocalBuildQualified===true),windowsAdmission,
    ...(windowsBinding?{offerConnection:windowsBinding.offer}:{})
  })
  const nativeMaskScanner=(config.p1Capabilities?.nativeMessageDistill===true||config.p1Capabilities?.kcParity===true)?await loadQualifiedNativeMaskScanner(config.nativeModuleRoot):null
  if(process.platform==='win32'&&config.p1Capabilities?.kcParity===true&&typeof nativeMaskScanner!=='function')throw Error('KC_WIKISKILL_SCANNER_UNAVAILABLE')
  const input={updateLifecycleManaged:true,standardLifecycle,authority,defineTool,createUserMessage,unifiedProfileLibraries:config.unifiedProfileLibraries===true,nativeMaskScanner,scopeOf,Context,FileSystemSkillProvider,dataRoot:config.dataRoot,python:config.python,upstream:config.upstream,nativeModuleRoot:config.nativeModuleRoot,verifiedSharedRuntime,windowsAdmission,sharedDocumentProcessing,platformCapabilities:config.platformCapabilities??{},p1Capabilities:config.p1Capabilities??{},externalMcpQualified}
  if(windowsAdmission?.standardOwners)registeredBootstrap.set(input,{ctx,admission:windowsAdmission,signal:ctx.fiber.signal})
  boot=await installNativeLiteBootstrap(ctx,input)
  // Both existing protected routes belong to the actual owning fiber.
  // Register them together only after bootstrap completes. A collision or
  // aborted activation cannot leave only one route mounted.
  let disposeAuthority,disposeLibrary,off,closing
  function close(){
    return closing??=(async()=>{
      boot.mountLifecycle.ownerClosing()
      try{
        off?.();disposeLibrary?.();disposeAuthority?.()
        let result
        try{result=await authority.close()}finally{await boot.dispose()}
        if(result?.cleanupOk!==true)throw Error('LITE_CLOSE_PENDING')
        boot.mountLifecycle.ownerClosed()
      }catch(e){boot.mountLifecycle.ownerFailed();throw e}
    })()
  }
  try{
    ctx.fiber.signal.throwIfAborted()
    disposeAuthority=ctx.webServer.register(boot.mountLifecycle.guardRoute(createNativeAuthorityRoute(authority,()=>ctx.webServer.getOrigin(),{onBindAgent:boot.bindActiveAgent,externalService:boot.service})))
    disposeLibrary=ctx.webServer.register(boot.mountLifecycle.guardRoute(createLiteRoute(boot.service,()=>ctx.webServer.getOrigin(),{resolveActor:config.unifiedProfileLibraries===true?(peer,headers)=>authority.actorForRequest(peer,headers):null})))
    off=ctx.on('agent/created',({agent})=>boot.mountLifecycle.onAgentCreated(agent))
    ctx.effect(()=>close,'PAIR KB Lite native local owner composition')
    boot.mountLifecycle.ready()
  }catch(error){await close();throw error}
}
