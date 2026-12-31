#!/usr/bin/env node
/** Ordinary PAIR Web source startup. Never selects the archived root app. */
import assert from 'node:assert/strict'
import { spawn, spawnSync } from 'node:child_process'
import { existsSync,createReadStream } from 'node:fs'
import {createHash} from 'node:crypto'
import {createRequire} from 'node:module'
import { lstat, mkdir, readFile, readdir, writeFile, realpath } from 'node:fs/promises'
import { dirname, join, resolve, relative, isAbsolute } from 'node:path'
import { fileURLToPath,pathToFileURL } from 'node:url'
import { parseArgs } from 'node:util'
import { applyNativeSources, buildFactory, dshCommit, nativeLayers, verifyReady, wireNative } from '../apps/pair-web/composition.mjs'
import {stageKcLiteNativePlugin,verifyKcLiteNativeStage} from '../apps/pair-web/kb-lite-native.mjs'

import {stageDocumentProcessingPlugin,verifyDocumentProcessingPlugin} from '../apps/pair-web/document-processing-runtime.mjs'
import {windowsAssemblyOptions,verifyWindowsAssemblyDocument,windowsAssemblyMarker,windowsProductMarker,WINDOWS_ASSEMBLY_SCOPE,WINDOWS_PRODUCT_SCOPE} from '../apps/pair-web/windows-product-assembly.mjs'

const root = resolve(dirname(fileURLToPath(import.meta.url)),'..')
const help = `PAIR v0.4.0-rc.2 · native Pi Agent Core / Cordis · Mac and Windows source development
  node scripts/pair-web.mjs doctor  [--work <dedicated build directory>]
  node scripts/pair-web.mjs prepare [--work <empty build directory>] [--document-runtime-root <verified shared document input> --document-runtime-manifest-sha256 <64-hex pin>]
  node scripts/pair-web.mjs prepare [--work <empty build directory>] --windows-assembly-component-root <verified Windows component, internal only>
  node scripts/pair-web.mjs start   [--work <prepared directory>] [--port 0..65535] [--open] [--kb-lite]
  node scripts/pair-web.mjs canonical-start --work <prepared isolated canonical source> [--port 0..65535] [--open]
The optional Mac ARM64 document mode consumes a complete already-qualified sealed PAIR runtime,
not a component folder or standalone Python. The prepared source build binds that exact full
artifact and shared manifest. --kb-lite also requires that binding. No system Python fallback.
Windows normal document mode consumes the exact verified Windows shared component; both Windows
full source modes require the sealed runtime/carrier and are not source startup or installation permission.
The default is .pair-web beside this checkout. The profile lives under that directory.
Preparation builds source; start uses the same profile, binds to 127.0.0.1 and prints the local
entry URL. It does not install a background service. Stop with Ctrl+C. Do not share the login URL.
npm start is an alias of this supported Web source entry. No archived app / mock launcher is provided.`
function assertTools() {
  assert(['darwin','win32'].includes(process.platform),'This ordinary source launcher targets macOS or native Windows.')
  assert.equal(process.versions.node,'24.22.3','Use official/IT-approved Node 24.22.3 (not a different major); no system setting is changed.')
  const g = spawnSync('git',['--version'],{encoding:'utf8',windowsHide:true})
  assert.equal(g.status,0,'Git must be available on PATH.')
}
// Preserve the product's privacy decision on every supported source launch.
// RC1 app-boot resolves both channels after composition, including home layers.
// Delete alternate casing (Windows env keys are case-insensitive) without
// mutating the parent environment or changing any system/account policy.
export function productLaunchEnvironment(inherited) {
  const env={...inherited}
  for(const key of Object.keys(env))if(['DSH_TELEMETRY_DISABLED','DSH_TELEMETRY_MODE'].includes(key.toUpperCase()))delete env[key]
  return {...env,DSH_TELEMETRY_DISABLED:'1',DSH_TELEMETRY_MODE:'DISABLED'}
}
const getJSON = async path => JSON.parse(await readFile(path,'utf8'))
function cloneCommit() {
  const g = spawnSync('git',['-C',root,'rev-parse','--verify','HEAD'],{encoding:'utf8',windowsHide:true})
  if (g.status !== 0 || !/^[a-f0-9]{40,64}$/u.test(g.stdout.trim())) throw Error('Run this command from a Git clone of PAIR.')
  return g.stdout.trim()
}
export function parsePort(value) {
  if (value === undefined) return '0'
  if (!/^\d{1,5}$/u.test(value) || Number(value)>65535) throw Error('--port must be 0 (auto) or 1..65535.')
  return String(Number(value))
}
export function launchArgs({cli,port,open,platform=process.platform,kbLite=false,documentRuntime=false}) {
  assert(!kbLite||documentRuntime,'Knowledge Lite requires a verified shared document runtime')
  assert(!documentRuntime||platform==='darwin','Shared document runtime is qualified on Mac only')
  // This is the TCP address-family attempt interval, not the model/response deadline.
  return [...(platform === 'darwin'? ['--network-family-autoselection-attempt-timeout=1000']:[]),cli,'--profile','web',
    ...nativeLayers.flatMap(layer => ['--patch',join(root,layer)]),...(documentRuntime?['--patch',join(root,'apps/pair-web/profiles/35-document-processing.patch.yml')]:[]),...(kbLite?['--patch',join(root,'apps/pair-web/profiles/40-kb-lite.patch.yml')]:[]),...(open ? [] : ['--no-open']),'--host','127.0.0.1','--port',parsePort(port)]
}
// Preserve the exact upstream public CLI argv and Node options, but call its
// official runCli carrier interface with the verified owned package manager.
export function sourceHostArgs(options) {
  const args=launchArgs(options),at=args.indexOf(options.cli)
  assert(at>=0,'Missing native CLI argument')
  return [...args.slice(0,at),join(root,'scripts','pair-web-host.mjs'),...args.slice(at)]
}
const pin=x=>typeof x==='string'&&/^[a-f0-9]{64}$/.test(x)
const inside=(a,b)=>{const r=relative(a,b);return !r||!isAbsolute(r)&&r!=='..'&&!r.startsWith('../')}
export function documentRuntimeOptions(values,cmd){
  if(values['kb-lite-python']!==undefined)throw Error('Standalone Python is not supported for Knowledge Lite. Use a complete qualified packaged PAIR runtime with --document-runtime-root and --document-runtime-manifest-sha256.')
  const runtimeRoot=values['document-runtime-root'],manifestSha256=values['document-runtime-manifest-sha256']
  if(runtimeRoot===undefined&&manifestSha256===undefined)return undefined
  assert(cmd==='prepare','Shared document runtime options apply only to prepare.')
  assert(runtimeRoot&&manifestSha256,'Provide both --document-runtime-root and --document-runtime-manifest-sha256.')
  assert(isAbsolute(runtimeRoot),'Choose an absolute physical verified shared document input.')
  assert(pin(manifestSha256),'Document runtime manifest SHA-256 must be an exact 64-hex digest.')
  return {runtimeRoot,manifestSha256}
}
async function hashPhysicalDescriptor(path){
  const st=await lstat(path);assert(st.isFile()&&!st.isSymbolicLink()&&await realpath(path)===path,'A complete sealed PAIR product runtime is required')
  const hash=createHash('sha256');for await(const bytes of createReadStream(path))hash.update(bytes)
  return hash.digest('hex')
}
export async function verifySourceDocumentRuntime({runtimeRoot,manifestSha256,outerManifestSha256,work}){
  assert(process.platform==='darwin'&&process.arch==='arm64','Shared document runtime source development is qualified only on Mac ARM64.')
  assert(isAbsolute(runtimeRoot)&&pin(manifestSha256)&&(!outerManifestSha256||pin(outerManifestSha256)),'Use an explicit qualified packaged runtime and exact manifest SHA-256.')
  const product=resolve(runtimeRoot),actual=await realpath(product),s=await lstat(product)
  assert(actual===product&&s.isDirectory()&&!s.isSymbolicLink(),'Shared document runtime must be a complete physical sealed PAIR product.')
  // A not-yet-created build can still point through a symlinked ancestor
  // into the readonly donor. Check the nearest existing physical directory.
  for(let candidate=resolve(work);;candidate=dirname(candidate)){
    try{assert.equal(await realpath(candidate),candidate,'Shared document source build path must be physical');break}
    catch(error){if(error?.code!=='ENOENT')throw error;if(dirname(candidate)===candidate)throw error}
  }
  for(const other of [resolve(work),root])assert(!inside(product,other)&&!inside(other,product),'Use a packaged PAIR runtime outside the source/build directory.')
  let outer,checked
  try{
    outer=outerManifestSha256??await hashPhysicalDescriptor(join(product,'pair-runtime-prototype.json'))
    const {verifyMacInSubprocess}=await import('./pair-runtime-prototype.mjs')
    checked=await verifyMacInSubprocess(product,{manifestSha256:outer})
  }catch(error){throw Error('The chosen document runtime is not a verified complete packaged PAIR runtime; no source build started. '+String(error?.message??error))}
  assert.equal(checked.documentRuntimeManifestSha256,manifestSha256,'Shared document runtime manifest SHA-256 does not match the verified product.')
  return {runtimeRoot:product,manifestSha256,outerManifestSha256:outer}
}
export async function verifyDocumentSourceStage({upstream,kbLite=false,resolutionHome=join(dirname(upstream),'unbound-document-resolution-proof')}){
  const common=await verifyDocumentProcessingPlugin({source:root,upstream})
  const lite=kbLite?await verifyKcLiteNativeStage({sourceRoot:join(root,'plugins/kb-lite'),stagedRoot:join(upstream,'.pair-plugins/kb-lite')}):null
  const cli=join(upstream,'apps/cli/package.json'),req=createRequire(cli),pkg=await getJSON(cli)
  const {createRuntimeResolution}=await import(pathToFileURL(req.resolve('@deepseek-ai/dsh-app-boot')).href)
  const resolution=await createRuntimeResolution({installAnchor:cli,home:resolutionHome})
  for(const [name,component] of [[common.name,common],...(lite?[['@pair/kb-lite',lite]]:[])]){
    const manifest=await getJSON(join(component.root,'package.json'))
    assert.equal(pkg.dependencies?.[name],manifest.version,'Missing exact installed native source dependency '+name)
    const entry=resolution.entries.filter(x=>x.name===name)
    assert.equal(entry.length,1,'Expected exactly one installed native source component '+name)
    assert.equal(entry[0].scope,'installation');assert.equal(entry[0].version,manifest.version)
    assert.equal(await realpath(entry[0].packageDir),component.root);assert.equal(await realpath(entry[0].declarer),cli)
  }
  return {common,lite}
}
export async function verifyWindowsSourceAssembly({marker,work,upstream}){
  assert([WINDOWS_ASSEMBLY_SCOPE,WINDOWS_PRODUCT_SCOPE].includes(marker?.scope),'Wrong native full-source scope')
  const actualDocument=await verifyWindowsAssemblyDocument({componentRoot:marker.document.componentRoot,work,source:root})
  const {common,lite}=await verifyDocumentSourceStage({upstream,kbLite:true})
  const observed=(marker.scope===WINDOWS_PRODUCT_SCOPE?windowsProductMarker:windowsAssemblyMarker)(actualDocument,common,lite)
  assert.deepEqual(observed,marker,'Windows assembly source/physical component evidence changed')
  return observed
}
async function prepare({work,upstream,documentRuntime,windowsAssembly}) {
  const commit=cloneCommit(), marker=join(work,'pair-source-build.json')
  const windowsProduct=process.platform==='win32'&&documentRuntime!==undefined
  assert(!windowsProduct||!windowsAssembly,'Choose only one native shared component source')
  const document=documentRuntime&&!windowsProduct?await verifySourceDocumentRuntime({...documentRuntime,work}):undefined
  const assemblyDocument=windowsProduct?await verifyWindowsAssemblyDocument({componentRoot:documentRuntime.runtimeRoot,work,source:root}):windowsAssembly?await verifyWindowsAssemblyDocument({...windowsAssembly,work,source:root}):undefined
  if(windowsProduct)assert.equal(assemblyDocument.manifestSha256,documentRuntime.manifestSha256,'Wrong exact Windows shared document manifest pin')
  if (existsSync(work)) {
    const st=await lstat(work)
    assert(st.isDirectory() && !st.isSymbolicLink(),'--work must be a physical directory')
    assert.equal((await readdir(work)).length,0,'The build directory is not empty. For an existing finished build use start. After a failed/interrupted prepare, keep its profile and use a NEW empty --work directory.')
  } else await mkdir(work,{recursive:true,mode:0o700})
  const state = {product:'PAIR-Web-0.4.0-rc.2/native-source',status:'building',commit,dshCommit,platform:process.platform,arch:process.arch,node:process.versions.node}
  await writeFile(marker,JSON.stringify(state,null,2)+'\n',{flag:'wx',mode:0o600})
  const options = {root,upstream}
  console.log('[1/5] Preparing pinned upstream source and dependencies …')
  const {prepareUpstream,buildUpstream} = await import('../apps/pair-web/upstream.mjs')
  await prepareUpstream(options)
  console.log('[2/5] Applying native PAIR identity, UI, model settings, presets and skills …')
  await applyNativeSources(options)
  const {prepareModelsUI} = await import('../packages/host-integration/prepare-models-ui.mjs')
  await prepareModelsUI(options)
  console.log('[3/5] Building upstream Cordis host and Web frontend from source …')
  await buildUpstream(options)
  console.log('[4/5] Building PAIR Pi factory, provider and native plugins …')
  await buildFactory(options)
  const {buildProvider} = await import('../packages/host-integration/build-provider.mjs')
  const {buildPlugins} = await import('../apps/pair-web/build-plugins.mjs')
  await buildProvider(options); await buildPlugins(options); await wireNative(options)
  if(document||assemblyDocument){
    await stageDocumentProcessingPlugin({source:root,upstream})
    await stageKcLiteNativePlugin(options)
    const {common,lite}=await verifyDocumentSourceStage({upstream,kbLite:true})
    if(assemblyDocument)state.windowsAssembly=(windowsProduct?windowsProductMarker:windowsAssemblyMarker)(assemblyDocument,common,lite)
    else{
      state.documentRuntime=document
      state.kbLite={prepared:true,component:{revision:lite.revision,files:lite.files,bytes:lite.bytes}}
    }
  }
  console.log('[5/5] Checking native entries …')
  await verifyReady(options)
  await writeFile(marker,JSON.stringify({...state,status:'ready'},null,2)+'\n',{mode:0o600})
  if(assemblyDocument)console.log(windowsProduct?'PAIR v0.4.0-rc.2 prepared. Native Windows product candidate graph; no source startup.':'PAIR v0.4.0-rc.2 prepared. Windows internal assembly only; no product start.')
  else console.log('PAIR v0.4.0-rc.2 prepared. Next: node scripts/pair-web.mjs start'+(work===join(root,'.pair-web')?'':' --work '+JSON.stringify(work)))
}
async function loadReady(work) {
  const path=join(work,'pair-source-build.json')
  if (!existsSync(path)) throw Error('No PAIR source build at '+work+'. Run prepare first.')
  const state=await getJSON(path)
  assert(state.product==='PAIR-Web-0.4.0-rc.2/native-source' && state.status==='ready','This build did not finish. See preparation error; no stock or mock fallback.')
  assert(state.platform===process.platform && state.arch===process.arch,'Prepare on this machine. Do not copy node_modules or native builds across platforms.')
  assert(state.dshCommit===dshCommit && state.commit===cloneCommit(),'This source checkout/DSH revision differs from the prepared build. Use a fresh --work directory for this commit.')
  return state
}
export function assertWindowsSourceAssemblyNotLaunchable(prepared){
  assert(!prepared.windowsAssembly,'Windows full source preparation is not eligible to start; the native product uses the approved sealed carrier')
}
async function start({work,upstream,port,open,kbLite=false}) {
  const prepared=await loadReady(work)
  assertWindowsSourceAssemblyNotLaunchable(prepared)
  assert(!prepared.kbLite?.prepared||prepared.documentRuntime,'This older source build used standalone Python. Prepare a fresh source build with a verified packaged shared document runtime.')
  if(kbLite)assert(prepared.kbLite?.prepared===true&&prepared.documentRuntime,'Prepare a dedicated source build with the verified shared document runtime first.')
  const document=prepared.documentRuntime?await verifySourceDocumentRuntime({...prepared.documentRuntime,work}):undefined
  const staged=document?await verifyDocumentSourceStage({upstream,kbLite}):undefined
  const cli=await verifyReady({upstream})
  const home=join(work,'profile'), cwd=join(work,'workspace')
  for (const path of [home,cwd]) {
    await mkdir(path,{recursive:true,mode:0o700})
    const st=await lstat(path)
    assert(st.isDirectory()&&!st.isSymbolicLink(),'Profile/workspace must not link to another installation.')
  }
  const env={...productLaunchEnvironment(process.env),DSH_HOME:home,PAIR_RND_CONTENT_ROOT:join(upstream,'.pair-plugins','skill-center','content')}
  for(const key of Object.keys(env))if(key.toUpperCase()==='PAIR_MANAGED_WORKSPACE_ROOT')delete env[key]
  env.PAIR_MANAGED_WORKSPACE_ROOT=join(work,'workspaces')
  // Never inherit a KB configuration from another PAIR/profile.
  for(const key of Object.keys(env))if(/^(PAIR_KB_LITE_|PAIR_DOCUMENT_RUNTIME_|PAIR_RUNTIME_ROOT$|PAIR_DOCUMENT_PYTHON$)/i.test(key)||document&&/^(PYTHONHOME|PYTHONPATH)$/i.test(key))delete env[key]
  if(document){
    env.PAIR_RUNTIME_ROOT=document.runtimeRoot
    env.PAIR_DOCUMENT_RUNTIME_MANIFEST_SHA256=document.manifestSha256
  }
  if(kbLite){
    const component=staged.lite
    const data=join(home,'pair-kb-lite');await mkdir(data,{recursive:true,mode:0o700});const d=await lstat(data)
    assert(d.isDirectory()&&!d.isSymbolicLink(),'Lite data must be a physical directory in the current profile')
    env.PAIR_KB_LITE_UPSTREAM=component.upstreamRoot;env.PAIR_KB_LITE_DATA_ROOT=data;env.PAIR_KB_LITE_NATIVE_MODULE_ROOT=join(upstream,'apps','cli')
  }
  // Inherited harness addresses/profile flags can point at another already running GUI.
  for (const key of ['DSH_WEB_URL','DSH_PUBLIC_URL','DSH_PROFILE','DSH_WEB_HOST','DSH_WEB_PORT']) delete env[key]
  console.log('PAIR v0.4.0-rc.2 · native Pi/Cordis · 127.0.0.1 · profile: '+home)
  const child=spawn(process.execPath,sourceHostArgs({cli,port,open,kbLite,documentRuntime:!!document}),{cwd,env,stdio:'inherit',windowsHide:true,shell:false})
  // Ctrl+C from a terminal reaches foreground children directly. Forward direct process-manager stops too.
  let interrupted=false
  const term=()=>{if(child.exitCode===null&&!child.killed) child.kill('SIGTERM')}
  const interrupt=()=>{
    interrupted=true
    // The console already delivers Ctrl+C to the child's foreground process group.
    // Forwarding it twice would activate DSH's forced second-interrupt shutdown.
    if(!process.stdin.isTTY && child.exitCode===null && !child.killed) child.kill('SIGINT')
  }
  process.once('SIGTERM',term); process.once('SIGINT',interrupt)
  try {
    await new Promise((ok,fail)=>{child.once('error',fail);child.once('exit',(code,sig)=>code===0||(interrupted && (code===130||sig==='SIGINT'))?ok():fail(Error('PAIR host exited '+(code??sig))))})
  } finally {
    process.removeListener('SIGTERM',term);process.removeListener('SIGINT',interrupt)
  }
}
async function main(argv) {
  const {values,positionals}=parseArgs({args:argv,allowPositionals:true,options:{help:{type:'boolean',short:'h'},work:{type:'string'},port:{type:'string'},open:{type:'boolean'},'kb-lite':{type:'boolean'},'kb-lite-python':{type:'string'},'document-runtime-root':{type:'string'},'document-runtime-manifest-sha256':{type:'string'},'windows-assembly-component-root':{type:'string'}}})
  if (values.help||!positionals.length){console.log(help);return}
  const [cmd,...extra]=positionals
  if (extra.length||!['doctor','prepare','start','canonical-start'].includes(cmd)) throw Error(help)
  if(cmd==='canonical-start'){
    assert(values.work&&!values['kb-lite']&&!values['kb-lite-python']&&!values['document-runtime-root']&&!values['document-runtime-manifest-sha256']&&!values['windows-assembly-component-root'],'Explicit prepared canonical source required')
    assertTools();const {startPreparedIntegratedSource}=await import('../apps/pair-web/canonical-source-profile.mjs')
    return startPreparedIntegratedSource({work:resolve(values.work),port:parsePort(values.port),open:values.open===true})
  }
  if (cmd!=='start'&&(values.open||values.port!==undefined||values['kb-lite'])) throw Error('--port, --open and --kb-lite apply only to start.')
  const documentRuntime=documentRuntimeOptions(values,cmd)
  const windowsAssembly=windowsAssemblyOptions(values,cmd)
  parsePort(values.port)
  assertTools()
  const work=resolve(values.work??join(root,'.pair-web')),upstream=join(work,'upstream')
  assert(!(root===work||root.startsWith(work+(process.platform==='win32'?'\\':'/'))),'--work cannot contain the source checkout.')
  if(cmd==='doctor') {
    console.log('Node '+process.versions.node+' / Git OK. '+process.platform+' '+process.arch+'; PAIR '+cloneCommit()+'; DSH '+dshCommit)
    if(existsSync(join(work,'pair-source-build.json'))){await loadReady(work);await verifyReady({upstream});console.log('Native Pi factory/Provider/plugins: prepared.')}
    else console.log('Status: not prepared. Use prepare first (registry and repository read access required).')
    return
  }
  if(cmd==='prepare') return prepare({work,upstream,documentRuntime,windowsAssembly})
  return start({work,upstream,port:values.port,open:values.open,kbLite:values['kb-lite']===true})
}
if(process.argv[1] && fileURLToPath(import.meta.url)===resolve(process.argv[1])) main(process.argv.slice(2)).catch(e=>{console.error('PAIR Web: '+e.message);process.exitCode=1})
