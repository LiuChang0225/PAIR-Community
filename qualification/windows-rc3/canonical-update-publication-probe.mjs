/** Actual native Windows metadata publication capability only.
 * Exact locked upstream Koffi members from two pinned official tarballs;
 * no dependency installation, scripts, user data, installer or release. */
import assert from 'node:assert/strict'
import {createHash} from 'node:crypto'
import {createRequire} from 'node:module'
import {lstatSync,realpathSync,mkdirSync,readdirSync,readFileSync,writeFileSync,linkSync,unlinkSync,openSync,fsyncSync,closeSync} from 'node:fs'
import {win32 as path} from 'node:path'
import {fileURLToPath} from 'node:url'
import {spawnSync} from 'node:child_process'
import {createWindowsUpdateMetadataProbe} from '../../distribution/enterprise-update/windows-update-publication.mjs'
import {readUpdatePhysical} from '../../distribution/enterprise-update/local-source.mjs'
import {readIntent,intentAbsent} from '../../distribution/enterprise-update/intent-journal.mjs'

const root='C:\\PAIR-QA',work=path.join(root,'update-publication'),home=path.join(work,'profile'),state=path.join(home,'.enterprise-update-qualification')
const sha=b=>createHash('sha256').update(b).digest('hex'),sri=b=>'sha512-'+createHash('sha512').update(b).digest('base64')
const packages=[
 {file:'koffi.tgz',name:'koffi',pin:'sha512-mRX6AMeeKCxSOeOopqAcLAl5jcNvge7NAG8l7rF/8gGJATI0tdHFYjteIdE0mGOtWdsrJOij+PjnP8Q9c1gwgA==',
  members:['package.json','index.cjs','src/koffi/index.cjs','src/koffi/src/static.cjs']},
 {file:'koffi-win32-x64.tgz',name:'@koromix/koffi-win32-x64',pin:'sha512-KqHPmvj6QILhNyI/To8QSihHsijeVGIYYPBOUnXEpcnH2LuLbargY4Hd6dDeTN3Z90uUUxN+1FWz1UnhVzFOiA==',
  members:['package.json','index.js','win32_x64/koffi.node']}
]
const valid=v=>v&&Object.keys(v).sort().join('|')==='kind|phase'&&v.kind==='pair-update-native-capability-probe'&&['prior','target','stale'].includes(v.phase)
const value=phase=>({kind:'pair-update-native-capability-probe',phase})
const physical=(p,dir)=>{
 const s=lstatSync(p,{bigint:true})
 assert(realpathSync(p)===p&&s.ino>0n&&s.dev>=0n&&!s.isSymbolicLink()&&(dir?s.isDirectory():s.isFile()&&s.nlink===1n))
 return {dev:String(s.dev),ino:String(s.ino),birth:String(s.birthtimeNs),size:String(s.size)}
}
const scope=()=>{
 assert(process.platform==='win32'&&process.arch==='x64'&&process.versions.node==='24.22.3')
 assert(process.env.GITHUB_ACTIONS==='true'&&process.env.RUNNER_ENVIRONMENT==='github-hosted'&&process.env.GITHUB_REPOSITORY==='LiuChang0225/PAIR-Community'&&
  process.env.GITHUB_REF==='refs/heads/qualification/windows-update-publication-probe'&&process.env.GITHUB_EVENT_NAME==='push'&&/^[a-f0-9]{40}$/.test(process.env.GITHUB_SHA))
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
const readBoth=()=>{
 const i=readIntent(state,valid),h=readUpdatePhysical(home,'high-water.json',1024*1024)
 assert(i&&valid(JSON.parse(h)))
 return {intent:i.digest,highWater:sha(h),intentPhase:i.v.phase,highWaterPhase:JSON.parse(h).phase}
}
function independentRead(expected){
 const child=spawnSync(process.execPath,[fileURLToPath(import.meta.url),'--read'],{encoding:'utf8',windowsHide:true,timeout:15000,maxBuffer:4096})
 assert(!child.error&&child.status===0&&child.signal===null)
 assert.deepEqual(JSON.parse(child.stdout),expected)
}
// Diagnostic only. Each comparison has a NEW independent leaf and never
// retries a failed move. The product primitive and its sharing policy are
// untouched. In particular the unheld reference is not an admissible writer.
function diagnoseMoveSharing(owner){
 const req=createRequire(path.join(work,'node_modules','koffi','package.json')),koffi=req('koffi')
 const kernel=koffi.load('kernel32.dll'),adv=koffi.load('advapi32.dll')
 const k=(name,type,args)=>kernel.func('__stdcall',name,type,args)
 const a=(name,type,args)=>adv.func('__stdcall',name,type,args)
 const open=k('CreateFileW','intptr',['str16','uint32','uint32','void*','uint32','uint32','intptr'])
 const close=k('CloseHandle','int',['intptr']),info=k('GetFileInformationByHandleEx','int',['intptr','int','void*','uint32'])
 const final=k('GetFinalPathNameByHandleW','uint32',['intptr','void*','uint32','uint32'])
 const move=k('MoveFileExW','int',['str16','str16','uint32']),error=k('GetLastError','uint32',[])
 const flush=k('FlushFileBuffers','int',['intptr']),free=k('LocalFree','intptr',['intptr'])
 const security=a('GetSecurityInfo','uint32',['intptr','int','uint32','void*','void*','void*','void*','void*'])
 const sidLength=a('GetLengthSid','uint32',['void*']),control=a('GetSecurityDescriptorControl','int',['void*','void*','void*'])
 const extended=p=>'\\\\?\\'+p
 const validHandle=h=>![0,0n,-1,-1n,0xffffffffffffffffn].includes(h)
 const sameIdentity=(x,y)=>['dev','ino','birth'].every(k=>x[k]===y[k])
 const assertOwner=()=>assert(sameIdentity(owner,physical(work,true)))
 const acl=h=>{
  const o=Buffer.alloc(8),d=Buffer.alloc(8),s=Buffer.alloc(8)
  assert.equal(security(h,1,5,o,null,d,null,s),0)
  const descriptor=koffi.decode(s,'void *');assert(descriptor)
  try{
   const sid=koffi.decode(o,'void *'),dacl=koffi.decode(d,'void *');assert(sid&&dacl)
   const sidLen=sidLength(sid),aclLen=Buffer.from(koffi.decode(dacl,'uint8_t',8)).readUInt16LE(2)
   const ctrl=Buffer.alloc(2),rev=Buffer.alloc(4)
   assert(sidLen>=8&&sidLen<=68&&aclLen>=8&&aclLen<=65535&&control(descriptor,ctrl,rev)&&(ctrl.readUInt16LE(0)&4))
   return sha(Buffer.concat([Buffer.from(koffi.decode(sid,'uint8_t',sidLen)),Buffer.from(koffi.decode(dacl,'uint8_t',aclLen)),ctrl]))
  }finally{assert(!free(descriptor))}
 }
 const observe=(h,p,dir)=>{
  const get=(kind,size)=>{const b=Buffer.alloc(size);assert(info(h,kind,b,size));return b}
  const id=get(18,24),std=get(1,24),tag=get(9,8),attrs=tag.readUInt32LE(0)
  assert(id.readBigUInt64LE(0)!==0n&&id.subarray(8).some(x=>x!==0)&&std[20]===0&&std[21]===(dir?1:0)&&
   Boolean(attrs&0x10)===dir&&!(attrs&(0x400|0x1000|0x40000|0x400000|0x10000|0x40))&&tag.readUInt32LE(4)===0&&
   std.readUInt32LE(16)>0&&(dir||std.readUInt32LE(16)===1))
  const name=Buffer.alloc(32768*2),n=final(h,name,32768,0)
  assert(n>0&&n<32768&&name.subarray(0,n*2).toString('utf16le')===extended(p))
  return {id:id.toString('hex'),acl:acl(h)}
 }
 const results=[]
 for(const mode of ['strict-parent-share','leaf-parent-write-share','unheld-reference']){
  phase='move-sharing-'+mode;assertOwner()
  const leaf=path.join(work,'diagnostic-'+mode)
  assert(intentAbsent(leaf));mkdirSync(leaf);const leafIdentity=physical(leaf,true)
  const stage=path.join(leaf,'stage.json'),dest=path.join(leaf,'target.json')
  const data=Buffer.from('{"kind":"move-sharing-diagnostic"}')
  const handles=[],parents=[]
  const take=(p,desired,share,extra=0)=>{
   const h=open(extended(p),desired>>>0,share,null,3,(0x00200000|extra)>>>0,0)
   assert(validHandle(h));handles.push(h);return h
  }
  const drop=h=>{const i=handles.lastIndexOf(h);assert(i>=0);handles.splice(i,1);assert(close(h))}
  const checkParents=()=>{assertOwner();assert(sameIdentity(leafIdentity,physical(leaf,true)))
   for(const p of parents)assert.deepEqual(observe(p.handle,p.path,true),p.before)}
  try{
   let current=leaf.slice(0,3)
   for(const part of ['',...leaf.slice(3).split('\\')]){
    if(part)current=path.join(current,part)
    // No DELETE sharing in either held case. Only the destination leaf
    // is different in the second case; all other handles are identical.
    const share=current===leaf&&mode==='leaf-parent-write-share'?3:1
    const h=take(current,0x80000000,share,0x02000000)
    parents.push({path:current,handle:h,before:observe(h,current,true)})
   }
   checkParents()
   const fd=openSync(stage,'wx',0o600)
   try{writeFileSync(fd,data);fsyncSync(fd)}finally{closeSync(fd)}
   const stageIdentity=physical(stage,false),h=take(stage,0xc0000000,1,0x80000000),prepared=observe(h,stage,false)
   assert.deepEqual(readUpdatePhysical(leaf,'stage.json',1024),data)
   assert(flush(h));drop(h);checkParents();assert(intentAbsent(dest))
   if(mode==='unheld-reference')for(const p of [...parents].reverse())drop(p.handle)
   assertOwner()
   const moved=Boolean(move(extended(stage),extended(dest),8))
   const win32Error=moved?0:error() // capture immediately
   console.log(JSON.stringify({mode,phase:'native-move-return',moved,win32Error}))
   const retained=moved?dest:stage
   assert(intentAbsent(moved?stage:dest))
   assert(sameIdentity(stageIdentity,physical(retained,false)))
   const read=take(retained,0x80000000,1),after=observe(read,retained,false)
   assert.deepEqual(after,prepared)
   assert.deepEqual(readUpdatePhysical(leaf,path.basename(retained),1024),data);drop(read)
   if(mode==='unheld-reference')for(const p of parents)p.handle=take(p.path,0x80000000,1,0x02000000)
   checkParents()
   const row={mode,moved,win32Error,exactBytes:true,exactFileIdentity:true,exactAcl:true,exactParents:true,noDeleteShareInHeldCases:true}
   results.push(row);console.log(JSON.stringify(row))
  }finally{while(handles.length)assert(close(handles.pop()))}
 }
 console.log(JSON.stringify({scope:'native-windows-move-sharing-diagnostic-only',phase:'complete',source:process.env.GITHUB_SHA,
  results,productPrimitiveInvoked:false,releaseQualified:false,installAuthorized:false,powerLossQualified:false}))
}
const fixedCode=x=>typeof x==='string'&&(/^(?:PAIR_UPDATE_[A-Z_]+|ERR_ASSERTION|EACCES|EPERM|EINVAL|ENOENT|EEXIST|EBUSY|EIO)$/.test(x))?x:'other'
let phase='scope'
try{
 const owner=scope()
 if(process.argv.length===3&&process.argv[2]==='--read'){
  phase='independent-read';physical(home,true);physical(state,true);console.log(JSON.stringify(readBoth()))
 }else{
  assert(process.argv.length===2||(process.argv.length===3&&process.argv[2]==='--diagnose-move-sharing'))
  const exe=path.join(root,'official-node','node-v24.22.3-win-x64','node.exe')
  assert.equal(sha(readFileSync(exe)),'86fc4785327db5f5c7558dc6156c543b433c313e813a222e088086222ab4afa6')
  phase='exact-locked-native-dependency';installExactMembers()
  if(process.argv[2]==='--diagnose-move-sharing'){
   phase='move-sharing-diagnostic';diagnoseMoveSharing(owner)
  }else{
  phase='create-disposable-profile';assert(intentAbsent(home));mkdirSync(home);mkdirSync(state)
  const profile=physical(home,true),stateIdentity=physical(state,true),sameIdentity=(a,b)=>['dev','ino','birth'].every(k=>a[k]===b[k])
  let active=true
  const writer=createWindowsUpdateMetadataProbe({assertOwnerHeld(){assert(active&&sameIdentity(owner,physical(work,true))&&sameIdentity(profile,physical(home,true))&&sameIdentity(stateIdentity,physical(state,true)))}})
  const prior=Buffer.from(JSON.stringify(value('prior'))),target=Buffer.from(JSON.stringify(value('target')))
  phase='native-new-intent';const i0=writer.publish('intent',prior,null)
  phase='native-new-high-water';const h0=writer.publish('high-water',prior,null)
  for(const r of [i0,h0]){assert.equal(r.digest,sha(prior));assert.equal(r.fileFlushed,true);assert.equal(r.aclPreserved,true);assert.equal(r.priorIdentity,null)}
  const initial=readBoth();assert.deepEqual(initial,{intent:sha(prior),highWater:sha(prior),intentPhase:'prior',highWaterPhase:'prior'});independentRead(initial)
  phase='refuse-held-destination'
  // A live external reader which does not share DELETE must block before
  // a new stage or native replacement. Scope limited to the one fixture file.
  const req=createRequire(path.join(work,'node_modules','koffi','package.json')),koffi=req('koffi'),kernel=koffi.load('kernel32.dll')
  const open=kernel.func('__stdcall','CreateFileW','intptr',['str16','uint32','uint32','void*','uint32','uint32','intptr'])
  const close=kernel.func('__stdcall','CloseHandle','int',['intptr'])
  const handle=open(path.join(state,'intent.json'),0x80000000,1,null,3,0x00200000,0)
  assert(handle!==0&&handle!==0n&&handle!==-1&&handle!==-1n&&handle!==0xffffffffffffffffn)
  try{assert.throws(()=>writer.publish('intent',target,sha(prior)),{code:'PAIR_UPDATE_WIN_NATIVE_OPEN'})
    assert.deepEqual(readBoth(),initial);assert.deepEqual(readdirSync(state),['intent.json'])}
  finally{assert(close(handle))}
  phase='native-replace-intent';const i1=writer.publish('intent',target,i0.digest)
  phase='native-replace-high-water';const h1=writer.publish('high-water',target,h0.digest)
  for(const [before,after] of [[i0,i1],[h0,h1]]){
   assert.equal(after.priorDigest,before.digest);assert.deepEqual(after.priorIdentity,before.newIdentity)
   assert.notEqual(after.newIdentity.id,before.newIdentity.id);assert.equal(after.digest,sha(target));assert.equal(after.fileFlushed,true);assert.equal(after.aclPreserved,true)
   assert.equal(after.namespacePowerLossQualified,false);assert.equal(after.installAuthorized,false)
  }
  const selected=readBoth();assert.deepEqual(selected,{intent:sha(target),highWater:sha(target),intentPhase:'target',highWaterPhase:'target'});independentRead(selected)
  phase='stale-cas';assert.throws(()=>writer.publish('intent',prior,i0.digest),{code:'PAIR_UPDATE_STARTUP_CONFLICT'})
  assert.throws(()=>writer.publish('high-water',prior,h0.digest),{code:'PAIR_UPDATE_STARTUP_CONFLICT'})
  assert.deepEqual(readBoth(),selected);independentRead(selected)
  assert.deepEqual(readdirSync(state),['intent.json']);assert.deepEqual(readdirSync(home).sort(),['.enterprise-update-qualification','high-water.json'].sort())
  phase='refuse-multi-link-metadata'
  const highPath=path.join(home,'high-water.json'),twin=path.join(home,'probe-hardlink.json')
  assert(intentAbsent(twin));linkSync(highPath,twin)
  const linked=lstatSync(twin,{bigint:true}),original=lstatSync(highPath,{bigint:true})
  assert(linked.nlink===2n&&linked.dev===original.dev&&linked.ino===original.ino)
  try{assert.throws(()=>writer.publish('high-water',prior,h1.digest),{code:'PAIR_UPDATE_WIN_PATH_UNQUALIFIED'});assert.equal(sha(readFileSync(highPath)),sha(target))}
  finally{const observed=lstatSync(twin,{bigint:true});assert(observed.dev===linked.dev&&observed.ino===linked.ino&&observed.nlink===2n);unlinkSync(twin)}
  assert.deepEqual(readBoth(),selected)
  phase='owner-refusal';active=false;assert.throws(()=>writer.publish('intent',prior,i1.digest));active=true
  assert.deepEqual(readBoth(),selected)
  phase='retained-unknown-refusal'
  const residue='.pair-update-intent-12345678-1234-4234-8234-123456789abc.partial',residuePath=path.join(state,residue)
  writeFileSync(residuePath,prior,{flag:'wx'})
  assert.throws(()=>writer.publish('intent',prior,i1.digest),{code:'PAIR_UPDATE_WIN_PUBLICATION_UNKNOWN'})
  assert.deepEqual(readBoth(),selected);assert.deepEqual(readFileSync(residuePath),prior)
  console.log(JSON.stringify({scope:'native-windows-update-publication-capability-only',source:process.env.GITHUB_SHA,phase:'complete',exactDependencyCount:2,exactMembers:7,
   nativeNewBoth:true,nativeReplaceBoth:true,nativeFileFlushAndReadback:true,nativeAclPreserved:true,heldDestinationRefused:true,staleCasRefused:true,hardlinkRefused:true,ownerRefused:true,
   retainedUnknownRefused:true,independentColdReadback:true,priorSha256:sha(prior),targetSha256:sha(target),releaseQualified:false,installAuthorized:false,powerLossQualified:false}))
  }
 }
}catch(error){
 console.error(JSON.stringify({scope:process.argv[2]==='--diagnose-move-sharing'?'native-windows-move-sharing-diagnostic-only':'native-windows-update-publication-capability-only',source:/^[a-f0-9]{40}$/.test(process.env.GITHUB_SHA)?process.env.GITHUB_SHA:null,
  phase,code:fixedCode(error?.code),nativePhase:typeof error?.phase==='string'&&/^[a-z-]{1,40}$/.test(error.phase)?error.phase:null,
  causeCode:fixedCode(error?.causeCode),win32Error:Number.isInteger(error?.win32Error)&&error.win32Error>=0&&error.win32Error<=0xffffffff?error.win32Error:null,
  releaseQualified:false,installAuthorized:false,powerLossQualified:false}))
 process.exitCode=1
}
