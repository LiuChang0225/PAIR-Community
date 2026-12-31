// Native PAIR product-owned shared document processing component.
// Explicitly loaded by the verified product overlay, independent of KB Lite.
import * as fs from 'node:fs/promises'
import {join,isAbsolute,resolve,relative,sep} from 'node:path'
import {createRequire} from 'node:module'
import {createHash,randomUUID} from 'node:crypto'
import {setTimeout as pause} from 'node:timers/promises'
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
 const {Context}=await import(pathToFileURL(require.resolve('@deepseek-ai/cordis')).href)
 const fiber=ctx.fiber,uid=fiber.uid,ownerSignal=fiber.signal,rootContext=ctx[Context.root]
 const {defineTool}=await import(pathToFileURL(require.resolve('@deepseek-ai/dsh-tools')).href)
 const {AgentToolRegistry}=await import(pathToFileURL(require.resolve('@deepseek-ai/dsh-tools/pipeline')).href)
 const {resolvePrimaryRuntime}=await import(pathToFileURL(require.resolve('@deepseek-ai/dsh-tool-workspace-dependencies')).href)
 let privateRoot,rawRuntime,disposeOwner
 const notePrivate=owner?async(entries,{cleanup=false}={})=>await observeWindowsStandardStorage(owner.value,'pair-document-processing',entries,cleanup?AbortSignal.timeout(25000):ctx.fiber.signal):null
 if(owner){
  const live=async()=>{if(owner.query()!==owner.value)bad();await confirmStandardPackage(ctx,owner.value,'@pair/document-processing')}
  const base=createSharedDocumentRuntime({runtimeRoot:owner.value.runtimeRoot,manifestSha256:owner.value.documentRuntimeManifestSha256,resolvePrimaryRuntime})
  const resolveVerified=async()=>{await live();const verified=await base.resolveVerified();await live();return verified}
  rawRuntime=Object.freeze({resolveVerified,resolve:async()=>(await resolveVerified()).workspaceDependencies})
  await resolveVerified()
  privateRoot=join(owner.value.profileRoot,'pair-document-processing')
  await notePrivate([[owner.value.profileRoot,'directory']])
  try{await fs.mkdir(privateRoot,{mode:0o700})}catch(e){if(e.code!=='EEXIST')throw e}
  await notePrivate([[privateRoot,'directory']])
 }else if(standard){
  const {standardPrivateRoot,createStandardToolboxRuntime}=await import('./standard-runtime.mjs')
  privateRoot=await standardPrivateRoot(profile)
  try{rawRuntime=await createStandardToolboxRuntime({profile,privateRoot,resolvePrimaryRuntime})}catch{bad()}
  // Also clean up if post-resolution activation or another injected service
  // stops before tools/routes can register. dispose() is idempotent.
  ctx.effect(()=>()=>disposeOwner?disposeOwner():rawRuntime.dispose(),'PAIR private shared-toolbox thin environment')
 }else{
  rawRuntime=createSharedDocumentRuntime({runtimeRoot:product,manifestSha256:config.manifestSha256,resolvePrimaryRuntime})
 }
 const approved=await rawRuntime.resolveVerified()
 if(!standard){privateRoot=await physicalDirectory(config.dataRoot,{create:true});if(under(product,privateRoot)||under(privateRoot,product))bad()}
 // An isolated per-host scratch tree: all normal requests and stop clean
 // their own temporary bytes; no scanning/reading user documents here.
 const runRoot=await fs.mkdtemp(join(privateRoot,'document-run-'));await fs.chmod(runRoot,0o700)
 const jobs=join(runRoot,'jobs'),results=join(runRoot,'results');await fs.mkdir(jobs,{mode:0o700});await fs.mkdir(results,{mode:0o700})
 if(notePrivate)await notePrivate([[runRoot,'directory'],[jobs,'directory'],[results,'directory']])
 const life=new AbortController(),processor=createDocumentProcessor({pythonPath:approved.pythonPath,jobRoot:jobs,signal:life.signal,...(notePrivate?{observePrivate:notePrivate}:{})})
 // A single native owner captures the exact pair of frozen service values.
 // External runtime/processing/session roots enter synchronously before any
 // await; already-admitted session work uses these private raw continuations.
 // This does not own processes independently launched by other Agent/tools
 // using a returned Python path; those require their own native owner gate.
 const pending=new Set()
 let fence,stopped=false,closing,disposedEpoch
 const rejected=()=>Promise.reject(documentFault('DOCUMENT_UPDATE_FENCED'))
 function admit(work){
  if(fence||stopped||life.signal.aborted||ownerSignal.aborted)return rejected()
  const p=Promise.withResolvers()
  pending.add(p.promise)
  void p.promise.then(()=>pending.delete(p.promise),()=>pending.delete(p.promise))
  try{p.resolve(work())}catch(e){p.reject(e)}
  return p.promise
 }
 const resolveVerified=()=>rawRuntime.resolveVerified()
 const rawProcessing=Object.freeze({
  async process(input){
   const current=await resolveVerified()
   if(life.signal.aborted||current.pythonPath!==approved.pythonPath)bad()
   const output=await processor.process(input)
   await resolveVerified()
   if(life.signal.aborted||input.signal?.aborted||await input.guard()!==true)throw documentFault('SCOPE_REVOKED')
   return output
  },
  verifyDocumentArtifact,documentArtifactManifestBytes
 })
 const runtime=Object.freeze({
  resolveVerified:()=>admit(resolveVerified),
  resolve:()=>admit(async()=>(await resolveVerified()).workspaceDependencies)
 })
 const processing=Object.freeze({
  process:input=>admit(()=>rawProcessing.process(input)),
  verifyDocumentArtifact,documentArtifactManifestBytes,fenceForUpdate
 })
 if(owner)winOwners.set(runtime,{processing,admission:owner.value,query:owner.query,signal:ownerSignal})
 const sessions=createNativeDocumentSessions({processor:rawProcessing,resultsRoot:results,...(notePrivate?{observePrivate:notePrivate}:{}),currentAgent:id=>ctx.agents.get(id),signal:life.signal})
 const toolSessions=Object.freeze({
  extract:(...args)=>admit(()=>sessions.extract(...args)),
  page:(...args)=>admit(()=>sessions.page(...args)),
  image:(...args)=>admit(()=>sessions.image(...args)),
  close:(...args)=>admit(()=>sessions.close(...args)),
  revokeAgent:agent=>sessions.revokeAgent(agent) // native retirement, not admission
 })
 const pinned=await Promise.all([runRoot,jobs,results].map(p=>fs.lstat(p,{bigint:true})))
 const samePhysical=async()=>{
  for(const [i,p] of [runRoot,jobs,results].entries()){
   if(await physicalDirectory(p)!==p)bad()
   const actual=await fs.lstat(p,{bigint:true})
   if(!actual.isDirectory()||actual.isSymbolicLink()||actual.dev!==pinned[i].dev||actual.ino!==pinned[i].ino||actual.birthtimeNs!==pinned[i].birthtimeNs||
      actual.uid!==pinned[i].uid||process.platform==='darwin'&&(actual.uid!==BigInt(process.getuid())||(actual.mode&0o077n)!==0n))bad()
  }
 }
 const hash=record=>createHash('sha256').update(JSON.stringify(record)).digest('hex')
 const ownerLive=()=>{
  try{return !stopped&&!ownerSignal.aborted&&fiber.uid===uid&&fiber.state===2&&
   ctx.get('pairDocumentRuntime',false)===runtime&&ctx.get('pairDocumentProcessing',false)===processing&&(!owner||owner.query()===owner.value)}
  catch{return false}
 }
 const quietWork=()=>pending.size===0&&sessions.quietForUpdate()&&processor.quietForUpdate()
 const emptyRun=async()=>{
  await samePhysical()
  if((await fs.readdir(runRoot)).sort().join('|')!=='jobs|results'||(await fs.readdir(jobs)).length!==0||(await fs.readdir(results)).length!==0)throw documentFault('DOCUMENT_UPDATE_DISPOSAL_UNCONFIRMED')
  await samePhysical()
 }
 function fenceForUpdate(){
  if(fence||!ownerLive())throw documentFault('DOCUMENT_UPDATE_FENCE_INVALID')
  const token={epoch:randomUUID(),drained:null};fence=token
  const valid=()=>fence===token&&ownerLive()
  const quiet=()=>valid()&&quietWork()
  const check=signal=>{signal.throwIfAborted();if(!valid())throw documentFault('DOCUMENT_UPDATE_FENCE_INVALID')}
  return Object.freeze({
   epoch:token.epoch,valid,quiet,
   async drain(signal){
    for(;;){
     check(signal)
     if(quiet()){
      await emptyRun()
      check(signal)
      if(quiet()){
       token.drained=hash({owner:'pair-document-processing',epoch:token.epoch,manifest:approved.manifestSha256,root:pinned.map(s=>[String(s.dev),String(s.ino),String(s.birthtimeNs)]),state:'native-roots-settled'})
       return token.drained
      }
     }
     await pause(10,undefined,{signal})
    }
   },
   reopen(){if(!valid())throw documentFault('DOCUMENT_UPDATE_FENCE_INVALID');fence=undefined},
   async confirmDisposed(signal){
    signal.throwIfAborted()
    if(fence!==token||!token.drained||disposedEpoch!==token||!closing)throw documentFault('DOCUMENT_UPDATE_DISPOSAL_UNCONFIRMED')
    // The original Cordis disposer, never this permit, initiates cleanup.
    await new Promise((resolve,reject)=>{
     const stop=()=>reject(signal.reason)
     signal.addEventListener('abort',stop,{once:true});if(signal.aborted)stop()
     void closing.then(resolve,reject).finally(()=>signal.removeEventListener('abort',stop))
    });signal.throwIfAborted()
    if(fiber.uid!==null||fiber.state!==4||!ownerSignal.aborted||
      rootContext.get('pairDocumentRuntime',false)!==undefined||rootContext.get('pairDocumentProcessing',false)!==undefined||
      !sessions.disposedForUpdate()||!processor.disposedForUpdate()||pending.size!==0)throw documentFault('DOCUMENT_UPDATE_DISPOSAL_UNCONFIRMED')
    // The actual generation is still present, verified empty and inert.
    // A missing path (or a foreign replacement) is NOT closure evidence.
    await emptyRun()
    if(rawRuntime.dispose&&await rawRuntime.confirmRetired?.()!==true)throw documentFault('DOCUMENT_UPDATE_DISPOSAL_UNCONFIRMED')
    await emptyRun();signal.throwIfAborted()
    return hash({owner:'pair-document-processing',epoch:token.epoch,drain:token.drained,state:'original-owner-disposed-private-generation-retained'})
   }
  })
 }
 let offRuntime,offProcessing,offTools
 function dispose(){
  if(closing)return closing
  const done=Promise.withResolvers();closing=done.promise
  // Once native unload enters, never reopen. No positive receipt if actual
  // accepted work or unknown cleanup remains at the original disposal entry.
  if(fence?.drained&&quietWork()&&ownerSignal.aborted&&fiber.uid===null)disposedEpoch=fence
  // Any fenced unload (even if the fence never drained) must not switch
  // back to pathname deletion on a failed observation. Preparation never
  // starts this method; only original native removal does.
  const retain=!!fence
  stopped=true;winOwners.delete(runtime)
  const sessionClose=retain?sessions.dispose({retain:true}):undefined
  const processorClose=retain?processor.close({retain:true}):undefined
  life.abort()
  void (async()=>{
   await offTools?.();await offRuntime?.();await offProcessing?.()
   await (sessionClose??sessions.dispose());await (processorClose??processor.close())
   while(pending.size)await Promise.allSettled([...pending])
   if(retain){
    // No unlink/rmdir/rm by pathname in update-induced disposal. Verify
    // the exact original empty private generation and close the actual
    // thin runtime; leave it inert for independently qualified cleanup.
    await rawRuntime.dispose?.({retain:true})
    if(!disposedEpoch)throw documentFault('DOCUMENT_UPDATE_DISPOSAL_UNCONFIRMED')
    await emptyRun()
    if(notePrivate)await notePrivate([[runRoot,'directory'],[jobs,'directory'],[results,'directory']],{cleanup:true})
    return
   }
   await samePhysical()
   const p=await physicalDirectory(runRoot);if(dirnameSafe(p)!==privateRoot)bad()
   if(notePrivate){await notePrivate([[runRoot,'directory'],[jobs,'directory'],[results,'directory']],{cleanup:true});await fs.rmdir(jobs);await fs.rmdir(results);await fs.rmdir(p)}
   else await fs.rm(p,{recursive:true,force:true})
   await rawRuntime.dispose?.()
  })().then(done.resolve,done.reject)
  return closing
 }
 disposeOwner=dispose
 try{
  offRuntime=ctx.provide('pairDocumentRuntime',runtime)
  offProcessing=ctx.provide('pairDocumentProcessing',processing)
  offTools=registerNativeDocumentTools(ctx,{defineTool,AgentToolRegistry,sessions:toolSessions,runtime})
  ctx.effect(()=>dispose,'PAIR shared document runtime and scoped processing tools')
 }catch(e){await dispose();throw e}
}
const dirnameSafe=p=>resolve(p,'..')
