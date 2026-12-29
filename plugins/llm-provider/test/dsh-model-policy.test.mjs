import assert from 'node:assert/strict';
import { test } from 'node:test';
import { isPairModelProvider, selectPairModelProfiles } from '../src/dsh-model-policy.mjs';

test('DSH profile projection keeps exactly the four PAIR routes', () => {
  const allowed = ['github-copilot', 'azure-openai', 'qwen-bailian', 'opencode-go'];
  const settings = Object.fromEntries([...allowed, 'deepseek', 'custom-gateway', '__proto__'].map(id => [id, {}]));
  assert.deepEqual(Object.keys(selectPairModelProfiles(settings)), allowed);
  assert.equal(isPairModelProvider('constructor'), false);
  assert.equal(isPairModelProvider('toString'), false);
  assert.equal(isPairModelProvider('azure-openai-responses'), false);
});

test('DSH retains ownership of native fields, sessions, and model capabilities', () => {
  const profile = Object.freeze({ apiKeyEnv: 'OPENCODE_API_KEY', models: [{ id: 'example', input: ['text', 'image'] }] });
  const stored = Object.freeze({ 'opencode-go': profile, ignored: Object.freeze({}) });
  assert.strictEqual(selectPairModelProfiles(stored)['opencode-go'], profile);
  assert.deepEqual(Object.keys(stored), ['opencode-go', 'ignored']);
  assert.deepEqual(selectPairModelProfiles({}), {});
});
