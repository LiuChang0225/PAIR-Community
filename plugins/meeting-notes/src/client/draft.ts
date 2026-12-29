import type { HostObservable } from '@deepseek-ai/dsh-client-ui-slots'

type Current = { readonly key: string | undefined }
type Membership = { readonly items: readonly { workspaceId: string; sessionIds: readonly string[] }[] }

/** The session's registered workspace is authoritative. Never guess from the
 * first project or carry one session's draft to another while membership loads. */
export function meetingDraftScope(current: HostObservable<Current>, workspaces: HostObservable<Membership>): HostObservable<string> {
  return {
    getSnapshot() {
      const key = current.getSnapshot().key
      if (!key) return 'unassigned'
      const workspace = workspaces.getSnapshot().items.find(item => item.sessionIds.includes(key))
      return workspace ? 'workspace.' + workspace.workspaceId : 'session.' + key
    },
    subscribe(listener) {
      const stopCurrent = current.subscribe(listener)
      const stopWorkspaces = workspaces.subscribe(listener)
      return () => { stopCurrent(); stopWorkspaces() }
    },
  }
}
