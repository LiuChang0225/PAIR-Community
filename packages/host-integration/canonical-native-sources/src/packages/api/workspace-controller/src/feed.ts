/** Reconnect-safe Workspace baseline and increment producer. */

import type { Context } from '@deepseek-ai/cordis'
import { brandString } from '@deepseek-ai/dsh-brand'
import type { WorkspaceId } from '@deepseek-ai/dsh-workspace/types'
import { Deque } from '@deepseek-ai/dsh-deque'
import type { DomainChanged } from '@deepseek-ai/dsh-storage-domain'
import type { Environment, EnvironmentId, EnvironmentStore, Workspace, WorkspaceRecord } from '@deepseek-ai/dsh-workspace'
import {
  workspaceDomainState,
  workspaceRecord,
} from '@deepseek-ai/dsh-workspace'
import type {
  EnvironmentView,
  WorkspaceBaseline,
  WorkspaceFollowFrame,
  WorkspaceView,
} from './types.ts'

/**
 * A Workspace change as the feed publishes it: the `upsert` follow frame and
 * the Workspace's default environment as stored when the change was committed.
 * A follower reads a frame after later changes may have been committed, so the
 * registry can hold other resources for that environment, or have deleted it, by then.
 */
interface WorkspaceFeedUpsert {
  readonly type: 'upsert'
  readonly workspace: WorkspaceView
  /** The environment `workspace.defaultEnvironmentId` names, as stored when the change was committed. */
  readonly defaultEnv: EnvironmentView
}

/**
 * The frames the feed produces: every follow frame except `replace`, which
 * only access filtering sends, with {@link WorkspaceFeedUpsert} in place of `upsert`.
 */
type WorkspaceFeedFrame = Exclude<WorkspaceFollowFrame, { readonly type: 'replace' | 'upsert' }> | WorkspaceFeedUpsert

/**
 * Project one authoritative Workspace entity into its Remote value.
 * @param workspace - authoritative registry entity.
 * @param environments - the registry's environments, which hold the Workspace's main directory.
 * @returns detached Workspace projection for Remote consumers.
 */
export function workspaceView(workspace: Workspace, environments: EnvironmentStore): WorkspaceView {
  return {
    workspaceId: workspace.id,
    defaultEnvironmentId: workspace.defaultEnvironmentId,
    path: environments.mainDirectory(workspace.defaultEnvironmentId),
    title: workspace.title,
    sessionIds: [...workspace.sessionIds],
    createdAt: workspace.createdAt,
    updatedAt: viewUpdatedAt(workspace.updatedAt, environments, workspace.defaultEnvironmentId),
  }
}

/**
 * The later of a Workspace record's last change and its environment's. A view shows both records, and a client
 * keeps the newer of two views by this instant, so a view from before an environment change must compare as older.
 */
function viewUpdatedAt(updatedAt: string, environments: EnvironmentStore, environmentId: EnvironmentId): string {
  const environment = environments.require(environmentId).updatedAt
  return Date.parse(environment) > Date.parse(updatedAt) ? environment : updatedAt
}

/**
 * Project one saved environment into its Remote value.
 * @param environment - registry snapshot.
 * @returns detached environment projection for Remote consumers.
 */
export function environmentView(environment: Environment): EnvironmentView {
  return {
    environmentId: environment.id,
    resources: environment.resources,
    createdAt: environment.createdAt,
    updatedAt: environment.updatedAt,
  }
}

/** Project a committed record that the registry entity does not hold yet. */
function changedWorkspaceView(workspaceId: string, record: WorkspaceRecord, environments: EnvironmentStore): WorkspaceView {
  return {
    workspaceId: brandString<WorkspaceId>(workspaceId),
    defaultEnvironmentId: record.defaultEnvironmentId,
    path: environments.mainDirectory(record.defaultEnvironmentId),
    title: record.title,
    sessionIds: [...record.sessionIds],
    createdAt: record.createdAt,
    updatedAt: viewUpdatedAt(record.updatedAt, environments, record.defaultEnvironmentId),
  }
}

/** The feed frame of an authoritative Workspace entity and the default environment it names. */
function workspaceUpsert(workspace: Workspace, environments: EnvironmentStore): WorkspaceFeedUpsert {
  return {
    type: 'upsert',
    workspace: workspaceView(workspace, environments),
    defaultEnv: environmentView(environments.require(workspace.defaultEnvironmentId)),
  }
}

/** Owns Workspace domain observation and all active follow generations. */
export class WorkspaceFeed {
  private readonly followers = new Set<WorkspaceFollower>()
  private updateFence: object | undefined
  private updateInvalid = false
  private publicationUncertain = false
  private withdrawn = false
  private knownIds: Set<string>
  private order: readonly string[]
  private archived: readonly string[]
  private pinned: readonly string[]

  /** @param ctx - Host context containing the authoritative Workspace registry. */
  constructor(private readonly ctx: Context) {
    const baseline = ctx.workspaceRegistry.list()
    this.knownIds = new Set(baseline.map(workspace => String(workspace.id)))
    this.order = baseline.map(workspace => String(workspace.id))
    this.archived = ctx.workspaceRegistry.archivedSessionIds.map(String)
    this.pinned = ctx.workspaceRegistry.pinnedSessionIds.map(String)
    ctx.on('domain/changed', (change: DomainChanged) => {
      try { this.changed(change) }
      catch (error) {
        // Domain commit is already durable and stock contains observer
        // exceptions. Preserve ordinary behavior, but do not later certify
        // that every actual accepted source publication reached its FIFO.
        if (change.domain === 'workspace') this.publicationUncertain = true
        throw error
      }
    })
    ctx.effect(() => () => {
      this.withdrawn = true; this.updateInvalid = true
      for (const follower of this.followers) follower.close()
      this.followers.clear()
    }, 'workspace-controller.feed')
  }

  /**
   * Read the complete current projection synchronously.
   * @returns all active Workspaces, the default environment of each, and the archived and pinned Session identities.
   */
  baseline(): WorkspaceBaseline {
    const { environments } = this.ctx.workspaceRegistry
    const workspaces = this.ctx.workspaceRegistry.list()
    return {
      items: workspaces.map(workspace => workspaceView(workspace, environments)),
      environments: workspaces.map(workspace => environmentView(environments.require(workspace.defaultEnvironmentId))),
      archivedSessionIds: [...this.ctx.workspaceRegistry.archivedSessionIds],
      pinnedSessionIds: [...this.ctx.workspaceRegistry.pinnedSessionIds],
    }
  }

  /**
   * Open one generation beginning with a complete baseline.
   * @param signal - generation cancellation.
   * @returns baseline followed by ordered Workspace increments.
   */
  async *follow(signal: AbortSignal): AsyncIterable<WorkspaceFeedFrame> {
    signal.throwIfAborted()
    if (this.updateFence !== undefined) throw new Error('PAIR_WORKSPACE_FEED_UPDATE_FENCED')
    const follower = new WorkspaceFollower(signal)
    this.followers.add(follower)
    try {
      yield { type: 'baseline', value: this.baseline() }
      yield* follower.read(signal)
    } finally {
      this.followers.delete(follower)
      follower.close()
      follower.finish()
    }
  }

  /** Source owner scope: no generic stop, no hidden queue or client abort.
   * Exact original follower set and native source signal per generation. */
  fenceForUpdate() : { sources: readonly AbortSignal[]; valid: () => boolean; quiet: () => boolean; uncertainPublication: () => boolean; reopen: () => void; retire: (beforeClose: () => void, checkDeadline: () => void) => Promise<void>; entered: () => boolean; confirmRetired: () => boolean; prepareFinalPeerWithdrawal: (peer: AbortSignal, source: AbortSignal) => { cancel(): boolean } | undefined; confirmAfterFinalPeerWithdrawal: () => boolean; } {
    if (this.updateFence !== undefined || this.withdrawn) throw new Error('PAIR_WORKSPACE_FEED_UPDATE_INVALID')
    const token = this.updateFence = {}
    this.updateInvalid = false
    const rows = [...this.followers]
    let entered = false, retired = false
    let finalPeer: {peer:AbortSignal;source:AbortSignal;expectedAbort:boolean;invalid:boolean}|undefined
    const owner = () => this.updateFence === token && !this.withdrawn && !this.updateInvalid
    const same = () => owner() && rows.length === this.followers.size && rows.every(row => this.followers.has(row))
    const quiet = () => same() && !this.publicationUncertain && rows.every(row => row.idleForUpdate())
    return {
      sources: Object.freeze(rows.map(row => row.signal)),
      valid: same,
      quiet,
      uncertainPublication: () => this.publicationUncertain,
      reopen: () => {
        if (entered || !same()) throw new Error('PAIR_WORKSPACE_FEED_UPDATE_INVALID')
        this.updateFence = undefined
      },
      retire: async (beforeClose: () => void, checkDeadline: () => void) => {
        if (entered || !quiet()) throw new Error('PAIR_WORKSPACE_FEED_UPDATE_BUSY')
        // Current qualification scope has exactly one genuine follower.
        // No count-based authority: the coordinator binds its exact signal.
        if (rows.length !== 1) throw new Error('PAIR_WORKSPACE_FEED_UPDATE_UNQUALIFIED')
        const row = rows[0] as WorkspaceFollower
        const boundary = () => {
          if (!quiet()) throw new Error('PAIR_WORKSPACE_FEED_UPDATE_BUSY')
          beforeClose()
          entered = true
        }
        row.retireForUpdate(boundary)
        await row.done.promise
        if (!owner() || this.publicationUncertain || this.followers.size !== 0 || !row.retiredForUpdate()) throw new Error('PAIR_WORKSPACE_FEED_UPDATE_UNCONFIRMED')
        checkDeadline()
        retired = true
      },
      entered: () => entered,
      confirmRetired: () => retired && owner() && !this.publicationUncertain && this.followers.size === 0 && rows.every(row => row.retiredForUpdate()),
      prepareFinalPeerWithdrawal:(peer:AbortSignal,source:AbortSignal)=>{
        if(finalPeer||peer.aborted||source.aborted||rows.length!==1||rows[0]?.signal!==source||!retired||!owner()||
           this.publicationUncertain||this.followers.size||!rows[0].retiredForUpdate())return undefined
        const expected={peer,source,expectedAbort:false,invalid:false};finalPeer=expected
        const ended=()=>{expected.expectedAbort=peer.aborted;expected.invalid=!peer.aborted}
        source.addEventListener('abort',ended,{once:true})
        return {cancel:()=>{if(finalPeer!==expected||source.aborted||peer.aborted)return false;source.removeEventListener('abort',ended);finalPeer=undefined;return true}}
      },
      confirmAfterFinalPeerWithdrawal:()=>retired&&owner()&&!this.publicationUncertain&&this.followers.size===0&&
        finalPeer?.peer.aborted===true&&finalPeer.source.aborted&&finalPeer.expectedAbort&&!finalPeer.invalid&&
        rows.length===1&&rows[0]?.retiredForUpdateAfterPeerAbort()===true,

    }
  }

  private changed(change: DomainChanged): void {
    if (change.domain !== 'workspace') return
    // Do not suppress a native observer or publication under a premature fence.
    if (this.updateFence !== undefined) this.updateInvalid = true
    if (change.table === '') {
      if (change.operation !== 'put') return
      const state = workspaceDomainState.parse(change.value)
      const nextOrder = state.workspaceIds.map(String)
      const orderChanged = !sameStrings(this.order, nextOrder)
      for (const id of state.workspaceIds) {
        if (this.knownIds.has(id)) continue
        const workspace = this.ctx.workspaceRegistry.get(id)
        if (workspace === undefined) {
          throw new Error(`committed Workspace registry references missing Workspace "${id}"`)
        }
        this.knownIds.add(id)
        this.publish(workspaceUpsert(workspace, this.ctx.workspaceRegistry.environments))
      }
      this.order = nextOrder
      if (orderChanged) this.publish({ type: 'order', workspaceIds: [...state.workspaceIds] })
      const nextArchived = state.archivedSessionIds.map(String)
      if (!sameStrings(this.archived, nextArchived)) {
        this.archived = nextArchived
        this.publish({ type: 'archived', archivedSessionIds: [...state.archivedSessionIds] })
      }
      const nextPinned = state.pinnedSessionIds.map(String)
      if (!sameStrings(this.pinned, nextPinned)) {
        this.pinned = nextPinned
        this.publish({ type: 'pinned', pinnedSessionIds: [...state.pinnedSessionIds] })
      }
      return
    }
    if (change.table === 'environments') {
      const environmentId = brandString<EnvironmentId>(change.key)
      if (change.operation !== 'put') {
        this.publish({ type: 'environmentRemoved', environmentId })
        return
      }
      const { environments } = this.ctx.workspaceRegistry
      const environment = environments.get(environmentId)
      /* v8 ignore next -- a record deleted before this change was dispatched is reported by its own change. */
      if (environment === undefined) return
      this.publish({ type: 'environment', environment: environmentView(environment) })
      // A changed environment can move the main directory of the Workspace that names it. The registry stores a
      // new Workspace's environment before the Workspace itself, and that write finds no listed Workspace.
      for (const workspace of this.ctx.workspaceRegistry.list()) {
        if (workspace.defaultEnvironmentId === change.key) this.publish(workspaceUpsert(workspace, environments))
      }
      return
    }
    if (change.table !== 'workspaces') return
    if (change.operation === 'deleted') {
      if (!this.knownIds.delete(change.key)) return
      this.publish({ type: 'remove', workspaceId: brandString<WorkspaceId>(change.key) })
      return
    }
    if (!this.knownIds.has(change.key)) return
    const record = workspaceRecord.parse(change.value)
    const { environments } = this.ctx.workspaceRegistry
    this.publish({
      type: 'upsert',
      workspace: changedWorkspaceView(change.key, record, environments),
      defaultEnv: environmentView(environments.require(record.defaultEnvironmentId)),
    })
  }

  private publish(frame: Exclude<WorkspaceFeedFrame, { readonly type: 'baseline' }>): void {
    for (const follower of this.followers) follower.push(frame)
  }
}

function sameStrings(left: readonly string[], right: readonly string[]): boolean {
  return left.length === right.length && left.every((value, index) => value === right[index])
}

class WorkspaceFollower {
  private readonly frames = new Deque<WorkspaceFeedFrame>()
  private waiting: (() => void) | undefined
  private closed = false
  private updateEnded = false
  readonly done = Promise.withResolvers<void>()

  constructor(readonly signal: AbortSignal) {}

  idleForUpdate(): boolean {
    return !this.closed && !this.signal.aborted && this.frames.size === 0 && this.waiting !== undefined
  }

  retireForUpdate(boundary: () => void): void {
    if (!this.idleForUpdate()) throw new Error('PAIR_WORKSPACE_FEED_UPDATE_BUSY')
    boundary()
    this.updateEnded = true
    this.close()
  }

  finish(): void { this.done.resolve() }
  retiredForUpdate(): boolean { return this.updateEnded && this.closed && !this.signal.aborted && this.frames.size === 0 }
  retiredForUpdateAfterPeerAbort():boolean {return this.updateEnded&&this.closed&&this.signal.aborted&&this.frames.size===0}

  push(frame: WorkspaceFeedFrame): void {
    /* v8 ignore next -- closed followers are removed before later publication can reach them. */
    if (this.closed) return
    this.frames.pushBack(frame)
    this.waiting?.()
  }

  close(): void {
    if (this.closed) return
    this.closed = true
    this.waiting?.()
  }

  async *read(signal: AbortSignal): AsyncIterable<WorkspaceFeedFrame> {
    while (!this.closed && !signal.aborted) {
      const frame = this.frames.popFront()
      if (frame !== undefined) {
        yield frame
        continue
      }
      await this.wait(signal)
    }
  }

  private wait(signal: AbortSignal): Promise<void> {
    return new Promise((resolve) => {
      const finish = (): void => {
        signal.removeEventListener('abort', finish)
        /* v8 ignore next -- one read owns the sole installed wait callback. */
        if (this.waiting === finish) this.waiting = undefined
        resolve()
      }
      this.waiting = finish
      signal.addEventListener('abort', finish, { once: true })
      /* v8 ignore next -- native signals and the private queue cannot change during this synchronous setup. */
      if (signal.aborted || this.closed || this.frames.size > 0) finish()
    })
  }
}
