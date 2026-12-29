/** React-free, validated mirror of the skill center HTTP state. @module */
import type { HostObservable } from '@deepseek-ai/dsh-client-ui-slots'
import { notifySubscribers } from '@deepseek-ai/dsh-client-store'
import { parseApplications, parseSnapshot } from '../schema.ts'
import type { PairApplicationList, PairApplicationView, SkillCenterAction, SkillCenterProblem, SkillCenterSnapshot, ContentItemView, ContentItemId } from '../types.ts'

/** Client transport failures and Host-reported reasons suitable for localized display. */
export type ClientProblem = SkillCenterProblem | 'network' | 'response'
/** Completion feedback retained independently from the main panel. */
export interface SkillCenterNotice {
  seq: number
  outcome: 'create-connector' | 'add-skill' | 'install' | 'update' | 'uninstall' | 'enable' | 'disable' | 'configure' | 'refresh' | 'failed' | 'unknown'
  readiness?: ContentItemView['readiness']
  problem?: ClientProblem
}
/** Published Client state; retained content stays visible during read failures. */
export interface SkillCenterClientState {
  snapshot: SkillCenterSnapshot | null
  applications: PairApplicationView[]
  loading: boolean
  error: ClientProblem | null
  applicationError: ClientProblem | null
  pending: { action: SkillCenterAction['action']; id?: ContentItemId } | null
  notice: SkillCenterNotice | null
}
/** Entry-private callbacks and bare observable bound by the slot framework. */
export interface SkillCenterFace {
  hooks: { skills: HostObservable<SkillCenterClientState> }
  mount: () => () => void
  reload: () => Promise<void>
  perform: (action: SkillCenterAction) => Promise<boolean>
  dismissNotice: () => void
}

const API = 'api/pair-skills'
const PROBLEMS: readonly SkillCenterProblem[] = ['catalog-unavailable', 'catalog-invalid', 'state-invalid', 'not-found', 'unsupported', 'resource-missing', 'resource-invalid', 'runtime-missing', 'setup-required', 'directory-relative', 'directory-missing', 'directory-not-directory', 'directory-unreadable', 'connection-failed', 'connection-lost', 'skill-conflict', 'operation-failed', 'stopping', 'shutdown-unconfirmed']

class RequestFailure extends Error {
  constructor(readonly problem: ClientProblem, readonly confirmed: boolean) { super(problem) }
}

function rejectedProblem(value: unknown): SkillCenterProblem | undefined {
  if (typeof value !== 'object' || value === null || !('problem' in value)) return undefined
  return PROBLEMS.find(problem => value.problem === problem)
}

/** HTTP and JSON failures use RequestFailure; only canceled requests retain the browser's abort error. */
async function readJson(signal: AbortSignal, route: string, action?: SkillCenterAction): Promise<unknown> {
  let response: Response
  try {
    response = await fetch(`${API}/${route}`, {
      method: action === undefined ? 'GET' : 'POST',
      credentials: 'same-origin', cache: 'no-store', signal,
      ...action === undefined ? {} : { headers: { 'Content-Type': 'application/json', 'X-Pair-Skills': '1' }, body: JSON.stringify(action) },
    })
  } catch (error) {
    if (signal.aborted) throw error
    throw new RequestFailure('network', false)
  }
  let value: unknown
  try { value = await response.json() } catch (error) {
    if (signal.aborted) throw error
    throw new RequestFailure('response', false)
  }
  if (!response.ok) {
    const problem = rejectedProblem(value)
    throw new RequestFailure(problem ?? 'response', problem !== undefined)
  }
  return value
}

async function request(signal: AbortSignal, action?: SkillCenterAction): Promise<SkillCenterSnapshot> {
  const value = await readJson(signal, action === undefined ? 'state' : 'action', action)
  try { return parseSnapshot(value) } catch (error) {
    if (signal.aborted) throw error
    throw new RequestFailure('response', false)
  }
}

async function requestApplications(signal: AbortSignal): Promise<PairApplicationList> {
  const value = await readJson(signal, 'applications')
  try { return parseApplications(value) } catch (error) {
    if (signal.aborted) throw error
    throw new RequestFailure('response', false)
  }
}

function failureProblem(error: unknown): ClientProblem {
  return error instanceof RequestFailure ? error.problem : 'response'
}

/** One lifecycle owns HTTP reads, writes, polling, and their settlement. */
export class SkillCenterController implements HostObservable<SkillCenterClientState> {
  private state: SkillCenterClientState = {
    snapshot: null, applications: [], loading: false, error: null, applicationError: null, pending: null, notice: null,
  }
  private readonly listeners = new Set<() => void>()
  private readonly lifetime = new AbortController()
  private read: { controller: AbortController; done: Promise<void> } | undefined
  private timer: ReturnType<typeof setTimeout> | undefined
  private mounts = 0
  private revision = 0
  private noticeSeq = 0

  /** Read the stable snapshot used by framework bindings.
   * @returns Current validated state and operation feedback.
   */
  getSnapshot = (): SkillCenterClientState => this.state

  /** Observe committed Client state changes.
   * @param listener - Framework invalidation callback.
   * @returns The listener disposer.
   */
  subscribe = (listener: () => void): (() => void) => {
    this.listeners.add(listener)
    return () => { this.listeners.delete(listener) }
  }

  private publish(patch: Partial<SkillCenterClientState>): void {
    if (this.lifetime.signal.aborted) return
    this.state = { ...this.state, ...patch }
    notifySubscribers(this.listeners, '[pair-skills]')
  }

  private gone(): boolean { return this.lifetime.signal.aborted }

  private pauseRead(): void {
    clearTimeout(this.timer)
    this.timer = undefined
    this.read?.controller.abort()
    this.read = undefined
    this.publish({ loading: false })
  }

  private schedule(): void {
    clearTimeout(this.timer)
    if (this.mounts === 0 || this.lifetime.signal.aborted || this.state.pending !== null) return
    this.timer = setTimeout(() => { this.timer = undefined; void this.reload() }, this.state.snapshot?.refreshIntervalMs ?? 5000)
  }

  /** Begin reads only while a main-panel occurrence is mounted.
   * @returns A disposer that stops polling and aborts the visible read.
   */
  mount = (): (() => void) => {
    if (this.lifetime.signal.aborted) return () => {}
    this.mounts++
    if (this.mounts === 1) void this.reload()
    let mounted = true
    return () => {
      if (!mounted) return
      mounted = false
      this.mounts--
      if (this.mounts === 0) this.pauseRead()
    }
  }

  /** Re-read authoritative state, retaining the last valid result on failure.
   * @returns Completion of the current deduplicated read.
   */
  reload = (): Promise<void> => {
    if (this.mounts === 0 || this.lifetime.signal.aborted || this.state.pending !== null) return Promise.resolve()
    if (this.read !== undefined) return this.read.done
    clearTimeout(this.timer)
    const controller = new AbortController()
    const revision = this.revision
    this.publish({ loading: true })
    const operation = { controller, done: Promise.resolve() }
    this.read = operation
    operation.done = Promise.allSettled([
      request(controller.signal), requestApplications(controller.signal),
    ]).then(([state, applications]) => {
      if (controller.signal.aborted || revision !== this.revision) return
      if (state.status === 'fulfilled') this.publish({ snapshot: state.value, error: null })
      else this.publish({ error: failureProblem(state.reason) })
      if (applications.status === 'fulfilled') this.publish({ applications: applications.value.applications, applicationError: null })
      else this.publish({ applicationError: failureProblem(applications.reason) })
    }).finally(() => {
      if (this.read !== operation) return
      this.read = undefined
      this.publish({ loading: false })
      this.schedule()
    })
    return operation.done
  }

  /** Apply one explicit action; successful state comes only from the Host answer.
   * @param action - Installation, connection, or enablement decision.
   * @returns Whether the Host confirmed the action.
   */
  perform = async (action: SkillCenterAction): Promise<boolean> => {
    if (this.lifetime.signal.aborted || this.state.pending !== null) return false
    const before = action.action === 'refresh' ? undefined : this.state.snapshot?.items.find(item => item.id === action.id)
    this.revision++
    this.pauseRead()
    this.publish({ pending: action.action === 'refresh' ? { action: 'refresh' } : { action: action.action, id: action.id }, notice: null })
    try {
      const snapshot = await request(this.lifetime.signal, action)
      if (this.gone()) return false
      const item = action.action === 'refresh' ? undefined : snapshot.items.find(entry => entry.id === action.id)
      const outcome = action.action === 'enable' ? action.enabled ? 'enable' : 'disable'
        : action.action === 'install' && before?.installation !== undefined ? 'update' : action.action
      this.publish({
        snapshot, error: null,
        notice: { seq: ++this.noticeSeq, outcome, ...item === undefined ? {} : { readiness: item.readiness } },
      })
      return true
    } catch (error) {
      if (this.gone()) return false
      const failure = error as RequestFailure
      this.publish({ notice: { seq: ++this.noticeSeq, outcome: failure.confirmed ? 'failed' : 'unknown', problem: failure.problem } })
      if (this.mounts > 0) {
        const [snapshot, applications] = await Promise.allSettled([
          request(this.lifetime.signal), requestApplications(this.lifetime.signal),
        ])
        if (this.gone()) return false
        if (snapshot.status === 'fulfilled') this.publish({ snapshot: snapshot.value, error: null })
        else this.publish({ error: failureProblem(snapshot.reason) })
        if (applications.status === 'fulfilled') this.publish({ applications: applications.value.applications, applicationError: null })
        else this.publish({ applicationError: failureProblem(applications.reason) })
      }
      return false
    } finally {
      this.publish({ pending: null })
      this.schedule()
    }
  }

  /** Dismiss transient action feedback. */
  dismissNotice = (): void => { this.publish({ notice: null }) }

  /** Bind stable observable identity and lifecycle-owned callbacks.
   * @returns The main panel and toast injection face.
   */
  face(): SkillCenterFace {
    return { hooks: { skills: this }, mount: this.mount, reload: this.reload, perform: this.perform, dismissNotice: this.dismissNotice }
  }

  /** Abort all HTTP work and polling on plugin unload. */
  dispose(): void {
    this.pauseRead()
    this.lifetime.abort()
    this.listeners.clear()
  }
}
