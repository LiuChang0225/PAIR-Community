import assert from 'node:assert/strict'
import {test} from 'node:test'
import {createStartupObserver,summarizeStartupDiagnostic,currentExitReceipt} from './startup-observer.mjs'
import {isClosureFailureCode} from '../../apps/pair-web/standard-archive-roster.mjs'
import {profileCheckpointCode,prepareStandardProfileBoot,createProfileCheckpointTiming,summarizeProfileCheckpointTiming} from '../../apps/pair-web/standard-profile-boot.mjs'
import {startupVerification} from '../../distribution/windows/pair-carrier.mjs'
import {readFile} from 'node:fs/promises'

test('exact machine markers cover split-stream native startup and omit every unrecognized or overlong line',()=>{
 const markers=[],o=createStartupObserver(m=>markers.push(m)),push=(s,v)=>o.push(s,Buffer.from(v))
 push('stdout','PAIR_STAGE=host-check-install-start elapsed-ms=10\r\n')
 push('stderr','raw path SECRET-PRIVATE-PATH\nPAIR_PROFILE_FAILURE=PAIR_RC3_PRIVATE_SECRET\n')
 push('stdout','PAIR_STAGE=host-preflight-start elapsed-ms=20\nPAIR_VERIFY_')
 push('stderr','http://127.0.0.1:2212/?token=SECRET\n')
 push('stdout','PROGRESS=13/14\nPAIR_PROFILE_STAGE=pre')
 push('stdout','pare\r\nPAIR_PROFILE_STAGE=install\n')
 push('stderr','x'.repeat(800)+'PAIR_PROFILE_FAILURE=PAIR_RC3_PROFILE_OWNER_UNQUALIFIED\n')
 push('stderr','PAIR_PROFILE_FAILURE=PAIR_RC3_CHECKPOINT_PROFILE_RESOLUTION\r\nPAIR_FAILURE_STAGE=host-preflight-done\nPAIR_DIAGNOSTIC=local-operation-failed\n')
 const row=o.snapshot({phase:'readiness-frame',elapsedMs:58600,childExit:{code:1,signal:null,cwd:'SECRET'},receiptStatus:'new',receipt:{nonce:'SECRET',code:1,signal:null,requested:false,normal:false,startupFailure:'profile-admission'}})
 assert.deepEqual(row.stages,['host-check-install-start','host-preflight-start']);assert.deepEqual(row.profileStages,['prepare','install']);assert.deepEqual(row.progress,{completed:13,total:14});assert.equal(row.profileFailure,'PAIR_RC3_CHECKPOINT_PROFILE_RESOLUTION');assert.equal(row.category,'local-operation-failed')
 assert.deepEqual(row.receipt,{code:1,signal:null,requested:false,normal:false,startupFailure:'profile-admission'})
 assert(!JSON.stringify({markers,row}).includes('SECRET'));assert(!JSON.stringify(row).includes('http:'));assert.deepEqual(summarizeStartupDiagnostic(row),row)
})
test('independent receipt summary does not admit unknown codes or private fields, and limits all emitted events',()=>{
 const row=summarizeStartupDiagnostic({phase:'foreign/path',elapsedMs:Infinity,stages:['foreign/path','host-start'],profileStages:['ready','secret'],profileFailure:'PAIR_RC3_TENANT_SECRET',verifyFailure:'secret',timeout:'secret',failureStage:'secret',category:'secret',progress:{completed:5,total:2},receiptStatus:'new',receipt:{nonce:'secret',code:999999999999,signal:'secret',startupFailure:'secret',token:'secret'},childExit:{error:'private-text-secret',processError:true},extra:'secret'})
 assert.equal(row.phase,'unclassified');assert.equal(row.elapsedMs,null);assert.deepEqual(row.stages,['host-start']);assert.deepEqual(row.profileStages,['ready']);assert.equal(row.profileFailure,'unclassified');assert.equal(row.progress,null);assert.equal(row.receipt.startupFailure,'unclassified');assert.equal(row.receipt.code,null);assert.equal(row.childExit.processError,true)
 assert(!JSON.stringify(row).includes('secret'));assert.deepEqual(summarizeStartupDiagnostic(row),row)
 const reports=[],o=createStartupObserver(x=>reports.push(x));for(let i=0;i<1000;i++)o.push('stdout',Buffer.from('PAIR_STAGE=host-start elapsed-ms=1\n'))
 assert.equal(o.snapshot().stages.length,32);assert(reports.length<=64)
})
test('checkpoint code maps exact known failure without authority; carrier refuses boot after checkpoint error',()=>{
 const secret={message:'private secret',code:'PAIR_RC3_PRIVATE_TENANT_SECRET'}
 assert.equal(profileCheckpointCode(secret,'PAIR_RC3_CHECKPOINT_PROFILE_STORAGE'),'PAIR_RC3_CHECKPOINT_PROFILE_STORAGE')
 assert.equal(profileCheckpointCode(secret,'PAIR_RC3_UNTRUSTED_SECRET'),'PAIR_RC3_PROFILE_ADMISSION_FAILED')
 assert.equal(profileCheckpointCode({code:'PAIR_RC3_NATIVE_SEED_REPAIR_REQUIRED'},'PAIR_RC3_CHECKPOINT_NATIVE_ADD'),'PAIR_RC3_NATIVE_SEED_REPAIR_REQUIRED')
 const pin='a'.repeat(64),failures=[]
 const observer=startupVerification({total:1,manifestSha256:pin,standardProfile:true,progress:()=>{},verified:()=>{},timeout:()=>{},seedFailure:c=>failures.push(c)})
 try{
  observer.accept({type:'pair-runtime-verification-progress',completed:1,total:1});observer.accept({type:'pair-runtime-verified',manifestSha256:pin});observer.authorize()
  observer.accept({type:'pair-runtime-standard-profile-stage',manifestSha256:pin,phase:'prepare'})
  observer.accept({type:'pair-runtime-standard-profile-failed',manifestSha256:pin,code:'PAIR_RC3_CHECKPOINT_NATIVE_ADD'})
  assert.deepEqual(failures,['PAIR_RC3_CHECKPOINT_NATIVE_ADD']);assert.equal(observer.canAcceptReady(),false)
 }finally{observer.close()}
})
test('actual CI preserves exact ready/status checks, deadline, stop, stale receipt exclusion and both child streams',async()=>{
 const s=await readFile(new URL('./native-e2e.mjs',import.meta.url),'utf8'),start=s.slice(s.indexOf('async function startHost('),s.indexOf('async function stopHost('))
 for(const x of ["'--no-open','--diagnostics'","observer.push('stdout',chunk)","observer.push('stderr',chunk)",'23*60_000',"assert.equal(s.state,'ready')","assert.equal(s.pair,expectedPair)","assert.equal(s.ready,true)",'throw e',"const exit=currentExitReceipt(prior,await readStartupExit())","childExit:outcome,...exit","phase='readiness-url'","phase='readiness-status'"])assert(start.includes(x),x)
 assert(s.includes("observations.normalCleanupUnconfirmed=true;process.exitCode=1"));assert(!start.includes('console.log(url)'));assert(!start.includes('.kill('))
 // The obsolete RC3 workflow was removed before this candidate. Follow the
 // actual canonical job into its existing product-candidate runner.
 const workflow=await readFile(new URL('../../.github/workflows/pair-win-canonical-native-job.yml',import.meta.url),'utf8');assert(workflow.includes('qualification/windows-rc3/community-canonical-product-candidate.mjs'))
 const runner=await readFile(new URL('./community-canonical-product-candidate.mjs',import.meta.url),'utf8');assert(runner.includes('qualification/windows-rc3/native-e2e.mjs'))
})

test('fresh exit is bound to changed observed receipt bytes; previous successful stop or unknown prior bytes are never assigned to this start',()=>{
 const old={status:'new',sha256:'a'.repeat(64),row:{startupFailure:null,normal:true,nonce:'old-secret'}}
 assert.deepEqual(currentExitReceipt(old,old),{receiptStatus:'unchanged',receipt:null})
 assert.deepEqual(currentExitReceipt({status:'unavailable'},old),{receiptStatus:'unavailable',receipt:null})
 const fresh={status:'new',sha256:'b'.repeat(64),row:{nonce:'private',startupFailure:'profile-admission',code:1,signal:null,normal:false}}
 assert.deepEqual(currentExitReceipt(old,fresh),{receiptStatus:'new',receipt:{startupFailure:'profile-admission',code:1,signal:null,normal:false}})
 assert.deepEqual(currentExitReceipt({status:'missing'},{status:'missing'}),{receiptStatus:'missing',receipt:null})
})
test('unqualified standalone host still cannot begin the Windows profile bootstrap',async()=>{
 await assert.rejects(prepareStandardProfileBoot({}),{code:'PAIR_RC3_CHECKPOINT_PATH'})
})

test('closed role, step and reason survives authorized IPC admission failure; no raw detail or readiness',()=>{
 const closure='PAIR_RC3_CLOSURE_PROVIDER_SHIMS_BEFORE_SHIM_SHAPE',checkpoint='PAIR_RC3_CHECKPOINT_PACKAGE_CLOSURE'
 assert.equal(isClosureFailureCode(closure),true)
 const privateError={message:'SECRET path/hash/ACL',code:closure}
 assert.equal(profileCheckpointCode(privateError,checkpoint),closure)
 assert.equal(profileCheckpointCode(privateError,'PAIR_RC3_CHECKPOINT_SHIM_REFERENCE'),closure)
 assert.equal(profileCheckpointCode(privateError,'PAIR_RC3_CHECKPOINT_PATH'),'PAIR_RC3_CHECKPOINT_PATH')
 for(const bad of [closure+'\n',closure+'\r',closure+'\u2028',closure+'\u2029',closure+'\0',closure+'_SECRET',closure.replace('PROVIDER','SECRET'),closure.replace('SHIM_SHAPE','SECRET'),closure.replace('SHIMS_BEFORE','SECRET')]){
  assert.equal(isClosureFailureCode(bad),false)
  assert.equal(profileCheckpointCode({code:bad,message:'SECRET'},checkpoint),checkpoint)
  assert.equal(summarizeStartupDiagnostic({profileFailure:bad}).profileFailure,'unclassified')
 }
 const pin='b'.repeat(64),failures=[]
 const obs=startupVerification({total:1,manifestSha256:pin,standardProfile:true,progress:()=>{},verified:()=>{},timeout:()=>{},seedFailure:c=>failures.push(c)})
 try{
  obs.accept({type:'pair-runtime-verification-progress',completed:1,total:1});obs.accept({type:'pair-runtime-verified',manifestSha256:pin});obs.authorize()
  obs.accept({type:'pair-runtime-standard-profile-stage',manifestSha256:pin,phase:'prepare'})
  obs.accept({type:'pair-runtime-standard-profile-failed',manifestSha256:pin,code:closure})
  assert.deepEqual(failures,[closure]);assert.equal(obs.canAcceptReady(),false)
 } finally {obs.close()}
 const rejected=createStartupObserver();for(const raw of [closure+'\u2028',closure+'\u2029',closure+'\0',closure+'_SECRET'])rejected.push('stderr',Buffer.from('PAIR_PROFILE_FAILURE='+raw+'\n'))
 assert.equal(rejected.snapshot().profileFailure,null)
 const o=createStartupObserver();o.push('stderr',Buffer.from('PAIR_PROFILE_FAILURE='+closure+'\nPAIR_PROFILE_FAILURE='+closure+'_SECRET\nSECRET path/hash/ACL\n'))
 assert.equal(o.snapshot().profileFailure,closure);assert(!JSON.stringify(o.snapshot()).includes('SECRET'))
})

test('pre-host Windows child failure is a closed phase code and never readiness',()=>{
 const pin='a'.repeat(64)
 for(const suffix of ['AUTHORIZATION','BOUNDARY','OWNER_RECEIPT','ROSTER','WITNESS','WITNESS_METADATA','WITNESS_SEED','WITNESS_PROGRAM_PROVIDER','WITNESS_PROGRAM_DOCUMENT','WITNESS_PROGRAM_KB','WITNESS_PROGRAM_MEETING','WITNESS_PROGRAM_SKILL','WITNESS_PROGRAM_MODELS','PRIVATE_SECRET']){
  const value='PAIR_RC3_UPDATE_CHILD_'+suffix,known=suffix!=='PRIVATE_SECRET',failures=[]
  const o=startupVerification({total:1,manifestSha256:pin,standardProfile:true,progress:()=>{},verified:()=>{},timeout:()=>{},seedFailure:c=>failures.push(c)})
  const observed=createStartupObserver()
  try{
   o.accept({type:'pair-runtime-verification-progress',completed:1,total:1});o.accept({type:'pair-runtime-verified',manifestSha256:pin});o.authorize()
   o.accept({type:'pair-runtime-standard-profile-failed',manifestSha256:pin,code:value})
   assert.deepEqual(failures,[known?value:'PAIR_RC3_PROFILE_ADMISSION_FAILED']);assert.equal(o.canAcceptReady(),false)
   observed.push('stderr',Buffer.from('PAIR_PROFILE_FAILURE='+value+'\nPRIVATE path/token not retained\n'))
   assert.equal(observed.snapshot().profileFailure,known?value:null)
   assert(!JSON.stringify(observed.snapshot()).includes('PRIVATE'))
  }finally{o.close()}
 }
})

test('retained startup timings use only closed markers, bounded numbers, and detached rows',()=>{
 const o=createStartupObserver()
 for(const line of ['PAIR_STAGE=host-preflight-start elapsed-ms=12','PAIR_STAGE=host-preflight-done elapsed-ms=35','PAIR_STAGE=host-verify-start elapsed-ms=36','PAIR_STAGE=SECRET elapsed-ms=37','PAIR_STAGE=host-start elapsed-ms=99999999','PAIR_STAGE=host-ready elapsed-ms=71','PAIR_STAGE=host-ready elapsed-ms=72 PRIVATE'])o.push('stdout',Buffer.from(line+'\n'))
 assert.deepEqual(o.timingSnapshot(),[
  {stage:'host-preflight-start',elapsedMs:12},{stage:'host-preflight-done',elapsedMs:35},{stage:'host-verify-start',elapsedMs:36},{stage:'host-ready',elapsedMs:71}])
 o.timingSnapshot()[0].stage='SECRET'
 assert.equal(o.timingSnapshot()[0].stage,'host-preflight-start')
 for(let i=0;i<100;i++)o.push('stderr',Buffer.from('PAIR_STAGE=host-start elapsed-ms='+i+'\n'))
 assert.equal(o.timingSnapshot().length,32)
 assert(!JSON.stringify(o.timingSnapshot()).includes('SECRET'))
})
test('existing checkpoint spans are disjoint, aggregate repeated stages and distinguish seed and ordinary reopen',()=>{
 let clock=100.1
 const timing=createProfileCheckpointTiming(()=>clock)
 const key=name=>'PAIR_RC3_CHECKPOINT_'+name
 clock=105.2;timing.mark(key('NATIVE_IMPORT'))
 clock=110.4;timing.mark(key('PROFILE_STORAGE'))
 clock=124.9;timing.mark(key('NATIVE_ADD'))
 clock=130.2;timing.mark(key('PROFILE_STORAGE'))
 clock=132.1
 const row=timing.snapshot(true,'seed-once')
 assert.equal(row.elapsedMs,32);assert.equal(row.journal,'absent');assert.equal(row.seedAction,'seed-once')
 assert.equal(row.checkpointMs[key('PATH')],5)
 assert.equal(row.checkpointMs[key('NATIVE_IMPORT')],5)
 assert.equal(row.checkpointMs[key('PROFILE_STORAGE')],17)
 assert.equal(row.checkpointMs[key('NATIVE_ADD')],5)
 assert.equal(Object.values(row.checkpointMs).reduce((a,b)=>a+b),32)
 const cold=createProfileCheckpointTiming(()=>clock);clock+=9
 const reopened=cold.snapshot(false,'already-done')
 assert.equal(reopened.journal,'present');assert.equal(reopened.seedAction,'already-done');assert.equal(reopened.checkpointMs[key('NATIVE_ADD')],0)
 assert.deepEqual(summarizeProfileCheckpointTiming(row),row)
 assert.deepEqual(summarizeProfileCheckpointTiming({...row,path:'SECRET',checkpointMs:{...row.checkpointMs,SECRET:987}}),row)
 assert.equal(summarizeProfileCheckpointTiming({...row,elapsedMs:1}),null)
 assert.equal(summarizeProfileCheckpointTiming({...row,seedAction:'SECRET'}),null)
 assert.equal(summarizeProfileCheckpointTiming({...row,checkpointMs:{...row.checkpointMs,[key('NATIVE_ADD')]:-5}}),null)
 assert.equal(summarizeProfileCheckpointTiming(undefined),null)
 const unknown=createProfileCheckpointTiming(()=>clock);unknown.mark('SECRET');clock+=1;assert.equal(unknown.snapshot(false,'already-done'),null)
 const backwards=createProfileCheckpointTiming(()=>clock);clock-=2;assert.equal(backwards.snapshot(false,'already-done'),null)
})
test('canonical lifecycle observes one true ordinary stop and reopen before repair and a separate postrepair cold start',async()=>{
 const s=await readFile(new URL('./native-e2e.mjs',import.meta.url),'utf8')
 const a=s.indexOf("mark('stop');await stopHost()"),b=s.indexOf("mark('ordinary-reopen-before-repair');await startHost();assert.equal(await observeSeedOwner('ordinary'),seedJournal)"),c=s.indexOf("mark('stop-ordinary-before-repair');await stopHost()"),d=s.indexOf("mark('repair');await installer"),e=s.indexOf("mark('cold-reopen');const second=await startHost();assert.equal(await observeSeedOwner('cold'),seedJournal)")
 assert(a>=0&&b>a&&c>b&&d>c&&e>d)
 const owner=s.slice(s.indexOf('async function observeSeedOwner('),s.indexOf('async function verifyCanonicalKb('))
 assert(owner.includes('summarizeProfileCheckpointTiming(owner.profileStartupTiming)'))
 assert(owner.indexOf('assert.equal(owner.pid,status.hostPid)')<owner.indexOf('summarizeProfileCheckpointTiming(owner.profileStartupTiming)'))
})
