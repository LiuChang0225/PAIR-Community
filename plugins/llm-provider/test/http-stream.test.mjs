import assert from 'node:assert/strict';
import { once } from 'node:events';
import { createServer, request } from 'node:http';
import test from 'node:test';
import { createProviderService, listPlatforms } from '@pair/llm-provider';
import { createAzureOpenAIAdapter } from '@pair/llm-provider/azure-openai';
import { startProviderHttpServer } from '@pair/llm-provider/http';
import { createOpenCodeGoAdapter } from '@pair/llm-provider/opencode-go';

const path = '/v1/text/stream';
const goModel = 'deepseek-v4.1-flash';
const goInput = { platform: 'opencode-go', model: goModel, text: 'A synthetic prompt.', sessionId: 'same-id' };

function post(server, data = goInput, token = 'caller-a', signal) {
  return fetch(server.origin + path, {
    method: 'POST',
    headers: { Authorization: 'Bearer ' + token, 'Content-Type': 'application/json' },
    body: JSON.stringify(data), signal,
  });
}

function parseSse(raw) {
  return raw.trim().split('\n\n').map(frame => {
    const [event, data, ...extra] = frame.split('\n');
    assert.equal(extra.length, 0);
    assert.match(event, /^event: /);
    assert.match(data, /^data: /);
    return [event.slice(7), JSON.parse(data.slice(6))];
  });
}

async function fixture(t, callbacks) {
  const server = await startProviderHttpServer(callbacks);
  t.after(() => server.close());
  assert.match(server.origin, /^http:\/\/127\.0\.0\.1:[1-9][0-9]*$/);
  return server;
}

const done = { type: 'done', reason: 'stop' };
const delta = text => ({ type: 'text-delta', text });
const textEvents = text => [['text-delta', delta(text)], ['done', done]];
const model = 'fixture-model';
const adapter = streamText => ({
  status: async () => 'ready',
  listModels: async () => [{ id: model }],
  streamText,
});
const authenticate = ({ token }) => token === 'caller-a' ? { subject: 'fixture-a' } : null;

function localRequest(server, { method = 'POST', headers = {}, route = path, chunks = [] } = {}) {
  return new Promise((resolve, reject) => {
    const req = request(server.origin + route, { method, headers }, async res => {
      try {
        const body = [];
        for await (const chunk of res) body.push(chunk);
        resolve({ status: res.statusCode, headers: res.headers, body: Buffer.concat(body).toString() });
      } catch (error) {
        reject(error);
      }
    });
    req.on('error', reject);
    for (const chunk of chunks) req.write(chunk);
    req.end();
  });
}

test('HTTP authenticates and authorizes two concurrent callers with separate Go accounts and session bindings', { timeout: 6000 }, async t => {
  const calls = [], allowed = [];
  const goAdapters = new Map(['a', 'b'].map(caller => [caller, createOpenCodeGoAdapter({
    getApiKey: () => 'synthetic-upstream-' + caller,
    sessionNamespace: 'account-' + caller,
    userAgent: 'pair-http-test/0.1',
    transport: async (url, init) => {
      assert.equal(url, 'https://opencode.ai/inference/go/openai/v1/chat/completions');
      assert.equal(init.redirect, 'error');
      calls.push({
        caller, authorization: init.headers.get('authorization'),
        session: init.headers.get('x-opencode-session'),
        request: JSON.parse(init.body),
      });
      const chunk = {
        id: 'fixture-chunk', object: 'chat.completion.chunk', created: 1, model: goModel,
        choices: [{ index: 0, delta: { content: 'reply-' + caller }, finish_reason: 'stop' }],
      };
      return new Response('data: ' + JSON.stringify(chunk) + '\n\ndata: [DONE]\n\n',
        { headers: { 'Content-Type': 'text/event-stream' } });
    },
  })]));
  const server = await fixture(t, {
    authenticate: ({ token }) => token === 'caller-a' ? { subject: 'a' } :
      token === 'caller-b' ? { subject: 'b' } : null,
    authorize({ principal, platform, model, signal }) {
      assert.equal(signal.aborted, false);
      allowed.push([principal.subject, platform, model]);
      if (platform === 'opencode-go' && model === goModel) return goAdapters.get(principal.subject);
    },
  });
  const responses = await Promise.all([post(server), post(server, goInput, 'caller-b')]);
  for (const [index, caller] of ['a', 'b'].entries()) {
    const response = responses[index];
    assert.equal(response.status, 200);
    assert.match(response.headers.get('content-type'), /^text\/event-stream/);
    assert.equal(response.headers.get('cache-control'), 'no-store');
    assert.deepEqual(parseSse(await response.text()), textEvents('reply-' + caller));
  }
  assert.deepEqual(allowed.sort(), [['a', 'opencode-go', goModel], ['b', 'opencode-go', goModel]]);
  assert.equal(calls.length, 2);
  assert.equal(new Set(calls.map(call => call.session)).size, 2);
  for (const call of calls) {
    assert.match(call.session, /^pair-[a-f0-9]{64}$/);
    assert.equal(call.authorization, 'Bearer synthetic-upstream-' + call.caller);
    assert.equal(call.request.model, goModel);
    assert.deepEqual(call.request.messages, [{ role: 'user', content: goInput.text }]);
  }
});

test('HTTP fails closed without either callback, bearer identity or grant and uses only the fixed four-platform core', { timeout: 6000 }, async t => {
  await assert.rejects(startProviderHttpServer({ authenticate }), /HTTP_AUTH_REQUIRED/);
  let checked = 0, sent = 0;
  const server = await fixture(t, {
    authenticate,
    authorize({ principal, platform, model: selected }) {
      checked++;
      assert.equal(principal.subject, 'fixture-a');
      if (selected === 'forbidden-model') return null;
      return adapter(async function* () {
        sent++;
        yield delta(platform);
        yield done;
      });
    },
  });
  const anonymous = await localRequest(server, { chunks: [JSON.stringify(goInput)] });
  assert.equal(anonymous.status, 401);
  assert.equal(anonymous.headers['www-authenticate'], 'Bearer');
  assert.equal((await post(server, goInput, 'caller-unknown')).status, 401);
  assert.equal((await post(server, { ...goInput, platform: 'unapproved-provider' })).status, 400);
  assert.equal(checked, 0);
  assert.equal((await post(server, { ...goInput, model: 'forbidden-model' })).status, 403);
  assert.equal((await post(server, { ...goInput, model: 'not-in-catalog' })).status, 502);
  assert.equal(sent, 0);
  for (const { id: platform } of listPlatforms()) {
    const response = await post(server, { ...goInput, platform, model });
    assert.deepEqual(parseSse(await response.text()), textEvents(platform));
  }
  assert.equal(checked, 6);
  assert.equal(sent, 4);
});

test('Azure and Go expose admission failure and send only to their selected route', { timeout: 6000 }, async t => {
  const paths = [];
  const upstream = createServer(async (request, response) => {
    for await (const _chunk of request) { /* Consume the local request before refusing it. */ }
    paths.push(request.url);
    response.writeHead(400, { 'Content-Type': 'application/json' });
    response.end(JSON.stringify({ error: { message: 'private upstream diagnostic' } }));
  }).listen(0, '127.0.0.1');
  t.after(() => { upstream.closeAllConnections(); upstream.close(); });
  await once(upstream, 'listening');
  const localTransport = (endpoint, init) =>
    fetch('http://127.0.0.1:' + upstream.address().port + new URL(endpoint).pathname, init);
  let signedIn = false;
  const go = createOpenCodeGoAdapter({
    getApiKey: () => signedIn ? 'synthetic-go-key' : undefined,
    sessionNamespace: 'fixture-account', userAgent: 'pair-http-test/0.1',
    transport: localTransport,
  });
  const tenantId = '12345678-abcd-4000-9000-0123456789ab';
  const azureModel = 'fixture-deployment';
  const azure = createAzureOpenAIAdapter({
    tenantId, baseUrl: 'https://fixture-resource.openai.azure.com/openai/v1',
    deployment: { id: azureModel, contextWindow: 8192, maxTokens: 64 },
    identity: {
      tenantId, credential: {
        getToken: () => signedIn ? { token: 'synthetic-entra-token', expiresOnTimestamp: Date.now() + 60_000 } : null,
      },
    },
    transport: localTransport,
  });
  const host = await fixture(t, {
    authenticate,
    authorize: ({ principal, platform, model }) => {
      if (principal.subject !== 'fixture-a') return null;
      if (platform === 'opencode-go' && model === goModel) return go;
      if (platform === 'azure-openai' && model === azureModel) return azure;
    },
  });
  const inputs = [goInput, { ...goInput, platform: 'azure-openai', model: azureModel }];
  const emptyHost = createProviderService();
  for (const { id } of listPlatforms()) {
    assert.deepEqual(await emptyHost.status(id), { id, state: 'unconfigured' });
  }
  for (const input of inputs) {
    const unavailable = await post(host, input);
    assert.equal(unavailable.status, 502);
    assert.deepEqual(await unavailable.json(), { error: 'provider_failed', state: 'signin-required' });
  }
  assert.deepEqual(paths, []);
  signedIn = true;
  for (const input of inputs) {
    const failed = await post(host, input);
    assert.equal(failed.status, 502);
    assert.deepEqual(await failed.json(), { error: 'provider_failed' });
  }
  assert.deepEqual(paths, ['/inference/go/openai/v1/chat/completions', '/openai/v1/responses']);
});

test('HTTP rejects forged authority, identity fields, duplicate auth and oversized or invalid bodies', { timeout: 6000 }, async t => {
  let authenticated = 0;
  const server = await fixture(t, {
    authenticate(input) { authenticated++; return authenticate(input); },
    authorize() { assert.fail('Invalid input must never reach authorization'); },
  });
  const headers = { Authorization: 'Bearer caller-a', 'Content-Type': 'application/json' };
  const cases = [
    [{ headers: { ...headers, Host: 'foreign.invalid' } }, 403],
    [{ headers: { ...headers, Origin: 'http://foreign.invalid' } }, 403],
    [{ method: 'GET', headers }, 405],
    [{ route: path + '?token=caller-a', headers }, 404],
    [{ headers: { ...headers, Authorization: ['Bearer caller-a', 'Bearer caller-b'] } }, 401],
    [{ headers: { ...headers, 'Content-Type': 'text/plain' } }, 415],
    [{ headers, chunks: ['{invalid-json'] }, 400],
    [{ headers, chunks: [JSON.stringify({ ...goInput, subject: 'fixture-b' })] }, 400],
    [{ headers, chunks: ['{', Buffer.from([0xff]), '}'] }, 400],
    [{ headers: { ...headers, 'Content-Length': 65_537 }, chunks: ['x'.repeat(65_537)] }, 413],
    [{ headers, chunks: ['x'.repeat(40_000), 'x'.repeat(30_000)] }, 413],
  ];
  for (const [options, status] of cases) {
    const response = await localRequest(server, options);
    assert.equal(response.status, status, JSON.stringify({ options: Object.keys(options), status }));
    assert.equal(response.headers['access-control-allow-origin'], undefined);
  }
  assert.equal(authenticated, 6);
});

test('HTTP redacts verifier, policy and provider exceptions before and during the SSE response', { timeout: 6000 }, async t => {
  const server = await fixture(t, {
    authenticate({ token }) {
      if (token === 'caller-auth-exception') throw Error('private identity details');
      return { subject: token };
    },
    authorize({ principal }) {
      if (principal.subject === 'caller-policy-exception') throw Error('private policy details');
      return adapter(async function* () {
        if (principal.subject === 'caller-midstream') yield delta('one line\n\nevent: injected');
        throw Object.assign(Error('private provider details'), { state: 'signin-required' });
      });
    },
  });
  for (const [token, status, code] of [
    ['caller-auth-exception', 500, 'request_failed'],
    ['caller-policy-exception', 500, 'request_failed'],
    ['caller-provider-exception', 502, 'provider_failed'],
  ]) {
    const response = await post(server, { ...goInput, model }, token);
    assert.equal(response.status, status);
    assert.deepEqual(await response.json(), { error: code });
  }
  const response = await post(server, { ...goInput, model }, 'caller-midstream');
  assert.deepEqual(parseSse(await response.text()), [
    ['text-delta', delta('one line\n\nevent: injected')],
    ['error', { error: 'provider_failed' }],
  ]);
});

test('HTTP disconnect cancels both pre-output and active streams and releases the provider iterator', { timeout: 6000 }, async t => {
  for (const emitFirst of [false, true]) {
    const started = Promise.withResolvers(), released = Promise.withResolvers();
    const server = await fixture(t, {
      authenticate,
      authorize() {
        return adapter(async function* ({ signal }) {
          try {
            const interrupted = new Promise(resolve => signal.addEventListener('abort', resolve, { once: true }));
            started.resolve();
            if (emitFirst) yield delta('fixture');
            await interrupted;
            signal.throwIfAborted();
          } finally {
            released.resolve(signal.aborted);
          }
        });
      },
    });
    const controller = new AbortController();
    const pending = post(server, { ...goInput, model }, 'caller-a', controller.signal);
    await started.promise;
    if (emitFirst) {
      const reader = (await pending).body.getReader();
      const { value } = await reader.read();
      assert.match(new TextDecoder().decode(value), /event: text-delta/);
      controller.abort();
      await assert.rejects(reader.read(), { name: 'AbortError' });
    } else {
      controller.abort();
      await assert.rejects(pending, { name: 'AbortError' });
    }
    assert.equal(await released.promise, true);
    await server.close();
  }
});
