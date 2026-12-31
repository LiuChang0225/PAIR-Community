import assert from 'node:assert/strict'
import {test} from 'node:test'
import {spawn} from 'node:child_process'
import {mkdtempSync,realpathSync,rmSync,writeFileSync,symlinkSync,readFileSync} from 'node:fs'
import {tmpdir} from 'node:os'
import {join} from 'node:path'
import {createStartupObserver,currentExitReceipt,observeStartupExitReceipt} from './startup-observer.mjs'

test('actual failing child retains sanitized original stage and exit, not raw output',async t=>{
 const root=realpathSync(mkdtempSync(join(tmpdir(),'pair-start-observer-')));t.after(()=>rmSync(root,{recursive:true,force:true}))
 const path=join(root,'last-exit.json'),prior=observeStartupExitReceipt(path)
 assert.equal(prior.status,'missing')
 const markers=[],observer=createStartupObserver(x=>markers.push(x))
 const child=spawn(process.execPath,['-e',`
  const fs=require('node:fs');
  console.log('PAIR_STAGE=host-start elapsed-ms=8');
  console.log('PAIR_PROFILE_STAGE=prepare');
  console.error('fake raw path SECRET-PRIVATE');
  console.error('http://127.0.0.1/?token=SECRET-PRIVATE');
  console.error('PAIR_PROFILE_FAILURE=PAIR_RC3_CHECKPOINT_NATIVE_ADD');
  fs.writeFileSync(process.argv[1],JSON.stringify({code:7,signal:null,startupFailure:'profile-admission',normal:false,nonce:'SECRET-PRIVATE'}));
  process.exitCode=7;
 `,path],{stdio:['ignore','pipe','pipe']})
 child.stdout.on('data',b=>observer.push('stdout',b));child.stderr.on('data',b=>observer.push('stderr',b))
 const outcome=await new Promise(ok=>child.once('close',(code,signal)=>ok({code,signal})))
 const row=observer.snapshot({phase:'readiness-frame',elapsedMs:100,childExit:outcome,...currentExitReceipt(prior,observeStartupExitReceipt(path))})
 assert.deepEqual(row.childExit,{code:7,signal:null});assert.equal(row.receipt.code,7);assert.equal(row.receipt.startupFailure,'profile-admission')
 assert.equal(row.profileFailure,'PAIR_RC3_CHECKPOINT_NATIVE_ADD');assert.deepEqual(row.profileStages,['prepare']);assert.equal(row.receiptStatus,'new')
 assert(!JSON.stringify({row,markers}).includes('SECRET-PRIVATE'))
 const same=observeStartupExitReceipt(path);assert.equal(currentExitReceipt(same,observeStartupExitReceipt(path)).receiptStatus,'unchanged')
 const other=join(root,'linked.json');if(process.platform!=='win32'){symlinkSync(path,other);assert.equal(observeStartupExitReceipt(other).status,'unavailable')}
 writeFileSync(path,'x'.repeat(65537));assert.equal(observeStartupExitReceipt(path).status,'unavailable')
})
test('canonical same-owner fixture consumes both bounded observed streams and retains real early exit evidence',()=>{
 const s=readFileSync(new URL('./canonical-sealed-start.mjs',import.meta.url),'utf8')
 assert(s.includes("observer.push('stdout',chunk)"));assert(s.includes("observer.push('stderr',chunk)"))
 assert(s.includes('await deadline(closed,2000)'));assert(s.includes('currentExitReceipt(prior,observeStartupExitReceipt(exitPath))'))
 assert(s.includes("childExit:outcome,...exit"));assert(s.includes('native canonical startup failed; see bounded startup evidence'));assert(s.includes('if(!primaryFailure)throw Error'))
 assert(!s.includes('child.kill('));assert(!s.includes('console.log(ready)'));assert(!s.includes('child.stdout.resume()'))
 const observer=createStartupObserver();observer.push('stderr',Buffer.from('PAIR_PROFILE_FAILURE=PAIR_RC3_MODELS_COHORT_REVIEW_REQUIRED\n'))
 assert.equal(observer.snapshot().profileFailure,'PAIR_RC3_MODELS_COHORT_REVIEW_REQUIRED')
})
test('all six exact closure roles survive original failure-only IPC and bounded public observer',async()=>{
 const {verifyInstalledStandardPackage,isClosureFailureCode}=await import('../../apps/pair-web/standard-archive-roster.mjs')
 const {profileCheckpointCode}=await import('../../apps/pair-web/standard-profile-boot.mjs')
 const {startupVerification}=await import('../../distribution/windows/pair-carrier.mjs')
 const roles={'@pair/llm-provider-canonical':'PROVIDER','@pair/document-processing':'DOCUMENT','@pair/kb-lite':'KB','@pair/meeting-notes':'MEETING','@pair/skill-center':'SKILL','@pair/llm-provider-models-ui':'MODELS'}
 const checkpoint='PAIR_RC3_CHECKPOINT_PACKAGE_CLOSURE',pin='a'.repeat(64)
 for(const [name,role] of Object.entries(roles)){
  const code='PAIR_RC3_CLOSURE_'+role+'_ROSTER_REJECTED'
  await assert.rejects(verifyInstalledStandardPackage({expectedName:name,roster:null}),e=>e.code===code)
  assert(isClosureFailureCode(code))
  assert.equal(profileCheckpointCode({code,message:'SECRET-PRIVATE'},checkpoint),code)
  const seen=[],ipc=startupVerification({total:1,manifestSha256:pin,standardProfile:true,progress:()=>{},verified:()=>{},seedFailure:x=>seen.push(x),timeout:()=>{}})
  try{
   ipc.accept({type:'pair-runtime-verification-progress',completed:1,total:1})
   ipc.accept({type:'pair-runtime-verified',manifestSha256:pin});ipc.authorize()
   ipc.accept({type:'pair-runtime-standard-profile-stage',manifestSha256:pin,phase:'prepare'})
   ipc.accept({type:'pair-runtime-standard-profile-failed',manifestSha256:pin,code})
   assert.deepEqual(seen,[code]);assert.equal(ipc.canAcceptReady(),false)
  }finally{ipc.close()}
  const observer=createStartupObserver();observer.push('stderr',Buffer.from('PAIR_PROFILE_FAILURE='+seen[0]+'\n'))
  assert.equal(observer.snapshot().profileFailure,code);assert(!JSON.stringify(observer.snapshot()).includes('SECRET-PRIVATE'))
 }
 for(const code of ['PAIR_RC3_CLOSURE_MODELS_TREE_SCAN_SECRET','PAIR_RC3_CLOSURE_FOREIGN_TREE_SCAN_REJECTED','PAIR_RC3_CLOSURE_MODELS_TREE_SCAN_CONTENT_IDENTITY\n']){
  assert.equal(isClosureFailureCode(code),false);assert.equal(profileCheckpointCode({code},checkpoint),checkpoint)
 }
})
