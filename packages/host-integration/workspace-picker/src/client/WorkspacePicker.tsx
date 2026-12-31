/**
 * Shares directory adoption and error handling across the browser, empty state and picker factory. The
 * directory provider owns selection and folder creation.
 * @see [The reusable Workspace picker](../../README.md#the-reusable-workspace-picker)
 */
import type { ReactElement, ReactNode, Ref, RefObject } from 'react'
import { useCallback, useEffect, useImperativeHandle, useMemo, useRef, useState } from 'react'
import {
  Button, IconFolderCloseRegular, IconPlusOutlineRegular, Menu, Modal, type MenuEntry,
} from '@deepseek-ai/dsh-client-ui-primitives/client'
import type {
  WorkspaceId, WorkspaceSnapshot, WorkspaceView,
} from '@deepseek-ai/dsh-api-workspace-controller/client'
import { workspaceDisplayTitle } from '@deepseek-ai/dsh-api-workspace-controller/default-workspace'
import type { SessionListState } from '@deepseek-ai/dsh-api-session-controller/client'
import type { SnapshotSelectorHook } from '@deepseek-ai/dsh-client-ui-slots/client'
import { TextSearchIndex } from '@deepseek-ai/dsh-util-text-search'
import type { AdoptionContext, DirectoryFlowOwnerProps, WorkspacePickerFactoryProps, WorkspacePickerProps } from './contract/slots.ts'
import { distinguishingPathSuffixes } from './path-suffix.ts'
import css from './WorkspacePicker.module.css'

const ADD_WORKSPACE = '::add-workspace'
const VISIBLE_WORKSPACE_ROWS = 6
const ADOPTION_WAIT_MS = 10_000

type AdoptionAttempt = { path: string; selectedId: WorkspaceId | undefined; navigationKey: string | undefined; timer?: ReturnType<typeof setTimeout>; slow: boolean; resolve: (picked: boolean) => void }
type AdoptionNotice =
  | { kind: 'waiting' | 'slow' }
  | { kind: 'unconfirmed'; path: string; reason: 'folderOrRegistry' | 'unknown'; selectedId: WorkspaceId | undefined; navigationKey: string | undefined }
  | { kind: 'confirmed'; workspaceId: WorkspaceId }

/** Share an in-flight adoption for the same picked path across all picker slots.
 * Host create alone defines canonical paths and idempotence; never normalize here.
 */
export function coalesceWorkspaceAdoption(create: WorkspacePickFlowProps['createWorkspace']): WorkspacePickFlowProps['createWorkspace'] {
  const pending = new Map<string, Promise<WorkspaceView>>()
  return ({ path }) => {
    const current = pending.get(path)
    if (current !== undefined) return current
    const task = Promise.resolve().then(() => create({ path })).finally(() => {
      if (pending.get(path) === task) pending.delete(path)
    })
    pending.set(path, task)
    return task
  }
}

/** The actual main Session identity, not the sidebar ancestor row or Workspace id. */
export function adoptionNavigationKey(sessions: SessionListState): string | undefined {
  const retained = Object.values(sessions.byId).filter(row => (row.retainedBy.mainView ?? 0) > 0)
  return retained.length === 1 ? retained[0]?.id : undefined
}

/** Core flow props: the owner supplies popover control and pick semantics. */
export interface WorkspacePickFlowProps {
  /** The standard locale seat, forwarded by whichever slot entry hosts the flow. */
  t: WorkspacePickerProps['t']
  /** Popover visibility (anchor button toggle state, owner-local). */
  open: boolean
  /** The anchor button element — the popover's placement anchor. */
  anchorRef?: RefObject<HTMLElement | null> | undefined
  /** Selector hook over the workspace list (framework standard hook). */
  useWorkspaces: <S>(selector: (state: WorkspaceSnapshot) => S) => S
  /** Adopt a picked host directory as a real Workspace. */
  createWorkspace: (input: { path: string }) => Promise<WorkspaceView>
  /** Bound occupancy selector hook for this surface's directory-flow hole (empty leaves the surface with no add action). */
  useDirectoryFlow: SnapshotSelectorHook<boolean>
  /** Render this surface's directory-flow hole with the owner conversation (the entry's narrowed renderSlot). */
  renderDirectoryFlow: (owner: DirectoryFlowOwnerProps) => ReactNode
  /** A real Workspace was picked or created. */
  onPick: (workspaceId: WorkspaceId) => void
  /** Close the popover (outside click / Escape / post-pick). */
  onClose: () => void
  /** Report the picking interaction and adoption occupancy. */
  onBusyChange?: (busy: boolean) => void
  /** Lets the surface adopt a directory it obtained outside the directory flow. */
  ref?: Ref<WorkspacePickFlowHandle>
  /** Only offer the add action, hide existing workspaces. */
  addOnly?: boolean
  /** Menu opening direction relative to the anchor. */
  side?: 'bottom' | 'top' | 'right'
  /** Currently active workspace (trailing check in the picker list). */
  selectedId?: WorkspaceId | undefined
  /** Actual main Session identity, including same-workspace/subagent navigation. */
  navigationKey?: string | undefined
  /** Read actual services at settle/open, guarding against React's subscription render lag. */
  getAdoptionContext?: (() => AdoptionContext) | undefined
}

/** What the surface around a flow can ask of it. */
export interface WorkspacePickFlowHandle {
  /**
   * Adopt a directory obtained outside the flow using the same guarded pending adoption.
   * @returns true only when the surface requested the Workspace; false on refused, failed, stopped or
   *   superseded waiting, or later confirmation that requires an explicit Open workspace action.
   *   False does not imply that the Host did not register the directory.
   */
  adopt: (path: string) => Promise<boolean>
}

/**
 * Render the pick menu plus the adoption error dialog.
 * @param props - owner-controlled flow props.
 * @returns menu + dialog elements.
 */
export function WorkspacePickFlow({
  t,
  open,
  anchorRef,
  useWorkspaces,
  createWorkspace,
  useDirectoryFlow,
  renderDirectoryFlow,
  onPick,
  onClose,
  addOnly = false,
  onBusyChange,
  side = 'bottom',
  selectedId,
  ref,
  navigationKey,
  getAdoptionContext,
}: WorkspacePickFlowProps) {
  // Without an owner-provided anchor, the menu remains hidden.
  const absentAnchor = useRef<HTMLElement>(null)
  const workspaceSnapshot = useWorkspaces(state => state)
  const workspaces = workspaceSnapshot.items
  const showSearch = !addOnly && workspaces.length > 1
  const [query, setQuery] = useState('')
  if ((!open || !showSearch) && query !== '') setQuery('')
  const [errorOpen, setErrorOpen] = useState(false)
  const [modalError, setModalError] = useState<string | null>(null)
  // "Choose again" reopens the directory flow, so only a failure of that flow offers it.
  const [errorRetryable, setErrorRetryable] = useState(true)
  const [flowOpen, setFlowOpen] = useState(false)
  const [adoption, setAdoption] = useState<AdoptionNotice | null>(null)
  const attemptRef = useRef<AdoptionAttempt | null>(null)
  const alive = useRef(false)
  const selectedRef = useRef(selectedId)
  selectedRef.current = selectedId
  const previousSelected = useRef(selectedId)
  const navigationRef = useRef(navigationKey)
  navigationRef.current = navigationKey
  const previousNavigation = useRef(navigationKey)
  const liveContext = useRef(getAdoptionContext)
  liveContext.current = getAdoptionContext
  const readNavigationKey = () => liveContext.current === undefined ? navigationRef.current : liveContext.current().navigationKey
  const pickRef = useRef(onPick)
  pickRef.current = onPick
  const autoOpenConsumed = useRef(false)
  const pickingFolder = adoption?.kind === 'waiting' || adoption?.kind === 'slow'
  const detachAttempt = useCallback((settle = true) => {
    const attempt = attemptRef.current
    attemptRef.current = null
    if (attempt?.timer !== undefined) clearTimeout(attempt.timer)
    if (settle) attempt?.resolve(false)
  }, [])
  const stopWaiting = useCallback(() => {
    detachAttempt()
    setAdoption(null)
  }, [detachAttempt])
  useEffect(() => {
    alive.current = true
    return () => { alive.current = false; detachAttempt() }
  }, [detachAttempt])
  useEffect(() => {
    if (previousSelected.current !== selectedId || previousNavigation.current !== navigationKey) {
      previousSelected.current = selectedId
      previousNavigation.current = navigationKey
      stopWaiting()
    }
  }, [selectedId, navigationKey, stopWaiting])
  // One picking interaction at a time: while the flow is open (native chooser
  // pending, browse dialog up) or its pick is being adopted, every other
  // menu action stays disabled — a late outcome must not race a concurrent
  // selection or adoption.
  const flowBusy = flowOpen || pickingFolder
  const busyCallback = useRef(onBusyChange)
  busyCallback.current = onBusyChange
  useEffect(() => { onBusyChange?.(flowBusy) }, [flowBusy, onBusyChange])
  useEffect(() => () => { busyCallback.current?.(false) }, [])

  // The occupied hole gates the picking affordance: with no composed flow the
  // entry simply is not there (the seam's documented no-flow default). The
  // framework-bound hook keeps occupancy live: flow plugins activate (and
  // HMR-reload) independently of this menu's renders.
  const flowAvailable = useDirectoryFlow(occupied => occupied)
  // An occupant that unloads mid-interaction leaves nobody to cancel: an
  // open flow over an empty hole withdraws so the menu actions come back.
  // flowOpen is a dependency because the flow can also OPEN over an already
  // empty hole (Choose again after the occupant unloaded with the error
  // dialog up) — that transition must snap back too, not just occupancy loss.
  useEffect(() => {
    if (flowOpen && !flowAvailable) setFlowOpen(false)
  }, [flowOpen, flowAvailable])
  const addEntries: MenuEntry[] = flowAvailable
    ? [{ id: ADD_WORKSPACE, label: t('menu.addWorkspace'), icon: <IconPlusOutlineRegular size={16} />, disabled: flowBusy }]
    : []
  // With workspaces listed, the add action pins below the scroll region
  // (divider + always visible); otherwise it IS the menu.
  const pinAdd = !addOnly && workspaces.length > 0
  // The resolved name, not `t`, is the memo dependency: the bound seat keeps
  // its identity across a language switch.
  const defaultWorkspaceName = t('workspace.defaultName')
  const listed = useMemo(() => {
    if (!pinAdd) return []
    const rows = workspaces.map(workspace => ({
      id: workspace.workspaceId,
      title: workspaceDisplayTitle(workspace.title, defaultWorkspaceName),
      path: workspace.path,
    }))
    const suffixes = distinguishingPathSuffixes(rows)
    return rows.map(row => ({ ...row, suffix: suffixes.get(row.id) }))
  }, [pinAdd, workspaces, defaultWorkspaceName])
  const searchIndex = useMemo(() => open && showSearch
    ? new TextSearchIndex(listed, ({ title, path }) => ({ fuzzy: [title], substring: [path] }))
    : undefined, [open, showSearch, listed])
  const matching = searchIndex?.search(query) ?? listed
  const items: MenuEntry[] = pinAdd
    ? matching.map(({ id, title, path, suffix }) => ({
      id,
      // The title gives way first, so the suffix that tells the rows apart
      // stays visible; the native tooltip carries the full path.
      label: suffix === undefined
        ? title
        : (
          <span className={css.disambiguated} title={path}>
            <span className={css.title}>{title}</span>
            {' '}
            <span className={css.pathSuffix}>{suffix}</span>
          </span>
        ),
      icon: <IconFolderCloseRegular size={16} />,
      disabled: flowBusy,
    }))
    : addEntries
  // Nothing listed and nothing to add with (a composition that mounts this
  // package without any directory-picker): an empty popover would claim a
  // choice that does not exist, so the anchor gesture shows nothing at all.
  const menuIsEmpty = !pinAdd && addEntries.length === 0

  const closeModal = useCallback((): void => {
    setErrorOpen(false)
    setModalError(null)
  }, [])

  /** Accept authoritative success only while the attempt still owns this surface. */
  const acceptAdoption = useCallback((attempt: AdoptionAttempt, workspace: WorkspaceView, source: 'unary' | 'feed' = 'unary'): void => {
    if (!alive.current || attemptRef.current !== attempt) return
    const context = liveContext.current?.()
    const activeNavigation = context === undefined ? navigationRef.current : context.navigationKey
    if (attempt.selectedId !== selectedRef.current || attempt.navigationKey !== activeNavigation) {
      stopWaiting()
      return
    }
    const currentRow = context?.workspaceSnapshot.phase === 'ready' && context.workspaceSnapshot.state === 'idle'
      && context.workspaceSnapshot.items.some(row => row.workspaceId === workspace.workspaceId)
    // A feed-only confirmation must still be backed by the newest exact path.
    // A successful unary response, unlike a stale projection, confirms the mutation.
    if (source === 'feed' && context !== undefined && (!currentRow
      || !context.workspaceSnapshot.items.some(row => row.workspaceId === workspace.workspaceId && row.path === attempt.path))) return
    detachAttempt(false)
    if (attempt.slow || attempt.navigationKey === undefined || !currentRow) {
      setAdoption({ kind: 'confirmed', workspaceId: workspace.workspaceId })
      attempt.resolve(false)
    } else {
      setAdoption(null)
      try { pickRef.current(workspace.workspaceId); attempt.resolve(true) }
      catch (reason: unknown) {
        // Registration is already confirmed, even if opening the workspace fails.
        console.warn('opening adopted workspace failed:', reason)
        attempt.resolve(false)
        setAdoption({ kind: 'confirmed', workspaceId: workspace.workspaceId })
      }
    }
  }, [detachAttempt, stopWaiting])

  // The model also merges the subscription while the unary create may be slow.
  // Only an exact ready path proves the workspace now exists; never guess aliases.
  useEffect(() => {
    const context = liveContext.current?.()
    const snapshot = context?.workspaceSnapshot ?? workspaceSnapshot
    if (snapshot.phase !== 'ready' || snapshot.state !== 'idle') return
    const attempt = attemptRef.current
    if (attempt !== null) {
      const row = snapshot.items.find(item => item.path === attempt.path)
      if (row !== undefined) acceptAdoption(attempt, row, 'feed')
    } else if (adoption?.kind === 'unconfirmed') {
      const ownerNavigation = context === undefined ? navigationRef.current : context.navigationKey
      if (adoption.selectedId !== selectedRef.current || adoption.navigationKey !== ownerNavigation) return
      const row = snapshot.items.find(item => item.path === adoption.path)
      if (row !== undefined) setAdoption({ kind: 'confirmed', workspaceId: row.workspaceId })
    }
  }, [workspaceSnapshot, adoption, acceptAdoption])

  const adoptDirectory = (path: string): Promise<boolean> => {
    if (attemptRef.current !== null) return Promise.resolve(false)
    const receipt = Promise.withResolvers<boolean>()
    const attempt: AdoptionAttempt = { path, selectedId: selectedRef.current, navigationKey: readNavigationKey(), slow: false, resolve: receipt.resolve }
    attemptRef.current = attempt
    setFlowOpen(false)
    setAdoption({ kind: 'waiting' })
    attempt.timer = setTimeout(() => {
      if (!alive.current || attemptRef.current !== attempt) return
      attempt.slow = true
      setAdoption({ kind: 'slow' })
    }, ADOPTION_WAIT_MS)
    // Stopping the wait detaches this UI only. Remote create has no AbortSignal.
    // Its authoritative model result/feed must still be allowed to settle.
    void Promise.resolve().then(() => createWorkspace({ path })).then(
      workspace => acceptAdoption(attempt, workspace),
      (reason: unknown) => {
        if (!alive.current || attemptRef.current !== attempt) return
        if (attempt.selectedId !== selectedRef.current || attempt.navigationKey !== readNavigationKey()) {
          stopWaiting()
          return
        }
        detachAttempt()
        const code = reason instanceof Error && reason.name === 'WorkspaceCreateError'
          ? (reason as Error & { rpcError?: { code?: string } }).rpcError?.code : undefined
        // Host create currently folds path, registry and carrier failures into
        // the same refusal code. None proves that no durable registration occurred.
        setAdoption({ kind: 'unconfirmed', path, reason: code === 'workspace/invalid-path' ? 'folderOrRegistry' : 'unknown',
          selectedId: attempt.selectedId, navigationKey: attempt.navigationKey })
      },
    )
    return receipt.promise
  }
  // Preserve RC1's native header action seam using the same guarded owner.
  useImperativeHandle(ref, () => ({
    adopt: path => flowOpen || attemptRef.current !== null || adoption !== null || errorOpen
      ? Promise.resolve(false) : adoptDirectory(path),
  }))

  const openDirectoryFlow = useCallback((): void => {
    autoOpenConsumed.current = true
    onClose()
    setErrorOpen(false)
    setModalError(null)
    setAdoption(null)
    setFlowOpen(true)
  }, [onClose])

  // Only skip the menu when adding is the sole option. Wait for the first list result before treating
  // an empty workspace list as final, except on an add-only surface.
  const listSettled = addOnly || workspaceSnapshot.phase === 'ready'
  const addIsTheOnlyEntry = !pinAdd && listSettled && addEntries.length === 1
  // `flowBusy` gates this exactly as it disables the equivalent menu entry: a
  // pick still being adopted owns the surface until it settles.
  useEffect(() => {
    if (!open) autoOpenConsumed.current = false
    if (open && addIsTheOnlyEntry && !flowBusy && adoption === null && !errorOpen && !autoOpenConsumed.current) {
      autoOpenConsumed.current = true
      openDirectoryFlow()
    }
  }, [open, addIsTheOnlyEntry, flowBusy, openDirectoryFlow, adoption, errorOpen])

  /** Owner side of the flow conversation: adopt keeps the flow open (busy) until the Host answers. */
  const flowOwner: DirectoryFlowOwnerProps = {
    open: flowOpen,
    busy: pickingFolder,
    onPicked: (path) => {
      if (!flowOpen || attemptRef.current !== null) return
      void adoptDirectory(path)
    },
    onCancel: () => { setFlowOpen(false) },
    onError: (message) => {
      if (!flowOpen) return
        setFlowOpen(false)
      setModalError(message)
      setErrorRetryable(true)
      setErrorOpen(true)
    },
  }

  const listAuthoritative = workspaceSnapshot.phase === 'ready' && workspaceSnapshot.state === 'idle'
  const confirmedAvailable = adoption?.kind === 'confirmed' && listAuthoritative
    && workspaceSnapshot.items.some(item => item.workspaceId === adoption.workspaceId)
  const confirmedUnavailable = adoption?.kind === 'confirmed' && listAuthoritative && !confirmedAvailable

  const handleSelect = useCallback((id: string): void => {
    if (id === ADD_WORKSPACE) {
      openDirectoryFlow()
      return
    }
    onPick(id as WorkspaceId)
  }, [onPick, openDirectoryFlow])

  return (
    <>
      <Menu
        open={open && !addIsTheOnlyEntry && !menuIsEmpty}
        anchor={null}
        items={items}
        {...pinAdd ? { footer: addEntries } : {}}
        search={showSearch ? {
          label: t('picker.search'),
          value: query,
          onChange: setQuery,
          emptyMessage: t('picker.noResults'),
          skipAutoFocusOnTouch: true,
        } : undefined}
        maxVisibleRows={pinAdd ? VISIBLE_WORKSPACE_ROWS : undefined}
        selectedId={selectedId}
        onSelect={handleSelect}
        onClose={onClose}
        side={side}
        portal
        anchorRef={anchorRef ?? absentAnchor}
      />
      {open && !addIsTheOnlyEntry && !menuIsEmpty && workspaceSnapshot.phase === 'pending' && <div className={css.menuStatus} role="status">{t('picker.loading')}</div>}
      {renderDirectoryFlow(flowOwner)}
      <Modal
        open={adoption !== null}
        onClose={stopWaiting}
        closeLabel={t('close')}
        title={adoption?.kind === 'confirmed' ? t(confirmedUnavailable ? 'adoption.unavailableTitle' : 'adoption.confirmedTitle')
          : adoption?.kind === 'unconfirmed' ? t('adoption.unconfirmedTitle') : t('adoption.waitTitle')}
        footer={(
          <>
            <Button variant={adoption?.kind === 'confirmed' ? 'outline' : 'primary'} className={css.modalAction} onClick={stopWaiting}>
              {adoption?.kind === 'waiting' || adoption?.kind === 'slow' ? t('adoption.stopWaiting') : t('close')}
            </Button>
            {adoption?.kind === 'confirmed' && !confirmedUnavailable && <Button variant="primary" className={css.modalAction} disabled={!confirmedAvailable} onClick={() => {
              if (!confirmedAvailable) return
              const workspaceId = adoption.workspaceId
              const context = liveContext.current?.()
              if (context !== undefined && (context.navigationKey !== navigationKey || context.workspaceSnapshot.phase !== 'ready' || context.workspaceSnapshot.state !== 'idle'
                || !context.workspaceSnapshot.items.some(row => row.workspaceId === workspaceId))) {
                stopWaiting()
                return
              }
              stopWaiting()
              pickRef.current(workspaceId)
            }}>{t('adoption.openWorkspace')}</Button>}
          </>
        )}
      >
        <div className={css.adoptionStatus} role="status">
          {adoption?.kind === 'waiting' ? t('adoption.waitMessage')
          : adoption?.kind === 'slow' ? t('adoption.slowMessage')
          : adoption?.kind === 'unconfirmed' ? t('adoption.unconfirmedMessage')
          : adoption?.kind === 'confirmed' ? t(confirmedUnavailable ? 'adoption.unavailableMessage'
            : confirmedAvailable ? 'adoption.confirmedMessage' : 'adoption.listUncertainMessage') : null}
        </div>
        {adoption?.kind === 'unconfirmed' && <div className={css.adoptionStatus}>{t(adoption.reason === 'folderOrRegistry'
          ? 'adoption.folderOrRegistry' : 'adoption.unknownReason')}</div>}
      </Modal>
      <Modal
        open={errorOpen}
        onClose={closeModal}
        closeLabel={t('close')}
        title={t('folderError.title')}
        footer={(
          <>
            <Button variant="outline" className={css.modalAction} onClick={closeModal}>{t('cancel')}</Button>
            {/* Retrying needs an occupant to serve the flow; without one the
              * button would open a flow nobody can answer or cancel. */}
            {errorRetryable && (
              <Button variant="primary" className={css.modalAction} disabled={!flowAvailable} onClick={openDirectoryFlow}>{t('folderError.retry')}</Button>
            )}
          </>
        )}
      >
        <div className={css.modalError} role="alert">{modalError}</div>
      </Modal>
    </>
  )
}

/**
 * The flow inputs both picker surfaces forward unchanged; each surface
 * supplies only the render function of its own directory-flow hole.
 */
type PickerSurfaceProps = Pick<
  WorkspacePickFlowProps,
  't' | 'open' | 'anchorRef' | 'useWorkspaces' | 'createWorkspace' | 'useDirectoryFlow' | 'selectedId' | 'onPick' | 'onClose' | 'getAdoptionContext'
>

function surfaceFlow(
  { t, open, anchorRef, useWorkspaces, createWorkspace, useDirectoryFlow, selectedId, onPick, onClose, getAdoptionContext }: PickerSurfaceProps,
  renderDirectoryFlow: WorkspacePickFlowProps['renderDirectoryFlow'],
  navigationKey: string | undefined,
): ReactElement {
  return (
    <WorkspacePickFlow
      t={t}
      open={open}
      anchorRef={anchorRef}
      useWorkspaces={useWorkspaces}
      createWorkspace={createWorkspace}
      useDirectoryFlow={useDirectoryFlow}
      renderDirectoryFlow={renderDirectoryFlow}
      selectedId={selectedId}
      navigationKey={navigationKey}
      getAdoptionContext={getAdoptionContext}
      onPick={onPick}
      onClose={onClose}
    />
  )
}

/**
 * The conversation empty-state registration: adapts the owner share to the
 * core flow (all state and semantics live in the flow / the owner).
 * @param props - empty-state slot props (owner share + injected creation callback).
 * @returns the flow element.
 */
export function WorkspacePicker(props: WorkspacePickerProps) {
  const { renderSlot } = props
  const navigationKey = props.useSessions(adoptionNavigationKey)
  return surfaceFlow(props, owner => renderSlot('conversation.hero.workspace.directoryFlow', owner), navigationKey)
}

/**
 * The `workspace.picker` Factory definition: the same flow for another
 * plugin's surface, under the Factory's own directory-flow hole.
 * @param props - caller input, injected creation share, and the locale seat.
 * @returns the flow element.
 */
export function WorkspacePickerFactory(props: WorkspacePickerFactoryProps) {
  const { renderSlot } = props
  const navigationKey = props.useSessions(adoptionNavigationKey)
  return surfaceFlow(props, owner => renderSlot('workspace.picker.directoryFlow', owner), navigationKey)
}
