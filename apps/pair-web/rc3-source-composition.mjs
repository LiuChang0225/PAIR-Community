/** RC3 source preparation only. Preserve upstream singleton graph; business
 * archive builders are independent and never linked into host dependencies. */
import assert from 'node:assert/strict'
import { readFile, writeFile, lstat, realpath, mkdir, readdir } from 'node:fs/promises'
import { existsSync } from 'node:fs'
import { createRequire } from 'node:module'
import { createHash } from 'node:crypto'
import { join, dirname, isAbsolute } from 'node:path'
import { pathToFileURL, fileURLToPath } from 'node:url'
import { factoryDigest, verifyFactoryPiDependencies } from './composition.mjs'
import { renderRc3StandardProfileSources } from './rc3-standard-profile-sources.mjs'
import { rc3ModelUIHashes } from '../../packages/host-integration/prepare-rc3-models-ui.mjs'
import { standardSeedOrder } from './standard-profile-seeds.mjs'
const profiles=fileURLToPath(new URL('./profiles/',import.meta.url))
const sha=b=>createHash('sha256').update(b).digest('hex')
const json=async p=>JSON.parse(await readFile(p,'utf8'))
const write=async (p,x)=>writeFile(p,JSON.stringify(x,null,2)+'\n')
export const rc3SourceProduct='PAIR-Web-0.4.0-rc.3/native-source'
export const rc3SourceVersion='0.4.0-rc.3'
export async function stageRc3ProfileLayers({upstream,work}) {
 const plan=renderRc3StandardProfileSources()
 const base=join(upstream,'packages/bundle/base/cordis.patch.yml')
 assert.equal(await realpath(base),base)
 assert.deepEqual(await readFile(base),await readFile(join(profiles,'base/cordis.patch.yml')),'Expected RC2 composed base source')
 await writeFile(base,plan.basePatch)
 const dir=join(work,'rc3-profile-layers')
 await mkdir(dir,{mode:0o700})
 const pins={}
 for(const [name,bytes] of Object.entries(plan.runtimeLayers)){
  await writeFile(join(dir,name),bytes,{flag:'wx',mode:0o600})
  pins[name]=sha(bytes)
 }
 return pins
}
export async function wireRc3Core({upstream}) {
 const plan=renderRc3StandardProfileSources()
 for(const p of ['base','sdk-minimal']){
  const path=join(upstream,'packages/bundle',p,'package.json'),manifest=await json(path)
  const ref=p==='base'?plan.baseSource:await json(join(profiles,p,'package.json'))
  delete manifest.dependencies['@deepseek-ai/dsh-agent-loop']
  for(const [name,v] of Object.entries(ref.dependencies))if(name.startsWith('@pair/'))manifest.dependencies[name]=v
  for(const name of ['@pair/llm-provider',...standardSeedOrder])assert(!Object.hasOwn(manifest.dependencies,name),'unexpected installation-bound business dependency')
  await write(path,manifest)
 }
 const target=join(upstream,'apps/cli/package.json'),manifest=await json(target),ref=plan.productSource
 for(const [name,v] of Object.entries(ref.dependencies))if(name.startsWith('@pair/'))manifest.dependencies[name]=v
 for(const name of ['@pair/llm-provider',...standardSeedOrder])assert(!Object.hasOwn(manifest.dependencies,name),'unexpected installation-owned business dependency')
 manifest.name=ref.name;manifest.bin=ref.bin;manifest.version=ref.version;manifest.private=true
 manifest.description=ref.description;manifest.repository=ref.repository;delete manifest.publishConfig
 await write(target,manifest)
}
export async function verifyRc3CoreReady({upstream,work,allowCanonicalStage=false}) {
 const plan=renderRc3StandardProfileSources()
 const marker=join(upstream,'apps/cli/package.json'),manifest=await json(marker)
 assert.equal(manifest.name,'@pair/agent-runtime');assert.equal(manifest.version,rc3SourceVersion)
 assert.equal(sha(await readFile(join(upstream,'.pair-factory/index.mjs'))),factoryDigest(process.platform))
 await verifyFactoryPiDependencies({upstream})
 const cli=join(upstream,'apps/cli/lib/bin.js');assert((await lstat(cli)).isFile())
 assert.equal(await readFile(join(upstream,'packages/bundle/base/cordis.patch.yml'),'utf8'),plan.basePatch)
 for(const p of [marker,join(upstream,'packages/bundle/base/package.json'),join(upstream,'packages/bundle/sdk-minimal/package.json')]){
  const m=await json(p)
  for(const name of plan.excludedInstallationPackages)for(const field of ['dependencies','optionalDependencies','devDependencies'])
   assert(!Object.hasOwn(m[field]??{},name),'Business package bound to installation: '+name)
 }
 for(const name of plan.excludedInstallationPackages){
  if(allowCanonicalStage&&name==='@pair/llm-provider-canonical')continue
  for(const parent of ['node_modules','apps/cli/node_modules']){
   const p=join(upstream,parent,name)
   try{await lstat(p);throw Error('Unexpected installation business package or alias '+name)}catch(e){if(e.code!=='ENOENT')throw e}
  }
 }
 for(const key of ['meeting-notes','skill-center','kb-lite','document-processing']){
  try{await lstat(join(upstream,'.pair-plugins',key));throw Error('Unexpected baked feature '+key)}catch(e){if(e.code!=='ENOENT')throw e}
 }
 const req=createRequire(marker)
 for(const name of ['@pair/agent-factory','@pair/brand','@pair/workflow-history']){
  const p=req.resolve(name);assert((await lstat(await realpath(p))).isFile())
 }
 assert(!existsSync(join(upstream,'.pair-plugins/brand/assets/connectors')),'Old brand-owned connector marks remain')
 assert.equal((await json(join(upstream,'.pair-plugins/brand/package.json'))).version,plan.productSource.dependencies['@pair/brand'])
 for(const [name,pin] of Object.entries(rc3ModelUIHashes))assert.equal(sha(await readFile(join(upstream,'packages/client/ui-settings-models/src/client',name))),pin,'RC3 Models source drift')
 const layers=join(work,'rc3-profile-layers');assert.deepEqual((await readdir(layers)).sort(),Object.keys(plan.runtimeLayers).sort())
 for(const [name,value] of Object.entries(plan.runtimeLayers))assert.equal(await readFile(join(layers,name),'utf8'),value)
 return cli
}

// Prospective v2 source lane, after the original frozen SDK build. Not
// invoked by the current five-package RC3 builder or shipped launcher.
export async function stageModelsNativeOwnerCandidate({upstream,work}){
  assert(isAbsolute(upstream)&&await realpath(upstream)===upstream)
  assert(isAbsolute(work)&&await realpath(work)===work)
  assert.equal(upstream,join(work,'upstream'))
  for(const root of [work,upstream,dirname(work)])for(const marker of ['carrier.json','runtime.manifest.json','runtime-manifest.json','pair-runtime-prototype.json'])
    assert(!existsSync(join(root,marker)),'sealed runtime is not a source workspace')
  assert(existsSync(join(upstream,'pnpm-workspace.yaml'))&&existsSync(join(upstream,'apps/cli/src/args.ts')))
  assert((await lstat(join(upstream,'apps/cli/lib/bin.js'))).isFile(),'prepare native SDK before owner handoff')
  const rows=join(upstream,'packages/bundle/web-app/cordis.patch.yml'),manifest=join(upstream,'packages/bundle/web-app/package.json')
  for(const p of [rows,manifest]){
    const st=await lstat(p)
    assert(st.isFile()&&!st.isSymbolicLink()&&st.nlink===1,'native owner source must be an ordinary single-link file')
    assert.equal(await realpath(p),p)
  }
  const beforeRows=await readFile(rows),beforeManifest=await readFile(manifest)
  const {renderNativeModelsOwner}=await import('../../plugins/llm-provider/models-ui-native/source-contract.mjs')
  const next=renderNativeModelsOwner({webAppRows:beforeRows,webAppManifest:beforeManifest,phase:'composed'})
  const targetManifest=Buffer.from(JSON.stringify(next.webAppManifest,null,2)+'\n')
  // Only stopped external source clone may change here; no live profile.
  await writeFile(rows,next.webAppRows);await writeFile(manifest,targetManifest)
  return Object.freeze({stableId:next.stableId,oldOwner:next.oldOwner,newOwner:next.newOwner,
    priorRowsSha256:sha(beforeRows),priorManifestSha256:sha(beforeManifest),rowsSha256:sha(next.webAppRows),manifestSha256:sha(targetManifest),kind:'source-candidate-not-packaged'})
}
