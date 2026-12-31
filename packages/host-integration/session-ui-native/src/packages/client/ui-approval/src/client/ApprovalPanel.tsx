/** Composer adapter for one pending tool-approval waterfall. */
import type { ApprovalComposerProps } from './contract/slots.ts'

/**
 * Render the shared card using the tool approval's one-shot decision policy.
 * @param props Selector-matched request and standard Slot props.
 * @returns The approval composer takeover.
 */
export function ApprovalPanel(props: ApprovalComposerProps) {
  const approval = props.matched
  // Qualification only: the initiating browser owns a pending request on the
  // actual native read-fixture lane. Ordinary Pi and other card callers remain unchanged.
  const textTurn = props.useSession(snapshot => snapshot.textTurn)
  const cancelAllowed = props.useAccess((textTurn?.kind==='provider-general-tools'||textTurn?.kind==='provider-native-system-tools'||textTurn?.kind==='provider-native-system-tool-errors')?'session/cancelProviderPreviewText':'session/cancelText')
  const request = textTurn?.pending
  const stop = cancelAllowed && (textTurn?.kind === 'awaited-native-read-fixture'||(textTurn?.kind==='provider-general-tools'||textTurn?.kind==='provider-native-system-tools'||textTurn?.kind==='provider-native-system-tool-errors'))
    && request?.state === 'submitting' && approval.sessionId === props.sessionId && approval.answerable
    ? { label: props.stopLabel, invoke: () => props.stopCurrentTurn(approval, request.requestId) }
    : undefined
  const reason = approval.displayReason === undefined ? approval.reason : props.resolveReason(approval.displayReason)
  return props.renderFactorySlot('conversation.approval.card', {
    requestKey: approval.key,
    title: reason ?? props.t('escalation', { toolName: approval.toolName }),
    ...(approval.callId === undefined ? {} : { callId: approval.callId }),
    canAnswer: () => approval.answerable,
    onAllow: () => approval.answer('allowed-once'),
    onReject: () => approval.answer('rejected'),
    ...(stop === undefined ? {} : { stop }),
  })
}
