import test from 'node:test';
import assert from 'node:assert/strict';
import {AzureCliAuth,azureCliAccount,azureCliSelection,azureCliScope,azureCliCredentialOptions,azureNativeProfile} from '../src/dsh-azure-native.mjs';
const tenantId='11111111-1111-1111-1111-111111111111',subscriptionId='22222222-2222-2222-2222-222222222222';
const account={tenantId,subscriptionId,user:'employee@example.test'};
const raw={tenantId,id:subscriptionId,user:{type:'user',name:'EMPLOYEE@example.test'},environmentName:'AzureCloud'};
const options={authMode:'azure-cli',tenantId,cliAccount:account};
const baseURL='https://resource.openai.azure.com';
const token=()=>({token:'synthetic-only-token',expiresOnTimestamp:Date.now()+600000});
const runner=async(kind)=>{assert.equal(kind,'account');return JSON.stringify(raw);};
const fail=code=>Object.assign(Error('redacted synthetic fixture'),{code});
test('only explicitly confirmed organization tenant/account can use Azure CLI; existing Entra remains default',()=>{
  assert.deepEqual(azureCliAccount(raw),account);
  assert.deepEqual(azureCliSelection(options),account);
  assert.equal(azureNativeProfile({baseURL,azureSso:options}).api,'openai-responses');
  assert.equal(azureNativeProfile({baseURL,azureSso:{tenantId,clientId:'app'}}).api,'openai-responses');
  for(const azureSso of [{...options,cliAccount:undefined},{...options,tenantId:subscriptionId},{...options,authMode:'unknown'},{tenantId}])
    assert.throws(()=>azureNativeProfile({baseURL,azureSso}),/PAIR_AZURE_REQUIRES_ENTRA_SSO/);
  for(const config of [{apiKeyEnv:'KEY'},{baseURL:'https://evil.test'},{headers:{Authorization:'Bearer fixture'}},{api:'openai-completions'}])
    assert.throws(()=>azureNativeProfile({baseURL,azureSso:options,...config}),/PAIR_AZURE_/);
});
test('unsupported personal/other cloud/service principal, malformed values and tenant-only login',()=>{
  for(const val of [{...raw,user:{type:'servicePrincipal',name:'fixture'}},{...raw,environmentName:'AzureChinaCloud'},
    {...raw,tenantId:'9188040d-6c67-4c5b-b112-36a304b66dad'},{...raw,homeTenantId:'9188040d-6c67-4c5b-b112-36a304b66dad'},
    {...raw,id:'invalid'},{...raw,user:{type:'user',name:'invalid'}}])assert.equal(azureCliAccount(val),undefined);
  assert.deepEqual(azureCliAccount({...raw,id:tenantId}),{tenantId,user:account.user});
});
test('probe exposes only public identity or bounded status, never raw output/errors',async()=>{
  for(const [run,kind] of [
    [async()=>{throw fail(127)},'not-installed'],
    [async step=>{if(step==='account')throw fail(1);return '{}'},'signed-out-or-unavailable'],
    [async()=>'{malformed','unavailable'],
    [async()=>JSON.stringify({...raw,user:{type:'servicePrincipal',name:'fixture'}}),'unsupported-account'],
    [async step=>{throw fail(1)},'not-installed'],
  ])assert.deepEqual(await new AzureCliAuth({runner:run}).probe(),{kind});
  const auth=new AzureCliAuth({runner:async()=>JSON.stringify({...raw,accessToken:'secret-not-for-client',foo:'fixture'})});
  assert.deepEqual(await auth.probe(),{kind:'ready',account});
});
test('token acquisition pins tenant/subscription and scope, checks active identity before and after cold, verifies every warm use',async()=>{
  let probes=0,requests=0;
  const auth=new AzureCliAuth({runner:async step=>{probes++;return runner(step)},createCredential:async selected=>{
    assert.deepEqual(selected,{subscription:subscriptionId,processTimeoutInMs:15000});return {async getToken(scope,request){requests++;assert.equal(scope,azureCliScope);assert.equal(request.tenantId,undefined);return token();}};
  }});
  assert.equal(await auth.getToken(options),'synthetic-only-token');assert.equal(await auth.getToken(options),'synthetic-only-token');
  assert.equal(requests,1);assert.equal(probes,3);
});
test('reject switch, expired tokens, invalid selection and cancellation without fallback',async()=>{
  let calls=0,probes=0;
  const before=new AzureCliAuth({runner:async()=>JSON.stringify({...raw,user:{type:'user',name:'other@example.test'}}),createCredential:async()=>{calls++;throw Error('must not run')}});
  await assert.rejects(before.getToken(options),/ACCOUNT_REQUIRES_CONFIRMATION/);assert.equal(calls,0);
  const during=new AzureCliAuth({runner:async()=>JSON.stringify(probes++===0?raw:{...raw,id:'33333333-3333-3333-3333-333333333333'}),createCredential:async()=>({getToken:async()=>token()})});
  await assert.rejects(during.getToken(options),/ACCOUNT_CHANGED/);
  const expired=new AzureCliAuth({runner,createCredential:async()=>({getToken:async()=>({...token(),expiresOnTimestamp:Date.now()-1})})});
  await assert.rejects(expired.getToken(options),/TOKEN_UNAVAILABLE/);
  const error=new AzureCliAuth({runner,createCredential:async()=>({getToken:async()=>{throw Error('fixture credential details should not leak')}})});
  await assert.rejects(error.getToken(options),{message:'PAIR_AZURE_CLI_TOKEN_UNAVAILABLE'});
  const ctl=new AbortController();const cancelled=new AzureCliAuth({runner,createCredential:async()=>({getToken:async()=>{ctl.abort();return token()}})});
  await assert.rejects(cancelled.getToken(options,ctl.signal),{name:'AbortError'});
});

test('SDK constructor receives exactly one CLI selector, including tenant-only accounts',async()=>{
  assert.deepEqual(azureCliCredentialOptions(account),{subscription:subscriptionId,processTimeoutInMs:15000});
  const tenantAccount={tenantId,user:account.user};
  assert.deepEqual(azureCliCredentialOptions(tenantAccount),{tenantId,processTimeoutInMs:15000});
  const auth=new AzureCliAuth({runner:async()=>JSON.stringify({...raw,id:tenantId}),createCredential:async selector=>{
    assert.deepEqual(selector,{tenantId,processTimeoutInMs:15000});
    return {getToken:async(scope,request)=>{assert.equal(scope,azureCliScope);assert.equal(request.tenantId,undefined);return token();}};
  }});
  assert.equal(await auth.getToken({...options,cliAccount:tenantAccount}),'synthetic-only-token');
});

test('Azure token failures preserve known pre-inference cause and never leak vendor errors',async()=>{
  const {azureCliHostFailure}=await import('../src/dsh-azure-native.mjs');
  const {testProviderConnection}=await import('../src/provider-connection-test.mjs');
  class NativeError extends Error {constructor(message,code){super(message);this.code=code;}}
  const cases=[
    [{message:'AADSTS50076 Bearer PRIVATE fixture MFA'},'reauth-required','ACCOUNT_SIGN_IN_REQUIRED'],
    [{name:'AuthenticationRequiredError'},'reauth-required','ACCOUNT_SIGN_IN_REQUIRED'],
    [{statusCode:403},'forbidden','HTTP_403'],
    [{code:'ETIMEDOUT'},'timeout','TIMEOUT'],
    [{code:'ECONNRESET'},'network','TRANSPORT'],
    [{message:'PRIVATE arbitrary forbidden timeout'},'credential-unavailable','UNKNOWN'],
  ];
  for(const [failure,reason,code] of cases){
    const auth=new AzureCliAuth({runner,createCredential:async()=>({getToken:async()=>{throw failure;}})});
    let modelAttempts=0;
    const result=await testProviderConnection({localCheck:async()=> 'configured',invoke:async signal=>{
      try{await auth.getToken(options,signal);}catch(error){
        const safe=azureCliHostFailure(error,NativeError);
        assert.equal(safe.code,code);assert(!safe.message.includes('PRIVATE'));assert.equal(safe.cause,undefined);
        throw safe;
      }
      modelAttempts++;
    }});
    assert.equal(result.reason,reason);assert.equal(result.model,'not-tested');assert.equal(result.transport,'unknown');
    assert.equal(result.credential,'unknown');assert.equal(modelAttempts,0);assert(!JSON.stringify(result).includes('PRIVATE'));
  }
});
test('expired cached CLI state in local preflight preserves reauth; mismatched account is missing',async()=>{
  const {azureCliHostFailure}=await import('../src/dsh-azure-native.mjs');
  const {testProviderConnection}=await import('../src/provider-connection-test.mjs');
  class NativeError extends Error {constructor(message,code){super(message);this.code=code;}}
  for(const [fixture,reason] of [
    [async kind=>{if(kind==='account')throw Error('AADSTS700082 private fixture');return '{}';},'reauth-required'],
    [async()=>JSON.stringify({...raw,user:{type:'user',name:'other@example.test'}}),'credential-missing'],
    [async()=>'{invalid','credential-unavailable'],
  ]){
    const auth=new AzureCliAuth({runner:fixture});
    const result=await testProviderConnection({localCheck:async signal=>{
      try{await auth.assertConfirmed(options,signal);return 'configured';}catch(error){throw azureCliHostFailure(error,NativeError);}
    },invoke:()=>assert.fail('network must not execute')});
    assert.equal(result.reason,reason);assert.equal(result.model,'not-tested');
  }
});
