/** Source-development composition, not a signed package/release policy. */
import assert from 'node:assert/strict'
import { spawn } from 'node:child_process'
import { createHash } from 'node:crypto'
import { existsSync } from 'node:fs'
import { copyFile, cp, lstat, mkdir, readFile, readdir, realpath, stat, symlink, writeFile } from 'node:fs/promises'
import { createRequire } from 'node:module'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { upstreamLock } from './upstream.mjs'
import { applyWorkspaceControllerSources } from '../../packages/host-integration/workspace-controller/compose.mjs'
import { applyProductPresetIdentitySources } from '../../packages/host-integration/product-preset-identity/compose.mjs'
import { applyProductChatStatusSources } from '../../packages/host-integration/product-chat-status/compose.mjs'
import { applyProductSidebarBrandSources } from '../../packages/host-integration/product-sidebar-brand/compose.mjs'
import { applyProductShellLayoutSources } from '../../packages/host-integration/product-shell-layout/compose.mjs'
import { applyMarkdownDocumentSources } from '../../packages/host-integration/markdown-document/compose.mjs'
import { applyPdfBytePreviewSources } from '../../packages/host-integration/pdf-byte-preview/compose.mjs'
import { applyWorkspacePickerSources } from '../../packages/host-integration/workspace-picker/compose.mjs'
import { applyWorkspacePreparationSources } from '../../packages/host-integration/workspace-preparation/compose.mjs'

const here = dirname(fileURLToPath(import.meta.url)), root = fileURLToPath(new URL('../../', import.meta.url)), patches = join(root,'patches/dsh'), factoryRoot = join(root,'packages/agent-factory')
const hash = bytes => createHash('sha256').update(bytes).digest('hex')
const json = async file => JSON.parse(await readFile(file, 'utf8'))
// Explicit developer source mode only; ordinary signed/package composition remains pinned.
export async function composeGeneralProviderSourceProfile(options) {
  const {composeGeneralProviderSourceProfile:compose}=await import('./native-general-source-profile.mjs')
  return compose(options)
}
export const dshCommit = upstreamLock.commit
export const lockSha = upstreamLock.pnpmLockSha256
export const factoryDigest = platform => platform === 'win32' ? '08f491e1935546e6ed3618a6854f0ac10826f26646fe5cb30bb3704df8b04297' : '510296546a48cf50f8351f373289ee27ed96114e98a0fae392d869eb2c51433c'
export const nativeLayers = Object.freeze(['apps/pair-web/profiles/product.patch.yml','apps/pair-web/profiles/10-engineering.patch.yml','apps/pair-web/profiles/20-meeting.patch.yml','apps/pair-web/profiles/30-settings.patch.yml'])

export function run(exe, args, options = {}) {
  return new Promise((resolveRun, reject) => {
    const child = spawn(exe, args, { stdio:'inherit', windowsHide:true, ...options, shell:false })
    child.on('error', reject)
    child.on('exit', (code, signal) => code === 0 ? resolveRun() :
      reject(new Error(exe + ' ' + (signal || ('exited ' + code)))))
  })
}

export async function applyNativeSources({upstream}) {
  assert.equal(hash(await readFile(join(upstream,'pnpm-lock.yaml'))), lockSha, 'DSH lock mismatch; wrong source')
  // Each layer is verified at source, including every settings change. Some
  // Git invocations report exit 0 when they skip all patches under a parent repo.
  await applyLockedPatch(upstream,join(patches,'native-ui-and-presets.patch'),
    await json(join(patches,'native-ui-and-presets.lock.json')))
  // A registered onboarding step can be invisible; only actual visible modal ownership dismisses Settings.
  await applyLockedPatch(upstream,join(patches,'onboarding-visible-owner.patch'),
    await json(join(patches,'onboarding-visible-owner.lock.json')))
  await applyProductPresetIdentitySources(upstream)
  await applyProductChatStatusSources(upstream)
  await applyProductSidebarBrandSources(upstream)
  await applyProductShellLayoutSources(upstream)
  await applySettingsVoiceAndLinkRemovalSources(upstream,join(patches,'settings-trim.patch'))
  // RC1 native Windows picker IPC: terminal outcomes alone close the channel.
  await applyLockedPatch(upstream,join(patches,'win32-picker-ipc.patch'),
    await json(join(patches,'win32-picker-ipc.lock.json')))
  // Direct PAIR-owned preparation implementation; retained upstream hooks bind
  // the existing Registry/controller/SessionStore contracts without renaming.
  await applyWorkspacePreparationSources(upstream)
  await applyWorkspaceControllerSources(upstream)
  await applyLockedPatch(upstream,join(patches,'workspace-default-preparation.patch'),
    await json(join(patches,'workspace-default-preparation.lock.json')))
  // Manual directory adoption reports pending/uncertain outcomes without
  // automatically duplicating a request or selecting a stale result.
  await applyWorkspacePickerSources(upstream)
  // Optional settled-document presentation hook; ordinary chat and streaming retain the stock renderer.
  await applyMarkdownDocumentSources(upstream)
  // Byte-only native PDF presentation; the KB owner still verifies and authorizes the original.
  await applyPdfBytePreviewSources(upstream)
  // Keep Inspector virtual module metadata producer-portable.
  await applyLockedPatch(upstream,join(patches,'inspector-css-path.patch'),
    await json(join(patches,'inspector-css-path.lock.json')))
  for (const pkg of ['base','sdk-minimal']) {
    const patch = join(here,'profiles',pkg,'cordis.patch.yml')
    assert((await readFile(patch,'utf8')).includes("name: '@pair/agent-factory'"), 'Missing PAIR factory layer')
    await copyFile(patch,join(upstream,'packages/bundle',pkg,'cordis.patch.yml'))
  }
  const skill = 'pair-skill-baseline'
  await cp(join(root,'skills/default'),join(upstream,'packages/bundle/web-app',skill),{recursive:true})
}
/** RC1 linked local bundle cleanup follows the voice layer's existing read-aloud guard. */
export async function applySettingsVoiceAndLinkRemovalSources(upstream,settingsPatch) {
  const links=await json(join(patches,'plugin-link-removal.lock.json'))
  const voice=await json(join(patches,'voice','voice.lock.json'))
  for(const [path,[before]] of Object.entries(links)) if(voice[path])
    assert.equal(before,voice[path][1],'Link removal layer does not follow voice: '+path)
  const alreadyApplied=(await Promise.all(Object.entries(links).map(async ([path,[,after]])=>hash(await readFile(join(upstream,path)))===after))).every(Boolean)
  await applySettingsAndVoiceSources(upstream,settingsPatch,alreadyApplied?links:{})
  await applyLockedPatch(upstream,join(patches,'plugin-link-removal.patch'),links)
}
/** Voice source layer follows the settings trim; verify the shared patch chain on idempotent reruns. */
export async function applySettingsAndVoiceSources(upstream,settingsPatch,later={}) {
  const voiceDir=join(patches,'voice'), settings=await json(join(patches,'settings-trim.lock.json'))
  const voice=await json(join(voiceDir,'voice.lock.json'))
  for(const [path,[before]] of Object.entries(voice)) if(settings[path])
    assert.equal(before,settings[path][1],'Voice layer does not follow settings trim: '+path)
  const finalStates=await Promise.all(Object.entries(voice).map(async ([path,[,after]])=>hash(await readFile(join(upstream,path)))===(later[path]?.[1]??after)))
  if(finalStates.every(Boolean)) {
    for(const [path,[,after]] of Object.entries(settings)) if(!voice[path])
      assert.equal(hash(await readFile(join(upstream,path))),after,'Settings layer drift: '+path)
  } else {
    await applyLockedPatch(upstream,settingsPatch,settings)
    await applyLockedPatch(upstream,join(voiceDir,'voice.patch'),voice)
  }
  const name='pair-qwen-asr.ts', body=await readFile(join(voiceDir,name))
  assert.equal(hash(body),(await readFile(join(voiceDir,'bridge.sha256'),'utf8')).trim(),'Voice bridge source lock mismatch')
  const dest=join(upstream,'packages/experimental/voice-input-bundle/src',name)
  if(existsSync(dest)) assert.equal(hash(await readFile(dest)),hash(body),'Voice bridge conflicts with existing upstream source')
  else await writeFile(dest,body,{flag:'wx'})
}
export async function applyLockedPatch(cwd,patch,entries) {
  const observed = async path => {
    const absolute = join(cwd,path)
    let info
    try { info = await lstat(absolute) } catch(error) { if(error.code==='ENOENT')return null; throw error }
    assert(info.isFile()&&!info.isSymbolicLink(),'Native source layer is not a physical file: '+path)
    return hash(await readFile(absolute))
  }
  const pairs = await Promise.all(Object.entries(entries).map(async ([path,[before,after]]) => {
    assert((before===null||/^[a-f0-9]{64}$/.test(before))&&/^[a-f0-9]{64}$/.test(after),'Invalid source-lock digest: '+path)
    return {path,before,after,actual:await observed(path)}
  }))
  assert(pairs.length>0,'Empty native source patch')
  if (!pairs.every(x=>x.actual===x.after)) {
    assert(pairs.every(x=>x.actual===x.before),'Native source layer differs from its lock; choose an unmodified checkout.')
    // The archive need not itself have .git. Do not discover a surrounding PAIR
    // checkout: Git otherwise skips the diff --git paths as outside its prefix.
    // A normal Git-based upstream still resolves its own .git within this boundary.
    const env={...process.env,GIT_CEILING_DIRECTORIES:dirname(cwd)}
    // Every digest is over exact committed bytes (LF). In a source archive,
    // even without a local .git configuration, Git for Windows may inherit
    // core.autocrlf=true and rewrite applied files to CRLF. Override only this
    // invocation, for both preflight and actual application.
    for(const args of [['--check'],[]]) await run('git',['-c','core.autocrlf=false','-c','core.eol=lf','apply','--no-index','--whitespace=nowarn',...args,patch],{cwd,env})
  }
  for(const {path,after} of pairs) assert.equal(await observed(path),after,'Native source patch failed to land: '+path)
}
export async function linkDir(source, dest) {
  const src = await realpath(source)
  try { if (await realpath(dest) === src) return; throw Error('Conflicting package at '+dest) }
  catch(e) { if (e.code !== 'ENOENT') throw e }
  await mkdir(dirname(dest),{recursive:true})
  await symlink(src,dest,process.platform === 'win32' ? 'junction':'dir')
}
function npmCli() {
  const b = dirname(process.execPath)
  const names = [join(b,'../lib/node_modules/npm/bin/npm-cli.js'),join(b,'node_modules/npm/bin/npm-cli.js')]
  return names.find(existsSync) || (()=>{ throw Error('Install the official Node.js distribution with npm. npm-cli.js was not found next to node.') })()
}
/** Verify the factory's private Pi tuple, including its physical ESM resolution.
 * Provider plugins retain their own dependency roots and are not coupled to this tuple.
 */
export async function verifyFactoryPiDependencies({upstream}) {
  const root=await realpath(join(upstream,'.pair-build-deps','pi','node_modules'))
  const scope=join(root,'@earendil-works'), factory=join(upstream,'.pair-factory')
  const version='1.12.0'
  for (const name of ['pi-agent-core','pi-ai','pi-schema','pi-telemetry']) {
    const path=join(scope,name,'package.json')
    assert.equal(await realpath(path),path,'Factory Pi input is not in its private physical root: '+name)
    const manifest=await json(path)
    assert.equal(manifest.name,'@earendil-works/'+name)
    assert.equal(manifest.version,version,'Factory Pi version drift: '+name)
    const privateEdges=name==='pi-agent-core'?['pi-ai','pi-schema']:name==='pi-ai'?['pi-schema','pi-telemetry']:[]
    for(const dependency of privateEdges) assert.equal(manifest.dependencies['@earendil-works/'+dependency],version)
  }
  assert.equal(await realpath(join(factory,'node_modules','@earendil-works','pi-ai')),join(scope,'pi-ai'),
    'Factory Pi AI resolves outside its private dependency root')
  assert.equal((await json(join(factory,'package.json'))).dependencies['@earendil-works/pi-ai'],version)
  const receipt=await json(join(factory,'factory-build.verified.json'))
  for (const key of ['piAgentCore','piAiExternal','piSchema','piTelemetry']) assert.equal(receipt[key],version)
  assert.equal(receipt.piAgentCoreSource,'145f6b3a1f9239e82e587ad60a17290227ae1b55')
  assert.equal(receipt.factorySha256,factoryDigest(process.platform))
}
export async function prepareFactoryBuildDependencies({upstream}) {
  const parent = join(upstream,'.pair-build-deps')
  await mkdir(parent,{recursive:true})
  const deps = {}
  for (const name of ['pi','esbuild']) {
    const target = join(parent,name); deps[name] = target; await mkdir(target,{recursive:true})
    for (const n of ['package.json','package-lock.json'])
      await copyFile(join(factoryRoot,'build-deps',name,n), join(target,n))
    await run(process.execPath,[npmCli(),'ci','--ignore-scripts','--no-audit','--no-fund','--include=optional'],{cwd:target})
  }
  return deps
}
// Original stock native dependency graph, one physical package per identity.
export async function linkBuiltNativeDependencies({upstream,packageDir,dependencies,pi,additionalPackages={}}){
  const packages=new Map(Object.entries(additionalPackages))
  for (const cat of await readdir(join(upstream,'packages'),{withFileTypes:true})) {
    if (!cat.isDirectory()) continue
    const dir = join(upstream,'packages',cat.name)
    for (const pkg of await readdir(dir,{withFileTypes:true})) {
      if (!pkg.isDirectory()) continue
      const path = join(dir,pkg.name), p = join(path,'package.json')
      if (existsSync(p)) packages.set((await json(p)).name,path)
    }
  }
  for (const name of ['cordis','schemastery']) packages.set('@deepseek-ai/'+name,join(upstream,'vendor',name))
  if(pi)packages.set('@earendil-works/pi-ai',join(pi,'node_modules/@earendil-works/pi-ai'))
  packages.set('@deepseek-ai/node-addon-system',join(upstream,'native/system/packages/entry'))
  packages.set('zod',join(upstream,'node_modules/zod'))
  for (const [name,version] of Object.entries(dependencies)) {
    const dest = packages.get(name); assert(dest,'Missing factory dependency '+name)
    const {version:found} = await json(join(dest,'package.json')); assert.equal(found,version,'Factory dependency '+name)
    await linkDir(dest,join(packageDir,'node_modules',name))
  }
}
export async function buildFactory({upstream}) {
  const factory=join(upstream,'.pair-factory'),deps=await prepareFactoryBuildDependencies({upstream})
  await run(process.execPath,[join(factoryRoot,'build-factory.mjs'),'--compiler-dir',deps.esbuild,'--pi-dir',deps.pi,
    ...(process.platform === 'win32' ? [] : ['--variant','mac-web-20261215']),'--out',factory])
  assert.equal(hash(await readFile(join(factory,'index.mjs'))),factoryDigest(process.platform))
  // Factory and Provider use separate Pi 1.12 roots; stock DSH Pi AI remains 1.11.
  // Build using source workspace modules; never borrow node_modules from a deployed product.
  const manifestPath = join(factory,'package.json')
  const manifest = await json(manifestPath)
  // The Factory retains its independently pinned and verified Pi 1.12 package graph.
  // Its reviewed host ABI binds to the exact RC1 Cordis/Schemastery tuple.
  // The independently generated per-platform Factory output pins remain separate from this external dependency tuple.
  const versions = Object.freeze({
    '@deepseek-ai/cordis': '4.3.0',
    '@deepseek-ai/schemastery': '3.21.0',
  })
  for (const name of Object.keys(manifest.dependencies)) {
    if (name.startsWith('@deepseek-ai/dsh-')) manifest.dependencies[name] = upstreamLock.packageVersion
    if (Object.hasOwn(versions,name)) manifest.dependencies[name] = versions[name]
  }
  await linkBuiltNativeDependencies({upstream,packageDir:factory,dependencies:manifest.dependencies,pi:deps.pi})
  await writeFile(manifestPath, JSON.stringify(manifest,null,2)+'\n')
  await linkDir(factory,join(upstream,'node_modules/@pair/agent-factory'))
  await verifyFactoryPiDependencies({upstream})
}
export async function wireNative({upstream}) {
  // Resolve bundle plugins using the very same DSH packages loaded by the CLI, not a second Cordis realm.
  // Mutate only generated workspace manifests AFTER frozen upstream install/build (preserve its exact pnpm lock).
  for (const pkg of ['base','sdk-minimal']) {
    const target = join(upstream,'packages/bundle',pkg,'package.json'), manifest = await json(target)
    const ref = await json(join(here,'profiles',pkg,'package.json'))
    delete manifest.dependencies['@deepseek-ai/dsh-agent-loop']
    for (const [name,v] of Object.entries(ref.dependencies)) if (name.startsWith('@pair/')) manifest.dependencies[name] = v
    await writeFile(target,JSON.stringify(manifest,null,2)+'\n')
  }
  const target = join(upstream,'apps/cli/package.json'), manifest = await json(target)
  const ref = await json(join(here,'profiles/product-package.json'))
  for (const [name,v] of Object.entries(ref.dependencies)) if (name.startsWith('@pair/')) manifest.dependencies[name] = v
  manifest.name = ref.name; manifest.bin = ref.bin; manifest.version = ref.version; manifest.private = true
  manifest.description = ref.description; manifest.repository = ref.repository; delete manifest.publishConfig
  await writeFile(target,JSON.stringify(manifest,null,2)+'\n')
  const require = createRequire(target)
  for (const pkg of ['@pair/llm-provider/native-dsh','@pair/agent-factory','@pair/brand','@pair/skill-center','@pair/meeting-notes','@pair/workflow-history']) {
    const resolved = require.resolve(pkg)
    assert((await stat(resolved)).isFile(), 'Missing native entry: '+pkg)
  }
}
export async function verifyReady({upstream}) {
  const factory = join(upstream,'.pair-factory/index.mjs')
  assert.equal(hash(await readFile(factory)),factoryDigest(process.platform),'Pi factory drift; prepare a new source directory.')
  await verifyFactoryPiDependencies({upstream})
  const cli = join(upstream,'apps/cli/lib/bin.js')
  assert((await stat(cli)).isFile(),'Upstream Cordis CLI missing')
  const req = createRequire(join(upstream,'apps/cli/package.json'))
  for (const name of ['@pair/agent-factory','@pair/llm-provider/native-dsh','@pair/brand','@pair/skill-center','@pair/meeting-notes','@pair/workflow-history']) req.resolve(name)
  assert.equal(await realpath(req.resolve('@pair/agent-factory')),await realpath(factory))
  for (const name of ['base','sdk-minimal']) assert((await readFile(join(upstream,'packages/bundle',name,'cordis.patch.yml'),'utf8')).includes("name: '@pair/agent-factory'"))
  return cli
}
