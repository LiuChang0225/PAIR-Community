/**
 * PAIR-internal engine admission and construction seam (B1, Pi only).
 * This is neither a Cordis registration slot nor a model/provider selector.
 */
import type { Context } from '@deepseek-ai/cordis'
import type { Agent, AgentOptions, ModelSelectionProjectionState } from '@deepseek-ai/dsh-agent'
import type { Scope } from '@deepseek-ai/dsh-scope'
import type { Session, SessionId } from '@deepseek-ai/dsh-session'
import type { InboxProjectionState } from './inbox.ts'

/** The existing unpublished lifecycle, shared by the Factory, not by plugins. */
export interface EngineDriver extends Agent {
  readonly scope: Scope
  fenceForUpdate(): { busy: boolean; valid(): boolean; reopen(): void }
  readonly inbox: Agent['inbox'] & { restoreInterrupted(): void }
}

export interface EngineDriverInput {
  readonly loopCtx: Context
  readonly session: Session
  readonly id: SessionId
  readonly agentOptions: AgentOptions
  readonly projections: {
    readonly modelSelection: () => ModelSelectionProjectionState
    readonly inbox: () => InboxProjectionState
  }
  readonly lastTurn: number
  readonly signal: AbortSignal
}

type ConstructDriver = (input: EngineDriverInput) => EngineDriver

/** Session identity plus the engine's compatibility generation (not a model or SDK version). */
export interface EngineOwnership {
  readonly sessionId: SessionId
  readonly engineId: 'pi'
  readonly engineContractVersion: 1
}

export interface EngineSelection {
  readonly ownership: EngineOwnership
  readonly create: ConstructDriver
}

/**
 * Unbound V4 history continues to have the existing Pi-only behavior in B1.
 * This does not prove its historical creating engine. Every future persisted
 * binding, including Pi, must wait for the storage-format/old-reader gate.
 */
export type EngineWriteAdmission =
  | { readonly kind: 'legacy-v4-pi-only' }
  | { readonly kind: 'persisted-engine-binding'; readonly binding: unknown }

/** No configurable or plugin-supplied registration in this Pi-only milestone. */
export function createPiOnlyEngineRegistry(constructPi: ConstructDriver) {
  return Object.freeze({
    selectForWrite(sessionId: SessionId, admission: EngineWriteAdmission): EngineSelection {
      if (admission.kind !== 'legacy-v4-pi-only') {
        throw new Error('PAIR_FACTORY_PERSISTED_ENGINE_BINDING_NOT_ENABLED')
      }
      // Ephemeral selection only. Do not write this as an ignorable V4 field,
      // and do not treat it as evidence of provenance or a permission grant.
      const ownership: EngineOwnership = Object.freeze({
        sessionId, engineId: 'pi', engineContractVersion: 1,
      })
      return Object.freeze({
        ownership,
        create(input: EngineDriverInput): EngineDriver {
          if (input.id !== sessionId || input.session.id !== sessionId) {
            throw new Error('PAIR_FACTORY_ENGINE_SESSION_MISMATCH')
          }
          return constructPi(input)
        },
      })
    },
  })
}
