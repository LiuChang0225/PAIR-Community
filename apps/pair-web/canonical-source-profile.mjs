/** Explicit fresh Mac canonical source host. No installed-profile migration. */
import assert from 'node:assert/strict'
import {constants,openSync,closeSync,fstatSync,readFileSync,writeFileSync,mkdirSync,realpathSync,lstatSync,existsSync,readdirSync} from 'node:fs'
import {createHash} from 'node:crypto'
import {join,dirname,isAbsolute,relative,sep} from 'node:path'
import {pathToFileURL,fileURLToPath} from 'node:url'
import {createRequire} from 'node:module'
import {execFileSync} from 'node:child_process'
import {canonicalProductHostPlan,canonicalNativeSeatRoster,bindCanonicalNativeSourceRows,canonicalUpdateNativePackageMembers} from './canonical-product-host.mjs'
import {renderRc3StandardProfileSources} from './rc3-standard-profile-sources.mjs'
import {modelsSeedOrder,modelsSeedJournal,standardSeedJournal,verifyStandardSeedArchives} from './standard-profile-seeds.mjs'
import {verifyInstalledStandardPackage} from './standard-archive-roster.mjs'
import {canonicalProductVersions,canonicalStandardProfileInventory} from './canonical-product-cohort.mjs'
import {canonicalMeeting,canonicalMeetingNext,verifyCanonicalPreviousReady,selectColdCanonicalMeetingQualification,verifyCanonicalCurrentReady} from '../../distribution/enterprise-update/startup-update.mjs'
import {renderNativeModelsOwner} from '../../plugins/llm-provider/models-ui-native/source-contract.mjs'
import {WELCOME_NOTICE_SETTINGS_NAMESPACE,WELCOME_NOTICE_ACK_FIELD,WELCOME_NOTICE_VERSION} from '../../plugins/llm-provider/models-ui-native/src/onboarding-copy.ts'
const json=p=>JSON.parse(readFileSync(p,'utf8'))
const oldBundles=['@deepseek-ai/dsh-base','@deepseek-ai/dsh-web-app']
const sourceBundles=['@pair/canonical-native-base','@pair/canonical-native-web']
export async function stageIntegratedCanonicalSource({root,upstream,bindings}){
 assert.equal(process.platform,'darwin');assert.equal(realpathSync(root),root);assert.equal(realpathSync(upstream),upstream)
 assert.equal(process.env.DSH_HOME,join(root,'dsh'));assert.equal(process.env.HOME,join(root,'home'))
 const profile=join(root,'dsh/profiles/web'),manifestPath=join(profile,'package.json')
 assert(!existsSync(join(root,'canonical-product-layers')),'canonical source profile preparation requires fresh isolated layers')
 for(const name of sourceBundles)assert(!existsSync(join(profile,'node_modules',name)),'existing canonical source host bundle')
 const manifest=json(manifestPath),before=structuredClone(manifest),known=manifest.dsh.profile.bundles
 assert.deepEqual(known.slice(0,2),oldBundles);assert.deepEqual([...known.slice(2)].sort(),[...modelsSeedOrder].sort())
 assert.deepEqual(Object.keys(manifest.dependencies).sort(),[...modelsSeedOrder].sort())
 for(const name of modelsSeedOrder){
  const pkg=realpathSync(join(profile,'node_modules',name));assert(pkg.startsWith(profile+'/node_modules/'))
  assert.equal(json(join(pkg,'package.json')).name,name);assert.equal(json(join(pkg,'package.json')).version,canonicalProductVersions[name])
 }
 const require=createRequire(join(upstream,'apps/cli/package.json'))
 const native=await import(pathToFileURL(require.resolve('@deepseek-ai/dsh-app-boot')).href)
 const original=native.loadProfileDirectory('dsh',profile,join(upstream,'apps/cli/package.json'))
 const resolution=await native.createRuntimeResolution({installAnchor:join(upstream,'apps/cli/package.json'),home:process.env.DSH_HOME,profile:original})
 for(const name of modelsSeedOrder){assert(resolution.localPackageNames.includes(name));assert(!resolution.entries.some(e=>e.name===name&&e.scope==='installation'))}
 const plan=await canonicalProductHostPlan(),webOriginal=join(upstream,'packages/bundle/web-app')
 const models=renderNativeModelsOwner({webAppRows:readFileSync(join(webOriginal,'cordis.patch.yml')),webAppManifest:readFileSync(join(webOriginal,'package.json')),phase:'composed'})
 for(const [i,bundle] of ['base','web'].entries()){
  assert.deepEqual(Object.keys(bindings[bundle]).sort(),Object.keys(canonicalNativeSeatRoster[bundle]).sort())
  const name=sourceBundles[i],dir=join(profile,'node_modules',name)
  mkdirSync(dir,{recursive:false,mode:0o700})
  const stock=join(upstream,'packages/bundle',bundle==='base'?'base':'web-app'),patches=json(join(stock,'package.json')).dsh.bundle.patch
  assert.deepEqual(patches,bundle==='base'?'./cordis.patch.yml':['./cordis.patch.yml','./cua.patch.yml','./presets/standard.patch.yml','./presets/chat.patch.yml','./presets/ptc.patch.yml','./presets/minimal.patch.yml','./presets/cordis.patch.yml'])
  writeFileSync(join(dir,'cordis.patch.yml'),bindCanonicalNativeSourceRows(bundle==='base'?plan.basePatch:models.webAppRows.toString(),bindings[bundle]),{flag:'wx'})
  for(const p of (Array.isArray(patches)?patches:[patches]).slice(1)){const dest=join(dir,p);mkdirSync(dirname(dest),{recursive:true});writeFileSync(dest,readFileSync(join(stock,p)),{flag:'wx'})}
  writeFileSync(join(dir,'package.json'),JSON.stringify({name,version:'0.1.0-alpha.3',private:true,dsh:{bundle:{patch:patches}}}),{flag:'wx'})
 }
 // The two source host bundles replace the template seats only. Never add them
 // as business package dependencies or change any of the six native install refs.
 const current=native.writeProfileBundles(profile,manifest,[...sourceBundles,...known.slice(2)])
 assert.deepEqual(current.dependencies,before.dependencies)
 const layers=renderRc3StandardProfileSources().runtimeLayers,dir=join(root,'canonical-product-layers');mkdirSync(dir,{mode:0o700})
 for(const [name,bytes] of Object.entries(layers))writeFileSync(join(dir,name),bytes,{flag:'wx'})
 return Object.freeze({kind:'canonical-source-local-profile',profile,hostBundles:sourceBundles,profilePackages:modelsSeedOrder,layers:Object.keys(layers).map(name=>join(dir,name))})
}
export function integratedCanonicalSourceLayers(root){
 return Object.keys(renderRc3StandardProfileSources().runtimeLayers).map(name=>join(root,'canonical-product-layers',name))
}

/** Real source layout required by the standard document plugin. The runtime
 * must already be an independent native CoW clone of the approved component;
 * no system Python or arbitrary path override is admitted. */
export async function prepareIntegratedCanonicalAnchor({product,upstream,stage,brand}){
 const {readdirSync,readlinkSync,symlinkSync}=await import('node:fs')
 const {documentRuntimeRoster}=await import('./document-processing-runtime.mjs')
 const {fileURLToPath}=await import('node:url')
 assert.equal(realpathSync(product),product);assert.equal(realpathSync(upstream),upstream)
 const runtime=join(product,'native/document-processing'),manifestPath=join(runtime,'runtime-manifest.json')
 const bytes=readFileSync(manifestPath),sha=b=>createHash('sha256').update(b).digest('hex')
 assert.equal(sha(bytes),'3d5de38c26beee6d20199cac83f02fb54c77fe0ddda094a9c85e4eae31d51b48')
 const manifest=JSON.parse(bytes),files=new Map(),aliases={}
 function walk(dir,prefix=''){
  assert.equal(realpathSync(dir),dir)
  for(const name of readdirSync(dir)){
   const path=join(dir,name),rel=prefix+name,st=lstatSync(path)
   if(st.isSymbolicLink()){aliases[rel]=readlinkSync(path);continue}
   if(st.isDirectory()){walk(path,rel+'/');continue}
   assert(st.isFile()&&st.nlink===1&&realpathSync(path)===path)
   if(rel!=='runtime-manifest.json')files.set(rel,{size:st.size,mode:st.mode&0o777,sha256:sha(readFileSync(path))})
  }
 }
 walk(runtime);assert.deepEqual(aliases,manifest.aliases)
 const roster=documentRuntimeRoster(files)
 for(const key of ['memberCount','logicalBytes','rosterSha256'])assert.equal(roster[key],manifest[key])
 const plan=await canonicalProductHostPlan(),cli=join(product,'upstream/apps/cli'),anchor=join(cli,'package.json'),nm=join(cli,'node_modules')
 mkdirSync(join(nm,'@pair'),{recursive:true,mode:0o700})
 const donor=join(upstream,'apps/cli/node_modules')
 for(const name of readdirSync(donor))if(name!=='@pair'&&!name.startsWith('.'))symlinkSync(realpathSync(join(donor,name)),join(nm,name))
 const brandVersion=plan.productSource.dependencies['@pair/brand']
 assert.equal(realpathSync(brand),brand);assert.equal(json(join(brand,'package.json')).name,'@pair/brand');assert.equal(json(join(brand,'package.json')).version,brandVersion)
 assert(!existsSync(join(brand,'assets/connectors')),'retired brand connector owner')
 for(const file of ['lib/index.js','lib/client.js','package.json'])assert(lstatSync(join(brand,file)).isFile()&&realpathSync(join(brand,file))===join(brand,file))
 symlinkSync(brand,join(nm,'@pair/brand'))
 symlinkSync(realpathSync(join(donor,'@pair/workflow-history')),join(nm,'@pair/workflow-history'))
 const sourceRoot=fileURLToPath(new URL('../../',import.meta.url))
 for(const name of ['agent-factory','session-metadata']) {
  const p=join(nm,'@pair',name);mkdirSync(p)
  const source=name==='agent-factory'?join(sourceRoot,'packages/agent-factory/factory/package.json'):join(sourceRoot,'packages/host-integration/session-metadata/package.json')
  const descriptor=json(source);if(name==='agent-factory')descriptor.version='0.1.0-alpha.3'
  writeFileSync(join(p,'package.json'),JSON.stringify(descriptor,null,2)+'\n',{flag:'wx'})
  for(const file of name==='agent-factory'?['index.mjs']:['index.mjs','product-persistence.mjs','product-domain.mjs'])symlinkSync(realpathSync(join(stage,name==='agent-factory'?'factory-v5-final':'native',file)),join(p,file))
 }
 symlinkSync(realpathSync(join(stage,'node_modules/@pair/session-authority')),join(nm,'@pair/session-authority'))
 const original=json(join(upstream,'apps/cli/package.json'))
 const actual={...original,name:plan.productSource.name,version:plan.productSource.version,private:true,dependencies:{...original.dependencies}}
 for(const name of modelsSeedOrder)assert(!Object.hasOwn(actual.dependencies,name),'installation-owned business package '+name)
 assert(!Object.hasOwn(actual.dependencies,'@pair/llm-provider'))
 for(const name of ['@pair/agent-factory','@pair/session-authority','@pair/session-metadata','@pair/brand'])actual.dependencies[name]=plan.productSource.dependencies[name]
 // Preserve the complete native build dependency graph, not only PAIR's
 // supplemental product manifest (which intentionally lists PAIR additions).
 // The original exact native brand version is retained, never relabelled.
 writeFileSync(anchor,JSON.stringify(actual,null,2)+'\n',{flag:'wx'})
 return Object.freeze({anchor,documentRuntime:Object.freeze(roster),scope:'local-source-no-release'})
}

/** Existing native application-owned profile interface, not a second launcher or
 * runtime. The source caller supplies the same resolved profile and owned pnpm
 * as the ordinary native CLI, including its real title/approval/tool owners. */
export async function resolveIntegratedCanonicalProfile({root,anchor,upstream}){
 assert.equal(process.env.DSH_HOME,join(root,'dsh'));assert.equal(process.env.HOME,join(root,'home'))
 assert.equal(realpathSync(anchor),anchor)
 const req=createRequire(join(upstream,'apps/cli/package.json'))
 const native=await import(pathToFileURL(req.resolve('@deepseek-ai/dsh-app-boot')).href)
 const profile=native.loadProfileDirectory('dsh',join(root,'dsh/profiles/web'),anchor)
 const resolution=await native.createRuntimeResolution({installAnchor:anchor,home:process.env.DSH_HOME,profile})
 for(const name of modelsSeedOrder){assert(resolution.localPackageNames.includes(name));assert(!resolution.entries.some(e=>e.name===name&&e.scope==='installation'),name)}
 return {profile,installAnchor:anchor}
}

/** Source compiler output resolution, not a runtime plugin manager. Use the
 * same native module graph in explicit product-source startup and in its
 * local qualification. Provider/Models remain actual profile-owned packages. */
export async function installIntegratedNativeSourceResolution({members,upstream,peerPackageRoots}){
 const {registerHooks}=await import('node:module')
 const peerRequire=createRequire(join(upstream,'packages/llm/llm-pi-ai/package.json')),gatewayRequire=createRequire(join(upstream,'packages/api/gateway/package.json'))
 assert(!Object.hasOwn(members,'@pair/llm-provider-canonical/native-dsh'))
 for(const [name,url] of Object.entries(members)){assert(name.startsWith('@pair/')||name.startsWith('@deepseek-ai/'));assert(url.startsWith('file:///'))}
 const hits=new Set()
 const hook=registerHooks({resolve(specifier,context,next){
  if(Object.hasOwn(members,specifier)){hits.add(specifier);return {url:members[specifier],shortCircuit:true}}
  if((specifier.startsWith('@deepseek-ai/')||specifier==='zod')&&peerPackageRoots.some(root=>context.parentURL?.startsWith(root))){
   const resolver=specifier.startsWith('@deepseek-ai/dsh-typert-protocol')?gatewayRequire:peerRequire
   return {url:pathToFileURL(resolver.resolve(specifier)).href,shortCircuit:true}
  }
  return next(specifier,context)
 }})
 return {hits,close:()=>hook.deregister()}
}
const brandSourceMembers=anchor=>{
 const req=createRequire(anchor),pkg=req.resolve('@pair/brand/package.json')
 assert.equal(json(pkg).version,json(anchor).dependencies['@pair/brand']);assert.equal(json(pkg).name,'@pair/brand')
 return [pkg,req.resolve('@pair/brand'),req.resolve('@pair/brand/client')]
}
export async function recordIntegratedSourceLaunch({work,root,anchor,upstream,cli,members,peerPackageRoots}){
 const {fileURLToPath}=await import('node:url'),sha=b=>createHash('sha256').update(b).digest('hex')
 assert.equal(root,join(work,'profile'));assert.equal(anchor,join(work,'product/upstream/apps/cli/package.json'))
 const pins=Object.fromEntries([...new Set([cli,anchor,...Object.values(members).map(fileURLToPath),...brandSourceMembers(anchor),...integratedCanonicalSourceLayers(root)])].map(path=>[path,sha(readFileSync(path))]))
 const plan={kind:'pair-canonical-mac-source-only',root,anchor,upstream,cli,members,peerPackageRoots,pins}
 const path=join(root,'canonical-source-launch.json')
 writeFileSync(path,JSON.stringify(plan,null,2)+'\n',{flag:'wx',mode:0o600})
 return plan
}
export async function launchIntegratedCanonicalSource({root,anchor,upstream,cli,extraLayers=[],port='0',open=false,onOwnedProfile,ownedUpdateQualification}){
 const {ownedPackageManager}=await import('./owned-package-manager.mjs')
 const resolvedProfile=await resolveIntegratedCanonicalProfile({root,anchor,upstream})
 const packageManager=await ownedPackageManager({upstream})
 assert.equal(process.platform,'darwin');assert(/^\d{1,5}$/.test(port)&&Number(port)<=65535)
 process.argv=[process.execPath,cli,'--profile','web',...[...integratedCanonicalSourceLayers(root),...extraLayers].flatMap(path=>['--patch',path]),'--host','127.0.0.1','--port',port,...open?[]:['--no-open']]
 const {runCli}=await import(pathToFileURL(cli).href)
 // No default profile-stop activation. The installation-owned qualification
 // path uses the existing native root participant and inherited IPC channel.
 assert(!(onOwnedProfile&&ownedUpdateQualification),'One original profile lifecycle callback required')
 if(ownedUpdateQualification){
  const {ownedUpdateProfileHook}=await import('../../distribution/enterprise-update/owned-profile-hook.mjs')
  const {resolveNativeProfileUpdateParticipant}=await import('../../distribution/enterprise-update/native-admission.mjs')
  const {catalogRoot,catalogManifestSha256,binding,releaseInheritedSupervisor,deadlineMs,qualificationOnly}=ownedUpdateQualification
  assert.equal(qualificationOnly,true)
  const scope=await prepareCanonicalRootQualificationScope({work:dirname(root),catalogRoot,catalogManifestSha256,extraLayers})
  assert.equal(binding.manifestSha256,scope.manifestSha256)
  const hook=ownedUpdateProfileHook(process,{binding,releaseInheritedSupervisor,deadlineMs,qualificationOnly,resolveParticipant:(ctx,binding)=>resolveNativeProfileUpdateParticipant(ctx,binding,scope)})
  onOwnedProfile=(ctx,shutdown)=>{scope.bind(ctx);hook(ctx,shutdown)}
 }
 return runCli({packageManager,resolvedProfile,...onOwnedProfile?{onOwnedProfile}:{}})
}
/** Ordinary native compiled package source, deliberately separate from the
 * historical member-resolved qualification profile. Resolve using the original
 * bundle package's own dependency graph, never alternate file URL hooks. */
function normalSourceMembers({work,root,upstream,anchor,cli},versions=canonicalProductVersions){
 assert.equal(root,join(work,'profile'));assert.equal(upstream,join(work,'upstream'))
 assert.equal(anchor,join(upstream,'apps/cli/package.json'));assert.equal(cli,join(upstream,'apps/cli/lib/bin.js'))
 // Bind the actual ordinary CLI chunk closure, not only its thin bin.js
 // trampoline. The native generated-root implementation lives in that closure.
 const cliLib=join(upstream,'apps/cli/lib'),cliProgram=readdirSync(cliLib,{withFileTypes:true}).filter(e=>e.name.endsWith('.js')).map(e=>{assert(e.isFile()&&!e.isSymbolicLink());return join(cliLib,e.name)}).sort()
 assert(cliProgram.includes(cli)&&cliProgram.includes(join(cliLib,'profile-boot.js')))
 const members=[...cliProgram,anchor,...brandSourceMembers(anchor),...integratedCanonicalSourceLayers(root),...canonicalUpdateNativePackageMembers({upstream})]
 const store=createRequire(join(upstream,'packages/core/session-store/package.json'))
 const owner=store.resolve('@pair/session-authority/owner')
 members.push(owner,store.resolve('@pair/session-authority/body'),join(dirname(owner),'receipt.mjs'),createRequire(join(upstream,'.pair-host-core/session-metadata/package.json')).resolve('@deepseek-ai/dsh-session-persistence-jsonl'))
 for(const [seat,rows] of Object.entries(canonicalNativeSeatRoster)){
  const bundle=join(upstream,'packages/bundle',seat==='web'?'web-app':seat),manifest=join(bundle,'package.json'),req=createRequire(manifest)
  members.push(manifest,join(bundle,'cordis.patch.yml'))
  for(const specifier of Object.values(rows)){
   const path=req.resolve(specifier);assert(path.startsWith(upstream+'/')&&realpathSync(path)===path,'ordinary native package identity required')
   members.push(path)
   if(specifier.startsWith('@deepseek-ai/dsh-client-')||specifier==='@deepseek-ai/dsh-api-session-controller')members.push(req.resolve(specifier+'/client'))
  }
 }
 const profile=join(root,'dsh/profiles/web'),manifest=join(profile,'package.json'),p=json(manifest)
 assert.deepEqual(p.dsh.profile.bundles.slice(0,2),oldBundles)
 assert.deepEqual([...p.dsh.profile.bundles.slice(2)].sort(),[...modelsSeedOrder].sort())
 members.push(manifest)
 assert.deepEqual(Object.keys(p.dependencies??{}).sort(),[...modelsSeedOrder].sort())
 for(const name of modelsSeedOrder){
  const pkg=realpathSync(join(profile,'node_modules',name,'package.json'));assert(pkg.startsWith(profile+'/node_modules/'))
  const declared=json(pkg);assert.equal(declared.name,name);assert.equal(declared.version,versions[name]);members.push(pkg)
  const req=createRequire(pkg)
  // Same actual Loader entry and native client symbols; not another package resolver.
  if(name==='@pair/llm-provider-canonical'){
   assert(declared.exports?.['./native-dsh'],'canonical Provider native entry missing')
   members.push(req.resolve(name+'/native-dsh'))
  }else members.push(req.resolve(name))
  if(declared.exports?.['./client'])members.push(req.resolve(name+'/client'))
  const bundle=declared.dsh?.bundle?.patch
  assert(bundle)
  for(const path of Array.isArray(bundle)?bundle:[bundle])members.push(join(dirname(pkg),path))
 }
 for(const member of members){assert(isAbsolute(member)&&realpathSync(member)===member);assert(lstatSync(member).isFile())}
 return [...new Set(members)]
}
export async function recordNormalCanonicalSourceLaunch({work,previousReady}){
 assert.equal(process.platform,'darwin');assert.equal(realpathSync(work),work)
 const root=join(work,'profile'),upstream=join(work,'upstream'),anchor=join(upstream,'apps/cli/package.json'),cli=join(upstream,'apps/cli/lib/bin.js')
 const sourceRoot=fileURLToPath(new URL('../../',import.meta.url))
 const sourceCommit=execFileSync('git',['-C',sourceRoot,'rev-parse','HEAD'],{encoding:'utf8'}).trim()
 assert(/^[a-f0-9]{40}$/.test(sourceCommit));assert.equal(execFileSync('git',['-C',sourceRoot,'status','--porcelain'],{encoding:'utf8'}).trim(),'','exact clean current native source required')
 const plan={kind:'pair-canonical-native-package-source',sourceCommit,work,root,upstream,anchor,cli}
 const sha=b=>createHash('sha256').update(b).digest('hex')
 if(previousReady){
  const lineage=verifyCanonicalPreviousReady({stateRoot:join(root,'.enterprise-update-qualification'),previousReady,requireCurrent:true})
  assert.equal(canonicalPriorProfileStamp({profileDir:join(root,'dsh/profiles/web'),home:join(root,'dsh')}),lineage.profileStamp)
  plan.previousReady=previousReady
 }
 const versions=previousReady?{...canonicalProductVersions,[canonicalMeetingNext.id]:canonicalMeetingNext.prior.version}:canonicalProductVersions
 plan.pins=Object.fromEntries(normalSourceMembers(plan,versions).map(path=>[path,sha(readFileSync(path))]))
 writeFileSync(join(root,'canonical-source-launch.json'),JSON.stringify(plan,null,2)+'\n',{flag:'wx',mode:0o600})
 return plan
}
const digest=b=>createHash('sha256').update(b).digest('hex')
const hex=x=>typeof x==='string'&&/^[a-f0-9]{64}$/.test(x)
function ordinaryFileWitness(path,optional=false,program=false,observeBytes){
 let st
 try{st=lstatSync(path,{bigint:true})}catch(e){if(optional&&e?.code==='ENOENT')return null;throw e}
 assert(st.isFile()&&!st.isSymbolicLink()&&(program?st.nlink>=1n:st.nlink===1n)&&realpathSync(path)===path,'physical canonical source binding required')
 const same=value=>['dev','ino','size','mtimeNs','ctimeNs','mode','nlink'].every(k=>st[k]===value[k])
 const fd=openSync(path,constants.O_RDONLY|constants.O_NOFOLLOW)
 try{
  assert(same(fstatSync(fd,{bigint:true})),'canonical source binding changed before read')
  const bytes=readFileSync(fd)
  assert(BigInt(bytes.length)===st.size&&same(fstatSync(fd,{bigint:true}))&&same(lstatSync(path,{bigint:true}))&&realpathSync(path)===path,'canonical source binding changed')
  if(observeBytes){observeBytes(bytes);assert(same(fstatSync(fd,{bigint:true}))&&same(lstatSync(path,{bigint:true}))&&realpathSync(path)===path,'canonical source binding changed during validation')}
  return {sha256:digest(bytes),dev:String(st.dev),ino:String(st.ino),size:String(st.size),mtimeNs:String(st.mtimeNs),ctimeNs:String(st.ctimeNs),mode:String(st.mode),nlink:String(st.nlink)}
 }finally{closeSync(fd)}
}
function ordinaryFilePin(path,optional=false,program=false){return ordinaryFileWitness(path,optional,program)?.sha256??null}
function readNormalSourcePlan(work){
 assert.equal(process.platform,'darwin');assert.equal(realpathSync(work),work)
 const path=join(work,'profile/canonical-source-launch.json'),pin=ordinaryFilePin(path),plan=json(path)
 assert.equal(plan.kind,'pair-canonical-native-package-source');assert.equal(plan.work,work)
 assert(/^[a-f0-9]{40}$/.test(plan.sourceCommit));assert.equal(plan.root,join(work,'profile'))
 if(plan.previousReady)verifyCanonicalPreviousReady({stateRoot:join(plan.root,'.enterprise-update-qualification'),previousReady:plan.previousReady})
 const versions=plan.previousReady?{...canonicalProductVersions,[canonicalMeetingNext.id]:canonicalMeetingNext.prior.version}:canonicalProductVersions
 const needed=normalSourceMembers(plan,versions);assert.deepEqual(Object.keys(plan.pins).sort(),needed.sort())
 for(const member of needed)assert.equal(ordinaryFilePin(member,false,isProgramMember(plan,member)),plan.pins[member],'unverified current native source member '+member)
 assert.equal(ordinaryFilePin(path),pin,'canonical source plan changed')
 return {plan,path,pin}
}
function physicalChild(root,path){
 const r=relative(root,path)
 return r&&!isAbsolute(r)&&r!=='..'&&!r.startsWith('..'+sep)
}
// Same shared verified immutable program-member rule: pnpm may hardlink
// program bytes; profile metadata, user paths and overlays never qualify here.
function isProgramMember(plan,path){return physicalChild(plan.upstream,path)||physicalChild(join(plan.root,'dsh/profiles/web/node_modules'),path)}
/** Exact admission-time profile metadata, not session or user document content.
 * Parent and actual child use this same function after native startup and
 * before irreversible work. An absent optional file is explicitly bound. */
function canonicalProfileWitness({profileDir,home},observePatch){
 const dirWitness=path=>{assert.equal(realpathSync(path),path);const st=lstatSync(path,{bigint:true});assert(st.isDirectory()&&!st.isSymbolicLink());return {dev:String(st.dev),ino:String(st.ino)}}
 const roots=[dirWitness(profileDir),dirWitness(home)]
 const files=['package.json','pnpm-lock.yaml','cordis.yml','cordis.patch.yml',modelsSeedJournal,standardSeedJournal].map((name,i)=>[name,ordinaryFileWitness(join(profileDir,name),i>=3,false,name==='cordis.patch.yml'?observePatch:undefined)])
 files.push(['home/cordis.patch.yml',ordinaryFileWitness(join(home,'cordis.patch.yml'),true)])
 return {roots,files}
}
export function canonicalPriorProfileStamp({profileDir,home}){
 return digest(JSON.stringify(canonicalProfileWitness({profileDir,home})))
}
/** Only the actual normal product's single first-use acknowledgement may
 * be present in a current source qualification root. It does not install,
 * disable, inject, or configure any other native owner. */
export function assertCanonicalQualificationProfilePatches(patches){
 assert(Array.isArray(patches),'unqualified user profile patch')
 if(patches.length===0)return
 assert.deepEqual(patches,[{id:WELCOME_NOTICE_SETTINGS_NAMESPACE,name:'@deepseek-ai/dsh-client-ui-settings-general',config:{[WELCOME_NOTICE_ACK_FIELD]:WELCOME_NOTICE_VERSION}}],'unqualified user profile patch')
}
/** A current installed source owner may change only the existing native
 * display-language preference. The original stopped receipt remains an
 * immutable historical fact; this is not a stopped-profile authorization. */
export function assertCanonicalInstalledPreferencePatches(patches){
 const welcome={id:WELCOME_NOTICE_SETTINGS_NAMESPACE,name:'@deepseek-ai/dsh-client-ui-settings-general',config:{[WELCOME_NOTICE_ACK_FIELD]:WELCOME_NOTICE_VERSION}}
 assert(Array.isArray(patches)&&(patches.length===1||patches.length===2),'unqualified installed preference patch')
 assert.deepEqual(patches[0],welcome)
 if(patches.length===2){
  const preference=patches[1]?.config?.preference
  assert(['en','zh'].includes(preference),'unqualified installed locale preference')
  assert.deepEqual(patches[1],{id:'locale',name:'@deepseek-ai/dsh-client-locale',config:{preference}})
 }
}
/** Same original native Include parser, inert expression nodes, exact safe
 * row grammar, and stable physical reads. Only the permitted current patch
 * file is excluded from the current immutable owner witness; original full
 * profile stamp is still returned unchanged in semantics for stopped use. */
export async function createCanonicalInstalledPreferenceWitness({profileDir,home,anchor}){
 assert(process.platform==='darwin'&&process.env.PAIR_M31_CANONICAL_STATUS_QUALIFICATION==='1'&&profileDir===join(home,'profiles/web')&&realpathSync(anchor)===anchor)
 const req=createRequire(createRequire(anchor).resolve('@deepseek-ai/dsh-app-boot'))
 const {parseEntryYaml}=await import(pathToFileURL(req.resolve('@deepseek-ai/cordis-plugin-include')).href)
 return ()=>{
  let patches
  const witness=canonicalProfileWitness({profileDir,home},bytes=>{assert(bytes.length<=65536);patches=parseEntryYaml(new TextDecoder('utf-8',{fatal:true}).decode(bytes));assertCanonicalInstalledPreferencePatches(patches)})
  assertCanonicalInstalledPreferencePatches(patches)
  const files=Object.fromEntries(witness.files)
  // Exact generated native empty root and hoisted workspace config, as
  // observed in the original M30 approved physical profile. This source-only
  // six-cohort fixture has no seed journal or home patch; unknown layers fail.
  assert.equal(files['cordis.yml']?.sha256,'c300dcf2ebc5f02062d6591268d29d3db6fe45e0cb138f5467276fe2ba06076e')
  assert.equal(files[modelsSeedJournal],null);assert.equal(files[standardSeedJournal],null);assert.equal(files['home/cordis.patch.yml'],null)
  const workspace=ordinaryFileWitness(join(profileDir,'pnpm-workspace.yaml'))
  assert.equal(workspace.sha256,'ae7c5b68e2f157528e62885804e69e88583897b775e03c86fcbe52feaf498aba')
  return Object.freeze({profileStamp:digest(JSON.stringify(witness)),immutableInstalledStamp:digest(JSON.stringify({roots:witness.roots,files:[...witness.files.filter(([name])=>name!=='cordis.patch.yml'),['pnpm-workspace.yaml',workspace]]}))})
 }
}

/** The one existing native update qualification panel, not a product plugin.
 * The entry and its previously compiled client are the already reviewed
 * package, pinned alongside the exact current original host program. */
function canonicalQualificationPanelPackage(plan,sourceRoot){
 const packageDir=join(plan.root,'m27-native-panel'),entry=join(packageDir,'index.mjs'),sourcePanel=join(sourceRoot,'distribution/enterprise-update/native-panel')
 const expectedEntry=Buffer.from('export {inject,apply} from '+JSON.stringify(pathToFileURL(join(sourcePanel,'index.mjs')).href)+';\n')
 assert(readFileSync(entry).equals(expectedEntry));assert(readFileSync(join(packageDir,'package.json')).equals(readFileSync(join(sourcePanel,'package.json'))))
 for(const path of [entry,join(packageDir,'package.json'),join(packageDir,'lib/client.js')])ordinaryFileWitness(path,false,true)
 return {packageDir,entry,sourcePanel}
}
function canonicalQualificationPanelPins(plan,rows){
 const matches=rows.filter(r=>r.id==='pair-enterprise-update-qualification')
 if(!matches.length)return []
 assert.equal(matches.length,1)
 const packageDir=join(plan.root,'m27-native-panel'),entry=join(packageDir,'index.mjs')
 // The original native patch composer canonicalizes an absolute entry
 // into its exact escaped file URL. Require that one spelling.
 assert.equal(matches[0].name,pathToFileURL(entry).href);assert.equal(matches[0].disabled,false)
 const sourceRoot=realpathSync(fileURLToPath(new URL('../../',import.meta.url)))
 assert.equal(execFileSync('git',['-C',sourceRoot,'rev-parse','HEAD'],{encoding:'utf8'}).trim(),plan.sourceCommit)
 assert.equal(execFileSync('git',['-C',sourceRoot,'status','--porcelain'],{encoding:'utf8'}).trim(),'','exact current native qualification source required')
 const {sourcePanel}=canonicalQualificationPanelPackage(plan,sourceRoot)
 const successor=!!plan.previousReady
 assert.equal(ordinaryFilePin(join(packageDir,'lib/client.js'),false,true),successor?'42e329b6566b107f45e8e0bc9cf64b9e36c997e102d2e3312d86dfd643525366':'0c76571323def7d56a35e759b82c0bda1fd61f0bf3c4e84243167024548ed6ec','qualified native panel client changed')
 const retainedClientSources={'src/client/index.ts':successor?'5a10aac561bcd8daea801a52e1670fb2bb2df933e5db32b1989f96601b999d45':'f2fdd3a7216f832ab80b8dfec83f978e46af7d62ab2f1246eaa87077635ee745','src/client/panel.module.css':'4b0a2ac9a033a55de73e94fe6cb88e1a9d5e7e99527e88044badeace564069a7','src/client/update-source.ts':successor?'452e77166a4532a1f6f91210172daaa2679eb7c748e34b967fc85b599f902988':'2d1bf66bad6b78b1ea2b631bf629f296fdbb729fe20062300d15f2cc276f5e59'}
 for(const [rel,pin] of Object.entries(retainedClientSources))assert.equal(ordinaryFilePin(join(sourcePanel,rel),false,true),pin,'retained native panel client source changed')
 const original=['distribution/enterprise-update/native-panel/index.mjs','distribution/enterprise-update/native-panel/package.json','distribution/enterprise-update/update-panel-controller.mjs','distribution/enterprise-update/planned-client-handoff.mjs','distribution/enterprise-update/native-admission.mjs','distribution/enterprise-update/release-contract.mjs','distribution/enterprise-update/local-source.mjs','distribution/enterprise-update/startup-update.mjs','distribution/enterprise-update/intent-journal.mjs','distribution/enterprise-update/owned-profile-hook.mjs','distribution/windows/pair-carrier.mjs','apps/pair-web/standard-profile-seeds.mjs','apps/pair-web/standard-archive-roster.mjs',...(successor?['apps/pair-web/canonical-source-profile.mjs','apps/pair-web/canonical-product-cohort.mjs']:[])].map(rel=>join(sourceRoot,rel))
 return [...original,...Object.keys(retainedClientSources).map(rel=>join(sourcePanel,rel)),entry,join(packageDir,'package.json'),join(packageDir,'lib/client.js')].sort().map(path=>[path,ordinaryFileWitness(path,false,true)])
}

/** One isolated source-launch evidence value, not permission to stop. It is
 * built from the actual clean prepared source, approved six-component catalog
 * and native selected installed owners. No UI or custom plug-in can mint it. */
export async function prepareCanonicalRootQualificationScope({work,catalogRoot,catalogManifestSha256,extraLayers=[]}){
 const {plan,path:planPath,pin:launchPlanSha256}=readNormalSourcePlan(work)
 assert.equal(process.env.HOME,join(plan.root,'home'));assert.equal(process.env.DSH_HOME,join(plan.root,'dsh'))
 assert.equal(realpathSync(catalogRoot),catalogRoot);assert(physicalChild(work,catalogRoot)&&hex(catalogManifestSha256))
 const catalogPath=join(catalogRoot,'pair-runtime-prototype.json')
 assert.equal(ordinaryFilePin(catalogPath),catalogManifestSha256)
 const outer=json(catalogPath)
 const priorLineage=plan.previousReady?verifyCanonicalPreviousReady({stateRoot:join(plan.root,'.enterprise-update-qualification'),previousReady:plan.previousReady}):undefined
 if(priorLineage){assert.equal(catalogManifestSha256,priorLineage.selectedCatalogManifestSha256);assert(/^[a-f0-9]{40}$/.test(outer.pair))}
 else assert.equal(outer.pair,plan.sourceCommit)
 assert.equal(outer.platform,'darwin');assert.equal(outer.arch,'arm64');assert.equal(outer.node,'24.22.3')
 assert.equal(outer.releaseQualified,false);assert.equal(outer.productionActivation,false)
 const descriptor=outer.profileStandardBundles
 assert.equal(descriptor?.schema,2);assert.equal(descriptor.catalog,'pair-standard-seeds/catalog.json')
 canonicalStandardProfileInventory(descriptor,'darwin-arm64',priorLineage?canonicalMeetingNext.prior:undefined)
 if(priorLineage)assert.deepEqual(descriptor.packages.map(r=>({id:r.name,version:r.version,bytes:r.bytes,archiveSha256:r.sha256,memberRosterSha256:r.memberRosterSha256})),priorLineage.rows)
 const verified=verifyStandardSeedArchives({runtimeRoot:catalogRoot,outerManifest:outer,platform:'darwin-arm64',schema:2})
 assert.equal(verified.catalogSha256,descriptor.catalogSha256)
 assert.deepEqual(verified.modelsPair,descriptor.modelsPair)
 assert.deepEqual(verified.packages.map(r=>r.name),modelsSeedOrder)
 assert.deepEqual(descriptor.packages.map(r=>r.name),modelsSeedOrder)
 for(const [i,row] of verified.packages.entries())for(const key of ['name','version','archive','bytes','sha256','memberRoster','memberRosterSha256','memberCount'])assert.equal(descriptor.packages[i][key],row[key],'exact current six descriptor mismatch')
 const expectedProfileDir=join(plan.root,'dsh/profiles/web'),expectedProfilePatch=join(expectedProfileDir,'cordis.patch.yml')
 const profilePatchWitness=ordinaryFileWitness(expectedProfilePatch,true)
 const {profile}=await resolveIntegratedCanonicalProfile(plan)
 assert.equal(profile.dir,expectedProfileDir);assert.equal(profile.patchPath,expectedProfilePatch)
 assert.deepEqual(profile.skippedBundles,[]);assertCanonicalQualificationProfilePatches(profile.patches)
 assert.deepEqual(ordinaryFileWitness(profile.patchPath,true),profilePatchWitness,'profile patch changed during native resolution')
 assert.equal(ordinaryFilePin(join(plan.root,'dsh/cordis.patch.yml'),true),null,'unqualified home patch')
 const manifest=json(join(profile.dir,'package.json')),startedBundles=Object.freeze(profile.layers.map(l=>l.packageName))
 assert.deepEqual(startedBundles,manifest.dsh.profile.bundles)
 assert.deepEqual(startedBundles.slice(0,2),oldBundles)
 assert.deepEqual([...startedBundles.slice(2)].sort(),[...modelsSeedOrder].sort())
 assert.deepEqual(Object.keys(manifest.dependencies).sort(),[...modelsSeedOrder].sort())
 const layerPins=[]
 for(const layer of profile.layers){
  const packageDir=realpathSync(layer.packageDir)
  if(oldBundles.includes(layer.packageName)){
   const expected=join(plan.upstream,'packages/bundle',layer.packageName===oldBundles[0]?'base':'web-app')
   assert.equal(packageDir,expected)
  }else{
   const row=verified.packages.find(r=>r.name===layer.packageName);assert(row&&row.version===(priorLineage&&row.name===canonicalMeetingNext.id?canonicalMeetingNext.prior.version:canonicalProductVersions[row.name]))
   assert.equal(packageDir,realpathSync(join(profile.dir,'node_modules',row.name)))
   await verifyInstalledStandardPackage({packageDir,profileDir:profile.dir,roster:row.roster,expectedName:row.name,expectedVersion:row.version,expectedArchiveSha256:row.sha256})
  }
  // Native original bundle resolver spells the installed base/web workspace
  // alias lexically. Bind both its declared member spelling and exact physical
  // destination; do not admit a new alias or patched foreign path.
  layerPins.push([layer.packageName,packageDir,layer.packageDir,ordinaryFilePin(join(packageDir,'package.json'),false,true),
   layer.patchPaths.map(p=>{const rel=relative(layer.packageDir,p),actual=realpathSync(p);assert(rel&&!isAbsolute(rel)&&rel!=='..'&&!rel.startsWith('..'+sep));assert(actual===join(packageDir,rel)&&physicalChild(packageDir,actual));return [p,actual,ordinaryFilePin(actual,false,true)]})])
 }
 // Only the actual launch-owned layers; extra qualification overlays must
 // be fresh physical files under this isolated profile, not arbitrary user paths.
 assert(Array.isArray(extraLayers)&&new Set(extraLayers).size===extraLayers.length)
 const overlayPaths=Object.freeze([...integratedCanonicalSourceLayers(plan.root),...extraLayers])
 assert.equal(new Set(overlayPaths).size,overlayPaths.length)
 for(const p of extraLayers)assert(physicalChild(plan.root,p)&&p.endsWith('.patch.yml')&&realpathSync(p)===p)
 const overlayPins=overlayPaths.map(p=>[p,ordinaryFilePin(p)])
 const req=createRequire(plan.anchor),native=await import(pathToFileURL(req.resolve('@deepseek-ai/dsh-app-boot')).href)
 const context={name:'web',dir:profile.dir,patchPath:profile.patchPath,installAnchor:plan.anchor,home:join(plan.root,'dsh'),startedBundles,overlayPaths,telemetryDisabledEnv:process.env.DSH_TELEMETRY_DISABLED,telemetryModeEnv:process.env.DSH_TELEMETRY_MODE}
 const configuredEntryRoster=Object.freeze(native.composeEntries([native.readProfilePatches('dsh',context,profile)]).map(row=>Object.freeze({id:row.id??null,name:row.name??null,disabled:row.disabled===true})))
 const panelPins=canonicalQualificationPanelPins(plan,configuredEntryRoster)
 const manifestSha256=digest(JSON.stringify({schema:'pair-canonical-root-source-binding/v1',sourceCommit:plan.sourceCommit,launchPlanSha256,catalogManifestSha256,catalogSha256:verified.catalogSha256,startedBundles,layerPins,overlayPins,profilePatchWitness,panelPins,configuredEntryRoster}))
 const originalSymbol=Symbol.for('cordis.original'),original=x=>x?.[originalSymbol]??x
 const contextMatches=ctx=>{const actual=original(ctx?.get('profileContext'));return actual&&actual.name===context.name&&actual.dir===context.dir&&actual.patchPath===context.patchPath&&actual.installAnchor===context.installAnchor&&actual.home===context.home&&actual.telemetryDisabledEnv===context.telemetryDisabledEnv&&actual.telemetryModeEnv===context.telemetryModeEnv&&JSON.stringify(actual.startedBundles)===JSON.stringify(startedBundles)&&JSON.stringify(actual.overlayPaths)===JSON.stringify(overlayPaths)}
 let adopted
 const scope={kind:'pair-canonical-mac-root-qualification',profileDir:profile.dir,manifestSha256,configuredEntryRoster,
  priorProfileStamp:()=>canonicalPriorProfileStamp({profileDir:profile.dir,home:context.home}),
  bind(ctx){
   assert(!adopted&&original(ctx.fiber).uid===0&&contextMatches(ctx),'native original profile scope mismatch')
   adopted={ctx:original(ctx),profile:original(ctx.get('profileContext')),loader:original(ctx.get('loader')),fiber:original(ctx.fiber),priorProfileStamp:scope.priorProfileStamp()}
   assert(adopted.profile&&adopted.loader)
  },
  verify(ctx,binding){
   try{
    if(!adopted||original(ctx)!==adopted.ctx||original(ctx.fiber)!==adopted.fiber||adopted.fiber.uid!==0||original(ctx.get('profileContext'))!==adopted.profile||original(ctx.get('loader'))!==adopted.loader||!contextMatches(ctx)||binding.manifestSha256!==manifestSha256||binding.priorProfileStamp!==adopted.priorProfileStamp||binding.priorProfileStamp!==scope.priorProfileStamp())return false
    if(ordinaryFilePin(planPath)!==launchPlanSha256||ordinaryFilePin(catalogPath)!==catalogManifestSha256)return false
    for(const [file,pin] of Object.entries(plan.pins))if(ordinaryFilePin(file,false,isProgramMember(plan,file))!==pin)return false
    for(const [name,dir,lexical,pin,patches] of layerPins){
     if(realpathSync(lexical)!==dir)return false
     if(!oldBundles.includes(name)&&realpathSync(join(profile.dir,'node_modules',name))!==dir)return false
     if(ordinaryFilePin(join(dir,'package.json'),false,true)!==pin)return false
     for(const [file,physical,pin] of patches)if(realpathSync(file)!==physical||ordinaryFilePin(physical,false,true)!==pin)return false
    }
    for(const [file,pin] of overlayPins)if(ordinaryFilePin(file)!==pin)return false
    for(const [file,witness] of panelPins)assert.deepEqual(ordinaryFileWitness(file,false,true),witness)
    // The launch source admits only the exact prior native acknowledgement,
    // if present. A new physical patch generation cannot acquire authority.
    assert.deepEqual(ordinaryFileWitness(profile.patchPath,true),profilePatchWitness)
    if(ordinaryFilePin(join(context.home,'cordis.patch.yml'),true)!==null)return false
    return true
   }catch{return false}
  }}
 return Object.freeze(scope)
}

/** Read-only exact current six after the original stopped native manager.
 * This qualification admits no mutation, cold launch or production authority.
 * The already selected signed journal is independently checked by the owner
 * before cold launch. The original prior launch marker is never rewritten. */
export async function inspectCanonicalUpdateInstalledSix({work,catalogRoot,catalogManifestSha256,priorCatalogRoot,priorCatalogManifestSha256,qualificationOnly,historicalReady}){
 assert.equal(process.platform+'-'+process.arch,'darwin-arm64')
 assert(qualificationOnly===true&&process.env.PAIR_M28_CANONICAL_INSTALL_QUALIFICATION==='1')
 assert.equal(realpathSync(work),work)
 const root=join(work,'profile'),upstream=join(work,'upstream'),anchor=join(upstream,'apps/cli/package.json'),cli=join(upstream,'apps/cli/lib/bin.js'),planPath=join(root,'canonical-source-launch.json')
 assert.equal(process.env.HOME,join(root,'home'));assert.equal(process.env.DSH_HOME,join(root,'dsh'))
 const originalMarker=ordinaryFileWitness(planPath),plan=json(planPath)
 assert.equal(plan.kind,'pair-canonical-native-package-source');assert.equal(plan.work,work);assert.equal(plan.root,root);assert.equal(plan.upstream,upstream);assert.equal(plan.anchor,anchor);assert.equal(plan.cli,cli)
 const sourceRoot=realpathSync(fileURLToPath(new URL('../../',import.meta.url)))
 const git=(...args)=>execFileSync('git',['-C',sourceRoot,...args],{encoding:'utf8'}).trim()
 const sourceCommit=git('rev-parse','HEAD')
 assert.equal(git('status','--porcelain'),'')
 let historicalSelection
 if(historicalReady){
  // Local source qualification continuity only: the installed native package
  // graph and catalogs remain the original signed owner. A clean verifier-only
  // descendant may read its exact durable terminal journal, never install.
  assert.equal(process.env.PAIR_M29_CANONICAL_RESTART_QUALIFICATION,'1')
  const {input,expectedIntentDigest,phase,proof}=historicalReady
  if(proof){historicalSelection=verifyCanonicalCurrentReady({profileRoot:root,proof}).selection;assert.equal(phase,proof.phase)}
  else{assert(['ready','rolled-back'].includes(phase)&&input.profileRoot===root);historicalSelection=selectColdCanonicalMeetingQualification(input,{expectedIntentDigest,phase})}
  assert.equal(priorCatalogManifestSha256,historicalSelection.priorCatalogManifestSha256)
  assert.equal(catalogManifestSha256,phase==='ready'?historicalSelection.targetCatalogManifestSha256:historicalSelection.priorCatalogManifestSha256)
  if(sourceCommit!==plan.sourceCommit){
   git('merge-base','--is-ancestor',plan.sourceCommit,sourceCommit)
   assert.deepEqual(git('diff','--name-only','--no-renames',plan.sourceCommit,sourceCommit).split('\n').sort(),[
    'apps/pair-web/canonical-source-profile.mjs',
    'docs/pair-web/upstream-to-pair-map.json', // derived ownership report only
    'distribution/enterprise-update/release-contract.mjs',
    'distribution/enterprise-update/release-contract.test.mjs',
    'distribution/enterprise-update/startup-update.mjs',
    ...proof?[
     'distribution/enterprise-update/update-panel-controller.mjs',
     'distribution/enterprise-update/native-panel/index.mjs',
     'distribution/enterprise-update/native-panel/src/client/index.ts',
     'distribution/enterprise-update/native-panel/src/client/update-source.ts',
    ]:[]
   ].sort(),'native historical source qualification requires an exact verifier-only descendant')
  }
 }else assert.equal(sourceCommit,plan.sourceCommit)
 if(historicalReady?.proof){
  const {packageDir,sourcePanel}=canonicalQualificationPanelPackage(plan,sourceRoot)
  assert.equal(ordinaryFilePin(join(packageDir,'lib/client.js'),false,true),'e5b27903ae7256642ce811a34d5010f792178f8fd0e1f8a067c6fc1f0571b93b')
  for(const [rel,pin] of Object.entries({'src/client/index.ts':'c73f1e95763cde5b54f52a4752a98b44c371d1bb413129636839fa0ba64e0a8b','src/client/update-source.ts':'0dd0ae5e3a03ac9a63378246cefed66d89573752952816545cd3137c7db569df','src/client/panel.module.css':'4b0a2ac9a033a55de73e94fe6cb88e1a9d5e7e99527e88044badeace564069a7'}))assert.equal(ordinaryFilePin(join(sourcePanel,rel),false,true),pin)
 }
 const priorLineage=plan.previousReady?verifyCanonicalPreviousReady({stateRoot:join(root,'.enterprise-update-qualification'),previousReady:plan.previousReady}):undefined
 const transition=priorLineage?canonicalMeetingNext:canonicalMeeting
 if(priorLineage)assert.equal(priorCatalogManifestSha256,priorLineage.selectedCatalogManifestSha256)
 const readCatalog=(dir,pin)=>{
  assert(physicalChild(work,dir)&&realpathSync(dir)===dir&&hex(pin))
  const path=join(dir,'pair-runtime-prototype.json');assert.equal(ordinaryFilePin(path),pin)
  const outer=json(path)
  if(priorLineage&&pin===priorCatalogManifestSha256)assert(/^[a-f0-9]{40}$/.test(outer.pair))
  else assert.equal(outer.pair,plan.sourceCommit)
  assert.equal(outer.platform,'darwin');assert.equal(outer.arch,'arm64');assert.equal(outer.node,'24.22.3')
  assert.equal(outer.releaseQualified,false);assert.equal(outer.productionActivation,false)
  const d=outer.profileStandardBundles
  assert.equal(d.schema,2);assert.equal(d.catalog,'pair-standard-seeds/catalog.json')
  const v=verifyStandardSeedArchives({runtimeRoot:dir,outerManifest:outer,platform:'darwin-arm64',schema:2})
  assert.equal(v.catalogSha256,d.catalogSha256);assert.deepEqual(v.modelsPair,d.modelsPair)
  assert.deepEqual(v.packages.map(r=>r.name),modelsSeedOrder);assert.deepEqual(d.packages.map(r=>r.name),modelsSeedOrder)
  for(const [i,r] of v.packages.entries())for(const key of ['name','version','archive','bytes','sha256','memberRoster','memberRosterSha256','memberCount'])assert.equal(r[key],d.packages[i][key])
  assert.equal(ordinaryFilePin(path),pin)
  return {descriptor:d,verified:v}
 }
 const prior=readCatalog(priorCatalogRoot,priorCatalogManifestSha256),selected=readCatalog(catalogRoot,catalogManifestSha256)
 canonicalStandardProfileInventory(prior.descriptor,'darwin-arm64',priorLineage?transition.prior:undefined)
 const rowShape=r=>({id:r.name,version:r.version,bytes:r.bytes,archiveSha256:r.sha256,memberRosterSha256:r.memberRosterSha256})
 if(priorLineage)assert.deepEqual(prior.descriptor.packages.map(rowShape),priorLineage.rows)
 const old=prior.descriptor.packages.find(r=>r.name===transition.id),meeting=selected.descriptor.packages.find(r=>r.name===transition.id)
 assert.deepEqual(rowShape(old),transition.prior)
 const target=meeting.version===transition.target.version
 if(target){
  assert.deepEqual(rowShape(meeting),transition.target)
  assert.notEqual(catalogManifestSha256,priorCatalogManifestSha256)
  assert.deepEqual(selected.descriptor.modelsPair,prior.descriptor.modelsPair)
  assert.deepEqual(meeting,{...old,version:transition.target.version,archive:'pair-standard-seeds/pair-meeting-notes-'+transition.target.version+'.tgz',sha256:transition.target.archiveSha256,memberRosterSha256:transition.target.memberRosterSha256})
  for(const [i,r] of selected.descriptor.packages.entries())if(r.name!==transition.id)assert.deepEqual(r,prior.descriptor.packages[i])
 }else{
  assert.equal(catalogManifestSha256,priorCatalogManifestSha256);assert.deepEqual(selected.descriptor,prior.descriptor)
 }
 const profileDir=join(root,'dsh/profiles/web'),expectedPatch=join(profileDir,'cordis.patch.yml'),home=join(root,'dsh')
 const observeInstalled=historicalReady?.proof?await createCanonicalInstalledPreferenceWitness({profileDir,home,anchor}):undefined
 const installedWitness=observeInstalled?.()
 const {profile}=await resolveIntegratedCanonicalProfile(plan)
 assert.equal(profile.dir,profileDir);assert.equal(profile.patchPath,expectedPatch)
 assert.deepEqual(profile.skippedBundles,[]);(observeInstalled?assertCanonicalInstalledPreferencePatches:assertCanonicalQualificationProfilePatches)(profile.patches)
 assert.equal(ordinaryFilePin(join(root,'dsh/cordis.patch.yml'),true),null)
 const stamp=canonicalPriorProfileStamp({profileDir,home})
 if(observeInstalled)assert.deepEqual(observeInstalled(),installedWitness)
 const manifestPath=join(profileDir,'package.json'),manifest=json(manifestPath),started=profile.layers.map(l=>l.packageName)
 assert.deepEqual(started,manifest.dsh.profile.bundles);assert.deepEqual(started.slice(0,2),oldBundles);assert.deepEqual([...started.slice(2)].sort(),[...modelsSeedOrder].sort())
 assert.deepEqual(Object.keys(manifest.dependencies).sort(),[...modelsSeedOrder].sort())
 for(const layer of profile.layers){
  const packageDir=realpathSync(layer.packageDir)
  if(oldBundles.includes(layer.packageName))assert.equal(packageDir,join(upstream,'packages/bundle',layer.packageName===oldBundles[0]?'base':'web-app'))
  else{
   const row=selected.verified.packages.find(r=>r.name===layer.packageName);assert(row)
   assert.equal(packageDir,realpathSync(join(profileDir,'node_modules',row.name)))
   await verifyInstalledStandardPackage({packageDir,profileDir,roster:row.roster,expectedName:row.name,expectedVersion:row.version,expectedArchiveSha256:row.sha256})
  }
 }
 // Only the exact synthetic Meeting manifest and native profile package
 // metadata may have changed. Its target archive otherwise retains exact
 // prior source bytes. All host program and other selected owners remain pinned.
 const versions={...canonicalProductVersions,[transition.id]:(target?transition.target:transition.prior).version}
 const members=normalSourceMembers(plan,versions),meetingManifest=realpathSync(join(profileDir,'node_modules',transition.id,'package.json'))
 assert.deepEqual([...members].sort(),Object.keys(plan.pins).sort(),'canonical source owner member paths changed')
 for(const p of members){
  const pin=ordinaryFilePin(p,false,isProgramMember(plan,p))
  if(!target||p!==manifestPath&&p!==meetingManifest)assert.equal(pin,plan.pins[p],'canonical source member changed')
 }
 assert.deepEqual(ordinaryFileWitness(planPath),originalMarker)
 assert.equal(ordinaryFilePin(join(catalogRoot,'pair-runtime-prototype.json')),catalogManifestSha256)
 assert.equal(ordinaryFilePin(join(priorCatalogRoot,'pair-runtime-prototype.json')),priorCatalogManifestSha256)
 assert.equal(canonicalPriorProfileStamp({profileDir,home:join(root,'dsh')}),stamp)
 const rows=Object.freeze(selected.verified.packages.map(r=>Object.freeze(rowShape(r))))
 if(historicalSelection){
  assert.deepEqual(rows,historicalSelection.rows)
  if(!observeInstalled)assert.equal(stamp,historicalSelection.selectedProfileStamp)
  else assert.deepEqual(observeInstalled(),installedWitness)
  const metadataStamp=digest(JSON.stringify(['package.json','pnpm-lock.yaml'].map(n=>[n,ordinaryFilePin(join(profileDir,n))])))
  assert.equal(metadataStamp,historicalSelection.selectedMetadataStamp)
  assert.deepEqual(historicalReady.proof?verifyCanonicalCurrentReady({profileRoot:root,proof:historicalReady.proof}).selection:selectColdCanonicalMeetingQualification(historicalReady.input,{expectedIntentDigest:historicalReady.expectedIntentDigest,phase:historicalReady.phase}),historicalSelection)
 }
 return Object.freeze({profileDir,rows,profileStamp:stamp,catalogManifestSha256,...installedWitness?{immutableInstalledStamp:installedWitness.immutableInstalledStamp,historicalProfileStamp:historicalSelection.selectedProfileStamp}:{}})
}

/** Explicit developer source mode. It never migrates an installed profile,
 * runs a qualification fixture or automatically opts into SDK credentials. */
export async function startPreparedIntegratedSource({work,port='0',open=false}){
 const {fileURLToPath}=await import('node:url')
 assert.equal(process.platform,'darwin');assert.equal(realpathSync(work),work)
 const planPath=join(work,'profile/canonical-source-launch.json'),st=lstatSync(planPath);assert(st.isFile()&&!st.isSymbolicLink()&&st.nlink===1)
 const plan=json(planPath)
 if(plan.kind==='pair-canonical-native-package-source'){
  const {plan:verifiedPlan}=readNormalSourcePlan(work)
  assert.equal(process.env.HOME,join(verifiedPlan.root,'home'));assert.equal(process.env.DSH_HOME,join(verifiedPlan.root,'dsh'))
  return launchIntegratedCanonicalSource({...verifiedPlan,port,open})
 }
 assert.equal(plan.kind,'pair-canonical-mac-source-only')
 assert.equal(plan.root,join(work,'profile'));assert.equal(plan.anchor,join(work,'product/upstream/apps/cli/package.json'))
 const needed=[...new Set([plan.cli,plan.anchor,...Object.values(plan.members).map(fileURLToPath),...brandSourceMembers(plan.anchor),...integratedCanonicalSourceLayers(plan.root)])]
 assert.deepEqual(Object.keys(plan.pins).sort(),needed.sort())
 const sha=b=>createHash('sha256').update(b).digest('hex')
 for(const [path,pin] of Object.entries(plan.pins)){assert(isAbsolute(path)&&sha(readFileSync(path))===pin,'unverified native source member '+path)}
 // An explicit prepared-source profile is not the current user's HOME.
 assert.equal(process.env.HOME,join(plan.root,'home'));assert.equal(process.env.DSH_HOME,join(plan.root,'dsh'))
 const resolution=await installIntegratedNativeSourceResolution(plan)
 try{return await launchIntegratedCanonicalSource({...plan,port,open})}finally{resolution.close()}
}
