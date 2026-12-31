// Stopped native Models owner transition. Candidate platform lock is Mac
// source-host qualification only; the current sealed Windows v1 launcher is
// not a v2 product and cannot admit this candidate. Trusted launcher must
// hold existing stopped-profile lifecycle exclusion and verified manifests;
// never call this from a profile plugin, user RPC, or a running host.
import assert from 'node:assert/strict'
import {createHash} from 'node:crypto'
import {readFileSync,lstatSync,realpathSync,existsSync,mkdirSync,openSync,writeFileSync,fsyncSync,closeSync} from 'node:fs'
import {join,basename,dirname,isAbsolute} from 'node:path'
import {fileURLToPath} from 'node:url'
import {standardSeedOrder,modelsSeedOrder,standardSeedJournal,modelsSeedJournal,standardSeedProfileControl as io,checkedStandardSeedFullOwners,verifyStandardSeedArchives,verifyStandardSeedCatalog,stagePersistentSeedArchives} from './standard-profile-seeds.mjs'
const sha=b=>createHash('sha256').update(b).digest('hex')
const backend=standardSeedOrder[0],ui=modelsSeedOrder.at(-1),original='@deepseek-ai/dsh-client-ui-settings-models'
const lockBytes=readFileSync(fileURLToPath(new URL('./models-profile-cohort.lock.json',import.meta.url)))
const lock=JSON.parse(lockBytes),lockSha256=sha(lockBytes)
const required=new Set([backend,ui])
const fail=why=>{throw Error('PAIR Models cohort: '+why)}
const object=x=>x!==null&&typeof x==='object'&&!Array.isArray(x)
const present=path=>{try{lstatSync(path);return true}catch(error){if(error.code==='ENOENT')return false;throw error}}
function facts(row){const {name,version,archive,bytes,sha256,memberRoster,memberRosterSha256,memberCount}=row;return {name,version,archive,bytes,sha256,memberRoster,memberRosterSha256,memberCount}}
function checkExact(verified,which){
 const expected=lock[which],catalog=expected.catalog
 assert.equal(verified?.cohort,catalog.cohort,'wrong Models release cohort')
 assert.equal(verified.catalogSha256,expected.catalogSha256,'wrong sealed Models catalog')
 assert.deepEqual(verified.packages.map(facts),catalog.packages.map(facts),'mixed or changed Models cohort')
 if(which==='next'){
  assert.equal(verified.schema,2);assert.deepEqual(verified.modelsPair,catalog.modelsPair)
 }else assert(!verified.schema||verified.schema===1)
}
function checkPlatform(platform){
 if(lock.scope!=='A2d-native-source-candidate-only-not-published-release'||platform!==lock.platform)fail('exact platform-specific Models candidate is not qualified')
 assert.equal(lock.schema,1)
 const p=lock.prior.catalog,n=lock.next.catalog
 assert.deepEqual(p.packages.map(x=>x.name),standardSeedOrder)
 assert.deepEqual(n.packages.map(x=>x.name),modelsSeedOrder)
 assert.deepEqual(n.packages.slice(0,-1),p.packages,'only companion UI addition allowed')
 assert.equal(p.packages[0].version,n.modelsPair.version);assert.equal(n.modelsPair.version,n.packages.at(-1).version)
 assert.equal(p.packages[0].sha256,n.modelsPair.backendSha256)
 for(const x of [lock.prior,lock.next])assert.equal(sha(Buffer.from(JSON.stringify(x.catalog,null,2)+'\n')),x.catalogSha256)
}
// old/new outer manifests are the actual trusted verifier outputs in a
// future admitted product; in qualification they are explicit source
// fixtures. The locked catalog check never grants a runtime trust decision.
export function verifyLockedModelsCohorts({prior,next,platform,fullArchives=false}){
 checkPlatform(platform)
 assert.equal(platform,process.platform+'-'+process.arch,'native target required')
 const verify=fullArchives?verifyStandardSeedArchives:verifyStandardSeedCatalog
 const old=verify({...prior,platform,schema:1}),current=verify({...next,platform,schema:2})
 checkExact(old,'prior');checkExact(current,'next')
 return Object.freeze({prior:old,next:current,platform,fullArchives,lockSha256})
}
// Verify the actual native resolver-selected original-name alpha.17
// module bytes. Merely seeing the old stock module name and a matching
// backend version is not enough for rollback compatibility.
export function verifyCompatibleOriginalModelsEditor(selected){
 const expected=lock.originalCompatibleEditor
 assert.equal(selected?.name,expected.name);assert.equal(selected.version,expected.version)
 assert.equal(expected.pairedVersion,lock.next.catalog.modelsPair.version)
 const dir=io.physicalDirectory(selected.packageDir)
 assert.equal(dir,selected.packageDir)
 for(const [rel,pin] of Object.entries(expected.files)){
  const p=join(dir,rel)
  assert.equal(realpathSync(p),p);assert(lstatSync(p).isFile()&&!lstatSync(p).isSymbolicLink())
  assert.equal(sha(readFileSync(p)),pin,'incompatible original Models editor artifact')
 }
 return Object.freeze({name:expected.name,version:expected.version,pairedVersion:expected.pairedVersion,files:{...expected.files}})
}
function validate(verified,full=false){
 checkPlatform(verified?.platform)
 assert.equal(verified.platform,process.platform+'-'+process.arch)
 assert.equal(verified.lockSha256,lockSha256);checkExact(verified.prior,'prior');checkExact(verified.next,'next')
 if(full)assert(verified.fullArchives&&verified.next.packages.every(x=>isAbsolute(x.path??'')),'full verified archive closure required before native mutation')
}
// Call with native parsed *user* patches at both profile/global levels.
// ID-only volatile Config is preserved. A named/inserted/disabled owner row
// is review-required, including one ignored by native name-target matching.
export function assertCompatibleModelsUserPatches(patches){
 assert(Array.isArray(patches))
 const seen=new Set()
 function visit(value,topLevel=false,depth=0){
  if(!value||typeof value!=='object')return
  if(depth>64||seen.has(value))fail('unsupported Models patch shape; explicit review required')
  seen.add(value)
  if(Array.isArray(value)){for(const x of value)visit(x,topLevel,depth+1);return}
  if(value.id==='ui-settings-models'){
    if(!topLevel||Object.keys(value).some(k=>!['id','config'].includes(k))||
      (Object.hasOwn(value,'config')&&(!object(value.config)||Object.entries(value.config).some(([k,v])=>!['credentialOnboarding','welcomeNotice'].includes(k)||typeof v!=='boolean'))))
      fail('explicit Models owner override requires review')
  }
  if(typeof value.name==='string'&&[original,ui].some(n=>value.name===n||value.name.startsWith(n+'/')))fail('explicit Models module name requires review')
  for(const child of Object.values(value))visit(child,false,depth+1)
 }
 visit(patches,true)
}
export function assertNativeModelsRows(entries,mode){
 assert(Array.isArray(entries)&&['original-compatible','new-profile-ui'].includes(mode))
 const hits={models:[],backend:[]},seen=new Set()
 function visit(list,depth=0){
  if(depth>64||seen.has(list))fail('unsupported native Loader tree')
  seen.add(list)
  for(const row of list){
   if(!object(row))continue
   if(row.id==='ui-settings-models'||row.name===original||row.name===ui)hits.models.push(row)
   if(row.id==='llm-pi-ai'||row.name===backend+'/native-dsh')hits.backend.push(row)
   if(Array.isArray(row.config)&&(row.group||row.name==='cordis:group'||row.name==='@deepseek-ai/cordis-plugin-group'))visit(row.config,depth+1)
   if(Array.isArray(row.config?.plugins))visit(row.config.plugins,depth+1)
  }
 }
 visit(entries)
 const name=mode==='original-compatible'?original:ui
 assert.equal(hits.models.length,1,'native Models owner duplicated or missing')
 assert.equal(hits.backend.length,1,'native canonical owner duplicated or missing')
 assert.equal(hits.models[0].id,'ui-settings-models');assert.equal(hits.models[0].name,name)
 assert(hits.models[0].disabled===undefined||hits.models[0].disabled===false,'Models native row disabled')
 assert.equal(hits.backend[0].id,'llm-pi-ai');assert.equal(hits.backend[0].name,backend+'/native-dsh')
 assert(hits.backend[0].disabled===undefined||hits.backend[0].disabled===false,'canonical native row disabled')
 return Object.freeze({modelsOwner:name,backendOwner:backend+'/native-dsh',singleModelsRow:true})
}
function fullFact(row){return {name:row.name,version:row.version,archiveSha256:row.sha256,memberRosterSha256:row.memberRosterSha256}}
function checkNoUi(manifest){
 const facts=io.manifestFacts(manifest)
 if(facts.dependencies.has(ui)||facts.bundles.includes(ui))fail('existing or partial Models UI package requires explicit review')
}
// Package manager may alter only native dependency declarations and bundle
// order already checked by the existing profile-control helpers. Preserve all
// other manifest fields, including arbitrary user-owned metadata.
export function assertOtherManifestFieldsPreserved(before,after){
 const other=value=>{
  const m=structuredClone(value)
  for(const key of ['dependencies','optionalDependencies','devDependencies','peerDependencies'])delete m[key]
  delete m.dsh.profile.bundles
  return m
 }
 assert.deepEqual(other(after),other(before),'unrelated native profile manifest metadata changed')
}
function onlyRemoveUi(before,after){
 assert(before.dependencies.has(ui)&&before.bundles.filter(n=>n===ui).length===1)
 assert(!after.dependencies.has(ui)&&!after.bundles.includes(ui))
 assert.deepEqual(after.bundles,before.bundles.filter(n=>n!==ui),'unrelated bundle activation changed')
 assert.deepEqual([...after.dependencies].sort(),[...before.dependencies].filter(([n])=>n!==ui).sort(),'unrelated dependency changed')
}
async function prepare({profileRoot,profileDir,verified,observeWindowsPath,inspectSelected,qualifySelected,inspectUserPatches,inspectHostEntries}){
 validate(verified)
 assert.equal(io.physicalDirectory(profileRoot),profileRoot);assert.equal(io.physicalDirectory(profileDir),profileDir)
 assert.equal(profileDir,join(profileRoot,'profiles','web'))
 const observe=async(path,kind)=>{
  const st=lstatSync(path)
  if(realpathSync(path)!==path||st.isSymbolicLink()||(kind==='directory'?!st.isDirectory():!st.isFile()||st.nlink!==1))fail('nonphysical profile control metadata')
  if(typeof process.getuid==='function'&&st.uid!==process.getuid())fail('profile control owner differs')
  if(process.platform==='win32'&&(typeof observeWindowsPath!=='function'||await observeWindowsPath({profileRoot,path,kind,mode:'profile-meta'})!==true))fail('Windows private profile observation required')
 }
 for(const p of [profileRoot,dirname(profileDir),profileDir])await observe(p,'directory')
 if(typeof process.getuid==='function'&&(lstatSync(profileRoot).mode&0o077)!==0)fail('private profile root permissions differ')
 const controls={manifest:join(profileDir,'package.json'),lock:join(profileDir,'pnpm-lock.yaml'),prior:join(profileDir,standardSeedJournal),current:join(profileDir,modelsSeedJournal),webPatch:join(profileDir,'cordis.patch.yml'),globalPatch:join(profileRoot,'cordis.patch.yml')}
 for(const key of ['manifest','lock','prior','current','webPatch','globalPatch'])if(present(controls[key]))await observe(controls[key],'file')
 if([join(profileRoot,'.npmrc'),join(profileDir,'.npmrc')].some(present))fail('custom native package-manager config requires review')
 const readManifest=()=>io.readProfileManifest(controls.manifest)
 const readPrior=()=>io.readProfileManifest(controls.prior)
 const prior=readPrior()
 if(prior.schema!==1||prior.state!=='done'||prior.catalogSha256!==verified.prior.catalogSha256||prior.cohort!==verified.prior.cohort)fail('incompatible or incomplete prior five-package journal')
 checkedStandardSeedFullOwners(verified.prior,prior.fullOwners)
 const beforePrior=io.optionalFileHash(controls.prior)
 assert(beforePrior)
 for(const cb of [inspectSelected,qualifySelected,inspectUserPatches,inspectHostEntries])assert.equal(typeof cb,'function','actual native stopped inspector required')
 async function patches(mode){
  for(const key of ['webPatch','globalPatch'])if(present(controls[key])){
   await observe(controls[key],'file');if(lstatSync(controls[key]).size>1024*1024)fail('profile patch review required')
  }
  const before=[io.optionalFileHash(controls.webPatch),io.optionalFileHash(controls.globalPatch)]
  const parsed=await inspectUserPatches({webPatch:controls.webPatch,globalPatch:controls.globalPatch})
  assertCompatibleModelsUserPatches(parsed)
  assert.deepEqual([io.optionalFileHash(controls.webPatch),io.optionalFileHash(controls.globalPatch)],before,'profile patch changed during native review')
  return assertNativeModelsRows(await inspectHostEntries(),mode)
 }
 const hashes=()=>({manifest:io.optionalFileHash(controls.manifest),lock:io.optionalFileHash(controls.lock),webPatch:io.optionalFileHash(controls.webPatch),globalPatch:io.optionalFileHash(controls.globalPatch),prior:io.optionalFileHash(controls.prior)})
 const stable=before=>{const now=hashes();for(const k of ['webPatch','globalPatch','prior'])assert.equal(now[k],before[k],'profile settings changed during stopped transition')}
 async function ownerProof(cohort,{full,priorFull=[]}){
  const actual=io.manifestFacts(readManifest()),out=[],existing=new Set(priorFull.map(x=>x.name))
  for(const row of cohort.packages){
   const dep=actual.dependencies.has(row.name),enabled=actual.bundles.includes(row.name)
   if(actual.bundles.filter(n=>n===row.name).length>1)fail('duplicate native bundle selection')
   if(!dep&&enabled)fail('bundle selection lacks native dependency')
   const selected=await inspectSelected(row.name)
   if(!dep){
    if(selected||required.has(row.name))fail('required or unexpected selected package owner')
    continue
   }
   if(!selected||selected.scope!=='profile'||selected.enabled!==enabled)fail('actual native profile owner differs')
   if(!enabled){
    if(required.has(row.name))fail('required Models owner disabled')
    continue // deliberately disabled optional remains untouched
   }
   if(selected.bundle!==true||selected.version!==row.version)fail('active native bundle version differs')
   const verifyFull=full||row.name===ui||['@pair/document-processing','@pair/kb-lite'].includes(row.name)||!existing.has(row.name)
   // Preserve existing Windows full qualification requirement for a managed
   // bin owner whose full receipt is absent; no background repair.
   if(!full&&!existing.has(row.name)&&['@pair/llm-provider-canonical','@pair/skill-center'].includes(row.name))fail('managed bundle full version review required')
   const result=await qualifySelected(row,selected,{full:verifyFull})
   assert.deepEqual(result,fullFact(row),'native exact closure proof differs')
   out.push(result)
  }
  // Only exact verified current active rows qualify; a user-disabled or
  // removed optional package does not become selected through this method.
  return checkedStandardSeedFullOwners(cohort,out)
 }
 async function backup(name,before){
  const dir=join(profileDir,name);mkdirSync(dir,{mode:0o700});await observe(dir,'directory')
  for(const key of ['manifest','lock']){
   const p=controls[key],h=before[key]
   if(h===null){assert(!existsSync(p));continue}
   await observe(p,'file');const bytes=readFileSync(p);assert.equal(sha(bytes),h)
   const target=join(dir,basename(p)),fd=openSync(target,'wx',0o600)
   try{writeFileSync(fd,bytes);fsyncSync(fd)}finally{closeSync(fd)}
   await observe(target,'file');assert.equal(io.optionalFileHash(target),h)
  }
  // Deliberately no backup or copy of user YAML, key database or library.
 }
 const journalFields={schema:2,lockSha256,originalEditor:{name:lock.originalCompatibleEditor.name,version:lock.originalCompatibleEditor.version,pairedVersion:lock.originalCompatibleEditor.pairedVersion,files:lock.originalCompatibleEditor.files},priorCatalogSha256:verified.prior.catalogSha256,priorCohort:verified.prior.cohort,priorJournalSha256:beforePrior,catalogSha256:verified.next.catalogSha256,cohort:verified.next.cohort,modelsPair:verified.next.modelsPair}
 function current(){
  if(!present(controls.current))return null
  const j=io.readProfileManifest(controls.current)
  for(const [k,v] of Object.entries(journalFields))assert.deepEqual(j[k],v,'Models journal is not the exact prior/next cohort')
  return j
 }
 return {controls,readManifest,observe,patches,hashes,stable,ownerProof,backup,journalFields,current}
}
// A compatible v1 bootstrap may recognize a completed v2 rollback only
// against its independently pinned platform lock AND actual native owner
// evidence. The next rows below are locked receipt metadata, not selected
// package admission: actual current v1 owner closure is verified using the
// caller's already verified prior inventory. No journal value supplies a
// trusted pin or authorizes a package operation.
export async function verifyLegacyModelsRollback({profileDir,verified:prior,inspectSelected,qualifySelected,inspectUserPatches,inspectHostEntries,inspectOriginalEditor}){
 const platform=process.platform+'-'+process.arch
 checkPlatform(platform);checkExact(prior,'prior')
 const n=lock.next.catalog
 const next=Object.freeze({schema:2,cohort:n.cohort,catalogSha256:lock.next.catalogSha256,packages:n.packages,modelsPair:n.modelsPair})
 const verified=Object.freeze({prior,next,platform,fullArchives:false,lockSha256})
 const p=await prepare({profileRoot:dirname(dirname(profileDir)),profileDir,verified,inspectSelected,qualifySelected,inspectUserPatches,inspectHostEntries})
 const journalSha=io.optionalFileHash(p.controls.current),j=p.current()
 if(j?.state!=='rolled-back')fail('legacy compatible rollback is incomplete')
 const expected=p.journalFields.originalEditor
 // Compare each editor tuple to independently pinned artifact identity,
 // not to the other mutable journal objects.
 assert.deepEqual(j.priorEditor,expected,'prior compatible editor differs')
 assert.deepEqual(j.originalEditor,expected,'original compatible editor differs')
 assert.deepEqual(j.rollbackEditor,expected,'rollback compatible editor differs')
 const row=next.packages.at(-1)
 assert.deepEqual(j.requested,{name:row.name,version:row.version,sha256:row.sha256},'original companion request differs')
 checkedStandardSeedFullOwners(next,j.fullOwners)
 const rollbackOwners=checkedStandardSeedFullOwners(prior,j.rollbackOwners)
 const before=p.hashes()
 const pin=x=>typeof x==='string'&&/^[a-f0-9]{64}$/.test(x)
 for(const key of ['before','after','rollbackBefore','rollbackAfter']){
  const facts=j[key]
  if(!object(facts)||Object.keys(facts).sort().join('|')!=='globalPatch|lock|manifest|prior|webPatch'||
    !pin(facts.manifest)||!pin(facts.lock)||facts.prior!==before.prior||
    ![facts.globalPatch,facts.webPatch].every(x=>x===null||pin(x)))fail('rollback metadata receipt invalid')
 }
 checkNoUi(p.readManifest())
 // If manifest is still the one committed by the rollback, require
 // its entire active old-cohort proof set. Later deliberate optional
 // changes remain supported, but are requalified by the actual owner
 // check below; canonical + original compatible editor are never optional.
 if(j.rollbackAfter.manifest===before.manifest){
  const actual=io.manifestFacts(p.readManifest())
  const enabled=prior.packages.filter(r=>actual.bundles.includes(r.name)).map(r=>r.name).sort()
  assert.deepEqual(rollbackOwners.map(x=>x.name).sort(),enabled,'rollback owner proof set differs from recorded profile')
 }
 assert.equal(typeof inspectOriginalEditor,'function','actual native original editor resolver required for legacy boot')
 await p.patches('original-compatible')
 assert.deepEqual(verifyCompatibleOriginalModelsEditor(await inspectOriginalEditor()),expected,'actual original editor differs')
 assert.equal(await inspectSelected(ui),null,'inactive Models companion still has a native owner')
 // Actual profile owner resolution and full closure are independently
 // required. A mutable rollback receipt is not permission to reduce the
 // compatibility gate to a root-only check. Normal v1/no-v2 and v2 cold
 // boot paths are unchanged; this qualified legacy path never seeds.
 await p.ownerProof(prior,{full:true})
 p.stable(before)
 assert.equal(p.hashes().manifest,before.manifest,'native profile changed during legacy rollback proof')
 assert.equal(p.hashes().lock,before.lock,'native lock changed during legacy rollback proof')
 assert.equal(io.optionalFileHash(p.controls.current),journalSha,'Models rollback journal changed during verification')
 return Object.freeze({compatible:true,scope:'locked-native-legacy-rollback-proof'})
}
// Use once with the stopped new source/product runtime, after both exact
// old and new catalog verification. Cold boots call only the same function,
// with no full archive read or package mutation once the done marker exists.
export async function transitionModelsProfileCohort(options){
 const {verified,profileRoot,runNativeAdd,observeWindowsPath}=options
 const p=await prepare(options);const j=p.current()
 if(j){
  if(j.state!=='done')fail('interrupted, rolled back or blocked Models cohort; explicit repair/review required')
  const earlier=checkedStandardSeedFullOwners(verified.next,j.fullOwners)
  await p.patches('new-profile-ui')
  const current=await p.ownerProof(verified.next,{full:false,priorFull:earlier})
  return Object.freeze({action:'already-done',fullOwners:current})
 }
 validate(verified,true);checkNoUi(p.readManifest())
 const priorEditor=verifyCompatibleOriginalModelsEditor(options.priorOriginalEditor)
 await p.patches('new-profile-ui')
 await p.ownerProof(verified.prior,{full:true})
 const before=p.hashes(),manifestBefore=p.readManifest(),original=io.manifestFacts(manifestBefore),row=verified.next.packages.at(-1)
 assert.equal(typeof runNativeAdd,'function')
 const applying={...p.journalFields,state:'applying',priorEditor,before,requested:{name:row.name,version:row.version,sha256:row.sha256}}
 // Exclusive marker before any mutation. Old v1 journal remains immutable.
 io.writeJournal(p.controls.current,applying);await p.observe(p.controls.current,'file')
 try{
  await p.backup('pair-standard-seed-backup-v2',before)
  const staged=await stagePersistentSeedArchives({profileRoot,verified:{...verified.next,packages:[row]},observeWindowsPath})
  p.stable(before)
  const result=await runNativeAdd([staged.packages[0].path])
  if(result?.exitCode!==0)fail('native Models add failed; explicit repair required')
  await p.observe(p.controls.manifest,'file');await p.observe(p.controls.lock,'file')
  const manifestAfter=p.readManifest()
  io.factsEqualExceptAdd(original,io.manifestFacts(manifestAfter),[row]);assertOtherManifestFieldsPreserved(manifestBefore,manifestAfter)
  await p.patches('new-profile-ui')
  const fullOwners=await p.ownerProof(verified.next,{full:true});p.stable(before)
  io.replaceJournal(p.controls.current,{...applying,state:'done',fullOwners,after:p.hashes()})
  await p.observe(p.controls.current,'file')
  return Object.freeze({action:'migrated',fullOwners})
 }catch(error){try{io.replaceJournal(p.controls.current,{...applying,state:'blocked'})}catch{}throw error}
}
// Explicit stopped rollback only after the launcher has selected the proven
// compatible original-name alpha.17 host/editor, not an arbitrary old runtime.
// No automatic rollback or restore of previous settings/credential/profile data.
export async function rollbackModelsProfileCohort(options){
 const {verified,runNativeRemove}=options
 validate(verified,true)
 const p=await prepare(options),j=p.current()
 if(j?.state!=='done')fail('only a complete admitted Models migration can roll back')
 checkedStandardSeedFullOwners(verified.next,j.fullOwners)
 await p.patches('original-compatible')
 assert.equal(typeof options.inspectOriginalEditor,'function','actual native original editor resolver required for rollback')
 const rollbackEditor=verifyCompatibleOriginalModelsEditor(await options.inspectOriginalEditor())
 await p.ownerProof(verified.next,{full:true})
 const before=p.hashes(),manifestBefore=p.readManifest(),original=io.manifestFacts(manifestBefore)
 assert.equal(typeof runNativeRemove,'function')
 const rolling={...j,state:'rolling-back',rollbackBefore:before}
 io.replaceJournal(p.controls.current,rolling);await p.observe(p.controls.current,'file')
 try{
  await p.backup('pair-standard-seed-rollback-backup-v2',before)
  const result=await runNativeRemove(ui)
  if(result?.exitCode!==0)fail('native Models rollback remove failed')
  await p.observe(p.controls.manifest,'file');await p.observe(p.controls.lock,'file')
  const manifestAfter=p.readManifest()
  onlyRemoveUi(original,io.manifestFacts(manifestAfter));assertOtherManifestFieldsPreserved(manifestBefore,manifestAfter);checkNoUi(manifestAfter)
  assert.equal(await options.inspectSelected(ui),null,'inactive Models package still selected')
  await p.patches('original-compatible')
  assert.deepEqual(verifyCompatibleOriginalModelsEditor(await options.inspectOriginalEditor()),rollbackEditor,'compatible original editor changed during rollback')
  const fullOwners=await p.ownerProof(verified.prior,{full:true});p.stable(before)
  io.replaceJournal(p.controls.current,{...rolling,state:'rolled-back',rollbackEditor,rollbackOwners:fullOwners,rollbackAfter:p.hashes()})
  await p.observe(p.controls.current,'file')
  return Object.freeze({action:'rolled-back',fullOwners})
 }catch(error){try{io.replaceJournal(p.controls.current,{...rolling,state:'blocked'})}catch{}throw error}
}
