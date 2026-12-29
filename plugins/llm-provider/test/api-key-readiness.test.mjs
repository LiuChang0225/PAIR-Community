import assert from 'node:assert/strict';
import { mkdtemp, readFile, rm, unlink, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import test from 'node:test';
import { Context } from 'cordis';
import { createProviderService, ProviderNotReadyError } from '@pair/llm-provider';
import { createBeijingBailianAdapter } from '@pair/llm-provider/bailian';
import { pairLlmProvider } from '@pair/llm-provider/cordis';
import { createOpenCodeGoAdapter } from '@pair/llm-provider/opencode-go';

const go = 'opencode-go';
const bailian = 'qwen-bailian';
const modelNames = { [go]: 'deepseek-v4.1-flash', [bailian]: 'qwen-fixture' };

function serviceFor(getApiKey) {
  const transport = () => assert.fail('A readiness check or denied stream must not contact upstream');
  return createProviderService({
    [go]: createOpenCodeGoAdapter({
      getApiKey: getApiKey(go), transport, sessionNamespace: 'fixture', userAgent: 'fixture/1.0',
    }),
    [bailian]: createBeijingBailianAdapter({
      getApiKey: getApiKey(bailian), transport,
      models: [{ id: modelNames[bailian], contextWindow: 8192, maxTokens: 256 }],
    }),
  });
}

async function cordisService(service) {
  let registered;
  const fiber = await new Context().plugin(pairLlmProvider, {
    service,
    register(api) {
      registered = api;
      return () => { registered = undefined; };
    },
  });
  assert.equal(registered, service);
  return { get service() { return registered; }, dispose: () => fiber.dispose() };
}

test('the direct and Cordis services distinguish cleared credentials from a temporarily unreadable store', async t => {
  const root = await mkdtemp(join(tmpdir(), 'provider-credentials-'));
  t.after(() => rm(root, { recursive: true, force: true }));
  const unavailable = new Set();
  const getApiKey = id => async ({ signal }) => {
    if (unavailable.has(id)) throw new Error('private store diagnostic fixture');
    try {
      return await readFile(join(root, id), { encoding: 'utf8', signal });
    } catch (error) {
      if (error.code !== 'ENOENT') throw error;
    }
  };
  const initial = serviceFor(getApiKey);
  let cordis = await cordisService(initial);
  t.after(() => cordis.dispose());

  async function assertState(id, expected) {
    for (const service of [direct, cordis.service]) {
      assert.deepEqual(await service.status(id), { id, state: expected });
      const { models } = await service.listModels(id);
      assert.deepEqual(models.map(model => model.id), expected === 'ready' ? [modelNames[id]] : []);
    }
  }
  let direct = initial;
  await assertState(go, 'signin-required');
  await assertState(bailian, 'signin-required');
  for (const id of [go, bailian]) await writeFile(join(root, id), 'synthetic-' + id, { mode: 0o600 });
  await assertState(go, 'ready');
  await assertState(bailian, 'ready');
  for (const [affected, other] of [[go, bailian], [bailian, go]]) {
    unavailable.add(affected);
    await assertState(affected, 'unreachable');
    await assertState(other, 'ready');
    unavailable.delete(affected);
    await assertState(affected, 'ready');

    await unlink(join(root, affected));
    await assertState(affected, 'signin-required');
    const retired = cordis;
    await retired.dispose();
    assert.equal(retired.service, undefined);
    direct = serviceFor(getApiKey);
    cordis = await cordisService(direct);
    await assertState(affected, 'signin-required');
    await assertState(other, 'ready');
    await writeFile(join(root, affected), 'synthetic-restored-' + affected, { mode: 0o600 });
    await assertState(affected, 'ready');
  }
  await assertState('github-copilot', 'unconfigured');
  await assertState('azure-openai', 'unconfigured');
  assert.equal(cordis.service.resolvePlatform('github-copilot').auth, 'copilot-native');
  assert.equal(cordis.service.resolvePlatform('azure-openai').auth, 'entra-company-sso');
});

test('a key that is cleared or unavailable after preflight stops on the original route', async () => {
  for (const id of [go, bailian]) {
    for (const state of ['signin-required', 'unreachable']) {
      let reads = 0;
      const service = serviceFor(() => async () => {
        if (++reads === 1) return 'synthetic-before-change';
        if (state === 'unreachable') throw new Error('private store diagnostic fixture');
      });
      await assert.rejects(service.streamText({
        platform: id, model: modelNames[id], text: 'Synthetic input', sessionId: 'fixture-session',
      }).next(), error => error instanceof ProviderNotReadyError &&
        error.state === state && error.message === 'PAIR_PROVIDER_NOT_READY' && !Object.hasOwn(error, 'cause'));
      assert.equal(reads, 2);
    }
  }
});

for (const id of [go, bailian]) {
  for (const stage of ['preflight', 'dispatch']) {
    test(`${id} cancels a pending key read during ${stage}`, { timeout: 5000 }, async () => {
      const started = Promise.withResolvers();
      const pending = Promise.withResolvers();
      const stop = new AbortController();
      const reason = new Error('synthetic caller cancelled');
      let reads = 0;
      const service = serviceFor(route => ({ signal }) => {
        if (route !== id || (++reads === 1 && stage === 'dispatch')) return 'synthetic-ready';
        started.resolve(signal);
        return pending.promise;
      });
      const other = id === go ? bailian : go;
      const result = service.streamText({
        platform: id, model: modelNames[id], text: 'Synthetic input', sessionId: 'fixture-session', signal: stop.signal,
      }).next();
      const cancellation = assert.rejects(result, error => error === reason);
      const signal = await started.promise;
      try {
        stop.abort(reason);
        assert.equal(signal.reason, reason);
        assert.deepEqual(await service.status(other), { id: other, state: 'ready' });
        await Promise.race([cancellation, new Promise((_, reject) => {
          setTimeout(() => reject(new Error('Cancellation waited for the credential store')), 500).unref();
        })]);
      } finally {
        pending.resolve('synthetic-late-key');
      }
    });
  }
}
