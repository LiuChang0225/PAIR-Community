import { ChatCapabilityError, callId, toolName } from './chat-messages.mjs';

export function piChatContext(spec, chat, capabilities) {
  if ((chat.hasImages && !capabilities.images) || ((chat.tools.length || chat.hasToolHistory) && !capabilities.tools))
    throw new ChatCapabilityError('PAIR_CHAT_MODALITY_NOT_SUPPORTED');
  const usage = { input:0,output:0,cacheRead:0,cacheWrite:0,totalTokens:0,
    cost:{input:0,output:0,cacheRead:0,cacheWrite:0,total:0} };
  // Direct Pi provider exports expect a normalized transcript, not top-level Context.tools.
  const instructions=chat.messages.filter(m=>m.role==='system');
  const messages=chat.messages.filter(m=>m.role!=='system').map(m=>m.role==='assistant'
    ? {...m,api:spec.api,provider:spec.provider,model:spec.id,usage} : m);
  if(instructions.length || chat.tools.length) messages.unshift({
    role:'system',content:instructions.map(m=>m.content).join('\n\n'),
    timestamp:instructions[0]?.timestamp ?? messages[0].timestamp,
    ...(chat.tools.length ? {toolsAdded:chat.tools} : {}),
  });
  return { messages };
}
export async function* chatDeltas(events, input, signal) {
  const allowed = new Set(input.tools.map(t=>t.name));
  const yielded = new Set();
  let hasText = false;
  for await (const event of events) {
    signal?.throwIfAborted();
    if (event.type==='error') throw new Error('PAIR_CHAT_UPSTREAM_FAILED');
    if (event.type==='text_delta' && event.delta) {
      hasText = true;
      yield { type:'text-delta',text:event.delta };
    }
    if (event.type==='toolcall_end') {
      const c=event.toolCall;
      if (!callId(c.id) || !toolName(c.name) || !allowed.has(c.name) || yielded.has(c.id) || c.argumentsError)
        throw new Error('PAIR_CHAT_INVALID_TOOL_CALL');
      yielded.add(c.id);
      // Emit a complete argument delta only after the upstream call has validated.
      yield {type:'tool-call',id:c.id,name:c.name,arguments:JSON.stringify(c.arguments)};
    }
    if (event.type==='done') {
      const reason = event.reason === 'toolUse' ? 'tool_calls' : event.reason;
      if (!['stop','length','tool_calls'].includes(reason) ||
          (reason==='tool_calls' && !yielded.size) ||
          (reason==='stop' && (!hasText || yielded.size)))
        throw new Error('PAIR_CHAT_STREAM_INCOMPLETE');
      yield {type:'done',reason}; return;
    }
  }
  throw new Error('PAIR_CHAT_STREAM_INCOMPLETE');
}
