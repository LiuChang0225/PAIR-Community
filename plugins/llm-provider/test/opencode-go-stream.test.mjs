import assert from 'node:assert/strict';
import { once } from 'node:events';
import { createServer } from 'node:http';
import test from 'node:test';
import { Context } from 'cordis';
import { createProviderService } from '@pair/llm-provider';
import { pairLlmProvider } from '@pair/llm-provider/cordis';
import { startProviderHttpServer } from '@pair/llm-provider/http';
import { createOpenCodeGoAdapter } from '@pair/llm-provider/opencode-go';

const platform = 'opencode-go', model = 'deepseek-v4.1-flash';
const input = { platform, model, text: 'Synthetic code question', sessionId: 'abc' };
const key = 'fixture-token', userAgent = 'pair-test/0.1.0';
const success = text => 'data: ' + JSON.stringify({
  id: 'test', object: 'chat.completion.chunk', created: 1, model,
  choices: [{ index: 0, delta: { content: text }, finish_reason: 'stop' }],
}) + '\n\ndata: [DONE]\n\n';

async function readAll(service, request) {
  const events = [];
  for await (const e of service.streamText(request)) events.push(e);
  return events;
}

test('packed Go route streams through Pi-AI using an approved endpoint and account-scoped session header', { timeout: 6000 }, async t => {
  const wire = [];
  const server = createServer(async (req, res) => {
    let raw = '';
    for await (const chunk of req) raw += chunk;
    wire.push({ path: req.url, ...req.headers, body: JSON.parse(raw) });
    res.writeHead(200, { 'content-type': 'text/event-stream' });
    res.end(success('fixture OK'));
  }).listen(0, '127.0.0.1');
  t.after(() => { server.closeAllConnections(); server.close(); });
  await once(server, 'listening');
  const go = sessionNamespace => createProviderService({ [platform]: createOpenCodeGoAdapter({
    getApiKey: () => key, sessionNamespace, userAgent,
    transport: (url, init) => {
      assert.equal(url, 'https://opencode.ai/inference/go/openai/v1/chat/completions');
      assert.equal(init.redirect, 'error');
      return fetch('http://127.0.0.1:' + server.address().port + new URL(url).pathname, init);
    },
  }) });
  const a = go('account-A'), b = go('account-B');
  assert.deepEqual(await a.listModels(platform), {
    id: platform, state: 'ready', models: [{ id: model, label: 'DeepSeek V4.1 Flash' }],
  });
  assert.equal(wire.length, 0);
  for (const [service, params] of [[a, input], [a, input], [a, { ...input, sessionId: 'def' }], [b, input]]) {
    assert.deepEqual(await readAll(service, params), [
      { type: 'text-delta', text: 'fixture OK' }, { type: 'done', reason: 'stop' },
    ]);
  }
  for (const event of wire) {
    assert.equal(event.path, '/inference/go/openai/v1/chat/completions');
    assert.equal(event.authorization, 'Bearer ' + key);
    assert.equal(event['user-agent'], userAgent);
    assert.match(event['x-opencode-session'], /^pair-[a-f0-9]{64}$/);
    assert.equal(event.body.model, model);
    assert.equal(event.body.stream, true);
  }
  const ids = wire.map(event => event['x-opencode-session']);
  assert.equal(ids[0], ids[1]);
  assert.equal(new Set(ids).size, 3);
});

test('Go refuses missing session, unknown model and missing credential; provider errors omit payload', async () => {
  let calls = 0;
  const adapter = getApiKey => createOpenCodeGoAdapter({
    getApiKey, userAgent, sessionNamespace: 'fixture',
    transport: async () => {
      calls++;
      return Response.json({ error: { message: 'sensitive-provider-text' } }, { status: 401 });
    },
  });
  const service = createProviderService({ [platform]: adapter(() => key) });
  await assert.rejects(readAll(service, { ...input, sessionId: undefined }), /SESSION_REQUIRED/);
  await assert.rejects(readAll(service, { ...input, sessionId: '\r\n' }), /REQUEST_INVALID/);
  await assert.rejects(readAll(service, { ...input, model: 'unapproved' }), /MODEL_NOT_ALLOWED/);
  const locked = createProviderService({ [platform]: adapter(() => { throw Error('fixture provider secret'); }) });
  await assert.rejects(readAll(locked, input), /NOT_READY/);
  assert.equal(calls, 0);
  await assert.rejects(readAll(service, input), { message: 'PAIR_GO_INFERENCE_FAILED' });
  assert.equal(calls, 1);
});

test('stopping the Go iterator tears down the upstream read', { timeout: 6000 }, async t => {
  let res;
  const server = createServer((_request, response) => {
    res = response;
    response.writeHead(200, { 'content-type': 'text/event-stream' });
    response.write(success('first').split('data: [DONE]')[0].replace('"finish_reason":"stop"', '"finish_reason":null'));
  }).listen(0, '127.0.0.1');
  t.after(() => { server.closeAllConnections(); server.close(); });
  await once(server, 'listening');
  const service = createProviderService({ [platform]: createOpenCodeGoAdapter({
    getApiKey: () => key, userAgent, sessionNamespace: 'fixture',
    transport: (_url, init) => fetch('http://127.0.0.1:' + server.address().port + '/', init),
  }) });
  const controller = new AbortController();
  const iterator = service.streamText({ ...input, signal: controller.signal });
  assert.equal((await iterator.next()).value.text, 'first');
  const closed = once(res, 'close');
  controller.abort();
  await assert.rejects(iterator.next(), { name: 'AbortError' });
  await closed;
});

test('Cordis and authorized HTTP reject an empty Go stop and complete the next request', { timeout: 6000 }, async t => {
  const requests = [];
  const upstream = createServer(async (request, response) => {
    let raw = '';
    for await (const chunk of request) raw += chunk;
    const body = JSON.parse(raw);
    requests.push({ path: request.url, model: body.model, prompt: body.messages[0].content,
      session: request.headers['x-opencode-session'] });
    response.writeHead(200, { 'Content-Type': 'text/event-stream' });
    response.end(success(body.messages[0].content === 'empty fixture' ? '' : '合成回复'));
  }).listen(0, '127.0.0.1');
  t.after(() => { upstream.closeAllConnections(); upstream.close(); });
  await once(upstream, 'listening');

  const go = createOpenCodeGoAdapter({
    getApiKey: () => key, userAgent, sessionNamespace: 'shared-test-account',
    transport: (url, init) => {
      assert.equal(url, 'https://opencode.ai/inference/go/openai/v1/chat/completions');
      return fetch('http://127.0.0.1:' + upstream.address().port + new URL(url).pathname, init);
    },
  });
  let registered;
  const fiber = await new Context().plugin(pairLlmProvider, {
    service: createProviderService({ [platform]: go }),
    register(service) {
      registered = service;
      return () => { registered = undefined; };
    },
  });
  t.after(() => fiber.dispose());
  assert.deepEqual(registered.listPlatforms().map(({ id }) => id),
    ['github-copilot', 'azure-openai', 'qwen-bailian', 'opencode-go']);

  const http = await startProviderHttpServer({
    authenticate: ({ token }) => token === 'fixture-caller' ? { subject: 'fixture' } : null,
    authorize: ({ principal, platform: selected, model: selectedModel }) =>
      principal.subject === 'fixture' && selected === platform && selectedModel === model ? go : null,
  });
  t.after(() => http.close());
  const post = data => fetch(http.origin + '/v1/text/stream', {
    method: 'POST',
    headers: { Authorization: 'Bearer fixture-caller', 'Content-Type': 'application/json' },
    body: JSON.stringify(data),
  });

  const empty = { ...input, text: 'empty fixture' };
  const cordisEmpty = await registered.streamText(empty).next().catch(error => error.message);
  const httpEmpty = await post(empty);
  assert.deepEqual({ cordis: cordisEmpty, http: [httpEmpty.status, await httpEmpty.text()] }, {
    cordis: 'PAIR_PROVIDER_EMPTY_RESPONSE',
    http: [502, '{"error":"provider_failed"}'],
  });

  const expected = [{ type: 'text-delta', text: '合成回复' }, { type: 'done', reason: 'stop' }];
  assert.deepEqual(await readAll(registered, input), expected);
  const httpSuccess = await post(input);
  assert.equal(httpSuccess.status, 200);
  assert.equal(await httpSuccess.text(),
    expected.map(event => 'event: ' + event.type + '\ndata: ' + JSON.stringify(event) + '\n\n').join(''));
  assert.deepEqual(requests.map(event => [event.path, event.model, event.prompt]),
    [empty, empty, input, input].map(({ text }) => ['/inference/go/openai/v1/chat/completions', model, text]));
  assert.match(requests[0].session, /^pair-[a-f0-9]{64}$/);
  assert.ok(requests.every(event => event.session === requests[0].session));
});
