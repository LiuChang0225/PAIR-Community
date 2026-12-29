import {test} from 'node:test'
import assert from 'node:assert/strict'
import {readFile} from 'node:fs/promises'
import {freshChecks,verify,target} from './community-fresh-receipt.mjs'
import {createServer} from 'node:http'
import {tmpdir} from 'node:os'
import {join} from 'node:path'
import {createNativePersonalAuthority} from '../../plugins/kb-lite/host/native-personal-authority.mjs'
import {createLiteRoute} from '../../plugins/kb-lite/host/lite-route.mjs'
import {createLiteService} from '../../plugins/kb-lite/host/lite-service.mjs'
import {readGlobalManagerState,pollStandardKbStatus,standardReasons,summarizeKbFailure,observeStandardKbStatus} from './kb-gate-observer.mjs'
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
