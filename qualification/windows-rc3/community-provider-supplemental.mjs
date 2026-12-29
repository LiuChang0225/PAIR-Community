// Exact public publisher notices for the locked Provider archive. These are
// aggregate notice evidence only; no runtime dependency or legal gate changes.
import assert from 'node:assert/strict'
import {createHash} from 'node:crypto'
const sha=b=>createHash('sha256').update(b).digest('hex')
export const supplementalNotices=Object.freeze([
 {file:'aws-sdk-Apache-2.0.txt',source:'community-aws-sdk-Apache-2.0.txt',sha256:'edea91454b811f127fbdea3d86f378f6719bd372ed440abf82b232f6fca06c3d',packages:[['@aws-sdk/credential-provider-http','3.972.89'],['@aws-sdk/credential-provider-login','3.972.94'],['@aws-sdk/nested-clients','3.998.5']]},
 {file:'proxy-agent-negotiate-MIT.txt',source:'community-proxy-agent-negotiate-MIT.txt',sha256:'626a58132caeca2cf0e9352eafbf5d3be47434fe86e2c3eb469d9780899b5052',packages:[['proxy-agent-negotiate','1.1.0']]},
 {file:'fast-sha256-Unlicense.txt',source:'community-fast-sha256-Unlicense.txt',sha256:'88d9b4eb60579c191ec391ca04c16130572d7eedc4a86daa58bf28c6e14c9bcd',packages:[['fast-sha256','1.3.0']]}
])
export const supplementalMember=entry=>'release-info/provider-notices/'+entry.file
export function verifySupplementalNotices(evidence,readMember){
 assert.equal(evidence.redistributionAuthorized,false)
 for(const entry of supplementalNotices){
  const member=supplementalMember(entry),bytes=readMember(entry)
  assert(bytes instanceof Uint8Array&&sha(bytes)===entry.sha256,'Exact publisher notice changed')
  for(const [name,version] of entry.packages){
   const matches=evidence.packages.filter(p=>p.name===name&&p.version===version)
   assert.equal(matches.length,1)
   const p=matches[0];assert.equal(p.canonicalProviderMemberByteIdentityMatched,true)
   assert.equal(p.supplementalLicenseFile,member);assert.equal(p.supplementalLicenseSha256,entry.sha256)
   if(name==='proxy-agent-negotiate'){
    assert.equal(p.publisherConfirmedPreviouslyMIT,true);assert.equal(p.allFourDistFilesByteIdentityMatched,true)
    assert.equal(p.officialNoticeReleaseArchiveSha256,'1c0e002802dd88d68860eb1dc8b6708bd193a7bc4ae9276327ccc4d7e96fb11f')
   }
   if(name.startsWith('@aws-sdk/'))assert.equal(p.archiveReadmeByteIdentityMatched,true)
  }
 }
}
