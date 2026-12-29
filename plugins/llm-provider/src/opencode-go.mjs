import { discoverGoModels } from './model-discovery.mjs';
import { piChatContext, chatDeltas } from './pi-chat.mjs';
import { createHash } from 'node:crypto';
import { stream } from '@earendil-works/pi-ai/api/openai-completions';
import { ProviderNotReadyError, readApiKey } from './provider-readiness.mjs';

const baseUrl = 'https://opencode.ai/inference/go/openai/v1';
const endpoint = baseUrl + '/chat/completions';
const approved = new Map([['deepseek-v4.1-flash', Object.freeze({
  id: 'deepseek-v4.1-flash', name: 'DeepSeek V4.1 Flash', provider: 'opencode-go',
  api: 'openai-completions', baseUrl, input: ['text'], reasoning: false,
  contextWindow: 1_000_000, maxTokens: 4096,
  cost: { input: 0, output: 0, cacheRead: 0, cacheWrite: 0 },
  compat: { supportsStore: false, supportsDeveloperRole: false },
})]]);
const opaque = value => typeof value === 'string' && /^[A-Za-z0-9_-]{1,128}$/.test(value);
const usableKey = key => typeof key === 'string' && key.length > 0 && key.length <= 8192 && !/\s|\0/.test(key);

// The application owns one adapter and an approved credential source per
// account. Use a stable namespace for that account's conversations.
export function createOpenCodeGoAdapter({
  getApiKey, sessionNamespace, userAgent, models = [...approved.keys()], transport = globalThis.fetch, images = false, tools = false,
}) {
  if (typeof getApiKey !== 'function' || typeof transport !== 'function' || !opaque(sessionNamespace) ||
      typeof userAgent !== 'string' || !/^[A-Za-z0-9][A-Za-z0-9_.-]{0,63}\/[A-Za-z0-9][A-Za-z0-9_.-]{0,31}$/.test(userAgent) ||
      !Array.isArray(models) || !models.length || new Set(models).size !== models.length ||
      models.some(id => !approved.has(id)) || typeof images !== 'boolean' || typeof tools !== 'boolean') throw new TypeError('PAIR_GO_CONFIG_INVALID');
  const catalog = new Map(models.map(id => [id, approved.get(id)]));
  const credential = signal => readApiKey(getApiKey, signal, usableKey);
  function fetchFor(sessionId) {
    const session = 'pair-' + createHash('sha256').update(sessionNamespace + ':' + sessionId).digest('hex');
    async function goFetch(url, init) {
      if (String(url) !== endpoint || init?.method !== 'POST') throw new Error('PAIR_GO_ENDPOINT_REJECTED');
      const headers = new Headers(init.headers);
      headers.set('User-Agent', userAgent);
      headers.set('x-opencode-session', session);
      return transport(url, { ...init, headers, redirect: 'error' });
    }
    return goFetch;
  }
  return Object.freeze({
    async *streamChat(chat) {
      const spec = catalog.get(chat.model);
      if (!spec) throw new RangeError('PAIR_PROVIDER_MODEL_NOT_ALLOWED');
      const active = images ? {...spec,input:['text','image']} : spec;
      const context = piChatContext(active, chat, {images,tools});
      const {state,key:apiKey} = await credential(chat.signal);
      if (state !== 'ready') throw new ProviderNotReadyError(state);
      const sessionId=chat.sessionId ?? crypto.randomUUID();
      yield* chatDeltas(stream(active,context,{apiKey,signal:chat.signal,fetch:fetchFor(sessionId),cacheRetention:'none',
        maxTokens:Math.min(chat.maxTokens ?? spec.maxTokens,spec.maxTokens)}),chat,chat.signal);
    },
    async status({ signal }) {
      return (await credential(signal)).state;
    },
    async discoverModels({scope='public-catalog',signal}={}) {
      if(!['public-catalog','authenticated-workspace'].includes(scope))throw Error('PAIR_DISCOVERY_SCOPE');
      const result=await discoverGoModels({transport,signal,...scope==='authenticated-workspace'?{getApiKey:async signal=>{
        const checked=await credential(signal);
        if(checked.state!=='ready')throw Error('PAIR_DISCOVERY_CREDENTIAL_REQUIRED');
        return checked.key;
      }}:{}});
      return Object.freeze({...result,models:Object.freeze(result.models.map(row=>Object.freeze({...row,
        routable:catalog.has(row.id)&&row.api==='openai-completions'&&row.baseURL===baseUrl})))});
    },
    async listModels() {
      return [...catalog.values()].map(({ id, name }) => ({ id, label: name }));
    },
    async *streamText({ model, text, sessionId, signal }) {
      if (!opaque(sessionId)) throw new TypeError('PAIR_GO_SESSION_REQUIRED');
      const spec = catalog.get(model);
      if (!spec) throw new RangeError('PAIR_PROVIDER_MODEL_NOT_ALLOWED');
      const { state, key: apiKey } = await credential(signal);
      if (state !== 'ready') throw new ProviderNotReadyError(state);
      for await (const event of stream(spec, {
        messages: [{ role: 'user', content: text, timestamp: Date.now() }],
      }, { apiKey, signal, fetch: fetchFor(sessionId), cacheRetention: 'none' })) {
        signal.throwIfAborted();
        if (event.type === 'text_delta') yield { type: 'text-delta', text: event.delta };
        else if (event.type === 'error') throw new Error('PAIR_GO_INFERENCE_FAILED');
        else if (event.type === 'done') yield { type: 'done', reason: event.reason };
      }
    },
  });
}
