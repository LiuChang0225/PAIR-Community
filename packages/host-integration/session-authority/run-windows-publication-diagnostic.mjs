/** Cheap actual NTFS primitive diagnostic, before the full canonical build.
 * No host/component qualification receipt, installed profile or model. Uses
 * the exact source module and only its pinned Koffi dependency. */
import assert from 'node:assert/strict'
import {mkdir,readFile,writeFile,copyFile,realpath,readdir,lstat} from 'node:fs/promises'
import {dirname,join} from 'node:path'
import {fileURLToPath,pathToFileURL} from 'node:url'
import {release} from 'node:os'
import {createHash,randomUUID} from 'node:crypto'
import {createRequire} from 'node:module'
import {execFileSync} from 'node:child_process'
import {windowsPhysicalPath} from './windows-native.mjs'
import {runWindowsPublicationComparison} from './windows-publication-comparison.mjs'

const [work,expectedCommit]=process.argv.slice(2)
assert.equal(process.platform,'win32')
assert.equal(process.arch,'x64')
assert.equal(process.versions.node,'24.22.3')
assert(Number(release().split('.')[2])>=26100)
assert.equal(work,'C:\\PAIR-QA\\publication-diagnostic','fresh dedicated CI scratch only')
windowsPhysicalPath(work)
assert.match(expectedCommit,/^[0-9a-f]{40}$/u)
const source=fileURLToPath(new URL('../../../',import.meta.url))
const git=(...args)=>execFileSync('git',['-C',source,...args],{encoding:'utf8'}).trim()
assert.equal(git('rev-parse','HEAD'),expectedCommit)
assert.equal(git('status','--porcelain','--untracked-files=all'),'')
assert.equal(await realpath(dirname(work)),dirname(work))
await mkdir(work)
assert.equal(await realpath(work),work)
assert.deepEqual(await readdir(work),[])

const moduleSource=fileURLToPath(new URL('./windows-native.mjs',import.meta.url))
const modulePath=join(work,'windows-native.mjs')
await copyFile(moduleSource,modulePath)
const sha=(bytes,kind='sha256',encoding='hex')=>createHash(kind).update(bytes).digest(encoding)
const moduleHash=sha(await readFile(moduleSource))
assert.equal(sha(await readFile(modulePath)),moduleHash)
const modules=join(work,'node_modules'),peer=join(modules,'@deepseek-ai','dsh-session-persistence-jsonl')
await mkdir(peer,{recursive:true})
// Resolve through the real upstream package manifest, exactly as in the
// authority module, without claiming a compiled DSH donor in this probe.
const peerManifest=join(source,'vendor','dsh','packages','session','session-persistence-jsonl','package.json')
await copyFile(peerManifest,join(peer,'package.json'))
const manifestBytes=await readFile(peerManifest),manifest=JSON.parse(manifestBytes)
assert.equal(manifest.name,'@deepseek-ai/dsh-session-persistence-jsonl')
assert.equal(manifest.version,'0.4.0-rc.1')
assert.equal(manifest.dependencies.koffi,'3.1.1')
const lock=await readFile(join(source,'vendor','dsh','pnpm-lock.yaml'),'utf8')
// Exact official public npm archives, already pinned by the upstream lock.
// No package lifecycle scripts or possible compiler fallback.
const pins=[
 {name:'koffi',row:'koffi@3.1.1',url:'https://registry.npmjs.org/koffi/-/koffi-3.1.1.tgz',
  integrity:'sha512-mRX6AMeeKCxSOeOopqAcLAl5jcNvge7NAG8l7rF/8gGJATI0tdHFYjteIdE0mGOtWdsrJOij+PjnP8Q9c1gwgA=='},
 {name:'@koromix/koffi-win32-x64',row:"'@koromix/koffi-win32-x64@3.1.1'",
  url:'https://registry.npmjs.org/@koromix/koffi-win32-x64/-/koffi-win32-x64-3.1.1.tgz',
  integrity:'sha512-KqHPmvj6QILhNyI/To8QSihHsijeVGIYYPBOUnXEpcnH2LuLbargY4Hd6dDeTN3Z90uUUxN+1FWz1UnhVzFOiA=='}
]
// Use the already verified official Node's npm-bundled tar implementation.
// Insist on regular package members inside the fresh tree, never links.
const tar=createRequire(join(dirname(process.execPath),'node_modules','npm','package.json'))('tar')
function safeMember(entry){
 assert(['File','Directory'].includes(entry.type),'Unexpected npm archive member type')
 assert(entry.path.startsWith('package/'),'Unexpected npm archive prefix')
 const parts=entry.path.slice(8).replace(/\/$/u,'').split('/')
 assert(parts.every(p=>p!=='.'&&p!=='..'&&!/[:\\\x00-\x1f]/u.test(p)),'Unsafe npm archive member')
}
for(const pin of pins){
 assert(lock.includes('  '+pin.row+':\n    resolution: {integrity: '+pin.integrity+'}'),'Exact upstream Koffi pin required')
 const response=await fetch(pin.url,{redirect:'error',signal:AbortSignal.timeout(90_000)})
 assert.equal(response.status,200)
 const chunks=[];let bytes=0
 for await(const chunk of response.body){bytes+=chunk.length;assert(bytes<=32*1024*1024,'Pinned archive exceeds probe size limit');chunks.push(chunk)}
 const archive=Buffer.concat(chunks);assert.equal('sha512-'+sha(archive,'sha512','base64'),pin.integrity)
 const file=join(work,pin.name.split('/').at(-1)+'.tgz'),dest=join(modules,...pin.name.split('/'))
 await writeFile(file,archive,{flag:'wx'})
 await mkdir(dest,{recursive:true})
 const memberErrors=[]
 await tar.t({file,strict:true,onReadEntry(entry){try{safeMember(entry)}catch(error){memberErrors.push(error)}}})
 assert.equal(memberErrors.length,0,'Non-regular/unsafe pinned archive member')
 await tar.x({file,cwd:dest,strip:1,strict:true})
 const pkg=JSON.parse(await readFile(join(dest,'package.json'),'utf8'))
 assert.equal(pkg.name,pin.name);assert.equal(pkg.version,'3.1.1')
}
console.log(JSON.stringify({scope:'real-native-publication-diagnostic-only',source:expectedCommit,authoritySha256:moduleHash,
 osRelease:release(),node:process.versions.node,dependencyManifestSha256:sha(manifestBytes),koffiPins:pins.map(({name,integrity})=>({name,integrity})),
 qualification:false,productionActivation:false,releaseQualified:false,installAuthorized:false}))

// Independent comparison is evidence only. It cannot replace or bypass the
// existing authoritative three-case preflight below.
await runWindowsPublicationComparison(work)

const {openWindowsProfileAuthority,WindowsAuthorityError}=await import(pathToFileURL(modulePath).href)
const payload='synthetic staged contents',original='synthetic existing contents'
async function observe(file){
 try{
  const info=await lstat(file)
  if(!info.isFile()||info.isSymbolicLink())return 'non-file'
  if(info.size>1024)return 'unexpected-size'
  const data=await readFile(file,'utf8')
  return data===payload?'staged-bytes':data===original?'existing-bytes':'unexpected-bytes'
 }catch(error){return error.code==='ENOENT'?'absent':'unreadable'}
}
const failures=[]
for(const [label,nested,existing] of [['nested-v5',true,false],['root-marker',false,false],['existing-marker',false,true]]){
 const root=join(work,label);await mkdir(root)
 const parent=nested?join(root,'sessions-v5','project','session-dir'):root
 const destination=join(parent,nested?'session-v5.jsonl':'.pair-session-metadata-v5.intent.json')
 const staged=join(parent,nested?'.pair-v5-publish-'+randomUUID():'.pair-metadata-'+randomUUID()+'.tmp')
 if(existing)await writeFile(destination,original,{flag:'wx'})
 const scope=await openWindowsProfileAuthority(root)
 let stage,observed={code:'NOT_ATTEMPTED'},poisoned=false,committedSameIdentity=false,cleanupOkay=true
 try{
  if(nested)await scope.ensureDirectory(parent)
  stage=scope.createStage(staged)
  const bytes=Buffer.from(payload),identity=stage.stat().identity
  await assert.rejects(scope.publishNew(stage,destination),{code:'PAIR_WIN_PUBLICATION_UNQUALIFIED'})
  const count=await stage.write(bytes,0,bytes.length,0);assert.equal(count.bytesWritten,bytes.length);await stage.sync()
  if(nested)await assert.rejects(scope.publishNew(stage,join(root,'.pair-session-metadata-v5.intent.json')),{code:'PAIR_WIN_PUBLICATION_UNQUALIFIED'})
  assert.equal(stage.stat().identity,identity);scope.assertCurrent()
  try{
   const result=await scope.publishNew(stage,destination)
   committedSameIdentity=result.identity===identity&&stage.stat().identity===identity
   observed={code:'PUBLISHED',stage:'complete',cause:null,win32Error:null,ntStatus:null}
   await assert.rejects(stage.write(Buffer.from('x'),0,1,0),{code:'PAIR_WIN_FILE_READ_ONLY'})
   await assert.rejects(scope.publishNew(stage,destination),{code:'PAIR_WIN_PUBLICATION_UNQUALIFIED'})
  }catch(error){
   if(error instanceof WindowsAuthorityError){
    observed={code:error.code,stage:null,cause:null,win32Error:null,ntStatus:null,...error.publicationDiagnostic}
   }else{observed={code:'UNCLASSIFIED',stage:null,cause:null,win32Error:null,ntStatus:null}}
   try{scope.assertCurrent()}catch(reason){poisoned=reason instanceof WindowsAuthorityError&&reason.code==='PAIR_WIN_AUTHORITY_REQUIRED'}
   if(poisoned)await assert.rejects(scope.publishNew(stage,destination),{code:'PAIR_WIN_FILE_AUTHORITY_REQUIRED'})
  }
 }finally{
  try{if(stage)await stage.close();await scope.close()}catch{cleanupOkay=false}
 }
 const contents={staged:await observe(staged),destination:await observe(destination)}
 console.log(JSON.stringify({publication:label,...observed,poisoned,committedSameIdentity,cleanupOkay,contents}))
 const expected=existing
  ?observed.code==='PAIR_WIN_DESTINATION_EXISTS'&&observed.stage==='nt-set-rename-info'&&observed.ntStatus===0xc0000035&&observed.win32Error===null&&poisoned&&contents.staged==='staged-bytes'&&contents.destination==='existing-bytes'
  :observed.code==='PUBLISHED'&&committedSameIdentity&&!poisoned&&contents.staged==='absent'&&contents.destination==='staged-bytes'
 if(!expected||!cleanupOkay)failures.push(label)
}
assert.equal(git('status','--porcelain','--untracked-files=all'),'')
assert.equal(sha(await readFile(modulePath)),moduleHash)
assert.deepEqual(failures,[],'Native publication diagnostic detected a failure; inspect typed stages above')
console.log('Native publication diagnostic passed; full canonical NTFS qualification still required.')
