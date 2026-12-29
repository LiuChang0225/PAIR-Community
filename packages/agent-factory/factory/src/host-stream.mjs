// Pi owns whether to call tools and request another step. The native
// transport still owns the request envelope, provider retries, and its
// original stream. Only project the terminal facts needed by Pi.
export function projectToolArguments(raw) {
  // Pi needs an object for its callback envelope. The original JSON bytes
  // are still used by the native executor and validated only there.
  try {
    const result = JSON.parse(raw)
    if(result && typeof result==='object' && !Array.isArray(result)) return result
  } catch {}
  return {}
}

// The host dispatches the assembled calls, not the provider's terminal label.
// Only normal finishes are interchangeable. Keep truncation and faults final.
export function projectStopReason(kind, blocks) {
  if(kind==='max-tokens') return 'length'
  if(kind==='stop' || kind==='tool-calls') {
    return blocks.some(block=>block.type==='tool-call') ? 'toolUse' : 'stop'
  }
  throw new Error('Unsupported native model finish')
}

export function streamNativeRequest({createStream, source, model, signal, onChunk, onFailure}) {
  const stream = createStream()
  const empty = {input:0,output:0,cacheRead:0,cacheWrite:0,totalTokens:0,
    cost:{input:0,output:0,cacheRead:0,cacheWrite:0,total:0}}
  const base = {role:'assistant',api:model.api,provider:model.provider,model:model.id,timestamp:Date.now()}
  void (async()=>{
    // Retries share this Pi stream, but not a native AssistantStreamAttempt.
    // Read from the same assembler that will commit the assistant message;
    // a second block map could retain calls or usage from discarded attempts.
    let terminalAttempt, usage=empty
    try {
      for await (const chunk of source()) {
        signal.throwIfAborted()
        if(terminalAttempt) throw new Error('Native model stream emitted after finish')
        const attempt=onChunk(chunk)
        if(chunk.type==='finish') terminalAttempt=attempt
      }
      signal.throwIfAborted()
      if(!terminalAttempt) throw new Error('Native model stream ended without a finish')
      const {finish,usage:u}=terminalAttempt
      if(u) {
        usage={...empty,input:u.inputTokens,output:u.outputTokens,cacheRead:u.cacheReadTokens??0,
          cacheWrite:u.cacheWriteTokens??0,totalTokens:u.totalTokens??u.inputTokens+u.outputTokens}
      }
      if(finish.kind==='error'||finish.kind==='aborted') throw finish.failure
      const blocks=terminalAttempt.blocks()
      const stopReason=projectStopReason(finish.kind,blocks)
      const content=blocks.flatMap(block=>{
        if(block.type==='text') return [{type:'text',text:block.text}]
        if(block.type==='reasoning') return [{type:'thinking',thinking:block.text}]
        if(block.type==='tool-call' && stopReason==='toolUse') {
          return [{type:'toolCall',id:block.id,name:block.name,arguments:projectToolArguments(block.arguments)}]
        }
        return []
      })
      stream.push({type:'done',reason:stopReason,message:{...base,content,usage,stopReason}})
    } catch(error) {
      onFailure(error)
      const stopReason=signal.aborted?'aborted':'error'
      stream.push({type:'error',reason:stopReason,error:{...base,content:[],usage,stopReason,errorMessage:'Native model request failed'}})
    } finally { stream.end() }
  })()
  return stream
}
