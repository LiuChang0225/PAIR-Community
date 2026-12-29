import { randomUUID } from 'node:crypto';
import { ChatCapabilityError, ChatInputError, parseChatRequest } from './chat-messages.mjs';
import { PI_AI_VERSION, createProvider } from '@earendil-works/pi-ai';
import { ProviderNotReadyError } from './provider-readiness.mjs';
import {connectionTestPrompt,consumeConnectionStream,testProviderConnection,connectionResult} from './provider-connection-test.mjs';

export { ProviderNotReadyError };

const rows = [
  { id: 'github-copilot', label: 'GitHub Copilot', auth: 'copilot-native', path: 'copilot-native' },
  { id: 'azure-openai', label: 'Azure OpenAI', auth: 'entra-company-sso', path: 'copilot-sdk-deployment' },
  { id: 'qwen-bailian', label: '千问 AI 平台 / 百炼', auth: 'bailian-api-key', path: 'copilot-sdk-managed-transport' },
  { id: 'opencode-go', label: 'OpenCode Go', auth: 'opencode-go-credential', path: 'copilot-sdk-managed-transport' },
].map(Object.freeze);
const registry = new Map(rows.map(row => [row.id, row]));
const approvedRoutes = Object.freeze(rows);
export const contractVersion = 1;
export const listPlatforms = () => approvedRoutes;

// Identity provenance is supplied by the host, never by the browser. This
// catalog is not proof of account authorization or of a successful connection.
export function resolvePlatform(id) {
  if (typeof id !== 'string' || !registry.has(id)) throw new RangeError('PAIR_PROVIDER_NOT_SUPPORTED');
  return registry.get(id);
}

// Verify the pinned Pi-AI surface without registering upstream providers or
// consulting the network. Only the approved model transports may later use it.
export function piAiDependencyReady() {
  return PI_AI_VERSION === '1.12.0' && typeof createProvider === 'function';
}

// Adapter operations are injected by the same deployment that authenticates
// its callers. Missing adapters are never delegated to another platform.
export function createProviderService(adapters = {}) {
  const configured = new Map();
  for (const [id, adapter] of Object.entries(adapters)) {
    resolvePlatform(id);
    if (typeof adapter?.status !== 'function' || typeof adapter?.listModels !== 'function') {
      throw new TypeError('PAIR_PROVIDER_ADAPTER_INVALID');
    }
    configured.set(id, {
      status: adapter.status.bind(adapter), listModels: adapter.listModels.bind(adapter),
      discoverModels: typeof adapter.discoverModels === 'function' ? adapter.discoverModels.bind(adapter) : undefined,
      streamChat: typeof adapter.streamChat === 'function' ? adapter.streamChat.bind(adapter) : undefined,
      streamText: typeof adapter.streamText === 'function' ? adapter.streamText.bind(adapter) : undefined,
    });
  }
  async function status(id, options = {}) {
    resolvePlatform(id);
    options.signal?.throwIfAborted();
    const adapter = configured.get(id);
    if (!adapter) return { id, state: 'unconfigured' };
    const state = await adapter.status({ signal: options.signal });
    options.signal?.throwIfAborted();
    if (!['ready', 'signin-required', 'unreachable'].includes(state)) {
      throw new TypeError('PAIR_PROVIDER_STATUS_INVALID');
    }
    return { id, state };
  }
  async function listModels(id, options = {}) {
    const current = await status(id, options);
    if (current.state !== 'ready') return { ...current, models: [] };
    const models = await configured.get(id).listModels({ signal: options.signal });
    options.signal?.throwIfAborted();
    if (!Array.isArray(models)) throw new TypeError('PAIR_PROVIDER_MODELS_INVALID');
    const seen = new Set();
    const result = models.map(model => {
      if (typeof model?.id !== 'string' || !model.id.trim() || seen.has(model.id)) {
        throw new TypeError('PAIR_PROVIDER_MODEL_INVALID');
      }
      seen.add(model.id);
      return {
        id: model.id,
        label: typeof model.label === 'string' && model.label.trim() ? model.label : model.id,
      };
    });
    return { ...current, models: result };
  }
  // Explicit read-only catalog discovery, never called by streamText/streamChat.
  async function discoverModels(id, options = {}) {
    resolvePlatform(id);
    const discover = configured.get(id)?.discoverModels;
    if (!discover) throw Error('PAIR_DISCOVERY_UNAVAILABLE');
    options.signal?.throwIfAborted();
    const result = await discover({signal:options.signal,scope:options.scope});
    options.signal?.throwIfAborted();
    return result;
  }
  async function* streamText({ platform, model, text, sessionId, signal }) {
    resolvePlatform(platform);
    signal?.throwIfAborted();
    if (typeof model !== 'string' || !model || typeof text !== 'string' || !text.trim() ||
        (sessionId !== undefined && (typeof sessionId !== 'string' || !/^[A-Za-z0-9_-]{1,128}$/.test(sessionId)))) {
      throw new TypeError('PAIR_PROVIDER_REQUEST_INVALID');
    }
    const stream = configured.get(platform)?.streamText;
    if (!stream) throw new Error('PAIR_PROVIDER_TEXT_UNAVAILABLE');
    const selection = await listModels(platform, { signal });
    if (selection.state !== 'ready') throw new ProviderNotReadyError(selection.state);
    if (!selection.models.some(entry => entry.id === model)) throw new RangeError('PAIR_PROVIDER_MODEL_NOT_ALLOWED');
    const controller = new AbortController();
    const scopedSignal = signal ? AbortSignal.any([signal, controller.signal]) : controller.signal;
    let reason;
    let hasText = false;
    try {
      for await (const event of stream({ model, text, sessionId, signal: scopedSignal })) {
        scopedSignal.throwIfAborted();
        if (event?.type === 'text-delta' && typeof event.text === 'string') {
          if (event.text) {
            hasText = true;
            yield { type: 'text-delta', text: event.text };
          }
        } else if (event?.type === 'done' && ['stop', 'length'].includes(event.reason)) {
          reason = event.reason;
          break;
        } else {
          throw new TypeError('PAIR_PROVIDER_STREAM_EVENT_INVALID');
        }
      }
      scopedSignal.throwIfAborted();
      if (!reason) throw new Error('PAIR_PROVIDER_STREAM_INCOMPLETE');
      if (reason === 'stop' && !hasText) throw new Error('PAIR_PROVIDER_EMPTY_RESPONSE');
    } finally {
      controller.abort();
    }
    yield { type: 'done', reason };
  }
  async function* streamChat(input, {sessionId,signal} = {}) {
    const chat = parseChatRequest(input);
    resolvePlatform(chat.platform);
    if (sessionId !== undefined && (typeof sessionId !== 'string' || !/^[A-Za-z0-9_-]{1,128}$/.test(sessionId)))
      throw new ChatInputError('PAIR_CHAT_SESSION_INVALID');
    const stream = configured.get(chat.platform)?.streamChat;
    if (!stream) throw new ChatCapabilityError('PAIR_CHAT_ROUTE_NOT_SUPPORTED');
    const selection = await listModels(chat.platform, {signal});
    if (selection.state !== 'ready') throw new ProviderNotReadyError(selection.state);
    if (!selection.models.some(entry => entry.id === chat.model)) throw new RangeError('PAIR_PROVIDER_MODEL_NOT_ALLOWED');
    const controller = new AbortController();
    const scoped = signal ? AbortSignal.any([signal,controller.signal]) : controller.signal;
    try {
      for await (const event of stream({...chat,sessionId,signal:scoped})) {
        scoped.throwIfAborted();
        if (!event || !['text-delta','tool-call','done'].includes(event.type)) throw new Error('PAIR_CHAT_INVALID_EVENT');
        yield event;
        if (event.type === 'done') return;
      }
      throw new Error('PAIR_CHAT_STREAM_INCOMPLETE');
    } finally { controller.abort(); }
  }
  const checking=new Set();
  async function checkConnection(id,model,{signal}={}) {
    resolvePlatform(id);
    if(typeof model!=='string'||!model.trim()||model.length>256) return connectionResult('model-unavailable');
    if(checking.has(id))return connectionResult('busy');
    const adapter=configured.get(id);
    if(!adapter?.streamChat||id==='github-copilot')return connectionResult('unsupported');
    checking.add(id);
    return await testProviderConnection({signal,onSettled:()=>checking.delete(id),
      localCheck:async active=>{
        // Standalone status is adapter-owned and may use its official auth
        // acquisition; only called here from this explicit test operation.
        const state=(await status(id,{signal:active})).state;
        return state==='ready'?'configured':state==='signin-required'||state==='unconfigured'?'missing':'unknown';
      },invoke:async active=>{
        const models=await adapter.listModels({signal:active});
        if(!models.some(entry=>entry.id===model))throw {code:'UNKNOWN_MODEL'};
        const sessionId=randomUUID();
        const stream=adapter.streamChat({...parseChatRequest({model:`${id}/${model}`,messages:[{role:'user',content:connectionTestPrompt}],stream:true,max_tokens:256}),sessionId,signal:active});
        await consumeConnectionStream(stream,active,'standalone');
      }});
  }
  return Object.freeze({ contractVersion, listPlatforms, resolvePlatform, status, listModels, discoverModels, streamText, streamChat, checkConnection });
}
