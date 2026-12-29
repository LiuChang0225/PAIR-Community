// Real DSH 0.4 rc1 offline package-manager + resolver smoke. Uses disposable
// isolated profiles, no host application launch or plugin execution, and
// never mutates the donor. Fixture receipt is NOT an RC3 product qualification.
import assert from 'node:assert/strict'
import { createHash } from 'node:crypto'
import { createRequire } from 'node:module'
import { copyFileSync, existsSync, mkdirSync, mkdtempSync, readFileSync, realpathSync, rmSync, writeFileSync, readdirSync } from 'node:fs'
import { execFileSync } from 'node:child_process'
import { tmpdir } from 'node:os'
import { dirname, join, relative, resolve } from 'node:path'
import { pathToFileURL } from 'node:url'
import { ownedPackageManager } from '../../apps/pair-web/owned-package-manager.mjs'
import { standardSeedOrder, verifyStandardSeedArchives, transitionStandardProfileSeeds, standardSeedJournal, stagePersistentSeedArchives } from '../../apps/pair-web/standard-profile-seeds.mjs'
import {standardArchiveMemberRosterBytes,verifyInstalledStandardPackage} from '../../apps/pair-web/standard-archive-roster.mjs'

const [donorInput,receiptInput,...archivePairs]=process.argv.slice(2)
assert.equal(archivePairs.length,10,'supply 5 exact archive-path/SHA-256 pairs in order')
const donor=realpathSync(donorInput), installAnchor=join(donor,'apps/cli/package.json')
const donorManifest=JSON.parse(readFileSync(installAnchor))
assert.equal(donorManifest.name,'@deepseek-ai/dsh')
assert.equal(donorManifest.version,'0.4.0-rc.1')
assert.equal(process.versions.node,'24.22.3')
for(const name of standardSeedOrder)assert(!Object.hasOwn(donorManifest.dependencies,name),'donor has installation-owned seed')
const root=realpathSync(mkdtempSync(join(tmpdir(),'pair-standard-seeds-native-')))
const read=p=>JSON.parse(readFileSync(p))
const sha=b=>createHash('sha256').update(b).digest('hex')
const require=createRequire(installAnchor), importNative=name=>import(pathToFileURL(require.resolve(name)).href)
const {initProfile,loadProfileDirectory,createRuntimeResolution,PluginPackages,writeProfileBundles}=await importNative('@deepseek-ai/dsh-app-boot')
const {PROFILE_TEMPLATES}=await importNative('@deepseek-ai/dsh-official-bundles')
const {runPluginCommand}=await importNative('@deepseek-ai/dsh-plugin-manager/operations')
const {Context}=await importNative('@deepseek-ai/cordis')
try {
  mkdirSync(join(root,'pair-standard-seeds'))
  for(const dir of ['home','tmp','store','cache'])mkdirSync(join(root,dir),{mode:0o700})
  const isolation={PATH:[dirname(process.execPath),'/usr/bin','/bin','/usr/sbin','/sbin'].join(':'),HOME:join(root,'home'),USERPROFILE:join(root,'home'),DSH_HOME:join(root,'home'),TMPDIR:join(root,'tmp'),XDG_CACHE_HOME:join(root,'cache'),XDG_CONFIG_HOME:join(root,'home','.config'),XDG_DATA_HOME:join(root,'home','.local','share'),npm_config_offline:'true',npm_config_ignore_scripts:'true',NO_COLOR:'1',DSH_TELEMETRY_DISABLED:'1',DSH_TELEMETRY_MODE:'DISABLED'}
  const manager=await ownedPackageManager({upstream:donor,node:process.execPath,environment:isolation})
  const inventory={files:{}}
  const packages=standardSeedOrder.map((name,i)=>{
    const input=resolve(archivePairs[2*i]),expected=archivePairs[2*i+1],archive='pair-standard-seeds/'+i+'.tgz',target=join(root,archive)
    assert.equal(sha(readFileSync(input)),expected,'exact archive hash')
    copyFileSync(input,target);const bytes=readFileSync(target)
    assert.equal(sha(bytes),expected)
    const pkg=JSON.parse(execFileSync('/usr/bin/tar',['-xOf',target,'package/package.json'],{maxBuffer:512*1024,encoding:'utf8'}))
    assert.equal(pkg.name,name);assert.ok(pkg.dsh?.bundle?.patch)
    inventory.files[archive]={size:bytes.length,sha256:expected}
    const memberRoster='pair-standard-seeds/'+i+'.members.json'
    const roster=standardArchiveMemberRosterBytes({archiveBytes:bytes,expectedName:name,expectedVersion:pkg.version,expectedArchiveSha256:expected})
    writeFileSync(join(root,memberRoster),roster);inventory.files[memberRoster]={size:roster.length,sha256:sha(roster)}
    return {name,version:pkg.version,archive,bytes:bytes.length,sha256:expected,platforms:['darwin-arm64'],memberRoster,memberRosterSha256:sha(roster),memberCount:JSON.parse(roster).memberCount}
  })
  const catalogPath='pair-standard-seeds/catalog.json', catalog=Buffer.from(JSON.stringify({schema:1,cohort:'native-source-fixture',packages}))
  writeFileSync(join(root,catalogPath),catalog);inventory.files[catalogPath]={size:catalog.length,sha256:sha(catalog)}
  const verified=verifyStandardSeedArchives({runtimeRoot:root,outerManifest:inventory,platform:'darwin-arm64'})
  const stages=[]
  async function scenario(name,{alreadyDisabled=false}={}){
    const home=join(root,name);mkdirSync(home,{mode:0o700});const profileDir=join(home,'profiles','web')
    initProfile(profileDir,PROFILE_TEMPLATES.web.bundles)
    const manifestPath=join(profileDir,'package.json'), patchPath=join(profileDir,'cordis.patch.yml')
    const packageOp=async(args)=>{
      const result=await runPluginCommand({profile:'web',dir:profileDir,home,cwd:root,installAnchor},
        [...args,...(args[0]==='add'?['--offline','--ignore-scripts']:[]),'--store-dir',join(root,'store')],
        {...manager,env:{...isolation,...manager.env,DSH_HOME:home},execution:'service',outputBytes:4096,idleTimeoutMs:60000,lookupTimeoutMs:20000,lockWaitMs:30000})
      if(result.exitCode!==0)console.error('native operation failed:',result.output.slice(-2000).replaceAll(root,'[fixture]'))
      return result
    }
    if(alreadyDisabled){
      const pre=packages.find(row=>row.name==='@pair/meeting-notes')
      assert.equal((await packageOp(['add',join(root,pre.archive)])).exitCode,0)
      const m=read(manifestPath)
      await writeProfileBundles(profileDir,m,m.dsh.profile.bundles.filter(n=>n!==pre.name))
    }
    const before=read(manifestPath),patchHash=sha(readFileSync(patchPath));let calls=0
    let context, resolution, profile
    const inspectSelected=async(name)=>{
      if(!context){
        profile=loadProfileDirectory('dsh',profileDir,installAnchor)
        resolution=await createRuntimeResolution({installAnchor,home,profile})
        context=new Context()
        await context.plugin(PluginPackages,{resolution})
      }
      const entries=resolution.entries.filter(e=>e.name===name)
      assert.ok(entries.every(e=>e.scope==='profile'),'installation entry shadows selected root')
      assert.ok(resolution.localPackageNames.includes(name),'profile-native root missing: '+name)
      const layer=profile.layers.find(l=>l.packageName===name),selected=context.pluginPackages.packageOf(name,pathToFileURL(manifestPath).href)
      assert.ok(selected,'actual lookup missing: '+name)
      const physical=realpathSync(join(profileDir,'node_modules',name))
      assert.equal(realpathSync(selected.dir),physical)
      if(layer)assert.equal(realpathSync(layer.packageDir),physical)
      assert.ok(!relative(join(profileDir,'node_modules'),physical).startsWith('..'))
      return {scope:'profile',version:selected.version,bundle:!!layer,enabled:read(manifestPath).dsh.profile.bundles.includes(name)}
    }
    try{
      const staged=await stagePersistentSeedArchives({profileRoot:home,verified})
      const start=performance.now(),run=()=>transitionStandardProfileSeeds({profileDir,verified:staged,
        runNativeAdd:async(paths)=>{calls++;return packageOp(['add',...paths])},inspectSelected})
      const result=await run()
      const installed=[],layoutFailures=[]
      const layout=(packageDir,rr)=>{
        const observed=new Set(),dirs=new Set(),extra=[],special=[]
        const walk=d=>{for(const e of readdirSync(d,{withFileTypes:true})){
          const path=join(d,e.name),rel=relative(packageDir,path)
          if(e.isDirectory()){dirs.add(rel);walk(path)}
          else if(e.isFile()){observed.add(rel);if(!Object.hasOwn(rr.roster.files,rel))extra.push(rel)}
          else special.push(rel)
        }}
        walk(packageDir)
        const expectedDirs=new Set();for(const rel of Object.keys(rr.roster.files)){let d=dirname(rel);while(d!=='.'){expectedDirs.add(d);d=dirname(d)}}
        const missing=Object.keys(rr.roster.files).filter(rel=>!observed.has(rel))
        const extraDirs=[...dirs].filter(rel=>!expectedDirs.has(rel))
        return {name:rr.name,missing:missing.length,extra:extra.length,extraDirs:extraDirs.length,special:special.length,missingExamples:missing.slice(0,5),extraExamples:extra.slice(0,10),extraDirExamples:extraDirs.slice(0,10),specialExamples:special.slice(0,10)}
      }
      for(const row of packages){
        const selected=await inspectSelected(row.name)
        assert.equal(selected.scope,'profile');assert.equal(selected.version,row.version)
        assert.equal(selected.enabled,!(alreadyDisabled&&row.name==='@pair/meeting-notes'))
        if(selected.enabled)assert.equal(selected.bundle,true)
        const rr=verified.packages.find(x=>x.name===row.name)
        const packageDir=realpathSync(join(profileDir,'node_modules',row.name))
        try {
          const checked=await verifyInstalledStandardPackage({profileDir,packageDir,roster:rr.roster,expectedName:rr.name,expectedVersion:rr.version,expectedArchiveSha256:rr.sha256})
          installed.push({name:row.name,version:selected.version,scope:selected.scope,enabled:selected.enabled,verifiedMembers:checked.memberCount,managedShims:checked.managedShims.map(row=>row.name)})
        }catch(error){const report=layout(packageDir,rr);layoutFailures.push(report);console.error('native archive layout mismatch',JSON.stringify(report));installed.push({name:row.name,version:selected.version,scope:selected.scope,enabled:selected.enabled,verifiedMembers:null})}
      }
      assert.equal(layoutFailures.length,0,'native installed package tree differs from exact archive')
      assert.equal(calls,1);assert.equal(read(join(profileDir,standardSeedJournal)).state,'done')
      assert.equal(sha(readFileSync(patchPath)),patchHash)
      const afterManifest=read(manifestPath)
      const appended=afterManifest.dsh.profile.bundles.slice(before.dsh.profile.bundles.length)
      for(const row of result.add)assert.ok(afterManifest.dependencies[row.name].includes('pair-standard-archives'),'archive dependency is not persistent cache')
      assert.ok(readFileSync(join(profileDir,'pair-standard-seed-backup-v1','package.json')))
      await context.fiber.dispose();context=undefined
      // Native explicit remove, no automatic reseed; stock host does not route
      // through canonical Provider. Real PAIR no-model/recovery remains a gate.
      assert.equal((await packageOp(['remove','@pair/llm-provider-canonical'])).exitCode,0)
      assert.equal((await run()).action,'already-done');assert.equal(calls,1)
      assert.equal(Object.hasOwn(read(manifestPath).dependencies,'@pair/llm-provider-canonical'),false)
      return {name,calledOnce:true,seeded:result.add.map(row=>row.name),preserved:result.keep,appended,installed,patchPreserved:true,persistentArchiveCache:true,privateMetadataBackup:true,canonicalExplicitRemovalNotReseeded:true,elapsedMs:Math.round(performance.now()-start)}
    }finally{if(context)await context.fiber.dispose()}
  }
  stages.push(await scenario('fresh'))
  stages.push(await scenario('existing-disabled',{alreadyDisabled:true}))
  const receipt={scope:'actual native DSH package-manager + resolver; isolated Mac profiles, archive installation only; no plugin activation, no RC3/Windows acceptance',hostVersion:donorManifest.version,node:process.versions.node,packageManager:'11.28.5',packages:packages.map(({name,version,bytes,sha256})=>({name,version,bytes,sha256})),stages}
  writeFileSync(resolve(receiptInput),JSON.stringify(receipt,null,2)+'\n')
  console.log(JSON.stringify(receipt,null,2))
}finally{rmSync(root,{recursive:true,force:true})}
