import { execFileSync } from 'node:child_process';
import { copyFile, mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';

import { installPackedProvider, packProvider } from './lib/packed-consumer.mjs';
const root = fileURLToPath(new URL('..', import.meta.url));
const scratch = await mkdtemp(join(tmpdir(), 'pair-packed-http-'));
const consumer = join(scratch, 'consumer');

try {
  await installPackedProvider({ source: root, consumer, archive: packProvider(root, scratch),
    name: 'pair-packed-http-test' });
  await copyFile(join(root, 'test/http-stream.test.mjs'), join(consumer, 'http-stream.test.mjs'));
  await copyFile(join(root, 'examples/node-host/host.test.mjs'), join(consumer, 'node-host.test.mjs'));
  await copyFile(join(root, 'test/bailian-stream.test.mjs'), join(consumer, 'bailian-stream.test.mjs'));
  execFileSync(process.execPath, ['--input-type=module', '-e', `
    import assert from 'node:assert/strict';
    import { existsSync } from 'node:fs';
    import { startProviderHttpServer } from '@pair/llm-provider/http';
    assert.match(import.meta.resolve('@pair/llm-provider/http'), /node_modules\\/@pair\\/llm-provider\\/src\\/http\\.mjs$/);
    assert.equal(typeof startProviderHttpServer, 'function');
    for (const dependency of ['pairnew', 'cordis', '@microsoft/copilot-sdk']) {
      assert.equal(existsSync('node_modules/' + dependency), false);
    }
  `], { cwd: consumer, stdio: 'inherit' });
  execFileSync(process.execPath, ['--test', 'http-stream.test.mjs', 'node-host.test.mjs', 'bailian-stream.test.mjs'], { cwd: consumer, stdio: 'inherit' });
  if (process.argv.includes('--curl')) {
    execFileSync(process.execPath, ['--input-type=module', '-e', `
      import assert from 'node:assert/strict';
      import { execFile } from 'node:child_process';
      import { promisify } from 'node:util';
      import { startProviderHttpServer } from '@pair/llm-provider/http';
      const server = await startProviderHttpServer({
        authenticate: ({ token }) => token === 'curl-fixture-caller' ? { subject: 'curl-fixture' } : null,
        authorize: ({ principal, platform, model }) => {
          if (principal.subject !== 'curl-fixture' || platform !== 'qwen-bailian' || model !== 'curl-fixture-model') return;
          return {
            status: async () => 'ready',
            listModels: async () => [{ id: model }],
            async *streamText({ text }) {
              assert.equal(text, 'A synthetic curl question.');
              yield { type: 'text-delta', text: 'curl fixture reply' };
              yield { type: 'done', reason: 'stop' };
            },
          };
        },
      });
      const run = promisify(execFile);
      const args = ['--silent', '--show-error', '--noproxy', '*', '--max-time', '5', '--no-buffer',
        '--header', 'Content-Type: application/json',
        '--data', JSON.stringify({ platform: 'qwen-bailian', model: 'curl-fixture-model', text: 'A synthetic curl question.' }),
        '--write-out', '\\n%{http_code}', server.origin + '/v1/text/stream'];
      try {
        const rejected = await run('curl', args);
        assert.equal(rejected.stdout, '{"error":"unauthenticated"}\\n401');
        const allowed = await run('curl', ['--header', 'Authorization: Bearer curl-fixture-caller', ...args]);
        assert.match(allowed.stdout, /event: text-delta\\ndata: .*curl fixture reply/);
        assert.match(allowed.stdout, /event: done\\ndata: .*"reason":"stop"/);
        assert.match(allowed.stdout, /\\n200$/);
        console.log('Packed HTTP curl smoke passed: anonymous 401, authenticated 200 SSE with done.');
      } finally {
        await server.close();
      }
    `], { cwd: consumer, stdio: 'inherit' });
  }
} finally {
  await rm(scratch, { recursive: true, force: true });
}
