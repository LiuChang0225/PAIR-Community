#!/usr/bin/env node
/** Read-only release check, for an isolated candidate built on the reviewed DSH 0.3 preset. */
import assert from 'node:assert/strict'
import { createHash } from 'node:crypto'
import { lstat, readFile, realpath } from 'node:fs/promises'
import { dirname, isAbsolute, join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { parseArgs } from 'node:util'

const parent = await realpath(dirname(fileURLToPath(import.meta.url)))
const options = parseArgs({ options: {
  'base-dir': {type:'string'}, 'sdk-minimal-dir':{type:'string'},
}, allowPositionals:false })
const roots = {
  base: options.values['base-dir'] ?? join(parent,'base'),
  'sdk-minimal': options.values['sdk-minimal-dir'] ?? join(parent,'sdk-minimal'),
}
if (Boolean(options.values['base-dir']) !== Boolean(options.values['sdk-minimal-dir'])) {
  throw new Error('provide both candidate slot directories or neither for the checked reference')
}
const reference = {
  base:{
    'package.json':'a7a61375b7b901b6a987fa1e8432f032bb335a5ad0214b3a2366d193e562d7ce',
    'cordis.patch.yml':'0de46601d30555f931a5d212e13a40f7f0a3edd7ffd00c2c533fa1ebc86f0f52',
  },
  'sdk-minimal':{
    'package.json':'da995c7040c228e81d760dcff920be236860b1f1fe49889f5064decf85f2ba26',
    'cordis.patch.yml':'c0cc7fef2345ae33ec5efa6f0ab49aec158be36fa104e58a0c9686b81702d7e5',
  },
}
const version = '0.3.0-alpha.1'
const factory = '@pair/agent-factory'
const retired = '@deepseek-ai/dsh-agent-loop'
const slots = Object.entries(roots)
const releaseBytes = (bytes) => createHash('sha256').update(bytes).digest('hex')
for (const [slot, path] of slots) {
  assert(isAbsolute(path),'candidate slot path must be absolute')
  const dir=await realpath(path)
  assert(dir===path&&(await lstat(path)).isDirectory(),'candidate slot must be a physical directory')
  const files={}
  for (const [name,expected] of Object.entries(reference[slot])) {
    const input=join(dir,name)
    assert((await lstat(input)).isFile()&&await realpath(input)===input,'invalid slot input '+slot+'/'+name)
    files[name]=await readFile(input)
    assert.equal(releaseBytes(files[name]),expected,'slot source digest mismatch '+slot+'/'+name)
  }
  const pkg=JSON.parse(files['package.json'].toString('utf8'))
  assert.equal(pkg.name,'@deepseek-ai/dsh-'+slot)
  assert.equal(pkg.version,version)
  assert.equal(pkg.dependencies?.[factory],'0.1.0-alpha.1')
  assert.equal(pkg.peerDependencies?.['@deepseek-ai/cordis'],'4.2.0-alpha.4')
  for (const section of ['dependencies','peerDependencies','optionalDependencies'])
    assert(!Object.hasOwn(pkg[section]??{},retired),'retired stock loop dependency')
  const runRows=[...files['cordis.patch.yml'].toString('utf8').matchAll(/^    - id: agent-loop\r?\n      name: '([^']+)'/gm)]
  assert.deepEqual(runRows.map(match=>match[1]),[factory])
}
console.log(JSON.stringify({
  scope:options.values['base-dir']?'explicit-candidate-native-preset-slots':'shipped-source-reference-native-preset-slots',
  upstream:'741a7ae1a55f760398cf93ae3fd9dbd97cb07e90',
  presets:slots.map(([name])=>({name:'@deepseek-ai/dsh-'+name, version, activeFactory:factory, sha256:reference[name]})),
  stockLoopDependencyAbsentInBoth:true, launched:false, signed:false, remotelyModified:false,
}))
