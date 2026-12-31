/** Isolate default-task path I/O from the Workspace registry's mutation queue. */
import { spawn } from 'node:child_process'
import { fileURLToPath } from 'node:url'
import { dirname, normalize } from 'node:path'
import { fullyQualifiedWorkspacePath } from './paths.ts'

export type DefaultWorkspaceFailureReason = 'timeout' | 'filesystem' | 'history' | 'lookup' | 'registry'

export class DefaultWorkspacePreparationError extends Error {
  readonly reason: DefaultWorkspaceFailureReason

  constructor(reason: DefaultWorkspaceFailureReason, message: string, cause?: unknown) {
    super(message, { cause })
    this.reason = reason
    this.name = 'DefaultWorkspacePreparationError'
  }
}

const worker = fileURLToPath(new URL('../src/default-directory-worker.mjs', import.meta.url))
const samePath = (a: string,b: string): boolean => process.platform === 'win32' ? normalize(a).toLowerCase() === normalize(b).toLowerCase() : normalize(a) === normalize(b)

/** A single owned child (never a shell or another uninterruptible recursive
 * operation in the Host). On deadline/cancellation terminate and wait for
 * actual close before resolving/rejecting; no late call can mutate registry. */
export function prepareDefaultWorkspaceDirectory(path: string, signal: AbortSignal, managedRoot?: string,
  workerFile = worker): Promise<string> {
  if (!fullyQualifiedWorkspacePath(path) || (managedRoot !== undefined && !fullyQualifiedWorkspacePath(managedRoot))) {
    return Promise.reject(new DefaultWorkspacePreparationError('lookup','Workspace path is not fully qualified'))
  }
  if (signal.aborted) return Promise.reject(new DefaultWorkspacePreparationError('timeout','Default Workspace preparation canceled or timed out'))
  return new Promise((resolve,reject) => {
    const env = { ...process.env }
    for (const key of Object.keys(env)) if (['NODE_OPTIONS','NODE_PATH'].includes(key.toUpperCase())) delete env[key]
    const child = spawn(process.execPath,[workerFile,path,...managedRoot === undefined ? [] : [managedRoot]],
      { shell: false, windowsHide: true, stdio: ['ignore','pipe','ignore'], env })
    const chunks: Buffer[] = []
    let size = 0
    let problem: DefaultWorkspacePreparationError | undefined
    const stop = (reason: DefaultWorkspacePreparationError) => {
      problem ??= reason
      // This owned worker spawns no descendants and installs no signal
      // handlers; on Windows Node terminates this exact child process.
      if (child.exitCode === null && child.signalCode === null) child.kill('SIGKILL')
    }
    const canceled = () => stop(new DefaultWorkspacePreparationError('timeout','Default Workspace preparation canceled or timed out'))
    signal.addEventListener('abort',canceled,{ once: true })
    child.stdout?.on('data',(chunk: Buffer) => {
      size += chunk.length
      if (size > 32 * 1024) stop(new DefaultWorkspacePreparationError('filesystem','Default Workspace directory worker response too large'))
      else chunks.push(chunk)
    })
    child.on('error',(cause) => { problem ??= new DefaultWorkspacePreparationError('filesystem','Default Workspace directory worker could not run',cause) })
    child.once('close',(code) => {
      signal.removeEventListener('abort',canceled)
      if (problem !== undefined) { reject(problem); return }
      if (signal.aborted) { reject(new DefaultWorkspacePreparationError('timeout','Default Workspace preparation canceled or timed out')); return }
      if (code !== 0) { reject(new DefaultWorkspacePreparationError('filesystem','Default Workspace directory unavailable')); return }
      try {
        const output = JSON.parse(Buffer.concat(chunks).toString('utf8'))
        if (typeof output.canonical !== 'string' || !fullyQualifiedWorkspacePath(output.canonical)) throw new Error('Invalid directory response')
        if (managedRoot !== undefined && (!samePath(dirname(path),managedRoot) || !samePath(output.canonical,path))) throw new Error('Managed directory result escaped its designated path')
        resolve(output.canonical)
      } catch (cause) { reject(new DefaultWorkspacePreparationError('filesystem','Default Workspace directory worker returned an invalid response',cause)) }
    })
    if (signal.aborted) canceled()
  })
}

/** Await read-only/preparatory work promptly on cancellation. Never use this
 * around registry commits. The registry retains the underlying work token
 * until settlement to prevent accumulating uncooperative reads/resolvers. */
export function waitForPreparation<T>(pending: Promise<T>, signal: AbortSignal): Promise<T> {
  return new Promise((resolve,reject) => {
    const abort = () => reject(new DefaultWorkspacePreparationError('timeout','Default Workspace preparation canceled or timed out'))
    signal.addEventListener('abort',abort,{once:true})
    pending.then(
      value => { signal.removeEventListener('abort',abort); signal.aborted ? abort() : resolve(value) },
      error => { signal.removeEventListener('abort',abort); reject(error) },
    )
    if (signal.aborted) abort()
  })
}
