/**
 * Standard Cordis bundle, not a second knowledge engine. The launcher owns
 * the profile, native ABI, storage approval and shared interpreter. No paths,
 * policy switches, credentials or installs are accepted from the client.
 */
import { dirname, join, resolve, isAbsolute } from 'node:path'
import { fileURLToPath } from 'node:url'
import { lstat, mkdir, realpath } from 'node:fs/promises'
import {prepareWindowsStandardKcSource,currentWindowsStandardToolbox} from './windows-standard-source.mjs'
import {confirmStandardPackage} from './windows-standard-owner.mjs'
import { prepareStandardKcSource } from './standard-kc-source.mjs'
import { apply as mountNative, supportsKc147 } from './pair-native-plugin.mjs'
export {supportsKc147}
import { resolveWindowsNativeProductAdmission, nativeStorageUnavailableReason } from './native-qualification.mjs'

export const name='pair-kb-lite-standard'
export const inject=['webServer','profileContext','agents','sessions','workspaceRegistry','tools']
const UPSTREAM=fileURLToPath(new URL('../vendor/knowledge-compiler',import.meta.url))
const DOCUMENT=['pairDocumentRuntime','pairDocumentProcessing']
const nativeMountRequests=new WeakMap(),standardLifecycles=new WeakMap()
export function consumeStandardLifecycle(ctx,config){const r=standardLifecycles.get(config);if(!r||r.ctx!==ctx||r.signal.aborted)return null;standardLifecycles.delete(config);return r.lifecycle}
// Only this bundle's already-verified dependency child can initiate a native
// mount. A second config with identical visible properties cannot stand in.
export function consumeWindowsStandardMount(ctx,config,admission){
 const p=nativeMountRequests.get(config)
 if(!p||p.ctx!==ctx||p.admission!==admission||p.signal.aborted)return false
 nativeMountRequests.delete(config);return true
}
const REQUIRED='KC_SHARED_DOCUMENT_TOOLBOX_REQUIRED',INCOMPATIBLE='KC_SHARED_DOCUMENT_TOOLBOX_INCOMPATIBLE'
export function standardStatusRoute(ctx,current) {
  const path='/api/pair-kc/standard/status'
  return {kind:'exact',path,auth:'required',handler:(req,res,peer)=>{
    const send=(status,body)=>{res.writeHead(status,{'content-type':'application/json; charset=utf-8','cache-control':'no-store','x-content-type-options':'nosniff'});res.end(JSON.stringify(body))}
    const origin=ctx.webServer.getOrigin(),base=new URL(origin)
    if(!['127.0.0.1','localhost','[::1]'].includes(base.hostname)||req.headers.host!==base.host||
       req.url!==path||peer?.principal?.kind!=='owner'||peer.interactions!=='answer'||!peer.ctx||
       !(peer.signal instanceof AbortSignal)||peer.signal.aborted)return send(403,{error:'SCOPE_REQUIRED'})
    if(req.method!=='GET')return send(405,{error:'METHOD_NOT_ALLOWED'})
    return send(200,current())
  }}
}
async function localDataRoot(profile) {
  if(!profile || ![profile.home,profile.installAnchor].every(p=>typeof p==='string'&&isAbsolute(p)&&resolve(p)===p))
    throw Error('NATIVE_LITE_CONFIG_REQUIRED')
  const home=await realpath(profile.home)
  if(home!==profile.home||!(await lstat(home)).isDirectory())throw Error('NATIVE_LITE_CONFIG_REQUIRED')
  const path=join(home,'pair-kb-lite')
  try{await mkdir(path,{mode:0o700})}catch(e){if(e.code!=='EEXIST')throw e}
  const st=await lstat(path)
  if(!st.isDirectory()||st.isSymbolicLink()||await realpath(path)!==path||
    (typeof process.getuid==='function'&&(st.uid!==process.getuid()||(st.mode&0o077)!==0)))throw Error('NATIVE_LITE_CONFIG_REQUIRED')
  return path
}
export async function apply(ctx) {
  // The read-only status route never opens the library. Actual operations and
  // their authorization belong exclusively to the dependency-owned child.
  let state={ready:false,reason:REQUIRED}
  ctx.effect(()=>ctx.webServer.register(standardStatusRoute(ctx,()=>state)),'KB Lite dependency status')
  let windows
  if(process.platform==='win32'){
    windows=await resolveWindowsNativeProductAdmission()
    const reason=nativeStorageUnavailableReason(windows)
    if(reason||!windows?.standardOwners){state={ready:false,reason:reason??'WINDOWS_STORAGE_UNQUALIFIED'};return}
    try{await confirmStandardPackage(ctx,windows,'@pair/kb-lite')}catch{state={ready:false,reason:'WINDOWS_STANDARD_OWNER_UNQUALIFIED'};return}
  }else if(process.platform!=='darwin'){state={ready:false,reason:'KC_HOST_NOT_QUALIFIED'};return}
  const child=ctx.inject(DOCUMENT,async scope=>{
    const runtime=scope.get('pairDocumentRuntime'),processing=scope.get('pairDocumentProcessing')
    const signal=scope.fiber.signal,onAbort=()=>{state={ready:false,reason:REQUIRED}}
    signal.addEventListener('abort',onAbort,{once:true})
    state={ready:false,reason:'KC_SHARED_DOCUMENT_TOOLBOX_CHECKING'}
    if(!processing||typeof runtime?.resolveVerified!=='function'){state={ready:false,reason:REQUIRED};return}
    let verified
    try{if(windows)await currentWindowsStandardToolbox(scope,runtime,processing);verified=await runtime.resolveVerified()}catch{signal.throwIfAborted();state={ready:false,reason:INCOMPATIBLE};return}
    signal.throwIfAborted()
    if(!supportsKc147(verified)){state={ready:false,reason:INCOMPATIBLE};return}
    const profile=scope.get('profileContext')
    let qualification
    try { const dataRoot=windows?join(windows.profileRoot,'pair-kb-lite'):await localDataRoot(profile)
      const source=windows?await prepareWindowsStandardKcSource(scope,runtime,processing,verified,signal):await prepareStandardKcSource({sourceRoot:UPSTREAM,dataRoot,signal})
      qualification=source.qualification
      // Capture the real returned source projection disposal, not an
      // update-specific cleanup or a new projection. Windows intentionally
      // keeps the immutable program cache but releases this exact lease.
      let disposal
      const disposeSource=()=>disposal??=Promise.resolve().then(()=>source.dispose())
      const lifecycle=Object.freeze({async confirmReady(s){
        s.throwIfAborted();if(disposal||await source.updateReady?.()!==true)throw Error('KC_UPDATE_RETAINED_RESOURCE');s.throwIfAborted()
      },async confirmDisposed(s){
        if(!disposal||!(s instanceof AbortSignal))throw Error('KC_UPDATE_UNQUALIFIED')
        s.throwIfAborted();await disposal;s.throwIfAborted()
        if(await source.updateDisposed?.()!==true)throw Error('KC_UPDATE_RETAINED_RESOURCE')
      }})
      if(source){try{scope.effect(()=>disposeSource,'KB Lite immutable standard-package source projection');signal.throwIfAborted()}catch(e){await disposeSource();throw e}}
      const config={personalMode:true,unifiedProfileLibraries:true,profileOwnerId:'local-profile-owner',
      dataRoot,upstream:source?.root??UPSTREAM,nativeModuleRoot:dirname(profile.installAnchor),
      sharedDocumentRuntime:true,platformCapabilities:{wikiRead:true,rawRead:true,ingest:true,review:true,formats:['pdf','docx','xlsx','pptx','md','txt','csv','html','mhtml','xls']},
      p1Capabilities:{kcParity:true,context:true,projectBinding:true,taskBinding:true,documentBinding:true,listAvailableDocuments:true,
        manualEdit:true,templateEdit:true,impact:true,documentLifecycle:true,nativeCitation:true,nativeMessageDistill:true,distill:true}
    }
      if(windows)nativeMountRequests.set(config,{ctx:scope,admission:windows,signal})
      standardLifecycles.set(config,{ctx:scope,signal,lifecycle})
      const mounted=await mountNative(scope,config)
      if(mounted?.ready===false){state={ready:false,reason:mounted.reason};return}
    } catch(e){
      signal.throwIfAborted()
      state={ready:false,reason:[INCOMPATIBLE,'WINDOWS_STANDARD_OWNER_UNQUALIFIED','WINDOWS_STANDARD_STORAGE_UNQUALIFIED','KC_STANDARD_SOURCE_UNAVAILABLE'].includes(e?.message)?e.message:'KC_HOST_NOT_QUALIFIED'}
      if(windows)return  // keep only the established owner-only diagnostic, never mark ready.
      throw e
    }
    signal.throwIfAborted();state={ready:true,reason:null,...(qualification?{qualification}:{})}
  })
  await child.await()
}
