import { ChatCapabilityError } from './chat-messages.mjs';
import { addAbortListener } from 'node:events';

export const cliVersion = '1.0.117';
const accountPattern = /^[A-Za-z0-9](?:[A-Za-z0-9-]{0,37}[A-Za-z0-9])?$/;
const modelPattern = /^[A-Za-z0-9][A-Za-z0-9_.-]{0,127}$/;
const unreachable = 'PAIR_COPILOT_UNREACHABLE';
const signin = 'PAIR_COPILOT_SIGN_IN_REQUIRED';
const inference = 'PAIR_COPILOT_INFERENCE_FAILED';

class CopilotRouteError extends Error {}

async function closeLease(lease) {
  try {
    await lease?.close();
  } catch {
    throw new CopilotRouteError(unreachable);
  }
}

function authority(value) {
  if (typeof value !== 'string' || value !== value.trim()) return;
  const match = /^(?:https:\/\/)?(github\.com|[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?\.ghe\.com)\/?$/i.exec(value);
  return match?.[1].toLowerCase();
}

async function abortable(signal, operation) {
  signal.throwIfAborted();
  const interrupted = Promise.withResolvers();
  const listener = addAbortListener(signal, () => interrupted.reject(signal.reason));
  try {
    return await Promise.race([Promise.resolve().then(() => {
      signal.throwIfAborted();
      return operation();
    }), interrupted.promise]);
  } finally {
    listener[Symbol.dispose]();
  }
}

function timeLimit(signal, timeout) {
  const deadline = AbortSignal.timeout(timeout);
  return signal ? AbortSignal.any([signal, deadline]) : deadline;
}

// Only the unexported binding accepts a client lease, so tests can use the
// official SDK with a controlled stdio peer without adding an override to production.
export function bindGitHubCopilot({ githubHost, expectedGitHubLogin, model }, open) {
  const host = authority(githubHost);
  if (!host || typeof expectedGitHubLogin !== 'string' || !accountPattern.test(expectedGitHubLogin) ||
      typeof model !== 'string' || !modelPattern.test(model) || ['auto', 'fusion'].includes(model.toLowerCase())) {
    throw new TypeError('PAIR_COPILOT_CONFIG_INVALID');
  }
  const login = expectedGitHubLogin.toLowerCase();

  async function verifyAccount(client, signal) {
    const auth = await abortable(signal, () => client.getAuthStatus());
    // "gh-cli" can be backed by a PAT. Only the Copilot CLI's stored user
    // sign-in proves the intended authentication source for this adapter.
    if (auth?.isAuthenticated !== true || auth.authType !== 'user' ||
        typeof auth.login !== 'string' || auth.login.toLowerCase() !== login ||
        authority(auth.host) !== host) throw new CopilotRouteError(signin);
  }

  async function admit(client, signal) {
    const runtime = await abortable(signal, () => client.getStatus());
    if (runtime?.version !== cliVersion) throw new CopilotRouteError(unreachable);
    await verifyAccount(client, signal);
    const models = await abortable(signal, () => client.listModels());
    const matches = models.filter(entry => entry.id === model);
    const entry = matches[0];
    if (matches.length !== 1 || (entry.policy && entry.policy.state !== 'enabled') ||
        (entry.provider && entry.provider.kind !== 'copilot')) throw new CopilotRouteError(unreachable);
    await verifyAccount(client, signal);
    return entry.provider?.id;
  }

  async function* streamText({ model: selected, text, signal }) {
    if (selected !== model) throw new RangeError('PAIR_PROVIDER_MODEL_NOT_ALLOWED');
    if (typeof text !== 'string' || !text.trim()) throw new TypeError('PAIR_PROVIDER_REQUEST_INVALID');
    signal?.throwIfAborted();
    let lease, detach, reader;
    let accepting = true;
    try {
      lease = await open();
      const { client, workspace } = lease;
      const admission = timeLimit(signal, 15_000);
      const providerId = await admit(client, admission);
      const session = await abortable(admission, () => client.createSession({
        model,
        policy: { allowedModels: [model], enforceManagedModelDefaults: true },
        workingDirectory: workspace,
        configDirectory: workspace,
        enableConfigDiscovery: false,
        events: { streaming: true, includeSubAgentStreamingEvents: false },
        tools: { availableTools: [], manageScheduleEnabled: false },
        github: { telemetryEnabled: false },
        permissions: { onRequest: () => ({ kind: 'denied-by-rules', rules: [] }) },
        extensions: { enabled: false },
        hooks: { enableRepositoryHooks: false },
        instructions: { onDemandDiscovery: false },
        git: { enableHostGitOperations: false },
        skills: { enabled: false },
        state: {
          infiniteSessions: { enabled: false },
          memory: { enabled: false },
          skipEmbeddingRetrieval: true,
          embeddingCacheStorage: 'in-memory',
          enableCrossSessionStore: false,
        },
      }));
      const current = await abortable(admission, () => session.rpc.model.getCurrent());
      if (current?.modelId !== model || (providerId && current.providerId !== providerId)) {
        throw new CopilotRouteError(unreachable);
      }
      await verifyAccount(client, admission);

      const delivery = timeLimit(signal, 60_000);
      let output;
      let received = false;
      reader = new ReadableStream({ start: controller => { output = controller; } }).getReader();
      detach = session.on(event => {
        if (!accepting || event.agentId || event.type !== 'assistant.message_delta') return;
        const delta = event.data?.deltaContent;
        if (typeof delta === 'string' && delta) {
          received = true;
          output.enqueue(delta);
        }
      });
      admission.throwIfAborted();
      void session.sendAndWait(text).then(reply => {
        if (!accepting) return;
        if (!received && typeof reply?.data?.content === 'string' && reply.data.content) {
          received = true;
          output.enqueue(reply.data.content);
        }
        if (received && reply?.type === 'assistant.message') output.close();
        else output.error(new CopilotRouteError(inference));
      }, () => { if (accepting) output.error(new CopilotRouteError(inference)); });
      while (true) {
        const next = await abortable(delivery, () => reader.read());
        if (next.done) break;
        yield { type: 'text-delta', text: next.value };
      }
      await verifyAccount(client, timeLimit(signal, 15_000));
    } catch (error) {
      signal?.throwIfAborted();
      if (error instanceof CopilotRouteError) throw error;
      throw new CopilotRouteError(inference);
    } finally {
      accepting = false;
      detach?.();
      await reader?.cancel().catch(() => {});
      await closeLease(lease);
    }
    signal?.throwIfAborted();
    yield { type: 'done', reason: 'stop' };
  }

  return Object.freeze({
    async status({ signal } = {}) {
      signal?.throwIfAborted();
      try {
        const lease = await open();
        try {
          await admit(lease.client, timeLimit(signal, 15_000));
        } finally {
          await closeLease(lease);
        }
        return 'ready';
      } catch (error) {
        signal?.throwIfAborted();
        return error instanceof CopilotRouteError && error.message === signin ? 'signin-required' : 'unreachable';
      }
    },
    async discoverModels({signal,scope='authenticated-account'}={}) {
      if(scope!=='authenticated-account')throw Error('PAIR_DISCOVERY_SCOPE');
      let lease;
      try{
        lease=await open();const deadline=timeLimit(signal,15000),client=lease.client;
        if((await abortable(deadline,()=>client.getStatus()))?.version!==cliVersion)throw new CopilotRouteError(unreachable);
        await verifyAccount(client,deadline);
        const rows=await abortable(deadline,()=>client.listModels());
        if(!Array.isArray(rows))throw Error('PAIR_DISCOVERY_RESPONSE_INVALID');
        await verifyAccount(client,deadline);
        const seen=new Set(),models=[];
        for(const row of rows){
          if(typeof row?.id!=='string'||!modelPattern.test(row.id)||seen.has(row.id)||['auto','fusion'].includes(row.id.toLowerCase())||
             /(?:^|[-_])(?:embedding|asr|tts|decision|rerank)(?:[-_]|$)/iu.test(row.id)||
             row.policy&&row.policy.state!=='enabled'||row.provider&&row.provider.kind!=='copilot')continue;
          seen.add(row.id);const name=typeof row.name==='string'&&row.name.length<=256&&!/[\p{Cc}\p{Cf}]/u.test(row.name)?row.name:row.id;
          models.push(Object.freeze({id:row.id,name,routable:row.id===model}));
        }
        return Object.freeze({source:'copilot-sdk-account',scope,fetchedAt:new Date().toISOString(),cache:'none',models:Object.freeze(models)});
      }catch(error){
        signal?.throwIfAborted();
        throw Error(error instanceof CopilotRouteError&&error.message===signin?'PAIR_DISCOVERY_SIGNIN_REQUIRED':'PAIR_DISCOVERY_COPILOT_UNAVAILABLE');
      }finally{await closeLease(lease);}
    },
    async listModels() {
      return [{ id: model, label: model }];
    },
    streamText,
    async *streamChat(chat) {
      const user=chat.messages[0];
      // Session SDK does not expose an equivalent stateless streaming chat protocol.
      // Do not flatten a transcript to a prompt or allow the SDK to execute tools.
      if (chat.messages.length !== 1 || user.role !== 'user' || chat.hasImages ||
          chat.tools.length || chat.hasToolHistory || chat.maxTokens !== undefined)
        throw new ChatCapabilityError('PAIR_CHAT_COPILOT_NATIVE_TEXT_ONLY');
      yield* streamText({model:chat.model,text:user.content.map(p=>p.text).join('\n'),signal:chat.signal});
    },
  });
}
