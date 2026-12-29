// Read-only import proof by default; the optional real loader smoke uses a
// private scratch profile and never supplies an owner, model or existing KB.
import assert from 'node:assert/strict'
import { execFile } from 'node:child_process'
import { mkdir, mkdtemp, realpath, rm, writeFile } from 'node:fs/promises'
import { createRequire, registerHooks } from 'node:module'
import { tmpdir } from 'node:os'
import { dirname, join, sep } from 'node:path'
import { fileURLToPath, pathToFileURL } from 'node:url'
import { promisify } from 'node:util'

const packageName = '@pair/kb-standard'
const source = 'packages/pair-kb-standard'
const overlay = 'pair-overlays/30-knowledge.patch.yml'
const ownerEntry = 'dist/host/host/standard-091-production-native-profile.js'
const url = path => pathToFileURL(path).href
const api = '/api/pair-knowledge/project-workbench/catalog'

async function installedNames(product) {
  assert.equal(await realpath(product), product)
  const anchor = join(product, 'package.json')
  const installed = createRequire(anchor)
  assert.equal(installed(anchor).dependencies[packageName], '0.1.0')
  const standard = installed.resolve(packageName)
  assert.equal(standard, join(product, source, 'cordis.mjs'))
  assert.equal(installed.resolve(packageName + '/cordis'), standard)
  assert.equal(installed.resolve(packageName + '/package.json'), join(product, source, 'package.json'))
  assert.equal(installed.resolve(packageName + '/client'), join(product, source, 'client.js'))
  assert.equal(installed.resolve(packageName + '/standard-documents'),
    join(product, source, 'standard-documents.mjs'))

  const webapp = createRequire(installed.resolve('@deepseek-ai/dsh-web-app/package.json'))
  const webserver = webapp.resolve('@deepseek-ai/dsh-host-webserver')
  assert.equal(webserver, join(product, 'packages/0069-dsh-host-webserver/lib/index.js'))
  const cordis = installed.resolve('@deepseek-ai/cordis')
  assert.ok(cordis.startsWith(product + sep))
  assert.equal(createRequire(standard).resolve('@deepseek-ai/cordis'), cordis)
  assert.equal(createRequire(webserver).resolve('@deepseek-ai/cordis'), cordis)
  assert.equal((await realpath(standard)), standard)
  return { anchor, installed, standard, webserver }
}

async function importCheck(product, owner) {
  const { standard, installed, anchor } = await installedNames(product)
  const { createRuntimeResolution } = await import(url(installed.resolve('@deepseek-ai/dsh-app-boot')))
  const resolution = await createRuntimeResolution({ installAnchor: anchor, home: join(dirname(product), '.no-profile') })
  const entries = resolution.entries.filter(entry => entry.name === packageName)
  assert.equal(entries.length, 1)
  assert.equal(entries[0].version, '0.1.0')
  assert.equal(entries[0].scope, 'installation')
  assert.equal(entries[0].declarer, anchor)
  assert.equal(await realpath(entries[0].packageDir), dirname(standard))
  const first = await import(url(standard))
  assert.equal(await import(url(installed.resolve(packageName + '/cordis'))), first)
  assert.equal(first.name, 'pair-kb-standard')
  assert.deepEqual(first.inject, ['webServer'])
  const lookedUp = []
  await first.apply({
    get(key, strict) { assert.equal(strict, false); lookedUp.push(key) },
    effect() { assert.fail('plugin registered effects without an owner') },
    get webServer() { assert.fail('plugin accessed native WebServer without an owner') },
  })
  assert.deepEqual(lookedUp, ['pairKbStandardOwned', 'launchEnvironment'])

  const entry = join(owner, ownerEntry)
  assert.equal(await realpath(entry), entry)
  const native = await import(url(entry))
  assert.equal(typeof native.startReviewedStandard091NativeProfile, 'function')
  assert.equal(typeof native.startReviewedStandard091FreshNativeProfile, 'function')
  return { nativeInstallScopeResolved: true, samePhysicalCordisModule: true, existingCordisAndWebServer: true,
    clientExportResolved: true, noOwnerNoEffects: true, ownerEntryImportInert: true }
}

async function loaderChild(product, explicit) {
  const q = await realpath(process.cwd())
  assert.equal(process.env.HOME, q)
  assert.equal(process.env.DSH_HOME, join(q, 'state'))
  const { anchor, installed, standard, webserver } = await installedNames(product)
  const write = (path, data) => writeFile(path, data, { flag: 'wx', mode: 0o600 })
  const profileDir = join(q, 'profile')
  const setupDir = join(profileDir, 'node_modules/@pair/stage-fixture-webserver')
  await mkdir(setupDir, { recursive: true, mode: 0o700 })
  await write(join(profileDir, 'package.json'), JSON.stringify({
    name: 'pair-dormant-carrier-fixture',
    private: true,
    dependencies: { '@pair/stage-fixture-webserver': '0.0.0' },
    dsh: { profile: { bundles: [] } },
  }))
  await write(join(profileDir, 'cordis.patch.yml'), '[]\n')
  await write(join(setupDir, 'package.json'), JSON.stringify({
    name: '@pair/stage-fixture-webserver', version: '0.0.0', type: 'module', exports: './index.mjs',
  }))
  await write(join(setupDir, 'index.mjs'), [
    'import * as web from ' + JSON.stringify(url(webserver)),
    'export const name="pair-stage-fixture-webserver"',
    'export async function apply(ctx){',
    '  await ctx.plugin(web.WebServer??web.default,{host:"127.0.0.1",port:0,compression:"none"}).await()',
    '}',
  ].join('\n'))
  const setup = join(q, 'setup.patch.yml')
  await write(setup, "- insert:\n    - id: pair-stage-fixture-webserver\n      name: '@pair/stage-fixture-webserver'\n")

  let loads = 0
  const expectedUrl = url(standard)
  const hook = registerHooks({
    load(href, context, next) {
      if (href === expectedUrl) loads++
      return next(href, context)
    },
  })
  let running
  try {
    const [{ runProfile }, { loadLayeredEnv, loadProfileDirectory }] = await Promise.all([
      import(url(join(product, 'lib/profile-boot.js'))),
      import(url(installed.resolve('@deepseek-ai/dsh-app-boot'))),
    ])
    const environment = loadLayeredEnv('dsh')
    const profile = loadProfileDirectory('dsh', profileDir, anchor)
    const installedPatch = join(product, overlay)
    const patchFiles = explicit ? [setup, installedPatch] : [setup]
    running = await runProfile({ environment, profile: 'pair-dormant-carrier-fixture',
      resolvedProfile: { profile, installAnchor: anchor }, patchFiles, args: [] })
    assert.equal(loads, explicit ? 1 : 0)
    const origin = running.ctx.get('webServer').getOrigin()
    assert.match(origin, /^http:\/\/127\.0\.0\.1:\d+$/u)
    for (const path of [api, '/pair/knowledge-native/index.html']) {
      const res = await fetch(origin + path, { redirect: 'manual' })
      assert.equal(res.status, 404)
      await res.arrayBuffer()
    }
    console.log(explicit ? 'PAIR_STANDARD_EXPLICIT_INERT' : 'PAIR_STANDARD_DEFAULT_NOT_LOADED')
  } finally {
    hook.deregister()
    if (running) await running.shutdown.shutdown(0)
  }
}

async function nativeChecks(product) {
  // Two owned child processes test actual native loading from the physical
  // install anchor. A fixture overrides only the empty profile/loopback WebServer,
  // never CommonJS/ESM resolution, the KB package, or owner approval.
  for (const [mode, marker] of [['default', 'PAIR_STANDARD_DEFAULT_NOT_LOADED'],
    ['explicit', 'PAIR_STANDARD_EXPLICIT_INERT']]) {
    const q = await mkdtemp(join(await realpath(tmpdir()), 'pair-dormant-loader-'))
    try {
      const { stdout } = await promisify(execFile)(process.execPath, [
        fileURLToPath(import.meta.url), '--native-child', product, mode,
      ], { cwd: q, env: { HOME: q, DSH_HOME: join(q, 'state'), TMPDIR: q,
        PATH: dirname(process.execPath) + ':/usr/bin:/bin', LC_ALL: 'C' },
      timeout: 45_000, maxBuffer: 256 * 1024 })
      assert.ok(stdout.split('\n').includes(marker))
    } finally { await rm(q, { recursive: true, force: true }) }
  }
  console.log(JSON.stringify({ nativeRunProfile: true, ordinaryProfileDidNotLoadStandard: true,
    explicitInstalledRowRemainedInert: true, standardEngineStarted: false }))
}

const argv = process.argv.slice(2)
if (argv[0] === '--native-loader-check' && argv.length === 2) {
  await nativeChecks(argv[1])
} else if (argv[0] === '--native-child' && argv.length === 3 && ['default', 'explicit'].includes(argv[2])) {
  await loaderChild(argv[1], argv[2] === 'explicit')
} else if (argv.length === 2 && argv.every(value => !value.startsWith('-'))) {
  console.log(JSON.stringify(await importCheck(...argv)))
} else {
  throw Error('expected PRODUCT OWNER_PAYLOAD or --native-loader-check PRODUCT')
}
