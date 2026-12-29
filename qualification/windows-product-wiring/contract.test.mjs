// Isolated source contract only. No Host, installer, user path or alternate
// Windows launch plan. Future admission requires independent native evidence.
import test from 'node:test'
import assert from 'node:assert/strict'
import {readFileSync,mkdtempSync,writeFileSync,rmSync} from 'node:fs'
import {tmpdir} from 'node:os'
import {spawnSync} from 'node:child_process'
import {fileURLToPath} from 'node:url'
import {join} from 'node:path'
import {startupInventory,nativeComponentStartupInventory,assertWindowsAssemblyNotLaunchable,verifyWindowsLaunch,verifyWindowsDocumentOuterManifest,currentVerifiedWindowsNativeProduct} from '../../scripts/pair-runtime-prototype.mjs'
import {assertWindowsSourceAssemblyNotLaunchable,launchArgs} from '../../scripts/pair-web.mjs'
import {makeCarrierPins} from '../../scripts/pair-delivery-pins.mjs'
const root=fileURLToPath(new URL('../../',import.meta.url))
const read=name=>readFileSync(join(root,name),'utf8')
const section=(source,start,end)=>{
 const a=source.indexOf(start),b=source.indexOf(end,a+start.length)
 assert(a>=0&&b>a,'Expected explicit source boundary '+start)
 return source.slice(a,b)
}
const launcher=read('scripts/pair-runtime-prototype.mjs')
const carrier=read('distribution/windows/pair-carrier.mjs')
const docPatch=read('apps/pair-web/profiles/35-document-processing.patch.yml')
const kbPatch=read('apps/pair-web/profiles/40-kb-lite.patch.yml')

test('current Windows full assembly and source marker remain unlaunchable; carrier cannot admit them',async()=>{
 const scope='win32-x64-full-source-assembly-private-qualification'
 const marker={platformScope:scope,nativeComponents:{kbLite:{kind:'PAIR-native-KC-Lite-Windows-assembly-only',activation:'none',releaseQualified:false}}}
 assert.throws(()=>assertWindowsAssemblyNotLaunchable(marker),/not qualified/)
 // Scope refusal happens before any physical file/path or Host is opened.
 await assert.rejects(()=>verifyWindowsLaunch('not-an-actual-path',marker),/internal verification only/)
 assert.throws(()=>assertWindowsSourceAssemblyNotLaunchable({windowsAssembly:{scope}}),/not eligible to start/)
 const pair='a'.repeat(40),dsh='b'.repeat(40),tree='c'.repeat(40),provider='d'.repeat(40)
 const ident={pairCommit:pair,upstream:{commit:dsh,tree},provider:{revision:provider}}
 assert.throws(()=>makeCarrierPins(ident,{...marker,schema:1,kind:'PAIR-Web-Pi-runtime-prototype',platform:'win32',arch:'x64',node:'24.22.3',pair,dsh,provider,provenance:{dshTree:tree}},null,null),/full source assembly qualification cannot be an installer/)
 // The normal native core remains distinct; unregistered KB packages cannot
 // be inferred from an overlay/config or from a partial manifest.
 assert.equal(verifyWindowsDocumentOuterManifest({files:{},links:{},packages:[]}),false)
 assert.throws(()=>verifyWindowsDocumentOuterManifest({files:{},links:{},packages:[{name:'@pair/kb-lite'}]}),/Unregistered Windows native plugin/)
})

test('carrier-owned physical personal profile and verified in-process Windows host remain the only current normal path',()=>{
 const current=section(carrier,'function current(base,','function powershell(')
 for(const part of ["data=requireLocalData(physicalPath(join(base,'data')","Runtime/data path overlap","validateInstallReceipt(c.installVerification,manifest,release)"])assert(current.includes(part),part)
 const start=section(launcher,'async function start({runtime','// Compact document sub-inventory')
 const windowsStart=section(start,' if(windows){',' if(process.platform===\'darwin\'){')
 assert(windowsStart.includes('awaitVerifiedAuthorization(process,{manifestSha256,signal})'))
 assert(windowsStart.indexOf('assertWindowsAssemblyNotLaunchable(checked.result)')<windowsStart.indexOf('return bootVerified({runtime,work,port,manifestSha256,...verifiedWindowsBootComponents(checked.result)})'))
 assert(windowsStart.indexOf('awaitVerifiedAuthorization(process,{manifestSha256,signal})')<windowsStart.indexOf('requireWindowsProductCarrier(checked.result,manifestSha256,process)'))
 assert(windowsStart.indexOf('requireWindowsProductCarrier(checked.result,manifestSha256,process)')<windowsStart.indexOf('return bootVerified'))
 const verified=section(launcher,'function verifiedWindowsBootComponents(','function inventoryRoster(')
 assert(verified.includes('assertWindowsAssemblyNotLaunchable(m)'))
 assert(verified.includes('return {nativeLite:false,documentRuntimeManifestSha256:null}'))
 assert(verified.includes('if(m.platformScope===winProductScope)'))
 assert(verified.includes('verifyWindowsDocumentOuterManifest(m)'))
 assert(verified.includes('return {nativeLite:true,documentRuntimeManifestSha256:m.nativeComponents.documentProcessing.manifestSha256}'))
 assert(!verified.includes('process.env'))
 const boot=section(launcher,'async function bootVerified(','function installProgress(')
 for(const part of ["requireBootOwner(process,manifestSha256)","Profile/workspace must be separate","const home=join(work,'profile'),cwd=join(work,'workspace')","DSH_HOME:home","PAIR_MANAGED_WORKSPACE_ROOT=join(work,'workspaces')"])assert(boot.includes(part),part)
 const nativeWindows=section(boot,' if(windows){',' const child=spawn(')
 for(const part of ['installInheritedSupervisor(process)','await runCli({packageManager:',"command:process.execPath","upstream/node_modules/pnpm/bin/pnpm.cjs","'--host','127.0.0.1'","'--no-open'","process.chdir(cwd)",'...extraOverlays'])assert(nativeWindows.includes(part),part)
 assert(boot.includes('(!windows||hasVerifiedComponents)?bindVerifiedNativeComponents'))
 assert(nativeWindows.includes('if(hasVerifiedComponents)for(const k of Object.keys(process.env))if(nativeComponentEnvironmentKey(k))delete process.env[k]'))
 for(const part of ['PAIR_KB_LITE_DATA_ROOT=','PAIR_DOCUMENT_RUNTIME_MANIFEST_SHA256=','spawn(process.execPath'])assert(!nativeWindows.includes(part),part)
 const binding=section(launcher,'function bindVerifiedNativeComponents(','async function bootVerified(')
 assert(binding.indexOf("extraOverlays.push('--patch',join(runtime,documentPatch))")<binding.indexOf("extraOverlays.push('--patch',join(runtime,patchRel))"))
 assert(binding.includes("const data=join(canonicalHome,'pair-kb-lite')"))
 assert(binding.includes('realpathSync(data)===data'))
 assert(binding.includes("env.PAIR_KB_LITE_NATIVE_MODULE_ROOT=join(runtime,'upstream','apps','cli')"))
 assert(carrier.includes("'--work',c.data,'--manifest-sha256',c.manifestSha256"))
 assert(carrier.includes("['pair-runtime-stop']")||carrier.includes("type:'pair-runtime-stop'"))
 assert(carrier.includes('verification.canAcceptReady()'))
 // Existing source-development Mac composition and ordinary Windows
 // core remain unchanged. Unsealed Windows source cannot mount the product components.
 const core=launchArgs({cli:'bin.js',platform:'win32',open:false})
 const mac=launchArgs({cli:'bin.js',platform:'darwin',open:false,documentRuntime:true,kbLite:true})
 assert.equal(core.filter(x=>x==='--patch').length,4)
 assert.equal(mac.filter(x=>x==='--patch').length,6)
 assert(mac.findIndex(x=>x.endsWith('35-document-processing.patch.yml'))<mac.findIndex(x=>x.endsWith('40-kb-lite.patch.yml')))
 assert.throws(()=>launchArgs({cli:'bin.js',platform:'win32',documentRuntime:true,kbLite:true}),/Mac/i)
})

test('source overlays retain the one shared service, private profile data, and separate current native product gates',()=>{
 for(const part of ['pythonEnvironment: workspace-dependencies',"name: '@pair/document-processing'",'runtimeRoot: !!js process.env.PAIR_RUNTIME_ROOT','manifestSha256: !!js process.env.PAIR_DOCUMENT_RUNTIME_MANIFEST_SHA256',"dataRoot: !!js dshHomePath('pair-document-processing')"])assert(docPatch.includes(part),part)
 for(const part of ["name: '@pair/kb-lite'",'personalMode: true','sharedDocumentRuntime: true','dataRoot: !!js process.env.PAIR_KB_LITE_DATA_ROOT','upstream: !!js process.env.PAIR_KB_LITE_UPSTREAM','nativeModuleRoot: !!js process.env.PAIR_KB_LITE_NATIVE_MODULE_ROOT'])assert(kbPatch.includes(part),part)
 assert.doesNotMatch(kbPatch,/externalLocalConnectorQualified:|externalLocalBuildQualified:|^\s+python:/m)
 const pairing=read('plugins/kb-lite/host/pair-native-plugin.mjs')
 const bootstrap=read('plugins/kb-lite/host/native-bootstrap.mjs')
 assert(pairing.indexOf('nativeStorageUnavailableReason(windowsAdmission)')<pairing.indexOf("config.personalMode!==true"))
 assert(pairing.includes("if(config.python!==undefined)throw Error('NATIVE_LITE_CONFIG_REQUIRED')"))
 assert(pairing.includes("scope.get('pairDocumentRuntime').resolveVerified()"))
 assert(pairing.includes('await resolveWindowsNativeProductAdmission()'))
 assert(pairing.includes('matchesWindowsNativeProduct(windowsAdmission,'))
 assert(bootstrap.indexOf('nativeStorageUnavailableReason(windowsAdmission)')<bootstrap.indexOf('await createRegistry({dataRoot,python,upstream'))
 assert(read('plugins/kb-lite/host/native-qualification.mjs').includes("return process.platform==='win32'&&!live(admission)?NATIVE_WINDOWS_UNQUALIFIED:null"))
 assert(pairing.includes("!!windowsBinding||(process.platform==='darwin'&&config.externalLocalConnectorQualified===true)"))
 assert(bootstrap.includes('await prepareWindowsPrivateStorage({dataRoot,transactionRoot:dataRoot,'))
 assert(read('plugins/document-processing/host/native-plugin.mjs').includes("ctx.provide('pairDocumentRuntime',runtime)"))
})

test('core startup preflight and carrier progress retain the exact seven files/one junction agreement',()=>{
 const integration='integration/paired-native-web-030'
 const target='upstream/node_modules/.pnpm/pnpm@11.28.5/node_modules/pnpm',alias='upstream/node_modules/pnpm'
 const files=['pair-runtime-prototype.mjs','upstream/apps/cli/lib/bin.js',
  ...['source-dev/product.patch.yml','source-dev/10-engineering.patch.yml','source-dev/20-meeting.patch.yml','release/mac-20261215/30-settings.patch.yml'].map(x=>integration+'/'+x),target+'/bin/pnpm.cjs']
 const row={size:1,sha256:'0'.repeat(64)}
 const plan=startupInventory({files:Object.fromEntries(files.map(f=>[f,row])),links:{[alias]:target},linkTypes:{[alias]:'junction'}})
 assert.deepEqual(plan.files,files);assert.equal(plan.total,8)
 assert(carrier.includes('const launchPreflightEntries=release.launchPreflightEntries??8'))
 assert(carrier.includes('assert([8,20].includes(launchPreflightEntries)'))
 // Do not silently present a current core fast-start receipt as proof
 // that newer mounted native components were checked. The exact full product has a separate generated inventory.
 assert(!plan.files.some(x=>/35-document-processing|40-kb-lite/.test(x)))
 assert(!plan.files.some(x=>x.includes('native/document-processing')))
})


test('pure native component direct inventory validates fixed files and aliases without creating any eligible Windows descriptor',()=>{
 const integration='integration/paired-native-web-030'
 const doc=['upstream/.pair-plugins/document-processing/package.json','upstream/.pair-plugins/document-processing/host/native-plugin.mjs',
  'native/document-processing/runtime-manifest.json','native/document-processing/runtime.json']
 const files=[integration+'/source-dev/35-document-processing.patch.yml',...doc,integration+'/source-dev/40-kb-lite.patch.yml',
  'upstream/.pair-plugins/kb-lite/package.json','upstream/.pair-plugins/kb-lite/host/pair-native-plugin.mjs']
 const row={size:12,sha256:'a'.repeat(64)}
 const aliasRows=[]
 for(const [name,target] of [['@pair/document-processing','upstream/.pair-plugins/document-processing'],['@pair/kb-lite','upstream/.pair-plugins/kb-lite']]){
  for(const prefix of ['upstream/node_modules/','upstream/apps/cli/node_modules/'])aliasRows.push({name:prefix+name,target})
 }
 const m={files:Object.fromEntries(files.map(f=>[f,row])),links:Object.fromEntries(aliasRows.map(a=>[a.name,a.target])),linkTypes:Object.fromEntries(aliasRows.map(a=>[a.name,'junction']))}
 const binding={nativeLite:true,documentRuntimeManifestSha256:row.sha256}
 const plan=nativeComponentStartupInventory(m,binding)
 assert.deepEqual(plan.files,files);assert.deepEqual(plan.aliases,aliasRows)
 assert.equal(plan.files.length+plan.aliases.length,12)
 assert.deepEqual(nativeComponentStartupInventory(m,{nativeLite:false,documentRuntimeManifestSha256:null}),{files:[],aliases:[]})
 assert.deepEqual(nativeComponentStartupInventory(m,{nativeLite:false,documentRuntimeManifestSha256:row.sha256}).aliases,aliasRows.slice(0,2))
 assert.throws(()=>nativeComponentStartupInventory(m,{nativeLite:true}),/Shared document runtime is required/)
 assert.throws(()=>nativeComponentStartupInventory(m,{...binding,documentRuntimeManifestSha256:'b'.repeat(64)}),/checksum mismatch/)
 for(const change of [
  x=>delete x.files[files[0]],x=>delete x.files[files.at(-1)],
  x=>delete x.links[aliasRows[0].name],x=>x.linkTypes[aliasRows.at(-1).name]='dir',
  x=>x.links[aliasRows[0].name]='upstream/another-package'
 ]){const bad=structuredClone(m);change(bad);assert.throws(()=>nativeComponentStartupInventory(bad,binding))}
 // The pure inventory result is not a launch permit; current Windows
 // eligible component selection still refuses the full internal assembly.
 const coreAlias='upstream/node_modules/pnpm',coreTarget='upstream/node_modules/.pnpm/pnpm@11.28.5/node_modules/pnpm'
 const coreFiles=['pair-runtime-prototype.mjs','upstream/apps/cli/lib/bin.js',...['source-dev/product.patch.yml','source-dev/10-engineering.patch.yml','source-dev/20-meeting.patch.yml','release/mac-20261215/30-settings.patch.yml'].map(x=>integration+'/'+x),coreTarget+'/bin/pnpm.cjs']
 const internal={files:{...m.files,...Object.fromEntries(coreFiles.map(f=>[f,row]))},links:{...m.links,[coreAlias]:coreTarget},linkTypes:{...m.linkTypes,[coreAlias]:'junction'},
  platformScope:'win32-x64-full-source-assembly-private-qualification'}
 assert.throws(()=>startupInventory(internal),/not qualified/)
})


test('read-only native product context is absent in bare imports and set only by the existing verified Windows CLI boot',()=>{
 assert.equal(currentVerifiedWindowsNativeProduct(),null)
 const getter=section(launcher,'let activeWindowsNativeProduct=null','const')
 assert(getter.includes('return windows&&process.connected?activeWindowsNativeProduct:null'))
 const boot=section(launcher,'async function bootVerified(','function installProgress(')
 const actual=section(boot,'const supervisor=','// runCli settles')
 assert(actual.indexOf('requireBootOwner(process,manifestSha256)')<actual.indexOf('activeWindowsNativeProduct=Object.freeze'))
 assert(actual.indexOf("sendVerification({type:'pair-runtime-boot-start',manifestSha256})")<actual.indexOf('activeWindowsNativeProduct=Object.freeze'))
 assert(actual.indexOf('activeWindowsNativeProduct=Object.freeze')<actual.indexOf('const {runCli}=await import'))
 assert(actual.includes('runtimeRoot:runtime,profileRoot:realpathSync(home),documentRuntimeManifestSha256,manifestSha256'))
 assert.equal((launcher.match(/activeWindowsNativeProduct=Object.freeze/g)||[]).length,1)
 assert(launcher.includes('activeWindowsNativeProduct=null\n     supervisor?.cleanup()'))
 assert(launcher.includes('void start(values).catch(error=>{process.nextTick(()=>{throw error})})'))
 assert(launcher.includes('}else await start(values)'))
})

test('Node ESM main may be re-imported after immediate asynchronous dispatch; fatal startup still exits nonzero (language regression only)',()=>{
 const dir=mkdtempSync(join(tmpdir(),'pair-esm-main-'))
 try{
  const path=join(dir,'main.mjs')
  // This generic module exercises Node's evaluation rule, not PAIR or an
  // emulated Windows runtime. As in the actual launcher, unrelated commands
  // retain TLA; the async start invokes immediately and does not await.
  writeFileSync(path,`let observed=null;export function current(){return observed}
async function startup(){observed=Object.freeze({started:true});if(process.argv[2]==='failure')throw Error('ordinary fixture fatal');await Promise.resolve();const same=await import(import.meta.url);if(same.current()!==observed)throw Error('same main record absent');console.log('same-evaluated-module')}
if(import.meta.main){if(process.argv[2]==='verify')await Promise.resolve();else void startup().catch(error=>{process.nextTick(()=>{throw error})})}
`)
  const normal=spawnSync(process.execPath,[path],{encoding:'utf8',timeout:10000});assert.equal(normal.status,0);assert.equal(normal.stdout.trim(),'same-evaluated-module')
  const failed=spawnSync(process.execPath,[path,'failure'],{encoding:'utf8',timeout:10000});assert.notEqual(failed.status,0);assert.match(failed.stderr,/ordinary fixture fatal/)
 }finally{rmSync(dir,{recursive:true,force:true})}
})
