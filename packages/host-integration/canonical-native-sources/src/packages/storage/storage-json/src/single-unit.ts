/**
 * Publishes the entire unit atomically once per operation, including batch deletion. Callers must
 * serialize writes through the domain.
 * @see [File formats](../README.md#file-formats)
 * @module @deepseek-ai/dsh-storage-json/src/single-unit
 */

import { readFile, open, lstat, realpath } from 'node:fs/promises'
import { constants, lstatSync, realpathSync, type BigIntStats } from 'node:fs'
import { createHash } from 'node:crypto'
import { isDeepStrictEqual } from 'node:util'
import { dirname, join } from 'node:path'
import { StorageError } from '@deepseek-ai/dsh-storage'
import type { KvUnit, KvUnitDescriptor } from '@deepseek-ai/dsh-storage'
import { writeAtomic } from './atomic.ts'
import { parse, serialize } from './format.ts'
import type { UnitState } from './format.ts'

// The original backend deliberately does not materialize a new empty unit.
// This read-only proof is local to the lifetime of that original unit.
function absentScheduleParent(path: string): string | undefined {
  const parent = dirname(path)
  const parentId = (): string | undefined => {
    const stat = lstatSync(parent, { bigint: true })
    if (!stat.isDirectory() || stat.isSymbolicLink() || realpathSync.native(parent) !== parent) return undefined
    return [stat.dev, stat.ino].join(':')
  }
  const absent = (): boolean => {
    try { lstatSync(path); return false }
    catch (error) { return (error as NodeJS.ErrnoException).code === 'ENOENT' }
  }
  try {
    const id = parentId()
    return id && absent() && parentId() === id && absent() && parentId() === id ? id : undefined
  } catch { return undefined }
}

type SchedulePhysical = { sha256: string, bytes: number, identity: string, kind?: 'unmaterialized' }

/**
 * Open (load or lazily create) one `single`-layout unit under `root`: the
 * unit file is `<root>/<name>.json`.
 * @param descriptor - Static identity and shape of the unit.
 * @param root - Absolute backend root directory.
 * @param onClose - Backend callback releasing the unit's open-slot.
 * @returns the opened unit.
 */
export async function openSingleUnit(
  descriptor: KvUnitDescriptor,
  root: string,
  onClose: () => unknown,
  slotFree?:()=>boolean,
): Promise<KvUnit> {
  const path = join(root, `${descriptor.name}.json`)
  const absentParent = descriptor.name === 'schedule' && descriptor.version === 3 ? absentScheduleParent(path) : undefined
  let text: string | undefined
  try {
    text = await readFile(path, 'utf8')
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code !== 'ENOENT') throw error
    // Missing file = empty unit; materialization defers to the first write.
  }
  const state: UnitState =
    text === undefined
      ? {
        version: descriptor.version,
        global: null,
        tables: new Map(descriptor.tables.map(table => [table, new Map<string, unknown>()])),
      }
      : parse(text, descriptor)
  // Opening leaves the file untouched; the next atomic publish uses the current stamp.
  state.version = descriptor.version
  return new SingleJsonUnit(descriptor, path, state, onClose,slotFree,
    text === undefined && absentParent !== undefined && absentScheduleParent(path) === absentParent ? absentParent : undefined)
}

class SingleJsonUnit implements KvUnit {
  private closed = false
  private backendReleased = false
  private unmaterializedInvalidated = false
  /** In-flight publishes; close() drains them before releasing the unit. */
  private readonly inFlight = new Set<Promise<void>>()

  constructor(
    private readonly descriptor: KvUnitDescriptor,
    private readonly path: string,
    private readonly state: UnitState,
    private readonly onClose: () => unknown,
    private readonly slotFree?:()=>boolean,
    private unmaterializedParent?: string,
  ) {}

  // oxlint-disable-next-line typescript/require-await -- async keeps the closed guard a rejection, not a synchronous throw
  async loadAll(): Promise<{ tables: Record<string, Record<string, unknown>>; global: unknown }> {
    this.assertOpen()
    const tables: Record<string, Record<string, unknown>> = {}
    for (const [table, records] of this.state.tables) {
      tables[table] = Object.fromEntries(records)
    }
    return { tables, global: this.state.global }
  }

  async putRecord(table: string, key: string, value: unknown): Promise<void> {
    this.assertOpen()
    const records = this.records(table)
    const hadKey = records.has(key)
    const previous = records.get(key)
    records.set(key, value)
    // Roll back on a failed publish: memory is authoritative, so a rejected
    // write must not survive in memory (or ride along with the next publish).
    await this.publish().catch((error: unknown) => {
      if (hadKey) records.set(key, previous)
      else records.delete(key)
      throw error
    })
  }

  deleteRecord(table: string, key: string): Promise<void> {
    return this.deleteRecords(table, [key])
  }

  async deleteRecords(table: string, keys: readonly string[]): Promise<void> {
    this.assertOpen()
    const records = this.records(table)
    const removed = new Map<string, unknown>()
    for (const key of new Set(keys)) {
      if (!records.has(key)) continue
      removed.set(key, records.get(key))
      records.delete(key)
    }
    if (removed.size === 0) return
    // One atomic publish applies the whole batch; a failed publish restores
    // every removed entry so memory and the medium stay together.
    await this.publish().catch((error: unknown) => {
      for (const [key, value] of removed) records.set(key, value)
      throw error
    })
  }

  async setGlobal(value: unknown): Promise<void> {
    this.assertOpen()
    if (!this.descriptor.hasGlobal) {
      throw new Error(`unit '${this.descriptor.name}' does not declare a global slot`)
    }
    const previous = this.state.global
    this.state.global = value
    await this.publish().catch((error: unknown) => {
      this.state.global = previous
      throw error
    })
  }


  /** Qualification of this exact existing single-file schedule unit only.
   * Writes are already synced through the stock atomic publisher. Do not
   * rewrite an absent, legacy, divergent or physically substituted file. */
  async snapshotScheduleForUpdate(rows: Record<string, unknown>, joint=false): Promise<SchedulePhysical> {
    if (this.descriptor.name !== 'schedule' || this.inFlight.size !== 0
      || !isDeepStrictEqual(Object.fromEntries(this.records('tasks')), rows)) throw new Error('PAIR_SCHEDULE_UPDATE_STORAGE_UNCONFIRMED')
    if(joint&&(this.descriptor.version!==3||this.state.version!==3||this.descriptor.hasGlobal||this.descriptor.tables.length!==1||this.descriptor.tables[0]!=='tasks'))throw new Error('PAIR_SCHEDULE_UPDATE_STORAGE_UNCONFIRMED')
    if (joint && this.unmaterializedInvalidated) throw new Error('PAIR_SCHEDULE_UPDATE_STORAGE_UNCONFIRMED')
    if (joint && this.unmaterializedParent !== undefined) {
      const absence = this.scheduleAbsenceForUpdate()
      if (absence) return absence
      // Once the initially absent state cannot be proved, never downgrade a
      // file that subsequently disappears to the original absent witness.
      this.unmaterializedParent = undefined
      this.unmaterializedInvalidated = true
      throw new Error('PAIR_SCHEDULE_UPDATE_STORAGE_UNCONFIRMED')
    }
    return this.snapshotUpdateFile('PAIR_SCHEDULE_UPDATE_STORAGE_UNCONFIRMED')
  }

  /** Actual workspace-specific primary unit; raw state must match the exact
   * native Domain snapshot, with all three authoritative slots. */
  async snapshotWorkspaceForUpdate(snapshot: { global: unknown, workspaces: Record<string, unknown>, environments: Record<string, unknown> }) : Promise<{ sha256: string; bytes: number; identity: string; }> {
    if (this.descriptor.name !== 'workspace' || this.descriptor.version !== 3 || this.state.version !== 3
      || this.descriptor.tables.length !== 2 || this.inFlight.size !== 0 || !this.descriptor.hasGlobal
      || !isDeepStrictEqual(this.state.global, snapshot.global)
      || !isDeepStrictEqual(Object.fromEntries(this.records('workspaces')), snapshot.workspaces)
      || !isDeepStrictEqual(Object.fromEntries(this.records('environments')), snapshot.environments))
      throw new Error('PAIR_WORKSPACE_UPDATE_STORAGE_UNCONFIRMED')
    return this.snapshotUpdateFile('PAIR_WORKSPACE_UPDATE_STORAGE_UNCONFIRMED')
  }

  private scheduleAbsenceForUpdate(): SchedulePhysical | undefined {
    const parent = this.unmaterializedParent
    if (parent === undefined || this.inFlight.size !== 0 || this.descriptor.name !== 'schedule'
      || this.descriptor.version !== 3 || this.state.version !== 3 || this.descriptor.hasGlobal
      || this.descriptor.tables.length !== 1 || this.descriptor.tables[0] !== 'tasks'
      || this.state.global !== null || this.records('tasks').size !== 0
      || absentScheduleParent(this.path) !== parent) {
      this.unmaterializedParent = undefined
      this.unmaterializedInvalidated = true
      return undefined
    }
    const identity = 'unmaterialized:' + parent
    // This is evidence of the exact empty native unit, not a file hash.
    return {kind:'unmaterialized',sha256:createHash('sha256').update('PAIR_SCHEDULE_UNMATERIALIZED_V3\0'+identity).digest('hex'),bytes:0,identity}
  }

  confirmSchedulePhysicalCurrent(receipt:SchedulePhysical):boolean {
    return this.descriptor.name==='schedule'&&this.descriptor.version===3&&this.state.version===3
      && !this.unmaterializedInvalidated
      && (receipt.kind==='unmaterialized' ? isDeepStrictEqual(this.scheduleAbsenceForUpdate(),receipt) : this.confirmCurrentFileForUpdate(receipt))
  }
  scheduleNamedClosed():boolean {return this.descriptor.name==='schedule'&&this.descriptor.version===3&&this.closed&&this.inFlight.size===0&&this.backendReleased&&this.slotFree?.()===true}

  workspaceNamedClosed():boolean {return this.descriptor.name==='workspace'&&this.descriptor.version===3&&this.state.version===3&&this.closed&&this.inFlight.size===0&&this.backendReleased&&this.slotFree?.()===true}

  confirmWorkspacePhysicalCurrent(receipt: { identity: string }): boolean {
    return this.descriptor.name==='workspace'&&this.confirmCurrentFileForUpdate(receipt)
  }
  private confirmCurrentFileForUpdate(receipt:{identity:string}):boolean {
    if(this.inFlight.size!==0)return false
    try {
      const identity = (stat: BigIntStats): string =>
        [stat.dev, stat.ino, stat.size, stat.mtimeNs, stat.ctimeNs].join(':')
      if (realpathSync.native(this.path) !== this.path) return false
      const before = lstatSync(this.path, { bigint: true })
      return before.isFile() && before.nlink === 1n && identity(before) === receipt.identity
        && identity(lstatSync(this.path, { bigint: true })) === receipt.identity
    } catch { return false }
  }

  private async snapshotUpdateFile(reason: string): Promise<{sha256: string, bytes: number, identity: string}> {
    const expected = Buffer.from(serialize(this.descriptor.name, this.state))
    if (expected.length > 32 * 1024 * 1024 || await realpath(this.path) !== this.path) throw new Error(reason)
    const before = await lstat(this.path, { bigint: true })
    if (!before.isFile() || before.nlink !== 1n || before.size !== BigInt(expected.length)) throw new Error(reason)
    const identity = (stat: typeof before): string => [stat.dev, stat.ino, stat.size, stat.mtimeNs, stat.ctimeNs].join(':')
    const handle = await open(this.path, constants.O_RDONLY | constants.O_NOFOLLOW)
    try {
      if (identity(await handle.stat({ bigint: true })) !== identity(before)) throw new Error(reason)
      const physical = await handle.readFile()
      if (!physical.equals(expected) || identity(await handle.stat({ bigint: true })) !== identity(before)
        || identity(await lstat(this.path, { bigint: true })) !== identity(before) || await realpath(this.path) !== this.path) throw new Error(reason)
      return { sha256: createHash('sha256').update(physical).digest('hex'), bytes: physical.length, identity: identity(before) }
    } finally { await handle.close() }
  }

  /* jscpd:ignore-start -- the two unit classes are standalone; the drain/guard lifecycle mirrors the shared KvUnit contract */
  async close(): Promise<void> {
    if (this.closed) {
      await Promise.allSettled(this.inFlight)
      return
    }
    this.closed = true
    await Promise.allSettled(this.inFlight)
    // Strict named proof observes the exact original backend release;
    // ordinary close still calls the native callback and ignores its result.
    this.backendReleased=this.onClose()===true
  }

  private assertOpen(): void {
    if (this.closed) {
      throw new StorageError('closed', `unit '${this.descriptor.name}' is closed`)
    }
  }
  /* jscpd:ignore-end */

  private records(table: string): Map<string, unknown> {
    const records = this.state.tables.get(table)
    if (!records) {
      throw new Error(`unit '${this.descriptor.name}' does not declare table '${table}'`)
    }
    return records
  }

  private async publish(): Promise<void> {
    // Even a failed or uncertain attempted publish ends the original absence proof.
    this.unmaterializedParent = undefined
    const write = writeAtomic(this.path, serialize(this.descriptor.name, this.state))
    this.inFlight.add(write)
    // Swallow only on the tracking branch: the caller still awaits `write`
    // itself, so rejections stay observed exactly once.
    write.catch(() => {}).finally(() => this.inFlight.delete(write))
    return write
  }
}
