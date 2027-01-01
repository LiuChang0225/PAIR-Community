/** Ordered credential verification, independent of Connection's transport and source policy. */
import { Context, Service, symbols, FiberState } from '@deepseek-ai/cordis'
import type { PeerScope } from '@deepseek-ai/dsh-typert-protocol'
import type { AuthenticationProvider, ConnectionTrustRequest, PeerAdmission } from './rpc.ts'

/** Credential verifier registry whose registrations belong to the calling plugin. */
export class ConnectionAuthentication extends Service {
  private readonly providers = new Set<{ readonly provider: AuthenticationProvider }>()
  private readonly owner: Context
  private disposed = false
  private updateFence: object | undefined

  /** @param ctx - scope owning the credential registry and its lifetime. */
  constructor(ctx: Context) {
    super(ctx, 'connection:authentication')
    this.owner = ctx
    ctx.effect(() => () => {
      this.disposed = true
      this.providers.clear()
    }, 'client-connection: authentication registry')
  }

  fenceForUpdate(): { valid(): boolean; empty(): boolean; reopen(): void } {
    if (this.updateFence !== undefined || this.disposed) throw Error('PAIR_CONNECTION_UPDATE_FENCED')
    const token = {}, fiber = this.owner.fiber, uid = fiber.uid
    const original = <T extends object>(value: T | undefined): T | undefined => value && (Reflect.get(value, symbols.original) ?? value) as T
    const prior = new Set(this.providers)
    this.updateFence = token
    const valid = (): boolean => this.updateFence === token && !this.disposed && uid !== null &&
      fiber.uid === uid && fiber.state === FiberState.ACTIVE &&
      original(this.owner.get('connection:authentication')) === original(this) && [...this.providers].every(row => prior.has(row))
    return { valid, empty: () => valid() && this.providers.size === 0, reopen: () => { if (!valid()) throw Error('PAIR_CONNECTION_UPDATE_FENCE_INVALID'); this.updateFence = undefined } }
  }

  /**
   * Add a credential verifier after the existing registrations.
   * @param provider - verifier owning its credential and Peer selection.
   * @returns disposer withdrawing this registration; the calling scope also withdraws it on unload.
   */
  register(provider: AuthenticationProvider): () => Promise<void> {
    if (this.updateFence !== undefined) throw Error('PAIR_CONNECTION_UPDATE_FENCED')
    return this.ctx.effect(() => {
      if (this.disposed || this.owner.fiber.uid === null) throw new Error('connection: authentication registry is disposed')
      const entry = { provider }
      this.providers.add(entry)
      return () => { this.providers.delete(entry) }
    }, 'client-connection: authentication provider')
  }

  /** Read-only proof of the sole original Token registration under the existing fence. */
  observesOnlyFencedProvider(provider:AuthenticationProvider):boolean {
    return this.updateFence!==undefined&&!this.disposed&&this.owner.fiber.uid!==null&&this.owner.fiber.state===FiberState.ACTIVE&&
      this.providers.size===1&&[...this.providers].every(row=>row.provider===provider)
  }

  /**
   * Verify credentials without applying an HTTP response or source policy.
   * @param request - current carrier headers and cancellation facts.
   * @returns the first live Peer, 401 if no provider accepts, or 503 when verification failed without success.
   */
  authenticate(request: ConnectionTrustRequest): PeerAdmission {
    if (this.disposed || this.owner.fiber.uid === null || request.signal?.aborted || request.socket?.destroyed) return { rejection: 401 }
    let failed = false
    for (const entry of [...this.providers]) {
      if (!this.providers.has(entry)) continue
      let peer: PeerScope | undefined
      try { peer = entry.provider.authenticate(request) } catch (error) {
        this.owner.logger.warn('Connection authentication provider failed', error)
        failed = true
      }
      // oxlint-disable-next-line typescript/no-unnecessary-condition -- verification may reenter and dispose the owner.
      if (this.disposed || this.owner.fiber.uid === null || request.signal?.aborted || request.socket?.destroyed) return { rejection: 401 }
      if (this.providers.has(entry) && peer !== undefined && !peer.signal.aborted) return { peer }
    }
    return { rejection: failed ? 503 : 401 }
  }
}

declare module '@deepseek-ai/cordis' {
  interface Context {
    /** Credential verification shared by Host transports and authentication plugins. */
    'connection:authentication': ConnectionAuthentication
  }
}

declare module './rpc.ts' {
  interface HostConnectionHandle {
    /** Credential verifier sub-service; consumers inject `connection:authentication`. */
    readonly authentication: ConnectionAuthentication
  }
}

export default ConnectionAuthentication
