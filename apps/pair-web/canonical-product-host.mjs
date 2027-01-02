/** Next canonical product source composition, not a release or migration command.
 * Reuse the ordinary RC3 base and SDK profile seats. The stopped-profile
 * activation authority is deliberately not available in this source path. */
import assert from 'node:assert/strict'
import {constants,readFileSync,realpathSync,lstatSync} from 'node:fs'
import {readFile,writeFile,copyFile,lstat,mkdir,realpath} from 'node:fs/promises'
import {existsSync} from 'node:fs'
import {join,dirname,relative,isAbsolute} from 'node:path'
import {fileURLToPath} from 'node:url'
import {createHash} from 'node:crypto'
import {createRequire} from 'node:module'
import {renderRc3StandardProfileSources} from './rc3-standard-profile-sources.mjs'
import {linkDir,linkBuiltNativeDependencies} from './composition.mjs'
import {buildCanonicalFactory} from '../../packages/agent-factory/build-canonical-factory.mjs'
const root=fileURLToPath(new URL('../../',import.meta.url))
const readJson=async p=>JSON.parse(await readFile(p,'utf8'))
const sha=b=>createHash('sha256').update(b).digest('hex')
const hostPackages=Object.freeze({
 'session-authority':['package.json','LICENSE','index.mjs','index.d.mts','body.mjs','body.d.mts','owner.mjs','owner.d.mts','native-publication.d.mts','receipt.mjs','receipt.d.mts','text-policy.mjs','text-policy.d.mts','reconcile-receipts.mjs','reconcile-receipts.d.mts','windows-native.mjs','native-context.mjs','native-context.d.mts','native-system-policy.mjs','native-system-policy.d.mts'],
 'session-metadata':['package.json','LICENSE','index.mjs','index.d.mts','product-persistence.mjs','product-domain.mjs'],
})
// Original Loader row names are the product boundary. Source qualification
// can substitute the compiled implementation at that exact row, not add a
// second owner. Packaging must eventually bind this same roster.
export const canonicalNativeSeatRoster=Object.freeze({
 base:Object.freeze({
  'agent-loop':'@pair/agent-factory',
  session:'@deepseek-ai/dsh-session-store',
  'session-title':'@deepseek-ai/dsh-session-title',
  'session-persistence-jsonl':'@pair/session-metadata/product-persistence',
  'storage-domain':'@pair/session-metadata/product-domain',
  permission:'@deepseek-ai/dsh-permission-presets',
  approval:'@deepseek-ai/dsh-user-approval',
  'typert-gateway':'@deepseek-ai/dsh-api-gateway',
  'plugin-manager':'@deepseek-ai/dsh-plugin-manager',
  'storage-json':'@deepseek-ai/dsh-storage-json',
  hmr:'@deepseek-ai/dsh-hmr',
 }),
 web:Object.freeze({
  webserver:'@deepseek-ai/dsh-host-webserver',
  workspace:'@deepseek-ai/dsh-workspace',
  'workspace-controller':'@deepseek-ai/dsh-api-workspace-controller',
  'device-hub':'@deepseek-ai/dsh-device-hub',
  'api-remotes':'@deepseek-ai/dsh-api-remotes',
  'session-controller':'@deepseek-ai/dsh-api-session-controller',
  'ui-workspace':'@deepseek-ai/dsh-client-ui-workspace',
  'ui-conversation':'@deepseek-ai/dsh-client-ui-conversation',
  'ui-model-selection':'@deepseek-ai/dsh-client-ui-model-selection',
  'ui-approval':'@deepseek-ai/dsh-client-ui-approval',
 }),
})
const stableReplace=(source,id,oldName,newName)=>{
 const row="    - id: "+id+"\n      name: '"+oldName+"'"
 assert.equal(source.split(row).length,2,'one original native source row required: '+id)
 return source.replace(row,"    - id: "+id+"\n      name: '"+newName+"'")
}
export async function canonicalProductHostPlan(){
 const rc3=renderRc3StandardProfileSources()
 const sdkPatch=await readFile(join(root,'apps/pair-web/profiles/sdk-minimal/cordis.patch.yml'),'utf8')
 const sdk=await readJson(join(root,'apps/pair-web/profiles/sdk-minimal/package.json'))
 const addHost=manifest=>({...manifest,dependencies:{...manifest.dependencies,...Object.hasOwn(manifest.dependencies,'@pair/agent-factory')?{'@pair/agent-factory':'0.1.0-alpha.4'}:{},'@pair/session-authority':'0.1.0','@pair/session-metadata':'0.1.0'}})
 const persistence=(source,id)=>stableReplace(source,id,'@deepseek-ai/dsh-session-persistence-jsonl','@pair/session-metadata/product-persistence')
 const basePatch=stableReplace(persistence(rc3.basePatch,'session-persistence-jsonl'),'storage-domain','@deepseek-ai/dsh-storage-domain','@pair/session-metadata/product-domain')
 return Object.freeze({priorBasePatch:rc3.basePatch,priorSdkPatch:sdkPatch,priorBaseSource:rc3.baseSource,priorSdkSource:sdk,priorProductSource:rc3.productSource,basePatch,
  sdkPatch:persistence(sdkPatch,'sessions'),baseSource:addHost(rc3.baseSource),sdkSource:addHost(sdk),productSource:addHost(rc3.productSource),
  optionalRuntimeDefault:false,productionActivation:false,nativeSeatRoster:canonicalNativeSeatRoster,
 })
}
// TypeScript/native package compilation already imports the exact host core
// contracts. Stage their ordinary root dependencies before buildUpstream;
// never acquire an SDK runtime or open a production profile here.
export async function stageCanonicalNativeHostPackages({upstream,work}){
 assert.equal(await realpath(upstream),upstream);assert.equal(await realpath(work),work)
 assert.equal(upstream,join(work,'upstream'))
 for(const path of [work,upstream,dirname(work)])for(const marker of ['carrier.json','runtime.manifest.json','runtime-manifest.json','pair-runtime-prototype.json'])
  assert(!existsSync(join(path,marker)),'sealed product is not source preparation')
 const host=join(upstream,'.pair-host-core')
 const fresh=!existsSync(host)
 if(fresh)await mkdir(host,{mode:0o700})
 assert.equal(await realpath(host),host)
 const additionalPackages=Object.fromEntries(Object.keys(hostPackages).map(name=>['@pair/'+name,join(host,name)]))
 for(const [name,files] of Object.entries(hostPackages)){
  const target=join(host,name);if(fresh)await mkdir(target,{mode:0o700})
  assert.equal(await realpath(target),target)
  for(const file of files){
   const source=join(root,'packages/host-integration',name,file),dest=join(target,file)
   assert((await lstat(source)).isFile()&&await realpath(source)===source)
   if(fresh)await copyFile(source,dest,constants.COPYFILE_EXCL)
   assert.equal(await realpath(dest),dest);assert.equal(sha(await readFile(dest)),sha(await readFile(source)))
  }
  await linkDir(target,join(upstream,'node_modules/@pair',name))
 }
 for(const [name,target] of Object.entries(additionalPackages)){const m=await readJson(join(target,'package.json'));assert.equal(m.name,name);await linkBuiltNativeDependencies({upstream,packageDir:target,dependencies:m.peerDependencies,additionalPackages})}
 return additionalPackages
}

/** The type-only contract is part of the same ordinary Factory package,
 * staged before native TypeScript references it. No index/runtime is installed
 * or executable until the actual reviewed Factory build writes it. */
export async function stageCanonicalFactoryContract({upstream,work}){
 assert.equal(await realpath(upstream),upstream);assert.equal(upstream,join(work,'upstream'))
 const factory=join(upstream,'.pair-factory'),fresh=!existsSync(factory)
 if(fresh)await mkdir(factory,{mode:0o700})
 assert.equal(await realpath(factory),factory)
 assert(!existsSync(join(factory,'index.mjs')),'canonical source Factory already built')
 const manifest=await readJson(join(root,'packages/agent-factory/factory/package.json'))
 manifest.version='0.1.0-alpha.4';manifest.dependencies['@pair/session-authority']='0.1.0'
 manifest.exports['./native-contract']={types:'./native-contract.d.mts'}
 const target=join(factory,'package.json'),data=JSON.stringify(manifest,null,2)+'\n'
 if(fresh)await writeFile(target,data,{flag:'wx'});else assert.equal(await readFile(target,'utf8'),data)
 const declarations={'native-contract.d.mts':'packages/agent-factory/factory/native-contract.d.mts',
  ...Object.fromEntries(['engine.d.mts','host-native-text-turn.d.mts','native-fixture-tool-turn.d.mts'].map(name=>['engine-types/'+name,'packages/agent-factory/copilot-engine/src/'+name]))}
 if(fresh)await mkdir(join(factory,'engine-types'))
 for(const [name,source] of Object.entries(declarations)){
  const input=join(root,source),out=join(factory,name)
  if(fresh)await copyFile(input,out,constants.COPYFILE_EXCL)
  assert.equal(await realpath(out),out);assert.equal(sha(await readFile(out)),sha(await readFile(input)))
 }
 const additionalPackages=Object.fromEntries(Object.keys(hostPackages).map(name=>['@pair/'+name,join(upstream,'.pair-host-core',name)]))
 const nativeDependencies=Object.fromEntries(Object.entries(manifest.dependencies).filter(([name])=>name!=='@earendil-works/pi-ai'))
 await linkBuiltNativeDependencies({upstream,packageDir:factory,dependencies:nativeDependencies,additionalPackages})
 await linkDir(factory,join(upstream,'node_modules/@pair/agent-factory'))
 return manifest
}

/** Additional original native update owners in the same ordinary package graph.
 * Their maintained source lock is the single authority for the roster. */
export function canonicalUpdateNativePackageMembers({upstream}){
 const plan=JSON.parse(readFileSync(join(root,'packages/host-integration/canonical-native-sources/source-lock.json'),'utf8'))
 const owners=new Map()
 for(const row of plan.files)if(['M24','M25','M26','M27-directory-picker-candidate','M27-root-peer-member-candidate','M28-native-manager-rollback-candidate'].includes(row.origin?.acceptedLane)){
  const packageRoot=row.target.match(/^(packages\/[^/]+\/[^/]+)\/(?:src\/|tsconfig\.host\.json$)/)?.[1]
  assert(packageRoot&&typeof row.origin.owner==='string','native update source owner missing')
  if(owners.has(packageRoot))assert.equal(owners.get(packageRoot),row.origin.owner)
  owners.set(packageRoot,row.origin.owner)
 }
 const result=[]
 for(const [dir,name] of owners){
  const packageRoot=join(upstream,dir),manifestPath=join(packageRoot,'package.json')
  const manifest=JSON.parse(readFileSync(manifestPath,'utf8'))
  assert.equal(manifest.name,name)
  assert.equal(manifest.main,'lib/index.js','native update owner must use ordinary compiled package entry')
  // Every actual exported client flavor is pinned, not a replacement client.
  const client=manifest.exports?.['./client'],clientEntries=typeof client==='string'?[client]:Object.values(client??{}).filter(x=>typeof x==='string'&&/\.m?js$/.test(x))
  const worker=dir==='packages/host/directory-picker-native'?manifest.exports?.['./worker']?.default:undefined
  if(dir==='packages/host/directory-picker-native')assert.equal(worker,'./lib/worker.cjs')
  const operation=dir==='packages/boot/plugin-manager'?manifest.exports?.['./operations']?.default:undefined
  if(dir==='packages/boot/plugin-manager')assert.equal(operation,'./lib/types/operations.js')
  const paths=[manifestPath,join(packageRoot,manifest.main),...clientEntries.map(x=>join(packageRoot,x)),...(worker?[join(packageRoot,worker)]:[]),...(operation?[join(packageRoot,operation)]:[])]
  for(const path of new Set(paths)){
   const rel=relative(packageRoot,path)
   assert(rel&&!isAbsolute(rel)&&!rel.startsWith('..'))
   const st=lstatSync(path);assert(st.isFile()&&!st.isSymbolicLink()&&realpathSync(path)===path)
   result.push(path)
  }
 }
 assert(owners.size>=6,'current native update owner roster missing')
 result.push(join(upstream,'vendor/cordis/package.json'),join(upstream,'vendor/cordis/lib/index.js'))
 return result
}

/** The lower typed publication entry and original owner entry are two
 * package exports of the same physical runtime. Require the emitted Store
 * binding to remain external and every existing native caller to resolve
 * both exports to that exact owner file. */
export async function verifyCanonicalNativePublicationBundle({upstream,native}){
 const authority=join(upstream,'.pair-host-core/session-authority/owner.mjs')
 const aliases=['@pair/session-authority/owner','@pair/session-authority/native-publication']
 const callers=[join(upstream,'packages/core/session-store'),join(upstream,'.pair-factory'),join(upstream,'.pair-host-core/session-metadata')]
 const identities=await Promise.all(callers.flatMap(p=>aliases.map(async specifier=>realpath(createRequire(join(p,'package.json')).resolve(specifier)))))
 assert(identities.every(path=>path===authority),'native publication owner must be one physical package')
 // Match the actual named ESM import, not an arbitrary string in the bundle.
 const external=/^import\s*\{[^}]*\btakeNativePublicationOwner\b[^}]*\}\s*from\s*(['"])@pair\/session-authority\/native-publication\1/m
 assert(external.test(native)&&!native.includes('PAIR_NATIVE_PUBLICATION_CLAIM_INVALID'),'native Store cannot bundle the publication authority')
}
/** The standard upstream builder must complete its real Host and Client
 * phases. An existing old lib/index.js alone is not a generation witness. */
export async function verifyCanonicalNativePackageBuild({upstream}){
 const store=join(upstream,'packages/core/session-store'),controller=join(upstream,'packages/api/session-controller')
 const hostSources={}
 for(const [name,files] of Object.entries(hostPackages))for(const file of files){
  const rel=name+'/'+file,path=join(upstream,'.pair-host-core',rel),expected=await readFile(join(root,'packages/host-integration',rel))
  const stat=await lstat(path);assert(stat.isFile()&&!stat.isSymbolicLink()&&await realpath(path)===path)
  const digest=sha(await readFile(path));assert.equal(digest,sha(expected),'native host source changed: '+rel);hostSources[rel]=digest
 }
 const outputs=Object.fromEntries(await Promise.all([join(store,'lib/index.js'),join(controller,'lib/index.js'),join(controller,'lib/client.js'),join(controller,'lib/typert.host.js')].map(async path=>[path,await readFile(path,'utf8')])))
 const native=outputs[join(store,'lib/index.js')],host=outputs[join(controller,'lib/index.js')],client=outputs[join(controller,'lib/client.js')],descriptor=outputs[join(controller,'lib/typert.host.js')]
 await verifyCanonicalNativePublicationBundle({upstream,native})
 assert(host.includes('session/capabilityProviderPreviewText')&&client.includes('capabilityProviderPreviewText'),'canonical Controller Host/Client phases required')
 assert(descriptor.includes('session/create')&&!descriptor.includes('capabilityProviderPreviewText'),'one strict SDK descriptor owner required')
 const updateOwnerOutputs=Object.fromEntries(await Promise.all(canonicalUpdateNativePackageMembers({upstream}).map(async path=>[path,sha(await readFile(path))])))
 return Object.freeze({kind:'canonical-native-package-build-source',hostSources,outputs:Object.fromEntries(Object.entries(outputs).map(([path,value])=>[path,sha(value)])),updateOwnerOutputs})
}
// Fresh, already prepared ordinary RC3 source clone only; no installed/profile
// directories, no old Factory overwrite, no automatic SDK acquisition.
export async function stageCanonicalProductHost({upstream,work,compiler,pi,windowsSourceOnly=false}){
 if(windowsSourceOnly)assert(process.platform==='win32'&&process.arch==='x64','PAIR_CANONICAL_WINDOWS_SOURCE_ONLY_REQUIRED')
 else assert.equal(process.platform,'darwin','PAIR_CANONICAL_WINDOWS_PROFILE_UNQUALIFIED')
 assert.equal(await realpath(work),work);assert.equal(await realpath(upstream),upstream)
 assert.equal(upstream,join(work,'upstream'))
 for(const path of [work,upstream,dirname(work)])for(const marker of ['carrier.json','runtime.manifest.json','runtime-manifest.json','pair-runtime-prototype.json'])
  assert(!existsSync(join(path,marker)),'sealed product is not source preparation')
 for(const marker of ['pnpm-workspace.yaml','apps/cli/src/args.ts','apps/cli/lib/bin.js'])assert((await lstat(join(upstream,marker))).isFile())
 const plan=await canonicalProductHostPlan()
 const rows=Object.fromEntries(['base','sdk-minimal'].map(p=>[p,join(upstream,'packages/bundle',p,'cordis.patch.yml')]))
 for(const path of [...Object.values(rows),...['base','sdk-minimal'].map(p=>join(upstream,'packages/bundle',p,'package.json')),join(upstream,'apps/cli/package.json')]){
  const entry=await lstat(path);assert(entry.isFile()&&!entry.isSymbolicLink()&&entry.nlink===1)
  assert.equal(await realpath(path),path)
 }
 assert.equal(await readFile(rows.base,'utf8'),plan.priorBasePatch)
 assert.equal(await readFile(rows['sdk-minimal'],'utf8'),plan.priorSdkPatch)
 const factory=join(upstream,'.pair-factory')
 const additionalPackages=await stageCanonicalNativeHostPackages({upstream,work})
 const manifest=await stageCanonicalFactoryContract({upstream,work})
 const receipt=await buildCanonicalFactory({compiler,pi,stage:factory,product:true,nativeStop:true,windowsSourceOnly})
 // Same approved physical source and dependency singleton: no second Cordis,
 // no SDK package in the core graph, no synthetic policy or preview seats.
 for(const [from,to] of [['DSH-MIT.txt','LICENSE'],['PI-AGENT-CORE-MIT.txt','PI-AGENT-CORE-LICENSE'],['THIRD_PARTY_NOTICES.md','THIRD_PARTY_NOTICES.md']])
  await copyFile(join(root,'packages/agent-factory/licenses',from),join(factory,to))
 await linkBuiltNativeDependencies({upstream,packageDir:factory,dependencies:manifest.dependencies,pi,additionalPackages})
 await linkDir(factory,join(upstream,'node_modules/@pair/agent-factory'))
 // Never mutate the untouched reviewed RC3 plan or historic release pins.
 for(const [name,ref] of [['base',plan.baseSource],['sdk-minimal',plan.sdkSource],['product',plan.productSource]]){
  const path=name==='product'?join(upstream,'apps/cli/package.json'):join(upstream,'packages/bundle',name,'package.json')
  const current=await readJson(path)
  for(const dep of Object.keys(hostPackages))current.dependencies['@pair/'+dep]=ref.dependencies['@pair/'+dep]
  if(Object.hasOwn(current.dependencies,'@pair/agent-factory'))current.dependencies['@pair/agent-factory']=manifest.version
  assert(!Object.hasOwn(current.dependencies,'@pair/copilot-kernel-runtime'))
  await writeFile(path,JSON.stringify(current,null,2)+'\n')
 }
 // Publish the exact stable IDs last; no disable-and-insert competing seats.
 await writeFile(rows.base,plan.basePatch);await writeFile(rows['sdk-minimal'],plan.sdkPatch)
 const req=createRequire(join(upstream,'apps/cli/package.json'))
 assert.equal(await realpath(req.resolve('@pair/agent-factory')),join(factory,'index.mjs'))
 for(const name of ['@pair/session-metadata/product-persistence','@pair/session-metadata/product-domain','@pair/session-authority/reconcile'])
  assert((await lstat(await realpath(req.resolve(name)))).isFile())
 assert.equal(sha(await readFile(join(factory,'index.mjs'))),receipt.sha256)
 return Object.freeze({kind:'canonical-product-source-not-packaged',...(windowsSourceOnly?{windowsSourceOnly:true,nativeSourceIntegrationComplete:false}:{}),factoryVersion:manifest.version,factorySha256:receipt.sha256,baseSha256:sha(plan.basePatch),
  sdkSha256:sha(plan.sdkPatch),defaultEngine:'pi',factorySeats:1,optionalRuntimeDefault:false,productionActivation:false})
}

/** Bind exact already-built source seats to their original rows in a fresh
 * isolated product profile. The stock include patcher identifies a row by
 * name and cannot rename it via an ordinary override; replace the original
 * source entry instead. This never edits the donor bundle or user profile. */
export function bindCanonicalNativeSourceRows(source,bindings){
 for(const [id,{expected,path}] of Object.entries(bindings)){
  assert(typeof path==='string'&&path.startsWith('file:///'),'physical source seat required')
  source=stableReplace(source,id,expected,path)
 }
 return source
}
