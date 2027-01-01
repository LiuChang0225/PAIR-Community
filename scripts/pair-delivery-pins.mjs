/** Builder-only admission for the exact, freshly built and reviewed runtime.
 * No source code may pretend its own future archive hash was known at commit time. */
import assert from 'node:assert/strict'
import {createHash} from 'node:crypto'
import {startupInventory,verifyWindowsDocumentOuterManifest} from './pair-runtime-prototype.mjs'
const sha=/^[a-f0-9]{64}$/u
const commit=/^[a-f0-9]{40}$/u
const marker='/* @PAIR_GENERATED_CARRIER_PINS@ */null'
function pathOk(name){
 return typeof name==='string'&&name.length>0&&!name.includes('\\')&&name.split('/').every(p=>p&&p!=='.'&&p!=='..'&&!/[<>:"|?*\x00-\x1f]/u.test(p)&&!/[ .]$/u.test(p)&&! /^(?:CON|PRN|AUX|NUL|COM[1-9]|LPT[1-9])(?:\.|$)/iu.test(p))
}
// Product-candidate admission is distinct from the disposable update fixture.
// The packer independently reconstructs identity from physical native source.
export function assertCanonicalProductAdmission(identity,m,lock){
 assert.equal(identity.schema,'pair-canonical-product-candidate/v2');assert.equal(identity.scope,'community-owner-test-product-candidate')
 assert.equal(m.platformScope,'win32-x64-canonical-standard-profile-candidate');assert.equal(m.pair,identity.pairCommit);assert.equal(m.releaseQualified,false)
 assert.equal(lock.schema,2);assert.equal(lock.kind,'PAIR-canonical-native-product-candidate-admission');assert.equal(lock.pair,m.pair)
 for(const k of ['releaseQualified','productionActivation','installAuthorized','redistributionAuthorized']){assert.equal(identity[k],false);assert.equal(lock[k],false)}
 const identitySha=createHash('sha256').update(JSON.stringify(identity,null,2)+'\n').digest('hex')
 assert.equal(m.files['release-info/source-identity.json']?.sha256,identitySha,'Sealed product source identity differs')
 assert(sha.test(lock.noticeReviewSha256));assert.equal(m.files['release-info/canonical-notice-review.json']?.sha256,lock.noticeReviewSha256,'Sealed notice review differs')
 assert(sha.test(lock.verifiedAssemblyManifestSha256));assert(sha.test(lock.noticeProvenanceSha256));assert.equal(m.files['release-info/community-notice-provenance.json']?.sha256,lock.noticeProvenanceSha256,'Sealed notice provenance differs')
 for(const name of ['release-info/community-binary-notice-audit.json','release-info/runtime-sbom.json'])assert(sha.test(m.files[name]?.sha256),'Missing actual candidate notice evidence')
}
export function makeCarrierPins(identity,m,lock,actual){
 assert(commit.test(identity.pairCommit)&&commit.test(identity.upstream.commit)&&commit.test(identity.upstream.tree)&&commit.test(identity.provider.revision),'Invalid tested source identity')
 assert.equal(m.schema,1);assert.equal(m.kind,'PAIR-Web-Pi-runtime-prototype')
 assert.equal(m.platform,'win32');assert.equal(m.arch,'x64');assert.equal(m.node,'24.22.3')
 assert.equal(m.pair,identity.pairCommit);assert.equal(m.dsh,identity.upstream.commit);assert.equal(m.provider,identity.provider.revision)
 assert.equal(m.provenance?.dshTree,identity.upstream.tree)
 assert(!m.derivative,'Historical QA derivative cannot be a product release')
 assert(m.platformScope!=='win32-x64-full-source-assembly-private-qualification'&&m.nativeComponents?.kbLite?.kind!=='PAIR-native-KC-Lite-Windows-assembly-only','Windows full source assembly qualification cannot be an installer')
 // An explicitly passive component proof is not the promised complete
 // Windows product. Only the distinct full native product graph is eligible
 // for the ordinary private reviewed packaging path below.
 const canonical=m.platformScope==='win32-x64-canonical-standard-profile-candidate'
 const candidate=canonical&&identity.schema==='pair-canonical-product-candidate/v2'
 const rc3=canonical||m.platformScope==='win32-x64-rc3-standard-profile-candidate'
 assert(rc3||(m.platformScope!=='win32-x64-core-plus-document-private-qualification'&&m.nativeComponents?.documentProcessing?.kind!=='PAIR-native-document-processing-Windows-internal-candidate'),'Passive Windows document qualification cannot be an installer')
 const product=m.platformScope==='win32-x64-native-product-private-qualification'
 let launchPreflightEntries
 if(rc3){
   assert(identity.schema===(candidate?'pair-canonical-product-candidate/v2':canonical?'pair-canonical-sealed-qualification/v2':'pair-rc3-source-candidate/v1')&&identity.scope===(candidate?'community-owner-test-product-candidate':canonical?'local-synthetic-canonical-qualification':'public-community-fresh-candidate')&&identity.packageVersion==='0.4.0-rc.3'&&identity.releaseQualified===false)
   if(candidate)assertCanonicalProductAdmission(identity,m,lock)
   assert.equal(m.provenance.productVersion,identity.packageVersion)
   if(canonical){
     assert.equal(m.provenance.markerSha256,identity.sourceBuildSha256)
     assert.equal(m.provenance.baselineReceiptSha256,identity.nativeReceiptSha256)
     assert.equal(m.provenance.factorySha256,identity.factorySha256)
     assert.equal(m.provenance.dshLockSha256,identity.dshLockSha256)
     assert.equal(m.profileStandardBundles.catalogSha256,identity.catalogSha256)
     const provider=m.profileStandardBundles.packages[0]
     assert.equal(provider.name,identity.provider.canonicalPackage);assert.equal(provider.version,identity.provider.canonicalVersion);assert.equal(provider.sha256,identity.provider.archiveSha256)
   }
   assert(verifyWindowsDocumentOuterManifest(m),'Complete RC3 standard profile candidate required')
   launchPreflightEntries=startupInventory(m).total
 }else if(product){
   assert(verifyWindowsDocumentOuterManifest(m),'Complete Windows native product graph required')
   assert.equal(m.nativeComponents.documentProcessing.manifestSha256,identity.documentRuntime?.windowsInternalCandidate?.manifestSha256,'Wrong approved shared document source')
   assert.equal(m.nativeComponents.kbLite.sourceProvenance.upstreamCommit,identity.documentRuntime?.knowledgeCompiler?.revision,'Wrong original KC source')
   launchPreflightEntries=startupInventory(m).total
   assert.equal(launchPreflightEntries,20,'Wrong full native product direct startup inventory')
 }else assert(!m.nativeComponents,'Unexpected unqualified Windows native component inventory')
 // Distinct explicit *unmodified full native product* carrier lane. A
 // producer candidate is never promoted by changing its scope/identity; its
 // original manifest and physical ZIP must match the independently checked
 // admission below. The existing lean approval remains mandatory otherwise.
 if(rc3){
   assert(lock?.kind===(candidate?'PAIR-canonical-native-product-candidate-admission':canonical?'PAIR-canonical-native-unmodified-qualification-admission':'PAIR-rc3-native-unmodified-candidate-admission')&&lock.schema===(canonical?2:1)&&lock.pair===m.pair&&lock.releaseQualified===false&&m.releaseQualified===false,'Wrong exact private RC3 candidate admission')
   assert(!Object.hasOwn(m,'leanOptimization')&&!Object.hasOwn(lock,'policyLockSha256'))
   assert.equal(lock.originalManifestSha256,actual.manifestSha256,'Original RC3 manifest changed')
 }else if(lock?.kind==='PAIR-native-unmodified-payload-admission'){
   assert(lock.schema===1&&lock.pair===m.pair&&identity.scope==='private-native-candidate'&&product&&m.releaseQualified===false,'Wrong complete product admission')
   assert(!Object.hasOwn(m,'leanOptimization')&&!Object.hasOwn(lock,'policyLockSha256'),'Unmodified payload cannot carry a pruning proof')
   assert.equal(lock.originalManifestSha256,actual.manifestSha256,'Original full manifest changed')
 }else{
   const opt=m.leanOptimization
   assert(opt?.kind==='reviewed-file-only-native-source-build'&&opt.sourcePair===m.pair&&sha.test(opt.policyLockSha256)&&sha.test(opt.baseManifestSha256)&&opt.retainedContentUnchanged===true&&opt.compiledGraphUnchanged===true&&Number.isSafeInteger(opt.removedFiles)&&opt.removedFiles>0&&Number.isSafeInteger(opt.removedLogicalBytes)&&opt.removedLogicalBytes>0,'Missing exact reviewed optimization')
   assert(lock?.schema===1&&lock.kind==='PAIR-native-payload-admission'&&lock.pair===m.pair,'Wrong payload admission')
   assert.equal(lock.policyLockSha256,opt.policyLockSha256)
 }
 assert(sha.test(actual.manifestSha256)&&sha.test(actual.archive?.sha256)&&Number.isSafeInteger(actual.archive.bytes)&&actual.archive.bytes>0,'Invalid actual payload bytes')
 assert.deepEqual(lock.archive,actual.archive,'Approved payload changed')
 assert.equal(lock.manifestSha256,actual.manifestSha256,'Approved manifest changed')
 const names=[...Object.keys(m.files),...Object.keys(m.links),'pair-runtime-prototype.json']
 assert(names.every(pathOk)&&new Set(names.map(n=>n.toUpperCase())).size===names.length,'Unsafe or colliding runtime path')
 assert(Object.keys(m.linkTypes).length===Object.keys(m.links).length&&Object.keys(m.links).every(n=>m.linkTypes[n]==='junction'&&pathOk(m.links[n])),'Unreviewed alias capacity model')
 let logicalBytes=0
 for(const v of Object.values(m.files)){
   assert(Number.isSafeInteger(v.size)&&v.size>=0&&sha.test(v.sha256),'Invalid manifest file')
   logicalBytes+=v.size
 }
 assert(Number.isSafeInteger(logicalBytes)&&logicalBytes===m.logicalBytes&&logicalBytes>0)
 const longestRelativePath=names.reduce((max,n)=>Math.max(max,n.length),0)
 assert(longestRelativePath<=212,'New path budget requires independent review')
 return {release:{pair:m.pair,dsh:m.dsh,provider:m.provider,archiveSha256:actual.archive.sha256,archiveBytes:actual.archive.bytes,
 manifestSha256:actual.manifestSha256,node:m.node,platform:m.platform,arch:m.arch,version:m.pair.slice(0,7),longestRelativePath,...((product||rc3)?{launchPreflightEntries}:{}),...(rc3?{profileMode:canonical?'standard-profile-v2':'standard-profile-v1'}:{})},
 runtimeSpace:{logicalBytes,files:Object.keys(m.files).length,aliases:Object.keys(m.links).length}}
}
export function renderCarrierSource(source,pins){
 assert.equal(source.split(marker).length,2,'Expected exactly one unsealed carrier marker')
 return source.replace(marker,JSON.stringify(pins))
}
/** Admission compares the original native manifest with the independently
 * approved omission set and the resulting manifest, not a self-declared count. */
export function admitLeanManifest(identity,base,m,review,{baseManifestSha256,policyLockSha256}){
 assert(sha.test(baseManifestSha256)&&sha.test(policyLockSha256))
 assert(base.pair===identity.pairCommit&&base.dsh===identity.upstream.commit&&base.provider===identity.provider.revision&&base.provenance.dshTree===identity.upstream.tree&&!base.derivative&&!base.leanOptimization)
 assert.deepEqual(review.baseline,{pair:base.pair,manifest:baseManifestSha256,dsh:base.dsh,dshTree:base.provenance.dshTree,provider:base.provider})
 assert.equal(review.platform,base.platform+'-'+base.arch)
 assert.equal(review.packages,base.packages.length);assert.equal(review.links,Object.keys(base.links).length)
 assert.deepEqual(review.before,{files:Object.keys(base.files).length,logicalBytes:base.logicalBytes})
 const files={...base.files}
 for(const [name,row] of Object.entries(review.removed)){
   assert(Object.hasOwn(files,name)&&!Object.hasOwn(base.links,name))
   const {package:pkg,version,reason,...file}=row
   assert(typeof pkg==='string'&&typeof version==='string'&&['workspace TypeScript incremental build metadata','node-pty prebuild for other OS/CPU'].includes(reason))
   assert.deepEqual(files[name],file)
   delete files[name]
 }
 const logicalBytes=Object.values(files).reduce((sum,v)=>sum+v.size,0)
 assert.deepEqual(review.after,{files:Object.keys(files).length,logicalBytes})
 const expected={...base,files,logicalBytes,leanOptimization:{kind:'reviewed-file-only-native-source-build',sourcePair:base.pair,
 baseManifestSha256,policyLockSha256,removedFiles:Object.keys(review.removed).length,removedLogicalBytes:base.logicalBytes-logicalBytes,
 compiledGraphUnchanged:true,retainedContentUnchanged:true}}
 assert.deepEqual(m,expected,'Retained native manifest or source graph changed')
}

/** Exactly the original full product, never edited, derived, or pruned.
 * Both buffers are original bytes; caller has already inspected every member
 * of the physical native Windows ZIP and its trusted producer archive digest. */
export function admitUnmodifiedManifest(identity,baseBytes,bytes){
 assert(Buffer.isBuffer(baseBytes)&&Buffer.isBuffer(bytes)&&baseBytes.equals(bytes),'Original full manifest changed')
 const base=JSON.parse(baseBytes)
 assert(identity.scope==='private-native-candidate'&&base.platformScope==='win32-x64-native-product-private-qualification'&&base.releaseQualified===false&&!Object.hasOwn(base,'leanOptimization')&&!base.derivative,'Original complete private product required')
 assert(base.pair===identity.pairCommit&&base.dsh===identity.upstream.commit&&base.provider===identity.provider.revision&&base.provenance.dshTree===identity.upstream.tree,'Wrong original product source')
 assert(verifyWindowsDocumentOuterManifest(base),'Complete native product required')
}
