/** Dedicated native primitive experiment on a fresh hosted runner only.
 * Uses the existing updater journal unchanged. Never installs, restarts or
 * touches a PAIR user profile; no power-loss or release claim. */
import assert from 'node:assert/strict'
import {createHash} from 'node:crypto'
import {lstatSync,realpathSync,mkdirSync,readdirSync,readFileSync} from 'node:fs'
import {join} from 'node:path'
import {fileURLToPath} from 'node:url'
import {spawnSync} from 'node:child_process'
import {syncIntentDirectory,replaceIntent,readIntent,digestIntent,intentAbsent} from '../../distribution/enterprise-update/intent-journal.mjs'

const root='C:\\PAIR-QA',directory=join(root,'update-durability'),path=join(directory,'intent.json')
const originalJournalSha='91b8c50b596b5c0f829cd1329c78f06ad106c91694526621760da6c0fd894d0e'
const sha=b=>createHash('sha256').update(b).digest('hex')
const valid=v=>v&&Object.keys(v).sort().join('|')==='kind|phase'&&v.kind==='pair-update-native-capability-probe'&&['prior','target','stale'].includes(v.phase)
const value=phase=>({kind:'pair-update-native-capability-probe',phase})
const physical=(p,dir)=>{
 const s=lstatSync(p,{bigint:true})
 assert(realpathSync(p)===p&&s.ino>0n&&s.dev>=0n&&!s.isSymbolicLink()&&(dir?s.isDirectory():s.isFile()&&s.nlink===1n),'physical probe path required')
 return {dev:String(s.dev),ino:String(s.ino),birth:String(s.birthtimeNs),size:String(s.size)}
}
const readExact=()=>{
 const identity=physical(path,false),r=readIntent(directory,valid)
 assert(r&&r.digest===sha(readFileSync(path))&&r.digest===digestIntent(Buffer.from(JSON.stringify(r.v))))
 assert.deepEqual(physical(path,false),identity)
 return {phase:r.v.phase,digest:r.digest,identity}
}
const scope=readOnly=>{
 assert(process.platform==='win32'&&process.arch==='x64'&&process.versions.node==='24.22.3','actual pinned native Windows required')
 assert(process.env.GITHUB_ACTIONS==='true'&&process.env.RUNNER_ENVIRONMENT==='github-hosted'&&process.env.GITHUB_REPOSITORY==='LiuChang0225/PAIR-Community'&&process.env.GITHUB_REF==='refs/heads/qualification/windows-update-durability-probe'&&process.env.GITHUB_EVENT_NAME==='push'&&/^[a-f0-9]{40}$/.test(process.env.GITHUB_SHA),'exact hosted disposable probe required')
 const exe=join(root,'official-node','node-v24.22.3-win-x64','node.exe')
 assert(realpathSync(process.execPath)===exe&&physical(exe,false).size==='93944648','exact official Node path required')
 // Workflow validates Authenticode and archive/executable hashes. Verify the
 // main process executable bytes again; own readback children inherit the
 // same literal executable, so avoid rereading the 94MB binary every time.
 if(!readOnly)assert(sha(readFileSync(exe))==='86fc4785327db5f5c7558dc6156c543b433c313e813a222e088086222ab4afa6','exact official Node required')
 assert(sha(readFileSync(new URL('../../distribution/enterprise-update/intent-journal.mjs',import.meta.url)))===originalJournalSha,'original journal differs')
 return physical(root,true)
}
function independentRead(expected){
 const child=spawnSync(process.execPath,[fileURLToPath(import.meta.url),'--read'],{encoding:'utf8',windowsHide:true,timeout:15000,maxBuffer:4096})
 assert(!child.error&&child.status===0&&child.signal===null,'native independent child failed')
 assert.deepEqual(JSON.parse(child.stdout),expected)
}
const codes=new Set(['EACCES','EPERM','EINVAL','ENOTSUP','EISDIR','EBADF','ENOSYS','EIO','ENOENT','EEXIST','EBUSY','ERROR_INVALID_FUNCTION','ERR_ASSERTION','PAIR_UPDATE_LOCAL_PATH','PAIR_UPDATE_LOCAL_IO','PAIR_UPDATE_LOCAL_INCOMPLETE','PAIR_UPDATE_STARTUP_CONFLICT','PAIR_UPDATE_STARTUP_JOURNAL'])
const syscalls=new Set(['open','fsync','close','rename','mkdir','lstat','realpath','read','write','fstat'])
let phase='scope',nativeDirectorySync=false,ownedDirectory=false
try{
 const readOnly=process.argv.length===3&&process.argv[2]==='--read',owner=scope(readOnly)
 if(readOnly){
  phase='independent-read';physical(directory,true)
  console.log(JSON.stringify(readExact()))
 }else{
  assert.equal(process.argv.length,2)
  phase='create-directory';assert(intentAbsent(directory));mkdirSync(directory,{mode:0o700});const dirIdentity=physical(directory,true);ownedDirectory=true
  phase='sync-empty-directory'
  // Exact existing production helper. If native open/fsync refuses, the
  // probe exits here: no intent creation, no alternative rename or fallback.
  syncIntentDirectory(directory);nativeDirectorySync=true
  assert.equal(readdirSync(directory).length,0)
  phase='publish-prior'
  const first=replaceIntent(directory,value('prior'),null,valid),prior=readExact()
  assert.equal(prior.digest,first.digest);assert.equal(prior.phase,'prior')
  independentRead(prior)
  phase='replace-target'
  const next=replaceIntent(directory,value('target'),first.digest,valid),target=readExact()
  assert.equal(target.digest,next.digest);assert.equal(target.phase,'target');assert.notEqual(target.digest,prior.digest)
  independentRead(target)
  phase='stale-cas'
  assert.throws(()=>replaceIntent(directory,value('stale'),first.digest,valid),{code:'PAIR_UPDATE_STARTUP_CONFLICT'})
  assert.deepEqual(readExact(),target);independentRead(target)
  assert.deepEqual(readdirSync(directory),['intent.json'])
  const stableDir=physical(directory,true),stableRoot=physical(root,true)
  for(const key of ['dev','ino','birth']){assert.equal(stableDir[key],dirIdentity[key]);assert.equal(stableRoot[key],owner[key])}
  console.log(JSON.stringify({scope:'native-windows-update-journal-capability-only',source:process.env.GITHUB_SHA,originalJournalSha,phase:'complete',nativeDirectorySync:true,publication:true,casReplace:true,staleRefused:true,independentColdReadback:true,priorSha256:prior.digest,targetSha256:target.digest,releaseQualified:false,installAuthorized:false,powerLossQualified:false}))
 }
}catch(error){
 let intentPresent=null
 if(ownedDirectory)try{intentPresent=!intentAbsent(path)}catch{}
 console.error(JSON.stringify({scope:'native-windows-update-journal-capability-only',source:/^[a-f0-9]{40}$/.test(process.env.GITHUB_SHA)?process.env.GITHUB_SHA:null,
  phase,nativeDirectorySync,intentPresent,code:codes.has(error?.code)?error.code:'other',syscall:syscalls.has(error?.syscall)?error.syscall:null,
  errno:Number.isSafeInteger(error?.errno)&&Math.abs(error.errno)<100000?error.errno:null,releaseQualified:false,installAuthorized:false,powerLossQualified:false}))
 process.exitCode=1
}
