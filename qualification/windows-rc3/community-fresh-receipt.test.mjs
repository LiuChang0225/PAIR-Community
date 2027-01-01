import {test} from 'node:test'
import assert from 'node:assert/strict'
import {readFile} from 'node:fs/promises'
import {readFileSync,realpathSync,mkdtempSync,mkdirSync,writeFileSync,existsSync,rmSync,unlinkSync,linkSync,renameSync,symlinkSync} from 'node:fs'
import {createHash} from 'node:crypto'
import {execFileSync} from 'node:child_process'
import {freshChecks,verify,verifyFinalByteAudit,target,originalNoticeSources,noticeMembers as noticeMemberNames} from './community-fresh-receipt.mjs'
import {supplementalNotices,supplementalMember,verifySupplementalNotices} from './community-provider-supplemental.mjs'
import {hostNoticeSources,hostNoticeMembers,hostNoticeEvidenceMember,originalHostNoticeEvidence,prepareHostNoticeMembers,verifyHostNoticeEvidence} from './community-host-supplemental.mjs'
import {communityNoticeCensus} from './community-notice-census.mjs'
import {officePackage,officeManifestPath,officeFixturePath,officeFixtureOmission,omitCommunityOfficeFixture,verifyCommunityOfficeFixtureOmitted} from './community-production-omission.mjs'
import {createServer} from 'node:http'
import {tmpdir} from 'node:os'
import {join,dirname} from 'node:path'
import {fileURLToPath} from 'node:url'
import {createNativePersonalAuthority} from '../../plugins/kb-lite/host/native-personal-authority.mjs'
import {createLiteRoute} from '../../plugins/kb-lite/host/lite-route.mjs'
import {createLiteService} from '../../plugins/kb-lite/host/lite-service.mjs'
import {readGlobalManagerState,pollStandardKbStatus,standardReasons,summarizeKbFailure,observeStandardKbStatus,waitForNextKbPoll} from './kb-gate-observer.mjs'
import {summarizeUninstallFailure,observeUninstallCliRefusal} from './uninstall-observer.mjs'
const src='a'.repeat(40),dep='b'.repeat(40),tree='c'.repeat(40),manifestHash='d'.repeat(64),digest='e'.repeat(64),pin='f'.repeat(64),nodeSha='86fc4785327db5f5c7558dc6156c543b433c313e813a222e088086222ab4afa6'
const env={GITHUB_REPOSITORY:target.repo,GITHUB_REF:target.ref,GITHUB_EVENT_NAME:'workflow_dispatch',GITHUB_ACTIONS:'true',GITHUB_SHA:src,PAIR_SOURCE_SHA:src,GITHUB_RUN_ID:'1234',GITHUB_RUN_ATTEMPT:'1'}
const sha=bytes=>createHash('sha256').update(bytes).digest('hex'),encode=x=>Buffer.from(JSON.stringify(x))
const sourceRoot=realpathSync(fileURLToPath(new URL('../../',import.meta.url)))
// The strict v1 workflow was retired before the canonical source migration.
// Inspect its exact historical Git blob, not an absent checkout or a v2 substitute.
const historicalFreshWorkflow=()=>{const raw=execFileSync('git',['-C',sourceRoot,'show','3ab6a119cddbafd42d439d4fb4b9f8b43c9c5611:.github/workflows/community-windows-fresh.yml']);assert.equal(sha(raw),'252af7c586178590ee73c76321c4594f10bae279dc0b957409bfa86ad90d4326');return raw.toString('utf8')}
const pristineFixture=join(sourceRoot,'vendor/dsh',officeFixtureOmission.path)
const pristineManifest=join(sourceRoot,'vendor/dsh',officePackage.path,'package.json')
const officeManifestBytes=readFileSync(pristineManifest),officeFixtureBytes=readFileSync(pristineFixture)
const officeManifestRow={size:officeManifestBytes.length,sha256:sha(officeManifestBytes)}
const make=()=>{
 const packages=['llm-provider-canonical','document-processing','kb-lite','meeting-notes','skill-center'].map((n,i)=>({name:'@pair/'+n,version:['0.4.0-community.1','0.1.3-community.1','0.1.0-community.1','1.0.0','1.0.0'][i],platforms:['win32-x64'],archive:n+'.tgz',bytes:100,sha256:pin,memberRoster:n+'.members.json',memberRosterSha256:pin,memberCount:3}))
 const cohort={schema:1,catalog:'catalog.json',catalogSha256:pin,packages},
 seedFiles=[cohort.catalog,...packages.flatMap(x=>[x.archive,x.memberRoster]),...['product.patch.yml','30-settings.patch.yml','35-office-shared-environment.patch.yml'].map(x=>'pair-standard-seeds/profile-layers/'+x)],
 seedHashes=Object.fromEntries(seedFiles.map(n=>[n,pin])),files=Object.fromEntries([...seedFiles,'release-info/source-identity.json','release-info/build-receipt.json'].map(n=>[n,{sha256:pin,size:100}]))
 const noticeMembers=Object.fromEntries(Object.entries(originalNoticeSources).map(([key,path])=>[key,readFileSync(new URL('../../'+path,import.meta.url))]))
 const providerEvidence=JSON.parse(noticeMembers['release-info/community-provider-notice-evidence.json'])
 packages[0].sha256=providerEvidence.canonicalProviderArchiveSha256
 seedHashes[packages[0].archive]=packages[0].sha256;files[packages[0].archive].sha256=packages[0].sha256
 const officeNames=['@deepseek-ai/libreoffice-kit','@deepseek-ai/libreoffice-kit-win32-x64']
 const officeRuntimePackages=officeNames.map((name,i)=>({name,version:['0.2.5','0.2.4'][i],manifestSha256:pin,noticeFiles:[{sha256:pin}],unresolved:[]}))
 const hostEvidence=JSON.parse(originalHostNoticeEvidence())
 const scopes=[...hostEvidence.newFamilies,...hostEvidence.existingAssociations].flatMap(f=>f.components.flatMap(c=>Array.from({length:c.instances},()=>c)))
 const hostPackageRows=scopes.map((c,i)=>({name:c.name,version:c.version,path:'synthetic-host-'+i,license:c.declaredLicense}))
 const hostRuntimePackages=scopes.map((c,i)=>({name:c.name,version:c.version,manifest:'upstream/'+hostPackageRows[i].path+'/package.json',manifestSha256:c.manifestSha256,declaredLicense:c.declaredLicense,noticeFiles:[],unresolved:['no-package-local-notice-located']}))
 for(const row of hostRuntimePackages)files[row.manifest]={size:100,sha256:row.manifestSha256}
 const runtimePackages=[...officeRuntimePackages,...hostRuntimePackages]
 for(const [member,path] of Object.entries(hostNoticeSources))noticeMembers[member]=readFileSync(new URL('../../'+path,import.meta.url))
 noticeMembers[hostNoticeEvidenceMember]=originalHostNoticeEvidence()
 const embeddedStandardArchives=packages.map(p=>({archive:p.archive,archiveSha256:p.sha256,memberRosterSha256:p.memberRosterSha256,verifiedMembers:p.memberCount,verifiedExpandedBytes:100,components:[{manifest:'package.json',name:p.name,version:p.version,manifestSha256:pin,noticeFiles:[{sha256:pin}],unresolved:[]}],auxiliaryModuleDescriptors:[]}))
 noticeMembers['release-info/community-binary-notice-audit.json']=encode({schema:'pair-community-candidate-notice-audit/v1',sourceRevision:src,releaseQualified:false,redistributionAuthorized:false,office:{packages:officeNames,completeUpstreamFileIdentityMatched:true,sourceRosterSha256:sha(noticeMembers['release-info/community-office-upstream-roster.json'])},pending:['Review remains mandatory'],runtimePackages,embeddedStandardArchives,declaredComponentCount:runtimePackages.length+embeddedStandardArchives.length,auxiliaryModuleDescriptorCount:0,unresolvedPackageCount:hostRuntimePackages.length})
 noticeMembers['release-info/COMMUNITY-NOTICES.md']=Buffer.from(readFileSync(new URL('./community-binary-notices.md',import.meta.url),'utf8').replace('@PAIR_SOURCE_REVISION@',src))
 const sbomOffice=officeRuntimePackages.map((p,i)=>{const path='upstream/test-office'+i+'/NOTICE';files[path]={sha256:pin,size:100};return {...p,licenses:[{license:{name:'MPL-2.0'}}],properties:[{name:'pair:license.notice.paths',value:JSON.stringify([path])}]}})
 const sbomSeeds=packages.map(p=>({name:p.name,version:p.version,'bom-ref':p.archive,hashes:[{alg:'SHA-256',content:p.sha256}],properties:[{name:'pair:sealed-member-roster',value:p.memberRoster}]}))
 noticeMembers['release-info/runtime-sbom.json']=encode({bomFormat:'CycloneDX',specVersion:'1.6',metadata:{properties:[{name:'pair:source.commit',value:src}]},components:[...sbomOffice,...sbomSeeds]})
 assert.deepEqual(Object.keys(noticeMembers).sort(),[...noticeMemberNames].sort())
 for(const [key,raw] of Object.entries(noticeMembers))files[key]={size:raw.length,sha256:sha(raw)}
 files[officeManifestPath]=officeManifestRow
 const zip={bytes:450000000,sha256:digest},inner={bytes:440000000,sha256:pin}
 const receipt={kind:'PAIR-native-windows-delivery-candidate',sourceRevision:src,release:{pair:src,profileMode:'standard-profile-v1',platform:'win32',arch:'x64',node:'24.22.3',manifestSha256:manifestHash,archiveSha256:inner.sha256,archiveBytes:inner.bytes},delivery:{name:target.name,...zip},files:{'node.exe':{sha256:nodeSha,bytes:93944648},'payload.zip':inner}}
 const lifecycle=upgrade=>({kind:'PAIR-actual-rc3-windows-standard-profile-lifecycle',sourceRevision:src,manifestSha256:manifestHash,archiveSha256:inner.sha256,releaseQualified:false,enterpriseQualified:false,failedPhase:null,checks:[...freshChecks],observations:{differentVersionUpdate:false,cloudModelCalls:0,uninstallSelectionRefusal:true,explorerSetupDoubleClick:false,explorerShortcutDoubleClick:false,sharePointEnterprise:false,communityIsolation:{defaultOwnerBase:true,foreignBaseRefused:true,foreignRuntimeRefused:true,foreignMarkerRefused:true,communityOwnerAndShortcut:true,privateFixtureUnchanged:true}}})
 const signatures=['python.exe','pythonw.exe','python314.dll'].map(file=>({file,sha256:pin,status:'Valid',thumbprint:'1'.repeat(40),subject:'CN=Python Software Foundation, O=Python Software Foundation'}))
 return {noticeMembers,identity:{schema:'pair-rc3-source-candidate/v1',scope:'public-community-fresh-candidate',releaseTag:target.tag,packageVersion:'0.4.0-rc.3',pairCommit:src,tree,releaseQualified:false,upstream:{commit:dep,tree},provider:{revision:dep,canonicalVersion:packages[0].version}},build:{schema:'pair-rc3-native-build-receipt/v1',scope:'win32-x64-rc3-standard-profile-candidate',pair:src,platform:'win32-x64',node:'24.22.3',normalPrepare:true,upstreamBuildGates:10,releaseQualified:false,dsh:dep,provider:dep,seedFiles,seedHashes},identitySha256:pin,buildSha256:pin,manifest:{pair:src,dsh:dep,provider:dep,provenance:{dshTree:tree},platform:'win32',arch:'x64',node:'24.22.3',releaseQualified:false,platformScope:'win32-x64-rc3-standard-profile-candidate',profileStandardBundles:cohort,files,links:{},packages:[{...officePackage},...hostPackageRows],omissions:[{...officeFixtureOmission}]},manifestSha256:manifestHash,zip,inner,admission:{kind:'PAIR-rc3-native-unmodified-candidate-admission',pair:src,releaseQualified:false,archive:inner,manifestSha256:manifestHash,originalManifestSha256:manifestHash},delivery:receipt,actualDescriptor:{kind:'PAIR-Community-Windows-one-click-carrier',schema:1,release:receipt.release,carrierSourceRevision:src,files:receipt.files},actualCarrierFiles:structuredClone(receipt.files),fresh:lifecycle(false),observer:{programMembersVerified:3,publicProgramHardlinkAllowed:true,privateArchiveHardlinkRejected:true,modifiedProgramRejected:true,managedRootJunctionRejected:true,outOfScopePathRejected:true,ordinaryStoredCasingCanonicalized:true,carrierJunctionRejected:true},python:{schema:'pair-full-native-w0-authenticode-observation/v1',pair:src,releaseQualified:false,productActivated:false,signatures},relocated:structuredClone(signatures),node:{nodeSha256:nodeSha,authenticode:{status:'Valid',thumbprint:'387DC5A15A4B785E506DF9870ED4590FD794F267'}}}
}
test('complete fresh-install receipt accepted; upgrade and release remain unqualified',()=>{
 const proof=verify(env,make());assert.equal(proof.candidateOnly,true);assert.equal(proof.nativeChecks.length,14);assert.equal(proof.upgradeQualified,false);assert.equal(proof.releaseQualified,false);assert.equal(proof.noticeInventory.exactRelocatedMembers,true);assert.equal(proof.noticeInventory.redistributionAuthorized,false);assert.equal(proof.officeFixtureOmitted,true);assert.equal(proof.noticeInventory.hostSupplementalNoticeEvidence.newOriginalNoticeMembers,5);assert.equal(proof.noticeInventory.hostSupplementalNoticeEvidence.scopedManifestRows,20);assert.equal(proof.noticeInventory.hostSupplementalNoticeEvidence.independentlyMatchedManifestRows,19);assert.equal(proof.noticeInventory.hostSupplementalNoticeEvidence.sourceAndTermsReviewOutstanding,true);assert.equal(proof.noticeInventory.hostSupplementalNoticeEvidence.redistributionAuthorized,false);assert.equal(proof.noticeInventory.unresolvedPackages,20)
})
function stagedOfficeFixture(t){
 const root=mkdtempSync(join(realpathSync(tmpdir()),'pair-community-prune-'))
 t.after(()=>rmSync(root,{recursive:true,force:true}))
 const stage=join(root,'stage');mkdirSync(stage)
 const fixture=join(stage,officeFixturePath),manifestPath=join(stage,officeManifestPath)
 const keepPath=dirname(officeFixturePath).replaceAll('\\','/')+'/other-test.txt',keep=join(stage,keepPath)
 mkdirSync(dirname(fixture),{recursive:true})
 writeFileSync(fixture,officeFixtureBytes);writeFileSync(manifestPath,officeManifestBytes);writeFileSync(keep,'unchanged')
 const files={
   [officeFixturePath]:{size:officeFixtureBytes.length,sha256:sha(officeFixtureBytes)},
   [officeManifestPath]:{...officeManifestRow},
   [keepPath]:{size:9,sha256:sha(Buffer.from('unchanged'))}
 }
 const m={kind:'PAIR-Web-Pi-runtime-prototype',platform:'win32',arch:'x64',platformScope:'win32-x64-rc3-standard-profile-candidate',releaseQualified:false,packages:[{...officePackage}],links:{},files,omissions:[{path:'other/previous-test-file',reason:'previous omission'}],logicalBytes:Object.values(files).reduce((n,x)=>n+x.size,0)}
 const save=()=>writeFileSync(join(stage,'pair-runtime-prototype.json'),JSON.stringify(m))
 save()
 return {root,stage,fixture,manifestPath,keepPath,keep,m,save,prune:()=>omitCommunityOfficeFixture({runtimeRoot:stage,sourceRoot,manifest:m})}
}
test('sealed production stage excludes only pinned test-only Office fixture; pristine source and other staged bytes persist',t=>{
 assert.equal(officeFixtureBytes.length,224);assert.equal(sha(officeFixtureBytes),officeFixtureOmission.sha256)
 const f=stagedOfficeFixture(t),before=f.m.logicalBytes,retained=structuredClone(f.m.files)
 delete retained[officeFixturePath]
 const row=f.prune();assert.deepEqual(row,officeFixtureOmission)
 assert(!existsSync(f.fixture));assert.equal(f.m.logicalBytes,before-224)
 assert.deepEqual(f.m.files,retained);assert.deepEqual(f.m.omissions,[{path:'other/previous-test-file',reason:'previous omission'},{...officeFixtureOmission}])
 assert(readFileSync(f.manifestPath).equals(officeManifestBytes));assert.equal(readFileSync(f.keep,'utf8'),'unchanged')
 assert(readFileSync(pristineFixture).equals(officeFixtureBytes));assert(readFileSync(pristineManifest).equals(officeManifestBytes))
 assert(verifyCommunityOfficeFixtureOmitted(f.m))
})
test('fixture omission refuses unexpected bytes, manifest ownership, aliases, missing pin and already-omitted claim before deleting',async t=>{
 for(const [label,mutate] of [
   ['changed fixture bytes',f=>writeFileSync(f.fixture,Buffer.alloc(224))],
   ['changed staged package manifest',f=>writeFileSync(f.manifestPath,'{}')],
   ['wrong scope',f=>{f.m.platformScope='another';f.save()}],
   ['wrong package',f=>{f.m.packages[0].version='other';f.save()}],
   ['changed pin',f=>{f.m.files[officeFixturePath].sha256=pin;f.save()}],
   ['unlisted fixture',f=>{delete f.m.files[officeFixturePath];f.save()}],
   ['unmatched stage manifest',f=>{f.m.files[officeFixturePath].size=223}],
   ['duplicate encrypted bytes elsewhere',f=>{f.m.files['unrelated.bin']={...f.m.files[officeFixturePath]};f.save()}],
   ['direct file alias',f=>{f.m.links['some-alias']=officeFixturePath;f.save()}],
   ['case-insensitive alias',f=>{f.m.links[officeFixturePath.toUpperCase()]='some-target';f.save()}],
   ['already omitted',f=>{f.m.omissions.push({...officeFixtureOmission});f.save()}],
   ['hardlinked fixture',f=>{const duplicate=join(f.root,'duplicate.xlsx');writeFileSync(duplicate,officeFixtureBytes);unlinkSync(f.fixture);linkSync(duplicate,f.fixture)}],
   ['linked fixture ancestor',f=>{const dir=dirname(f.fixture),renamed=join(f.root,'relocated-fixture');renameSync(dir,renamed);symlinkSync(renamed,dir,process.platform==='win32'?'junction':'dir')}]
 ])await t.test(label,t=>{
   const f=stagedOfficeFixture(t);mutate(f)
   assert.throws(f.prune);assert(existsSync(f.fixture));assert(readFileSync(pristineFixture).equals(officeFixtureBytes))
 })
})
test('native relocated manifest receipt requires exact production omission and no surviving fixture or alias',()=>{
 for(const mutate of [
   m=>{m.omissions=[]},
   m=>{m.omissions[0].sha256=pin},
   m=>{m.omissions.push({...officeFixtureOmission})},
   m=>{m.files[officeFixturePath]={size:224,sha256:officeFixtureOmission.sha256}},
   m=>{m.files['some-other-name']={size:224,sha256:officeFixtureOmission.sha256}},
   m=>{m.links['other-link']=officeFixturePath},
 ]){const r=make();mutate(r.manifest);assert.throws(()=>verify(env,r))}
})
test('identity mismatch, skipped/incomplete native checks, wrong signatures, cohort, old source/admission, and changed actual ZIP all refuse staging',()=>{
 for(const mutate of [
  x=>x.identity.pairCommit=dep,x=>x.build.upstreamBuildGates=9,x=>x.fresh.failedPhase='start',x=>x.fresh.checks.pop(),x=>x.fresh.checks.reverse(),x=>x.upgrade={},x=>x.fresh.observations.differentVersionUpdate=true,x=>delete x.fresh.observations.communityIsolation,x=>x.fresh.observations.communityIsolation.privateFixtureUnchanged=false,x=>x.fresh.observations.communityIsolation.foreignBaseRefused=false,x=>x.actualDescriptor.kind='PAIR-Windows-one-click-carrier',x=>x.fresh.observations.historicalDistributionUnchanged=true,x=>x.fresh.observations.cloudModelCalls=1,x=>x.fresh.observations.uninstallSelectionRefusal=false,x=>x.fresh.observations.normalCleanupUnconfirmed=true,x=>x.observer.outOfScopePathRejected=false,x=>x.observer.ordinaryStoredCasingCanonicalized=false,x=>x.observer.carrierJunctionRejected=false,x=>x.relocated[0].sha256=digest,x=>x.node.authenticode.status='UnknownError',x=>x.manifest.profileStandardBundles.packages[0].version='0.1.0',x=>x.build.seedHashes['catalog.json']=digest,x=>x.admission.manifestSha256=pin,x=>x.actualCarrierFiles['payload.zip'].sha256=digest,x=>x.zip.sha256=pin
 ]){const x=structuredClone(make());mutate(x);assert.throws(()=>verify(env,x))}
 for(const k of ['GITHUB_REPOSITORY','GITHUB_REF','GITHUB_EVENT_NAME','GITHUB_SHA','PAIR_SOURCE_SHA'])assert.throws(()=>verify({...env,[k]:'foreign'},make()))
})

test('relocated candidate notice bytes, source provenance, source route and all five archive receipts are required, never redistribution approval',()=>{
 const a='release-info/community-binary-notice-audit.json',sbom='release-info/runtime-sbom.json',origin='release-info/PAIR-LICENSE.txt'
 // Re-pin modified JSON bytes in the synthetic manifest to exercise the
 // independent semantic checks, not just the normal outer hash protection.
 const repin=(r,key,edit)=>{const value=JSON.parse(Buffer.from(r.noticeMembers[key]));edit(value);const b=encode(value);r.noticeMembers[key]=b;r.manifest.files[key]={size:b.length,sha256:sha(b)}}
 for(const change of [
   r=>delete r.noticeMembers[a],
   r=>delete r.manifest.files['release-info/COMMUNITY-NOTICES.md'],
   r=>r.noticeMembers[a]=Buffer.from('altered audit'),
   r=>{const b=Buffer.from('altered original license');r.noticeMembers[origin]=b;r.manifest.files[origin]={size:b.length,sha256:sha(b)}},
   r=>repin(r,a,x=>x.redistributionAuthorized=true),
   r=>repin(r,a,x=>x.releaseQualified=true),
   r=>repin(r,a,x=>x.sourceRevision=dep),
   r=>repin(r,a,x=>x.office.sourceRosterSha256=pin),
   r=>repin(r,a,x=>x.embeddedStandardArchives[1].archiveSha256=digest),
   r=>repin(r,a,x=>x.embeddedStandardArchives[2].memberRosterSha256=digest),
   r=>repin(r,a,x=>x.embeddedStandardArchives[3].verifiedMembers=2),
   r=>repin(r,a,x=>x.embeddedStandardArchives.pop()),
   r=>repin(r,a,x=>x.unresolvedPackageCount=1),
   r=>repin(r,sbom,x=>x.metadata.properties[0].value=dep),
   r=>repin(r,sbom,x=>x.components[0].licenses[0].license.name='MIT')
 ]){const r=structuredClone(make());change(r);assert.throws(()=>verify(env,r))}
})
test('supplemental publisher notice bytes and exact locked package mappings are required without approving redistribution',()=>{
 const fixture=make(),provider=JSON.parse(fixture.noticeMembers['release-info/community-provider-notice-evidence.json'])
 const read=e=>fixture.noticeMembers[supplementalMember(e)]
 verifySupplementalNotices(provider,read)
 for(const entry of supplementalNotices){
  assert.throws(()=>verifySupplementalNotices(provider,e=>e===entry?Buffer.from('wrong notice'):read(e)))
  const omitted=make();delete omitted.noticeMembers[supplementalMember(entry)];assert.throws(()=>verify(env,omitted))
  const tampered=structuredClone(provider);tampered.packages.find(p=>p.name===entry.packages[0][0]).supplementalLicenseSha256=pin
  assert.throws(()=>verifySupplementalNotices(tampered,read))
 }
 const wrong=structuredClone(provider);wrong.packages.find(p=>p.name==='proxy-agent-negotiate').publisherConfirmedPreviouslyMIT=false
 assert.throws(()=>verifySupplementalNotices(wrong,read));assert.equal(provider.redistributionAuthorized,false)
})
test('additive host aggregate evidence preserves original 15 paths and only permits six exact new paths',()=>{
 const original=['PAIR-LICENSE.txt','DSH-LICENSE.txt','DSH-THIRD-PARTY.md','PI-LICENSE.txt','KC-LICENSE.txt','KC-NOTICE.txt','community-office-upstream-roster.json','community-provider-notice-evidence.json','provider-notices/standardwebhooks-MIT.txt','provider-notices/aws-sdk-Apache-2.0.txt','provider-notices/proxy-agent-negotiate-MIT.txt','provider-notices/fast-sha256-Unlicense.txt','COMMUNITY-NOTICES.md','community-binary-notice-audit.json','runtime-sbom.json']
 assert.deepEqual(noticeMemberNames.slice(0,15),original.map(n=>'release-info/'+n))
 assert.deepEqual(noticeMemberNames.slice(15),hostNoticeMembers)
 assert.equal(hostNoticeMembers.length,6)
 const workflow=historicalFreshWorkflow()
 const line=workflow.split('\n').find(line=>line.includes('foreach($name in @(')&&line.includes('PAIR-LICENSE.txt'))
 assert(line)
 assert.deepEqual([...line.matchAll(/'([^']+)'/g)].map(x=>'release-info/'+x[1]),noticeMemberNames)
 assert.match(workflow,/New-Item -ItemType Directory -Path \(Join-Path \$noticeReceipts 'host-notices'\)/)
 const r=make(),a=JSON.parse(r.noticeMembers['release-info/community-binary-notice-audit.json'])
 const stagedBefore=JSON.stringify(a)
 const prepared=prepareHostNoticeMembers(a,r.manifest,key=>r.noticeMembers[key])
 assert.deepEqual([...prepared.keys()],hostNoticeMembers)
 for(const key of hostNoticeMembers)assert(prepared.get(key).equals(r.noticeMembers[key]))
 const out=verifyHostNoticeEvidence(a,r.manifest,r.noticeMembers[hostNoticeEvidenceMember],key=>r.noticeMembers[key])
 assert.equal(JSON.stringify(a),stagedBefore)
 assert.equal(out.packageLocalNoticeFlagsReclassified,false);assert.equal(out.publicTransportAuthorized,false)
 assert.equal(out.releaseQualified,false);assert.equal(out.redistributionAuthorized,false);assert.equal(out.nativeAndEmbeddedPayloadReviewOutstanding,true)
})
test('host notice evidence rejects changed texts and scope, spoofed manifest ownership and extra receipt members',()=>{
 const auditKey='release-info/community-binary-notice-audit.json'
 const repin=(r,key,bytes)=>{r.noticeMembers[key]=bytes;r.manifest.files[key]={size:bytes.length,sha256:sha(bytes)}}
 const editAudit=(r,fn)=>{const a=JSON.parse(r.noticeMembers[auditKey]);fn(a);repin(r,auditKey,encode(a))}
 const firstScope=x=>x.runtimePackages.find(c=>c.name==='@deepseek-ai/node-addon-system')
 const firstKey=hostNoticeMembers[0]
 for(const mutate of [
   r=>delete r.noticeMembers[firstKey],
   r=>{const b=Buffer.alloc(16,7);repin(r,firstKey,b)},
   r=>{const b=JSON.parse(r.noticeMembers[hostNoticeEvidenceMember]);b.redistributionAuthorized=true;repin(r,hostNoticeEvidenceMember,encode(b))},
   r=>editAudit(r,a=>{firstScope(a).manifestSha256=digest}),
   r=>editAudit(r,a=>{firstScope(a).version='wrong'}),
   r=>editAudit(r,a=>{firstScope(a).unresolved=[];a.unresolvedPackageCount--}),
   r=>editAudit(r,a=>{firstScope(a).noticeFiles=[{sha256:pin}]}),
   r=>editAudit(r,a=>{firstScope(a).manifest='unsealed/foreign.json'}),
   r=>editAudit(r,a=>{a.runtimePackages.push({...firstScope(a)});a.declaredComponentCount++;a.unresolvedPackageCount++}),
   r=>{delete r.manifest.files[firstScope(JSON.parse(r.noticeMembers[auditKey])).manifest]},
   r=>{r.manifest.packages=r.manifest.packages.filter(p=>p.name!=='@deepseek-ai/node-addon-system')},
   r=>{const k='release-info/extra-host-notice.txt';repin(r,k,Buffer.from('not in fixed source paths'))}
 ]){const r=make();mutate(r);assert.throws(()=>verify(env,r))}
 const r=make(),a=JSON.parse(r.noticeMembers[auditKey]),tampered=JSON.parse(r.noticeMembers[hostNoticeEvidenceMember])
 tampered.newFamilies[0].member='release-info/../../unreviewed'
 let reads=0
 assert.throws(()=>verifyHostNoticeEvidence(a,r.manifest,encode(tampered),key=>{reads++;return r.noticeMembers[key]}))
 assert.equal(reads,0)
})
test('notice census groups exact digests without hiding per-layer instances, flags or private identifiers',()=>{
 const bytes=Buffer.from('publisher notice'),path='private-path-must-not-appear',name='private-name-must-not-appear',component=(manifestSha256,unresolved)=>({name,version:'0.1',manifest:path,declaredLicense:'private-license-string',manifestSha256,unresolved,noticeFiles:[{path,sha256:pin}]})
 const a=component(digest,['no-package-local-notice-located']),b=component(pin,['missing-or-unclassified-license-declaration','no-package-local-notice-located']),c=component(pin,[]),known={...a,name:'@aws-sdk/credential-provider-http',version:'3.972.89',manifestSha256:'4b1ab7a79c45f0c6ed8efc92dad3e31ebcf7ea022210f39cfaa84bb4db2fc01b'}
 const fixture={releaseQualified:false,redistributionAuthorized:false,runtimePackages:[a,b,c],embeddedStandardArchives:Array.from({length:5},(_,i)=>({archiveSha256:pin,components:i===0?[known,known]:[],auxiliaryModuleDescriptors:i===0?[{}]:[]})),declaredComponentCount:5,auxiliaryModuleDescriptorCount:1,unresolvedPackageCount:4}
 const provider={canonicalProviderArchiveSha256:pin,redistributionAuthorized:false,packages:[{name:known.name,version:known.version,canonicalProviderMemberByteIdentityMatched:true,supplementalLicenseFile:path,supplementalLicenseSha256:sha(bytes)}]}
 const result=communityNoticeCensus(fixture,provider,{[path]:bytes}),s=result.summary,groups=result.pages.flatMap(p=>p.groups)
 assert.equal(s.components,5);assert.equal(s.unresolvedRows,4);assert.equal(s.unflaggedRows,1);assert.equal(s.uniqueManifestDigests,3);assert.equal(s.uniqueUnresolvedManifestDigests,3)
 assert.equal(s.reasonCounts['no-package-local-notice-located'],4);assert.equal(s.primaryBuckets['license-declaration-unclassified'],1);assert.equal(s.primaryBuckets['local-notice-missing'],3);assert.equal(s.providerSupplementLinkedRows,2)
 assert.equal(s.perLayer['provider-seed'].unresolvedRows,2);assert.equal(s.perLayer['provider-seed'].auxiliaryDescriptors,1);assert.equal(groups.length,3);assert.equal(groups.reduce((n,g)=>n+g.instances,0),4)
 assert.equal(groups.find(g=>g.supplementalNoticeSha256===sha(bytes)).instances,2)
 for(const x of [name,path,'private-license-string'])assert(!JSON.stringify(result).includes(x))
 assert.equal(s.redistributionAuthorized,false);assert.equal(s.releaseQualified,false);assert.equal(s.sourceAndTermsReviewOutstanding,true)
 const changed=structuredClone(fixture);changed.embeddedStandardArchives[0].components[0].manifestSha256='1'.repeat(64);assert.equal(communityNoticeCensus(changed,provider,{[path]:bytes}).summary.providerSupplementLinkedRows,0)
 const invalid=structuredClone(fixture);invalid.runtimePackages[0].unresolved=['unknown private text'];assert.throws(()=>communityNoticeCensus(invalid,provider,{[path]:bytes}))
})
test('notice census caps digest-only pages and explicitly reports omitted groups/instances and cursor',()=>{
 const count=515,components=Array.from({length:count},(_,i)=>({name:'public-fixture',version:'x',manifest:'not-emitted',manifestSha256:sha(Buffer.from(String(i))),unresolved:['no-package-local-notice-located'],noticeFiles:[]}))
 const audit={releaseQualified:false,redistributionAuthorized:false,runtimePackages:components,embeddedStandardArchives:Array.from({length:5},()=>({archiveSha256:pin,components:[],auxiliaryModuleDescriptors:[]})),declaredComponentCount:count,auxiliaryModuleDescriptorCount:0,unresolvedPackageCount:count}
 const result=communityNoticeCensus(audit,{canonicalProviderArchiveSha256:pin,redistributionAuthorized:false,packages:[]},{})
 assert.equal(result.summary.groupCount,count);assert.equal(result.summary.emittedGroups,512);assert.equal(result.summary.omittedGroups,3);assert.equal(result.summary.omittedInstances,3);assert.equal(result.summary.moreGroupsAfterCursor,true)
 assert.equal(result.pages.length,8);assert(result.pages.every(p=>p.groups.length<=64));assert.equal(result.pages.at(-1).nextCursor,result.summary.lastEmittedCursor)
 assert.equal(result.pages.flatMap(p=>p.groups).length,512);assert(!JSON.stringify(result).includes('not-emitted'))
})
test('final byte evidence is same-run exact archive evidence only; raw findings never leave verification',()=>{
 const proof=verify(env,make()),audit={schema:'pair-community-exact-final-byte-audit/v1',sourceRevision:proof.source,outerSha256:proof.delivery.sha256,outerBytes:proof.delivery.bytes,innerSha256:proof.archiveSha256,manifestSha256:proof.manifestSha256,outerMembers:3,innerMembers:20,recursiveScannedMembers:25,recursiveExpandedBytes:400,magicCounts:{zip:1},findingCounts:{'unclassified-binary-or-document':1},findings:[{id:pin,sha256:digest,bytes:10,type:'font',reason:'unclassified-binary-or-document',provenance:'sealed-candidate-member',privatePath:'never emit this'}],packageUnresolved:Array.from({length:proof.noticeInventory.unresolvedPackages},(_,i)=>({id:sha(Buffer.from('synthetic-unresolved-'+i)),manifestSha256:pin,reasonCodes:['no-package-local-notice-located'],noticeSha256:[]})),sourceAssetInventory:{'dsh-montserrat':{matchingAssets:3,matchingNotices:1,expectedNotices:1,sourceNoticePresentWhenUsed:true},'official-pinned-skill-shadcn':{matchingAssets:1,matchingNotices:1,expectedNotices:2,sourceNoticePresentWhenUsed:false}},sourceAndTermsReviewOutstanding:true,nonFileArchiveMetadataReviewOutstanding:true,publicTransportAuthorized:false,redistributionAuthorized:false,releaseQualified:false}
 const result=verifyFinalByteAudit(audit,proof,env);assert.equal(result.run,env.GITHUB_RUN_ID);assert.equal(result.attempt,env.GITHUB_RUN_ATTEMPT);assert.equal(result.releaseQualified,false);assert(!JSON.stringify(result).includes('never emit this'));assert(!Object.hasOwn(result,'findings'));assert(!Object.hasOwn(result,'packageUnresolved'))
 for(const alter of [x=>x.outerSha256=pin,x=>x.outerBytes++,x=>x.innerSha256=digest,x=>x.manifestSha256=pin,x=>x.sourceRevision=dep,x=>x.releaseQualified=true,x=>x.publicTransportAuthorized=true,x=>x.redistributionAuthorized=true,x=>x.nonFileArchiveMetadataReviewOutstanding=false,x=>x.findingCounts.unknown=1,x=>x.findingCounts['unclassified-binary-or-document']=2,x=>x.findings[0].id='sensitive',x=>x.findings[0].provenance='private-path',x=>x.packageUnresolved.pop(),x=>x.sourceAssetInventory['dsh-montserrat'].sourceNoticePresentWhenUsed=false]){const bad=structuredClone(audit);alter(bad);assert.throws(()=>verifyFinalByteAudit(bad,proof,env))}
 assert.throws(()=>verifyFinalByteAudit(audit,proof,{...env,GITHUB_RUN_ID:'456'}));assert.throws(()=>verifyFinalByteAudit(audit,proof,{...env,GITHUB_RUN_ATTEMPT:'2'}))
})
test('uninstall diagnostic distinguishes actual worker refusal and unfinished module without leaking output',()=>{
 assert.deepEqual(observeUninstallCliRefusal({code:1,signal:null},'PAIR_DIAGNOSTIC=selection-changed\nprivate output'),{exit:'refused',reason:'selection-changed',resultPresent:false})
 assert.deepEqual(observeUninstallCliRefusal({code:13,signal:null},'private module error'),{exit:'unsettled-module',reason:'unclassified',resultPresent:false})
 assert.deepEqual(observeUninstallCliRefusal({code:0,signal:null},'PAIR_UNINSTALL_RESULT=private'),{exit:'unexpected-success',reason:'unclassified',resultPresent:true})
 assert.equal(observeUninstallCliRefusal({code:1},'PAIR_DIAGNOSTIC=selection-changed\nPAIR_DIAGNOSTIC=selection-changed').reason,'unclassified')
 assert.deepEqual(summarizeUninstallFailure({step:'terminal-receipt',reason:'private error',status:'failed',phase:'verify',path:'private path'}),{step:'terminal-receipt',reason:'unclassified',status:'failed',phase:'verify'})
 assert.equal(summarizeUninstallFailure({step:'private value'}),null)
})

test('Community native lane has no publishing permissions, private baselines, PR execution or external upload',async()=>{
 const workflow=historicalFreshWorkflow()
 const seal=await readFile(new URL('./seal-delivery.mjs',import.meta.url),'utf8')
 assert.match(seal,/verify\(\)[\s\S]*noticeAudit\.embeddedStandardArchives\.length[\s\S]*omitCommunityOfficeFixture\([\s\S]*verifyCommunityOfficeFixtureOmitted\(m\)[\s\S]*writeFileSync\(manifest,encode\(m\)\);verify\(\)/)
 assert.match(workflow,/workflow_dispatch:/);assert.match(workflow,/permissions:\n  contents: read/)
 assert.match(workflow,/persist-credentials: false/);assert.match(workflow,/--verify-fresh/);assert.match(workflow,/python -B qualification\/windows-rc3\/community-binary-notice-audit\.test\.py/);assert.match(workflow,/receipts\/notice-members/);assert.match(workflow,/community-final-byte-audit\.test\.py/);assert.match(workflow,/--verify-fresh[\s\S]*community-final-byte-audit\.py[\s\S]*--verify-final-byte-audit/);assert.match(workflow,/community-final-byte-audit\.py[^\n]*\| Out-Null/)
 assert.doesNotMatch(workflow,/contents: write|secrets\.|github\.token|pull_request|upload-artifact|stage-tested-draft|api\.github\.com\/repos|continue-on-error/i)
 assert.deepEqual([...workflow.matchAll(/uses: (\S+)/g)].map(x=>/^actions\/[a-z-]+@[a-f0-9]{40}$/.test(x[1])),[true,true,true])
})

test('only the actual owner’s existing manager lease can observe profile state; reading does not bind a session or grant access',async t=>{
 // Real scoped route, manager authority and state contract; the transport's two
 // identities and empty registry are synthetic. No user profile or credentials.
 let origin,peer
 const ctx={on:()=>()=>{},agents:new Map(),sessions:new Map(),workspaceRegistry:{list:()=>[]},webServer:{getOrigin:()=>origin}}
 const server=createServer((req,res)=>{void route.handler(req,res,peer)})
 await new Promise((done,reject)=>{server.once('error',reject);server.listen(0,'127.0.0.1',done)})
 origin='http://127.0.0.1:'+server.address().port
 const owner={principal:{kind:'owner'},interactions:'answer',ctx,signal:new AbortController().signal}
 const authority=createNativePersonalAuthority(ctx,{personalMode:true,unifiedProfileLibraries:true})
 const service=createLiteService({registry:{listVaults:async()=>[],getVault:async()=>{throw Error('No fixture vault')}},
  python:join(tmpdir(),'fixture-python'),upstream:join(tmpdir(),'fixture-kc'),resolveUiScope:authority.resolveUiScope,
  resolveAgentScope:authority.resolveAgentScope,humanApproval:()=>false,humanCapabilities:authority.humanCapabilities,unifiedProfileLibraries:true})
 const route=createLiteRoute(service,()=>origin,{resolveActor:(p,h)=>authority.actorForRequest(p,h)})
 t.after(async()=>{authority.close();await service.close();await new Promise(done=>server.close(done))})
 const fetchLocal=globalThis.fetch,requests=[]
 t.mock.method(globalThis,'fetch',(url,opts)=>{requests.push([url,opts]);return fetchLocal(new URL(url,origin),opts)})
 peer=owner
 await assert.rejects(readGlobalManagerState,/not admitted/);assert.equal(authority.status(owner).managerBound,false)
 await authority.bind(owner,{manager:true}) // same action the UI completes before the observer runs
 const bare=await fetchLocal(new URL('/api/pair-kc/v1/state',origin));assert.equal(bare.status,403)
 const first=await readGlobalManagerState(),again=await readGlobalManagerState()
 assert.equal(first.scope.surface,'library-manager');assert.equal(first.scope.managerLeaseId,again.scope.managerLeaseId)
 assert.equal(first.scope.grantGeneration,again.scope.grantGeneration)
 for(const key of ['sessionId','projectId','taskId'])assert(!Object.hasOwn(first.scope,key))
 const bound=authority.status(owner);assert.equal(bound.boundSessionId,null);assert.equal(bound.boundWorkspaceId,null)
 peer={...owner,principal:{kind:'guest'}};await assert.rejects(readGlobalManagerState,/not admitted/)
 assert.equal(requests.length,4)
 for(const [path,options] of requests){
  assert.equal(path,'/api/pair-kc/v1/state');assert.equal(options.method,'GET');assert.equal(options.credentials,'same-origin')
  assert.equal(options.redirect,'error');assert.equal(options.cache,'no-store')
  assert.deepEqual(options.headers,{'x-pair-kc':'1',accept:'application/json','x-pair-kc-surface':'library-manager'})
 }
})

test('KB diagnostics classify without logging bodies or accepting denial as readiness',async t=>{
 let reply
 t.mock.method(globalThis,'fetch',async(route,options)=>{
   assert.equal(route,'/api/pair-kc/standard/status');assert.deepEqual(options,{method:'GET',credentials:'same-origin',cache:'no-store',redirect:'error',headers:{accept:'application/json'}})
   return typeof reply==='function'?reply():reply
 })
 const check=async(expected,body,status=200)=>{reply=new Response(body,{status});assert.equal(await pollStandardKbStatus(standardReasons),expected)}
 await check(false,'',404);await check('http-404-nonempty','opaque',404)
 await check('http-401','opaque',401);await check('http-403','opaque',403);await check('http-5xx','opaque',500);await check('http-other','opaque',400)
 for(const reason of ['KC_SHARED_DOCUMENT_TOOLBOX_REQUIRED','KC_SHARED_DOCUMENT_TOOLBOX_CHECKING'])await check(false,JSON.stringify({ready:false,reason}))
 for(const reason of standardReasons)await check(reason,JSON.stringify({ready:false,reason}))
 await check('invalid-json','synthetic untrusted content');await check('unclassified','{"reason":"synthetic private value"}')
 await check('ready','{"ready":true,"reason":null}')
 reply=()=>{throw Error('synthetic private error')};assert.equal(await pollStandardKbStatus(standardReasons),'network-fetch')
 reply={status:404,text:async()=>{throw Error('synthetic private error')}};assert.equal(await pollStandardKbStatus(standardReasons),'response-read')
 const sample={step:'standard-status',code:'synthetic private value',body:'opaque',extra:'opaque'}
 assert.deepEqual(summarizeKbFailure(sample),{step:'standard-status',code:'unclassified'})
 assert.deepEqual(summarizeKbFailure({...sample,step:'review-draft'}),{step:'review-draft'})
 assert.equal(summarizeKbFailure({...sample,step:'foreign-step'}),null)
 assert.deepEqual(summarizeKbFailure({...sample,step:'shell-ready',code:'shell-observe'}),{step:'shell-ready',code:'shell-observe'})
 assert.deepEqual(summarizeKbFailure({...sample,step:'shell-ready'}),{step:'shell-ready',code:'unclassified'})
 assert.deepEqual(summarizeKbFailure({...sample,code:'browser-evaluate'}),{step:'standard-status',code:'browser-evaluate'})
})

test('manager observer refuses a session/workspace-shaped response even if the server replies 200',async t=>{
 let scope={}
 t.mock.method(globalThis,'fetch',async()=>Response.json({scope}))
 const manager={surface:'library-manager',managerLeaseId:'fixture-lease',grantGeneration:'fixture-gen'}
 for(const bad of [{},{...manager,sessionId:'session'},{...manager,projectId:'workspace'},{...manager,taskId:'task'},{...manager,managerLeaseId:''},{...manager,surface:'session'}]){
   scope=bad;await assert.rejects(readGlobalManagerState,/profile-only/)
 }
 scope=manager;assert.deepEqual((await readGlobalManagerState()).scope,manager)
})

test('authenticated shell precedes bounded primitive KB reads; only pending is retried',async()=>{
 const requests=[],responses=[false,false,'ready']
 const observer=()=>observeStandardKbStatus(ms=>{assert(ms>0);requests.push('shell')},
  async ms=>{assert(ms>0);requests.push('read');return responses.shift()},{timeoutMs:2000,pollMs:1})
 assert.deepEqual(await observer(),{step:'standard-status',code:'ready'})
 assert.deepEqual(requests,['shell','read','read','read'])
 for(const denied of ['http-401','http-403','http-404-nonempty','http-5xx','http-other','invalid-json','network-fetch','response-read',...standardReasons]){
   let calls=0
   assert.deepEqual(await observeStandardKbStatus(()=>{},()=>{calls++;return denied}),{step:'standard-status',code:denied})
   assert.equal(calls,1)
 }
 for(const foreign of [null,undefined,true,0,'','private value',{ready:true}]){
   let calls=0
   assert.deepEqual(await observeStandardKbStatus(()=>{},()=>{calls++;return foreign}),{step:'standard-status',code:'unclassified'})
   assert.equal(calls,1)
 }
})

test('shell or browser errors are terminal and diagnostics contain no exception detail',async()=>{
 let calls=0
 const foreign=()=>{throw Error('synthetic private error')}
 assert.deepEqual(await observeStandardKbStatus(foreign,()=>{calls++}),{step:'shell-ready',code:'shell-observe'})
 assert.equal(calls,0)
 assert.deepEqual(await observeStandardKbStatus(()=>{},()=>{calls++;foreign()}),{step:'standard-status',code:'browser-evaluate'})
 assert.equal(calls,1)
})

test('fractional early timer wake cannot turn a too-short remaining budget into an extra poll',async()=>{
 let elapsed=0;const sleeps=[]
 const wait=async ms=>{sleeps.push(ms);elapsed+=sleeps.length===1?9:ms}
 assert.equal(await waitForNextKbPoll(()=>9.3-elapsed,250,wait),false)
 assert.deepEqual(sleeps,[10,1]);assert(elapsed>=9.3)
 const allowed=[];let time=0
 assert.equal(await waitForNextKbPoll(()=>100-time,20,async ms=>{allowed.push(ms);time+=ms}),true)
 assert.deepEqual(allowed,[20])
 assert.equal(await waitForNextKbPoll(()=>0,20,()=>{throw Error('Expired must not wait')}),false)
})

test('one deadline includes shell and a hung browser read; no read is retried after timeout',async()=>{
 let calls=0,late,shellBudget,readBudget
 const read=()=>{calls++;return 'ready'}
 assert.deepEqual(await observeStandardKbStatus(()=>{throw Error('Must not run')},read,{timeoutMs:0}),{step:'shell-ready',code:'poll-timeout'})
 assert.equal(calls,0)
 assert.deepEqual(await observeStandardKbStatus(()=>new Promise(()=>{}),read,{timeoutMs:20}),{step:'shell-ready',code:'poll-timeout'})
 assert.equal(calls,0)
 assert.deepEqual(await observeStandardKbStatus(async ms=>{shellBudget=ms;await new Promise(resolve=>setTimeout(resolve,20))},ms=>{
   calls++;readBudget=ms;return new Promise(resolve=>{late=resolve})
 },{timeoutMs:1000,pollMs:1}),{step:'standard-status',code:'poll-timeout'})
 assert(readBudget>0&&readBudget<shellBudget);assert.equal(calls,1)
 late(false);await new Promise(resolve=>setTimeout(resolve,10));assert.equal(calls,1)
 let pending=0
 assert.deepEqual(await observeStandardKbStatus(()=>{},()=>{pending++;return false},{timeoutMs:100,pollMs:250}),{step:'standard-status',code:'poll-timeout'})
 assert.equal(pending,1)
})

test('actual canonical KB accessible labels match current en-US native locale, legacy labels retained',async()=>{
 const {kbManagerLabels}=await import('./community-native-browser-observer.mjs')
 assert.deepEqual(kbManagerLabels(true),{current:'Current knowledge base',first:'Create your first knowledge base'})
 assert.deepEqual(kbManagerLabels(false),{current:'当前知识库',first:'创建第一个知识库'})
 const {readFile}=await import('node:fs/promises')
 const source=await readFile(new URL('../../plugins/kb-lite/client/index.js',import.meta.url),'utf8')
 assert(source.includes('"current":"Current knowledge base"')&&source.includes('"first":"Create your first knowledge base"'))
 assert(source.includes('"current":"当前知识库"')&&source.includes('"first":"创建第一个知识库"'))
 assert(source.includes("'aria-label':t('current')")&&source.includes("items.length?t('create'):t('first')"))
})

test('G KB worker guard skips a browser-denied opaque getter, blocks normal registration and rejects actual worker creation observations',async()=>{
 const {blockKbFixtureServiceWorkers}=await import('./community-native-browser-observer.mjs')
 const {runInNewContext}=await import('node:vm')
 let init,notify,active=[]
 const context={on(name,callback){assert.equal(name,'serviceworker');notify=callback},
  async addInitScript(script){assert.equal(typeof script,'function');init=script},
  serviceWorkers(){return active}}
 const check=await blockKbFixtureServiceWorkers(context)
 const opaque={get serviceWorker(){throw new Error('Opaque getter must not be called')}}
 runInNewContext('('+init.toString()+')()',{origin:'null',navigator:opaque})
 const worker={register(){throw Error('Original registration must not be called')}}
 runInNewContext('('+init.toString()+')()',{origin:'http://127.0.0.1:1',navigator:{serviceWorker:worker},DOMException})
 await assert.rejects(worker.register('/sw.js'),e=>e.name==='NotAllowedError')
 check()
 active=[{}];assert.throws(check,/Unexpected active service worker/);active=[];check()
 notify();assert.throws(check,/Unexpected service worker creation/)
})
