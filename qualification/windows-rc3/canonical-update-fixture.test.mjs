import assert from 'node:assert/strict'
import {test} from 'node:test'
import {createHash,randomUUID} from 'node:crypto'
import {mkdirSync,mkdtempSync,realpathSync,rmSync,writeFileSync,readFileSync} from 'node:fs'
import {join} from 'node:path'
import {tmpdir} from 'node:os'
import {fixtureArchive} from '../../tests/fixtures/standard-roster-tar.mjs'
import {inspectStandardArchiveMembers} from '../../apps/pair-web/standard-archive-roster.mjs'
import {canonicalProductVersions} from '../../apps/pair-web/canonical-product-cohort.mjs'
import {deriveQualificationMeetingArchive,deriveQualificationKbArchive,qualificationKbVersion,qualificationMeetingVersion,qualificationSlot} from './canonical-update-fixture.mjs'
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

import {assertObservedHandoff,observedPanelValue,sameOriginDraftScope,isNativeSendEndpoint,createNativeSendObserver,nativeSessionId,sessionWitness,meetingWitness,retainedSessionObservation,observeSelectedResumeMarker,createNativeHandoffWireObservation,createNativeHandoffHttpObservation,createNativeStatusHttpObservation,nativeSessionFixtureArguments,assertNativeSessionFixtureWireContract,createSuccessorNetworkObservation,classifyVisiblePlannedStatus,createCarrierUpdateHandoffObservation} from './canonical-update-browser.mjs'
const observedFixture={releaseIdentity:'a'.repeat(64),prior:{id:'@pair/meeting-notes',version:'0.4.0-rc.1-pair.12'},target:{id:'@pair/meeting-notes',version:'0.4.0-rc.1-pair.13',artifact:{bytes:1234}}}
const u1='00000000-0000-4000-8000-000000000001',u2='00000000-0000-4000-8000-000000000002',u3='00000000-0000-4000-8000-000000000003'
function observation(phase){
 const f=observedFixture
 return [
  {action:'notice',phase:'detected',releaseIdentity:f.releaseIdentity,metadataVerified:true},
  {action:'prepare-detected',phase:'staged',releaseIdentity:f.releaseIdentity,generation:u1,stageVerified:true,plannedHandoffQualification:true,
   installAuthorized:false,changed:[{id:f.target.id,version:f.target.version,oldVersion:f.prior.version,bytes:1234}],totalBytes:1234},
  {action:'handoff-arm',phase:'armed',attemptId:u2,stageGeneration:u1,releaseIdentity:f.releaseIdentity}, {action:'handoff-start',phase:'starting'}, {action:'handoff-status',phase:'finalizing',ended:true,finalReadEligible:true,installAuthorized:false}, {action:'handoff-status',phase:'terminal',ended:true,finalReadAccepted:true,successorQualification:true},
  {action:'handoff-successor-status',phase,stageGeneration:u1,releaseIdentity:f.releaseIdentity,attemptId:u2,carrierGeneration:u3,installAuthorized:false}
 ]
}
test('native fixture uses the exact generated named Typert args for list, create, rename',()=>{
 const empty={},request={cwd:'fixture'}
 assert.deepEqual(nativeSessionFixtureArguments('list',empty),{_request:empty})
 assert.deepEqual(nativeSessionFixtureArguments('create',request),{request})
 assert.deepEqual(nativeSessionFixtureArguments('rename',request),{request})
 assert.throws(()=>nativeSessionFixtureArguments('prompt',{}))
 const descriptors=['create','rename','list'].map(method=>({id:'@deepseek-ai/dsh-api-session-controller#session/'+method,parameters:[{name:method==='list'?'_request':'request'}]}))
 assert.doesNotThrow(()=>assertNativeSessionFixtureWireContract(descriptors))
 assert.throws(()=>assertNativeSessionFixtureWireContract(descriptors.map(x=>x.id.endsWith('/list')?{...x,parameters:[{name:'request'}]}:x)))
 assert.throws(()=>assertNativeSessionFixtureWireContract([...descriptors,descriptors[0]]))
})
test('ordinary native status polling retains bounded fixed HTTP categories without raw response bodies',()=>{
 const seen=createNativeStatusHttpObservation()
 for(let n=0;n<600;n++){seen.request();seen.response(403);seen.failed()}
 for(const value of [200,400,401,409,503,418,undefined,'secret',99])seen.response(value)
 assert.deepEqual(seen.snapshot(),{requests:512,responses:{200:1,400:1,401:1,403:512,409:1,503:1,other:1},networkFailures:512})
 assert(!JSON.stringify(seen.snapshot()).includes('secret'))
})
test('observer requires the original actual panel sequence, pinned one-change target, final read and expected successor',()=>{
 for(const [scenario,phase] of [['success','ready'],['rollback','rolled-back']]){
  const events=observation(phase),input={events,fixture:observedFixture,scenario}
  assert.equal(assertObservedHandoff(input).phase,phase)
  assert.throws(()=>assertObservedHandoff({...input,events:events.slice(0,-1)}))
  assert.throws(()=>assertObservedHandoff({...input,events:[...events,events.find(x=>x.action==='handoff-start')]}))
  assert.throws(()=>assertObservedHandoff({...input,events:events.filter(x=>x.phase!=='finalizing')}));assert.throws(()=>assertObservedHandoff({...input,events:[...events,events.find(x=>x.phase==='finalizing')]}))
  assert.throws(()=>assertObservedHandoff({...input,events:events.map(x=>x.action==='prepare-detected'?{...x,plannedHandoffQualification:false}:x)}))
  assert.throws(()=>assertObservedHandoff({...input,events:events.map(x=>x.action==='handoff-status'?{...x,finalReadAccepted:false}:x)}))
  assert.throws(()=>assertObservedHandoff({...input,events:events.map(x=>x.action==='handoff-successor-status'?{...x,releaseIdentity:'b'.repeat(64)}:x)}))
  assert.throws(()=>assertObservedHandoff({...input,events:events.map(x=>x.action==='handoff-successor-status'?{...x,phase:phase==='ready'?'rolled-back':'ready'}:x)}))
  assert.throws(()=>assertObservedHandoff({...input,events:events.map(x=>x.action==='handoff-successor-status'?{...x,attemptId:u3}:x)}))
  assert.throws(()=>assertObservedHandoff({...input,events:[...events,events.at(-1)]}))
 }
})
test('successor durable network observer requires original exact request/header/body and never accepts future or malformed evidence',async()=>{
 const origin='http://127.0.0.1:1111',url=origin+'/api/pair-enterprise-update-qualification/handoff-successor-status'
 const binding={attemptId:u2,stageGeneration:u1,releaseIdentity:observedFixture.releaseIdentity},body={phase:'ready',...binding,carrierGeneration:u3,installAuthorized:false}
 const request=(id='1',body=binding)=>({requestId:id,request:{method:'POST',url,postData:JSON.stringify(body)}})
 const response=(id='1',status=200)=>({requestId:id,response:{url,status}})
 for(const phase of ['ready','rolled-back']){
  const o=createSuccessorNetworkObservation(origin,async()=>({body:JSON.stringify({...body,phase}),base64Encoded:false}))
  o.arm();o.request(request());o.response(response());o.markReload();await o.finished({requestId:'1'})
  assert.equal((await o.atReload()).phase,phase);assert.deepEqual(o.snapshot(),{requests:1,successfulHeaders:1,failures:0,invalid:false})
 }
 const neg=async(mutator,output=body)=>{
  const o=createSuccessorNetworkObservation(origin,async()=>({body:JSON.stringify(output),base64Encoded:false}))
  o.arm();await mutator(o);assert.equal(await o.atReload(5),undefined)
 }
 for(const bad of [{...body,attemptId:u1},{...body,stageGeneration:u2},{...body,releaseIdentity:'b'.repeat(64)},{...body,installAuthorized:true},{...body,raw:'SECRET'},{...body,phase:'waiting'}])await neg(async o=>{o.request(request());o.response(response());o.markReload();await o.finished({requestId:'1'})},bad)
 await neg(async o=>{o.markReload();o.request(request());o.response(response());await o.finished({requestId:'1'})}) // no future response
 await neg(async o=>{o.request(request('1',{...binding,raw:'SECRET'}));o.response(response());o.markReload()})
 await neg(async o=>{o.request(request());o.response(response());o.request(request('2'));o.response(response('2'));o.markReload();await o.finished({requestId:'1'})})
 await neg(async o=>{o.request(request());o.response(response());o.markReload();o.failed({requestId:'1'})})
 await neg(async o=>{o.request(request());o.response(response());o.markReload()}) // no completed body
 await neg(async o=>{o.request(request());o.response(response('1',409));o.markReload();await o.finished({requestId:'1'})})
 await neg(async o=>{o.request(request());o.failed({requestId:'1'});o.response(response());o.markReload();await o.finished({requestId:'1'})})
 await neg(async o=>{o.request(request());o.response(response());o.markReload();o.request(request('2'));await o.finished({requestId:'1'})})
})
test('browser observation never retains raw grant or bootstrap URL, cold draft scopes origin',()=>{
 const observed=observedPanelValue('/api/pair-enterprise-update-qualification/handoff-status',{phase:'terminal',finalReadAccepted:true,grant:{secret:'never retain'},url:'http://loopback/?token=never',rawBody:'never'})
 assert.equal(observed.action,'handoff-status');assert.equal(observed.finalReadAccepted,true)
 assert(!/grant|secret|token=|rawBody/.test(JSON.stringify(observed)))
 const arm=observedPanelValue('/api/pair-enterprise-update-qualification/handoff-arm',{phase:'armed',grant:{attemptId:{secret:'never'},stageGeneration:'secret',releaseIdentity:'secret'},attemptId:'secret',releaseIdentity:'secret',stageGeneration:'secret'})
 assert(!JSON.stringify(arm).includes('secret'))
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

test('fixture retains exact physical original session bytes, never accepts a later append or replacement',t=>{
 const profile=realpathSync(mkdtempSync(join(tmpdir(),'pair-retained-session-')));t.after(()=>rmSync(profile,{recursive:true,force:true}))
 const id='session-'+randomUUID(),dir=join(profile,'sessions','workspace',id);mkdirSync(dir,{recursive:true})
 const path=join(dir,'session.v4.jsonl'),raw=Buffer.from('synthetic original bytes'),accepted={seq:0,title:'synthetic'}
 writeFileSync(path,raw)
 const baseline={sample:{witness:sessionWitness(profile,id),raw},accepted}
 const absentSource=join(profile,'no-private-parser')
 assert.deepEqual(retainedSessionObservation(profile,id,baseline,absentSource),{exact:true})
 assert.deepEqual(observeSelectedResumeMarker(profile,id,baseline,absentSource),{state:'pending'})
 writeFileSync(path,Buffer.concat([raw,Buffer.from('later append')]))
 assert.deepEqual(retainedSessionObservation(profile,id,baseline,absentSource),{exact:false,difference:'prefix-extended',decoded:'unqualified'})
 writeFileSync(path,Buffer.alloc(raw.length,1))
 assert.deepEqual(retainedSessionObservation(profile,id,baseline,absentSource),{exact:false,difference:'same-size-bytes',decoded:'unqualified'})
 assert.deepEqual(observeSelectedResumeMarker(profile,id,baseline,absentSource),{state:'invalid',difference:'changed-prefix'})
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

test('actual pre-click wire census is complete only for one active mux with twelve exact typed initial sources and selected session',()=>{
 const wire=createNativeHandoffWireObservation(),selected='session-'+randomUUID(),client=randomUUID()
 const names={'session/control':'baseline','session/follow':'snapshot','remoteAccess/follow':'baseline','pluginEvents/follow':'baseline','account/watch':'snapshot','connectorAccounts/watch':'item','sessionStatus/follow':'baseline','terminal/watch':'item','job/list':'rows','workspace/follow':'baseline','deviceHub/presence':'item','$events':'ready'}
 const ids=Object.fromEntries(Object.keys(names).map((name,i)=>[name,i+1]))
 const open=(name,id=ids[name],which=selected)=>wire.frame(1,'out',{type:'open',streamId:id,endpoint:name,payload:{args:{request:{address:{sessionId:which}}}}})
 const initial=(name,id=ids[name],which=selected)=>wire.frame(1,'in',{type:'item',streamId:id,value:{...names[name]==='item'?{}:{type:names[name]},header:{id:which},clientId:client}})
 assert.equal(wire.snapshot(selected).ready,false);wire.open(1)
 for(const name of Object.keys(names)){open(name);if(name!=='sessionStatus/follow')initial(name)}
 let status=wire.snapshot(selected)
 assert.equal(status.ready,false);assert.deepEqual(status.missingInitial,['sessionStatus/follow'])
 initial('sessionStatus/follow');status=wire.snapshot(selected)
 assert.deepEqual(status,{ready:true,activeMuxes:1,activeStreams:12,missing:[],missingOptional:[],duplicate:[],missingInitial:[],unexpectedStreams:0,selectedFollowMatch:true,eventClientReady:true,overflow:false})
 assert(!JSON.stringify(status).includes(selected));assert(!JSON.stringify(status).includes(client))
 wire.open(2);assert.equal(wire.snapshot(selected).ready,false);wire.close(2)
 // Retired stream baseline cannot qualify a replacement of same endpoint.
 wire.frame(1,'out',{type:'cancel',streamId:ids['session/follow']})
 assert.deepEqual(wire.snapshot(selected).missing,['session/follow'])
 open('session/follow',30,'session-'+randomUUID());initial('session/follow',30)
 assert.equal(wire.snapshot(selected).selectedFollowMatch,false)
 wire.frame(1,'in',{type:'end',streamId:30});open('session/follow',31)
 assert.equal(wire.snapshot(selected).ready,false);initial('session/follow',31);assert.equal(wire.snapshot(selected).ready,true)
 open('session/control',32);assert.deepEqual(wire.snapshot(selected).duplicate,['session/control'])
 wire.frame(1,'in',{type:'error',streamId:32});assert.equal(wire.snapshot(selected).ready,true)
 open('foreign-private-endpoint',33);assert.equal(wire.snapshot(selected).unexpectedStreams,1);assert(!JSON.stringify(wire.snapshot(selected)).includes('foreign-private-endpoint'))
 wire.close(1);assert.equal(wire.snapshot(selected).activeMuxes,0)
})

test('selected cold resume requires one actual new mux activate follow and matching native snapshot',()=>{
 const wire=createNativeHandoffWireObservation(),selected='session-'+randomUUID(),foreign='session-'+randomUUID()
 const open=(epoch,id,which,activate)=>wire.frame(epoch,'out',{type:'open',streamId:id,endpoint:'session/follow',payload:{args:{request:{address:{kind:'session',sessionId:which},activate}}}})
 const snapshot=(epoch,id,which)=>wire.frame(epoch,'in',{type:'item',streamId:id,value:{type:'snapshot',header:{id:which}}})
 wire.open(1);open(1,1,selected,true);snapshot(1,1,selected)
 assert(wire.activatedFollow(selected,1));assert(!wire.activatedFollow(selected,2));wire.close(1)
 wire.open(2);open(2,2,selected,false);snapshot(2,2,selected);assert(!wire.activatedFollow(selected,2))
 wire.frame(2,'in',{type:'end',streamId:2});open(2,3,selected,true);snapshot(2,3,foreign);assert(!wire.activatedFollow(selected,2))
 wire.frame(2,'in',{type:'end',streamId:3});open(2,4,selected,true);assert(!wire.activatedFollow(selected,2))
 snapshot(2,4,selected);assert(wire.activatedFollow(selected,2));assert(!wire.activatedFollow(foreign,2))
 wire.open(3);assert(!wire.activatedFollow(selected,2));wire.close(3);wire.close(2);assert(!wire.activatedFollow(selected,2))
})
test('handoff request observer keeps bounded non-2xx headers, body state, network failure and closed diagnosis without raw payload',()=>{
 const http=createNativeHandoffHttpObservation();http.request('handoff-arm')
 assert.equal(http.result('handoff-arm'),null)
 const at=http.headers('handoff-arm',400)
 assert.equal(http.result('handoff-arm'),null)
 assert.equal(http.snapshot()['handoff-arm'].responses[0].phase,'body-pending')
 http.body('handoff-arm',at,{error:'private payload',qualificationHandoffDiagnostic:{phase:'native-client',code:'PAIR_PLANNED_UPDATE_OBSERVER_UNCONFIRMED',raw:'SECRET'}})
 assert.deepEqual(http.result('handoff-arm'),{status:400,phase:'unclassified',diagnostic:{phase:'native-client',code:'PAIR_PLANNED_UPDATE_OBSERVER_UNCONFIRMED'}})
 http.request('handoff-start');http.failed('handoff-start')
 assert.deepEqual(http.result('handoff-start'),{networkFailed:true})
 const hidden=http.headers('handoff-start',403);http.body('handoff-start',hidden,{phase:'SECRET',qualificationHandoffDiagnostic:{phase:'business-owners',code:'SECRET'}})
 assert.deepEqual(http.snapshot()['handoff-start'],{requests:1,responses:[{status:403,phase:'unclassified',diagnostic:{phase:'business-owners',code:'unclassified'}}],networkFailures:1})
 assert(!JSON.stringify(http.snapshot()).includes('SECRET'))
 const successful=createNativeHandoffHttpObservation();successful.request('handoff-arm');const i=successful.headers('handoff-arm',200);successful.body('handoff-arm',i,{phase:'armed',grant:'not-retained'})
 assert.deepEqual(successful.result('handoff-arm'),{status:200,phase:'armed'})
 assert.equal(classifyVisiblePlannedStatus(['private',' Recovery not yet confirmed ']),'unknown')
 assert.equal(classifyVisiblePlannedStatus(['Update not executed']),'refused')
 assert.equal(classifyVisiblePlannedStatus(['__proto__','constructor']),'not-visible')
 assert.equal(classifyVisiblePlannedStatus(['正在准备安全重启']),'arming')
})

test('original Restart remains one click without new wire readiness gate or synthetic action',()=>{
 const source=readFileSync(new URL('./canonical-update-browser.mjs',import.meta.url),'utf8'),runner=source.slice(source.indexOf('export async function runNativeUpdateBrowser'),source.indexOf('export async function verifyNativeColdBrowser'))
 const before=runner.slice(runner.indexOf('const before=view.stats()'),runner.indexOf('const arm=await until'))
 assert.match(before,/wireAtClick=view\.handoffWire\.snapshot\(seeded\.session\.id\)/)
 assert.match(before,/readiness=\{\.\.\.wireAtClick,buttonEnabled:true,enabledBeforeReady:!wireAtClick\.ready\}/)
 assert.equal(before.split('await restart.click()').length,2)
 assert.doesNotMatch(before,/if\s*\(readiness|until\([^\n]*handoffWire|\.evaluate\(|\.route\(|\.waitFor\(/)
 assert.match(runner,/view\.handoffHttp\.result\('handoff-arm'\),15000/)
 assert.match(runner,/view\.handoffHttp\.result\('handoff-start'\),22000/)
})

test('qualification handoff diagnostic classifies original throw, never success or unauthorized refusal',async()=>{
 const {createPlannedClientHandoff,qualificationHandoffArmDiagnostic}=await import('../../distribution/enterprise-update/planned-client-handoff.mjs')
 const profile={},loader={},web={},peer={principal:{kind:'owner'},signal:new AbortController().signal},generation=randomUUID(),clientId=randomUUID(),releaseIdentity=sha('fixture')
 const known=Error('PAIR_PLANNED_UPDATE_OBSERVER_UNCONFIRMED'),other=Error('PRIVATE_PATH')
 let failure=known,mode='gateway'
 const gateway={observePlannedUpdateClient(){if(mode==='gateway')throw failure;return {streams:[],valid:()=>true}}}
 const ctx={fiber:{uid:0},get(name){return {profileContext:profile,typertGateway:gateway,webServer:web,loader}[name]}};ctx[Symbol.for('cordis.root')]=ctx
 const handoff=createPlannedClientHandoff(ctx,{status(){throw failure}})
 const input={clientId,stageGeneration:generation,releaseIdentity}
 const refused=handoff.arm({principal:{kind:'guest'}},input);assert.deepEqual(refused,{phase:'refused',restartEligible:false,installAuthorized:false})
 assert.deepEqual(qualificationHandoffArmDiagnostic(refused),{phase:'owner-input',code:'refused'})
 for(const error of [known,other]){failure=error;assert.throws(()=>handoff.arm(peer,input),e=>e===error)
  assert.deepEqual(qualificationHandoffArmDiagnostic(error),{phase:'native-client',code:error===known?'PAIR_PLANNED_UPDATE_OBSERVER_UNCONFIRMED':'unclassified'})}
 mode='stage';failure=Error('PAIR_UPDATE_WIN_PUBLICATION_UNKNOWN')
 assert.throws(()=>handoff.arm(peer,input),e=>e===failure)
 assert.deepEqual(qualificationHandoffArmDiagnostic(failure),{phase:'stage-binding',code:'PAIR_UPDATE_WIN_PUBLICATION_UNKNOWN'})
 assert.equal(qualificationHandoffArmDiagnostic(Error('unknown')),undefined)
 const route=readFileSync(new URL('../../distribution/enterprise-update/native-panel/index.mjs',import.meta.url),'utf8')
 assert.match(route,/windows&&path===prefix\+'\/handoff-arm'\?qualificationHandoffArmDiagnostic\(error\):undefined/)
 assert.match(route,/reply\(res,400,\{error:'invalid-request',\.\.\.diagnostic\?\{qualificationHandoffDiagnostic:diagnostic\}/)
})

test('actual observer distinguishes blank 10/11 presentation roster and exact planned old mux terminal',()=>{
 const types={'session/control':'baseline','session/follow':'snapshot','remoteAccess/follow':'baseline','pluginEvents/follow':'baseline','account/watch':'snapshot','connectorAccounts/watch':'item','sessionStatus/follow':'baseline','terminal/watch':'item','job/list':'rows','workspace/follow':'baseline','deviceHub/presence':'item','$events':'ready'}
 const selected='session-'+randomUUID(),client=randomUUID(),final=['workspace/follow','deviceHub/presence','$events']
 for(const omission of [[],['job/list'],['terminal/watch'],['terminal/watch','job/list']]){
  for(const fault of ['none','error','cancel','foreign-grant','late-open','events-early','premature-close']){
   const wire=createNativeHandoffWireObservation()
   wire.open(1);const streams=Object.keys(types).filter(x=>!omission.includes(x)).map(endpoint=>({id:randomUUID(),endpoint}))
   for(const row of streams){
    wire.frame(1,'out',{type:'open',streamId:row.id,endpoint:row.endpoint,payload:{args:{request:{address:{sessionId:selected}}}}})
    wire.frame(1,'in',{type:'item',streamId:row.id,value:{...types[row.endpoint]==='item'?{}:{type:types[row.endpoint]},header:{id:selected},clientId:client}})
   }
   const census=wire.snapshot(selected);assert.equal(census.ready,true);assert.deepEqual(census.missingOptional,omission)
   wire.seal()
   const grant={attemptId:randomUUID(),profileId:randomUUID(),stageGeneration:randomUUID(),releaseIdentity:'a'.repeat(64),clientId:client,streams}
   wire.acceptArm(grant)
   const order=[...streams.filter(row=>!final.includes(row.endpoint)),...final.map(endpoint=>streams.find(row=>row.endpoint===endpoint))]
   if(fault==='late-open')wire.frame(1,'out',{type:'open',streamId:randomUUID(),endpoint:'job/list'})
   if(fault==='events-early'){const [e]=order.splice(-1);order.unshift(e)}
   if(fault==='premature-close')wire.close(1)
   for(const [i,row] of order.entries())wire.frame(1,i===0&&fault==='cancel'?'out':'in',{type:i===0&&fault==='cancel'?'cancel':i===0&&fault==='error'?'error':'end',streamId:row.id,plannedUpdate:i===1&&fault==='foreign-grant'?{...grant,attemptId:randomUUID()}:grant})
   wire.close(1)
   const result=wire.terminal();assert.equal(result.confirmed,fault==='none')
   if(fault==='none'){assert.equal(result.plannedEnds,12-omission.length);assert.equal(result.finalEnds,3);assert.equal(result.originalMuxClosed,true)}
   assert(!JSON.stringify(result).includes(client))
  }
 }
})

test('native panel refuses known unavailable pre-arm without requests or guessed success; network uncertainty remains unknown',async()=>{
 const {createUpdateClientSource}=await import('../../distribution/enterprise-update/native-panel/src/client/update-source.ts')
 const data={phase:'staged',stageVerified:true,plannedHandoffQualification:true,generation:randomUUID(),releaseIdentity:'a'.repeat(64)}
 for(const [bridge,response,expected,count] of [[undefined,'never','refused',0],[()=>({clientId:undefined}),'never','refused',0],[()=>({clientId:randomUUID(),arm(){throw Error('must not arm')},resume(){return false}}),'refused','refused',1],[()=>({clientId:randomUUID(),arm(){throw Error('must not arm')},resume(){return false}}),'network','unknown',1]]){
  let requests=0
  const source=createUpdateClientSource(async()=>{requests++;if(response==='network'||response==='never')throw Error('unconfirmed');return {phase:response}},60000,bridge)
  await source.beginHandoff(data)
  assert.equal(source.getSnapshot().planned,expected);assert.equal(requests,count);source.dispose()
 }
})


test('original Carrier reversible refusal ends the pending fixture promptly and retains closed safe stages only',()=>{
 const observer=createCarrierUpdateHandoffObservation();observer.result()
 assert(observer.accept({type:'pair-carrier-update-handoff-stage',phase:'request-observed',elapsedMs:0}))
 assert(observer.accept({type:'pair-carrier-update-handoff-stage',phase:'binding-ready',elapsedMs:1200}))
 assert(!observer.accept({type:'pair-carrier-update-handoff-stage',phase:'binding-ready',elapsedMs:1300}))
 assert(!observer.accept({type:'pair-carrier-update-handoff-stage',phase:'unknown-private',elapsedMs:1400}))
 assert(!observer.accept({type:'pair-carrier-update-refused',reason:'native-dispose-unconfirmed'}));observer.result()
 assert(!observer.accept({type:'pair-carrier-update-refused',reason:'unsupported-participant',raw:'SECRET'}));observer.result()
 assert(observer.accept({type:'pair-carrier-update-handoff-claim',phase:'expired',elapsedMs:20001}));assert(!observer.accept({type:'pair-carrier-update-handoff-claim',phase:'accepted',elapsedMs:20002}))
 assert(observer.accept({type:'pair-carrier-update-refused',reason:'unsupported-participant'}))
 assert.throws(()=>observer.result(),/Native Carrier reversible refusal: unsupported-participant/)
 assert(!observer.accept({type:'pair-carrier-update-refused',reason:'admission-drain-failed'}))
 assert.deepEqual(observer.snapshot(),{stages:[{phase:'request-observed',elapsedMs:0},{phase:'binding-ready',elapsedMs:1200}],claim:{phase:'expired',elapsedMs:20001},refusal:'unsupported-participant',drain:[]})
})


test('post-stop Carrier transaction stages require positive original closed-child observation and remain bounded',()=>{
 const observer=createCarrierUpdateHandoffObservation()
 const stage=(phase,elapsedMs=1,extra={})=>observer.accept({type:'pair-carrier-update-handoff-stage',phase,elapsedMs,...extra})
 assert(!stage('post-stop-enter'));assert(!stage('post-stop-unknown'));observer.result()
 for(const phase of ['request-observed','live-stage-verified','adapters-prepared','binding-ready','handoff-stop-requested'])assert(stage(phase))
 assert(observer.accept({type:'pair-carrier-update-handoff-drain',diagnostic:{phase:'stopped',elapsedMs:2,kind:'owned-native-update-stopped-qualification'}}))
 const post=['post-stop-enter','stopped-authority-consumed','native-profile-lock','prior-installed-verified','applying','native-mutated','native-verified','cold-start','cold-ready','terminal-verified','successor-ready-sent']
 for(const [i,phase] of post.entries())assert(stage(phase,i+3))
 assert(!stage('applying',100));assert(!stage('post-stop-secret',100));assert(!stage('post-stop-unknown',100,{raw:'SECRET'}))
 observer.result();assert(stage('post-stop-unknown',100));assert.throws(()=>observer.result(),/Native Carrier post-stop unknown/)
 assert.equal(observer.snapshot().stages.length,5+post.length+1)
 assert(!JSON.stringify(observer.snapshot()).includes('SECRET'))
 const blocked=createCarrierUpdateHandoffObservation()
 assert(blocked.accept({type:'pair-carrier-update-handoff-drain',diagnostic:{phase:'stopped',elapsedMs:5,kind:'owned-native-update-stopped-qualification'}}))
 assert(blocked.accept({type:'pair-carrier-update-handoff-stage',phase:'post-stop-blocked',elapsedMs:6}))
 assert.throws(()=>blocked.result(),/Native Carrier post-stop blocked/)
})

test('only exact original reversible Carrier refusal may project unclaimed or genuinely reopened state; consumed Windows attempt cannot retry',async()=>{
 const {projectCarrierLiveRefusal,canArmPlannedCarrierAttempt}=await import('../../distribution/enterprise-update/planned-client-handoff.mjs')
 const grant={attemptId:randomUUID(),stageGeneration:randomUUID(),releaseIdentity:'a'.repeat(64)},binding={generation:grant.stageGeneration,releaseSha256:grant.releaseIdentity}
 const original={phase:'carrier-authorized',carrierRequested:true,grant}
 assert(!canArmPlannedCarrierAttempt(original,true))
 assert.equal(projectCarrierLiveRefusal(original,binding,randomUUID(),'unsupported-participant'),undefined)
 assert.equal(projectCarrierLiveRefusal(original,{...binding,releaseSha256:'b'.repeat(64)},grant.attemptId,'unsupported-participant'),undefined)
 assert.equal(projectCarrierLiveRefusal(original,binding,grant.attemptId,'admission-drain-failed'),undefined)
 const projected=projectCarrierLiveRefusal(original,binding,grant.attemptId,'unsupported-participant')
 assert.deepEqual(projected,{phase:'refused',ended:false,carrierLiveRefusal:'unsupported-participant'});assert(!canArmPlannedCarrierAttempt({...original,...projected},true))
 assert.equal(projectCarrierLiveRefusal({...original,...projected},binding,grant.attemptId,'unsupported-participant'),undefined)
 const reopened={...original,carrierClaimed:true,phase:'reopened',ended:true}
 assert.deepEqual(projectCarrierLiveRefusal(reopened,binding,grant.attemptId,'admission-drain-failed'),{phase:'reopened',ended:true,carrierLiveRefusal:'admission-drain-failed'})
 for(const phase of ['unknown','starting','terminal'])assert.equal(projectCarrierLiveRefusal({...reopened,phase},binding,grant.attemptId,'admission-drain-failed'),undefined)
 assert.equal(projectCarrierLiveRefusal(reopened,binding,grant.attemptId,'native-dispose-unconfirmed'),undefined)
 assert(!canArmPlannedCarrierAttempt(reopened,true));assert(canArmPlannedCarrierAttempt(reopened,false))
})


test('native drain qualification relays only exact closed phase/reason/owner and never raw receipt or authority',async()=>{
 const {qualificationNativeDrainDiagnostic}=await import('../../distribution/enterprise-update/native-admission.mjs')
 const observer=createCarrierUpdateHandoffObservation()
 const source={phase:'prepare-result',elapsedMs:237,kind:'blocked',reason:'native-product-owner-roster-unqualified',reopened:true,missing:['pairKbLiteOwner','SECRET'],raw:'secret',stopAuthorized:true}
 const bounded=qualificationNativeDrainDiagnostic(source)
 assert.deepEqual(bounded,{phase:'prepare-result',elapsedMs:237,kind:'blocked',reason:'native-product-owner-roster-unqualified',reopened:true,missing:['pairKbLiteOwner']})
 assert(!observer.accept({type:'pair-carrier-update-handoff-drain',diagnostic:source}))
 assert(observer.accept({type:'pair-carrier-update-handoff-drain',diagnostic:bounded}))
 assert.deepEqual(observer.lastDrain(),bounded);observer.result()
 const invalid=qualificationNativeDrainDiagnostic({phase:'product-drain',owner:'SECRET',elapsedMs:100,kind:'SECRET',reason:'PRIVATE PATH SECRET'})
 assert.deepEqual(invalid,{phase:'product-drain',elapsedMs:100,kind:'unclassified',reason:'unclassified'})
 assert(!observer.accept({type:'pair-carrier-update-handoff-drain',diagnostic:{phase:'SECRET',elapsedMs:0}}))
 assert(!observer.accept({type:'pair-carrier-update-handoff-drain',diagnostic:{phase:'wire-census',elapsedMs:-1}}))
 assert(observer.accept({type:'pair-carrier-update-handoff-drain',diagnostic:{phase:'stop-result',elapsedMs:300,kind:'unknown',reason:'native-dispose-unconfirmed',irreversible:true}}));observer.result()
 assert.equal(observer.snapshot().refusal,null);assert(!JSON.stringify(observer.snapshot()).includes('SECRET'))
 const exact=createCarrierUpdateHandoffObservation()
 assert(exact.accept({type:'pair-carrier-update-handoff-claim',phase:'accepted',elapsedMs:100}))
 for(const phase of ['joint-schedule-fence','joint-workspace-fence','joint-projection-fence','joint-core-fence','joint-core-roster','joint-schedule-physical','joint-workspace-physical','joint-projection-physical','joint-core-physical','joint-core-confirm','joint-prepared']){
  assert(exact.accept({type:'pair-carrier-update-handoff-drain',diagnostic:{phase,elapsedMs:120}}))
 }
 assert(exact.accept({type:'pair-carrier-update-handoff-drain',diagnostic:{phase:'prepare-result',elapsedMs:121,kind:'unknown-grouped-native-business',reason:'joint-physical-unconfirmed',reopened:false}}));exact.result()
 assert(exact.accept({type:'pair-carrier-update-handoff-drain',diagnostic:{phase:'stop-result',elapsedMs:122,kind:'unknown',reason:'native-dispose-unconfirmed',irreversible:false}}))
 assert.throws(()=>exact.result(),/Native Carrier stop unknown: native-dispose-unconfirmed/)
 assert.equal(exact.snapshot().refusal,null)

})


test('staged owner readiness is passive, blocks early arm, polls status only while open and stops at terminal or ready',async()=>{
 const {createUpdateClientSource,nativeKbReadiness}=await import('../../distribution/enterprise-update/native-panel/src/client/update-source.ts')
 assert.equal(nativeKbReadiness(404,''),'pending')
 assert.equal(nativeKbReadiness(200,{reason:'KC_SHARED_DOCUMENT_TOOLBOX_CHECKING'}),'pending')
 assert.equal(nativeKbReadiness(200,{reason:'WINDOWS_STANDARD_OWNER_UNQUALIFIED'}),'unavailable')
 assert.equal(nativeKbReadiness(403,{ready:true}),'unknown')
 assert.equal(nativeKbReadiness(200,{ready:true}),'ready')
 const staged={phase:'staged',stageVerified:true,plannedHandoffQualification:true,generation:randomUUID(),releaseIdentity:'a'.repeat(64),nativeOwnerRosterReady:false,nativeKbOwnerMissing:true,nativeKbReadiness:'pending'}
 let result=staged;const requests=[]
 const source=createUpdateClientSource(async action=>{requests.push(action);return result},60000,()=>{throw Error('must not arm')})
 source.open();await source.action('status');await source.beginHandoff(staged)
 assert(!requests.includes('handoff-arm'))
 await source.poll();assert.equal(requests.at(-1),'status')
 result={...staged,nativeKbReadiness:'unavailable'};await source.poll()
 const terminal=requests.length;await source.poll();assert.equal(requests.length,terminal)
 source.close();source.open();await source.action('status')
 result={...staged,nativeOwnerRosterReady:true,nativeKbOwnerMissing:false};await source.action('status')
 const ready=requests.length;await source.poll();assert.equal(requests.length,ready)
 source.dispose()
 assert(!requests.includes('notice')&&!requests.includes('prepare')&&!requests.includes('handoff-arm'))
})

test('pending readiness transitions via status and closing cancels the original outstanding passive read',async()=>{
 const {createUpdateClientSource}=await import('../../distribution/enterprise-update/native-panel/src/client/update-source.ts')
 const staged={phase:'staged',stageVerified:true,plannedHandoffQualification:true,generation:randomUUID(),releaseIdentity:'b'.repeat(64),nativeOwnerRosterReady:false,nativeKbOwnerMissing:true,nativeKbReadiness:'pending'}
 let result=staged,held=false,signal;const requests=[]
 const source=createUpdateClientSource(async(action,_binding,readSignal)=>{
  requests.push(action)
  if(held){signal=readSignal;return new Promise(resolve=>readSignal.addEventListener('abort',()=>resolve({...staged,nativeOwnerRosterReady:true}),{once:true}))}
  return result
 },60000)
 source.open();await source.action('status')
 result={...staged,nativeOwnerRosterReady:true};await source.poll()
 assert.equal(source.getSnapshot().data.nativeOwnerRosterReady,true)
 await source.poll();assert.equal(requests.length,2)
 result=staged;await source.action('status');held=true
 const read=source.poll();assert(signal&&!signal.aborted);source.close();await read
 assert(signal.aborted);assert.equal(source.getSnapshot().data.nativeOwnerRosterReady,false)
 const n=requests.length;await source.poll();assert.equal(requests.length,n)
 source.dispose()
 assert(requests.every(x=>x==='status'))
})

test('enabled owner observation settles only already observed response, with exact binding and closed failures',async()=>{
 const {createStagedOwnerObservation,nativePreClickFailure,classifyNativePreClickFailure}=await import('./canonical-update-browser.mjs')
 const stage={generation:randomUUID(),releaseIdentity:'a'.repeat(64),phase:'staged',stageVerified:true}
 const tracker=createStagedOwnerObservation()
 assert.equal(await tracker.atEnabled(stage,1),'owner-response-unconfirmed')
 tracker.observe('prepare-detected',Promise.resolve({...stage,nativeOwnerRosterReady:false}))
 assert.equal(await tracker.atEnabled(stage,10),'owner-roster-not-ready')
 let accept
 tracker.observe('status',new Promise(resolve=>{accept=resolve}))
 const observed=tracker.atEnabled(stage,100)
 // Native own fetch may enable Restart before independent Playwright body
 // observation settles; later requests must not replace that exact capture.
 tracker.observe('status',Promise.resolve({...stage,nativeOwnerRosterReady:false}))
 accept({...stage,nativeOwnerRosterReady:true})
 assert.equal(await observed,'ready')
 assert.equal(await tracker.atEnabled(stage,10),'owner-roster-not-ready')
 tracker.observe('status',Promise.resolve({...stage,releaseIdentity:'b'.repeat(64),nativeOwnerRosterReady:true}))
 assert.equal(await tracker.atEnabled(stage,10),'owner-response-unconfirmed')
 tracker.observe('status',new Promise(()=>{}))
 assert.equal(await tracker.atEnabled(stage,5),'owner-response-unconfirmed')
 tracker.observe('status',Promise.resolve({...stage,phase:'blocked',nativeOwnerRosterReady:true}))
 assert.equal(await tracker.atEnabled(stage,10),'owner-response-unconfirmed')
 for(const code of ['owner-response-unconfirmed','owner-roster-not-ready','kb-not-ready','kb-status-unconfirmed','authority-unconfirmed']){
  const message=nativePreClickFailure(code);assert.equal(classifyNativePreClickFailure(message),message)
 }
 assert.equal(classifyNativePreClickFailure('Native pre-click evidence: SECRET'),undefined)
 assert.equal(nativePreClickFailure('secret'),undefined)
})

test('native prior owner-status observation is fixed and cannot project raw transport identity',async()=>{
 const {qualificationNativeDrainDiagnostic}=await import('../../distribution/enterprise-update/native-admission.mjs')
 for(const phase of ['web-prior-status-idle','web-prior-status-unqualified-input','web-prior-status-multiple-inputs','wire-web-retained-owner-carrier','wire-web-retained-owner-carrier-before-mux','wire-web-final-read-await','wire-web-final-read-held','wire-web-epoch','wire-web-input-active','wire-web-tls','wire-web-socket-count','wire-web-socket-membership','wire-web-unclassified']){
  assert.deepEqual(qualificationNativeDrainDiagnostic({phase,elapsedMs:22,socket:'SECRET',peer:'SECRET',raw:'SECRET'}),{phase,elapsedMs:22})
 }
 assert.equal(qualificationNativeDrainDiagnostic({phase:'web-prior-status-SECRET',elapsedMs:22}),undefined)
 const source=readFileSync(new URL('../../distribution/enterprise-update/native-panel/index.mjs',import.meta.url),'utf8')
 assert.match(source,/windows&&handoff\.pauseOrdinaryStatus\(\)===true/)
 assert.match(source,/socket=>windows&&handoff\.retainOrdinaryStatusCarrier\(socket\)===true/)
 assert.doesNotMatch(source,/markOrdinaryUpdateOwnerStatus/)
 assert.match(source,/\(!windows&&state\?\.carrierOwned===true&&state\.phase==='starting'\)/)
})


test('original Carrier starting transition pauses only same active request after actual input settles',async()=>{
 const {authorizeCarrierAfterStartResponse,carrierStatusReadPaused}=await import('../../distribution/enterprise-update/planned-client-handoff.mjs')
 const web={inputActive:1},grant={attemptId:randomUUID(),stageGeneration:randomUUID(),releaseIdentity:'a'.repeat(64)},row={phase:'starting',grant}
 let notified=0
 const pending=authorizeCarrierAfterStartResponse({web,row,stillStarting:()=>row.phase==='starting',confirm:()=>row.phase==='starting',notify(message){
  assert.equal(web.inputActive,0);assert(carrierStatusReadPaused(row));assert.deepEqual(message,{type:'pair-runtime-update-ready',generation:grant.stageGeneration,releaseSha256:grant.releaseIdentity,attemptId:grant.attemptId});notified++
 }})
 assert(!carrierStatusReadPaused(row));assert.equal(notified,0)
 web.inputActive=0;assert(await pending);assert.equal(notified,1)
 for(const phase of ['carrier-authorized','starting'])assert(carrierStatusReadPaused({...row,phase}))
 for(const phase of ['armed','refused','reopened','terminal','carrier-prepared','unknown'])assert(!carrierStatusReadPaused({...row,phase}))
 const denied={phase:'starting',grant}
 assert.equal(await authorizeCarrierAfterStartResponse({web,row:denied,stillStarting:()=>true,confirm:()=>false,notify:()=>assert.fail()}),false)
 assert.equal(denied.phase,'refused');assert(!carrierStatusReadPaused(denied))
})

test('late final read continuation reserves one bound actual request and never mints completion',async()=>{
 const {createLateFinalReadContinuation}=await import('../../distribution/enterprise-update/planned-client-handoff.mjs')
 const peer={},mux={},socket={destroyed:false},req={socket,aborted:false},res={destroyed:false,headersSent:false}
 const grant={attemptId:randomUUID()},row={phase:'starting',carrierClaimed:true,grant,deadline:performance.now()+1000}
 let current=true,stage=true,carrier=true,seals=0
 const continuation=createLateFinalReadContinuation(row,{current:()=>current,samePeer:p=>p===peer,ownsCarrier:s=>s===socket&&carrier,stageCurrent:()=>stage})
 assert(!continuation.ready());assert.equal(continuation.admission(),undefined);const waiting=continuation.wait(mux,row.deadline)
 assert.equal(row.phase,'finalizing');assert.equal(continuation.mux(),mux);assert(continuation.ready());assert.equal(continuation.admission(),true)
 assert.equal(await continuation.hold({},grant.attemptId,req,res),undefined)
 assert.equal(await continuation.hold(peer,'stale',req,res),undefined)
 stage=false;assert.equal(await continuation.hold(peer,grant.attemptId,req,res),undefined);stage=true
 carrier=false;assert.equal(await continuation.hold(peer,grant.attemptId,req,res),undefined);carrier=true
 const response=continuation.hold(peer,grant.attemptId,req,res)
 assert(!continuation.ready());assert.equal(continuation.admission(),false);assert.equal(await continuation.hold(peer,grant.attemptId,req,res),undefined)
 const flight=await waiting;assert.equal(flight.req,req);assert.equal(flight.res,res);assert(flight.valid())
 assert.equal(continuation.complete(()=>{seals++;return true},()=>({phase:'terminal'})),false);assert.equal(seals,0)
 row.phase='terminal';current=false;assert(!continuation.complete(()=>{seals++;return true},()=>({phase:'terminal'})));current=true
 assert(continuation.complete((r,q)=>{assert.equal(r,req);assert.equal(q,res);seals++;row.finalReadControlSealed=true;return true},()=>({phase:'terminal',installAuthorized:false})))
 assert.equal(seals,1);assert.deepEqual(await response,{phase:'terminal',installAuthorized:false});assert(!continuation.complete(()=>{seals++;return true},()=>assert.fail()));assert.equal(seals,1);continuation.fail();assert.equal(row.phase,'terminal')
 await assert.rejects(continuation.wait(mux,row.deadline))
})

test('late final read refuses deadline or loss without reopening or replaying consumed row',async()=>{
 const {createLateFinalReadContinuation}=await import('../../distribution/enterprise-update/planned-client-handoff.mjs')
 for(const cut of ['deadline','carrier-loss','stale-owner','seal-refused']){
  const peer={},socket={destroyed:false},req={socket,aborted:false},res={destroyed:false,headersSent:false}
  const grant={attemptId:randomUUID()},row={phase:'starting',carrierClaimed:true,grant,deadline:performance.now()+1000}
  let current=true
  const c=createLateFinalReadContinuation(row,{current:()=>current,samePeer:p=>p===peer,ownsCarrier:s=>s===socket&&!socket.destroyed,stageCurrent:()=>true})
  const waiting=c.wait({},cut==='deadline'?performance.now()+20:row.deadline)
  if(cut==='deadline')await assert.rejects(waiting,/PAIR_FINAL_AUTH_OWNER_UNCONFIRMED/)
  else {
   const result=c.hold(peer,grant.attemptId,req,res);await waiting
   if(cut==='carrier-loss')socket.destroyed=true
   if(cut==='stale-owner')current=false
   row.phase='terminal'
   assert(!c.complete(()=>false,()=>assert.fail()));c.fail();assert.equal(await result,undefined)
  }
  assert.equal(row.phase,'unknown');assert(!c.ready());assert.equal(c.admission(),false);await assert.rejects(c.wait({},row.deadline));assert.equal(await c.hold(peer,grant.attemptId,req,res),undefined)
 }
})

test('terminal owner proof chooses only the original platform preset and preserves exact native identity',async()=>{
 const {inspectNativeTerminalOwners,qualificationNativeDrainDiagnostic}=await import('../../distribution/enterprise-update/native-admission.mjs')
 const originalSymbol=Symbol.for('cordis.original')
 for(const platform of ['win32','darwin']){
  const dialect=platform==='win32'?'pwsh':'bash',terminals={backends:new Map()},terminalController={},subprocess={}
  const terminalFiber={uid:1,state:2},backendFiber={uid:2,state:2}
  const row={name:'terminals',ctx:{fiber:terminalFiber,get:()=>terminals},dependents:new Set([backendFiber])}
  const subprocessRow={name:'subprocess',value:subprocess,dependents:new Set([backendFiber])}
  const entry={id:'include:agent-preset-registry:terminal-'+dialect,options:{name:'@deepseek-ai/dsh-terminal-bash',config:dialect==='pwsh'?{shellDialect:'pwsh'}:{}},fiber:{ctx:{fiber:backendFiber}}}
  backendFiber.entry=entry
  const backend={type:'shell',config:{backendType:'shell',shellDialect:dialect},ctx:{fiber:backendFiber,get:name=>name==='terminals'?terminals:subprocess}}
  terminals.backends.set('shell',backend)
  const ctx={reflect:{store:{terminal:row,controller:{name:'terminalController',value:terminalController},subprocess:subprocessRow}}}
  const expected={terminalProvision:row,terminalFiber,terminals,terminalBackends:[['shell',backend]],terminalBackendFiber:backendFiber,terminalController,subprocess}
  const inspect=()=>inspectNativeTerminalOwners({ctx,expected,originalSymbol,platform})
  assert.equal(inspect().backend,expected.terminalBackends)
  backend.config.shellDialect=dialect==='pwsh'?'bash':'pwsh';assert.throws(inspect);backend.config.shellDialect=dialect
  backendFiber.state=1;assert.throws(inspect);backendFiber.state=2
  row.dependents.clear();assert.throws(inspect);row.dependents.add(backendFiber)
  terminals.backends.set('foreign',{});assert.throws(inspect);terminals.backends.delete('foreign')
  assert.throws(()=>inspectNativeTerminalOwners({ctx,expected,originalSymbol,platform:platform==='win32'?'darwin':'win32'}))
  assert.equal(inspect().terminal(),terminals)
 }
 for(const phase of ['grouped-terminal-provisions','grouped-terminal-backend','grouped-terminal-entry','grouped-terminal-dialect','grouped-terminal-dependencies'])
  assert.deepEqual(qualificationNativeDrainDiagnostic({phase,elapsedMs:1,raw:'SECRET'}),{phase,elapsedMs:1})
})

test('actual joined native bind diagnostics retain closed original check categories and reject arbitrary reasons',async()=>{
 const {qualificationNativeDrainDiagnostic:d}=await import('../../distribution/enterprise-update/native-admission.mjs')
 const selected=['initial','product-roster','product-root','product-dependencies','product-dependency-order','agents-owner','agents-fiber','schedule-child','schedule-fiber','settings-identity','settings-root','settings-roster','settings-sources','settings-fiber','settings-effects','web-command-permits','web-command-provisions','web-command-instances','web-command-sources','web-command-tools','web-command-tool-capture','web-command-provider-names','web-command-provider-capture','web-command-leaf-roster','web-command-remainder-roster','web-command-leaf-capture','web-command-web-owner','session-provisions','session-agent-witness-count','session-agent-witness','session-permits','session-dependents','session-modules','session-skill-owner','session-feedback-provision','session-upload-resolver','session-connection','session-routes','preset-sources','preset-owner','preset-declaration','preset-generation','preset-tree','preset-overlap','autonomous-hmr-child-effects','autonomous-modules','final-transport-panel-child','autonomous-pair-enterprise-update-qualification','connection-compatibility-peer','final',...['session-controller','session-upload','session-feedback','session-export','session-commands'].flatMap(name=>['roster','effects','children','services'].map(check=>name+'-'+check))]
 const model=['permits','provision','root-identity','title-source','auxiliary-sources','auxiliary-leaves','auxiliary-slot-roster','provider-source-roster','provider-flow-roster','earlier-model-consumers','llm-dependency-roster','default-permission-dependents','service-roster','canonical-provider-preview-absent','canonical-provider-exact-provisions','account-permits','account-prior-consumers','account-dependency-roster','connector-dependency-roster','account-flow-roster','connector-source-roster','final-publisher-permits','final-action-kind-roster','final-manager-origin','final-functional-owner-roster','final-manager-dependency-roster','final-human-dependency-roster','final-physical-owner-contract']
 const observer=createCarrierUpdateHandoffObservation()
 for(const phase of ['grouped-prepared','grouped-commit'])for(const reason of [...selected.map(x=>'native-selected-bind:'+x),...model.map(x=>'native-model-bind:'+x)]){
  const projected=d({phase,elapsedMs:940,kind:'blocked-grouped-business-after-planned-terminal',reason,reopened:false,owner:'unknown-sensitive',raw:'private-path',stopAuthorized:true})
  assert.deepEqual(projected,{phase,elapsedMs:940,kind:'blocked-grouped-business-after-planned-terminal',reason,reopened:false})
  // One native attempt emits only the actual failing stage, not the entire vocabulary.
 }
 for(const reason of ['native-selected-bind:private-data','native-model-bind:secret','native-selected-bind:autonomous-unknown-owner','native-selected-bind:session-controller-effects:private','native-model-bind:root-identity/secret','native-selected-bind:agents-fiber\nextra']){
  assert.equal(d({phase:'grouped-prepared',elapsedMs:940,reason}).reason,'unclassified')
 }
 assert.equal(d({phase:'product-drain',elapsedMs:940,reason:'native-selected-bind:agents-fiber'}).reason,'unclassified')
 for(const reason of ['invalid-scope','invalid-root','native-owner-roster','owner-roster','native-lifecycle-busy']){
  const projected=d({phase:'grouped-bind-owner-refused',elapsedMs:939,kind:'blocked',reason,irreversible:false,raw:'private'})
  assert.deepEqual(projected,{phase:'grouped-bind-owner-refused',elapsedMs:939,kind:'blocked',reason,irreversible:false})
  assert.equal(d({phase:'grouped-prepared',elapsedMs:940,reason}).reason,'unclassified')
  assert(observer.accept({type:'pair-carrier-update-handoff-drain',diagnostic:projected}))
 }
 assert.equal(d({phase:'grouped-bind-owner-refused',elapsedMs:939,reason:'native-owner-roster:secret'}).reason,'unclassified')
 const actual=d({phase:'grouped-prepared',elapsedMs:940,kind:'blocked-grouped-business-after-planned-terminal',reason:'native-selected-bind:agents-fiber',reopened:false})
 assert(observer.accept({type:'pair-carrier-update-handoff-drain',diagnostic:actual}));observer.result()
 assert.equal(observer.lastDrain().reason,'native-selected-bind:agents-fiber')
 assert.equal(observer.snapshot().refusal,null)
})

test('canonical provider qualification distinguishes cold dormant from active and cleared original token rosters',async()=>{
 const {inspectNativeCanonicalProviderSources:inspect}=await import('../../distribution/enterprise-update/native-admission.mjs')
 // Controlled topology negatives for the read-only check. Actual native
 // Provider/Cordis lifecycle and original retirement are qualified separately.
 const originalSymbol=Symbol.for('cordis.original'),root={state:2,uid:1,entry:{options:{id:'llm-pi-ai',name:'@pair/llm-provider-canonical/native-dsh'}}}
 const providers=['azure','github-copilot','qwen-bailian','opencode-go'],registry={owner:{fiber:root},updateOwnerFiber:root,registrations:new Set(),published:{before:new Map(),after:new Map()}}
 const llm={adapters:new Map(),directory:new Map(providers.map(provider=>[provider,{provider}])),discoveries:new Map([['llm-pi-ai',()=>{}]])}
 const token=kind=>({kind,owner:root,token:{}}),directory=token('directory'),discovery=token('discovery'),adapter=token('adapter')
 let current=[directory,discovery];llm.updateRegistrationSources=()=>current.slice()
 const ctx={get:name=>name==='llm'?llm:name==='piAiProviders'?registry:undefined},check=(sourceRegs=current)=>inspect({ctx,llm,providerRoot:root,sourceRegs,originalSymbol})
 assert(check())
 for(const rows of [[directory],[directory,directory],[directory,{...discovery,token:directory.token}],[directory,{...discovery,kind:'unknown'}],[directory,{...discovery,owner:{}}],[directory,{...discovery,token:{}}]])assert(!check(rows))
 registry.registrations.add({});assert(!check());registry.registrations.clear()
 registry.published.before.set('azure',{});assert(!check());registry.published.before.clear()
 registry.published.after.set('azure',{});assert(!check());registry.published.after.clear()
 const nativeAdapter={}
 llm.adapters.set('azure',{provider:{id:'azure'},adapter:nativeAdapter});assert(!check())
 current=[adapter,directory,discovery];assert(check());assert(!check([directory,discovery]))
 llm.adapters.set('github-copilot',{provider:{id:'github-copilot'},adapter:{}});assert(!check())
 llm.adapters.set('github-copilot',{provider:{id:'github-copilot'},adapter:nativeAdapter});assert(check())
 llm.adapters.set('unknown',{provider:{id:'unknown'},adapter:nativeAdapter});assert(!check());llm.adapters.delete('unknown')
 llm.adapters.clear();assert(check()) // actual prior adapter registration remains live after replace([])
 current=[directory,discovery,token('foreign')];assert(!check())
 current=[directory,discovery];llm.directory.delete('azure');assert(!check());llm.directory.set('azure',{provider:'azure'})
 llm.discoveries.set('foreign',()=>{});assert(!check());llm.discoveries.delete('foreign')
 registry.updateOwnerFiber={};assert(!check());registry.updateOwnerFiber=root
 root.state=1;assert(!check());root.state=2;assert(check())
 root.uid=null;assert(!check())
})

test('canonical model consumers bind the Settings-only presentation and each exact native LLM dependency',async()=>{
 const {inspectNativeCanonicalModelConsumers:inspect}=await import('../../distribution/enterprise-update/native-admission.mjs')
 // Closed controlled topology; original native Profile/Loader, Provider and
 // five actual reduced preset generations are independently exercised.
 const originalSymbol=Symbol.for('cordis.original'),fiber=(entry={})=>({entry,state:2,uid:1,committed:{}}),store={},instances={}
 const row=(name,owner=fiber())=>{
  const key=Symbol(name),instance=instances[name]={},impl=store[key]={ctx:{fiber:owner},value:instance,dependents:new Set()}
  return {key,name,owner,impl,instance,dependents:[]}
 }
 const llmProvision=row('llm'),settingsProvision=row('settings'),modelControllerProvision=row('modelController')
 const attach=(consumer,provision)=>{consumer.committed[provision.name]=provision.impl;provision.impl.dependents.add(consumer);provision.dependents.push(consumer)}
 const scope=()=>{const root=fiber();return {root,fibers:[root]}}
 const fixed={provider:scope(),settings:scope(),titleProvider:scope(),auxiliary:scope(),agentLoop:scope(),checkpoint:scope()}
 const root=fixed.provider.root,child=fiber(root.entry);child.parent={fiber:root}
 fixed.provider.fibers.push(child);fixed.settings.fibers.push(modelControllerProvision.owner)
 const sessionRoot=fiber(),presetFibers=Array.from({length:5},()=>fiber())
 const model=[modelControllerProvision.owner,fixed.titleProvider.root,fixed.auxiliary.root,fixed.agentLoop.root,fixed.checkpoint.root,root]
 attach(child,settingsProvision);for(const consumer of [sessionRoot,...model,...presetFibers])attach(consumer,llmProvision)
 const opts={ctx:{get:name=>instances[name],reflect:{store}},originalSymbol,fixed,earlySettings:[child],sessionRoot,llmProvision,settingsProvision,modelControllerProvision,presetFibers,productFibers:new Set()}
 const check=(override={})=>inspect({...opts,...override})
 assert.deepEqual(check(),{earlier:true,roster:true})
 for(const earlySettings of [[],[child,child],[root],[fiber(root.entry)]])assert(!check({earlySettings}).earlier)
 const parent=child.parent;child.parent={fiber:fiber()};assert(!check().earlier);child.parent=parent
 const entry=child.entry;child.entry={};assert(!check().earlier);child.entry=entry
 for(const state of [0,1,3,4]){child.state=state;assert(!check().earlier)}child.state=2
 child.committed.llm=llmProvision.impl;assert(!check().earlier);delete child.committed.llm
 child.committed.settings={};assert(!check().earlier);child.committed.settings=settingsProvision.impl
 assert(!check({sessionRoot:fiber()}).earlier)
 assert(!check({presetFibers:presetFibers.slice(1)}).roster)
 for(const consumer of [...model,...presetFibers]){
  assert(!check({llmProvision:{...llmProvision,dependents:llmProvision.dependents.filter(x=>x!==consumer)}}).roster)
  const previous=consumer.committed.llm;consumer.committed.llm={};assert(!check().roster);consumer.committed.llm=previous
 }
 for(const deps of [[...llmProvision.dependents,child],[...llmProvision.dependents,root]])assert(!check({llmProvision:{...llmProvision,dependents:deps}}).roster)
 const foreign=fiber();foreign.committed.llm=llmProvision.impl;llmProvision.impl.dependents.add(foreign)
 assert(!check().roster) // actual live inverse edge is newer than captured roster
 assert(!check({llmProvision:{...llmProvision,dependents:[...llmProvision.dependents,foreign]}}).roster)
 llmProvision.impl.dependents.delete(foreign)
 const original=instances.llm;instances.llm={};assert(!check().earlier);instances.llm=original
 const settingImpl=store[settingsProvision.key];store[settingsProvision.key]={};assert(!check().earlier);store[settingsProvision.key]=settingImpl
 assert.deepEqual(check(),{earlier:true,roster:true})
})

test('native handoff trace reserves bounded terminal and parent outcome capacity through all three observation hops',async()=>{
 const {createQualificationNativeDrainTrace,qualificationNativeDrainDiagnostic}=await import('../../distribution/enterprise-update/native-admission.mjs')
 const producer=createQualificationNativeDrainTrace(),carrier=createQualificationNativeDrainTrace(),browser=createCarrierUpdateHandoffObservation()
 assert(browser.accept({type:'pair-carrier-update-handoff-claim',phase:'accepted',elapsedMs:1}))
 const relay=value=>{const a=producer(value);if(!a)return false;const b=carrier(a);assert(b);return browser.accept({type:'pair-carrier-update-handoff-drain',diagnostic:b})}
 // Flood the full early budget with distinct closed owner/phase/kind/reason
 // combinations, not arbitrary raw text. Terminal phases retain capacity.
 let accepted=0
 for(const owner of ['pairSkillCenter','pairKbLiteOwner','meetingNotes','pairDocumentProcessing','pairDocumentRuntime','sessionController','approval','goals','credentials','mcpManager','llm','authorization','piAiProviders','terminalController','terminals','subprocess','web','commands']){
  for(const phase of ['grouped-owner','product-fence','product-quiet','product-drain','product-drain-before','product-drain-after','product-owner-not-quiet','product-owner-invalid']){
   if(relay({phase,elapsedMs:2,owner}))accepted++
  }
 }
 assert.equal(accepted,128)
 for(const value of [
  {phase:'root-witness',elapsedMs:3,raw:'secret'},
  {phase:'root-witness',elapsedMs:3,kind:'private'},
  {phase:'root-witness',elapsedMs:3,missing:Array(1000).fill('pairKbLiteOwner')},
  {phase:'root-witness',elapsedMs:3,reason:'x'.repeat(2000)},
  {phase:'foreign',elapsedMs:3},
  {phase:'root-witness',elapsedMs:20*60_000+1},
  {phase:'stop-result',elapsedMs:3,kind:'unknown',reason:'native-dispose-unconfirmed',irreversible:true}
 ])assert(!relay(value))
 const phases=['root-witness','root-witness-ready','root-close-witness-check','root-close-business-check','root-close-canonical-check','irreversible-entry','root-witness-owner-enter','product-retire','product-retire-owner','product-retire-witness','product-retire-close','product-retire-confirm','product-retire-confirmed','grouped-commit','joint-commit-query','joint-commit-schedule','joint-commit-schedule-closed','joint-commit-core-projection','joint-commit-workspace','joint-commit-workspace-closed','joint-commit-result','presence-retire','lifecycle-retire','lifecycle-hmr','lifecycle-settings','lifecycle-web-command','lifecycle-session','lifecycle-preset','lifecycle-model-canonical-provider','lifecycle-credential-watcher','transport-retire','final-auth-ready','final-auth','root-dispose','root-confirm','root-confirmed']
 for(const phase of phases)assert(relay({phase,elapsedMs:4}))
 for(const value of [
  {phase:'product-retire-close-result',elapsedMs:5,owner:'pairKbLiteOwner',kind:'closed-native-named-fiber-qualification',irreversible:true},
  {phase:'grouped-commit',elapsedMs:6,kind:'unknown-grouped-native-business',reason:'native-model-retirement:canonical-provider-actual-close',reopened:false},
  {phase:'root-witness-result',elapsedMs:7,kind:'blocked',reason:'native-owner-changed',irreversible:false},
  {phase:'root-witness-result',elapsedMs:8,kind:'unknown',reason:'named-cleanup-unconfirmed',irreversible:true}
 ])assert(relay(value))
 const sanitized=qualificationNativeDrainDiagnostic({phase:'root-witness-result',elapsedMs:9,kind:'unknown',reason:'secret: C:\\private',evidence:{uid:17,sha:'private'}})
 assert.deepEqual(sanitized,{phase:'root-witness-result',elapsedMs:9,kind:'unknown',reason:'unclassified'})
 for(const reason of ['native-final-auth:transport-device-hub-named','native-preset-retirement:native-witness','native-model-retirement:canonical-provider-actual-close'])assert.equal(qualificationNativeDrainDiagnostic({phase:'final-auth-failed',elapsedMs:9,reason}).reason,reason)
 for(const step of ['preflight','accept-stop','callback','raw-terminal','native-count','confirmed','confirm']){const reason='native-final-auth:native-http-listener-'+step;assert.equal(qualificationNativeDrainDiagnostic({phase:'final-auth-failed',elapsedMs:9,reason,private:'SECRET'}).reason,reason);assert.equal(qualificationNativeDrainDiagnostic({phase:'final-auth-failed',elapsedMs:9,reason:reason+'-secret'}).reason,'unclassified')}
 for(const reason of ['native-final-auth:private-file','native-final-auth:transport-device-hub-named-private','native-preset-retirement:native-witness:private','native-model-retirement:canonical-provider-actual-close-private'])assert.equal(qualificationNativeDrainDiagnostic({phase:'final-auth-failed',elapsedMs:9,reason}).reason,'unclassified')
 assert(!relay({phase:'root-witness',elapsedMs:20})) // duplicate phase/shape, not another record
 // Even a full terminal bucket cannot consume the parent-only outcome slot.
 for(const owner of ['pairSkillCenter','pairKbLiteOwner','meetingNotes','pairDocumentProcessing','pairDocumentRuntime','sessionController','approval','goals','credentials','mcpManager','llm','authorization','piAiProviders','terminalController','terminals','subprocess','web','commands'])for(const phase of phases)relay({phase,elapsedMs:10,owner})
 assert.equal(browser.snapshot().drain.length,256)
 assert(browser.accept({type:'pair-carrier-update-handoff-drain',diagnostic:{phase:'stop-result',elapsedMs:11,kind:'unknown',reason:'native-dispose-unconfirmed',irreversible:true}}))
 assert.throws(()=>browser.result(),/Native Carrier stop unknown/)
 assert.equal(browser.snapshot().drain.length,257)
 assert(!JSON.stringify(browser.snapshot()).includes('secret'))
})

test('KB qualification successor changes only the exact numbered manifest version and preserves original code bytes',()=>{
 const version=canonicalProductVersions['@pair/kb-lite'],archiveBytes=fixtureArchive('@pair/kb-lite',version,[{name:'package/lib/original.js',data:'export const original=true;'}])
 const result=deriveQualificationKbArchive({archiveBytes,version,archiveSha256:sha(archiveBytes)})
 assert.equal(result.version,'0.1.0-rc.'+(Number(version.split('.').at(-1))+1))
 const parse=(bytes,v)=>inspectStandardArchiveMembers({archiveBytes:bytes,expectedName:'@pair/kb-lite',expectedVersion:v,expectedArchiveSha256:sha(bytes),selected:['package.json','lib/original.js']})
 assert.deepEqual(parse(archiveBytes,version).selectedBytes.get('lib/original.js'),parse(result.bytes,result.version).selectedBytes.get('lib/original.js'))
 assert.throws(()=>qualificationKbVersion('0.1.0-rc.0'))
 assert.throws(()=>deriveQualificationKbArchive({archiveBytes:fixtureArchive('@pair/skill-center',version),version,archiveSha256:sha(fixtureArchive('@pair/skill-center',version))}))
})
test('actual panel receipt for two component group requires both rows and exact sum, never partial approval',()=>{
 const version=canonicalProductVersions['@pair/kb-lite'];const second={prior:{id:'@pair/kb-lite',version},target:{id:'@pair/kb-lite',version:qualificationKbVersion(version),artifact:{bytes:5678}}}
 const fixture={...observedFixture,changes:[second,{prior:observedFixture.prior,target:observedFixture.target}]}
 for(const [scenario,phase] of [['success','ready'],['rollback','rolled-back']]){
  const events=observation(phase),staged=events.find(row=>row.action==='prepare-detected')
  staged.changed.unshift({id:second.target.id,version:second.target.version,oldVersion:second.prior.version,bytes:second.target.artifact.bytes})
  staged.totalBytes+=second.target.artifact.bytes
  assert.equal(assertObservedHandoff({events,fixture,scenario}).phase,phase)
  assert.throws(()=>assertObservedHandoff({events:events.map(row=>row===staged?{...row,changed:row.changed.slice(1)}:row),fixture,scenario}))
  assert.throws(()=>assertObservedHandoff({events:events.map(row=>row===staged?{...row,totalBytes:row.totalBytes-1}:row),fixture,scenario}))
 }
})
