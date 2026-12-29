import assert from 'node:assert/strict';
import { access, mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { setTimeout as delay } from 'node:timers/promises';
import test from 'node:test';
import { startProviderHttpServer } from '@pair/llm-provider/http';
import { createGitHubCopilotAdapter } from '@pair/llm-provider/github-copilot';

import { copilotTestConfig as config, createCopilotTestRuntime as fixture } from '../fixtures/copilot-test-runtime.mjs';

const platform = 'github-copilot';
const { model } = config;
const input = { platform, model, text: 'A synthetic question.' };

async function readAll(iterable) {
  const events = [];
  for await (const event of iterable) events.push(event);
  return events;
}

test('GitHub Copilot matches stored native account, enterprise, model and version before streaming', { timeout: 15000 }, async t => {
  const testRuntime = await fixture(t, 'ready');
  const { service } = testRuntime;
  assert.deepEqual(await service.listModels(platform), {
    id: platform, state: 'ready', models: [{ id: model, label: model }],
  });
  assert.equal((await testRuntime.records()).some(event => event.method === 'session.create'), false);
  await assert.rejects(readAll(service.streamText({ ...input, model: 'unknown' })), /MODEL_NOT_ALLOWED/);
  assert.deepEqual(await readAll(service.streamText(input)), [
    { type: 'text-delta', text: 'fixture ' }, { type: 'text-delta', text: 'OK' }, { type: 'done', reason: 'stop' },
  ]);
  const events = await testRuntime.records();
  const creates = events.filter(event => event.method === 'session.create');
  const prompts = events.filter(event => event.method === 'session.sendAndWait');
  assert.equal(creates.length, 1);
  assert.equal(prompts.length, 1);
  const [created] = creates;
  assert.equal(created.params.model, model);
  assert.deepEqual(created.params.policy.allowedModels, [model]);
  assert.equal(created.params.policy.enforceManagedModelDefaults, true);
  assert.deepEqual(created.params.tools.availableTools, []);
  const options = events.find(event => event.method === 'session.options.update');
  assert.equal(options.params.tools.manageScheduleEnabled, false);
  assert.equal(created.params.workingDirectory, testRuntime.workspaces.at(-1));
  assert.equal(created.params.configDirectory, created.params.workingDirectory);
  assert.equal(created.params.state.enableCrossSessionStore, false);
  assert.equal(created.params.state.memory.enabled, false);
  assert.equal(created.params.hooks.enableRepositoryHooks, false);
  assert.equal(created.params.github.telemetryEnabled, false);
  assert.equal(created.params.github.token, undefined);
  assert.equal(created.params.inference.defaultProvider, undefined);
  assert.equal(created.params.enableConfigDiscovery, false);
  assert.equal(prompts[0].params.prompt, input.text);
  assert.equal(events.at(events.indexOf(created) - 1).method, 'auth.getStatus');
  assert.equal(events.at(events.indexOf(prompts[0]) - 1).method, 'auth.getStatus');
  for (const workspace of testRuntime.workspaces) await assert.rejects(access(workspace), { code: 'ENOENT' });
});

test('GitHub Copilot fails closed for missing or mismatched identity, models or SDK runtime', { timeout: 20000 }, async t => {
  const scenarios = [
    ['signed-out', 'signin-required'], ['wrong-user', 'signin-required'], ['wrong-enterprise', 'signin-required'],
    ['gh-cli', 'signin-required'], ['environment-token', 'signin-required'],
    ['missing-model', 'unreachable'], ['disabled-model', 'unreachable'], ['other-provider', 'unreachable'],
    ['wrong-version', 'unreachable'],
  ];
  for (const [scenario, state] of scenarios) {
    const testRuntime = await fixture(t, scenario);
    assert.deepEqual(await testRuntime.service.listModels(platform), { id: platform, state, models: [] });
    await assert.rejects(readAll(testRuntime.service.streamText(input)), /PROVIDER_NOT_READY/);
    const methods = (await testRuntime.records()).map(event => event.method);
    assert.equal(methods.includes('session.create'), false);
    assert.equal(methods.includes('session.sendAndWait'), false);
  }
});

test('Copilot HTTP serves the first text and done after native admission and redacts refusals', { timeout: 15000 }, async t => {
  const firstDelta = 'event: text-delta\ndata: {"type":"text-delta","text":"fixture "}\n\n';
  const stop = 'event: text-delta\ndata: {"type":"text-delta","text":"OK"}\n\n' +
    'event: done\ndata: {"type":"done","reason":"stop"}\n\n';
  const streamError = 'event: error\ndata: {"error":"provider_failed"}\n\n';
  for (const [scenario, expectedState, expectedLookups, terminal] of [
    ['signed-out', 'signin-required', 0],
    ['wrong-enterprise', 'signin-required', 0],
    ['missing-model', 'unreachable', 1],
    ['disabled-model', 'unreachable', 1],
    ['network-unreachable', 'unreachable', 1],
    ['inference-error', undefined, 2, streamError],
    ['ready', undefined, 2, stop],
  ]) {
    const runtime = await fixture(t, scenario);
    const host = await startProviderHttpServer({
      authenticate: ({ token }) => token === 'synthetic-loopback-caller' ? { subject: 'copilot-fixture' } : null,
      authorize: ({ principal, platform: requested, model: selected }) =>
        principal.subject === 'copilot-fixture' && requested === platform && selected === model ? runtime.adapter : null,
    });
    try {
      const response = await fetch(host.origin + '/v1/text/stream', {
        method: 'POST',
        headers: { Authorization: 'Bearer synthetic-loopback-caller', 'Content-Type': 'application/json' },
        body: JSON.stringify(input),
      });
      if (expectedState) {
        assert.equal(response.status, 502, scenario);
        assert.deepEqual(await response.json(), { error: 'provider_failed', state: expectedState }, scenario);
      } else {
        assert.equal(response.status, 200, scenario);
        assert.equal(await response.text(), firstDelta + terminal, scenario);
      }
      const trace = await runtime.records();
      const expectedPrompts = expectedState ? 0 : 1;
      assert.equal(trace.filter(event => event.method === 'models.list').length, expectedLookups, scenario);
      assert.equal(trace.filter(event => event.method === 'session.create').length, expectedPrompts, scenario);
      assert.equal(trace.filter(event => event.method === 'session.sendAndWait').length, expectedPrompts, scenario);
      t.diagnostic(`Synthetic ${scenario}: HTTP ${response.status}, ${expectedState ?? 'SSE'}, prompts=${expectedPrompts}`);
    } finally {
      await host.close();
    }
  }
});

test('GitHub Copilot rechecks native auth after the model list and immediately before dispatch', { timeout: 15000 }, async t => {
  for (const scenario of ['expired-before-create', 'expired-before-prompt', 'resolved-other-model', 'resolved-other-provider']) {
    const testRuntime = await fixture(t, scenario);
    await assert.rejects(readAll(testRuntime.adapter.streamText(input)), /SIGN_IN_REQUIRED|UNREACHABLE/);
    const methods = (await testRuntime.records()).map(event => event.method);
    assert.equal(methods.includes('session.create'), scenario !== 'expired-before-create');
    assert.equal(methods.includes('session.sendAndWait'), false);
  }

  const expired = await fixture(t, 'expired-after-prompt');
  const stream = expired.adapter.streamText(input);
  assert.deepEqual(await stream.next(), { value: { type: 'text-delta', text: 'fixture ' }, done: false });
  assert.deepEqual(await stream.next(), { value: { type: 'text-delta', text: 'OK' }, done: false });
  await assert.rejects(stream.next(), /SIGN_IN_REQUIRED/);
  for (const workspace of expired.workspaces) await assert.rejects(access(workspace), { code: 'ENOENT' });
});

test('GitHub Copilot cancellation stops a pending admission and isolated in-flight stream', { timeout: 15000 }, async t => {
  const pending = await fixture(t, 'hold-auth');
  const admission = new AbortController();
  const refusal = assert.rejects(readAll(pending.adapter.streamText({ ...input, signal: admission.signal })), { name: 'AbortError' });
  while (!(await pending.records()).some(event => event.method === 'auth.getStatus')) await delay(10);
  admission.abort();
  await refusal;
  assert.equal((await pending.records()).some(event => event.method === 'session.create'), false);

  const holding = await fixture(t, 'hold-inference');
  const delivery = new AbortController();
  const iterator = holding.service.streamText({ ...input, signal: delivery.signal });
  assert.equal((await iterator.next()).value.text, 'fixture ');
  delivery.abort();
  await assert.rejects(iterator.next(), { name: 'AbortError' });
  for (const workspace of holding.workspaces) await assert.rejects(access(workspace), { code: 'ENOENT' });
});

test('GitHub Copilot does not surface upstream error detail and rejects dynamic model or issuer config', { timeout: 15000 }, async t => {
  const testRuntime = await fixture(t, 'inference-error');
  await assert.rejects(readAll(testRuntime.service.streamText(input)), { message: 'PAIR_COPILOT_INFERENCE_FAILED' });
  const profileDirectory = await mkdtemp(join(tmpdir(), 'pair-copilot-empty-config-'));
  t.after(() => rm(profileDirectory, { recursive: true, force: true }));
  for (const invalid of [{ model: 'auto' }, { githubHost: 'https://approved-fixture.ghe.com.example.invalid' }, { expectedGitHubLogin: '' }]) {
    assert.throws(() => createGitHubCopilotAdapter({ profileDirectory, ...config, ...invalid }), /CONFIG_INVALID/);
  }
});
