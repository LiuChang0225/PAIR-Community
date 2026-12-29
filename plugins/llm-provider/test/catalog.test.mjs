import assert from 'node:assert/strict';
import test from 'node:test';
import { Context } from 'cordis';
import { listPlatforms, pairLlmProvider, piAiDependencyReady, resolvePlatform } from '../src/index.mjs';

test('only the four approved platforms are exposed; upstream catalog cannot enlarge it', () => {
  assert.equal(piAiDependencyReady(), true);
  assert.deepEqual(listPlatforms().map(row => row.id), [
    'github-copilot', 'azure-openai', 'qwen-bailian', 'opencode-go',
  ]);
  assert.throws(() => listPlatforms().push({ id: 'codex' }), TypeError);
  assert.throws(() => { listPlatforms()[0].path = 'other'; }, TypeError);
  for (const id of ['openai', 'codex', 'deepseek', 'https://example.com', '__proto__', null]) {
    assert.throws(() => resolvePlatform(id), /PAIR_PROVIDER_NOT_SUPPORTED/);
  }
});

test('native account and company SSO remain separate from model transport', () => {
  assert.deepEqual(listPlatforms().map(({ id, auth, path }) => [id, auth, path]), [
    ['github-copilot', 'copilot-native', 'copilot-native'],
    ['azure-openai', 'entra-company-sso', 'copilot-sdk-deployment'],
    ['qwen-bailian', 'bailian-api-key', 'copilot-sdk-managed-transport'],
    ['opencode-go', 'opencode-go-credential', 'copilot-sdk-managed-transport'],
  ]);
});

test('real Cordis applies and releases the same four-entry registration exactly once', async () => {
  const ctx = new Context();
  const active = new Set();
  let disposed = 0;
  const fiber = await ctx.plugin(pairLlmProvider, {
    register(api) {
      assert.equal(api.contractVersion, 1);
      assert.equal(api.resolvePlatform('azure-openai').auth, 'entra-company-sso');
      active.add(api);
      return () => { assert.equal(active.delete(api), true); disposed++; };
    },
  });
  assert.equal(active.size, 1);
  await fiber.dispose();
  assert.equal(active.size, 0);
  assert.equal(disposed, 1);
});
