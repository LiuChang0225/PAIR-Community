// One invocation per host turn. Pi decides if a tool result warrants another
// request. Host callbacks provide and persist facts, not a second model loop.
export async function drivePairTurn({runAgentLoop, runAgentLoopContinue, context, model, signal, host}) {
  signal.throwIfAborted()
  // A null openStep means the host drained steering before admission.
  // Pi has no cancel-this-dispatch result in prepareRequest; unwind locally
  // without treating the skip as a failed request or cancelling the session.
  const noFurtherStep = Symbol('PAIR no further admitted step')
  let active
  let steps = 0
  try {
    const engine = runAgentLoop ? runAgentLoop.bind(undefined, []) : runAgentLoopContinue
    return await engine({ ...context, messages: [...context.messages] }, {
      model,
      convertToLlm: messages => messages,
      async prepareRequest(request, requestSignal) {
        if (active) throw new Error('PAIR prior tool round still open')
        signal.throwIfAborted()
        active = await host.openStep({ ...request, step: ++steps }, requestSignal ?? signal)
        if (active === null) throw noFurtherStep
        return active.update
      },
      async finishTurn(result) {
        if (!active) throw new Error('PAIR model response has no host step')
        const step = active
        const disposition = await step.finish(result)
        active = undefined
        // Pi owns continuation, except when the native tool or host explicitly concluded.
        if (disposition?.concluded) return {action:'end'}
        if (disposition?.continuation) return {action:'continue'}
      },
    }, async event => {
      if (active) await active.onEvent?.(event)
    }, signal, (model, context, options) => {
      if (!active) throw new Error('PAIR model request has no host step')
      return active.stream(model, context, options)
    })
  } catch (error) {
    if (error === noFurtherStep) return
    if (active) {
      try {
        await active.fail(error)
      } catch (cleanupError) {
        throw new AggregateError([error, cleanupError], 'PAIR turn and step recovery failed', { cause: error })
      }
    }
    throw error
  }
}
