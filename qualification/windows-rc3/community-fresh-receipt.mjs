// Read-only proof from one source checkout, one fresh installation. No upload or publication.
import assert from 'node:assert/strict'
import {supplementalNotices,supplementalMember,verifySupplementalNotices} from './community-provider-supplemental.mjs'
import {hostNoticeMembers,hostNoticeEvidenceMember,hostNoticeSources,originalHostNoticeEvidence,verifyHostNoticeEvidence} from './community-host-supplemental.mjs'
import {createHash} from 'node:crypto'
import {createReadStream,readFileSync} from 'node:fs'
import {lstat,realpath,readFile,appendFile,readdir} from 'node:fs/promises'
import {join,resolve} from 'node:path'
import {pathToFileURL} from 'node:url'
import {execFileSync} from 'node:child_process'
import {summarizeKbFailure} from './kb-gate-observer.mjs'
import {summarizeStartupDiagnostic} from './startup-observer.mjs'
import {summarizeUninstallFailure} from './uninstall-observer.mjs'
import {communityNoticeCensus} from './community-notice-census.mjs'
import {verifyCommunityOfficeFixtureOmitted} from './community-production-omission.mjs'
import {canonicalProductCandidateIdentity,renderCanonicalNoticeSource} from './delivery-identity.mjs'
import {canonicalStandardProfileInventory} from '../../apps/pair-web/canonical-product-cohort.mjs'
import {makeCarrierPins} from '../../scripts/pair-delivery-pins.mjs'
import {assertCanonicalGTraffic} from './community-native-browser-observer.mjs'
export const target=Object.freeze({repo:'LiuChang0225/PAIR-Community',ref:'refs/heads/main',tag:'community-source-0.4.0-rc.3',name:'PAIR-Community-source-candidate-windows-x64.zip'})
const sha=b=>createHash('sha256').update(b).digest('hex')
const hash=v=>typeof v==='string'&&/^[0-9a-f]{64}$/.test(v)
const revision=v=>typeof v==='string'&&/^[0-9a-f]{40}$/.test(v)
const size=n=>Number.isSafeInteger(n)&&n>0&&n<2**31
const steps=Object.freeze([
 'cancel-before-mutation','actual-confirmed-web-install-and-shortcut-created','installed-sealed-supervisor-ready',
 'five-exact-profile-selected-full-closure-no-installation-fallback','actual-native-canonical-models-and-azure-shared-settings',
 'actual-meeting-zero-audio-metadata-create-edit-reopen-delete','actual-skill-connector-catalog-and-readonly-native-details',
 'global-kb-original-approved-parser-wiki-graph-without-session','ordinary-stop','web-same-version-repair',
 'cold-profile-owner-and-global-original-preserved-no-reseed','normal-reopened-stop',
 'actual-web-uninstall-retained-profile-and-removed-shortcut','exact-distribution-source-and-fixture-unchanged'
])
export const freshChecks=steps
export const canonicalFreshChecks=Object.freeze(steps.map(x=>x==='five-exact-profile-selected-full-closure-no-installation-fallback'?'six-exact-profile-selected-full-closure-no-installation-fallback':x))
const allowedPhases=new Set(['community-isolation','cancel-install','install','start','actual-five-profile-owner','canonical-models','meeting-and-skill-connector','global-kb-and-original','stop','repair','cold-reopen','stop-reopened','uninstall','source-unchanged','normal-cleanup'])
const isolationKeys=['defaultOwnerBase','foreignBaseRefused','foreignRuntimeRefused','foreignMarkerRefused','communityOwnerAndShortcut','privateFixtureUnchanged']
const observerChecks=['publicProgramHardlinkAllowed','privateArchiveHardlinkRejected','modifiedProgramRejected','managedRootJunctionRejected','outOfScopePathRejected','ordinaryStoredCasingCanonicalized','carrierJunctionRejected']
const seedNames=['@pair/llm-provider-canonical','@pair/document-processing','@pair/kb-lite','@pair/meeting-notes','@pair/skill-center']
const auditMember='release-info/community-binary-notice-audit.json'
const sbomMember='release-info/runtime-sbom.json'
const officeMember='release-info/community-office-upstream-roster.json'
const providerMember='release-info/community-provider-notice-evidence.json'
const webhooksMember='release-info/provider-notices/standardwebhooks-MIT.txt'
const sourceRouteMember='release-info/COMMUNITY-NOTICES.md'
// Only these exact reviewed public members are read from the relocated payload.
// No arbitrary member path from a JSON response is used as a file destination.
export const originalNoticeSources=Object.freeze({
 'release-info/PAIR-LICENSE.txt':'LICENSE',
 'release-info/DSH-LICENSE.txt':'vendor/dsh/LICENSE',
 'release-info/DSH-THIRD-PARTY.md':'vendor/dsh/THIRD_PARTY_NOTICES.md',
 'release-info/PI-LICENSE.txt':'packages/agent-factory/licenses/PI-AGENT-CORE-MIT.txt',
 'release-info/KC-LICENSE.txt':'plugins/kb-lite/vendor/knowledge-compiler/LICENSE',
 'release-info/KC-NOTICE.txt':'plugins/kb-lite/NOTICE',
 [officeMember]:'qualification/windows-rc3/community-office-upstream-roster.json',
 [providerMember]:'qualification/windows-rc3/community-provider-notice-evidence.json',
 [webhooksMember]:'qualification/windows-rc3/community-standardwebhooks-MIT.txt',
 ...Object.fromEntries(supplementalNotices.map(entry=>[supplementalMember(entry),'qualification/windows-rc3/'+entry.source]))
})
export const noticeMembers=Object.freeze([...Object.keys(originalNoticeSources),sourceRouteMember,auditMember,sbomMember,...hostNoticeMembers])
const noticeTemplateSource='qualification/windows-rc3/community-binary-notices.md'
const provenanceMember='release-info/community-notice-provenance.json'
export const canonicalNoticeMembers=Object.freeze([...noticeMembers,provenanceMember,'release-info/canonical-notice-review.json'])
function verifyNoticeEvidence(actual,manifest,cohort,source,canonical=false,provenanceCheck){
 const expected=canonical?canonicalNoticeMembers:noticeMembers
 assert.deepEqual(Object.keys(actual).sort(),[...expected].sort(),'Missing/extra candidate notice receipt member')
 for(const key of expected){
   const raw=actual[key],row=manifest.files[key]
   assert(raw instanceof Uint8Array&&raw.length>0&&raw.length<=32*1024*1024)
   assert(row&&row.size===raw.length&&row.sha256===sha(raw),'Actual relocated notice member differs from sealed manifest')
 }
 for(const [member,path] of Object.entries(originalNoticeSources))
   assert(Buffer.from(actual[member]).equals(readFileSync(new URL('../../'+path,import.meta.url))),'Original source notice changed')
 const template=readFileSync(new URL('../../'+noticeTemplateSource,import.meta.url),'utf8')
 assert.equal(template.split('@PAIR_SOURCE_REVISION@').length,2)
 assert.equal(Buffer.from(actual[sourceRouteMember]).toString('utf8'),canonical?renderCanonicalNoticeSource(template,source):template.replace('@PAIR_SOURCE_REVISION@',source),'Source route does not identify exact Community candidate')
 const parse=key=>JSON.parse(Buffer.from(actual[key]).toString('utf8'))
 const audit=parse(auditMember),sbom=parse(sbomMember),provider=parse(providerMember)
 const officeNames=['@deepseek-ai/libreoffice-kit','@deepseek-ai/libreoffice-kit-win32-x64']
 assert.equal(audit.schema,'pair-community-candidate-notice-audit/v'+(canonical?2:1));assert.equal(audit.sourceRevision,source)
 assert.equal(audit.releaseQualified,false);assert.equal(audit.redistributionAuthorized,false)
 assert.deepEqual(audit.office.packages,officeNames);assert.equal(audit.office.completeUpstreamFileIdentityMatched,true)
 assert.equal(audit.office.sourceRosterSha256,sha(actual[officeMember]))
 assert(Array.isArray(audit.pending)&&audit.pending.length>0)
 assert(Array.isArray(audit.runtimePackages)&&audit.runtimePackages.length>0)
 assert(Array.isArray(audit.embeddedStandardArchives)&&audit.embeddedStandardArchives.length===(canonical?6:5))
 const all=[...audit.runtimePackages];let auxiliary=0
 for(const [i,p] of cohort.packages.entries()){
   const row=audit.embeddedStandardArchives[i]
   if(canonical){assert.equal(audit.profileSchema,2);assert.equal(row.name,p.name);assert.equal(row.version,p.version)}
   assert.equal(row.archive,p.archive);assert.equal(row.archiveSha256,p.sha256);assert.equal(row.memberRosterSha256,p.memberRosterSha256)
   assert.equal(row.verifiedMembers,p.memberCount);assert(size(row.verifiedExpandedBytes))
   assert(Array.isArray(row.components)&&row.components.some(c=>c.manifest==='package.json'&&c.name===p.name&&c.version===p.version))
   assert(Array.isArray(row.auxiliaryModuleDescriptors));auxiliary+=row.auxiliaryModuleDescriptors.length;all.push(...row.components)
 }
 for(const component of all)assert(Array.isArray(component.unresolved))
 assert.equal(audit.declaredComponentCount,all.length);assert.equal(audit.auxiliaryModuleDescriptorCount,auxiliary)
 assert.equal(audit.unresolvedPackageCount,all.filter(c=>c.unresolved.length>0).length)
 assert.equal(provider.schema,'pair-provider-public-license-followup/v1');assert.equal(provider.redistributionAuthorized,false)
 if(!canonical)assert.equal(provider.canonicalProviderArchiveSha256,cohort.packages[0].sha256)
 const supplemental=provider.packages.find(p=>p.name==='standardwebhooks'&&p.version==='1.4.1')
 assert.equal(supplemental.canonicalProviderMemberByteIdentityMatched,true)
 assert.equal(supplemental.supplementalLicenseSha256,sha(actual[webhooksMember]))
 verifySupplementalNotices(provider,entry=>actual[supplementalMember(entry)])
 let hostSupplementalNoticeEvidence
 if(canonical){
   assert(Buffer.from(actual[hostNoticeEvidenceMember]).equals(originalHostNoticeEvidence()))
   for(const [member,path] of Object.entries(hostNoticeSources))assert(Buffer.from(actual[member]).equals(readFileSync(new URL('../../'+path,import.meta.url))))
   hostSupplementalNoticeEvidence={historicalHostApplicability:'not-established-for-current-archive',sourceAndTermsReviewOutstanding:true,releaseQualified:false,redistributionAuthorized:false}
 }else hostSupplementalNoticeEvidence=verifyHostNoticeEvidence(audit,manifest,actual[hostNoticeEvidenceMember],name=>actual[name])
 // SBOM is a CycloneDX declaration, not a finding of license compliance.
 assert.equal(sbom.bomFormat,'CycloneDX');assert.equal(sbom.specVersion,'1.6')
 assert.equal(sbom.metadata.properties.find(p=>p.name==='pair:source.commit')?.value,source)
 for(const p of cohort.packages){
   const row=sbom.components.find(c=>c.name===p.name&&c.version===p.version&&c['bom-ref']===p.archive)
   assert(row?.hashes?.some(h=>h.alg==='SHA-256'&&h.content===p.sha256))
   assert(row.properties?.some(x=>x.name==='pair:sealed-member-roster'&&x.value===p.memberRoster))
 }
 for(const [i,name] of officeNames.entries()){
   const row=sbom.components.find(c=>c.name===name&&c.version===['0.2.5','0.2.4'][i])
   assert(row?.licenses?.some(x=>x.license?.name==='MPL-2.0'||x.license?.id==='MPL-2.0'))
   const paths=JSON.parse(row.properties?.find(x=>x.name==='pair:license.notice.paths')?.value)
   assert(Array.isArray(paths)&&paths.length>0&&paths.every(path=>Object.hasOwn(manifest.files,path)))
 }
 const census=communityNoticeCensus(audit,provider,actual)
 if(canonical){
   const provenance=parse(provenanceMember)
   const review=parse('release-info/canonical-notice-review.json');
   assert.equal(review.provenanceSha256,sha(actual[provenanceMember]))
   assert.equal(provenance.verifiedRawAuditSha256,sha(actual[auditMember]))
   assert.equal(provenance.verifiedAssemblyManifestSha256,review.assemblyManifestSha256)
   assert.deepEqual(provenance.hostRows.map(row=>row.rawAudit),audit.runtimePackages)
   assert.deepEqual(provenance.provider.rawAudit.components,audit.embeddedStandardArchives[0].components)
   assert.deepEqual(provenance.provider.rawAudit.auxiliaryModuleDescriptors,audit.embeddedStandardArchives[0].auxiliaryModuleDescriptors)
   assert.equal(provenance.provider.archiveSha256,cohort.packages[0].sha256)
   assert.equal(provenance.provider.currentSeedMemberRosterSha256,cohort.packages[0].memberRosterSha256)
   assert.equal(provenance.sourceRevision,source);assert.equal(provenance.releaseQualified,false)
   assert.equal(provenance.sourceAndTermsReviewOutstanding,true);assert.equal(provenance.redistributionAuthorized,false)
   assert.equal(provenanceCheck?.schema,'pair-community-sealed-notice-provenance-check/v1')
   assert.deepEqual(provenanceCheck,{
     schema:'pair-community-sealed-notice-provenance-check/v1',sourceRevision:source,
     provenanceSha256:sha(actual[provenanceMember]),rawAuditSha256:sha(actual[auditMember]),
     verifiedAssemblyManifestSha256:review.assemblyManifestSha256,packageProjectionSha256:provenance.finalPackageProjectionSha256,
     sourceAndTermsReviewOutstanding:true,releaseQualified:false,redistributionAuthorized:false,publicTransportAuthorized:false
   });assert(hash(provenanceCheck.packageProjectionSha256))
   assert.equal(review.schema,'pair-community-canonical-notice-review/v2');assert.equal(review.sourceRevision,source);assert(hash(review.assemblyManifestSha256));assert.equal(review.historicalHostApplicability,hostSupplementalNoticeEvidence.historicalHostApplicability)
   assert.equal(review.providerWholeArchiveMatched,census.summary.providerWholeArchiveMatched);assert.equal(review.providerPriorManifestAssociationsOnly,census.summary.providerPriorManifestAssociationsOnly);assert.equal(review.providerSupplementLinkedRows,census.summary.providerSupplementLinkedRows);assert.equal(review.unresolvedPackageCount,audit.unresolvedPackageCount)
   assert.equal(review.review,'HOLD');assert.equal(review.sourceAndTermsReviewOutstanding,true);for(const k of ['publicTransportAuthorized','redistributionAuthorized','releaseQualified'])assert.equal(review[k],false)
 }
 return {exactRelocatedMembers:true,officeIdentityMatched:true,embeddedArchives:cohort.packages.length,
   declaredComponents:audit.declaredComponentCount,auxiliaryDescriptors:auxiliary,unresolvedPackages:audit.unresolvedPackageCount,
   noticeCensus:census.summary,noticePages:census.pages,hostSupplementalNoticeEvidence,...(canonical?{noticeProvenance:provenanceCheck}:{}),releaseQualified:false,redistributionAuthorized:false}
}

function lifecycle(v,source,manifest,archive,canonical=false){
 assert.equal(v.kind,canonical?'PAIR-actual-canonical-windows-product-candidate-lifecycle':'PAIR-actual-rc3-windows-standard-profile-lifecycle')
 assert.equal(v.sourceRevision,source);assert.equal(v.manifestSha256,manifest);assert.equal(v.archiveSha256,archive)
 assert.equal(v.failedPhase,null);assert.equal(v.releaseQualified,false);assert.equal(v.enterpriseQualified,false)
 assert.deepEqual(v.checks,canonical?canonicalFreshChecks:freshChecks)
 const o=v.observations;if(canonical){assert.equal(o.ordinaryNoFixture,true);assert(!Object.hasOwn(o,'cloudModelCalls'));assertCanonicalGTraffic(o.browserTraffic)}else assert.equal(o.cloudModelCalls,0);assert.equal(o.differentVersionUpdate,false);assert.equal(o.uninstallSelectionRefusal,true);assert.equal(o.uninstallFailure,undefined)
 for(const k of ['explorerSetupDoubleClick','explorerShortcutDoubleClick','sharePointEnterprise'])assert.equal(o[k],false)
 assert(o.normalCleanupUnconfirmed===undefined||o.normalCleanupUnconfirmed===false)
 assert(!Object.hasOwn(o,'historicalDistributionUnchanged'))
 if(canonical){assert.deepEqual(o.freshDisposableDefault,{freshDefaultOwnerBase:true,unownedForeignBaseRefused:true,personalOverlapAndJunctionRefused:true,unownedDefaultBaseRefused:true,actualDefaultOwnerAndShortcut:true,foreignFixtureUnchanged:true});assert.equal(o.existingPrivateProfileMigrationQualified,false);assert.equal(o.communitySideBySideQualified,false)}
 else assert.deepEqual(o.communityIsolation,{defaultOwnerBase:true,foreignBaseRefused:true,foreignRuntimeRefused:true,foreignMarkerRefused:true,communityOwnerAndShortcut:true,privateFixtureUnchanged:true})
}
export function verify(env,r){
 for(const [k,v] of Object.entries({GITHUB_REPOSITORY:target.repo,GITHUB_REF:target.ref,GITHUB_EVENT_NAME:'workflow_dispatch',GITHUB_ACTIONS:'true'}))assert.equal(env[k],v)
 assert(revision(env.GITHUB_SHA));assert.equal(env.PAIR_SOURCE_SHA,env.GITHUB_SHA);assert(/^[1-9][0-9]*$/.test(env.GITHUB_RUN_ID));assert(/^[1-9][0-9]*$/.test(env.GITHUB_RUN_ATTEMPT))
 const source=env.GITHUB_SHA,{identity,build,manifest,manifestSha256,admission,delivery,zip,inner,fresh,observer,python,relocated,node}=r
 assert.equal(identity.schema,'pair-rc3-source-candidate/v1');assert.equal(identity.scope,'public-community-fresh-candidate');assert.equal(identity.releaseTag,target.tag);assert.equal(identity.packageVersion,'0.4.0-rc.3')
 assert.equal(identity.pairCommit,source);assert.equal(identity.releaseQualified,false);assert(revision(identity.tree))
 assert.equal(build.schema,'pair-rc3-native-build-receipt/v1');assert.equal(build.pair,source);assert.equal(build.scope,'win32-x64-rc3-standard-profile-candidate')
 assert.equal(build.platform,'win32-x64');assert.equal(build.node,'24.22.3');assert.equal(build.normalPrepare,true);assert.equal(build.upstreamBuildGates,10);assert.equal(build.releaseQualified,false)
 assert.equal(build.dsh,identity.upstream.commit);assert.equal(build.provider,identity.provider.revision)
 assert(hash(manifestSha256)&&hash(inner.sha256)&&hash(zip.sha256)&&size(inner.bytes)&&size(zip.bytes))
 assert.equal(manifest.pair,source);assert.equal(manifest.dsh,identity.upstream.commit);assert.equal(manifest.provider,identity.provider.revision);assert.equal(manifest.provenance?.dshTree,identity.upstream.tree);assert.equal(manifest.platform,'win32');assert.equal(manifest.arch,'x64');assert.equal(manifest.node,'24.22.3');assert.equal(manifest.releaseQualified,false)
 assert.equal(manifest.platformScope,build.scope)
 const officeFixtureOmitted=verifyCommunityOfficeFixtureOmitted(manifest)
 const cohort=manifest.profileStandardBundles;assert.equal(cohort.schema,1);assert.deepEqual(cohort.packages.map(x=>x.name),seedNames)
 assert.equal(cohort.packages[0].version,identity.provider.canonicalVersion)
 assert.equal(cohort.packages[1].version,'0.1.3-community.1');assert.equal(cohort.packages[2].version,'0.1.0-community.1')
 const names=[cohort.catalog,...cohort.packages.flatMap(p=>[p.archive,p.memberRoster]),...['product.patch.yml','30-settings.patch.yml','35-office-shared-environment.patch.yml'].map(k=>'pair-standard-seeds/profile-layers/'+k)]
 assert.deepEqual([...Object.keys(build.seedHashes)].sort(),[...names].sort());assert.deepEqual([...build.seedFiles].sort(),[...names].sort())
 assert.equal(cohort.catalogSha256,build.seedHashes[cohort.catalog])
 for(const p of cohort.packages){assert.deepEqual(p.platforms,['win32-x64']);assert.equal(p.sha256,build.seedHashes[p.archive]);assert.equal(p.memberRosterSha256,build.seedHashes[p.memberRoster]);assert.equal(manifest.files[p.archive].size,p.bytes);assert(Number.isSafeInteger(p.memberCount)&&p.memberCount>0)}
 for(const k of names){assert(hash(build.seedHashes[k]));assert.equal(manifest.files[k].sha256,build.seedHashes[k])}
 const noticeInventory=verifyNoticeEvidence(r.noticeMembers,manifest,cohort,source)
 for(const [k,v] of [['release-info/source-identity.json',r.identitySha256],['release-info/build-receipt.json',r.buildSha256]]){assert(hash(v));assert.equal(manifest.files[k].sha256,v)}
 assert.equal(admission.kind,'PAIR-rc3-native-unmodified-candidate-admission');assert.equal(admission.pair,source);assert.equal(admission.releaseQualified,false);assert.deepEqual(admission.archive,inner);assert.equal(admission.manifestSha256,manifestSha256);assert.equal(admission.originalManifestSha256,manifestSha256)
 assert.equal(delivery.kind,'PAIR-native-windows-delivery-candidate');assert.equal(delivery.sourceRevision,source);assert.equal(delivery.release.pair,source);assert.equal(delivery.release.profileMode,'standard-profile-v1')
 for(const [k,v] of Object.entries({platform:'win32',arch:'x64',node:'24.22.3',manifestSha256,archiveSha256:inner.sha256,archiveBytes:inner.bytes}))assert.equal(delivery.release[k],v)
 assert.deepEqual(delivery.delivery,{name:target.name,...zip});assert.equal(r.actualDescriptor.kind,'PAIR-Community-Windows-one-click-carrier');assert.equal(r.actualDescriptor.schema,1);assert.deepEqual(r.actualDescriptor.release,delivery.release);assert.equal(r.actualDescriptor.carrierSourceRevision,source);assert.deepEqual(r.actualDescriptor.files,delivery.files);assert.deepEqual(r.actualCarrierFiles,delivery.files);assert.deepEqual(delivery.files['payload.zip'],inner)
 assert(!Object.hasOwn(r,'upgrade'));lifecycle(fresh,source,manifestSha256,inner.sha256)
 assert.equal(observer.programMembersVerified,3);for(const k of observerChecks)assert.equal(observer[k],true)
 assert.equal(python.schema,'pair-full-native-w0-authenticode-observation/v1');assert.equal(python.pair,source);assert.equal(python.releaseQualified,false);assert.equal(python.productActivated,false)
 assert.equal(python.signatures.length,3);assert.deepEqual(relocated,python.signatures)
 for(const sig of python.signatures){assert.equal(sig.status,'Valid');assert.match(sig.subject,/(^|,\s*)CN=Python Software Foundation(,|$)/i);assert(hash(sig.sha256));assert.match(sig.thumbprint,/^[0-9a-f]{40}$/i)}
 assert.equal(node.nodeSha256,'86fc4785327db5f5c7558dc6156c543b433c313e813a222e088086222ab4afa6');assert.equal(node.authenticode.status,'Valid');assert.equal(node.authenticode.thumbprint,'387DC5A15A4B785E506DF9870ED4590FD794F267')
 assert.equal(delivery.files['node.exe'].sha256,node.nodeSha256)
 return {source,manifestSha256,archiveSha256:inner.sha256,run:env.GITHUB_RUN_ID,attempt:env.GITHUB_RUN_ATTEMPT,delivery:{name:target.name,...zip},
   seedPackages:cohort.packages.map(p=>({name:p.name,version:p.version,archiveSha256:p.sha256,memberRosterSha256:p.memberRosterSha256})),
   nativeChecks:[...freshChecks],communityIsolation:true,uninstallSelectionRefusal:true,officeFixtureOmitted,noticeInventory,upgradeQualified:false,releaseQualified:false,candidateOnly:true}
}
// The canonical candidate consumes the real same-job source verifier result,
// actual sealed bytes and ordinary lifecycle receipt. No old F runtime or
// synthetic target archive can substitute for the new outer candidate.
export function verifyCanonicalCandidate(env,r){
 const source=env.PAIR_SOURCE_SHA
 assert.equal(env.GITHUB_REPOSITORY,target.repo);assert.equal(env.GITHUB_ACTIONS,'true');assert.equal(env.RUNNER_ENVIRONMENT,'github-hosted');assert.equal(env.PAIR_G_PRODUCT_CANDIDATE,'1');assert(revision(source))
 assert((env.GITHUB_EVENT_NAME==='workflow_dispatch'&&env.GITHUB_SHA===source)||(env.GITHUB_EVENT_NAME==='pull_request'&&env.PR_HEAD_SHA===source&&env.PR_HEAD_REPOSITORY===target.repo&&env.PR_BASE_REF==='main'))
 assert(/^[1-9]\d*$/.test(env.GITHUB_RUN_ID));assert(/^[1-9]\d*$/.test(env.GITHUB_RUN_ATTEMPT))
 const {identity,verified,manifest,manifestSha256,admission,delivery,zip,inner,fresh,actualDescriptor,actualCarrierFiles}=r
 assert.deepEqual(identity,canonicalProductCandidateIdentity(verified));assert.equal(identity.pairCommit,source);assert.equal(identity.nativeReceiptSha256,r.buildSha256)
 assert.equal(manifest.platformScope,'win32-x64-canonical-standard-profile-candidate');assert.equal(manifest.pair,source);assert.equal(manifest.provenance.baselineReceiptSha256,r.buildSha256);assert.equal(manifest.provenance.markerSha256,identity.sourceBuildSha256)
 const cohort=manifest.profileStandardBundles;canonicalStandardProfileInventory(cohort,'win32-x64');assert.equal(cohort.catalogSha256,identity.catalogSha256)
 const exact=new Set(verified.seedFiles);for(const [name,digest] of Object.entries(verified.seedHashes)){assert(exact.has(name));assert.equal(manifest.files[name].sha256,digest)}
 assert.equal(exact.size,Object.keys(verified.seedHashes).length)
 for(const row of cohort.packages){assert.equal(verified.seedHashes[row.archive],row.sha256);assert.equal(verified.seedHashes[row.memberRoster],row.memberRosterSha256);assert.equal(manifest.files[row.archive].size,row.bytes)}
 assert.equal(manifest.files['release-info/source-identity.json'].sha256,r.identitySha256);assert.equal(manifest.files['release-info/build-receipt.json'].sha256,r.buildSha256)
 const proof=makeCarrierPins(identity,manifest,admission,{archive:inner,manifestSha256});assert.equal(proof.release.profileMode,'standard-profile-v2');assert.equal(proof.release.launchPreflightEntries,45)
 assert.equal(delivery.kind,'PAIR-native-windows-canonical-product-candidate');assert.equal(delivery.sourceRevision,source);assert.deepEqual(delivery.release,proof.release);assert.equal(delivery.delivery.name,'PAIR-Community-Windows-x64-product-candidate.zip');assert.deepEqual(delivery.delivery,{name:delivery.delivery.name,...zip});assert(hash(zip.sha256)&&size(zip.bytes))
 for(const flag of ['releaseQualified','redistributionAuthorized','productionActivation','installAuthorized'])assert.equal(delivery[flag],false)
 assert.equal(actualDescriptor.kind,'PAIR-Windows-one-click-carrier');assert.equal(actualDescriptor.schema,1);assert.equal(actualDescriptor.carrierSourceRevision,source);assert.deepEqual(actualDescriptor.release,delivery.release);assert.deepEqual(actualDescriptor.files,delivery.files);assert.deepEqual(actualCarrierFiles,delivery.files);assert.deepEqual(delivery.files['payload.zip'],inner)
 const officeFixtureOmitted=verifyCommunityOfficeFixtureOmitted(manifest),noticeInventory=verifyNoticeEvidence(r.noticeMembers,manifest,cohort,source,true,r.provenanceCheck)
 assert.equal(noticeInventory.noticeProvenance.verifiedAssemblyManifestSha256,admission.verifiedAssemblyManifestSha256)
 assert.equal(delivery.verifiedAssemblyManifestSha256,admission.verifiedAssemblyManifestSha256)
 lifecycle(fresh,source,manifestSha256,inner.sha256,true)
 assert.deepEqual(fresh.observations.relocatedPythonSignatures,r.pythonSignatures);assert.equal(r.pythonSignatures.length,3)
 for(const sig of r.pythonSignatures){assert.equal(sig.status,'Valid');assert.match(sig.subject,/(^|,\s*)CN=Python Software Foundation(,|$)/i);assert(hash(sig.sha256));assert.match(sig.thumbprint,/^[0-9a-f]{40}$/i)}
 assert.deepEqual(fresh.observations.relocatedNodePublisher,{status:'Valid',thumbprint:'387DC5A15A4B785E506DF9870ED4590FD794F267'});assert.equal(delivery.files['node.exe'].sha256,'86fc4785327db5f5c7558dc6156c543b433c313e813a222e088086222ab4afa6')
 return {profileSchema:2,source,sourceTree:identity.tree,acceptedUpdateQualification:identity.acceptedUpdateQualification,manifestSha256,archiveSha256:inner.sha256,run:env.GITHUB_RUN_ID,attempt:env.GITHUB_RUN_ATTEMPT,delivery:delivery.delivery,seedPackages:cohort.packages.map(p=>({name:p.name,version:p.version,archiveSha256:p.sha256,memberRosterSha256:p.memberRosterSha256})),nativeChecks:[...canonicalFreshChecks],freshDisposableDefault:true,foreignFixturePreserved:true,existingPrivateProfileMigrationQualified:false,communitySideBySideQualified:false,uninstallSelectionRefusal:true,officeFixtureOmitted,noticeInventory,ordinaryNoFixture:true,browserTraffic:fresh.observations.browserTraffic,review:'HOLD',upgradeQualified:false,releaseQualified:false,productionActivation:false,installAuthorized:false,redistributionAuthorized:false,candidateOnly:true}
}
// Never emit local audit rows; independently bind its bounded counts to the
// just-verified same-run native proof. Review decisions are not part of this gate.
export function verifyFinalByteAudit(a,proof,env){
 const canonical=proof.profileSchema===2
 assert.equal(a.schema,'pair-community-exact-final-byte-audit/v'+(canonical?2:1))
 if(canonical){assert.equal(a.profileSchema,2);assert.equal(proof.review,'HOLD');assert.equal(proof.ordinaryNoFixture,true);assertCanonicalGTraffic(proof.browserTraffic);for(const f of ['installAuthorized','productionActivation','redistributionAuthorized'])assert.equal(proof[f],false)}
 assert.equal(proof.source,canonical?env.PAIR_SOURCE_SHA:env.GITHUB_SHA);assert.equal(proof.run,env.GITHUB_RUN_ID);assert.equal(proof.attempt,env.GITHUB_RUN_ATTEMPT)
 assert.equal(a.sourceRevision,proof.source);assert.equal(a.outerSha256,proof.delivery.sha256);assert.equal(a.outerBytes,proof.delivery.bytes)
 assert.equal(a.innerSha256,proof.archiveSha256);assert.equal(a.manifestSha256,proof.manifestSha256)
 for(const flag of ['publicTransportAuthorized','redistributionAuthorized','releaseQualified'])assert.equal(a[flag],false)
 assert.equal(proof.releaseQualified,false);assert.equal(proof.upgradeQualified,false);assert.equal(proof.candidateOnly,true)
 for(const flag of ['sourceAndTermsReviewOutstanding','nonFileArchiveMetadataReviewOutstanding'])assert.equal(a[flag],true)
 assert.deepEqual(proof.nativeChecks,canonical?canonicalFreshChecks:freshChecks);if(canonical){assert.equal(proof.freshDisposableDefault,true);assert.equal(proof.foreignFixturePreserved,true);assert.equal(proof.existingPrivateProfileMigrationQualified,false);assert.equal(proof.communitySideBySideQualified,false)}else assert.equal(proof.communityIsolation,true);assert.equal(proof.uninstallSelectionRefusal,true);assert.equal(proof.officeFixtureOmitted,true)
 const count=(n,max=200000)=>Number.isSafeInteger(n)&&n>=0&&n<=max
 for(const key of ['outerMembers','innerMembers','recursiveScannedMembers'])assert(count(a[key])&&a[key]>0)
 assert(count(a.recursiveExpandedBytes,4*1024**3)&&a.recursiveExpandedBytes>0)
 const kinds=['pe-or-mz','elf','mach-o-or-class','wasm','font','zip','gzip','tar','opaque-container','pdf-document']
 const reasons=['potential-private-file','private-key-marker','github-token-format','api-token-format','aws-key-format','public-documentation-pattern:private-key-marker','public-documentation-pattern:aws-key-format','known-byte-source-review','unclassified-binary-or-document','potential-disallowed-binary-identity','opaque-container-review','known-container-recursed','nested-container-review','container-metadata-review']
 const provenance=['dsh-montserrat','official-pinned-skill-shadcn','verified-office-upstream-byte','verified-official-node-byte','verified-w0-original-byte','sealed-w0-path-scope','office-path-scope','node-path-scope','sealed-seed-archive','sealed-seed-member-scope','sealed-candidate-member']
 const packageReasons=['unclassified-package-identity','missing-or-unclassified-license-declaration','license-expression-or-special-terms-review','no-package-local-notice-located','unclassified-nested-package-manifest']
 const safeCounts=(obj,allowed)=>{assert(obj&&typeof obj==='object'&&!Array.isArray(obj));for(const [k,v] of Object.entries(obj)){assert(allowed.includes(k)&&count(v))}return Object.fromEntries(Object.entries(obj).sort(([a],[b])=>a.localeCompare(b)))}
 if(canonical){
   assert.deepEqual(a.noticeProvenance,proof.noticeInventory.noticeProvenance)
   assert.equal(a.noticeProvenance?.schema,'pair-community-sealed-notice-provenance-check/v1')
   assert.equal(a.noticeProvenance.sourceRevision,proof.source);assert(hash(a.noticeProvenance.provenanceSha256))
   assert.equal(a.noticeProvenance.releaseQualified,false);assert.equal(a.noticeProvenance.sourceAndTermsReviewOutstanding,true)
 }
 const magicCounts=safeCounts(a.magicCounts,kinds),findingCounts=safeCounts(a.findingCounts,reasons)
 assert(Array.isArray(a.findings)&&a.findings.length<=20000)
 const actualCounts={}
 for(const r of a.findings){assert(hash(r.id)&&hash(r.sha256)&&count(r.bytes,1024**3)&&[...kinds,'path','content'].includes(r.type)&&reasons.includes(r.reason)&&provenance.includes(r.provenance));actualCounts[r.reason]=(actualCounts[r.reason]??0)+1}
 assert.deepEqual(findingCounts,safeCounts(actualCounts,reasons))
 assert(Array.isArray(a.packageUnresolved)&&a.packageUnresolved.length<=20000&&a.packageUnresolved.length===proof.noticeInventory.unresolvedPackages)
 for(const row of a.packageUnresolved){assert(hash(row.id)&&hash(row.manifestSha256)&&Array.isArray(row.reasonCodes)&&row.reasonCodes.length>0&&row.reasonCodes.every(reason=>packageReasons.includes(reason)));assert(Array.isArray(row.noticeSha256)&&row.noticeSha256.every(hash))}
 assert.deepEqual(Object.keys(a.sourceAssetInventory).sort(),['dsh-montserrat','official-pinned-skill-shadcn'])
 const sourceAssetInventory={}
 for(const [key,expected] of [['dsh-montserrat',1],['official-pinned-skill-shadcn',2]]){
   const x=a.sourceAssetInventory[key];assert(count(x.matchingAssets)&&count(x.matchingNotices,expected)&&x.expectedNotices===expected);assert.equal(x.sourceNoticePresentWhenUsed,x.matchingAssets===0||x.matchingNotices===expected)
   sourceAssetInventory[key]={matchingAssets:x.matchingAssets,matchingNotices:x.matchingNotices,expectedNotices:expected,sourceNoticePresentWhenUsed:x.sourceNoticePresentWhenUsed}
 }
 return {result:'exact-final-byte-evidence-only',...(canonical?{profileSchema:2,review:'HOLD',noticeProvenance:a.noticeProvenance}:{}),source:proof.source,run:proof.run,attempt:proof.attempt,outerSha256:a.outerSha256,outerBytes:a.outerBytes,innerSha256:a.innerSha256,manifestSha256:a.manifestSha256,recursiveScannedMembers:a.recursiveScannedMembers,recursiveExpandedBytes:a.recursiveExpandedBytes,magicCounts,findingCounts,unresolvedPackages:a.packageUnresolved.length,uninstallSelectionRefusal:true,officeFixtureOmitted:true,sourceAssetInventory,sourceAndTermsReviewOutstanding:true,nonFileArchiveMetadataReviewOutstanding:true,publicTransportAuthorized:false,redistributionAuthorized:false,releaseQualified:false}
}
// Single canonical result projection used by the original ordinary G runner
// and same-run custody readback. Does not grant publication or installation.
export function canonicalCandidateResult(report,proof,identity,auditSha256){
 assert(hash(auditSha256));assert.equal(report.profileSchema,2);assert.equal(report.review,'HOLD')
 assert.equal(report.source,identity.pairCommit);assert.equal(proof.sourceTree,identity.tree)
 assert.deepEqual(proof.acceptedUpdateQualification,identity.acceptedUpdateQualification)
 return {...report,kind:'PAIR-canonical-native-product-candidate',sourceTree:identity.tree,acceptedUpdateQualification:identity.acceptedUpdateQualification,nativeChecks:proof.nativeChecks,seedPackages:proof.seedPackages,ordinaryNoFixture:true,browserTraffic:proof.browserTraffic,freshDisposableDefault:true,foreignFixturePreserved:true,existingPrivateProfileMigrationQualified:false,communitySideBySideQualified:false,auditSha256,review:'HOLD',installAuthorized:false,productionActivation:false}
}
async function physicalFile(path){const s=await lstat(path);assert(s.isFile()&&!s.isSymbolicLink()&&await realpath(path)===path);return s}
async function digestFile(path){const s=await physicalFile(path),h=createHash('sha256');for await(const chunk of createReadStream(path))h.update(chunk);return {bytes:s.size,sha256:h.digest('hex')}}
async function read(path){await physicalFile(path);return readFile(path)}
async function local(root){
 const readReceipt=async n=>JSON.parse(await read(join(root,'receipts',n+'.json')))
 const manifestBytes=await read(join(root,'receipts','runtime-manifest.json')),buildBytes=await read(join(root,'receipts','build-receipt.json')),identityBytes=await read(join(root,'receipts','source-identity.json'))
 const file=join(root,target.name)
 const env=process.env
 assert.equal(await realpath(root),root);assert.equal(execFileSync('git',['rev-parse','HEAD'],{encoding:'utf8'}).trim(),env.GITHUB_SHA);assert.equal(execFileSync('git',['status','--porcelain','--untracked-files=all'],{encoding:'utf8'}).trim(),'')
 const shared=join(root,'shared');assert.equal(await realpath(shared),shared)
 const actualDescriptor=JSON.parse(await read(join(shared,'carrier.json'))),
 actualCarrierFiles={},listed=Object.keys(actualDescriptor.files)
 assert.deepEqual((await readdir(shared)).sort(),['carrier.json',...listed].sort())
 for(const name of listed){assert(/^[A-Za-z0-9_.-]+$/.test(name)&&name!=='.'&&name!=='..');actualCarrierFiles[name]=await digestFile(join(shared,name))}
 const actualNoticeMembers={}
 for(const key of noticeMembers){
   const path=join(root,'receipts','notice-members',key.slice('release-info/'.length));const stat=await physicalFile(path);assert(stat.size>0&&stat.size<=32*1024*1024);actualNoticeMembers[key]=await readFile(path);assert.equal(actualNoticeMembers[key].length,stat.size)
 }
 const r={noticeMembers:actualNoticeMembers,identity:JSON.parse(identityBytes),identitySha256:sha(identityBytes),build:JSON.parse(buildBytes),buildSha256:sha(buildBytes),manifest:JSON.parse(manifestBytes),manifestSha256:sha(manifestBytes),
  zip:await digestFile(file),inner:await digestFile(join(root,'native.zip')),actualDescriptor,actualCarrierFiles,
  admission:await readReceipt('runtime-admission'),delivery:await readReceipt('delivery-receipt'),fresh:await readReceipt('native-lifecycle'),
  observer:await readReceipt('native-observer-fixture'),python:await readReceipt('w0-authenticode'),relocated:await readReceipt('relocated-python-authenticode'),node:JSON.parse(await read(join(root,'official-node-proof.json')))}
 return {file,proof:verify(env,r)}
}
// Custody only: reuse the exact same-run native verifier and final-byte audit
// gate without printing raw review rows or changing any clearance flags.
export async function verifiedCustodyFacts(root){
 const {proof}=await local(root)
 const path=join(root,'receipts','final-byte-audit.json'),stat=await physicalFile(path)
 assert(stat.size>0&&stat.size<=32*1024*1024)
 const bytes=await readFile(path);assert.equal(bytes.length,stat.size)
 return Object.freeze({...verifyFinalByteAudit(JSON.parse(bytes),proof,process.env),auditSha256:sha(bytes)})
}
// Failed candidate diagnostics contain only known phase names and check IDs,
// never raw exception text, opaque response bodies, credentials or paths.
export async function sanitizedDiagnostics(root){
 const result={}
 for(const name of ['native-lifecycle']){
  try{const x=JSON.parse(await read(join(root,'receipts',name+'.json')));result[name]={sourceRevision:revision(x.sourceRevision)?x.sourceRevision:null,failedPhase:x.failedPhase===null?null:allowedPhases.has(x.failedPhase)?x.failedPhase:'unclassified',checks:(Array.isArray(x.checks)?x.checks:[]).filter(k=>freshChecks.includes(k)).slice(0,32),startupFailure:summarizeStartupDiagnostic(x.observations?.startupFailure),kbFailure:['global-kb-and-original','cold-reopen'].includes(x.failedPhase)?summarizeKbFailure(x.observations?.kbFailure):null,uninstallFailure:x.failedPhase==='uninstall'?summarizeUninstallFailure(x.observations?.uninstallFailure):null,uninstallSelectionRefusal:x.observations?.uninstallSelectionRefusal===true,communityIsolation:Object.fromEntries(isolationKeys.map(k=>[k,x.observations?.communityIsolation?.[k]===true]))}}catch{result[name]={receipt:'not available'}}
 }
 return result
}
async function writeSummary(text){console.log(text);if(process.env.GITHUB_STEP_SUMMARY)await appendFile(process.env.GITHUB_STEP_SUMMARY,text+'\n','utf8')}
async function main(){
 const root=resolve(process.env.PAIR_CI_ROOT??'');assert(process.env.GITHUB_ACTIONS==='true');assert.equal(process.platform,'win32');assert.equal(process.arch,'x64');assert.equal(process.versions.node,'24.22.3')
 if(process.argv[2]==='--diagnostics'){await writeSummary('Native RC3 diagnostic checks: '+JSON.stringify(await sanitizedDiagnostics(root)));return}
 assert(['--verify-fresh','--verify-final-byte-audit'].includes(process.argv[2])&&process.argv.length===3)
 const {proof}=await local(root)
 if(process.argv[2]==='--verify-final-byte-audit'){
   const path=join(root,'receipts','final-byte-audit.json'),stat=await physicalFile(path)
   assert(stat.size>0&&stat.size<=32*1024*1024);const bytes=await readFile(path);assert.equal(bytes.length,stat.size)
   await writeSummary(JSON.stringify({...verifyFinalByteAudit(JSON.parse(bytes),proof,process.env),auditSha256:sha(bytes)}));return
 }
 const {noticePages,...noticeInventory}=proof.noticeInventory
 await writeSummary(JSON.stringify({result:'fresh-install-only',source:proof.source,checks:proof.nativeChecks.length,communityIsolation:proof.communityIsolation,uninstallSelectionRefusal:proof.uninstallSelectionRefusal,officeFixtureOmitted:proof.officeFixtureOmitted,noticeInventory,delivery:proof.delivery,upgradeQualified:false,releaseQualified:false}))
 // Digest-only, paged and capped. Never emit raw component or notice rows.
 for(const page of noticePages)await writeSummary(JSON.stringify({source:proof.source,run:proof.run,attempt:proof.attempt,...page}))
}
if(process.argv[1]&&import.meta.url===pathToFileURL(resolve(process.argv[1])).href)main().catch(()=>{console.error('Community native evidence unavailable or inconsistent');process.exitCode=1})
