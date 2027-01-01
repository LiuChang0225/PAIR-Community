import {test} from 'node:test'
import assert from 'node:assert/strict'
import {createHash} from 'node:crypto'
import {canonicalProductVersions,canonicalPortableSeedPins} from '../../apps/pair-web/canonical-product-cohort.mjs'
import {inspectDistribution} from './community-distribution-inventory.mjs'
import {communityNoticeCensus} from './community-notice-census.mjs'
import {readFileSync} from 'node:fs'
const names=Object.keys(canonicalProductVersions),pins=canonicalPortableSeedPins
const digest=x=>createHash('sha256').update(x).digest('hex')
const components=[{name:'@deepseek-ai/libreoffice-kit',version:'0.2.5',licenses:[{license:{name:'MPL-2.0'}}],properties:[{name:'pair:license.notice.paths',value:'["upstream/NOTICE"]'}]}]
const input={components,files:['upstream/NOTICE'],rosters:names.map(name=>({name,files:['package.json']})),commit:'a'.repeat(40),profileSchema:2}
test('current candidate accepts exact schema2 six named inventory, refuses historical or wrong names',()=>{
 const r=inspectDistribution(input);assert.equal(r.embeddedStandardBundles,6);assert.equal(r.releaseQualified,false);assert.equal(r.redistributionAuthorized,false)
 for(const rosters of [input.rosters.slice(0,5),[...input.rosters.slice(0,5),input.rosters[0]],input.rosters.map((r,i)=>i===5?{...r,name:'@pair/foreign'}:r)])assert.throws(()=>inspectDistribution({...input,rosters}))
 assert.throws(()=>inspectDistribution({...input,profileSchema:1}))
 for(const name of ['@openai/codex-win32-x64','@anthropic-ai/claude-agent-sdk-win32-x64'])assert.throws(()=>inspectDistribution({...input,components:[...components,{name,version:'1.0.0'}]}))
 for(const path of ['vendor/bin/codex.exe','node_modules/@anthropic-ai/claude-agent-sdk-win32-x64/bin'])assert.throws(()=>inspectDistribution({...input,files:[...input.files,path]}))
})
const prior=JSON.parse(readFileSync(new URL('./community-provider-notice-evidence.json',import.meta.url)))
const actual=Object.fromEntries(['aws-sdk-Apache-2.0.txt','proxy-agent-negotiate-MIT.txt','fast-sha256-Unlicense.txt','standardwebhooks-MIT.txt'].map(f=>['release-info/provider-notices/'+f,readFileSync(new URL('./community-'+f,import.meta.url))]))
const rows=names.map(name=>({name,version:canonicalProductVersions[name],archiveSha256:pins[name]??digest(name),components:[],auxiliaryModuleDescriptors:[]}))
const audit={schema:'pair-community-candidate-notice-audit/v2',profileSchema:2,releaseQualified:false,redistributionAuthorized:false,runtimePackages:[],embeddedStandardArchives:rows,declaredComponentCount:0,unresolvedPackageCount:0,auxiliaryModuleDescriptorCount:0}
test('canonical notice census reports historical archive mismatch, never current whole-archive applicability',()=>{
 const r=communityNoticeCensus(audit,prior,actual);assert.equal(r.summary.providerWholeArchiveMatched,false);assert.equal(r.summary.sourceAndTermsReviewOutstanding,true)
 assert.equal(r.summary.perLayer['models-ui-seed'].components,0)
 assert.throws(()=>communityNoticeCensus({...audit,embeddedStandardArchives:rows.slice(0,5)},prior,actual))
 assert.throws(()=>communityNoticeCensus({...audit,embeddedStandardArchives:[...rows.slice(0,5),rows[0]]},prior,actual))
})
import * as deliveryIdentity from './delivery-identity.mjs'
test('formal product candidate stays distinct from synthetic qualification and explicitly withholds distribution',()=>{
 const base={schema:'pair-canonical-sealed-qualification/v2',scope:'local-synthetic-canonical-qualification',pairCommit:'a'.repeat(40),tree:'b'.repeat(40),releaseQualified:false}
 const accepted={schema:'pair-canonical-update-qualification-reference/v1',source:'c'.repeat(40),tree:'d'.repeat(40),run:'53123792570',job:'164504794032',receiptSha256:'e'.repeat(64),releaseQualified:false,productionActivation:false,installAuthorized:false}
 const id=deliveryIdentity.productCandidateFromVerified(base,accepted)
 assert.equal(id.schema,'pair-canonical-product-candidate/v2');assert.equal(id.scope,'community-owner-test-product-candidate');assert.equal(id.releaseQualified,false);assert.equal(id.productionActivation,false);assert.equal(id.installAuthorized,false);assert.equal(id.redistributionAuthorized,false);assert.deepEqual(id.acceptedUpdateQualification,accepted)
 assert.throws(()=>deliveryIdentity.productCandidateFromVerified({...base,releaseQualified:true},accepted))
 assert.throws(()=>deliveryIdentity.productCandidateFromVerified(base,{...accepted,receiptSha256:'stale'}))
 assert.throws(()=>deliveryIdentity.productCandidateFromVerified(base,{...accepted,installAuthorized:true}))
})
test('current accepted F receipt is distinct from the immutable historical F25 reference',()=>{
 const current=deliveryIdentity.acceptedCanonicalUpdateQualification,historical=deliveryIdentity.historicalCanonicalF25Qualification
 assert.deepEqual(current,{schema:'pair-canonical-update-qualification-reference/v1',source:'73200100c181fbee9e09da2a4bc84983938af895',tree:'a6a14e5f3bf3e15d22360a4ed0041959eee9525e',run:'53149496338',job:'164585231166',receiptSha256:'f2a691650913f7750b5a0c98a6ae666e0862b03ae9e12e773f3a2fd7943eaf6f',releaseQualified:false,productionActivation:false,installAuthorized:false})
 assert.deepEqual(historical,{schema:'pair-canonical-update-qualification-reference/v1',source:'248bd6aa265409045a7111267c9b3a7b192e5c1e',tree:'143e6b29a0a99ea93199907b898b4fe4ef52c2da',run:'53123792570',job:'164504794032',receiptSha256:'c5ced948cd0fbda5148c1247f36808ebd966f72a9c50bc2c4762fa187dc512ca',releaseQualified:false,productionActivation:false,installAuthorized:false})
 assert(Object.isFrozen(current)&&Object.isFrozen(historical))
})
import * as pinsModule from '../../scripts/pair-delivery-pins.mjs'
test('candidate admission requires actual seal identity and review HOLD, never accepts a synthetic F lock or stale seal',()=>{
 const base={schema:'pair-canonical-sealed-qualification/v2',scope:'local-synthetic-canonical-qualification',pairCommit:'a'.repeat(40),tree:'b'.repeat(40),releaseQualified:false}
 const id=deliveryIdentity.productCandidateFromVerified(base,deliveryIdentity.acceptedCanonicalUpdateQualification)
 const manifest={pair:id.pairCommit,releaseQualified:false,platformScope:'win32-x64-canonical-standard-profile-candidate',files:{'release-info/source-identity.json':{sha256:digest(JSON.stringify(id,null,2)+'\n')},'release-info/canonical-notice-review.json':{sha256:'e'.repeat(64)},'release-info/community-binary-notice-audit.json':{sha256:'f'.repeat(64)},'release-info/runtime-sbom.json':{sha256:'1'.repeat(64)},'release-info/community-notice-provenance.json':{sha256:'2'.repeat(64)}}}
 const lock={schema:2,kind:'PAIR-canonical-native-product-candidate-admission',pair:id.pairCommit,releaseQualified:false,noticeReviewSha256:'e'.repeat(64),noticeProvenanceSha256:'2'.repeat(64),verifiedAssemblyManifestSha256:'4'.repeat(64),redistributionAuthorized:false,productionActivation:false,installAuthorized:false}
 assert.doesNotThrow(()=>pinsModule.assertCanonicalProductAdmission(id,manifest,lock))
 for(const bad of [{...lock,kind:'PAIR-canonical-native-unmodified-qualification-admission'},{...lock,noticeReviewSha256:'2'.repeat(64)},{...lock,noticeProvenanceSha256:'3'.repeat(64)},{...lock,noticeProvenanceSha256:undefined},{...lock,verifiedAssemblyManifestSha256:undefined},{...lock,redistributionAuthorized:true}])assert.throws(()=>pinsModule.assertCanonicalProductAdmission(id,manifest,bad))
 assert.throws(()=>pinsModule.assertCanonicalProductAdmission(base,manifest,lock))
 assert.throws(()=>pinsModule.assertCanonicalProductAdmission(id,{...manifest,files:{}},lock))
})

import {canonicalFreshChecks,verifyFinalByteAudit} from './community-fresh-receipt.mjs'
test('schema2 exact outer receipt remains HOLD and rejects stale or distribution-qualified evidence',()=>{
 const noticeProvenance={schema:'pair-community-sealed-notice-provenance-check/v1',sourceRevision:'a'.repeat(40),
  provenanceSha256:'e'.repeat(64),rawAuditSha256:'f'.repeat(64),verifiedAssemblyManifestSha256:'4'.repeat(64),packageProjectionSha256:'1'.repeat(64),
  sourceAndTermsReviewOutstanding:true,releaseQualified:false,redistributionAuthorized:false,publicTransportAuthorized:false}

 const proof={profileSchema:2,source:'a'.repeat(40),run:'1',attempt:'1',delivery:{name:'candidate.zip',bytes:10,sha256:'b'.repeat(64)},archiveSha256:'c'.repeat(64),manifestSha256:'d'.repeat(64),nativeChecks:canonicalFreshChecks,freshDisposableDefault:true,foreignFixturePreserved:true,existingPrivateProfileMigrationQualified:false,communitySideBySideQualified:false,uninstallSelectionRefusal:true,officeFixtureOmitted:true,noticeInventory:{unresolvedPackages:0,noticeProvenance},ordinaryNoFixture:true,browserTraffic:{contexts:8,observedPages:8,sameOriginHttpRequests:12,sameOriginWsConnections:4,sameOriginMuxFrames:7,nativeHttpSendAttempts:0,nativeMuxSendAttempts:0,nativeSendAttempts:0,nonlocalHttpAttempts:0,nonlocalWsAttempts:0,serverProviderNetworkQualified:false},review:'HOLD',upgradeQualified:false,releaseQualified:false,productionActivation:false,installAuthorized:false,redistributionAuthorized:false,candidateOnly:true}
 const env={PAIR_SOURCE_SHA:proof.source,GITHUB_SHA:'9'.repeat(40),GITHUB_RUN_ID:'1',GITHUB_RUN_ATTEMPT:'1'},audit={schema:'pair-community-exact-final-byte-audit/v2',profileSchema:2,noticeProvenance,sourceRevision:proof.source,outerSha256:proof.delivery.sha256,outerBytes:10,innerSha256:proof.archiveSha256,manifestSha256:proof.manifestSha256,outerMembers:1,innerMembers:1,recursiveScannedMembers:2,recursiveExpandedBytes:10,magicCounts:{},findingCounts:{},findings:[],packageUnresolved:[],sourceAssetInventory:{'dsh-montserrat':{matchingAssets:0,matchingNotices:0,expectedNotices:1,sourceNoticePresentWhenUsed:true},'official-pinned-skill-shadcn':{matchingAssets:0,matchingNotices:0,expectedNotices:2,sourceNoticePresentWhenUsed:true}},sourceAndTermsReviewOutstanding:true,nonFileArchiveMetadataReviewOutstanding:true,publicTransportAuthorized:false,redistributionAuthorized:false,releaseQualified:false}
 const r=verifyFinalByteAudit(audit,proof,env);assert.equal(r.review,'HOLD');assert.equal(r.publicTransportAuthorized,false)
 for(const bad of [{...audit,schema:'pair-community-exact-final-byte-audit/v1'},{...audit,outerSha256:'e'.repeat(64)},{...audit,noticeProvenance:undefined},{...audit,noticeProvenance:{...noticeProvenance,provenanceSha256:'3'.repeat(64)}},{...audit,releaseQualified:true},{...audit,nonFileArchiveMetadataReviewOutstanding:false}])assert.throws(()=>verifyFinalByteAudit(bad,proof,env))
 for(const bad of [{...proof,review:'approved'},{...proof,redistributionAuthorized:true},{...proof,ordinaryNoFixture:false}])assert.throws(()=>verifyFinalByteAudit(audit,bad,env))
})
test('G uses the same native source preparation and exact extracted candidate without upload or fixture activation',()=>{
 const caller=readFileSync(new URL('../../.github/workflows/pair-win-canonical-ntfs-qualification.yml',import.meta.url),'utf8'),shared=readFileSync(new URL('../../.github/workflows/pair-win-canonical-native-job.yml',import.meta.url),'utf8'),runner=readFileSync(new URL('./community-canonical-product-candidate.mjs',import.meta.url),'utf8')
 const workflow=shared.split('      - name: Verify pinned official age and prepare canonical ciphertext after actual successful G')[0]
 assert.match(caller,/product_candidate:/);assert.match(workflow,/PAIR_G_PRODUCT_CANDIDATE/);assert.match(workflow,/community-canonical-product-candidate\.mjs/);assert.match(workflow,/canonical-windows-update-e2e\.mjs/);assert.match(caller,/permissions:\n  contents: read/);assert.match(caller,/custody_mode: none/)
 const ordinary=caller.split('  canonical-native-custody:\n')[0]
 assert.match(ordinary,/permissions:\n      contents: read[\s\S]*custody_mode: none/)
 assert.doesNotMatch(ordinary+workflow,/contents: write|secrets\.|github\.token|pull_request_target|upload-artifact|continue-on-error/i)
 assert.doesNotMatch(caller,/secrets:|secrets\.|github\.token|pull_request_target|upload-artifact|continue-on-error/i)
 assert.match(runner,/verifyCanonicalSourceBuild[\s\S]*seal-delivery\.mjs[\s\S]*pair-win-carrier-pack\.mjs[\s\S]*Expand-Archive[\s\S]*native-e2e\.mjs[\s\S]*community-final-byte-audit\.py[\s\S]*verifyFinalByteAudit/)
 assert.match(runner,/PAIR_CANONICAL_WINDOWS_UPDATE_FIXTURE,undefined/);assert.match(runner,/canonicalCandidateResult\(report,proof,identity,/);assert.match(readFileSync(new URL('./community-fresh-receipt.mjs',import.meta.url),'utf8'),/function canonicalCandidateResult[\s\S]*review:'HOLD'/)
 assert.match(runner,/'assemble'[\s\S]*const verifiedAssemblyManifestSha256=sha\(readFileSync[\s\S]*seal-delivery\.mjs[\s\S]*verifiedAssemblyManifestSha256,verifiedAssemblyManifestSha256\)/)
 assert.match(runner,/--verified-assembly-sha256[\s\S]*pair-runtime-win-archive\.py[\s\S]*native-e2e\.mjs/)
 const native=readFileSync(new URL('./native-e2e.mjs',import.meta.url),'utf8');assert.match(native,/installedBase=join\(localAppData,canonical\?'PAIR':'PAIR-C'\)/);assert.match(native,/existingPrivateProfileMigrationQualified:false,communitySideBySideQualified:false/);assert.match(native,/canonical\?'PAIR-Windows-one-click-carrier':'PAIR-Community-Windows-one-click-carrier'/)
})

test('G actual browser binding aborts native HTTP sends, observes actual mux sends and refuses nonlocal WS before connection',async()=>{
 const {createCanonicalGTrafficObservation,assertCanonicalGTraffic}=await import('./community-native-browser-observer.mjs')
 const {EventEmitter}=await import('node:events'),traffic=createCanonicalGTrafficObservation(),origin='http://127.0.0.1:12345'
 let route,matchWs,routeWs
 const ctx={route:async(pattern,fn)=>{assert.equal(pattern,'**/*');route=fn},routeWebSocket:async(match,fn)=>{matchWs=match;routeWs=fn}}
 const observe=await traffic.bindContext(ctx,origin),page=new EventEmitter();observe(page)
 let aborted=0,continued=0,closed=0
 const request=url=>route({request:()=>({url:()=>url}),abort:()=>++aborted,continue:()=>++continued})
 request(origin+'/api/session/list');request(origin+'/api/session/prompt');request(origin+'/api/session/submitText');request('https://example.invalid/x')
 assert.equal(continued,1);assert.equal(aborted,3)
 assert(matchWs(new URL('wss://example.invalid/x')));assert.equal(matchWs(new URL('ws://127.0.0.1:12345/api/remote.mux')),false);routeWs({close:()=>++closed});assert.equal(closed,1)
 const ws=new EventEmitter();ws.url=()=>origin.replace('http:','ws:')+'/api/remote.mux';page.emit('websocket',ws)
 ws.emit('framesent',{payload:JSON.stringify({endpoint:'session/list'})});ws.emit('framesent',{payload:JSON.stringify({endpoint:'session/prompt'})});ws.emit('framesent',{payload:JSON.stringify({method:'session/submitText'})})
 // Same-origin unrelated JSON sockets cannot supply the native RPC coverage,
 // but known attempted native send names remain counted on those sockets.
 const unrelated=new EventEmitter();unrelated.url=()=>origin.replace('http:','ws:')+'/mux';page.emit('websocket',unrelated)
 unrelated.emit('framesent',{payload:JSON.stringify({endpoint:'session/list'})});unrelated.emit('framesent',{payload:JSON.stringify({endpoint:'session/prompt'})})
 const proof=traffic.snapshot();assert.equal(proof.contexts,1);assert.equal(proof.observedPages,1);assert.equal(proof.sameOriginWsConnections,1);assert.equal(proof.sameOriginMuxFrames,3);assert.equal(proof.nativeHttpSendAttempts,2);assert.equal(proof.nativeMuxSendAttempts,3);assert.equal(proof.nativeSendAttempts,5);assert.equal(proof.nonlocalHttpAttempts,1);assert.equal(proof.nonlocalWsAttempts,1)
 assert.throws(()=>traffic.check());assert.throws(()=>assertCanonicalGTraffic(proof))
 const measured={contexts:8,observedPages:8,sameOriginHttpRequests:12,sameOriginWsConnections:4,sameOriginMuxFrames:7,nativeHttpSendAttempts:0,nativeMuxSendAttempts:0,nativeSendAttempts:0,nonlocalHttpAttempts:0,nonlocalWsAttempts:0,serverProviderNetworkQualified:false}
 assert.doesNotThrow(()=>assertCanonicalGTraffic(measured));for(const bad of [{...measured,contexts:0},{...measured,sameOriginMuxFrames:0},{...measured,nativeMuxSendAttempts:1},{...measured,nonlocalWsAttempts:1},{...measured,serverProviderNetworkQualified:true}])assert.throws(()=>assertCanonicalGTraffic(bad))
})

test('unrelated same-origin WebSockets alone cannot satisfy measured native mux coverage',async()=>{
 const {createCanonicalGTrafficObservation,assertCanonicalGTraffic}=await import('./community-native-browser-observer.mjs'),{EventEmitter}=await import('node:events'),traffic=createCanonicalGTrafficObservation(),origin='http://127.0.0.1:23456'
 for(let i=0;i<8;i++){let route;const ctx={route:async(_,fn)=>{route=fn},routeWebSocket:async()=>{}};const watch=await traffic.bindContext(ctx,origin),page=new EventEmitter();watch(page);route({request:()=>({url:()=>origin+'/api/session/list'}),continue:()=>{},abort:()=>assert.fail('unexpected abort')});const ws=new EventEmitter();ws.url=()=>origin.replace('http:','ws:')+'/api/remote.mux-unrelated';page.emit('websocket',ws);ws.emit('framesent',{payload:JSON.stringify({method:'session/list'})})}
 const proof=traffic.snapshot();assert.equal(proof.contexts,8);assert.equal(proof.sameOriginWsConnections,0);assert.equal(proof.sameOriginMuxFrames,0);assert.equal(proof.nativeSendAttempts,0);assert.throws(()=>assertCanonicalGTraffic(proof),/Incomplete actual G browser transport observation/)
})

test('native Models failure identifies the exact existing gate without leaking Playwright error data',async()=>{
 const {observeNativeModels}=await import('./native-models-observer.mjs')
 const closedStage=[],visibilities=new Set(['settings-trigger','settings-modal','models-nav','copilot-row'])
 const privateError=Object.assign(Error('synthetic credential or path must never be reported'),{name:'TimeoutError'})
 const locator=key=>({
  first(){return this},last(){return this},filter({hasText}){return locator(hasText.source.startsWith('Preview')?'preview':'welcome')},
  getByRole(role,{name}){return locator(String(name).includes('Azure OpenAI')?'azure-row':String(name).includes('GitHub Copilot')?'copilot-row':'dismiss')},
  locator(selector){return locator(selector.includes('shared-flow')?'azure-shared-flow':'azure-route')},
  async isVisible(){return visibilities.has(key)},
  async waitFor(){if(key==='azure-row')throw privateError},
  async click(){}
 })
 const page={
  async goto(){},
  getByRole(role,{name}={}){return locator(role==='dialog'?'dialog':role==='menuitem'?'settings-menu':String(name).includes('Account menu')?'settings-trigger':'models-nav')},
  locator(selector){return locator(selector.includes('settings')?'settings-modal':'composer')}
 }
 let failure
 await assert.rejects(observeNativeModels(page,'http://127.0.0.1:1/',()=>{assert.fail('failed gate cannot check')},{onStep:x=>closedStage.push(x),onFailure:x=>{failure=x}}),e=>e===privateError)
 assert.deepEqual(closedStage,['navigation','preview','welcome','settings-trigger','settings-menu','models-nav','azure-row'])
 assert.equal(failure.step,'azure-row');assert.equal(failure.code,'timeout');assert(Number.isSafeInteger(failure.elapsedMs));assert(Number.isSafeInteger(failure.stepElapsedMs))
 assert.equal(failure.visible.azureRow,false);assert.equal(failure.visible.copilotRow,true);assert.equal(failure.visible.settingsModal,true)
 assert(!JSON.stringify(failure).includes(privateError.message));assert(Object.values(failure.visible).every(v=>v===true||v===false||v===null))
})
