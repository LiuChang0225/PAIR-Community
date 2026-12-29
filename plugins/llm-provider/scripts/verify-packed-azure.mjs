import { execFileSync } from 'node:child_process';
import { copyFile, mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';

import { installPackedProvider, packProvider } from './lib/packed-consumer.mjs';
const root = fileURLToPath(new URL('..', import.meta.url));
const scratch = await mkdtemp(join(tmpdir(), 'pair-packed-azure-'));
const consumer = join(scratch, 'consumer');

try {
  await installPackedProvider({ source: root, consumer, archive: packProvider(root, scratch),
    name: 'pair-packed-azure-test' });
  await copyFile(join(root, 'test/azure-openai-stream.test.mjs'), join(consumer, 'azure-openai-stream.test.mjs'));
  execFileSync(process.execPath, ['--input-type=module', '-e', `
    import assert from 'node:assert/strict';
    import { existsSync } from 'node:fs';
    import { piAiDependencyReady } from '@pair/llm-provider';
    assert.match(import.meta.resolve('@pair/llm-provider/azure-openai'), /node_modules\\/@pair\\/llm-provider\\/src\\/azure-openai\\.mjs$/);
    assert.equal(piAiDependencyReady(), true);
    assert.equal(existsSync('node_modules/pairnew'), false);
    assert.equal(existsSync('node_modules/cordis'), false);
    assert.equal(existsSync('node_modules/@microsoft/copilot-sdk'), false);
  `], { cwd: consumer, stdio: 'inherit' });
  execFileSync(process.execPath, ['--test', 'azure-openai-stream.test.mjs'], { cwd: consumer, stdio: 'inherit' });
} finally {
  await rm(scratch, { recursive: true, force: true });
}
