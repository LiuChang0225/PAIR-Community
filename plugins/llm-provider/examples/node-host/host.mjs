import { createHash, timingSafeEqual } from 'node:crypto';
import { pathToFileURL } from 'node:url';
import { createBeijingBailianAdapter } from '@pair/llm-provider/bailian';
import { startProviderHttpServer } from '@pair/llm-provider/http';

const platform = 'qwen-bailian';
const model = 'qwen3.8-flash';
const localToken = /^[a-f0-9]{64}$/;
const digest = token => createHash('sha256').update(token).digest();

export async function startLocalBailianHost({
  callerSubject, callerToken, getApiKey, baseUrl, port, transport,
}) {
  if (typeof callerSubject !== 'string' || !/^[A-Za-z0-9._-]{1,128}$/.test(callerSubject) ||
      typeof callerToken !== 'string' || !localToken.test(callerToken)) {
    throw new TypeError('LOCAL_APP_CALLER_CONFIG_INVALID');
  }
  const caller = Object.freeze({ subject: callerSubject });
  const tokenDigest = digest(callerToken);
  const adapter = createBeijingBailianAdapter({
    baseUrl, getApiKey, transport,
    models: [{ id: model, contextWindow: 1_000_000, maxTokens: 131_072 }],
  });

  return startProviderHttpServer({
    port,
    authenticate({ token, signal }) {
      signal.throwIfAborted();
      return localToken.test(token) && timingSafeEqual(tokenDigest, digest(token)) ? caller : null;
    },
    authorize({ principal, platform: requestedPlatform, model: requestedModel, signal }) {
      signal.throwIfAborted();
      return principal.subject === caller.subject && requestedPlatform === platform && requestedModel === model
        ? adapter : null;
    },
  });
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  try {
    const {
      PAIR_CALLER_SUBJECT: callerSubject, PAIR_CALLER_TOKEN: callerToken,
      PAIR_BAILIAN_API_KEY: upstreamKey, PAIR_BAILIAN_BASE_URL: baseUrl,
    } = process.env;
    if (!upstreamKey?.trim() || upstreamKey === callerToken) throw new Error('LOCAL_APP_UPSTREAM_CONFIG_INVALID');
    const host = await startLocalBailianHost({ callerSubject, callerToken, baseUrl, getApiKey: () => upstreamKey });
    console.log(host.origin);
    const stop = () => void host.close().catch(() => {
      console.error('The local Provider host could not close cleanly.');
      process.exitCode = 1;
    });
    process.once('SIGINT', stop);
    process.once('SIGTERM', stop);
  } catch {
    console.error('Set the local caller identity and the approved Bailian host credential.');
    process.exitCode = 1;
  }
}
