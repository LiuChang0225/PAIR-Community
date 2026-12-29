import assert from 'node:assert/strict';
import { once } from 'node:events';
import { createServer } from 'node:http';
import test from 'node:test';
import { createProviderService } from '@pair/llm-provider';
import { createBeijingBailianAdapter } from '@pair/llm-provider/bailian';

const model = 'qwen-fixture';
const models = [{ id: model, label: 'Qwen fixture', contextWindow: 8192, maxTokens: 256 }];
const start = { platform: 'qwen-bailian', model, text: 'Synthetic input' };

test('packed consumer streams via Pi-AI, without Cordis or a PAIRNEW runtime', async t => {
  let response, requestRecord;
  const chunk = (text, finish_reason = null) => 'data: ' + JSON.stringify({
    id: 'fixture', object: 'chat.completion.chunk', created: 1, model,
    choices: [{ index: 0, delta: text ? { content: text } : {}, finish_reason }],
  }) + '\n\n';
  const server = createServer(async (req, res) => {
    let raw = '';
    for await (const part of req) raw += part;
    requestRecord = { url: req.url, auth: req.headers.authorization, body: JSON.parse(raw) };
    response = res;
    res.writeHead(200, { 'Content-Type': 'text/event-stream' });
    res.write(chunk('first'));
  }).listen(0, '127.0.0.1');
  t.after(() => { server.closeAllConnections(); server.close(); });
  await once(server, 'listening');
  const service = createProviderService({
    'qwen-bailian': createBeijingBailianAdapter({ getApiKey: async () => 'synthetic-key', models,
      transport: (url, init) => {
        assert.equal(url, 'https://dashscope.aliyuncs.com/compatible-mode/v1/chat/completions');
        assert.equal(init.redirect, 'error');
        return fetch('http://127.0.0.1:' + server.address().port + new URL(url).pathname, init);
      },
    }),
  });
  assert.deepEqual(await service.listModels(start.platform), {
    id: start.platform, state: 'ready', models: [{ id: model, label: 'Qwen fixture' }],
  });
  await assert.rejects(service.streamText({ ...start, model: 'unapproved' }).next(), /MODEL_NOT_ALLOWED/);
  await assert.rejects(service.streamText({ ...start, platform: 'opencode-go' }).next(), /TEXT_UNAVAILABLE/);
  assert.equal(requestRecord, undefined);
  const iterator = service.streamText(start);
  assert.deepEqual(await iterator.next(), { value: { type: 'text-delta', text: 'first' }, done: false });
  assert.equal(requestRecord.url, '/compatible-mode/v1/chat/completions');
  assert.equal(requestRecord.auth, 'Bearer synthetic-key');
  assert.equal(requestRecord.body.model, model);
  assert.equal(requestRecord.body.stream, true);
  assert.equal(requestRecord.body.messages[0].content, start.text);
  response.end(chunk(' second') + chunk('', 'stop') + 'data: [DONE]\n\n');
  assert.deepEqual(await iterator.next(), { value: { type: 'text-delta', text: ' second' }, done: false });
  assert.deepEqual(await iterator.next(), { value: { type: 'done', reason: 'stop' }, done: false });
  assert.equal((await iterator.next()).done, true);

  const controller = new AbortController();
  const interrupted = service.streamText({ ...start, signal: controller.signal });
  assert.equal((await interrupted.next()).value.type, 'text-delta');
  const closed = once(response, 'close');
  controller.abort();
  await assert.rejects(interrupted.next(), { name: 'AbortError' });
  await closed;
}, { timeout: 6000 });

test('rejects arbitrary endpoints, missing credentials and raw upstream errors', async () => {
  assert.throws(() => createBeijingBailianAdapter({
    baseUrl: 'https://fake.cn-beijing.maas.aliyuncs.com.evil.invalid/compatible-mode/v1',
    getApiKey: () => 'synthetic-key', models,
  }), /CONFIG_INVALID/);
  const missing = createProviderService({
    'qwen-bailian': createBeijingBailianAdapter({ getApiKey: () => undefined, models }),
  });
  await assert.rejects(missing.streamText(start).next(), /NOT_READY/);
  const refused = createProviderService({
    'qwen-bailian': createBeijingBailianAdapter({
      getApiKey: () => 'synthetic-key', models,
      transport: async () => Response.json({ error: { message: 'echoed secret' } }, { status: 401 }),
    }),
  });
  await assert.rejects(refused.streamText(start).next(), { message: 'PAIR_BAILIAN_INFERENCE_FAILED' });
});
