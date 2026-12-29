import { mkdtemp, readFile, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { CopilotClient, RuntimeConnection } from '@microsoft/copilot-sdk';
import { createProviderService } from '@pair/llm-provider';

// Exercise production admission and stream code through the real SDK. Only the
// stdio peer (native auth, catalog and generation responses) is synthetic.
const { bindGitHubCopilot } = await import(
  new URL('./github-copilot-native.mjs', import.meta.resolve('@pair/llm-provider/github-copilot'))
);
const peer = fileURLToPath(new URL('./copilot-rpc-peer.mjs', import.meta.url));
const platform = 'github-copilot';
export const copilotTestConfig = Object.freeze({
  model: 'fixture-native-model', expectedGitHubLogin: 'Approved-Fixture-User', githubHost: 'https://approved-fixture.ghe.com',
});

export async function createCopilotTestRuntime(t, scenario) {
  const scratch = await mkdtemp(join(tmpdir(), 'pair-copilot-test-'));
  t.after(() => rm(scratch, { recursive: true, force: true }));
  const traces = [];
  const workspaces = [];
  const adapter = bindGitHubCopilot(copilotTestConfig, async () => {
    const trace = join(scratch, 'peer-' + traces.length + '.jsonl');
    traces.push(trace);
    const workspace = await mkdtemp(join(scratch, 'turn-'));
    workspaces.push(workspace);
    const client = new CopilotClient({
      runtime: RuntimeConnection.forSpawnedStdio({
        path: process.execPath, args: [peer, JSON.stringify({ scenario, trace })],
        env: { HOME: scratch, PATH: process.env.PATH, DO_NOT_TRACK: '1' },
        baseDirectory: workspace, workingDirectory: workspace,
      }),
      mode: 'coding-agent', github: { useLoggedInUser: true }, observability: { logLevel: 'none' },
    });
    return {
      client, workspace,
      async close() {
        await client.forceStop();
        await rm(workspace, { recursive: true, force: true });
      },
    };
  });
  return {
    adapter, service: createProviderService({ [platform]: adapter }), workspaces,
    async records() {
      const contents = await Promise.all(traces.map(path => readFile(path, 'utf8').catch(error => {
        if (error.code !== 'ENOENT') throw error;
        return '';
      })));
      return contents.flatMap(text => text.trim().split('\n').filter(Boolean).map(line => JSON.parse(line)));
    },
  };
}
