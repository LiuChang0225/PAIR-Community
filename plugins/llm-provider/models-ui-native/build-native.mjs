// Independently compile the maintained source against the exact prepared
// native SDK. Never modify the prepared host or any real application profile.
import assert from 'node:assert/strict'
import {createRequire} from 'node:module'
import {execFileSync} from 'node:child_process'
import {readFileSync,writeFileSync,mkdirSync,realpathSync,lstatSync,existsSync,copyFileSync,symlinkSync} from 'node:fs'
import {join,dirname,relative,isAbsolute,resolve,basename,sep} from 'node:path'
import {pathToFileURL} from 'node:url'
import {readNativeModelsSources,repoRoot,modelsUiName,sha} from './source-contract.mjs'
import {standardArchiveMemberRosterBytes} from '../../../apps/pair-web/standard-archive-roster.mjs'
import {canonicalModelsPairPins} from '../../../apps/pair-web/canonical-product-cohort.mjs'
import {verifyCanonicalWorkspaceLock,verifyCanonicalNativeClientPreset} from '../../../packages/host-integration/canonical-native-sources/compose.mjs'
// Exact alpha.20 native stylesheet identities from the approved portable
// artifact. The logical paths, not the build-machine location, select the
// original Lightning CSS namespaces. No generated JS or CSS is rewritten.
const portableModelsCssNamespaces=Object.freeze({
 'src/client/ModelsSection.module.css':'zYoETG',
 'src/client/OnboardingModal.module.css':'ZKY9La',
 'src/client/DeepSeekOnboardingDialog.module.css':'zvGMyG',
 'src/client/WelcomeNotice.module.css':'Uc-ZXq',
})
const approvedPortableModelsOutputs=Object.freeze({
 'lib/index.js':'b343efb48c5443f30915417829682cb5bf1292b86fd1a709317fcd8fe21e8eec',
 'lib/client.js':'312e206796ab29e6e54423ba6ce820173858790e6d23ec4fb9e1ac73d331f495',
 'lib/client.js.map':'2108408f98b5ac0cfaaa5ea5efb43f705beb415c36071a35e8b28d91cbd16374',
})
const json=path=>JSON.parse(readFileSync(path,'utf8'))
const inside=(a,b)=>{const r=relative(a,b);return r!==''&&!isAbsolute(r)&&r!=='..'&&!r.startsWith('..'+sep)}
function exactDir(p){
 assert(isAbsolute(p)&&realpathSync(p)===p&&lstatSync(p).isDirectory(),'physical absolute directory required')
 return p
}
/** The original SDK lock remains the independent Models source baseline.
 * Canonical product source may use only its fully verified derivative,
 * separately bound by the owning source build marker. */
export async function verifyNativeModelsSdkLock({upstream,canonicalWorkspaceLock}){
 const {lock}=readNativeModelsSources()
 if(canonicalWorkspaceLock!==undefined){
  const preset=await verifyCanonicalNativeClientPreset({upstream})
  assert.equal(preset.originalSha256,lock.build.nativeClientPresetSha256,'original native SDK preset pin drift')
  const verified=await verifyCanonicalWorkspaceLock({upstream})
  assert.equal(verified.originalSha256,lock.build.pnpmLockSha256,'original native SDK lock pin drift')
  assert.deepEqual(verified,canonicalWorkspaceLock,'canonical native SDK build marker lock differs')
  return verified
 }
 assert.equal(sha(readFileSync(join(upstream,'packages/client/tsdown.client.ts'))),lock.build.nativeClientPresetSha256,'native SDK pin drift')
 assert.equal(sha(readFileSync(join(upstream,'pnpm-lock.yaml'))),lock.build.pnpmLockSha256,'native SDK pin drift')
}
export async function buildNativeModelsCandidate({upstream,out,canonicalWorkspaceLock}){
 const {lock,manifest,source}=readNativeModelsSources()
 assert.equal(process.versions.node,lock.build.node)
 upstream=exactDir(upstream);assert(isAbsolute(out)&&!existsSync(out)&&basename(out).startsWith('A2c-models-build-'))
 assert.equal(resolve(out),out);exactDir(dirname(out))
 assert(!inside(upstream,out)&&!inside(out,upstream)&&!inside(repoRoot,out)&&!inside(out,repoRoot),'fresh external source staging required')
 // Source-only prepared SDK; never an installed/sealed product.
 assert(existsSync(join(upstream,'pnpm-workspace.yaml'))&&existsSync(join(upstream,'apps/cli/src/args.ts')))
 for(const root of [upstream,dirname(upstream),dirname(dirname(upstream))])for(const f of ['carrier.json','runtime.manifest.json','runtime-manifest.json','pair-runtime-prototype.json'])
  assert(!existsSync(join(root,f)),'sealed runtime is not a source SDK')
 const donor=join(upstream,'packages/client/ui-settings-models')
 const nativeManifest=json(join(donor,'package.json')),req=createRequire(join(upstream,'package.json'))
 const verifiedLock=await verifyNativeModelsSdkLock({upstream,canonicalWorkspaceLock})
 assert.equal(nativeManifest.name,lock.upstream.package);assert.equal(nativeManifest.version,lock.upstream.version)
 assert.deepEqual(nativeManifest.dsh.client,manifest.dsh.client)
 for(const [name,v] of [['typescript',lock.build.typescript],['tsdown',lock.build.tsdown]]){
  const p=realpathSync(req.resolve(name+'/package.json'));assert(inside(upstream,p));assert.equal(json(p).version,v)
 }
 mkdirSync(out,{mode:0o700})
 const stage=join(out,'source');mkdirSync(stage)
 // No previous built/lib file or source-composer output is copied.
 for(const [rel,bytes] of Object.entries(source)){
  const p=join(stage,rel);mkdirSync(dirname(p),{recursive:true});writeFileSync(p,bytes,{flag:'wx'})
 }
 // Native SDK module references are read-only link inputs, not runtime
 // dependencies of the produced package. Every target resolves inside the SDK.
 for(const name of new Set([...Object.keys(nativeManifest.dependencies),...Object.keys(nativeManifest.devDependencies),...Object.keys(nativeManifest.peerDependencies)])){
  const target=realpathSync(join(donor,'node_modules',name)),p=join(stage,'node_modules',name)
  assert(inside(upstream,target),'native dependency outside prepared SDK')
  assert.equal(json(join(target,'package.json')).name,name)
  mkdirSync(dirname(p),{recursive:true});symlinkSync(target,p,process.platform==='win32'?'junction':'dir')
 }
 // Root workspace's pinned React ambient packages are inherited by the
 // original native package; the external component stage has no ancestor
 // node_modules, so expose the same read-only declaration inputs explicitly.
 for(const [name,version] of [['@types/react','19.3.2'],['@types/react-dom','19.3.0']]){
  const target=realpathSync(join(upstream,'node_modules',name)),p=join(stage,'node_modules',name)
  assert(inside(upstream,target));assert.equal(json(join(target,'package.json')).version,version)
  mkdirSync(dirname(p),{recursive:true});symlinkSync(target,p,process.platform==='win32'?'junction':'dir')
 }
 const tsconfig=json(join(donor,'tsconfig.json'))
 const references=tsconfig.references.map(({path})=>{const p=resolve(donor,path);assert(inside(upstream,p)&&existsSync(p));return {path:p}})
 const config={...tsconfig,extends:join(upstream,'tsconfig.base.client.json'),references,compilerOptions:{...tsconfig.compilerOptions,tsBuildInfoFile:join(out,'models.tsbuildinfo')}}
 writeFileSync(join(stage,'tsconfig.json'),JSON.stringify(config,null,2)+'\n',{flag:'wx'})
 const conf=join(out,'tsdown.models.mts')
 if(verifiedLock)assert.deepEqual(Object.keys(source).filter(p=>p.endsWith('.module.css')).sort(),Object.keys(portableModelsCssNamespaces).sort(),'portable Models stylesheet roster differs')
 const cssOptions=verifiedLock?','+JSON.stringify({cssModuleNamespaces:portableModelsCssNamespaces}):''
 writeFileSync(conf,'import { clientBundle } from '+JSON.stringify(pathToFileURL(join(upstream,'packages/client/tsdown.client.ts')).href)+';\n'+
  'const p='+JSON.stringify(stage)+';\nexport default () => {const [host,client]=clientBundle(p,["src/index.ts"]'+cssOptions+')({env:{}}); return ['+
  '{...host,cwd:p,entry:[p+"/src/index.ts"],target:"node24.22.3",tsconfig:'+JSON.stringify(join(upstream,'tsconfig.base.json'))+'},'+
  '{...client,cwd:p,tsconfig:'+JSON.stringify(join(upstream,'tsconfig.base.client.json'))+'}]};\n',{flag:'wx'})
 const logs=[]
 const env={PATH:[dirname(process.execPath),...(process.platform==='win32'?[join(process.env.SystemRoot,'System32')]:['/usr/bin','/bin','/usr/sbin','/sbin'])].join(process.platform==='win32'?';':':'),HOME:join(out,'home'),TMPDIR:join(out,'tmp'),XDG_CACHE_HOME:join(out,'cache'),npm_config_offline:'true',npm_config_ignore_scripts:'true',NO_COLOR:'1'}
 for(const p of [env.HOME,env.TMPDIR,env.XDG_CACHE_HOME])mkdirSync(p,{mode:0o700})
 const ts=join(dirname(req.resolve('typescript/package.json')),'bin/tsc')
 const tsdown=join(dirname(req.resolve('tsdown/package.json')),'dist/run.mjs')
 for(const [name,args] of [['native-typescript',[ts,'--noEmit','-p',join(stage,'tsconfig.json')]],['native-tsdown',[tsdown,'--config',conf]]]){
  const r=execFileSync(process.execPath,args,{cwd:stage,env,encoding:'utf8',timeout:180000,maxBuffer:8*1024*1024,stdio:['ignore','pipe','pipe']})
  logs.push(name+' exit 0\n'+r)
 }
 writeFileSync(join(out,'build.log'),logs.join('\n'),{flag:'wx'})
 const client=readFileSync(join(stage,'lib/client.js'),'utf8')
 assert(['`','"',"'"].some(q=>client.includes('window.__ModuleLoader__.load({id:'+q+modelsUiName+q)),'incorrect native browser module registration')
 assert(!['`','"',"'"].some(q=>client.includes('window.__ModuleLoader__.load({id:'+q+lock.upstream.package+q)))
 const map=json(join(stage,'lib/client.js.map'))
 for(const name of ['provider-account-wire.mjs','AzureSetupControl.tsx','ModelsSection.tsx'])assert(map.sources.some(s=>s.endsWith('/'+name)),'native source map missing '+name)
 // Native preset already enforces bundle input isolation. Verify all actual
 // mapped source content, retain it and normalize just the reproducible
 // dependency path (the generic preset otherwise records the QA dir name).
 // No JavaScript, mappings, sourceContents, or module identity are altered.
 assert.equal(map.sources.length,map.sourcesContent.length)
 let fuzzysortLicense
 map.sources=map.sources.map((path,i)=>{
  const bytes=Buffer.from(map.sourcesContent[i])
  if(path.startsWith('../src/')){assert.deepEqual(bytes,source[path.slice(3)],'mapped maintained source drift');return path}
  if(path.startsWith('../../../packages/')){
   const p=join(repoRoot,'vendor/dsh',path.slice(9));assert(inside(join(repoRoot,'vendor/dsh'),p)&&realpathSync(p)===p)
   assert.deepEqual(bytes,readFileSync(p),'mapped upstream source drift');return path
  }
  const f=lock.build.fuzzysort
  assert(path.endsWith('/node_modules/fuzzysort/fuzzysort.js')&&sha(bytes)===f.sourceSha256&&!fuzzysortLicense,'unexpected mapped dependency')
  const js=realpathSync(join(stage,'lib',path));assert(inside(upstream,js));assert.deepEqual(readFileSync(js),bytes)
  assert.equal(json(join(dirname(js),'package.json')).version,f.version)
  fuzzysortLicense=readFileSync(join(dirname(js),'LICENSE'));assert.equal(sha(fuzzysortLicense),f.licenseSha256)
  return '../third-party/fuzzysort/'+f.version+'/fuzzysort.js'
 })
 assert(fuzzysortLicense,'expected mapped library not found')
 writeFileSync(join(stage,'lib/client.js.map'),JSON.stringify(map))
 writeFileSync(join(stage,'FUZZYSORT-LICENSE.txt'),fuzzysortLicense,{flag:'wx'})
 if(verifiedLock){
  const actual=Object.fromEntries(Object.keys(approvedPortableModelsOutputs).map(file=>[file,sha(readFileSync(join(stage,file)))]))
  console.log('Canonical Models native output pins',JSON.stringify(actual))
  assert.deepEqual(actual,approvedPortableModelsOutputs,'portable Models native output differs')
 }
 const pack=join(out,'pack');mkdirSync(pack)
 // Explicit distributable stage; no node_modules, source build cache or
 // personal paths. Source roster and attribution accompany native runtime.
 for(const rel of ['package.json','cordis.patch.yml','THIRD-PARTY-NOTICES.txt','UPSTREAM-LICENSE.txt','UPSTREAM-THIRD-PARTY-NOTICES.md','FUZZYSORT-LICENSE.txt','SOURCE-ROSTER.json','lib/index.js','lib/client.js','lib/client.js.map',...Object.keys(source).filter(k=>k.startsWith('locale/'))]){
  const from=join(stage,rel),to=join(pack,rel);assert(lstatSync(from).isFile()&&realpathSync(from)===from);mkdirSync(dirname(to),{recursive:true});copyFileSync(from,to)
 }
 const npmCli=[process.env.npm_execpath,join(dirname(process.execPath),'node_modules/npm/bin/npm-cli.js'),join(dirname(process.execPath),'../lib/node_modules/npm/bin/npm-cli.js')].find(p=>p&&basename(p)==='npm-cli.js'&&existsSync(p))
 assert(npmCli,'pinned Node npm CLI required')
 const packed=JSON.parse(execFileSync(process.execPath,[npmCli,'pack','--json','--ignore-scripts','--offline','--pack-destination',out],{cwd:pack,env,encoding:'utf8',timeout:60000,maxBuffer:1024*1024}))[0]
 const archive=join(out,packed.filename),bytes=readFileSync(archive),archiveSha256=sha(bytes)
 const roster=standardArchiveMemberRosterBytes({archiveBytes:bytes,expectedName:manifest.name,expectedVersion:manifest.version,expectedArchiveSha256:archiveSha256})
 writeFileSync(join(out,'members.json'),roster,{flag:'wx'})
 if(verifiedLock){
  const members=JSON.parse(roster)
  console.log('Canonical Models archive pins',JSON.stringify({archiveSha256,bytes:bytes.length,memberCount:members.memberCount,files:members.files}))
  assert.equal(archiveSha256,canonicalModelsPairPins[modelsUiName],'portable Models archive differs')
 }
 const receipt={kind:'maintained-source-native-models-candidate-not-production-admitted',name:manifest.name,version:manifest.version,archive:basename(archive),archiveSha256,bytes:bytes.length,memberCount:JSON.parse(roster).memberCount,memberRosterSha256:sha(roster),sourceRosterSha256:sha(source['SOURCE-ROSTER.json']),clientSha256:sha(readFileSync(join(pack,'lib/client.js'))),hostSha256:sha(readFileSync(join(pack,'lib/index.js'))),canonicalBackend:lock.canonical,sourceBuild:true,nativeBundle:true,typecheck:true,productQualified:false,...(verifiedLock?{canonicalWorkspaceLockSha256:verifiedLock.canonicalSha256}:{})}
 writeFileSync(join(out,'receipt.json'),JSON.stringify(receipt,null,2)+'\n',{flag:'wx'});return receipt
}
if(import.meta.main){
 const [upstream,out,...rest]=process.argv.slice(2);assert(upstream&&out&&!rest.length,'Usage: build-native.mjs EXACT_PREPARED_SDK ABSOLUTE_FRESH_A2c-models-build-DIR')
 console.log(JSON.stringify(await buildNativeModelsCandidate({upstream,out}),null,2))
}
