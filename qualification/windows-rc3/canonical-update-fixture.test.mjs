import assert from 'node:assert/strict'
import {test} from 'node:test'
import {createHash,randomUUID} from 'node:crypto'
import {mkdirSync,mkdtempSync,realpathSync,rmSync,writeFileSync,readFileSync} from 'node:fs'
import {join} from 'node:path'
import {tmpdir} from 'node:os'
import {fixtureArchive} from '../../tests/fixtures/standard-roster-tar.mjs'
import {inspectStandardArchiveMembers} from '../../apps/pair-web/standard-archive-roster.mjs'
import {deriveQualificationMeetingArchive,qualificationMeetingVersion,qualificationSlot} from './canonical-update-fixture.mjs'
const sha=b=>createHash('sha256').update(b).digest('hex')
test('only version manifest changes, same member identities, no payload modification',()=>{
 const version='0.4.0-rc.1-pair.12',archiveBytes=fixtureArchive('@pair/meeting-notes',version,[{name:'package/lib/index.js',data:'export const original=true;'}])
 const oldSha=sha(archiveBytes),r=deriveQualificationMeetingArchive({archiveBytes,version,archiveSha256:oldSha})
 assert.equal(r.version,'0.4.0-rc.1-pair.13');assert.notEqual(r.archiveSha256,oldSha);assert.equal(sha(archiveBytes),oldSha)
 const parse=(bytes,v)=>inspectStandardArchiveMembers({archiveBytes:bytes,expectedName:'@pair/meeting-notes',expectedVersion:v,expectedArchiveSha256:sha(bytes),selected:['package.json','lib/index.js']})
 const old=parse(archiveBytes,version),next=parse(r.bytes,r.version)
 assert.deepEqual(old.selectedBytes.get('lib/index.js'),next.selectedBytes.get('lib/index.js'))
 assert.deepEqual(JSON.parse(next.selectedBytes.get('package.json')),{...JSON.parse(old.selectedBytes.get('package.json')),version:r.version})
 assert.equal(sha(next.rosterBytes),r.memberRosterSha256)
})
test('reject invalid original archive identity, non-Meeting and non-native baseline versions',()=>{
 const version='0.4.0-rc.1-pair.11',archiveBytes=fixtureArchive('@pair/skill-center',version)
 assert.throws(()=>deriveQualificationMeetingArchive({archiveBytes,version,archiveSha256:sha(archiveBytes)}))
 const good=fixtureArchive('@pair/meeting-notes',version);assert.throws(()=>deriveQualificationMeetingArchive({archiveBytes:good,version,archiveSha256:'a'.repeat(64)}))
 assert.throws(()=>qualificationMeetingVersion('0.1.1'));assert.throws(()=>qualificationMeetingVersion('0.4.0-rc.1-pair.0'))
})
test('two separate fixed hosted scenario slots only',()=>{
 const work='/synthetic/Q',localAppData='/synthetic/Profile'
 const a=qualificationSlot({scenario:'success',work,localAppData}),b=qualificationSlot({scenario:'rollback',work,localAppData})
 for(const key of Object.keys(a))assert.notEqual(a[key],b[key])
 assert.throws(()=>qualificationSlot({scenario:'production',work,localAppData}))
})

import {assertObservedHandoff,observedPanelValue,sameOriginDraftScope,isNativeSendEndpoint,createNativeSendObserver,nativeSessionId,sessionWitness,meetingWitness} from './canonical-update-browser.mjs'
const observedFixture={releaseIdentity:'a'.repeat(64),prior:{id:'@pair/meeting-notes',version:'0.4.0-rc.1-pair.12'},target:{id:'@pair/meeting-notes',version:'0.4.0-rc.1-pair.13',artifact:{bytes:1234}}}
const u1='00000000-0000-4000-8000-000000000001',u2='00000000-0000-4000-8000-000000000002',u3='00000000-0000-4000-8000-000000000003'
function observation(phase){
 const f=observedFixture
 return [
  {action:'notice',phase:'detected',releaseIdentity:f.releaseIdentity,metadataVerified:true},
  {action:'prepare-detected',phase:'staged',releaseIdentity:f.releaseIdentity,generation:u1,stageVerified:true,plannedHandoffQualification:true,
   installAuthorized:false,changed:[{id:f.target.id,version:f.target.version,oldVersion:f.prior.version,bytes:1234}],totalBytes:1234},
  {action:'handoff-start',phase:'starting'}, {action:'handoff-status',phase:'terminal',ended:true,finalReadAccepted:true,successorQualification:true},
  {action:'handoff-successor-status',phase,stageGeneration:u1,releaseIdentity:f.releaseIdentity,attemptId:u2,carrierGeneration:u3,installAuthorized:false}
 ]
}
test('observer requires the original actual panel sequence, pinned one-change target, final read and expected successor',()=>{
 for(const [scenario,phase] of [['success','ready'],['rollback','rolled-back']]){
  const events=observation(phase),input={events,fixture:observedFixture,scenario}
  assert.equal(assertObservedHandoff(input).phase,phase)
  assert.throws(()=>assertObservedHandoff({...input,events:events.slice(0,-1)}))
  assert.throws(()=>assertObservedHandoff({...input,events:[...events,events[2]]}))
  assert.throws(()=>assertObservedHandoff({...input,events:events.map(x=>x.action==='prepare-detected'?{...x,plannedHandoffQualification:false}:x)}))
  assert.throws(()=>assertObservedHandoff({...input,events:events.map(x=>x.action==='handoff-status'?{...x,finalReadAccepted:false}:x)}))
  assert.throws(()=>assertObservedHandoff({...input,events:events.map(x=>x.action==='handoff-successor-status'?{...x,releaseIdentity:'b'.repeat(64)}:x)}))
  assert.throws(()=>assertObservedHandoff({...input,events:events.map(x=>x.action==='handoff-successor-status'?{...x,phase:phase==='ready'?'rolled-back':'ready'}:x)}))
 }
})
test('browser observation never retains raw grant or bootstrap URL, cold draft scopes origin',()=>{
 const observed=observedPanelValue('/api/pair-enterprise-update-qualification/handoff-status',{phase:'terminal',finalReadAccepted:true,grant:{secret:'never retain'},url:'http://loopback/?token=never',rawBody:'never'})
 assert.equal(observed.action,'handoff-status');assert.equal(observed.finalReadAccepted,true)
 assert(!/grant|secret|token=|rawBody/.test(JSON.stringify(observed)))
 assert.equal(sameOriginDraftScope('http://127.0.0.1:1111','http://127.0.0.1:1111'),'same-origin-required')
 assert.equal(sameOriginDraftScope('http://127.0.0.1:1111','http://127.0.0.1:2222'),'unverified-different-origin')
})

test('ordinary Pi and alternate native send attempts are forbidden before any persistence or result',()=>{
 const observer=createNativeSendObserver()
 for(const endpoint of ['session/prompt','session/submitText','session/send','session/sendMessage','session/followup','session/submitProviderPreviewText']){
  assert(isNativeSendEndpoint(endpoint),'native mux attempt must be counted')
  assert(isNativeSendEndpoint('/api/'+endpoint),'native HTTP attempt must be counted before a response')
  assert(observer.frame({type:'open',endpoint}))
  assert(observer.http('/api/'+endpoint),'actual HTTP observer must count and refuse immediately')
 }
 // No reply, persistence, or successful inference event has occurred.
 assert.equal(observer.count(),12)
 assert(observer.frame({type:'client-request',method:'session/prompt'}))
 assert(!observer.frame({type:'open',endpoint:'session/list'}))
 assert(!observer.http('/api/session/rename'))
 assert.equal(observer.count(),13)
 for(const endpoint of ['session/rename','session/create','session/list','session/historyProviderPreviewText','/api/pair-meetings/edit'])assert(!isNativeSendEndpoint(endpoint))
 assert(!isNativeSendEndpoint(undefined))
})


test('ordinary native minted session identifiers remain exact and distinct from Meeting and grant UUIDs',t=>{
 const actualGenerator=readFileSync(new URL('../../packages/host-integration/session-controller-native/src/agent.ts',import.meta.url),'utf8')
 assert(actualGenerator.includes('brandString<SessionId>(`session-${randomUUID()}`)'))
 const native='session-'+randomUUID()
 assert(nativeSessionId(native));assert(!nativeSessionId(native.slice(8)))
 for(const invalid of [undefined,null,7,'session-abc','../'+native,native+'/child',native.toUpperCase(),'session-'+u1.slice(0,14)+'3'+u1.slice(15)])assert(!nativeSessionId(invalid))
 const profile=realpathSync(mkdtempSync(join(tmpdir(),'pair-session-witness-')));t.after(()=>rmSync(profile,{recursive:true,force:true}))
 const dir=join(profile,'sessions','workspace',native);mkdirSync(dir,{recursive:true})
 const bytes=Buffer.from('synthetic existing primary body');writeFileSync(join(dir,'session.v4.jsonl.zstd'),bytes)
 assert.deepEqual(sessionWitness(profile,native),{name:'session.v4.jsonl.zstd',sha256:sha(bytes),bytes:bytes.length})
 assert.throws(()=>sessionWitness(profile,native.slice(8)));assert.throws(()=>meetingWitness(profile,native))
 const events=observation('ready').map(x=>x.action==='prepare-detected'?{...x,generation:native}:x)
 assert.throws(()=>assertObservedHandoff({events,fixture:observedFixture,scenario:'success'}))
})

test('browser fixture retains only closed native notice diagnostics and actual bounded read metrics',()=>{
 const input={phase:'unavailable',plannedHandoffQualification:true,installAuthorized:false,
  qualificationMetadataDiagnostic:{step:'high-water-publish',code:'PAIR_UPDATE_WIN_PUBLICATION_UNKNOWN',nativePhase:'replace-file',nativeCauseCode:'PAIR_UPDATE_WIN_NATIVE_PUBLICATION',win32Error:32,raw:'SECRET'},
  readMetrics:{metadataAttempts:3,metadataReads:3,metadataBytes:1200,archiveAttempts:0,archiveReads:0,archiveBytes:0,elapsedMs:12.5,raw:'SECRET'}}
 const value=observedPanelValue('/api/pair-enterprise-update-qualification/notice',input)
 assert.equal(value.phase,'unavailable');assert.equal(value.installAuthorized,false)
 assert.deepEqual(value.qualificationMetadataDiagnostic,{step:'high-water-publish',code:'PAIR_UPDATE_WIN_PUBLICATION_UNKNOWN',nativePhase:'replace-file',nativeCauseCode:'PAIR_UPDATE_WIN_NATIVE_PUBLICATION',win32Error:32})
 assert.deepEqual(value.readMetrics,{metadataAttempts:3,metadataReads:3,metadataBytes:1200,archiveAttempts:0,archiveReads:0,archiveBytes:0,elapsedMs:12.5})
 const wrong=observedPanelValue('/api/pair-enterprise-update-qualification/notice',{...input,qualificationMetadataDiagnostic:{...input.qualificationMetadataDiagnostic,code:'PAIR_UPDATE_SECRET',nativePhase:'SECRET',nativeCauseCode:'SECRET',win32Error:1e20},readMetrics:{metadataReads:'SECRET',archiveReads:-1}})
 assert.deepEqual(wrong.qualificationMetadataDiagnostic,{step:'high-water-publish',code:'unclassified'});assert.equal(wrong.readMetrics,undefined)
 assert(!JSON.stringify([value,wrong]).includes('SECRET'))
 assert.equal(observedPanelValue('/api/pair-enterprise-update-qualification/notice',{...input,qualificationMetadataDiagnostic:{step:'SECRET'}}).qualificationMetadataDiagnostic,undefined)
})
