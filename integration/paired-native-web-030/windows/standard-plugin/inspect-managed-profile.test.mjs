import assert from 'node:assert/strict'
import { mkdir, mkdtemp, realpath, rm, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { test } from 'node:test'
import {
  checkManagedProfileManifest, checkManagedResolutionTable, checkManagedRows,
  inspectStandard091ManagedProfile,
} from './inspect-managed-profile.mjs'

const name = '@pair/kb-standard'
const id = 'pair-kb-standard'
const row = () => ({ id, name })
const patch = () => ({ insert: [row()] })
const other = () => ({ insert: [{ id: 'notes', name: '@pair/meeting-notes' }] })
const manifest = (locator, bundles = [name]) => ({
  dependencies: { [name]: locator }, dsh: { profile: { bundles } },
})
const okResolution = {
  profileDir: 'fixture-profile', localPackageNames: [name, '@pair/another'],
  entries: [{ name: '@pair/agent-runtime', scope: 'installation' }],
  bundlePlugins: [], linkedRoots: [],
}
const invalid = { message: 'PAIR_KB_MANAGED_PROFILE_INVALID' }
const shadow = { message: 'PAIR_KB_MANAGED_PACKAGE_SHADOWED' }
const disabled = { message: 'PAIR_KB_MANAGED_BUNDLE_NOT_ENABLED' }

test('enabled self-bundle requires a sole local tgz dependency, not enable-by-default', () => {
  for (const spec of ['file:../../Packages/PAIR-KB.tgz', 'file:C:/Pair QA/Pair-KB.tgz',
    'file:C:\\Pair QA\\PAIR-KB.TGZ']) assert.doesNotThrow(() => checkManagedProfileManifest(manifest(spec)))
  assert.throws(() => checkManagedProfileManifest(manifest('file:local.tgz', [])), disabled)
  assert.throws(() => checkManagedProfileManifest(manifest('file:local.tgz', [name, name])), invalid)
  for (const spec of ['0.1.0', 'latest', 'link:../pair-kb', 'file:../unpacked',
    'https://example.invalid/standard.tgz', 'file:https://example.invalid/standard.tgz',
    'file://host/standard.tgz', 'file:\\\\host\\share\\standard.tgz'])
    assert.throws(() => checkManagedProfileManifest(manifest(spec)), invalid)
  assert.throws(() => checkManagedProfileManifest({
    ...manifest('file:local.tgz'), optionalDependencies: { [name]: '0.1.0' },
  }), invalid)
})

test('self-bundle is localPackageNames only; installation, other-bundle and external-link shadows fail', () => {
  assert.doesNotThrow(() => checkManagedResolutionTable(okResolution, 'fixture-profile'))
  assert.throws(() => checkManagedResolutionTable(okResolution, 'different-profile'), invalid)
  for (const diff of [
    { localPackageNames: [] }, { localPackageNames: [name, name] },
    { entries: [{ name, scope: 'installation' }] }, { entries: [{ name, scope: 'profile' }] },
    { bundlePlugins: [{ name, bundleDir: 'some-other-layer' }] },
    { linkedRoots: [{ name, realPath: 'external-checkout' }] },
  ]) assert.throws(() => checkManagedResolutionTable({ ...okResolution, ...diff }, 'fixture-profile'), shadow)
})

test('later row replacements, name/subpath aliases, and cloned native layer evidence are rejected', () => {
  const selected = patch()
  assert.doesNotThrow(() => checkManagedRows(selected, [other(), selected], [{ id: 'notes', name: '@pair/meeting-notes' }, row()]))
  assert.throws(() => checkManagedRows(selected, [patch()], [row()]), shadow)
  for (const competitor of [
    patch(), { id, disabled: true },
    { insert: [{ id: 'duplicate', name }] }, { insert: [{ id: 'alias', name: name + '/cordis' }] },
    { insert: [{ id: 'group', name: 'cordis:group', config: [row()] }] },
  ]) assert.throws(() => checkManagedRows(selected, [selected, competitor], [row()]), shadow)
  assert.throws(() => checkManagedRows(selected, [selected], []), shadow)
  assert.throws(() => checkManagedRows(selected, [selected], [{ ...row(), disabled: true }]), shadow)
  assert.throws(() => checkManagedRows(selected, [selected], [row(), row()]), shadow)
})

test('disabled current profile stops before reading any plugin or native importer', async t => {
  const q = await mkdtemp(join(await realpath(tmpdir()), 'pair-kb-binding-off-'))
  t.after(() => rm(q, { recursive: true, force: true }))
  const productRoot = join(q, 'product')
  const home = join(q, 'dsh')
  const dir = join(home, 'profiles', 'web')
  await mkdir(productRoot)
  await mkdir(dir, { recursive: true })
  await writeFile(join(dir, 'package.json'), JSON.stringify(manifest('file:fixture.tgz', [])))
  const patchPath = join(dir, 'cordis.patch.yml')
  // No product manifest, loader or KB package is present. A broad check that
  // tries to evaluate any of them would not report the intended result.
  await assert.rejects(inspectStandard091ManagedProfile({
    productRoot, profile: { dir, patchPath },
    profileContext: { home, dir, patchPath, installAnchor: join(productRoot, 'package.json') },
    reviewedCodeSha256: undefined, signal: new AbortController().signal,
  }), disabled)
})
