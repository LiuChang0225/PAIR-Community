// The DSH 0.3 self-bundle preflight. It is intentionally NOT an owner issuer,
// signed artifact verifier, plugin installer, app startup hook or Cordis row.
import { createHash } from 'node:crypto'
import { lstat, open, readdir, realpath } from 'node:fs/promises'
import { createRequire } from 'node:module'
import { dirname, isAbsolute, join, relative, sep } from 'node:path'
import { pathToFileURL } from 'node:url'

const pkg = '@pair/kb-standard'
const id = 'pair-kb-standard'
const version = '0.1.0'
const patchFile = 'cordis.patch.yml'
const entryFile = 'cordis.mjs'
const codeFiles = Object.freeze([
  'README.md', 'client.js', entryFile, patchFile, 'package.json',
  'standard-documents.d.mts', 'standard-documents.mjs',
].sort())
const sha = data => createHash('sha256').update(data).digest('hex')
const url = path => pathToFileURL(path).href
const wrong = () => Error('PAIR_KB_MANAGED_PROFILE_INVALID')
const shadow = () => Error('PAIR_KB_MANAGED_PACKAGE_SHADOWED')
const unreviewed = () => Error('PAIR_KB_MANAGED_PACKAGE_BYTES_NOT_REVIEWED')
const disabled = () => Error('PAIR_KB_MANAGED_BUNDLE_NOT_ENABLED')
const beneath = (path, root) => {
  const part = relative(root, path)
  return part !== '' && part !== '..' && !part.startsWith('..' + sep) && !isAbsolute(part)
}
const own = (object, key) => Object.hasOwn(object ?? {}, key)

function isLocalArchive(spec) {
  // This is only a restriction on package-manager state; never open this path.
  // pnpm saves local tgz as "file:...", often relative even on Windows.
  if (typeof spec !== 'string' || !spec.startsWith('file:')) return false
  const rest = spec.slice(5)
  return !/[\u0000-\u001f]/u.test(rest) && !/^(?:[/\\]{2})/u.test(rest)
    && !/^[a-z][a-z0-9+.-]{1,}:|:\/\//iu.test(rest) && /\.tgz$/iu.test(rest)
}

export function checkManagedProfileManifest(manifest) {
  const bundleNames = manifest?.dsh?.profile?.bundles
  if (!Array.isArray(bundleNames) || !bundleNames.includes(pkg)) throw disabled()
  if (bundleNames.filter(name => name === pkg).length !== 1
    || !isLocalArchive(manifest?.dependencies?.[pkg])
    || own(manifest.peerDependencies, pkg) || own(manifest.optionalDependencies, pkg)) throw wrong()
}

const relevantRow = value => value?.id === id || value?.name === pkg
  || (typeof value?.name === 'string' && value.name.startsWith(pkg + '/'))
const exactRow = row => relevantRow(row) && row.id === id && row.name === pkg
  && !row.disabled && Object.keys(row).every(key => key === 'id' || key === 'name')
const soleLayerPatch = patches => Array.isArray(patches) && patches.length === 1
  && Object.keys(patches[0]).length === 1 && Array.isArray(patches[0].insert)
  && patches[0].insert.length === 1 && exactRow(patches[0].insert[0]) && !own(patches[0].insert[0], 'disabled')

// Native readProfilePatches retains the loaded bundle patch's object. Reject
// both a second row and a later replacement/demotion of the reserved row;
// looking only at the final row would miss an overridden insertion.
export function checkManagedRows(ownedPatch, ordered, effective) {
  if (!Array.isArray(ordered) || ordered.filter(patch => patch === ownedPatch).length !== 1
    || !soleLayerPatch([ownedPatch])) throw shadow()
  let visited = 0
  const allRows = (value, matched, ancestors = new Set()) => {
    if (value === null || typeof value !== 'object') return
    if (++visited > 100_000 || ancestors.size > 64 || ancestors.has(value)) throw wrong()
    if (!Array.isArray(value) && relevantRow(value)) matched.push(value)
    ancestors.add(value)
    for (const item of Object.values(value)) allRows(item, matched, ancestors)
    ancestors.delete(value)
  }
  for (const other of ordered) {
    if (other === ownedPatch) continue
    const matches = []
    allRows(other, matches)
    if (matches.length) throw shadow()
  }
  if (!Array.isArray(effective)) throw wrong()
  const actual = []
  allRows(effective, actual)
  if (actual.length !== 1 || !exactRow(actual[0])) throw shadow()
}

export function checkManagedResolutionTable(resolution, profileDir) {
  if (resolution?.profileDir !== profileDir || !Array.isArray(resolution.entries)
    || !Array.isArray(resolution.bundlePlugins) || !Array.isArray(resolution.localPackageNames)
    || !Array.isArray(resolution.linkedRoots)) throw wrong()
  // For a bundle whose one row references its own name, DSH 741a7ae profile.ts
  // removes the bundle itself from entries. It routes the declared direct
  // local package natively, not through an installation or another bundle.
  if (resolution.localPackageNames.filter(name => name === pkg).length !== 1
    || resolution.entries.some(row => row.name === pkg)
    || resolution.bundlePlugins.some(row => row.name === pkg)
    || resolution.linkedRoots.some(row => row.name === pkg)) throw shadow()
}

const stableFile = (a, b) => b.isFile() && a.dev === b.dev && a.ino === b.ino
  && a.size === b.size && a.mtimeNs === b.mtimeNs && a.ctimeNs === b.ctimeNs

async function regular(path, maximum) {
  const a = await lstat(path, { bigint: true })
  if (!a.isFile() || a.size > BigInt(maximum) || await realpath(path) !== path) throw wrong()
  const handle = await open(path, 'r')
  try {
    // Check the already opened handle before reading. This is a bounded
    // snapshot check, not a Windows immutability or Authenticode claim.
    if (!stableFile(a, await handle.stat({ bigint: true }))) throw wrong()
    const bytes = Buffer.alloc(Number(a.size) + 1)
    let offset = 0
    for (;;) {
      const { bytesRead } = await handle.read(bytes, offset, bytes.length - offset, offset)
      if (!bytesRead) break
      offset += bytesRead
      if (offset > Number(a.size)) throw wrong()
    }
    if (offset !== Number(a.size) || !stableFile(a, await handle.stat({ bigint: true }))
      || !stableFile(a, await lstat(path, { bigint: true })) || await realpath(path) !== path) throw wrong()
    return bytes.subarray(0, offset)
  } finally {
    await handle.close()
  }
}

async function canonicalDirectory(path) {
  if (typeof path !== 'string' || !isAbsolute(path) || await realpath(path) !== path
    || !(await lstat(path)).isDirectory()) throw wrong()
  return path
}

async function physicalNativeFile(path, product) {
  if (!beneath(path, product) || await realpath(path) !== path || !(await lstat(path)).isFile()) throw wrong()
  return path
}

/**
 * Inspect the original resolver for an already explicitly selected *managed*
 * bundle in the already loaded current profile. The exact seven JS package
 * files must match the digest map from the separately reviewed package. Never
 * derive that review from the local files. This metadata alone is no release,
 * Windows trust, owner, or corpus grant. This path does not load the KB module.
 */
export async function inspectStandard091ManagedProfile({
  productRoot, profile, profileContext, reviewedCodeSha256, signal,
}) {
  signal.throwIfAborted()
  const product = await canonicalDirectory(productRoot)
  const profileDir = await canonicalDirectory(profile?.dir)
  const home = await canonicalDirectory(profileContext?.home)
  const anchor = join(product, 'package.json')
  if (profileContext.dir !== profileDir || profileContext.installAnchor !== anchor
    || profileContext.patchPath !== join(profileDir, 'cordis.patch.yml')
    || profile?.patchPath !== profileContext.patchPath
    || dirname(profileDir) !== join(home, 'profiles')
    || beneath(profileDir, product) || beneath(product, profileDir)) throw wrong()
  const profileManifestPath = join(profileDir, 'package.json')
  const diskManifest = await regular(profileManifestPath, 1 << 20)
  checkManagedProfileManifest(JSON.parse(diskManifest.toString('utf8')))
  const app = JSON.parse((await regular(anchor, 1 << 20)).toString('utf8'))
  if (app.name !== '@pair/agent-runtime' || app.version !== '0.3.0-alpha.1'
    || own(app.dependencies, pkg) || own(app.peerDependencies, pkg) || own(app.optionalDependencies, pkg)) throw shadow()
  const layers = profile.layers?.filter(layer => layer.packageName === pkg)
  if (!Array.isArray(layers) || layers.length !== 1 || !Array.isArray(profile.skippedBundles)
    || profile.skippedBundles.some(layer => layer.packageName === pkg)) throw shadow()

  // PNPM's direct link may be a junction, but its final package root must be
  // inside the selected profile's own node_modules (not a linked workspace).
  const link = join(profileDir, 'node_modules', '@pair', 'kb-standard')
  const expectedRoot = await canonicalDirectory(await realpath(link))
  const expectedManifest = join(expectedRoot, 'package.json')
  const expectedEntry = join(expectedRoot, entryFile)
  if (!beneath(expectedRoot, join(profileDir, 'node_modules'))
    || await realpath(layers[0].packageDir) !== expectedRoot || layers[0].patchPaths?.length !== 1
    || await realpath(layers[0].patchPaths[0]) !== join(expectedRoot, patchFile)
    || !soleLayerPatch(layers[0].patches)) throw shadow()

  if (!reviewedCodeSha256 || Object.keys(reviewedCodeSha256).sort().join('\n') !== codeFiles.join('\n')
    || (await readdir(expectedRoot)).sort().join('\n') !== codeFiles.join('\n')) throw unreviewed()
  let manifest
  for (const leaf of codeFiles) {
    signal.throwIfAborted()
    const bytes = await regular(join(expectedRoot, leaf), 4 * 1024 * 1024)
    if (sha(bytes) !== reviewedCodeSha256[leaf]) throw unreviewed()
    if (leaf === 'package.json') manifest = JSON.parse(bytes.toString('utf8'))
  }
  if (manifest?.name !== pkg || manifest.version !== version || manifest.private !== true
    || manifest.dsh?.bundle?.patch !== './' + patchFile || manifest.exports?.['.'] !== './' + entryFile
    || manifest.exports?.['./cordis'] !== './' + entryFile || own(manifest.dependencies, pkg)
    || own(manifest.optionalDependencies, pkg)) throw unreviewed()

  const profileRequire = createRequire(profileManifestPath)
  if (await realpath(profileRequire.resolve(pkg)) !== expectedEntry
    || await realpath(profileRequire.resolve(pkg + '/cordis')) !== expectedEntry) throw shadow()
  const boot = await physicalNativeFile(join(product, 'lib/profile-boot.js'), product)
  const fromBoot = createRequire(boot)
  const nativeModule = await physicalNativeFile(fromBoot.resolve('@deepseek-ai/dsh-app-boot'), product)
  const core = await physicalNativeFile(fromBoot.resolve('@deepseek-ai/cordis'), product)
  if (createRequire(nativeModule).resolve('@deepseek-ai/cordis') !== core) throw wrong()
  const [native, { Context }] = await Promise.all([import(url(nativeModule)), import(url(core))])
  if (await realpath(native.resolveBundleDir('dsh', pkg, anchor, profileDir)) !== expectedRoot) throw shadow()
  // These are the same loader patches and profile input runProfile uses, not
  // a wrapper overlay and not a reconstructed YAML parser.
  const ordered = native.readProfilePatches('dsh', profileContext, profile)
  checkManagedRows(layers[0].patches[0], ordered, native.composeEntries([ordered]))
  const table = await native.createRuntimeResolution({ installAnchor: anchor, profile, home })
  if (!(table instanceof native.ProfileRuntimeResolution)) throw wrong()
  checkManagedResolutionTable(table, profileDir)

  const probe = new Context()
  try {
    await probe.plugin(native.PluginPackages, { resolution: table }).await()
    const service = probe.get('pluginPackages')
    if (!(service instanceof native.PluginPackages) || service.resolution !== table) throw wrong()
    const fromTree = url(join(profileDir, 'cordis.yml'))
    for (const request of [pkg, pkg + '/cordis']) {
      const chosen = service.packageOf(request, fromTree)
      if (!chosen || chosen.name !== pkg || chosen.version !== version
        || await realpath(chosen.manifestPath) !== expectedManifest) throw shadow()
    }
    if (await realpath(link) !== expectedRoot
      || sha(await regular(profileManifestPath, 1 << 20)) !== sha(diskManifest)) throw shadow()
    signal.throwIfAborted()
    return Object.freeze({ kind: 'pair-kb-standard-managed-profile-metadata-only', profileDir, expectedRoot,
      expectedManifest, expectedEntry, version })
  } finally {
    await probe.fiber.dispose()
  }
}
