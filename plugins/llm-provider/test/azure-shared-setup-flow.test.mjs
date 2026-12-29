import test from 'node:test';
import assert from 'node:assert/strict';
import {AzureSetupFlow,ARM_SCOPE,INFERENCE_SCOPE,entraAccountFingerprint} from '../src/azure-setup-flow.mjs';
import {AzureArmReader} from '../src/azure-arm-discovery.mjs';
const tenantId='11111111-1111-4111-8111-111111111111',clientId='22222222-2222-4222-8222-222222222222',sub='33333333-3333-4333-8333-333333333333';
const user='example@example.invalid',record={tenantId,clientId,username:user,homeAccountId:'synthetic-account'};
const input={authMode:'entra',tenantId,clientId};
const token=scope=>({token:scope===ARM_SCOPE?'SYNTHETIC_ARM_TOKEN':'SYNTHETIC_INFERENCE_TOKEN',expiresOnTimestamp:Date.now()+600000});
const endpoint='https://fake-region.openai.azure.com/openai/v1';
const response=value=>new Response(JSON.stringify({value}));
function fixture({deny=false,drift=false,forbidden=false}={}){
 const calls=[],arms=[];
 const enca=async (opts)=>{assert.equal(opts.loginMode,'browser');return {serialize:JSON.stringify,credential:{
  async authenticate(scope){calls.push(['authenticate',scope]);if(scope===ARM_SCOPE&&deny)throw Error('AADSTS65001 synthetic');return scope===ARM_SCOPE&&drift?{...record,homeAccountId:'other'}:record},
  async getToken(scope){calls.push(['token',scope]);return token(scope)}
 }}};
 const arm=new AzureArmReader({transport:async(url,opts)=>{
  assert.equal(url.origin,'https://management.azure.com');assert.equal(opts.redirect,'error');assert.equal(opts.headers.authorization,'Bearer SYNTHETIC_ARM_TOKEN');arms.push(url.pathname);
  if(forbidden)return new Response('{}',{status:403});
  if(url.pathname==='/subscriptions')return response([{subscriptionId:sub,tenantId,displayName:'Synthetic',state:'Enabled'}]);
  if(url.pathname.endsWith('/accounts'))return response([{kind:'OpenAI',name:'fake-region',id:'/subscriptions/'+sub+'/resourceGroups/test/providers/Microsoft.CognitiveServices/accounts/fake-region',location:'test',properties:{endpoint}}]);
  if(url.pathname.endsWith('/deployments'))return response([{name:'deployment-alias',properties:{provisioningState:'Succeeded',capabilities:{responses:'true'},model:{name:'gpt-synthetic'}}}]);
  throw Error('unexpected path');
 }});
 return {flow:new AzureSetupFlow({entra:enca,arm}),calls,arms};
}
async function events(flow,owner='owner'){const all=[];for await(const e of flow.login(input,owner))all.push(e);return all}
test('Entra owner confirmation, separate audiences, scoped ARM and consume only after explicit staging',async()=>{
 const {flow,calls,arms}=fixture(),ev=await events(flow),cand=ev.find(e=>e.kind==='candidate');
 assert.equal(ev.at(-1).status,'authorized');assert(!JSON.stringify(ev).includes('SYNTHETIC_'));
 assert.deepEqual(calls,[['authenticate',INFERENCE_SCOPE],['token',INFERENCE_SCOPE],['authenticate',ARM_SCOPE],['token',ARM_SCOPE]]);
 await assert.rejects(flow.confirm(cand.session,cand.account,'another-owner'),/STALE/);
 const confirmed=await flow.confirm(cand.session,cand.account,'owner');assert.deepEqual(confirmed.subscriptions,[{id:sub,name:'Synthetic'}]);
 assert.equal((await flow.resources(confirmed.binding,sub,'owner'))[0].endpoint,endpoint);
 assert.equal((await flow.deployments(confirmed.binding,sub,endpoint,'owner')).models[0].id,'deployment-alias');
 const staged=await flow.stage(confirmed.binding,sub,endpoint,'owner');assert(!JSON.stringify(staged).includes('SYNTHETIC_'));
 await assert.rejects(flow.consume(staged.ticket,'owner',undefined,()=>{throw Error('expected fenced write failure')}),/fenced/);
 await flow.consume(staged.ticket,'owner',undefined,async data=>{assert.equal(data.inferenceToken.token,'SYNTHETIC_INFERENCE_TOKEN');assert.equal(data.azureSso.entraAccount.accountFingerprint,entraAccountFingerprint(tenantId,clientId,record.homeAccountId));assert.equal(data.azureSso.entraAccount.subscriptionId,sub);assert(!JSON.stringify(data.azureSso).includes(record.homeAccountId));assert.equal(data.baseURL,endpoint)});
 await assert.rejects(flow.consume(staged.ticket,'owner',undefined,()=>{}),/STALE/);assert(arms.length>=3);
});
test('ARM consent denied or subscription 403 allows explicit manual endpoint but no ARM data',async()=>{
 for(const opts of [{deny:true},{forbidden:true}]){
  const {flow}=fixture(opts),cand=(await events(flow)).find(e=>e.kind==='candidate');
  const result=await flow.confirm(cand.session,cand.account,'owner');assert.deepEqual(result.subscriptions,[]);assert.match(result.discoveryError,/CONSENT_REQUIRED|FORBIDDEN/);
  const staged=await flow.stage(result.binding,undefined,endpoint,'owner');assert.equal(staged.azureSso.resource,'https://ai.azure.com');
 }
});
test('second browser identity mismatch refuses setup before any ARM request',async()=>{
 const {flow,arms}=fixture({drift:true}),ev=await events(flow);
 assert(!ev.some(e=>e.kind==='candidate'));assert.match(ev.at(-1).reason,/ACCOUNT_CHANGED/);assert.equal(arms.length,0);
});
test('CLI account drift and unsafe endpoints refuse without launching login or changing global subscription',async()=>{
 const account={tenantId,user,subscriptionId:sub};let current=true;
 const cli={probe:async()=>({kind:'ready',account}),status:async()=>current,createCredential:async()=>({getToken:async()=>token(ARM_SCOPE)})};
 const flow=new AzureSetupFlow({cli});
 const p=await flow.probe({authMode:'azure-cli'},'owner');const c=await flow.confirm(p.session,p.account,'owner');
 assert.equal(c.subscriptions[0].id,sub);
 await assert.rejects(flow.stage(c.binding,sub,'https://not.azure.example.invalid','owner'),/ENDPOINT_INVALID/);
 current=false;await assert.rejects(flow.stage(c.binding,sub,endpoint,'owner'),/ACCOUNT_CHANGED/);
});
test('CLI absent, broken, signed out, reauthentication and unsupported states remain distinct',async()=>{
 for(const kind of ['not-installed','unavailable','signed-out','signed-out-or-unavailable','reauth-required','unsupported-account']){
  const flow=new AzureSetupFlow({cli:{probe:async()=>({kind})}});
  assert.deepEqual(await flow.probe({authMode:'azure-cli'},'owner'),{state:kind});
 }
});
test('cancellation by ticket and mismatched owner cannot consume a setup',async()=>{
 const {flow}=fixture(),candidate=(await events(flow)).find(e=>e.kind==='candidate'),result=await flow.confirm(candidate.session,candidate.account,'owner');
 const staged=await flow.stage(result.binding,sub,endpoint,'owner');
 flow.cancel(staged.ticket,'other');await assert.rejects(flow.consume(staged.ticket,'other',undefined,()=>{}),/STALE/);
 flow.cancel(staged.ticket,'owner');await assert.rejects(flow.consume(staged.ticket,'owner',undefined,()=>{}),/STALE/);
});
test('same-tenant subscriptions only, multiple choices and different tenant excluded',async()=>{
 const other='44444444-4444-4444-8444-444444444444';
 const reader=new AzureArmReader({transport:async()=>response([
  {subscriptionId:sub,tenantId,displayName:'A',state:'Enabled'},
  {subscriptionId:other,tenantId,displayName:'B',state:'Enabled'},
  {subscriptionId:'55555555-5555-4555-8555-555555555555',tenantId:other,displayName:'Other tenant',state:'Enabled'},
  {subscriptionId:'66666666-6666-4666-8666-666666666666',tenantId,displayName:'Disabled',state:'Disabled'}
 ])});
 assert.deepEqual(await reader.subscriptions('fake',AbortSignal.timeout(1000),tenantId),[{id:sub,name:'A'},{id:other,name:'B'}]);
});

function concurrentCli(){
 const account={tenantId,user,subscriptionId:sub};
 let next;
 const flow=new AzureSetupFlow({cli:{
  probe:async()=>({kind:'ready',account}),
  status:async()=>{if(next){const pending=next;next=undefined;await pending.promise}return true;}
 }});
 return {flow,delay(){next=Promise.withResolvers();return next}};
}
const endpointB='https://another-fake-region.openai.azure.com/openai/v1';

test('a pending newer stage cannot overlap old-ticket consume; only finalized new endpoint commits',async()=>{
 const {flow,delay}=concurrentCli();
 const p=await flow.probe({authMode:'azure-cli'},'owner');
 const c=await flow.confirm(p.session,p.account,'owner');
 const first=await flow.stage(c.binding,sub,endpoint,'owner');
 const gate=delay(),pending=flow.stage(c.binding,sub,endpointB,'owner');
 let commits=0;
 await assert.rejects(flow.consume(first.ticket,'owner',undefined,()=>{commits++}),/STALE/);
 gate.resolve();
 const second=await pending;
 await assert.rejects(flow.consume(first.ticket,'owner',undefined,()=>{commits++}),/STALE/);
 // Even an in-process caller cannot mutate the staged payload it was shown.
 second.azureSso.cliAccount.user='other@example.invalid';
 await flow.consume(second.ticket,'owner',undefined,staged=>{assert.equal(staged.ticket,second.ticket);assert.equal(staged.baseURL,endpointB);assert.equal(staged.azureSso.cliAccount.user,user);commits++});
 assert.equal(commits,1);
});

test('a pending consume prevents concurrent stage and callback receives exact captured ticket and endpoint',async()=>{
 const {flow,delay}=concurrentCli();
 const p=await flow.probe({authMode:'azure-cli'},'owner');
 const c=await flow.confirm(p.session,p.account,'owner');
 const first=await flow.stage(c.binding,sub,endpoint,'owner');
 const gate=delay(),pending=flow.consume(first.ticket,'owner',undefined,staged=>{
  assert.equal(staged.ticket,first.ticket);assert.equal(staged.baseURL,endpoint);
 });
 await assert.rejects(flow.stage(c.binding,sub,endpointB,'owner'),/BUSY/);
 gate.resolve();await pending;
 await assert.rejects(flow.stage(c.binding,sub,endpointB,'owner'),/STALE/);
});

test('confirmation is exclusive and does not publish a usable binding until validation settles',async()=>{
 const {flow,delay}=concurrentCli();
 const p=await flow.probe({authMode:'azure-cli'},'owner');
 const gate=delay(),pending=flow.confirm(p.session,p.account,'owner');
 await assert.rejects(flow.confirm(p.session,p.account,'owner'),/BUSY/);
 await assert.rejects(flow.stage(p.session,sub,endpoint,'owner'),/STALE/);
 gate.resolve();const c=await pending;
 assert.equal(c.binding,p.session);
 assert.equal((await flow.stage(c.binding,sub,endpoint,'owner')).azureSso.cliAccount.user,user);
});

test('cancelled confirmation and staged write cannot publish late results after cancellation',async()=>{
 const {flow,delay}=concurrentCli();
 const p=await flow.probe({authMode:'azure-cli'},'owner');
 const gate=delay(),pending=flow.confirm(p.session,p.account,'owner');
 flow.cancel(p.session,'owner');gate.resolve();await assert.rejects(pending,/STALE/);
 const next=await flow.probe({authMode:'azure-cli'},'owner');
 const c=await flow.confirm(next.session,next.account,'owner');
 const gate2=delay(),pending2=flow.stage(c.binding,sub,endpoint,'owner');
 flow.cancel(c.binding,'owner');gate2.resolve();await assert.rejects(pending2,/STALE/);
 await assert.rejects(flow.stage(c.binding,sub,endpoint,'owner'),/STALE/);
});
