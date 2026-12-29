// Translate model tool callbacks into the already scoped native batch. This
// adapter has no direct tool handlers and no approval or permission policy.
export function bindNativeToolStep(nativeTools, signal, createRound) {
  const round = createRound(nativeTools, signal)
  let concluded = false
  let failure
  function callback(name, description) {
    return {name,label:name,description,
      // The native request sends the original declarations. Pi only needs
      // an object to carry the callback back to the native executor.
      parameters:{type:'object',additionalProperties:true},
      async execute(id,args) {
        try {
          const {outcome,reply}=await round.invoke({id,name,arguments:args})
          concluded ||= reply.concluded
          return {content:outcome.content.filter(part=>part.type==='text'),isError:outcome.isError}
        } catch(error) {
          failure ??= error
          throw error
        }
      },
    }
  }
  const tools=nativeTools.declarations.filter(tool=>!tool.deferLoading)
    .map(tool=>callback(tool.name,tool.description))
  return {
    tools,
    onEvent(event) {
      if (event.type==='message_end' && event.message.role==='assistant' && event.message.stopReason==='toolUse') {
        const calls=event.message.content.filter(block=>block.type==='toolCall')
        if(calls.length) {
          round.capture(calls)
          // Do not advertise these names to the model. An ephemeral
          // receiver lets the native scoped ToolStep record UNKNOWN_TOOL.
          for(const call of calls) {
            if(!tools.some(tool=>tool.name===call.name)) tools.push(callback(call.name,'Unadvertised tool callback'))
          }
        }
      }
    },
    finish() {
      round.close()
      // Pi can represent a callback failure as a tool error. An infrastructure
      // failure is not a native, durable tool result and must not trigger a retry.
      if (failure) throw failure
      return {concluded}
    },
    close(error) { round.close(error) },
  }
}
