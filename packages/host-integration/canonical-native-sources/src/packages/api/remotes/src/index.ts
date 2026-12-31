/** Host BFF entry and Loader shell for the Remote contribution assembly. */

import { homedir } from 'node:os'
import type { Context } from '@deepseek-ai/cordis'
import type { Agent } from '@deepseek-ai/dsh-agent'
import type {
  TypertRemoteEventDispatch,
  TypertRemoteEventInvocation,
  TypertRemoteEventOutcome,
  TypertRemoteEventSource,
} from '@deepseek-ai/dsh-api-gateway'
import { Deque } from '@deepseek-ai/dsh-deque'
import { carrierKeyOf } from '@deepseek-ai/dsh-scope'
import { isJsonValue, type JsonValue } from '@deepseek-ai/dsh-util-values'
import { API_REMOTE_FORWARDED_EVENTS } from './remote-events.ts'

// The owner packages' client-safe `./types` exports carry the cordis `Events`
// declarations for every allowlisted event. Pulling them into this face is what
// makes the shape assertion below judge real signatures rather than an empty
// event vocabulary.
import type {} from '@deepseek-ai/dsh-commands/types'
import type {} from '@deepseek-ai/dsh-cordis-host-runner/types'
import type {} from '@deepseek-ai/dsh-credentials/types'
import type {} from '@deepseek-ai/dsh-goal/types'
import type {} from '@deepseek-ai/dsh-llm/types'
import type {} from '@deepseek-ai/dsh-agent-preset-registry/types'
import type {} from '@deepseek-ai/dsh-permission-presets/types'
import type {} from '@deepseek-ai/dsh-settings/types'
import type {} from '@deepseek-ai/dsh-user-approval'
import type {} from '@deepseek-ai/dsh-user-questions'
import type {} from '@deepseek-ai/dsh-web/types'
export type {} from '@deepseek-ai/dsh-api-session-controller/types'

export { API_REMOTE_FORWARDED_EVENTS } from './remote-events.ts'
export type { ApiRemoteForwardedEvent } from './types.ts'

/** Required Host service: the Gateway owns the physical Remote stream mux. */
export const inject = ['typertGateway']

/** Host plugin body registering this application's selected Cordis event source. */
export function apply(ctx: Context): void {
  ctx.effect(
    () => ctx.typertGateway.registerRemoteEvents(remoteEventSource(ctx), { home: homedir() }),
    'api-remotes: forwarded Cordis event source',
  )
}

/** Create the sole queue and listener set consumed by the registered Gateway. */
function remoteEventSource(ctx: Context): TypertRemoteEventSource {
  return (signal) => {
    const queue = new RemoteEventQueue()
    const disposers = API_REMOTE_FORWARDED_EVENTS.map((entry) => {
      const { event, mode } = entry
      if (mode === 'emit') {
        const resources = 'resources' in entry ? entry.resources : undefined
        return ctx.on(event as never, ((...args: unknown[]) => {
          const finish = queue.beginAccepted()
          try { queue.push({ event, args: assertJsonArgs(event, args), ...resources === undefined ? {} : { resources } }) }
          finally { finish() }
        }) as never)
      }
      return ctx.on(event as never, (function (
        this: unknown,
        request: object,
        next: () => unknown,
      ) {
        const finish = queue.beginAccepted()
        let transferred = false
        try {
        const carrierAgent = carrierKeyOf(this)
        if (carrierAgent === undefined) {
          // Preserve ordinary synchronous return; only returned asynchronous
          // work belongs to this actual listener lifetime.
          const result = next()
          if (result && typeof (result as PromiseLike<unknown>).then === 'function') {
            transferred = true
            return Promise.resolve(result).finally(finish)
          }
          return result
        }
        const agent = (request as { readonly agent?: Agent }).agent
        if (agent === undefined || agent !== carrierAgent) {
          throw new TypeError(`forwarded scoped event ${JSON.stringify(event)} must carry its Agent directly`)
        }
        const pending = forwardWaterfall(
          queue,
          event,
          request,
          { value: agent.ctx, subject: agent, agentId: agent.id },
          next,
        )
        transferred = true
        return pending.finally(finish)
        } finally { if (!transferred) finish() }
      }) as never)
    })
    const iterator = queue.iterate(signal, () => {
      for (const dispose of disposers) dispose()
    })
    // Qualification seam on the exact original source iterator registered
    // to this Gateway. No second source, no public Remote service.
    return Object.assign(iterator, { fenceForUpdateRemotes: () => queue.fenceForUpdate(signal, ctx.fiber) })
  }
}

/** One pull-driven queue bridging synchronous Cordis listeners to an AsyncIterable. */
class RemoteEventQueue {
  private readonly buffer = new Deque<TypertRemoteEventDispatch>()
  private waiter: (() => void) | undefined
  private done = false
  private accepted = 0
  private updateGeneration = 0
  private updateFence: object | undefined
  private updateFiniteTerminal=false
  private updateCleanupComplete=false
  private updateRetireInvalid=false

  beginAccepted(): () => void {
    // A publication admitted before actual native listener removal is
    // still authoritative. Preserve its ordinary delivery, invalidate the
    // prebound terminal rather than making push() silently return false.
    if(this.updateFiniteTerminal)this.updateRetireInvalid=true
    ++this.accepted
    ++this.updateGeneration
    let active = true
    return () => { if (active) { active = false; --this.accepted } }
  }

  /** A reversible source observation, never a publisher admission fence.
   * New committed notifications and accepted waterfall continuations still
   * run normally; they invalidate the earlier quiet observation. */
  fenceForUpdate(signal: AbortSignal, owner: Context['fiber']) : { valid: () => boolean; retire: (check: () => void) => void; confirmRetired: () => boolean; retirementFailed: () => boolean; quiet: () => boolean; drained: () => boolean; reopen: () => void; } {
    if (this.done || signal.aborted || owner.uid === null || owner.inertia !== undefined || this.updateFence !== undefined) throw new Error('PAIR_REMOTES_UPDATE_SOURCE_UNAVAILABLE')
    const epoch = this.updateFence = {}
    const generation = this.updateGeneration
    const uid = owner.uid, state = owner.state
    const valid = () => this.updateFence === epoch && (!this.done||this.updateFiniteTerminal) && !signal.aborted && owner.uid === uid && owner.state === state && owner.inertia === undefined
    const drained=()=>valid()&&!this.done&&this.accepted===0&&this.buffer.size===0&&this.waiter!==undefined
    const confirmed=()=>valid()&&this.updateFiniteTerminal&&!this.updateRetireInvalid&&this.done&&this.updateCleanupComplete&&this.accepted===0&&this.buffer.size===0&&this.waiter===undefined
    return {
      valid,
      retire: (check:()=>void) => {
        if(!drained()||this.updateFiniteTerminal)throw Error('PAIR_REMOTES_UPDATE_TERMINAL_UNCONFIRMED')
        check()
        if(!drained())throw Error('PAIR_REMOTES_UPDATE_TERMINAL_UNCONFIRMED')
        this.updateFiniteTerminal=true;this.waiter?.()
      },
      confirmRetired:confirmed,
      retirementFailed:()=>!valid()||this.updateRetireInvalid,
      quiet: () => valid() && this.updateGeneration === generation && this.accepted === 0 && this.buffer.size === 0 && this.waiter !== undefined,
      // Observe normal publication drain without renewing or treating it as
      // global publisher admission or authorization to end the source.
      drained: () => valid() && this.accepted === 0 && this.buffer.size === 0 && this.waiter !== undefined,
      reopen: () => {
        if (!valid()||this.updateFiniteTerminal) throw new Error('PAIR_REMOTES_UPDATE_SOURCE_INVALID')
        this.updateFence = undefined
      },
    }
  }

  push(frame: TypertRemoteEventDispatch): boolean {
    if (this.done) return false
    this.buffer.pushBack(frame)
    this.waiter?.()
    return true
  }

  private end(reason: unknown): void {
    if (this.done) return
    this.done = true
    while (this.buffer.size > 0) {
      const dispatch = this.buffer.popFront() as TypertRemoteEventDispatch
      if ('context' in dispatch) dispatch.reject(reason)
    }
    this.waiter?.()
  }

  async *iterate(signal: AbortSignal, cleanup: () => void): AsyncGenerator<TypertRemoteEventDispatch> {
    const abort = (): void => { this.end(remoteEventSourceEndReason(signal)) }
    signal.addEventListener('abort', abort, { once: true })
    try {
      while (true) {
        if (this.done || signal.aborted) return
        while (this.buffer.size > 0) yield this.buffer.popFront() as TypertRemoteEventDispatch
        if(this.updateFiniteTerminal&&!this.updateRetireInvalid&&this.accepted===0&&!signal.aborted){this.done=true;return}
        await new Promise<void>((resolve) => { this.waiter = resolve })
        this.waiter = undefined
      }
    } finally {
      signal.removeEventListener('abort', abort)
      this.end(remoteEventSourceEndReason(signal))
      cleanup()
      if(this.updateFiniteTerminal&&!signal.aborted)this.updateCleanupComplete=true
    }
  }
}

/**
 * Normalize an event-source shutdown for pending Host waterfalls.
 * @param signal - source lifetime whose reason wins after cancellation.
 * @returns the cancellation reason or an unexpected-end failure.
 */
function remoteEventSourceEndReason(signal: AbortSignal): unknown {
  if (signal.aborted) return signal.reason
  return new Error('api-remotes: forwarded Remote event source ended')
}

/** Bridge one Cordis waterfall listener through the Gateway-owned pending event. */
function forwardWaterfall(
  queue: RemoteEventQueue,
  event: string,
  request: object,
  context: TypertRemoteEventInvocation['context'],
  next: () => unknown,
): Promise<unknown> {
  const settled = Promise.withResolvers<unknown>()
  const dispatch: TypertRemoteEventInvocation = {
    event,
    request,
    context,
    resolve: (outcome: TypertRemoteEventOutcome) => {
      if (outcome.kind === 'result') {
        settled.resolve(outcome.value)
        return
      }
      void Promise.resolve().then(next).then(settled.resolve, settled.reject)
    },
    reject: settled.reject,
  }
  if (!queue.push(dispatch)) void Promise.resolve().then(next).then(settled.resolve, settled.reject)
  return settled.promise
}

/** Reject an allowlisted event whose runtime arguments are not lossless JSON data. */
function assertJsonArgs(event: string, args: readonly unknown[]): JsonValue[] {
  for (const [index, arg] of args.entries()) {
    if (!isJsonValue(arg)) {
      throw new Error(`forwarded host event "${event}" argument ${String(index)} is not lossless JSON data`)
    }
  }
  return args as JsonValue[]
}
