import assert from 'node:assert/strict';
import { once } from 'node:events';
import { createServer } from 'node:http';
import test from 'node:test';
import { createProviderService } from '@pair/llm-provider';
import { createAzureOpenAIAdapter } from '@pair/llm-provider/azure-openai';

const platform = 'azure-openai';
const tenantId = '12345678-abcd-4000-9000-0123456789ab';
const otherTenant = '12345678-abcd-4000-9000-0123456789ac';
const baseUrl = 'https://pair-fixture-resource.openai.azure.com/openai/v1';
const endpoint = baseUrl + '/responses';
const model = 'fixture-deployment';
const request = { platform, model, text: 'A synthetic question.', sessionId: 'fixture-conversation' };
const fixtureToken = 'fixture.opaque-token';
const validToken = () => ({ token: fixtureToken, expiresOnTimestamp: Date.now() + 60_000 });
const config = {
  tenantId, baseUrl, deployment: { id: model, label: 'Fixture deployment', contextWindow: 8192, maxTokens: 64 },
};
const identity = (getToken = validToken) => ({ tenantId, credential: { getToken } });
const provider = options => createProviderService({ [platform]: createAzureOpenAIAdapter({ ...config, ...options }) });
const neverTransport = () => assert.fail('No inference request should reach the fixture transport');

async function readAll(service, input = request) {
  const events = [];
  for await (const event of service.streamText(input)) events.push(event);
  return events;
}

const sse = event => 'event: ' + event.type + '\n' + 'data: ' + JSON.stringify(event) + '\n\n';
const assistant = { type: 'message', id: 'msg_fixture', role: 'assistant', status: 'in_progress', content: [] };
const streamStart = sse({ type: 'response.created', response: { id: 'resp_fixture' } }) +
  sse({ type: 'response.output_item.added', output_index: 0, item: assistant });
const delta = value => sse({
  type: 'response.output_text.delta', item_id: assistant.id, output_index: 0, content_index: 0, delta: value,
});
const streamEnd = text => {
  const item = { ...assistant, status: 'completed', content: [{ type: 'output_text', text, annotations: [] }] };
  return sse({ type: 'response.output_item.done', output_index: 0, item }) +
    sse({ type: 'response.completed', response: {
      id: 'resp_fixture', status: 'completed', output: [item],
      usage: { input_tokens: 8, output_tokens: 2, total_tokens: 10 },
    } });
};

async function loopback(t, handle) {
  const server = createServer(handle).listen(0, '127.0.0.1');
  t.after(() => { server.closeAllConnections(); server.close(); });
  await once(server, 'listening');
  return 'http://127.0.0.1:' + server.address().port;
}

test('approved Azure deployment streams through the v1 Responses route using a tenant-bound bearer', { timeout: 6000 }, async t => {
  const received = [];
  const tokenRequests = [];
  const target = await loopback(t, async (req, res) => {
    let body = '';
    for await (const chunk of req) body += chunk;
    received.push({
      path: req.url, method: req.method, body: JSON.parse(body),
      isBearer: req.headers.authorization === 'Bearer ' + fixtureToken,
      credentialHeaderAbsent: !Object.hasOwn(req.headers, 'api-key'),
    });
    res.writeHead(200, { 'content-type': 'text/event-stream' });
    res.write(streamStart + delta('fixture '));
    res.end(delta('OK') + streamEnd('fixture OK'));
  });
  const service = provider({
    baseUrl: baseUrl + '/',
    identity: identity((scope, options) => {
      tokenRequests.push({ scope, tenantId: options.tenantId });
      return validToken();
    }),
    transport: (url, init) => {
      assert.equal(url, endpoint);
      assert.equal(init.redirect, 'error');
      assert.ok(init.signal);
      return fetch(target + new URL(url).pathname, init);
    },
  });
  assert.deepEqual(await service.listModels(platform), {
    id: platform, state: 'ready', models: [{ id: model, label: 'Fixture deployment' }],
  });
  assert.equal(received.length, 0, 'Readiness must not invoke inference');
  assert.deepEqual(await readAll(service), [
    { type: 'text-delta', text: 'fixture ' }, { type: 'text-delta', text: 'OK' }, { type: 'done', reason: 'stop' },
  ]);
  assert.ok(tokenRequests.length > 0);
  for (const query of tokenRequests) assert.deepEqual(query, { scope: 'https://ai.azure.com/.default', tenantId });
  assert.equal(received.length, 1);
  const [wire] = received;
  assert.equal(wire.path, '/openai/v1/responses');
  assert.equal(wire.method, 'POST');
  assert.equal(wire.isBearer, true);
  assert.equal(wire.credentialHeaderAbsent, true);
  assert.equal(wire.body.model, model);
  assert.equal(wire.body.stream, true);
  assert.equal(wire.body.store, false);
  assert.equal(wire.body.max_output_tokens, 64);
  assert.equal(JSON.stringify(wire.body).includes(request.text), true);
  assert.equal(JSON.stringify(wire.body).includes(fixtureToken), false);
  for (const key of ['tools', 'previous_response_id', 'prompt_cache_key']) assert.equal(Object.hasOwn(wire.body, key), false);
});

test('missing, expired or refused company identity never exposes a directory or starts inference', async () => {
  const options = [
    undefined,
    identity(() => null),
    identity(() => ({ ...validToken(), expiresOnTimestamp: Date.now() - 1 })),
    identity(() => { throw Error('private credential diagnostic'); }),
  ];
  assert.deepEqual(await createProviderService().status(platform), { id: platform, state: 'unconfigured' });
  for (const unavailable of options) {
    const service = provider({ identity: unavailable, transport: neverTransport });
    assert.deepEqual(await service.listModels(platform), { id: platform, state: 'signin-required', models: [] });
    await assert.rejects(readAll(service), { message: 'PAIR_PROVIDER_NOT_READY' });
  }
});

test('rejects invalid tenant, resource, or deployment without sending a token, and never falls back', async () => {
  for (const invalid of [
    { tenantId: 'common' }, { baseUrl: baseUrl.replace('https:', 'http:') },
    { baseUrl: baseUrl.replace('.azure.com', '.azure.com.example.invalid') },
    { baseUrl: baseUrl.replace('.azure.com', '.azure.com:8443') },
    { baseUrl: baseUrl + '?api-version=preview' }, { baseUrl: baseUrl + '/responses' },
    { baseUrl: baseUrl.replace('https://', 'https://anyone@') },
  ]) assert.throws(() => provider({ ...invalid, transport: neverTransport }), { message: 'PAIR_AZURE_CONFIG_INVALID' });
  assert.throws(() => provider({
    identity: { ...identity(() => assert.fail('Wrong tenant was allowed to acquire a token')), tenantId: otherTenant },
    transport: neverTransport,
  }), { message: 'PAIR_AZURE_IDENTITY_INVALID' });
  assert.throws(() => provider({
    deployment: { ...config.deployment, id: 'wrong/deployment' }, transport: neverTransport,
  }), { message: 'PAIR_AZURE_DEPLOYMENT_INVALID' });
  const allowed = provider({ identity: identity(), transport: neverTransport });
  await assert.rejects(readAll(allowed, { ...request, model: 'unapproved' }), { message: 'PAIR_PROVIDER_MODEL_NOT_ALLOWED' });
});

test('cancellation during token acquisition rejects immediately and never starts inference', { timeout: 6000 }, async () => {
  const peer = new AbortController();
  const started = Promise.withResolvers();
  const settleToken = Promise.withResolvers();
  const service = provider({
    identity: identity((_scope, { abortSignal }) => {
      started.resolve(abortSignal);
      return settleToken.promise;
    }),
    transport: neverTransport,
  });
  const reading = readAll(service, { ...request, signal: peer.signal });
  const signal = await started.promise;
  peer.abort();
  assert.equal(signal.aborted, true);
  await assert.rejects(reading, { name: 'AbortError' });
  settleToken.resolve(validToken());
});

test('aborting or closing the text iterator closes the in-flight loopback stream', { timeout: 6000 }, async t => {
  const pending = [];
  const target = await loopback(t, (_req, res) => {
    pending.push(once(res, 'close'));
    res.writeHead(200, { 'content-type': 'text/event-stream' });
    res.write(streamStart + delta('first'));
  });
  const service = provider({
    identity: identity(), transport: (_url, init) => fetch(target + '/openai/v1/responses', init),
  });
  const controller = new AbortController();
  const iterator = service.streamText({ ...request, signal: controller.signal });
  assert.equal((await iterator.next()).value.text, 'first');
  controller.abort();
  await assert.rejects(iterator.next(), { name: 'AbortError' });
  await pending[0];

  const returning = service.streamText(request);
  assert.equal((await returning.next()).value.text, 'first');
  await returning.return();
  await pending[1];
});

test('provider failures and redirects are redacted and do not retry or send to another route', async () => {
  for (const status of [302, 401, 503]) {
    let calls = 0;
    const service = provider({
      identity: identity(),
      transport: async (url, init) => {
        calls++;
        assert.equal(url, endpoint);
        assert.equal(init.redirect, 'error');
        return new Response('private provider diagnostic', {
          status, headers: { Location: 'https://unapproved.example.invalid/' },
        });
      },
    });
    await assert.rejects(readAll(service), { message: 'PAIR_AZURE_INFERENCE_FAILED' });
    assert.equal(calls, 1);
  }
  const failedTransport = provider({
    identity: identity(), transport: () => { throw Error('private transport diagnostic'); },
  });
  await assert.rejects(readAll(failedTransport), { message: 'PAIR_AZURE_INFERENCE_FAILED' });
});
