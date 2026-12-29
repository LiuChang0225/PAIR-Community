// The host owns routes, credentials, and deployment capabilities, not callers.
export class ChatInputError extends Error {}
export class ChatCapabilityError extends Error {}
const fail = () => { throw new ChatInputError('PAIR_CHAT_REQUEST_INVALID'); };
const record = value => value !== null && typeof value === 'object' && !Array.isArray(value);
const exact = (v, keys) => record(v) && Object.keys(v).every(k => keys.includes(k));
export const toolName = v => typeof v === 'string' && /^[\w-]{1,64}$/.test(v);
export const callId = v => typeof v === 'string' && /^[a-zA-Z0-9_\-|]{1,256}$/.test(v);
const asText = v => {
  if (typeof v !== 'string') fail();
  return { type: 'text', text: v };
};
function content(raw, images) {
  if (typeof raw === 'string') return [asText(raw)];
  if (!Array.isArray(raw) || !raw.length || raw.length > 128) fail();
  return raw.map(part => {
    if (exact(part, ['type','text']) && part.type === 'text') return asText(part.text);
    if (images && exact(part, ['type','image_url']) && part.type === 'image_url' &&
        exact(part.image_url, ['url','detail']) && typeof part.image_url.url === 'string' &&
        (part.image_url.detail === undefined || part.image_url.detail === 'auto')) {
      // No remote/file URL retrieval or implicit conversion. Send caller-owned image bytes.
      const image = /^data:(image\/(?:png|jpeg|webp|gif));base64,([A-Za-z0-9+/]+={0,2})$/.exec(part.image_url.url);
      if (!image || image[2].length % 4 !== 0 || image[2].length > 8 * 1024 * 1024) fail();
      return { type: 'image', mimeType: image[1], data: image[2] };
    }
    fail();
  });
}
function toolDefinitions(tools) {
  if (tools === undefined) return [];
  if (!Array.isArray(tools) || tools.length > 128) fail();
  const seen = new Set();
  return tools.map(tool => {
    const f = tool?.function;
    if (!exact(tool, ['type','function']) || tool.type !== 'function' ||
        !exact(f, ['name','description','parameters']) || !toolName(f.name) || seen.has(f.name) ||
        (f.description !== undefined && typeof f.description !== 'string') ||
        (f.parameters !== undefined && (!record(f.parameters) || f.parameters.type !== 'object'))) fail();
    seen.add(f.name);
    return { name: f.name, description: f.description ?? '', parameters: f.parameters ?? { type:'object', properties:{} } };
  });
}
export function parseChatRequest(value) {
  const hasCurrentLimit = record(value) && Object.hasOwn(value,'max_completion_tokens');
  const hasLegacyLimit = record(value) && Object.hasOwn(value,'max_tokens');
  const budget = hasCurrentLimit ? value.max_completion_tokens : hasLegacyLimit ? value.max_tokens : undefined;
  if (!exact(value, ['model','messages','stream','tools','tool_choice','max_tokens','max_completion_tokens']) ||
      (hasCurrentLimit && hasLegacyLimit) ||
      value.stream !== true || typeof value.model !== 'string' ||
      !Array.isArray(value.messages) || !value.messages.length || value.messages.length > 512 ||
      (value.tool_choice !== undefined && !['auto','none'].includes(value.tool_choice)) ||
      ((hasCurrentLimit || hasLegacyLimit) && (!Number.isSafeInteger(budget) || budget < 1))) fail();
  const route = /^([a-z-]+)\/([a-zA-Z0-9][a-zA-Z0-9_.-]{0,127})$/.exec(value.model);
  if (!route) fail();
  let count = 0, hasImages = false, hasToolHistory = false, started = false;
  const allCalls = new Set(), pending = new Map();
  const messages = value.messages.map(msg => {
    const timestamp = Date.now();
    if (!record(msg) || (pending.size && msg.role !== 'tool')) fail();
    switch (msg.role) {
      case 'system':
      case 'developer':
        if (started || !exact(msg, ['role','content'])) fail();
        return { role: 'system', content: content(msg.content, false).map(p=>p.text).join('\n'), timestamp };
      case 'user': {
        if (!exact(msg,['role','content'])) fail();
        started = true;
        const parts = content(msg.content, true);
        for (const part of parts) if (part.type === 'image') { hasImages = true; if (++count > 32) fail(); }
        return { role:'user', content:parts, timestamp };
      }
      case 'assistant': {
        if (!started || !exact(msg,['role','content','tool_calls'])) fail();
        const parts = msg.content == null ? [] : content(msg.content, false);
        if (msg.tool_calls !== undefined) {
          if (!Array.isArray(msg.tool_calls) || msg.tool_calls.length > 128) fail();
          for (const c of msg.tool_calls) {
            const f = c?.function;
            if (!exact(c,['id','type','function']) || c.type !== 'function' || !callId(c.id) ||
                allCalls.has(c.id) || !exact(f,['name','arguments']) || !toolName(f.name) ||
                typeof f.arguments !== 'string') fail();
            let args;
            try { args = JSON.parse(f.arguments); } catch { fail(); }
            if (!record(args)) fail();
            allCalls.add(c.id);
            pending.set(c.id, f.name); hasToolHistory = true;
            parts.push({ type:'toolCall', id:c.id, name:f.name, arguments:args });
          }
        }
        if (parts.length === 0) fail();
        return { role:'assistant', content:parts, stopReason:pending.size?'toolUse':'stop', timestamp };
      }
      case 'tool': {
        const id = msg.tool_call_id;
        if (!exact(msg,['role','content','tool_call_id']) || !pending.has(id)) fail();
        const toolName = pending.get(id);
        pending.delete(id);
        return {role:'toolResult',toolCallId:id,toolName,content:content(msg.content,false),isError:false,timestamp};
      }
      default: fail();
    }
  });
  if (!started || pending.size || !['user','toolResult'].includes(messages.at(-1)?.role)) fail();
  const definitions = toolDefinitions(value.tools);
  return { platform:route[1],model:route[2],requestedModel:value.model,messages,
    tools:value.tool_choice==='none'?[]:definitions,hasImages,hasToolHistory,maxTokens:budget };
}
