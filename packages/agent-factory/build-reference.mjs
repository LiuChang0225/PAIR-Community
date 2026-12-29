import assert from 'node:assert/strict'
import { createRequire } from 'node:module'
import { readFile, writeFile } from 'node:fs/promises'
import { join } from 'node:path'
const [sourceRoot, pi, toolchain, stage] = process.argv.slice(2)
const input=join(stage,'source','index.ts')
const decl=await readFile(join(sourceRoot,'vendor/cordis/lib/types/fiber.d.ts'),'utf8')
const constants=Object.fromEntries([...decl.match(/const enum FiberState\s*\{([^}]+)\}/)[1]
  .matchAll(/([A-Z_]+)\s*=\s*(\d+)/g)].map(x=>[x[1],x[2]]))
const current=await readFile(input,'utf8')
const piVersion = '1.12.0'
for (const name of ['pi-agent-core','pi-ai','pi-schema','pi-telemetry']) {
  const manifest=JSON.parse(await readFile(join(pi,'@earendil-works',name,'package.json'),'utf8'))
  assert.equal(manifest.name,'@earendil-works/'+name)
  assert.equal(manifest.version,piVersion)
  if(name==='pi-agent-core'||name==='pi-ai') {
    assert.equal(manifest.dependencies['@earendil-works/pi-schema'],piVersion)
    if(name==='pi-agent-core')assert.equal(manifest.dependencies['@earendil-works/pi-ai'],piVersion)
    if(name==='pi-ai')assert.equal(manifest.dependencies['@earendil-works/pi-telemetry'],piVersion)
  }
}
const esbuild=createRequire(join(toolchain,'package.json'))('esbuild')
const transformed=current.replace(' FiberState, Service',' Service').replace('ReadonlySet<FiberState>','ReadonlySet<number>')
  .replace(/FiberState\.([A-Z_]+)/g,(_,k)=>{assert.ok(Object.hasOwn(constants,k));return constants[k]})
const output=await esbuild.build({stdin:{contents:transformed,resolveDir:join(stage,'source'),sourcefile:input,loader:'ts'},bundle:true,nodePaths:[pi],
  external:['@deepseek-ai/*','@earendil-works/pi-ai','zod'],
  // Fix the TypeScript semantics to the audited build. Without an override
  // esbuild discovers tsconfig/jsconfig in parents of the temporary source.
  // An inherited pre-ES2022 target changes class-field emission (PAIR #168).
  tsconfigRaw:{compilerOptions:{useDefineForClassFields:true}},
  format:'esm',platform:'node',target:'node24',write:false,metafile:true})
const dependencies=Object.keys(output.metafile.inputs)
assert.ok(dependencies.some(name=>name.includes('@earendil-works/pi-agent-core')))
assert.ok(dependencies.every(name=>!name.includes('@deepseek-ai/dsh-agent-loop')))
await writeFile(join(stage,'pair-agent-factory.mjs'),output.outputFiles[0].text)
await writeFile(join(stage,'bundle-meta.json'),JSON.stringify(output.metafile,null,2)+'\n')
