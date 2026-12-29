import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { randomBytes } from 'node:crypto';
import { once } from 'node:events';
import { createServer } from 'node:http';
import { createInterface } from 'node:readline';
import test from 'node:test';
import { fileURLToPath } from 'node:url';
import { listPlatforms } from '@pair/llm-provider';

const example = new URL('../examples/node-host/host.mjs', import.meta.resolve('@pair/llm-provider'));
const { startLocalBailianHost } = await import(example);
const route = '/v1/text/stream';
const model = 'qwen3.8-flash';
const upstreamKey = 'synthetic-bailian-host-key';
const sample = { platform: 'qwen-bailian', model, text: 'Synthetic question.' };
const credential = () => randomBytes(32).toString('hex');

function post(origin, body, token) {
  const headers = { 'Content-Type': 'application/json' };
  if (token !== undefined) headers.Authorization = 'Bearer ' + token;
  return fetch(origin + route, { method: 'POST', headers, body: JSON.stringify(body) });
}

async function firstEvent(reader) {
  let text = '';
  while (!text.includes('\n\n')) {
    const chunk = await reader.read();
    assert.equal(chunk.done, false, 'Expected a streaming event before completion');
    text += chunk.value;
  }
  return text;
}

test('packed host command starts on loopback and rejects anonymous requests', { timeout: 8000 }, async t => {
  const token = credential();
  const child = spawn(process.execPath, [fileURLToPath(example)], {
    env: { PAIR_CALLER_SUBJECT: 'local-app', PAIR_CALLER_TOKEN: token, PAIR_BAILIAN_API_KEY: upstreamKey },
    stdio: ['ignore', 'pipe', 'pipe'],
  });
  const exited = once(child, 'exit');
  t.after(async () => {
    if (child.exitCode === null && child.signalCode === null) child.kill();
    await exited;
  });
  const lines = createInterface({ input: child.stdout });
  const [origin] = await Promise.race([
    once(lines, 'line'),
    exited.then(() => { throw new Error('Local host exited before listening'); }),
  ]);
  assert.match(origin, /^http:\/\/127\.0\.0\.1:[1-9]\d*$/);
  const anonymous = await post(origin, sample);
  assert.equal(anonymous.status, 401);
  assert.deepEqual(await anonymous.json(), { error: 'unauthenticated' });
  for (const { id } of listPlatforms().filter(row => row.id !== sample.platform)) {
    const denied = await post(origin, { ...sample, platform: id }, token);
    assert.equal(denied.status, 403);
    assert.deepEqual(await denied.json(), { error: 'forbidden' });
  }
  child.kill('SIGTERM');
  assert.deepEqual(await exited, [0, null]);
});

test('host isolates caller and model credentials, streams before done, and cancels the upstream', { timeout: 8000 }, async t => {
  const allowCompletion = Promise.withResolvers();
  const upstreamClosed = Promise.withResolvers();
  const transportCanceled = Promise.withResolvers();
  const upstreamRequests = [];
  const upstreamErrors = [];
  const chunk = (content, finishReason) => 'data: ' + JSON.stringify({
    id: 'local-fixture', object: 'chat.completion.chunk', created: 1, model,
    choices: [{ index: 0, delta: { content }, finish_reason: finishReason }],
  }) + '\n\n';

  async function respond(request, response) {
    assert.equal(request.method, 'POST');
    assert.equal(request.url, '/chat/completions');
    assert.equal(request.headers.authorization, 'Bearer ' + upstreamKey);
    const chunks = [];
    for await (const part of request) chunks.push(part);
    const data = JSON.parse(Buffer.concat(chunks).toString('utf8'));
    assert.equal(data.model, model);
    assert.equal(data.stream, true);
    const text = data.messages[0].content;
    upstreamRequests.push(text);
    response.writeHead(200, { 'Content-Type': 'text/event-stream' });
    response.write(chunk('你好，', null));
    if (text === 'Interrupt this synthetic request.') {
      response.end();
      return;
    }
    if (text === 'Cancel this synthetic request.') {
      response.once('close', () => upstreamClosed.resolve(!response.writableFinished));
      return;
    }
    await allowCompletion.promise;
    response.end(chunk('完成。', 'stop') + 'data: [DONE]\n\n');
  }
  const upstream = createServer((request, response) => {
    void respond(request, response).catch(error => {
      upstreamErrors.push(error.message);
      response.destroy();
    });
  });
  t.after(async () => {
    allowCompletion.resolve();
    const close = new Promise(resolve => upstream.close(resolve));
    upstream.closeAllConnections();
    await close;
  });
  const listening = once(upstream, 'listening');
  upstream.listen(0, '127.0.0.1');
  await listening;

  const callerToken = credential();
  let keyReads = 0, activeUpstreamKey;
  const host = await startLocalBailianHost({
    callerSubject: 'local-report-app',
    callerToken,
    getApiKey: () => { keyReads++; return activeUpstreamKey; },
    transport(url, init) {
      assert.equal(url, 'https://dashscope.aliyuncs.com/compatible-mode/v1/chat/completions');
      assert.equal(init.redirect, 'error');
      if (JSON.parse(init.body).messages[0].content === 'Cancel this synthetic request.') {
        init.signal.addEventListener('abort', () => transportCanceled.resolve(true), { once: true });
      }
      return fetch('http://127.0.0.1:' + upstream.address().port + '/chat/completions', init);
    },
  });
  t.after(() => host.close());

  for (const [data, token, expected] of [
    [sample, undefined, 401],
    [sample, credential(), 401],
    [{ ...sample, platform: 'opencode-go' }, callerToken, 403],
    [{ ...sample, model: 'other-model' }, callerToken, 403],
  ]) {
    const response = await post(host.origin, data, token);
    assert.equal(response.status, expected);
    await response.text();
  }
  assert.deepEqual(upstreamRequests, []);
  assert.equal(keyReads, 0);

  const signedOut = await post(host.origin, sample, callerToken);
  assert.equal(signedOut.status, 502);
  assert.deepEqual(await signedOut.json(), { error: 'provider_failed', state: 'signin-required' });
  assert.deepEqual(upstreamRequests, []);
  activeUpstreamKey = upstreamKey;

  const response = await post(host.origin, sample, callerToken);
  assert.equal(response.status, 200);
  assert.match(response.headers.get('content-type'), /^text\/event-stream/);
  const body = response.body.pipeThrough(new TextDecoderStream()).getReader();
  let wire = await firstEvent(body);
  assert.match(wire, /event: text-delta\ndata: .*你好，/u);
  assert.doesNotMatch(wire, /event: done/u);
  allowCompletion.resolve();
  for (let next = await body.read(); !next.done; next = await body.read()) wire += next.value;
  const events = wire.trim().split('\n\n').map(frame => JSON.parse(frame.split('\n')[1].slice(6)));
  assert.deepEqual(events, [
    { type: 'text-delta', text: '你好，' },
    { type: 'text-delta', text: '完成。' },
    { type: 'done', reason: 'stop' },
  ]);

  const canceled = await post(host.origin, { ...sample, text: 'Cancel this synthetic request.' }, callerToken);
  const cancelBody = canceled.body.pipeThrough(new TextDecoderStream()).getReader();
  assert.match(await firstEvent(cancelBody), /event: text-delta/u);
  await cancelBody.cancel();
  assert.deepEqual(await Promise.all([transportCanceled.promise, upstreamClosed.promise]), [true, true]);
  const interrupted = await post(host.origin, { ...sample, text: 'Interrupt this synthetic request.' }, callerToken);
  assert.equal(interrupted.status, 200);
  assert.equal(await interrupted.text(),
    'event: text-delta\ndata: {"type":"text-delta","text":"你好，"}\n\nevent: error\ndata: {"error":"provider_failed"}\n\n');
  assert.deepEqual(upstreamRequests, [sample.text, 'Cancel this synthetic request.', 'Interrupt this synthetic request.']);
  assert.deepEqual(upstreamErrors, []);
});
