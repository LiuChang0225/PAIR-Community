/**
 * Stores one JSON document per record. The domain serializes writes and owns memory. A malformed or
 * incompatible record reads as absent. Failed batch deletion must restore staged documents or quarantine
 * the unit. Even an empty declared table directory suppresses legacy bootstrap.
 * @see [Observable behavior](../README.md#observable-behavior)
 * @module @deepseek-ai/dsh-storage-json/src/per-record-unit
 */

import { mkdir, readFile, readdir, rename, rm } from 'node:fs/promises'
import { dirname, join } from 'node:path'
import { constants, closeSync, fstatSync, lstatSync, openSync, readFileSync, readdirSync, realpathSync } from 'node:fs'
import type { Dirent, BigIntStats } from 'node:fs'
import { createHash } from 'node:crypto'
import { StorageError } from '@deepseek-ai/dsh-storage'
import type { KvUnit, KvUnitDescriptor } from '@deepseek-ai/dsh-storage'
import { fsyncDirectory, writeAtomic } from './atomic.ts'
import { parseRecord, serializeRecord } from './format.ts'
import type { UnitState } from './format.ts'

/** Keys become path segments in this layout; this set is path-safe on every OS. */
const SAFE_KEY_RE = /^[a-zA-Z0-9_-]+$/

/**
 * Open one `per-record`-layout unit under `root`: the unit directory is
 * `<root>/<name>/`. Loads lazily on the first `loadAll` — this unit holds no
 * state, so opening touches nothing on the medium.
 * @param descriptor - Static identity and shape of the unit.
 * @param root - Absolute backend root directory.
 * @param onClose - Backend callback releasing the unit's open-slot.
 * @returns the opened unit.
 */
// oxlint-disable-next-line typescript/require-await -- async keeps both openers' call sites uniform
export async function openPerRecordUnit(
  descriptor: KvUnitDescriptor,
  root: string,
  onClose: () => unknown,
  slotFree?:()=>boolean,
): Promise<KvUnit> {
  return new PerRecordJsonUnit(descriptor, join(root, descriptor.name), onClose,slotFree)
}

/**
 * Read every record document under the unit directory: each declared table's
 * `<key>.json` files plus `global.json`. A missing directory is the empty
 * unit (materialization defers to the first write); a foreign document
 * (missing, malformed, or stamped with an unaccepted version) reads as an absent
 * record, per the per-record contract.
 * @param descriptor - Static identity and shape of the unit.
 * @param dir - Absolute unit directory path.
 * @returns the authoritative state reconstructed from the tree.
 */
async function loadPerRecordState(descriptor: KvUnitDescriptor, dir: string): Promise<UnitState> {
  const versions = acceptedStamps(descriptor)
  const state: UnitState = {
    version: descriptor.version,
    global: null,
    tables: new Map(descriptor.tables.map(table => [table, new Map<string, unknown>()])),
  }
  let entries: Dirent[] | undefined
  try {
    entries = await readdir(dir, { withFileTypes: true })
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code !== 'ENOENT') throw error
    // Missing directory = empty unit; the legacy bootstrap below still runs
    // (the fresh-upgrade shape is exactly an absent new tree).
  }
  const hasNewState = entries === undefined
    ? false
    : (await Promise.all(entries.map(async (entry) => {
      if (entry.isDirectory()) {
        const records = state.tables.get(entry.name)
        if (records !== undefined) {
          await loadTableRecords(records, versions, join(dir, entry.name))
          return true
        }
      }
      if (entry.name === 'global.json' && descriptor.hasGlobal) {
        const global = await readRecord(join(dir, entry.name), versions)
        if (global !== undefined) state.global = global
        return true
      }
      return false
    }))).some(Boolean)
  if (!hasNewState) await bootstrapLegacyUnit(descriptor, dir, state)
  return state
}

/** The version stamps this unit reads as its own: current plus declared compatible versions. */
function acceptedStamps(descriptor: KvUnitDescriptor): readonly number[] {
  return [descriptor.version, ...descriptor.compatibleVersions ?? []]
}

/**
 * Only seed an unmaterialized tree from a valid legacy unit with an accepted version. Leave the
 * original untouched. Relabeling an unsupported record as current could turn a cache miss into a
 * schema error.
 * @see [File formats](../README.md#file-formats)
 * @param descriptor - Static identity and shape of the unit.
 * @param dir - The per-record unit directory (`<root>/<name>`).
 * @param state - The empty tree state; bootstrapped records are added.
 */
async function bootstrapLegacyUnit(descriptor: KvUnitDescriptor, dir: string, state: UnitState): Promise<void> {
  const legacyPath = join(dirname(dir), `${descriptor.name}.json`)
  let text: string | undefined
  try {
    text = await readFile(legacyPath, 'utf8')
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code !== 'ENOENT') throw error
    return
  }
  // The legacy document is runtime data: only `unit.name`, `unit.version`,
  // and the tables map shape are checked here — the record values are
  // migrated as-is and the domain layer's schemas judge them.
  let document: { unit?: { name?: unknown; version?: unknown }; tables?: unknown }
  try {
    document = JSON.parse(text) as { unit?: { name?: unknown; version?: unknown }; tables?: unknown }
  } catch {
    return // Malformed legacy file: not ours to interpret or delete.
  }
  if (document.unit?.name !== descriptor.name) return
  const stamped = document.unit.version
  if (typeof stamped !== 'number' || !acceptedStamps(descriptor).includes(stamped)) return
  const tables = document.tables
  if (typeof tables !== 'object' || tables === null) return
  const recordsByTable = tables as Record<string, Record<string, unknown>>
  for (const [table, records] of Object.entries(recordsByTable)) {
    const target = state.tables.get(table)
    if (target === undefined) continue
    for (const [key, value] of Object.entries(records)) {
      const path = join(dir, table, `${key}.json`)
      await mkdir(dirname(path), { recursive: true, mode: 0o700 })
      await writeAtomic(path, serializeRecord(descriptor.version, value))
      target.set(key, value)
    }
  }
}

/**
 * Read one declared table's record documents into `records`.
 */
async function loadTableRecords(records: Map<string, unknown>, versions: readonly number[], dir: string): Promise<void> {
  const files = await readdir(dir, { withFileTypes: true })
  const loaded = await Promise.all(files.map(async (file) => {
    if (!file.name.endsWith('.json')) return
    const key = file.name.slice(0, -'.json'.length)
    if (!SAFE_KEY_RE.test(key)) return
    const record = await readRecord(join(dir, file.name), versions)
    if (record !== undefined) return [key, record] as const
  }))
  for (const record of loaded) {
    if (record !== undefined) records.set(...record)
  }
}

/** Read one record document; a foreign (unreadable or stale) one reads as absent. */
async function readRecord(path: string, versions: readonly number[]): Promise<unknown> {
  try {
    return parseRecord(await readFile(path, 'utf8'), versions)
  } catch {
    return undefined
  }
}

/**
 * One opened `per-record`-layout unit. Stateless by design: the directory is
 * the medium and the domain layer owns the live memory. Replacements publish
 * one document; deletions stage and sync their documents before cleanup.
 * Write ordering belongs to the caller (the domain layer's write chain).
 */
type ProjectionPhysical = { dirs: string[], rows: Record<string,{identity:string, written:string, sha256:string, bytes:number}> }
const physicalIdentity=(s:BigIntStats)=>[s.dev,s.ino,s.size,s.mtimeNs,s.ctimeNs].join(':')
const writtenIdentity=(s:BigIntStats)=>[s.dev,s.ino,s.size,s.mtimeNs].join(':')
const directoryIdentity=(s:BigIntStats)=>[s.dev,s.ino].join(':')

export class PerRecordJsonUnit implements KvUnit {
  private closed = false
  private backendReleased = false
  /** Set when a failed batch could not restore its staged documents. */
  private unusable: StorageError | undefined
  /** In-flight durable writes; close() drains them before releasing the unit. */
  private readonly inFlight = new Set<Promise<void>>()

  constructor(
    private readonly descriptor: KvUnitDescriptor,
    private readonly dir: string,
    private readonly onClose: () => unknown,
    private readonly slotFree?:()=>boolean,
  ) {}

  /** Re-read the tree: the directory is the authoritative state. */
  async loadAll(): Promise<{ tables: Record<string, Record<string, unknown>>; global: unknown }> {
    this.assertOpen()
    const state = await loadPerRecordState(this.descriptor, this.dir)
    const tables: Record<string, Record<string, unknown>> = {}
    for (const [table, records] of state.tables) {
      tables[table] = Object.fromEntries(records)
    }
    return { tables, global: state.global }
  }

  /** Durably replace one record: its own document, atomically. */
  async putRecord(table: string, key: string, value: unknown, witness?: (written:string)=>void): Promise<void> {
    this.assertOpen()
    assertSafeKey(this.descriptor.name, key)
    if (witness && (this.descriptor.name !== 'session_projcache' || this.descriptor.version !== 7 || table !== 'sessions'))
      throw new Error('PAIR_PROJECTION_UPDATE_STORAGE_UNCONFIRMED')
    await this.tracked(this.writeDocument(join(this.tableDir(table), `${key}.json`), value, witness))
  }

  /** Current direct materialized v7 state, not stock tolerant load/repair.
   * Also read-only usable after the same named unit's close. Qualification
   * refuses extra files, unknown legacy state and unbounded observations. */
  projectionNamedClosed():boolean {return this.descriptor.name==='session_projcache'&&this.descriptor.version===7&&this.closed&&this.inFlight.size===0&&!this.unusable&&this.backendReleased&&this.slotFree?.()===true}

  snapshotProjectionForUpdate(rows:Record<string,unknown>): ProjectionPhysical {
    const fail=()=>{throw new Error('PAIR_PROJECTION_UPDATE_STORAGE_UNCONFIRMED')}
    if (this.descriptor.name!=='session_projcache' || this.descriptor.version!==7 || this.descriptor.hasGlobal
      || this.descriptor.tables.length!==1 || this.descriptor.tables[0]!=='sessions' || this.inFlight.size!==0 || this.unusable) fail()
    const root=this.dir, table=this.tableDir('sessions'), keys=Object.keys(rows).sort()
    if (keys.length===0 || keys.length>256 || keys.some(k=>!SAFE_KEY_RE.test(k))) fail()
    const legacy=join(dirname(root),`${this.descriptor.name}.json`)
    try { lstatSync(legacy); fail() } catch(error) { if ((error as NodeJS.ErrnoException).code!=='ENOENT') throw error }
    const dirs=()=>[root,table].map(path=>{const s=lstatSync(path,{bigint:true});if(!s.isDirectory()||realpathSync.native(path)!==path) fail();return directoryIdentity(s)})
    const roster=()=>{if(readdirSync(root).sort().join('\0')!=='sessions'||readdirSync(table).sort().join('\0')!==keys.map(k=>`${k}.json`).sort().join('\0'))fail()}
    const bound=dirs();roster();let total=0
    const result:ProjectionPhysical={dirs:bound,rows:{}}
    for(const key of keys){
      const path=join(table,`${key}.json`),expected=Buffer.from(serializeRecord(7,rows[key]));total+=expected.length
      if(total>32*1024*1024||realpathSync.native(path)!==path)fail()
      const before=lstatSync(path,{bigint:true});if(!before.isFile()||before.nlink!==1n||before.size!==BigInt(expected.length))fail()
      const identity=physicalIdentity(before),fd=openSync(path,constants.O_RDONLY|constants.O_NOFOLLOW)
      try{
        if(physicalIdentity(fstatSync(fd,{bigint:true}))!==identity)fail()
        const bytes=readFileSync(fd);if(!bytes.equals(expected)||physicalIdentity(fstatSync(fd,{bigint:true}))!==identity
          ||physicalIdentity(lstatSync(path,{bigint:true}))!==identity||realpathSync.native(path)!==path)fail()
        Object.defineProperty(result.rows,key,{value:{identity,written:writtenIdentity(before),sha256:createHash('sha256').update(bytes).digest('hex'),bytes:bytes.length},enumerable:true})
      }finally{closeSync(fd)}
    }
    roster();if(dirs().join('\0')!==bound.join('\0'))fail()
    for(const key of keys){const path=join(table,`${key}.json`);if(realpathSync.native(path)!==path||physicalIdentity(lstatSync(path,{bigint:true}))!==result.rows[key]!.identity)fail()}
    return result
  }

  /** Durably delete one record. Idempotent: a missing key is a no-op. */
  deleteRecord(table: string, key: string): Promise<void> {
    return this.deleteRecords(table, [key])
  }

  /**
   * Durably delete many records as one batch. Documents are renamed out of the
   * readable set first; only after the whole batch is staged are the staged
   * copies unlinked. A failure while staging restores the documents it moved,
   * so a rejection normally leaves the batch unapplied. If that restoration
   * itself fails, the readable or durable state is unknown: the unit rejects with
   * `unknown-state` and every later operation on it rejects, while `close`
   * still releases it. Staged directory changes are synced before cleanup on
   * POSIX, so a resolved deletion remains absent after a crash. Cleanup residue
   * is not readable (`open` reads `*.json` documents only).
   */
  async deleteRecords(table: string, keys: readonly string[]): Promise<void> {
    this.assertOpen()
    const dir = this.tableDir(table)
    const unique = [...new Set(keys)]
    for (const key of unique) assertSafeKey(this.descriptor.name, key)
    // Track staging, restoration, and cleanup together so close() drains them.
    await this.tracked(this.removeDocuments(dir, unique))
  }

  /**
   * Remove one batch's documents under a single tracked promise.
   * @param dir - Declared table directory.
   * @param keys - Validated, de-duplicated record keys.
   */
  private async removeDocuments(dir: string, keys: readonly string[]): Promise<void> {
    const staged: Array<{ from: string; to: string }> = []
    try {
      for (const key of keys) {
        const from = join(dir, `${key}.json`)
        const to = `${from}.deleting`
        try {
          await rename(from, to)
        } catch (error: unknown) {
          if ((error as NodeJS.ErrnoException).code === 'ENOENT') continue
          throw error
        }
        staged.push({ from, to })
      }
      if (staged.length > 0) await fsyncDirectory(dir)
    } catch (error: unknown) {
      const restoreFailures: unknown[] = []
      for (const { from, to } of staged) {
        try {
          await rename(to, from)
        } catch (restoreError: unknown) {
          restoreFailures.push(restoreError)
        }
      }
      if (staged.length > 0) {
        try {
          await fsyncDirectory(dir)
        } catch (restoreError: unknown) {
          restoreFailures.push(restoreError)
        }
      }
      if (restoreFailures.length === 0) throw error
      this.unusable = new StorageError(
        'unknown-state',
        `unit '${this.descriptor.name}' could not restore a failed batch delete; its state is unknown`,
        { cause: new AggregateError([error, ...restoreFailures], 'batch delete failed and restoration failed') },
      )
      throw this.unusable
    }
    // The renames already removed the batch from the readable set; unlinking is
    // cleanup, and a failed unlink leaves an unreadable file rather than an entry.
    await Promise.allSettled(staged.map(({ to }) => rm(to, { force: true })))
  }

  /**
   * Move one record's document aside as `<key>.json.bak.<YYYYMMDDHHmm>`. The
   * moved file no longer ends in `.json`, so every later read ignores it; the
   * bytes stay on disk for inspection. A same-minute backup of the same
   * key overwrites the previous backup (the newer bytes are the ones worth
   * keeping).
   */
  async backupRecord(table: string, key: string): Promise<string> {
    this.assertOpen()
    assertSafeKey(this.descriptor.name, key)
    const path = join(this.tableDir(table), `${key}.json`)
    const moved = `${path}.bak.${backupStamp(new Date())}`
    await this.tracked(rename(path, moved))
    return moved
  }

  /** Durably replace the global singleton. Only valid when declared. */
  async setGlobal(value: unknown): Promise<void> {
    this.assertOpen()
    if (!this.descriptor.hasGlobal) {
      throw new Error(`unit '${this.descriptor.name}' does not declare a global slot`)
    }
    await this.tracked(this.writeDocument(join(this.dir, 'global.json'), value))
  }

  /* jscpd:ignore-start -- the two unit classes are standalone; the drain/guard lifecycle mirrors the shared KvUnit contract */
  /** Drain in-flight writes and release the unit. Idempotent. */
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
    if (this.unusable !== undefined) throw this.unusable
  }
  /* jscpd:ignore-end */

  /** Resolve a declared table's directory; an undeclared table is a caller bug and throws. */
  private tableDir(table: string): string {
    if (!this.descriptor.tables.includes(table)) {
      throw new Error(`unit '${this.descriptor.name}' does not declare table '${table}'`)
    }
    return join(this.dir, table)
  }

  /** Durably replace one document, creating its parent directory. */
  private async writeDocument(path: string, value: unknown, witness?: (written:string)=>void): Promise<void> {
    const text = serializeRecord(this.descriptor.version, value)
    await mkdir(dirname(path), { recursive: true, mode: 0o700 })
    await writeAtomic(path,text,witness ? stat=>witness(writtenIdentity(stat)) : undefined)
  }

  /** Track one durable write so close() drains it. */
  private tracked(write: Promise<void>): Promise<void> {
    this.inFlight.add(write)
    // Swallow only on the tracking branch: the caller still awaits `write`
    // itself, so rejections stay observed exactly once.
    write.catch(() => {}).finally(() => this.inFlight.delete(write))
    return write
  }
}

/** Local-time `YYYYMMDDHHmm` suffix for backed-up documents. */
function backupStamp(now: Date): string {
  const pad = (value: number): string => String(value).padStart(2, '0')
  return `${String(now.getFullYear())}${pad(now.getMonth() + 1)}${pad(now.getDate())}${pad(now.getHours())}${pad(now.getMinutes())}`
}

/** Reject a record key that would be unsafe as a path segment. */
function assertSafeKey(unit: string, key: string): void {
  if (!SAFE_KEY_RE.test(key)) {
    throw new Error(`unit '${unit}': per-record key '${key}' is not path-safe (must match ${SAFE_KEY_RE})`)
  }
}
