import test from 'node:test';
import assert from 'node:assert/strict';
import {AzureArmDiscovery} from '../src/azure-arm-discovery.mjs';
const tenantId='11111111-1111-1111-1111-111111111111';
const subscriptionId='22222222-2222-2222-2222-222222222222';
const root='/subscriptions/'+subscriptionId;
const options={authMode:'azure-cli',tenantId,cliAccount:{tenantId,subscriptionId,user:'engineer@example.test'}};
const accounts=root+'/providers/Microsoft.CognitiveServices/accounts';
const account=(name='fixture',kind='OpenAI')=>({id:root+'/resourceGroups/rg-example/providers/Microsoft.CognitiveServices/accounts/'+name,name,kind,location:'example-region',properties:{endpoint:'https://'+name+'.openai.azure.com/'}});
const deployment=(name,model,capability='true',state='Succeeded')=>({name,properties:{provisioningState:state,capabilities:{responses:capability},model:{name:model,version:'2026-01-01'}}});
function setup(response,status=()=>true) {
  const calls=[],checks=[];
  const auth={async status(o,s){assert.equal(o,options);s.throwIfAborted();checks.push('check');return status(checks.length);},async createCredential(opts){assert.deepEqual(opts,{subscription:subscriptionId,processTimeoutInMs:15000});return {async getToken(scope){assert.equal(scope,'https://management.azure.com/.default');return {token:'synthetic-only',expiresOnTimestamp:Date.now()+600000};}}}};
  const transport=async(url,req)=>{assert.equal(url.origin,'https://management.azure.com');assert.equal(req.method,'GET');assert.equal(req.redirect,'error');assert.equal(req.headers.authorization,'Bearer synthetic-only');calls.push(url.pathname);return response(url,req);};
  return {client:new AzureArmDiscovery({auth,transport}),calls,checks};
}
const json=(body,status=200)=>new Response(JSON.stringify(body),{status});
test('ARM resources, deployment aliases, exclude non-Responses, no fabricated model limits',async()=>{
  const {client,calls,checks}=setup(url=>url.pathname===accounts?json({value:[account(),account('ignored','FormRecognizer')]}):json({value:[deployment('alias-prod','gpt-example'),deployment('embed','embedding','false'),deployment('failed','gpt-example','true','Failed')]}));
  const result=await client.deployments(options,{});
  assert.deepEqual(result,{endpoint:'https://fixture.openai.azure.com/openai/v1',models:[{id:'alias-prod',name:'gpt-example',modelName:'gpt-example',modelVersion:'2026-01-01'}]});
  assert.equal(checks.length,3);
  assert.equal(calls.length,2);
  assert.match(calls[1],/\/accounts\/fixture\/deployments$/);
});
test('explicit selection with multiple resources and no guess for unmatched endpoints',async()=>{
  const {client,calls}=setup(url=>url.pathname===accounts?json({value:[account(),account('second')]}):json({value:[deployment('selected','gpt-example')]}));
  await assert.rejects(client.deployments(options),/RESOURCE_REQUIRED/);
  await assert.rejects(client.deployments(options,{baseURL:'https://unknown.openai.azure.com/'}),/RESOURCE_REQUIRED/);
  assert.equal(calls.length,2);
  const resources=await client.resources(options);
  assert.equal(resources.length,2);
  assert.equal((await client.deployments(options,{baseURL:'https://second.openai.azure.com'})).models[0].id,'selected');
  assert.match(calls.at(-1),/\/accounts\/second\/deployments$/);
});
test('management pagination bounded to same origin, subscription and collection',async()=>{
  const {client,calls}=setup(url=>json({value:[account()],...url.searchParams.has('$skiptoken')?{}:{nextLink:'https://management.azure.com'+accounts+'?api-version=2024-10-01&$skiptoken=abc'}}));
  // Duplicate paginated account is rejected, no arbitrary target accepted.
  await assert.rejects(client.resources(options),/AMBIGUOUS/);
  assert.equal(calls.length,2);
  for(const nextLink of ['https://example.test'+accounts+'?api-version=2024-10-01','https://management.azure.com/subscriptions/other/providers/Microsoft.CognitiveServices/accounts?api-version=2024-10-01']){
    const t=setup(()=>json({value:[],nextLink}));
    await assert.rejects(t.client.resources(options),/PAGE_SCOPE/);
    assert.equal(t.calls.length,1);
  }
});
test('403, changed account and tenant-only selection are explicit failures',async()=>{
  const denied=setup(()=>json({error:{message:'secret-fixture'}},403));
  await assert.rejects(denied.client.resources(options),{message:'PAIR_AZURE_ARM_FORBIDDEN'});
  const changed=setup(()=>json({value:[account()]}),check=>check<3);
  await assert.rejects(changed.client.resources(options),{message:'PAIR_AZURE_ARM_ACCOUNT_CHANGED'});
  const tenantOnly={...options,cliAccount:{tenantId,user:options.cliAccount.user}};
  await assert.rejects(changed.client.resources(tenantOnly),/SUBSCRIPTION_REQUIRED/);
});
test('wrong subscription, non-Azure endpoint and non-OpenAI resources excluded',async()=>{
  const rows=[account('ok'),{...account('foreign'),id:account('foreign').id.replace(subscriptionId,tenantId)},{...account('invalid'),properties:{endpoint:'https://example.test'}},account('translation','TextTranslation')];
  const {client}=setup(()=>json({value:rows}));
  assert.deepEqual((await client.resources(options)).map(x=>x.name),['ok']);
});
test('cancellation before management request and no secret diagnostic',async()=>{
  const ctl=new AbortController();ctl.abort();
  const {client,calls}=setup(()=>{throw Error('secret-fixture');});
  await assert.rejects(client.resources(options,ctl.signal),{name:'AbortError'});
  assert.equal(calls.length,0);
  await assert.rejects(client.resources(options),{message:'PAIR_AZURE_ARM_UNAVAILABLE'});
});

test('transport or CLI runtime failure is not falsely diagnosed as reauthentication',async()=>{
 const {client,calls}=setup(()=>{throw Error('must not dispatch')});
 for(const [error,expect] of [[new Error('temporary socket failure'),'UNAVAILABLE'],[new Error('AADSTS50076 synthetic'),'AUTH_REQUIRED']]){
  client.auth.createCredential=async()=>({async getToken(){throw error}});
  await assert.rejects(client.resources(options),{message:'PAIR_AZURE_ARM_'+expect});
 }assert.equal(calls.length,0);
});
test('a slow HTTP page fails within its independent bounded deadline, without retrying',async()=>{
 const {client,calls}=setup((url,init)=>new Promise((resolve,reject)=>{const tick=setTimeout(()=>resolve(json({value:[]})),200);init.signal.addEventListener('abort',()=>{clearTimeout(tick);reject(init.signal.reason)},{once:true})}));
 client.requestMs=10;
 await assert.rejects(client.resources(options),{message:'PAIR_AZURE_ARM_TIMEOUT'});assert.equal(calls.length,1);
});
