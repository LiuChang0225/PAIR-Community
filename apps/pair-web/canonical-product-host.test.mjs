import assert from 'node:assert/strict'
import {test} from 'node:test'
import {canonicalProductHostPlan,bindCanonicalNativeSourceRows} from './canonical-product-host.mjs'
test('actual ordinary base and SDK source rows retain exact IDs/config and one Factory',async()=>{
 const p=await canonicalProductHostPlan()
 const diff=(a,b)=>{const x=a.split('\n'),y=b.split('\n');assert.equal(x.length,y.length);return x.flatMap((s,i)=>s===y[i]?[]:[[s,y[i]]])}
 assert.deepEqual(diff(p.priorBasePatch,p.basePatch),[
  ["      name: '@deepseek-ai/dsh-session-persistence-jsonl'","      name: '@pair/session-metadata/product-persistence'"],
  ["      name: '@deepseek-ai/dsh-storage-domain'","      name: '@pair/session-metadata/product-domain'"],
 ])
 assert.deepEqual(diff(p.priorSdkPatch,p.sdkPatch),[
  ["      name: '@deepseek-ai/dsh-session-persistence-jsonl'","      name: '@pair/session-metadata/product-persistence'"],
 ])
 for(const rows of [p.basePatch,p.sdkPatch]){
  assert.equal(rows.split("name: '@pair/agent-factory'").length,2)
  assert(!rows.includes('pairTextFixturePolicy'));assert(!rows.includes('pair-copilot-kernel-runtime'))
 }
 assert(p.sdkPatch.includes('compression: none'))
 for(const m of [p.baseSource,p.sdkSource,p.productSource]){
  assert.equal(m.dependencies['@pair/session-metadata'],'0.1.0')
  assert.equal(m.dependencies['@pair/session-authority'],'0.1.0')
  assert(!Object.hasOwn(m.dependencies,'@pair/copilot-kernel-runtime'))
 }
 assert.equal(p.productionActivation,false);assert.equal(p.optionalRuntimeDefault,false);assert.equal(Object.keys(p.nativeSeatRoster.base).length+Object.keys(p.nativeSeatRoster.web).length,21)
})

test('isolated source seats bind existing row names exactly, never insert duplicate IDs',async()=>{
 const plan=await canonicalProductHostPlan(),replacement='file:///fixture/native-factory/index.mjs'
 const rendered=bindCanonicalNativeSourceRows(plan.basePatch,{'agent-loop':{expected:'@pair/agent-factory',path:replacement}})
 assert.equal(rendered.split('    - id: agent-loop').length,2)
 assert(rendered.includes("    - id: agent-loop\n      name: '"+replacement+"'"))
 assert.equal(rendered.replace(replacement,'@pair/agent-factory'),plan.basePatch)
 assert.throws(()=>bindCanonicalNativeSourceRows(plan.basePatch,{'agent-loop':{expected:'other',path:replacement}}))
 assert.throws(()=>bindCanonicalNativeSourceRows(plan.basePatch,{'agent-loop':{expected:'@pair/agent-factory',path:'/not-a-file-url'}}))
})

test('current canonical prior profile stamp binds actual metadata bytes and physical generations; optional aliases refuse',async(t)=>{
 const {canonicalPriorProfileStamp}=await import('./canonical-source-profile.mjs')
 const {mkdtempSync,mkdirSync,writeFileSync,renameSync,symlinkSync,rmSync,realpathSync}=await import('node:fs')
 const {tmpdir}=await import('node:os'),{join}=await import('node:path')
 const root=realpathSync(mkdtempSync(join(tmpdir(),'pair-native-profile-stamp-')));t.after(()=>rmSync(root,{recursive:true,force:true}))
 const profileDir=join(root,'profile'),home=join(root,'home');mkdirSync(profileDir);mkdirSync(home)
 for(const [name,bytes] of [['package.json','{}'],['pnpm-lock.yaml','lockfileVersion: 9'],['cordis.yml','[]']])writeFileSync(join(profileDir,name),bytes,{flag:'wx'})
 const stamp=()=>canonicalPriorProfileStamp({profileDir,home}),prior=stamp()
 assert.match(prior,/^[a-f0-9]{64}$/);assert.equal(stamp(),prior)
 const path=join(profileDir,'package.json');renameSync(path,path+'.prior');writeFileSync(path,'{}',{flag:'wx'})
 assert.notEqual(stamp(),prior,'same bytes published by another physical file cannot reuse old profile binding')
 const next=stamp();writeFileSync(join(home,'cordis.patch.yml'),'[]',{flag:'wx'});assert.notEqual(stamp(),next)
 rmSync(join(home,'cordis.patch.yml'));symlinkSync(join(root,'absent'),join(home,'cordis.patch.yml'))
 assert.throws(stamp,/physical canonical source binding required/)
 rmSync(join(home,'cordis.patch.yml'));rmSync(join(profileDir,'pnpm-lock.yaml'))
 assert.throws(stamp,{code:'ENOENT'})
})

test('current source qualification admits only original native welcome acknowledgement without new owner options',async()=>{
 const {assertCanonicalQualificationProfilePatches:check}=await import('./canonical-source-profile.mjs')
 const {WELCOME_NOTICE_SETTINGS_NAMESPACE:id,WELCOME_NOTICE_ACK_FIELD:field,WELCOME_NOTICE_VERSION:version}=await import('../../plugins/llm-provider/models-ui-native/src/onboarding-copy.ts')
 const row={id,name:'@deepseek-ai/dsh-client-ui-settings-general',config:{[field]:version}}
 check([]);check([row])
 for(const patch of [
  [{...row,disabled:false}],[{...row,inject:[]}],[{...row,name:'@pair/other'}],
  [{...row,config:{...row.config,foo:true}}],[{...row,config:{[field]:'other'}}],
  [{insert:[row]}],[row,row],[{...row,id:'other'}],
 ])assert.throws(()=>check(patch),/unqualified user profile patch/)
})

test('native publication requires the emitted lower external binding and both real aliases of the same owner',async(t)=>{
 const {verifyCanonicalNativePublicationBundle:verify}=await import('./canonical-product-host.mjs')
 const {mkdtemp,mkdir,copyFile,writeFile,symlink,realpath,rm}=await import('node:fs/promises')
 const {tmpdir}=await import('node:os'),{join}=await import('node:path')
 const root=await realpath(await mkdtemp(join(tmpdir(),'pair-publication-owner-')))
 t.after(()=>rm(root,{recursive:true,force:true}))
 const actual=new URL('../../packages/host-integration/session-authority/',import.meta.url)
 const native='import { isGeneralToolNativeEvent, takeNativePublicationOwner } from "@pair/session-authority/native-publication";\n'
 const make=async(foreign)=>{
  const upstream=join(root,foreign?'separate':'shared'),authority=join(upstream,'.pair-host-core','session-authority')
  const other=join(upstream,'foreign-owner')
  for(const dir of foreign?[authority,other]:[authority]){
   await mkdir(dir,{recursive:true})
   for(const member of ['package.json','owner.mjs'])await copyFile(new URL(member,actual),join(dir,member))
  }
  for(const [i,rel] of ['packages/core/session-store','.pair-factory','.pair-host-core/session-metadata'].entries()){
   const caller=join(upstream,rel),scope=join(caller,'node_modules/@pair')
   await mkdir(scope,{recursive:true});await writeFile(join(caller,'package.json'),'{"type":"module"}')
   await symlink(foreign&&i===2?other:authority,join(scope,'session-authority'),process.platform==='win32'?'junction':'dir')
  }
  return upstream
 }
 const upstream=await make(false)
 await verify({upstream,native})
 for(const bad of [native.replace('/native-publication','/owner'),'// '+native,native+'\nconst bundled="PAIR_NATIVE_PUBLICATION_CLAIM_INVALID";'])
  await assert.rejects(verify({upstream,native:bad}),/native Store cannot bundle the publication authority/)
 await assert.rejects(verify({upstream:await make(true),native}),/native publication owner must be one physical package/)
})

test('both downstream source packers require the exact canonical lock receipt without loosening the original SDK pin',async(t)=>{
 const {mkdtemp,mkdir,copyFile,readFile,writeFile,symlink,realpath,rm}=await import('node:fs/promises')
 const {tmpdir}=await import('node:os'),{join,dirname}=await import('node:path')
 const {canonicalNativeSourcePlan,stageCanonicalWorkspaceLock,verifyCanonicalWorkspaceLock}=await import('../../packages/host-integration/canonical-native-sources/compose.mjs')
 const {verifyNativeModelsSdkLock:models}=await import('../../plugins/llm-provider/models-ui-native/build-native.mjs')
 const {verifyFeatureWorkspaceLock:feature}=await import('../../distribution/cordis/rc3-feature-plugins/build-rc3.mjs')
 const upstream=await realpath(await mkdtemp(join(tmpdir(),'pair-downstream-lock-')))
 t.after(()=>rm(upstream,{recursive:true,force:true}))
 const source=new URL('../../',import.meta.url)
 const put=async(rel,value)=>{const p=join(upstream,rel);await mkdir(dirname(p),{recursive:true});await writeFile(p,value)}
 for(const rel of ['package.json','pnpm-lock.yaml','packages/client/tsdown.client.ts','packages/core/session-store/tsconfig.json','packages/core/session/tsconfig.json','packages/session/session-persistence/tsconfig.json'])
  await put(rel,await readFile(new URL('vendor/dsh/'+rel,source)))
 await models({upstream});await feature({upstream,marker:{}})
 const plan=await canonicalNativeSourcePlan()
 const preset=plan.find(r=>r.target==='packages/client/tsdown.client.ts')
 await put(preset.target,preset.input)
 for(const target of ['packages/api/session-controller/package.json','packages/client/ui-conversation/package.json','packages/core/session-store/package.json'])
  await put(target,plan.find(r=>r.target===target).input)
 const authorityRoot='.pair-host-core/session-authority',authority=new URL('packages/host-integration/session-authority/',source)
 const sourceManifest=JSON.parse(await readFile(new URL('package.json',authority)))
 await put(authorityRoot+'/package.json',await readFile(new URL('package.json',authority)))
 for(const entry of Object.values(sourceManifest.exports))for(const file of Object.values(entry))
  await put(authorityRoot+'/'+file,await readFile(new URL(file,authority)))
 const factory=new URL('packages/agent-factory/factory/',source),factoryManifest=JSON.parse(await readFile(new URL('package.json',factory)))
 factoryManifest.version='0.1.0-alpha.4';factoryManifest.dependencies['@pair/session-authority']='0.1.0'
 factoryManifest.exports['./native-contract']={types:'./native-contract.d.mts'}
 await put('.pair-factory/package.json',JSON.stringify(factoryManifest))
 await put('.pair-factory/native-contract.d.mts',await readFile(new URL('native-contract.d.mts',factory)))
 for(const name of ['engine.d.mts','host-native-text-turn.d.mts','native-fixture-tool-turn.d.mts'])
  await put('.pair-factory/engine-types/'+name,await readFile(new URL('packages/agent-factory/copilot-engine/src/'+name,source)))
 const canonicalWorkspaceLock=await stageCanonicalWorkspaceLock({upstream})
 for(const row of canonicalWorkspaceLock.importerLinks){
  const link=join(upstream,row.importer,'node_modules',row.name);await mkdir(dirname(link),{recursive:true})
  await symlink(join(upstream,row.importer,row.path),link,process.platform==='win32'?'junction':'dir')
 }
 assert.deepEqual(await verifyCanonicalWorkspaceLock({upstream}),canonicalWorkspaceLock)
 const marker={product:'PAIR-Web-canonical/native-source-only',platform:process.platform,canonicalHost:{
  kind:'canonical-product-source-not-packaged',productionActivation:false,defaultEngine:'pi',
  ...(process.platform==='win32'?{windowsSourceOnly:true,nativeSourceIntegrationComplete:false}:{})
 },canonicalWorkspaceLock}
 // The canonical feature marker supports Mac and Windows source only.
 if(['darwin','win32'].includes(process.platform)){
  assert.deepEqual(await feature({upstream,marker}),canonicalWorkspaceLock)
  await assert.rejects(feature({upstream,marker:{...marker,canonicalWorkspaceLock:undefined}}),/marker lock differs/)
 }
 assert.deepEqual(await models({upstream,canonicalWorkspaceLock}),canonicalWorkspaceLock)
 await assert.rejects(models({upstream}),/native SDK pin drift/)
 await assert.rejects(feature({upstream,marker:{}}),/does not match/)
 await put(preset.target,Buffer.concat([preset.input,Buffer.from('\n')]))
 await assert.rejects(models({upstream,canonicalWorkspaceLock}),/canonical native client preset differs/)
 await put(preset.target,preset.input)
 const wrong={...canonicalWorkspaceLock,canonicalSha256:'0'.repeat(64)}
 await assert.rejects(models({upstream,canonicalWorkspaceLock:wrong}),/marker lock differs/)
 if(['darwin','win32'].includes(process.platform))await assert.rejects(feature({upstream,marker:{...marker,canonicalWorkspaceLock:wrong}}),/marker lock differs/)
 const lockPath=join(upstream,'pnpm-lock.yaml')
 await writeFile(lockPath,Buffer.concat([await readFile(lockPath),Buffer.from('\n')]))
 await assert.rejects(models({upstream,canonicalWorkspaceLock}),/canonical native lock differs/)
 if(['darwin','win32'].includes(process.platform))await assert.rejects(feature({upstream,marker}),/canonical native lock differs/)
})
