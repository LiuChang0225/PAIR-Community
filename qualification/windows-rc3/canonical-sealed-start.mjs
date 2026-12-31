// Ordinary sealed Carrier install/start/stop, only in the disposable native
// CI job. No real profile, redistribution, updater activation or upload.
import assert from 'node:assert/strict'
import {execFileSync,fork} from 'node:child_process'
import {createHash} from 'node:crypto'
import {existsSync,readFileSync,writeFileSync,realpathSync,statSync} from 'node:fs'
import {join,resolve} from 'node:path'
import {fileURLToPath} from 'node:url'
import {windowsNode} from '../../scripts/pair-runtime-delivery.mjs'
import {canonicalSealedQualificationIdentity} from './delivery-identity.mjs'
import {verifyCanonicalSourceBuild} from './source-build-receipt.mjs'
import {createStartupObserver,currentExitReceipt,observeStartupExitReceipt} from './startup-observer.mjs'
import {windowsPhysicalPath} from '../../packages/host-integration/session-authority/windows-native.mjs'

const root=realpathSync(fileURLToPath(new URL('../../',import.meta.url)))
const [work,nodeDir,nodeProof]=process.argv.slice(2)
assert.equal(process.platform+'-'+process.arch+'-'+process.versions.node,'win32-x64-24.22.3')
assert.equal(process.env.GITHUB_ACTIONS,'true');assert.equal(process.env.RUNNER_ENVIRONMENT,'github-hosted')
assert.equal(work,'C:\\PAIR-QA');assert.equal(realpathSync(work),work);windowsPhysicalPath(work)
const build=join(work,'b'),receipt=join(work,'ntfs','canonical-windows-source-candidate.json')
const runtime=join(work,'r'),inner=join(work,'p.zip'),carrier=join(work,'c'),installRoot=join(work,'i2')
const [identityFile,lockFile]=['canonical-start-identity.json','canonical-start-lock.json'].map(x=>join(work,x))
const base=join(realpathSync(process.env.LOCALAPPDATA),'PAIR-C')
for(const p of [runtime,inner,carrier,installRoot,identityFile,lockFile,base,join(realpathSync(process.env.LOCALAPPDATA),'PAIR')])assert(!existsSync(p),'fresh disposable owner required')
const sha=b=>createHash('sha256').update(b).digest('hex'),json=p=>JSON.parse(readFileSync(p)),encode=x=>Buffer.from(JSON.stringify(x,null,2)+'\n')
const run=(exe,args,timeout=600000)=>execFileSync(exe,args,{cwd:root,windowsHide:true,timeout,maxBuffer:32*1024*1024})
const sourceId=await verifyCanonicalSourceBuild({source:root,build,receipt})
run(process.execPath,[join(root,'scripts/pair-runtime-prototype.mjs'),'assemble','--source',root,'--build',build,'--out',runtime,'--receipt',receipt],1200000)
const manifest=join(runtime,'pair-runtime-prototype.json'),m=json(manifest)
assert.equal(m.platformScope,'win32-x64-canonical-standard-profile-candidate')
assert.equal(m.pair,sourceId.pairCommit)
windowsNode(runtime,m,nodeDir,nodeProof)
m.logicalBytes=Object.values(m.files).reduce((sum,x)=>sum+x.size,0)
writeFileSync(manifest,encode(m))
run(process.execPath,[join(runtime,'pair-runtime-prototype.mjs'),'verify','--runtime',runtime],1200000)
run('python',[join(root,'scripts/pair-runtime-win-archive.py'),'pack',runtime,inner],1200000)
const identity=canonicalSealedQualificationIdentity(sourceId)
const manifestSha256=sha(readFileSync(manifest)),archive={bytes:statSync(inner).size,sha256:sha(readFileSync(inner))}
const lock={schema:2,kind:'PAIR-canonical-native-unmodified-qualification-admission',pair:m.pair,releaseQualified:false,originalManifestSha256:manifestSha256,manifestSha256,archive}
writeFileSync(identityFile,encode(identity),{flag:'wx'});writeFileSync(lockFile,encode(lock),{flag:'wx'})
run(process.execPath,[join(root,'scripts/pair-win-carrier-pack.mjs'),'--inner',inner,'--identity',identityFile,'--runtime-lock',lockFile,'--node-dir',nodeDir,'--node-proof',nodeProof,'--out',carrier,'--qualification-build',build,'--qualification-receipt',receipt],1200000)
const descriptor=json(join(carrier,'carrier.json'));assert.equal(descriptor.release.profileMode,'standard-profile-v2')
run(join(carrier,'node.exe'),[join(carrier,'pair-carrier.mjs'),'setup','--base',base,'--runtime-root',installRoot,'--install-only','--no-shortcut'],1200000)
console.log('PAIR canonical ordinary setup returned')
const node=join(base,'node.exe'),entry=join(base,'pair-carrier.mjs')
const profile=join(base,'data','profile'),journal=join(profile,'profiles','web','pair-standard-seeds-v2.json')
const deadline=(promise,ms)=>{let timer;return Promise.race([promise,new Promise((_,reject)=>{timer=setTimeout(()=>reject(Error('native start/stop deadline')),ms)})]).finally(()=>clearTimeout(timer))}
async function startStop(cycle){
 assert(cycle==='warm'||cycle==='cold')
 console.log('PAIR canonical ordinary start '+cycle)
 const begin=performance.now(),exitPath=join(base,'last-exit.json'),prior=observeStartupExitReceipt(exitPath)
 const observer=createStartupObserver(marker=>console.log('PAIR native startup marker '+JSON.stringify(marker)))
 let phase='carrier-fork',outcome=null,primaryFailure=false
 const child=fork(entry,['start','--base',base,'--no-open','--diagnostics'],{execPath:node,stdio:['ignore','pipe','pipe','ipc'],windowsHide:true})
 child.stdout.on('data',chunk=>observer.push('stdout',chunk));child.stderr.on('data',chunk=>observer.push('stderr',chunk))
 const closed=new Promise(ok=>child.once('close',ok))
 const ended=new Promise(ok=>{child.once('exit',(code,signal)=>{outcome={code,signal};ok(outcome)});child.once('error',()=>{outcome={code:null,signal:null,processError:true};ok(outcome)})})

 let ready
 try{
  phase='readiness-frame'
  ready=await deadline(Promise.race([new Promise(ok=>child.on('message',row=>{if(row?.type==='pair-carrier-ready')ok(row.url)})),ended.then(async()=>{await deadline(closed,2000).catch(()=>{});throw Error('native carrier exited before readiness')})]),23*60_000)
  phase='readiness-url'
  const parsed=new URL(ready);assert.equal(parsed.origin.startsWith('http://127.0.0.1:'),true)
  phase='readiness-status'
  const status=json(join(base,'status.json')),owner=json(join(profile,'pair-standard-profile-owner-receipt.json'))
  assert.equal(status.state,'ready');assert.equal(owner.pid,status.hostPid);assert.equal(owner.schema,2)
  assert.equal(owner.manifestSha256,manifestSha256);assert.equal(owner.catalogSha256,m.profileStandardBundles.catalogSha256);assert.equal(owner.noInstallationFallback,true)
  for(const [i,x] of owner.packages.entries()){
   const row=m.profileStandardBundles.packages[i]
   assert.equal(x.name,row.name);assert.equal(x.version,row.version);assert.equal(x.archiveSha256,row.sha256);assert.equal(x.memberRosterSha256,row.memberRosterSha256);assert.equal(x.scope,'profile');assert.equal(x.enabled,true)
  }
  assert.equal(owner.packages.length,6)
  const seed=json(journal);assert.equal(seed.schema,2);assert.equal(seed.kind,'canonical-fresh-schema2');assert.equal(seed.state,'done');assert.equal(seed.fullOwners.length,6)
  phase='ready'
  const newReceipt=sha(readFileSync(journal));return newReceipt
 }catch{
  primaryFailure=true
  const exit=currentExitReceipt(prior,observeStartupExitReceipt(exitPath))
  console.error('PAIR native startup failure evidence '+JSON.stringify(observer.snapshot({phase,elapsedMs:Math.round(performance.now()-begin),childExit:outcome,...exit})))
  throw Error('native canonical startup failed; see bounded startup evidence')
 }finally{
  try{
  if(ready)assert(child.exitCode===null&&child.signalCode===null,'native fixture supervisor ended before requested stop')
  if(child.exitCode===null&&child.signalCode===null){
   // Only the exact child we forked in the fresh fixture-owned base may
   // receive the ordinary Stop request; no kill or unrelated PID lookup.
   const statusPath=join(base,'status.json'),current=existsSync(statusPath)?json(statusPath):null
   if(current?.pid===child.pid&&current.pair===m.pair){
     run(node,[entry,'stop','--base',base],45000)
     const outcome=await deadline(ended,45000)
     if(ready){
       assert.deepEqual(outcome,{code:0,signal:null})
       const exit=json(join(base,'last-exit.json'));assert.equal(exit.nonce,current.nonce);assert.equal(exit.requested,true);assert.equal(exit.normal,true);assert.equal(exit.code,0)
       assert(!existsSync(statusPath))
     }
   }else if(ready)assert.fail('exact native fixture supervisor ownership lost')
  }
  }catch{
   console.error('PAIR native fixture ordinary cleanup unconfirmed')
   if(!primaryFailure)throw Error('native canonical ordinary stop unconfirmed')
  }
 }
}
const warm=await startStop('warm'),cold=await startStop('cold');assert.equal(cold,warm)
assert(!existsSync(join(profile,'profiles','web','pair-standard-seeds-v1.json')))
console.log(JSON.stringify({scope:'native-disposable-canonical-sealed-start',source:m.pair,manifestSha256,catalogSha256:m.profileStandardBundles.catalogSha256,seedJournalSha256:warm,ordinarySetup:true,ordinaryStartStop:2,realProfileOwners:6,releaseQualified:false,productionActivation:false,installAuthorized:false}))
