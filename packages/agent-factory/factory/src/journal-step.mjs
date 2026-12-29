import {isDeepStrictEqual} from 'node:util'
import {projectStopReason,projectToolArguments} from './host-stream.mjs'
import {bindNativeToolStep} from './native-tool-step.mjs'

// A PAIR step uses the DSH session envelope and existing stream accumulator.
// The caller supplies the native step-prepared tool window and request.
export async function openJournaledStep({session,turn,step,selection,signal,writeRequest,
  context,nativeTools,createToolRound,createAttempt,createAssistantMessage,openStream}) {
  signal.throwIfAborted()
  await writeRequest()
  signal.throwIfAborted()
  const bridge=bindNativeToolStep({
    declarations:nativeTools.declarations,
    async execute(calls) {
      signal.throwIfAborted()
      const blocks=attempt && terminalChunk ? attempt.blocks() : undefined
      if (!blocks || projectStopReason(attempt.finish.kind,blocks)!=='toolUse') {
        throw new Error('PAIR tool batch has no matching assistant advertisement')
      }
      const offered=blocks.filter(block=>block.type==='tool-call')
      if (offered.length!==calls.length || offered.some((block,i)=>block.id!==calls[i].id ||
        block.name!==calls[i].name || !isDeepStrictEqual(projectToolArguments(block.arguments),JSON.parse(calls[i].arguments)))) {
        throw new Error('PAIR tool batch differs from the persisted advertisement')
      }
      settle()
      return await nativeTools.execute(offered)
    },
  },signal,createToolRound)
  let attempt, committed=false, terminalChunk=false
  let admittedFinish
  function onChunk(chunk) {
    signal.throwIfAborted()
    // The terminal chunk was journaled before the host's request-finish
    // waterfall. Project precisely that same admitted object once into Pi.
    if(admittedFinish===chunk && admittedFinish!==undefined){
      admittedFinish=undefined
      return attempt
    }
    if(terminalChunk || committed) throw new Error('PAIR model emitted a chunk after step completion')
    if(!attempt) {attempt=createAttempt(turn,step);attempt.start()}
    attempt.push(chunk)
    terminalChunk ||= chunk.type==='finish'
    // The retry hook journals failed attempts here but never yields them
    // to Pi. Only a finish delivered by the active stream can be projected.
    if(terminalChunk) return attempt
  }
  function settle() {
    if(committed) return
    if(!attempt || !terminalChunk) throw new Error('PAIR model response did not reach a terminal chunk')
    attempt.settle('assistant/message',()=>session.append('assistant/message',{
      turn,step,
      message:createAssistantMessage({
        content:attempt.blocks(),
        source:{provider:selection.provider,model:selection.model,
          ...(attempt.replayState===undefined?{}:{replayState:attempt.replayState})},
      }),
      stream:attempt.stream,
      ...(attempt.usage===undefined?{}:{usage:attempt.usage}),
    },{surfaceOp:'append'}).seq)
    committed=true
  }
  function closeAttempt(interrupted=false) {
    if(!attempt || attempt.ended) return
    const content=interrupted?attempt.interruptedBlocks?.()??[]:[]
    if(content.length>0) {
      attempt.settle('assistant/message',()=>session.append('assistant/message',{
        turn,step,message:createAssistantMessage({
          content, source:{provider:selection.provider,model:selection.model,
            ...(attempt.replayState===undefined?{}:{replayState:attempt.replayState})},
        }), interrupted:true, stream:attempt.stream,
        ...(attempt.usage===undefined?{}:{usage:attempt.usage}),
      },{surfaceOp:'append'}).seq)
    } else {
      attempt.settle('assistant/attempt',()=>session.append('assistant/attempt',{turn,step,stream:attempt.stream}).seq)
    }
  }
  function prepareFinish(finishChunk) {
    if(finishChunk.type!=='finish'||admittedFinish!==undefined)throw Error('PAIR invalid terminal model chunk')
    const terminal=onChunk(finishChunk)
    if(terminal.finish.kind==='error'||terminal.finish.kind==='aborted')closeAttempt()
    admittedFinish=finishChunk
    return terminal
  }
  function retryAttempt() {
    if(admittedFinish===undefined)throw Error('PAIR retry requires a finished attempt')
    closeAttempt()
    attempt=undefined
    terminalChunk=false
    admittedFinish=undefined
  }
  return {
    update:{context:{...context,tools:bridge.tools}},
    stream(model,piContext,options){return openStream(model,piContext,options,onChunk,prepareFinish,retryAttempt)},
    onEvent:bridge.onEvent,
    finish({message}) {
      const disposition=bridge.finish()
      if(message.stopReason==='error'||message.stopReason==='aborted'){
        closeAttempt(signal.aborted)
        return disposition
      }
      signal.throwIfAborted()
      settle()
      return disposition
    },
    fail(error) {
      bridge.close(error)
      closeAttempt(signal.aborted)
    },
  }
}
