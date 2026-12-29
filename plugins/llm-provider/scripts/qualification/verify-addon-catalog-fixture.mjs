// A temporary Host plugin inserted ONLY into an isolated, synthetic test profile.
// Inspect independent/native route ownership; never read credentials or call a provider.
import {writeFile} from 'node:fs/promises';
import assert from 'node:assert/strict';
export const inject=['llm','settings','pairIndependentProvider'];
export function apply(ctx){
 const target=process.env.PAIR_PROVIDER_CATALOG_RECEIPT;if(!target)throw Error('fixture receipt required');
 const names=['azure','github-copilot','qwen-bailian','opencode-go'];
 async function check(){
   assert.equal(ctx.pairIndependentProvider.mode,'addon');
   const catalog=ctx.llm.listConfigurableProviders(),owners=new Map(catalog.map(row=>[row.provider,row.settingsNs]));
   assert.equal(owners.size,catalog.length);
   for(const n of names)assert.equal(owners.get('pair-'+n),'pair-provider-routes');
   for(const n of ['azure','github-copilot'])assert.equal(owners.get(n),'llm-pi-ai');
   const origin=ctx.settings.describe({redactSecrets:true}).find(r=>r.ns==='llm-pi-ai')?.value?.providers;
   const addon=ctx.settings.describe({redactSecrets:true}).find(r=>r.ns==='pair-provider-routes')?.value?.providers;
   assert.equal(origin?.azure?.models[0]?.id,'fixture-azure-saved');assert.equal(origin?.['qwen-bailian']?.apiKeyEnv,'PAIR_QA_SYNTHETIC_QWEN_REFERENCE');
   assert(addon?.azure?.models?.some(row=>row.id==='fixture-azure-saved'));
   return {host:process.env.PAIR_PROVIDER_CATALOG_HOST,contract:1,unique:true,count:owners.size,
     originalNamespace:'llm-pi-ai',addedNamespace:'pair-provider-routes',addedRoutes:names.map(x=>'pair-'+x),
     originalModelsAndKeyReferencesUnchanged:true,ownerScoped:true};
 }
 void check().then(x=>writeFile(target,JSON.stringify(x,null,2)+'\n',{flag:'wx'}),e=>writeFile(target,JSON.stringify({failed:true,error:String(e.message).slice(0,180)})+'\n',{flag:'wx'}));
}
