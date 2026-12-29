import {test} from 'node:test'
import assert from 'node:assert/strict'
import {readFile} from 'node:fs/promises'
import {freshChecks,verify,target} from './community-fresh-receipt.mjs'
const src='a'.repeat(40),dep='b'.repeat(40),tree='c'.repeat(40),manifestHash='d'.repeat(64),digest='e'.repeat(64),pin='f'.repeat(64),nodeSha='86fc4785327db5f5c7558dc6156c543b433c313e813a222e088086222ab4afa6'
const env={GITHUB_REPOSITORY:target.repo,GITHUB_REF:target.ref,GITHUB_EVENT_NAME:'workflow_dispatch',GITHUB_ACTIONS:'true',GITHUB_SHA:src,PAIR_SOURCE_SHA:src,GITHUB_RUN_ID:'1234',GITHUB_RUN_ATTEMPT:'1'}
const make=()=>{
 const packages=['llm-provider-canonical','document-processing','kb-lite','meeting-notes','skill-center'].map((n,i)=>({name:'@pair/'+n,version:['0.4.0-community.1','0.1.3-community.1','0.1.0-community.1','1.0.0','1.0.0'][i],platforms:['win32-x64'],archive:n+'.tgz',bytes:100,sha256:pin,memberRoster:n+'.members.json',memberRosterSha256:pin,memberCount:3}))
 const cohort={schema:1,catalog:'catalog.json',catalogSha256:pin,packages},
 seedFiles=[cohort.catalog,...packages.flatMap(x=>[x.archive,x.memberRoster]),...['product.patch.yml','30-settings.patch.yml','35-office-shared-environment.patch.yml'].map(x=>'pair-standard-seeds/profile-layers/'+x)],
 seedHashes=Object.fromEntries(seedFiles.map(n=>[n,pin])),files=Object.fromEntries([...seedFiles,'release-info/source-identity.json','release-info/build-receipt.json'].map(n=>[n,{sha256:pin,size:100}]))
 const zip={bytes:450000000,sha256:digest},inner={bytes:440000000,sha256:pin}
 const receipt={kind:'PAIR-native-windows-delivery-candidate',sourceRevision:src,release:{pair:src,profileMode:'standard-profile-v1',platform:'win32',arch:'x64',node:'24.22.3',manifestSha256:manifestHash,archiveSha256:inner.sha256,archiveBytes:inner.bytes},delivery:{name:target.name,...zip},files:{'node.exe':{sha256:nodeSha,bytes:93944648},'payload.zip':inner}}
 const lifecycle=upgrade=>({kind:'PAIR-actual-rc3-windows-standard-profile-lifecycle',sourceRevision:src,manifestSha256:manifestHash,archiveSha256:inner.sha256,releaseQualified:false,enterpriseQualified:false,failedPhase:null,checks:[...freshChecks],observations:{differentVersionUpdate:false,cloudModelCalls:0,explorerSetupDoubleClick:false,explorerShortcutDoubleClick:false,sharePointEnterprise:false}})
 const signatures=['python.exe','pythonw.exe','python314.dll'].map(file=>({file,sha256:pin,status:'Valid',thumbprint:'1'.repeat(40),subject:'CN=Python Software Foundation, O=Python Software Foundation'}))
 return {identity:{schema:'pair-rc3-source-candidate/v1',scope:'public-community-fresh-candidate',releaseTag:target.tag,packageVersion:'0.4.0-rc.3',pairCommit:src,tree,releaseQualified:false,upstream:{commit:dep,tree},provider:{revision:dep,canonicalVersion:packages[0].version}},build:{schema:'pair-rc3-native-build-receipt/v1',scope:'win32-x64-rc3-standard-profile-candidate',pair:src,platform:'win32-x64',node:'24.22.3',normalPrepare:true,upstreamBuildGates:10,releaseQualified:false,dsh:dep,provider:dep,seedFiles,seedHashes},identitySha256:pin,buildSha256:pin,manifest:{pair:src,dsh:dep,provider:dep,provenance:{dshTree:tree},platform:'win32',arch:'x64',node:'24.22.3',releaseQualified:false,platformScope:'win32-x64-rc3-standard-profile-candidate',profileStandardBundles:cohort,files},manifestSha256:manifestHash,zip,inner,admission:{kind:'PAIR-rc3-native-unmodified-candidate-admission',pair:src,releaseQualified:false,archive:inner,manifestSha256:manifestHash,originalManifestSha256:manifestHash},delivery:receipt,actualDescriptor:{kind:'PAIR-Windows-one-click-carrier',schema:1,release:receipt.release,carrierSourceRevision:src,files:receipt.files},actualCarrierFiles:structuredClone(receipt.files),fresh:lifecycle(false),observer:{programMembersVerified:3,publicProgramHardlinkAllowed:true,privateArchiveHardlinkRejected:true,modifiedProgramRejected:true,managedRootJunctionRejected:true,outOfScopePathRejected:true,ordinaryStoredCasingCanonicalized:true,carrierJunctionRejected:true},python:{schema:'pair-full-native-w0-authenticode-observation/v1',pair:src,releaseQualified:false,productActivated:false,signatures},relocated:structuredClone(signatures),node:{nodeSha256:nodeSha,authenticode:{status:'Valid',thumbprint:'387DC5A15A4B785E506DF9870ED4590FD794F267'}}}
}
test('complete fresh-install receipt accepted; upgrade and release remain unqualified',()=>{
 const proof=verify(env,make());assert.equal(proof.candidateOnly,true);assert.equal(proof.nativeChecks.length,14);assert.equal(proof.upgradeQualified,false);assert.equal(proof.releaseQualified,false)
})
test('identity mismatch, skipped/incomplete native checks, wrong signatures, cohort, old source/admission, and changed actual ZIP all refuse staging',()=>{
 for(const mutate of [
  x=>x.identity.pairCommit=dep,x=>x.build.upstreamBuildGates=9,x=>x.fresh.failedPhase='start',x=>x.fresh.checks.pop(),x=>x.fresh.checks.reverse(),x=>x.upgrade={},x=>x.fresh.observations.differentVersionUpdate=true,x=>x.fresh.observations.historicalDistributionUnchanged=true,x=>x.fresh.observations.cloudModelCalls=1,x=>x.fresh.observations.normalCleanupUnconfirmed=true,x=>x.observer.outOfScopePathRejected=false,x=>x.observer.ordinaryStoredCasingCanonicalized=false,x=>x.observer.carrierJunctionRejected=false,x=>x.relocated[0].sha256=digest,x=>x.node.authenticode.status='UnknownError',x=>x.manifest.profileStandardBundles.packages[0].version='0.1.0',x=>x.build.seedHashes['catalog.json']=digest,x=>x.admission.manifestSha256=pin,x=>x.actualCarrierFiles['payload.zip'].sha256=digest,x=>x.zip.sha256=pin
 ]){const x=structuredClone(make());mutate(x);assert.throws(()=>verify(env,x))}
 for(const k of ['GITHUB_REPOSITORY','GITHUB_REF','GITHUB_EVENT_NAME','GITHUB_SHA','PAIR_SOURCE_SHA'])assert.throws(()=>verify({...env,[k]:'foreign'},make()))
})

test('Community native lane has no publishing permissions, private baselines, PR execution or external upload',async()=>{
 const workflow=await readFile(new URL('../../.github/workflows/community-windows-fresh.yml',import.meta.url),'utf8')
 assert.match(workflow,/workflow_dispatch:/);assert.match(workflow,/permissions:\n  contents: read/)
 assert.match(workflow,/persist-credentials: false/);assert.match(workflow,/--verify-fresh/)
 assert.doesNotMatch(workflow,/contents: write|secrets\.|github\.token|pull_request|upload-artifact|stage-tested-draft|api\.github\.com\/repos|continue-on-error/i)
 assert.deepEqual([...workflow.matchAll(/uses: (\S+)/g)].map(x=>/^actions\/[a-z-]+@[a-f0-9]{40}$/.test(x[1])),[true,true,true])
})
