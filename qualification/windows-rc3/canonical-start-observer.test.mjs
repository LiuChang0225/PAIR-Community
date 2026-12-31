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
