import assert from 'node:assert/strict'
import {canonicalModelsPairPins} from '../../../apps/pair-web/canonical-product-cohort.mjs'
import test from 'node:test'
import {readFileSync,existsSync} from 'node:fs'
import {mkdtemp,mkdir,writeFile,readFile,rm,realpath} from 'node:fs/promises'
import {tmpdir} from 'node:os'
import {applyLockedPatch} from '../../../apps/pair-web/composition.mjs'
import {join,dirname} from 'node:path'
import {readNativeModelsSources,renderNativeModelsOwner,checkModelsCohort,repoRoot,packageRoot,modelsUiName,backendName,sha} from './source-contract.mjs'
import {rc3ModelUIHashes} from '../../../packages/host-integration/prepare-rc3-models-ui.mjs'
const read=r=>readFileSync(join(repoRoot,r))
const native=readNativeModelsSources()
const version=native.manifest.version
test('A2c exact maintained source, shared wire single authority and historical approved UI pins',()=>{
 for(const [file,pin] of Object.entries(rc3ModelUIHashes))assert.equal(sha(native.source['src/client/'+file]),pin)
 const historical=JSON.parse(read('patches/dsh/native-ui-and-presets.lock.json'))
 for(const f of ['src/index.ts','src/types.ts','src/client/index.ts'])assert.equal(sha(native.source[f]),historical['packages/client/ui-settings-models/'+f][1])
 for(const [f,row] of Object.entries(native.lock.files)){
  if(row.ownerSource){assert(!existsSync(join(packageRoot,f)));assert.equal(sha(native.source[f]),sha(read('plugins/llm-provider/'+row.ownerSource)))}
 }
 assert.equal(native.manifest.version,'0.4.0-alpha.22')
 assert.match(native.source['src/index.ts'].toString(),/credentialOnboarding: z\.boolean\(\)\.default\(true\)\.volatile\(\)/)
 assert.match(native.source['src/index.ts'].toString(),/welcomeNotice: z\.boolean\(\)\.default\(true\)\.volatile\(\)/)
 assert.equal(native.manifest.dsh.bundle.patch,'./cordis.patch.yml')
 assert.match(native.source['cordis.patch.yml'].toString(),/\[\]\n$/)
})
test('native host row source-only render retains same id and all other rows, no second owner or baked dependency',()=>{
 const manifest=read('vendor/dsh/packages/bundle/web-app/package.json'),rows=read('vendor/dsh/packages/bundle/web-app/cordis.patch.yml')
 const rendered=renderNativeModelsOwner({webAppRows:rows,webAppManifest:manifest})
 assert.equal(rendered.stableId,'ui-settings-models')
 assert.equal(rendered.newOwner,modelsUiName)
 assert.equal(rendered.webAppRows.toString().replace(modelsUiName,rendered.oldOwner),rows.toString())
 assert.equal(rendered.webAppRows.toString().match(/id: ui-settings-models\n/g).length,1)
 const original=JSON.parse(manifest);delete original.dependencies[rendered.oldOwner]
 assert.deepEqual(rendered.webAppManifest,original)
 assert(!Object.hasOwn(rendered.webAppManifest.dependencies,modelsUiName))
 assert.throws(()=>renderNativeModelsOwner({webAppRows:rendered.webAppRows,webAppManifest:manifest}))
 assert.throws(()=>renderNativeModelsOwner({webAppRows:Buffer.concat([rows,Buffer.from('\n')]),webAppManifest:manifest}))
 const identity='packages/host-integration/product-preset-identity'
 const composed=read(identity+'/src/packages/bundle/web-app/cordis.patch.yml')
 const composedOwner=renderNativeModelsOwner({webAppRows:composed,webAppManifest:manifest,phase:'composed'})
 assert.equal(composedOwner.stableId,rendered.stableId)
 assert.deepEqual(composedOwner.webAppManifest,rendered.webAppManifest)
 assert.equal(composedOwner.webAppRows.toString().replace(modelsUiName,rendered.oldOwner),composed.toString())
 assert.throws(()=>renderNativeModelsOwner({webAppRows:rows,webAppManifest:manifest,phase:'composed'}))
 assert.throws(()=>renderNativeModelsOwner({webAppRows:composed,webAppManifest:manifest}))
 assert.throws(()=>renderNativeModelsOwner({webAppRows:Buffer.concat([composed,Buffer.from('\n')]),webAppManifest:manifest,phase:'composed'}))
 const product=read('apps/pair-web/profiles/product.patch.yml').toString()
 assert.match(product,/- id: ui-settings-models\n  config:\n    credentialOnboarding: false\n    welcomeNotice: false/)
})
function evidence(){
 const release={version,backendSha256:canonicalModelsPairPins[backendName],uiSha256:'b'.repeat(64),uiMemberCount:18,uiRosterSha256:'c'.repeat(64),wireSha256:native.lock.canonical.wireSha256}
 const backend={name:backendName,version,archiveSha256:release.backendSha256}
 const ui={name:modelsUiName,version,archiveSha256:release.uiSha256,memberCount:release.uiMemberCount,memberRosterSha256:release.uiRosterSha256}
 const facts={scope:'profile',version,enabled:true,bundle:true}
 const owners={[backendName]:{...facts},[modelsUiName]:{...facts},uiSettingsModels:modelsUiName}
 return {backend,ui,release,owners}
}
test('pure exact required cohort accepts both owner facts, never claims actual runtime admission',()=>{
 assert.deepEqual(checkModelsCohort(evidence()),{version,scope:'candidate-cohort-contract-only'})
})
test('mixed/absent/disabled/changed roster/installation owner/old Loader name all fail closed',()=>{
 const changes=[
  e=>{delete e.ui},e=>{e.ui.version='0.4.0-alpha.16'},e=>{e.backend.version='0.4.0-alpha.16'},e=>{e.backend.archiveSha256='1'.repeat(64)},
  e=>{e.ui.archiveSha256='1'.repeat(64)},e=>{e.ui.memberCount--},e=>{e.ui.memberRosterSha256='1'.repeat(64)},
  e=>{delete e.release.uiSha256},e=>{e.release.wireSha256={...e.release.wireSha256,providerAccount:'0'.repeat(64)}},
  e=>{delete e.owners[modelsUiName]},e=>{e.owners[modelsUiName].enabled=false},
  e=>{e.owners[backendName].bundle=false},e=>{e.owners[modelsUiName].scope='installation'},
  e=>{e.owners.uiSettingsModels=native.lock.upstream.package}
 ]
 for(const change of changes){const e=evidence();change(e);assert.throws(()=>checkModelsCohort(e))}
})

test('exact visible onboarding layer preserves upstream bytes until source composition and binds all four maintained UI changes',async t=>{
 const rel='patches/dsh/onboarding-visible-owner'
 const patch=join(repoRoot,rel+'.patch'), lock=JSON.parse(read(rel+'.lock.json'))
 const dir=await realpath(await mkdtemp(join(tmpdir(),'pair-visible-owner-')))
 t.after(()=>rm(dir,{recursive:true,force:true}))
 assert.equal(Object.keys(lock).length,12)
 assert(Object.hasOwn(lock,'packages/client/ui-settings-general/src/client/SettingsRoot.module.css'),'compact Models retained by same exact source owner')
 const previous=JSON.parse(read('patches/dsh/native-ui-and-presets.lock.json'))
 for(const [path,[before,after]] of Object.entries(lock)){
  assert(!Object.hasOwn(previous,path),'independent source layer must not overlap previous patch')
  const b=read('vendor/dsh/'+path);assert.equal(sha(b),before);assert.notEqual(before,after)
  const dest=join(dir,path);await mkdir(dirname(dest),{recursive:true});await writeFile(dest,b,{flag:'wx'})
 }
 await applyLockedPatch(dir,patch,lock)
 for(const [path,[,after]] of Object.entries(lock))assert.equal(sha(await readFile(join(dir,path))),after)
 for(const file of ['OnboardingModal.tsx','DeepSeekOnboardingDialog.tsx','WelcomeNotice.tsx','slot-contract.ts']){
  const path='packages/client/ui-settings-models/src/client/'+file
  assert.equal(sha(native.source['src/client/'+file]),lock[path][1])
 }
 await applyLockedPatch(dir,patch,lock)
 const affected=join(dir,'packages/client/ui-settings-general/src/client/SettingsRoot.tsx')
 await writeFile(affected,Buffer.concat([await readFile(affected),Buffer.from('\n')]))
 await assert.rejects(()=>applyLockedPatch(dir,patch,lock),/differs from its lock/)
})
