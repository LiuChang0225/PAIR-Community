/** Bounded directory preparation in an owned Node child. No registry access. */
import { lstat, mkdir, realpath, stat } from 'node:fs/promises'
import { isAbsolute, parse, normalize, dirname, relative, sep, join } from 'node:path'
import { fileURLToPath } from 'node:url'

const same = (a,b) => process.platform === 'win32' ? a.toLowerCase() === b.toLowerCase() : a === b
const isMissing = error => error?.code === 'ENOENT'
const missingParent = () => new Error('Parent directory became unavailable')
const dir = value => { if (!value.isDirectory()) throw new Error('Not a directory') }
async function ensureDirectory(path, probe, io) {
  try { dir(await probe(path)); return }
  catch (error) { if (!isMissing(error)) throw error }
  try {
    // Never ask libuv/Node to recursively climb a redirected directory. If
    // the observed parent vanished (or contradicts the child syscall), stop.
    await io.mkdir(path, { recursive: false, mode: 0o700 })
  } catch (error) {
    if (isMissing(error)) throw missingParent()
    if (error?.code !== 'EEXIST') throw error
  }
  dir(await probe(path))
}

/** Internal test seam for contradictory filesystem results, not a Remote API. */
export async function prepareDirectory(candidate, managedRoot, io = { lstat, mkdir, realpath, stat }) {
  const path = normalize(candidate)
  if (!isAbsolute(path) || !parse(path).root || (process.platform === 'win32' && ['\\', '/'].includes(parse(path).root))) {
    throw new Error('Directory is not fully qualified')
  }
  if (managedRoot !== undefined) {
    const root = normalize(managedRoot)
    if (!isAbsolute(root) || !same(dirname(path),root) || same(root,path)) throw new Error('Managed task directory is outside its root')
    const parent = dirname(root)
    // The trusted launcher already establishes the physical per-user data
    // parent. Never follow a new managed link/junction into its profile/home.
    dir(await io.lstat(parent))
    if (!same(await io.realpath(parent),parent)) throw new Error('Managed parent is not physical')
    const physicalProbe = async name => {
      const info = await io.lstat(name)
      if (info.isSymbolicLink() || !same(await io.realpath(name),name)) throw new Error('Managed directory is not physical')
      return info
    }
    await ensureDirectory(root,physicalProbe,io)
    await ensureDirectory(path,physicalProbe,io)
    const canonical = await io.realpath(path)
    if (!same(canonical,path)) throw new Error('Managed directory is not physical')
    return canonical
  }
  const root = parse(path).root
  const parts = relative(root,path).split(sep).filter(Boolean)
  if (parts.length > 64) throw new Error('Directory nesting exceeds bounded preparation')
  dir(await io.stat(root))
  let parent = root
  for (const part of parts) {
    parent = join(parent,part)
    await ensureDirectory(parent,name => io.stat(name),io)
  }
  const canonical = await io.realpath(path)
  dir(await io.stat(canonical))
  return canonical
}

if (process.argv[1] && same(fileURLToPath(import.meta.url),normalize(process.argv[1]))) {
  try {
    if (process.argv.length < 3 || process.argv.length > 4) throw new Error('Invalid directory worker invocation')
    const canonical = await prepareDirectory(process.argv[2],process.argv[3])
    process.stdout.write(JSON.stringify({ canonical })+'\n')
  } catch {
    // The path can contain private deployment/account names. Do not emit it
    // or propagate native error bodies to the UI.
    process.exitCode = 1
  }
}
