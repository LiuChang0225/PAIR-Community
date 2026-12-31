/** Actual Node child + injected FS contradiction. Synthetic paths only. */
import test, {after} from 'node:test'
import assert from 'node:assert/strict'
import { mkdir, mkdtemp, realpath, link, lstat, readFile, rm, symlink, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { dirname, join, parse, resolve } from 'node:path'
import { execFileSync } from 'node:child_process'
import { createRequire } from 'node:module'
import { setTimeout as delay } from 'node:timers/promises'
import { fileURLToPath, pathToFileURL } from 'node:url'
import { applyWorkspacePickerSources } from '../packages/host-integration/workspace-picker/compose.mjs'
import { applyWorkspaceControllerSources } from '../packages/host-integration/workspace-controller/compose.mjs'
import { applyWorkspacePreparationSources } from '../packages/host-integration/workspace-preparation/compose.mjs'
import { applyLockedPatch, nativeLayers } from '../apps/pair-web/composition.mjs'
// Exercise actual locked DSH overlay (no live source or profile mutation).
const repo=fileURLToPath(new URL('../',import.meta.url))
const patch=join(repo,'patches','dsh','workspace-default-preparation.patch')
const lock=JSON.parse(await readFile(join(repo,'patches','dsh','workspace-default-preparation.lock.json'),'utf8'))
const controllerDir=join(repo,'packages/host-integration/workspace-controller')
const controllerLock=JSON.parse(await readFile(join(controllerDir,'source-lock.json'),'utf8'))
const packagePath='packages/workspace/workspace/src'
async function copyPristine(root) {
 for(const [path,[before]] of Object.entries({...lock,...Object.fromEntries(Object.entries(controllerLock.files).map(([p,r])=>[p,[r.upstreamBefore]]))})){
   if(before===null)continue
   const dst=join(root,path);await mkdir(dirname(dst),{recursive:true})
   await writeFile(dst,await readFile(join(repo,'vendor','dsh',path)))
 }
 // Unchanged helper imported by the exact patched preparation module.
 const paths=join(root,packagePath,'paths.ts')
 await mkdir(dirname(paths),{recursive:true})
 await writeFile(paths,await readFile(join(repo,'vendor','dsh',packagePath,'paths.ts')))
}
const checkout=await realpath(await mkdtemp(join(tmpdir(),'pair-workspace-default-patch-')))
after(()=>rm(checkout,{recursive:true,force:true}))
await copyPristine(checkout)
assert.deepEqual(await applyWorkspacePreparationSources(checkout),{changed:true,files:2})
assert.deepEqual(await applyWorkspaceControllerSources(checkout),{changed:true,files:2})
await applyLockedPatch(checkout,patch,lock)
assert.deepEqual(await applyWorkspaceControllerSources(checkout),{changed:false,files:2})
assert.deepEqual(await applyWorkspacePreparationSources(checkout),{changed:false,files:2})
await applyLockedPatch(checkout,patch,lock) // already-applied exact source
const base=join(checkout,packagePath)
const {prepareDirectory}=await import(pathToFileURL(join(base,'default-directory-worker.mjs')))
const {prepareDefaultWorkspaceDirectory, waitForPreparation}=await import(pathToFileURL(join(base,'default-directory-prepare.ts')))
const absent=()=>Object.assign(new Error('absent'),{code:'ENOENT'})
async function fixture(t){
 const root=await realpath(await mkdtemp(join(tmpdir(),'pair-workspace-default-p0-')))
 t.after(()=>rm(root,{recursive:true,force:true}));return root
}
test('actual owned child creates nested directories, returns canonical and reuses existing contents',async t=>{
 const root=await fixture(t), dir=join(root,'nested','Workspace')
 const result=await prepareDefaultWorkspaceDirectory(dir,AbortSignal.timeout(2000))
 assert.equal(result,await realpath(dir))
 await writeFile(join(dir,'keep.txt'),'keep')
 assert.equal(await prepareDefaultWorkspaceDirectory(dir,AbortSignal.timeout(2000)),result)
 assert.equal(await readFile(join(dir,'keep.txt'),'utf8'),'keep')
})
test('exists/stat-like parent but child mkdir ENOENT fails immediately without recursive retry',async t=>{
 const root=await fixture(t),candidate=join(root,'broken','child')
 let calls=0
 const dir={isDirectory:()=>true}
 await assert.rejects(prepareDirectory(candidate,undefined,{
  stat:async p=>{if(p===join(root,'broken')) throw absent();return dir},
  mkdir:async(p,options)=>{calls++;assert.equal(options.recursive,false);assert.equal(p,join(root,'broken'));throw absent()},
  realpath:async p=>p
 }),/Parent directory became unavailable/)
 assert.equal(calls,1)
})
test('rejects path of more than 64 nested segments without attempting any mkdir',async t=>{
 const root=await fixture(t),candidate=join(root,...Array.from({length:70},(_,i)=>'s'+i))
 let writes=0
 await assert.rejects(prepareDirectory(candidate,undefined,{stat:async()=>({isDirectory:()=>true}),mkdir:async()=>{writes++},realpath:async p=>p}),/bounded preparation/)
 assert.equal(writes,0)
})
test('managed path only directly owns its physical designated directory, rejects link outside',async t=>{
 const root=await fixture(t),parent=join(root,'workspaces'),dir=join(parent,'default-workspace'),outside=join(root,'profile')
 assert.equal(await prepareDefaultWorkspaceDirectory(dir,AbortSignal.timeout(2000),parent),await realpath(dir))
 await rm(dir,{recursive:true});await mkdir(outside)
 await symlink(outside,dir,process.platform==='win32'?'junction':'dir')
 await assert.rejects(prepareDefaultWorkspaceDirectory(dir,AbortSignal.timeout(2000),parent),e=>e.reason==='filesystem')
 assert.equal((await lstat(dir)).isSymbolicLink(),true)
 assert.equal((await lstat(outside)).isDirectory(),true)
 // Guard the trusted managed parent boundary itself, not just a leaf link.
 await assert.rejects(prepareDefaultWorkspaceDirectory(join(outside,'elsewhere'),AbortSignal.timeout(2000),parent),e=>e.reason==='filesystem')
})
test('abort kills only the owned stuck child and waits for actual process close',async t=>{
 const root=await fixture(t),worker=join(root,'owned-child.mjs'),pidFile=join(root,'owned.pid')
 await writeFile(worker,"import {writeFileSync} from 'node:fs';writeFileSync("+JSON.stringify(pidFile)+",String(process.pid));setInterval(()=>{},1000)")
 const c=new AbortController()
 const task=prepareDefaultWorkspaceDirectory(join(root,'never'),c.signal,undefined,worker)
 const checked=assert.rejects(task,e=>e.reason==='timeout')
 let pid
 for(let i=0;i<100 && !pid;i++){try{pid=Number(await readFile(pidFile,'utf8'))}catch{};if(!pid)await delay(20)}
 assert(Number.isInteger(pid)&&pid>0,'owned child must really have started')
 c.abort(); await checked
 assert.throws(()=>process.kill(pid,0),error=>error.code==='ESRCH')
 await assert.rejects(lstat(join(root,'never')),e=>e.code==='ENOENT')
})
test('abort only a waiting preparation; underlying result may retire without any commit',async()=>{
 const gate=Promise.withResolvers(),controller=new AbortController()
 const p=waitForPreparation(gate.promise,controller.signal)
 const canceled=assert.rejects(p,e=>e.reason==='timeout')
 controller.abort();await canceled;gate.resolve('late');await delay(5)
})

test('two direct source files exactly reproduce retired locked outputs; unknown or mixed states refuse before writes',async t=>{
 const root=await fixture(t);await copyPristine(root)
 const sourceDir=join(repo,'packages/host-integration/workspace-preparation')
 const direct=JSON.parse(await readFile(join(sourceDir,'source-lock.json'),'utf8'))
 const rows=Object.entries(direct.files)
 assert.equal(rows.length,2)
 await assert.rejects(applyWorkspacePreparationSources(join(repo,'vendor/dsh')),/separate physical build tree/)
 const activePatch=await readFile(patch,'utf8')
 const first=join(root,rows[0][0]),second=join(root,rows[1][0])
 for(const [path,row] of rows){
  assert.equal(row.upstreamBefore,null)
  assert(!Object.hasOwn(lock,path))
  assert(!activePatch.includes('diff --git a/'+path))
  await assert.rejects(lstat(join(repo,'vendor/dsh',path)),e=>e.code==='ENOENT')
 }
 await writeFile(first,'unreviewed source')
 await assert.rejects(applyWorkspacePreparationSources(root),/differs from locked input/)
 await assert.rejects(lstat(second),e=>e.code==='ENOENT')
 await rm(first)
 await applyWorkspacePreparationSources(root)
 for(const [path,row] of rows)assert.deepEqual(await readFile(join(root,path)),await readFile(join(sourceDir,row.source)))
 await rm(second)
 await assert.rejects(applyWorkspacePreparationSources(root),/differs from locked input/)
 await assert.rejects(lstat(second),e=>e.code==='ENOENT')
 await rm(first)
 const original=dirname(first),alternate=join(root,'alternate-workspace-source')
 await rm(original,{recursive:true})
 await mkdir(alternate)
 await symlink(alternate,original,process.platform==='win32'?'junction':'dir')
 await assert.rejects(applyWorkspacePreparationSources(root),/target parent must be physical/)
 await assert.rejects(lstat(second),e=>e.code==='ENOENT')
})
test('managed final canonical path cannot escape after a previously good probe',async t=>{
 const data=await fixture(t),root=join(data,'workspaces'),candidate=join(root,'default-workspace')
 let reads=0
 const dir={isDirectory:()=>true,isSymbolicLink:()=>false}
 await assert.rejects(prepareDirectory(candidate,root,{
  lstat:async()=>dir,realpath:async p=>p===candidate&&++reads===2?join(data,'profile'):p,
  mkdir:async()=>{throw new Error('must not write during injected race')}
 }),/Managed directory is not physical/)
 assert.equal(reads,2)
})
test('parent refuses a managed worker result outside the designated task path',async t=>{
 const data=await fixture(t),root=join(data,'workspaces'),candidate=join(root,'default-workspace'),worker=join(data,'bad-receipt.mjs')
 await writeFile(worker,"process.stdout.write(JSON.stringify({canonical:"+JSON.stringify(join(data,'profile'))+"}))")
 await assert.rejects(prepareDefaultWorkspaceDirectory(candidate,AbortSignal.timeout(2000),root,worker),e=>e.reason==='filesystem')
 await assert.rejects(lstat(candidate),e=>e.code==='ENOENT')
})

test('actual deadline terminates an unresponsive owned child before returning',async t=>{
 const root=await fixture(t),worker=join(root,'deadline-child.mjs'),pidFile=join(root,'owned-deadline.pid')
 await writeFile(worker,"import {writeFileSync} from 'node:fs';writeFileSync("+JSON.stringify(pidFile)+",String(process.pid));setInterval(()=>{},1000)")
 const task=prepareDefaultWorkspaceDirectory(join(root,'never-deadline'),AbortSignal.timeout(4000),undefined,worker)
 const checked=assert.rejects(task,e=>e.reason==='timeout')
 let pid
 for(let i=0;i<180&&!pid;i++){try{pid=Number(await readFile(pidFile,'utf8'))}catch{};if(!pid)await delay(20)}
 assert(Number.isInteger(pid)&&pid>0,'owned deadline child must have started')
 await checked
 assert.throws(()=>process.kill(pid,0),error=>error.code==='ESRCH')
 await assert.rejects(lstat(join(root,'never-deadline')),e=>e.code==='ENOENT')
})


// App boot's ordered composition is part of this contract, not just the
// WorkspaceController constructor. The CLI layers follow profile and home;
// a CLI row containing config replaces those complete configurations.
test('PAIR CLI product overlays never erase the workspace-controller profile/home configuration',async()=>{
 const product=await readFile(join(repo,'apps/pair-web/profiles/product.patch.yml'),'utf8')
 assert.doesNotMatch(product,/^\s*-\s*id:\s*workspace-controller\s*$/m,
   'Managed workspace mode belongs to the trusted launcher environment, not a last-applied product config row')
})

const preparedUpstream=process.env.PAIR_WEB_TEST_DSH_SOURCE
test('actual prepared CLI composition preserves normal, explicit, home and timeout-only workspace settings',
 {skip:!preparedUpstream},async t=>{
 const root=await fixture(t),upstream=resolve(preparedUpstream)
 const cli=join(upstream,'apps','cli','lib','bin.js')
 const req=createRequire(join(upstream,'packages','boot','app-boot','package.json'))
 const {parseEntryYaml}=await import(pathToFileURL(req.resolve('@deepseek-ai/cordis-plugin-include')))
 const explicit=join(root,'profile-documents'),homeExplicit=join(root,'home-documents')
 const configured=[
  {id:'profile-directory',profile:{documentsDirectory:explicit,documentsLookupTimeoutMs:1234},home:undefined,
   expected:{documentsDirectory:explicit,documentsLookupTimeoutMs:1234}},
  {id:'home-directory',profile:{documentsDirectory:explicit,documentsLookupTimeoutMs:1234},
   home:{documentsDirectory:homeExplicit,documentsLookupTimeoutMs:4321},
   expected:{documentsDirectory:homeExplicit,documentsLookupTimeoutMs:4321}},
  {id:'timeout-only',profile:{documentsLookupTimeoutMs:2468},home:undefined,expected:{documentsLookupTimeoutMs:2468}},
  {id:'ordinary',profile:undefined,home:undefined,expected:{}},
 ]
 for(const c of configured){
  const path=join(root,c.id),home=join(path,'profile'),profile=join(home,'profiles','web')
  await mkdir(profile,{recursive:true})
  const row=config=>JSON.stringify([{id:'workspace-controller',config}])
  if(c.profile)await writeFile(join(profile,'cordis.patch.yml'),row(c.profile))
  if(c.home)await writeFile(join(home,'cordis.patch.yml'),row(c.home))
  const env=Object.fromEntries(Object.entries(process.env).filter(([key])=>
   /^(PATH|SYSTEMROOT|SYSTEMDRIVE|COMSPEC|WINDIR|PATHEXT|TMPDIR|TMP|TEMP|LANG)$/i.test(key)))
  Object.assign(env,{HOME:home,USERPROFILE:home,DSH_HOME:home,PAIR_MANAGED_WORKSPACE_ROOT:join(path,'workspaces'),NO_COLOR:'1'})
  const yaml=execFileSync(process.execPath,[cli,'--profile','web',...nativeLayers.flatMap(layer=>['--patch',join(repo,layer)]),'--dump-config'],
   {cwd:path,env,encoding:'utf8',timeout:30000,maxBuffer:12*1024*1024})
  const rows=parseEntryYaml(yaml)
  assert(Array.isArray(rows),'actual dump must be an entry list')
  const matching=rows.filter(row=>row.id==='workspace-controller')
  assert.equal(matching.length,1,c.id)
  assert.deepEqual(matching[0].config??{},c.expected,c.id)
  // The boot-free dump must never create a workspace or change either explicit config.
  await assert.rejects(lstat(join(path,'workspaces')),e=>e.code==='ENOENT')
  if(c.profile)assert.equal(await readFile(join(profile,'cordis.patch.yml'),'utf8'),row(c.profile))
  if(c.home)assert.equal(await readFile(join(home,'cordis.patch.yml'),'utf8'),row(c.home))
 }
})

test('maintained Controller and Remote types replace exactly the former patch outputs, guard mixed or aliased targets',async t=>{
 const root=await fixture(t);await copyPristine(root)
 const rows=Object.entries(controllerLock.files)
 const activePatch=await readFile(patch,'utf8')
 for(const [path,row] of rows){
  assert(!Object.hasOwn(lock,path));assert(!activePatch.includes('diff --git a/'+path))
  assert.deepEqual(await readFile(join(root,path)),await readFile(join(repo,'vendor/dsh',path)))
 }
 const first=join(root,rows[0][0]),second=join(root,rows[1][0])
 const oldFirst=await readFile(first),oldSecond=await readFile(second)
 await assert.rejects(applyWorkspaceControllerSources(join(repo,'vendor/dsh')),/separate physical build tree/)
 await writeFile(second,'unknown')
 await assert.rejects(applyWorkspaceControllerSources(root),/differs from locked input/)
 assert.deepEqual(await readFile(first),oldFirst)
 await writeFile(second,oldSecond)
 const alias=join(root,'alias')
 await rm(second);await writeFile(alias,oldSecond);await link(alias,second)
 await assert.rejects(applyWorkspaceControllerSources(root),/not physical/)
 assert.deepEqual(await readFile(first),oldFirst);assert.deepEqual(await readFile(alias),oldSecond)
 await rm(second);await writeFile(second,oldSecond)
 const replacement=await readFile(join(controllerDir,rows[0][1].source))
 await writeFile(first,replacement)
 await assert.rejects(applyWorkspaceControllerSources(root),/differs from locked input/)
 assert.deepEqual(await readFile(second),oldSecond)
 await writeFile(first,oldFirst)
 assert.deepEqual(await applyWorkspaceControllerSources(root),{changed:true,files:2})
 for(const [path,row] of rows) assert.deepEqual(await readFile(join(root,path)),await readFile(join(controllerDir,row.source)))
 assert.deepEqual(await applyWorkspaceControllerSources(root),{changed:false,files:2})
})

test('all eight maintained picker UI and tests replace exact former patch outputs as one cohort',async t=>{
 const root=await fixture(t), dir=join(repo,'packages/host-integration/workspace-picker')
 const rows=Object.entries(JSON.parse(await readFile(join(dir,'source-lock.json'),'utf8')).files)
 assert.equal(rows.length,8)
 await assert.rejects(lstat(join(repo,'patches/dsh/workspace-manual-adoption-feedback.patch')),e=>e.code==='ENOENT')
 await assert.rejects(lstat(join(repo,'patches/dsh/workspace-manual-adoption-feedback.lock.json')),e=>e.code==='ENOENT')
 const originals=new Map(), replacements=new Map()
 for(const [path,row] of rows){
  originals.set(path,await readFile(join(repo,'vendor/dsh',path)))
  replacements.set(path,await readFile(join(dir,row.source)))
  await mkdir(dirname(join(root,path)),{recursive:true});await writeFile(join(root,path),originals.get(path))
 }
 const last=rows.at(-1)[0],final=join(root,last)
 const assertOriginals=async()=>{for(const [p,b] of originals)if(p!==last)assert.deepEqual(await readFile(join(root,p)),b)}
 await assert.rejects(applyWorkspacePickerSources(join(repo,'vendor/dsh')),/separate physical build tree/)
 await writeFile(final,'unknown')
 await assert.rejects(applyWorkspacePickerSources(root),/differs from locked input/);await assertOriginals()
 await writeFile(final,replacements.get(last))
 await assert.rejects(applyWorkspacePickerSources(root),/differs from locked input/);await assertOriginals()
 await rm(final);const alias=join(root,'alias');await writeFile(alias,originals.get(last));await link(alias,final)
 await assert.rejects(applyWorkspacePickerSources(root),/not physical/);await assertOriginals()
 assert.deepEqual(await readFile(alias),originals.get(last))
 await rm(final);await writeFile(final,originals.get(last))
 assert.deepEqual(await applyWorkspacePickerSources(root),{changed:true,files:8})
 for(const [p,b] of replacements)assert.deepEqual(await readFile(join(root,p)),b)
 assert.deepEqual(await applyWorkspacePickerSources(root),{changed:false,files:8})
})
