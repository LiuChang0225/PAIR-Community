import {test} from 'node:test'
import assert from 'node:assert/strict'
import {createHash,generateKeyPairSync,sign} from 'node:crypto'
import {mkdirSync,mkdtempSync,rmSync,writeFileSync,readFileSync,existsSync,realpathSync,readdirSync,symlinkSync,linkSync,renameSync,openSync,closeSync,fsyncSync} from 'node:fs'
import {join} from 'node:path'
import {fixtureArchive} from '../../tests/fixtures/standard-roster-tar.mjs'
import {standardSeedOrder,modelsSeedOrder} from '../../apps/pair-web/standard-profile-seeds.mjs'
import {standardArchiveMemberRosterBytes} from '../../apps/pair-web/standard-archive-roster.mjs'
import {publishLocalPluginRelease,observeLocalPluginChannel,verifyLocalPluginObjects,stageLocalPluginObjects} from './local-source.mjs'
const sha=b=>createHash('sha256').update(b).digest('hex'),h=s=>sha(s),rev='a'.repeat(40),nowMs=1800000000000
const scope={productId:'pair-private-synthetic',channel:'test',platform:'win32',arch:'x64'}
const keys=generateKeyPairSync('ed25519'),spki=keys.publicKey.export({format:'der',type:'spki'}),trust={...scope,publisherSpki:spki.toString('base64')}
const signPayload=b=>sign(null,b,keys.privateKey),envelope=o=>{const b=Buffer.from(JSON.stringify(o));return Buffer.from(JSON.stringify({keyId:sha(spki),payload:b.toString('base64'),signature:signPayload(b).toString('base64')}))}
const fixtureRoot=realpathSync(process.env.PAIR_M0B_FIXTURE_ROOT)
const host={id:'pair-host',version:'0.4.0-rc.3',abi:'fixture-abi',dataSchema:'fixture-profile',sourceRevision:rev,manifestSha256:h('synthetic existing qualified host manifest'),artifact:{format:'windows-full-zip',bytes:1,sha256:h('synthetic unchanged host outer bytes not staged')}}
const oldReleaseSha256=h('synthetic old release')
const fixture=(t,{canonical=false,ordinarySix=false}={})=>{
 canonical=canonical||ordinarySix
 const selectedScope=canonical&&!ordinarySix?{productId:'pair-canonical-mac-qualification',channel:'canonical-native-source',platform:'darwin',arch:'arm64'}:scope
 const selectedTrust={...selectedScope,publisherSpki:trust.publisherSpki}
 const selectedHost=canonical&&!ordinarySix?{...host,artifact:{...host.artifact,format:'macos-source-fixture'}}:host
 const order=canonical?modelsSeedOrder:standardSeedOrder,platform=selectedScope.platform+'-'+selectedScope.arch,schema=canonical?2:1
 const root=mkdtempSync(join(fixtureRoot,'m0b-'));t.after(()=>rmSync(root,{recursive:true,force:true}));const sourceRoot=join(root,'producer'),publisherRoot=join(root,'publisher'),stateRoot=join(root,'state');mkdirSync(sourceRoot);mkdirSync(publisherRoot);mkdirSync(stateRoot);mkdirSync(join(sourceRoot,'pair-standard-seeds'))
 const files={},record=(rel,b)=>{writeFileSync(join(sourceRoot,rel),b);files[rel]={size:b.length,sha256:sha(b)}}
 const packages=[],components=[],previous=[];for(const [i,id] of order.entries()){
  const oldVersion='0.1.0',version=i===1||i===4||canonical&&i===2?'0.1.1':oldVersion;const old=fixtureArchive(id,oldVersion),bytes=fixtureArchive(id,version)
  const archive=`pair-standard-seeds/${i}.tgz`,memberRoster=`pair-standard-seeds/${i}.members.json`,roster=standardArchiveMemberRosterBytes({archiveBytes:bytes,expectedName:id,expectedVersion:version,expectedArchiveSha256:sha(bytes)});record(archive,bytes);record(memberRoster,roster)
  const oldRoster=standardArchiveMemberRosterBytes({archiveBytes:old,expectedName:id,expectedVersion:oldVersion,expectedArchiveSha256:sha(old)}),descriptor=(v,a,r)=>({id,version:v,sourceRevision:rev,manifestSha256:sha(r),artifact:{format:'cordis-tgz',sha256:sha(a),bytes:a.length},hostVersions:[selectedHost.version],hostAbi:selectedHost.abi,dependencies:[]})
  packages.push({name:id,version,archive,sha256:sha(bytes),bytes:bytes.length,platforms:[platform],memberRoster,memberRosterSha256:sha(roster),memberCount:JSON.parse(roster).memberCount});components.push(descriptor(version,bytes,roster));previous.push(descriptor(oldVersion,old,oldRoster))
 }
 let modelsPair
 if(canonical){
  const bind=(rows,consumer,provider)=>{const p=rows.find(x=>x.id===provider);rows.find(x=>x.id===consumer).dependencies.push({id:p.id,version:p.version,manifestSha256:p.manifestSha256})}
  for(const rows of [components,previous]){bind(rows,order.at(-1),order[0]);bind(rows,'@pair/kb-lite','@pair/document-processing')}
  // The current KB/document native contract changes together in this fixture.
  // A new document identity must not leave a stale dependent KB signed row.
  const kb=components.find(x=>x.id==='@pair/kb-lite'),oldKb=previous.find(x=>x.id===kb.id)
  assert.notEqual(kb.version,oldKb.version)
  const back=packages[0],front=packages.at(-1)
  modelsPair={version:back.version,backend:back.name,backendSha256:back.sha256,ui:front.name,uiSha256:front.sha256,uiMemberRosterSha256:front.memberRosterSha256,uiMemberCount:front.memberCount,wireSha256:{azureSetup:h('synthetic azure wire'),providerAccount:h('synthetic account wire')}}
 }
 const catalogPath='pair-standard-seeds/catalog.json',catalog={schema,cohort:'synthetic-fixture',packages,...modelsPair?{modelsPair}:{}};record(catalogPath,Buffer.from(JSON.stringify(catalog)))
 const seal=Buffer.from(JSON.stringify({pair:rev,platform:selectedScope.platform,arch:selectedScope.arch,node:'24.22.3',...(canonical?{releaseQualified:false,productionActivation:false}:{}),files,profileStandardBundles:{schema,catalog:catalogPath,catalogSha256:files[catalogPath].sha256,packages,...modelsPair?{modelsPair}:{}}}));writeFileSync(join(sourceRoot,'pair-runtime-prototype.json'),seal)
 const release={schema:'pair-update-release/v1',...selectedScope,sequence:12,releaseVersion:selectedHost.version,allowedFrom:[{sequence:11,releaseSha256:oldReleaseSha256}],host:selectedHost,components,notes:'Synthetic updates only'}
 const installed={...selectedScope,sequence:11,releaseSha256:oldReleaseSha256,releaseVersion:selectedHost.version,host:selectedHost,components:previous},highWater={...selectedScope,sequence:11,channelSha256:h('previous feed'),releaseSha256:oldReleaseSha256},statePath=join(stateRoot,'high-water.json'),oldWorking=join(stateRoot,'current.json');writeFileSync(statePath,JSON.stringify(highWater));writeFileSync(oldWorking,JSON.stringify(installed));const oldWorkingBytes=readFileSync(oldWorking)
 const publish=overrides=>publishLocalPluginRelease({publisherRoot,catalogRoot:sourceRoot,catalogManifestSha256:sha(seal),release,trust:selectedTrust,installed,highWater,nowMs,issuedAt:nowMs-1000,expiresAt:nowMs+60000,signPayload,expectedCurrentChannelSha256:null,...overrides})
 const readState=()=>JSON.parse(readFileSync(statePath)),observe=()=>observeLocalPluginChannel({sourceRoot:publisherRoot,trust:selectedTrust,installed,highWater:readState(),nowMs}),commit=o=>{const tmp=statePath+'.next';const fd=openSync(tmp,'wx');try{writeFileSync(fd,JSON.stringify(o.proposedHighWater));fsyncSync(fd)}finally{closeSync(fd)}renameSync(tmp,statePath)},verify=overrides=>verifyLocalPluginObjects({sourceRoot:publisherRoot,trust:selectedTrust,installed,highWater:readState(),nowMs,...overrides})
 const channelPath=join(publisherRoot,'channel.json'),obj=(sha256,ext='tgz')=>join(publisherRoot,'objects','sha256',`${sha256}.${ext}`)
 return {root,sourceRoot,publisherRoot,release,installed,highWater,packages,components,seal,publish,observe,commit,verify,channelPath,obj,oldWorking,oldWorkingBytes,readState}
}
const fail=(fn,code)=>assert.throws(fn,{code})
test('publish exact synthetic five component catalog but only changed two objects; verified local bytes require observed persisted high-water',t=>{
 const f=fixture(t),r=f.publish();assert.equal(r.kind,'plugin-update');assert.equal(r.objects.length,3);assert.equal(readFileSync(f.channelPath).length,r.channelBytes);assert.equal(sha(readFileSync(f.channelPath)),r.channelSha256);assert.equal(readdirSync(join(f.publisherRoot,'objects','sha256')).length,3);assert.equal(existsSync(f.obj(host.artifact.sha256,'zip')),false);fail(()=>f.verify(),'PAIR_UPDATE_HIGHWATER_REQUIRED');const observed=f.observe();assert.equal(observed.sequence,12);f.commit(observed);const v=f.verify();assert.deepEqual(v.verifiedChanged.map(x=>x.id),[standardSeedOrder[1],standardSeedOrder[4]]);assert.equal(v.changedArtifactBytesVerified,true);assert.equal(v.unchangedInstalledBytesVerified,false);assert.equal(v.nativeReady,false);assert.equal(v.activationAuthorized,false);assert.deepEqual(readFileSync(f.oldWorking),f.oldWorkingBytes)
})
test('absent newest release / changed artifact during sync refuses without rolling back trusted observed sequence',t=>{
 const f=fixture(t),r=f.publish(),o=f.observe();f.commit(o);const rel=f.obj(r.releaseSha256,'json'),bytes=readFileSync(rel);rmSync(rel);fail(()=>f.verify(),'PAIR_UPDATE_LOCAL_INCOMPLETE');writeFileSync(rel,bytes);const changed=f.obj(f.components[1].artifact.sha256);rmSync(changed);fail(()=>f.verify(),'PAIR_UPDATE_LOCAL_INCOMPLETE');assert.equal(f.readState().sequence,12);assert.deepEqual(readFileSync(f.oldWorking),f.oldWorkingBytes)
})
test('same immutable object path cannot be overwritten with wrong bytes; publication error keeps existing channel',t=>{
 const f=fixture(t),r=f.publish(),prior=readFileSync(f.channelPath);writeFileSync(f.obj(f.components[1].artifact.sha256),'bad bytes');fail(()=>f.publish({expectedCurrentChannelSha256:r.channelSha256}),'PAIR_UPDATE_LOCAL_PIN');assert.deepEqual(readFileSync(f.channelPath),prior);assert.equal(readFileSync(f.obj(f.components[1].artifact.sha256),'utf8'),'bad bytes')
})
test('source catalog pin, actual archive tamper, claimed roster and foreign component all refuse before signing/publication',t=>{
 const f=fixture(t);fail(()=>f.publish({catalogManifestSha256:h('fake')}),'PAIR_UPDATE_LOCAL_PIN');fail(()=>f.publish({release:{...f.release,components:f.components.map((p,i)=>i===1?{...p,manifestSha256:h('fake roster')}:p)}}),'PAIR_UPDATE_CATALOG');writeFileSync(join(f.sourceRoot,f.packages[1].archive),'bad bytes');fail(()=>f.publish(),'PAIR_UPDATE_CATALOG');assert.equal(existsSync(f.channelPath),false)
})
test('foreign standard name and omitted catalog identity fail before publisher is called',t=>{
 const f=fixture(t);let signed=0;fail(()=>f.publish({release:{...f.release,components:f.components.map((p,i)=>i===1?{...p,id:'@pair/unknown'}:p)},signPayload:b=>{signed++;return signPayload(b)}}),'PAIR_UPDATE_CATALOG');assert.equal(signed,0);assert.equal(existsSync(f.channelPath),false)
})
test('wrong bytes even when signed exact digest are rejected by reused native archive roster and official identity',t=>{
 const f=fixture(t);const r=f.publish(),valid=f.observe();const bad=Buffer.from('not a Cordis archive'),p={...f.components[1],artifact:{...f.components[1].artifact,sha256:sha(bad),bytes:bad.length}},target={...f.release,sequence:13,components:f.components.map((q,i)=>i===1?p:q)};const rel=envelope(target),ch=envelope({schema:'pair-update-channel/v1',...scope,sequence:13,issuedAt:nowMs-1000,expiresAt:nowMs+60000,release:{sha256:sha(rel),bytes:rel.length}});f.commit(valid);writeFileSync(f.obj(sha(rel),'json'),rel);writeFileSync(f.obj(sha(bad)),bad);writeFileSync(f.channelPath,ch);const o=f.observe();f.commit(o);fail(()=>f.verify(),'PAIR_UPDATE_LOCAL_ROSTER');assert.equal(f.readState().sequence,13);assert.deepEqual(readFileSync(f.oldWorking),f.oldWorkingBytes)
})
test('actual mutable link aliases and unapproved root paths are refused without following them',t=>{
 const f=fixture(t),r=f.publish();f.commit(f.observe());const target=f.obj(f.components[1].artifact.sha256),copy=join(f.root,'outside.tgz');renameSync(target,copy);symlinkSync(copy,target);fail(()=>f.verify(),'PAIR_UPDATE_LOCAL_PATH');rmSync(target);linkSync(copy,target);fail(()=>f.verify(),'PAIR_UPDATE_LOCAL_PATH');const alias=join(f.root,'alias');symlinkSync(f.publisherRoot,alias);fail(()=>f.verify({sourceRoot:alias}),'PAIR_UPDATE_LOCAL_PATH');fail(()=>f.publish({publisherRoot:f.sourceRoot}),'PAIR_UPDATE_LOCAL_PATH')
})
test('publisher wrong predecessor and host changes fail closed without writing any channel',t=>{
 const f=fixture(t);fail(()=>f.publish({expectedCurrentChannelSha256:h('nonexistent old pointer')}),'PAIR_UPDATE_PUBLISH_CONFLICT');fail(()=>f.publish({release:{...f.release,host:{...host,artifact:{...host.artifact,sha256:h('other host')}}}}),'PAIR_UPDATE_HOST_ADMISSION_REQUIRED');assert.equal(existsSync(f.channelPath),false)
})
test('tampered local channel signature, foreign scope and replay are refused by M0',t=>{
 const f=fixture(t),r=f.publish();const old=readFileSync(f.channelPath),e=JSON.parse(old);e.signature=Buffer.alloc(64).toString('base64');writeFileSync(f.channelPath,JSON.stringify(e));fail(()=>f.observe(),'PAIR_UPDATE_SIGNATURE');writeFileSync(f.channelPath,old);f.commit(f.observe());const foreign=envelope({schema:'pair-update-channel/v1',...scope,productId:'pair-community-synthetic',sequence:12,issuedAt:nowMs-1000,expiresAt:nowMs+60000,release:{sha256:r.releaseSha256,bytes:r.releaseBytes}});writeFileSync(f.channelPath,foreign);fail(()=>f.observe(),'PAIR_UPDATE_SCOPE');writeFileSync(f.channelPath,envelope({schema:'pair-update-channel/v1',...scope,sequence:11,issuedAt:nowMs-1000,expiresAt:nowMs+60000,release:{sha256:r.releaseSha256,bytes:r.releaseBytes}}));fail(()=>f.observe(),'PAIR_UPDATE_ROLLBACK')
})

test('next release object conflict leaves prior pointer intact and actual old update still verifiable',t=>{
 const f=fixture(t),first=f.publish(),before=readFileSync(f.channelPath),target={...f.release,sequence:13,notes:'new immutable release'},rel=envelope(target);writeFileSync(f.obj(sha(rel),'json'),'conflicting release object');fail(()=>f.publish({release:target,expectedCurrentChannelSha256:first.channelSha256}),'PAIR_UPDATE_LOCAL_PIN');assert.deepEqual(readFileSync(f.channelPath),before);f.commit(f.observe());assert.equal(f.verify().changedArtifactBytesVerified,true);assert.deepEqual(readFileSync(f.oldWorking),f.oldWorkingBytes)
})
test('valid gzip with wrong package manifest is rejected even under signed hash-consistent metadata',t=>{
 const f=fixture(t);f.publish();f.commit(f.observe());const goodButForeign=fixtureArchive('@pair/unknown','0.1.1'),a={...f.components[1],artifact:{...f.components[1].artifact,sha256:sha(goodButForeign),bytes:goodButForeign.length}},r=envelope({...f.release,sequence:13,components:f.components.map((q,i)=>i===1?a:q)});writeFileSync(f.obj(sha(r),'json'),r);writeFileSync(f.obj(sha(goodButForeign)),goodButForeign);writeFileSync(f.channelPath,envelope({schema:'pair-update-channel/v1',...scope,sequence:13,issuedAt:nowMs-1000,expiresAt:nowMs+60000,release:{sha256:sha(r),bytes:r.length}}));f.commit(f.observe());fail(()=>f.verify(),'PAIR_UPDATE_LOCAL_ROSTER');assert.deepEqual(readFileSync(f.oldWorking),f.oldWorkingBytes)
})
test('expired signed predecessor cannot be consumed by a client but exact CAS can publish a fresh successor',t=>{
 const f=fixture(t),prior=f.publish(),oldBytes=readFileSync(f.channelPath),old=f.observe();f.commit(old);const later=nowMs+120_000;fail(()=>observeLocalPluginChannel({sourceRoot:f.publisherRoot,trust,installed:f.installed,highWater:f.readState(),nowMs:later}),'PAIR_UPDATE_TIME');assert.deepEqual(readFileSync(f.channelPath),oldBytes)
 const fresh=f.publish({release:{...f.release,sequence:13,notes:'renewed channel'},highWater:f.readState(),nowMs:later,issuedAt:later-1000,expiresAt:later+60000,expectedCurrentChannelSha256:prior.channelSha256});assert.notEqual(fresh.channelSha256,prior.channelSha256);const observed=observeLocalPluginChannel({sourceRoot:f.publisherRoot,trust,installed:f.installed,highWater:f.readState(),nowMs:later});assert.equal(observed.sequence,13);f.commit(observed);assert.equal(f.verify({nowMs:later}).changedArtifactBytesVerified,true);assert.deepEqual(readFileSync(f.oldWorking),f.oldWorkingBytes)
})
test('historical publisher predecessor cannot be future dated, inverted, forged, stale or equivocated',t=>{
 const f=fixture(t),r=f.publish(),old=f.observe();f.commit(old);const later=nowMs+120000,original=readFileSync(f.channelPath),payload=JSON.parse(Buffer.from(JSON.parse(original).payload,'base64'))
 const next={...f.release,sequence:13,notes:'new successor'},options={release:next,highWater:f.readState(),nowMs:later,issuedAt:later-1000,expiresAt:later+60000}
 const refuse=(bytes,code)=>{writeFileSync(f.channelPath,bytes);fail(()=>f.publish({...options,expectedCurrentChannelSha256:sha(bytes)}),code);assert.deepEqual(readFileSync(f.channelPath),bytes)}
 refuse(envelope({...payload,issuedAt:later+1,expiresAt:later+60000}),'PAIR_UPDATE_TIME');refuse(envelope({...payload,expiresAt:payload.issuedAt}),'PAIR_UPDATE_TIME');const e=JSON.parse(original);e.signature=Buffer.alloc(64).toString('base64');refuse(Buffer.from(JSON.stringify(e)),'PAIR_UPDATE_SIGNATURE');refuse(envelope({...payload,sequence:11}),'PAIR_UPDATE_ROLLBACK');refuse(envelope({...payload,expiresAt:payload.expiresAt+1}),'PAIR_UPDATE_EQUIVOCATION')
 writeFileSync(f.channelPath,original);fail(()=>f.publish({...options,expectedCurrentChannelSha256:r.channelSha256,release:{...next,sequence:11,allowedFrom:[{sequence:10,releaseSha256:h('prior10')}]}}),'PAIR_UPDATE_ROLLBACK');fail(()=>f.publish({...options,expectedCurrentChannelSha256:r.channelSha256,release:{...next,sequence:12}}),'PAIR_UPDATE_EQUIVOCATION');assert.deepEqual(readFileSync(f.channelPath),original)
})

test('explicit canonical Mac six-component signed stage uses schema2, exact Models pair and native dependency binding', {skip:process.platform!=='darwin'||process.arch!=='arm64'},t=>{
 const f=fixture(t,{canonical:true}),r=f.publish();assert.equal(r.kind,'plugin-update')
 assert.equal(r.objects.length,4) // actual changed synthetic doc, KB and skill, not unchanged Models pair
 f.commit(f.observe());const v=f.verify()
 assert.deepEqual(v.verifiedChanged.map(x=>x.id),['@pair/document-processing','@pair/kb-lite','@pair/skill-center'])
 assert.equal(v.nativeReady,false);assert.equal(v.installAuthorized,false);assert.equal(v.activationAuthorized,false)
 assert.deepEqual(readFileSync(f.oldWorking),f.oldWorkingBytes)
})

test('canonical scope rejects old catalog, missing Models pair and signed incorrect dependency; no channel published', {skip:process.platform!=='darwin'||process.arch!=='arm64'},t=>{
 const f=fixture(t,{canonical:true}),manifest=JSON.parse(f.seal),writeSeal=m=>{const bytes=Buffer.from(JSON.stringify(m));writeFileSync(join(f.sourceRoot,'pair-runtime-prototype.json'),bytes);return sha(bytes)}
 fail(()=>f.publish({catalogManifestSha256:writeSeal({...manifest,profileStandardBundles:{...manifest.profileStandardBundles,schema:1}})}),'PAIR_UPDATE_CATALOG')
 const wrong={...manifest,profileStandardBundles:{...manifest.profileStandardBundles,modelsPair:{...manifest.profileStandardBundles.modelsPair,backendSha256:h('wrong paired backend')}}}
 fail(()=>f.publish({catalogManifestSha256:writeSeal(wrong)}),'PAIR_UPDATE_CATALOG')
 writeSeal(manifest)
 fail(()=>f.publish({release:{...f.release,components:f.components.filter(p=>p.id!=='@pair/llm-provider-models-ui')}}),'PAIR_UPDATE_CATALOG')
 fail(()=>f.publish({release:{...f.release,components:f.components.map(p=>p.id==='@pair/llm-provider-models-ui'?{...p,dependencies:[]}:p)}}),'PAIR_UPDATE_COMPATIBILITY')
 fail(()=>f.publish({release:{...f.release,components:f.components.map(p=>p.id==='@pair/kb-lite'?{...p,dependencies:[{id:'@pair/document-processing',version:'0.1.0',manifestSha256:h('old')}]}:p)}}),'PAIR_UPDATE_COMPATIBILITY')
 assert.equal(existsSync(f.channelPath),false)
})

test('actual previous Mac source notice retains failure policy and monotonic high-water without Windows diagnostics',{skip:process.platform!=='darwin'||process.arch!=='arm64'},async t=>{
 const f=fixture(t,{canonical:true}),{createUpdatePanelController}=await import('./update-panel-controller.mjs')
 const stateRoot=join(f.root,'intent'),highWaterPath=join(f.root,'state','high-water.json'),trust={productId:f.installed.productId,channel:f.installed.channel,platform:f.installed.platform,arch:f.installed.arch,publisherSpki:spki.toString('base64')}
 const controller=createUpdatePanelController({sourceRoot:f.publisherRoot,stateRoot,highWaterPath,trust,installed:f.installed})
 assert.equal(controller.notice().phase,'no-feed')
 const now=Date.now(),published=f.publish({nowMs:now,issuedAt:now-1000,expiresAt:now+60000})
 const real=readFileSync(f.channelPath),bad=JSON.parse(real);bad.signature=Buffer.alloc(64).toString('base64')
 writeFileSync(f.channelPath,JSON.stringify(bad))
 const rejected=controller.notice();assert.equal(rejected.phase,'verification-failed');assert.equal(rejected.installAuthorized,false);assert.equal(rejected.qualificationMetadataDiagnostic,undefined);assert.equal(f.readState().sequence,f.highWater.sequence)
 writeFileSync(f.channelPath,real)
 const releasePath=f.obj(published.releaseSha256,'json'),hidden=releasePath+'.missing';renameSync(releasePath,hidden)
 const incomplete=controller.notice();assert.equal(incomplete.phase,'sync-incomplete');assert.equal(incomplete.installAuthorized,false);assert.equal(incomplete.qualificationMetadataDiagnostic,undefined);assert.equal(f.readState().sequence,f.release.sequence)
 renameSync(hidden,releasePath)
 const ready=controller.notice();assert.equal(ready.phase,'detected');assert.equal(ready.installAuthorized,false);assert.equal(ready.qualificationMetadataDiagnostic,undefined);assert.equal(ready.readMetrics.archiveReads,0)
})

// Existing signed source reader only: the publisher and native owner remain
// unqualified for ordinary six-component releases. A synthetic maintainer key
// is supplied separately by the test, never read from the synchronized source.
test('ordinary Windows six-component signed cohort observes and prepares exact local artifacts, without activation',t=>{
 const f=fixture(t,{ordinarySix:true}),source=f.publisherRoot,objects=join(source,'objects','sha256');mkdirSync(objects,{recursive:true})
 const publishSigned=body=>{const release=envelope(body),channel=envelope({schema:'pair-update-channel/v1',...scope,sequence:12,issuedAt:nowMs-1000,expiresAt:nowMs+60000,release:{sha256:sha(release),bytes:release.length}});writeFileSync(f.obj(sha(release),'json'),release);writeFileSync(f.channelPath,channel);return channel}
 const channel=publishSigned(f.release),observed=f.observe();f.commit(observed)
 const changed=f.components.filter((p,i)=>p.version!==f.installed.components[i].version)
 const input={sourceRoot:source,trust,installed:f.installed,highWater:f.readState(),nowMs},emptyStage=()=>mkdtempSync(join(f.root,'stage-'))
 for(const p of changed){const row=f.packages.find(x=>x.name===p.id);writeFileSync(f.obj(p.artifact.sha256),readFileSync(join(f.sourceRoot,row.archive)))}
 const stage=emptyStage(),receipt=stageLocalPluginObjects(input,stage)
 assert.deepEqual(receipt.verifiedChanged.map(x=>x.id),changed.map(x=>x.id));assert.deepEqual(verifyLocalPluginObjects({...input,sourceRoot:stage}),receipt)
 assert.equal(receipt.changedArtifactBytesVerified,true);assert.equal(receipt.nativeReady,false);assert.equal(receipt.installAuthorized,false);assert.equal(receipt.activationAuthorized,false)
 assert.equal(existsSync(join(stage,'objects','sha256',host.artifact.sha256+'.zip')),false);assert.deepEqual(readFileSync(f.oldWorking),f.oldWorkingBytes)
 const last=changed.at(-1),artifact=f.obj(last.artifact.sha256),raw=readFileSync(artifact);rmSync(artifact)
 const incomplete=emptyStage();fail(()=>stageLocalPluginObjects(input,incomplete),'PAIR_UPDATE_LOCAL_INCOMPLETE');assert.equal(existsSync(join(incomplete,'channel.json')),false)
 writeFileSync(artifact,Buffer.alloc(raw.length,0));const tampered=emptyStage();fail(()=>stageLocalPluginObjects(input,tampered),'PAIR_UPDATE_LOCAL_PIN');assert.equal(existsSync(join(tampered,'channel.json')),false);writeFileSync(artifact,raw)
 const rogue=generateKeyPairSync('ed25519');writeFileSync(f.channelPath,JSON.stringify({...JSON.parse(channel),signature:sign(null,Buffer.from(JSON.parse(channel).payload,'base64'),rogue.privateKey).toString('base64')}))
 fail(()=>f.observe(),'PAIR_UPDATE_SIGNATURE');writeFileSync(f.channelPath,channel)
 fail(()=>verifyLocalPluginObjects({...input,highWater:f.highWater}),'PAIR_UPDATE_HIGHWATER_REQUIRED')
 // Even a valid publisher signature cannot weaken the required canonical six
 // identity or the exact Models backend/UI and KB/document dependency pins.
 const refuseSigned=(components,code)=>{publishSigned({...f.release,components});const obs=observeLocalPluginChannel({...input,highWater:f.highWater});const rejected=emptyStage();fail(()=>stageLocalPluginObjects({...input,highWater:obs.proposedHighWater},rejected),code);assert.equal(existsSync(join(rejected,'channel.json')),false)}
 refuseSigned(f.components.slice().reverse(),'PAIR_UPDATE_COMPONENT_SET')
 refuseSigned(f.components.filter(p=>p.id!=='@pair/skill-center'),'PAIR_UPDATE_COMPONENT_SET')
 refuseSigned(f.components.map(p=>p.id==='@pair/llm-provider-models-ui'?{...p,dependencies:[]}:p),'PAIR_UPDATE_COMPATIBILITY')
 refuseSigned(f.components.map(p=>p.id==='@pair/kb-lite'?{...p,dependencies:[]}:p),'PAIR_UPDATE_COMPATIBILITY')
 refuseSigned(f.components.map(p=>p.id==='@pair/llm-provider-models-ui'?{...p,version:'0.1.1'}:p),'PAIR_UPDATE_COMPATIBILITY')
 assert.deepEqual(readFileSync(f.oldWorking),f.oldWorkingBytes)
})
