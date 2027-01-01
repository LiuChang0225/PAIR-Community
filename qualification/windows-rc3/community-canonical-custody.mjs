// Readback of the actual same-run canonical six-component product gate.
// No upload, installer, native operation or second source build lives here.
import assert from 'node:assert/strict'
import {createHash} from 'node:crypto'
import {createReadStream} from 'node:fs'
import {lstat,realpath,readFile,readdir} from 'node:fs/promises'
import {execFileSync} from 'node:child_process'
import {join,resolve} from 'node:path'
import {fileURLToPath} from 'node:url'
import {verifyCanonicalSourceBuild} from './source-build-receipt.mjs'
import {canonicalProductCandidateIdentity,acceptedCanonicalUpdateQualification} from './delivery-identity.mjs'
import {inventoryFromStage} from './community-distribution-inventory.mjs'
import {canonicalNoticeMembers,canonicalFreshChecks,verifyCanonicalCandidate,verifyFinalByteAudit,canonicalCandidateResult,target} from './community-fresh-receipt.mjs'
import {assertCanonicalGTraffic} from './community-native-browser-observer.mjs'
const sha=b=>createHash('sha256').update(b).digest('hex')
const hash=(n,l=64)=>typeof n==='string'&&n.length===l&&/^[0-9a-f]+$/.test(n)
const rootSource=fileURLToPath(new URL('../../',import.meta.url))
const max=2**31-1
export const canonicalCustodyTarget=Object.freeze({repo:target.repo,ref:'refs/heads/feat/g-canonical-product-candidate-custody',name:'PAIR-Community-Windows-x64-product-candidate.zip'})
export const canonicalReceiptFiles=Object.freeze([canonicalCustodyTarget.name,'canonical-node-proof.json','w0-stage.json','b/pair-source-build.json','ntfs/canonical-windows-source-candidate.json','ntfs/native-ntfs.tap','g/pair-runtime-prototype.json',
 ...['source-identity','binary-inventory','runtime-admission','delivery-receipt','native-lifecycle','native-product-candidate-proof','final-byte-audit','canonical-product-candidate-result'].map(name=>'gr/'+name+'.json')])
const recordLimit=32*1024*1024
async function ordinary(path){
 const s=await lstat(path)
 assert(s.isFile()&&!s.isSymbolicLink()&&s.nlink===1&&await realpath(path)===path&&s.size>0&&s.size<max)
 return s
}
async function facts(path){
 const before=await ordinary(path),h=createHash('sha256');let bytes=0
 for await(const b of createReadStream(path)){bytes+=b.length;assert(bytes<max);h.update(b)}
 const after=await ordinary(path)
 for(const k of ['size','ino','dev','mtimeMs','ctimeMs'])assert.equal(before[k],after[k])
 assert.equal(bytes,before.size)
 return {bytes,sha256:h.digest('hex')}
}
async function bounded(path){
 const before=await ordinary(path);assert(before.size<=recordLimit)
 const bytes=await readFile(path),after=await ordinary(path)
 for(const k of ['size','ino','dev','mtimeMs','ctimeMs'])assert.equal(before[k],after[k])
 assert.equal(bytes.length,before.size)
 return bytes
}
// Validate a readback result with all existing HOLD/ordinary lifecycle conditions.
// Actual verification is performed below before this projection is admitted.
export function requireCanonicalCustodyResult(result){
 assert.equal(result.kind,'PAIR-canonical-native-product-candidate');assert.equal(result.profileSchema,2);assert.equal(result.review,'HOLD')
 assert.deepEqual(result.acceptedUpdateQualification,acceptedCanonicalUpdateQualification)
 for(const k of ['installAuthorized','productionActivation','redistributionAuthorized','releaseQualified','publicTransportAuthorized','existingPrivateProfileMigrationQualified','communitySideBySideQualified'])assert.equal(result[k],false,k)
 for(const k of ['ordinaryNoFixture','freshDisposableDefault','foreignFixturePreserved','sourceAndTermsReviewOutstanding','nonFileArchiveMetadataReviewOutstanding','uninstallSelectionRefusal','officeFixtureOmitted'])assert.equal(result[k],true,k)
 assert(hash(result.source,40)&&hash(result.sourceTree,40));for(const k of ['outerSha256','innerSha256','manifestSha256','auditSha256'])assert(hash(result[k]))
 assert(hash(result.noticeProvenance?.provenanceSha256)&&hash(result.noticeProvenance?.verifiedAssemblyManifestSha256))
 assert.equal(result.noticeProvenance.sourceRevision,result.source);assert.equal(result.noticeProvenance.releaseQualified,false);assert.equal(result.noticeProvenance.redistributionAuthorized,false);assert.equal(result.noticeProvenance.publicTransportAuthorized,false);assert.equal(result.noticeProvenance.sourceAndTermsReviewOutstanding,true)
 assert.deepEqual(result.nativeChecks,canonicalFreshChecks)
 assertCanonicalGTraffic(result.browserTraffic)
 assert.deepEqual(result.seedPackages.map(x=>x.name),['@pair/llm-provider-canonical','@pair/document-processing','@pair/kb-lite','@pair/meeting-notes','@pair/skill-center','@pair/llm-provider-models-ui'])
 for(const row of result.seedPackages){assert(typeof row.name==='string'&&typeof row.version==='string'&&hash(row.archiveSha256)&&hash(row.memberRosterSha256))}
 return result
}
export async function verifiedCanonicalCustodyFacts(root,env=process.env){
 assert.equal(process.platform+'-'+process.arch+'-'+process.versions.node,'win32-x64-24.22.3')
 assert.equal(root,'C:\\PAIR-QA');assert.equal(await realpath(root),root)
 const source=await realpath(resolve(rootSource)),build=join(root,'b'),stage=join(root,'g'),shared=join(root,'gs')
 for(const path of [build,stage,shared,join(root,'ntfs'),join(root,'gr')])assert.equal(await realpath(path),path)
 const records={},read=async rel=>{const b=await bounded(join(root,rel));records[rel]={bytes:b.length,sha256:sha(b)};return b},json=async rel=>JSON.parse(await read(rel))
 const outer=await facts(join(root,canonicalCustodyTarget.name));records[canonicalCustodyTarget.name]=outer
 const marker=await json('b/pair-source-build.json'),native=await json('ntfs/canonical-windows-source-candidate.json'),transcript=await read('ntfs/native-ntfs.tap')
 const verified=await verifyCanonicalSourceBuild({source,build,receipt:join(root,'ntfs','canonical-windows-source-candidate.json')})
 const identity=canonicalProductCandidateIdentity(verified);assert.deepEqual(await json('gr/source-identity.json'),identity)
 assert.equal(identity.pairCommit,env.PAIR_SOURCE_SHA);assert.equal(native.ntfs.transcriptSha256,sha(transcript))
 assert.equal(marker.commit,identity.pairCommit);assert.equal(verified.sourceBuildSha256,records['b/pair-source-build.json'].sha256);assert.equal(verified.nativeReceiptSha256,records['ntfs/canonical-windows-source-candidate.json'].sha256)
 const manifest=await json('g/pair-runtime-prototype.json'),manifestSha256=records['g/pair-runtime-prototype.json'].sha256
 const admission=await json('gr/runtime-admission.json'),delivery=await json('gr/delivery-receipt.json'),fresh=await json('gr/native-lifecycle.json')
 assert.deepEqual(delivery.delivery,{name:canonicalCustodyTarget.name,...outer})
 assert.equal(admission.verifiedAssemblyManifestSha256,delivery.verifiedAssemblyManifestSha256);assert(hash(delivery.verifiedAssemblyManifestSha256))
 const node=await json('canonical-node-proof.json');assert.equal(node.version,'24.22.3');assert.equal(node.platform,'win32');assert.equal(node.arch,'x64')
 assert.equal(node.archiveSha256,'e612af99f626ab415ea225af6bce5c971feb448cb5cae250bb1c3fa50c5f7d9f');assert.equal(node.licenseSha256,'ed34dd8e3f0a78dbaf00d0444ce2e17880455f70370f8e9')
 assert.equal(node.nodeSha256,delivery.files['node.exe'].sha256);assert.equal(node.authenticode.status,'Valid');assert.equal(node.authenticode.thumbprint,'387DC5A15A4B785E506DF9870ED4590FD794F267')
 await json('w0-stage.json');const inventory=await json('gr/binary-inventory.json');assert.deepEqual(inventory,inventoryFromStage(stage));assert.equal(inventory.embeddedStandardBundles,6);assert.equal(inventory.releaseQualified,false)
 const actualDescriptor=JSON.parse(await bounded(join(shared,'carrier.json'))),actualCarrierFiles={}
 assert.deepEqual((await readdir(shared)).sort(),['carrier.json',...Object.keys(actualDescriptor.files)].sort())
 for(const n of Object.keys(actualDescriptor.files)){assert(/^[A-Za-z0-9._-]+$/.test(n)&&n!=='.'&&n!=='..');actualCarrierFiles[n]=await facts(join(shared,n))}
 const inner=await facts(join(root,'g-payload.zip'));assert.deepEqual(inner,actualCarrierFiles['payload.zip'])
 const noticeMembers={}
 for(const n of canonicalNoticeMembers){noticeMembers[n]=await bounded(join(stage,n))}
 const python=await realpath(env.PAIR_RC3_PACK_PYTHON)
 const provenanceCheck=JSON.parse(execFileSync(python,['-B',join(source,'qualification/windows-rc3/community_notice_provenance.py'),source,'--source-revision',identity.pairCommit,'--check-stage',stage,'--verified-inventory-sha256',manifestSha256,'--verified-assembly-sha256',delivery.verifiedAssemblyManifestSha256],{cwd:source,windowsHide:true,stdio:['ignore','pipe','ignore'],timeout:180000,maxBuffer:32*1024*1024}))
 const signatures=JSON.parse(await bounded(join(stage,'release-info/windows-rc3-signed-components.json'))).signatures
 const proof=verifyCanonicalCandidate(env,{identity,verified,manifest,manifestSha256,admission,delivery,zip:outer,inner,fresh,actualDescriptor,actualCarrierFiles,noticeMembers,provenanceCheck,identitySha256:records['gr/source-identity.json'].sha256,buildSha256:records['ntfs/canonical-windows-source-candidate.json'].sha256,pythonSignatures:signatures})
 assert.deepEqual(await json('gr/native-product-candidate-proof.json'),proof)
 const audit=await json('gr/final-byte-audit.json'),report=verifyFinalByteAudit(audit,proof,env)
 const result=canonicalCandidateResult(report,proof,identity,records['gr/final-byte-audit.json'].sha256)
 assert.deepEqual(await json('gr/canonical-product-candidate-result.json'),result)
 requireCanonicalCustodyResult(result)
 assert.deepEqual(Object.keys(records).sort(),[...canonicalReceiptFiles].sort())
 return Object.freeze({...result,sourceBuildSha256:identity.sourceBuildSha256,nativeReceiptSha256:identity.nativeReceiptSha256,records})
}
