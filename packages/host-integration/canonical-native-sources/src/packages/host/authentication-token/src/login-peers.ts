/** Token's live browser logins, their directory bindings and accepted connections. */
import { Socket } from 'node:net'
import type { Duplex } from 'node:stream'
import { FiberState, type Context } from '@deepseek-ai/cordis'
import type { ConnectionTrustRequest, PeerScope } from '@deepseek-ai/dsh-client-connection'
import type {} from '@deepseek-ai/dsh-device-hub'
import type { DeviceId, DeviceLogin } from '@deepseek-ai/dsh-device-hub/types'
import { HarnessError } from '@deepseek-ai/dsh-error'
import type { BrowserSessionCredential } from './browser-auth.ts'
import { captureNativeProfileUse } from './native-profile-use.ts'

interface Login {
  readonly fingerprint: string
  readonly peer: PeerScope
  readonly carriers: Map<Socket, () => void>
  readonly requests: Set<AbortSignal>
  readonly upgrades: Map<Duplex, { closed: Promise<void>; dispatching: boolean }>
  device: DeviceLogin
  expiresAt: number
  expiry?: NodeJS.Timeout
  closing?: Promise<void>
  naturalUpdate?: { run(): Promise<void> }
}

// Node caps a single timeout at 2^31 - 1 milliseconds.
const MAX_TIMER_DELAY = 2_147_483_647

function mergeDisplay(
  current: DeviceLogin, reported: DeviceLogin,
): DeviceLogin {
  const platform = reported.platform ?? current.platform
  const platformVersion = reported.platformVersion ?? (platform === current.platform ? current.platformVersion : undefined)
  const model = reported.model ?? current.model
  const name = reported.browser?.name ?? current.browser?.name
  const knownVersion = name === current.browser?.name ? current.browser?.version : undefined
  const reportedVersion = reported.browser?.version
  const version = reportedVersion === undefined || knownVersion?.startsWith(`${reportedVersion}.`)
    ? knownVersion : reportedVersion
  if (platform === current.platform && platformVersion === current.platformVersion && model === current.model
    && name === current.browser?.name && version === current.browser?.version) return current
  const { id, kind, secure, loginAt, lastKnownDeviceId } = current
  let browser: DeviceLogin['browser']
  if (name !== undefined) browser = { name, ...version === undefined ? {} : { version } }
  return {
    id, kind, secure,
    ...loginAt === undefined ? {} : { loginAt },
    ...lastKnownDeviceId === undefined ? {} : { lastKnownDeviceId },
    ...platform === undefined ? {} : { platform },
    ...platformVersion === undefined ? {} : { platformVersion },
    ...model === undefined ? {} : { model },
    ...browser === undefined ? {} : { browser },
  }
}

/** Owns one live Peer for each admitted Token browser login. */
export class TokenLoginPeers {
  private readonly logins = new Map<string, Login>()
  private readonly owned = new WeakMap<PeerScope, Login>()
  // Actual launcher lifetime, captured from this owner at construction.
  // Returned Peer cleanup can outlive this activation and its login map.
  private readonly profileUse: ReturnType<typeof captureNativeProfileUse>

  /**
   * Join outstanding browser transport shutdown when Token unloads.
   * @param ctx - Token's activation, which owns its browser Peers.
   * @param closeTimeoutMs - time allowed for graceful and forced transport shutdown respectively.
   */
  constructor(private readonly ctx: Context, private readonly closeTimeoutMs: number) {
    this.profileUse = captureNativeProfileUse(ctx)
    ctx.effect(() => async () => {
      await Promise.all(Array.from(this.logins.keys(), key => this.disconnect(key)))
    }, 'authentication-token: browser Peers')
  }

  /** The exact existing original authenticated HTTP carrier, not an upgrade. */
  ownsLiveUpdateHttpCarrier(peer:PeerScope,socket:Duplex,eligible:(fingerprint:string,expiresAt:number)=>boolean):boolean {
    const login=this.owned.get(peer)
    return this.ctx.fiber.uid!==null&&this.ctx.fiber.state===FiberState.ACTIVE&&!!login&&login.peer===peer&&
      this.logins.size===1&&this.logins.get(login.fingerprint)===login&&!login.closing&&!login.naturalUpdate&&
      !peer.signal.aborted&&login.expiresAt>Date.now()&&socket instanceof Socket&&!socket.destroyed&&!socket.closed&&
      socket.readable&&socket.writable&&login.carriers.has(socket)&&!login.upgrades.has(socket)&&eligible(login.fingerprint,login.expiresAt)
  }

  /** Exact original login and mux, without admission, renewal, or directory mutation. */
  observeLateUpdateLogin(peer:PeerScope,mux:Duplex,credential:BrowserSessionCredential,device:DeviceLogin,eligible:(fingerprint:string,expiresAt:number)=>boolean):boolean {
    const login=this.owned.get(peer)
    return this.ctx.fiber.uid!==null&&this.ctx.fiber.state===FiberState.ACTIVE&&!!login&&login.peer===peer&&
      this.logins.size===1&&this.logins.get(login.fingerprint)===login&&!login.closing&&!login.naturalUpdate&&
      !peer.signal.aborted&&login.fingerprint===credential.fingerprint&&credential.expiresAt<=login.expiresAt&&credential.expiresAt>Date.now()&&
      login.expiresAt>Date.now()&&login.upgrades.size===1&&login.upgrades.has(mux)&&mux instanceof Socket&&
      !mux.destroyed&&!mux.closed&&mux.readable&&mux.writable&&login.carriers.has(mux)&&
      mergeDisplay(login.device,device)===login.device&&eligible(login.fingerprint,login.expiresAt)
  }

  /** Attach precisely the already-verified existing login's actual HTTP carrier. */
  admitLateUpdateHttp(peer:PeerScope,mux:Duplex,request:ConnectionTrustRequest,credential:BrowserSessionCredential,device:DeviceLogin,eligible:(fingerprint:string,expiresAt:number)=>boolean):PeerScope|undefined {
    const socket=request.socket
    if(request.signal?.aborted||!(socket instanceof Socket)||socket===mux||socket.destroyed||socket.closed||!socket.readable||!socket.writable||
      !this.observeLateUpdateLogin(peer,mux,credential,device,eligible))return undefined
    const login=this.owned.get(peer)!
    if(login.upgrades.has(socket))return undefined
    this.hold(login,socket)
    return peer
  }

  // The actual previous authenticated browser login, never a replacement.
  // Arm the existing native Fiber witness but enter ONLY when the original
  // last carrier releases normally. No forced disconnect or timeout fallback.
  prepareNaturalUpdateRetirement(peer: PeerScope, finalSocket:Socket, permit: { kind?:string; valid(): boolean; closeThroughOriginalOwner(close:()=>Promise<void>):Promise<{kind:string;reason?:string}> }) {
    const login=this.owned.get(peer)
    if(!login||this.logins.size!==1||this.logins.get(login.fingerprint)!==login||login.closing||login.naturalUpdate||
      peer.signal.aborted||!login.carriers.has(finalSocket)||!permit.valid())return undefined
    let terminal=false,failed=false
    let nativeRootMemberReceipt: {kind:string;reason?:string}|undefined
    const update={run:async()=>{
      try {
        const receipt=await permit.closeThroughOriginalOwner(()=>this.profileUse.through(()=>login.peer.dispose()))
        const rootMember=permit.kind==='observed-native-owned-root-member-closure'
        if(rootMember)nativeRootMemberReceipt={kind:receipt.kind,...receipt.reason?{reason:receipt.reason}:{}}
        terminal=rootMember?receipt.kind==='closed-native-owned-root-member-qualification':receipt.kind==='closed-native-named-fiber-qualification'
        if(rootMember&&!terminal&&process.env.PAIR_M27_CARRIER_FIRST_QUALIFICATION==='1')console.error('PAIR_NATIVE_ROOT_MEMBER_CLOSE_UNCONFIRMED',receipt.kind,receipt.reason??'no-reason')
        if(receipt.kind==='blocked')await this.profileUse.through(()=>login.peer.dispose())
        failed=!terminal
      } catch {
        failed=true
        throw Error('PAIR_TOKEN_NATURAL_PEER_RETIREMENT_UNCONFIRMED')
      }
    }}
    login.naturalUpdate=update
    return {
      // No alternate owner or new Peer is eligible. WebServer must prove
      // the exact raw roster and native HTTP idle classification itself.
      closeExactIdleCarriers:(close:(sockets:readonly Socket[])=>boolean)=>{
        if(process.env.PAIR_M29_LIVE_BROWSER_QUALIFICATION!=='1'||terminal||failed||login.naturalUpdate!==update||
          this.logins.size!==1||this.logins.get(login.fingerprint)!==login||login.closing||peer.signal.aborted||
          login.requests.size||login.upgrades.size||login.expiry||!permit.valid())return false
        return close([...login.carriers.keys()])
      },
      valid:()=>login.naturalUpdate===update&&!failed,
      terminal:()=>terminal&&!failed&&this.logins.size===0&&peer.signal.aborted,
      observe:()=>({terminal,failed,...nativeRootMemberReceipt?{nativeRootMemberReceipt}:{},logins:this.logins.size,carriers:login.carriers.size,requests:login.requests.size,upgrades:login.upgrades.size,expiry:!!login.expiry,closing:!!login.closing,peerAborted:peer.signal.aborted,finalCarrierDestroyed:finalSocket.destroyed,finalCarrierRetained:login.carriers.has(finalSocket),carrierStates:[...login.carriers.keys()].map(socket=>({final:socket===finalSocket,destroyed:socket.destroyed,readyState:socket.readyState,timeout:socket.timeout,bytesRead:socket.bytesRead,bytesWritten:socket.bytesWritten}))}),
      cancelBeforeRelease:()=>{
        if(login.naturalUpdate!==update||this.logins.get(login.fingerprint)!==login||terminal||failed)return false
        delete login.naturalUpdate;return true
      },
    }
  }

  updateQuiet():boolean { return this.logins.size===0 }

  /**
   * Register existing live Peers when the directory mounts and follow their identified devices.
   * @param scope - optional Hub activation receiving the current set of admitted logins.
   * @param identified - records the directory's identified device against its Token credential.
   */
  attachHub(scope: Context, identified: (fingerprint: string, deviceId: DeviceId) => void): void {
    const hub = this.ctx.reflect.trace(scope.deviceHub)
    for (const login of this.logins.values()) {
      if (!login.peer.signal.aborted && !login.closing) hub.bindLogin(login.peer, login.device)
    }
    const remember = (login: Login, deviceId: DeviceId) => {
      login.device = { ...login.device, lastKnownDeviceId: deviceId }
      identified(login.fingerprint, deviceId)
    }
    scope.deviceHub.observeLifecycle((event) => {
      if (event.type === 'identified') {
        for (const login of this.logins.values()) {
          if (login.peer.id === event.peerId) { remember(login, event.deviceId); break }
        }
      } else if (event.type === 'snapshot') {
        const devices = new Map(event.bindings.map(binding => [binding.peerId, binding.deviceId]))
        for (const login of this.logins.values()) {
          const id = devices.get(login.peer.id)
          if (id && id !== login.device.id) remember(login, id)
        }
      }
    })
  }

  /**
   * Select the verified login’s Peer and expose it to the directory before accepting its carrier.
   * @param request - request that supplied the verified Cookie.
   * @param credential - verified browser credential accepted by Token's logout ledger.
   * @param device - directory registration from the admitted credential and request headers.
   * @returns the Peer for this login, or undefined if the admission ended before registration.
   */
  admit(request: ConnectionTrustRequest, credential: BrowserSessionCredential, device: DeviceLogin): PeerScope | undefined {
    const unavailable = () => request.signal?.aborted || request.socket?.destroyed || credential.expiresAt <= Date.now()
    if (unavailable() || this.ctx.fiber.uid === null || this.ctx.fiber.state === FiberState.UNLOADING) return
    const { fingerprint, expiresAt } = credential
    const previous = this.logins.get(fingerprint)
    if (previous?.closing || previous?.peer.signal.aborted) return
    const login = previous ?? this.create(fingerprint, device, expiresAt)
    const current = login.device
    const enriched = previous ? mergeDisplay(current, device) : device
    let accepted = false
    try {
      if (!previous || enriched !== current) {
        this.ctx.get('deviceHub')?.bindLogin(login.peer, enriched)
        // A synchronous directory listener can identify this login during registration.
        login.device = login.device === current ? enriched : mergeDisplay(login.device, enriched)
      }
      // Binding can synchronously notify plugins that close this Peer or cancel the request.
      if (login.closing || login.peer.signal.aborted || unavailable()) return
      login.expiresAt = Math.max(login.expiresAt, expiresAt)
      if (request.socket instanceof Socket) this.hold(login, request.socket)
      else if (request.signal) this.holdRequest(login, request.signal)
      else if (!login.expiry && !login.carriers.size) this.scheduleExpiry(login)
      accepted = true
      return login.peer
    } finally {
      if (!accepted && !previous) this.release(login)
    }
  }

  /**
   * Verify Token's browser upgrade and keep its socket revocable through dispatch and protocol use.
   * @param socket - transport passed to the WebServer upgrade listener.
   * @param peer - admitted Peer, when the route requires one.
   * @param verify - recheck the presented browser Cookie against Token’s logout ledger.
   * @param next - remaining upgrade listeners and protocol handler.
   */
  async upgrade(
    socket: Duplex, peer: PeerScope | undefined, verify: () => BrowserSessionCredential | undefined, next: () => Promise<void>,
  ): Promise<void> {
    const login = peer && this.owned.get(peer)
    if (!login) { await next(); return }
    if (login.peer.signal.aborted || login.closing || socket.destroyed || verify()?.fingerprint !== login.fingerprint) {
      socket.destroy()
      return
    }
    const closed = Promise.withResolvers<undefined>()
    const upgrade = { closed: closed.promise, dispatching: true }
    login.upgrades.set(socket, upgrade)
    socket.once('close', () => {
      login.upgrades.delete(socket)
      closed.resolve(undefined)
      this.release(login)
    })
    try { await next() } finally { upgrade.dispatching = false }
  }

  /**
   * Keep an expired or revoked login manageable while its Peer still needs shutdown.
   * @param fingerprint - verified Token login key.
   * @returns whether this Token instance still owns the Peer.
   */
  hasPeer(fingerprint: string): boolean {
    return this.logins.has(fingerprint)
  }

  /**
   * Release a revoked login and confirm its accepted connections have closed.
   * @param fingerprint - login whose revoked Cookie is already ineligible for admission.
   * @returns after the Peer and each upgraded transport close. Failed shutdown can be retried.
   */
  async disconnect(fingerprint: string): Promise<void> {
    const login = this.logins.get(fingerprint)
    if (!login) return
    login.closing ??= this.profileUse.through(() => Promise.resolve().then(() => this.close(login)).then(() => {
      this.logins.delete(fingerprint)
    }).finally(() => { delete login.closing }))
    // Cancel pending handshakes before any downstream listener can dispatch them.
    for (const [socket, upgrade] of login.upgrades) if (upgrade.dispatching) socket.destroy()
    await login.closing
  }

  private create(fingerprint: string, device: DeviceLogin, expiresAt: number): Login {
    const peer = this.ctx.connection.createPeer({ principal: { kind: 'owner' } })
    const login: Login = { peer, fingerprint, device, expiresAt, carriers: new Map(), requests: new Set(), upgrades: new Map() }
    this.logins.set(fingerprint, login)
    this.owned.set(peer, login)
    peer.signal.addEventListener('abort', () => {
      clearTimeout(login.expiry)
      for (const [socket, close] of login.carriers) socket.off('close', close)
      login.carriers.clear()
      login.requests.clear()
      if (login.closing || this.logins.get(fingerprint) !== login) return
      if (login.upgrades.size) {
        void this.disconnect(fingerprint).catch((error: unknown) => { this.ctx.logger.warn('Token browser transport shutdown failed', error) })
      } else {
        this.logins.delete(fingerprint)
      }
    }, { once: true })
    return login
  }

  private hold(login: Login, socket: Socket): void {
    if (login.carriers.has(socket)) return
    clearTimeout(login.expiry)
    delete login.expiry
    const close = () => {
      login.carriers.delete(socket)
      this.release(login)
    }
    login.carriers.set(socket, close)
    socket.once('close', close)
  }

  private holdRequest(login: Login, signal: AbortSignal): void {
    if (login.requests.has(signal)) return
    login.requests.add(signal)
    signal.addEventListener('abort', () => {
      login.requests.delete(signal)
      this.release(login)
    }, { once: true, signal: login.peer.signal })
  }

  private scheduleExpiry(login: Login): void {
    const remaining = login.expiresAt - Date.now()
    if (remaining <= 0) {
      delete login.expiry
      this.release(login)
    } else login.expiry = setTimeout(() => { this.scheduleExpiry(login) }, Math.min(remaining, MAX_TIMER_DELAY)).unref()
  }

  private release(login: Login): void {
    if (login.carriers.size || login.requests.size || login.upgrades.size || login.expiry) return
    if (login.closing || this.logins.get(login.fingerprint) !== login) return
    this.logins.delete(login.fingerprint)
    void this.profileUse.through(() => login.naturalUpdate?login.naturalUpdate.run():login.peer.dispose()).catch((error: unknown) => { this.ctx.logger.warn('Token browser Peer disposal failed', error) })
  }

  private async close(login: Login): Promise<void> {
    let force: NodeJS.Timeout | undefined
    let deadline: NodeJS.Timeout | undefined
    const timeout = new Promise<never>((_, reject) => {
      force = setTimeout(() => {
        for (const socket of login.upgrades.keys()) socket.destroy()
        deadline = setTimeout(() => {
          reject(new HarnessError('Token could not confirm browser transport shutdown.', 'TOKEN_LOGIN_CLOSE_FAILED'))
        }, this.closeTimeoutMs)
      }, this.closeTimeoutMs)
    })
    try {
      const [disposed] = await Promise.race([
        Promise.allSettled([login.peer.dispose(), ...Array.from(login.upgrades.values(), upgrade => upgrade.closed)]), timeout,
      ])
      if (disposed.status === 'rejected') throw disposed.reason
    } finally {
      clearTimeout(force)
      clearTimeout(deadline)
    }
  }
}
