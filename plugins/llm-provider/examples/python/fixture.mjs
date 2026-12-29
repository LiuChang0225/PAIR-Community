import assert from 'node:assert/strict';
import { setTimeout as delay } from 'node:timers/promises';
import { startProviderHttpServer } from '@pair/llm-provider/http';
import { createOpenCodeGoAdapter } from '@pair/llm-provider/opencode-go';

const token = process.env.PAIR_EXAMPLE_FIXTURE_TOKEN;
assert(token, 'Run the Python integration tests to provide a synthetic caller identity.');
const model = 'deepseek-v4.1-flash';
const provider = createOpenCodeGoAdapter({
  getApiKey: () => 'synthetic-upstream-key',
  sessionNamespace: 'python-fixture-account',
  userAgent: 'pair-python-fixture/1.0',
  transport: async (url, init) => {
    assert.equal(url, 'https://opencode.ai/inference/go/openai/v1/chat/completions');
    assert.equal(init.headers.get('Authorization'), 'Bearer synthetic-upstream-key');
    assert.match(init.headers.get('x-opencode-session'), /^pair-[0-9a-f]{64}$/);
    const prompt = JSON.parse(init.body).messages[0].content;
    const parts = prompt === 'fixture-empty-length' ? [''] : ['你好，', '工程师 🧪\n'];
    const reason = ['fixture-length', 'fixture-empty-length'].includes(prompt) ? 'length' : 'stop';
    if (reason === 'stop') parts.push('完成。');
    const chunks = parts.map((content, index) => ({
      id: 'python-fixture', object: 'chat.completion.chunk', created: 1, model,
      choices: [{ index: 0, delta: content ? { content } : {}, finish_reason: index === parts.length - 1 ? reason : null }],
    }));
    return new Response(chunks.map(chunk => 'data: ' + JSON.stringify(chunk) + '\n\n').join('') + 'data: [DONE]\n\n',
      { headers: { 'Content-Type': 'text/event-stream' } });
  },
});

const server = await startProviderHttpServer({
  authenticate: ({ token: provided }) => provided === token ? { subject: 'python-fixture' } : null,
  authorize: ({ principal, platform, model: requested }) => {
    if (principal.subject !== 'python-fixture' || platform !== 'opencode-go' || requested !== model) return null;
    return {
      ...provider,
      async *streamText(input) {
        for await (const event of provider.streamText(input)) {
          yield event;
          if (input.text === 'fixture-error') throw Error('synthetic-private-provider-diagnostic');
          if (input.text === 'fixture-hold') {
            if (!input.signal.aborted) {
              await new Promise(resolve => input.signal.addEventListener('abort', resolve, { once: true }));
            }
            console.log('client closed fixture stream');
            return;
          }
          if (input.text === 'fixture-disconnect') {
            // Let the written delta reach the client before cutting its stream.
            await delay(50);
            await server.close();
            return;
          }
        }
      },
    };
  },
});
console.log(server.origin);
