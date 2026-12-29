/** Native Slot contracts for the meeting page and cross-page capture status.
 * @module
 */
import type { HostObservable, InjectFace, PropsLocale } from '@deepseek-ai/dsh-client-ui-slots'
import type { PanelInfo } from '@deepseek-ai/dsh-client-ui-layout/client'
import type { MeetingController, MeetingSnapshot } from './controller.ts'
import type { MeetingView } from '../types.ts'
import type { MeetingLocaleKey } from './locales.ts'

declare module '@deepseek-ai/dsh-client-ui-slots' {
  interface LocaleNamespaceMap {
    /** Meeting capture, transcript, minutes and recovery text. */
    'pair-meetings': MeetingLocaleKey
  }
}

/** Explicit commands bound by the root controller; no service instance reaches a view. */
export type MeetingCommands = Pick<MeetingController,
  'titleFor' | 'setTitle' | 'refresh' | 'search' | 'select' | 'record' | 'pause' | 'stop' | 'save' | 'retainAction' | 'mark' | 'summarize' | 'transcribe'
  | 'cancelTranscription' | 'remove' | 'recover' | 'exportRecovery' | 'clearRecovery' | 'exportMarkdown' | 'report' | 'dismissNotice'>

/** Stable observable sources and user commands injected into the native views. */
export interface MeetingInjected {
  hooks: { meetings: HostObservable<MeetingSnapshot>; panels: HostObservable<PanelInfo>; meetingScope: HostObservable<string> }
  commands: MeetingCommands
  open(): void
  back(): void
  localSetup(): void
  modelSetup(): void
  toDraft(record: MeetingView): void
}

/** Locale and controller face received by every native meeting view. */
export type MeetingViewProps = InjectFace<MeetingInjected> & PropsLocale<'pair-meetings'>
