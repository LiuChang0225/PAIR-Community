// An isolated real-host integration fixture, not a release source. Replaces
// only SDK acquisition and ARM transport inside a marked child process.
// Never inherit the person's HOME, credentials or network destinations.
import {registerHooks} from 'node:module';
import fs from 'node:fs';
import path from 'node:path';
const dir=fs.realpathSync(process.env.PAIR_AZURE_QA_ROOT??'/nonexistent');
if(!fs.existsSync(path.join(dir,'.pair-provider-test-fixture'))||!fs.realpathSync(process.env.HOME??'/nonexistent').startsWith(dir+'/'))throw Error('Marked synthetic fixture and isolated HOME required');
const stub=new URL('./azure-shared-qa-sdk.mjs',import.meta.url).href;
registerHooks({resolve(specifier,context,next){
 if(specifier==='@azure/identity')return {url:stub,shortCircuit:true};
 return next(specifier,context);
}});
fs.writeFileSync(path.join(dir,'shared-preload-ready'),JSON.stringify({pid:process.pid,mode:'synthetic-sdk-and-arm'})+'\n');
const transport=globalThis.fetch.bind(globalThis),tenant='11111111-1111-1111-1111-111111111111',subscription='22222222-2222-2222-2222-222222222222';
const resource='fixture-openai',id='/subscriptions/'+subscription+'/resourceGroups/fixture-rg/providers/Microsoft.CognitiveServices/accounts/'+resource;
globalThis.fetch=async (input,init={})=>{
 const u=new URL(typeof input==='string'||input instanceof URL?input.href??input:input.url);
 if(['127.0.0.1','localhost','[::1]'].includes(u.hostname))return transport(input,init);
 if(u.origin!=='https://management.azure.com')throw Error('Nonfixture outbound request blocked');
 init.signal?.throwIfAborted();
 if(new Headers(init.headers).get('authorization')!=='Bearer synthetic-arm-only'||init.method!=='GET'||init.redirect!=='error')throw Error('Unexpected fixture credential or operation');
 let value,kind;
 if(u.pathname==='/subscriptions'){kind='subscriptions';value=[{subscriptionId:subscription,tenantId:tenant,state:'Enabled',displayName:'Fixture subscription'}];}
 else if(u.pathname.toLowerCase()===('/subscriptions/'+subscription+'/providers/Microsoft.CognitiveServices/accounts').toLowerCase()){kind='resources';value=[{id,name:resource,kind:'OpenAI',location:'swedencentral',properties:{endpoint:'https://fixture-openai.openai.azure.com'}}];}
 else if(u.pathname.toLowerCase()===(id+'/deployments').toLowerCase()){kind='deployments';value=[{name:'qa-deployed-chat',properties:{provisioningState:'Succeeded',capabilities:{responses:'true'},model:{name:'gpt-6-luna',version:'fixture'}}},{name:'qa-embedding-excluded',properties:{provisioningState:'Succeeded',capabilities:{embeddings:'true'},model:{name:'text-embedding',version:'fixture'}}}];}
 else throw Error('Unexpected fixture management request');
 fs.appendFileSync(path.join(dir,'shared-azure-counters'),'arm:'+kind+'\n');
 if(process.env.PAIR_AZURE_QA_MODE==='arm-denied')return new Response('{"error":"synthetic ARM forbidden"}',{status:403});
 return new Response(JSON.stringify({value}),{headers:{'content-type':'application/json'}});
}
