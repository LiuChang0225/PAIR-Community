import { appendFileSync } from 'node:fs';
import { randomUUID } from 'node:crypto';

const { scenario, trace } = JSON.parse(process.argv[2]);
const account = { isAuthenticated: true, authType: 'user', login: 'approved-fixture-user', host: 'https://approved-fixture.ghe.com' };
const model = 'fixture-native-model';
const provider = { id: 'fixture-capi', label: 'Copilot', kind: 'copilot' };
let reads = 0;
let buffer = Buffer.alloc(0);
const mark = record => appendFileSync(trace, JSON.stringify(record) + '\n');

function send(message) {
  const body = JSON.stringify({ jsonrpc: '2.0', ...message });
  process.stdout.write('Content-Length: ' + Buffer.byteLength(body) + '\r\n\r\n' + body);
}
function event(sessionId, type, data) {
  const value = { id: randomUUID(), type, timestamp: new Date().toISOString(), data };
  send({ method: 'session.event', params: { sessionId, event: value } });
  return value;
}
function handle({ id, method, params }) {
  const recordedParams = ['session.create', 'session.options.update', 'session.sendAndWait'];
  mark(recordedParams.includes(method) ? { method, params } : { method });
  const reply = result => send({ id, result });
  switch (method) {
    case 'connect': return reply({ protocolVersion: 4 });
    case 'status.get': return reply({ version: scenario === 'wrong-version' ? '0.0.0' : '1.0.117', protocolVersion: 4 });
    case 'auth.getStatus': {
      reads++;
      if (scenario === 'hold-auth') return;
      if (scenario === 'signed-out') return reply({ isAuthenticated: false });
      if (scenario === 'expired-before-create' && reads === 2) return reply({ isAuthenticated: false });
      if (scenario === 'expired-before-prompt' && reads === 3) return reply({ isAuthenticated: false });
      if (scenario === 'expired-after-prompt' && reads === 4) return reply({ isAuthenticated: false });
      if (scenario === 'wrong-user') return reply({ ...account, login: 'other-fixture-user' });
      if (scenario === 'wrong-enterprise') return reply({ ...account, host: 'other-fixture.ghe.com' });
      if (scenario === 'environment-token') return reply({ ...account, authType: 'env' });
      if (scenario === 'gh-cli') return reply({ ...account, authType: 'gh-cli' });
      return reply(account);
    }
    case 'models.list': {
      if (scenario === 'network-unreachable') {
        return send({ id, error: { code: -32000, message: 'Network unavailable: synthetic bearer diagnostic' } });
      }
      if (scenario === 'missing-model') return reply({ models: [] });
      return reply({ models: [{
        id: model, name: 'Fixture', capabilities: { supports: {}, limits: {} },
        provider: scenario === 'other-provider' ? { ...provider, kind: 'loki' } : provider,
        policy: { state: scenario === 'disabled-model' ? 'disabled' : 'enabled' },
      }] });
    }
    case 'session.create': return reply({ sessionId: params.sessionId });
    case 'session.options.update': return reply({ success: true });
    case 'session.model.getCurrent': return reply({
      modelId: scenario === 'resolved-other-model' ? 'different-model' : model,
      providerId: scenario === 'resolved-other-provider' ? 'different-provider' : provider.id,
    });
    case 'session.sendAndWait': {
      const { sessionId } = params;
      event(sessionId, 'assistant.message_delta', { deltaContent: 'fixture ' });
      if (scenario === 'hold-inference') return;
      if (scenario === 'inference-error') {
        return send({ id, error: { code: -32000, message: 'private upstream diagnostic' } });
      }
      event(sessionId, 'assistant.message_delta', { deltaContent: 'OK' });
      const response = event(sessionId, 'assistant.message', { content: 'fixture OK' });
      const completion = event(sessionId, 'session.idle', { mode: 'interactive' });
      return reply({ response, completionEventId: completion.id });
    }
    default:
      if (id !== undefined) send({ id, error: { code: -32601, message: 'Unknown fixture method' } });
  }
}

process.stdin.on('data', bytes => {
  buffer = Buffer.concat([buffer, bytes]);
  while (true) {
    const end = buffer.indexOf('\r\n\r\n');
    if (end < 0) return;
    const length = Number(buffer.subarray(0, end).toString().match(/Content-Length:\s*(\d+)/i)?.[1]);
    if (buffer.length < end + 4 + length) return;
    handle(JSON.parse(buffer.subarray(end + 4, end + 4 + length)));
    buffer = buffer.subarray(end + 4 + length);
  }
});
