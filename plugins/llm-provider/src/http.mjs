import { randomUUID } from 'node:crypto';
import { ChatCapabilityError, ChatInputError, parseChatRequest } from './chat-messages.mjs';
import { once } from 'node:events';
import { createServer } from 'node:http';
import { createProviderService, ProviderNotReadyError, resolvePlatform } from './core.mjs';

const host = '127.0.0.1';
const path = '/v1/text/stream';
const chatPath = '/v1/chat/completions';
const maxChatBodyBytes = 24 * 1024 * 1024;
const maxBodyBytes = 64 * 1024;
const inputFields = new Set(['platform', 'model', 'text', 'sessionId']);
const tokenPattern = /^Bearer ([A-Za-z0-9._~+/-]+=*)$/i;
const sessionPattern = /^[A-Za-z0-9_-]{1,128}$/;

class RequestError extends Error {
  constructor(status, code) {
    super(code);
    this.status = status;
    this.code = code;
  }
}

function sendError(response, status, code, { headers, state } = {}) {
  response.writeHead(status, {
    'Content-Type': 'application/json; charset=utf-8',
    'Cache-Control': 'no-store',
    'Connection': 'close',
    ...headers,
  });
  response.end(JSON.stringify({ error: code, state }));
}

async function readJSON(request, signal, limit) {
  const mediaType = request.headers['content-type']?.split(';')[0].trim().toLowerCase();
  if (mediaType !== 'application/json' || request.headers['content-encoding']) {
    throw new RequestError(415, 'unsupported_media_type');
  }
  if (Number(request.headers['content-length']) > limit) {
    throw new RequestError(413, 'body_too_large');
  }
  let size = 0;
  const chunks = [];
  for await (const chunk of request.iterator({ destroyOnReturn: false })) {
    signal.throwIfAborted();
    size += chunk.length;
    if (size > limit) throw new RequestError(413, 'body_too_large');
    chunks.push(chunk);
  }

  let data;
  try {
    data = JSON.parse(new TextDecoder('utf-8', { fatal: true }).decode(Buffer.concat(chunks)));
  } catch {
    throw new RequestError(400, 'invalid_request');
  }
  return data;
}

async function readInput(request, signal) {
  const data = await readJSON(request, signal, maxBodyBytes);
  if (!data || typeof data !== 'object' || Array.isArray(data) ||
      Object.keys(data).some(key => !inputFields.has(key)) ||
      typeof data.platform !== 'string' ||
      typeof data.model !== 'string' || !data.model.trim() || data.model.length > 256 ||
      typeof data.text !== 'string' || !data.text.trim() ||
      (data.sessionId !== undefined && (typeof data.sessionId !== 'string' || !sessionPattern.test(data.sessionId)))) {
    throw new RequestError(400, 'invalid_request');
  }
  try {
    resolvePlatform(data.platform);
  } catch {
    throw new RequestError(400, 'unsupported_platform');
  }
  return data;
}

async function writeStream(response, events, signal) {
  try {
    for await (const event of events) {
      signal.throwIfAborted();
      if (!response.headersSent) {
        response.writeHead(200, {
          'Content-Type': 'text/event-stream; charset=utf-8',
          'Cache-Control': 'no-store',
        });
      }
      if (!response.write('event: ' + event.type + '\ndata: ' + JSON.stringify(event) + '\n\n')) {
        await once(response, 'drain', { signal });
      }
    }
    response.end();
  } catch (error) {
    if (signal.aborted || response.destroyed) return;
    if (!response.headersSent) {
      const state = error instanceof ProviderNotReadyError ? error.state : undefined;
      sendError(response, 502, 'provider_failed', {
        state: state === 'signin-required' || state === 'unreachable' ? state : undefined,
      });
      return;
    }
    response.end('event: error\ndata: {"error":"provider_failed"}\n\n');
  }
}

function sendChatError(response,status,code,headers={}) {
  response.writeHead(status,{'Content-Type':'application/json; charset=utf-8','Cache-Control':'no-store','Connection':'close',...headers});
  response.end(JSON.stringify({error:{message:code,type:status>=500?'server_error':'invalid_request_error',code}}));
}

async function writeChat(response, events, model, signal) {
  const envelope = {id:'chatcmpl-pair-'+randomUUID(),object:'chat.completion.chunk',
    created:Math.floor(Date.now()/1000),model};
  const send = async data => {
    if (!response.write('data: '+data+'\n\n')) await once(response,'drain',{signal});
  };
  const chunk = (delta,finish_reason=null) => send(JSON.stringify({...envelope,choices:[{index:0,delta,finish_reason}]}));
  let index=0;
  try {
    for await (const e of events) {
      signal.throwIfAborted();
      if (!response.headersSent) {
        response.writeHead(200,{'Content-Type':'text/event-stream; charset=utf-8','Cache-Control':'no-store'});
        await chunk({role:'assistant'});
      }
      if (e.type==='text-delta') await chunk({content:e.text});
      if (e.type==='tool-call') await chunk({tool_calls:[{index:index++,id:e.id,type:'function',function:{name:e.name,arguments:e.arguments}}]});
      if (e.type==='done') {
        await chunk({},e.reason);
        await send('[DONE]');
        response.end(); return;
      }
    }
    throw new Error('PAIR_CHAT_STREAM_INCOMPLETE');
  } catch (error) {
    if (signal.aborted || response.destroyed) return;
    const code = error instanceof ChatCapabilityError ? 'unsupported_capability'
      : error instanceof ChatInputError ? 'invalid_request'
      : error instanceof RangeError && error.message==='PAIR_PROVIDER_MODEL_NOT_ALLOWED' ? 'model_not_allowed'
      : 'provider_failed';
    if (!response.headersSent) {
      const status = code==='provider_failed' ? 502 : code==='unsupported_capability' ? 422 : 400;
      sendChatError(response,status,code);
    } else {
      await send(JSON.stringify({error:{message:code,type:'server_error',code}})).catch(()=>{});
      response.end();
    }
  }
}

async function handleRequest(request, response, authenticate, authorize) {
  const controller = new AbortController();
  const reject = (status,code,options) => request.url === chatPath
    ? sendChatError(response,status,code,options?.headers)
    : sendError(response,status,code,options);
  const { signal } = controller;
  response.once('close', () => {
    if (!response.writableFinished) controller.abort();
  });
  response.once('error', () => controller.abort());

  try {
    const authority = host + ':' + request.socket.localPort;
    const hostHeaders = request.headersDistinct.host;
    if (hostHeaders?.length !== 1 || hostHeaders[0] !== authority ||
        (request.headers.origin !== undefined && request.headers.origin !== 'http://' + authority)) {
      reject(403, 'forbidden');
      return;
    }
    if (request.url !== path && request.url !== chatPath) {
      reject(404, 'not_found');
      return;
    }
    if (request.method !== 'POST') {
      reject(405, 'method_not_allowed', { headers: { Allow: 'POST' } });
      return;
    }

    const authorization = request.headersDistinct.authorization;
    const token = authorization?.length === 1 && tokenPattern.exec(authorization[0])?.[1];
    if (!token) {
      reject(401, 'unauthenticated', { headers: { 'WWW-Authenticate': 'Bearer' } });
      return;
    }
    const principal = await authenticate({ token, signal });
    signal.throwIfAborted();
    if (!principal || typeof principal !== 'object' ||
        typeof principal.subject !== 'string' || !principal.subject.trim()) {
      reject(401, 'unauthenticated', { headers: { 'WWW-Authenticate': 'Bearer' } });
      return;
    }

    if (request.url === chatPath) {
      const body = await readJSON(request, signal, maxChatBodyBytes);
      const {platform,model,requestedModel} = parseChatRequest(body);
      try { resolvePlatform(platform); } catch { throw new RequestError(400,'unsupported_platform'); }
      const sessionHeaders = request.headersDistinct['x-pair-session-id'];
      if (sessionHeaders && (sessionHeaders.length !== 1 || !sessionPattern.test(sessionHeaders[0])))
        throw new RequestError(400,'invalid_request');
      const adapter = await authorize({principal,platform,model,signal});
      signal.throwIfAborted();
      if (!adapter) { reject(403,'forbidden'); return; }
      const service = createProviderService({[platform]:adapter});
      await writeChat(response, service.streamChat(body,{sessionId:sessionHeaders?.[0],signal}), requestedModel, signal);
      return;
    }
    const { platform, model, text, sessionId } = await readInput(request, signal);
    signal.throwIfAborted();
    const adapter = await authorize({ principal, platform, model, signal });
    signal.throwIfAborted();
    if (!adapter) {
      reject(403, 'forbidden');
      return;
    }
    const service = createProviderService({ [platform]: adapter });
    await writeStream(response, service.streamText({ platform, model, text, sessionId, signal }), signal);
  } catch (error) {
    if (signal.aborted || response.destroyed) return;
    if (error instanceof RequestError) reject(error.status, error.code);
    else if (error instanceof ChatInputError) reject(400,'invalid_request');
    else reject(500, 'request_failed');
  }
}

// The host verifies local caller credentials and selects the authorized
// account-bound adapter on every request. The listener owns no credentials.
export async function startProviderHttpServer({ authenticate, authorize, port = 0 } = {}) {
  if (typeof authenticate !== 'function' || typeof authorize !== 'function') {
    throw new TypeError('PAIR_PROVIDER_HTTP_AUTH_REQUIRED');
  }
  if (!Number.isInteger(port) || port < 0 || port > 65535) {
    throw new RangeError('PAIR_PROVIDER_HTTP_PORT_INVALID');
  }

  const server = createServer({ maxHeaderSize: 8192, headersTimeout: 10_000, requestTimeout: 30_000 },
    (request, response) => void handleRequest(request, response, authenticate, authorize));
  const listening = once(server, 'listening');
  server.listen({ port, host });
  await listening;

  let closed;
  return Object.freeze({
    origin: 'http://' + host + ':' + server.address().port,
    close() {
      if (!closed) {
        closed = new Promise((resolve, reject) => {
          server.close(error => error ? reject(error) : resolve());
          server.closeAllConnections();
        });
      }
      return closed;
    },
  });
}
