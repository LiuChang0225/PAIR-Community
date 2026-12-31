import {test} from 'node:test'
import assert from 'node:assert/strict'
import {generateKeyPairSync,createHash,sign} from 'node:crypto'
import {authenticatePublisherPredecessor,observeUpdateChannel,planReleaseUpdate} from './release-contract.mjs'
const hash=b=>createHash('sha256').update(b).digest('hex')
const h=n=>hash(String(n))
const rev='a'.repeat(40), nowMs=1_800_000_000_000
const {privateKey,publicKey}=generateKeyPairSync('ed25519')
const spki=publicKey.export({format:'der',type:'spki'}),keyId=hash(spki)
const scope={productId:'pair-private-fixture',channel:'enterprise-test',platform:'win32',arch:'x64'}
const trust={...scope,publisherSpki:spki.toString('base64')}
const artifact=(n,format)=>({sha256:h(n+'archive'),bytes:1234,format})
const host={id:'pair-host',version:'0.4.0-rc.3',abi:'dsh-0.4-rc1',dataSchema:'profile-v1',sourceRevision:rev,manifestSha256:h('host manifest'),artifact:artifact('host','windows-full-zip')}
const plugin=(name,v,n,deps=[])=>({id:name,version:v,sourceRevision:rev,manifestSha256:h(n+'manifest'),artifact:artifact(n,'cordis-tgz'),hostVersions:[host.version],hostAbi:host.abi,dependencies:deps})
const p1=plugin('@pair/llm-provider-canonical','0.4.0-alpha.17','provider17')
const p2=plugin('@pair/skill-center','0.4.0-rc.1-pair.4','skill4')
const p3=plugin('@pair/kb-lite','0.1.0-rc.3','kb3')
const oldReleaseSha256=h('installed release'),installed={...scope,sequence:11,releaseSha256:oldReleaseSha256,releaseVersion:'0.4.0-rc.3',host,components:[p1,p2,p3]}
const highWater={...scope,sequence:11,channelSha256:h('installed channel'),releaseSha256:oldReleaseSha256}
const p2New=plugin(p2.id,'0.4.0-rc.1-pair.5','skill5')
const target={schema:'pair-update-release/v1',...scope,sequence:12,releaseVersion:'0.4.0-rc.3',allowedFrom:[{sequence:11,releaseSha256:oldReleaseSha256}],host,components:[p1,p2New,p3],notes:'Skill Center fixture update'}
const envelope=(body,key=privateKey,id=keyId)=>{const payload=Buffer.isBuffer(body)?body:Buffer.from(JSON.stringify(body));return Buffer.from(JSON.stringify({keyId:id,payload:payload.toString('base64'),signature:sign(null,payload,key).toString('base64')}))}
const pair=(release=target,channelPatch={})=>{const releaseEnvelope=envelope(release);const channelEnvelope=envelope({schema:'pair-update-channel/v1',...scope,sequence:12,issuedAt:nowMs-1000,expiresAt:nowMs+60_000,release:{sha256:hash(releaseEnvelope),bytes:releaseEnvelope.length},...channelPatch});return {releaseEnvelope,channelEnvelope}}
const inputs=(payload=pair(),patch={})=>({...payload,trust,installed,highWater,nowMs,...patch})
const fail=(fn,code)=>assert.throws(fn,{code})
test('exact signed feed selects only changed standard package; unchanged host and two plugins stay pinned',()=>{
 const plan=planReleaseUpdate(inputs())
 assert.equal(plan.kind,'plugin-update');assert.equal(plan.releaseSha256,hash(pair().releaseEnvelope));assert.deepEqual(plan.downloads.map(x=>x.id),[p2.id]);assert.deepEqual(plan.unchanged.map(x=>x.id),[host.id,p1.id,p3.id]);assert.equal(plan.downloads[0].artifact.sha256,p2New.artifact.sha256);assert.equal(plan.downloads[0].artifact.bytes,1234);assert.equal(plan.downloads[0].objectPath,`objects/sha256/${p2New.artifact.sha256}.tgz`);assert.equal(plan.proposedHighWater.sequence,12);assert.equal(plan.installAuthorized,false);assert.equal(plan.activationAuthorized,false);assert.equal(plan.artifactBytesVerified,false);assert(Object.isFrozen(plan)&&Object.isFrozen(plan.downloads[0].artifact));assert.equal(highWater.sequence,11)
})
test('missing or mixed release envelope is not eligible',()=>{
 const p=pair();fail(()=>planReleaseUpdate(inputs({...p,releaseEnvelope:undefined})),'PAIR_UPDATE_INCOMPLETE');fail(()=>planReleaseUpdate(inputs({...p,releaseEnvelope:pair({...target,notes:'another immutable release'}).releaseEnvelope})),'PAIR_UPDATE_RELEASE_PIN')
})
test('signature tampering and untrusted publisher are rejected',()=>{
 const p=pair(), e=JSON.parse(p.channelEnvelope);e.payload=Buffer.from(JSON.stringify({...JSON.parse(Buffer.from(e.payload,'base64')),sequence:13})).toString('base64');fail(()=>planReleaseUpdate(inputs({...p,channelEnvelope:Buffer.from(JSON.stringify(e))})),'PAIR_UPDATE_SIGNATURE');const rogue=generateKeyPairSync('ed25519');fail(()=>planReleaseUpdate(inputs({...p,channelEnvelope:envelope(JSON.parse(Buffer.from(JSON.parse(p.channelEnvelope).payload,'base64')),rogue.privateKey)})),'PAIR_UPDATE_SIGNATURE')
})
test('signed wrong product, channel, platform or architecture does not become eligible',()=>{
 for(const bad of [{productId:'pair-community-fixture'},{channel:'public'},{platform:'darwin'},{arch:'arm64'}]){fail(()=>planReleaseUpdate(inputs(pair(target,bad))),'PAIR_UPDATE_SCOPE');fail(()=>planReleaseUpdate(inputs(pair({...target,...bad}))),'PAIR_UPDATE_SCOPE')}
})
test('observed sequence never regresses; same sequence retry pins exact envelope and release',()=>{
 const p=pair(), seen=planReleaseUpdate(inputs(p)).proposedHighWater;assert.equal(planReleaseUpdate(inputs(p,{highWater:seen})).kind,'plugin-update');fail(()=>planReleaseUpdate(inputs(pair(target,{sequence:11}),{highWater:seen})),'PAIR_UPDATE_ROLLBACK');fail(()=>planReleaseUpdate(inputs(pair({...target,notes:'changed at same sequence'}),{highWater:seen})),'PAIR_UPDATE_EQUIVOCATION')
})
test('expired/future feed or source pin not explicitly compatible stops planning',()=>{
 fail(()=>planReleaseUpdate(inputs(pair(target,{issuedAt:nowMs-60_000,expiresAt:nowMs-1}))),'PAIR_UPDATE_TIME');fail(()=>planReleaseUpdate(inputs(pair(target,{issuedAt:nowMs+1}))),'PAIR_UPDATE_TIME');fail(()=>planReleaseUpdate(inputs(pair({...target,allowedFrom:[{sequence:11,releaseSha256:h('other source')}]}))),'PAIR_UPDATE_SOURCE')
})
test('valid multi-component update selects both changed pins and checks exact dependency closure',()=>{
 const p1New=plugin(p1.id,'0.4.0-alpha.18','provider18'), p3New=plugin(p3.id,'0.1.0-rc.4','kb4',[{id:p1New.id,version:p1New.version,manifestSha256:p1New.manifestSha256}]);const plan=planReleaseUpdate(inputs(pair({...target,components:[p1New,p2,p3New]})));assert.deepEqual(plan.downloads.map(x=>x.id),[p1.id,p3.id]);fail(()=>planReleaseUpdate(inputs(pair({...target,components:[p1,p2,p3New]}))),'PAIR_UPDATE_COMPATIBILITY')
})
test('host upgrade selects full host artifact and refuses a plugin not qualified for target ABI/version',()=>{
 const updatedHost={...host,version:'0.4.0-rc.4',sourceRevision:'b'.repeat(40),manifestSha256:h('new host manifest'),artifact:artifact('new host','windows-full-zip')}, all=target.components.map(p=>({...p,hostVersions:[host.version,updatedHost.version]}));fail(()=>planReleaseUpdate(inputs(pair({...target,releaseVersion:'0.4.0-rc.4',host:updatedHost}))),'PAIR_UPDATE_COMPATIBILITY');const installedCompat={...installed,components:installed.components.map(p=>({...p,hostVersions:[host.version,updatedHost.version]}))};const plan=planReleaseUpdate(inputs(pair({...target,releaseVersion:'0.4.0-rc.4',host:updatedHost,components:all}),{installed:installedCompat}));assert.equal(plan.kind,'host-update');assert.equal(plan.downloads[0].id,'pair-host');assert.equal(plan.downloads[0].artifact.format,'windows-full-zip');assert.equal(plan.downloads[0].objectPath,`objects/sha256/${updatedHost.artifact.sha256}.zip`)
})
test('no removing owned components, no same-version changed identity, no lower versions',()=>{
 fail(()=>planReleaseUpdate(inputs(pair({...target,components:[p1,p2New]}))),'PAIR_UPDATE_COMPONENT_SET');fail(()=>planReleaseUpdate(inputs(pair({...target,components:[{...p1,artifact:artifact('changed same version','cordis-tgz')},p2New,p3]}))),'PAIR_UPDATE_VERSION');fail(()=>planReleaseUpdate(inputs(pair({...target,components:[p1,plugin(p2.id,'0.4.0-rc.1-pair.3','older'),p3]}))),'PAIR_UPDATE_VERSION')
})
test('malformed duplicate JSON keys, unknown fields, traversal-like component IDs and noncanonical signatures fail',()=>{
 const p=pair(), ch=JSON.parse(Buffer.from(JSON.parse(p.channelEnvelope).payload,'base64'));const duplicate=Buffer.from(JSON.stringify(ch).replace('"sequence":12','"sequence":11,"sequence":12'));fail(()=>planReleaseUpdate(inputs({...p,channelEnvelope:envelope(duplicate)})),'PAIR_UPDATE_PARSE');fail(()=>planReleaseUpdate(inputs(pair({...target,extra:'no'}))),'PAIR_UPDATE_SCHEMA');fail(()=>planReleaseUpdate(inputs(pair({...target,components:[p1,p2New,{...p3,id:'@pair/../kb'}]}))),'PAIR_UPDATE_SCHEMA');const e=JSON.parse(p.channelEnvelope);e.signature+='\n';fail(()=>planReleaseUpdate(inputs({...p,channelEnvelope:Buffer.from(JSON.stringify(e))})),'PAIR_UPDATE_PARSE')
})

test('observe newer signed channel before hydration; incomplete release leaves proposed exact high-water, later stale feed refused',()=>{
 const p=pair(),observed=observeUpdateChannel(inputs(p));assert.equal(observed.releaseObjectPath,`objects/sha256/${hash(p.releaseEnvelope)}.json`);assert.equal(observed.releaseBytes,p.releaseEnvelope.length);assert.equal(observed.installAuthorized,false);assert(Object.isFrozen(observed.proposedHighWater));fail(()=>planReleaseUpdate(inputs({...p,releaseEnvelope:undefined},{highWater:observed.proposedHighWater})),'PAIR_UPDATE_INCOMPLETE');fail(()=>observeUpdateChannel(inputs(pair(target,{sequence:11}),{highWater:observed.proposedHighWater})),'PAIR_UPDATE_ROLLBACK');fail(()=>observeUpdateChannel(inputs(pair(target,{expiresAt:nowMs+120_000}),{highWater:observed.proposedHighWater})),'PAIR_UPDATE_EQUIVOCATION');assert.equal(planReleaseUpdate(inputs(p,{highWater:observed.proposedHighWater})).kind,'plugin-update')
})
test('no trust in source-supplied key, unsupported scopes or absent/foreign persisted state',()=>{
 const p=pair(),e=JSON.parse(p.channelEnvelope);e.keyId=h('unknown');fail(()=>observeUpdateChannel(inputs({...p,channelEnvelope:Buffer.from(JSON.stringify(e))})),'PAIR_UPDATE_TRUST');fail(()=>observeUpdateChannel(inputs(p,{highWater:undefined})),'PAIR_UPDATE_STATE');fail(()=>observeUpdateChannel(inputs(p,{highWater:{...highWater,sequence:10}})),'PAIR_UPDATE_STATE');fail(()=>observeUpdateChannel(inputs(p,{highWater:{...highWater,productId:'another'}})),'PAIR_UPDATE_SCOPE');fail(()=>observeUpdateChannel(inputs(p,{trust:{...trust,platform:'darwin'}})),'PAIR_UPDATE_TRUST')
})
test('existing signed release is current; newer metadata-only feed preserves every artifact pin',()=>{
 const oldBody={...target,sequence:11,allowedFrom:[{sequence:10,releaseSha256:h('bootstrap10')}],components:[p1,p2,p3]};const p=pair(oldBody,{sequence:11}), sha=hash(p.releaseEnvelope), previous={...installed,releaseSha256:sha}, seen={...highWater,releaseSha256:sha,channelSha256:hash(p.channelEnvelope)};assert.equal(planReleaseUpdate(inputs(p,{installed:previous,highWater:seen})).kind,'current');const plan=planReleaseUpdate(inputs(pair({...target,components:[p1,p2,p3]})));assert.equal(plan.kind,'metadata-only');assert.equal(plan.downloads.length,0);assert.equal(plan.unchanged.length,4);assert.equal(plan.activationAuthorized,false)
})
test('malformed deep JSON envelope fails with bounded redacted parse error',()=>{
 const deep=Buffer.from('{"extra":'+'['.repeat(50000)+'0'+']'.repeat(50000)+'}');fail(()=>observeUpdateChannel(inputs({...pair(),channelEnvelope:deep})),'PAIR_UPDATE_PARSE')
})
test('dependency cycles, artifact path injection and incompatible activation metadata are refused',()=>{
 const a=plugin(p1.id,'0.4.0-alpha.18','p18',[{id:p3.id,version:'0.1.0-rc.4',manifestSha256:h('kb4manifest')}]), b=plugin(p3.id,'0.1.0-rc.4','kb4',[{id:p1.id,version:a.version,manifestSha256:a.manifestSha256}]);fail(()=>planReleaseUpdate(inputs(pair({...target,components:[a,p2,b]}))),'PAIR_UPDATE_COMPATIBILITY');fail(()=>planReleaseUpdate(inputs(pair({...target,components:[p1,{...p2New,artifact:{...p2New.artifact,path:'../arbitrary.zip'}},p3]}))),'PAIR_UPDATE_SCHEMA');const plan=planReleaseUpdate(inputs(pair({...target,releaseVersion:'0.4.0-rc.4',host:{...host,version:'0.4.0-rc.4',dataSchema:'profile-v2',manifestSha256:h('host4'),artifact:artifact('host4','windows-full-zip')},components:target.components.map(p=>({...p,version:p.version===p1.version?'0.4.0-alpha.18':p.version===p3.version?'0.1.0-rc.4':'0.4.0-rc.1-pair.5',artifact:artifact(p.id+'v2','cordis-tgz'),manifestSha256:h(p.id+'v2manifest'),hostVersions:['0.4.0-rc.4']}))})));assert.equal(plan.hostDataSchemaChanged,true);assert.equal(plan.activationAuthorized,false)
})

test('authenticated historical issue time is provenance only, never current eligibility',()=>{
 const issuedAt=nowMs-60_000,expired=pair(target,{issuedAt,expiresAt:nowMs-1})
 const seen=observeUpdateChannel(inputs(expired,{nowMs:issuedAt})).proposedHighWater
 const historical=authenticatePublisherPredecessor(inputs(expired,{highWater:seen}))
 assert.deepEqual(historical,{predecessorHighWater:seen,issuedAt,clientEligible:false,installAuthorized:false,activationAuthorized:false})
 fail(()=>observeUpdateChannel(inputs(expired,{highWater:seen})),'PAIR_UPDATE_TIME')
 fail(()=>planReleaseUpdate(inputs(expired,{highWater:seen})),'PAIR_UPDATE_TIME')
 fail(()=>authenticatePublisherPredecessor(inputs(expired,{highWater:{...seen,sequence:13}})),'PAIR_UPDATE_ROLLBACK')
 fail(()=>authenticatePublisherPredecessor(inputs(expired,{highWater:{...seen,channelSha256:h('changed')}})),'PAIR_UPDATE_EQUIVOCATION')
 fail(()=>authenticatePublisherPredecessor(inputs(pair(target,{issuedAt:nowMs+1}))), 'PAIR_UPDATE_TIME')
 const bad=JSON.parse(expired.channelEnvelope);bad.payload=Buffer.from(JSON.stringify({...JSON.parse(Buffer.from(bad.payload,'base64')),issuedAt:issuedAt-1})).toString('base64')
 fail(()=>authenticatePublisherPredecessor(inputs({...expired,channelEnvelope:Buffer.from(JSON.stringify(bad))},{highWater:seen})),'PAIR_UPDATE_SIGNATURE')
 const other=generateKeyPairSync('ed25519'),payload=JSON.parse(Buffer.from(JSON.parse(expired.channelEnvelope).payload,'base64'))
 fail(()=>authenticatePublisherPredecessor(inputs({...expired,channelEnvelope:envelope(payload,other.privateKey)},{highWater:seen})),'PAIR_UPDATE_SIGNATURE')
})

test('current installed display preference admits only exact native welcome and EN/ZH, never stopped authority',async()=>{
 const {assertCanonicalInstalledPreferencePatches,assertCanonicalQualificationProfilePatches}=await import('../../apps/pair-web/canonical-source-profile.mjs')
 const welcome={id:'ui-settings-general',name:'@deepseek-ai/dsh-client-ui-settings-general',config:{welcomeNoticeVersion:'2026-09-28.1'}}
 const locale=preference=>({id:'locale',name:'@deepseek-ai/dsh-client-locale',config:{preference}})
 for(const preference of ['en','zh']){
  const rows=[welcome,locale(preference)];assert.doesNotThrow(()=>assertCanonicalInstalledPreferencePatches(rows))
  assert.throws(()=>assertCanonicalQualificationProfilePatches(rows))
 }
 assert.doesNotThrow(()=>assertCanonicalInstalledPreferencePatches([welcome]))
 for(const rows of [[],[locale('en')],[welcome,locale('ja')],[welcome,{...locale('en'),disabled:false}],[welcome,{...locale('en'),insert:[]}],[welcome,{...locale('en'),config:{preference:'en',extra:true}}],[welcome,locale('en'),locale('zh')],[{...welcome,config:{...welcome.config,extra:true}}],[welcome,{...locale('en'),name:'@wrong/locale'}]])assert.throws(()=>assertCanonicalInstalledPreferencePatches(rows))
})
