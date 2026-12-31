#!/usr/bin/env node
/** Read-only materialization of an exact compiled PAIR production graph. Mac
 * prototype; no package installation, no mutation of source, no publish.
 * This isn't a replacement for the source build or official artifact gate. */
import assert from 'node:assert/strict'
import { spawn, spawnSync } from 'node:child_process'
import { createHash, randomBytes } from 'node:crypto'
import { existsSync, lstatSync, statSync, readFileSync, writeFileSync, readdirSync, realpathSync, mkdirSync, copyFileSync, symlinkSync, chmodSync, readlinkSync } from 'node:fs'
import { lstat, readFile, readdir, readlink } from 'node:fs/promises'
import { createReadStream, realpath as realpathCallback } from 'node:fs'
import { dirname, join, resolve, relative, isAbsolute, sep, delimiter } from 'node:path'
import { fileURLToPath, pathToFileURL } from 'node:url'
import { parseArgs, promisify } from 'node:util'
// Node 24.22.3 fs.promises.realpath is the native binding, not the JS
// component walk used by realpathSync. Keep the latter exact path identity
// contract through its asynchronous callback equivalent; never normalize an
// unverified native path into a supposedly equivalent local path.
export const physicalRealpath=promisify(realpathCallback)
const here=dirname(fileURLToPath(import.meta.url))
const cliPath='upstream/apps/cli/lib/bin.js'
const manifestName='pair-runtime-prototype.json'
const overlays=['source-dev/product.patch.yml','source-dev/10-engineering.patch.yml','source-dev/20-meeting.patch.yml','release/mac-20261215/30-settings.patch.yml']
const integration='integration/paired-native-web-030'
const overlaySources=overlays.map(x=>'apps/pair-web/profiles/'+x.split('/').at(-1))
const noticeSources=[['packages/agent-factory/licenses','licenses'],['plugins/licenses','source-dev/plugins/licenses']]
const optionalBundles=['timeline','office-frame-forwarding-bundle','experimental-session-search','experimental-terminal-bundle','experimental-badge-skill-bundle','experimental-session-titles-bundle','experimental-voice-input-bundle','read-aloud-bundle','experimental-cot-translation-bundle','experimental-auto-review','experimental-inspector-profile','experimental-liveshare','experimental-plugin-market-bundle','experimental-tool-worktree','experimental-forge-bundle','session-auto-resume','client-ui-connectors','client-ui-exec-host'].map(n=>'@deepseek-ai/dsh-'+n)
const deniedDefault=['@openai/codex','@anthropic-ai/claude-agent-sdk','@deepseek-ai/dsh-subagent-codex','@deepseek-ai/dsh-subagent-claude-code','electron','electron-builder','typescript','tsdown','esbuild','vite','playwright','playwright-core']
const sha=b=>createHash('sha256').update(b).digest('hex')
const jread=p=>JSON.parse(readFileSync(p,'utf8'))
const inRoot=(root,p)=>{const r=relative(root,p);return r!==''&&r!=='..'&&!r.startsWith('..'+sep)&&!isAbsolute(r)}
const rel=(root,p)=>{assert(inRoot(root,p),'Path escaped staging root: '+p);return relative(root,p).split(sep).join('/')}
const windows=process.platform==='win32'
// This private observation is set only by the existing verified Windows
// carrier startup path, before importing the actual CLI. Importing the module
// or supplying component-looking configuration cannot establish the record.
let activeWindowsNativeProduct=null
export function currentVerifiedWindowsNativeProduct(){
 return windows&&process.connected?activeWindowsNativeProduct:null
}
const same=(a,b)=>windows?a.toLowerCase()===b.toLowerCase():a===b
const under=(r,p)=>same(p,r)||inRoot(r,p)
function existing(p){try{return lstatSync(p)}catch(e){if(e.code==='ENOENT')return null;throw e}}
function windowsPath(name){
 assert(typeof name==='string'&&name.length>0&&!name.startsWith('/')&&!name.includes('\\'),'Invalid Windows inventory path')
 for(const part of name.split('/')){
   assert(part&&part!=='.'&&part!=='..'&&!/[<>:"|?*\u0000-\u001f]/.test(part)&&!/[ .]$/.test(part),'Unsafe Windows path component '+name)
   assert(!/^(?:con|conin\$|conout\$|prn|aux|nul|com[1-9¹²³]|lpt[1-9¹²³])(?:\.|$)/i.test(part),'Reserved Windows path '+name)
 }
 return name.toUpperCase()
}
function validateWindowsInventory(m,root=''){
 const keys=new Map()
 for(const name of [...Object.keys(m.files),...Object.keys(m.links),manifestName]){
   const path=windowsPath(name)
   assert(!keys.has(path),'Case-insensitive path collision '+name)
   keys.set(path,name)
   if(root)assert(join(root,name).length<=240,'Use a shorter ordinary Windows runtime path (no long-path policy changes): '+name)
   // Include directory segments in the canonical case-folded inventory.
 }
 const dirs=new Map()
 for(const name of keys.values()){
   const parts=name.split('/')
   for(let i=1;i<parts.length;i++){
     const p=parts.slice(0,i).join('/'),k=p.toUpperCase()
     assert(!keys.has(k),'File/alias used as ancestor '+p)
     assert(!dirs.has(k)||dirs.get(k)===p,'Case-insensitive directory collision '+p)
     dirs.set(k,p)
   }
 }
 assert(Object.keys(m.links).length===Object.keys(m.linkTypes??{}).length,'Missing typed Windows alias map')
 for(const [name,target] of Object.entries(m.links)){
   windowsPath(target)
   const type=m.linkTypes[name]
   assert(type==='junction'||type==='copy','Unsupported Windows alias type')
   assert(type==='junction'?dirs.get(target.toUpperCase())===target:Object.hasOwn(m.files,target),'Alias target not a physical retained path '+name)
   assert(!target.startsWith(name+'/'),'Alias target should not be a descendant')
 }
}
function junctionTarget(raw){
 // Node/libuv can present a junction's normal DOS path with extended namespace.
 const plain=raw.startsWith('\\\\?\\')?raw.slice(4):raw.startsWith('\\??\\')?raw.slice(4):raw
 assert(/^[a-zA-Z]:\\/.test(plain),'Nonlocal junction target')
 return resolve(plain)
}
const verifyConcurrency=8
async function hashFile(path,size,signal){
 signal.throwIfAborted()
 if(size<=8*1024*1024)return sha(await readFile(path,{signal}))
 const digest=createHash('sha256')
 for await(const block of createReadStream(path,{signal}))digest.update(block)
 return digest.digest('hex')
}
// The ordinary daily launch trusts a locally installed, fully verified
// release. Recheck the pinned bootstrap files and exact pnpm alias, not the
// entire dependency tree. Full verification remains the Setup/Repair and
// explicit strict-start contract; this is not a post-install tamper proof.
function assertStartupFilePins(m,files){
 for(const name of files){
   windowsPath(name)
   const item=m.files?.[name]
   assert(item&&Object.hasOwn(m.files,name)&&!Object.hasOwn(m.links,name)&&Number.isSafeInteger(item.size)&&item.size>=0&&/^[a-f0-9]{64}$/.test(item.sha256),'Missing pinned startup file '+name)
   const pieces=name.split('/')
   for(let i=1;i<pieces.length;i++)assert(!Object.hasOwn(m.links,pieces.slice(0,i).join('/')),'Nonphysical startup file ancestor '+name)
 }
}
// Pure exact-inventory validation, not an eligibility decision or launch
// entry. The actual startup path invokes it only with the trusted verified
// component result from the complete native product graph.
export function nativeComponentStartupInventory(m,{nativeLite=false,documentRuntimeManifestSha256=null}={}){
 assert(typeof nativeLite==='boolean')
 if(documentRuntimeManifestSha256===null){
   assert(!nativeLite,'Shared document runtime is required for KC')
   return {files:[],aliases:[]}
 }
 assert(typeof documentRuntimeManifestSha256==='string'&&/^[a-f0-9]{64}$/.test(documentRuntimeManifestSha256),'Missing verified shared document manifest pin')
 const files=[documentPatch,'upstream/.pair-plugins/document-processing/package.json','upstream/.pair-plugins/document-processing/host/native-plugin.mjs',
   winDocManifest,winDocRoot+'runtime.json']
 const packages=[['@pair/document-processing','upstream/.pair-plugins/document-processing']]
 if(nativeLite){
   files.push(nativeLitePaths.patchRel,'upstream/.pair-plugins/kb-lite/package.json','upstream/.pair-plugins/kb-lite/host/pair-native-plugin.mjs')
   packages.push(['@pair/kb-lite','upstream/.pair-plugins/kb-lite'])
 }
 assertStartupFilePins(m,files)
 assert.equal(m.files[winDocManifest].sha256,documentRuntimeManifestSha256,'Shared document startup manifest checksum mismatch')
 const aliases=[]
 for(const [pkg,target] of packages)for(const prefix of ['upstream/node_modules/','upstream/apps/cli/node_modules/']){
   const name=prefix+pkg
   windowsPath(name);windowsPath(target)
   assert(m.links?.[name]===target&&m.linkTypes?.[name]==='junction'&&!Object.hasOwn(m.files,name),'Missing pinned native startup alias '+name)
   aliases.push({name,target})
 }
 return {files,aliases}
}
// RC3 profile bundle bytes belong to the sealed runtime as passive seed inputs.
// They are not installed components, and inventory evidence never authorizes boot.
const rc3SeedNames=Object.freeze(['@pair/llm-provider-canonical','@pair/document-processing','@pair/kb-lite','@pair/meeting-notes','@pair/skill-center'])
const rc3RetiredNames=['@pair/llm-provider',...rc3SeedNames]
const rc3Helpers=Object.freeze(["standard-profile-seeds.mjs", "standard-profile-authority.mjs", "standard-archive-roster.mjs", "standard-profile-boot.mjs", "windows-verifier/standard-package-win-observer.py", "windows-verifier/win_private_storage.py", "windows-verifier/win_selected_notes.py"].map(x=>'pair-standard-profile/'+x))
// Canonical schema2 keeps the real source ESM layout for the existing
// enterprise-update program. Legacy schema1 retains its original layout.
// Only the original installed Carrier owns the mutable stop-receipt map;
// no Carrier module is copied into the runtime.
const canonicalProfileHelpers=Object.freeze(rc3Helpers.map(n=>n.endsWith('.mjs')?n.replace('pair-standard-profile/','apps/pair-web/'):n))
const canonicalUpdatePrograms=Object.freeze([
 'release-contract.mjs','local-source.mjs','intent-journal.mjs','startup-update.mjs','owned-profile-hook.mjs',
 'native-admission.mjs','planned-client-handoff.mjs','update-panel-controller.mjs','windows-update-publication.mjs','windows-update-owner.mjs',
 'native-panel/index.mjs','native-panel/package.json','native-panel/lib/client.js'
].map(n=>'distribution/enterprise-update/'+n))
const profileHelperFiles=canonical=>canonical?[...canonicalProfileHelpers,...canonicalUpdatePrograms]:rc3Helpers
const rc3SeedCatalog='pair-standard-seeds/catalog.json'
const rc3Scope='win32-x64-rc3-standard-profile-candidate'
const canonicalScope='win32-x64-canonical-standard-profile-candidate'
const isStandardScope=scope=>scope===rc3Scope||scope===canonicalScope
const canonicalSeedNames=[...rc3SeedNames,'@pair/llm-provider-models-ui']
const retiredNames=canonical=>canonical?[...rc3RetiredNames,'@pair/llm-provider-models-ui','@deepseek-ai/dsh-client-ui-settings-models']:rc3RetiredNames
const nativeCandidateReceipt='release-info/canonical-windows-source-candidate.json'
const nativeCandidateTranscript='release-info/canonical-windows-native-ntfs.tap'
const rc3ProfileLayers=['product.patch.yml','30-settings.patch.yml','35-office-shared-environment.patch.yml']
const rc3OldLayers=['10-engineering.patch.yml','20-meeting.patch.yml','35-document-processing.patch.yml','40-kb-lite.patch.yml']
const sha256Pattern=/^[a-f0-9]{64}$/
export function standardProfileStartupInventory(m) {
 const descriptor=m.profileStandardBundles,canonical=m.platformScope===canonicalScope
 assert(descriptor&&descriptor.schema===(canonical?2:1)&&descriptor.catalog===rc3SeedCatalog&&sha256Pattern.test(descriptor.catalogSha256),'Invalid RC3 seed descriptor')
 assert(isStandardScope(m.platformScope),'RC3 profile bundle declaration has wrong scope')
 assert.equal(m.releaseQualified,false,'Unqualified candidate may not claim release acceptance')
 assert.deepEqual(descriptor.packages.map(x=>x.name),canonical?canonicalSeedNames:rc3SeedNames,'Wrong RC3 seed order/roster')
 const files=[rc3SeedCatalog,...rc3ProfileLayers.map(x=>'pair-standard-seeds/profile-layers/'+x)]
 assert.equal(m.files[rc3SeedCatalog]?.sha256,descriptor.catalogSha256,'Seed catalog hash differs from physical inventory')
 const base='pair-standard-seeds/'
 for(const row of descriptor.packages){
   const stem=row.name.slice('@pair/'.length)
   assert(/^\d+\.\d+\.\d+(?:-[A-Za-z0-9.-]+)?$/.test(row.version),'Malformed exact seed version')
   assert.deepEqual(row.platforms,['win32-x64'],'Wrong or unqualified RC3 seed platform')
   assert.equal(row.archive,base+'pair-'+stem+'-'+row.version+'.tgz','Invalid package archive path/version')
   assert.equal(row.memberRoster,base+stem+'.members.json','Invalid package member roster path')
   assert(Number.isSafeInteger(row.memberCount)&&row.memberCount>0,'Invalid seed member count')
   assert(sha256Pattern.test(row.sha256)&&sha256Pattern.test(row.memberRosterSha256)&&Number.isSafeInteger(row.bytes)&&row.bytes>0,'Invalid seed artifact metadata')
   assert.equal(m.files[row.archive]?.sha256,row.sha256,'Seed archive hash differs from physical inventory')
   assert.equal(m.files[row.archive]?.size,row.bytes,'Seed archive size differs from physical inventory')
   assert.equal(m.files[row.memberRoster]?.sha256,row.memberRosterSha256,'Seed roster hash differs from physical inventory')
   files.push(row.archive,row.memberRoster)
 }
 if(canonical){
   const b=descriptor.packages[0],u=descriptor.packages.at(-1),p=descriptor.modelsPair
   assert(p&&p.backend===b.name&&p.ui===u.name&&p.version===b.version&&p.version===u.version&&p.backendSha256===b.sha256&&p.uiSha256===u.sha256&&p.uiMemberRosterSha256===u.memberRosterSha256&&p.uiMemberCount===u.memberCount)
   assert.deepEqual(Object.keys(p.wireSha256).sort(),['azureSetup','providerAccount'])
   assert(Object.values(p.wireSha256).every(x=>sha256Pattern.test(x)))
   assert(m.provenance?.baselineReceiptSha256===m.files[nativeCandidateReceipt]?.sha256&&sha256Pattern.test(m.files[nativeCandidateTranscript]?.sha256))
 }
 assert.equal(new Set(files).size,canonical?16:14)
 assertStartupFilePins(m,files)
 assert.deepEqual(Object.keys(m.files).filter(p=>p.startsWith(base)).sort(),[...files].sort(),'Unregistered seed file')
 assert(!Object.entries(m.links).some(([p,t])=>p.startsWith(base)||t.startsWith(base)),'Seed archive cannot participate in runtime alias')
 assert(!m.packages.some(x=>retiredNames(canonical).includes(x.name)),'Superseded installation owner in RC3 package closure')
 assert(![...Object.keys(m.files),...Object.keys(m.links),...Object.values(m.links)].some(p=>rc3OldLayers.some(n=>p.endsWith('/'+n))||retiredNames(canonical).some(n=>p.endsWith('/node_modules/'+n)||p.includes('/node_modules/'+n+'/')||p.includes('/.pair-plugins/'+n.slice(6)+'/'))),'Superseded installation owner or legacy fixed layer in RC3 physical inventory')
 return {files,aliases:[]}
}
export function standardProfileProgramInventory(m){
 assert(isStandardScope(m.platformScope),'Unexpected standard-profile program scope')
 const helpers=profileHelperFiles(m.platformScope===canonicalScope)
 const helperPath=x=>['pair-standard-profile','apps/pair-web','distribution/enterprise-update','distribution/windows'].some(root=>x===root||x.startsWith(root+'/'))
 assert.deepEqual(Object.keys(m.files).filter(helperPath).sort(),[...helpers].sort(),'Unexpected sealed standard-profile helper or update program')
 assert(!Object.entries(m.links).some(([a,b])=>[a,b].some(helperPath)),'Standard profile helper must be physical')
 assertStartupFilePins(m,helpers)
 return helpers
}
export function startupInventory(m){
 const alias='upstream/node_modules/pnpm',target=m.links?.[alias]
 windowsPath(target)
 assert(m.linkTypes?.[alias]==='junction'&&!target.startsWith(alias+'/')&&target!==alias,'Missing physical pnpm installation alias')
 if(isStandardScope(m.platformScope)){
   assert(verifyWindowsDocumentOuterManifest(m))
   const seed=standardProfileStartupInventory(m)
   const helpers=standardProfileProgramInventory(m)
   const files=['pair-runtime-prototype.mjs',cliPath,target+'/bin/pnpm.cjs',...seed.files,...helpers,winDocManifest,winDocRoot+'runtime.json','release-info/windows-rc3-signed-components.json',...(m.platformScope===canonicalScope?[nativeCandidateReceipt,nativeCandidateTranscript]:[])]
   assertStartupFilePins(m,files);assert.equal(new Set(files).size,files.length)
   return {files,alias:{name:alias,target},total:files.length+1}
 }
 const files=['pair-runtime-prototype.mjs',cliPath,...overlays.map(x=>integration+'/'+x),target+'/bin/pnpm.cjs']
 assertStartupFilePins(m,files)
 const components=nativeComponentStartupInventory(m,verifiedWindowsBootComponents(m))
 files.push(...components.files)
 assert.equal(new Set(files).size,7+components.files.length,'Unexpected startup inventory')
 return {files,alias:{name:alias,target},...(components.aliases.length?{componentAliases:components.aliases}:{}),total:files.length+1+components.aliases.length}
}
// The standalone sealed launcher has no source-tree imports. Bind the passive
// Windows document sub-inventory to the exact independently reviewed d95
// descriptor/roster. The source-side builder also verifies every physical file.
// No Python or KB overlay is enabled, and quick boot still reads its same eight
// mandatory entries; this is a structural check of the pinned outer manifest.
const winDocRoot='native/document-processing/',winDocManifest=winDocRoot+'runtime-manifest.json'
const winDocScope='win32-x64-core-plus-document-private-qualification'
const winAssemblyScope='win32-x64-full-source-assembly-private-qualification'
const winAssemblyKind='PAIR-native-KC-Lite-Windows-assembly-only'
const winProductScope='win32-x64-native-product-private-qualification'
const winProductKind='PAIR-native-KC-Lite-Windows-local-qualification'
const winProductActivation='verified-product-bootstrap'
const winProductReceipt='release-info/windows-product-components.json'
const winAssemblyReceipt='release-info/windows-assembly-components.json'
const winOriginalKc={kind:'git-tree-and-physical-bytes/v1',upstreamCommit:'d79386923d6ada7de9c1deb3a5ae93e5a688bd59',upstreamTree:'97027392376cfc639fc09b6a0ef3d6e7b0e77d05',sourceLockSha256:'ea3dcc0314a4ac96717b54008452b72d5dd78b394b9fa6656f5aa82cb006875a',rosterSha256:'80478ba7fe165d85a38f4a08d463049f1bd3e9da5e673f13a38c82b369cf5910',fileCount:165}
const winPluginSpecs=[
 ['documentPlugin','@pair/document-processing','0.1.0','.pair-plugins/document-processing'],
 ['litePlugin','@pair/kb-lite','0.0.1-kc-native-parity.0','.pair-plugins/kb-lite']
]
const winKcRoot='upstream/.pair-plugins/kb-lite/',winKcLock=winKcRoot+'runtime/kc-original-source-lock.json'
const winSigPins={
 'python.exe':'fc50e7da042c5afdf66de615ddeb8aeea12bbfe098edd81b82340dbd9d8d0da6',
 'python3.dll':'8077ff03aeee45e0c74e27be7444d5daab05912072446cd6a574fc7b95d81243',
 'python314.dll':'b197419fe856549a3615d2040de386aca089b8c4a76905079dd2fed2bad528b4'
}
export function assertWindowsAssemblyNotLaunchable(m){
 assert(m.platformScope!==winAssemblyScope&&m.nativeComponents?.kbLite?.kind!==winAssemblyKind,'Windows full source assembly is internal verification only; product startup is not qualified')
}
function verifiedWindowsBootComponents(m){
 assertWindowsAssemblyNotLaunchable(m)
 assert(!isStandardScope(m.platformScope),'RC3 profile owner boot integration required before startup')
 // Only the distinct complete native product graph can mount the fixed
 // components. A passive proof is still not product composition. The actual
 // start path separately requires the ordinary verified carrier authorization.
 if(m.platformScope===winProductScope){
   assert(verifyWindowsDocumentOuterManifest(m),'Complete native product scope required')
   return {nativeLite:true,documentRuntimeManifestSha256:m.nativeComponents.documentProcessing.manifestSha256}
 }
 if(m.nativeComponents!==undefined){
   assert.equal(m.platformScope,winDocScope,'Windows native component startup is not qualified')
   assert.deepEqual(m.nativeComponents,{documentProcessing:winDocRecord},'Windows native component startup is not qualified')
 }
 return {nativeLite:false,documentRuntimeManifestSha256:null}
}
function inventoryRoster(m,prefix){
 const rows=Object.entries(m.files).filter(([p])=>p.startsWith(prefix)).map(([p,r])=>{
   assert(Number.isSafeInteger(r.size)&&r.size>=0&&/^[a-f0-9]{64}$/.test(r.sha256),'Invalid native package inventory')
   return [p.slice(prefix.length),r.size,r.sha256]
 }).sort(([a],[b])=>a<b?-1:a>b?1:0)
 return {files:rows.length,bytes:rows.reduce((n,r)=>n+r[1],0),rosterSha256:sha(JSON.stringify(rows))}
}
function verifyWindowsAssemblyDeclaration(m){
 const k=m.nativeComponents?.kbLite,scope=m.platformScope
 const product=scope===winProductScope
 const kind=product?winProductKind:winAssemblyKind,activation=product?winProductActivation:'none',receipt=product?winProductReceipt:winAssemblyReceipt
 assert([winAssemblyScope,winProductScope].includes(scope)&&m.releaseQualified===false&&k?.kind===kind&&k.activation===activation&&k.releaseQualified===false,'Unqualified Windows full assembly descriptor')
 assert.deepEqual(k.sourceProvenance,winOriginalKc,'Original KC source provenance mismatch')
 assert.equal(k.receipt,receipt);assert(/^[a-f0-9]{64}$/.test(k.receiptSha256)&&m.files[k.receipt]?.sha256===k.receiptSha256,'Missing assembly receipt pin')
 assert.equal(m.files[winKcLock]?.sha256,winOriginalKc.sourceLockSha256)
 assert.equal(inventoryRoster(m,winKcRoot+'vendor/knowledge-compiler/').files,165,'Missing exact original KC source inventory')
 for(const [field,name,version,dir] of winPluginSpecs){
   const prefix='upstream/'+dir,rows=m.packages.filter(p=>p.name===name)
   assert.equal(rows.length,1,'Expected one actual native package: '+name)
   assert.equal(rows[0].path,dir);assert.equal(rows[0].version,version)
   assert(m.files[prefix+'/package.json'],'Missing staged plugin manifest')
   assert.deepEqual(k[field],{name,version,...inventoryRoster(m,prefix+'/')},'Native staged plugin roster mismatch')
   for(const anchor of ['upstream/node_modules/','upstream/apps/cli/node_modules/']){
     assert.equal(m.links[anchor+name],prefix,'Missing actual installed CLI package alias')
     assert.equal(m.linkTypes[anchor+name],'junction')
   }
 }
 const scanners=m.packages.filter(p=>p.name==='@deepseek-ai/dsh-util-text-secrets')
 assert.equal(scanners.length,1,'Missing qualified native text-secrets helper');assert.equal(scanners[0].path,'packages/util/text-secrets')
 // The same six physical source and compiled member pins as the staged
 // native scanner qualification. Both source lineage and compiled bytes
 // must match; no replacement scanner or relaxed qualification.
 for(const [path,digest] of Object.entries({
   'package.json':'2d0d43fa4d0c2b5093e08b173d27c28831dca96131156520276786b50909b3a8',
   'src/index.ts':'c9d23ad899165ca33658d2231dcece35b6d7fe1167c93490a1f7833e1fcf11d8',
   'src/credential-formats.ts':'79c98c1c28030dccc6d26c179b9959a3ffd7fc33cc36733d5799df0824a7642c',
   'src/credential-scanner.ts':'95d006a63ce81a66896d4b50fb2b7727837a912e11e7281b3d8e60b30e13cf1f',
   'src/format-tables.ts':'ab70f20da34381df476b122fbd971b0d90e877bce37a18220a0bac0009a39cb9',
   'lib/index.js':'85905b6ea6cad058ac626fa7c3b5d964b47c80e6665ee0eeff7183c64c6bd302'
 }))assert.equal(m.files['upstream/packages/util/text-secrets/'+path]?.sha256,digest,'Missing exact native scanner '+path)
 assert.deepEqual(Object.keys(m.files).filter(p=>/(?:^|\/)python(?:w|[0-9.]*)\.exe$/i.test(p)),[winDocRoot+'dependencies/python/python.exe'],'Expected one bundled Python executable')
 for(const path of [integration+'/source-dev/35-document-processing.patch.yml',integration+'/source-dev/40-kb-lite.patch.yml',winKcRoot+'vendor/knowledge-compiler/LICENSE'])assert(m.files[path],'Missing assembly component asset')
}
function checkWindowsAssemblySignatures(rows){
 assert(Array.isArray(rows)&&rows.length===3,'Missing native publisher observation')
 const seen=new Set()
 for(const row of rows){
   assert(Object.hasOwn(winSigPins,row.file)&&!seen.has(row.file)&&row.sha256===winSigPins[row.file]&&row.status==='Valid'&&/(^|,\s*)CN=Python Software Foundation(,|$)/i.test(row.subject)&&/^[0-9a-f]{40}$/i.test(row.thumbprint),'Wrong native Python publisher evidence')
   seen.add(row.file)
 }
}
// Build metadata only. The actual native builder calls this after validating
// the physical source packages and observing target publisher signatures.
// A metadata fixture or receipt alone never authorizes product startup.
function makeWindowsFullMetadata({pair,documentPlugin,litePlugin,sourceProvenance,signatures},scope){
 assert(/^[a-f0-9]{40}$/.test(pair));assert.deepEqual(sourceProvenance,winOriginalKc)
 checkWindowsAssemblySignatures(signatures)
 assert([winAssemblyScope,winProductScope].includes(scope));const product=scope===winProductScope
 const activation=product?winProductActivation:'none',receipt=product?winProductReceipt:winAssemblyReceipt
 const component={schema:1,scope,pair,activation,releaseQualified:false,documentManifestSha256:winDocRecord.manifestSha256,
   documentPlugin,litePlugin,sourceProvenance,signatures}
 const bytes=Buffer.from(JSON.stringify(component,null,2)+'\n')
 return {bytes,receipt,nativeComponents:{documentProcessing:product?winProductDocRecord:winDocRecord,kbLite:{kind:product?winProductKind:winAssemblyKind,activation,
   releaseQualified:false,sourceProvenance,documentPlugin,litePlugin,receipt,receiptSha256:sha(bytes)}}}
}
export function makeWindowsAssemblyMetadata(input){return makeWindowsFullMetadata(input,winAssemblyScope)}
// Builder metadata only; this is not an activation or installer permission.
export function makeWindowsProductMetadata(input){return makeWindowsFullMetadata(input,winProductScope)}
function verifyWindowsAssemblyPhysicalMetadata(root,m){
 if(isStandardScope(m.platformScope)){
   standardProfileStartupInventory(m)
   const d=m.profileStandardBundles, blob=readFileSync(join(root,d.catalog))
   const proof=JSON.parse(readFileSync(join(root,'release-info/windows-rc3-signed-components.json')));assert.equal(proof.schema,1);assert.equal(proof.scope,m.platformScope);assert.equal(proof.pair,m.pair);assert.equal(proof.releaseQualified,false);checkWindowsAssemblySignatures(proof.signatures)
   assert.equal(sha(blob),d.catalogSha256)
   const c=JSON.parse(blob),canonical=m.platformScope===canonicalScope
   assert.equal(c.schema,canonical?2:1);assert.equal(c.cohort,canonical?'pair-canonical-sealed-alpha20':'pair-v0.4.0-rc.3')
   if(canonical){
     assert.deepEqual(c.modelsPair,d.modelsPair)
     const evidence=JSON.parse(readFileSync(join(root,nativeCandidateReceipt)))
     assert.equal(evidence.schema,'pair-canonical-win-source-ntfs/v2');assert.equal(evidence.source,m.pair)
     assert.equal(evidence.dsh,m.dsh);assert.equal(evidence.sourceBuildSha256,m.provenance.markerSha256)
     assert.equal(evidence.nativeFactorySha256,m.provenance.factorySha256);assert.deepEqual(evidence.profile.descriptor,d)
     assert.equal(evidence.ntfs.transcriptSha256,m.files[nativeCandidateTranscript].sha256)
     assert.equal(evidence.nativePrimitivesQualified,true);assert.equal(evidence.installAuthorized,false);assert.equal(evidence.releaseQualified,false);assert.equal(evidence.productionActivation,false)
   }
   assert.deepEqual(c.packages,d.packages,'RC3 catalog differs from sealed descriptor')
   for(const row of d.packages){
     const b=readFileSync(join(root,row.memberRoster));assert.equal(sha(b),row.memberRosterSha256)
     const r=JSON.parse(b);assert.equal(r.schema,1);assert.equal(r.name,row.name);assert.equal(r.version,row.version);assert.equal(r.archiveSha256,row.sha256);assert.equal(r.memberCount,row.memberCount);assert.equal(Object.keys(r.files).length,row.memberCount)
   }
   return
 }
 if(![winAssemblyScope,winProductScope].includes(m.platformScope))return
 verifyWindowsAssemblyDeclaration(m)
 const read=rel=>{
   const path=join(root,rel),entry=m.files[rel],st=lstatSync(path)
   assert(entry&&st.isFile()&&!st.isSymbolicLink()&&same(realpathSync(path),path)&&st.size===entry.size,'Assembly metadata is not physical')
   const b=readFileSync(path);assert.equal(sha(b),entry.sha256,'Assembly metadata changed');return JSON.parse(b)
 }
 const k=m.nativeComponents.kbLite,proof=read(k.receipt)
 assert.deepEqual(Object.keys(proof).sort(),['schema','scope','pair','activation','releaseQualified','documentManifestSha256','documentPlugin','litePlugin','sourceProvenance','signatures'].sort())
 assert.equal(proof.schema,1);assert.equal(proof.scope,m.platformScope);assert.equal(proof.pair,m.pair)
 assert.equal(proof.activation,k.activation);assert.equal(proof.releaseQualified,false)
 assert.equal(proof.documentManifestSha256,winDocRecord.manifestSha256)
 for(const field of ['documentPlugin','litePlugin','sourceProvenance'])assert.deepEqual(proof[field],k[field])
 checkWindowsAssemblySignatures(proof.signatures)
 const lock=read(winKcLock);assert.equal(lock.commit,winOriginalKc.upstreamCommit);assert.equal(Object.keys(lock.files).length,165)
 const rows=Object.keys(lock.files).sort().map(p=>{
   const item=lock.files[p],row=m.files[winKcRoot+'vendor/knowledge-compiler/'+p]
   assert(item.type==='file'&&row&&row.size===item.bytes&&row.sha256===item.sha256,'Original KC file roster mismatch')
   return [p,item.bytes,item.sha256,item.mode]
 })
 assert.equal(sha(JSON.stringify(rows)),winOriginalKc.rosterSha256)
 const cli=read('upstream/apps/cli/package.json');assert.equal(cli.name,'@pair/agent-runtime')
 for(const [,name,version,dir] of winPluginSpecs){
   const pkg=read('upstream/'+dir+'/package.json')
   assert.equal(pkg.name,name);assert.equal(pkg.version,version);assert.equal(cli.dependencies?.[name],version)
 }
}

const winDocRecord=Object.freeze({
 kind:'PAIR-native-document-processing-Windows-internal-candidate',manifest:winDocManifest,
 manifestSha256:'777531cfc75b448d33e5fde20b4dcbb4516b6c6a47ece539ae91517fed109595',
 pythonVersion:'3.14.11',payloadRosterSha256:'c00ab24b4d5c8e77b7a9bed8265ba9ba8c6bc83b3395791f05986b4907e8f10d',
 sourceQualificationCommit:'24d51af771677f1f431e4a97a9a2c6969cec8391',
 sourceLockSha256:'15097d47763485a9e4d67584ab1810500e94fbbb361d4366c51b8a23c327ef2e',
 activation:'none',releaseQualified:false
})
const winProductDocRecord=Object.freeze({...winDocRecord,kind:'PAIR-native-document-processing-Windows-local-qualification',activation:winProductActivation})
export function verifyWindowsDocumentOuterManifest(m){
 if(!isStandardScope(m.platformScope))assert(!m.profileStandardBundles,'RC3 standard profile metadata cannot be added to another scope')
 const isDoc=p=>p.toLowerCase()===winDocRoot.slice(0,-1)||p.toLowerCase().startsWith(winDocRoot)
 const isLite=p=>p.toLowerCase()==='native/kb-lite'||p.toLowerCase().startsWith('native/kb-lite/')
 const rows=Object.entries(m.files).filter(([p])=>isDoc(p))
 assert(!Object.entries(m.links).some(([p,target])=>[p,target].some(x=>isDoc(x)||isLite(x))),'Unexpected Windows native document alias')
 assert(!Object.keys(m.files).some(isLite),'Unexpected Windows KB Lite runtime payload')
 if(m.nativeComponents===undefined){
   assert(rows.length===0&&m.platformScope!==winDocScope&&m.platformScope!==winAssemblyScope&&m.platformScope!==winProductScope&&!isStandardScope(m.platformScope)&&!m.profileStandardBundles,'Unregistered Windows document payload')
   assert(!m.packages?.some(p=>['@pair/kb-lite','@pair/document-processing'].includes(p.name)),'Unregistered Windows native plugin inventory')
   return false
 }
 assert(m.platform==='win32'&&m.arch==='x64'&&[winDocScope,winAssemblyScope,winProductScope,rc3Scope,canonicalScope].includes(m.platformScope)&&m.releaseQualified===false,'Wrong Windows document qualification scope')
 if(isStandardScope(m.platformScope)){
   assert.deepEqual(m.nativeComponents,{documentProcessing:winDocRecord},'RC3 shared document physical payload must not declare an installation-owned plugin')
   standardProfileStartupInventory(m)
 }else if(m.platformScope===winDocScope){
   assert(!m.profileStandardBundles,'Unexpected RC3 profile bundles in old candidate')
   assert.deepEqual(m.nativeComponents,{documentProcessing:winDocRecord},'Unqualified Windows native component descriptor')
   assert(!m.packages.some(p=>['@pair/kb-lite','@pair/document-processing'].includes(p.name)),'Windows document package activation is not qualified')
 }else{
   assert.deepEqual(Object.keys(m.nativeComponents).sort(),['documentProcessing','kbLite'])
   assert.deepEqual(m.nativeComponents.documentProcessing,m.platformScope===winProductScope?winProductDocRecord:winDocRecord)
   verifyWindowsAssemblyDeclaration(m)
 }
 assert.equal(rows.length,929,'Incomplete Windows document outer inventory')
 assert.equal(m.files[winDocManifest]?.sha256,winDocRecord.manifestSha256,'Wrong Windows document descriptor pin')
 assert.equal(m.files[winDocRoot+'runtime.json']?.sha256,'fae33cd469a3f7033c21cc5a0afa1db43ee428c15778fd73766cca802fa39188','Wrong Windows stock runtime metadata pin')
 const payload=rows.filter(([p])=>p!==winDocManifest&&p!==winDocRoot+'runtime.json').map(([p,row])=>{
   assert(p.startsWith(winDocRoot+'dependencies/python/')&&Number.isSafeInteger(row.size)&&row.size>=0&&/^[a-f0-9]{64}$/.test(row.sha256),'Invalid Windows document payload member')
   windowsPath(p)
   return [p.slice(winDocRoot.length),row.size,row.sha256]
 }).sort(([a],[b])=>a<b?-1:a>b?1:0)
 assert.equal(payload.length,927)
 assert.equal(payload.reduce((n,row)=>n+row[1],0),55757074)
 assert.equal(sha(JSON.stringify(payload)),winDocRecord.payloadRosterSha256,'Wrong Windows document payload roster')
 return true
}
export async function verifyWindowsLaunch(root,m,{signal=new AbortController().signal,onProgress=()=>{}}={}){
 assertWindowsAssemblyNotLaunchable(m)
 verifyWindowsDocumentOuterManifest(m)
 const {files,alias,componentAliases=[],total}=startupInventory(m)
 let completed=0
 const progress=()=>{signal.throwIfAborted();onProgress({completed,total})}
 progress()
 // Pinned manifest and launcher are also checked by the owning carrier before
 // the launcher's execution. This rechecks the actual direct boot inputs.
 for(const name of files){
   signal.throwIfAborted()
   const p=resolve(root,name),entry=m.files[name],s=await lstat(p)
   assert(inRoot(root,p)&&s.isFile()&&!s.isSymbolicLink()&&same(await physicalRealpath(p),p),'Nonphysical startup file '+name)
   assert.equal(s.size,entry.size,'Startup file size drift '+name)
   assert.equal(await hashFile(p,entry.size,signal),entry.sha256,'Startup file hash drift '+name)
   completed++;progress()
 }
 for(const a of [alias,...componentAliases]){
   signal.throwIfAborted()
   const p=resolve(root,a.name),t=resolve(root,a.target),s=await lstat(p)
   assert(inRoot(root,p)&&inRoot(root,t)&&same(await physicalRealpath(t),t),'Startup alias target drift')
   assert(s.isSymbolicLink()&&same(junctionTarget(await readlink(p)),t)&&same(await physicalRealpath(p),t),'Startup junction backlink or drift')
   completed++;progress()
 }
 return m
}
/** Exact full-byte Windows verification. The bounded worker pool enumerates all
 * physical paths once, retains per-file canonical path/type/size/hash checks,
 * verifies every realized alias, and rejects extras or missing inventory.
 * No metadata freshness cache or unverified imports of application code. */
export async function physicalWindows(root,m,realized,{signal,onProgress=()=>{}}={}){
 validateWindowsInventory(m,root)
 verifyWindowsDocumentOuterManifest(m)
 const abort=new AbortController()
 const lifetime=signal?AbortSignal.any([signal,abort.signal]):abort.signal
 const total=Object.keys(m.files).length+(realized?Object.keys(m.links).length:0)
 const seen=new Set()
 let completed=0,lastProgress=performance.now(),failure
 const progress=()=>{onProgress({completed,total});lastProgress=performance.now()}
 lifetime.throwIfAborted()
 progress()
 async function* walk(dir){
   lifetime.throwIfAborted()
   for(const n of await readdir(dir)){
     lifetime.throwIfAborted()
     const p=join(dir,n),name=rel(root,p)
     if(name===manifestName){
       const s=await lstat(p)
       assert(s.isFile()&&!s.isSymbolicLink()&&same(await physicalRealpath(p),p),'Runtime manifest not physical')
       continue
     }
     if(Object.hasOwn(m.links,name)){
       assert(realized,'Archive includes pre-created alias '+name)
       yield {name,p,alias:true}
     }else if(Object.hasOwn(m.files,name)){
       yield {name,p,alias:false}
     }else{
       const s=await lstat(p)
       assert(s.isDirectory()&&!s.isSymbolicLink()&&same(await physicalRealpath(p),p),'Unexpected file/link '+name)
       yield* walk(p)
     }
   }
 }
 const entries=walk(root)
 async function worker(){
   try{
     for(;;){
       lifetime.throwIfAborted()
       const {done,value}=await entries.next()
       if(done)return
       const {name,p,alias}=value,s=await lstat(p)
       assert(inRoot(root,p))
       if(alias){
         const t=resolve(root,m.links[name]);assert(inRoot(root,t)&&same(await physicalRealpath(t),t),'Alias target drift '+name)
         if(m.linkTypes[name]==='junction'){
           assert(s.isSymbolicLink()&&same(junctionTarget(await readlink(p)),t)&&same(await physicalRealpath(p),t),'Junction backlink or drift '+name)
         }else{
           const item=m.files[m.links[name]]
           assert(s.isFile()&&!s.isSymbolicLink()&&same(await physicalRealpath(p),p),'Nonphysical file alias '+name)
           assert.equal(s.size,item.size,'File alias size drift '+name)
           assert.equal(await hashFile(p,item.size,lifetime),item.sha256,'File alias drift '+name)
         }
       }else{
         const item=m.files[name]
         assert(s.isFile()&&!s.isSymbolicLink()&&same(await physicalRealpath(p),p),'Nonphysical runtime file '+name)
         assert.equal(s.size,item.size,'Runtime file size drift '+name)
         assert.equal(await hashFile(p,item.size,lifetime),item.sha256,'Runtime file hash drift '+name)
       }
       lifetime.throwIfAborted()
       assert(!seen.has(name),'Duplicate physical inventory entry '+name);seen.add(name)
       completed++
       if(performance.now()-lastProgress>=1000)progress()
     }
   }catch(error){
     if(failure===undefined)failure=error
     abort.abort(error)
   }
 }
 await Promise.all(Array.from({length:verifyConcurrency},()=>worker()))
 await entries.return()
 if(failure!==undefined)throw failure
 lifetime.throwIfAborted()
 for(const name of Object.keys(m.files))assert(seen.has(name),'Missing runtime file '+name)
 for(const name of Object.keys(m.links))assert(realized===seen.has(name),'Alias materialization state '+name)
 assert.equal(completed,total,'Incomplete runtime inventory')
 verifyWindowsAssemblyPhysicalMetadata(root,m)
 progress()
 lifetime.throwIfAborted()
 return m
}
async function realizeWindows(root,{onProgress}={}){
 assert(windows,'Directory aliases must be realized natively on Windows')
 root=realpathSync(root);const m=jread(join(root,manifestName))
 assert.equal(m.platform,'win32');assert.equal(m.arch,process.arch);assert.equal(m.kind,'PAIR-Web-Pi-runtime-prototype')
 assert.equal(m.node,process.versions.node)
 await physicalWindows(root,m,false,{onProgress:onProgress?.('payload')})
 const linkProgress=onProgress?.('aliases'),totalLinks=Object.keys(m.links).length
 let linked=0,last=performance.now();linkProgress?.({completed:0,total:totalLinks})
 for(const [name,target] of Object.entries(m.links)){
   const p=resolve(root,name),t=resolve(root,target)
   assert(inRoot(root,p)&&inRoot(root,t)&&same(realpathSync(t),t),'Alias target escaped')
   mkdirSync(dirname(p),{recursive:true})
   assert(same(realpathSync(dirname(p)),dirname(p))&&!existing(p),'Alias parent is not physical')
   if(m.linkTypes[name]==='junction')symlinkSync(t,p,'junction')
   else copyFileSync(t,p)
   linked++;if(performance.now()-last>=1000){linkProgress?.({completed:linked,total:totalLinks});last=performance.now()}
 }
 linkProgress?.({completed:linked,total:totalLinks})
 return await physicalWindows(root,m,true,{onProgress:onProgress?.('installed')})
}
const sort=(a,b)=>a.localeCompare(b,'en')
function gitHead(root) {
 const query=args=>{const g=spawnSync('git',['-C',root,...args],{encoding:'utf8'});assert.equal(g.status,0);return g.stdout.trim()}
 assert(same(realpathSync(query(['rev-parse','--show-toplevel'])),realpathSync(root)),'Unexpected parent Git repository')
 return query(['rev-parse','--verify','HEAD'])
}
async function materialize({source,build,out,receipt,derivedSource,inspectorFocus}) {
 assert(['darwin','win32'].includes(process.platform),'Native Mac or Windows only')
 if(windows)assert.equal(process.arch,'x64','Native win32-x64 build required')
 source=realpathSync(source);build=realpathSync(build);out=resolve(out)
 assert(!existing(out),'Choose a new empty destination')
 assert(same(realpathSync(dirname(out)),dirname(out)),'Output parent must exist and have no symlink components')
 assert(!under(build,out)&&!under(out,build)&&!under(source,out),'Destination overlaps source or prepared tree')
 const upstream=realpathSync(join(build,'upstream')), marker=jread(join(build,'pair-source-build.json'))
 const canonical=marker.product==='PAIR-Web-canonical/native-source-only'
 assert.equal(marker.status,canonical?'canonical-source-components-only':'ready');assert.equal(marker.commit,gitHead(source))
 assert.equal(marker.dshCommit,gitHead(upstream));assert.equal(marker.node,process.versions.node)
 const {upstreamLock}=await import(pathToFileURL(join(source,'apps/pair-web/upstream.mjs')).href)
 const {factoryDigest,verifyReady}=await import(pathToFileURL(join(source,'apps/pair-web/composition.mjs')).href)
 const {verifyNativeProviderStage}=await import(pathToFileURL(join(source,'packages/host-integration/build-provider.mjs')).href)
 const rc3=canonical||marker.product==='PAIR-Web-0.4.0-rc.3/native-source'
 let sourceId
 if(rc3){
   assert(windows,'RC3 Windows candidate materialization only')
   const {verifyRc3SourceBuild,verifyCanonicalSourceBuild}=await import(pathToFileURL(join(source,'qualification/windows-rc3/source-build-receipt.mjs')).href)
   sourceId=await (canonical?verifyCanonicalSourceBuild:verifyRc3SourceBuild)({source,build,receipt})
 }else{
   const {localSourceIdentity}=await import(pathToFileURL(join(source,'scripts/pair-release-manifest.mjs')).href)
   sourceId=localSourceIdentity('pair-v0.4.0-rc.2',{candidate:true})
   assert.equal(marker.product,'PAIR-Web-0.4.0-rc.2/native-source')
 }
 assert.equal(marker.commit,sourceId.pairCommit)
 const dshOrigin=jread(join(source,'vendor/dsh-origin.json'))
 const gtree=(root,expr)=>{const r=spawnSync('git',['-C',root,'rev-parse',expr],{encoding:'utf8'});assert.equal(r.status,0);return r.stdout.trim()}
 assert.equal(dshOrigin.tree,upstreamLock.tree)
 assert.equal(dshOrigin.commit,marker.dshCommit)
 assert.equal(gtree(source,'HEAD:vendor/dsh'),dshOrigin.tree)
 assert.equal(gtree(upstream,'HEAD^{tree}'),dshOrigin.tree)
 assert.deepEqual(jread(join(upstream,'.pair-upstream-origin.json')),{source:'vendored-git-tree',commit:dshOrigin.commit,tree:dshOrigin.tree,lock:upstreamLock.pnpmLockSha256})
 assert.equal(marker.platform,process.platform);assert.equal(marker.arch,process.arch)
 const providerLock=jread(join(source,'packages/host-integration/provider/source.lock.json'))
 assert.equal(providerLock.providerRevision,providerLock.uiRevision)
 assert.equal(providerLock.upstreamCommit,marker.dshCommit)
 if(!rc3)assert.equal(providerLock.providerRevision,sourceId.provider.revision)
 assert.equal(providerLock.piRuntime.version,'1.12.0')
 if(!rc3){await verifyReady({upstream});await verifyNativeProviderStage(join(upstream,'node_modules/@pair/llm-provider'))}
 const evidence=jread(receipt), markerSha=sha(readFileSync(join(build,'pair-source-build.json')))
 if(canonical){
   assert.equal(evidence.source,marker.commit);assert.equal(evidence.dsh,marker.dshCommit)
   assert.equal(evidence.sourceBuildSha256,markerSha)
 }else{
 assert.equal(evidence.pair,marker.commit);if(!rc3)assert.equal(evidence.provider,providerLock.providerRevision)
 assert.equal(evidence.platform,marker.platform+'-'+marker.arch)
 assert.equal(evidence.normalPrepare,true);if(!rc3)assert.equal(evidence.buildGates,10)
 assert.equal(evidence.upstreamBuildGates,10)
 assert.equal(evidence.dsh,marker.dshCommit)
 assert.equal(evidence.receiptHashes['build/pair-source-build.json'],markerSha)
 }
 const sourceDev=join(source,'packages/host-integration')
 const providerHashes={}
 if(rc3)Object.assign(providerHashes,sourceId.providerHashes)
 else for(const [f,h] of Object.entries(providerLock.output)){
   const found=sha(readFileSync(join(upstream,'node_modules/@pair/llm-provider',f)));assert.equal(found,h,'Provider output drift '+f);providerHashes[f]=found
 }
 const modelUiHashes={}
 for(const [f,h] of Object.entries(rc3?sourceId.modelUiHashes:jread(join(sourceDev,'models-ui/outputs.json')))){
   const found=sha(readFileSync(join(upstream,'packages/client/ui-settings-models/src/client',f)));assert.equal(found,h,'Models UI source drift '+f);modelUiHashes[f]=found
 }
 const factorySha=sha(readFileSync(join(upstream,'.pair-factory/index.mjs')))
 assert.equal(factorySha,canonical?sourceId.factorySha256:factoryDigest(process.platform))
 const dshLockSha=sha(readFileSync(join(upstream,'pnpm-lock.yaml')))
 assert.equal(dshLockSha,canonical?sourceId.dshLockSha256:upstreamLock.pnpmLockSha256)
 const provenance={productVersion:sourceId.packageVersion,scope:'private-native-candidate',dshTree:dshOrigin.tree,markerSha256:markerSha,baselineReceiptSha256:sha(readFileSync(receipt)),factorySha256:factorySha,dshLockSha256:dshLockSha,providerSourceLockSha256:sha(readFileSync(join(sourceDev,rc3?'provider/canonical.lock.json':'provider/source.lock.json'))),providerHashes,modelUiHashes,
   note:'Derived from exact independently tested compiled source; manifest is prototype inventory, release requires separate trusted artifact digest.'}

 // A focused derivative is never represented as the unmodified baseline.
 // Verify exact locked source before accepting the local compiler output.
 let focus=null, derivative=null
 if(derivedSource||inspectorFocus){
   throw Error('PAIR v0.4.0-rc.2 candidate requires one exact full native source build, not a focused derivative')
   assert(!windows,'Focused Mac derivative is not a native Windows build')
   assert(derivedSource&&inspectorFocus,'Both derivative source and focused output required')
   derivedSource=realpathSync(derivedSource);inspectorFocus=realpathSync(inspectorFocus)
   const git=(args)=>{const r=spawnSync('git',['-C',derivedSource,...args],{encoding:'utf8'});assert.equal(r.status,0);return r.stdout.trim()}
   assert.equal(git(['status','--porcelain']),'','Derivative source must be committed and clean')
   git(['merge-base','--is-ancestor',marker.commit,'HEAD'])
   const allowed=new Set(['scripts/pair-runtime-prototype.mjs','scripts/pair-release-manifest.mjs','tests/pair-runtime-prototype.test.mjs','tests/pair-release-manifest.test.mjs',
     'patches/dsh/inspector-css-path.patch','patches/dsh/inspector-css-path.lock.json',
     'apps/pair-web/composition.mjs','apps/pair-web/launcher.test.mjs'])
   for(const name of git(['diff','--name-only',marker.commit,'HEAD']).split('\n'))assert(allowed.has(name)||name.startsWith('docs/pair-web/'),'Unexpected derivative change '+name)
   const lockPath=join(derivedSource,'patches/dsh/inspector-css-path.lock.json')
   const path='packages/experimental/inspector/scripts/devtools/vite.ts'
   const [before,after]=jread(lockPath)[path]
   const original=join(upstream,path), patched=join(inspectorFocus,'scripts/devtools/vite.ts')
   assert.equal(sha(readFileSync(original)),before);assert.equal(sha(readFileSync(patched)),after)
   const frontend=join(inspectorFocus,'lib/devtools'), resourceManifest=join(frontend,'resource-manifest.json'), resource=jread(resourceManifest)
   const baseResource=jread(join(upstream,'packages/experimental/inspector/lib/devtools/resource-manifest.json'))
   for(const k of ['source','version','revision','builder'])assert.equal(resource[k],baseResource[k])
   const expected=new Map(resource.files.map(x=>[x.path,x]))
   assert.equal(expected.size,resource.files.length)
   const check=(dir)=>{for(const name of readdirSync(dir)){const p=join(dir,name),s=lstatSync(p)
     if(s.isDirectory())check(p);else{
       assert(s.isFile()&&realpathSync(p)===p)
       const key=rel(frontend,p);if(key==='resource-manifest.json')continue
       const x=expected.get(key),b=readFileSync(p);assert(x);assert.equal(b.length,x.bytes);assert.equal(sha(b),x.sha256)
       if(/\.(js|map)$/.test(key)){assert(!b.includes(Buffer.from('/Volumes/'))&&!b.includes(Buffer.from('/Users/')),'Producer path leak '+key)}
       expected.delete(key)
     }
   }}
   check(frontend);assert.equal(expected.size,0)
   focus={path,patched,frontend}
   derivative={pair:gitHead(derivedSource),baselinePair:marker.commit,inspectorSourceBeforeSha256:before,inspectorSourceAfterSha256:after,
      inspectorLockSha256:sha(readFileSync(lockPath)),inspectorResourceManifestSha256:sha(readFileSync(resourceManifest)),
      compiler:resource.builder,frontendNpmVersion:resource.version,frontendRevision:resource.revision,frontendFileCount:resource.files.length,
      note:'Focused local Inspector compilation only; all other product runtime payload from exact baseline build.'}
 }
 // Every production edge is resolved by the actual prepared Node package layout.
 // Also retain all *installed* optional peers, like the stock package set.
 const root=join(upstream,'apps/cli'), pnpmPackage=realpathSync(join(upstream,'node_modules/pnpm')), queue=[root,pnpmPackage], nodes=new Map(), links=new Map(), unresolved=[]
 const nativeDocument=marker.documentRuntime
 let donor=null,windowsAssembly=null,docOverlays=[],nativeComponents
 // Only the previously qualified physical Python sub-inventory is reused.
 // Host, plugins, provider and all JS assets always come from the actual current build.
 if(rc3){
   assert.equal(marker.documentRuntime.manifestSha256,winDocRecord.manifestSha256)
   const {verifyWindowsDocumentComponent}=await import(pathToFileURL(join(source,'apps/pair-web/windows-document-runtime.mjs')).href)
   const componentRoot=realpathSync(nativeDocument.componentRoot)
   assert(!under(componentRoot,out)&&!under(out,componentRoot),'Assembly destination overlaps verified document component')
   assert.equal((await verifyWindowsDocumentComponent(componentRoot)).manifestSha256,winDocRecord.manifestSha256)
   const {observeWindowsAssemblySignatures}=await import(pathToFileURL(join(source,'apps/pair-web/windows-product-assembly.mjs')).href)
   assert.deepEqual(observeWindowsAssemblySignatures(componentRoot),nativeDocument.signatures)
   checkWindowsAssemblySignatures(nativeDocument.signatures)
   windowsAssembly={scope:canonical?canonicalScope:rc3Scope,document:nativeDocument}
   queue.push(join(upstream,'packages/util/text-secrets'))
 }else if(nativeDocument){
   assert(!windows&&process.arch==='arm64'&&marker.kbLite?.prepared===true,'Mac-native document/KB source build required')
   const donorRoot=realpathSync(nativeDocument.runtimeRoot)
   assert(!under(donorRoot,out)&&!under(out,donorRoot),'Candidate cannot write into its source donor')
   const qualified=await verifyMacInSubprocess(donorRoot,{manifestSha256:nativeDocument.outerManifestSha256})
   assert.equal(qualified.documentRuntimeManifestSha256,nativeDocument.manifestSha256)
   const donorManifest=jread(join(donorRoot,manifestName))
   const document=donorManifest.nativeComponents.documentProcessing
   assert.equal(document.manifestSha256,nativeDocument.manifestSha256);assert.equal(document.releaseQualified,false)
   const {verifyDocumentProcessingPlugin}=await import(pathToFileURL(join(source,'apps/pair-web/document-processing-runtime.mjs')).href)
   const {verifyKcLiteNativeStage}=await import(pathToFileURL(join(source,'apps/pair-web/kb-lite-native.mjs')).href)
   const common=await verifyDocumentProcessingPlugin({source,upstream})
   const lite=await verifyKcLiteNativeStage({sourceRoot:join(source,'plugins/kb-lite'),stagedRoot:join(upstream,'.pair-plugins/kb-lite')})
   assert.equal(lite.revision,marker.kbLite.component.revision)
   assert.equal(lite.files,marker.kbLite.component.files);assert.equal(lite.bytes,marker.kbLite.component.bytes)
   donor={root:donorRoot,manifest:donorManifest,document,common,lite}
   docOverlays=['35-document-processing.patch.yml','40-kb-lite.patch.yml']
   // This helper is loaded by the native credential scanner through the
   // current installation's explicit host root, not an NPM import edge.
   queue.push(join(upstream,'packages/util/text-secrets'))
   assert.equal(sha(readFileSync(join(upstream,'packages/util/text-secrets/lib/index.js'))),'85905b6ea6cad058ac626fa7c3b5d964b47c80e6665ee0eeff7183c64c6bd302')
 }else if(marker.windowsAssembly){
   assert(windows&&[winAssemblyScope,winProductScope].includes(marker.windowsAssembly.scope)&&evidence.scope===marker.windowsAssembly.scope,'Native full source assembly requires exact scope/receipt')
   const {verifyWindowsSourceAssembly}=await import(pathToFileURL(join(source,'scripts/pair-web.mjs')).href)
   windowsAssembly=await verifyWindowsSourceAssembly({marker:marker.windowsAssembly,work:build,upstream})
   assert(!under(windowsAssembly.document.componentRoot,out)&&!under(out,windowsAssembly.document.componentRoot),'Assembly destination overlaps verified document component')
   docOverlays=['35-document-processing.patch.yml','40-kb-lite.patch.yml']
   queue.push(join(upstream,'packages/util/text-secrets'))
   assert.equal(sha(readFileSync(join(upstream,'packages/util/text-secrets/lib/index.js'))),'85905b6ea6cad058ac626fa7c3b5d964b47c80e6665ee0eeff7183c64c6bd302')
 }else assert(windows,'Final Mac candidate must include its qualified shared document runtime and KB Lite')
 const ancestors=p=>{const result=[];for(let now=p;under(upstream,now);now=dirname(now)){result.push(now);if(now===upstream)break}return result}
 function resolvePackage(p,name) {
   for(const a of ancestors(p)){
     const candidate=join(a,'node_modules',name)
     if(!existsSync(join(candidate,'package.json')))continue
     const exact=realpathSync(candidate)
     assert(inRoot(upstream,exact),'Dependency resolves outside prepared root: '+name)
     return {candidate,exact}
   }
 }
 assert.equal(jread(join(pnpmPackage,'package.json')).version,'11.28.5');
 function addLink(from,to){if(from===to)return;assert(!links.has(from)||links.get(from)===to,'Conflicting link '+from);links.set(from,to)}
 while(queue.length){
  const pkg=queue.shift();if(nodes.has(pkg))continue
  const m=jread(join(pkg,'package.json'));assert(typeof m.name==='string')
  nodes.set(pkg,m)
  const deps={...m.dependencies,...m.peerDependencies,...m.optionalDependencies}
  for(const [name,requested] of Object.entries(deps)){
   let item=resolvePackage(pkg,name)
   // These native adapters resolve their peer services through their explicit
   // actual CLI install anchor (see native-plugin / pair-native-plugin).
   if(!item&&['@pair/kb-lite','@pair/document-processing'].includes(m.name)&&Object.hasOwn(m.peerDependencies??{},name)){
     item=resolvePackage(root,name)
     if(item)assert.equal(jread(join(item.exact,'package.json')).version,requested,'Native adapter peer version changed')
   }
   const optional=Object.hasOwn(m.optionalDependencies??{},name)||m.peerDependenciesMeta?.[name]?.optional===true
   if(!item){assert(optional,'Missing required production edge '+m.name+' -> '+name);unresolved.push({package:m.name,name,requested});continue}
   addLink(item.candidate,item.exact);queue.push(item.exact)
  }
 }
 const names=new Set([...nodes.values()].map(m=>m.name))
 for(const name of optionalBundles)assert(names.has(name),'Missing retained optional bundle '+name)
 for(const name of deniedDefault)assert(!names.has(name),'Unexpected default build/on-demand package '+name)
 for(const name of ['@pair/agent-factory','@pair/brand',...(rc3?[]:['@pair/llm-provider','@pair/skill-center','@pair/meeting-notes']),'@pair/workflow-history','@deepseek-ai/dsh-web-app','@deepseek-ai/dsh-web-frontend','@deepseek-ai/dsh-base','@deepseek-ai/dsh-sdk-minimal','@deepseek-ai/dsh-office-kit','node-pty'])assert(names.has(name),'Missing root '+name)
 if(rc3){for(const n of retiredNames(canonical))assert(!names.has(n),'Superseded installation owner '+n);assert(names.has('@deepseek-ai/dsh-util-text-secrets'))}
 else if(donor||windowsAssembly)for(const name of ['@pair/document-processing','@pair/kb-lite','@deepseek-ai/dsh-util-text-secrets'])assert(names.has(name),'Missing native document component '+name)
 // Validate bare plugin mentions in the actual preset/overlay surface.
 const patchFiles=[
 ...['base','sdk-minimal','web-app'].map(x=>join(upstream,'packages/bundle',x,'cordis.patch.yml')),
 join(upstream,'packages/bundle/web-app/cua.patch.yml'),
 ...readdirSync(join(upstream,'packages/bundle/web-app/presets')).filter(x=>x.endsWith('.patch.yml')).map(x=>join(upstream,'packages/bundle/web-app/presets',x)),
 ...(rc3?rc3ProfileLayers.map(x=>join(build,'rc3-profile-layers',x)):overlaySources.map(x=>join(source,x))),...docOverlays.map(x=>join(source,'apps/pair-web/profiles',x))]
 const pluginMentions=new Set()
 for(const path of patchFiles){
  const b=readFileSync(path,'utf8')
  for(const match of b.matchAll(/^\s*(?:-\s*)?name:\s*['"]?(@[\w.-]+\/[\w.-]+)(?:\/[^\s'"]+)?['"]?\s*$/gm)) pluginMentions.add(match[1])
 }
 for(const n of pluginMentions)assert(names.has(n)||(rc3&&n==='@pair/llm-provider-canonical')||(canonical&&n==='@pair/llm-provider-models-ui'),'Bare plugin missing from production graph: '+n)
 // Preserve only actual existing links to selected packages (including
 // dynamic Cordis lookups that resolve outside an explicitly declared edge).
 const moduleDirs=new Set([...nodes.keys()].flatMap(p=>ancestors(p).map(x=>join(x,'node_modules'))))
 for(const mod of moduleDirs){
   if(!existsSync(mod)||!statSync(mod).isDirectory())continue
   for(const entry of readdirSync(mod)){
    if(entry.startsWith('.'))continue
    const first=join(mod,entry)
    let paths=[first]
    if(entry.startsWith('@')&&statSync(first).isDirectory()) paths=readdirSync(first).map(x=>join(first,x))
    for(const path of paths){
      if(!existsSync(join(path,'package.json')))continue
      const real=realpathSync(path)
      if(nodes.has(real))addLink(path,real)
    }
   }
 }
 if(windows){
   // Read metadata only before any output is created. Native pnpm already
   // uses its Windows 60-char virtual-store names; do not change OS policy.
   const paths=new Set([manifestName,'pair-runtime-prototype.mjs',...(rc3?[...sourceId.seedFiles,...profileHelperFiles(canonical)]:overlays.map(x=>integration+'/'+x))])
   const collect=(root,dir,prefix)=>{for(const n of readdirSync(dir)){
     if(n==='node_modules'||n==='.git')continue
     const p=join(dir,n),name=prefix+'/'+rel(root,p),st=lstatSync(p)
     if(name==='upstream/apps/cli/tests/profiles/acp/cordis.yml')continue
     paths.add(name)
     if(st.isDirectory()&&!st.isSymbolicLink())collect(root,p,prefix)
   }}
   for(const pkg of nodes.keys())collect(upstream,pkg,'upstream')
   if(windowsAssembly){
     const sourceComponent=windowsAssembly.document.componentRoot
     collect(sourceComponent,sourceComponent,'native/document-processing')
     for(const name of docOverlays)paths.add(integration+'/source-dev/'+name)
     paths.add(rc3?'release-info/windows-rc3-signed-components.json':winAssemblyReceipt)
   }
   for(const [from,to] of links){paths.add('upstream/'+rel(upstream,from));paths.add('upstream/'+rel(upstream,to))}
   for(const [from,to] of noticeSources){
     const p=join(source,from);assert(statSync(p).isDirectory(),'Missing runtime notice directory '+from);collect(p,p,integration+'/'+to)
   }
   const measured=[...paths].map(p=>p.startsWith('/')?p.slice(1):p).map(name=>{windowsPath(name);return {name,relative:name.length,full:join(out,name).length}})
   const histogram={entries:measured.length,longestRelative:measured.reduce((max,x)=>Math.max(max,x.relative),0),longestFull:measured.reduce((max,x)=>Math.max(max,x.full),0),over240:measured.filter(x=>x.full>240).length}
   console.log(JSON.stringify({windowsPathPreflight:histogram}))
   assert.equal(histogram.over240,0,'Use a shorter ordinary Windows runtime directory; no long-path policy change. Longest relative path: '+measured.sort((a,b)=>b.full-a.full)[0]?.name)
 }
 mkdirSync(out,{recursive:true,mode:0o700})
 const outputUpstream=join(out,'upstream');mkdirSync(outputUpstream)
 const records=new Map(), symlinks=new Map(), omissions=[]
 function copyRegular(src,dst) {
   const name=rel(out,dst)
   if(records.has(name))return
   const s=lstatSync(src);assert(s.isFile(),'Not a regular source file '+src)
   mkdirSync(dirname(dst),{recursive:true})
   copyFileSync(src,dst);chmodSync(dst,s.mode&0o777)
   const bytes=readFileSync(dst)
   records.set(name,{size:bytes.length,sha256:sha(bytes),mode:s.mode&0o777})
 }
 function stageOwn(pkg,dir=pkg) {
   for(const n of readdirSync(dir)){
    if(n==='node_modules'||n==='.git')continue
    const src=join(dir,n), dst=join(outputUpstream,rel(upstream,src)), s=lstatSync(src)
    if(focus&&rel(upstream,src)===focus.path){copyRegular(focus.patched,dst);continue}
    if(focus&&rel(upstream,src)==='packages/experimental/inspector/lib/devtools'){
      const copyFocused=(p)=>{for(const name of readdirSync(p)){const f=join(p,name);if(lstatSync(f).isDirectory())copyFocused(f);else copyRegular(f,join(dst,rel(focus.frontend,f)))}}
      copyFocused(focus.frontend);continue
    }
    if(windows&&rel(upstream,src)==='apps/cli/tests/profiles/acp/cordis.yml'){
      omissions.push({path:rel(upstream,src),reason:'CLI test-only snapshot link (including Git Windows text stub)'});continue
    }
    if(s.isSymbolicLink()){
      const target=realpathSync(src)
      if(rel(upstream,src)==='apps/cli/tests/profiles/acp/cordis.yml'){
        assert(rel(upstream,target)==='snapshots/acp/escalation-approved/cordis.yml')
        omissions.push({path:rel(upstream,src),reason:'CLI test-only snapshot symlink'});continue
      }
      assert(inRoot(upstream,target),'Source link escaped: '+src)
      // Native library symlinks may use relative paths; never retain old backlink.
      symlinks.set(dst,join(outputUpstream,rel(upstream,target)))
    }else if(s.isDirectory())stageOwn(pkg,src)
    else if(s.isFile())copyRegular(src,dst)
    else throw Error('Unexpected package entry '+src)
   }
 }
 for(const pkg of nodes.keys())stageOwn(pkg)
 for(const [from,to] of links)symlinks.set(join(outputUpstream,rel(upstream,from)),join(outputUpstream,rel(upstream,to)))
 const linkTypes={}
 for(const [path,target] of symlinks){
   mkdirSync(dirname(path),{recursive:true})
   assert(!existing(path),'Link collides with a regular package '+path)
   if(windows){
     linkTypes[rel(out,path)]=lstatSync(target).isDirectory()?'junction':'copy'
   }else{
     const link=relative(dirname(path),target)
     assert(!isAbsolute(link),'Absolute links prohibited')
     symlinkSync(link,path,lstatSync(target).isDirectory()?'dir':'file')
   }
 }
 // Copy explicit PAIR launcher layers; optional bundled skill baseline and
 // engineering content are retained by package-own copy, not npm files lists.
 if(rc3){
   for(const n of profileHelperFiles(canonical)){
     let src
     if(canonicalUpdatePrograms.includes(n)){
       const prefix='distribution/enterprise-update/native-panel/'
       src=n.startsWith(prefix)?join(build,'canonical-update-panel',n.slice(prefix.length)):join(source,n)
     }else if(n.startsWith('apps/pair-web/'))src=join(source,n)
     else{
       const short=n.slice('pair-standard-profile/'.length),name=short.split('/').at(-1)
       src=short.startsWith('windows-verifier/')?join(source,name==='standard-package-win-observer.py'?'apps/pair-web':'plugins/kb-lite/runtime',name):join(source,'apps/pair-web',short)
     }
     copyRegular(src,join(out,n))
   }
   for(const n of sourceId.seedFiles){
     const f=n.startsWith('pair-standard-seeds/profile-layers/')?join(build,'rc3-profile-layers',n.split('/').at(-1)):join(build,n)
     copyRegular(f,join(out,n));assert.equal(records.get(n).sha256,sourceId.seedHashes[n])
   }
 }else for(const [i,x] of overlays.entries())copyRegular(join(source,overlaySources[i]),join(out,integration,x))
 for(const [from,to] of noticeSources){
  const base=join(source,from)
  assert(statSync(base).isDirectory(),'Missing runtime notice directory '+from)
  {
   const copyDir=p=>{for(const x of readdirSync(p)){const f=join(p,x);if(lstatSync(f).isDirectory())copyDir(f);else copyRegular(f,join(out,integration,to,rel(base,f)))}}
   copyDir(base)
  }
 }
 if(donor){
   for(const [p,record] of Object.entries(donor.manifest.files)){
     if(!p.startsWith(documentRoot+'/'))continue
     copyRegular(join(donor.root,p),join(out,p))
     assert.deepEqual(records.get(p),record,'Physical document payload changed while copying '+p)
   }
   for(const [p,target] of Object.entries(donor.manifest.links)){
     if(!p.startsWith(documentRoot+'/'))continue
     assert(target.startsWith(documentRoot+'/'),'Document donor alias outside shared runtime')
     const path=join(out,p),dest=join(out,target),link=relative(dirname(path),dest)
     assert(!isAbsolute(link)&&!existing(path))
     symlinkSync(link,path,'file');symlinks.set(path,dest)
   }
   for(const x of docOverlays)copyRegular(join(source,'apps/pair-web/profiles',x),join(out,integration,'source-dev',x))
   const componentRel='release-info/kb-lite-component.json'
   mkdirSync(join(out,'release-info'),{recursive:true})
   const component={schema:1,kind:'PAIR-native-KC-Lite-Mac-local-qualification',sourceRevision:marker.commit,
     upstreamRevision:donor.lite.revision,sourceFiles:donor.lite.files,sourceBytes:donor.lite.bytes,
     documentProcessing:{sourceFiles:donor.common.files,sourceBytes:donor.common.bytes,canonicalInterpreter:documentRoot+'/'+documentExe},
     donorManifestSha256:nativeDocument.outerManifestSha256,documentRuntimeManifestSha256:nativeDocument.manifestSha256,
     adHocDonor:true,releaseQualified:false,enterpriseApproval:false,
     scope:'Only interpreter and parser libraries from prior qualified sealed payload; actual new RC1 host and all native plugins built from current source'}
   const componentBytes=Buffer.from(JSON.stringify(component,null,2)+'\n')
   writeFileSync(join(out,componentRel),componentBytes,{mode:0o644,flag:'wx'})
   records.set(componentRel,{size:componentBytes.length,sha256:sha(componentBytes),mode:0o644})
   nativeComponents={documentProcessing:donor.document,kbLite:{kind:component.kind,revision:donor.lite.revision,pythonVersion:donor.document.pythonVersion,
     receipt:componentRel,basePair:marker.commit,baseManifestSha256:nativeDocument.outerManifestSha256,
     portableManifestSha256:donor.document.portableManifestSha256,documentRuntimeManifestSha256:nativeDocument.manifestSha256,
     adHocDonor:true,releaseQualified:false}}
 }
 if(windowsAssembly){
   const componentRoot=windowsAssembly.document.componentRoot,target=join(out,'native/document-processing')
   const copyTree=dir=>{for(const name of readdirSync(dir)){
     const p=join(dir,name),st=lstatSync(p);assert(!st.isSymbolicLink()&&same(realpathSync(p),p),'Unexpected document component alias')
     if(st.isDirectory())copyTree(p);else copyRegular(p,join(target,rel(componentRoot,p)))
   }}
   copyTree(componentRoot)
   const {verifyWindowsDocumentComponent}=await import(pathToFileURL(join(source,'apps/pair-web/windows-document-runtime.mjs')).href)
   assert.equal((await verifyWindowsDocumentComponent(target)).manifestSha256,winDocRecord.manifestSha256)
   const {observeWindowsAssemblySignatures}=await import(pathToFileURL(join(source,'apps/pair-web/windows-product-assembly.mjs')).href)
   const signatures=observeWindowsAssemblySignatures(target)
   assert.deepEqual(signatures,windowsAssembly.document.signatures,'Relocated Python publisher evidence changed')
   for(const x of docOverlays)copyRegular(join(source,'apps/pair-web/profiles',x),join(out,integration,'source-dev',x))
   if(rc3){
     const name='release-info/windows-rc3-signed-components.json',bytes=Buffer.from(JSON.stringify({schema:1,scope:windowsAssembly.scope,pair:marker.commit,releaseQualified:false,signatures},null,2)+'\n')
     mkdirSync(join(out,'release-info'),{recursive:true})
     writeFileSync(join(out,name),bytes,{flag:'wx'})
     records.set(name,{size:bytes.length,sha256:sha(bytes),mode:statSync(join(out,name)).mode&0o777})
     nativeComponents={documentProcessing:winDocRecord}
     if(canonical){
       copyRegular(receipt,join(out,nativeCandidateReceipt))
       copyRegular(join(dirname(receipt),'native-ntfs.tap'),join(out,nativeCandidateTranscript))
       assert.equal(records.get(nativeCandidateReceipt).sha256,provenance.baselineReceiptSha256)
       assert.equal(records.get(nativeCandidateTranscript).sha256,evidence.ntfs.transcriptSha256)
     }
   }else{
   const assembled=(windowsAssembly.scope===winProductScope?makeWindowsProductMetadata:makeWindowsAssemblyMetadata)({pair:marker.commit,documentPlugin:windowsAssembly.documentPlugin,litePlugin:windowsAssembly.litePlugin,
     sourceProvenance:windowsAssembly.sourceProvenance,signatures})
   mkdirSync(join(out,'release-info'),{recursive:true})
   writeFileSync(join(out,assembled.receipt),assembled.bytes,{flag:'wx'})
   records.set(assembled.receipt,{size:assembled.bytes.length,sha256:sha(assembled.bytes),mode:statSync(join(out,assembled.receipt)).mode&0o777})
   nativeComponents=assembled.nativeComponents
   }
 }
 copyRegular(fileURLToPath(import.meta.url),join(out,'pair-runtime-prototype.mjs'))
 // Verify mandatory release-only and language/worker assets retained.
 const requiredAssets=[
 cliPath,'upstream/apps/web/dist/index.html','upstream/packages/bundle/web-app/pair-skill-baseline/pair-bundled-skills',
 ...(rc3?[...sourceId.seedFiles,...profileHelperFiles(canonical)]:['upstream/.pair-plugins/skill-center/content','upstream/.pair-plugins/meeting-notes/assets/capture-worklet.js']),'upstream/.pair-factory/index.mjs','upstream/.pair-factory/PI-AGENT-CORE-LICENSE',
 'upstream/packages/bundle/base/cordis.patch.yml','upstream/packages/bundle/sdk-minimal/cordis.patch.yml',
 'upstream/packages/workspace/workspace/src/default-directory-worker.mjs',
 'upstream/packages/workspace/workspace/lib/index.js',
 ...['DSH-MIT.txt','PI-AGENT-CORE-MIT.txt','THIRD_PARTY_NOTICES.md'].map(n=>integration+'/licenses/'+n),
 ...['upstream-pair.MIT','mattpocock-skills.MIT'].map(n=>integration+'/source-dev/plugins/licenses/'+n)]
 // The plugin manager spawns pnpm via PATH. Bind to selected runtime
 // Node and the retained integrity-pinned pnpm package, never dev PATH.
 if(!windows){
 const pnpmBin=join(out,'bin','pnpm')
 const pnpmShim='#!/bin/sh\nexec "$PAIR_RUNTIME_NODE" "$PAIR_RUNTIME_ROOT/upstream/node_modules/pnpm/bin/pnpm.cjs" "$@"\n'
 mkdirSync(dirname(pnpmBin),{recursive:true})
 writeFileSync(pnpmBin,pnpmShim,{mode:0o755,flag:'wx'})
 records.set(rel(out,pnpmBin),{size:Buffer.byteLength(pnpmShim),sha256:sha(pnpmShim),mode:0o755})
 }
 const linkRecords=Object.fromEntries([...symlinks].map(([a,b])=>[rel(out,a),rel(out,b)]).sort(([a],[b])=>sort(a,b)))
 const manifest={schema:1,kind:'PAIR-Web-Pi-runtime-prototype',platform:process.platform,arch:process.arch,node:process.versions.node,pair:derivative?.pair??marker.commit,dsh:marker.dshCommit,provider:rc3?sourceId.provider.revision:providerLock.providerRevision,
 ...(rc3?{profileStandardBundles:marker.profileStandardBundles}:{}),provenance,derivative,...(nativeComponents?{nativeComponents}:{}),...(windowsAssembly?{platformScope:windowsAssembly.scope,releaseQualified:false}:{}),optionalBundles,excludedDefault:deniedDefault,pluginMentions:[...pluginMentions].sort(sort),optionalUnresolved:unresolved,omissions,
 packages:[...nodes].map(([p,m])=>({name:m.name,version:m.version,path:rel(upstream,p),license:m.license??null})).sort((a,b)=>sort(a.path,b.path)),
 files:Object.fromEntries([...records].sort(([a],[b])=>sort(a,b))),links:linkRecords,...(windows?{linkTypes}:{})}
 manifest.logicalBytes=Object.values(manifest.files).reduce((a,b)=>a+b.size,0)
 writeFileSync(join(out,manifestName),JSON.stringify(manifest,null,2)+'\n',{mode:0o600,flag:'wx'})
 if(windows)await realizeWindows(out)
 for(const item of requiredAssets)assert(existsSync(join(out,item)),'Missing runtime asset '+item)
 const verified=await verify(out,true)
 if(!windows)verifiedMacNativeComponents(out,verified)
 console.log(JSON.stringify({out,packages:nodes.size,files:records.size,links:symlinks.size,logicalBytes:manifest.logicalBytes,manifestSha256:sha(readFileSync(join(out,manifestName)))},null,2))
}
async function verify(root,deep=false,{signal,onProgress,manifestSha256,launchOnly=false}={}){
 root=realpathSync(root)
 const manifestPath=join(root,manifestName),manifestStat=lstatSync(manifestPath)
 assert(manifestStat.isFile()&&!manifestStat.isSymbolicLink()&&same(realpathSync(manifestPath),manifestPath),'Runtime manifest not physical')
 const bytes=readFileSync(manifestPath)
 if(manifestSha256!==undefined){
  assert(/^[a-f0-9]{64}$/.test(manifestSha256),'Invalid pinned manifest checksum')
  assert.equal(sha(bytes),manifestSha256,'Runtime manifest checksum mismatch')
 }
 const m=JSON.parse(bytes)
 assert.equal(m.kind,'PAIR-Web-Pi-runtime-prototype')
 assert.equal(m.platform,process.platform);assert.equal(m.arch,process.arch);assert.equal(m.node,process.versions.node)
 if(windows){
   if(launchOnly)await verifyWindowsLaunch(root,m,{signal,onProgress})
   else await physicalWindows(root,m,true,{signal,onProgress})
   // Check the pinned descriptor again after the last verified byte.
   const finalStat=await lstat(manifestPath)
   assert(finalStat.isFile()&&!finalStat.isSymbolicLink()&&same(await physicalRealpath(manifestPath),manifestPath),'Runtime manifest changed physical identity during verification')
   assert.equal(sha(await readFile(manifestPath,{signal})),sha(bytes),'Runtime manifest changed during verification')
   signal?.throwIfAborted()
   return m
 }
 for(const [name,entry] of Object.entries(m.files)){
  const p=resolve(root,name);assert(inRoot(root,p)&&lstatSync(p).isFile()&&realpathSync(p)===p)
  assert.equal(statSync(p).size,entry.size,'Runtime file size drift '+name)
  if(deep)assert.equal(sha(readFileSync(p)),entry.sha256,'Runtime file hash drift '+name)
 }
 for(const [name,target] of Object.entries(m.links)){
  const p=resolve(root,name), t=resolve(root,target)
  assert(inRoot(root,p)&&inRoot(root,t)&&lstatSync(p).isSymbolicLink())
  assert(!isAbsolute(readlinkSync(p)),'Absolute link '+name)
  assert.equal(realpathSync(p),realpathSync(t),'Backlink or drift '+name)
  assert(inRoot(root,realpathSync(t)),'Resolved outside artifact '+name)
 }
 // Fail closed against any extra untracked file or link, except descriptor.
 const walk=dir=>{for(const n of readdirSync(dir)){const p=join(dir,n), name=rel(root,p), s=lstatSync(p);if(name===manifestName)continue
   if(s.isSymbolicLink())assert(Object.hasOwn(m.links,name),'Unexpected link '+name)
   else if(s.isDirectory())walk(p)
   else assert(s.isFile()&&Object.hasOwn(m.files,name),'Unexpected file '+name)
 }}
 walk(root)
 return m
}
// The official RC4 profile boot installs SIGTERM/SIGINT after asynchronous
// compose. SIGTERM is its graceful supervisor stop (exit 0), SIGINT user exit
// 130. Queue an inherited local stop until this host adds its signal listener.
export function installInheritedSupervisor(target, intervalMs=20){
 const before=new Set(target.listeners('SIGTERM'))
 let requested=false,delivered=false,timer=null
 const flush=()=>{
   if(!requested||delivered||!target.listeners('SIGTERM').some(fn=>!before.has(fn)))return false
   delivered=true
   if(timer!==null){clearInterval(timer);timer=null}
   target.emit('SIGTERM','SIGTERM')
   return true
 }
 const request=()=>{
   if(requested)return
   requested=true
   if(!flush())timer=setInterval(flush,intervalMs)
 }
 const message=msg=>{if(msg?.type==='pair-runtime-stop')request()}
 const cleanup=()=>{
   if(timer!==null){clearInterval(timer);timer=null}
   target.removeListener('message',message)
   target.removeListener('disconnect',request)
   target.removeListener('exit',cleanup)
 }
 target.on('message',message)
 target.once('disconnect',request)
 target.once('exit',cleanup)
 return {flush,cleanup}
}
// Keep the pre-import phase independently cancellable. A Stop received
// while reading the package must never wait for CLI signal registration.
export async function verifyBeforeBoot(target,verifyFn,notifyVerified){
 const abort=new AbortController()
 const cancel=()=>abort.abort(new Error('Runtime verification cancelled'))
 const message=msg=>{if(msg?.type==='pair-runtime-stop')cancel()}
 let interrupted=false
 const interrupt=()=>{interrupted=true;cancel()}
 target.on('message',message)
 target.once('disconnect',cancel)
 target.once('SIGTERM',cancel)
 target.once('SIGINT',interrupt)
 try{
   const result=await verifyFn(abort.signal)
   abort.signal.throwIfAborted()
   await notifyVerified(abort.signal)
   abort.signal.throwIfAborted()
   return {verified:true,result}
 }catch(error){
   if(abort.signal.aborted&&(error===abort.signal.reason||error?.name==='AbortError')){
     return {verified:false,interrupted}
   }
   throw error
 }finally{
   target.removeListener('message',message)
   target.removeListener('disconnect',cancel)
   target.removeListener('SIGTERM',cancel)
   target.removeListener('SIGINT',interrupt)
 }
}
// The child's successful write callback is not the parent's acceptance.
// A carrier-launched verifier waits for an explicit same-manifest authorization
// from the owning IPC channel. No application module is imported otherwise.
export function awaitVerifiedAuthorization(target,{manifestSha256,signal,timeoutMs=30_000}){
 assert(/^[a-f0-9]{64}$/.test(manifestSha256),'Invalid authorized manifest checksum')
 assert(target.connected,'Verification supervisor disconnected')
 signal.throwIfAborted()
 return new Promise((resolve,reject)=>{
   let settled=false,timer
   const finish=(error,updateAuthorization)=>{
     if(settled)return
     settled=true;clearTimeout(timer)
     target.removeListener('message',message)
     target.removeListener('disconnect',disconnect)
     signal.removeEventListener('abort',cancel)
     if(error)reject(error);else resolve(updateAuthorization)
   }
   const message=msg=>{
     if(msg?.type==='pair-runtime-boot-authorized'){
       if(msg.manifestSha256!==manifestSha256)return finish(Error('Verification authorization manifest mismatch'))
       if(signal.aborted)return finish(signal.reason)
       finish(undefined,msg.windowsUpdateAuthorization)
     }
   }
   const cancel=()=>finish(signal.reason)
   const disconnect=()=>finish(signal.aborted?signal.reason:Error('Verification supervisor disconnected'))
   target.on('message',message);target.once('disconnect',disconnect)
   signal.addEventListener('abort',cancel,{once:true})
   timer=setTimeout(()=>finish(Error('Verification authorization timed out')),timeoutMs)
   try{target.send({type:'pair-runtime-verified',manifestSha256},error=>{if(error)finish(error)})}
   catch(error){finish(error)}
 })
}
function sendVerification(message){
 if(process.connected)process.send(message,error=>{
   // A lost parent is handled by the pre-import disconnect listener.
   if(error&&process.connected)process.disconnect()
 })
}
// Mac experiment: ephemeral verification keeps the full descriptor and file
// scan allocations in a child that must exit before the actual Host starts.
// It is not a skip flag, a new authority, or an alternative inventory.
const macVerifierType='pair-mac-runtime-verified', macReceiptLimit=512, macErrorLimit=8192
const nativeLitePaths=Object.freeze({vendorRel:'upstream/.pair-plugins/kb-lite/vendor/knowledge-compiler',
 patchRel:integration+'/source-dev/40-kb-lite.patch.yml'})
const documentRoot='native/document-processing',documentManifest=documentRoot+'/runtime-manifest.json'
const documentPatch=integration+'/source-dev/35-document-processing.patch.yml'
const documentKind='PAIR-native-document-processing-Mac-local-qualification',documentExe='dependencies/python/bin/python3.13'
const documentDonor='3a43d3218b1f87638293cb91011bfc081e2fe592732f5a4198e58ae0635f58ae'
const documentDependencies=Object.freeze({Pillow:'13.0.0',PyYAML:'6.0.3',XlsxWriter:'3.3.7','et-xmlfile':'2.0.0',lxml:'6.2.1',openpyxl:'3.1.5',pypdf:'6.21.4','python-docx':'1.2.0','python-pptx':'1.0.2',typing_extensions:'4.16.0'})
const documentAliases=Object.freeze({'dependencies/python/bin/python':'python3.13','dependencies/python/bin/python3':'python3.13'})
const documentMapping=Object.freeze({pythonPrefix:'dependencies/python/',sourceExecutable:'python/bin/python',targetExecutable:documentExe})
async function macManifestDigest(root,pinned,signal=new AbortController().signal){
 const path=join(root,manifestName),physical=()=>{
   assert.equal(realpathSync(root),root,'Runtime root changed physical identity')
   const st=lstatSync(path)
   assert(st.isFile()&&!st.isSymbolicLink()&&realpathSync(path)===path,'Runtime manifest not physical')
   return st
 }
 const before=physical()
 if(pinned!==undefined)assert(/^[a-f0-9]{64}$/.test(pinned),'Invalid pinned manifest checksum')
 // Stream the large descriptor in the supervisor; never parse it or retain
 // the directory inventory's buffers there.
 let digest
 try{digest=await hashFile(path,before.size,signal)}catch(error){if(error?.name==='AbortError')signal.throwIfAborted();throw error}
 const after=physical()
 for(const key of ['dev','ino','size','mtimeMs','ctimeMs'])assert.equal(after[key],before[key],'Runtime manifest changed during digest')
 if(pinned!==undefined)assert.equal(digest,pinned,'Runtime manifest checksum mismatch')
 return digest
}
function macVerifierReceipt(nonce,manifestSha256,nativeLite,documentRuntimeManifestSha256){
 assert(typeof nonce==='string'&&/^[a-f0-9]{32}$/.test(nonce),'Invalid Mac verification nonce')
 assert(typeof manifestSha256==='string'&&/^[a-f0-9]{64}$/.test(manifestSha256),'Invalid pinned manifest checksum')
 assert(typeof nativeLite==='boolean','Invalid native component receipt')
 assert(documentRuntimeManifestSha256===null||typeof documentRuntimeManifestSha256==='string'&&/^[a-f0-9]{64}$/.test(documentRuntimeManifestSha256),'Invalid shared document runtime receipt')
 assert(!nativeLite||documentRuntimeManifestSha256!==null,'Native KC requires the shared document runtime receipt')
 return JSON.stringify({type:macVerifierType,nonce,manifestSha256,nativeLite,documentRuntimeManifestSha256})+'\n'
}
export function parseMacVerifierReceipt({stdout,code,signal},nonce,manifestSha256){
 assert(code===0&&signal===null,'Mac runtime verifier did not exit normally')
 assert(typeof stdout==='string'&&Buffer.byteLength(stdout)<=macReceiptLimit,'Mac verification receipt too large')
 const receipt=JSON.parse(stdout)
 // Canonical exact single record: no duplicate keys, extra fields, arbitrary
 // paths, trailing text, old nonce or a receipt from another descriptor.
 assert(stdout===macVerifierReceipt(nonce,manifestSha256,receipt.nativeLite,receipt.documentRuntimeManifestSha256),'Mac verification receipt mismatch')
 return {nativeLite:receipt.nativeLite,documentRuntimeManifestSha256:receipt.documentRuntimeManifestSha256}
}
async function verifyMacChild({runtime,'manifest-sha256':manifestSha256,'verifier-nonce':nonce}){
 assert.equal(process.platform,'darwin','Mac verifier only')
 macVerifierReceipt(nonce,manifestSha256,false,null)
 const root=realpathSync(runtime)
 assert.equal(runtime,root,'Verify-only child requires the pinned physical runtime root')
 const checked=verifiedMacNativeComponents(root,await verify(root,true,{manifestSha256}))
 // The pre-scan pin is insufficient by itself. Confirm the physical
 // descriptor again after the complete file/link/inventory walk.
 await macManifestDigest(root,manifestSha256)
 process.stdout.write(macVerifierReceipt(nonce,manifestSha256,checked.nativeLite,checked.documentRuntimeManifestSha256))
}
export async function verifyMacInSubprocess(runtime,{manifestSha256,signal=new AbortController().signal}={}){
 assert.equal(process.platform,'darwin','Mac verifier only')
 signal.throwIfAborted()
 const root=realpathSync(runtime),pin=await macManifestDigest(root,manifestSha256,signal),nonce=randomBytes(16).toString('hex')
 signal.throwIfAborted()
 // The same Node and launcher already in use; no PATH-selected interpreter,
 // alternate source, environment overrides, inherited auth or shell.
 const child=spawn(process.execPath,[fileURLToPath(import.meta.url),'verify-mac-child','--runtime',root,
   '--manifest-sha256',pin,'--verifier-nonce',nonce],{cwd:root,env:{},stdio:['ignore','pipe','pipe'],shell:false})
 const result=await new Promise((resolve,reject)=>{
   let stdout='',stderr='',failure=null,killTimer=null
   const stop=error=>{
     failure??=error
     if(child.exitCode===null&&child.signalCode===null&&!child.killed){
       child.kill('SIGTERM')
       killTimer=setTimeout(()=>{if(child.exitCode===null&&child.signalCode===null)child.kill('SIGKILL')},5000)
       killTimer.unref()
     }
   }
   const cancel=()=>stop(signal.reason)
   child.stdout.on('data',data=>{
     if(Buffer.byteLength(stdout)+data.length>macReceiptLimit)stop(Error('Mac verification receipt too large'))
     else stdout+=data.toString('utf8')
   })
   child.stderr.on('data',data=>{
     if(Buffer.byteLength(stderr)+data.length>macErrorLimit)stop(Error('Mac verification diagnostic too large'))
     else stderr+=data.toString('utf8')
   })
   child.stdout.once('error',stop);child.stderr.once('error',stop)
   child.once('error',error=>{failure??=error})
   child.once('close',(code,sig)=>{
     signal.removeEventListener('abort',cancel);if(killTimer!==null)clearTimeout(killTimer)
     if(failure!==null)return reject(failure)
     if(code!==0||sig!==null)return reject(Error('Mac runtime verification failed: '+(stderr.trim()||String(code??sig))))
     try{resolve(parseMacVerifierReceipt({stdout,code,signal:sig},nonce,pin))}
     catch(error){reject(error)}
   })
   signal.addEventListener('abort',cancel,{once:true});if(signal.aborted)cancel()
 })
 signal.throwIfAborted()
 await macManifestDigest(root,pin,signal)
 signal.throwIfAborted()
 return result
}
async function start({runtime,work,port='0','manifest-sha256':manifestSha256,'full-verify':fullVerify=false,'open-browser':openBrowser=false}){
 assert(!windows||!openBrowser,'Windows browser entry belongs to its native carrier')
 if(windows){
   // Carrier pins this launcher and the descriptor before fork. Recheck the
   // descriptor inside the child; do not trust any user-set skip flag.
   if(manifestSha256!==undefined)assert(process.connected,'Verification supervisor disconnected')
   let checked,windowsUpdateAuthorization
   try{checked=await verifyBeforeBoot(process,signal=>verify(runtime,true,{signal,manifestSha256,launchOnly:manifestSha256!==undefined&&!fullVerify,
     onProgress:progress=>sendVerification({type:'pair-runtime-verification-progress',...progress})}),
     async signal=>{if(manifestSha256!==undefined)windowsUpdateAuthorization=await awaitVerifiedAuthorization(process,{manifestSha256,signal})})
   }catch(error){
     // Fixed error categories are safe to expose; don't leak local paths or
     // host output. The actual assertion still causes a nonzero exit.
     const reason=String(error?.message??'')
     const category=/manifest/i.test(reason)?'manifest':/hash|checksum|size drift|File alias drift/i.test(reason)?'content':error?.code==='ENOENT'?'missing':/inventory|alias|physical|runtime file|junction|unexpected file/i.test(reason)?'inventory':'io'
     if(process.connected)await new Promise(resolve=>process.send({type:'pair-runtime-verification-failed',category},()=>resolve()))
     if(process.connected)process.disconnect()
     throw error
   }
   if(!checked.verified){
     if(checked.interrupted)process.exitCode=130
     if(process.connected)await new Promise(resolve=>process.send({type:'pair-runtime-verification-cancelled',manifestSha256},()=>resolve()))
     if(process.connected)process.disconnect()
     return
   }
   assertWindowsAssemblyNotLaunchable(checked.result)
   requireWindowsProductCarrier(checked.result,manifestSha256,process)
   if(isStandardScope(checked.result.platformScope)){
     // This distinct native scope has passed the carrier's full manifest
     // admission. Never fall back to the old baked profile layers/packages.
     assert(process.connected&&typeof manifestSha256==='string'&&/^[a-f0-9]{64}$/.test(manifestSha256))
     const document=checked.result.nativeComponents?.documentProcessing
     assert(checked.result.profileStandardBundles&&document&&/^[a-f0-9]{64}$/.test(document.manifestSha256))
     assert(windowsUpdateAuthorization===undefined||checked.result.platformScope===canonicalScope)
     return bootVerified({runtime,work,port,manifestSha256,standardProfileManifest:checked.result,documentRuntimeManifestSha256:document.manifestSha256,windowsUpdateAuthorization})
   }
   assert(windowsUpdateAuthorization===undefined)
   return bootVerified({runtime,work,port,manifestSha256,...verifiedWindowsBootComponents(checked.result)})
 }
 if(process.platform==='darwin'){
   const root=realpathSync(runtime)
   const checked=await verifyBeforeBoot(process,signal=>verifyMacInSubprocess(root,{manifestSha256,signal}),()=>{})
   if(!checked.verified){if(checked.interrupted)process.exitCode=130;return}
   return bootVerified({runtime:root,work,port,openBrowser,...checked.result})
 }
 const root=realpathSync(runtime)
 return bootVerified({runtime:root,work,port,openBrowser,...verifiedMacNativeComponents(root,await verify(root,true,{manifestSha256}))})
}
// Compact document sub-inventory only. The complete outer verify() traversal
// is unchanged. These tuples must match the builder's sorted native roster.
function documentRoster(rows){
 const tuples=rows.sort(([a],[b])=>a<b?-1:a>b?1:0).map(([p,r])=>{
   assert(typeof p==='string'&&!isAbsolute(p)&&!p.includes('\\')&&p.split('/').every(x=>x&&x!=='.'&&x!=='..')&&
     (p.startsWith('dependencies/python/')||p.startsWith('licenses/')||p==='PROVENANCE.json'||p==='runtime.json')&&!Object.hasOwn(documentAliases,p),'Invalid document runtime member')
   assert(r&&Number.isSafeInteger(r.size)&&r.size>=0&&Number.isSafeInteger(r.mode)&&r.mode>=0&&r.mode<=0o777&&/^[a-f0-9]{64}$/.test(r.sha256),'Invalid document runtime member pin')
   return [p,r.mode,r.size,r.sha256]
 })
 const logicalBytes=tuples.reduce((n,r)=>n+r[2],0);assert(Number.isSafeInteger(logicalBytes))
 return {memberCount:tuples.length,logicalBytes,rosterSha256:sha(Buffer.from(JSON.stringify(tuples),'utf8'))}
}
function readSealedDocumentFile(root,descriptor,rel,expected){
 const row=descriptor.files[rel],path=join(root,rel),st=lstatSync(path)
 assert(row&&row.sha256===expected&&st.isFile()&&!st.isSymbolicLink()&&realpathSync(path)===path&&st.size===row.size&&(st.mode&0o777)===row.mode,'Unsealed document runtime metadata: '+rel)
 const data=readFileSync(path);assert.equal(sha(data),expected,'Document runtime metadata changed')
 return JSON.parse(data)
}
function verifiedMacNativeComponents(root,descriptor){
 const lite=descriptor.nativeComponents?.kbLite,document=descriptor.nativeComponents?.documentProcessing
 if(document===undefined){
   assert(lite===undefined,'Native KC Lite requires the sealed shared document runtime')
   return {nativeLite:false,documentRuntimeManifestSha256:null}
 }
 assert(process.platform==='darwin'&&process.arch==='arm64','Shared document runtime is not qualified on this platform')
 const manifestSha256=document.manifestSha256
 assert(document.kind===documentKind&&document.manifest===documentManifest&&typeof manifestSha256==='string'&&/^[a-f0-9]{64}$/.test(manifestSha256)&&
   document.pythonVersion==='3.13.2'&&document.portableManifestSha256===documentDonor&&document.adHocDonor===true&&document.releaseQualified===false,'Unqualified shared document runtime')
 const meta=readSealedDocumentFile(root,descriptor,documentManifest,manifestSha256)
 assert.deepEqual(Object.keys(meta).sort(),['schema','kind','python','portableManifestSha256','dependencies','runtimeJsonSha256','aliases','donorPathMapping','memberCount','logicalBytes','rosterSha256','adHocDonor','releaseQualified'].sort(),'Unexpected shared document runtime metadata')
 assert(meta.schema===1&&meta.kind===documentKind&&meta.portableManifestSha256===documentDonor&&meta.adHocDonor===true&&meta.releaseQualified===false,'Incompatible shared document runtime metadata')
 assert.deepEqual(meta.dependencies,documentDependencies,'Shared document dependency roster changed')
 assert.deepEqual(meta.aliases,documentAliases,'Unexpected shared interpreter aliases')
 assert.deepEqual(meta.donorPathMapping,documentMapping,'Unexpected donor path mapping')
 const rows=Object.entries(descriptor.files).filter(([p])=>p.startsWith(documentRoot+'/')&&p!==documentManifest).map(([p,r])=>[p.slice(documentRoot.length+1),r])
 const roster=documentRoster(rows)
 for(const field of ['memberCount','logicalBytes','rosterSha256'])assert.equal(meta[field],roster[field],'Shared document physical roster mismatch: '+field)
 for(const [rel,row] of rows)assert.equal(lstatSync(join(root,documentRoot,rel)).mode&0o777,row.mode,'Shared document runtime mode drift '+rel)
 const donorRoster=documentRoster(rows.filter(([p])=>p!=='runtime.json'))
 for(const required of [documentRoot+'/PROVENANCE.json',documentRoot+'/dependencies/python/lib/python3.13/LICENSE.txt',
    'upstream/.pair-plugins/document-processing/package.json',documentPatch])assert(Object.hasOwn(descriptor.files,required),'Shared document component missing '+required)
 const stock=readSealedDocumentFile(root,descriptor,documentRoot+'/runtime.json',meta.runtimeJsonSha256)
 assert.deepEqual(stock,{desktopVersion:'PAIR-0.3.0-shared-document-runtime-local-qualification',platform:'darwin',arch:'arm64',python:'3.13.2',pythonPackages:documentDependencies,payloadDigest:donorRoster.rosterSha256},'Stock primary runtime metadata mismatch')
 const exeRel=documentRoot+'/'+documentExe,exe=descriptor.files[exeRel],canonical=join(root,exeRel)
 assert(exe&&exe.mode===0o555,'Shared interpreter must be the physical readonly executable')
 assert.deepEqual(meta.python,{relativeExecutable:documentExe,version:'3.13.2',sha256:exe.sha256,bytes:exe.size,mode:exe.mode},'Shared interpreter pin mismatch')
 const declared=Object.fromEntries(Object.entries(descriptor.links).filter(([p])=>p.startsWith(documentRoot+'/')))
 const expected=Object.fromEntries(Object.entries(documentAliases).map(([p,target])=>{
   const relativePath=documentRoot+'/'+p,alias=join(root,relativePath)
   assert(lstatSync(alias).isSymbolicLink()&&readlinkSync(alias)===target&&realpathSync(alias)===canonical,'Invalid direct shared Python interpreter alias')
   return [relativePath,documentRoot+'/'+documentExe]
 }))
 assert.deepEqual(declared,expected,'Unexpected shared document runtime links')
 for(const p of [...Object.keys(descriptor.files),...Object.keys(descriptor.links)])assert(!p.startsWith('native/kb-lite/')&&p!=='native/kb-lite','Duplicate plugin-owned Python/runtime inventory is not allowed')
 if(lite!==undefined){
   assert(lite.kind==='PAIR-native-KC-Lite-Mac-local-qualification'&&lite.revision==='d79386923d6ada7de9c1deb3a5ae93e5a688bd59'&&lite.pythonVersion==='3.13.2'&&
     lite.portableManifestSha256===documentDonor&&lite.documentRuntimeManifestSha256===manifestSha256,'Native KC does not reference the verified shared runtime')
   const {vendorRel,patchRel}=nativeLitePaths,moduleRel='upstream/.pair-plugins/kb-lite'
   for(const item of [moduleRel+'/package.json',vendorRel+'/LICENSE',patchRel,'release-info/kb-lite-component.json'])assert(Object.hasOwn(descriptor.files,item),'Sealed KC Lite component file missing: '+item)
 }
 return {nativeLite:lite!==undefined,documentRuntimeManifestSha256:manifestSha256}
}
export function requireBootOwner(target,manifestSha256){
 if(manifestSha256!==undefined)assert(target.connected,'Verification supervisor disconnected before host bootstrap')
}
// The packed full Windows product uses the existing pinned, IPC-supervised
// verified installation path. Direct source/runtime execution is not its
// supported startup. This is an input guard, not an authorization substitute:
// start() reaches it only after verifyBeforeBoot + awaitVerifiedAuthorization.
export function requireWindowsProductCarrier(m,manifestSha256,target){
 if(![winProductScope,rc3Scope,canonicalScope].includes(m.platformScope))return
 assert(typeof manifestSha256==='string'&&/^[a-f0-9]{64}$/.test(manifestSha256)&&target?.connected,'Windows full product requires the approved verified installation carrier')
 requireBootOwner(target,manifestSha256)
}

const nativeComponentEnvironmentKey=k=>/^(PAIR_KB_LITE_|PAIR_DOCUMENT_RUNTIME_|PAIR_DOCUMENT_PYTHON$|PYTHONHOME$|PYTHONPATH$)/i.test(k)
function bindVerifiedNativeComponents({runtime,home,env,nativeLite,documentRuntimeManifestSha256}){
 // A common product-owned runtime is injected before KC. The only
 // interpreter authority is the verified component pin plus fixed product
 // root; no inherited resolver path, global PATH, or private KC fallback.
 const extraOverlays=[]
 for(const k of Object.keys(env))if(nativeComponentEnvironmentKey(k))delete env[k]
 if(documentRuntimeManifestSha256!==null){
   env.PAIR_DOCUMENT_RUNTIME_MANIFEST_SHA256=documentRuntimeManifestSha256
   extraOverlays.push('--patch',join(runtime,documentPatch))
 }
 if(nativeLite){
   assert(documentRuntimeManifestSha256!==null,'Shared document runtime is required for KC')
   const {vendorRel,patchRel}=nativeLitePaths
   // For any future independently admitted Windows profile, require the
   // actual fixed canonical profile spelling expected by its observer.
   const canonicalHome=realpathSync(home)
   assert(same(canonicalHome,home),'Profile must be physical')
   env.DSH_HOME=canonicalHome
   const data=join(canonicalHome,'pair-kb-lite')
   if(!existsSync(data))mkdirSync(data,{mode:0o700})
   assert(lstatSync(data).isDirectory()&&!lstatSync(data).isSymbolicLink()&&realpathSync(data)===data,'KC Lite data must be physical per-profile storage')
   env.PAIR_KB_LITE_UPSTREAM=join(runtime,vendorRel)
   env.PAIR_KB_LITE_DATA_ROOT=data;env.PAIR_KB_LITE_NATIVE_MODULE_ROOT=join(runtime,'upstream','apps','cli')
   extraOverlays.push('--patch',join(runtime,patchRel))
 }
 return extraOverlays
}
async function bootVerified({runtime,work,port,manifestSha256,openBrowser=false,nativeLite=false,documentRuntimeManifestSha256=null,standardProfileManifest=null,windowsUpdateAuthorization}){
 requireBootOwner(process,manifestSha256)
 runtime=realpathSync(runtime);work=resolve(work)
 assert(!under(runtime,work)&&!under(work,runtime),'Profile/workspace must be separate')
 assert(/^\d{1,5}$/.test(port)&&Number(port)<=65535)
 if(!existsSync(work)){
   let ancestor=dirname(work);while(!existing(ancestor)&&dirname(ancestor)!==ancestor)ancestor=dirname(ancestor)
   assert(same(realpathSync(ancestor),ancestor),'Work parent must be physical')
   mkdirSync(work,{recursive:true,mode:0o700})
 }
 assert(same(realpathSync(work),work),'Work root must be physical')
 const home=join(work,'profile'),cwd=join(work,'workspace')
 for(const p of [home,cwd]){
  if(!existsSync(p))mkdirSync(p,{recursive:true,mode:0o700})
  assert(lstatSync(p).isDirectory()&&!lstatSync(p).isSymbolicLink()&&same(realpathSync(p),p))
 }
 const env={...process.env,DSH_HOME:home,PAIR_RND_CONTENT_ROOT:join(runtime,'upstream/.pair-plugins/skill-center/content'),PAIR_RUNTIME_NODE:process.execPath,PAIR_RUNTIME_ROOT:runtime,PATH:join(runtime,'bin')+delimiter+dirname(process.execPath)+delimiter+(Object.entries(process.env).find(([key])=>key.toUpperCase()==='PATH')?.[1]??'')}
 for(const k of Object.keys(env))if(['PAIR_MANAGED_WORKSPACE_ROOT','DSH_TELEMETRY_MODE','DSH_TELEMETRY_DISABLED'].includes(k.toUpperCase()))delete env[k]
 env.DSH_TELEMETRY_DISABLED='1';env.DSH_TELEMETRY_MODE='DISABLED'
 env.PAIR_MANAGED_WORKSPACE_ROOT=join(work,'workspaces')
 for(const k of Object.keys(env))if(['NODE_PATH','NODE_OPTIONS','DSH_WEB_URL','DSH_PUBLIC_URL','DSH_PROFILE','DSH_WEB_HOST','DSH_WEB_PORT'].includes(k.toUpperCase())||(k!=='PATH'&&k.toUpperCase()==='PATH'))delete env[k]
 const standardProfile=standardProfileManifest!==null
 const hasVerifiedComponents=nativeLite||documentRuntimeManifestSha256!==null
 // Preserve ordinary Windows core behavior. The new RC3 path uses only its
 // actual sealed, separately versioned profile source/seed layers.
 let productOverlays=overlays.map(x=>join(runtime,integration,x)),extraOverlays=[]
 if(standardProfile){
   assert(windows&&!nativeLite&&hasVerifiedComponents&&process.connected)
   const base='pair-standard-seeds/profile-layers/'
   const paths=['product.patch.yml','30-settings.patch.yml','35-office-shared-environment.patch.yml'].map(x=>base+x)
   assertStartupFilePins(standardProfileManifest,paths)
   productOverlays=paths.map(x=>join(runtime,x))
   for(const key of Object.keys(env))if(nativeComponentEnvironmentKey(key)||/^PAIR_RND_CONTENT_ROOT$/i.test(key))delete env[key]
   env.PAIR_DOCUMENT_RUNTIME_MANIFEST_SHA256=documentRuntimeManifestSha256
 }else if(!windows||hasVerifiedComponents)extraOverlays=bindVerifiedNativeComponents({runtime,home,env,nativeLite,documentRuntimeManifestSha256})
 if(windows){
   // Upstream RC4 runCli installed-bin explicitly accepts installation-owned
   // packageManager; use Node + pinned pnpm.cjs, not cmd or shell escaping.
   const cli=join(runtime,cliPath)
   // In-process boot must remove inherited component overrides from the
   // actual child environment, not only from a copied environment object.
   if(hasVerifiedComponents)for(const k of Object.keys(process.env))if(nativeComponentEnvironmentKey(k)||(standardProfile&&/^PAIR_RND_CONTENT_ROOT$/i.test(k)))delete process.env[k]
   Object.assign(process.env,env)
   const clear=new Set(['NODE_PATH','NODE_OPTIONS','DSH_WEB_URL','DSH_PUBLIC_URL','DSH_PROFILE','DSH_WEB_HOST','DSH_WEB_PORT'])
   for(const k of Object.keys(process.env))if(clear.has(k.toUpperCase()))delete process.env[k]
   process.chdir(cwd)
   let standardOwners=null,ownerReceipt,windowsUpdate,selectedUpdate,windowsUpdateOwnerModule
   if(standardProfile){
     const helper=(standardProfileManifest.platformScope===canonicalScope?'apps/pair-web/':'pair-standard-profile/')+'standard-profile-boot.mjs'
     assertStartupFilePins(standardProfileManifest,[helper])
     requireBootOwner(process,manifestSha256)
     // Native manager is called as the authorized, verified same-process
     // preboot action. No user profile plugin is imported before admission.
     try{
       const {prepareStandardProfileBoot}=await import(pathToFileURL(join(runtime,helper)).href)
       if(windowsUpdateAuthorization!==undefined){
         assert(standardProfileManifest.platformScope===canonicalScope)
         const member='distribution/enterprise-update/windows-update-owner.mjs'
         assertStartupFilePins(standardProfileManifest,[member])
         windowsUpdateOwnerModule=await import(pathToFileURL(join(runtime,member)).href)
         selectedUpdate=windowsUpdateOwnerModule.admitWindowsChildAuthorization({runtime,work,manifestSha256,authorization:windowsUpdateAuthorization})
       }
       const result=await verifyBeforeBoot(process,signal=>prepareStandardProfileBoot({
         runtimeRoot:runtime,profileRoot:realpathSync(home),manifest:standardProfileManifest,manifestSha256,
         documentRuntimeManifestSha256,packageManager:{command:process.execPath,args:[join(runtime,'upstream/node_modules/pnpm/bin/pnpm.cjs')],env:{PATH:env.PATH}},
         cwd,signal,...selectedUpdate?{selectedUpdate}:{},onStage:phase=>sendVerification({type:'pair-runtime-standard-profile-stage',manifestSha256,phase}),
       }),()=>{})
       if(!result.verified){
         if(result.interrupted)process.exitCode=130
         if(process.connected)await new Promise(resolve=>process.send({type:'pair-runtime-verification-cancelled',manifestSha256},()=>resolve()))
         if(process.connected)process.disconnect()
         return
       }
       standardOwners=result.result.standardOwners;ownerReceipt=result.result.ownerReceipt
       assert(Object.isFrozen(standardOwners),'Native profile owner check required')
       // These are corroborating paths for existing native workers; the
       // actual authoritative owners are the live verified object below.
       if(standardOwners['@pair/kb-lite']){
         process.env.PAIR_KB_LITE_DATA_ROOT=join(realpathSync(home),'pair-kb-lite')
         process.env.PAIR_KB_LITE_NATIVE_MODULE_ROOT=join(runtime,'upstream','apps','cli')
       }
     }catch(e){
       const code=typeof e?.code==='string'&&/^PAIR_RC3_[A-Z0-9_]+$/.test(e.code)?e.code:'PAIR_RC3_PROFILE_ADMISSION_FAILED'
       console.error('PAIR：官方插件配置尚未就绪。请使用受支持的修复流程；个人资料未被删除。 '+code)
       if(process.connected)await new Promise(resolve=>process.send({type:'pair-runtime-standard-profile-failed',manifestSha256,code},()=>resolve()))
       if(process.connected)process.disconnect()
       throw Error(code)
     }
   }
   const supervisor=process.connected?installInheritedSupervisor(process):null
   if(windowsUpdateAuthorization!==undefined){
     assert(standardProfileManifest?.platformScope===canonicalScope&&supervisor)
     assert(windowsUpdateOwnerModule)
     windowsUpdate=await windowsUpdateOwnerModule.prepareWindowsChildUpdate({runtime,work,manifestSha256,authorization:windowsUpdateAuthorization,ownerReceipt,
       packageManager:{command:process.execPath,args:[join(runtime,'upstream/node_modules/pnpm/bin/pnpm.cjs')],env:{PATH:env.PATH}},overlayPaths:productOverlays,cwd,releaseInheritedSupervisor:supervisor.cleanup})
     extraOverlays.push('--patch',windowsUpdate.overlay)
   }
   process.argv=[process.execPath,cli,'--profile','web',...productOverlays.flatMap(x=>['--patch',x]),...extraOverlays,'--no-open','--host','127.0.0.1','--port',port]
   // Inherited IPC is an explicit local supervisor control; no HTTP endpoint.
   // Normal interactive Ctrl+C reaches the actual host in this same process.
   requireBootOwner(process,manifestSha256)
   try{
     requireBootOwner(process,manifestSha256)
     sendVerification({type:'pair-runtime-boot-start',manifestSha256})
     if(hasVerifiedComponents){
       assert((standardProfile?standardOwners!==null:nativeLite)&&documentRuntimeManifestSha256!==null,'Complete native product binding required')
       requireBootOwner(process,manifestSha256)
       // Same physically verified product and the carrier-owned canonical
       // profile. RC3 additionally ties privileged services to verified
       // selected profile package roots. All storage/operation authority
       // still belongs to the real plugin/native admission and owner checks.
       activeWindowsNativeProduct=Object.freeze({runtimeRoot:runtime,profileRoot:realpathSync(home),documentRuntimeManifestSha256,manifestSha256,
         ...(standardProfile?{standardOwners}:{})})
     }
     const {runCli}=await import(pathToFileURL(cli).href)
     requireBootOwner(process,manifestSha256)
     await runCli({packageManager:{command:process.execPath,args:[join(runtime,'upstream/node_modules/pnpm/bin/pnpm.cjs')],env:{PATH:env.PATH}},...windowsUpdate?{onOwnedProfile:windowsUpdate.onOwnedProfile}:{}})
     windowsUpdate?.signalNativeReady(port)
     // runCli settles once boot is ready; mounted services remain running.
     // Keep the IPC listener until actual process exit, not just until boot.
     supervisor?.flush()
   }catch(error){
     activeWindowsNativeProduct=null
     supervisor?.cleanup()
     if(process.connected)process.disconnect()
     throw error
   }
   return
 }
 const child=spawn(process.execPath,[...(process.platform==='darwin'?['--network-family-autoselection-attempt-timeout=1000']:[]),join(runtime,cliPath),'--profile','web',...overlays.flatMap(x=>['--patch',join(runtime,integration,x)]),...extraOverlays,...(openBrowser?[]:['--no-open']),'--host','127.0.0.1','--port',port],{cwd,env,stdio:'inherit',windowsHide:true,shell:false})
 const term=()=>{if(child.exitCode===null&&!child.killed)child.kill('SIGTERM')}
 let interrupted=false
 const interrupt=()=>{interrupted=true;if(!process.stdin.isTTY&&child.exitCode===null&&!child.killed)child.kill('SIGINT')}
 process.once('SIGTERM',term);process.once('SIGINT',interrupt)
 try{await new Promise((ok,fail)=>{child.once('error',fail);child.once('exit',(code,sig)=>code===0||(interrupted&&(code===130||sig==='SIGINT'))?ok():fail(Error('PAIR runtime host exited '+(code??sig))))})}
 finally{process.removeListener('SIGTERM',term);process.removeListener('SIGINT',interrupt)}
}
function installProgress(phase){
 const label={payload:'校验解压文件',aliases:'建立本地组件链接',installed:'校验已安装文件'}[phase]
 const start=performance.now()
 return ({completed,total})=>{
   const seconds=Math.round((performance.now()-start)/1000)
   console.log(label+'：'+completed+'/'+total+'，已用 '+seconds+' 秒')
   console.log('PAIR_INSTALL_VERIFY_PROGRESS='+phase+':'+completed+'/'+total+' elapsed-ms='+Math.round(performance.now()-start))
 }
}
if(import.meta.main){
const {positionals,values}=parseArgs({args:process.argv.slice(2),allowPositionals:true,options:{derivedSource:{type:'string'},inspectorFocus:{type:'string'},receipt:{type:'string'},source:{type:'string'},build:{type:'string'},out:{type:'string'},runtime:{type:'string'},work:{type:'string'},port:{type:'string'},'manifest-sha256':{type:'string'},'full-verify':{type:'boolean'},'open-browser':{type:'boolean'},progress:{type:'boolean'},'verifier-nonce':{type:'string'}}})
const [command]=positionals
assert(command==='verify-mac-child'||values['verifier-nonce']===undefined,'Private verification nonce not accepted here')
assert.equal(process.versions.node,'24.22.3','Use approved Node24.22.3')
if(command==='validate-windows-inventory'){assert(values.receipt);validateWindowsInventory(jread(values.receipt));console.log('Windows relative inventory valid')}
else if(command==='realize-win'){assert(values.runtime);const m=await realizeWindows(values.runtime,{onProgress:values.progress?installProgress:undefined});console.log(JSON.stringify({verified:true,aliases:Object.keys(m.links).length}))}
else if(command==='assemble'){assert(values.source&&values.build&&values.out&&values.receipt);await materialize(values)}
else if(command==='verify'){assert(values.runtime);const m=await verify(values.runtime,true,{onProgress:values.progress?installProgress('installed'):undefined});if(process.platform==='darwin')verifiedMacNativeComponents(realpathSync(values.runtime),m);console.log(JSON.stringify({verified:true,packages:m.packages.length,files:Object.keys(m.files).length,links:Object.keys(m.links).length,logicalBytes:m.logicalBytes}))}
else if(command==='verify-mac-child'){
 assert.equal(positionals.length,1,'Verify-only child does not accept other commands')
 assert.deepEqual(Object.keys(values).sort(),['manifest-sha256','runtime','verifier-nonce'],'Verify-only child accepts only its pinned runtime and nonce')
 await verifyMacChild(values)
}
else if(command==='start'){
 assert(values.runtime&&values.work)
 if(windows){
   // Invoke immediately, so the original pre-import verification and Stop
   // listeners register before any await. Do not top-level-await on Windows:
   // the in-process native plugin imports this same verified main module to
   // observe the already established product context. Waiting for runCli here
   // would form an ESM evaluation cycle. Preserve fatal errors as nonzero
   // uncaught exceptions, not an unhandled promise in a detached process.
   void start(values).catch(error=>{process.nextTick(()=>{throw error})})
 }else await start(values)
}
else throw Error('assemble --source ... --build ... --receipt ... --out ... | verify --runtime ... | start --runtime ... --work ...')
}
