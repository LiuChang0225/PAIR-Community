// QA-only dependency injection. This module must never be packaged. The native
// adapter and original owner remotes still execute against the isolated profile.
import {AzureSetupFlow,ARM_SCOPE} from './azure-setup-flow.mjs'
import {AzureArmReader} from './azure-arm-discovery.mjs'
const tenantId='11111111-1111-4111-8111-111111111111'
const subscriptionId='22222222-2222-4222-8222-222222222222'
const account={tenantId,user:'qa-cli@example.invalid',subscriptionId}
const endpoint='https://isolated-ui-qa.openai.azure.com/openai/v1'
const token=scope=>({token:scope===ARM_SCOPE?'SYNTHETIC_ARM_TOKEN':'SYNTHETIC_INFERENCE_TOKEN',expiresOnTimestamp:Date.now()+60*60*1000})
export function createNativeUiFixtureCli(){
 let checks=0
 return {
   async probe(signal){signal?.throwIfAborted();return ++checks===1?{kind:'not-installed'}:{kind:'ready',account}},
   async status(options,signal){signal?.throwIfAborted();return options?.authMode==='azure-cli'&&options.cliAccount?.user===account.user},
   async createCredential(){return {async getToken(scope){if(scope!==ARM_SCOPE)throw Error('QA_NO_INFERENCE');return token(scope)}}},
   async getToken(){throw Error('QA_NO_INFERENCE')},
 };
}
export function createNativeUiFixtureFlow(cli){
 const cliLogin={async *login(mode,signal){
   signal.throwIfAborted();yield {kind:'waiting'};
   if(mode==='device')yield {kind:'device',provider:'azure',label:'Azure OpenAI',url:'https://microsoft.com/devicelogin',code:'QA-FIXT'};
   signal.throwIfAborted();yield {kind:'outcome',status:'authorized'};
 }};
 const arm=new AzureArmReader({transport:async(url,init)=>{
   if(url.origin!=='https://management.azure.com')throw Error('QA_INVALID_ARM_REQUEST');
   if(init.headers.authorization==='Bearer SYNTHETIC_ARM_TOKEN_401')return new Response('{}',{status:401});
   if(init.headers.authorization!=='Bearer SYNTHETIC_ARM_TOKEN')throw Error('QA_INVALID_ARM_REQUEST');
   const response=value=>new Response(JSON.stringify({value}));
   if(url.pathname==='/subscriptions')return response([{subscriptionId,tenantId,displayName:'Synthetic Engineering',state:'Enabled'}]);
   if(url.pathname.endsWith('/accounts'))return response([{kind:'OpenAI',id:'/subscriptions/'+subscriptionId+'/resourceGroups/qa/providers/Microsoft.CognitiveServices/accounts/isolated-ui-qa',name:'isolated-ui-qa',location:'swedencentral',properties:{endpoint}}]);
   if(url.pathname.endsWith('/deployments'))return response([
     {name:'qa-engineering-chat',properties:{provisioningState:'Succeeded',capabilities:{responses:'true'},model:{name:'qa-chat',version:'2026-01-01'}}},
     {name:'qa-technical-review',properties:{provisioningState:'Succeeded',capabilities:{responses:'true'},model:{name:'qa-review'}}},
     {name:'qa-embedding-only',properties:{provisioningState:'Succeeded',capabilities:{embeddings:'true'},model:{name:'qa-embedding'}}},
   ]);
   throw Error('QA_UNKNOWN_ARM_ROUTE')
 }});
 const entra=async(input,notify)=>{
   if(input.loginMode==='device-code')notify({kind:'device',provider:'azure',label:'Azure OpenAI',url:'https://microsoft.com/devicelogin',code:'QA-FIXT'});
   const record={tenantId:input.tenantId,clientId:input.clientId,username:'qa-entra@example.invalid',homeAccountId:'qa-only-synthetic-account'};
   return {serialize:JSON.stringify,credential:{
     async authenticate(scope,options){options.abortSignal.throwIfAborted();if(scope===ARM_SCOPE&&input.clientId.startsWith('4444'))throw Error('AADSTS65001 synthetic-only');return record},
     async getToken(scope,options){options.abortSignal.throwIfAborted();return scope===ARM_SCOPE&&input.clientId.startsWith('5555')?{...token(scope),token:'SYNTHETIC_ARM_TOKEN_401'}:token(scope)}
   }}
 };
 return new AzureSetupFlow({cli,cliLogin,arm,entra});
}
