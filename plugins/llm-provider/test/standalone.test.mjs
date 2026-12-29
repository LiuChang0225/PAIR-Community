import assert from 'node:assert/strict';
import test from 'node:test';
import { createProviderService } from '@pair/llm-provider';

test('standalone caller imports the package directly and never falls back to another platform', async () => {
  let calls = 0;
  const service = createProviderService({
    'opencode-go': { status: async () => 'ready', listModels: async () => {
      calls++;
      return [{ id: 'fixture-go', label: 'Fixture Go', internal: 'not exported' }];
    } },
    'azure-openai': { status: async () => 'signin-required', listModels: async () => {
      assert.fail('Unauthenticated directory must not fetch models');
    } },
  });
  assert.deepEqual(await service.listModels('azure-openai'), {
    id: 'azure-openai', state: 'signin-required', models: [],
  });
  assert.deepEqual(await service.listModels('github-copilot'), {
    id: 'github-copilot', state: 'unconfigured', models: [],
  });
  assert.equal(calls, 0);
  assert.deepEqual(await service.listModels('opencode-go'), {
    id: 'opencode-go', state: 'ready', models: [{ id: 'fixture-go', label: 'Fixture Go' }],
  });
  assert.equal(calls, 1);
  await assert.rejects(service.status('other-cloud'), /PAIR_PROVIDER_NOT_SUPPORTED/);
  assert.throws(() => createProviderService({ arbitrary: {} }), /PAIR_PROVIDER_NOT_SUPPORTED/);
});

test('cancelled request and invalid adapter results cannot be presented as ready', async () => {
  const service = createProviderService({
    'qwen-bailian': { status: async () => 'unexpected', listModels: async () => [] },
  });
  await assert.rejects(service.listModels('qwen-bailian'), /PAIR_PROVIDER_STATUS_INVALID/);
  await assert.rejects(service.status('qwen-bailian', { signal: AbortSignal.abort() }), { name: 'AbortError' });
});

test('connection test is explicit, scoped to one selected model and never returns content', async () => {
  let calls=0;
  const service=createProviderService({'opencode-go':{
    status:async()=> 'ready',listModels:async()=>[{id:'fixture-go',label:'Fixture'}],
    async *streamChat(chat){calls++;assert.equal(chat.model,'fixture-go');assert.equal(chat.messages.length,1);assert.equal(chat.maxTokens,256);assert.deepEqual(chat.tools,[]);assert.match(chat.sessionId,/^[a-f0-9-]{36}$/);yield {type:'text-delta',text:'synthetic secret'};yield {type:'done',reason:'stop'};}
  }});
  await service.status('opencode-go');await service.listModels('opencode-go');assert.equal(calls,0);
  const unknown=await service.checkConnection('opencode-go','other-model');assert.equal(unknown.reason,'model-unavailable');assert.equal(calls,0);
  const result=await service.checkConnection('opencode-go','fixture-go');assert.equal(result.reason,'passed');assert.equal(calls,1);assert(!JSON.stringify(result).includes('synthetic secret'));
});


test('standalone Copilot and text-only adapters are not tested without a bounded request contract',async()=>{
  const unsupported={status:async()=>{assert.fail('no auth probe')},listModels:async()=>{assert.fail('no catalog call')},async *streamChat(){assert.fail('no unbounded Copilot request')}};
  const textOnly={status:async()=>{assert.fail('no auth probe')},listModels:async()=>[],async *streamText(){assert.fail('no unbounded text request')}};
  const service=createProviderService({'github-copilot':unsupported,'qwen-bailian':textOnly});
  for(const id of ['github-copilot','qwen-bailian']){const result=await service.checkConnection(id,'fixture');assert.equal(result.reason,'unsupported');assert.equal(result.model,'not-tested');}
});

test('Azure manual deployment alias can pass inference check even when online discovery is unavailable', async()=>{
  const called=[];
  const service=createProviderService({'azure-openai':{
    status:async()=> 'ready',listModels:async()=>[{id:'corp-test-small',label:'gpt-4.1-mini'}],
    async *streamChat(chat){called.push(chat.model);assert.equal(chat.maxTokens,256);yield {type:'text-delta',text:'OK'};yield {type:'done',reason:'stop'};}
  }});
  await assert.rejects(service.discoverModels('azure-openai'),/PAIR_DISCOVERY_UNAVAILABLE/);
  assert.equal((await service.checkConnection('azure-openai','gpt-4.1-mini')).reason,'model-unavailable');
  assert.deepEqual(called,[]);
  assert.equal((await service.checkConnection('azure-openai','corp-test-small')).reason,'passed');
  assert.deepEqual(called,['corp-test-small']);
});
