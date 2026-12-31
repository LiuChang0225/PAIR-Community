import {test} from 'node:test'
import assert from 'node:assert/strict'
import {mkdtemp,mkdir,readFile,realpath,rm} from 'node:fs/promises'
import {join} from 'node:path'
import {spawn} from 'node:child_process'
import {randomUUID,createHash} from 'node:crypto'
import {fileURLToPath} from 'node:url'
import {setTimeout as delay} from 'node:timers/promises'
import {generationLogPath} from '@deepseek-ai/dsh-session-persistence-jsonl/src/format.ts'
import {fixtureServer} from './fixture.mjs'

const script=fileURLToPath(new URL('c26-native-owner-child.mjs',import.meta.url))
const sha=bytes=>createHash('sha256').update(bytes).digest('hex')
for(const {api,fault} of [{api:'openai-completions',fault:false},{api:'openai-responses',fault:false},{api:'openai-responses',fault:true}])test('actual SDK + native mixed authority text-only '+api+(fault?' terminal storage failure':''),{timeout:90000},async t=>{
 const root=await realpath(await mkdtemp(join(process.env.C1_TEST_ROOT,'c26-')))
 for(const name of ['profile','state','workspace'])await mkdir(join(root,name))
 const sid='session-'+randomUUID(),sdkId=randomUUID(),children=new Set()
 const path=generationLogPath(join(root,'profile/sessions-v5'),undefined,sid,5,'none')
 const readRows=async()=>String(await readFile(path)).trimEnd().split('\n').map(JSON.parse)
 const fixture=await fixtureServer(async row=>{
   const [header,...rows]=await readRows()
   assert.equal(header.id,sid);assert.equal(header.engineBinding.recoveryId,sdkId)
   const dispatch=rows.filter(x=>x.entry?.kind==='dispatch-intent').at(-1)
   assert(dispatch);assert.equal(rows.at(-1).event.type,'step/start')
   const active=rows.filter(x=>x.attemptId===dispatch.attemptId)
   assert.deepEqual(active.map(x=>x.entry?.kind??x.event?.type),['dispatch-intent','turn/start','user/message','step/start'])
   assert(!active.some(x=>x.entry?.kind==='terminal-committed'))
   assert.equal(active[2].event.data.id,'host-input-'+dispatch.attemptId)
   assert.equal(active[2].event.data.content[0].text,row.isHold?'FIXTURE:HOLD':'FIXTURE:WARMUP')
 })
 const start=mode=>{
  const p=spawn(process.execPath,['--experimental-transform-types',script,mode,root,fixture.baseUrl,api,sid,sdkId],{stdio:['ignore','pipe','pipe','ipc'],env:process.env})
  children.add(p);let out='',err='',timer
  p.stdout.on('data',x=>out+=x);p.stderr.on('data',x=>err+=x)
  const result=new Promise((resolve,reject)=>{
   p.once('error',reject)
   p.once('close',(code,signal)=>{clearTimeout(timer);children.delete(p);if(code!==0){reject(Error('C26 child '+mode+' '+code+' '+signal+' '+err.slice(-4000)+' '+out.slice(-500)));return}try{resolve(JSON.parse(out.trim().split('\n').at(-1)))}catch(e){reject(e)}})
   timer=setTimeout(()=>p.kill('SIGKILL'),30000);timer.unref()
  })
  return {p,result}
 }
 try{
  if(fault){
   const first=await start('fault').result
   assert.equal(first.terminalStorageFailure,true);assert.equal(first.sdkReturnedFinal,true);assert.equal(first.tokens,1)
   const bytes=await readFile(path),[header,...physical]=await readRows()
   assert.equal(physical.length,7);assert.equal(physical.at(-1).event.type,'turn/end')
   assert(!physical.some(x=>x.entry?.kind==='terminal-committed'))
   const cold=await start('inspect-fault').result
   assert.equal(cold.nativeDoneHostUnresolved,true);assert.equal(cold.noReplay,true);assert.equal(cold.tokens,0)
   assert.notEqual(first.pid,cold.pid);assert.equal(fixture.requests.length,1)
   assert.deepEqual(await readFile(path),bytes)
   t.diagnostic(JSON.stringify({api,actualSdkAndNativeOwnerSameChild:true,actualRequests:1,distinctProcesses:2,
    actualNativeTurnEnd:true,actualSdkFinal:true,terminalPhysicalWriteFailed:true,coldHostUnresolved:true,noReplay:true,sourceReads:0}))
   return
  }
  const first=await start('create').result;assert.equal(first.decision,'complete');assert.equal(first.nativeRows,6)
  assert.equal(first.physicalRows,8);assert(first.nativeDeltaCount>=2);assert.equal(first.tokens,1);assert.equal(fixture.requests.length,1)
  const firstBytes=await readFile(path);assert.equal(first.physicalSha256,sha(firstBytes))
  const canceled=start('cancel')
  await Promise.race([fixture.held,canceled.result.then(()=>{throw Error('C26 premature exit')}),delay(10000,undefined,{ref:false}).then(()=>{throw Error('C26 held timeout')})])
  canceled.p.send('abort');const second=await canceled.result
  assert.equal(second.cancelDecision,'unresolved-no-replay');assert.equal(second.priorDecision,'complete');assert.equal(second.tokens,1)
  assert.equal(fixture.holdDisconnected,true)
  const canceledBytes=await readFile(path);assert(canceledBytes.subarray(0,firstBytes.length).equals(firstBytes))
  assert.equal(second.physicalSha256,sha(canceledBytes))
  const third=await start('inspect').result;assert.equal(third.priorDecision,'complete');assert.equal(third.cancelDecision,'unresolved-no-replay')
  assert.equal(third.noReplay,true);assert.equal(third.tokens,0);assert.equal(fixture.requests.length,2)
  assert.equal(new Set([first.pid,second.pid,third.pid]).size,3)
  assert.deepEqual(await readFile(path),canceledBytes)
  for(const row of fixture.requests){
   assert.equal(row.path,api==='openai-responses'?'/v1/responses':'/v1/chat/completions')
   assert.equal(row.model,'fixture-wire-alias');assert.equal(row.auth,true);assert.equal(row.stream,true);assert.deepEqual(row.toolNames,['pair_read_fixture'])
  }
  t.diagnostic(JSON.stringify({api,actualSdkAndNativeOwnerSameChild:true,distinctProcesses:3,actualRequests:2,firstDecision:'complete',nativeRows:first.nativeRows,physicalRows:first.physicalRows,nativeDeltaCount:first.nativeDeltaCount,dispatchPhysicalBeforeHttp:true,actualSdkIdCorrelation:true,negativeCorrelation:true,transportDisconnectedBeforeCleanup:true,coldCancelDecision:'unresolved-no-replay',noReplay:true,physicalPrefixUnchanged:true,sourceReads:0,actualSdkOrder:first.observedOrder,nativePhysicalOrder:first.nativeOrder}))
 }finally{
  const exited=[...children].map(p=>new Promise(r=>{p.once('close',r);p.kill('SIGKILL')}))
  fixture.releaseHold();await Promise.all(exited);await fixture.close();await rm(root,{recursive:true,force:true})
 }
})
