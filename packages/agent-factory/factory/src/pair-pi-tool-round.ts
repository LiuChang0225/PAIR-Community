import { isDeepStrictEqual } from 'node:util'
import type { ToolCallBlock } from '@deepseek-ai/dsh-llm'
import type { NativeToolBatch, NativeToolReply } from './native-tool-contract.ts'

type PiCall = { readonly id: string; readonly name: string; readonly arguments: unknown }
type NativeOutcome = NativeToolReply['results'][number]['result']

/**
 * In-memory bridge for one live runtime request. Capture the whole assistant
 * tool round before Pi schedules its parallel callbacks. No native handler
 * starts until every declared callback has arrived and matched the snapshot.
 * Never persist the executor or recover it from a Pi receipt.
 */
export function createPairPiToolRound(native: NativeToolBatch, signal: AbortSignal, callbackDeadlineMs = 10_000) {
  const used = new Set<string>()
  let finished = false
  let closed = false
  let round: {
    calls: readonly ToolCallBlock[]
    byId: ReadonlyMap<string, ToolCallBlock>
    arrived: Set<string>
    result: PromiseWithResolvers<NativeToolReply>
    deadline?: ReturnType<typeof setTimeout>
    dispatched?: boolean
  } | undefined
  const stop = () => {
    // After dispatch the native batch owns cancellation and must drain its
    // journal writes before the driver recovers missing results or closes.
    if (!round?.dispatched) close(signal.reason)
  }
  signal.addEventListener('abort', stop, { once: true })
  if (signal.aborted) stop()

  function close(error: unknown = new Error('PAIR tool round closed')) {
    closed = true
    signal.removeEventListener('abort', stop)
    if (round?.deadline !== undefined) clearTimeout(round.deadline)
    round?.result.reject(error)
    round = undefined
  }
  function capture(calls: readonly PiCall[]) {
    signal.throwIfAborted()
    if (closed || finished || round || calls.length === 0) {
      throw new Error('PAIR cannot start this tool round')
    }
    const ids = new Set<string>()
    const collected = calls.map(({ id, name, arguments: input }): ToolCallBlock => {
      if (!id || id.length > 256 || /[\p{Cc}\p{Cf}]/u.test(id) || used.has(id) || ids.has(id) ||
          !input || typeof input !== 'object' || Array.isArray(input)) {
        throw new Error('PAIR tool round contains an undeclared or invalid call')
      }
      ids.add(id)
      return { type: 'tool-call', id: id as ToolCallBlock['id'], name, arguments: JSON.stringify(input) }
    })
    for (const id of ids) used.add(id)
    const result = Promise.withResolvers<NativeToolReply>()
    // If no callback ever arrives (for example on stop), close still settles.
    void result.promise.catch(() => {})
    round = { calls: collected, byId: new Map(collected.map(call => [call.id, call])), arrived: new Set(), result }
  }
  async function invoke(call: PiCall): Promise<{ readonly outcome: NativeOutcome; readonly reply: NativeToolReply }> {
    signal.throwIfAborted()
    const active = round
    const expected = active?.byId.get(call.id)
    if (closed || !active || !expected || expected.name !== call.name || active.arrived.has(call.id) ||
        !isDeepStrictEqual(JSON.parse(expected.arguments), call.arguments)) {
      const error = new Error('PAIR tool callback does not match the captured round')
      close(error)
      throw error
    }
    active.arrived.add(call.id)
    if (active.arrived.size === active.calls.length) {
      if (active.deadline !== undefined) clearTimeout(active.deadline)
      void Promise.resolve().then(() => {
        signal.throwIfAborted()
        if (closed || round !== active) throw new Error('PAIR tool round closed')
        active.dispatched = true
        return native.execute(active.calls)
      }).then(reply => {
        if (reply.results.length !== active.calls.length ||
            reply.results.some((value, index) => value.callId !== active.calls[index]?.id)) {
          throw new Error('PAIR native tool outcomes did not match the captured round')
        }
        finished = reply.concluded
        if (round === active) round = undefined
        active.result.resolve(reply)
      }).catch(close)
    } else if (active.deadline === undefined) {
      // This only bounds waiting for Pi's local callbacks, never tool execution or approval.
      active.deadline = setTimeout(() => close(new Error('PAIR tool round callbacks did not arrive')), callbackDeadlineMs)
    }
    const reply = await active.result.promise
    signal.throwIfAborted()
    return { outcome: reply.results.find(result => result.callId === call.id)!.result, reply }
  }

  return { capture, invoke, close }
}
