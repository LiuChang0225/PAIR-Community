import { readFileSync, realpathSync, statSync } from 'node:fs';
import { mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { isAbsolute, join } from 'node:path';
import { CopilotClient, RuntimeConnection } from '@microsoft/copilot-sdk';
import { bindGitHubCopilot, cliVersion } from './github-copilot-native.mjs';

const sdkPackage = new URL('../package.json', import.meta.resolve('@microsoft/copilot-sdk'));
const inheritedEnvironment = [
  'PATH', 'HOME', 'USERPROFILE', 'SystemRoot', 'WINDIR', 'APPDATA', 'LOCALAPPDATA',
  'TMPDIR', 'TMP', 'TEMP', 'LANG', 'LC_ALL', 'SSL_CERT_FILE', 'SSL_CERT_DIR',
  'HTTPS_PROXY', 'HTTP_PROXY', 'NO_PROXY', 'https_proxy', 'http_proxy', 'no_proxy',
];

export function createGitHubCopilotAdapter({ profileDirectory, githubHost, expectedGitHubLogin, model } = {}) {
  const sdk = JSON.parse(readFileSync(sdkPackage, 'utf8'));
  if (sdk.version !== '2.0.4' || sdk.copilotCliVersion !== cliVersion) {
    throw new Error('PAIR_COPILOT_SDK_VERSION_UNSUPPORTED');
  }
  if (typeof profileDirectory !== 'string' || !isAbsolute(profileDirectory)) {
    throw new TypeError('PAIR_COPILOT_PROFILE_INVALID');
  }
  let profile;
  try {
    profile = realpathSync(profileDirectory);
    if (!statSync(profile).isDirectory()) throw new Error();
  } catch {
    throw new TypeError('PAIR_COPILOT_PROFILE_INVALID');
  }

  return bindGitHubCopilot({ githubHost, expectedGitHubLogin, model }, async () => {
    const workspace = await mkdtemp(join(tmpdir(), 'pair-copilot-text-'));
    try {
      // The SDK resolves its own bundled executable. A clean child environment
      // leaves GitHub CLI tokens, BYOK settings and SDK overrides out.
      const env = Object.fromEntries(inheritedEnvironment.map(key => [key, process.env[key]]));
      Object.assign(env, { GH_CONFIG_DIR: workspace, DO_NOT_TRACK: '1', OTEL_SDK_DISABLED: 'true' });
      const client = new CopilotClient({
        runtime: RuntimeConnection.forSpawnedStdio({ env, baseDirectory: profile, workingDirectory: workspace }),
        // Empty mode disables the OS keychain, which the official login can use.
        // The adapter explicitly disables coding features in the text session.
        mode: 'coding-agent',
        github: { useLoggedInUser: true },
        observability: { logLevel: 'none' },
      });
      return {
        client, workspace,
        async close() {
          try {
            await client.forceStop();
          } finally {
            await rm(workspace, { recursive: true, force: true });
          }
        },
      };
    } catch (error) {
      await rm(workspace, { recursive: true, force: true });
      throw error;
    }
  });
}
