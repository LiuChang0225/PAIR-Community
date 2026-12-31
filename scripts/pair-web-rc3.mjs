#!/usr/bin/env node
// Explicit independently staged Windows RC3 source-build lane. Not a daily
// launcher or installer. Does not alter the ordinary RC2 source build path.
import assert from 'node:assert/strict'
import { spawnSync, execFileSync } from 'node:child_process'
import { lstat, mkdir, readdir, readFile, writeFile, realpath, rename } from 'node:fs/promises'
import { existsSync } from 'node:fs'
import { createHash } from 'node:crypto'
import { join, dirname, resolve, isAbsolute, relative, sep } from 'node:path'
import { fileURLToPath } from 'node:url'
import { parseArgs } from 'node:util'
import { prepareUpstream, refreshCanonicalNativeWorkspace, buildUpstream, upstreamLock } from '../apps/pair-web/upstream.mjs'
import { applyNativeSources, buildFactory, prepareFactoryBuildDependencies } from '../apps/pair-web/composition.mjs'
import { prepareModelsUI } from '../packages/host-integration/prepare-models-ui.mjs'
import { prepareRc3ModelsUI } from '../packages/host-integration/prepare-rc3-models-ui.mjs'
import { buildCanonicalProvider, verifyNativeProviderStage } from '../packages/host-integration/build-provider.mjs'
import { buildPlugins,buildCanonicalUpdatePanelClient } from '../apps/pair-web/build-plugins.mjs'
import { verifyWindowsAssemblyDocument } from '../apps/pair-web/windows-product-assembly.mjs'
import { stageRc3ProfileLayers, wireRc3Core, verifyRc3CoreReady, rc3SourceProduct, stageModelsNativeOwnerCandidate } from '../apps/pair-web/rc3-source-composition.mjs'
import {stageCanonicalProductHost,stageCanonicalNativeHostPackages,stageCanonicalFactoryContract,canonicalProductHostPlan,verifyCanonicalNativePackageBuild} from '../apps/pair-web/canonical-product-host.mjs'
import {canonicalProductVersions} from '../apps/pair-web/canonical-product-cohort.mjs'
import {applyCanonicalNativeProductSources,stageCanonicalWorkspaceLock,verifyCanonicalWorkspaceLock} from '../packages/host-integration/canonical-native-sources/compose.mjs'
import {canonicalWindowsSourceProduct} from '../qualification/windows-rc3/pack-standard-cohort.mjs'
const root=resolve(dirname(fileURLToPath(import.meta.url)),'..')
const sha=b=>createHash('sha256').update(b).digest('hex')
const inside=(a,b)=>{const r=relative(a,b);return r===''||(!isAbsolute(r)&&r!=='..'&&!r.startsWith('..'+sep))}
const pin=x=>typeof x==='string'&&/^[a-f0-9]{64}$/.test(x)
const git=args=>{const r=spawnSync('git',['-C',root,...args],{encoding:'utf8',windowsHide:true});assert.equal(r.status,0);return r.stdout.trim()}
const run=(script,args)=>execFileSync(process.execPath,[join(root,script),...args],{cwd:root,stdio:'inherit',windowsHide:true})
const json=async path=>JSON.parse(await readFile(path,'utf8'))
async function prepare({work,componentRoot,manifestSha256,canonicalSourceOnly=false}){
 assert(process.platform==='win32'&&process.arch==='x64','Native Windows x64 source preparation required')
 assert.equal(process.versions.node,upstreamLock.node)
 assert(isAbsolute(work)&&isAbsolute(componentRoot)&&pin(manifestSha256),'Require fresh absolute build path and exact Windows component manifest')
 work=resolve(work);componentRoot=resolve(componentRoot)
 assert(!inside(root,work)&&!inside(work,root),'Use separate source/build roots')
 assert.equal(await realpath(dirname(work)),dirname(work),'Physical build parent required')
 const commit=git(['rev-parse','HEAD']);assert.equal(git(['status','--porcelain']),'','Use exact committed clean source')
 assert(!process.env.PAIR_PROVIDER_SOURCE,'RC3 uses the checked-in reviewed legacy mirror and imported current Provider source only')
 process.env.PAIR_PROVIDER_INPUT_MODE='mirror'
 const documentRuntime=await verifyWindowsAssemblyDocument({componentRoot,source:root,work})
 assert.equal(documentRuntime.manifestSha256,manifestSha256)
 if(existsSync(work)){const s=await lstat(work);assert(s.isDirectory()&&!s.isSymbolicLink()&&await realpath(work)===work&&(await readdir(work)).length===0,'Choose empty physical build directory')}else await mkdir(work,{mode:0o700})
 const upstream=join(work,'upstream'),marker=join(work,'pair-source-build.json')
 const state={product:canonicalSourceOnly?canonicalWindowsSourceProduct:rc3SourceProduct,status:'building',commit,dshCommit:upstreamLock.commit,platform:process.platform,arch:process.arch,node:process.versions.node,documentRuntime}
 const save=opts=>writeFile(marker,JSON.stringify(state,null,2)+'\n',opts)
 await save({flag:'wx',mode:0o600})
 const options={root,upstream}
 console.log('[1/6] Preparing exact native DSH source')
 await prepareUpstream(options)
 console.log('[2/6] Applying reviewed PAIR core and canonical Models UI')
 await applyNativeSources(options)
 if(canonicalSourceOnly){
  state.canonicalNativeSources=await applyCanonicalNativeProductSources({upstream})
  await stageCanonicalNativeHostPackages({upstream,work});await stageCanonicalFactoryContract({upstream,work})
  await stageCanonicalWorkspaceLock({upstream});state.canonicalWorkspaceLock=await refreshCanonicalNativeWorkspace({root,upstream})
  // pnpm owns the workspace links; restore only the exact staged root aliases
  // and verify the same immutable local owner sources after the frozen install.
  await stageCanonicalNativeHostPackages({upstream,work});await stageCanonicalFactoryContract({upstream,work})
  assert.deepEqual(await verifyCanonicalWorkspaceLock({upstream}),state.canonicalWorkspaceLock)
 }
 state.profileLayers=await stageRc3ProfileLayers({upstream,work})
 await prepareModelsUI(options)
 const ui=prepareRc3ModelsUI({upstream})
 assert.equal(ui.phase,'final')
 console.log('[3/6] Building native DSH core with exact source locks')
 await buildUpstream({...options,canonicalSourceOnly})
 console.log('[4/6] Compiling host-owned components and independent business source stages')
 if(canonicalSourceOnly){
  assert.deepEqual(await verifyCanonicalWorkspaceLock({upstream}),state.canonicalWorkspaceLock)
  state.canonicalNativePackageBuild=await verifyCanonicalNativePackageBuild({upstream})
  state.productionActivation=false
  state.releaseQualified=false
  const deps=await prepareFactoryBuildDependencies(options)
  await wireRc3Core({upstream})
  state.canonicalHost=await stageCanonicalProductHost({upstream,work,compiler:deps.esbuild,pi:deps.pi,windowsSourceOnly:true})
  state.modelsOwner=await stageModelsNativeOwnerCandidate({upstream,work})
  const plan=await canonicalProductHostPlan()
  assert.equal(await readFile(join(upstream,'packages/bundle/base/cordis.patch.yml'),'utf8'),plan.basePatch)
  assert.equal(await readFile(join(upstream,'packages/bundle/sdk-minimal/cordis.patch.yml'),'utf8'),plan.sdkPatch)
  for(const [seat,rows] of Object.entries(plan.nativeSeatRoster)){
   const source=await readFile(join(upstream,'packages/bundle',seat==='web'?'web-app':seat,'cordis.patch.yml'),'utf8')
   for(const [id,name] of Object.entries(rows))assert.equal(source.split("    - id: "+id+"\n      name: '"+name+"'").length,2,'exact stable source row '+id)
  }
 }else await buildFactory(options)
 const canonical=await buildCanonicalProvider(options)
 assert.equal(canonical,join(upstream,'node_modules/@pair/llm-provider-canonical'))
 await buildPlugins({...options,rc3HostOnly:true,canonicalSourceOnly})
 const featureRoot=join(work,'feature-native-build')
 const features=await buildPlugins({...options,only:['meeting-notes','skill-center'],outDir:featureRoot,expose:false,canonicalSourceOnly})
 const output=async name=>{
  const stage=features.byName[name]
  return {indexSha256:sha(await readFile(join(stage,'lib/index.js'))),clientSha256:sha(await readFile(join(stage,'lib/client.js')))}
 }
 state.featureNativeBuild={meetingNotes:await output('@pair/meeting-notes'),skillCenter:await output('@pair/skill-center')}
 if(canonicalSourceOnly)state.canonicalUpdatePanel=await buildCanonicalUpdatePanelClient({root,upstream,outDir:join(work,'canonical-update-panel')})
 if(!canonicalSourceOnly){await wireRc3Core({upstream})
 await verifyRc3CoreReady({upstream,work,allowCanonicalStage:true})}
 state.status='staged-components';await save()
 console.log('[5/6] Packing exact independently versioned components and sealed membership rosters')
 run('distribution/cordis/rc3-feature-plugins/build-rc3.mjs',['--upstream',upstream,'--native-build',featureRoot,'--out-dir',join(work,'feature-cordis')])
 run('qualification/windows-rc3/pack-standard-cohort.mjs',['--source',root,'--build',work,...(canonicalSourceOnly?['--canonical-source-only']:[])])
 const descriptor=await json(join(work,'pair-standard-seeds','descriptor.json'))
 assert.equal(descriptor.schema,canonicalSourceOnly?2:1);assert.equal(descriptor.catalog,'pair-standard-seeds/catalog.json')
 assert.equal(descriptor.packages.length,canonicalSourceOnly?6:5);
 if(canonicalSourceOnly)assert.deepEqual(descriptor.packages.map(({name,version})=>[name,version]),Object.entries(canonicalProductVersions));assert(pin(descriptor.catalogSha256))
 assert.equal(sha(await readFile(join(work,descriptor.catalog))),descriptor.catalogSha256)
 // Canonical build stage is owned by this fresh build, not an installed app;
 // retain it out of the installation graph for audit, never leave alias fallback.
 await verifyNativeProviderStage(canonical)
 assert.equal(await realpath(canonical),canonical)
 await rename(canonical,join(work,'canonical-pack-source-stage'))
 if(canonicalSourceOnly){
  // Deliberately not the historical materializer's 'ready' marker. The
  // current qualified native overlays, physical NTFS and stopped profile
  // handoff must be bound together before this can become a release input.
  state.status='canonical-source-components-only'
  state.profileStandardBundles=descriptor
  await save()
  console.log('Canonical Windows SOURCE components staged; no native activation, sealed runtime, or release.')
  return
 }
 console.log('[6/6] Checking source-ready graph has no installation business owners')
 await verifyRc3CoreReady({upstream,work})
 state.status='ready';state.profileStandardBundles=descriptor;await save()
 console.log('PAIR v0.4.0-rc.3 staged source candidate ready for sealed native Windows qualification; NOT a release or source launcher.')
}
if(import.meta.main){
 const {positionals,values}=parseArgs({args:process.argv.slice(2),allowPositionals:true,options:{work:{type:'string'},'document-runtime-root':{type:'string'},'document-runtime-manifest-sha256':{type:'string'},'canonical-source-only':{type:'boolean'}}})
 assert.deepEqual(positionals,['prepare'],'Usage: pair-web-rc3.mjs prepare --work ABSOLUTE_FRESH_DIR --document-runtime-root ABSOLUTE_W0 --document-runtime-manifest-sha256 SHA [--canonical-source-only]')
 await prepare({work:values.work,componentRoot:values['document-runtime-root'],manifestSha256:values['document-runtime-manifest-sha256'],canonicalSourceOnly:values['canonical-source-only']===true})
}
