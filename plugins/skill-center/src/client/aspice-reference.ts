/** Compact Automotive SPICE 4.0 navigation references; never a configured organizational mapping. @module */
import type { EngineeringDomain, EngineeringStage } from '../types.ts'
import type { SkillCenterKey } from './locales.ts'

/** One ASPICE process number and its localized short name. */
export interface AspiceProcess {
  id: string
  key: SkillCenterKey
}

const PROCESS = {
  'SYS.1': { id: 'SYS.1', key: 'aspice.SYS.1' },
  'SYS.2': { id: 'SYS.2', key: 'aspice.SYS.2' },
  'SYS.3': { id: 'SYS.3', key: 'aspice.SYS.3' },
  'SYS.4': { id: 'SYS.4', key: 'aspice.SYS.4' },
  'SYS.5': { id: 'SYS.5', key: 'aspice.SYS.5' },
  'SWE.1': { id: 'SWE.1', key: 'aspice.SWE.1' },
  'SWE.2': { id: 'SWE.2', key: 'aspice.SWE.2' },
  'SWE.3': { id: 'SWE.3', key: 'aspice.SWE.3' },
  'SWE.4': { id: 'SWE.4', key: 'aspice.SWE.4' },
  'SWE.5': { id: 'SWE.5', key: 'aspice.SWE.5' },
  'SWE.6': { id: 'SWE.6', key: 'aspice.SWE.6' },
  'VAL.1': { id: 'VAL.1', key: 'aspice.VAL.1' },
  'HWE.1': { id: 'HWE.1', key: 'aspice.HWE.1' },
  'HWE.2': { id: 'HWE.2', key: 'aspice.HWE.2' },
  'HWE.3': { id: 'HWE.3', key: 'aspice.HWE.3' },
  'HWE.4': { id: 'HWE.4', key: 'aspice.HWE.4' },
  'SUP.1': { id: 'SUP.1', key: 'aspice.SUP.1' },
  'SUP.8': { id: 'SUP.8', key: 'aspice.SUP.8' },
  'SUP.9': { id: 'SUP.9', key: 'aspice.SUP.9' },
  'SUP.10': { id: 'SUP.10', key: 'aspice.SUP.10' },
  'SUP.11': { id: 'SUP.11', key: 'aspice.SUP.11' },
  'MAN.3': { id: 'MAN.3', key: 'aspice.MAN.3' },
  'MAN.5': { id: 'MAN.5', key: 'aspice.MAN.5' },
  'MAN.6': { id: 'MAN.6', key: 'aspice.MAN.6' },
} as const satisfies Record<string, AspiceProcess>

type ProcessId = keyof typeof PROCESS

const SWE_BY_STAGE: Partial<Record<EngineeringStage, readonly ProcessId[]>> = {
  'requirement-analysis': ['SWE.1'],
  'architecture-design': ['SWE.2'],
  'detailed-design': ['SWE.3'],
  'implementation': ['SWE.3'],
  'unit-verification': ['SWE.4'],
  'integration-verification': ['SWE.5'],
  acceptance: ['SWE.6', 'VAL.1'],
}

const SYS_BY_STAGE: Partial<Record<EngineeringStage, readonly ProcessId[]>> = {
  'requirement-analysis': ['SYS.1', 'SYS.2'],
  'architecture-design': ['SYS.3'],
  'integration-verification': ['SYS.4'],
  acceptance: ['SYS.5', 'VAL.1'],
}

const HWE_BY_STAGE: Partial<Record<EngineeringStage, readonly ProcessId[]>> = {
  'requirement-analysis': ['HWE.1'],
  'architecture-design': ['HWE.2'],
  'detailed-design': ['HWE.2'],
  'implementation': ['HWE.2'],
  'unit-verification': ['HWE.3'],
  'integration-verification': ['HWE.3'],
  acceptance: ['HWE.4', 'VAL.1'],
}

const SUP_PROCESSES: readonly ProcessId[] = ['SUP.1', 'SUP.8', 'SUP.9', 'SUP.10', 'SUP.11']
const MAN_PROCESSES: readonly ProcessId[] = ['MAN.3', 'MAN.5', 'MAN.6']

/** Presentation category for the compact reference block. */
export type AspiceReferenceKind = 'processes' | 'overview' | 'cross-cutting' | 'none'
/** Reason a scope has no process-number reference. */
export type AspiceAbsentReason = 'mee' | 'general' | 'gen' | 'sys-stage'

/** Reference rows derived only from the current browsing scope. */
export interface AspiceReference {
  kind: AspiceReferenceKind
  processes: readonly AspiceProcess[]
  reason?: AspiceAbsentReason | undefined
  /** Whether the rows span the lifecycle instead of one V position. */
  crossCutting: boolean
}

function resolve(ids: readonly ProcessId[] | undefined): readonly AspiceProcess[] {
  return (ids ?? []).map(id => PROCESS[id])
}

function unique(processes: readonly AspiceProcess[]): AspiceProcess[] {
  return [...new Map(processes.map(process => [process.id, process])).values()]
}

/** Resolve the compact navigation reference for the current domain and stage.
 * @param domain - Selected engineering domain or all domains.
 * @param stage - Selected stage, or null for all stages.
 * @returns Rows and an explicit absence reason; never a coverage or compliance claim.
 */
export function aspiceReference(domain: EngineeringDomain | 'all', stage: EngineeringStage | null): AspiceReference {
  if (domain === 'MEE') return { kind: 'none', processes: [], reason: 'mee', crossCutting: false }
  if (domain === 'GEN') return { kind: 'none', processes: [], reason: 'gen', crossCutting: false }
  if (domain === 'SUP') {
    return { kind: 'cross-cutting', processes: resolve(SUP_PROCESSES), crossCutting: true }
  }
  if (domain === 'MAN') {
    return { kind: 'cross-cutting', processes: resolve(MAN_PROCESSES), crossCutting: true }
  }
  if (stage === null) {
    return domain === 'all'
      ? { kind: 'overview', processes: [], crossCutting: false }
      : { kind: 'processes', processes: [], crossCutting: false }
  }
  if (stage === 'general') return { kind: 'none', processes: [], reason: 'general', crossCutting: false }
  if (domain === 'SWE') return { kind: 'processes', processes: resolve(SWE_BY_STAGE[stage]), crossCutting: false }
  if (domain === 'SYS') {
    const processes = resolve(SYS_BY_STAGE[stage])
    return processes.length === 0
      ? { kind: 'none', processes: [], reason: 'sys-stage', crossCutting: false }
      : { kind: 'processes', processes, crossCutting: false }
  }
  if (domain === 'EEE') return { kind: 'processes', processes: resolve(HWE_BY_STAGE[stage]), crossCutting: false }
  return {
    kind: 'processes',
    processes: unique([...resolve(SYS_BY_STAGE[stage]), ...resolve(SWE_BY_STAGE[stage])]),
    crossCutting: false,
  }
}

/** Official VDA QMC Automotive SPICE 4.0 PAM reference. */
export const ASPICE_SOURCE = 'https://vda-qmc.de/wp-content/uploads/2023/12/Automotive-SPICE-PAM-v40.pdf'
/** Source label for the official reference link. */
export const ASPICE_SOURCE_KEY: SkillCenterKey = 'aspice.source'
