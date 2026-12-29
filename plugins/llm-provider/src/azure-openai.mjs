import { piChatContext, chatDeltas } from './pi-chat.mjs';
import { stream } from '@earendil-works/pi-ai/api/openai-responses';

const scope = 'https://ai.azure.com/.default';
const tenantIdPattern = /^[a-f0-9]{8}-(?:[a-f0-9]{4}-){3}[a-f0-9]{12}$/i;
const resourceUrl = /^https:\/\/[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?\.openai\.azure\.com\/openai\/v1\/?$/;
const deploymentId = /^[A-Za-z0-9][A-Za-z0-9_.-]{0,127}$/;
const transportReference = 'pair-host-owned-entra-token';

async function accessToken(getToken, tenantId, signal) {
  signal?.throwIfAborted();
  if (!getToken) return;
  let unsubscribe;
  try {
    const pending = getToken(scope, { tenantId, abortSignal: signal });
    // Do not wait for a credential that is still settling after cancellation.
    const cancelled = signal && new Promise((_, reject) => {
      const abort = () => reject(signal.reason);
      signal.addEventListener('abort', abort, { once: true });
      unsubscribe = () => signal.removeEventListener('abort', abort);
      if (signal.aborted) abort();
    });
    const result = cancelled ? await Promise.race([pending, cancelled]) : await pending;
    signal?.throwIfAborted();
    const token = result?.token;
    if (typeof token === 'string' && token.length <= 32_768 && /^[A-Za-z0-9._~+/-]+=*$/.test(token) &&
        Number.isFinite(result.expiresOnTimestamp) && result.expiresOnTimestamp > Date.now()) return token;
  } catch {
    signal?.throwIfAborted();
  } finally {
    unsubscribe?.();
  }
}

// This factory is configured by the authenticated Node host. The host attests
// the credential's tenant and controls the Azure resource and deployment.
export function createAzureOpenAIAdapter({
  tenantId, baseUrl, deployment, identity, transport = globalThis.fetch,
} = {}) {
  if (typeof tenantId !== 'string' || !tenantIdPattern.test(tenantId) ||
      typeof baseUrl !== 'string' || !resourceUrl.test(baseUrl) || typeof transport !== 'function') {
    throw new TypeError('PAIR_AZURE_CONFIG_INVALID');
  }
  tenantId = tenantId.toLowerCase();
  const { id, label, contextWindow, maxTokens, images = false, tools = false } = deployment ?? {};
  if (typeof id !== 'string' || !deploymentId.test(id) ||
      !Number.isSafeInteger(contextWindow) || !Number.isSafeInteger(maxTokens) ||
      maxTokens < 16 || contextWindow <= maxTokens || typeof images !== 'boolean' || typeof tools !== 'boolean') throw new TypeError('PAIR_AZURE_DEPLOYMENT_INVALID');
  if (identity != null && (typeof identity.tenantId !== 'string' ||
      identity.tenantId.toLowerCase() !== tenantId || typeof identity.credential?.getToken !== 'function')) {
    throw new TypeError('PAIR_AZURE_IDENTITY_INVALID');
  }

  const getToken = identity?.credential.getToken.bind(identity.credential);
  const base = baseUrl.replace(/\/$/, '');
  const endpoint = base + '/responses';
  const name = typeof label === 'string' && label.trim() ? label : id;
  const spec = {
    id, name, api: 'openai-responses', provider: 'azure-openai', baseUrl: base,
    input: ['text'], reasoning: false, contextWindow, maxTokens,
    cost: { input: 0, output: 0, cacheRead: 0, cacheWrite: 0 },
  };

  async function* azureEvents(active,context,signal,{chat,tokenLimit}={}) {
    const lifetime = new AbortController();
    const requestSignal = signal ? AbortSignal.any([signal, lifetime.signal]) : lifetime.signal;
    try {
      const token = await accessToken(getToken, tenantId, requestSignal);
      if (!token) throw new Error('PAIR_PROVIDER_NOT_READY');
      async function azureFetch(url, init) {
        requestSignal.throwIfAborted();
        if (String(url) !== endpoint || init?.method !== 'POST' || typeof init.body !== 'string') {
          throw new Error('PAIR_AZURE_ENDPOINT_REJECTED');
        }
        const body = JSON.parse(init.body);
        if (body.model !== id || body.stream !== true || body.store !== false ||
            (body.tools !== undefined && (!chat?.tools.length || !Array.isArray(body.tools) ||
              body.tools.some(t=>t.type!=='function' || !chat.tools.some(a=>a.name===t.name)))) || body.previous_response_id !== undefined) {
          throw new Error('PAIR_AZURE_REQUEST_REJECTED');
        }
        let response;
        try {
          response = await transport(endpoint, {
            method: 'POST', redirect: 'error', signal: init.signal ?? requestSignal,
            headers: {
              Authorization: 'Bearer ' + token,
              'Content-Type': 'application/json',
              Accept: 'text/event-stream',
            },
            body: init.body,
          });
        } catch {
          requestSignal.throwIfAborted();
          throw new Error('PAIR_AZURE_INFERENCE_FAILED');
        }
        if (response.redirected || !response.ok) {
          await response.body?.cancel().catch(() => {});
          throw new Error('PAIR_AZURE_INFERENCE_FAILED');
        }
        return response;
      }
      // Pi-AI handles v1 Responses serialization and SSE. Only our fetch
      // adapter receives the Entra bearer, and only on the validated route.
      const events = stream(active, context, {
        apiKey: transportReference, signal: requestSignal, fetch: azureFetch,
        maxTokens:Math.min(tokenLimit ?? maxTokens,maxTokens), maxRetries: 0, cacheRetention: 'none',
      });
      if(chat){yield* chatDeltas(events,chat,requestSignal);return;}
      for await (const event of events) {
        requestSignal.throwIfAborted();
        if (event.type === 'text_delta') yield { type: 'text-delta', text: event.delta };
        else if (event.type === 'error') throw new Error('PAIR_AZURE_INFERENCE_FAILED');
        else if (event.type === 'done') {
          if (event.reason !== 'stop' && event.reason !== 'length') throw new Error('PAIR_AZURE_INFERENCE_FAILED');
          yield { type: 'done', reason: event.reason };
        }
      }
    } finally {
      lifetime.abort();
    }
  }

  return Object.freeze({
    async status({ signal } = {}) {
      return await accessToken(getToken, tenantId, signal) ? 'ready' : 'signin-required';
    },
    async listModels() {
      return [{ id, label: name }];
    },
    async *streamChat(chat) {
      if (chat.model !== id) throw new RangeError('PAIR_PROVIDER_MODEL_NOT_ALLOWED');
      const active = images ? {...spec,input:['text','image']} : spec;
      const context = piChatContext(active,chat,{images,tools});
      yield* azureEvents(active,context,chat.signal,{chat,tokenLimit:chat.maxTokens});
    },
    async *streamText({ model, text, signal }) {
      if (model !== id) throw new RangeError('PAIR_PROVIDER_MODEL_NOT_ALLOWED');
      if (typeof text !== 'string' || !text.trim()) throw new TypeError('PAIR_PROVIDER_REQUEST_INVALID');
      yield* azureEvents(spec,{messages:[{role:'user',content:text,timestamp:Date.now()}]},signal);
    },
  });
}
