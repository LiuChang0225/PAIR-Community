import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import test from 'node:test';
import { Context } from 'cordis';
import { createProviderService } from '@pair/llm-provider';
import { createAzureOpenAIAdapter } from '@pair/llm-provider/azure-openai';
import { createBeijingBailianAdapter } from '@pair/llm-provider/bailian';
import { pairLlmProvider } from '@pair/llm-provider/cordis';
import { createOpenCodeGoAdapter } from '@pair/llm-provider/opencode-go';
import { copilotTestConfig, createCopilotTestRuntime } from '../fixtures/copilot-test-runtime.mjs';

const copilot = 'github-copilot', azure = 'azure-openai', bailian = 'qwen-bailian', go = 'opencode-go';
const models = {
  [copilot]: copilotTestConfig.model,
  [azure]: 'fixture-deployment',
  [bailian]: 'qwen-fixture',
  [go]: 'deepseek-v4.1-flash',
};
const platforms = Object.keys(models);
const text = 'Synthetic lifecycle request';
const sessionId = 'fixture-conversation';
const tenantId = '12345678-abcd-4000-9000-0123456789ab';
const namespace = 'fixture-go-account';
const goSessionHeader = 'pair-' + createHash('sha256').update(namespace + ':' + sessionId).digest('hex');
const azureResource = 'https://pair-fixture-resource.openai.azure.com/openai/v1';
const keys = { [azure]: 'synthetic-entra-token', [bailian]: 'synthetic-bailian-key', [go]: 'synthetic-go-key' };
const endpoints = {
  [azure]: azureResource + '/responses',
  [bailian]: 'https://dashscope.aliyuncs.com/compatible-mode/v1/chat/completions',
  [go]: 'https://opencode.ai/inference/go/openai/v1/chat/completions',
};

function chatReply(platform) {
  function chunk(content, finish_reason) {
    return 'data: ' + JSON.stringify({
      id: 'fixture-reply', object: 'chat.completion.chunk', created: 1, model: models[platform],
      choices: [{ index: 0, delta: content ? { content } : {}, finish_reason }],
    }) + '\n\n';
  }
  return chunk(platform, null) + chunk('', 'stop') + 'data: [DONE]\n\n';
}

function azureReply() {
  const message = { type: 'message', role: 'assistant', id: 'msg_fixture', content: [], status: 'in_progress' };
  const complete = { ...message, status: 'completed', content: [{ type: 'output_text', text: azure, annotations: [] }] };
  return [
    { type: 'response.created', response: { id: 'resp_fixture' } },
    { type: 'response.output_item.added', output_index: 0, item: message },
    { type: 'response.output_text.delta', item_id: message.id, output_index: 0, content_index: 0, delta: azure },
    { type: 'response.output_item.done', output_index: 0, item: complete },
    { type: 'response.completed', response: { id: 'resp_fixture', status: 'completed', output: [complete] } },
  ].map(event => 'event: ' + event.type + '\ndata: ' + JSON.stringify(event) + '\n\n').join('');
}

function fixtureTransport(platform, wire) {
  return async (url, init) => {
    const headers = new Headers(init.headers);
    const authorization = headers.get('Authorization');
    const session = headers.get('x-opencode-session');
    const body = JSON.parse(init.body);
    wire.push({ platform, url, method: init.method, redirect: init.redirect, authorization, session, body });
    return new Response(platform === azure ? azureReply() : chatReply(platform), {
      headers: { 'Content-Type': 'text/event-stream' },
    });
  };
}

async function readAll(service, platform) {
  return Array.fromAsync(service.streamText({ platform, model: models[platform], text, sessionId }));
}

for (const retained of platforms) {
  test(`direct and Cordis entries preserve ${retained} identity while each other platform is configured and cleared`,
    { timeout: 60_000 }, async t => {
      const native = await createCopilotTestRuntime(t, 'ready');
      const wire = [];
      const tokens = [];
      const specs = platform => ({ id: models[platform], contextWindow: 8192, maxTokens: 256 });
      const adapters = {
        [copilot]: native.adapter,
        [azure]: createAzureOpenAIAdapter({
          tenantId, baseUrl: azureResource, deployment: specs(azure), transport: fixtureTransport(azure, wire),
          identity: { tenantId, credential: { getToken(scope, options) {
            tokens.push({ scope, tenant: options.tenantId });
            return { token: keys[azure], expiresOnTimestamp: Date.now() + 60_000 };
          } } },
        }),
        [bailian]: createBeijingBailianAdapter({
          getApiKey: () => keys[bailian], models: [specs(bailian)], transport: fixtureTransport(bailian, wire),
        }),
        [go]: createOpenCodeGoAdapter({
          getApiKey: () => keys[go], sessionNamespace: namespace, userAgent: 'fixture/1.0',
          transport: fixtureTransport(go, wire),
        }),
      };
      const context = new Context();
      const configuration = { [retained]: adapters[retained] };
      let direct, registered, fiber, releases = 0;
      t.after(async () => { await fiber?.dispose(); });

      async function replace() {
        if (fiber) {
          const expected = releases + 1;
          await fiber.dispose();
          assert.equal(registered, undefined);
          assert.equal(releases, expected);
        }
        direct = createProviderService(configuration);
        fiber = await context.plugin(pairLlmProvider, {
          service: direct,
          register(service) {
            assert.equal(registered, undefined);
            registered = service;
            return () => { registered = undefined; releases++; };
          },
        });
        assert.equal(registered, direct);
        assert.deepEqual(registered.listPlatforms().map(({ id }) => id), platforms);
      }

      async function verify(platform, ready) {
        for (const service of [direct, registered]) {
          if (!ready) {
            assert.deepEqual(await service.listModels(platform), { id: platform, state: 'unconfigured', models: [] });
            await assert.rejects(readAll(service, platform), { message: 'PAIR_PROVIDER_TEXT_UNAVAILABLE' });
            continue;
          }
          const before = wire.length;
          const tokenStart = tokens.length;
          const chunks = platform === copilot ? ['fixture ', 'OK'] : [platform];
          assert.deepEqual(await readAll(service, platform), [
            ...chunks.map(text => ({ type: 'text-delta', text })), { type: 'done', reason: 'stop' },
          ]);
          if (platform === copilot) {
            assert.equal(wire.length, before);
            continue;
          }
          assert.equal(wire.length, before + 1);
          const { body, ...binding } = wire.at(-1);
          assert.deepEqual(binding, {
            platform, url: endpoints[platform], method: 'POST', redirect: 'error',
            authorization: 'Bearer ' + keys[platform], session: platform === go ? goSessionHeader : null,
          });
          assert.equal(body.model, models[platform]);
          assert.ok(JSON.stringify(body).includes(text));
          if (platform === azure) {
            assert.deepEqual(tokens.slice(tokenStart), [
              { scope: 'https://ai.azure.com/.default', tenant: tenantId },
              { scope: 'https://ai.azure.com/.default', tenant: tenantId },
            ]);
          }
        }
      }

      await replace();
      await verify(retained, true);
      for (const other of platforms.filter(platform => platform !== retained)) {
        configuration[other] = adapters[other];
        await replace();
        await verify(retained, true);
        await verify(other, true);
        delete configuration[other];
        await replace();
        await verify(other, false);
        await verify(retained, true);
      }
      await fiber.dispose();
      fiber = undefined;
      assert.equal(registered, undefined);
      assert.equal(releases, 7);

      const nativeRecords = await native.records();
      const prompts = nativeRecords.filter(event => event.method === 'session.sendAndWait');
      assert.equal(prompts.length, retained === copilot ? 14 : 2);
      for (const prompt of prompts) {
        assert.equal(prompt.params.prompt, text);
        assert.equal(nativeRecords[nativeRecords.indexOf(prompt) - 1].method, 'auth.getStatus');
      }
    });
}
