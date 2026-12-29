// Native PAIR product-owned shared document processing component.
// Explicitly loaded by the verified product overlay, independent of KB Lite.
import * as fs from 'node:fs/promises'
import {join,isAbsolute,resolve,relative,sep} from 'node:path'
import {createRequire} from 'node:module'
import {fileURLToPath,pathToFileURL} from 'node:url'
import {standardSelfAdmission,confirmStandardPackage,isLegacyToolboxModule} from './windows-standard-owner.mjs'
import {observeWindowsStandardStorage} from './windows-standard-storage.mjs'
import {createSharedDocumentRuntime} from './runtime-resolver.mjs'
import {createDocumentProcessor} from './document-processor.mjs'
import {verifyDocumentArtifact,documentArtifactManifestBytes,documentFault} from './artifact.mjs'
import {createNativeDocumentSessions,registerNativeDocumentTools} from './native-tools.mjs'
export const name='pair-document-processing'
export const inject=['tools','fs','workingDirectory','agents']
const bad=()=>{throw documentFault('DOCUMENT_RUNTIME_UNAVAILABLE')}
const under=(parent,child)=>{const p=relative(parent,child);return p===''||!isAbsolute(p)&&p!=='..'&&!p.startsWith('..'+sep)}
async function physicalDirectory(path,{create=false}={}){
 if(create)await fs.mkdir(path,{recursive:true,mode:0o700})
 const p=resolve(path),actual=await fs.realpath(p),s=await fs.lstat(p)
 if(actual!==p||!s.isDirectory()||s.isSymbolicLink())bad()
 return p
}
const winOwners=new WeakMap()
export function ownsWindowsStandardServices(runtime,processing,admission){
 // These two frozen, untracked plain service values retain object identity
 // across Cordis 4.3 scopes. No service method, label or copy is a proof.
 const p=winOwners.get(runtime)
 return !!p&&p.processing===processing&&p.admission===admission&&p.query()===admission&&!p.signal.aborted
}
// A narrowly scoped read-only observer, callable only with the actual same
// live service pair. There is no Cordis tool/RPC for private storage.
export async function observeKcStandardProgram(runtime,processing,admission,entries,signal){
 if(!ownsWindowsStandardServices(runtime,processing,admission))bad()
 return observeWindowsStandardStorage(admission,'pair-kb-lite',entries,signal)
}
export async function apply(ctx,config){
 const win=process.platform==='win32',owner=win?await standardSelfAdmission('@pair/document-processing'):null
 if(win&&!owner&&!await isLegacyToolboxModule(import.meta.url))bad()  // before touching config
 if(owner){if(!config||Object.keys(config).length!==1||config.standardBundle!==true)bad()
  const child=ctx.inject(['profileContext','pluginPackages'],scope=>activate(scope,config,true,owner));await child.await();return
 }
 const standard=config?.standardBundle===true
 if(standard){
  if(Object.keys(config).length!==1||process.platform!=='darwin'||process.arch!=='arm64')bad()
  const child=ctx.inject(['profileContext'],scope=>activate(scope,config,true));await child.await();return
 }
 await activate(ctx,config,false)
}
async function activate(ctx,config,standard,owner=null){
 if(!standard&&(!config||![config.runtimeRoot,config.dataRoot].every(x=>typeof x==='string'&&isAbsolute(x))||typeof config.manifestSha256!=='string'))bad()
 if(ctx.get('pairDocumentRuntime',false)!==undefined||ctx.get('pairDocumentProcessing',false)!==undefined)bad()
 const profile=standard?ctx.get('profileContext'):undefined
 if(owner){const pin=await confirmStandardPackage(ctx,owner.value,'@pair/document-processing')
  if(fileURLToPath(import.meta.url)!==join(pin.packageDir,'host','native-plugin.mjs'))bad()}
 const product=standard?undefined:await physicalDirectory(config.runtimeRoot)
 const nativeModuleRoot=standard?resolve(profile.installAnchor,'..'):await physicalDirectory(fileURLToPath(new URL('../../../apps/cli/',import.meta.url)))
 const require=createRequire(join(nativeModuleRoot,'package.json'))
 for(const [pkg,version] of [['@deepseek-ai/cordis','4.3.0'],['@deepseek-ai/dsh-tools','0.4.0-rc.1'],['@deepseek-ai/dsh-tool-workspace-dependencies','0.4.0-rc.1']])
  if(require(pkg+'/package.json').version!==version)bad()
 const {defineTool}=await import(pathToFileURL(require.resolve('@deepseek-ai/dsh-tools')).href)
 const {AgentToolRegistry}=await import(pathToFileURL(require.resolve('@deepseek-ai/dsh-tools/pipeline')).href)
 const {resolvePrimaryRuntime}=await import(pathToFileURL(require.resolve('@deepseek-ai/dsh-tool-workspace-dependencies')).href)
 let privateRoot,runtime
 const notePrivate=owner?async(entries,{cleanup=false}={})=>await observeWindowsStandardStorage(owner.value,'pair-document-processing',entries,cleanup?AbortSignal.timeout(25000):ctx.fiber.signal):null
 if(owner){
  const live=async()=>{if(owner.query()!==owner.value)bad();await confirmStandardPackage(ctx,owner.value,'@pair/document-processing')}
  const base=createSharedDocumentRuntime({runtimeRoot:owner.value.runtimeRoot,manifestSha256:owner.value.documentRuntimeManifestSha256,resolvePrimaryRuntime})
  const resolveVerified=async()=>{await live();const verified=await base.resolveVerified();await live();return verified}
  runtime=Object.freeze({resolveVerified,resolve:async()=>(await resolveVerified()).workspaceDependencies})
  await resolveVerified()
  privateRoot=join(owner.value.profileRoot,'pair-document-processing')
  await notePrivate([[owner.value.profileRoot,'directory']])
  try{await fs.mkdir(privateRoot,{mode:0o700})}catch(e){if(e.code!=='EEXIST')throw e}
  await notePrivate([[privateRoot,'directory']])
 }else if(standard){
  const {standardPrivateRoot,createStandardToolboxRuntime}=await import('./standard-runtime.mjs')
  privateRoot=await standardPrivateRoot(profile)
  try{runtime=await createStandardToolboxRuntime({profile,privateRoot,resolvePrimaryRuntime})}catch{bad()}
  // Also clean up if post-resolution activation or another injected service
  // stops before tools/routes can register. dispose() is idempotent.
  ctx.effect(()=>()=>runtime.dispose(),'PAIR private shared-toolbox thin environment')
 }else{
  runtime=createSharedDocumentRuntime({runtimeRoot:product,manifestSha256:config.manifestSha256,resolvePrimaryRuntime})
 }
 const approved=await runtime.resolveVerified()
 if(!standard){privateRoot=await physicalDirectory(config.dataRoot,{create:true});if(under(product,privateRoot)||under(privateRoot,product))bad()}
 // An isolated per-host scratch tree: all normal requests and stop clean
 // their own temporary bytes; no scanning/reading user documents here.
 const runRoot=await fs.mkdtemp(join(privateRoot,'document-run-'));await fs.chmod(runRoot,0o700)
 const jobs=join(runRoot,'jobs'),results=join(runRoot,'results');await fs.mkdir(jobs,{mode:0o700});await fs.mkdir(results,{mode:0o700})
 if(notePrivate)await notePrivate([[runRoot,'directory'],[jobs,'directory'],[results,'directory']])
 const life=new AbortController(),processor=createDocumentProcessor({pythonPath:approved.pythonPath,jobRoot:jobs,signal:life.signal,...(notePrivate?{observePrivate:notePrivate}:{})})
 const processing=Object.freeze({
  async process(input){
   const current=await runtime.resolveVerified()
   if(life.signal.aborted||current.pythonPath!==approved.pythonPath)bad()
   const output=await processor.process(input)
   await runtime.resolveVerified()
   if(life.signal.aborted||input.signal?.aborted||await input.guard()!==true)throw documentFault('SCOPE_REVOKED')
   return output
  },
  verifyDocumentArtifact,documentArtifactManifestBytes
 })
 if(owner)winOwners.set(runtime,{processing,admission:owner.value,query:owner.query,signal:ctx.fiber.signal})
 const sessions=createNativeDocumentSessions({processor:processing,resultsRoot:results,...(notePrivate?{observePrivate:notePrivate}:{}),currentAgent:id=>ctx.agents.get(id),signal:life.signal})
 let offRuntime,offProcessing,offTools,stopped=false
 async function dispose(){
  if(stopped)return;stopped=true;winOwners.delete(runtime);life.abort()
  offTools?.();offRuntime?.();offProcessing?.()
  await sessions.dispose();await processor.close()
  const p=await physicalDirectory(runRoot);if(dirnameSafe(p)!==privateRoot)bad()
  if(notePrivate){await notePrivate([[runRoot,'directory'],[jobs,'directory'],[results,'directory']],{cleanup:true});await fs.rmdir(jobs);await fs.rmdir(results);await fs.rmdir(p)}
  else await fs.rm(p,{recursive:true,force:true})
  await runtime.dispose?.()
 }
 try{
  offRuntime=ctx.provide('pairDocumentRuntime',runtime)
  offProcessing=ctx.provide('pairDocumentProcessing',processing)
  offTools=registerNativeDocumentTools(ctx,{defineTool,AgentToolRegistry,sessions,runtime})
  ctx.effect(()=>dispose,'PAIR shared document runtime and scoped processing tools')
 }catch(e){await dispose();throw e}
}
const dirnameSafe=p=>resolve(p,'..')
