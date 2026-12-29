import test from 'node:test';
import assert from 'node:assert/strict';
import {planAdapterMigration} from '../cordis-bundle/adapter/migration-plan.mjs';
const stock='@deepseek-ai/dsh-llm-pi-ai',pair='@pair/llm-provider/native-dsh';
test('clean profile has explicit prefix and no user overrides lost',()=>{
  const input=[{id:'other',config:{label:'test'}}];
  const next=planAdapterMigration({mode:'stock',currentName:stock,patches:input});
  assert.equal(next.kind,'preview');assert.deepEqual(next.patches.slice(0,2),[
    {id:'llm-pi-ai',name:stock,disabled:true},{insert:[{id:'llm-pi-ai',name:'@pair/llm-provider-bundle/adapter'}]}
  ]);
  assert.deepEqual(next.patches.slice(2),input);
});
test('only legacy name guard changes; model IDs, credential references and opaque flags remain',()=>{
  const input=[{id:'llm-pi-ai',name:pair,config:{providers:{azure:{baseURL:'https://fixture.openai.azure.com/openai/v1',models:[{id:'custom-deployment',input:['text','image'],contextWindow:12800}],azureSso:{fixture:true}},'qwen-bailian':{apiKeyEnv:'SYNTHETIC_REF',headers:{'X-Fixture':'yes'}}}}}];
  const before=structuredClone(input);
  const next=planAdapterMigration({mode:'pair',currentName:pair,patches:input});
  assert.equal(next.kind,'preview');assert.equal(next.migratedAssertions,1);
  assert.deepEqual(next.patches[2].config,input[0].config);
  assert.equal(next.patches[2].name,'@pair/llm-provider-bundle/pair-adapter');
  assert.deepEqual(input,before);
});
test('unasserted config remains byte-structure identical and later user overrides win',()=>{
  const input=[{id:'llm-pi-ai',config:{providers:{'local-gateway':{api:'openai-completions',models:[]}}}}];
  const next=planAdapterMigration({mode:'stock',currentName:stock,patches:input});
  assert.equal(next.kind,'preview');assert.equal(next.migratedAssertions,0);
  assert.equal(next.patches[2],input[0]);
});
test('ambiguous/disabled/custom profile is blocked without discarding data',()=>{
  for(const patch of [
    {id:'llm-pi-ai',name:'@unrecognized/adapter'},
    {id:'llm-pi-ai',disabled:true},
    {id:'llm-pi-ai',disabled:{expression:'true'}},
    {insert:[{id:'llm-pi-ai',name:'@unrecognized/adapter'}]},
    {id:'llm-pi-ai',isolate:{llm:true}},
    {id:'llm-pi-ai',config:{providers:[]}},
  ])assert.equal(planAdapterMigration({mode:'stock',currentName:stock,patches:[patch]}).kind,'blocked');
  assert.equal(planAdapterMigration({mode:'pair',currentName:pair,patches:[{id:'llm-pi-ai',config:{providers:{unapproved:{}}}}]}).reason,'out-of-policy-route');
  assert.equal(planAdapterMigration({mode:'stock',currentName:'@pair/llm-provider-bundle/adapter',patches:[]}).reason,'already-activated');
});
