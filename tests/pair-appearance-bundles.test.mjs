import assert from 'node:assert/strict'
import {readFile} from 'node:fs/promises'
import test from 'node:test'

const names=['design-console','appearance-focus','design-copilot']
test('three standalone appearance bundles declare exact native compatibility and no package-owned runtime renderer/dependencies',async()=>{
 for(const name of names){
  const root=new URL('../plugins/'+name+'/',import.meta.url)
  const manifest=JSON.parse(await readFile(new URL('package.json',root),'utf8'))
  assert.equal(manifest.name,'@pair/'+name)
  assert.equal(manifest.engines.dsh,'0.4.0-rc.1')
  assert.equal(manifest.dsh.bundle.patch,'./cordis.patch.yml')
  assert.equal(manifest.dsh.client.platform,'web')
  assert(manifest.dsh.client.inject.includes('@deepseek-ai/dsh-client-ui-layout'))
  assert(!manifest.dependencies&&!manifest.peerDependencies)
  assert.equal(manifest.exports['.'].types,'./lib/types/index.d.ts')
  assert.equal(manifest.exports['./client'].types,'./lib/types/client/index.d.ts')
  assert(manifest.files.includes('cordis.patch.yml')&&manifest.files.includes('LICENSE'))
  assert(!manifest.files.some(file=>file.endsWith('.map')||file.includes('node_modules')||file.includes('tsdown')))
  const expected="- insert:\n    - id: pair-"+name+"\n      name: '@pair/"+name+"'\n"
  assert.equal(await readFile(new URL('cordis.patch.yml',root),'utf8'),expected)
 }
})
test('appearance builds are only explicit isolated choices and never expand default host installation',async()=>{
 const code=await readFile(new URL('../apps/pair-web/build-plugins.mjs',import.meta.url),'utf8')
 assert(code.includes("const modules = ['brand', 'skill-center', 'meeting-notes', 'workflow-history']"))
 assert(code.includes("const appearanceModules = ['design-console', 'appearance-focus', 'design-copilot']"))
 assert(code.includes("if(only && (!outDir || expose))"))
 assert(code.includes("if (appearanceModules.includes(key))"))
})
