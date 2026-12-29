import test from 'node:test';
import assert from 'node:assert/strict';
import {externalRoute,internalRoute,addonDisplayName,mapHistory,wrapAddonAdapter} from '../cordis-bundle/adapter/addon-bridge.mjs';
test('only explicitly namespaced external routes can be resolved',()=>{
  assert.equal(externalRoute('azure'),'pair-azure');assert.equal(internalRoute('pair-opencode-go'),'opencode-go');
  for(const bad of ['azure','pair-pair-azure','other','constructor','__proto__'])assert.throws(()=>internalRoute(bad));
});
test('PAIR provider labels are distinct, stable and retain user display names',()=>{
  assert.equal(addonDisplayName('azure','Azure'),'PAIR · Azure OpenAI');
  assert.equal(addonDisplayName('github-copilot','GitHub Copilot'),'PAIR · GitHub Copilot');
  assert.equal(addonDisplayName('qwen-bailian','阿里云百炼'),'PAIR · Qwen AI');
  assert.equal(addonDisplayName('opencode-go','Research workspace'),'PAIR · OpenCode Go · Research workspace');
  assert.equal(addonDisplayName('opencode-go','PAIR · OpenCode Go · Research workspace'),'PAIR · OpenCode Go · Research workspace');
  assert.throws(()=>addonDisplayName('openai','OpenAI'));
});
test('native replay restore is restricted to namespaced account; foreign stock history retains content only',()=>{
  const input=[
    {role:'assistant',content:[{type:'text',text:'first'}],source:{provider:'azure',model:'m',replayState:{response:{provider:'azure',prefixDigest:'old'}}}},
    {role:'assistant',content:[{type:'text',text:'second'}],source:{provider:'pair-azure',model:'m',replayState:{response:{provider:'pair-azure',prefixDigest:'new'},blocks:[]}}},
    {role:'assistant',source:{provider:'pair-azure',model:'m',replayState:{response:{provider:'azure'}}},content:[]},
  ];
  const snapshot=structuredClone(input);const out=mapHistory(input);
  assert.equal(out[0].source.provider,'stock-foreign:azure');assert(!('replayState'in out[0].source));assert.deepEqual(out[0].content,input[0].content);
  assert.equal(out[1].source.provider,'azure');assert.equal(out[1].source.replayState.response.provider,'azure');assert.equal(out[1].source.replayState.response.prefixDigest,'new');
  assert(!('replayState'in out[2].source));assert.deepEqual(input,snapshot);
});
test('prepared calls preserve abort, user IDs, tool/image/retry methods and external replay route',async()=>{
  const anySignal=new AbortController().signal;const logs=[];
  const native={
    providerInfo:provider=>({id:provider,name:'fixture'}),providerRetryPolicy:provider=>({provider}),imageRequestPricing:(p,m)=>({p,m}),
    imageRequestTarget:(p,m,i)=>({p,m,i}),listModels:async provider=>[{id:'m',provider}],resolveModel:async provider=>({id:'m',provider,inputModalities:['text','image']}),
    prepareCall:async (provider,model,signal)=>({model:{id:model,provider},stream:async function*(opts){logs.push([provider,signal,opts]);yield {type:'finish',reason:{kind:'stop'},replayState:{response:{provider},blocks:[]}};}})
  };
  const wrapped=wrapAddonAdapter(native,class {});
  assert.deepEqual(wrapped.providerInfo('pair-azure'),{id:'pair-azure',name:'PAIR · Azure OpenAI · fixture'});
  assert.equal((await wrapped.listModels('pair-azure'))[0].provider,'pair-azure');
  assert.deepEqual((await wrapped.resolveModel('pair-azure','m')).inputModalities,['text','image']);
  assert.equal(wrapped.providerRetryPolicy('pair-azure').provider,'azure');
  assert.deepEqual(wrapped.imageRequestTarget('pair-azure','m',{width:10}),{p:'azure',m:'m',i:{width:10}});
  const prepared=await wrapped.prepareCall('pair-azure','m',anySignal);
  const out=[];for await(const chunk of prepared.stream({provider:'pair-azure',model:'m',signal:anySignal,messages:[]}))out.push(chunk);
  assert.equal(prepared.model.provider,'pair-azure');assert.equal(logs[0][1],anySignal);assert.equal(logs[0][2].provider,'azure');
  assert.equal(out[0].replayState.response.provider,'pair-azure');
});
