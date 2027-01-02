/** Full native PAIR shell acceptance helper. NEVER targets a live user profile.
 * It mounts the exact Lab source in a new disposable profile and launches the
 * existing authorized, prebuilt PAIR DSH 0.4 RC1 runtime (no second build or VM).
 * Run only when a real Mac native runtime is available. No provider keys inherited.
 */
import {mkdtemp,mkdir,readFile,writeFile,symlink,realpath,stat,cp,lstat} from 'node:fs/promises'
import {spawn,spawnSync} from 'node:child_process'
import {fileURLToPath,pathToFileURL} from 'node:url'
import {join,dirname,basename,isAbsolute,relative} from 'node:path'
import {createInterface} from 'node:readline'
import assert from 'node:assert/strict'
import {createHash} from 'node:crypto'
const lab=fileURLToPath(new URL('../',import.meta.url))
const [cli,node,python,kc]=process.argv.slice(2)
if(process.env.PAIR_NATIVE_QA_DISPOSABLE!=='YES'||![cli,node,python,kc].every(x=>typeof x==='string'&&isAbsolute(x))||process.argv.length!==6)throw Error('EXPLICIT_DISPOSABLE_PAIR_QA_REQUIRED')
if(process.platform!=='darwin')throw Error('MAC_NATIVE_QUALIFICATION_REQUIRED')
const cliPkg=JSON.parse(await readFile(join(dirname(dirname(cli)),'package.json'),'utf8'))
if(cliPkg.name!=='@pair/agent-runtime'||cliPkg.version!=='0.4.0-rc.2')throw Error('APPROVED_PAIR_04_RC2_REQUIRED')
const sourceBuild=process.env.PAIR_NATIVE_QA_SOURCE_BUILD
let sourceUpstream
let productRoot=process.env.PAIR_NATIVE_QA_PRODUCT_RUNTIME
if(sourceBuild&&productRoot)throw Error('CHOOSE_ONE_EXACT_QA_BUILD')
const memoryBaseline=process.env.PAIR_NATIVE_QA_MEMORY_BASELINE==='YES'
const sharedDocument=!!sourceBuild||process.env.PAIR_NATIVE_QA_SHARED_DOCUMENT==='YES'
let sharedManifestSha256
if(sharedDocument&&!productRoot&&!sourceBuild)throw Error('APPROVED_PRODUCT_RUNTIME_REQUIRED')
if(memoryBaseline&&(!productRoot||sourceBuild||process.env.PAIR_NATIVE_QA_FIXTURE_MODEL==='YES'))throw Error('MEMORY_BASELINE_REQUIRES_ACTUAL_PRODUCT_WITHOUT_MODEL')
let productOverlays=[]
if(sourceBuild){
 // Source QA is an explicit alternative to the sealed runtime fixture. It
 // consumes the actual installation-scoped components; do not alias another
 // KB package in the profile or substitute the donor's prior host binaries.
 const sourceRoot=await realpath(join(lab,'../..'))
 assert(isAbsolute(sourceBuild)&&await realpath(sourceBuild)===sourceBuild)
 const marker=JSON.parse(await readFile(join(sourceBuild,'pair-source-build.json'),'utf8'))
 const {verifyReady,nativeLayers,dshCommit}=await import('../../../apps/pair-web/composition.mjs')
 const {verifySourceDocumentRuntime}=await import('../../../scripts/pair-web.mjs')
 const {verifyKcLiteNativeStage}=await import('../../../apps/pair-web/kb-lite-native.mjs')
 const {verifyDocumentProcessingPlugin}=await import('../../../apps/pair-web/document-processing-runtime.mjs')
 const exact=spawnSync('git',['-C',sourceRoot,'rev-parse','HEAD'],{encoding:'utf8'}).stdout.trim()
 assert.equal(marker.commit,exact);assert.equal(marker.dshCommit,dshCommit)
 assert.equal(marker.status,'ready');assert.equal(marker.product,'PAIR-Web-0.4.0-rc.2/native-source')
 assert.equal(marker.platform,'darwin');assert.equal(marker.arch,'arm64');assert.equal(marker.node,process.versions.node)
 assert.equal(marker.kbLite?.prepared,true);assert.equal(process.execPath,node)
 sourceUpstream=join(sourceBuild,'upstream');assert.equal(await realpath(cli),await verifyReady({upstream:sourceUpstream}))
 const nativeLock=JSON.parse(await readFile(join(sourceRoot,'patches/dsh/native-ui-and-presets.lock.json'),'utf8'))
 for(const [name,[before,after]] of Object.entries(nativeLock)){
   assert.equal(createHash('sha256').update(await readFile(join(sourceUpstream,name))).digest('hex'),after,name)
 }
 const {readProductPresetIdentitySources}=await import('../../../packages/host-integration/product-preset-identity/compose.mjs')
 const {rows:identityRows}=await readProductPresetIdentitySources(sourceRoot)
 const {readProductChatStatusSources}=await import('../../../packages/host-integration/product-chat-status/compose.mjs')
 const {rows:chatStatusRows}=await readProductChatStatusSources(sourceRoot)
 const {readProductSidebarBrandSources}=await import('../../../packages/host-integration/product-sidebar-brand/compose.mjs')
 const {rows:sidebarBrandRows}=await readProductSidebarBrandSources(sourceRoot)
 const {readProductShellLayoutSources}=await import('../../../packages/host-integration/product-shell-layout/compose.mjs')
 const {rows:shellLayoutRows}=await readProductShellLayoutSources(sourceRoot)
 assert.equal(Object.keys(nativeLock).length+identityRows.length+chatStatusRows.length+sidebarBrandRows.length+shellLayoutRows.length,40)
 for(const {target,expected} of [...identityRows,...chatStatusRows,...sidebarBrandRows,...shellLayoutRows]){
   assert(!Object.hasOwn(nativeLock,target),'Direct product identity overlaps retained native patch')
   assert.equal(createHash('sha256').update(await readFile(join(sourceUpstream,target))).digest('hex'),expected,target)
 }
 assert.equal(new Set([...Object.keys(nativeLock),...identityRows.map(row=>row.target),...chatStatusRows.map(row=>row.target),...sidebarBrandRows.map(row=>row.target),...shellLayoutRows.map(row=>row.target)]).size,40)
 const descriptor=await verifySourceDocumentRuntime({...marker.documentRuntime,work:sourceBuild})
 productRoot=descriptor.runtimeRoot;sharedManifestSha256=descriptor.manifestSha256
 assert.equal(node,join(productRoot,'bin/node'))
 assert.equal(python,join(productRoot,'native/document-processing/dependencies/python/bin/python3.13'))
 const verified=await verifyKcLiteNativeStage({sourceRoot:lab,stagedRoot:join(sourceUpstream,'.pair-plugins/kb-lite')})
 assert.equal(kc,verified.upstreamRoot);assert.equal(verified.revision,marker.kbLite.component.revision)
 await verifyDocumentProcessingPlugin({source:sourceRoot,upstream:sourceUpstream})
 productOverlays=[...nativeLayers,'apps/pair-web/profiles/35-document-processing.patch.yml','apps/pair-web/profiles/40-kb-lite.patch.yml'].flatMap(p=>['--patch',join(sourceRoot,p)])
}else if(productRoot){
 if(!isAbsolute(productRoot)||await realpath(productRoot)!==productRoot||await realpath(node)!==join(productRoot,'bin/node')||await realpath(cli)!==join(productRoot,'upstream/apps/cli/lib/bin.js'))throw Error('APPROVED_PRODUCT_RUNTIME_REQUIRED')
 for(const name of ['source-dev/product.patch.yml','source-dev/10-engineering.patch.yml','source-dev/20-meeting.patch.yml','release/mac-20261215/30-settings.patch.yml']){
  const path=join(productRoot,'integration/paired-native-web-030',name),canonical=await realpath(path)
  if(relative(productRoot,canonical).startsWith('..')||!(await stat(canonical)).isFile())throw Error('PRODUCT_OVERLAY_REQUIRED')
  productOverlays.push('--patch',path)
 }
 if(sharedDocument){
  // Only the fully verified standalone qualification package may supply
  // this QA overlay; no build-tree interpreter or host dependency fallbacks.
  const verified=spawnSync(node,[join(productRoot,'pair-runtime-prototype.mjs'),'verify','--runtime',productRoot],{cwd:productRoot,env:{PATH:'/usr/bin:/bin:/usr/sbin:/sbin'},encoding:'utf8',timeout:600000,maxBuffer:8*1024*1024})
  if(verified.status!==0)throw Error('SHARED_DOCUMENT_QA_VERIFY_FAILED')
  const descriptor=JSON.parse(await readFile(join(productRoot,'pair-runtime-prototype.json'),'utf8'))
  sharedManifestSha256=descriptor.nativeComponents?.documentProcessing?.manifestSha256
  if(!/^[a-f0-9]{64}$/.test(sharedManifestSha256??'')||await realpath(python)!==join(productRoot,'native/document-processing/dependencies/python/bin/python3.13')||!descriptor.nativeComponents?.kbLite)throw Error('SHARED_DOCUMENT_QA_RUNTIME_REQUIRED')
  productOverlays.push('--patch',join(productRoot,'integration/paired-native-web-030/source-dev/35-document-processing.patch.yml'))
 }
}
const packedRoot=process.env.PAIR_NATIVE_QA_PACKED_PLUGIN_ROOT
let pluginRoot=sourceBuild?join(sourceUpstream,'.pair-plugins/kb-lite'):lab
if(sourceBuild&&packedRoot)throw Error('SOURCE_QA_USES_INSTALLED_PLUGIN')
if(packedRoot){
 if(!isAbsolute(packedRoot)||await realpath(packedRoot)!==packedRoot)throw Error('EXACT_DISPOSABLE_PLUGIN_ROOT_REQUIRED')
 const pkg=JSON.parse(await readFile(join(packedRoot,'package.json'),'utf8'))
 if(pkg.name!=='@pair/kb-lite'||pkg.exports?.['.']!=='./host/pair-native-plugin.mjs'||!(await stat(join(packedRoot,'client/index.js'))).isFile())throw Error('PACKAGED_NATIVE_PLUGIN_REQUIRED')
 pluginRoot=packedRoot
}
if(sharedDocument&&!sourceBuild&&pluginRoot!==join(productRoot,'upstream/.pair-plugins/kb-lite'))throw Error('SHARED_DOCUMENT_QA_PACKAGED_PLUGIN_REQUIRED')
const base=join(lab,'.lab');await mkdir(base,{recursive:true,mode:0o700})
const job=await realpath(await mkdtemp(join(await realpath(base),'native-full-shell-')))
// Source QA must sit outside all source package.json ancestors: inside
// plugins/kb-lite/.lab an ordinary loader may select the wrong module scope.
const isolated=sourceBuild?await realpath(await mkdtemp(join(dirname(await realpath(join(lab,'../..'))),'PAIR-Native-Source-QA-Profile-'))):job
const home=join(isolated,'home'),dsh=join(isolated,'pair-profile'),agents=join(isolated,'agents'),workspace=join(isolated,'fixture-workspace'),dataRoot=join(isolated,'kb-data'),temp=sourceBuild?await realpath(await mkdtemp('/tmp/pair-source-qa-')):join(job,'temp')
if(sourceBuild)await writeFile(join(job,'isolated-profile.json'),JSON.stringify({isolatedProfileRoot:isolated,disposableTemp:temp}),{mode:0o600,flag:'wx'})
for(const p of [home,dsh,agents,workspace,dataRoot,...(sourceBuild?[]:[temp])])await mkdir(p,{mode:0o700})
const kcParity=process.env.PAIR_NATIVE_QA_KC_PARITY==='YES'
let fixtureKcRoot=null,fixtureKcChoices=null
if(kcParity&&process.env.PAIR_NATIVE_QA_KC_TEST_PICKER==='YES'){
 fixtureKcRoot=join(job,'fixture-kc-original')
 const donor=process.env.PAIR_NATIVE_QA_KC_FIXTURE_SOURCE
 if(donor){
   const physical=await realpath(donor),parent=dirname(physical)
   if(physical!==donor||dirname(parent)!==await realpath(base)||!basename(parent).startsWith('native-full-shell-')||basename(physical)!=='fixture-kc-original')throw Error('DISPOSABLE_KC_FIXTURE_REQUIRED')
   await cp(physical,fixtureKcRoot,{recursive:true,dereference:false,filter:async p=>{if(p!==physical&&!p.startsWith(physical+'/'))throw Error('FIXTURE_ESCAPE');const st=await lstat(p);if(st.isSymbolicLink()||!st.isFile()&&!st.isDirectory())throw Error('FIXTURE_NODE_UNSUPPORTED');return true}})
 }else{
   await mkdir(fixtureKcRoot,{mode:0o700})
   const {runOriginalKc}=await import('../runtime/kc-original-runner.mjs')
   const r=await runOriginalKc({kcRoot:kc,pythonPath:python,stageRoot:fixtureKcRoot,command:'vault-init',options:{},grant:{writeStage:true}})
   if(!r.ok)throw Error('ORIGINAL_KC_INIT_FAILED');await r.dispose?.()
   await writeFile(join(fixtureKcRoot,'raw','qa-raw.md'),'Synthetic source: engineering review 2.30 mm old proposal. Private QA document.\n',{mode:0o600})
   await writeFile(join(fixtureKcRoot,'wiki','concepts','calibrator.md'),'---\ntitle: QA Calibrator\ndescription: Synthetic acceptance only.\ntype: concept\ntags: [synthetic]\nsources: [{id: qa, resource: /raw/qa-raw.md}]\nupdated: 2026-12-26\n---\n# QA Calibrator\n\nVIOLETRAIN calibration window is 2.30 mm.\n',{mode:0o600})
   const index=join(fixtureKcRoot,'index.md');await writeFile(index,(await readFile(index,'utf8'))+'\n- [QA Calibrator](wiki/concepts/calibrator.md)\n',{mode:0o600})
 }
}

if(fixtureKcRoot&&process.env.PAIR_NATIVE_QA_KC_EXTENDED_FIXTURE==='YES'){
 const sources=join(job,'fixture-kc-sources'),shared=join(job,'fixture-kc-shared'),dummy=join(job,'fixture-kc-dummy')
 for(const path of [sources,shared,dummy])await mkdir(path,{mode:0o700})
 await writeFile(join(sources,'readings.csv'),'measurement,value\n'+Array.from({length:160},(_,i)=>'sample-'+(i+1)+','+(i+1)).join('\n')+'\n',{mode:0o600})
 const {runOriginalKc}=await import('../runtime/kc-original-runner.mjs')
 const stock=await runOriginalKc({kcRoot:kc,pythonPath:python,stageRoot:dummy,sharedStageRoot:shared,command:'vault-sync-patterns',options:{operation:'init-repo'},grant:{shared:true,writeSharedStage:true}})
 if(!stock.ok)throw Error('ORIGINAL_KC_SHARED_INIT_FAILED')
 await stock.dispose?.()
 await writeFile(join(shared,'wiki','concepts','shared-method.md'),'---\ntitle: Shared method\ntype: concept\ndescription: Synthetic shared pattern\nupdated: 2026-12-25\nsources: ["https://example.invalid/reference"]\n---\n# Shared method\nSHARED-PATTERN-SNOWBERRY synthetic.\n',{mode:0o600})
 fixtureKcChoices=[fixtureKcRoot,sources,shared,shared]
}
if(fixtureKcRoot&&process.env.PAIR_NATIVE_QA_KC_SHARE_FIXTURE==='YES'){
 const shared=join(job,'fixture-kc-shared'),output=join(job,'fixture-kc-output'),dummy=join(job,'fixture-kc-dummy')
 for(const path of [shared,output,dummy])await mkdir(path,{mode:0o700})
 const {runOriginalKc}=await import('../runtime/kc-original-runner.mjs')
 const stock=await runOriginalKc({kcRoot:kc,pythonPath:python,stageRoot:dummy,sharedStageRoot:shared,command:'vault-sync-patterns',options:{operation:'init-repo'},grant:{shared:true,writeSharedStage:true}})
 if(!stock.ok)throw Error('ORIGINAL_KC_SHARED_INIT_FAILED')
 await stock.dispose?.()
 const note=(title,body)=>'---\ntitle: "'+title+'"\ntype: concept\nupdated: 2026-12-26\nsources: ["https://example.invalid/reference"]\n---\n\n# '+title+'\n\n'+body+'\n'
 await writeFile(join(fixtureKcRoot,'wiki','concepts','method.md'),note('Method','Synthetic calibration [[wiki/entities/AcmeCorp]] and /Users/fixture/project/sample. 2.35 mm.'),{mode:0o600})
 await writeFile(join(fixtureKcRoot,'wiki','concepts','blocked.md'),note('Blocked','Synthetic base salary details.'),{mode:0o600})
 await writeFile(join(shared,'wiki','patterns','existing.md'),note('Existing','Retained shared reference.'),{mode:0o600})
 await mkdir(join(shared,'.git'),{mode:0o700});await writeFile(join(shared,'.git','HEAD'),'synthetic not a real repository\n',{mode:0o600})
 fixtureKcChoices=[fixtureKcRoot,shared,output,...(process.env.PAIR_NATIVE_QA_KC_SHARE_CANCEL==='YES'?[shared,shared]:[]),shared,shared]
}
if(fixtureKcRoot&&process.env.PAIR_NATIVE_QA_KC_FEDERATION==='YES'){
 const shared=join(job,'fixture-kc-shared'),dummy=join(job,'fixture-kc-dummy')
 for(const path of [shared,dummy])await mkdir(path,{mode:0o700})
 const {runOriginalKc}=await import('../runtime/kc-original-runner.mjs')
 const r=await runOriginalKc({kcRoot:kc,pythonPath:python,stageRoot:dummy,sharedStageRoot:shared,command:'vault-sync-patterns',options:{operation:'init-repo'},grant:{shared:true,writeSharedStage:true}})
 if(!r.ok)throw Error('ORIGINAL_KC_SHARED_INIT_FAILED');await r.dispose?.()
 const note=(title,body)=>'---\ntitle: '+title+'\ntype: concept\nstatus: stable\ndescription: Synthetic local federation\n---\n# '+title+'\n\n'+body+'\n'
 await writeFile(join(fixtureKcRoot,'wiki/concepts/calibration.md'),note('Synthetic calibration','SYNTHETIC-BOTH calibration local fixture; [[other]]'))
 await writeFile(join(fixtureKcRoot,'wiki/concepts/other.md'),note('Synthetic other','Local calibration method'))
 await writeFile(join(shared,'wiki/concepts/calibration.md'),note('Synthetic calibration','SYNTHETIC-BOTH calibration shared fixture'))
 await writeFile(join(shared,'wiki/patterns/pattern.md'),note('Synthetic pattern','calibration pattern from selected shared root'))
 await mkdir(join(shared,'raw'),{mode:0o700});await writeFile(join(shared,'raw/secret.md'),'SYNTH_HIDDEN_RAW calibration')
 await mkdir(join(shared,'.git'),{mode:0o700});await writeFile(join(shared,'.git/config'),'SYNTH_HIDDEN_GIT calibration')
 fixtureKcChoices=[fixtureKcRoot,shared,shared]
}
if(fixtureKcRoot&&process.env.PAIR_NATIVE_QA_KC_LOCAL_TOOLS==='YES'){
 const note=(title,body,alias)=>'---\ntitle: '+title+'\ntype: concept\nstatus: stable\ncreated: 2026-10-01\nupdated: 2026-10-10\n'+(alias?'aliases:\n  - '+alias+'\n':'')+'tags: [synthetic]\n---\n# '+title+'\n\n'+body+'\n'
 const notes=[['Vector Search',note('Vector Search','Core retrieval note.')],['Vector Search Engine',note('Vector Search Engine','Synthetic 15 ms measurement.','Vector Search')],['Timing Calibration',note('Timing Calibration','Timing main note.')],['Timing Calibration Fixture',note('Timing Calibration Fixture','Synthetic fixture note.','Timing Calibration')],['Caller',note('Caller','Uses [[Vector Search Engine|VSE]], [[Vector Search]], [[Timing Calibration Fixture]], [[Timing Calibration]].')],['Scrub',note('Scrub','Reusable synthesis for [[wiki/entities/AcmeCorp]] and base salary example.')]]
 for(const [name,text] of notes)await writeFile(join(fixtureKcRoot,'wiki/concepts',name+'.md'),text,{mode:0o600})
 const index=join(fixtureKcRoot,'index.md');await writeFile(index,(await readFile(index,'utf8'))+'\n'+notes.map(([name])=>'* [[wiki/concepts/'+name+']]').join('\n')+'\n')
}
const env={HOME:home,DSH_HOME:dsh,DSH_AGENTS_HOME:agents,DSH_TELEMETRY_DISABLED:'1',XDG_CONFIG_HOME:join(home,'config'),XDG_DATA_HOME:join(home,'data'),TMPDIR:temp,LANG:'en_US.UTF-8',PATH:dirname(node)+':/usr/bin:/bin:/usr/sbin:/sbin'}
if(productRoot){Object.assign(env,{PAIR_RUNTIME_ROOT:productRoot,PAIR_RUNTIME_NODE:node,PAIR_RND_CONTENT_ROOT:join(productRoot,'upstream/.pair-plugins/skill-center/content'),PAIR_MANAGED_WORKSPACE_ROOT:join(isolated,'workspaces')});await mkdir(env.PAIR_MANAGED_WORKSPACE_ROOT,{mode:0o700})}
if(sharedDocument)env.PAIR_DOCUMENT_RUNTIME_MANIFEST_SHA256=sharedManifestSha256
if(sourceBuild)Object.assign(env,{PAIR_RND_CONTENT_ROOT:join(sourceUpstream,'.pair-plugins/skill-center/content'),PAIR_KB_LITE_UPSTREAM:kc,PAIR_KB_LITE_DATA_ROOT:dataRoot,PAIR_KB_LITE_NATIVE_MODULE_ROOT:dirname(dirname(cli)),PYTHONDONTWRITEBYTECODE:'1'})
const nodeArgs=sourceBuild?['--network-family-autoselection-attempt-timeout=1000']:[]
const boot=spawnSync(node,[...nodeArgs,cli,'--profile','web',...productOverlays,'--dump-config'],{cwd:workspace,env,encoding:'utf8',timeout:30000,maxBuffer:2*1024*1024})
if(boot.status!==0)throw Error('DISPOSABLE_PROFILE_INIT_FAILED')
const profile=join(dsh,'profiles','web'),manifest=join(profile,'package.json')
if(!(await stat(manifest)).isFile())throw Error('DISPOSABLE_PROFILE_MISSING')
if(!memoryBaseline&&!sourceBuild){const linkDir=join(profile,'node_modules','@pair');await mkdir(linkDir,{recursive:true,mode:0o700});await symlink(pluginRoot,join(linkDir,'kb-lite'),'dir')
const localManifest=JSON.parse(await readFile(manifest,'utf8'));localManifest.dependencies={...localManifest.dependencies,'@pair/kb-lite':'file:'+pluginRoot};await writeFile(manifest,JSON.stringify(localManifest,null,2)+'\n',{mode:0o600})}
const patch=join(job,'qa.patch.yml'),rows=[
 {id:'hmr',disabled:true},{id:'session-title-llm',disabled:true},{id:'session-telemetry-otel',disabled:true},{id:'desktop-product-telemetry',disabled:true},{id:'product-analytics',disabled:true},
 {id:'ui-cua',config:{enabled:false}},
 ...(!productRoot?[{id:'workspace-controller',config:{documentsDirectory:workspace}}]:[]),
 ...(!memoryBaseline&&!sourceBuild?[{insert:[{id:'pair-kb-lite',name:'@pair/kb-lite',...(sharedDocument?{inject:['pairDocumentRuntime','pairDocumentProcessing']}:{}),config:{personalMode:true,...(process.env.PAIR_NATIVE_QA_PROFILE_LIBRARIES==='YES'?{unifiedProfileLibraries:true}:{}),externalLocalConnectorQualified:process.env.PAIR_NATIVE_QA_EXTERNAL_CONNECTOR==='YES',externalLocalBuildQualified:process.env.PAIR_NATIVE_QA_EXTERNAL_BUILD==='YES',profileOwnerId:'fixture-owner',nativeModuleRoot:dirname(dirname(cli)),dataRoot,...(sharedDocument?{sharedDocumentRuntime:true}:{python}),upstream:kc,platformCapabilities:{wikiRead:true,rawRead:true,ingest:true,review:true,formats:['pdf','docx','xlsx','pptx','md','txt',...(kcParity?['csv','html','mhtml','xls']:[])]},p1Capabilities:{kcParity,context:true,projectBinding:true,taskBinding:true,documentBinding:true,listAvailableDocuments:true,manualEdit:true,templateEdit:true,impact:true,documentLifecycle:true,nativeCitation:process.env.PAIR_NATIVE_QA_CITATION==='YES',nativeMessageDistill:process.env.PAIR_NATIVE_QA_DISTILL==='YES',distill:process.env.PAIR_NATIVE_QA_DISTILL==='YES'}}}]}]:[])
]
// Every QA-only module has a separate non-client manifest. Using its original
// test/ path would make the loader see a second @pair/kb-lite source when the
// exact production package is staged separately.
async function qaModule(file){
 const folder=join(job,'fixture-modules',basename(file,'.mjs'));await mkdir(folder,{recursive:true,mode:0o700})
 await writeFile(join(folder,'package.json'),JSON.stringify({name:'pair-qa-'+basename(file,'.mjs'),version:'0.0.0',private:true,type:'module'}),{mode:0o600})
 const dest=join(folder,'index.mjs');await writeFile(dest,await readFile(new URL('../test/'+file,import.meta.url)),{mode:0o600})
 return pathToFileURL(dest).href
}
// Replace only the isolated synthetic profile's directory-picker provider.
if(fixtureKcRoot){
 rows.push({id:'directory-picker',disabled:true})
 rows.push({insert:[{id:'kc-disposable-picker',name:await qaModule('native-kc-picker-fixture.mjs'),config:{disposable:true,job,directory:fixtureKcRoot,...(fixtureKcChoices?{choices:fixtureKcChoices}:{}),nativeModuleRoot:dirname(dirname(cli))}}]})
}
// Optional explicitly authorized synthetic adapter for actual Pi lifecycle QA only.
if(process.env.PAIR_NATIVE_QA_FIXTURE_MODEL==='YES'){
 if(!productRoot)throw Error('ACTUAL_PRODUCT_FIXTURE_REQUIRED')
 rows.push({insert:[{id:'pair-kb-lite-qa-local-model',name:await qaModule('native-pi-fixture-model.mjs'),config:{disposable:true,nativeModuleRoot:dirname(dirname(cli)),receiptPath:join(job,'deterministic-pi-model-receipt.json'),...(sourceBuild?{catalogMode:process.env.PAIR_NATIVE_QA_STALE_MODEL==='YES'?'empty':'advertised'}:{})}}]})
}
// YAML accepts JSON document syntax; same official patch-list schema.
await writeFile(patch,JSON.stringify(rows,null,2),{mode:0o600,flag:'wx'})
const child=spawn(node,[...nodeArgs,cli,'--profile','web',...productOverlays,'--patch',patch,'--no-open','--host','127.0.0.1','--port','0'],{cwd:workspace,env,stdio:['ignore','pipe','pipe']})
const stdout=createInterface({input:child.stdout}),stderr=createInterface({input:child.stderr})
let found=false,requestedStop=false,killer
function observe(line){
  if(found)return
  const m=line.match(/https?:\/\/(?:127\.0\.0\.1|localhost|\[::1\]):\d+(?:\/[^\s]*)?/)
  if(!m)return
  try{const u=new URL(m[0]);found=true;void writeFile(join(job,'qa-origin.private.json'),JSON.stringify({url:u.href,origin:u.origin,job}),{mode:0o600,flag:'wx'}).then(()=>console.log('PAIR_NATIVE_QA_READY '+u.origin),()=>stop())}catch{stop()}
}
stdout.on('line',observe);stderr.on('line',observe)
// Only explicitly point at the fixture; no URL query/credentials or raw app logs emitted.
console.log('PAIR_NATIVE_QA_ROOT '+job)
const deadline=setTimeout(()=>{if(!found){console.error('PAIR_NATIVE_QA_READY_TIMEOUT');stop()}},60000)
function stop(){if(requestedStop)return;requestedStop=true;child.kill('SIGTERM');killer=setTimeout(()=>child.kill('SIGKILL'),15000);killer.unref()}
process.once('SIGINT',stop);process.once('SIGTERM',stop)
const result=await new Promise((resolve,reject)=>{child.once('error',reject);child.once('exit',(code,signal)=>resolve({code,signal}))})
clearTimeout(deadline);if(killer)clearTimeout(killer);stdout.close();stderr.close()
await writeFile(join(job,'exit-receipt.json'),JSON.stringify({found,requestedStop,...result}),{mode:0o600,flag:'wx'})
console.log('PAIR_NATIVE_QA_EXIT '+JSON.stringify({found,requestedStop,...result}))
if(!found||result.code!==0||result.signal)process.exitCode=1
