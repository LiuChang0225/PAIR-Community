import test from 'node:test';
import assert from 'node:assert/strict';
import {testProviderConnection,consumeConnectionStream,connectionTestPrompt,publicCopilotConnectionGrant,assertCopilotConnectionGrant} from '../src/provider-connection-test.mjs';
const localCheck=async()=> 'configured';
const success=async function*(){yield {type:'text-delta',text:'private fixture answer'};yield {type:'finish',reason:{kind:'stop'}};};
const check=error=>testProviderConnection({localCheck,invoke:async()=>{throw error;}});
test('explicit selected-model test returns only safe result and timing; no response body',async()=>{
  const result=await testProviderConnection({localCheck,invoke:signal=>consumeConnectionStream(success(),signal)});
  assert.equal(result.credential,'configured');assert.equal(result.transport,'reachable');assert.equal(result.model,'passed');
  assert.equal(result.reason,'passed');assert(Number.isFinite(Date.parse(result.checkedAt)));assert(result.elapsedMs>=0);assert(!JSON.stringify(result).includes('private fixture answer'));
  assert.equal(connectionTestPrompt,'Reply with OK.');
});
test('missing credential never makes a network model attempt',async()=>{
  let calls=0;
  const r=await testProviderConnection({localCheck:async()=> 'missing',invoke:async()=>{calls++;}});
  assert.equal(calls,0);assert.equal(r.credential,'missing');assert.equal(r.reason,'credential-missing');assert.equal(r.model,'not-tested');
  const unknown=await testProviderConnection({localCheck:async()=>{throw Error('secret local error');},invoke:async()=>{calls++;}});
  assert.equal(unknown.reason,'credential-unavailable');assert.equal(calls,0);assert(!JSON.stringify(unknown).includes('secret'));
});
test('typed errors distinguish credential vs permission vs model vs rate/quota/network; no raw diagnostics',async()=>{
  for(const [error,reason,transport] of [
    [{status:401,code:'AUTH'},'unauthorized','reachable'],[{status:403,code:'AUTH'},'forbidden','reachable'],
    [{status:404},'model-unavailable','reachable'],[{code:'UNKNOWN_MODEL'},'model-unavailable','unknown'],
    [{status:429,code:'INSUFFICIENT_QUOTA'},'quota-exhausted','reachable'],[{status:429},'rate-limited','reachable'],
    [{code:'ETIMEDOUT'},'timeout','unreachable'],[{code:'TRANSPORT'},'network','unreachable'],[{status:503},'server-error','reachable'],
    [{status:400},'invalid-request','reachable'],[{code:'AUTH'},'auth-failed','unknown'],[{code:'MISSING_CREDENTIAL'},'credential-missing','unknown'],
    [{statusCode:403},'forbidden','reachable'],[{code:'random secret raw error'},'unknown-error','unknown'],
  ]){
    const r=await check({...error,message:'Bearer fixture token, raw provider response'});assert.equal(r.reason,reason);assert.equal(r.transport,transport);assert.equal(r.credential,reason==='credential-missing'?'missing':reason==='credential-unavailable'?'unknown':'configured');
    assert(!JSON.stringify(r).includes('Bearer'));assert(!JSON.stringify(r).includes('secret raw'));
  }
});
test('native error finish is not mistaken for completed response; no text or tool calls fails',async()=>{
  const fail=async function*(){yield {type:'text-delta',text:'earlier fixture'};yield {type:'finish',reason:{kind:'error',failure:{status:403,code:'AUTH',message:'secret'}}};};
  const r=await testProviderConnection({localCheck,invoke:s=>consumeConnectionStream(fail(),s)});assert.equal(r.reason,'forbidden');
  for(const chunks of [[{type:'finish',reason:{kind:'stop'}}],[{type:'tool-call-delta'}],[{type:'text-delta',text:'partial'}]]){
    const r=await testProviderConnection({localCheck,invoke:s=>consumeConnectionStream((async function*(){yield* chunks;})(),s)});assert.equal(r.reason,'incomplete-response');
  }
});
test('explicit cancellation and timeout stop the result and abort the transport without retry',async()=>{
  const ctl=new AbortController();let invocations=0,aborted=false,settled=false;
  const work=testProviderConnection({localCheck,signal:ctl.signal,onSettled:()=>{settled=true;},invoke:async s=>{invocations++;await new Promise(resolve=>s.addEventListener('abort',()=>{aborted=true;resolve();},{once:true}));}});
  setTimeout(()=>ctl.abort(),5);const result=await work;assert.equal(result.reason,'cancelled');await new Promise(r=>setTimeout(r,5));assert(aborted&&settled);assert.equal(invocations,1);
  const r=await testProviderConnection({localCheck,timeoutMs:10,invoke:async()=>{await new Promise(r=>setTimeout(r,30));}});assert.equal(r.reason,'timeout');assert.equal(r.transport,'unknown');
});


test('native Copilot checks only the configured public grant, never an enterprise grant or host',()=>{
  const publicGrant={kind:'grant',payload:{type:'oauth',access:'fixture-not-a-token'}};
  assert.equal(publicCopilotConnectionGrant(undefined,publicGrant),'configured');
  assert.equal(publicCopilotConnectionGrant('github.com',publicGrant),'configured');
  assert.equal(publicCopilotConnectionGrant('enterprise.example.test',publicGrant),'unknown');
  assert.equal(publicCopilotConnectionGrant('github.com',{...publicGrant,payload:{...publicGrant.payload,enterpriseUrl:'https://enterprise.example.test'}}),'unknown');
  assert.equal(publicCopilotConnectionGrant('github.com',undefined),'missing');
});


test('cancellation during final Copilot grant recheck prevents adapter invocation',async()=>{
  const controller=new AbortController();let invoked=0,release,entered;
  const checking=new Promise(resolve=>{entered=resolve});
  const work=testProviderConnection({signal:controller.signal,localCheck:async()=> 'configured',invoke:async signal=>{
    await assertCopilotConnectionGrant(async()=>{entered();await new Promise(resolve=>{release=resolve});return 'configured'},signal);
    signal.throwIfAborted();invoked++;
  }});
  await checking;controller.abort();release();
  assert.equal((await work).reason,'cancelled');await new Promise(resolve=>setImmediate(resolve));assert.equal(invoked,0);
});

test('RC4 canonical quota/auth and HTTP facts remain distinct, including nested typed failures',async()=>{
  for(const [error,reason,status] of [
    [{code:'QUOTA',status:429},'quota-exhausted',429],
    [{code:'ACCOUNT_QUOTA',status:402},'quota-exhausted',402],
    [{code:'QUOTA',status:503},'quota-exhausted',503],
    [{status:429,code:'RATE_LIMIT'},'rate-limited',429],
    [{status:402,code:'PI_AI_ERROR'},'billing-required',402],
    [{code:'ACCOUNT_SIGN_IN_REQUIRED'},'credential-missing',undefined],
    [{code:'ACCOUNT_TOKEN_INVALID'},'auth-failed',undefined],
    [{code:'AUTH',failure:{code:'AUTH',status:403,requestId:'secret-id'}},'forbidden',403],
    [{code:'QUOTA',failure:{code:'QUOTA',status:503}},'quota-exhausted',503],
    [{code:'HTTP_402'},'billing-required',402],
    [{code:'PI_AI_ERROR',failure:{code:'QUOTA',status:402}},'unknown-error',undefined],
    [{code:'PI_AI_ERROR',message:'payment required quota exceeded'},'unknown-error',undefined],
  ]){
    const r=await check({...error,message:error.message??'raw secret diagnostics'});
    assert.equal(r.reason,reason);assert.equal(r.httpStatus,status);
    assert(!JSON.stringify(r).includes('raw secret'));assert(!JSON.stringify(r).includes('secret-id'));
  }
});
test('typed failures in native finish chunks preserve quota vs generic rate limit',async()=>{
  for(const [code,status,reason] of [['QUOTA',429,'quota-exhausted'],['ACCOUNT_QUOTA',402,'quota-exhausted'],['RATE_LIMIT',429,'rate-limited'],['PI_AI_ERROR',402,'billing-required']]){
    const stream=(async function*(){yield {type:'finish',reason:{kind:'error',failure:{code,status,message:'raw secret'}}};})();
    const r=await testProviderConnection({localCheck,invoke:signal=>consumeConnectionStream(stream,signal)});
    assert.equal(r.reason,reason);assert.equal(r.httpStatus,status);
    assert(!JSON.stringify(r).includes('secret'));
  }
});
test('changed or unsupported Copilot grant cannot be mistaken as a sign-in requirement',async()=>{
  const missing=await testProviderConnection({localCheck,invoke:signal=>assertCopilotConnectionGrant(async()=> 'missing',signal)});
  const unknown=await testProviderConnection({localCheck,invoke:signal=>assertCopilotConnectionGrant(async()=> 'unknown',signal)});
  assert.equal(missing.reason,'credential-missing');assert.equal(missing.credential,'missing');assert.equal(unknown.reason,'credential-unavailable');assert.equal(unknown.credential,'unknown');
});
