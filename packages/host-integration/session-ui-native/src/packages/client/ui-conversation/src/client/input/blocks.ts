/**
 * Plugins publish localized blockers into the Session's composer store. Disabling input is only a visual
 * cue. The Host must still reject unroutable prompts.
 * @see [Shell and standard props](../../../README.md#shell-and-standard-props)
 */

import { createSnapshotStore, type SnapshotStore } from '@deepseek-ai/dsh-client-store'
import type { SessionId } from '@deepseek-ai/dsh-session/types'
import type { ComposerBlock, ComposerBlocks } from '../contract/composer-blocks.ts'

/** The per-session composer-block registry (one instance per plugin fiber). */
export class ComposerBlockRegistry implements ComposerBlocks {
  private readonly stores = new Map<SessionId, {
    store: SnapshotStore<ComposerBlock | undefined>
    base: ComposerBlock | undefined
    claims: Map<symbol, ComposerBlock>
  }>()

  private entry(sessionId: SessionId) {
    const existing = this.stores.get(sessionId)
    if (existing !== undefined) return existing
    const created = { store: createSnapshotStore<ComposerBlock | undefined>(undefined),
      base: undefined, claims: new Map<symbol, ComposerBlock>() }
    this.stores.set(sessionId, created)
    return created
  }

  private publish(entry: ReturnType<ComposerBlockRegistry['entry']>): void {
    const block = [...entry.claims.values()].at(-1) ?? entry.base
    if (entry.store.getSnapshot()?.reason !== block?.reason) entry.store.set(block)
  }

  /** @inheritdoc */
  set(sessionId: SessionId, block: ComposerBlock | undefined): void {
    const entry = this.entry(sessionId)
    entry.base = block
    this.publish(entry)
  }

  /** @inheritdoc */
  claim(sessionId: SessionId, block: ComposerBlock): () => void {
    const entry = this.entry(sessionId), owner = Symbol()
    entry.claims.set(owner, block)
    this.publish(entry)
    return () => {
      if (this.stores.get(sessionId) !== entry || !entry.claims.delete(owner)) return
      this.publish(entry)
    }
  }

  /** @inheritdoc */
  storeFor(sessionId: SessionId): SnapshotStore<ComposerBlock | undefined> {
    return this.entry(sessionId).store
  }

  /** @inheritdoc */
  forget(sessionId: SessionId): void {
    this.stores.delete(sessionId)
  }
}
