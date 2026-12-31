/** Bounded, escalating process shutdown for the long-lived CLI surfaces. */

/** Maximum grace allowed for the application tree to dispose before process exit. */
export const PROCESS_SHUTDOWN_TIMEOUT_MS = 5_000

/** Installation-supplied cooperative admission owner. No generic plugin, API,
 * or boolean idle snapshot is an admission permit. Fence must synchronously
 * close admission before drain starts; reopen only before irreversible stop. */
export interface UpdateAdmissionParticipant {
  readonly id: string
  fence(deadlineAt?:number): { readonly epoch: string; drain(signal: AbortSignal): Promise<string>; reopen(): void; confirmDisposed(signal: AbortSignal): Promise<string>; closeThroughOriginalOwner?(dispose:()=>Promise<void>,signal:AbortSignal):Promise<void> }
}
export type UpdateStopResult =
  | { kind: 'disposed'; participantId: string; epoch: string; drainSha256: string; disposalSha256: string }
  | { kind: 'blocked'; reason: 'unsupported-participant' | 'admission-drain-failed'; irreversible: false }
  | { kind: 'unknown'; reason: 'interrupted' | 'native-dispose-unconfirmed' | 'already-stopping'; irreversible: boolean }

/** Process-exit controller shared by normal completion and Unix signal handlers. */
export interface ProcessShutdown {
  /** Start or join graceful disposal before allowing natural completion with `code`. */
  shutdown(code: number): Promise<void>
  /** Start graceful disposal followed by exit, or force exit when shutdown is already running. */
  interrupt(code: number): void
  /** Controlled installation path; normal shutdown and signal behavior stay unchanged. */
  shutdownForUpdate(participant: UpdateAdmissionParticipant | undefined, timeoutMs: number): Promise<UpdateStopResult>
}

/**
 * Create one process-exit controller around an application disposer.
 * @param dispose - Whole-application teardown that resolves at quiescence.
 * @param forceExit - Function that exits the process immediately, replaceable by tests.
 * @param complete - Function that records the natural completion code, replaceable by tests.
 * @param timeoutMs - Grace before forced exit, replaceable by tests.
 * @returns A controller whose normal calls coalesce and whose repeated signal call escalates.
 */
export function createProcessShutdown(
  dispose: () => Promise<void>,
  forceExit: (code: number) => void = (code) => { process.exit(code) },
  complete: (code: number) => void = (code) => { process.exitCode = code },
  timeoutMs = PROCESS_SHUTDOWN_TIMEOUT_MS,
): ProcessShutdown {
  let pending: Promise<void> | undefined
  let timeout: ReturnType<typeof setTimeout> | undefined
  let completed = false
  let forceExited = false
  let updateActive = false
  let updateInterrupted = false

  const clearExitTimeout = (): void => {
    /* v8 ignore else -- shutdown() arms the timer before any asynchronous exit path can run. */
    if (timeout !== undefined) clearTimeout(timeout)
  }

  const forceExitOnce = (code: number): void => {
    if (forceExited) return
    forceExited = true
    clearExitTimeout()
    forceExit(code)
  }

  const completeOnce = (code: number): void => {
    if (completed || forceExited) return
    completed = true
    clearExitTimeout()
    complete(code)
  }

  const start = (code: number, forceAfterDispose: boolean): Promise<void> => {
    if (pending !== undefined) return pending
    timeout = setTimeout(() => { forceExitOnce(code) }, timeoutMs)
    pending = Promise.resolve().then(dispose).then(
      () => {
        if (forceAfterDispose) forceExitOnce(code)
        else completeOnce(code)
      },
      () => { forceExitOnce(code) },
    )
    return pending
  }

  const digest = (value: unknown): value is string => typeof value === 'string' && /^[a-f0-9]{64}$/.test(value)
  const shutdownForUpdate = async (participant: UpdateAdmissionParticipant | undefined, budget: number): Promise<UpdateStopResult> => {
    if (pending !== undefined || updateActive || completed || forceExited) return { kind: 'unknown', reason: 'already-stopping', irreversible: pending !== undefined }
    if (participant === undefined || !Number.isSafeInteger(budget) || budget < 1 || budget > 120_000) return { kind: 'blocked', reason: 'unsupported-participant', irreversible: false }
    updateActive = true
    updateInterrupted = false
    const abort = new AbortController()
    const expiresAt = performance.now() + budget
    const expire = (): void => { abort.abort(new Error('cooperative deadline')) }
    // The timer only wakes an asynchronous waiter. Synchronous participant or
    // native disposer work can delay it, so elapsed monotonic time is authority.
    const requireBudget = (): void => {
      if (performance.now() >= expiresAt) expire()
      abort.signal.throwIfAborted()
    }
    const deadline = setTimeout(expire, budget)
    let permit: ReturnType<UpdateAdmissionParticipant['fence']> | undefined
    let irreversible = false
    const awaitBounded = <T>(job: Promise<T>): Promise<T> => new Promise((resolve, reject) => {
      const onAbort = (): void => { reject(abort.signal.reason) }
      if (abort.signal.aborted) onAbort()
      else abort.signal.addEventListener('abort', onAbort, { once: true })
      void job.then(resolve, reject).finally(() => abort.signal.removeEventListener('abort', onAbort))
    })
    try {
      // No await before the owner closes the real admission primitive.
      permit = participant.fence(expiresAt)
      requireBudget()
      const epoch = permit.epoch
      if (!/^[a-f0-9-]{36}$/.test(epoch) || !/^[a-z][a-z0-9-]{0,63}$/.test(participant.id)) throw new Error('invalid admission identity')
      requireBudget()
      const drainSha256 = await awaitBounded(permit.drain(abort.signal))
      requireBudget()
      if (!digest(drainSha256)) throw new Error('drain unconfirmed')
      requireBudget()
      if (updateInterrupted || pending !== undefined) return { kind: 'unknown', reason: 'interrupted', irreversible: pending !== undefined }
      // Share the existing shutdown pending state. Do not arm its ordinary
      // force-exit timer: after irreversible failure this is NOT a stop proof.
      // Enter the irreversible call in this synchronous turn, not a queued
      // microtask that could begin after the admission deadline.
      const disposal = Promise.withResolvers<void>()
      requireBudget()
      irreversible = true
      pending = disposal.promise.then(() => {}, () => {})
      try { disposal.resolve(permit.closeThroughOriginalOwner===undefined?dispose():permit.closeThroughOriginalOwner(dispose,abort.signal)) } catch (error) { disposal.reject(error) }
      requireBudget()
      await awaitBounded(disposal.promise)
      requireBudget()
      const disposalSha256 = await awaitBounded(permit.confirmDisposed(abort.signal))
      requireBudget()
      if (!digest(disposalSha256) || updateInterrupted || forceExited) return { kind: 'unknown', reason: 'native-dispose-unconfirmed', irreversible: true }
      requireBudget()
      completeOnce(0)
      return { kind: 'disposed', participantId: participant.id, epoch, drainSha256, disposalSha256 }
    } catch {
      if (irreversible || pending !== undefined || updateInterrupted) return { kind: 'unknown', reason: updateInterrupted ? 'interrupted' : 'native-dispose-unconfirmed', irreversible: irreversible || pending !== undefined }
      if (permit === undefined) return { kind: 'unknown', reason: 'native-dispose-unconfirmed', irreversible: false }
      try { permit.reopen() } catch { return { kind: 'unknown', reason: 'native-dispose-unconfirmed', irreversible: false } }
      return { kind: 'blocked', reason: 'admission-drain-failed', irreversible: false }
    } finally {
      clearTimeout(deadline)
      updateActive = false
    }
  }

  return {
    shutdown(code) {
      if (updateActive) updateInterrupted = true
      return start(code, false)
    },
    interrupt(code) {
      if (updateActive) updateInterrupted = true
      if (pending !== undefined) {
        forceExitOnce(code)
        return
      }
      void start(code, true)
    },
    shutdownForUpdate,
  }
}
