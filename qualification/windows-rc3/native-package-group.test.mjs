/** Local actual native manager qualification. No Carrier authority, real
 * profile, installation eligibility or network. Requires an existing reviewed
 * compiled upstream dependency donor and a disposable physical scratch root.
 * Invoke Node 24.22.3 with --experimental-transform-types --test. */
import assert from 'node:assert/strict'
import {test} from 'node:test'
import {createHash} from 'node:crypto'
import {copyFileSync,mkdirSync,mkdtempSync,readFileSync,realpathSync,readdirSync,lstatSync,rmSync,symlinkSync,writeFileSync} from 'node:fs'
import {join} from 'node:path'
import {createRequire} from 'node:module'
import {fileURLToPath,pathToFileURL} from 'node:url'
import {fixtureArchive} from '../../tests/fixtures/standard-roster-tar.mjs'
const source=realpathSync(fileURLToPath(new URL('../../',import.meta.url))),donorInput=process.env.PAIR_NATIVE_GROUP_UPSTREAM,scratchInput=process.env.PAIR_NATIVE_GROUP_SCRATCH
const sha=b=>createHash('sha256').update(b).digest('hex')
test('native exact package group succeeds once, rejects and restores complete prior group; unknown failures do not certify restoration',
 {skip:!donorInput||!scratchInput,timeout:120000},async t=>{
  assert.equal(process.versions.node,'24.22.3')
  assert.equal(process.platform,'darwin');assert.equal(process.arch,'arm64')
  const donor=realpathSync(donorInput),scratch=realpathSync(scratchInput);assert.notEqual(donor,scratch)
  const root=mkdtempSync(join(scratch,'package-group-'))
  t.after(()=>rmSync(root,{recursive:true,force:true}))
  const manager=join(root,'manager'),src=join(manager,'src'),profile=join(root,'profile'),home=join(root,'home'),store=join(root,'store'),tmp=join(root,'tmp')
  for(const path of [manager,src,profile,home,store,tmp])mkdirSync(path)
  // Exact maintained operations source and original pinned relative helpers;
  // use reviewed compiled dependencies read-only, never edit the donor.
  const maintained=join(source,'packages/host-integration/canonical-native-sources')
  copyFileSync(join(maintained,'src/packages/boot/plugin-manager/src/operations.ts'),join(src,'operations.ts'))
  for(const name of ['install-spec.ts','run-tree.ts','failure.ts','types.ts']){
   const original=join(source,'vendor/dsh/packages/boot/plugin-manager/src',name)
   assert.equal(sha(readFileSync(join(donor,'packages/boot/plugin-manager/src',name))),sha(readFileSync(original)))
   copyFileSync(original,join(src,name))
  }
  writeFileSync(join(manager,'package.json'),'{"type":"module"}\n')
  symlinkSync(join(donor,'packages/boot/plugin-manager/node_modules'),join(manager,'node_modules'),'dir')
  const {runProfilePnpm}=await import(pathToFileURL(join(src,'operations.ts')).href)
  const anchor=join(donor,'apps/cli/package.json'),req=createRequire(anchor),load=name=>import(pathToFileURL(req.resolve(name)).href)
  const {withFileLock}=await load('@deepseek-ai/dsh-atomic-write'),{initProfile}=await load('@deepseek-ai/dsh-app-boot')
  initProfile(profile,[])
  const ids=['@pair/fixture-a','@pair/fixture-b','@pair/fixture-unchanged'],path=(id,v)=>join(root,id.slice(6)+'-'+v+'.tgz')
  for(const id of ids)for(const v of ['1.0.0','1.0.1'])writeFileSync(path(id,v),fixtureArchive(id,v,[{name:'package/fixture.txt',data:id+' '+v}]),{flag:'wx'})
  const data=join(root,'synthetic-data.json');writeFileSync(data,'{"retained":true}')
  const manifest=join(profile,'package.json'),context={profile:'web',dir:profile,home,cwd:root,installAnchor:anchor}
  const options={command:process.execPath,args:[join(donor,'node_modules/pnpm/bin/pnpm.cjs')],
   env:{HOME:home,DSH_HOME:home,TMPDIR:tmp,npm_config_offline:'true',npm_config_ignore_scripts:'true',npm_config_manage_package_manager_versions:'false',npm_config_store_dir:store},
   execution:'service',outputBytes:8192,idleTimeoutMs:30000,lookupTimeoutMs:10000,lockWaitMs:1000,activateNewBundles:false}
  const run=(archives,expected,extra={})=>withFileLock(manifest,()=>runProfilePnpm(context,['add',...archives,'--offline','--ignore-scripts'],{...options,...expected!==undefined?{expected}:{},...extra}),{waitMs:1000})
  const tree=(dir,prefix='')=>readdirSync(dir).sort().flatMap(name=>{const p=join(dir,name),s=lstatSync(p),rel=prefix+name;assert(!s.isSymbolicLink());return s.isDirectory()?tree(p,rel+'/'):[[rel,s.mode&511,s.size,sha(readFileSync(p))]]})
  const snapshot=()=>({manifest:sha(readFileSync(manifest)),lock:sha(readFileSync(join(profile,'pnpm-lock.yaml'))),data:sha(readFileSync(data)),
   packages:ids.map(id=>({id,version:JSON.parse(readFileSync(join(profile,'node_modules',id,'package.json'))).version,tree:tree(join(profile,'node_modules',id))}))})
  assert.equal((await run(ids.map(id=>path(id,'1.0.0')))).exitCode,0)
  const prior=snapshot(),group=ids.slice(0,2),targets=group.map(id=>path(id,'1.0.1')),expected=group.map(name=>({name,version:'1.0.1'}))
  for(const invalid of [[],[expected[0],expected[0]]])await assert.rejects(run(targets,invalid),/Invalid expected package/)
  assert.deepEqual(snapshot(),prior)
  const exactRestore=async(result,before)=>{assert.notEqual(result.exitCode,0);assert.equal(result.unmet,'unexpected-package');assert(result.output.includes('restored package.json, pnpm-lock.yaml, and node_modules'));assert.deepEqual(snapshot(),before)}
  await exactRestore(await run(targets,[expected[0],{...expected[1],version:'1.0.0'}]),prior)
  await exactRestore(await run([...targets,path(ids[2],'1.0.1')],expected),prior)
  const applied=await run(targets,expected);assert.equal(applied.exitCode,0)
  const after=snapshot();assert.deepEqual(after.packages.map(x=>x.version),['1.0.1','1.0.1','1.0.0'])
  assert.deepEqual(after.packages[2],prior.packages[2]);assert.equal(after.data,prior.data)
  assert.equal((await run([targets[0]],expected[0])).exitCode,0);assert.deepEqual(snapshot(),after)
  const nonzero=await run([targets[0],join(root,'missing-fixture.tgz')],expected)
  assert.notEqual(nonzero.exitCode,0);assert(!nonzero.output.includes('restored package.json, pnpm-lock.yaml, and node_modules'))
  // Failure without restoration is not a proof that prior state is safe.
  // Only this specific test may check the actual prior tree, so a timeout
  // test never reuses a possibly partially changed profile.
  assert.deepEqual(snapshot(),after)
  const timed=await run(targets,expected,{idleTimeoutMs:1})
  assert.equal(timed.timedOut,true);assert(!timed.output.includes('restored package.json, pnpm-lock.yaml, and node_modules'))
 })
