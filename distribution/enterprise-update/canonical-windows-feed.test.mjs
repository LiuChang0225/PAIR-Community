import {test} from 'node:test'
import assert from 'node:assert/strict'
import {createHash,generateKeyPairSync,sign} from 'node:crypto'
import {mkdirSync,mkdtempSync,rmSync,realpathSync,writeFileSync,readdirSync,readFileSync,unlinkSync,lstatSync,linkSync,symlinkSync} from 'node:fs'
import {tmpdir} from 'node:os'
import {join} from 'node:path'
import {fixtureArchive} from '../../tests/fixtures/standard-roster-tar.mjs'
import {modelsSeedOrder} from '../../apps/pair-web/standard-profile-seeds.mjs'
import {standardArchiveMemberRosterBytes,inspectStandardArchiveMembers,witnessInstalledStandardPackageManifest} from '../../apps/pair-web/standard-archive-roster.mjs'
import {createWindowsUpdateRevisionLedger,windowsUpdateRevisionDirectory,windowsUpdateAdmissionLeaf,windowsUpdateAdmissionBytes} from './windows-update-publication.mjs'
import {publishLocalPluginRelease,observeLocalPluginChannel,stageLocalPluginObjects,verifyCanonicalWindowsSelectedCandidate} from './local-source.mjs'
const sha=b=>createHash('sha256').update(b).digest('hex'),rev='a'.repeat(40),nowMs=1800000000000
const scope={productId:'pair-canonical-windows-qualification',channel:'canonical-native-sealed',platform:'win32',arch:'x64'}
function fixture(t,{group=false,changedPayload=false}={}){
 const root=realpathSync(mkdtempSync(join(tmpdir(),'pair-canonical-feed-')));t.after(()=>rmSync(root,{recursive:true,force:true}))
 const catalogRoot=join(root,'baseline'),publisherRoot=join(root,'publisher'),canonicalWindowsTargetRoot=join(root,'target'),stageRoot=join(root,'stage')
 for(const dir of [catalogRoot,publisherRoot,canonicalWindowsTargetRoot,stageRoot])mkdirSync(dir)
 mkdirSync(join(catalogRoot,'pair-standard-seeds'))
 const {privateKey,publicKey}=generateKeyPairSync('ed25519'),trust={...scope,publisherSpki:publicKey.export({format:'der',type:'spki'}).toString('base64')}
 const files={},record=(rel,b)=>{writeFileSync(join(catalogRoot,rel),b);files[rel]={size:b.length,sha256:sha(b)}}
 const hostVersion='0.4.0-rc.3',hostAbi='fixture-abi',version='0.1.0'
 const row=(id,v,bytes,roster)=>({id,version:v,sourceRevision:rev,manifestSha256:sha(roster),artifact:{format:'cordis-tgz',bytes:bytes.length,sha256:sha(bytes)},hostVersions:[hostVersion],hostAbi,dependencies:[]})
 const baseline=[],packages=[]
 for(const [i,name] of modelsSeedOrder.entries()){
  const bytes=fixtureArchive(name,version),roster=standardArchiveMemberRosterBytes({archiveBytes:bytes,expectedName:name,expectedVersion:version,expectedArchiveSha256:sha(bytes)})
  const archive='pair-standard-seeds/'+i+'.tgz',memberRoster='pair-standard-seeds/'+i+'.members.json'
  record(archive,bytes);record(memberRoster,roster)
  packages.push({name,version,archive,sha256:sha(bytes),bytes:bytes.length,platforms:['win32-x64'],memberRoster,memberRosterSha256:sha(roster),memberCount:JSON.parse(roster).memberCount})
  baseline.push(row(name,version,bytes,roster))
 }
 const bind=(consumer,provider)=>{const p=baseline.find(row=>row.id===provider);baseline.find(row=>row.id===consumer).dependencies.push({id:p.id,version:p.version,manifestSha256:p.manifestSha256})}
 bind(modelsSeedOrder.at(-1),modelsSeedOrder[0]);bind('@pair/kb-lite','@pair/document-processing')
 const b=packages[0],u=packages.at(-1),modelsPair={backend:b.name,ui:u.name,version:b.version,backendSha256:b.sha256,uiSha256:u.sha256,uiMemberCount:u.memberCount,uiMemberRosterSha256:u.memberRosterSha256,wireSha256:{azureSetup:sha('fixture-a'),providerAccount:sha('fixture-b')}}
 const catalog='pair-standard-seeds/catalog.json';record(catalog,Buffer.from(JSON.stringify({schema:2,cohort:'fixture',packages,modelsPair})))
 // Synthetic source-contract fixture, not a real native sealed host.
 const seal=Buffer.from(JSON.stringify({schema:1,kind:'PAIR-Web-Pi-runtime-prototype',pair:rev,platform:'win32',arch:'x64',node:'24.22.3',platformScope:'win32-x64-canonical-standard-profile-candidate',releaseQualified:false,files,profileStandardBundles:{schema:2,catalog,catalogSha256:files[catalog].sha256,packages,modelsPair}}))
 writeFileSync(join(catalogRoot,'pair-runtime-prototype.json'),seal)
 const host={id:'pair-host',version:hostVersion,abi:hostAbi,dataSchema:'fixture-profile',sourceRevision:rev,manifestSha256:sha(seal),artifact:{format:'windows-full-zip',bytes:999999999,sha256:sha('unchanged fixture host')}}
 const installed={...scope,sequence:1,releaseSha256:sha('baseline release'),releaseVersion:hostVersion,host,components:baseline},highWater={...scope,sequence:1,channelSha256:sha('baseline channel'),releaseSha256:installed.releaseSha256}
 const targetId='@pair/meeting-notes',targetVersion='0.1.1',targetBytes=fixtureArchive(targetId,targetVersion),targetRoster=standardArchiveMemberRosterBytes({archiveBytes:targetBytes,expectedName:targetId,expectedVersion:targetVersion,expectedArchiveSha256:sha(targetBytes)})
 const targetPath=join(canonicalWindowsTargetRoot,'pair-meeting-notes-'+targetVersion+'.tgz');writeFileSync(targetPath,targetBytes)
 const kbId='@pair/kb-lite',kbBytes=fixtureArchive(kbId,targetVersion,changedPayload?[{name:'package/changed.js',data:'changed code'}]:[]),kbRoster=standardArchiveMemberRosterBytes({archiveBytes:kbBytes,expectedName:kbId,expectedVersion:targetVersion,expectedArchiveSha256:sha(kbBytes)})
 if(group)writeFileSync(join(canonicalWindowsTargetRoot,'pair-kb-lite-'+targetVersion+'.tgz'),kbBytes)
 const release={schema:'pair-update-release/v1',...scope,sequence:2,releaseVersion:hostVersion,allowedFrom:[{sequence:1,releaseSha256:installed.releaseSha256}],host,components:baseline.map(x=>x.id===targetId?row(targetId,targetVersion,targetBytes,targetRoster):group&&x.id===kbId?{...row(kbId,targetVersion,kbBytes,kbRoster),dependencies:x.dependencies}:x),notes:'Synthetic selected components'}
 const publish=(overrides={})=>publishLocalPluginRelease({publisherRoot,catalogRoot,catalogManifestSha256:sha(seal),canonicalWindowsTargetRoot,release,trust,installed,highWater,nowMs,issuedAt:nowMs-1000,expiresAt:nowMs+60000,signPayload:b=>sign(null,b,privateKey),expectedCurrentChannelSha256:null,...overrides})
 return {catalogRoot,publisherRoot,canonicalWindowsTargetRoot,stageRoot,trust,installed,highWater,release,publish,targetBytes,targetId,targetPath,kbId,kbBytes,seal}
}
test('canonical Windows signed six fixture publishes and stages only changed archive, unchanged host/owners stay exact',t=>{
 const f=fixture(t),published=f.publish(),obs=observeLocalPluginChannel({sourceRoot:f.publisherRoot,trust:f.trust,installed:f.installed,highWater:f.highWater,nowMs})
 assert.equal(published.installAuthorized,false);assert.equal(published.objects.filter(x=>x.endsWith('.tgz')).length,1)
 const reads=[],input={sourceRoot:f.publisherRoot,trust:f.trust,installed:f.installed,highWater:obs.proposedHighWater,nowMs,readMeter:(kind,event,bytes)=>reads.push({kind,event,bytes})}
 const staged=stageLocalPluginObjects(input,f.stageRoot);assert.equal(staged.verifiedChanged.length,1);assert.equal(staged.verifiedChanged[0].id,f.targetId)
 assert.deepEqual(readdirSync(join(f.stageRoot,'objects','sha256')).filter(x=>x.endsWith('.tgz')),[sha(f.targetBytes)+'.tgz'])
 const selected=verifyCanonicalWindowsSelectedCandidate({...input,sourceRoot:f.stageRoot,readMeter:undefined})
 assert.equal(selected.kind,'pair-canonical-windows-signed-component-candidate');assert.equal(selected.installAuthorized,false);assert.equal(selected.nativeReady,false)
 assert.equal(selected.priorRows.length,6);assert.equal(selected.targetRows.filter((x,i)=>x.archiveSha256!==selected.priorRows[i].archiveSha256).length,1)
 assert.equal(selected.targetRows.find(x=>x.id===f.targetId).archiveSha256,sha(f.targetBytes))
 const archiveReads=reads.filter(x=>x.kind==='archive'&&x.event==='read')
 assert.equal(archiveReads.length,2) // one source read, one exact durable stage readback; never a host download
 assert(archiveReads.every(x=>x.bytes===f.targetBytes.length))
 assert.deepEqual(readFileSync(join(f.catalogRoot,'pair-runtime-prototype.json')),f.seal)
})
test('canonical Windows qualification refuses foreign/mixed source, changed host or other component and tampered target',t=>{
 for(const kind of ['mixed-scope','host','other-component','tampered-target']){
  const f=fixture(t)
  if(kind==='mixed-scope')assert.throws(()=>f.publish({trust:{...f.trust,channel:'enterprise-test'}}))
  if(kind==='host')assert.throws(()=>f.publish({release:{...f.release,host:{...f.release.host,version:'0.4.0-rc.4'}}}))
  if(kind==='other-component'){
   const components=f.release.components.map(row=>row.id==='@pair/skill-center'?{...row,version:'0.1.1',manifestSha256:sha('new skill'),artifact:{...row.artifact,sha256:sha('new skill archive')}}:row)
   assert.throws(()=>f.publish({release:{...f.release,components}}))
  }
  if(kind==='tampered-target'){const bytes=Buffer.from(f.targetBytes);bytes[0]^=1;writeFileSync(f.targetPath,bytes);assert.throws(()=>f.publish(),{code:'PAIR_UPDATE_LOCAL_PIN'})}
  assert.deepEqual(readdirSync(f.publisherRoot),[])
 }
})

test('canonical exact six layout, dependency edges, source baseline and fresh high-water remain mandatory',t=>{
 for(const kind of ['order','paired-dep','baseline','target-overlap']){
  const f=fixture(t)
  if(kind==='order')assert.throws(()=>f.publish({release:{...f.release,components:[...f.release.components].reverse()}}),{code:'PAIR_UPDATE_COMPONENT_SET'})
  if(kind==='paired-dep')assert.throws(()=>f.publish({release:{...f.release,components:f.release.components.map(row=>row.id===modelsSeedOrder.at(-1)?{...row,dependencies:[]}:row)}}),{code:'PAIR_UPDATE_COMPATIBILITY'})
  if(kind==='baseline')assert.throws(()=>f.publish({catalogManifestSha256:sha('foreign baseline')}),{code:'PAIR_UPDATE_LOCAL_PIN'})
  if(kind==='target-overlap')assert.throws(()=>f.publish({canonicalWindowsTargetRoot:f.catalogRoot}),{code:'PAIR_UPDATE_CATALOG'})
  assert.deepEqual(readdirSync(f.publisherRoot),[])
 }
 const f=fixture(t);f.publish()
 const base={sourceRoot:f.publisherRoot,trust:f.trust,installed:f.installed,highWater:f.highWater,nowMs}
 assert.throws(()=>verifyCanonicalWindowsSelectedCandidate(base),{code:'PAIR_UPDATE_HIGHWATER_REQUIRED'})
 const obs=observeLocalPluginChannel(base),seen={...base,highWater:obs.proposedHighWater}
 assert.throws(()=>verifyCanonicalWindowsSelectedCandidate({...seen,nowMs:nowMs+60001}),{code:'PAIR_UPDATE_TIME'})
 assert.throws(()=>verifyCanonicalWindowsSelectedCandidate({...seen,highWater:{...seen.highWater,sequence:3}}),{code:'PAIR_UPDATE_ROLLBACK'})
})

for(const group of [false,true])for(const expired of [false,true])test('signed Windows '+(group?'Meeting+KB':'Meeting')+' '+(expired?'historical expired':'fresh')+' cold candidate binds exact original seed and host without claiming native authority',{skip:process.platform==='win32'},async t=>{
 const {inspectCanonicalWindowsColdCandidate,inspectCanonicalWindowsLiveStage}=await import('./startup-update.mjs')
 const f=fixture(t,{group}),now=Date.now()-(expired?120000:0)
 f.publish({nowMs:now,issuedAt:now-10000,expiresAt:now+60000})
 const obs=observeLocalPluginChannel({sourceRoot:f.publisherRoot,trust:f.trust,installed:f.installed,highWater:f.highWater,nowMs:now})
 const binding={originDigest:sha('synthetic exact approved origin'),genesisHighWaterSha256:sha(Buffer.from(JSON.stringify(f.highWater)))}
 const stageInput={trust:f.trust,installed:f.installed,highWater:obs.proposedHighWater,windowsMetadataBinding:binding}
 const home=join(f.catalogRoot,'profile'),profileDir=join(home,'profiles','web'),stateRoot=join(home,'.enterprise-update-qualification'),highWaterPath=join(home,windowsUpdateRevisionDirectory)
 const generation='12345678-1234-1234-1234-123456789abc',stageRoot=join(stateRoot,generation)
 mkdirSync(profileDir,{recursive:true});mkdirSync(stageRoot,{recursive:true})
 const stage=stageLocalPluginObjects({...stageInput,sourceRoot:f.publisherRoot,nowMs:now},stageRoot)
 const selected=verifyCanonicalWindowsSelectedCandidate({...stageInput,sourceRoot:stageRoot,nowMs:now})
 const manifest=JSON.parse(f.seal),seedCatalogSha256=manifest.profileStandardBundles.catalogSha256,hostManifestSha256=sha(f.seal)
 const catalogDigest=rows=>sha(Buffer.from(JSON.stringify({kind:'pair-canonical-windows-selected-catalog',hostManifestSha256,seedCatalogSha256,rows})))
 const seed={schema:2,kind:'canonical-fresh-schema2',state:'done',cohort:'fixture',catalogSha256:seedCatalogSha256,modelsPair:manifest.profileStandardBundles.modelsPair,
  fullOwners:manifest.profileStandardBundles.packages.map(row=>({name:row.name,version:row.version,archiveSha256:row.sha256,memberRosterSha256:row.memberRosterSha256}))}
 const seedPath=join(profileDir,'pair-standard-seeds-v2.json'),seedBytes=Buffer.from(JSON.stringify(seed))
 writeFileSync(seedPath,seedBytes);writeFileSync(join(home,windowsUpdateAdmissionLeaf),windowsUpdateAdmissionBytes(binding))
 // This is a synthetically constructed journal for read-only selection
 // validation, NOT a real stop receipt, native installation or authority.
 const attempt={generation,kind:'owned-canonical-source-stop',binding:{generation,runNonce:'12345678-1234-1234-1234-123456789abd',releaseSha256:stage.releaseSha256,manifestSha256:hostManifestSha256,priorProfileStamp:sha('prior')},
  closure:{kind:'disposed',participantId:'pair-native-profile',epoch:'12345678-1234-1234-1234-123456789abe',drainSha256:sha('drain'),disposalSha256:sha('dispose')},
  priorCatalogManifestSha256:catalogDigest(selected.priorRows),targetCatalogManifestSha256:catalogDigest(selected.targetRows),
  preservedStamp:sha('data'),priorMetadataStamp:sha('meta'),selectedMetadataStamp:sha('selected meta'),selectedProfileStamp:sha('profile'),stopAuthorized:true,installAuthorized:false}
 const journal={schema:2,kind:'PAIR-startup-candidate-qualification',phase:expired?'ready':'native-verified',generation,attempt,
  source:stage.source,target:{sequence:obs.proposedHighWater.sequence,releaseSha256:stage.releaseSha256},verified:stage,reason:null}
 const input={catalogRoot:f.catalogRoot,catalogManifestSha256:hostManifestSha256,profileDir,stateRoot,highWaterPath,stageInput}
 // Each independent negative is a newly generated, test-only source
 // ledger, never a reset of admitted product storage. No native ACL claim.
 const materializeLedger=record=>{
  rmSync(highWaterPath,{recursive:true,force:true});mkdirSync(highWaterPath)
  const file=name=>{const p=join(highWaterPath,name),raw=readFileSync(p),s=lstatSync(p,{bigint:true});return {raw,identity:{id:String(s.ino),volume:String(s.dev),size:String(s.size)},security:'test-fixture'}}
  const io={transaction(fn){return fn({list:()=>readdirSync(highWaterPath),read:file,create(name,bytes){writeFileSync(join(highWaterPath,name),bytes,{flag:'wx'});return file(name)},retireMarker(expected){assert.deepEqual(file('publication.pending.json'),expected);unlinkSync(join(highWaterPath,'publication.pending.json'))}})}}
  const ledger=createWindowsUpdateRevisionLedger(io,binding,{freshAdmission:true}),genesis=ledger.admitFresh(Buffer.from(JSON.stringify(f.highWater)))
  const high=ledger.publish('high-water',Buffer.from(JSON.stringify(stageInput.highWater)),sha(genesis.highWater),genesis.snapshotStamp)
  ledger.publish('intent',Buffer.from(JSON.stringify(record)),null,high.snapshot.snapshotStamp)
 }
 const live={...journal,phase:'live-staged',attempt:{generation,kind:'live-source-only',stopAuthorized:false}}
 materializeLedger(live)
 const liveInput={...input,generation,releaseSha256:stage.releaseSha256}
 if(expired)assert.throws(()=>inspectCanonicalWindowsLiveStage(liveInput),{code:'PAIR_UPDATE_TIME'})
 else{
  const actual=inspectCanonicalWindowsLiveStage(liveInput)
  assert.deepEqual(actual.priorRows,selected.priorRows);assert.deepEqual(actual.targetRows,selected.targetRows)
  assert.equal(actual.stopAuthorized,false);assert.equal(actual.installAuthorized,false)
  assert.throws(()=>inspectCanonicalWindowsLiveStage({...liveInput,releaseSha256:sha('foreign')}))
 }
 const select=(record=journal,overrides={})=>{const raw=Buffer.from(JSON.stringify(record));materializeLedger(record);return inspectCanonicalWindowsColdCandidate({...input,expectedIntentDigest:sha(raw),phase:record.phase,...overrides})}
 const candidate=select()
 assert.equal(candidate.kind,'pair-canonical-windows-cold-candidate');assert.equal(candidate.nativeReady,false);assert.equal(candidate.installAuthorized,false)
 assert.deepEqual(candidate.rows,selected.targetRows);assert.equal(candidate.packages.find(r=>r.name===f.targetId).version,'0.1.1')
 if(group){
  assert.equal(candidate.packages.find(r=>r.name===f.kbId).version,'0.1.1')
  const kbPath=join(stageRoot,'objects','sha256',sha(f.kbBytes)+'.tgz')
  assert(candidate.observedPaths.some(row=>row.path===kbPath&&row.kind==='file'))
  unlinkSync(kbPath);assert.throws(()=>select());writeFileSync(kbPath,f.kbBytes,{flag:'wx'})
 }
 // Only the actual selected signed roster may witness each of the six
 // program manifests. These are synthetic physical manifests, not native
 // owner claims; the original complete package owner check remains separate.
 const witnessArgs=row=>({profileDir,name:row.name,version:row.version,archiveSha256:row.sha256,roster:row.roster})
 const materializeManifest=row=>{
  const archiveBytes=readFileSync(row.path??join(f.catalogRoot,row.archive))
  const {selectedBytes}=inspectStandardArchiveMembers({archiveBytes,expectedName:row.name,expectedVersion:row.version,expectedArchiveSha256:row.sha256,selected:['package.json']})
  const dir=join(profileDir,'node_modules',row.name);mkdirSync(dir,{recursive:true})
  writeFileSync(join(dir,'package.json'),selectedBytes.get('package.json'))
 }
 assert.deepEqual(candidate.packages.map(row=>row.name),modelsSeedOrder)
 for(const row of candidate.packages){materializeManifest(row);assert.equal(witnessInstalledStandardPackageManifest(witnessArgs(row)).sha256,row.roster.files['package.json'].sha256)}

 // Exact parseable terminal record is insufficient if a retained unknown
 // intent/high-water native publication exists beside it.
 for(const residue of [join(home,'.pair-update-high-water-'+generation+'.prior'),join(stateRoot,'.pair-update-intent-'+generation+'.partial')]){
  writeFileSync(residue,'unknown',{flag:'wx'})
  assert.throws(()=>select(),{code:'PAIR_UPDATE_WIN_PUBLICATION_UNKNOWN'})
  assert.equal(readFileSync(residue,'utf8'),'unknown');unlinkSync(residue)
 }

 materializeLedger(journal)
 const pending=join(highWaterPath,'publication.pending.json')
 writeFileSync(pending,'unknown',{flag:'wx'})
 assert.throws(()=>inspectCanonicalWindowsColdCandidate({...input,expectedIntentDigest:sha(Buffer.from(JSON.stringify(journal))),phase:journal.phase}),{code:'PAIR_UPDATE_WIN_PUBLICATION_UNKNOWN'})
 assert.equal(readFileSync(pending,'utf8'),'unknown')
 unlinkSync(pending)
 const admissionPath=join(home,windowsUpdateAdmissionLeaf),admissionBytes=readFileSync(admissionPath)
 unlinkSync(admissionPath)
 assert.throws(()=>inspectCanonicalWindowsColdCandidate({...input,expectedIntentDigest:sha(Buffer.from(JSON.stringify(journal))),phase:journal.phase}))
 writeFileSync(admissionPath,admissionBytes,{flag:'wx'})
 assert.throws(()=>inspectCanonicalWindowsColdCandidate({...input,stageInput:{...stageInput,windowsMetadataBinding:{...binding,originDigest:sha('wrong origin')}},expectedIntentDigest:sha(Buffer.from(JSON.stringify(journal))),phase:journal.phase}),{code:'PAIR_UPDATE_WIN_REVISION_ORIGIN'})
 // Even valid legacy raw metadata is never a fallback for an admitted ledger.
 for(const [legacy,raw] of [[join(home,'high-water.json'),Buffer.from(JSON.stringify(stageInput.highWater))],[join(stateRoot,'intent.json'),Buffer.from(JSON.stringify(journal))]]){
  writeFileSync(legacy,raw,{flag:'wx'})
  assert.throws(()=>inspectCanonicalWindowsColdCandidate({...input,expectedIntentDigest:sha(Buffer.from(JSON.stringify(journal))),phase:journal.phase}),{code:'PAIR_UPDATE_WIN_REVISION_ORIGIN'})
  assert(readFileSync(legacy).equals(raw));unlinkSync(legacy)
 }
 assert.equal(candidate.originalSeedSha256,sha(seedBytes));assert.deepEqual(readFileSync(seedPath),seedBytes)
 const extra=join(stageRoot,'objects','sha256','unknown.partial')
 writeFileSync(extra,'unknown',{flag:'wx'});assert.throws(()=>select(),{code:'PAIR_UPDATE_WIN_STAGE_CHANGED'})
 assert.equal(readFileSync(extra,'utf8'),'unknown');unlinkSync(extra)
 const rollback=select({...journal,phase:expired?'rolled-back':'rollback-verified',reason:'native-manager-restored-prior'})
 assert.deepEqual(rollback.rows,selected.priorRows)
 assert.deepEqual(rollback.packages.map(row=>row.name),modelsSeedOrder)
 if(group)assert.equal(rollback.packages.find(r=>r.name===f.kbId).version,'0.1.0')
 const priorMeeting=rollback.packages.find(row=>row.name===f.targetId),targetMeeting=candidate.packages.find(row=>row.name===f.targetId)
 assert.throws(()=>witnessInstalledStandardPackageManifest(witnessArgs(priorMeeting)))
 for(const row of rollback.packages){materializeManifest(row);assert.equal(witnessInstalledStandardPackageManifest(witnessArgs(row)).sha256,row.roster.files['package.json'].sha256)}
 assert.throws(()=>witnessInstalledStandardPackageManifest(witnessArgs(targetMeeting)))

 if(expired)assert.throws(()=>select({...journal,phase:'native-verified'}),{code:'PAIR_UPDATE_TIME'})
 for(const record of [{...journal,phase:'live-staged'},{...journal,attempt:{...attempt,binding:{...attempt.binding,manifestSha256:sha('foreign')}}},
  {...journal,attempt:{...attempt,targetCatalogManifestSha256:sha('wrong target')}},{...journal,attempt:{...attempt,installAuthorized:true}},
  {...journal,attempt:{...attempt,closure:{...attempt.closure,kind:'unknown'}}}])assert.throws(()=>select(record))
 assert.throws(()=>select(journal,{expectedIntentDigest:sha('foreign intent')}))
 assert.throws(()=>select(journal,{highWaterPath:join(stateRoot,'high-water.json')}))
 writeFileSync(seedPath,JSON.stringify({...seed,fullOwners:seed.fullOwners.filter(r=>r.name!==modelsSeedOrder[0])}))
 assert.throws(()=>select());writeFileSync(seedPath,seedBytes)
 const changedArchive=join(stageRoot,'objects','sha256',sha(f.targetBytes)+'.tgz')
 const changedBytes=Buffer.from(f.targetBytes);changedBytes[0]^=1;writeFileSync(changedArchive,changedBytes)
 assert.throws(()=>select(),{code:'PAIR_UPDATE_LOCAL_PIN'})
 assert.deepEqual(readFileSync(seedPath),seedBytes)
})

test('Win live staging and panel require the actual sealed native writer, never a caller-shaped capability',async t=>{
 const f=fixture(t),{stageLivePluginCandidate}=await import('./startup-update.mjs'),{createUpdatePanelController}=await import('./update-panel-controller.mjs')
 const profileRoot=join(f.catalogRoot,'profile'),stateRoot=join(profileRoot,'.enterprise-update-qualification'),highWaterPath=join(profileRoot,windowsUpdateRevisionDirectory)
 mkdirSync(profileRoot)
 const stageInput={sourceRoot:f.publisherRoot,trust:f.trust,installed:f.installed,highWater:f.highWater},generation='12345678-1234-4234-8234-123456789abc'
 const fake={publish(){assert.fail('forged writer called')},confirmStagedGeneration(){assert.fail('forged writer called')}}
 for(const windowsPublication of [undefined,fake]){
  assert.throws(()=>stageLivePluginCandidate({stateRoot,stageInput,highWaterPath,generation,windowsPublication}))
  assert.throws(()=>createUpdatePanelController({sourceRoot:f.publisherRoot,stateRoot,highWaterPath,trust:f.trust,installed:f.installed,windowsPublication,assertInstalledCurrent:()=>true}))
  assert.deepEqual(readdirSync(profileRoot),[])
 }
})

test('native owner panel advertises qualified handoff consistently on exact staged prepare response',()=>{
 const source=readFileSync(new URL('./native-panel/index.mjs',import.meta.url),'utf8')
 assert.match(source,/if\(!handoff\|\|\(windows&&!windowsNativeUpdateRootMatches\(scope,winOwner\.scope\)\)\)return state/)
 assert.match(source,/if\(windows&&state\.phase==='staged'&&state\.stageVerified===true\)/)
 assert.match(source,/const readiness=handoff\.observeProductReadiness\(\)/)
 assert.match(source,/nativeOwnerRosterReady:readiness\.ready,nativeKbOwnerMissing:readiness\.missingKb/)
 assert.match(source,/reply\(res,200,panelReadout\(active\.status\(\)\)\)/)
 for(const call of ['notice\\(\\)','prepareDetected\\(args\\.releaseIdentity\\)','check\\(\\)','prepare\\(args\\.planId\\)'])
  assert.match(source,new RegExp('reply\\(res,200,panelReadout\\(active\\.'+call+'\\)\\)'))
})

test('native qualification overlay inserts exactly one sealed panel; absent, duplicate, disabled and foreign entries refuse',async()=>{
 const {overlayBytes,assertWindowsUpdatePanelRoster,prepareWindowsChildUpdate}=await import('./windows-update-owner.mjs')
 const runtime=join(tmpdir(),'pair-overlay-contract')
 const {pathToFileURL}=await import('node:url')
 const row={id:'pair-enterprise-update-qualification',name:pathToFileURL(join(runtime,'distribution','enterprise-update','native-panel','index.mjs')).href,config:{qualificationOnly:true,windowsQualification:true}}
 assert.deepEqual(JSON.parse(overlayBytes(runtime)),[{insert:[row]}])
 const baseline={id:'other-native-owner',name:'original-native-owner'}
 assert.doesNotThrow(()=>assertWindowsUpdatePanelRoster([baseline,row],runtime))
 for(const rows of [[baseline],[row,row],[row,{...row,disabled:true}],[{...row,disabled:true}],[{...row,name:'file:///foreign'}]])assert.throws(()=>assertWindowsUpdatePanelRoster(rows,runtime))
 // A syntactically correct overlay is not an owner permit.
 await assert.rejects(prepareWindowsChildUpdate({runtime,work:runtime,manifestSha256:'a'.repeat(64),authorization:{}}))
})

test('closed notice metadata phases preserve existing failure status and cannot confer authority',async()=>{
 const {metadataNoticeFailure}=await import('./update-panel-controller.mjs')
 const phases=[
  ['source-dir','PAIR_UPDATE_LOCAL_PATH','unavailable'],
  ['prior-high-water-read','PAIR_UPDATE_LOCAL_INCOMPLETE','sync-incomplete'],
  ['channel-read','PAIR_UPDATE_LOCAL_IO','unavailable'],
  ['channel-auth','PAIR_UPDATE_SIGNATURE','verification-failed'],
  ['high-water-publish','PAIR_UPDATE_WIN_PUBLICATION_UNKNOWN','unavailable'],
  ['high-water-readback','PAIR_UPDATE_STATE','unavailable'],
  ['release-read','PAIR_UPDATE_LOCAL_INCOMPLETE','sync-incomplete'],
  ['release-plan','PAIR_UPDATE_ROLLBACK','stale-feed'],
  ['channel-recheck','PAIR_UPDATE_LOCAL_PIN','verification-failed']]
 const source=readFileSync(new URL('./update-panel-controller.mjs',import.meta.url),'utf8')
 for(const [step,code,phase] of phases){
  assert(source.includes("mark('"+step+"')"))
  const error=Object.assign(Error('PRIVATE PATH SECRET'),{code})
  const ordinary=metadataNoticeFailure(step,error,false),qualified=metadataNoticeFailure(step,error,true)
  assert.deepEqual(ordinary,{phase,sourceReady:false})
  assert.deepEqual(qualified,{...ordinary,qualificationMetadataDiagnostic:{step,code}})
  assert(!JSON.stringify(qualified).includes('PRIVATE'));assert(!Object.hasOwn(qualified,'installAuthorized'));assert(!Object.hasOwn(qualified,'restartEligible'))
 }
 const native={code:'PAIR_UPDATE_WIN_PUBLICATION_UNKNOWN',phase:'replace-file',causeCode:'PAIR_UPDATE_WIN_NATIVE_PUBLICATION',win32Error:32,raw:'SECRET'}
 assert.deepEqual(metadataNoticeFailure('high-water-publish',native,true),{phase:'unavailable',sourceReady:false,qualificationMetadataDiagnostic:{step:'high-water-publish',code:native.code,nativePhase:native.phase,nativeCauseCode:native.causeCode,win32Error:32}})
 assert.deepEqual(metadataNoticeFailure('high-water-publish',{...native,phase:'PRIVATE PHASE',causeCode:'PAIR_UPDATE_SECRET',win32Error:-1},true).qualificationMetadataDiagnostic,{step:'high-water-publish',code:native.code})
 assert.deepEqual(metadataNoticeFailure('source-dir',Error('PRIVATE raw path'),true).qualificationMetadataDiagnostic,{step:'source-dir',code:'unclassified'})
 assert.deepEqual(metadataNoticeFailure('PRIVATE raw path',native,true),{phase:'unavailable',sourceReady:false})
})

test('first V2 fixture enablement binds actual exact prior six-owner proof and immutable config/seed/host identity',async t=>{
 const f=fixture(t),{canonicalWindowsRevisionBinding,assertWindowsFirstRevisionAdmission}=await import('./windows-update-owner.mjs')
 const manifest=JSON.parse(f.seal),baseline={catalogSha256:manifest.profileStandardBundles.catalogSha256,packages:manifest.profileStandardBundles.packages}
 const seed={fullOwners:baseline.packages.map(row=>({name:row.name,version:row.version,archiveSha256:row.sha256,memberRosterSha256:row.memberRosterSha256}))},manifestSha256=sha(f.seal)
 const prior={schema:2,stage:'profile-resolved-before-native-activation',pid:17,noInstallationFallback:true,manifestSha256,catalogSha256:baseline.catalogSha256,packages:baseline.packages.map(row=>({name:row.name,version:row.version,archiveSha256:row.sha256,memberRosterSha256:row.memberRosterSha256,scope:'profile',enabled:true}))}
 const input={seed,baseline,manifestSha256,prior};assert(assertWindowsFirstRevisionAdmission(input))
 for(const change of [
  {seed:{fullOwners:seed.fullOwners.slice(1)}},
  {prior:{...prior,manifestSha256:sha('foreign')}},
  {prior:{...prior,updateIntentDigest:sha('previous admitted intent')}},
  {prior:{...prior,noInstallationFallback:false}},
  {prior:{...prior,packages:prior.packages.map((row,i)=>i?row:{...row,scope:'other'})}},
  {prior:{...prior,packages:prior.packages.map((row,i)=>i?row:{...row,archiveSha256:sha('other')})}}
 ])assert.throws(()=>assertWindowsFirstRevisionAdmission({...input,...change}))
 const bindingInput={configSha256:sha('approved fixture config'),manifestSha256,seedSha256:sha('actual seed'),catalogSha256:baseline.catalogSha256,highWater:f.highWater}
 const b=canonicalWindowsRevisionBinding(bindingInput)
 assert.equal(b.genesisHighWaterSha256,sha(Buffer.from(JSON.stringify(f.highWater))))
 for(const key of ['configSha256','manifestSha256','seedSha256','catalogSha256'])assert.notEqual(canonicalWindowsRevisionBinding({...bindingInput,[key]:sha('foreign')}).originDigest,b.originDigest)
 const owner=readFileSync(new URL('./windows-update-owner.mjs',import.meta.url),'utf8')
 assert.match(owner,/firstAdmission=process\.env\.PAIR_CANONICAL_WINDOWS_UPDATE_ADMIT_FIRST==='1'/)
 assert.match(owner,/absent\(join\(b\.profileRoot,windowsUpdateAdmissionLeaf\)\)&&absent\(b\.highWaterPath\)&&absent\(b\.stateRoot\)/)
 const fixtureSource=readFileSync(new URL('../../qualification/windows-rc3/canonical-windows-update-e2e.mjs',import.meta.url),'utf8')
 assert.match(fixtureSource,/delete env\.PAIR_CANONICAL_WINDOWS_UPDATE_ADMIT_FIRST/)
 assert.equal(fixtureSource.split('{firstAdmission:true}').length,2)
})

test('V2 selected metadata consumers use the same central native authority; no active Windows V1 publication route',()=>{
 const read=rel=>readFileSync(new URL(rel,import.meta.url),'utf8')
 for(const p of ['windows-update-owner.mjs','native-admission.mjs','startup-update.mjs','intent-journal.mjs','update-panel-controller.mjs'])assert.doesNotMatch(read('./'+p),/requireWindowsUpdatePublication|createWindowsUpdateMetadataPublication/)
 const owner=read('./windows-update-owner.mjs')
 assert.doesNotMatch(owner,/high-water\.json|intent\.json/)
 assert.match(owner,/windowsMetadataBinding:binding/)
 assert.match(owner,/inspectWindowsUpdateRevisionSnapshot/)
 const carrier=read('../windows/pair-carrier.mjs')
 assert.match(carrier,/windows\?input\.windowsPublication\.inspect\(\)\.intent:readFileSync/)
 const boot=read('../../apps/pair-web/standard-profile-boot.mjs')
 assert.match(boot,/final\.metadataSnapshotStamp!==selectedCandidate\.metadataSnapshotStamp/)
 const fixture=read('../../qualification/windows-rc3/canonical-windows-update-e2e.mjs')
 assert.doesNotMatch(fixture,/intent\.json|high-water\.json/)
 assert.match(fixture,/fixture\.metadata=\(\)=>metadataModule\.inspectWindowsUpdateRevisionSnapshot/)
})

test('qualification group admits only signed Meeting+KB with exact physical version-only changed members',async t=>{
 const {verifyCanonicalWindowsBaseline}=await import('./local-source.mjs')
 const {readCanonicalWindowsTargetPackages}=await import('./startup-update.mjs')
 for(const changedPayload of [false,true]){
  const f=fixture(t,{group:true,changedPayload}),published=f.publish(),obs=observeLocalPluginChannel({sourceRoot:f.publisherRoot,trust:f.trust,installed:f.installed,highWater:f.highWater,nowMs})
  const input={sourceRoot:f.publisherRoot,trust:f.trust,installed:f.installed,highWater:obs.proposedHighWater,nowMs}
  const verified=stageLocalPluginObjects(input,f.stageRoot)
  assert.equal(published.objects.filter(x=>x.endsWith('.tgz')).length,2);assert.equal(verified.verifiedChanged.length,2)
  const baseline=verifyCanonicalWindowsBaseline({catalogRoot:f.catalogRoot,catalogManifestSha256:sha(f.seal),installed:f.installed})
  const {canonicalWindowsQualificationRows}=await import('./local-source.mjs')
  const {changed}=canonicalWindowsQualificationRows(f.installed,verified)
  const args={catalogRoot:f.catalogRoot,baseline,stage:f.stageRoot,changed}
  if(changedPayload)assert.throws(()=>readCanonicalWindowsTargetPackages(args),{code:'PAIR_CANONICAL_STOPPED_COMPONENT_SCOPE'})
  else assert.deepEqual(readCanonicalWindowsTargetPackages(args).map(row=>row.name),[f.kbId,f.targetId])
  for(const wrong of [[changed[0]],[changed[1],changed[0]],[changed[0],changed[0]],[changed[0],changed[1],changed[1]]])assert.throws(()=>readCanonicalWindowsTargetPackages({...args,changed:wrong}))
 }
})

test('bounded KB qualification witness requires actual original, rejects extra vault/transient state and detects changed committed bytes',async t=>{
 const {inspectQualificationKbRetainedBytes}=await import('./windows-update-owner.mjs'),f=fixture(t)
 const profile=join(f.catalogRoot,'profile'),vaults=join(profile,'pair-kb-lite','vaults'),vault=join(vaults,'kb-fixture')
 mkdirSync(vault,{recursive:true})
 for(const name of ['manifests','sources','snapshots','scratch','drafts'])mkdirSync(join(vault,name))
 const bytes=Buffer.from('fixture original content'),manifest=Buffer.from(JSON.stringify({vaultId:'kb-fixture',documents:[{activeVersionId:'v-fixture',versions:[{versionId:'v-fixture',sha256:sha(bytes)}]}]}))
 writeFileSync(join(vault,'CURRENT'),JSON.stringify({manifestId:'m-fixture',sha256:sha(manifest)}));writeFileSync(join(vault,'manifests','m-fixture.json'),manifest)
 const original=join(vault,'sources','original.txt'),snapshot=join(vault,'snapshots','scaffold.md')
 writeFileSync(original,bytes);writeFileSync(snapshot,'fixture snapshot')
 // Exact starter names from KC init_vault.py, including literal spaces/&.
 const bases=join(vault,'snapshots','bases');mkdirSync(bases)
 const starter=['Architecture Catalog.base','Customer & Entity Directory.base','Recently Touched.base','Sources & Synthesis.base']
 for(const name of starter)writeFileSync(join(bases,name),'KC starter '+name)
 const pin=inspectQualificationKbRetainedBytes(profile);assert.match(pin,/^[a-f0-9]{64}$/)
 const {readUpdatePhysical}=await import('./local-source.mjs')
 assert.throws(()=>readUpdatePhysical(bases,starter[0],1024),{code:'PAIR_UPDATE_LOCAL_PATH'})
 const special=join(bases,starter[1]),specialBytes=readFileSync(special)
 writeFileSync(special,'mutated KC starter');assert.notEqual(inspectQualificationKbRetainedBytes(profile),pin);writeFileSync(special,specialBytes)
 const unexpected=join(bases,'Unexpected & arbitrary.base');writeFileSync(unexpected,'unexpected');assert.throws(()=>inspectQualificationKbRetainedBytes(profile));unlinkSync(unexpected)
 const alias=join(bases,starter[0]),aliasBytes=readFileSync(alias);unlinkSync(alias);linkSync(special,alias);assert.throws(()=>inspectQualificationKbRetainedBytes(profile));unlinkSync(alias);writeFileSync(alias,aliasBytes)
 if(process.platform!=='win32'){unlinkSync(alias);symlinkSync(special,alias);assert.throws(()=>inspectQualificationKbRetainedBytes(profile));unlinkSync(alias);writeFileSync(alias,aliasBytes)}
 writeFileSync(snapshot,'mutated snapshot');assert.notEqual(inspectQualificationKbRetainedBytes(profile),pin);writeFileSync(snapshot,'fixture snapshot')
 writeFileSync(original,'wrong original');assert.throws(()=>inspectQualificationKbRetainedBytes(profile));writeFileSync(original,bytes)
 const extra=join(vault,'scratch','unknown');writeFileSync(extra,'busy');assert.throws(()=>inspectQualificationKbRetainedBytes(profile));unlinkSync(extra)
 mkdirSync(join(vaults,'extra-vault'));assert.throws(()=>inspectQualificationKbRetainedBytes(profile));rmSync(join(vaults,'extra-vault'),{recursive:true})
 assert.equal(inspectQualificationKbRetainedBytes(profile),pin)
})
