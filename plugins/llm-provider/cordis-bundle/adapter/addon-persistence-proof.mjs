// Test-only native Settings API proof. Use ONLY an isolated synthetic profile.
import {writeFile} from 'node:fs/promises';
import assert from 'node:assert/strict';
export const inject=['llm','settings','pairIndependentProvider'];
export function apply(ctx){
  const receipt=process.env.PAIR_PROVIDER_PERSISTENCE_RECEIPT;
  const phase=process.env.PAIR_PROVIDER_PERSISTENCE_PHASE;
  if(!receipt||!['save','cold'].includes(phase))throw Error('synthetic persistence fixture only');
  async function run(){
    assert.equal(ctx.pairIndependentProvider.settingsNs,'pair-provider-routes');
    const ns='pair-provider-routes';
    const before=ctx.settings.describe().find(row=>row.ns===ns);
    assert(before);
    const stockBefore=ctx.settings.describe().find(row=>row.ns==='llm-pi-ai');
    assert.equal(stockBefore.user.providers.openai.apiKeyEnv,'SYNTHETIC_EXISTING_REF');
    assert.equal(stockBefore.user.providers.openai.models[0].id,'fixture-openai');
    if(phase==='save'){
      await ctx.settings.mutate(ns,[{op:'set',path:['providers','azure'],value:{
        baseURL:'https://synthetic.openai.azure.com/openai/v1',
        azureSso:{authMode:'azure-cli',tenantId:'11111111-1111-1111-1111-111111111111',cliAccount:{tenantId:'11111111-1111-1111-1111-111111111111',user:'synthetic@example.test',subscriptionId:'22222222-2222-2222-2222-222222222222'}},
        models:[{id:'synthetic-deployment',input:['text','image'],contextWindow:12800,maxTokens:1024}]
      }}],before.revision);
    }
    const after=ctx.settings.describe().find(row=>row.ns===ns);
    const stockAfter=ctx.settings.describe().find(row=>row.ns==='llm-pi-ai');
    assert.equal(stockAfter.user.providers.openai.apiKeyEnv,'SYNTHETIC_EXISTING_REF');
    assert.equal(stockAfter.user.providers.openai.models[0].id,'fixture-openai');
    const azure=after.user.providers.azure;
    assert.equal(azure.models[0].id,'synthetic-deployment');
    const alias=await ctx.llm.resolveModelInfo('pair-azure','synthetic-deployment');
    assert.deepEqual(alias.inputModalities,['text','image']);
    const stockAlias=await ctx.llm.resolveModelInfo('openai','fixture-openai');
    assert.equal(stockAlias.id,'fixture-openai');
    return {phase,mode:ctx.pairIndependentProvider.mode,settingsNs:ns,existingRefPreserved:true,stockAlias:stockAlias.id,azureAlias:alias.id,azureImage:alias.inputModalities.includes('image')};
  }
  void run().then(result=>writeFile(receipt,JSON.stringify(result,null,2)+'\n',{flag:'wx'})).catch(error=>writeFile(receipt,JSON.stringify({failed:true,phase,reason:String(error?.message??'fixture error')},null,2)+'\n',{flag:'wx'}));
}
