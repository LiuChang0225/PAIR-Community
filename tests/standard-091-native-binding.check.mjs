// Run against the verified dormant native Mac carrier. Only temporary profiles
// and the original resolution service are exercised; no Cordis rows, owner
// admission, engine, model, or existing library is launched.
import assert from 'node:assert/strict'
import { execFile } from 'node:child_process'
import { mkdir, mkdtemp, realpath, rm, writeFile } from 'node:fs/promises'
import { createRequire, registerHooks } from 'node:module'
import { tmpdir } from 'node:os'
import { dirname, join } from 'node:path'
import { fileURLToPath, pathToFileURL } from 'node:url'
import { promisify } from 'node:util'
import { test } from 'node:test'
import { assertStandard091NativeProfileBinding } from '../src/host/standard-091-production-native-profile.ts'

const addon = '@pair/kb-standard'
const setup = '@pair/unrelated-fixture'
const layer = '@pair/fixture-bundle'
const modes = ['ordinary', 'declared-local', 'undeclared-local', 'bundle']
const native = process.env.PAIRKB_TEST_STAGED_NATIVE_ROOT
const write = (path, value) => writeFile(path, value, { flag: 'wx', mode: 0o600 })
const json = (path, body) => write(path, JSON.stringify(body))

async function fixturePackage(parent, name, version = '0.1.0'){
  const dir = join(parent, 'node_modules', name)
  await mkdir(dir, { recursive: true, mode: 0o700 })
  await json(join(dir, 'package.json'), {name, version, type: 'module', exports: './fixture.mjs'})
  const entry = join(dir, 'fixture.mjs')
  await write(entry, 'export const fixture=true\n')
  return pathToFileURL(entry).href
}

async function exercise(product, mode){
  const q = await realpath(process.cwd())
  const home = join(q, 'state'), dir = join(home, 'profiles', mode)
  assert.equal(process.env.DSH_HOME, home)
  const anchor = join(product, 'package.json')
  const require = createRequire(anchor)
  const official = await import(pathToFileURL(require.resolve('@deepseek-ai/dsh-app-boot')).href)
  const monitored = new Set([await fixturePackage(dir, setup)])
  const dependencies = {[setup]: '0.1.0'}
  if(mode === 'declared-local' || mode === 'undeclared-local'){
    monitored.add(await fixturePackage(dir, addon))
    if(mode === 'declared-local') dependencies[addon] = '0.1.0'
  }
  if(mode === 'bundle'){
    const bundle = join(dir, 'node_modules', layer)
    monitored.add(await fixturePackage(bundle, addon))
    await json(join(bundle, 'package.json'), {name:layer, version:'0.0.0', dependencies:{[addon]:'0.1.0'},
      dsh:{bundle:{patch:'fixture.patch.yml'}}})
    await write(join(bundle, 'fixture.patch.yml'), "- insert:\n    - id: pairkb-resolution-fixture\n      name: '@pair/kb-standard'\n")
    dependencies[layer] = '0.0.0'
  }
  await json(join(dir, 'package.json'), {
    name: 'pair-native-resolution-fixture', private:true, dependencies,
    dsh:{profile:{bundles:mode === 'bundle' ? [layer] : []}},
  })
  await write(join(dir, 'cordis.patch.yml'), '[]\n')
  const p = official.loadProfileDirectory('dsh', dir, anchor)
  assert.deepEqual(p.skippedBundles, [])
  const scoped = await official.createRuntimeResolution({installAnchor:anchor, profile:p, home})
  assert.ok(scoped instanceof official.ProfileRuntimeResolution)
  assert.ok(scoped.localPackageNames.includes(setup))
  assert.equal(scoped.localPackageNames.includes(addon), mode === 'declared-local')
  assert.equal(scoped.bundlePlugins.some(row=>row.name === addon), mode === 'bundle')

  monitored.add(pathToFileURL(require.resolve(addon)).href)
  let evaluations = 0
  const hook = registerHooks({
    load(url, context, next){
      if(monitored.has(url)) evaluations++
      return next(url, context)
    },
  })
  try{
    if(mode === 'ordinary'){
      await assertStandard091NativeProfileBinding(dirname(product),anchor,p)
    }else{
      await assert.rejects(assertStandard091NativeProfileBinding(dirname(product),anchor,p),
        {message:'KNOWLEDGE_STANDARD_091_NATIVE_PACKAGE_SHADOWED'})
    }
    assert.equal(evaluations,0,'package metadata preflight must never evaluate a plugin')
    console.log('PAIR_STANDARD_NATIVE_BINDING_'+mode)
  }finally{hook.deregister()}
}

if(process.argv[2] === '--child-binding-fixture'){
  assert.ok(modes.includes(process.argv[4]))
  await exercise(await realpath(process.argv[3]), process.argv[4])
}else{
  for(const mode of modes){
    test('genuine install binding preflight: '+mode, {skip:!native},async t=>{
      const q = await mkdtemp(join(await realpath(tmpdir()),'pair-standard-binding-'))
      t.after(()=>rm(q,{recursive:true,force:true}))
      const {stdout} = await promisify(execFile)(process.execPath,[
        '--experimental-transform-types',fileURLToPath(import.meta.url),
        '--child-binding-fixture',await realpath(native),mode,
      ],{cwd:q,env:{HOME:q,DSH_HOME:join(q,'state'),TMPDIR:q,PATH:dirname(process.execPath)+':/usr/bin:/bin'},
        timeout:25_000,maxBuffer:256*1024})
      assert.ok(stdout.split('\n').includes('PAIR_STANDARD_NATIVE_BINDING_'+mode))
    })
  }
}
