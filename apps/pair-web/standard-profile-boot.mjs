// Called by the verified Windows carrier, AFTER inventory/signature admission
// and the same-manifest IPC authorization, BEFORE runCli/any profile plugin
// module import. This file is sealed host code, not a profile plugin or public API.
import assert from 'node:assert/strict'
import {createRequire} from 'node:module'
import {readFile,realpath,lstat,mkdir,open,rename} from 'node:fs/promises'
import {join,relative,isAbsolute,sep} from 'node:path'
import {pathToFileURL} from 'node:url'
import {createHash} from 'node:crypto'
import * as seed from './standard-profile-seeds.mjs'
import {isClosureFailureCode} from './standard-archive-roster.mjs'
const digest=b=>createHash('sha256').update(b).digest('hex')
const fail=code=>{const e=Error(code);e.code=code;throw e}
const pin=x=>typeof x==='string'&&/^[a-f0-9]{64}$/.test(x)
const inside=(root,p)=>{const r=relative(root,p);return r!==''&&!isAbsolute(r)&&r!=='..'&&!r.startsWith('..'+sep)}
const present=async path=>{try{await lstat(path);return true}catch(e){if(e.code==='ENOENT')return false;throw e}}
const physical=async(path,dir=false)=>{
 const s=await lstat(path);if(s.isSymbolicLink()||await realpath(path)!==path||(dir?!s.isDirectory():!s.isFile()))fail('PAIR_RC3_PROFILE_PATH_UNQUALIFIED')
 return s
}
// Deliberately do not print or rewrite user patch contents. Name-qualified old
// rows would be ignored by native patch matching after the one-time host row
// change. An explicit old KB/doc row dependency similarly needs review.
export function detectLegacyStandardProfileOverrides(text){
 if(typeof text!=='string' || text.length>1024*1024)fail('PAIR_RC3_PROFILE_METADATA_UNQUALIFIED')
 const ids=[]
 if(/@pair\/llm-provider\/native-dsh(?:['"\s]|$)/u.test(text))ids.push('canonical-provider-name')
 if(/\b(?:pair-kb-lite|pair-document-processing)\b/u.test(text))ids.push('legacy-document-or-kb-row')
 return ids
}
async function observePatch(path,observeWindowsPath,profileRoot){
 if(!await present(path))return
 const s=await physical(path)
 if(s.nlink!==1||s.size>1024*1024)fail('PAIR_RC3_PROFILE_METADATA_UNQUALIFIED')
 await observeWindowsPath({profileRoot,path,kind:'file',mode:'profile-meta'})
 const b=await readFile(path)
 const after=await physical(path)
 if(b.length!==s.size||s.ino!==after.ino||s.mtimeMs!==after.mtimeMs||s.size!==after.size)fail('PAIR_RC3_PROFILE_METADATA_CHANGED')
 if(detectLegacyStandardProfileOverrides(b.toString('utf8')).length)fail('PAIR_RC3_EXPLICIT_LEGACY_OVERRIDE_REVIEW_REQUIRED')
}
async function publishOwnerReceipt({profileRoot,receipt,observeWindowsPath}){
 const path=join(profileRoot,'pair-standard-profile-owner-receipt.json'),next=path+'.next'
 if(await present(path)){
  const info=await physical(path);if(info.nlink!==1||info.size>128*1024)fail('PAIR_RC3_PROFILE_RECEIPT_UNQUALIFIED')
  await observeWindowsPath({profileRoot,path,kind:'file',mode:'profile-meta'})
  const old=JSON.parse(await readFile(path,'utf8'))
  if(old.schema!==receipt.schema||old.stage!=='profile-resolved-before-native-activation'||!Number.isSafeInteger(old.pid)||!pin(old.manifestSha256))fail('PAIR_RC3_PROFILE_RECEIPT_UNQUALIFIED')
 }
 // Exclusive temporary path; do not erase an unknown file on interrupted repair.
 const handle=await open(next,'wx',0o600)
 try{await handle.writeFile(JSON.stringify(receipt,null,2)+'\n');await handle.sync()}finally{await handle.close()}
 await physical(next);await observeWindowsPath({profileRoot,path:next,kind:'file',mode:'profile-meta'})
 await rename(next,path)
 await physical(path);await observeWindowsPath({profileRoot,path,kind:'file',mode:'profile-meta'})
}
// These failure categories are a fixed vocabulary only. Never return native
// exception text, pnpm logs, filesystem paths, or profile contents. Existing
// precise admission errors and cancellation retain their existing behavior.
const specificProfileCodes=new Set([
 'PAIR_RC3_PROFILE_PATH_UNQUALIFIED','PAIR_RC3_PROFILE_METADATA_UNQUALIFIED','PAIR_RC3_PROFILE_METADATA_CHANGED',
 'PAIR_RC3_EXPLICIT_LEGACY_OVERRIDE_REVIEW_REQUIRED','PAIR_RC3_PROFILE_RECEIPT_UNQUALIFIED','PAIR_RC3_PROFILE_STAGE_ORDER','PAIR_RC3_CUSTOM_PNPM_CONFIG_REVIEW_REQUIRED',
 'PAIR_RC3_PROFILE_OWNER_UNQUALIFIED','PAIR_RC3_PROFILE_VERSION_REVIEW_REQUIRED','PAIR_RC3_SEED_UNQUALIFIED','PAIR_RC3_NATIVE_SEED_REPAIR_REQUIRED','PAIR_RC3_CANONICAL_REQUIRED_REPAIR','PAIR_RC3_MODELS_COHORT_REVIEW_REQUIRED'
])
const checkpointCodes=new Set(['PAIR_RC3_CHECKPOINT_PATH', 'PAIR_RC3_CHECKPOINT_NATIVE_IMPORT', 'PAIR_RC3_CHECKPOINT_PROFILE_STORAGE', 'PAIR_RC3_CHECKPOINT_SEED_CATALOG', 'PAIR_RC3_CHECKPOINT_PROFILE_INIT', 'PAIR_RC3_CHECKPOINT_PROFILE_RESOLUTION', 'PAIR_RC3_CHECKPOINT_SEED_CACHE', 'PAIR_RC3_CHECKPOINT_NATIVE_ADD', 'PAIR_RC3_CHECKPOINT_PACKAGE_CLOSURE', 'PAIR_RC3_CHECKPOINT_SHIM_REFERENCE', 'PAIR_RC3_CHECKPOINT_SEED_TRANSITION', 'PAIR_RC3_CHECKPOINT_OWNER_RECEIPT', 'PAIR_RC3_CHECKPOINT_CONTEXT_DISPOSE'])
// Aggregate elapsed spans under the existing checkpoint labels. A label can
// be revisited: these are disjoint spans, not nested function timings. Stop
// before receipt publication (and therefore before native activation).
const timingLabels=[...checkpointCodes].filter(k=>!['PAIR_RC3_CHECKPOINT_OWNER_RECEIPT','PAIR_RC3_CHECKPOINT_CONTEXT_DISPOSE'].includes(k))
const maxTimingMs=24*60*60*1000
export function createProfileCheckpointTiming(now=()=>performance.now()){
 const start=now(),spans=new Map(timingLabels.map(k=>[k,0]))
 let offset=0,active='PAIR_RC3_CHECKPOINT_PATH',available=true,closed=false
 function mark(next){
  if(closed)return
  const elapsed=Math.round(now()-start)
  if(!Number.isSafeInteger(elapsed)||elapsed<offset||elapsed>maxTimingMs||!spans.has(active)){available=false;return}
  spans.set(active,spans.get(active)+elapsed-offset)
  active=next;offset=elapsed
 }
 return {mark,snapshot(initial,action){
  mark('PAIR_RC3_CHECKPOINT_OWNER_RECEIPT');closed=true
  if(!available||typeof initial!=='boolean'||!['seed-once','already-done'].includes(action))return null
  return {journal:initial?'absent':'present',seedAction:action,elapsedMs:offset,checkpointMs:Object.fromEntries(spans)}
 }}
}
// Optional observation only. Copy only the closed vocabulary and bounded
// numeric spans; never return additional receipt fields or private data.
export function summarizeProfileCheckpointTiming(row){
 if(!row||!['absent','present'].includes(row.journal)||!['seed-once','already-done'].includes(row.seedAction))return null
 const n=v=>Number.isSafeInteger(v)&&v>=0&&v<=maxTimingMs
 if(!n(row.elapsedMs)||!row.checkpointMs||!timingLabels.every(k=>n(row.checkpointMs[k])))return null
 const checkpointMs=Object.fromEntries(timingLabels.map(k=>[k,row.checkpointMs[k]]))
 if(Object.values(checkpointMs).reduce((a,b)=>a+b,0)!==row.elapsedMs)return null
 return {journal:row.journal,seedAction:row.seedAction,elapsedMs:row.elapsedMs,checkpointMs}
}
export function profileCheckpointCode(error,checkpoint){
 if(specificProfileCodes.has(error?.code))return error.code
 if((checkpoint==='PAIR_RC3_CHECKPOINT_PACKAGE_CLOSURE'||checkpoint==='PAIR_RC3_CHECKPOINT_SHIM_REFERENCE')&&isClosureFailureCode(error?.code))return error.code
 return checkpointCodes.has(checkpoint)?checkpoint:'PAIR_RC3_PROFILE_ADMISSION_FAILED'
}
/** Shared original native selected-owner resolver. Install anchor and native
 * framework inputs are provided by the already admitted launcher; this
 * resolver grants no mutation, stop or platform capability. */
export function createStandardNativeResolver({profileDir,profileRoot,installAnchor,loadProfileDirectory,createRuntimeResolution,PluginPackages,Context,signal,mark=()=>{}}){
 const manifestPath=join(profileDir,'package.json')
 let ctx,profile,resolution
 const refresh=async()=>{
  mark('PAIR_RC3_CHECKPOINT_PROFILE_RESOLUTION')
  if(ctx){await ctx.fiber.dispose();ctx=undefined}
  signal.throwIfAborted()
  profile=loadProfileDirectory('dsh',profileDir,installAnchor)
  resolution=await createRuntimeResolution({installAnchor,home:profileRoot,profile})
  ctx=new Context();await ctx.plugin(PluginPackages,{resolution})
 }
 const currentManifest=async()=>JSON.parse(await readFile(manifestPath,'utf8'))
 const findSelected=async(name)=>{
  mark('PAIR_RC3_CHECKPOINT_PROFILE_RESOLUTION')
  if(!ctx)await refresh()
  const user=await currentManifest(),dependency=user.dependencies?.[name],enabled=user.dsh?.profile?.bundles?.includes(name)===true
  if(dependency===undefined)return null // optional bundle explicit removal; no reseed
  if(!resolution.localPackageNames?.includes(name)||resolution.entries.filter(x=>x.name===name).some(x=>x.scope!=='profile'))fail('PAIR_RC3_PROFILE_OWNER_UNQUALIFIED')
  const lookup=ctx.pluginPackages.packageOf(name,pathToFileURL(manifestPath).href)
  if(!lookup)fail('PAIR_RC3_PROFILE_OWNER_UNQUALIFIED')
  const packageDir=await realpath(join(profileDir,'node_modules',name))
  if(!inside(join(profileDir,'node_modules'),packageDir)||await realpath(lookup.dir)!==packageDir)fail('PAIR_RC3_PROFILE_OWNER_UNQUALIFIED')
  const layer=profile.layers.filter(l=>l.packageName===name)
  if(enabled&&(layer.length!==1||await realpath(layer[0].packageDir)!==packageDir))fail('PAIR_RC3_PROFILE_OWNER_UNQUALIFIED')
  const manifest=lookup.manifest
  if(lookup.name!==name||manifest.name!==name||manifest.version!==lookup.version)fail('PAIR_RC3_PROFILE_OWNER_UNQUALIFIED')
  return {name,version:lookup.version,scope:'profile',bundle:layer.length===1,enabled,packageDir}
 }
 return {refresh,findSelected,async assertNoFallback(name,absent=false){
  if(!ctx)await refresh()
  if(resolution.entries.some(x=>x.name===name&&x.scope!=='profile')||(absent&&resolution.localPackageNames?.includes(name)))fail('PAIR_RC3_PROFILE_OWNER_UNQUALIFIED')
 },async dispose(){if(ctx){await ctx.fiber.dispose();ctx=undefined}}}
}
/** Exact original installed roster check; platform observers remain mandatory
 * in the existing Windows entry. No Mac qualification changes that entry. */
export async function qualifyStandardNativeOwner({row,selected,profileDir,full=true,signal,verifyInstalledStandardPackage,observeWindowsTree,verifyManagedWindowsShims,mark=()=>{}}){
 mark('PAIR_RC3_CHECKPOINT_PACKAGE_CLOSURE')
 signal.throwIfAborted()
 if(!selected||selected.version!==row.version)fail('PAIR_RC3_PROFILE_VERSION_REVIEW_REQUIRED')
 await verifyInstalledStandardPackage({packageDir:selected.packageDir,profileDir,roster:row.roster,
   expectedName:row.name,expectedVersion:row.version,expectedArchiveSha256:row.sha256,observeWindowsTree,rootOnly:!full,verifyManagedWindowsShims})
 signal.throwIfAborted()
 return Object.freeze({name:row.name,version:row.version,packageDir:selected.packageDir,archiveSha256:row.sha256,memberRosterSha256:row.memberRosterSha256})
}
// pnpm 11.28.5's pinned cmd-extension selects the first PATHEXT entry
// case-insensitively equal to '.CMD', then writes its stored spelling to each
// Windows bin shim. Our reviewed physical roster is exact and uses '.cmd'.
// Normalize that ONE case-insensitive extension in the ordinary, host-owned
// offline seed child environment, not in the parent or user's Windows config.
// All other extensions, search precedence and environment settings stay
// unchanged. No installed files are changed or admitted by this helper.
export function standardSeedManagerEnvironment(managerEnv={},parentEnv=process.env){
 const env={...managerEnv,npm_config_offline:'true',npm_config_ignore_scripts:'true'}
 // Windows' env names are case-insensitive. Child-process duplicate keys are
 // sorted lexically and the first wins; keep the original effective spelling
 // rather than introducing a competing key after the native service merge.
 const names=[...new Set([...Object.keys(parentEnv),...Object.keys(managerEnv)])].filter(name=>name.toUpperCase()==='PATHEXT').sort()
 const key=names[0]
 if(key!==undefined){
  const value=Object.hasOwn(managerEnv,key)?managerEnv[key]:parentEnv[key]
  if(typeof value==='string')env[key]=value.split(';').map(ext=>ext.toUpperCase()==='.CMD'?'.cmd':ext).join(';')
 }
 return env
}
export async function prepareStandardProfileBoot(options){
 let checkpoint='PAIR_RC3_CHECKPOINT_PATH'
 // Only the ordinary schema-2 startup receives this observation; no change
 // to selected-update witness bytes or the original admission decisions.
 const timing=options?.manifest?.platformScope==='win32-x64-canonical-standard-profile-candidate'&&options.selectedUpdate===undefined?createProfileCheckpointTiming():null
 try{return await boot(options,stage=>{checkpoint=stage;timing?.mark(stage)},timing)}
 catch(error){
  if(options?.signal?.aborted)throw error
  fail(profileCheckpointCode(error,checkpoint))
 }
}
async function boot({runtimeRoot,profileRoot,manifest,manifestSha256,documentRuntimeManifestSha256,packageManager,cwd,signal,onStage=()=>{},selectedUpdate},mark,timing){
 assert(process.platform==='win32'&&process.arch==='x64'&&process.connected===true)
 assert(pin(manifestSha256)&&pin(documentRuntimeManifestSha256)&&signal instanceof AbortSignal)
 const schema=manifest.platformScope==='win32-x64-canonical-standard-profile-candidate'?2:1
 assert.equal(manifest.platformScope,schema===2?'win32-x64-canonical-standard-profile-candidate':'win32-x64-rc3-standard-profile-candidate')
 assert.equal(manifest.profileStandardBundles?.schema,schema)
 const required=new Set(schema===2?['@pair/llm-provider-canonical','@pair/llm-provider-models-ui']:['@pair/llm-provider-canonical'])
 assert.equal(manifest.nativeComponents?.documentProcessing?.manifestSha256,documentRuntimeManifestSha256)
 assert.equal(await realpath(runtimeRoot),runtimeRoot);assert.equal(await realpath(profileRoot),profileRoot)
 signal.throwIfAborted()
 mark('PAIR_RC3_CHECKPOINT_NATIVE_IMPORT')
 const installAnchor=join(runtimeRoot,'upstream','apps','cli','package.json')
 const require=createRequire(installAnchor),importNative=n=>import(pathToFileURL(require.resolve(n)).href)
 const {initProfile,loadProfileDirectory,createRuntimeResolution,PluginPackages,composeEntries,readProfilePatches}=await importNative('@deepseek-ai/dsh-app-boot')
 const {PROFILE_TEMPLATES}=await importNative('@deepseek-ai/dsh-official-bundles')
 const {runPluginCommand}=await importNative('@deepseek-ai/dsh-plugin-manager/operations')
 const {Context}=await importNative('@deepseek-ai/cordis')
 const verifier=await import('./standard-archive-roster.mjs')
 // The only interpreter used is the physical, signed, manifest-pinned native
 // product interpreter. The caller already ran the complete Windows admission.
 mark('PAIR_RC3_CHECKPOINT_PROFILE_STORAGE')
 const pythonPath=join(runtimeRoot,'native','document-processing','dependencies','python','python.exe')
 assert((await physical(pythonPath)).isFile())
 const {observeWindowsPath,observeWindowsTree,observeWindowsReferenceCleanup}=await verifier.createWindowsStandardObserver({runtimeRoot,profileRoot,pythonPath,outerManifest:manifest})
 await observeWindowsPath({profileRoot,path:profileRoot,kind:'directory',mode:'profile-meta'})
 await observePatch(join(profileRoot,'cordis.patch.yml'),observeWindowsPath,profileRoot)
 const profiles=join(profileRoot,'profiles'),profileDir=join(profiles,'web')
 for(const p of [profiles,profileDir]){
  try{await mkdir(p,{mode:0o700})}catch(e){if(e.code!=='EEXIST')throw e}
  await physical(p,true);await observeWindowsPath({profileRoot,path:p,kind:'directory',mode:'profile-meta'})
 }
 const manifestPath=join(profileDir,'package.json'),patchPath=join(profileDir,'cordis.patch.yml')
 const journalPath=join(profileDir,schema===2?seed.modelsSeedJournal:seed.standardSeedJournal)
 const initial=!await present(journalPath)
 let lastStage=-1
 const notify=phase=>{
  if(!initial)return
  const phases=['prepare','install','verify','ready'],index=phases.indexOf(phase)
  if(index===lastStage)return
  if(index!==lastStage+1)fail('PAIR_RC3_PROFILE_STAGE_ORDER')
  lastStage=index;onStage(phase)
 }
 if(initial)notify('prepare')
 else {await physical(journalPath);await observeWindowsPath({profileRoot,path:journalPath,kind:'file',mode:'profile-meta'})}
 mark('PAIR_RC3_CHECKPOINT_SEED_CATALOG')
 const verified=(initial?seed.verifyStandardSeedArchives:seed.verifyStandardSeedCatalog)({runtimeRoot,outerManifest:manifest,platform:'win32-x64',schema})
 assert.equal(verified.catalogSha256,manifest.profileStandardBundles.catalogSha256)
 if(schema===2){
   assert.deepEqual(verified.modelsPair,manifest.profileStandardBundles.modelsPair)
   seed.assertCanonicalFreshSeedCompatibility({profileDir,verified})
 }else await seed.assertLegacySeedModelsCompatibility({profileDir,verified,observe:async(path,kind)=>{if(await observeWindowsPath({profileRoot,path,kind,mode:'profile-meta'})!==true)fail('PAIR_RC3_PROFILE_PATH_UNQUALIFIED')}})

 mark('PAIR_RC3_CHECKPOINT_PROFILE_STORAGE')
 await observePatch(patchPath,observeWindowsPath,profileRoot)
 // Do not feed custom package-manager filesystem instructions into an
 // unattended native seed. Preserve them; an operator can use ordinary
 // plugin-management/repair after review rather than replace the file.
 if(initial&&(await present(join(profileRoot,'.npmrc'))||await present(join(profileDir,'.npmrc'))))
   fail('PAIR_RC3_CUSTOM_PNPM_CONFIG_REVIEW_REQUIRED')
 for(const path of [manifestPath,join(profileDir,'pnpm-lock.yaml'),join(profileDir,'pnpm-workspace.yaml')])if(await present(path)){
  await physical(path);await observeWindowsPath({profileRoot,path,kind:'file',mode:'profile-meta'})
 }
 signal.throwIfAborted()
 // Missing profile control files use original host init, never copy defaults
 // over an existing file or mutate user-auth settings.
 mark('PAIR_RC3_CHECKPOINT_PROFILE_INIT')
 if(schema===2){
   if(initial&&await present(manifestPath)){
     seed.planStandardProfileSeeds({manifest:JSON.parse(await readFile(manifestPath,'utf8')),verified,journal:null,schema})
   }
   if(!initial)for(const path of [manifestPath,patchPath,join(profileDir,'pnpm-workspace.yaml')])if(!await present(path))fail('PAIR_RC3_PROFILE_METADATA_UNQUALIFIED')
 }
 initProfile(profileDir,PROFILE_TEMPLATES.web.bundles)
 mark('PAIR_RC3_CHECKPOINT_PROFILE_STORAGE')
 for(const path of [manifestPath,patchPath,join(profileDir,'pnpm-workspace.yaml')]){
  await physical(path);await observeWindowsPath({profileRoot,path,kind:'file',mode:'profile-meta'})
 }
 // The ordinary sealed host never trusts a profile-supplied package row.
 // Only the original inherited owner may request a selected update; the
 // exact pinned program must reauthenticate the signed durable generation
 // and its original seed before this existing native resolver activates it.
 // No selected update input is supported for schema 1 or initial seed.
 let selectedCandidate=null,readSelectedCandidate
 if(selectedUpdate!==undefined){
   if(schema!==2||initial||!selectedUpdate||Object.keys(selectedUpdate).sort().join('|')!=='expectedIntentDigest|phase|stageInput')fail('PAIR_RC3_PROFILE_VERSION_REVIEW_REQUIRED')
   const program='distribution/enterprise-update/startup-update.mjs'
   const approved=manifest.files?.[program],path=join(runtimeRoot,...program.split('/'))
   if(!approved||!pin(approved.sha256)||!Number.isSafeInteger(approved.size)||approved.size<=0)fail('PAIR_RC3_PROFILE_VERSION_REVIEW_REQUIRED')
   const stat=await physical(path)
   const bytes=await readFile(path)
   if(stat.nlink!==1||stat.size!==approved.size||bytes.length!==approved.size||digest(bytes)!==approved.sha256)fail('PAIR_RC3_PROFILE_VERSION_REVIEW_REQUIRED')
   // The caller is the admitted launcher, not a UI or profile input. The
   // runtime's exact startup inventory additionally binds the transitive
   // program closure before any native import.
   const {inspectCanonicalWindowsColdCandidate}=await import(pathToFileURL(path).href)
   readSelectedCandidate=()=>inspectCanonicalWindowsColdCandidate({catalogRoot:runtimeRoot,catalogManifestSha256:manifestSha256,profileDir,
     stateRoot:join(profileRoot,'.enterprise-update-qualification'),highWaterPath:join(profileRoot,'.pair-update-metadata-v2'),
     stageInput:selectedUpdate.stageInput,expectedIntentDigest:selectedUpdate.expectedIntentDigest,phase:selectedUpdate.phase})
   selectedCandidate=readSelectedCandidate()
   for(const item of selectedCandidate.observedPaths)await observeWindowsPath({profileRoot,...item,mode:'update-private'})
   if(selectedCandidate.seedCatalogSha256!==verified.catalogSha256||selectedCandidate.installAuthorized!==false||selectedCandidate.nativeReady!==false)
     fail('PAIR_RC3_PROFILE_VERSION_REVIEW_REQUIRED')
   await observeWindowsPath({profileRoot,path:journalPath,kind:'file',mode:'profile-meta'})
 }
 const resolver=createStandardNativeResolver({profileDir,profileRoot,installAnchor,loadProfileDirectory,createRuntimeResolution,PluginPackages,Context,signal,mark})
 const {refresh,findSelected}=resolver
 const seedManagerEnvironment=standardSeedManagerEnvironment(packageManager.env)
 let persistentSeed=null,managedReference=null
 const persistentArchives=async()=>{mark('PAIR_RC3_CHECKPOINT_SEED_CACHE');return persistentSeed??=await seed.stagePersistentSeedArchives({profileRoot,verified,observeWindowsPath})}
 const runNativeReferenceAdd=async({home,profileDir:ref,archivePaths})=>{
  mark('PAIR_RC3_CHECKPOINT_SHIM_REFERENCE')
  signal.throwIfAborted()
  const referenceSignal=AbortSignal.any([signal,AbortSignal.timeout(300000)])
  const result=await runPluginCommand({profile:'web',dir:ref,home,cwd:home,installAnchor},
   ['add',...archivePaths,'--offline','--ignore-scripts'],
   {...packageManager,env:{...seedManagerEnvironment,DSH_HOME:home},
    execution:'service',outputBytes:4096,idleTimeoutMs:120000,lookupTimeoutMs:20000,lockWaitMs:30000,signal:referenceSignal})
  referenceSignal.throwIfAborted();return result
 }
 const verifyManagedWindowsShims=async facts=>{
  mark('PAIR_RC3_CHECKPOINT_SHIM_REFERENCE')
  signal.throwIfAborted()
  // Lazily prepare a fresh, owned reference using the same actual local
  // package manager. Nothing from the user's existing config is copied.
  managedReference??=await verifier.createManagedWindowsShimReference({profileRoot,profileDir,verified:await persistentArchives(),observeWindowsPath,observeWindowsTree,observeWindowsReferenceCleanup,runNativeReferenceAdd})
  mark('PAIR_RC3_CHECKPOINT_SHIM_REFERENCE')
  const result=await managedReference.verifyManagedWindowsShims(facts)
  signal.throwIfAborted();mark('PAIR_RC3_CHECKPOINT_PACKAGE_CLOSURE');return result
 }
 const qualify=(row,selected,full=true)=>qualifyStandardNativeOwner({row,selected,profileDir,full,signal,verifyInstalledStandardPackage:verifier.verifyInstalledStandardPackage,observeWindowsTree,verifyManagedWindowsShims,mark})
 const assertCanonicalOwnerResolution=async()=>{
   if(schema!==2)return
   for(const name of seed.modelsSeedOrder)await resolver.assertNoFallback(name)
   await resolver.assertNoFallback('@deepseek-ai/dsh-client-ui-settings-models',true)
   const profile=loadProfileDirectory('dsh',profileDir,installAnchor)
   const selectedManifest=JSON.parse(await readFile(manifestPath,'utf8'))
   seed.assertCompatibleModelsUserPatches(profile.patches)
   const overlayPaths=['product.patch.yml','30-settings.patch.yml','35-office-shared-environment.patch.yml'].map(name=>join(runtimeRoot,'pair-standard-seeds','profile-layers',name))
   const context={name:'web',dir:profileDir,patchPath,installAnchor,cwd,home:profileRoot,startedBundles:selectedManifest.dsh.profile.bundles,overlayPaths,telemetryDisabledEnv:'1',telemetryModeEnv:'DISABLED'}
   // Native layer order and actual selected owners, identical to runCli.
   seed.assertNativeModelsRows(composeEntries([readProfilePatches('dsh',context,profile)]),'new-profile-ui')
 }
 const fullAtSeed=new Set()
 try{
  mark('PAIR_RC3_CHECKPOINT_SEED_TRANSITION')
  const transition=await seed.transitionStandardProfileSeeds({profileDir,verified,observeWindowsPath,schema,
    runNativeAdd:async(paths)=>{
      signal.throwIfAborted();notify('install')
      // A stored local file: dependency must outlive a carrier version. Keep
      // the original bytes in a safe content-addressed private archive cache.
      const persistent=await persistentArchives()
      const bySource=new Map(verified.packages.map((r,i)=>[r.path,persistent.packages[i].path]))
      const archives=paths.map(p=>{if(!bySource.has(p))fail('PAIR_RC3_SEED_UNQUALIFIED');return bySource.get(p)})
      mark('PAIR_RC3_CHECKPOINT_NATIVE_ADD')
      const result=await runPluginCommand({profile:'web',dir:profileDir,home:profileRoot,cwd,installAnchor},
       ['add',...archives,'--offline','--ignore-scripts'],
       {...packageManager,env:{...seedManagerEnvironment,DSH_HOME:profileRoot},
       execution:'service',outputBytes:4096,idleTimeoutMs:120000,lookupTimeoutMs:20000,lockWaitMs:30000,signal})
      signal.throwIfAborted()
      if(result.exitCode!==0)fail('PAIR_RC3_NATIVE_SEED_REPAIR_REQUIRED') // do not log user profile or package-manager output
      await refresh();mark('PAIR_RC3_CHECKPOINT_SEED_TRANSITION');return result
    },
    inspectSelected:async(name)=>{
      const row=verified.packages.find(p=>p.name===name),selected=await findSelected(name)
      await qualify(row,selected,true);fullAtSeed.add(name)
      mark('PAIR_RC3_CHECKPOINT_SEED_TRANSITION');return selected
    },
    qualifyBeforeDone:async()=>{
      if(lastStage===0)notify('install') // all already present
      notify('verify');await refresh();await assertCanonicalOwnerResolution()
      for(const row of verified.packages){
        const selected=await findSelected(row.name)
        if(!selected||!selected.enabled){
          if(required.has(row.name))fail('PAIR_RC3_CANONICAL_REQUIRED_REPAIR')
          // Preserve a prior disabled different version without qualifying it.
          if(!selected||selected.version!==row.version)continue
        }
        if(!fullAtSeed.has(row.name)){await qualify(row,selected,true);fullAtSeed.add(row.name)}
      }
      signal.throwIfAborted()
      if(managedReference){mark('PAIR_RC3_CHECKPOINT_SHIM_REFERENCE');await managedReference.dispose();managedReference=null}
      mark('PAIR_RC3_CHECKPOINT_SEED_TRANSITION');return verified.packages.filter(row=>fullAtSeed.has(row.name)).map(row=>({name:row.name,version:row.version,archiveSha256:row.sha256,memberRosterSha256:row.memberRosterSha256}))
    }})
  // Original seed transition runs against immutable original six. Only
  // subsequent native resolution uses the signed selected row; no seed
  // rerun, replacement catalog or version-only exception is possible.
  if(selectedCandidate&&transition.action!=='already-done')fail('PAIR_RC3_PROFILE_VERSION_REVIEW_REQUIRED')
  const fullOwners=new Set(transition.fullOwners.map(x=>x.name))
  const selectedPackages=selectedCandidate?.packages??verified.packages
  notify('verify');await refresh();await assertCanonicalOwnerResolution()
  const standardOwners={},  packageReceipts=[]
  for(const row of selectedPackages){
    const selected=await findSelected(row.name)
    if(!selected||!selected.enabled){
      if(selectedCandidate||required.has(row.name))fail('PAIR_RC3_CANONICAL_REQUIRED_REPAIR')
      packageReceipts.push({name:row.name,version:selected?.version??null,scope:selected?'profile':'absent',enabled:false,archiveSha256:selected?.version===row.version?row.sha256:null,memberRosterSha256:null,verification:'not-active'})
      continue // preserved optional removal/disabled state, not resurrected
    }
    const privileged=['@pair/document-processing','@pair/kb-lite'].includes(row.name)
    const full=privileged||(selectedCandidate&&row.name==='@pair/meeting-notes')||(schema===2&&row.name==='@pair/llm-provider-models-ui')||!fullOwners.has(row.name)
    // Newly enabled ordinary owner without exact full proof may undergo full
    // verification; the two known managed-bin packages require a qualified
    // first seed/explicit version repair rather than attempting a daily
    // background install. This avoids a silent incomplete integrity claim.
    if(!initial&&full&&!privileged&&['@pair/llm-provider-canonical','@pair/skill-center'].includes(row.name))fail('PAIR_RC3_PROFILE_VERSION_REVIEW_REQUIRED')
    const owner=await qualify(row,selected,full)
    packageReceipts.push({name:row.name,version:selected.version,scope:'profile',enabled:true,archiveSha256:row.sha256,memberRosterSha256:row.memberRosterSha256,verification:full||fullAtSeed.has(row.name)?'full':'root-only'})
    if(privileged){
      mark('PAIR_RC3_CHECKPOINT_PROFILE_STORAGE')
      const dataRoot=join(profileRoot,row.name==='@pair/document-processing'?'pair-document-processing':'pair-kb-lite')
      try{await mkdir(dataRoot,{mode:0o700})}catch(e){if(e.code!=='EEXIST')throw e}
      await physical(dataRoot,true)
      await observeWindowsPath({profileRoot,path:dataRoot,kind:'directory',mode:'managed-private-root'})
      standardOwners[row.name]=owner
    }
  }
  signal.throwIfAborted()
  if(selectedCandidate){
    // Same physical selected proof at both ends of actual native owner
    // verification; an updated source/journal cannot change the activation.
    for(const item of selectedCandidate.observedPaths)await observeWindowsPath({profileRoot,...item,mode:'update-private'})
    const final=readSelectedCandidate()
    if(final.intentDigest!==selectedCandidate.intentDigest||final.metadataSnapshotStamp!==selectedCandidate.metadataSnapshotStamp||final.selectedCatalogSha256!==selectedCandidate.selectedCatalogSha256||
       final.originalSeedSha256!==selectedCandidate.originalSeedSha256)fail('PAIR_RC3_PROFILE_METADATA_CHANGED')
  }
  if(managedReference){mark('PAIR_RC3_CHECKPOINT_SHIM_REFERENCE');await managedReference.dispose();managedReference=null}
  const profileStartupTiming=timing?.snapshot(initial,transition.action)
  const ownerReceipt=Object.freeze({
    schema,stage:'profile-resolved-before-native-activation',pid:process.pid,manifestSha256,
    catalogSha256:verified.catalogSha256,packages:Object.freeze(packageReceipts.map(Object.freeze)),noInstallationFallback:true,
    ...(profileStartupTiming?{profileStartupTiming}:{}),
    ...(selectedCandidate?{selectedCatalogSha256:selectedCandidate.selectedCatalogSha256,originalSeedSha256:selectedCandidate.originalSeedSha256,
      updateIntentDigest:selectedCandidate.intentDigest}:{})
  })
  mark('PAIR_RC3_CHECKPOINT_OWNER_RECEIPT')
  await publishOwnerReceipt({profileRoot,receipt:ownerReceipt,observeWindowsPath})
  signal.throwIfAborted();notify('ready')
  return Object.freeze({standardOwners:Object.freeze({...standardOwners}),ownerReceipt})
 }finally{try{await resolver.dispose()}catch(e){mark('PAIR_RC3_CHECKPOINT_CONTEXT_DISPOSE');throw e}}
}
