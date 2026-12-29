// Necessary ownership checks for the proposed RC3 migration. This is NOT an
// authorization grant, signature verification, Windows admission or permission
// to access user data. The trusted host must also establish an admitted product
// launcher, exact reviewed package bytes and existing OS/access policy.
import { lstatSync, readFileSync, realpathSync } from 'node:fs'
import { isAbsolute, join, relative, sep } from 'node:path'
import { fileURLToPath, pathToFileURL } from 'node:url'
import { standardSeedOrder } from './standard-profile-seeds.mjs'
const fail = reason => { throw new Error('PAIR standard package ownership: '+reason) }
function physicalDir(path) {
  if (typeof path !== 'string' || !isAbsolute(path)) fail('expected absolute package directory')
  const canonical = realpathSync(path)
  if (!lstatSync(canonical).isDirectory()) fail('expected directory')
  return canonical
}
function inside(root, path) {
  const rel = relative(root,path)
  return rel !== '' && rel !== '..' && !rel.startsWith('..'+sep) && !isAbsolute(rel)
}
function ordinaryRelativePath(rel) {
  if (typeof rel !== 'string' || !/^[A-Za-z0-9_.-]+(?:\/[A-Za-z0-9_.-]+)*$/.test(rel) || rel.split('/').some(x=>x==='.'||x==='..')) fail('expected package-relative entry')
  return rel
}
function ordinaryPackageFile(root, rel) {
  let candidate=root
  const parts=ordinaryRelativePath(rel).split('/')
  for (const [i,part] of parts.entries()) {
    candidate=join(candidate,part)
    const st=lstatSync(candidate)
    if (st.isSymbolicLink() || (i===parts.length-1 ? !st.isFile() : !st.isDirectory())) fail('package member is not an ordinary physical file')
  }
  if (realpathSync(candidate)!==candidate) fail('redirected package member')
  return candidate
}
// Intended caller passes the actual DSH/Cordis pluginPackages service and
// profileContext; entryUrl must be the active module's own import.meta.url,
// not a path received from an RPC client. expectedVersion must be the pinned,
// host-reviewed admitted package version.
export function assertSelectedStandardProfileOwner({ pluginPackages, profileContext, name, expectedVersion, entryUrl, relativeEntry, requireBundleBinding=false }) {
  if (!standardSeedOrder.includes(name) || typeof expectedVersion!=='string' || !expectedVersion) fail('unknown package or version')
  const resolution=pluginPackages?.resolution
  const profileRoot=physicalDir(profileContext?.dir)
  if (!resolution?.profileDir || physicalDir(resolution.profileDir)!==profileRoot || !Array.isArray(resolution.entries)) fail('native profile resolution unavailable')
  // Native DSH intentionally excludes selected bundle roots from the profile
  // dependency entries (collectProfileScopePackages deletes those names). A
  // self-inserting root also need not appear in bundlePlugins; that map only
  // holds another package explicitly declared as one bundle's dependency.
  // Check the actual local root plus runtime lookup, not a fabricated entry.
  const entries=resolution.entries.filter(entry=>entry.name===name)
  if (entries.some(entry=>entry.scope==='installation') || entries.length>1
    || (entries.length && (entries[0].scope!=='profile'||entries[0].version!==expectedVersion))
    || !resolution.localPackageNames?.includes(name)) fail('installation alias or wrong selected version')
  const nodeModules=join(profileRoot,'node_modules')
  if (physicalDir(nodeModules)!==nodeModules) fail('selected package is outside the profile package store')
  const packageDir=physicalDir(join(nodeModules,name))
  if (!inside(nodeModules,packageDir) || (entries.length && physicalDir(entries[0].packageDir)!==packageDir)) fail('selected package is outside the profile package store')
  if (!Array.isArray(profileContext.startedBundles) || !profileContext.startedBundles.includes(name)) fail('not a started bundle')
  const bindings=resolution.bundlePlugins?.filter(binding=>binding.name===name)??[]
  if (bindings.length>1 || (requireBundleBinding&&bindings.length!==1)
    || (bindings.length&&physicalDir(bindings[0].bundleDir)!==packageDir)) fail('wrong actual bundle row binding')
  const selected=pluginPackages.packageOf(name,pathToFileURL(join(profileRoot,'package.json')).href)
  if (!selected || selected.name!==name || selected.version!==expectedVersion || physicalDir(selected.dir)!==packageDir) fail('native runtime interception resolves a different owner')
  const manifestPath=ordinaryPackageFile(packageDir,'package.json')
  const manifest=JSON.parse(readFileSync(manifestPath,'utf8'))
  if (manifest.name!==name || manifest.version!==expectedVersion || selected.manifest.name!==name || selected.manifest.version!==expectedVersion) fail('actual package manifest differs')
  const patch=manifest.dsh?.bundle?.patch
  if (typeof patch!=='string'||!patch.startsWith('./')) fail('standard bundle patch missing')
  ordinaryPackageFile(packageDir,patch.slice(2))
  const entryPath=ordinaryPackageFile(packageDir,relativeEntry)
  if (fileURLToPath(entryUrl)!==entryPath || realpathSync(fileURLToPath(entryUrl))!==entryPath) fail('executing module differs from selected bundle')
  return Object.freeze({ name,version:manifest.version,scope:'profile',profileRoot,packageDir,entryPath })
}
