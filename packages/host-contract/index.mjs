/**
 * PAIR-owned audit/qualification facade over the native Cordis/DSH SDK.
 * This is not another plugin manager or an authorization service. Native
 * compatibility, loading, scope lifetime and permissions remain authoritative.
 */
import assert from 'node:assert/strict'

export const nativeHostContract = Object.freeze({
  schema: 1,
  hostSdk: '0.4.0-rc.1',
  cordis: '4.3.0',
  schemastery: '3.21.0',
})

const nativePackage = /^@deepseek-ai\/[a-z0-9-]+$/
const pairPackage = /^@pair\/[a-z0-9-]+$/
const relativeEntry = /^\.\/[A-Za-z0-9_.-]+(?:\/[A-Za-z0-9_.-]+)*$/
function object(value, label) {
  assert(value && typeof value === 'object' && !Array.isArray(value), label)
  return value
}
function ordinaryEntry(value, label) {
  assert(typeof value === 'string' && relativeEntry.test(value) && !value.split('/').slice(1).some(p => p === '.' || p === '..'), label)
  return value
}

/** Standard PAIR Meeting contribution, expressed in existing native terms. */
export const meetingNativeContribution = Object.freeze({
  name: '@pair/meeting-notes',
  clientModules: Object.freeze([
    '@deepseek-ai/dsh-api-session-controller',
    '@deepseek-ai/dsh-api-workspace-controller',
    '@deepseek-ai/dsh-client-ui-conversation',
    '@deepseek-ai/dsh-client-locale',
    '@deepseek-ai/dsh-client-ui-renderer',
    '@deepseek-ai/dsh-client-ui-layout',
    '@deepseek-ai/dsh-client-ui-sidebar',
    '@deepseek-ai/dsh-client-ui-session',
  ]),
  // Descriptive, not a substitute for mounting the plugin in the real host.
  hostServices: Object.freeze(['webServer','connection','credentials','agents','sessions','sessionPersistence','agentDefaultModel','systemPrompt','tools']),
  uiSlots: Object.freeze(['main','sidebar.panellist','shell.overlay']),
  entry: './lib/index.js',
  clientEntry: './lib/client.js',
})

/**
 * A necessary release/qualification check. `native` is the app-boot SDK
 * resolved from the fixed host's install anchor, not from the plugin or an HTTP
 * request. No compatibility exception is accepted by this qualification.
 * The resolver must report packages from that same trusted host anchor.
 *
 * Does NOT load, authorize, install or claim that a plugin is mounted.
 * Actual native package selection and normal lifecycle tests are separate.
 */
export function checkNativeContribution({ native, resolveHostPackage, manifest, contribution }) {
  object(manifest, 'Expected package manifest')
  object(contribution, 'Expected contribution declaration')
  assert(pairPackage.test(contribution.name) && manifest.name === contribution.name, 'Unexpected native PAIR package')
  assert(typeof manifest.version === 'string' && manifest.version.length > 0, 'Expected plugin version')
  assert(typeof native?.getDshRuntimeVersion === 'function' && typeof native?.evaluatePluginCompatibility === 'function', 'Native app-boot SDK required')
  assert.equal(native.getDshRuntimeVersion(), nativeHostContract.hostSdk, 'Unqualified host SDK')
  assert.equal(typeof resolveHostPackage, 'function', 'Native host package resolver required')
  const observed = new Map()
  function hostVersion(name) {
    assert(nativePackage.test(name), 'Expected native package identity')
    if (!observed.has(name)) {
      const pkg = resolveHostPackage(name)
      assert(pkg?.name === name && typeof pkg.version === 'string', 'Native host package unavailable: ' + name)
      observed.set(name, pkg.version)
    }
    return observed.get(name)
  }
  assert.equal(hostVersion('@deepseek-ai/dsh-app-boot'), nativeHostContract.hostSdk, 'Mismatched native app-boot package')
  assert.equal(hostVersion('@deepseek-ai/cordis'), nativeHostContract.cordis, 'Mismatched native Cordis ABI')
  assert.equal(hostVersion('@deepseek-ai/schemastery'), nativeHostContract.schemastery, 'Mismatched native schema ABI')
  assert.equal(native.evaluatePluginCompatibility(manifest, Object.freeze({}), nativeHostContract.hostSdk), undefined, 'Native compatibility refused')
  const dsh = object(manifest.dsh, 'Missing native DSH metadata')
  const patch = ordinaryEntry(dsh.bundle?.patch, 'Missing native bundle patch')
  const exports = object(manifest.exports, 'Native entry exports required')
  const entry = ordinaryEntry(contribution.entry, 'Invalid expected host entry')
  assert.equal(exports['.'], entry, 'Native host entry differs from reviewed contract')
  assert.equal(manifest.main, entry, 'Native host entry mismatch')
  const client = object(dsh.client, 'Missing native client declaration')
  const clientEntry = ordinaryEntry(contribution.clientEntry, 'Invalid expected client entry')
  assert.equal(exports['./client'], clientEntry, 'Native client entry differs from reviewed contract')
  assert.equal(client.platform, 'web', 'Native Web client required')
  const declared = client.inject
  assert(Array.isArray(declared) && declared.every(x => nativePackage.test(x)) && new Set(declared).size === declared.length, 'Invalid native client dependency declaration')
  assert(Array.isArray(contribution.clientModules) && new Set(contribution.clientModules).size === contribution.clientModules.length, 'Invalid expected client module declaration')
  assert.deepEqual([...declared].sort(), [...contribution.clientModules].sort(), 'Native client dependency declaration differs')
  for (const module of declared) assert.equal(hostVersion(module), nativeHostContract.hostSdk, 'Unqualified native client module: ' + module)
  const peers = object(manifest.peerDependencies, 'Native peers missing')
  for (const name of ['@deepseek-ai/cordis','@deepseek-ai/schemastery']) assert.equal(peers[name],hostVersion(name), 'Native peer not pinned to this SDK: '+name)
  for (const [name, range] of Object.entries(peers)) {
    if (name.startsWith('@deepseek-ai/dsh-')) assert.equal(range,hostVersion(name), 'Unqualified native peer: '+name)
  }
  return Object.freeze({
    schema: nativeHostContract.schema,
    plugin: manifest.name,
    pluginVersion: manifest.version,
    hostSdk: nativeHostContract.hostSdk,
    cordis: nativeHostContract.cordis,
    patch, entry, clientEntry,
    observedNativePackages: Object.freeze(Object.fromEntries([...observed].sort(([a],[b])=>a.localeCompare(b)))),
    compatibility: 'native-compatible',
    activation: 'not-observed'
  })
}
