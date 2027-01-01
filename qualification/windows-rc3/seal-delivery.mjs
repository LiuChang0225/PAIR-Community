// Final source-assembly evidence + official signed Node for the RC3 candidate.
// No old carrier identity, source rewrite, validation exemption or release.
import assert from 'node:assert/strict'
import {createHash} from 'node:crypto'
import {execFileSync} from 'node:child_process'
import {lstatSync,statSync,realpathSync,existsSync,mkdirSync,readFileSync,writeFileSync} from 'node:fs'
import {join,resolve,dirname} from 'node:path'
import {fileURLToPath} from 'node:url'
import {supplementalNotices,supplementalMember,verifySupplementalNotices} from './community-provider-supplemental.mjs'
import {prepareHostNoticeMembers,hostNoticeSources,hostNoticeEvidenceMember,originalHostNoticeEvidence} from './community-host-supplemental.mjs'
import {rc3DeliveryIdentity,canonicalProductCandidateIdentity,renderCanonicalNoticeSource} from './delivery-identity.mjs'
import {verifyCanonicalSourceBuild} from './source-build-receipt.mjs'
import {canonicalStandardProfileInventory} from '../../apps/pair-web/canonical-product-cohort.mjs'
import {communityNoticeCensus} from './community-notice-census.mjs'
import {appendWindowsDocumentSbom,windowsNode} from '../../scripts/pair-runtime-delivery.mjs'
import {verifyWindowsDocumentOuterManifest} from '../../scripts/pair-runtime-prototype.mjs'
import {omitCommunityOfficeFixture,verifyCommunityOfficeFixtureOmitted} from './community-production-omission.mjs'
const sha=b=>createHash('sha256').update(b).digest('hex'),encode=x=>Buffer.from(JSON.stringify(x,null,2)+'\n')
const [runtime,receipt,nodeDir,nodeProof,identityOut,canonicalBuild]=process.argv.slice(2)
assert(runtime&&receipt&&nodeDir&&nodeProof&&identityOut&&process.platform==='win32'&&process.arch==='x64'&&process.versions.node==='24.22.3')
const r=realpathSync(runtime),manifest=join(r,'pair-runtime-prototype.json'),original=readFileSync(manifest),m=JSON.parse(original),proof=readFileSync(receipt)
const sourceRoot=realpathSync(fileURLToPath(new URL('../../',import.meta.url)))
const canonical=m.platformScope==='win32-x64-canonical-standard-profile-candidate'
assert.equal(Boolean(canonicalBuild),canonical,'Explicit source-build scope required')
const id=canonical?canonicalProductCandidateIdentity(await verifyCanonicalSourceBuild({source:sourceRoot,build:canonicalBuild,receipt})):rc3DeliveryIdentity()
const verify=()=>execFileSync(process.execPath,[join(r,'pair-runtime-prototype.mjs'),'verify','--runtime',r],{stdio:'inherit',windowsHide:true})
verify()
assert.equal(sha(readFileSync(manifest)),sha(original),'Original verified assembly bytes changed')
execFileSync(process.execPath,[fileURLToPath(new URL('../../plugins/kb-lite/scripts/check-windows-standard-launcher-pin.mjs',import.meta.url)),join(r,'pair-runtime-prototype.mjs')],{stdio:'inherit',windowsHide:true})
assert.equal(m.pair,id.pairCommit);assert.equal(m.dsh,id.upstream.commit);assert.equal(m.provider,id.provider.revision);assert.equal(m.platformScope,canonical?'win32-x64-canonical-standard-profile-candidate':'win32-x64-rc3-standard-profile-candidate')
assert.equal(m.provenance.productVersion,id.packageVersion);assert.equal(m.provenance.baselineReceiptSha256,sha(proof));assert.equal(m.releaseQualified,false)
assert(!m.derivative&&!m.leanOptimization)
assert(verifyWindowsDocumentOuterManifest(m))
const ev=JSON.parse(proof)
if(canonical){
 canonicalStandardProfileInventory(m.profileStandardBundles,'win32-x64')
 assert.equal(ev.schema,'pair-canonical-win-source-ntfs/v2');assert.equal(ev.source,m.pair);assert.deepEqual(ev.profile.descriptor,m.profileStandardBundles)
 assert.equal(m.provenance.markerSha256,id.sourceBuildSha256);assert.equal(m.provenance.factorySha256,id.factorySha256);assert.equal(m.provenance.dshLockSha256,id.dshLockSha256);assert.equal(m.profileStandardBundles.catalogSha256,id.catalogSha256)
}else{assert.equal(ev.schema,'pair-rc3-native-build-receipt/v1');assert.equal(ev.pair,m.pair);assert.equal(ev.normalPrepare,true);assert.equal(ev.upstreamBuildGates,10)}
const add=(name,bytes)=>{const p=join(r,name);assert(!existsSync(p)&&!m.files[name]&&!m.links[name]);mkdirSync(dirname(p),{recursive:true});assert.equal(realpathSync(dirname(p)),dirname(p));writeFileSync(p,bytes,{flag:'wx'});m.files[name]={size:bytes.length,sha256:sha(bytes),mode:statSync(p).mode&0o777}}
// Add a release-readable original-license/source route and an independent
// read-only audit of the *actual sealed seed archive members*. This is evidence,
// not approval to redistribute the runtime or any unresolved component.
const auditFile=fileURLToPath(new URL('./community-binary-notice-audit.py',import.meta.url))
const officeFile=fileURLToPath(new URL('./community-office-upstream-roster.json',import.meta.url))
const officeBytes=readFileSync(officeFile)
assert.equal(sha(officeBytes),'0fe4a809d9c352019b415145df9a8d1e772d676608c4d6677b7ec7f55987bb44','Unreviewed OfficeKit upstream member inventory')
let noticeAudit
try{
 noticeAudit=JSON.parse(execFileSync(process.env.PAIR_RC3_PACK_PYTHON||'python',[auditFile,r,officeFile],
   {stdio:['ignore','pipe','pipe'],encoding:'utf8',windowsHide:true,timeout:180000,maxBuffer:32*1024*1024}))
}catch{throw Error('Community actual archive/notice inventory refused')}
assert.equal(noticeAudit.schema,'pair-community-candidate-notice-audit/v'+(canonical?2:1))
assert.equal(noticeAudit.sourceRevision,m.pair)
assert.equal(noticeAudit.releaseQualified,false);assert.equal(noticeAudit.redistributionAuthorized,false)
assert.equal(noticeAudit.office.completeUpstreamFileIdentityMatched,true)
assert.equal(noticeAudit.office.sourceRosterSha256,sha(officeBytes))
assert.equal(noticeAudit.embeddedStandardArchives.length,canonical?6:5)
if(canonical)for(const [i,row] of m.profileStandardBundles.packages.entries()){const a=noticeAudit.embeddedStandardArchives[i];assert.equal(a.name,row.name);assert.equal(a.version,row.version);assert.equal(a.archive,row.archive);assert.equal(a.archiveSha256,row.sha256);assert.equal(a.memberRosterSha256,row.memberRosterSha256);assert.equal(a.verifiedMembers,row.memberCount)}
// The preliminary inventory concerns package metadata, notices and seed bytes.
// Remove one exact test-only source member before final sealing; no package or notice changes.
omitCommunityOfficeFixture({runtimeRoot:r,sourceRoot:realpathSync(sourceRoot),manifest:m})
for(const [src,dest] of [
 ['LICENSE','PAIR-LICENSE.txt'],
 ['vendor/dsh/LICENSE','DSH-LICENSE.txt'],
 ['vendor/dsh/THIRD_PARTY_NOTICES.md','DSH-THIRD-PARTY.md'],
 ['packages/agent-factory/licenses/PI-AGENT-CORE-MIT.txt','PI-LICENSE.txt'],
 ['plugins/kb-lite/vendor/knowledge-compiler/LICENSE','KC-LICENSE.txt'],
 ['plugins/kb-lite/NOTICE','KC-NOTICE.txt']])add('release-info/'+dest,readFileSync(join(sourceRoot,src)))
const noticeTemplate=readFileSync(fileURLToPath(new URL('./community-binary-notices.md',import.meta.url)),'utf8')
assert.equal(noticeTemplate.split('@PAIR_SOURCE_REVISION@').length,2)
add('release-info/COMMUNITY-NOTICES.md',Buffer.from(canonical?renderCanonicalNoticeSource(noticeTemplate,m.pair):noticeTemplate.replace('@PAIR_SOURCE_REVISION@',m.pair),'utf8'))
add('release-info/community-office-upstream-roster.json',officeBytes)
add('release-info/community-binary-notice-audit.json',encode(noticeAudit))
const providerNoticeEvidence=readFileSync(fileURLToPath(new URL('./community-provider-notice-evidence.json',import.meta.url)))
const providerEvidence=JSON.parse(providerNoticeEvidence)
assert.equal(providerEvidence.redistributionAuthorized,false)
if(!canonical)assert.equal(providerEvidence.canonicalProviderArchiveSha256,m.profileStandardBundles.packages.find(x=>x.name==='@pair/llm-provider-canonical').sha256)
const webhooksNotice=readFileSync(fileURLToPath(new URL('./community-standardwebhooks-MIT.txt',import.meta.url)))
assert.equal(sha(webhooksNotice),'5ec8c7b26b64d881a6706617bed25c049f97f2f35de034c756de8546fd6dbe27')
add('release-info/provider-notices/standardwebhooks-MIT.txt',webhooksNotice)
const supplementalBytes=new Map(supplementalNotices.map(entry=>[entry,readFileSync(fileURLToPath(new URL('./'+entry.source,import.meta.url)))]))
verifySupplementalNotices(providerEvidence,entry=>supplementalBytes.get(entry))
for(const entry of supplementalNotices)add(supplementalMember(entry),supplementalBytes.get(entry))
add('release-info/community-provider-notice-evidence.json',providerNoticeEvidence)
// Add only the five fixed original source texts and one exact evidence manifest.
// Existing notice pins and package-local audit flags remain unchanged.
if(canonical){
 const historical=originalHostNoticeEvidence(), prior=JSON.parse(historical)
 for(const [member,src] of Object.entries(hostNoticeSources)){const bytes=readFileSync(join(sourceRoot,src));const family=prior.newFamilies.find(x=>x.member===member);assert.equal(family?.noticeSha256,sha(bytes));add(member,bytes)}
 add(hostNoticeEvidenceMember,historical)
 const provenanceMember='release-info/community-notice-provenance.json'
 const provenanceScript=fileURLToPath(new URL('./community_notice_provenance.py',import.meta.url))
 const noticeLedger=Object.fromEntries(['release-info/DSH-LICENSE.txt','release-info/PI-LICENSE.txt','release-info/host-notices/dsh-native-system-BSD3.txt',
  ...supplementalNotices.map(supplementalMember),'release-info/provider-notices/standardwebhooks-MIT.txt'
 ].map(name=>[name,m.files[name]]))
 let provenanceBytes
 try{
  provenanceBytes=execFileSync(process.env.PAIR_RC3_PACK_PYTHON||'python',
   ['-B',provenanceScript,sourceRoot,'--source-revision',m.pair,'--seal-stage',r,
    '--verified-inventory-sha256',sha(original),'--verified-raw-audit-sha256',m.files['release-info/community-binary-notice-audit.json'].sha256],
   {input:encode(noticeLedger),stdio:['pipe','pipe','ignore'],windowsHide:true,timeout:180000,maxBuffer:32*1024*1024})
 }catch{throw Error('Current exact source/seed notice provenance refused (HOLD)')}
 const provenance=JSON.parse(provenanceBytes)
 assert.equal(provenance.sourceRevision,m.pair);assert.equal(provenance.verifiedAssemblyManifestSha256,sha(original))
 assert.equal(provenance.verifiedRawAuditSha256,m.files['release-info/community-binary-notice-audit.json'].sha256)
 assert.equal(provenance.releaseQualified,false);assert.equal(provenance.redistributionAuthorized,false)
 assert.equal(provenance.sourceAndTermsReviewOutstanding,true)
 add(provenanceMember,provenanceBytes)
 const scope=communityNoticeCensus(noticeAudit,providerEvidence,Object.fromEntries([...supplementalNotices.map(e=>[supplementalMember(e),supplementalBytes.get(e)]),['release-info/provider-notices/standardwebhooks-MIT.txt',webhooksNotice]]))
 add('release-info/canonical-notice-review.json',encode({schema:'pair-community-canonical-notice-review/v2',sourceRevision:m.pair,assemblyManifestSha256:sha(original),provenanceSha256:m.files[provenanceMember].sha256,historicalHostApplicability:'not-established-for-current-archive',providerWholeArchiveMatched:scope.summary.providerWholeArchiveMatched,providerPriorManifestAssociationsOnly:scope.summary.providerPriorManifestAssociationsOnly,providerSupplementLinkedRows:scope.summary.providerSupplementLinkedRows,unresolvedPackageCount:noticeAudit.unresolvedPackageCount,review:'HOLD',sourceAndTermsReviewOutstanding:true,publicTransportAuthorized:false,redistributionAuthorized:false,releaseQualified:false}))
 // The exact same already-verified census, before browser acceptance. Only
 // fixed per-layer and reason counts, never package names, paths or notices.
 const {components,auxiliaryDescriptors,unresolvedRows,reasonCounts,perLayer}=scope.summary
 console.log('PAIR canonical preliminary notice census '+JSON.stringify({components,auxiliaryDescriptors,unresolvedRows,reasonCounts,perLayer,provenanceSha256:m.files[provenanceMember].sha256,hostRows:provenance.hostRows.length,hostExactSourceLinkedRows:provenance.hostRows.filter(row=>row.sourceEvidence.startsWith('exact-')).length,providerLockLinkedRows:provenance.provider.rows.filter(row=>row.registryLock!==null).length,review:'HOLD',publicTransportAuthorized:false,redistributionAuthorized:false,releaseQualified:false}))
}else for(const [member,bytes] of prepareHostNoticeMembers(noticeAudit,m,name=>readFileSync(join(r,name))))add(member,bytes)

console.log('Community physical archive and notice audit only: '+noticeAudit.declaredComponentCount+' npm package declarations and '+noticeAudit.auxiliaryModuleDescriptorCount+' auxiliary module descriptors; '+noticeAudit.unresolvedPackageCount+' unresolved by this preliminary inventory. No distribution approval.')
const sbom={bomFormat:'CycloneDX',specVersion:'1.6',version:1,metadata:{component:{type:'application',name:'PAIR',version:id.packageVersion},properties:[{name:'pair:source.commit',value:m.pair},{name:'pair:scope',value:'Native RC3 candidate inventory; independent full distribution licensing and enterprise review still required'}]},components:[]}
for(const pkg of m.packages){
 const path='upstream/'+pkg.path+'/package.json',p=join(r,path),st=lstatSync(p)
 assert(st.isFile()&&!st.isSymbolicLink()&&realpathSync(p)===p)
 const b=readFileSync(p),j=JSON.parse(b);assert.equal(j.name,pkg.name);assert.equal(j.version,pkg.version);assert.equal(sha(b),m.files[path].sha256)
 // Record PHYSICAL notice paths from this exact build for downstream MPL review.
 const base=path.slice(0,-'package.json'.length)
 const notices=/^@deepseek-ai\/libreoffice-kit(?:-|$)/.test(pkg.name)?Object.keys(m.files).filter(k=>k.startsWith(base)&&!k.slice(base.length).includes('node_modules/')&&/\/(?:licen[cs]e|notic[e]|copying|third[-_ ]party)[^/]*$/iu.test(k)).sort():[]
 sbom.components.push({type:'library',name:pkg.name,version:pkg.version,'bom-ref':path,hashes:[{alg:'SHA-256',content:sha(b)}],...(pkg.license?{licenses:[{license:{name:pkg.license}}]}:{}),...(notices.length?{properties:[{name:'pair:license.notice.paths',value:JSON.stringify(notices)}]}:{})})
}
for(const row of m.profileStandardBundles.packages)sbom.components.push({type:'application',name:row.name,version:row.version,'bom-ref':row.archive,hashes:[{alg:'SHA-256',content:row.sha256}],properties:[{name:'pair:sealed-member-roster',value:row.memberRoster},{name:'pair:scope',value:'Embedded exact package archive; not a baked runtime owner'}]})
await appendWindowsDocumentSbom(r,m,sbom)
windowsNode(r,m,nodeDir,nodeProof)
sbom.components.push({type:'application',name:'Node.js',version:m.node,'bom-ref':'bin/node.exe',hashes:[{alg:'SHA-256',content:m.files['bin/node.exe'].sha256}],properties:[{name:'pair:license',value:'NODE-LICENSE.txt'},{name:'pair:signature-evidence',value:'NODE-PROVENANCE.json'}]})
add('release-info/source-identity.json',encode(id));add('release-info/build-receipt.json',proof);add('release-info/runtime-sbom.json',encode(sbom))
m.logicalBytes=Object.values(m.files).reduce((sum,x)=>sum+x.size,0)
assert(verifyCommunityOfficeFixtureOmitted(m))
writeFileSync(manifest,encode(m));verify()
writeFileSync(identityOut,encode(id),{flag:'wx'})
console.log(JSON.stringify({pair:m.pair,scope:m.platformScope,releaseQualified:false,manifestSha256:sha(readFileSync(manifest))}))
