// Default-denied native Windows product composition. The normal in-process
// sealed launcher owns actual verification and authorization. This module
// reads its live result; it cannot set it, accept a substitute, or grant
// a user, OS, directory, Agent, operation or external-connection permission.
import {lstat,realpath} from 'node:fs/promises'
import {dirname,join,resolve,isAbsolute} from 'node:path'
import {fileURLToPath,pathToFileURL} from 'node:url'

import {standardSelfAdmission} from './windows-standard-owner.mjs'
import {matchesWindowsStandardSource} from './windows-standard-source.mjs'

export const NATIVE_WINDOWS_UNQUALIFIED='WINDOWS_STORAGE_UNQUALIFIED'
const documentPin='777531cfc75b448d33e5fde20b4dcbb4516b6c6a47ece539ae91517fed109595'
const digest=x=>typeof x==='string'&&/^[a-f0-9]{64}$/.test(x)
const localPath=x=>typeof x==='string'&&isAbsolute(x)&&resolve(x)===x
const admissions=new WeakMap()
const live=value=>{
  if(process.platform!=='win32'||process.arch!=='x64'||process.connected!==true||!value||typeof value!=='object')return false
  const query=admissions.get(value)
  try{return typeof query==='function'&&query()===value}catch{return false}
}

/** Same-process, read-only context from the actual sealed carrier's launcher.
 * No imported source checkout, no builder-only marker, raw config, environment
 * override, test injection, or stand-alone native module can make this true.
 * Querying the installed launcher module is not launching another process.
 */
export async function resolveWindowsNativeProductAdmission(){
  if(process.platform!=='win32'||process.arch!=='x64'||process.connected!==true)return null
  try{
    const standard=await standardSelfAdmission('@pair/kb-lite')
    if(standard){
      const {value,query}=standard
      if(fileURLToPath(import.meta.url)!==join(value.standardOwners['@pair/kb-lite'].packageDir,'host','native-qualification.mjs'))return null
      admissions.set(value,query)
      return live(value)?value:null
    }
    const self=fileURLToPath(import.meta.url),runtimeRoot=resolve(dirname(self),'../../../..')
    // Require the ordinary in-process Web CLI entry before even importing
    // the launcher; these path/argument observations alone do NOT admit.
    if(process.argv[1]!==join(runtimeRoot,'upstream','apps','cli','lib','bin.js')||process.argv[2]!=='--profile'||process.argv[3]!=='web'||
       self!==join(runtimeRoot,'upstream','.pair-plugins','kb-lite','host','native-qualification.mjs')||await realpath(self)!==self||await realpath(runtimeRoot)!==runtimeRoot)return null
    const launcher=join(runtimeRoot,'pair-runtime-prototype.mjs'),s=await lstat(launcher)
    if(!s.isFile()||s.isSymbolicLink()||await realpath(launcher)!==launcher)return null
    const {currentVerifiedWindowsNativeProduct:query}=await import(pathToFileURL(launcher).href)
    if(typeof query!=='function')return null
    const value=query()
    if(!value||Object.hasOwn(value,'standardOwners')||!Object.isFrozen(value)||value.runtimeRoot!==runtimeRoot||!localPath(value.profileRoot)||
       value.documentRuntimeManifestSha256!==documentPin||!digest(value.manifestSha256)||process.connected!==true)return null
    admissions.set(value,query)
    return live(value)?value:null
  }catch{return null}
}

/** An admission is the actual live module identity, not equivalent JSON or
 * user configuration. Verify the fixed component/profile paths and the
 * independently resolved shared interpreter before native filesystem use.
 */
export function matchesWindowsNativeProduct(admission,{dataRoot,nativeModuleRoot,upstream,python,verifiedSharedRuntime}={}){
  if(!live(admission))return false
  const product=admission.runtimeRoot,component=join(product,'native','document-processing')
  if(dataRoot!==join(admission.profileRoot,'pair-kb-lite')||nativeModuleRoot!==join(product,'upstream','apps','cli')||
     (Object.hasOwn(admission,'standardOwners')?!matchesWindowsStandardSource(admission,upstream):upstream!==join(product,'upstream','.pair-plugins','kb-lite','vendor','knowledge-compiler')))return false
  if(verifiedSharedRuntime===undefined)return python===undefined
  const exe=join(component,'dependencies','python','python.exe')
  return verifiedSharedRuntime?.root===component&&verifiedSharedRuntime?.manifestSha256===admission.documentRuntimeManifestSha256&&
    verifiedSharedRuntime.pythonVersion==='3.14.11'&&verifiedSharedRuntime.pythonPath===exe&&python===exe&&
    verifiedSharedRuntime.workspaceDependencies?.python===exe&&verifiedSharedRuntime.workspaceDependencies.pythonPackages===join(component,'dependencies','python','Lib','site-packages')
}
export function nativeStorageUnavailableReason(admission){
  return process.platform==='win32'&&!live(admission)?NATIVE_WINDOWS_UNQUALIFIED:null
}
// Product context merely permits the actual retained coordinator to exist;
// the independent picked target, current owner/lease, reviewed bytes,
// standing authority and exact human approval remain mandatory.
export function nativeExistingWritebackUnavailableReason(admission){
  return process.platform==='win32'&&!live(admission)?'KC_BOUND_OPERATION_UNQUALIFIED':null
}
export function mountUnavailableNativeLite(ctx,reason){
  if(reason!==NATIVE_WINDOWS_UNQUALIFIED)throw Error('INVALID_NATIVE_QUALIFICATION_REASON')
  const prefix='/api/pair-kc/v1'
  const route={kind:'prefix',path:prefix,auth:'required',handler:async(req,res,peer)=>{
    const send=(status,body)=>{if(!res.headersSent&&!res.destroyed){res.writeHead(status,{'content-type':'application/json; charset=utf-8','cache-control':'no-store','x-content-type-options':'nosniff'});res.end(JSON.stringify(body))}}
    try{
      const origin=ctx.webServer.getOrigin(),base=new URL(origin),url=new URL(req.url,origin)
      if(!['127.0.0.1','localhost','[::1]'].includes(base.hostname)||req.headers.host!==base.host||url.origin!==origin||!url.pathname.startsWith(prefix+'/')||peer?.principal?.kind!=='owner'||peer.interactions!=='answer'||!peer.ctx||!(peer.signal instanceof AbortSignal)||peer.signal.aborted)return send(403,{error:'SCOPE_REQUIRED'})
      if(req.method==='GET'&&url.pathname===prefix+'/authority/status')return send(200,{supported:false,canBindCurrentSession:false,canBindWorkspace:false,reason})
      if(req.method!=='GET'&&(req.method!=='POST'||req.headers.origin!==origin||req.headers['x-pair-kc']!=='1'||!['application/json','application/octet-stream'].some(t=>String(req.headers['content-type']??'').startsWith(t))))return send(403,{error:'SCOPE_REQUIRED'})
      // All other operations fail before opening or creating any data. Even a
      // caller-provided platform capability flag cannot enable this branch.
      return send(403,{error:reason})
    }catch{return send(403,{error:'SCOPE_REQUIRED'})}
  }}
  ctx.effect(()=>ctx.webServer.register(route),'PAIR KB Lite: platform qualification unavailable')
}
