import test from 'node:test';
import assert from 'node:assert/strict';
import {spawn} from 'node:child_process';
import {AzureCliAuth,azureCliHostFailure,runAzureCliProcess} from '../src/dsh-azure-native.mjs';
import {testProviderConnection} from '../src/provider-connection-test.mjs';
import {nativeProviderSignin} from '../src/dsh-provider-signin.mjs';
const tenantId='11111111-1111-1111-1111-111111111111',subscriptionId='22222222-2222-2222-2222-222222222222';
const account={tenantId,subscriptionId,user:'test@example.test'};
const options={authMode:'azure-cli',tenantId,cliAccount:account};
const raw={tenantId,id:subscriptionId,user:{type:'user',name:account.user},environmentName:'AzureCloud'};
const fail=code=>Object.assign(Error('fixture only'),{code});
const yieldTick=()=>new Promise(resolve=>setImmediate(resolve));
const fixtureToken=now=>({token:'synthetic-token',expiresOnTimestamp:now+90000});

test('probe timeout is unknown; definite mismatch/login state and token errors remain distinct',async()=>{
  const timeout=new AzureCliAuth({runner:async()=>{throw fail('ETIMEDOUT');}});
  assert.deepEqual(await timeout.accountStatus(options),{state:'unknown',reason:'timeout'});
  const missing=new AzureCliAuth({runner:async()=>JSON.stringify({...raw,id:'33333333-3333-3333-3333-333333333333'})});
  assert.deepEqual(await missing.accountStatus(options),{state:'missing',reason:'account-changed'});
  const life=new AbortController();
  const signin=nativeProviderSignin({signal:life.signal,status:()=>timeout.accountStatus(options)});
  assert.deepEqual(await signin.status('azure'),{authorized:false,state:'unknown',reason:'timeout'});
  class NativeError extends Error{constructor(message,code){super(message);this.code=code;}}
  const test=await testProviderConnection({canonicalDiagnostics:true,localCheck:async signal=>{
    try{await timeout.assertConfirmed(options,signal);return 'configured';}catch(error){throw azureCliHostFailure(error,NativeError);}
  },invoke:()=>assert.fail('model must not run')});
  assert.equal(test.reason,'timeout');assert.equal(test.authSource,'azure-cli');assert.equal(test.transport,'unknown');assert.equal(test.model,'not-tested');assert.equal(test.credential,'unknown');
});

test('twenty callers share one cold token acquisition, all verify current account; warm read still probes, expiry refreshes',async()=>{
  let now=100000000,probes=0,requests=0,activeAccount=raw;
  const gate=Promise.withResolvers();
  const auth=new AzureCliAuth({now:()=>now,runner:async()=>{probes++;return JSON.stringify(activeAccount);},
    createCredential:async()=>({getToken:async()=>{requests++;await gate.promise;return fixtureToken(now);}})});
  const work=Promise.all(Array.from({length:20},()=>auth.getToken(options)));
  await yieldTick();assert.equal(requests,1);assert.equal(probes,20);
  gate.resolve();assert.deepEqual(await work,Array(20).fill('synthetic-token'));assert.equal(probes,21);
  assert.equal(await auth.getToken(options),'synthetic-token');assert.equal(probes,22);assert.equal(requests,1);
  now+=70000;assert.equal(await auth.getToken(options),'synthetic-token');assert.equal(requests,2);
  activeAccount={...raw,user:{type:'user',name:'other@example.test'}};
  await assert.rejects(auth.getToken(options),/REQUIRES_CONFIRMATION/);assert.equal(requests,2);
  activeAccount=raw;assert.equal(await auth.getToken(options),'synthetic-token');assert.equal(requests,3);
});

test('one cancelled waiter does not kill another; last cancelled waiter aborts underlying work and waits for settling',async()=>{
  let callerCount=0,abortCount=0,settled=0;
  const gates=[];
  const auth=new AzureCliAuth({runner:()=>JSON.stringify(raw),createCredential:()=>({getToken:async(_scope,{abortSignal})=>{
    callerCount++;const gate=Promise.withResolvers();gates.push(gate);
    const listen=()=>{abortCount++;gate.reject(abortSignal.reason);};
    abortSignal.addEventListener('abort',listen,{once:true});
    try{await gate.promise;return fixtureToken(Date.now());}finally{abortSignal.removeEventListener('abort',listen);settled++;}
  }})});
  const a=new AbortController(),b=new AbortController();
  const t1=auth.getToken(options,a.signal).catch(e=>e),t2=auth.getToken(options,b.signal);
  await yieldTick();assert.equal(callerCount,1);a.abort();assert.equal((await t1).name,'AbortError');assert.equal(abortCount,0);
  gates[0].resolve();assert.equal(await t2,'synthetic-token');assert.equal(settled,1);
  auth.invalidate();
  const c=new AbortController(),d=new AbortController();
  const t3=auth.getToken(options,c.signal).catch(e=>e),t4=auth.getToken(options,d.signal).catch(e=>e);
  await yieldTick();assert.equal(callerCount,2);c.abort();d.abort();
  assert.equal((await t3).name,'AbortError');assert.equal((await t4).name,'AbortError');
  assert.equal(abortCount,1);assert.equal(settled,2);
});

test('late success after configuration invalidation is not deliverable and is not reused',async()=>{
  const gate=Promise.withResolvers();let requests=0;
  const auth=new AzureCliAuth({runner:()=>JSON.stringify(raw),createCredential:()=>({getToken:async()=>{
    requests++;await gate.promise;return fixtureToken(Date.now());
  }})});
  const work=auth.getToken(options).catch(e=>e);await yieldTick();assert.equal(requests,1);
  auth.invalidate();gate.resolve();
  assert.equal((await work).name,'AbortError');
  assert.equal(await auth.getToken(options),'synthetic-token');assert.equal(requests,2);
});

test('cold post-check timeout cannot hand off token or cache it',async()=>{
  let probes=0,requests=0;
  const auth=new AzureCliAuth({runner:()=>{if(++probes===2)throw fail('ETIMEDOUT');return JSON.stringify(raw);},
    createCredential:()=>({getToken:()=>{requests++;return fixtureToken(Date.now());}})});
  class NativeError extends Error{constructor(message,code){super(message);this.code=code;}}
  await assert.rejects(auth.getToken(options),e=>azureCliHostFailure(e,NativeError).code==='TIMEOUT');
  assert.equal(await auth.getToken(options),'synthetic-token');assert.equal(requests,2);
});

test('owned actual synthetic child is stopped and awaited on deadline; cancellation never returns token', {skip:process.platform==='win32'?'Windows process-tree evidence requires native Windows CI':false},async()=>{
  // Replace only the executable fixture: no az command or external network.
  let child;
  const spawnChild=(_file,_args,opts)=>{
    child=spawn(process.execPath,['-e','setInterval(()=>{},1000)'],opts);return child;
  };
  await assert.rejects(runAzureCliProcess('account',{timeoutMs:70,spawnChild}),e=>e.code==='ETIMEDOUT');
  assert.notEqual(child.signalCode,null);assert.throws(()=>process.kill(child.pid,0),e=>e.code==='ESRCH');
  const ctl=new AbortController();
  const work=runAzureCliProcess('account',{timeoutMs:2000,signal:ctl.signal,spawnChild});
  ctl.abort();
  await assert.rejects(work,e=>e.code==='ABORTED');assert.notEqual(child.signalCode,null);
});

test('definite mismatch observed by settings invalidates a warm token even if old account later returns',async()=>{
 let current=raw,requests=0;
 const auth=new AzureCliAuth({runner:()=>JSON.stringify(current),createCredential:()=>({getToken:()=>{requests++;return fixtureToken(Date.now());}})});
 await auth.getToken(options);current={...raw,user:{type:'user',name:'other@example.test'}};
 assert.equal((await auth.accountStatus(options)).state,'missing');
 current=raw;await auth.getToken(options);assert.equal(requests,2);
});

test('401 invalidates only the rejected cached token; a late rejection cannot invalidate a newer token',async()=>{
 let issued=0;
 const auth=new AzureCliAuth({runner:()=>JSON.stringify(raw),createCredential:()=>({getToken:()=>({...fixtureToken(Date.now()),token:'synthetic-'+ ++issued})})});
 const older=await auth.getToken(options);auth.invalidateRejectedToken(older);
 const newer=await auth.getToken(options);assert.notEqual(newer,older);
 auth.invalidateRejectedToken(older);assert.equal(await auth.getToken(options),newer);assert.equal(issued,2);
});

test('canonical outer timeout/cancel distinguishes unstarted model check from interrupted verification',async()=>{
 const waitAbort=(signal,value)=>new Promise(resolve=>{
   const timer=setTimeout(()=>resolve(value),1000);
   const finish=()=>{clearTimeout(timer);resolve(value);};
   signal.addEventListener('abort',finish,{once:true});
   if(signal.aborted)finish();
 });
 const local=await testProviderConnection({canonicalDiagnostics:true,timeoutMs:5,localCheck:signal=>waitAbort(signal,'unknown'),invoke:()=>assert.fail('must not enter model phase')});
 assert.equal(local.model,'not-tested');assert.equal(local.reason,'timeout');
 const timed=await testProviderConnection({canonicalDiagnostics:true,timeoutMs:5,localCheck:async()=> 'configured',invoke:signal=>waitAbort(signal)});
 assert.equal(timed.model,'interrupted');assert.equal(timed.reason,'timeout');assert.equal(timed.transport,'unknown');
 const cancel=new AbortController();let began=false;
 const work=testProviderConnection({canonicalDiagnostics:true,signal:cancel.signal,localCheck:async()=> 'configured',invoke:signal=>{began=true;cancel.abort();return Promise.resolve();}});
 const result=await work;assert.equal(began,true);assert.equal(result.model,'interrupted');assert.equal(result.reason,'cancelled');
 // Existing independent Provider callers retain their original wire contract.
 const legacy=await testProviderConnection({timeoutMs:5,localCheck:async()=> 'configured',invoke:signal=>waitAbort(signal)});
 assert.equal(legacy.model,'not-tested');
});
