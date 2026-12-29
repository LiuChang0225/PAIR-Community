import { execFileSync } from 'node:child_process';
import { copyFile, mkdir, mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';

import { installPackedProvider, packProvider } from './lib/packed-consumer.mjs';
const root = fileURLToPath(new URL('..', import.meta.url));
const scratch = await mkdtemp(join(tmpdir(), 'pair-packed-copilot-'));
const consumer = join(scratch, 'consumer');

try {
  await installPackedProvider({ source: root, consumer, archive: packProvider(root, scratch),
    name: 'pair-packed-copilot-test', extraDependencies: ['@microsoft/copilot-sdk'] });
  for (const file of ['test/github-copilot-stream.test.mjs', 'fixtures/copilot-rpc-peer.mjs', 'fixtures/copilot-test-runtime.mjs']) {
    await mkdir(join(consumer, file.split('/')[0]), { recursive: true });
    await copyFile(join(root, file), join(consumer, file));
  }
  execFileSync(process.execPath, ['--input-type=module', '-e', `
    import assert from 'node:assert/strict';
    import { existsSync } from 'node:fs';
    import { createGitHubCopilotAdapter } from '@pair/llm-provider/github-copilot';
    assert.match(import.meta.resolve('@pair/llm-provider/github-copilot'), /node_modules\\/@pair\\/llm-provider\\/src\\/github-copilot\\.mjs$/);
    assert.equal(typeof createGitHubCopilotAdapter, 'function');
    assert.equal(existsSync('node_modules/pairnew'), false);
    assert.equal(existsSync('node_modules/cordis'), false);
  `], { cwd: consumer, stdio: 'inherit' });
  execFileSync(process.execPath, ['--test', 'test/github-copilot-stream.test.mjs'], { cwd: consumer, stdio: 'inherit' });
} finally {
  await rm(scratch, { recursive: true, force: true });
}
