/** One canonical native Factory source compiler, retaining exact B1 inputs. */
import assert from 'node:assert/strict'
import {createHash} from 'node:crypto'
import {createRequire} from 'node:module'
import {readFile,realpath,mkdir,writeFile,copyFile} from 'node:fs/promises'
import {join} from 'node:path'
import {fileURLToPath} from 'node:url'
const root=await realpath(fileURLToPath(new URL('./',import.meta.url)))
/** Source selection, not a runtime or stopped-profile admission. */
export function canonicalFactoryVariantSelection({platform,arch,product=false,nativeStop=false,windowsSourceOnly=false}){
 if(windowsSourceOnly)assert(platform==='win32'&&arch==='x64'&&product&&nativeStop,'PAIR_WINDOWS_CANONICAL_SOURCE_ONLY_REQUIRED')
 if(nativeStop)assert(platform==='darwin'||windowsSourceOnly,'PAIR_NATIVE_STOP_PLATFORM_UNQUALIFIED')
 return Object.freeze({currentPredecessor:(product||nativeStop)&&(platform==='darwin'||windowsSourceOnly),nativeStop,windowsSourceOnly})
}
export async function buildCanonicalFactory({compiler,pi,stage,product=false,nativeStop=false,windowsSourceOnly=false}){
const selection=canonicalFactoryVariantSelection({platform:process.platform,arch:process.arch,product,nativeStop,windowsSourceOnly})
assert.equal(process.versions.node,'24.22.3')
for(const p of [compiler,pi,stage])assert.equal(await realpath(p),p)
const sha=b=>createHash('sha256').update(b).digest('hex')
const pins=JSON.parse(await readFile(join(root,'factory-inputs.lock.json'),'utf8'))
for(const [path,pin] of Object.entries(pins.files))assert.equal(sha(await readFile(join(root,path))),pin,path)
for(const [dir,name] of [[compiler,'esbuild'],[pi,'pi']]){
 for(const file of ['package.json','package-lock.json'])assert.equal(sha(await readFile(join(dir,file))),pins.files['build-deps/'+name+'/'+file])
}
const packagePin=async(dir,name,version)=>{
 const file=join(dir,'node_modules',name,'package.json')
 assert.equal(await realpath(file),file,'physical compiler/engine package input')
 const manifest=JSON.parse(await readFile(file,'utf8'))
 assert.equal(manifest.name,name);assert.equal(manifest.version,version)
}
await packagePin(compiler,'esbuild','0.25.12')
for(const name of ['pi-agent-core','pi-ai','pi-schema','pi-telemetry'])await packagePin(pi,'@earendil-works/'+name,'1.12.0')
const source=join(stage,'source');await mkdir(source)
for(const p of Object.keys(pins.files).filter(p=>p.startsWith('factory/src/'))){
 const name=p.slice('factory/src/'.length)
 if(name!=='index.ts')await copyFile(join(root,p),join(source,name))
}
for(const name of ['host-dispatch.ts','host-dispatch-text.ts','copilot-text-driver.ts','copilot-native-tool-step.ts'])
 await copyFile(join(root,'factory/src',name),join(source,name))
if(selection.currentPredecessor){
 const variant=JSON.parse(await readFile(join(root,'variants/darwin/factory-variant.lock.json'),'utf8'))
 for(const [name,pin] of Object.entries(variant.files)){
  const path=join(root,'variants/darwin/factory',name)
  assert.equal(sha(await readFile(path)),pin,name)
  await copyFile(path,join(source,name))
 }
}
let entry=join(root,'factory/src/host-factory-candidate.ts')
if(selection.nativeStop){
 const variant=JSON.parse(await readFile(join(root,'variants/native-stop/factory-variant.lock.json'),'utf8'))
 for(const [name,pin] of Object.entries(variant.files)){
  const input=join(root,'variants/native-stop/factory',name)
  assert.equal(sha(await readFile(input)),pin,name)
  if(name==='host-factory-candidate.ts')entry=input
  else await copyFile(input,join(source,name))
 }
}
const current=await readFile(entry,'utf8')
const decl=await readFile(join(root,'vendor/cordis/lib/types/fiber.d.ts'),'utf8')
const constants=Object.fromEntries([...decl.match(/const enum FiberState\s*\{([^}]+)\}/)[1].matchAll(/([A-Z_]+)\s*=\s*(\d+)/g)].map(x=>[x[1],x[2]]))
const transformed=current.replace(' FiberState, Service',' Service').replace('ReadonlySet<FiberState>','ReadonlySet<number>')
 .replace('FiberState, Service, symbols','Service, symbols').replace(/FiberState\.([A-Z_]+)/g,(_,k)=>{assert.ok(Object.hasOwn(constants,k));return constants[k]})
const esbuild=createRequire(join(compiler,'package.json'))('esbuild')
const output=await esbuild.build({stdin:{contents:transformed,resolveDir:source,sourcefile:'index.ts',loader:'ts'},bundle:true,nodePaths:[join(pi,'node_modules')],
 external:['@deepseek-ai/*','@earendil-works/pi-ai','zod','@microsoft/copilot-sdk',...product?[]:['@pair/copilot-engine-poc/*'],'@pair/session-authority','@pair/session-authority/*'],
 ...(product?{plugins:[{name:'canonical-engine-source',setup(build){
  build.onResolve({filter:/^@pair\/copilot-engine-poc\/src\/[a-z-]+\.mjs$/},args=>({path:join(root,'copilot-engine/src',args.path.split('/').at(-1))}))
 }}]}:{}),
 tsconfigRaw:{compilerOptions:{useDefineForClassFields:true}},format:'esm',platform:'node',target:'node24',write:false,metafile:true})
assert(Object.keys(output.metafile.inputs).some(x=>x.endsWith('copilot-native-tool-step.ts')))
const normalized=output.outputFiles[0].text.replace(/^\/\/ .*?[\\/]([^\\/\n]+)$/gm,'// $1')
assert(!normalized.includes('/Volumes/')&&!normalized.includes(stage))
await writeFile(join(stage,'index.mjs'),normalized,{flag:'wx'})
await writeFile(join(stage,'bundle-meta.json'),JSON.stringify(output.metafile,null,2)+'\n')
const inputs=Object.keys(output.metafile.inputs)
assert(inputs.every(name=>!name.includes('@deepseek-ai/dsh-agent-loop')&&!name.includes('@microsoft/copilot-sdk')))
if(product)assert(inputs.some(name=>name.endsWith('/copilot-engine/src/engine.mjs')))
return Object.freeze({qualification:windowsSourceOnly?'canonical-windows-native-stop-compile-only':nativeStop?'canonical-native-stop-source-only':product?'canonical-product-source-single-factory':'native tool step, direct single Factory',sha256:sha(normalized),originalPins:Object.keys(pins.files).length,officialSdkExternal:true})
}
