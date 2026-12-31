#!/usr/bin/env node
/**
 * Rebuild the exact PAIR Pi 1.12 / DSH 0.4 RC1 Web factory. It starts no application or profile,
 * updates no lockfile and publishes nothing. npm installation is a separate step.
 */
import assert from 'node:assert/strict'
import { createHash } from 'node:crypto'
import { spawnSync } from 'node:child_process'
import { constants } from 'node:fs'
import { copyFile, lstat, mkdir, mkdtemp, readFile, realpath, rm, writeFile } from 'node:fs/promises'
import { basename, dirname, join, isAbsolute, resolve } from 'node:path'
import { tmpdir } from 'node:os'
import { fileURLToPath } from 'node:url'
import { parseArgs } from 'node:util'

const here = await realpath(dirname(fileURLToPath(import.meta.url)))
const expectedReference = '08f491e1935546e6ed3618a6854f0ac10826f26646fe5cb30bb3704df8b04297'
const sha = (bytes) => createHash('sha256').update(bytes).digest('hex')
const body = async (name) => await readFile(join(here,name))
const hash = async (name) => sha(await body(name))
const validPinned = (pin) => typeof pin === 'string' && /^[a-f0-9]{64}$/u.test(pin)
const files = ['agent.ts', 'assistant-stream.ts', 'constants.ts', 'drive.mjs', 'engine-registry.ts', 'host-stream.mjs', 'inbox.ts', 'index.ts',
  'journal-step.mjs', 'native-tool-contract.ts', 'native-tool-step.mjs', 'pair-pi-tool-round.ts', 'runtime-context.ts']
const allowed = [...files.map(f => 'factory/src/'+f), 'factory/package.json', 'build-reference.mjs',
  'vendor/cordis/lib/types/fiber.d.ts', 'build-deps/esbuild/package.json', 'build-deps/esbuild/package-lock.json',
  'build-deps/pi/package.json', 'build-deps/pi/package-lock.json',
  'licenses/DSH-MIT.txt', 'licenses/PI-AGENT-CORE-MIT.txt', 'licenses/THIRD_PARTY_NOTICES.md']
const p = parseArgs({ options: {
  out:{type:'string'}, 'compiler-dir':{type:'string'}, 'pi-dir':{type:'string'}, variant:{type:'string'},
}, allowPositionals:false })
assert(p.values.out && isAbsolute(p.values.out), 'pass --out with an absolute new output directory')
assert.equal(Number(process.versions.node.split('.')[0]), 24, 'use the reviewed Node 24 build line')
for (const name of ['ESBUILD_BINARY_PATH','NODE_PATH','NODE_OPTIONS']) assert(!process.env[name], 'remove external loader or compiler overrides')
const out = resolve(p.values.out)
const outputParent = await realpath(dirname(out))
assert.equal(join(outputParent,basename(out)), out, 'new output must have a physical parent')
try { await lstat(out); assert.fail('choose a nonexistent output, not an installed package') }
catch (e) { if (e.code !== 'ENOENT') throw e }

const pins = JSON.parse(await body('factory-inputs.lock.json'))
// The legacy declaration is used only for its const-enum values. Prove those
// values agree with the exact RC1 source and pin the actual Host ABI tuple.
const vendorRoot=join(here,'../../vendor/dsh')
const origin=JSON.parse(await readFile(join(vendorRoot,'../dsh-origin.json'),'utf8'))
const fiber=await readFile(join(vendorRoot,'vendor/cordis/src/fiber.ts'))
assert.equal(origin.commit,pins.hostAbi.dshCommit)
assert.equal(origin.tree,pins.hostAbi.dshTree)
assert.equal(sha(fiber),pins.hostAbi.fiberSourceSha256)
for (const [name,version] of Object.entries(pins.hostAbi.versions)) {
  const pkg=JSON.parse(await readFile(join(vendorRoot,'vendor',name,'package.json'),'utf8'))
  assert.equal(pkg.version,version,'Factory Host ABI version drift '+name)
}
const officialNames=[...fiber.toString('utf8').match(/export const enum FiberState\s*\{([^}]+)\}/)[1].matchAll(/([A-Z_]+),/g)].map(x=>x[1])
const oldConstants=Object.fromEntries([...(await body('vendor/cordis/lib/types/fiber.d.ts')).toString('utf8').match(/const enum FiberState\s*\{([^}]+)\}/)[1].matchAll(/([A-Z_]+)\s*=\s*(\d+)/g)].map(x=>[x[1],Number(x[2])]))
assert.deepEqual(oldConstants,Object.fromEntries(officialNames.map((name,index)=>[name,index])))
assert.equal(pins.expectedFactorySha256, expectedReference)
const variant = p.values.variant
assert(variant === undefined || variant === 'mac-web-20261215', 'unknown factory variant')
const variantRoot = join(here, 'variants/darwin')
const overrideNames = ['host-stream.mjs', 'journal-step.mjs', 'pair-pi-tool-round.ts']
const override = variant === undefined ? null : JSON.parse(await readFile(join(variantRoot, 'factory-variant.lock.json'),'utf8'))
const expectedBundle = override?.expectedFactorySha256 ?? expectedReference
if (override) {
  assert.equal(expectedBundle,'510296546a48cf50f8351f373289ee27ed96114e98a0fae392d869eb2c51433c')
  assert.deepEqual(Object.keys(override.files).sort(),[...overrideNames].sort(),'invalid Mac variant inputs')
}
assert.deepEqual(Object.keys(pins.files).sort(), [...allowed].sort(), 'unexpected source manifest')
const inputPins = Object.entries(pins.files)
const checkInputs = async () => {
  for(const [name,pin] of inputPins) {
    const path = join(here,name)
    assert((await lstat(path)).isFile() && await realpath(path)===path && validPinned(pin), 'invalid pinned input ' + name)
    assert.equal(await hash(name),pin,'pinned compiler or source changed: '+name)
  }
}
await checkInputs()
const depRoot = async (option,deps) => {
  const explicit=p.values[option]
  if(explicit!==undefined) assert(isAbsolute(explicit),'--'+option+' needs an absolute path')
  return await realpath(explicit ?? join(here,'build-deps',deps))
}
const compiler=await depRoot('compiler-dir','esbuild')
const pi=await depRoot('pi-dir','pi')
const pkgVersion=async (root,subpath)=>JSON.parse(await readFile(join(root,'node_modules',...subpath,'package.json'),'utf8')).version
assert.equal(await pkgVersion(compiler,['esbuild']),'0.25.12')
for (const name of ['pi-agent-core','pi-ai','pi-schema','pi-telemetry']) {
  const path=join(pi,'node_modules','@earendil-works',name,'package.json')
  assert.equal(await realpath(path),path,'Factory dependency is not a physical isolated input: '+name)
  const manifest=JSON.parse(await readFile(path,'utf8'))
  assert.equal(manifest.name,'@earendil-works/'+name)
  assert.equal(manifest.version,'1.12.0')
}
// Physical inputs only. Product target is a new directory; compilation uses an
// independent throwaway directory so even a failed build cannot overwrite it.
const stage = await mkdtemp(join(await realpath(tmpdir()),'pair-factory-030-build.'))
let wrote = false
try {
  const src = join(stage,'source')
  await mkdir(src,{mode:0o700})
  for (const f of files) {
    const dest=join(src,f)
    const isOverridden = override !== null && overrideNames.includes(f)
    const source = isOverridden ? join(variantRoot,'factory',f) : join(here,'factory','src',f)
    const pin = isOverridden ? override.files[f] : pins.files['factory/src/'+f]
    assert((await lstat(source)).isFile() && await realpath(source)===source && validPinned(pin), 'invalid input ' + f)
    await copyFile(source,dest,constants.COPYFILE_EXCL)
    assert.equal(sha(await readFile(dest)), pin, 'source copy drift')
  }
  const childrenEnv = { PATH: process.env.PATH || '', NO_COLOR:'1' }
  // Native process creation on Windows expects these; no username, auth, proxy or profile env is carried.
  if (process.platform === 'win32') for(const key of ['SystemRoot','SystemDrive','TEMP','TMP']) {
    if(process.env[key])childrenEnv[key]=process.env[key]
  }
  const ran = spawnSync(process.execPath, [
    join(here,'build-reference.mjs'),here,join(pi,'node_modules'),compiler,stage,
  ], {cwd:stage,env:childrenEnv,encoding:'utf8',windowsHide:true})
  if (ran.error) throw ran.error
  assert.equal(ran.status,0,ran.stderr?.slice(-4000) || 'compiler did not exit successfully')
  const graph = JSON.parse(await readFile(join(stage,'bundle-meta.json'),'utf8'))
  const names = Object.keys(graph.inputs)
  const piFiles = names.map(s=>s.replaceAll('\\','/'))
    .filter(s => s.includes('/@earendil-works/pi-agent-core/dist/')).map(s => s.split('/').at(-1)).sort()
  assert.deepEqual(piFiles, ['agent-loop.js','agent.js','index.js','proxy.js','stream-fn.js','types.js'])
  assert(names.every(name=>!name.includes('@deepseek-ai/dsh-agent-loop')), 'old Agent Loop was bundled')
  const raw = await readFile(join(stage,'pair-agent-factory.mjs'),'utf8')
  // Match the already reviewed build normalization: only esbuild's source
  // filename comments, never executable bytes or runtime/source map paths.
  const output = raw.replace(/^\/\/ .*?[\\/]([^\\/\n]+)$/gm, '// $1')
  assert(!output.includes('/Volumes/') && !output.includes(stage), 'build path leaked into executable')
  const got = sha(output)
  assert.equal(got,expectedBundle,'factory output differs from the pinned Pi 1.12 / DSH 0.4 RC1 candidate')
  await checkInputs()
  await mkdir(out,{mode:0o700})
  await writeFile(join(out,'index.mjs'),output,{flag:'wx',mode:0o644})
  await copyFile(join(here,'factory','package.json'),join(out,'package.json'),constants.COPYFILE_EXCL)
  for (const [from,to] of [
    [join(here,'licenses','DSH-MIT.txt'),'LICENSE'],
    [join(here,'licenses','THIRD_PARTY_NOTICES.md'),'THIRD_PARTY_NOTICES.md'],
    [join(here,'licenses','PI-AGENT-CORE-MIT.txt'),'PI-AGENT-CORE-LICENSE'],
  ]) await copyFile(from,join(out,to),constants.COPYFILE_EXCL)
  const receipt = {
    status:'verified factory-only source build',upstream:pins.hostAbi.dshCommit,hostAbi:pins.hostAbi,
    runtime:'@pair/agent-factory@0.1.0-alpha.1',factorySha256:got,node:process.versions.node,host:process.platform+'-'+process.arch,
    esbuild:'0.25.12',piAgentCore:'1.12.0',piAiExternal:'1.12.0',piSchema:'1.12.0',piTelemetry:'1.12.0',bundledPiSources:piFiles.length,
    piAgentCoreSource:'145f6b3a1f9239e82e587ad60a17290227ae1b55',piAgentCoreLicenseSha256:pins.files['licenses/PI-AGENT-CORE-MIT.txt'],
    ...(variant === undefined ? {} : {variant}),fullProductAssembled:false,launched:false,signed:false,remoteChanges:false,
  }
  await writeFile(join(out,'factory-build.verified.json'),JSON.stringify(receipt,null,2)+'\n',{flag:'wx',mode:0o644})
  wrote = true
  console.log(JSON.stringify(receipt))
} finally {
  await rm(stage,{recursive:true,force:true})
  if(!wrote) console.error('No completed factory build receipt exists for this run.')
}
