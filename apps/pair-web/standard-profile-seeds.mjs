// Proposed RC3 host-side migration contract. Not called by a production launcher yet.
// Only the verified, stopped host may supply its actual sealed manifest and native
// package-manager adapter. This file does not install packages or grant privileges itself.
import assert from 'node:assert/strict'
import { createHash } from 'node:crypto'
import { closeSync, existsSync, fsyncSync, lstatSync, openSync, readFileSync, realpathSync, renameSync, writeFileSync } from 'node:fs'
import { isAbsolute, join, basename } from 'node:path'
import { mkdir } from 'node:fs/promises'
import { readStandardArchiveMemberRoster, standardArchiveMemberRosterBytes } from './standard-archive-roster.mjs'

export const standardSeedOrder = Object.freeze([
  '@pair/llm-provider-canonical', '@pair/document-processing', '@pair/kb-lite',
  '@pair/meeting-notes', '@pair/skill-center',
])
export const modelsSeedOrder = Object.freeze([...standardSeedOrder, '@pair/llm-provider-models-ui'])
export const modelsSeedJournal = 'pair-standard-seeds-v2.json'
export const standardSeedJournal = 'pair-standard-seeds-v1.json'
export const standardSeedBackup = 'pair-standard-seed-backup-v1'
const dependencyFields = ['dependencies', 'optionalDependencies', 'devDependencies', 'peerDependencies']
const sha = bytes => createHash('sha256').update(bytes).digest('hex')
const own = (obj, key) => Object.hasOwn(obj, key)
const fail = message => { throw new Error('PAIR standard seeds: ' + message) }
const object = value => value !== null && typeof value === 'object' && !Array.isArray(value)
const fileInfo = path => {
  const st = lstatSync(path)
  if (!st.isFile() || st.isSymbolicLink() || st.nlink !== 1) fail('expected ordinary single-link file')
  return st
}
const physicalDirectory = path => {
  if (!isAbsolute(path)) fail('absolute directory required')
  const canonical = realpathSync(path)
  if (!lstatSync(canonical).isDirectory()) fail('expected directory')
  return canonical
}
function localFile(root, rel) {
  if (typeof rel !== 'string' || !/^[A-Za-z0-9_.-]+(?:\/[A-Za-z0-9_.-]+)*$/.test(rel) || rel.split('/').some(x => x === '.' || x === '..')) fail('invalid manifest path')
  let path = root
  const parts = rel.split('/')
  for (const [index, part] of parts.entries()) {
    path = join(path, part)
    const stat = lstatSync(path)
    if (stat.isSymbolicLink() || (index < parts.length-1 && !stat.isDirectory())) fail('seed path is not physical')
  }
  fileInfo(path)
  if (realpathSync(path) !== path) fail('seed path escaped runtime')
  return path
}
function parseJson(bytes) {
  const value = JSON.parse(bytes.toString('utf8'))
  if (!object(value)) fail('expected JSON object')
  return value
}
function readSealedFile(root, outerManifest, rel) {
  const row = outerManifest?.files?.[rel]
  if (!row || !Number.isSafeInteger(row.size) || row.size < 0 || !/^[a-f0-9]{64}$/.test(row.sha256)) fail('missing verified inventory entry')
  const path = localFile(root, rel)
  if (fileInfo(path).size !== row.size) fail('sealed size differs')
  const bytes = readFileSync(path)
  if (bytes.length !== row.size || sha(bytes) !== row.sha256) fail('sealed SHA-256 differs')
  return { path, bytes, sha256: row.sha256 }
}
function checkedRows(catalog, platform, schema) {
  if (![1,2].includes(schema)) fail('unsupported seed schema')
  const order=schema===2?modelsSeedOrder:standardSeedOrder
  if (catalog.schema !== schema || typeof catalog.cohort !== 'string' || !/^[a-z0-9.-]{1,80}$/.test(catalog.cohort) || !Array.isArray(catalog.packages)) fail('invalid catalog')
  const rows = order.map(name => {
    const found = catalog.packages.filter(row => row?.name === name && Array.isArray(row.platforms) && row.platforms.includes(platform))
    if (found.length !== 1) fail('missing or ambiguous platform-qualified package: ' + name)
    const row = found[0]
    if (typeof row.version !== 'string' || !/^\d+\.\d+\.\d+(?:-[A-Za-z0-9.-]+)?$/.test(row.version)) fail('exact version required')
    if (typeof row.archive !== 'string' || !row.archive.startsWith('pair-standard-seeds/') || !row.archive.endsWith('.tgz') || !/^[a-f0-9]{64}$/.test(row.sha256) || !Number.isSafeInteger(row.bytes) || row.bytes <= 0) fail('invalid archive record')
    if (typeof row.memberRoster !== 'string' || !row.memberRoster.startsWith('pair-standard-seeds/') || !row.memberRoster.endsWith('.members.json') ||
        !/^[a-f0-9]{64}$/.test(row.memberRosterSha256) || !Number.isSafeInteger(row.memberCount) || row.memberCount<1) fail('invalid member roster record')
    return row
  })
  if (catalog.packages.some(row => !order.includes(row?.name) || !Array.isArray(row.platforms) || row.platforms.length === 0 || row.platforms.some(p => !['darwin-arm64','win32-x64'].includes(p)))) fail('unknown seed package or platform')
  if (new Set(rows.map(row => row.archive)).size !== rows.length || new Set(rows.map(row=>row.memberRoster)).size!==rows.length) fail('archive or roster reused across package identities')
  if(schema===2){
    const p=catalog.modelsPair,b=rows[0],u=rows.at(-1)
    if(!object(p)||p.backend!==b.name||p.ui!==u.name||p.version!==b.version||u.version!==p.version||
      p.backendSha256!==b.sha256||p.uiSha256!==u.sha256||p.uiMemberCount!==u.memberCount||p.uiMemberRosterSha256!==u.memberRosterSha256||
      !object(p.wireSha256)||!Object.values(p.wireSha256).every(x=>/^[a-f0-9]{64}$/.test(x))||
      Object.keys(p.wireSha256).sort().join('|')!=='azureSetup|providerAccount')fail('invalid exact Models companion pair')
  }
  return rows
}
// outerManifest must be the actual trusted launcher verifier's output, not data
// reconstructed from mutable profile files or user inputs. Catalog integrity
// alone is not Windows capability admission.
export function verifyStandardSeedCatalog({ runtimeRoot, outerManifest, catalogPath = 'pair-standard-seeds/catalog.json', platform = process.platform+'-'+process.arch, schema=1 }) {
  const root = physicalDirectory(runtimeRoot)
  const catalogFile = readSealedFile(root, outerManifest, catalogPath)
  const catalog = parseJson(catalogFile.bytes)
  const rows = checkedRows(catalog, platform, schema).map(row => {
    // Daily readiness needs sealed roster + actual selected owner; avoid
    // rereading every compressed archive at each launch. Seed/update/repair
    // additionally verifies full archive bytes and regenerates the roster.
    const archiveRecord=outerManifest?.files?.[row.archive]
    if(archiveRecord?.sha256!==row.sha256||archiveRecord?.size!==row.bytes)fail('catalog/archive inventory mismatch')
    const memberFile=readSealedFile(root,outerManifest,row.memberRoster)
    if(memberFile.sha256!==row.memberRosterSha256)fail('catalog/member roster digest differs')
    const roster=readStandardArchiveMemberRoster({rosterBytes:memberFile.bytes,expectedName:row.name,expectedVersion:row.version,
      expectedArchiveSha256:row.sha256,expectedRosterSha256:row.memberRosterSha256,expectedMemberCount:row.memberCount})
    return Object.freeze({name:row.name,version:row.version,archive:row.archive,bytes:row.bytes,sha256:row.sha256,
      memberRoster:row.memberRoster,memberRosterSha256:row.memberRosterSha256,memberCount:row.memberCount,roster})
  })
  return Object.freeze({cohort:catalog.cohort,catalogSha256:catalogFile.sha256,packages:Object.freeze(rows),...(schema===2?{schema:2,modelsPair:Object.freeze({...catalog.modelsPair,wireSha256:Object.freeze({...catalog.modelsPair.wireSha256})})}:{})})
}
export function verifyStandardSeedArchives(options) {
  const verified=verifyStandardSeedCatalog(options),root=physicalDirectory(options.runtimeRoot)
  const rows=verified.packages.map(row=>{
    const file=readSealedFile(root,options.outerManifest,row.archive)
    if(file.sha256!==row.sha256||file.bytes.length!==row.bytes)fail('catalog/archive mismatch')
    const rebuilt=standardArchiveMemberRosterBytes({archiveBytes:file.bytes,expectedName:row.name,expectedVersion:row.version,expectedArchiveSha256:row.sha256})
    if(sha(rebuilt)!==row.memberRosterSha256)fail('archive member roster differs')
    return Object.freeze({...row,path:file.path})
  })
  return Object.freeze({...verified,packages:Object.freeze(rows)})
}
// Only a stopped, verified host may call this. Store immutable exact archives
// under a stable user-home cache so pnpm's file: references survive replacement
// of a packaged runtime release. Never rewrite or delete an existing cache.
export async function stagePersistentSeedArchives({profileRoot,verified,observeWindowsPath}) {
  const root=physicalDirectory(profileRoot)
  if(root!==profileRoot || !verified?.packages?.every(row=>typeof row.path==='string'&&isAbsolute(row.path)))fail('verified archives and physical profile required')
  const observe=async(path,kind)=>{
    if(process.platform==='win32'&&(typeof observeWindowsPath!=='function'||await observeWindowsPath({profileRoot:root,path,kind})!==true))fail('Windows cache private storage unqualified')
  }
  await observe(root,'directory')
  async function ensureDir(path){
    try{await mkdir(path,{mode:0o700})}catch(error){if(error.code!=='EEXIST')throw error}
    const st=lstatSync(path)
    if(!st.isDirectory()||st.isSymbolicLink()||realpathSync(path)!==path)fail('private seed cache path not physical')
    if(typeof process.getuid==='function'&&(st.uid!==process.getuid()||(st.mode&0o077)!==0))fail('private seed cache permissions differ')
    await observe(path,'directory')
  }
  const cache=join(root,'pair-standard-archives');await ensureDir(cache)
  const rows=[]
  for(const row of verified.packages){
    if(!/^[a-f0-9]{64}$/.test(row.sha256)||!Number.isSafeInteger(row.bytes)||row.bytes<=0||!/^([A-Za-z0-9_.-]+)\.tgz$/.test(basename(row.archive)))fail('invalid verified cache record')
    const source=row.path
    if(realpathSync(source)!==source||fileInfo(source).size!==row.bytes)fail('verified archive source changed')
    const bytes=readFileSync(source)
    if(bytes.length!==row.bytes||sha(bytes)!==row.sha256)fail('verified archive source changed')
    const dir=join(cache,row.sha256);await ensureDir(dir)
    const path=join(dir,basename(row.archive))
    let fd
    try{fd=openSync(path,'wx',0o600)}catch(error){if(error.code!=='EEXIST')throw error}
    if(fd!==undefined){try{writeFileSync(fd,bytes);fsyncSync(fd)}finally{closeSync(fd)}}
    const stat=fileInfo(path)
    if(realpathSync(path)!==path||stat.size!==row.bytes||sha(readFileSync(path))!==row.sha256||
       (typeof process.getuid==='function'&&(stat.uid!==process.getuid()||(stat.mode&0o077)!==0)))fail('existing cached archive differs; explicit repair required')
    await observe(path,'file')
    rows.push(Object.freeze({...row,path}))
  }
  return Object.freeze({...verified,packages:Object.freeze(rows)})
}
function manifestFacts(manifest) {
  if (!object(manifest)) fail('initialized native profile manifest required')
  const dependencies = new Map()
  for (const key of dependencyFields) {
    const map = manifest[key] ?? {}
    if (!object(map)) fail('invalid dependency map')
    for (const [name, value] of Object.entries(map)) {
      if (typeof value !== 'string') fail('invalid dependency spec')
      if (!dependencies.has(name)) dependencies.set(name, [])
      dependencies.get(name).push([key,value])
    }
  }
  const bundles = manifest.dsh?.profile?.bundles
  if (!Array.isArray(bundles) || bundles.some(name => typeof name !== 'string')) fail('native initialized bundle list required')
  return { dependencies, bundles }
}
const canonicalFreshSeedKind='canonical-fresh-schema2'
const canonicalFreshBundles=Object.freeze(['@deepseek-ai/dsh-base','@deepseek-ai/dsh-web-app'])
const existsEntry=path=>{try{lstatSync(path);return true}catch(error){if(error.code==='ENOENT')return false;throw error}}
function assertCanonicalFreshJournal(verified,journal){
  if(!object(journal)||journal.schema!==2||journal.kind!==canonicalFreshSeedKind||journal.state!=='done'||
     journal.catalogSha256!==verified.catalogSha256||journal.cohort!==verified.cohort||
     JSON.stringify(journal.modelsPair)!==JSON.stringify(verified.modelsPair))
    fail('incomplete, migrated or different canonical seed transaction; explicit repair/review required')
  return checkedStandardSeedFullOwners(verified,journal.fullOwners)
}
/** Selected only by an already admitted explicit canonical schema-2 launcher.
 * Never treat old v1 or a historical v2 migration journal as a fresh seed. */
export function assertCanonicalFreshSeedCompatibility({profileDir,verified}){
  const root=physicalDirectory(profileDir)
  if(existsEntry(join(root,standardSeedJournal)))fail('prior five-package profile requires explicit migration review')
  const current=join(root,modelsSeedJournal)
  if(!existsEntry(current)){
    // A native add cannot be inferred from a pre-existing physical store.
    for(const name of ['pnpm-lock.yaml','node_modules','pair-standard-seed-backup-v2'])
      if(existsEntry(join(root,name)))fail('existing canonical seed control requires explicit repair/review')
    return null
  }
  const journal=readProfileManifest(current)
  assertCanonicalFreshJournal(verified,journal)
  return journal
}
export function planStandardProfileSeeds({ manifest, verified, journal, schema=1 }) {
  if(![1,2].includes(schema))fail('unsupported seed schema')
  if(schema===2){
    if(verified?.schema!==2||!verified.modelsPair||verified.packages?.map(row=>row.name).join('|')!==modelsSeedOrder.join('|'))fail('verified complete ordered canonical six required')
    if(journal!=null){
      assertCanonicalFreshJournal(verified,journal)
      return {action:'already-done',add:[],keep:[]}
    }
    const facts=manifestFacts(manifest)
    if(facts.dependencies.size!==0||JSON.stringify(facts.bundles)!==JSON.stringify(canonicalFreshBundles))fail('canonical first seed requires native fresh profile; explicit migration review required')
    if(!verified.packages.every(row=>isAbsolute(row.path??'')))fail('canonical first seed requires full verified archive bytes')
    return {action:'seed-once',add:[...verified.packages],keep:[]}
  }
  if (journal != null) {
    if (!object(journal) || journal.schema !== 1 || journal.state !== 'done') fail('incomplete or invalid previous seed transaction; repair required')
    // Persistent marker means no automatic reinstallation after deliberate uninstall,
    // even when the host or its embedded seed catalog changes in a future release.
    return { action:'already-done', add:[], keep:[] }
  }
  const facts = manifestFacts(manifest)
  if (!verified || !Array.isArray(verified.packages) || verified.packages.map(row=>row.name).join('|') !== standardSeedOrder.join('|')) fail('verified complete ordered seed cohort required')
  const add = [], keep = []
  for (const row of verified.packages) {
    if (facts.dependencies.has(row.name)) keep.push(row.name)
    else if (facts.bundles.includes(row.name)) fail('selected seed bundle lacks dependency; explicit repair required')
    else add.push(row)
  }
  return { action:'seed-once', add, keep }
}
function factsEqualExceptAdd(before, after, add) {
  for (const [name,specs] of before.dependencies) {
    if (JSON.stringify(after.dependencies.get(name)) !== JSON.stringify(specs)) fail('existing dependency changed')
  }
  const addedNames = add.map(row=>row.name)
  for (const name of after.dependencies.keys()) if (!before.dependencies.has(name) && !addedNames.includes(name)) fail('unexpected profile dependency')
  // Native manager appends bundles in its resulting package.json dependency
  // order (pnpm may sort keys). Preserve the exact old prefix, require the
  // exact new set once each, and require toolbox-before-KB when both are new.
  const appended=after.bundles.slice(before.bundles.length)
  if (JSON.stringify(after.bundles.slice(0,before.bundles.length)) !== JSON.stringify(before.bundles)
    || JSON.stringify([...appended].sort()) !== JSON.stringify([...addedNames].sort())
    || (addedNames.includes('@pair/document-processing') && addedNames.includes('@pair/kb-lite')
      && appended.indexOf('@pair/document-processing') > appended.indexOf('@pair/kb-lite'))) fail('existing bundle activation/order changed or missing seed')
  for (const row of add) if (!after.dependencies.has(row.name)) fail('seed dependency missing after native add')
}
const optionalFileHash = path => existsSync(path) ? (fileInfo(path), sha(readFileSync(path))) : null
function writeJournal(path, value, flags = 'wx') {
  const fd = openSync(path, flags, 0o600)
  try { writeFileSync(fd, JSON.stringify(value)+'\n'); fsyncSync(fd) } finally { closeSync(fd) }
}
function replaceJournal(path, value) {
  // On failure the old applying marker remains, which still blocks auto-retry.
  const next = path+'.next'
  writeJournal(next,value)
  renameSync(next,path)
}
function readProfileManifest(path) { fileInfo(path); return parseJson(readFileSync(path)) }
// A native RC3 product journal is not enough merely because it says done.
 // The transaction records full program-closure proof for every seed owner
 // it qualified before that state was committed. This is exact cohort proof,
 // never an admission for a future arbitrary version.
export function checkedStandardSeedFullOwners(verified,rows){
  const order=verified?.schema===2?modelsSeedOrder:standardSeedOrder
  if(!Array.isArray(rows)||rows.length>order.length)fail('full seed proof missing; explicit repair required')
  const seen=new Set(),result=[]
  for(const item of rows){
    const row=verified.packages.find(x=>x.name===item?.name)
    if(!row||seen.has(row.name)||Object.keys(item).sort().join('|')!=='archiveSha256|memberRosterSha256|name|version'||
       item.version!==row.version||item.archiveSha256!==row.sha256||item.memberRosterSha256!==row.memberRosterSha256)
      fail('full seed proof differs; explicit repair required')
    seen.add(row.name);result.push(Object.freeze({...item}))
  }
  if(!seen.has('@pair/llm-provider-canonical'))fail('canonical full seed proof missing; explicit repair required')
  if(verified?.schema===2&&!seen.has('@pair/llm-provider-models-ui'))fail('Models UI full seed proof missing; explicit repair required')
  return Object.freeze(result)
}
// Integration obligations: the trusted parent holds the same stopped-profile
// lifecycle exclusion as install/repair, initializes official profile via DSH,
// and uses its exact offline owned pnpm adapter. Native package manager must be
// proven to preserve explicitly disabled bundles; this helper never rewrites
// profile package.json, user YAML, or package lock to "repair" a changed state.
// A newer compatible v1 launcher must not silently start while a v2
// stopped migration is active, unfinished or blocked. Historical shipped
// v1 binaries do not know this journal: only the supported updated
// launcher/rollback workflow is qualified.
export async function assertLegacySeedModelsCompatibility({profileDir,verified,observe,legacyModelsRollback}){
  const root=physicalDirectory(profileDir),modelsJournalPath=join(root,modelsSeedJournal)
  try{lstatSync(modelsJournalPath)}catch(e){if(e.code==='ENOENT')return;throw e}
  // No rollback marker means the old v1 path never imports the v2
  // candidate, needs a new lock, or invokes any native resolver callback.
  // Current Windows v1 seals do not include the Darwin v2 candidate:
  // explicit review, never try to read or execute an unsealed module.
  try {
    if(process.platform+'-'+process.arch!=='darwin-arm64'||!object(legacyModelsRollback))fail('qualified platform rollback proof unavailable')
    const legacyPath=join(root,standardSeedJournal),manifestPath=join(root,'package.json')
    for(const path of [modelsJournalPath,legacyPath,manifestPath]){
      await observe(path,'file');fileInfo(path)
    }
    const {inspectSelected,qualifySelected,inspectUserPatches,inspectHostEntries,inspectOriginalEditor}=legacyModelsRollback
    const {verifyLegacyModelsRollback}=await import('./models-profile-cohort.mjs')
    await verifyLegacyModelsRollback({profileDir:root,verified,inspectSelected,qualifySelected,inspectUserPatches,inspectHostEntries,inspectOriginalEditor})
  } catch {
    const e=Error('PAIR standard seeds: Models cohort transition or compatible rollback requires explicit review')
    e.code='PAIR_RC3_MODELS_COHORT_REVIEW_REQUIRED';throw e
  }
}
export async function transitionStandardProfileSeeds({ profileDir, verified, runNativeAdd, inspectSelected, observeWindowsPath, qualifyBeforeDone, legacyModelsRollback, schema=1 }) {
  const root = physicalDirectory(profileDir)
  const observe=async(path,kind)=>{
    if(process.platform==='win32'&&(typeof observeWindowsPath!=='function'||await observeWindowsPath({path,kind,mode:'profile-meta'})!==true))fail('Windows private profile metadata unqualified')
  }
  await observe(root,'directory')
  if(![1,2].includes(schema))fail('unsupported seed schema')
  const journalPath = join(root,schema===2?modelsSeedJournal:standardSeedJournal)
  const backupName=schema===2?'pair-standard-seed-backup-v2':standardSeedBackup
  const manifestPath = join(root,'package.json'), patchPath = join(root,'cordis.patch.yml'),lockPath=join(root,'pnpm-lock.yaml')
  for(const path of [manifestPath,journalPath,patchPath,lockPath])if(existsSync(path))await observe(path,'file')
  let journal
  if(schema===2){
    if(typeof qualifyBeforeDone!=='function')fail('canonical seed requires native full owner proof')
    journal=assertCanonicalFreshSeedCompatibility({profileDir:root,verified})
    if(journal)await observe(journalPath,'file')
  }else{
    journal=existsSync(journalPath)?readProfileManifest(journalPath):null
    await assertLegacySeedModelsCompatibility({profileDir:root,verified,observe,legacyModelsRollback})
  }
  const manifest = readProfileManifest(manifestPath)
  const plan = planStandardProfileSeeds({ manifest, verified, journal, schema })
  if (plan.action === 'already-done') {
    if(typeof qualifyBeforeDone==='function'){
      if(journal.catalogSha256!==verified.catalogSha256||journal.cohort!==verified.cohort)fail('seed cohort differs; explicit version review required')
      return {...plan,fullOwners:checkedStandardSeedFullOwners(verified,journal.fullOwners)}
    }
    return plan
  }
  const original = manifestFacts(manifest)
  const patchHash = optionalFileHash(patchPath)
  const applying = { schema,state:'applying',...(schema===2?{kind:canonicalFreshSeedKind,modelsPair:verified.modelsPair}:{}),cohort:verified.cohort,catalogSha256:verified.catalogSha256,
    beforeManifestSha256:optionalFileHash(manifestPath),beforePatchSha256:patchHash,beforeLockSha256:optionalFileHash(lockPath),backup:backupName,
    requested:plan.add.map(({name,version,sha256})=>({name,version,sha256})) }
  writeJournal(journalPath,applying) // exclusive: never run a second transition
  try {
    await observe(journalPath,'file')
    // Exact old package metadata is copied privately before native mutation.
    // This is a receipt for explicit repair, not an automatic rollback. Never
    // read/copy credential stores or user YAML values; only its hash is kept.
    const backup=join(root,backupName)
    await mkdir(backup,{mode:0o700})
    if(realpathSync(backup)!==backup||!lstatSync(backup).isDirectory()||lstatSync(backup).isSymbolicLink())fail('seed backup path differs')
    await observe(backup,'directory')
    for(const [source,digest] of [[manifestPath,applying.beforeManifestSha256],[lockPath,applying.beforeLockSha256]]){
      if(digest===null){if(existsSync(source))fail('profile metadata changed before backup');continue}
      await observe(source,'file')
      fileInfo(source);const bytes=readFileSync(source)
      if(sha(bytes)!==digest)fail('profile metadata changed before backup')
      const target=join(backup,basename(source));const fd=openSync(target,'wx',0o600)
      try{writeFileSync(fd,bytes);fsyncSync(fd)}finally{closeSync(fd)}
      if(realpathSync(target)!==target||optionalFileHash(target)!==digest)fail('seed metadata backup differs')
      await observe(target,'file')
    }
    if (plan.add.length) {
      if (typeof runNativeAdd !== 'function' || typeof inspectSelected !== 'function') fail('native package manager and actual selected-owner inspector required')
      const result = await runNativeAdd(plan.add.map(row=>row.path))
      if (result?.exitCode !== 0) fail('native add failed; repair required')
      await observe(manifestPath,'file');if(existsSync(lockPath))await observe(lockPath,'file')
      factsEqualExceptAdd(original,manifestFacts(readProfileManifest(manifestPath)),plan.add)
      for (const row of plan.add) {
        const actual = await inspectSelected(row.name)
        if (actual?.scope !== 'profile' || actual.version !== row.version || actual.bundle !== true || actual.enabled !== true) fail('actual native selected package is not the exact enabled profile owner')
      }
    }
    // Complete all host-required full owners (including those the manager
    // didn't add) while the journal is still applying. No failed/partial full
    // closure can become a future daily root-only proof.
    const fullOwners=typeof qualifyBeforeDone==='function'?checkedStandardSeedFullOwners(verified,await qualifyBeforeDone()):undefined
    if(existsSync(patchPath))await observe(patchPath,'file')
    if (optionalFileHash(patchPath) !== patchHash) fail('user patch changed during migration')
    replaceJournal(journalPath,{...applying,state:'done',...(fullOwners?{fullOwners}:{})})
    await observe(journalPath,'file')
    return fullOwners?{...plan,fullOwners}:plan
  } catch (error) {
    // Do not auto retry, restore over user changes, remove partial packages or
    // start the host. Repair must be separately acknowledged and requalified.
    try { replaceJournal(journalPath,{...applying,state:'blocked'}) } catch {}
    throw error
  }
}

// Pure source-layout transform; the RC3 builder must also remove the two alias
// destinations, fixed overlays, and old host receipt assertions in the SAME
// qualification change. This cannot alter a sealed runtime or active profile.
export const retiredFeatureOwnership = Object.freeze({
  installationDependencies:Object.freeze(['@pair/skill-center','@pair/meeting-notes']),
  aliases:Object.freeze(['@pair/skill-center','@pair/meeting-notes']),
  fixedLayers:Object.freeze(['10-engineering.patch.yml','20-meeting.patch.yml','35-document-processing.patch.yml','40-kb-lite.patch.yml']),
})
export function withoutRetiredFeatureDependencies(product) {
  if (!object(product) || !object(product.dependencies)) fail('invalid product manifest')
  const dependencies = {...product.dependencies}
  for (const name of retiredFeatureOwnership.installationDependencies) delete dependencies[name]
  return {...product,dependencies}
}

// Shared internal profile control for the reviewed stopped Models cohort.
export const standardSeedProfileControl=Object.freeze({physicalDirectory,fileInfo,manifestFacts,factsEqualExceptAdd,optionalFileHash,readProfileManifest,writeJournal,replaceJournal})

// Shared pure owner identity checks used by native composed profiles.
const backend=standardSeedOrder[0],ui=modelsSeedOrder.at(-1),original='@deepseek-ai/dsh-client-ui-settings-models'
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
