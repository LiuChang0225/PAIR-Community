/** Ordered credential verification, independent of Connection's transport and source policy. */
import { Context, Service, symbols, FiberState } from '@deepseek-ai/cordis'
import type { PeerScope } from '@deepseek-ai/dsh-typert-protocol'
import type { AuthenticationProvider, ConnectionTrustRequest, PeerAdmission } from './rpc.ts'

type AuthenticationRegistration={readonly provider:AuthenticationProvider;readonly owner:Context['fiber'];readonly uid:number|null}
type FencedUpdateVerification={entry:AuthenticationRegistration;epoch:object;request:ConnectionTrustRequest;consumed:boolean}
const original=<T extends object>(value:T|undefined):T|undefined=>value&&(Reflect.get(value,symbols.original)??value) as T

/** Credential verifier registry whose registrations belong to the calling plugin. */
export class ConnectionAuthentication extends Service {
  private readonly providers = new Set<AuthenticationRegistration>()
  private readonly updateVerifications=new WeakMap<AbortSignal,FencedUpdateVerification>()
  private readonly owner: Context
  private disposed = false
  private updateFence: {prior:Set<AuthenticationRegistration>} | undefined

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
    const prior = new Set(this.providers), token={prior}, fiber = this.owner.fiber, uid = fiber.uid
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
      const owner=original(this.ctx.fiber)!
      const entry = {provider,owner,uid:owner.uid}
      this.providers.add(entry)
      return () => { this.providers.delete(entry) }
    }, 'client-connection: authentication provider')
  }

  private liveFencedRegistration(entry:AuthenticationRegistration,epoch:object):boolean {
    return this.updateFence===epoch&&!this.disposed&&this.owner.fiber.uid!==null&&this.owner.fiber.state===FiberState.ACTIVE&&
      original(this.owner.get('connection:authentication'))===original(this)&&this.updateFence.prior.has(entry)&&this.providers.has(entry)&&
      entry.uid!==null&&entry.owner.uid===entry.uid&&entry.owner.state===FiberState.ACTIVE
  }

  private fencedCallerRegistration(provider:AuthenticationProvider):AuthenticationRegistration|undefined {
    const epoch=this.updateFence,owner=original(this.ctx.fiber)
    if(!epoch||!owner)return undefined
    const entries=[...this.providers].filter(entry=>entry.provider===provider)
    return entries.length===1&&entries[0]!.owner===owner&&this.liveFencedRegistration(entries[0]!,epoch)?entries[0]:undefined
  }

  /** Read-only proof of this caller's original registration under the existing fence. */
  observesFencedProvider(provider:AuthenticationProvider):boolean{return this.fencedCallerRegistration(provider)!==undefined}

  /** Reserve exactly one normal verification of the actual request by its
   * original registered owner. The ordinary Connection trust-policy route
   * remains in charge; a failed selected verifier never falls through. */
  prepareFencedUpdateVerification(provider:AuthenticationProvider,request:ConnectionTrustRequest):boolean {
    const signal=request.signal,epoch=this.updateFence,entry=this.fencedCallerRegistration(provider)
    if(!signal||signal.aborted||!request.socket||request.socket.destroyed||!epoch||!entry||this.updateVerifications.has(signal))return false
    const selected={entry,epoch,request:Object.freeze({...request}),consumed:false}
    this.updateVerifications.set(signal,selected)
    // Native Web/Connection authorization is synchronous. Retain a weak
    // consumed tombstone even when source trust refuses before authenticate.
    queueMicrotask(()=>{selected.consumed=true})
    return true
  }

  /**
   * Verify credentials without applying an HTTP response or source policy.
   * @param request - current carrier headers and cancellation facts.
   * @returns the first live Peer, 401 if no provider accepts, or 503 when verification failed without success.
   */
  authenticate(request: ConnectionTrustRequest): PeerAdmission {
    if (this.disposed || this.owner.fiber.uid === null || request.signal?.aborted || request.socket?.destroyed) return { rejection: 401 }
    const selected=request.signal&&this.updateVerifications.get(request.signal)
    if(selected){
      const {entry,epoch,request:prior}=selected,consumed=selected.consumed
      selected.consumed=true
      if(consumed||prior.signal!==request.signal||prior.socket!==request.socket||prior.headers!==request.headers||prior.method!==request.method||prior.url!==request.url||
        !this.liveFencedRegistration(entry,epoch))return {rejection:401}
      try{
        const peer=entry.provider.authenticate(request)
        if(peer===undefined||peer.signal.aborted||request.signal?.aborted||request.socket?.destroyed||!this.liveFencedRegistration(entry,epoch))return {rejection:401}
        return {peer}
      }catch(error){this.owner.logger.warn('Connection authentication provider failed',error);return {rejection:503}}
    }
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
