import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { resolve } from 'node:path';
import { pathToFileURL } from 'node:url';

const [stage, ...extra] = process.argv.slice(2);
assert.ok(stage && !extra.length, 'Usage: node check-provider-diagnostics.mjs INSTALLED_CANDIDATE_STAGE');
const fromStage = createRequire(resolve(stage, 'package.json'));
const load = suffix => import(pathToFileURL(fromStage.resolve('@pair/llm-provider' + suffix)));
const [
  { createProviderService, ProviderNotReadyError }, { startProviderHttpServer },
  { createAzureOpenAIAdapter }, { createBeijingBailianAdapter }, { createOpenCodeGoAdapter },
] = await Promise.all(['', '/http', '/azure-openai', '/bailian', '/opencode-go'].map(load));

const azure = 'azure-openai';
const bailian = 'qwen-bailian';
const go = 'opencode-go';
const model = { [azure]: 'fixture-deployment', [bailian]: 'qwen-fixture', [go]: 'deepseek-v4.1-flash' };
const request = id => ({ platform: id, model: model[id], text: 'Synthetic readiness probe', sessionId: 'fixture-session' });
const spec = id => ({ id: model[id], contextWindow: 8192, maxTokens: 256 });
const keyPlatforms = [bailian, go];
let inferenceCalls = 0;
const transport = () => { inferenceCalls++; assert.fail('Unexpected inference call'); };
const missingAzure = createAzureOpenAIAdapter({
  tenantId: '12345678-abcd-4000-9000-0123456789ab',
  baseUrl: 'https://fixture.openai.azure.com/openai/v1',
  deployment: spec(azure),
  transport,
});
const makeKeys = read => ({
  [bailian]: createBeijingBailianAdapter({
    models: [spec(bailian)], getApiKey: options => read(bailian, options), transport,
  }),
  [go]: createOpenCodeGoAdapter({
    sessionNamespace: 'fixture-account', userAgent: 'fixture/1.0',
    getApiKey: options => read(go, options), transport,
  }),
});

const readiness = [];
let readKey = () => undefined;
const adapters = { [azure]: missingAzure, ...makeKeys(() => readKey()) };
const service = createProviderService(adapters);
const host = await startProviderHttpServer({
  authenticate: ({ token }) => token === 'synthetic-caller' ? { subject: 'fixture' } : null,
  authorize: ({ platform, model: selected }) => selected === model[platform] ? adapters[platform] : null,
});
try {
  const cases = [
    [azure, 'signin-required'], [bailian, 'signin-required'], [bailian, 'unreachable'],
    [go, 'signin-required'], [go, 'unreachable'],
  ];
  for (const [platform, expected] of cases) {
    readKey = () => {
      if (expected === 'unreachable') throw new Error('private store diagnostic fixture');
    };
    const directory = await service.listModels(platform);
    assert.deepEqual(directory, { id: platform, state: expected, models: [] });
    await assert.rejects(service.streamText(request(platform)).next(), error =>
      error instanceof ProviderNotReadyError && error.message === 'PAIR_PROVIDER_NOT_READY' && error.state === expected);
    const response = await fetch(host.origin + '/v1/text/stream', {
      method: 'POST',
      headers: { Authorization: 'Bearer synthetic-caller', 'Content-Type': 'application/json' },
      body: JSON.stringify(request(platform)),
    });
    assert.equal(response.status, 502);
    const body = await response.json();
    assert.deepEqual(body, { error: 'provider_failed', state: expected });
    readiness.push({ platform, directory: directory.state, models: directory.models.length,
      node: 'PAIR_PROVIDER_NOT_READY', http: { status: response.status, ...body } });
  }
} finally {
  await host.close();
}

const cancellation = [];
for (const platform of keyPlatforms) {
  for (const phase of ['preflight', 'dispatch']) {
    const other = keyPlatforms.find(id => id !== platform);
    const started = Promise.withResolvers();
    const read = Promise.withResolvers();
    const caller = new AbortController();
    const reason = new Error('synthetic caller cancelled');
    let count = 0;
    const instance = createProviderService(makeKeys((id, { signal }) => {
      if (id !== platform || (++count === 1 && phase === 'dispatch')) return 'synthetic-key';
      started.resolve(signal);
      return read.promise;
    }));
    const failure = assert.rejects(instance.streamText({ ...request(platform), signal: caller.signal }).next(),
      error => error === reason);
    let deadline;
    try {
      const timeout = new Promise((_, reject) => {
        deadline = setTimeout(() => reject(new Error('Provider did not cancel within the fixture deadline')), 3000);
      });
      const signal = await Promise.race([started.promise, timeout]);
      caller.abort(reason);
      assert.equal(signal.reason, reason);
      await Promise.race([failure, timeout]);
      const { state } = await instance.status(other);
      assert.equal(state, 'ready');
      cancellation.push({ platform, phase, originalReason: true, finishedWhileStorePending: true, otherRoute: state });
    } finally {
      clearTimeout(deadline);
      read.resolve('synthetic-late-key');
    }
  }
}
assert.equal(inferenceCalls, 0);
console.log(JSON.stringify({ readiness, cancellation, inferenceCalls }, null, 2));
