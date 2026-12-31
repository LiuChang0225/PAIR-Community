import assert from 'node:assert/strict'
import test from 'node:test'
import {mkdtemp,mkdir,readFile,writeFile,rm,realpath,link} from 'node:fs/promises'
import {tmpdir} from 'node:os'
import {join} from 'node:path'
import {createHash} from 'node:crypto'
import {readFileSync} from 'node:fs'
import {assertCompatibleModelsUserPatches,assertNativeModelsRows,assertOtherManifestFieldsPreserved,verifyCompatibleOriginalModelsEditor,transitionModelsProfileCohort,rollbackModelsProfileCohort,verifyLockedModelsCohorts,verifyLegacyModelsRollback} from '../apps/pair-web/models-profile-cohort.mjs'
import {assertLegacySeedModelsCompatibility,modelsSeedJournal,standardSeedJournal,standardSeedOrder,modelsSeedOrder} from '../apps/pair-web/standard-profile-seeds.mjs'
import {stageModelsNativeOwnerCandidate} from '../apps/pair-web/rc3-source-composition.mjs'
const lockBytes=readFileSync(new URL('../apps/pair-web/models-profile-cohort.lock.json',import.meta.url)),lock=JSON.parse(lockBytes)
const sha=b=>createHash('sha256').update(b).digest('hex'),backend=standardSeedOrder[0],ui=modelsSeedOrder.at(-1)
const models='@deepseek-ai/dsh-client-ui-settings-models'
const rows=(owner=ui)=>[{id:'llm-pi-ai',name:backend+'/native-dsh'},{id:'group',group:true,config:[{id:'ui-settings-models',name:owner}]}]
const cohort=which=>{const c=lock[which].catalog;return {cohort:c.cohort,catalogSha256:lock[which].catalogSha256,packages:c.packages,...(which==='next'?{schema:2,modelsPair:c.modelsPair}:{})}}
const fact=r=>({name:r.name,version:r.version,archiveSha256:r.sha256,memberRosterSha256:r.memberRosterSha256})
const verified={platform:'darwin-arm64',lockSha256:sha(lockBytes),fullArchives:false,prior:cohort('prior'),next:cohort('next')}
test('only existing single native owner row and canonical row accepted; duplicated or disabled rejected',()=>{
 assert.equal(assertNativeModelsRows(rows(),'new-profile-ui').modelsOwner,ui)
 assert.equal(assertNativeModelsRows(rows(models),'original-compatible').modelsOwner,models)
 for(const x of [[...rows(),{id:'other',name:ui}],rows(models),[...rows(),{id:'llm-pi-ai',name:'other'}],[rows()[0],{id:'ui-settings-models',name:ui,disabled:true}]])
  assert.throws(()=>assertNativeModelsRows(x,'new-profile-ui'))
})
test('id-only documented Config preserved; name-qualified, injected, replaced or disabled owner review required',()=>{
 assertCompatibleModelsUserPatches([{id:'llm-pi-ai',config:{providers:{}}},{id:'ui-settings-models',config:{welcomeNotice:false,credentialOnboarding:true}}])
 for(const x of [
  [{id:'ui-settings-models',name:models}],[{id:'ui-settings-models',name:ui}],[{id:'ui-settings-models',disabled:false}],
  [{id:'ui-settings-models',config:{credentialOnboarding:'false'}}],[{insert:[{id:'ui-settings-models',name:'other'}]}],
  [{insert:[{id:'extra',name:ui}]}],[{id:'unknown',name:models+'/client'}]
 ])assert.throws(()=>assertCompatibleModelsUserPatches(x))
})
test('native manifest non-package metadata cannot be rewritten by migration',()=>{
 const before={name:'profile',custom:{keep:true},dependencies:{a:'1'},dsh:{profile:{bundles:['a'],other:'keep'}}}
 const after={...before,dependencies:{a:'1',b:'2'},dsh:{profile:{bundles:['a','b'],other:'keep'}}}
 assertOtherManifestFieldsPreserved(before,after)
 assert.throws(()=>assertOtherManifestFieldsPreserved(before,{...after,custom:{keep:false}}),/unrelated native profile manifest metadata changed/)
})
async function fixture(t,{state='done',owner=true,oldVersion=false,mutated=false}={}){
 const root=await realpath(await mkdtemp(join(tmpdir(),'pair-models-v2-unit-')));t.after(()=>rm(root,{recursive:true,force:true}))
 const profile=join(root,'profiles','web');await mkdir(profile,{recursive:true})
 const old=verified.prior
 const deps=Object.fromEntries(old.packages.map(x=>[x.name,'file:fixture/'+x.name]))
 if(owner)deps[ui]='file:fixture/models'
 const bundles=[backend, ...(owner?[ui]:[]),'@pair/meeting-notes']
 // optional toolbox, KB, and skill deliberately disabled/absent native facts.
 delete deps['@pair/skill-center']
 await writeFile(join(profile,'package.json'),JSON.stringify({dependencies:deps,dsh:{profile:{bundles}}}))
 await writeFile(join(profile,'pnpm-lock.yaml'),'fixture only')
 await writeFile(join(profile,'cordis.patch.yml'),'[]\n')
 const oldJ={schema:1,state:'done',cohort:old.cohort,catalogSha256:old.catalogSha256,fullOwners:old.packages.map(fact)}
 if(oldVersion)oldJ.catalogSha256='0'.repeat(64)
 const oldBytes=Buffer.from(JSON.stringify(oldJ)+'\n');await writeFile(join(profile,standardSeedJournal),oldBytes)
 const originalEditor={name:lock.originalCompatibleEditor.name,version:lock.originalCompatibleEditor.version,pairedVersion:lock.originalCompatibleEditor.pairedVersion,files:lock.originalCompatibleEditor.files}
 const metadata={manifest:sha(await readFile(join(profile,'package.json'))),lock:sha(await readFile(join(profile,'pnpm-lock.yaml'))),webPatch:sha(await readFile(join(profile,'cordis.patch.yml'))),globalPatch:null,prior:sha(oldBytes)}
 const companion=verified.next.packages.at(-1)
 const j={schema:2,state,originalEditor,priorEditor:originalEditor,...(state==='rolled-back'?{rollbackEditor:originalEditor}:{}),lockSha256:verified.lockSha256,priorCatalogSha256:old.catalogSha256,priorCohort:old.cohort,priorJournalSha256:sha(oldBytes),catalogSha256:verified.next.catalogSha256,cohort:verified.next.cohort,modelsPair:verified.next.modelsPair,fullOwners:verified.next.packages.map(fact),rollbackOwners:old.packages.filter(x=>bundles.includes(x.name)).map(fact),requested:{name:companion.name,version:companion.version,sha256:companion.sha256},before:metadata,after:metadata,rollbackBefore:metadata,rollbackAfter:metadata}
 if(mutated)j.modelsPair={...j.modelsPair,uiSha256:'1'.repeat(64)}
 if(state!==null)await writeFile(join(profile,modelsSeedJournal),JSON.stringify(j)+'\n')
 let calls=0
 const inspectSelected=async name=>{
  const m=JSON.parse(await readFile(join(profile,'package.json')))
  return !Object.hasOwn(m.dependencies,name)?null:{scope:'profile',version:verified.next.packages.find(x=>x.name===name).version,enabled:m.dsh.profile.bundles.includes(name),bundle:m.dsh.profile.bundles.includes(name)}
 }
 const options={profileRoot:root,profileDir:profile,verified,inspectSelected,qualifySelected:async row=>fact(row),inspectUserPatches:()=>[],inspectHostEntries:()=>rows(),runNativeAdd:()=>{calls++;throw Error('must not seed cold')}}
 return {root,profile,options,j,calls:()=>calls}
}
const mac=process.platform==='darwin'&&process.arch==='arm64'
test('completed v2 cold boot never reseeds and preserves disabled/removed optional selections',{skip:!mac},async t=>{
 const f=await fixture(t);const before=await readFile(join(f.profile,'package.json'))
 const r=await transitionModelsProfileCohort(f.options)
 assert.equal(r.action,'already-done');assert.equal(f.calls(),0)
 assert.deepEqual(r.fullOwners.map(x=>x.name),[backend,'@pair/meeting-notes',ui])
 assert.deepEqual(await readFile(join(f.profile,'package.json')),before)
})
test('interrupted or mixed journal/old version/missing required UI fails closed before mutation',{skip:!mac},async t=>{
 for(const opts of [{state:'applying'},{state:'blocked'},{state:'rolling-back'},{state:'rolled-back'},{mutated:true},{oldVersion:true},{owner:false}]){
  const f=await fixture(t,opts);const before=await readFile(join(f.profile,'package.json'))
  await assert.rejects(transitionModelsProfileCohort(f.options));assert.equal(f.calls(),0);assert.deepEqual(await readFile(join(f.profile,'package.json')),before)
 }
})
test('unchanged v1 without a v2 journal performs no Models resolver work; any v2 marker needs qualified actual evidence',{skip:!mac},async t=>{
 const ordinary=await fixture(t,{state:null,owner:false})
 await assertLegacySeedModelsCompatibility({profileDir:ordinary.profile,verified:verified.prior,observe:async()=>{throw Error('ordinary v1 must not inspect a v2 journal')}})
 for(const [state,owner] of [['done',true],['blocked',false],['rolled-back',true],['rolled-back',false]]){
  const f=await fixture(t,{state,owner})
  await assert.rejects(assertLegacySeedModelsCompatibility({profileDir:f.profile,verified:verified.prior,observe:async()=>true}),/compatible rollback/)
 }
})
test('rolled-back marker fields must match independent exact lock, both editor identities, old/current proofs before resolver',{skip:!mac},async t=>{
 const corruptions=[
  ['equal empty editors',j=>{j.originalEditor={};j.rollbackEditor={}}],
  ['equal changed editor tuple',j=>{j.originalEditor.pairedVersion='0.4.0-alpha.16';j.rollbackEditor.pairedVersion='0.4.0-alpha.16'}],
  ['both editors missing',j=>{delete j.originalEditor;delete j.rollbackEditor}],['missing original editor',j=>{delete j.originalEditor}],['missing rollback editor',j=>{delete j.rollbackEditor}],['missing prior editor',j=>{delete j.priorEditor}],
  ['wrong lock',j=>{j.lockSha256='0'.repeat(64)}],['wrong next catalog',j=>{j.catalogSha256='0'.repeat(64)}],['wrong next cohort',j=>{j.cohort='different'}],
  ['wrong paired wire',j=>{j.modelsPair.wireSha256.azureSetup='0'.repeat(64)}],
  ['wrong companion request',j=>{j.requested.sha256='0'.repeat(64)}],
  ['wrong prior full proof',j=>{j.fullOwners=j.fullOwners.filter(r=>r.name!==ui)}],
  ['missing rollback owners',j=>{delete j.rollbackOwners}],['missing rollback canonical',j=>{j.rollbackOwners=j.rollbackOwners.filter(r=>r.name!==backend)}],
  ['wrong rollback pinned owner',j=>{j.rollbackOwners[0].archiveSha256='0'.repeat(64)}],
  ['missing rollback active optional',j=>{j.rollbackOwners=j.rollbackOwners.filter(r=>r.name!== '@pair/meeting-notes')}],
  ['unexpected companion in rollback owners',j=>{j.rollbackOwners.push(fact(verified.next.packages.at(-1)))}],
  ['duplicate rollback proof',j=>{j.rollbackOwners.push(j.rollbackOwners[0])}],
  ['missing rollback after metadata',j=>{delete j.rollbackAfter}],['wrong rollback recorded previous journal',j=>{j.rollbackAfter.prior='0'.repeat(64)}]
 ]
 for(const [name,corrupt] of corruptions){
  const f=await fixture(t,{state:'rolled-back',owner:false}),j=JSON.parse(await readFile(join(f.profile,modelsSeedJournal)))
  corrupt(j);await writeFile(join(f.profile,modelsSeedJournal),JSON.stringify(j))
  let resolverCalls=0
  const callbacks={...f.options,inspectHostEntries:()=>rows(models),inspectOriginalEditor:()=>{resolverCalls++;throw Error('invalid journal must not use original editor resolver')}}
  const before=await readFile(join(f.profile,'package.json'))
  await assert.rejects(verifyLegacyModelsRollback({...callbacks,verified:verified.prior}),name)
  assert.equal(resolverCalls,0,name);assert.deepEqual(await readFile(join(f.profile,'package.json')),before)
  await assert.rejects(assertLegacySeedModelsCompatibility({profileDir:f.profile,verified:verified.prior,observe:async()=>true,legacyModelsRollback:callbacks}),/compatible rollback/,name)
  assert.equal(resolverCalls,0,name)
 }
})
test('stopped native source row handoff refuses a shared hardlink before writing either source file',{skip:!mac},async t=>{
 const work=await realpath(await mkdtemp(join(tmpdir(),'pair-models-stage-unit-')));t.after(()=>rm(work,{recursive:true,force:true}))
 const u=join(work,'upstream'),row=join(u,'packages/bundle/web-app/cordis.patch.yml'),manifest=join(u,'packages/bundle/web-app/package.json'),shared=join(work,'untouched-source')
 for(const dir of [join(u,'apps/cli/src'),join(u,'apps/cli/lib'),join(u,'packages/bundle/web-app')])await mkdir(dir,{recursive:true})
 for(const [file,content] of [[join(u,'pnpm-workspace.yaml'),'fixture'],[join(u,'apps/cli/src/args.ts'),'fixture'],[join(u,'apps/cli/lib/bin.js'),'fixture'],[shared,'prior original'],[manifest,'prior manifest']])await writeFile(file,content)
 await link(shared,row)
 await assert.rejects(stageModelsNativeOwnerCandidate({upstream:u,work}),/ordinary single-link/)
 assert.equal(await readFile(shared,'utf8'),'prior original')
 assert.equal(await readFile(manifest,'utf8'),'prior manifest')
})
test('cold rollback requires verified full archive pair; no cross-platform or fake inventory admission',{skip:!mac},async t=>{
 const f=await fixture(t);await assert.rejects(rollbackModelsProfileCohort({...f.options,runNativeRemove:()=>{throw Error('must not run')}}),/full verified archive/)
 assert.throws(()=>verifyLockedModelsCohorts({prior:{},next:{},platform:'win32-x64'}),/not qualified/)
 assert.throws(()=>verifyLockedModelsCohorts({prior:{},next:{},platform:'darwin-arm64'}))
})
const realRoot=process.env.PAIR_MODELS_COHORT_FIXTURE
test('actual exact candidate catalogs and archives reject omitted/mixed lock; injected native add failure stays blocked',{skip:!mac||!realRoot},async t=>{
 const make=async kind=>{const d=join(realRoot,kind+'-catalog-fixture');return {runtimeRoot:d,outerManifest:JSON.parse(await readFile(join(d,'source-fixture-inventory.json')))}}
 const actual={prior:await make('prior'),next:await make('next'),platform:'darwin-arm64',fullArchives:true}
 const v=verifyLockedModelsCohorts(actual)
 assert.equal(v.next.packages.length,6);assert.equal(v.prior.packages.length,5)
 assert.throws(()=>verifyLockedModelsCohorts({...actual,next:actual.prior}),/invalid catalog/)
 const f=await fixture(t,{state:null,owner:false})
 const priorOriginalEditor={name:models,version:'0.4.0-rc.1',packageDir:join(realRoot,'prior-compatible-editor')}
 verifyCompatibleOriginalModelsEditor(priorOriginalEditor)
 assert.throws(()=>verifyCompatibleOriginalModelsEditor({...priorOriginalEditor,name:'wrong'}))
 const wrong=join(f.root,'wrong-editor')
 await mkdir(join(wrong,'lib'),{recursive:true})
 for(const rel of Object.keys(lock.originalCompatibleEditor.files)){
  const b=await readFile(join(priorOriginalEditor.packageDir,rel))
  await writeFile(join(wrong,rel),rel==='lib/client.js'?Buffer.concat([b,Buffer.from('\n')]):b)
 }
 const wrongOwner={...priorOriginalEditor,packageDir:wrong}
 assert.throws(()=>verifyCompatibleOriginalModelsEditor(wrongOwner),/incompatible original Models editor artifact/)
 const rollback=await fixture(t);let removes=0
 await assert.rejects(rollbackModelsProfileCohort({...rollback.options,verified:v,inspectHostEntries:()=>rows(models),inspectOriginalEditor:()=>wrongOwner,runNativeRemove:()=>{removes++;return {exitCode:0}}}),/incompatible original Models editor artifact/)
 assert.equal(removes,0)
 // Verified lock + actual pinned original artifact; callbacks here are
 // intentional test stand-ins. The stopped r3 native inspector separately
 // verifies actual resolver, native row and active profile closure.
 const rolled=await fixture(t,{state:'rolled-back',owner:false})
 let reads=0
 const legacy={...rolled.options,inspectHostEntries:()=>rows(models),inspectOriginalEditor:()=>{reads++;return priorOriginalEditor},qualifySelected:async(row,owner,options)=>{assert.equal(options.full,true);return fact(row)}}
 await assertLegacySeedModelsCompatibility({profileDir:rolled.profile,verified:v.prior,observe:async()=>true,legacyModelsRollback:legacy})
 assert.equal(reads,1)
 // Current optional removal after rollback is legal; requalify actual
 // selected owners instead of trusting a mutable snapshot/reinstalling.
 const m=JSON.parse(await readFile(join(rolled.profile,'package.json')))
 delete m.dependencies['@pair/meeting-notes'];m.dsh.profile.bundles=m.dsh.profile.bundles.filter(n=>n!=='@pair/meeting-notes')
 await writeFile(join(rolled.profile,'package.json'),JSON.stringify(m))
 await assertLegacySeedModelsCompatibility({profileDir:rolled.profile,verified:v.prior,observe:async()=>true,legacyModelsRollback:legacy})
 assert.equal(reads,2)
 // Native owner mismatch and incompatible current original artifact reject.
 const wrongLegacy={...legacy,inspectOriginalEditor:()=>wrongOwner}
 await assert.rejects(verifyLegacyModelsRollback({...wrongLegacy,verified:v.prior}),/incompatible original Models editor artifact/)
 const wrongSelected={...legacy,inspectSelected:async target=>target===backend?{scope:'installation',version:lock.next.catalog.modelsPair.version,enabled:true,bundle:true}:legacy.inspectSelected(target)}
 await assert.rejects(verifyLegacyModelsRollback({...wrongSelected,verified:v.prior}),/actual native profile owner differs/)
 const retainedUi={...legacy,inspectSelected:async target=>target===ui?{scope:'profile',enabled:false}:legacy.inspectSelected(target)}
 await assert.rejects(verifyLegacyModelsRollback({...retainedUi,verified:v.prior}),/companion still has a native owner/)
 const wrongRow={...legacy,inspectHostEntries:()=>rows(ui)}
 await assert.rejects(verifyLegacyModelsRollback({...wrongRow,verified:v.prior}))
 assert.equal(rolled.calls(),0)

 const options={...f.options,verified:v,priorOriginalEditor,runNativeAdd:async()=>({exitCode:7})}
 await assert.rejects(transitionModelsProfileCohort(options),/native Models add failed/)
 assert.equal(JSON.parse(await readFile(join(f.profile,modelsSeedJournal))).state,'blocked')
 await assert.rejects(transitionModelsProfileCohort(options),/blocked Models cohort/)
})
