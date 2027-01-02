// Isolated actual launcher/manager/Loader owner qualification for a local optional bundle.
// This never installs packages, prompts a model, authorizes a Provider, or opens a user profile.
import assert from 'node:assert/strict'
import {test} from 'node:test'
import {spawnSync} from 'node:child_process'
import {mkdir, realpath, readFile, writeFile, symlink} from 'node:fs/promises'
import {join,dirname} from 'node:path'
import {fileURLToPath,pathToFileURL} from 'node:url'
import {bindHostFixtureRuntime} from '../../packages/agent-factory/copilot-engine/src/engine.mjs'
const root=await realpath(process.env.PAIR_RUNTIME_OWNER_TEST_ROOT)
const donor=await realpath(process.env.PAIR_NATIVE_HOST_DONOR)
const source=await realpath(dirname(fileURLToPath(import.meta.url)))
const home=join(root,'home'), dsh=join(root,'test-dsh')
assert.equal(process.env.HOME,home)
assert.equal(process.env.DSH_HOME,dsh)
assert.equal(process.versions.node,'24.22.3')
const anchor=join(donor,'apps/cli/package.json')
const load=async p=>import(pathToFileURL(join(donor,p,'lib/index.js')).href)
const {runProfile}=await import(pathToFileURL(join(donor,'apps/cli/lib/profile-boot.js')).href)
const {loadProfileDirectory,readProfileManifest}=await load('packages/boot/app-boot')
const {createLaunchEnvironmentSnapshot}=await load('packages/util/launch-environment')
const {symbols}=await load('vendor/cordis')
const raw=value=>value&&(value[symbols.original]??value)
const optional='@pair/copilot-kernel-runtime', core='pair-runtime-owner-probe'
const dir=join(dsh,'profiles','runtime-owner')
const modules=join(dir,'node_modules'), manifestPath=join(dir,'package.json')
const manifest=JSON.parse(await readFile(join(source,'package.json'),'utf8'))
assert.equal(manifest.name,optional)
assert.equal(manifest.dependencies['@microsoft/copilot-sdk'],'2.0.16')
const runtimeOf=ctx=>raw(ctx.get('pairCopilotRuntime'))
const selected=()=>readProfileManifest('dsh',dir).dsh.profile.bundles
const environment=createLaunchEnvironmentSnapshot([{source:'process',values:{HOME:home,DSH_HOME:dsh,DSH_TELEMETRY_DISABLED:'1'}}])
async function boot(){
 const profile=loadProfileDirectory('dsh',dir,anchor)
 return runProfile({environment,profile:'runtime-owner',resolvedProfile:{profile,installAnchor:anchor},patchFiles:[],args:[]})
}
async function writeFixture(){
 await mkdir(join(modules,'@pair'),{recursive:true})
 await symlink(source,join(modules,optional),'dir')
 // Genuine upstream base-row modules, no stub manager, no fake identity or HMR.
 // This deliberately small composition is not the complete product web bundle.
 const coreDir=join(modules,core);await mkdir(coreDir)
 await writeFile(join(coreDir,'package.json'),JSON.stringify({name:core,version:'1.0.0',dsh:{bundle:{patch:'./cordis.patch.yml'}}}))
 await writeFile(join(coreDir,'cordis.patch.yml'),JSON.stringify([{insert:[
  {id:'plugin-manager',name:'@deepseek-ai/dsh-plugin-manager'},
  {id:'timer',name:'@deepseek-ai/cordis-plugin-timer'},
  {id:'hmr',name:'@deepseek-ai/dsh-hmr',config:{root:[],ignored:[],debounce:0}},
 ]}]))
 await writeFile(manifestPath,JSON.stringify({name:'runtime-owner-qualification',private:true,
  dependencies:{[core]:'1.0.0',[optional]:manifest.version},dsh:{profile:{bundles:[core]}}}))
 await writeFile(join(dir,'cordis.patch.yml'),'[]\n')
}
async function loadActual(ctx){
 const owner=runtimeOf(ctx)
 assert(owner)
 const admission=bindHostFixtureRuntime(()=>runtimeOf(ctx))
 const sdk=await admission.load()
 const state=join(root,'runtime-state');await mkdir(state,{recursive:true})
 const client=new sdk.CopilotClient({mode:'empty',runtime:sdk.RuntimeConnection.forInProcess({baseDirectory:state}),github:{useLoggedInUser:false},observability:{logLevel:'warning'}})
 try{
  await client.start()
  const status=await client.getStatus()
  assert.equal(status.version,'1.0.129')
  assert.equal(status.protocolVersion,4)
  assert.equal((await client.getAuthStatus()).isAuthenticated,false)
 }finally{await client.stop()}
 return {owner,admission}
}
async function live(ctx){
 assert(ctx.pluginManager)
 assert(ctx.hmr)
 const manager=raw(ctx.pluginManager)
 const bundle=async()=>(await ctx.pluginManager.listBundles({names:[optional]})).find(row=>row.name===optional)
 assert.deepEqual(selected(),[core])
 assert.equal(runtimeOf(ctx),undefined)
 assert.throws(()=>bindHostFixtureRuntime(()=>runtimeOf(ctx)),/PAIR_COPILOT_RUNTIME_UNAVAILABLE/)
 const before=await bundle()
 assert.equal(before.installed,true)
 assert.equal(before.enabled,false)
 assert.notEqual(before.listedByDefault,true)
 await ctx.hmr.runExclusive(async()=>{})
 const enabled=await ctx.pluginManager.setBundleEnabled(optional,true)
 assert.equal(enabled.application,'applied',JSON.stringify(enabled))
 assert.equal(enabled.changed,true)
 await ctx.loader.await()
 assert.deepEqual(selected(),[core,optional])
 assert.equal(raw(ctx.pluginManager),manager)
 const entry=[...ctx.loader.entries()].find(e=>e.options.id==='pair-copilot-kernel-runtime')
 assert(entry?.fiber)
 const packageOwner=ctx.pluginPackages.packageOf(optional,entry.parent.tree.ctx.baseUrl)
 assert.equal(await realpath(packageOwner.dir),source)
 assert.equal(packageOwner.version,manifest.version)
 assert.equal((await bundle()).enabled,true)
 const {admission}=await loadActual(ctx)
 const disabled=await ctx.pluginManager.setBundleEnabled(optional,false)
 assert.equal(disabled.application,'applied',JSON.stringify(disabled))
 assert.equal(disabled.changed,true)
 await ctx.loader.await()
 assert.deepEqual(selected(),[core])
 assert.equal(raw(ctx.pluginManager),manager)
 assert.equal(runtimeOf(ctx),undefined)
 assert.equal(admission.signal.aborted,true)
 await assert.rejects(admission.load(),/PAIR_COPILOT_RUNTIME_UNAVAILABLE/)
 assert.equal((await bundle()).enabled,false)
 assert(![...ctx.loader.entries()].some(e=>e.options.id==='pair-copilot-kernel-runtime'&&e.fiber))
 console.log('PAIR_RUNTIME_OWNER_LIVE: enabled, real native status, withdrawn')
}

async function cold(ctx){
 assert(ctx.pluginManager)
 assert(ctx.hmr)
 assert.deepEqual(selected(),[core])
 assert.equal(runtimeOf(ctx),undefined)
 assert.equal((await ctx.pluginManager.listBundles({names:[optional]})).find(row=>row.name===optional).enabled,false)
 assert(![...ctx.loader.entries()].some(e=>e.options.id==='pair-copilot-kernel-runtime'&&e.fiber))
 console.log('PAIR_RUNTIME_OWNER_COLD: persisted disabled, no runtime owner')
}
const phase=process.argv[2]
if(phase==='live'||phase==='cold'){
 let running
 try{
  running=await boot()
  await (phase==='live'?live:cold)(running.ctx)
  // Drain the real native watcher queue before normal supervised shutdown.
  await running.ctx.hmr.runExclusive(async()=>{})
  await running.shutdown.shutdown(0)
 }catch(error){
  console.error(error)
  if(running)await running.shutdown.shutdown(1)
  else process.exitCode=1
 }
}else test('ordinary launcher/manager activates and withdraws a locally available runtime and cold-starts without it',async()=>{
 await writeFixture()
 for(const phase of ['live','cold']){
  // Each starts/stops its own real launcher; do not accumulate signal handlers
  // or simulate a cold start inside the same root context.
  const env={...process.env};delete env.NODE_TEST_CONTEXT
  const child=spawnSync(process.execPath,[fileURLToPath(import.meta.url),phase],{env,timeout:15000,encoding:'utf8'})
  assert.ifError(child.error)
  assert.equal(child.status,0,child.stdout+'\n'+child.stderr)
  assert.match(child.stdout,phase==='live'?/PAIR_RUNTIME_OWNER_LIVE:/:/PAIR_RUNTIME_OWNER_COLD:/)
  console.log(child.stdout.trim())
 }
})
