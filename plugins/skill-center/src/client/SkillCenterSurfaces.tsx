/** Sidebar icon and plugin-lifetime feedback outside the main panel. @module */
import type { ReactNode } from 'react'
import { IconLayersOutlineRegular, IconWarningOutlineRegular, Toast } from '@deepseek-ai/dsh-client-ui-primitives'
import type { InjectFace, PropsLocale, PropsRuntime } from '@deepseek-ai/dsh-client-ui-slots'
import type {} from '@deepseek-ai/dsh-client-ui-sidebar/client'
import type { SkillCenterFace } from './controller.ts'
import { noticeText } from './presentation.ts'

/** Render the skill glyph at the sidebar's requested size.
 * @param props - Sidebar-owned icon geometry.
 * @returns The icon element.
 */
export function SkillCenterIcon({ size }: PropsRuntime<'sidebar.panellist'>): ReactNode {
  return <IconLayersOutlineRegular size={size} />
}

/** The toast needs only the observable and its dismissal callback. */
export type SkillCenterToastProps = InjectFace<Pick<SkillCenterFace, 'hooks' | 'dismissNotice'>> & PropsLocale<'pair-skills'>

/** Announce completion even when the user has left the main panel.
 * @param props - Framework-bound state and localized feedback.
 * @returns Transient feedback, or null without a completed operation.
 */
export function SkillCenterToast({ useSkills, dismissNotice, t }: SkillCenterToastProps): ReactNode {
  const notice = useSkills(state => state.notice)
  if (notice === null) return null
  const text = noticeText(notice, t)
  const failed = notice.outcome === 'failed' || notice.outcome === 'unknown'
  return <Toast key={notice.seq} text={text} onDone={dismissNotice}
    holdMs={failed ? 7000 : notice.readiness === 'ready' ? 1600 : 3000}
    {...failed || notice.readiness === 'error' || notice.readiness === 'setup-required'
      ? { icon: <IconWarningOutlineRegular /> } : { tone: 'success' as const }} />
}
