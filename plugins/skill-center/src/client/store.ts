/** Remount-surviving viewing choices and per-capability task briefs. @module */
import { defineStore, type EngineStoreHandle } from '@deepseek-ai/dsh-client-store'
import type { ContentItemId, EngineeringDomain, EngineeringStage } from '../types.ts'

/** User-selected content view. */
export interface SkillCenterViewState {
  view: 'browse' | 'coverage' | 'installed'
  domain: EngineeringDomain | 'all'
  stage: EngineeringStage | null
  type: 'all' | 'skill' | 'mcp' | 'web' | 'agent' | 'script'
  search: string
  status: 'all' | 'uninstalled' | 'ready' | 'attention'
  source: 'all' | 'upstream' | 'local' | 'unspecified'
  /** Stage-button presentation; the selected stage itself is independent. */
  stageLayout: 'flat' | 'v'
  selected: ContentItemId | null
  listScrollTop: number
  tasks: Record<string, string>
}

type ViewActions = {
  setView: (draft: SkillCenterViewState, view: SkillCenterViewState['view']) => void
  setDomain: (draft: SkillCenterViewState, domain: SkillCenterViewState['domain']) => void
  setStage: (draft: SkillCenterViewState, stage: EngineeringStage | null) => void
  setType: (draft: SkillCenterViewState, type: SkillCenterViewState['type']) => void
  setStatus: (draft: SkillCenterViewState, status: SkillCenterViewState['status']) => void
  setSource: (draft: SkillCenterViewState, source: SkillCenterViewState['source']) => void
  setSearch: (draft: SkillCenterViewState, search: string) => void
  setStageLayout: (draft: SkillCenterViewState, layout: SkillCenterViewState['stageLayout']) => void
  select: (draft: SkillCenterViewState, id: ContentItemId | null, listScrollTop?: number) => void
  setTask: (draft: SkillCenterViewState, id: ContentItemId, text: string) => void
  clear: (draft: SkillCenterViewState) => void
}

/** Create independent viewing choices and unsubmitted briefs for one plugin lifetime.
 * @returns The handle supplied to the main panel registration.
 */
export function createSkillCenterViewStore(): EngineStoreHandle<SkillCenterViewState, ViewActions> {
  return defineStore({
    init: (): SkillCenterViewState => ({ view: 'browse', domain: 'all', stage: null, type: 'all', status: 'all', source: 'all', search: '', stageLayout: 'flat', selected: null, listScrollTop: 0, tasks: {} }),
    actions: {
      setView: (draft, view) => {
        if (view === 'installed' && draft.status === 'uninstalled') draft.status = 'all'
        draft.view = view
        draft.selected = null
      },
      setDomain: (draft, domain) => { draft.domain = domain; draft.selected = null },
      setStage: (draft, stage) => { draft.stage = stage; draft.selected = null },
      setType: (draft, type) => { draft.type = type; draft.selected = null },
      setStatus: (draft, status) => { draft.status = status; draft.selected = null },
      setSource: (draft, source) => { draft.source = source; draft.selected = null },
      setSearch: (draft, search) => { draft.search = search; draft.selected = null },
      setStageLayout: (draft, stageLayout) => { draft.stageLayout = stageLayout },
      select: (draft, id, listScrollTop) => {
        draft.selected = id
        if (listScrollTop !== undefined) draft.listScrollTop = listScrollTop
      },
      setTask: (draft, id, text) => { draft.tasks[id] = text },
      clear: (draft) => { draft.domain = 'all'; draft.stage = null; draft.type = 'all'; draft.status = 'all'; draft.source = 'all'; draft.search = ''; draft.selected = null; draft.listScrollTop = 0 },
    },
  })
}
