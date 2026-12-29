// Source-owned aggregate notice evidence, not a package-local notice repair.
// The public collector sees only fixed, reviewed member paths and aggregate
// counts. Never infer release/redistribution/embedded-code approval from a
// matching package manifest.
import assert from 'node:assert/strict'
import {createHash} from 'node:crypto'
import {readFileSync} from 'node:fs'

const sha=b=>createHash('sha256').update(b).digest('hex')
const evidenceSha256='80a37b3a1b8c9c95635de1c6982784f0e7481b57fb9539971bd2f43750af9311'
export const hostNoticeEvidenceMember='release-info/community-host-notice-evidence.json'
// These five paths are fixed by source, not from audit or receipt metadata.
// The first preserves the pristine upstream native BSD3 file by reference.
export const hostNoticeSources=Object.freeze({
 'release-info/host-notices/dsh-native-system-BSD3.txt':'vendor/dsh/native/system/LICENSE',
 'release-info/host-notices/saxes-full-ISC-and-inherited-licenses.txt':'qualification/windows-rc3/host-notices/saxes-full-ISC-and-inherited-licenses.txt',
 'release-info/host-notices/xterm-root-MIT.txt':'qualification/windows-rc3/host-notices/xterm-root-MIT.txt',
 'release-info/host-notices/koffi-MIT.txt':'qualification/windows-rc3/host-notices/koffi-MIT.txt',
 'release-info/host-notices/sherpa-root-Apache-2.0.txt':'qualification/windows-rc3/host-notices/sherpa-root-Apache-2.0.txt'
})
// Existing sealed members keep their previous ownership and validation paths.
const existingNoticeSources=Object.freeze({
 'release-info/PI-LICENSE.txt':'packages/agent-factory/licenses/PI-AGENT-CORE-MIT.txt',
 'release-info/provider-notices/aws-sdk-Apache-2.0.txt':'qualification/windows-rc3/community-aws-sdk-Apache-2.0.txt',
 'release-info/provider-notices/standardwebhooks-MIT.txt':'qualification/windows-rc3/community-standardwebhooks-MIT.txt',
 'release-info/provider-notices/proxy-agent-negotiate-MIT.txt':'qualification/windows-rc3/community-proxy-agent-negotiate-MIT.txt'
})
const allowedSources=Object.freeze({...hostNoticeSources,...existingNoticeSources})
export const hostNoticeMembers=Object.freeze([...Object.keys(hostNoticeSources),hostNoticeEvidenceMember])

function originalMember(member){
 assert(Object.hasOwn(allowedSources,member),'Unknown aggregate host notice member')
 return readFileSync(new URL('../../'+allowedSources[member],import.meta.url))
}
export function originalHostNoticeEvidence(){
 const raw=readFileSync(new URL('./community-host-notice-evidence.json',import.meta.url))
 assert(sha(raw)===evidenceSha256,'Reviewed aggregate host evidence changed')
 return raw
}
function parseExactEvidence(bytes){
 assert(bytes instanceof Uint8Array&&sha(bytes)===evidenceSha256,'Exact aggregate host evidence changed')
 assert(Buffer.from(bytes).equals(originalHostNoticeEvidence()),'Original aggregate host evidence changed')
 const e=JSON.parse(Buffer.from(bytes).toString('utf8'))
 assert.equal(e.schema,'pair-community-host-notice-evidence/v1')
 for(const key of ['releaseQualified','redistributionAuthorized','publicTransportAuthorized','allSourceAndTermsResolved','packageLocalNoticeFlagsReclassified','finalPayloadBytesVerified'])assert.equal(e[key],false)
 // All destination/source pairs must correspond to the fixed source allowlist.
 for(const [entries,paths] of [[e.newFamilies,hostNoticeSources],[e.existingAssociations,existingNoticeSources]]){
  assert.deepEqual(entries.map(f=>f.member),Object.keys(paths))
  for(const family of entries){
   assert.equal(family.sourcePath,paths[family.member])
   const selectors=family.components.map(c=>[c.name,c.version,c.manifestSha256,c.instances,c.declaredLicense,c.sourceManifestAssociation])
   assert.equal(sha(JSON.stringify(selectors)),family.manifestScopeSha256)
  }
 }
 return e
}
export function verifyHostNoticeEvidence(audit,manifest,evidenceBytes,readMember){
 assert.equal(audit.schema,'pair-community-candidate-notice-audit/v1')
 assert.equal(audit.releaseQualified,false);assert.equal(audit.redistributionAuthorized,false)
 assert(Array.isArray(audit.runtimePackages),'Missing native notice inventory')
 assert(manifest.releaseQualified===false&&manifest.platformScope==='win32-x64-rc3-standard-profile-candidate'&&Array.isArray(manifest.packages)&&manifest.files&&typeof manifest.files==='object','Missing sealed native package inventory')
 const e=parseExactEvidence(evidenceBytes)
 const families=[...e.newFamilies,...e.existingAssociations]
 let scopedRows=0,independentManifestRows=0
 const seen=new Set()
 for(const family of families){
  const bytes=readMember(family.member)
  assert(bytes instanceof Uint8Array&&sha(bytes)===family.noticeSha256,'Exact aggregate source notice changed')
  assert(Buffer.from(bytes).equals(originalMember(family.member)),'Original aggregate source notice changed')
  for(const scope of family.components){
   const key=JSON.stringify([scope.name,scope.version,scope.manifestSha256])
   assert(!seen.has(key),'Duplicate aggregate notice selector');seen.add(key)
   // Review exactly the previously flagged physical runtime scope. Do not
   // mutate audit rows, consume any path they carry, or clear their missing
   // package-local notice flag. Absence or drift requires a new review.
   const matches=audit.runtimePackages.filter(c=>c.name===scope.name&&c.version===scope.version&&c.manifestSha256===scope.manifestSha256&&c.declaredLicense===scope.declaredLicense&&Array.isArray(c.noticeFiles)&&c.noticeFiles.length===0&&Array.isArray(c.unresolved)&&c.unresolved.includes('no-package-local-notice-located'))
   assert(matches.length===scope.instances,'Reviewed aggregate notice host scope differs')
   assert(new Set(matches.map(c=>c.manifest)).size===matches.length&&matches.every(c=>typeof c.manifest==='string'&&c.manifest.length>0),'Aggregate notice scope is not distinct physical manifest rows')
   // Bind the audited scope to the candidate's already sealed package/member
   // inventory. These are in-memory key comparisons, not paths to open.
   const packagePaths=new Set(manifest.packages.filter(p=>p.name===scope.name&&p.version===scope.version&&typeof p.path==='string').map(p=>'upstream/'+p.path+'/package.json'))
   for(const row of matches){
    const file=manifest.files[row.manifest]
    assert(packagePaths.has(row.manifest)&&Object.hasOwn(manifest.files,row.manifest)&&file?.sha256===scope.manifestSha256&&Number.isSafeInteger(file.size)&&file.size>0,'Aggregate notice scope is not a sealed package manifest')
   }
   scopedRows+=matches.length
   if(scope.independentManifestByteMatch)independentManifestRows+=matches.length
  }
 }
 return {newOriginalNoticeMembers:e.newFamilies.length,existingOriginalNoticeMembers:e.existingAssociations.length,scopedManifestRows:scopedRows,
  independentlyMatchedSourceManifestRows:independentManifestRows,packageLocalNoticeFlagsReclassified:false,sourceAndTermsReviewOutstanding:true,
  nativeAndEmbeddedPayloadReviewOutstanding:true,releaseQualified:false,redistributionAuthorized:false,publicTransportAuthorized:false}
}
export function prepareHostNoticeMembers(audit,manifest,readExistingMember){
 const evidence=originalHostNoticeEvidence()
 const members=new Map(Object.keys(hostNoticeSources).map(key=>[key,originalMember(key)]))
 verifyHostNoticeEvidence(audit,manifest,evidence,key=>members.has(key)?members.get(key):readExistingMember(key))
 members.set(hostNoticeEvidenceMember,evidence)
 return members
}
