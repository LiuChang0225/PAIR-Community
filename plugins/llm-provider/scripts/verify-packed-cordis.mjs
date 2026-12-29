import { execFileSync } from 'node:child_process';
import { copyFile, mkdir, mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { installPackedProvider, packProvider } from './lib/packed-consumer.mjs';

const root = fileURLToPath(new URL('..', import.meta.url));
const scratch = await mkdtemp(join(tmpdir(), 'pair-packed-cordis-'));
const consumer = join(scratch, 'consumer');
try {
  await installPackedProvider({ source: root, consumer, archive: packProvider(root, scratch),
    name: 'pair-packed-cordis-test', extraDependencies: ['cordis', '@microsoft/copilot-sdk'] });
  execFileSync(process.execPath, ['--input-type=module', '-e', `
    import assert from 'node:assert/strict';
    import { Context } from 'cordis';
    import { listPlatforms } from '@pair/llm-provider';
    import { pairLlmProvider } from '@pair/llm-provider/cordis';
    assert.match(import.meta.resolve('@pair/llm-provider/cordis'), /node_modules\\/@pair\\/llm-provider\\/src\\/cordis\\.mjs$/);
    let active;
    const fiber = await new Context().plugin(pairLlmProvider, {
      register(service) { active = service; return () => { active = undefined; }; },
    });
    assert.deepEqual(active.listPlatforms(), listPlatforms());
    assert.deepEqual(active.listPlatforms().map(row => row.id), ['github-copilot','azure-openai','qwen-bailian','opencode-go']);
    await fiber.dispose();
    assert.equal(active, undefined);
  `], { cwd: consumer, stdio: 'inherit' });
  const tests = ['test/opencode-go-stream.test.mjs', 'test/api-key-readiness.test.mjs', 'test/provider-lifecycle.test.mjs'];
  for (const directory of ['test', 'fixtures']) await mkdir(join(consumer, directory));
  for (const file of [...tests, 'fixtures/copilot-rpc-peer.mjs', 'fixtures/copilot-test-runtime.mjs']) {
    await copyFile(join(root, file), join(consumer, file));
  }
  execFileSync(process.execPath, ['--test', ...tests], { cwd: consumer, stdio: 'inherit' });
} finally {
  await rm(scratch, { recursive: true, force: true });
}
