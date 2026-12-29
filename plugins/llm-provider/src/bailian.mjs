import { discoverQwenModels } from './model-discovery.mjs';
import { piChatContext, chatDeltas } from './pi-chat.mjs';
import { stream } from '@earendil-works/pi-ai/api/openai-completions';
import { ProviderNotReadyError, readApiKey } from './provider-readiness.mjs';

const legacyBeijing = 'https://dashscope.aliyuncs.com/compatible-mode/v1';
const approvedBeijing = /^https:\/\/[a-z0-9-]+\.cn-beijing\.maas\.aliyuncs\.com\/compatible-mode\/v1$/;
const usableKey = key => typeof key === 'string' && key.trim().length > 0;

// Server-side deployment inputs. The model request cannot override endpoint,
// credential, catalog, region, headers, or fetch.
export function createBeijingBailianAdapter({
  baseUrl = legacyBeijing, getApiKey, models, transport = globalThis.fetch,
}) {
  if ((typeof baseUrl !== 'string' || (baseUrl !== legacyBeijing && !approvedBeijing.test(baseUrl))) ||
      typeof getApiKey !== 'function' || typeof transport !== 'function' ||
      !Array.isArray(models) || models.length === 0) throw new TypeError('PAIR_BAILIAN_CONFIG_INVALID');
  const catalog = new Map();
  for (const { id, label, contextWindow, maxTokens, images = false, tools = false } of models) {
    if (typeof id !== 'string' || !/^[a-zA-Z0-9][a-zA-Z0-9_.-]*$/.test(id) || catalog.has(id) ||
        !Number.isSafeInteger(contextWindow) || !Number.isSafeInteger(maxTokens) ||
        maxTokens < 1 || contextWindow <= maxTokens || typeof images !== 'boolean' || typeof tools !== 'boolean') throw new TypeError('PAIR_BAILIAN_MODEL_INVALID');
    catalog.set(id, {
      id, name: label || id, api: 'openai-completions', provider: 'qwen-bailian', baseUrl,
      input: images ? ['text','image'] : ['text'], pairTools:tools, reasoning: false, contextWindow, maxTokens,
      cost: { input: 0, output: 0, cacheRead: 0, cacheWrite: 0 },
      compat: { supportsStore: false, supportsDeveloperRole: false },
    });
  }
  const credential = signal => readApiKey(getApiKey, signal, usableKey);
  const destination = baseUrl + '/chat/completions';
  async function guardedFetch(url, init) {
    if (String(url) !== destination || init?.method !== 'POST') throw new Error('PAIR_BAILIAN_ENDPOINT_REJECTED');
    return transport(url, { ...init, redirect: 'error' });
  }
  return Object.freeze({
    async *streamChat(chat) {
      const modelSpec = catalog.get(chat.model);
      if (!modelSpec) throw new RangeError('PAIR_PROVIDER_MODEL_NOT_ALLOWED');
      const context = piChatContext(modelSpec, chat, {images:modelSpec.input.includes('image'), tools:modelSpec.pairTools});
      const {state,key:apiKey} = await credential(chat.signal);
      if (state !== 'ready') throw new ProviderNotReadyError(state);
      yield* chatDeltas(stream(modelSpec,context,{apiKey,signal:chat.signal,fetch:guardedFetch,cacheRetention:'none',
        maxTokens:Math.min(chat.maxTokens ?? modelSpec.maxTokens,modelSpec.maxTokens)}),chat,chat.signal);
    },
    // A key and a scoped catalog are configured; only a request proves inference.
    async status({ signal }) {
      return (await credential(signal)).state;
    },
    async discoverModels({scope='authenticated-workspace',signal}={}) {
      if(scope!=='authenticated-workspace')throw Error('PAIR_DISCOVERY_SCOPE');
      const result=await discoverQwenModels({baseURL:baseUrl,storedBaseURL:baseUrl,transport,signal,getApiKey:async signal=>{
        const checked=await credential(signal);
        if(checked.state!=='ready')throw Error('PAIR_DISCOVERY_CREDENTIAL_REQUIRED');
        return checked.key;
      }});
      return Object.freeze({...result,models:Object.freeze(result.models.map(row=>Object.freeze({...row,routable:catalog.has(row.id)})))});
    },
    async listModels() {
      return [...catalog.values()].map(({ id, name }) => ({ id, label: name }));
    },
    async *streamText({ model, text, signal }) {
      const modelSpec = catalog.get(model);
      if (!modelSpec) throw new RangeError('PAIR_PROVIDER_MODEL_NOT_ALLOWED');
      const { state, key: apiKey } = await credential(signal);
      if (state !== 'ready') throw new ProviderNotReadyError(state);
      const events = stream(modelSpec, {
        messages: [{ role: 'user', content: text, timestamp: Date.now() }],
      }, { apiKey, signal, fetch: guardedFetch, cacheRetention: 'none' });
      for await (const event of events) {
        signal.throwIfAborted();
        if (event.type === 'text_delta') yield { type: 'text-delta', text: event.delta };
        else if (event.type === 'error') throw new Error('PAIR_BAILIAN_INFERENCE_FAILED');
        else if (event.type === 'done') yield { type: 'done', reason: event.reason };
      }
    },
  });
}
