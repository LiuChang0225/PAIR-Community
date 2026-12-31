/** Tiny actual native Windows metadata-chain probe, not a product host.
 * Reuses exact locked Koffi extraction from e4f59824. The signed canonical
 * six-row descriptors are synthetic: no artifact, installer, actual user
 * profile, product writer/owner registration, permission or release. */
import assert from 'node:assert/strict'
import {createHash,generateKeyPairSync,sign} from 'node:crypto'
import {createRequire} from 'node:module'
import {lstatSync,realpathSync,mkdirSync,readdirSync,readFileSync,writeFileSync} from 'node:fs'
import {win32 as path} from 'node:path'
import {fileURLToPath,pathToFileURL} from 'node:url'
import {spawnSync} from 'node:child_process'
import {createWindowsUpdateMetadataProbe,createWindowsUpdateRenameProbe,createWindowsUpdateRevisionProbe,rejectWindowsUpdateMetadataResidue} from '../../distribution/enterprise-update/windows-update-publication.mjs'
import {readUpdatePhysical,updatePhysicalDirectory} from '../../distribution/enterprise-update/local-source.mjs'
import {intentAbsent} from '../../distribution/enterprise-update/intent-journal.mjs'
import {observeUpdateChannel,planReleaseUpdate} from '../../distribution/enterprise-update/release-contract.mjs'
import {revisionStore} from './immutable-update-revisions.mjs'
import {modelsSeedOrder} from '../../apps/pair-web/standard-profile-seeds.mjs'

const root='C:\\PAIR-QA',work=path.join(root,'update-publication'),sourceRoot=path.join(root,'notice-source')
const sha=b=>createHash('sha256').update(b).digest('hex'),sri=b=>'sha512-'+createHash('sha512').update(b).digest('base64')
const probeName='PAIR-QA-Notice-Topology-Probe',meeting='@pair/meeting-notes'
const feedScope={productId:'pair-canonical-windows-qualification',channel:'canonical-native-sealed',platform:'win32',arch:'x64'}
const packages=[
 {file:'koffi.tgz',name:'koffi',pin:'sha512-mRX6AMeeKCxSOeOopqAcLAl5jcNvge7NAG8l7rF/8gGJATI0tdHFYjteIdE0mGOtWdsrJOij+PjnP8Q9c1gwgA==',
  members:['package.json','index.cjs','src/koffi/index.cjs','src/koffi/src/static.cjs']},
 {file:'koffi-win32-x64.tgz',name:'@koromix/koffi-win32-x64',pin:'sha512-KqHPmvj6QILhNyI/To8QSihHsijeVGIYYPBOUnXEpcnH2LuLbargY4Hd6dDeTN3Z90uUUxN+1FWz1UnhVzFOiA==',
  members:['package.json','index.js','win32_x64/koffi.node']}
]
const physical=(p,dir)=>{
 const s=lstatSync(p,{bigint:true})
 assert(realpathSync(p)===p&&s.ino>0n&&s.dev>=0n&&!s.isSymbolicLink()&&(dir?s.isDirectory():s.isFile()&&s.nlink===1n))
 return {dev:String(s.dev),ino:String(s.ino),birth:String(s.birthtimeNs),size:String(s.size)}
}
const scope=()=>{
 assert(process.platform==='win32'&&process.arch==='x64'&&process.versions.node==='24.22.3')
 assert(process.env.GITHUB_ACTIONS==='true'&&process.env.RUNNER_ENVIRONMENT==='github-hosted'&&process.env.GITHUB_REPOSITORY==='LiuChang0225/PAIR-Community'&&
  process.env.GITHUB_REF==='refs/heads/qualification/windows-update-notice-topology-probe'&&process.env.GITHUB_EVENT_NAME==='push'&&/^[a-f0-9]{40}$/.test(process.env.GITHUB_SHA))
 const exe=path.join(root,'official-node','node-v24.22.3-win-x64','node.exe')
 assert(realpathSync(process.execPath)===exe&&physical(exe,false).size==='93944648')
 return physical(work,true)
}
function installExactMembers(){
 const lock=readFileSync(new URL('../../vendor/dsh/pnpm-lock.yaml',import.meta.url),'utf8')
 assert.equal(sha(Buffer.from(lock)),'88b40220178458517c960c51cecaa731983d906430e1f2ea82c61036cf7425e0')
 // System bsdtar runs only list and extract-to-stdout on the two immutable
 // archives. It never writes a path or evaluates any archive scripts.
 const tar=path.join(process.env.SystemRoot,'System32','tar.exe')
 assert(realpathSync(tar)===tar&&lstatSync(tar).isFile()&&!lstatSync(tar).isSymbolicLink())
 const run=(args,encoding)=>{const r=spawnSync(tar,args,{encoding,windowsHide:true,maxBuffer:16*1024*1024,timeout:15000})
  assert(!r.error&&r.status===0&&r.signal===null);return r.stdout}
 const nm=path.join(work,'node_modules');assert(intentAbsent(nm));mkdirSync(nm)
 for(const p of packages){
  assert(lock.includes(p.pin))
  const archive=path.join(work,p.file),bytes=readUpdatePhysical(work,p.file,16*1024*1024)
  assert(bytes.length>0&&bytes.length<=16*1024*1024&&sri(bytes)===p.pin);physical(archive,false)
  const listing=run(['-tf',archive],'utf8').split(/\r?\n/).filter(Boolean)
  const out=path.join(nm,...p.name.split('/'));mkdirSync(out,{recursive:true});physical(out,true)
  for(const name of p.members){
   const member='package/'+name
   assert.equal(listing.filter(x=>x===member).length,1)
   const detail=run(['-tvf',archive,member],'utf8').trim()
   assert(detail.startsWith('-')&&detail.endsWith(' '+member)&&!detail.includes('\n'),'exact ordinary archive member required')
   const data=run(['-xOf',archive,member],null)
   assert(Buffer.isBuffer(data)&&data.length>0&&data.length<=16*1024*1024)
   const target=path.join(out,...name.split('/'));mkdirSync(path.dirname(target),{recursive:true})
   writeFileSync(target,data,{flag:'wx'});physical(target,false);assert.equal(sha(readFileSync(target)),sha(data))
  }
  const manifest=JSON.parse(readFileSync(path.join(out,'package.json'),'utf8'))
  assert.equal(manifest.name,p.name);assert.equal(manifest.version,'3.1.1')
  if(p.name!=='koffi'){assert.deepEqual(manifest.os,['win32']);assert.deepEqual(manifest.cpu,['x64'])}
  assert.equal(sri(readUpdatePhysical(work,p.file,16*1024*1024)),p.pin)
  console.log(JSON.stringify({dependency:p.name,version:manifest.version,integrity:p.pin,members:p.members.length,scriptsExecuted:false}))
 }
}

// Exact canonical signed envelope shape, synthetic descriptors only.
// Publisher private key is ephemeral and never persisted or logged.
export function makeNoticeFeed(nowMs,{signedPrior=false}={}){
 assert(Number.isSafeInteger(nowMs)&&nowMs>1000)
 const sourceRevision='a'.repeat(40),hostVersion='0.4.0-rc.3',hostAbi='pair-native-windows-canonical-v2'
 const host={id:'pair-host',version:hostVersion,abi:hostAbi,dataSchema:'canonical-profile-v2',sourceRevision,
  manifestSha256:sha('synthetic host manifest'),artifact:{format:'windows-full-zip',bytes:1,sha256:sha('synthetic host archive')}}
 const row=(id,version)=>({id,version,sourceRevision,manifestSha256:sha('synthetic roster '+id+' '+version),artifact:{format:'cordis-tgz',bytes:1,sha256:sha('synthetic archive '+id+' '+version)},hostVersions:[hostVersion],hostAbi,dependencies:[]})
 const versions=['0.4.0-alpha.20','0.1.6','0.1.0-rc.9','0.4.0-rc.1-pair.12','0.4.0-rc.1-pair.7','0.4.0-alpha.20']
 const components=modelsSeedOrder.map((id,i)=>row(id,versions[i]))
 const bind=(a,b)=>{const source=components.find(x=>x.id===b);components.find(x=>x.id===a).dependencies.push({id:source.id,version:source.version,manifestSha256:source.manifestSha256})}
 bind('@pair/kb-lite','@pair/document-processing');bind(modelsSeedOrder.at(-1),modelsSeedOrder[0])
 const baselineDescriptor={...feedScope,sequence:1,releaseVersion:hostVersion,host,components},releaseSha256=sha(Buffer.from(JSON.stringify(baselineDescriptor)))
 const installed={...baselineDescriptor,releaseSha256},highWater={...feedScope,sequence:1,channelSha256:sha('synthetic prior channel'),releaseSha256}
 const {privateKey,publicKey}=generateKeyPairSync('ed25519'),spki=publicKey.export({format:'der',type:'spki'}),trust={...feedScope,publisherSpki:spki.toString('base64')}
 const envelope=value=>{const payload=Buffer.from(JSON.stringify(value));return Buffer.from(JSON.stringify({keyId:sha(spki),payload:payload.toString('base64'),signature:sign(null,payload,privateKey).toString('base64')}))}
 const release={schema:'pair-update-release/v1',...feedScope,sequence:2,releaseVersion:hostVersion,allowedFrom:[{sequence:1,releaseSha256}],host,
  components:components.map(x=>x.id===meeting?row(meeting,'0.4.0-rc.1-pair.13'):x),notes:'Synthetic metadata-only notice topology, no artifact or install.'}
 const releaseEnvelope=envelope(release),channelEnvelope=envelope({schema:'pair-update-channel/v1',...feedScope,sequence:2,issuedAt:nowMs-1000,expiresAt:nowMs+3600000,release:{sha256:sha(releaseEnvelope),bytes:releaseEnvelope.length}})
 if(signedPrior){
  const priorChannel=envelope({schema:'pair-update-channel/v1',...feedScope,sequence:1,issuedAt:nowMs-2000,expiresAt:nowMs+3600000,release:{sha256:installed.releaseSha256,bytes:1}})
  highWater.channelSha256=sha(priorChannel)
  const jumpChannel=envelope({schema:'pair-update-channel/v1',...feedScope,sequence:5,issuedAt:nowMs-1000,expiresAt:nowMs+3600000,release:{sha256:sha('synthetic missing successor release'),bytes:1}})
  return {installed,highWater,trust,releaseEnvelope,channelEnvelope,priorChannel,jumpChannel}
 }
 return {installed,highWater,trust,releaseEnvelope,channelEnvelope}
}

function layout(){
 const local=realpathSync(process.env.LOCALAPPDATA)
 assert(path.isAbsolute(local)&&local.slice(0,3).toUpperCase()==='C:\\'&&local!==root&&!local.startsWith(root+'\\'))
 physical(local,true)
 const base=path.join(local,probeName),data=path.join(base,'data'),home=path.join(data,'profile')
 return {local,base,data,home}
}
const fixedCode=x=>typeof x==='string'&&(/^(?:PAIR_UPDATE_[A-Z_]+|ERR_ASSERTION|EACCES|EPERM|EINVAL|ENOENT|EEXIST|EBUSY|EIO)$/.test(x))?x:'other'
const nativePhases=new Set(['admit-parent','compare-prior','stage-file','replace-file','move-new','final-file-flush','verify-old-backup','read-published','retire-exact-backup','finish','immutable-stage'])
const identityEqual=(a,b)=>['dev','ino','birth'].every(k=>a[k]===b[k])
const readHigh=home=>readUpdatePhysical(home,'high-water.json',1024*1024)
const independentRead=home=>{
 const child=spawnSync(process.execPath,[fileURLToPath(import.meta.url),'--read'],{encoding:'utf8',windowsHide:true,timeout:15000,maxBuffer:4096})
 assert(!child.error&&child.status===0&&child.signal===null)
 const raw=readHigh(home);assert.deepEqual(JSON.parse(child.stdout),{sequence:JSON.parse(raw).sequence,sha256:sha(raw)})
}

function heldRefusal(writer,home,prior,target,expected){
 const req=createRequire(path.join(work,'node_modules','koffi','package.json')),koffi=req('koffi'),kernel=koffi.load('kernel32.dll')
 const open=kernel.func('__stdcall','CreateFileW','intptr',['str16','uint32','uint32','void*','uint32','uint32','intptr']),close=kernel.func('__stdcall','CloseHandle','int',['intptr'])
 const held=open(path.join(home,'high-water.json'),0x80000000,1,null,3,0x00200000,0)
 assert(![0,0n,-1,-1n,0xffffffffffffffffn].includes(held))
 try{assert.throws(()=>writer.publish('high-water',target,expected),{code:'PAIR_UPDATE_WIN_NATIVE_OPEN'});assert(readHigh(home).equals(prior));rejectWindowsUpdateMetadataResidue(home)}
 finally{assert(close(held))}
}
function cControl(feed,prior,owner){
 // Identical signed metadata bytes and held-reader control on the original
 // separate C: probe topology. No shared writer, no activation authority.
 const home=path.join(work,'profile')
 assert(intentAbsent(home));mkdirSync(home);const homeIdentity=physical(home,true),sourceIdentity=physical(sourceRoot,true)
 const writer=createWindowsUpdateMetadataProbe({control:true,assertOwnerHeld(){assert(identityEqual(owner,physical(work,true))&&identityEqual(homeIdentity,physical(home,true))&&identityEqual(sourceIdentity,physical(sourceRoot,true)))}})
 const initial=writer.publish('high-water',prior,null);assert.equal(initial.digest,sha(prior));assert(readHigh(home).equals(prior))
 const channel=readUpdatePhysical(sourceRoot,'channel.json',1024*1024),old=JSON.parse(readHigh(home))
 const obs=observeUpdateChannel({channelEnvelope:channel,trust:feed.trust,installed:feed.installed,highWater:old,nowMs:Date.now()}),target=Buffer.from(JSON.stringify(obs.proposedHighWater))
 assert.equal(obs.sequence,2);heldRefusal(writer,home,prior,target,sha(prior))
 const published=writer.publish('high-water',target,sha(prior))
 assert.equal(published.digest,sha(target));assert.deepEqual(published.priorIdentity,initial.newIdentity)
 assert.equal(published.fileFlushed,true);assert.equal(published.aclPreserved,true);assert.equal(published.installAuthorized,false)
 assert(readHigh(home).equals(target));rejectWindowsUpdateMetadataResidue(home)
 assert.deepEqual(readdirSync(home),['high-water.json'])
}
function run(){
 let phase='scope',io,started,cControlPassed=false
 const readMetrics=()=>io===undefined?null:{...io,elapsedMs:Math.round((performance.now()-started)*1000)/1000}
 const mark=next=>{phase=next;console.log('PAIR_NOTICE_PHASE='+next)}
 try{
  const owner=scope(),p=layout()
  if(process.argv.length===3&&process.argv[2]==='--read'){
   phase='independent-read';physical(p.home,true);const raw=readHigh(p.home)
   console.log(JSON.stringify({sequence:JSON.parse(raw).sequence,sha256:sha(raw)}));return
  }
  assert.equal(process.argv.length,2)
  const exe=path.join(root,'official-node','node-v24.22.3-win-x64','node.exe')
  assert.equal(sha(readFileSync(exe)),'86fc4785327db5f5c7558dc6156c543b433c313e813a222e088086222ab4afa6')
  mark('fresh-disposable-roots')
  // Do not reopen or remove an existing profile/root; hosted job is disposable.
  assert(intentAbsent(p.base)&&intentAbsent(sourceRoot))
  for(const dir of [p.base,p.data,p.home,sourceRoot]){mkdirSync(dir);physical(dir,true)}
  for(const rel of ['objects','objects/sha256']){const d=path.join(sourceRoot,...rel.split('/'));mkdirSync(d);physical(d,true)}
  const roots=[{path:work,identity:owner},...([p.base,p.data,p.home,sourceRoot].map(path=>({path,identity:physical(path,true)})))]
  let active=true
  mark('exact-locked-native-dependency');installExactMembers()
  const writer=createWindowsUpdateMetadataProbe({assertOwnerHeld(){assert(active&&roots.every(r=>identityEqual(r.identity,physical(r.path,true))))}})
  mark('signed-source-metadata')
  const feed=makeNoticeFeed(Date.now()),prior=Buffer.from(JSON.stringify(feed.highWater))
  const releasePath='objects/sha256/'+sha(feed.releaseEnvelope)+'.json'
  writeFileSync(path.join(sourceRoot,...releasePath.split('/')),feed.releaseEnvelope,{flag:'wx'})
  writeFileSync(path.join(sourceRoot,'channel.json'),feed.channelEnvelope,{flag:'wx'})
  mark('c-control')
  try{cControl(feed,prior,owner);cControlPassed=true;console.log(JSON.stringify({scope:'native-windows-notice-topology-capability-only',phase:'c-control',passed:true}))}
  catch(error){console.log(JSON.stringify({scope:'native-windows-notice-topology-capability-only',phase:'c-control',passed:false,code:fixedCode(error?.code),nativePhase:nativePhases.has(error?.phase)?error.phase:null,causeCode:fixedCode(error?.causeCode),win32Error:Number.isInteger(error?.win32Error)&&error.win32Error>=0&&error.win32Error<=0xffffffff?error.win32Error:null}))}
  // The two roots are distinct. A failed C: control does not repair or
  // reuse its unknown writer; continue the independent LocalAppData probe.
  mark('native-new-high-water')
  const initial=writer.publish('high-water',prior,null)
  assert.equal(initial.digest,sha(prior));assert(initial.fileFlushed&&initial.aclPreserved&&initial.priorIdentity===null)
  assert(readHigh(p.home).equals(prior));independentRead(p.home)
  io={metadataAttempts:0,metadataReads:0,metadataBytes:0,archiveAttempts:0,archiveReads:0,archiveBytes:0}
  const meter=(kind,event,bytes)=>{assert(['metadata','archive'].includes(kind));io[kind+(event==='attempt'?'Attempts':'Reads')]++;if(event==='read')io[kind+'Bytes']+=bytes}
  started=performance.now()
  // Same ordered read/auth/advance/read/replan/recheck as the actual notice.
  mark('source-dir');updatePhysicalDirectory(sourceRoot)
  mark('prior-high-water-read');const oldRaw=readUpdatePhysical(p.home,'high-water.json',1024*1024,undefined,meter),old=JSON.parse(oldRaw)
  mark('channel-read');const channel=readUpdatePhysical(sourceRoot,'channel.json',1024*1024,undefined,meter)
  mark('channel-auth');const nowMs=Date.now(),obs=observeUpdateChannel({channelEnvelope:channel,trust:feed.trust,installed:feed.installed,highWater:old,nowMs})
  assert.equal(obs.sequence,2);assert.equal(obs.releaseObjectPath,releasePath)
  mark('high-water-cas')
  rejectWindowsUpdateMetadataResidue(p.home)
  const before=readUpdatePhysical(p.home,'high-water.json',1024*1024,undefined,meter);assert(before.equals(oldRaw))
  const target=Buffer.from(JSON.stringify(obs.proposedHighWater))
  // Held reader refuses before mutation, same native primitive and this exact
  // topology. No release read or native install occurs before real CAS.
  mark('held-destination-refusal');heldRefusal(writer,p.home,prior,target,sha(before))
  mark('high-water-publish')
  const published=writer.publish('high-water',target,sha(before))
  assert.equal(published.digest,sha(target));assert.equal(published.priorDigest,initial.digest)
  assert.deepEqual(published.priorIdentity,initial.newIdentity);assert.notEqual(published.newIdentity.id,initial.newIdentity.id)
  assert.equal(published.fileFlushed,true);assert.equal(published.aclPreserved,true);assert.equal(published.namespacePowerLossQualified,false);assert.equal(published.installAuthorized,false)
  mark('high-water-readback');rejectWindowsUpdateMetadataResidue(p.home)
  const readback=readUpdatePhysical(p.home,'high-water.json',1024*1024,undefined,meter);assert(readback.equals(target));independentRead(p.home)
  const highWater=JSON.parse(readUpdatePhysical(p.home,'high-water.json',1024*1024,undefined,meter));assert.deepEqual(highWater,obs.proposedHighWater)
  assert.equal(io.metadataReads,5,'No release read before durable CAS/readback')
  mark('release-read')
  const releaseEnvelope=readUpdatePhysical(sourceRoot,obs.releaseObjectPath,1024*1024,{bytes:obs.releaseBytes,sha256:obs.releaseSha256},meter)
  mark('release-plan')
  const plan=planReleaseUpdate({channelEnvelope:channel,releaseEnvelope,trust:feed.trust,installed:feed.installed,highWater,nowMs:Date.now()})
  assert.equal(plan.kind,'plugin-update');assert.equal(plan.downloads.length,1);assert.equal(plan.downloads[0].id,meeting);assert.equal(plan.downloads[0].version,'0.4.0-rc.1-pair.13')
  assert.equal(plan.artifactBytesVerified,false);assert.equal(plan.installAuthorized,false);assert.equal(plan.activationAuthorized,false)
  mark('channel-recheck');assert.equal(sha(readUpdatePhysical(sourceRoot,'channel.json',1024*1024,undefined,meter)),sha(channel))
  assert.equal(io.metadataAttempts,7);assert.equal(io.metadataReads,7);assert(io.metadataBytes>0)
  assert.equal(io.archiveAttempts,0);assert.equal(io.archiveReads,0);assert.equal(io.archiveBytes,0)
  // Probe elapsed includes explicit held-destination and separate readback
  // controls. It is not a product notice performance measurement.
  const measuredNotice=readMetrics()
  mark('stale-cas');assert.throws(()=>writer.publish('high-water',prior,sha(prior)),{code:'PAIR_UPDATE_STARTUP_CONFLICT'})
  assert(readHigh(p.home).equals(target));rejectWindowsUpdateMetadataResidue(p.home)
  mark('owner-refusal');active=false;assert.throws(()=>writer.publish('high-water',prior,sha(target)));active=true
  assert(readHigh(p.home).equals(target));independentRead(p.home);rejectWindowsUpdateMetadataResidue(p.home)
  assert.deepEqual(readdirSync(p.home),['high-water.json'])
  mark('both-controls');assert(cControlPassed)
  console.log(JSON.stringify({scope:'native-windows-notice-topology-capability-only',source:process.env.GITHUB_SHA,phase:'complete',exactDependencyCount:2,exactMembers:7,syntheticSignedCanonicalSequence:[1,2],localAppDataShapedProfile:true,sourceOnC:true,cControlPassed,heldDestinationRefused:true,nativeCasAndFileFlush:true,independentColdReadback:true,onlyMeetingMetadataChange:true,staleCasRefused:true,ownerRefused:true,readMetrics:measuredNotice,productOwnerQualified:false,artifactBytesVerified:false,releaseQualified:false,installAuthorized:false,powerLossQualified:false}))
 }catch(error){
  console.error(JSON.stringify({scope:'native-windows-notice-topology-capability-only',source:/^[a-f0-9]{40}$/.test(process.env.GITHUB_SHA??'')?process.env.GITHUB_SHA:null,phase,code:fixedCode(error?.code),nativePhase:nativePhases.has(error?.phase)?error.phase:null,causeCode:fixedCode(error?.causeCode),win32Error:Number.isInteger(error?.win32Error)&&error.win32Error>=0&&error.win32Error<=0xffffffff?error.win32Error:null,readMetrics:readMetrics(),cControlPassed,productOwnerQualified:false,artifactBytesVerified:false,releaseQualified:false,installAuthorized:false,powerLossQualified:false}))
  process.exitCode=1
 }
}
// Separate R3 mode. The R2 original replacement test remains available
// unchanged and its previous evidence is not reclassified.
function renameLayout(control){
 assert(typeof control==='boolean')
 const local=realpathSync(process.env.LOCALAPPDATA);physical(local,true)
 assert(local.slice(0,3).toUpperCase()==='C:\\')
 const base=control?path.join(work,'rename-control'):path.join(local,'PAIR-QA-Rename-Topology-Probe')
 const data=control?base:path.join(base,'data'),home=path.join(data,'profile')
 return {base,data,home,state:path.join(home,'.enterprise-update-qualification')}
}
function readRenameRole(control,role){
 assert(['intent','high-water'].includes(role))
 const p=renameLayout(control),parent=role==='intent'?p.state:p.home
 physical(parent,true)
 const prior=readdirSync(parent).filter(x=>new RegExp('^\\.pair-update-'+role+'-[a-f0-9]{8}-[a-f0-9]{4}-4[a-f0-9]{3}-[89ab][a-f0-9]{3}-[a-f0-9]{12}\\.prior$').test(x))
 assert(prior.length<=1)
 return {publishedSha256:sha(readUpdatePhysical(parent,role+'.json',1024*1024)),priorSha256:prior.length?sha(readUpdatePhysical(parent,prior[0],1024*1024)):null}
}
function independentRenameRead(control,role,wanted,prior=null){
 const child=spawnSync(process.execPath,[fileURLToPath(import.meta.url),'--rename-read',control?'control':'local',role],{encoding:'utf8',windowsHide:true,timeout:15000,maxBuffer:4096})
 assert(!child.error&&child.status===0&&child.signal===null)
 assert.deepEqual(JSON.parse(child.stdout),{publishedSha256:wanted,priorSha256:prior})
}
function runRename(){
 let phase='scope',topology='none'
 try{
  const owner=scope()
  if(process.argv[2]==='--rename-read'){
   assert(process.argv.length===5&&['control','local'].includes(process.argv[3]))
   console.log(JSON.stringify(readRenameRole(process.argv[3]==='control',process.argv[4])));return
  }
  assert(process.argv.length===3&&process.argv[2]==='--rename')
  assert.equal(sha(readFileSync(process.execPath)),'86fc4785327db5f5c7558dc6156c543b433c313e813a222e088086222ab4afa6')
  phase='exact-locked-dependencies';installExactMembers()
  const feed=makeNoticeFeed(Date.now()),current=Buffer.from(JSON.stringify(feed.highWater))
  const observed=observeUpdateChannel({...feed,nowMs:Date.now()})
  const next=Buffer.from(JSON.stringify(observed.proposedHighWater));assert.equal(observed.sequence,2)
  const jsonBytes=sequence=>Buffer.from(JSON.stringify({kind:'pair-disposable-rename-intent-probe',sequence,installAuthorized:false}))
  for(const control of [true,false]){
   topology=control?'c-control':'localappdata';phase='fresh-disposable-root'
   const p=renameLayout(control)
   assert(intentAbsent(p.base))
   const roots=[{path:work,identity:owner}]
   for(const d of new Set([p.base,p.data,p.home,p.state])){mkdirSync(d);roots.push({path:d,identity:physical(d,true)})}
   let active=true
   const writer=createWindowsUpdateRenameProbe({control,assertOwnerHeld(){assert(active&&roots.every(r=>identityEqual(r.identity,physical(r.path,true))))}})
   const pairs=[['high-water',current,next],['intent',jsonBytes(1),jsonBytes(2)]]
   for(const [role,prior,target] of pairs){
    const parent=role==='intent'?p.state:p.home,leaf=role+'.json',read=()=>readUpdatePhysical(parent,leaf,1024*1024)
    phase='initial-'+role
    const initial=writer.createInitial(role,prior);assert.equal(initial.digest,sha(prior));assert(initial.fileFlushed&&initial.aclPreserved)
    independentRenameRead(control,role,sha(prior))
    phase='held-destination-'+role
    const req=createRequire(path.join(work,'node_modules','koffi','package.json')),koffi=req('koffi'),kernel=koffi.load('kernel32.dll')
    const open=kernel.func('__stdcall','CreateFileW','intptr',['str16','uint32','uint32','void*','uint32','uint32','intptr']),close=kernel.func('__stdcall','CloseHandle','int',['intptr'])
    const h=open(path.join(parent,leaf),0x80000000,1,null,3,0x00200000,0)
    assert(![0,0n,-1,-1n,0xffffffffffffffffn].includes(h))
    try{assert.throws(()=>writer.replace(role,target,sha(prior)),{code:'PAIR_UPDATE_WIN_NATIVE_OPEN'});assert(read().equals(prior));rejectWindowsUpdateMetadataResidue(p.home)}
    finally{assert(close(h))}
    phase='stale-cas-'+role
    assert.throws(()=>writer.replace(role,target,sha('foreign expected')),{code:'PAIR_UPDATE_STARTUP_CONFLICT'})
    assert(read().equals(prior));rejectWindowsUpdateMetadataResidue(p.home)
    phase='owner-refusal-'+role
    active=false;try{assert.throws(()=>writer.replace(role,target,sha(prior)))}finally{active=true}
    assert(read().equals(prior));rejectWindowsUpdateMetadataResidue(p.home)
    phase='replace-'+role
    const proof=writer.replace(role,target,sha(prior));assert.deepEqual(proof,{publishedIdentityExact:true,priorStageBackupAclExact:true,oldDetachedIdentityAndBytesExact:true,independentReadbackExact:true,backupSeparateInode:true,backupRetired:true,fileFlushed:true,installAuthorized:false,powerLossQualified:false})
    independentRenameRead(control,role,sha(target));rejectWindowsUpdateMetadataResidue(p.home)
    console.log(JSON.stringify({scope:'native-windows-handle-rename-diagnostic',topology,role,...proof,ordinaryHeldDestinationRefusal:true,staleCasRefusal:true,ownerRefusal:true,freshProcessReadback:true,productOwnerQualified:false,originalNativeCreateReused:true,standardReplacePathInvoked:false,fullSaclQualified:false,releaseQualified:false}))
   }
   phase='controlled-interruption'
   const before=jsonBytes(2),after=jsonBytes(3)
   assert.throws(()=>writer.replace('intent',after,sha(before),true),e=>e?.code==='PAIR_UPDATE_WIN_PUBLICATION_UNKNOWN'&&e.phase==='controlled-interruption'&&e.causeCode==='PAIR_UPDATE_WIN_PROBE_INTERRUPTED')
   const retained=writer.observeRetained()
   assert.deepEqual(retained,{retainedPriorBytesExact:true,retainedIndependentBackupIdentityExact:true,retainedPriorAclExact:true,publishedBytesExact:true,publishedAclExact:true,installAuthorized:false})
   independentRenameRead(control,'intent',sha(after),sha(before))
   assert.throws(()=>rejectWindowsUpdateMetadataResidue(p.home),{code:'PAIR_UPDATE_WIN_PUBLICATION_UNKNOWN'})
   assert.throws(()=>writer.replace('intent',jsonBytes(4),sha(after)),{code:'PAIR_UPDATE_WIN_PUBLICATION_UNKNOWN'})
   console.log(JSON.stringify({scope:'native-windows-handle-rename-interruption-diagnostic',topology,...retained,retainedUnknownRefused:true,priorRecoverableByIndependentRead:true,controlledExceptionOnly:true,namespacePowerLossQualified:false,originalInodeBackup:false,productOwnerQualified:false,originalNativeCreateReused:true,standardReplacePathInvoked:false,fullSaclQualified:false,releaseQualified:false}))
  }
  console.log(JSON.stringify({scope:'native-windows-handle-rename-diagnostic',phase:'complete',bothTopologies:true,bothRoles:true,installAuthorized:false,releaseQualified:false,productOwnerQualified:false,originalNativeCreateReused:true,standardReplacePathInvoked:false,fullSaclQualified:false,powerLossQualified:false}))
 }catch(e){console.error(JSON.stringify({scope:'native-windows-handle-rename-diagnostic',topology,phase,code:fixedCode(e?.code),nativePhase:new Set(['admit-parent','compare-prior','create-exact-backup','create-exact-stage','pre-rename-cas','handle-rename','final-file-flush','independent-readback','controlled-interruption','retire-exact-backup','finish']).has(e?.phase)?e.phase:null,causeCode:fixedCode(e?.causeCode),win32Error:Number.isInteger(e?.win32Error)&&e.win32Error>=0&&e.win32Error<=0xffffffff?e.win32Error:null,installAuthorized:false,releaseQualified:false,productOwnerQualified:false,standardReplacePathInvoked:false,fullSaclQualified:false,powerLossQualified:false}));process.exitCode=1}
}
// R4: original signed channel policy and independently reopened immutable local
// generations. No package manager, artifact payload or real profile.
function revisionLayout(control){
 const local=realpathSync(process.env.LOCALAPPDATA);physical(local,true)
 const base=control?path.join(work,'revision-control'):path.join(local,'PAIR-QA-Revision-Topology-Probe')
 const data=control?base:path.join(base,'data'),home=path.join(data,'profile')
 return {base,data,home}
}
function runRevision(){
 let topology='none',phase='scope'
 try{
  const owner=scope()
  if(process.argv[2]==='--revision-read'){
   assert(process.argv.length===5&&['control','local'].includes(process.argv[3])&&/^[a-f0-9]{64}$/.test(process.argv[4]))
   const control=process.argv[3]==='control',home=revisionLayout(control).home,identity=physical(home,true)
   const io=createWindowsUpdateRevisionProbe({control,assertOwnerHeld(){assert(identityEqual(owner,physical(work,true))&&identityEqual(identity,physical(home,true)))}})
   try{const selected=revisionStore(io,process.argv[4]).inspect()
    console.log(JSON.stringify({highWater:sha(selected['high-water'].bytes),intent:sha(selected.intent.bytes)}))}
   catch(e){console.log(JSON.stringify({refused:fixedCode(e?.code)}))}
   return
  }
  assert(process.argv.length===3&&process.argv[2]==='--revision')
  const exe=path.join(root,'official-node','node-v24.22.3-win-x64','node.exe')
  assert.equal(sha(readFileSync(exe)),'86fc4785327db5f5c7558dc6156c543b433c313e813a222e088086222ab4afa6')
  installExactMembers()
  const feed=makeNoticeFeed(Date.now(),{signedPrior:true}),admission=sha(Buffer.from(JSON.stringify(feed.trust))),encode=x=>Buffer.from(JSON.stringify(x))
  const prior=observeUpdateChannel({...feed,channelEnvelope:feed.priorChannel,nowMs:Date.now()}).proposedHighWater
  assert.deepEqual(prior,feed.highWater)
  for(const control of [true,false]){
   topology=control?'c-control':'localappdata';phase='fresh-admission'
   const p=revisionLayout(control);assert(intentAbsent(p.base))
   const roots=[{path:work,identity:owner}]
   for(const d of new Set([p.base,p.data,p.home])){mkdirSync(d);roots.push({path:d,identity:physical(d,true)})}
   let active=true
   const io=createWindowsUpdateRevisionProbe({control,assertOwnerHeld(){assert(active&&roots.every(r=>identityEqual(r.identity,physical(r.path,true))))}})
   const store=revisionStore(io,admission,{freshAdmission:true})
   const independent=expected=>{
    const child=spawnSync(process.execPath,[fileURLToPath(import.meta.url),'--revision-read',control?'control':'local',admission],{encoding:'utf8',windowsHide:true,timeout:15000,maxBuffer:4096})
    assert(!child.error&&child.status===0&&child.signal===null);assert.deepEqual(JSON.parse(child.stdout),expected)
   }
   assert.throws(()=>store.inspect(),{code:'PAIR_UPDATE_REVISION_ORIGIN'})
   store.admitFresh();assert.throws(()=>store.admitFresh(),{code:'PAIR_UPDATE_REVISION_ORIGIN'})
   const h1=store.append('high-water',encode(prior),null),i1=store.append('intent',encode({state:'ready',sequence:1,installAuthorized:false}),null)
   const retained=()=>Object.fromEntries(io.list().map(n=>[n,io.witness(n)]))
   const initial=retained()
   phase='signed-sequence-two'
   const obs=observeUpdateChannel({...feed,highWater:JSON.parse(h1.bytes),nowMs:Date.now()})
   const h2=store.append('high-water',encode(obs.proposedHighWater),h1.digest)
   const beforeMissing=retained()
   // Signed head persisted before reading absent release or artifact.
   assert.equal(obs.sequence,2)
   assert.throws(()=>planReleaseUpdate({...feed,releaseEnvelope:undefined,highWater:JSON.parse(h2.bytes),nowMs:Date.now()}),{code:'PAIR_UPDATE_INCOMPLETE'})
   assert.deepEqual(retained(),beforeMissing)
   independent({highWater:sha(h2.bytes),intent:sha(i1.bytes)})
   const current=store.inspect()['high-water']
   assert.throws(()=>observeUpdateChannel({...feed,channelEnvelope:feed.priorChannel,highWater:JSON.parse(current.bytes),nowMs:Date.now()}),{code:'PAIR_UPDATE_ROLLBACK'})
   const same=observeUpdateChannel({...feed,highWater:JSON.parse(current.bytes),nowMs:Date.now()})
   assert.equal(store.append('high-water',encode(same.proposedHighWater),current.digest).digest,current.digest)
   assert.deepEqual(retained(),beforeMissing)
   assert.throws(()=>store.append('high-water',encode(prior),h1.digest),{code:'PAIR_UPDATE_STARTUP_CONFLICT'})
   assert.throws(()=>store.append('high-water',encode(prior),h2.digest),{code:'PAIR_UPDATE_ROLLBACK'})
   active=false;try{assert.throws(()=>store.append('intent',encode({state:'other'}),i1.digest))}finally{active=true}
   assert.deepEqual(retained(),beforeMissing)
   phase='signed-sequence-jump-and-rollback'
   const jump=observeUpdateChannel({...feed,channelEnvelope:feed.jumpChannel,highWater:JSON.parse(h2.bytes),nowMs:Date.now()})
   assert.equal(jump.sequence,5)
   const h3=store.append('high-water',encode(jump.proposedHighWater),h2.digest)
   const i2=store.append('intent',encode({state:'rollback-verified',sequence:1,installAuthorized:false}),i1.digest)
   assert.equal(JSON.parse(store.inspect()['high-water'].bytes).sequence,5)
   independent({highWater:sha(h3.bytes),intent:sha(i2.bytes)})
   for(const [n,witness] of Object.entries(initial))assert.deepEqual(io.witness(n),witness)
   phase='controlled-pending-interruption'
   const beforePending=retained()
   assert.throws(()=>store.append('intent',encode({state:'installing',sequence:5,installAuthorized:false}),i2.digest,{interrupt:true}),{code:'PAIR_UPDATE_REVISION_PENDING'})
   assert.throws(()=>store.inspect(),{code:'PAIR_UPDATE_REVISION_PENDING'})
   independent({refused:'PAIR_UPDATE_REVISION_PENDING'})
   assert.throws(()=>store.append('intent',encode({state:'ready'}),i2.digest),{code:'PAIR_UPDATE_REVISION_PENDING'})
   for(const [n,witness] of Object.entries(beforePending))assert.deepEqual(io.witness(n),witness)
   phase='invalid-latest-never-fallback'
   // Test-only corrupt completion, exclusively create (no prior mutation).
   io.create('intent-0003-commit.json',encode({invalid:true}))
   assert.throws(()=>store.inspect(),{code:'PAIR_UPDATE_REVISION_INVALID'})
   independent({refused:'PAIR_UPDATE_REVISION_INVALID'})
   for(const [n,witness] of Object.entries(beforePending))assert.deepEqual(io.witness(n),witness)
   console.log(JSON.stringify({scope:'native-windows-immutable-revisions-diagnostic',topology,signedSequences:[1,2,5],olderRejected:true,sameSequenceIdempotent:true,missingReleaseHighWaterRetained:true,staleCasRefused:true,ownerRefused:true,priorBytesRetained:true,priorIdentityAndAclRetained:true,invalidLatestColdRefused:true,rollbackHighWaterUnchanged:true,independentReadback:true,pendingColdRefused:true,productOwnerQualified:false,installAuthorized:false,releaseQualified:false,powerLossQualified:false}))
  }
  console.log(JSON.stringify({scope:'native-windows-immutable-revisions-diagnostic',phase:'complete',bothTopologies:true,productOwnerQualified:false,installAuthorized:false,releaseQualified:false,powerLossQualified:false}))
 }catch(e){console.error(JSON.stringify({scope:'native-windows-immutable-revisions-diagnostic',topology,phase,code:fixedCode(e?.code),causeCode:fixedCode(e?.causeCode),win32Error:Number.isInteger(e?.win32Error)?e.win32Error:null,installAuthorized:false,releaseQualified:false,powerLossQualified:false}));process.exitCode=1}
}
if(process.argv[1]&&pathToFileURL(process.argv[1]).href===import.meta.url){
 if(['--revision','--revision-read'].includes(process.argv[2]))runRevision();else if(['--rename','--rename-read'].includes(process.argv[2]))runRename();else run()
}
