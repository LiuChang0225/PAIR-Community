import { test } from 'node:test'
import assert from 'node:assert/strict'
import { execFileSync } from 'node:child_process'
import {fileURLToPath} from 'node:url'
import { createHash } from 'node:crypto'
import { mkdtempSync, mkdirSync, readFileSync, realpathSync, rmSync, symlinkSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import {fixtureArchive} from './fixtures/standard-roster-tar.mjs'
import {standardArchiveMemberRosterBytes} from '../apps/pair-web/standard-archive-roster.mjs'
import { planStandardProfileSeeds, modelsSeedJournal, modelsSeedOrder, standardSeedJournal, standardSeedOrder, transitionStandardProfileSeeds, verifyStandardSeedArchives, withoutRetiredFeatureDependencies,stagePersistentSeedArchives } from '../apps/pair-web/standard-profile-seeds.mjs'
const sha=x=>createHash('sha256').update(x).digest('hex')
const write=(file,value)=>writeFileSync(file,JSON.stringify(value))
const read=file=>JSON.parse(readFileSync(file))
function fixture(t,schema=1) {
  const root=realpathSync(mkdtempSync(join(tmpdir(),'standard-seeds-')))
  t.after(()=>rmSync(root,{recursive:true,force:true}))
  mkdirSync(join(root,'pair-standard-seeds'))
  const outerManifest={files:{}}
  const record=(rel,bytes)=>{
    writeFileSync(join(root,rel),bytes)
    outerManifest.files[rel]={size:Buffer.byteLength(bytes),sha256:sha(bytes)}
  }
  const packages=(schema===2?modelsSeedOrder:standardSeedOrder).map((name,i)=>{
    const archive='pair-standard-seeds/'+i+'.tgz', contents=fixtureArchive(name),version='0.1.0'
    record(archive,contents)
    const memberRoster='pair-standard-seeds/'+i+'.members.json'
    const roster=standardArchiveMemberRosterBytes({archiveBytes:contents,expectedName:name,expectedVersion:version,expectedArchiveSha256:sha(contents)})
    record(memberRoster,roster)
    return {name,version,archive,sha256:sha(contents),bytes:contents.length,platforms:['darwin-arm64'],memberRoster,memberRosterSha256:sha(roster),memberCount:JSON.parse(roster).memberCount}
  })
  const catalogPath='pair-standard-seeds/catalog.json'
  const catalog={schema,cohort:'fixture',packages}
  if(schema===2){const b=packages[0],u=packages.at(-1);catalog.modelsPair={backend:b.name,ui:u.name,version:b.version,backendSha256:b.sha256,uiSha256:u.sha256,uiMemberCount:u.memberCount,uiMemberRosterSha256:u.memberRosterSha256,wireSha256:{azureSetup:sha('fixture-a'),providerAccount:sha('fixture-b')}}}
  record(catalogPath,Buffer.from(JSON.stringify(catalog)))
  const verify=()=>verifyStandardSeedArchives({runtimeRoot:root,outerManifest,platform:'darwin-arm64',schema})
  const verified=verify()
  const profileDir=join(root,'profile')
  mkdirSync(profileDir)
  const manifestPath=join(profileDir,'package.json'), patchPath=join(profileDir,'cordis.patch.yml'), journalPath=join(profileDir,schema===2?modelsSeedJournal:standardSeedJournal)
  const initial=schema===2?{name:'fixture-native-profile',dependencies:{},dsh:{profile:{bundles:['@deepseek-ai/dsh-base','@deepseek-ai/dsh-web-app']}}}:{name:'fixture-profile', dependencies:{'@pair/meeting-notes':'0.0.9','unrelated':'1.1.1'},dsh:{profile:{bundles:['stock','stock']}}}
  write(manifestPath,initial);writeFileSync(patchPath,'[]\n')
  let called=0
  const runNativeAdd=async(paths)=>{
    called++
    const add=verified.packages.filter(row=>paths.includes(row.path))
    const current=read(manifestPath)
    current.dependencies={...current.dependencies,...Object.fromEntries(add.map(row=>[row.name,'file:'+row.archive]))}
    current.dsh.profile.bundles.push(...add.map(row=>row.name))
    write(manifestPath,current)
    return {exitCode:0}
  }
  const inspectSelected=async(name)=>({scope:'profile',version:verified.packages.find(row=>row.name===name).version,bundle:true,enabled:true})
  const full=()=>verified.packages.map(x=>({name:x.name,version:x.version,archiveSha256:x.sha256,memberRosterSha256:x.memberRosterSha256}))
  const run=(overrides={})=>transitionStandardProfileSeeds({profileDir,verified,runNativeAdd,inspectSelected,schema,...(schema===2?{qualifyBeforeDone:async()=>full()}:{}),...overrides})
  return {root,outerManifest,catalog,record,catalogPath,verify,verified,initial,profileDir,manifestPath,patchPath,journalPath,run,runNativeAdd,inspectSelected,called:()=>called}
}
test('archives are ordered provider then toolchain then product features',t=>{
  const f=fixture(t);assert.deepEqual(f.verified.packages.map(r=>r.name),standardSeedOrder)
  assert.throws(()=>verifyStandardSeedArchives({runtimeRoot:f.root,outerManifest:f.outerManifest,platform:'win32-x64'}),/platform-qualified/)
})
test('sealed archive mutation rejected even if same size',t=>{
  const f=fixture(t);const row=f.verified.packages[0]
  writeFileSync(row.path,'x'.repeat(row.bytes));assert.throws(f.verify,/SHA-256 differs/)
})
test('catalog is sealed too; duplicate platform and unknown package rejected',t=>{
  const f=fixture(t)
  f.catalog.packages.push({...f.catalog.packages[0]})
  write(join(f.root,f.catalogPath),f.catalog);assert.throws(f.verify,/sealed (size|SHA-256) differs/)
  f.record(f.catalogPath,Buffer.from(JSON.stringify(f.catalog)));assert.throws(f.verify,/ambiguous/)
})
test('symlink archive rejected',t=>{
  const f=fixture(t), row=f.verified.packages[0], copy=join(f.root,'copy.tgz')
  writeFileSync(copy,readFileSync(row.path));rmSync(row.path);symlinkSync(copy,row.path)
  assert.throws(f.verify,/not physical/)
})
test('existing selected version and disabled bundle kept without YAML changes; uninstall not reseeded',async t=>{
  const f=fixture(t),result=await f.run()
  assert.equal(result.keep[0],'@pair/meeting-notes')
  assert.equal(result.add.some(r=>r.name==='@pair/meeting-notes'),false)
  assert.equal(f.called(),1);assert.equal(read(f.journalPath).state,'done')
  const m=read(f.manifestPath);assert.equal(m.dependencies['@pair/meeting-notes'],'0.0.9')
  assert.equal(m.dsh.profile.bundles.includes('@pair/meeting-notes'),false)
  assert.equal(readFileSync(f.patchPath,'utf8'),'[]\n')
  delete m.dependencies['@pair/kb-lite'];m.dsh.profile.bundles=m.dsh.profile.bundles.filter(n=>n!=='@pair/kb-lite');write(f.manifestPath,m)
  assert.equal((await f.run()).action,'already-done');assert.equal(f.called(),1)
})
test('interrupted, invalid or blocked marker does not rerun transaction',async t=>{
  const f=fixture(t);write(f.journalPath,{schema:1,state:'applying'})
  await assert.rejects(f.run(),/repair required/);assert.equal(f.called(),0)
})
test('native failure or partial mutation holds migration; no automatic retry',async t=>{
  const f=fixture(t)
  await assert.rejects(f.run({runNativeAdd:async(paths)=>{await f.runNativeAdd(paths);return {exitCode:1}}}),/native add failed/)
  assert.equal(read(f.journalPath).state,'blocked')
  await assert.rejects(f.run(),/repair required/);assert.equal(f.called(),1)
})
test('reject installation-first alias even when manifest seed installed',async t=>{
  const f=fixture(t)
  await assert.rejects(f.run({inspectSelected:async()=>({scope:'installation',version:'0.1.0',bundle:true,enabled:true})}),/actual native selected/)
  assert.equal(read(f.journalPath).state,'blocked')
})
test('reject native mutation of existing disabled/active selection',async t=>{
  const f=fixture(t)
  await assert.rejects(f.run({runNativeAdd:async(paths)=>{
    await f.runNativeAdd(paths);const m=read(f.manifestPath);m.dsh.profile.bundles.push('@pair/meeting-notes');write(f.manifestPath,m);return {exitCode:0}
  }}),/activation\/order/)
  assert.equal(read(f.journalPath).state,'blocked')
})
test('selected template without installed package requires explicit repair, not guessed version',t=>{
  const f=fixture(t),m=structuredClone(f.initial);m.dsh.profile.bundles.push('@pair/kb-lite')
  assert.throws(()=>planStandardProfileSeeds({manifest:m,verified:f.verified}),/lacks dependency/)
})
test('only source product dependency retirement is planned, host-owned dependencies survive',()=>{
  const source={dependencies:{'@pair/brand':'a','@pair/workflow-history':'b','@pair/meeting-notes':'c','@pair/skill-center':'d','@pair/llm-provider':'e'}}
  const result=withoutRetiredFeatureDependencies(source)
  assert.deepEqual(result.dependencies,{'@pair/brand':'a','@pair/workflow-history':'b','@pair/llm-provider':'e'})
  assert.equal(source.dependencies['@pair/meeting-notes'],'c')
})

test('persistent exact archive cache survives runtime relocation and refuses corrupted cache',async t=>{
 const f=fixture(t),staged=await stagePersistentSeedArchives({profileRoot:f.profileDir,verified:f.verified})
 assert.ok(staged.packages.every(row=>row.path.startsWith(join(f.profileDir,'pair-standard-archives'))))
 assert.deepEqual(staged.packages.map(row=>sha(readFileSync(row.path))),f.verified.packages.map(row=>row.sha256))
 assert.deepEqual((await stagePersistentSeedArchives({profileRoot:f.profileDir,verified:f.verified})).packages.map(row=>row.path),staged.packages.map(row=>row.path))
 writeFileSync(staged.packages[0].path,'changed')
 await assert.rejects(stagePersistentSeedArchives({profileRoot:f.profileDir,verified:f.verified}),/cached archive differs/)
 assert.equal(readFileSync(staged.packages[0].path,'utf8'),'changed')
})
test('refuses linked persistent cache root and leaves external destination untouched',async t=>{
 const f=fixture(t),outside=join(f.root,'outside')
 mkdirSync(outside);symlinkSync(outside,join(f.profileDir,'pair-standard-archives'))
 await assert.rejects(stagePersistentSeedArchives({profileRoot:f.profileDir,verified:f.verified}),/cache path not physical/)
})
test('failed native mutation leaves exact pre-transaction private metadata backup; no YAML copied or rollback',async t=>{
 const f=fixture(t),before=readFileSync(f.manifestPath),lock=join(f.profileDir,'pnpm-lock.yaml')
 writeFileSync(lock,'lockfileVersion: 9\n')
 await assert.rejects(f.run({runNativeAdd:async(paths)=>{await f.runNativeAdd(paths);writeFileSync(lock,'mutated\n');return {exitCode:1}}}),/native add failed/)
 const backup=join(f.profileDir,'pair-standard-seed-backup-v1')
 assert.deepEqual(readFileSync(join(backup,'package.json')),before)
 assert.equal(readFileSync(join(backup,'pnpm-lock.yaml'),'utf8'),'lockfileVersion: 9\n')
 assert.throws(()=>readFileSync(join(backup,'cordis.patch.yml')),/ENOENT/)
 assert.equal(readFileSync(lock,'utf8'),'mutated\n')
 assert.equal(read(f.journalPath).state,'blocked')
 await assert.rejects(f.run(),/repair required/)
})

test('host full qualification is inside applying transaction; a retained-owner failure cannot authorize daily root-only',async t=>{
 const f=fixture(t)
 await assert.rejects(f.run({qualifyBeforeDone:async()=>{
  assert.equal(read(f.journalPath).state,'applying')
  throw Error('retained owner full program closure differs')
 }}),/retained owner/)
 assert.equal(read(f.journalPath).state,'blocked')
 await assert.rejects(f.run({qualifyBeforeDone:async()=>[]}),/repair required/)
 assert.equal(f.called(),1)
})
test('host stores exact full owner proof, reuses only the same verified cohort and rejects missing/tampered proof',async t=>{
 const f=fixture(t),owners=f.verified.packages.filter(r=>r.name!=='@pair/meeting-notes').map(r=>({name:r.name,version:r.version,archiveSha256:r.sha256,memberRosterSha256:r.memberRosterSha256}))
 let qualified=0
 const qualifyBeforeDone=async()=>{qualified++;assert.equal(read(f.journalPath).state,'applying');return owners}
 const first=await f.run({qualifyBeforeDone});assert.deepEqual(first.fullOwners,owners)
 const journal=read(f.journalPath);assert.equal(journal.state,'done');assert.deepEqual(journal.fullOwners,owners)
 const second=await f.run({qualifyBeforeDone});assert.deepEqual(second.fullOwners,owners);assert.equal(second.action,'already-done')
 assert.equal(qualified,1);assert.equal(f.called(),1)
 write(f.journalPath,{...journal,fullOwners:undefined})
 await assert.rejects(f.run({qualifyBeforeDone}),/full seed proof missing/)
 write(f.journalPath,{...journal,fullOwners:owners.map((row,i)=>i?row:{...row,archiveSha256:'0'.repeat(64)})})
 await assert.rejects(f.run({qualifyBeforeDone}),/full seed proof differs/)
 write(f.journalPath,{...journal,catalogSha256:'0'.repeat(64)})
 await assert.rejects(f.run({qualifyBeforeDone}),/cohort differs/)
 assert.equal(qualified,1);assert.equal(f.called(),1)
})

test('canonical six uses new journal and original once-only seed transaction',async t=>{
 const f=fixture(t,2)
 assert.deepEqual(f.verified.packages.map(x=>x.name),modelsSeedOrder)
 const result=await f.run()
 assert.equal(result.action,'seed-once');assert.equal(f.called(),1)
 const journal=read(f.journalPath)
 assert.equal(journal.schema,2);assert.equal(journal.kind,'canonical-fresh-schema2');assert.equal(journal.state,'done')
 assert.deepEqual(journal.modelsPair,f.catalog.modelsPair)
 assert.equal(journal.fullOwners.length,6)
 assert.throws(()=>read(join(f.profileDir,standardSeedJournal)),/ENOENT/)
 assert.equal((await f.run()).action,'already-done');assert.equal(f.called(),1)
})
test('canonical fresh refuses an old or interrupted seed and pre-existing store without mutation',async t=>{
 for(const kind of ['legacy','old-v2','interrupted','store','dependency']){
  const f=fixture(t,2)
  if(kind==='legacy')write(join(f.profileDir,standardSeedJournal),{schema:1,state:'done'})
  if(kind==='old-v2')write(f.journalPath,{schema:2,state:'done'})
  if(kind==='interrupted')write(f.journalPath,{schema:2,kind:'canonical-fresh-schema2',state:'applying'})
  if(kind==='store')mkdirSync(join(f.profileDir,'node_modules'))
  if(kind==='dependency')write(f.manifestPath,{...f.initial,dependencies:{other:'1.0.0'}})
  await assert.rejects(f.run(),/review/);assert.equal(f.called(),0)
 }
})
test('canonical native seed requires both Models owners before durable done',async t=>{
 const f=fixture(t,2)
 await assert.rejects(f.run({qualifyBeforeDone:async()=>f.verified.packages.slice(0,-1).map(x=>({name:x.name,version:x.version,archiveSha256:x.sha256,memberRosterSha256:x.memberRosterSha256}))}),/full seed proof/)
 assert.equal(read(f.journalPath).state,'blocked')
 assert.equal(f.called(),1)
})

test('actual fresh transaction controls match the native observer closed path policy in both schemas',async t=>{
 const python=process.env.PAIR_RC3_PACK_PYTHON??(process.platform==='win32'?'python':'python3')
 const policy=fileURLToPath(new URL('../qualification/windows-rc3/canonical-standard-observer-policy.test.py',import.meta.url))
 for(const schema of [1,2]){
  const f=fixture(t,schema)
  await f.run({runNativeAdd:async paths=>{
   const journal=read(f.journalPath)
   assert.equal(journal.state,'applying');assert.equal(journal.schema,schema)
   const controls=[schema===2?modelsSeedJournal:standardSeedJournal,journal.backup,journal.backup+'/package.json']
   assert.equal(sha(readFileSync(join(f.profileDir,journal.backup,'package.json'))),journal.beforeManifestSha256)
   execFileSync(python,['-B',policy,JSON.stringify(controls)],{stdio:'pipe'})
   return f.runNativeAdd(paths)
  }})
  assert.equal(f.called(),1);assert.equal(read(f.journalPath).state,'done')
 }
 execFileSync(python,['-B',policy],{stdio:'pipe'})
})
