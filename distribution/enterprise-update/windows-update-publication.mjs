/** Ordinary local NTFS update metadata publication. This is an updater-only
 * primitive, not a lock, installer, session authority or power-loss promise.
 * The existing exclusive Carrier/profile owner must hold its original lease.
 * Native calls: https://learn.microsoft.com/windows/win32/api/winbase/nf-winbase-replacefilew
 * https://learn.microsoft.com/windows/win32/api/winbase/nf-winbase-movefileexw
 * https://learn.microsoft.com/windows/win32/api/fileapi/nf-fileapi-flushfilebuffers
 * ReplaceFileW WRITE_THROUGH is unsupported. Native returned completion,
 * exact regular file flush and independent name/identity/content re-observation
 * are required; no parent directory flush equivalence is asserted.
 */
import {createHash,randomUUID} from 'node:crypto'
import {createRequire} from 'node:module'
import {win32 as path,join as localJoin,basename as localBasename} from 'node:path'
import {release as osRelease} from 'node:os'
import {fileURLToPath} from 'node:url'
import {lstatSync,fstatSync,realpathSync,readdirSync,readFileSync,openSync,writeFileSync,fsyncSync,closeSync,mkdirSync} from 'node:fs'
import {readUpdatePhysical,updatePhysicalDirectory} from './local-source.mjs'
import {isCanonicalWindowsQualificationChangeSet} from './release-contract.mjs'
const sha=b=>createHash('sha256').update(b).digest('hex'),hex=x=>typeof x==='string'&&/^[a-f0-9]{64}$/.test(x)
const fail=(code,win32Error)=>{const e=Object.assign(Error(code),{code});if(Number.isInteger(win32Error)&&win32Error>=0&&win32Error<=0xffffffff)e.win32Error=win32Error;throw e}
const check=(v,code='PAIR_UPDATE_WIN_PATH_UNQUALIFIED')=>{if(!v)fail(code)}
const ordinary=p=>typeof p==='string'&&p.isWellFormed()&&/^[A-Za-z]:\\/.test(p)&&!p.includes('/')&&p.length<32760&&path.normalize(p)===p&&
 p.slice(3).split('\\').every(n=>n&&!/[<>:"|?*\x00-\x1f]/u.test(n)&&!/[ .]$/u.test(n)&&!/^(?:CON|PRN|AUX|NUL|CLOCK\$|CONIN\$|CONOUT\$|COM[1-9¹²³]|LPT[1-9¹²³])(?:\.|$)/iu.test(n))
const uuid=x=>typeof x==='string'&&/^[a-f0-9]{8}-[a-f0-9]{4}-4[a-f0-9]{3}-[89ab][a-f0-9]{3}-[a-f0-9]{12}$/.test(x)
// Exact two mutable updater metadata roles, no arbitrary destination.
export function windowsUpdateMetadataNames(profileRoot,role,nonce){
 check(ordinary(profileRoot)&&path.basename(profileRoot)==='profile'&&['intent','high-water'].includes(role)&&uuid(nonce))
 const parent=role==='intent'?path.join(profileRoot,'.enterprise-update-qualification'):profileRoot
 const stem=role==='intent'?'intent':'high-water',prefix='.pair-update-'+stem+'-'
 return Object.freeze({parent,leaf:stem+'.json',stage:prefix+nonce+'.partial',backup:prefix+nonce+'.prior',prefix})
}
function nativePlatform(){
 check(process.platform==='win32'&&process.arch==='x64'&&Number(osRelease().split('.')[2])>=26100,'PAIR_UPDATE_WIN_PLATFORM_UNQUALIFIED')
}
const absent=p=>{try{lstatSync(p);return false}catch(e){if(e?.code==='ENOENT')return true;throw e}}
const invalid=h=>h===0||h===0n||h===-1||h===-1n||h===0xffffffffffffffffn
const extended=p=>'\\\\?\\'+p
const pointerPresent=p=>p!==null&&p!==undefined&&p!==0&&p!==0n
function api(req){
 const entry=req.resolve('koffi'),pkg=JSON.parse(readFileSync(path.join(path.dirname(entry),'package.json'),'utf8'))
 check(pkg.name==='koffi'&&pkg.version==='3.1.1','PAIR_UPDATE_WIN_NATIVE_DEPENDENCY')
 const koffi=req('koffi'),kernel=koffi.load('kernel32.dll'),adv=koffi.load('advapi32.dll')
 const k=(n,t,a)=>kernel.func('__stdcall',n,t,a),a=(n,t,args)=>adv.func('__stdcall',n,t,args)
 return {
  koffi,open:k('CreateFileW','intptr',['str16','uint32','uint32','void*','uint32','uint32','intptr']),
  close:k('CloseHandle','int',['intptr']),info:k('GetFileInformationByHandleEx','int',['intptr','int','void*','uint32']),
  final:k('GetFinalPathNameByHandleW','uint32',['intptr','void*','uint32','uint32']),
  drive:k('GetDriveTypeW','uint32',['str16']),volume:k('GetVolumeInformationByHandleW','int',['intptr','void*','uint32','void*','void*','void*','void*','uint32']),
  error:k('GetLastError','uint32',[]),flush:k('FlushFileBuffers','int',['intptr']),
  move:k('MoveFileExW','int',['str16','str16','uint32']),
  replace:k('ReplaceFileW','int',['str16','str16','str16','uint32','void*','void*']),
  setInfo:k('SetFileInformationByHandle','int',['intptr','int','void*','uint32']),
  free:k('LocalFree','intptr',['intptr']),
  security:a('GetSecurityInfo','uint32',['intptr','int','uint32','void*','void*','void*','void*','void*']),
  sidLength:a('GetLengthSid','uint32',['void*']),
  control:a('GetSecurityDescriptorControl','int',['void*','void*','void*'])
 }
}
const ACCESS_READ=0x80000000,ACCESS_WRITE=0xc0000000,DELETE=0x00010000,READ_SHARE=1,WRITE_SHARE=2,DELETE_SHARE=4
const NO_FOLLOW=0x00200000,DIRECTORY=0x02000000,WRITE_THROUGH=0x80000000
const FORBIDDEN=0x400|0x1000|0x40000|0x400000|0x10000|0x40
const same=(a,b)=>a.id===b.id&&a.volume===b.volume
const sameNode=(a,b)=>['dev','ino','birthtimeNs','size','nlink'].every(k=>a[k]===b[k])
function observe(k,h,expectedPath,isDirectory){
 const info=(cls,size)=>{const b=Buffer.alloc(size);if(!k.info(h,cls,b,size))fail('PAIR_UPDATE_WIN_HANDLE_INFO',k.error());return b}
 const id=info(18,24),std=info(1,24),tag=info(9,8),attrs=tag.readUInt32LE(0)
 const volume=id.readBigUInt64LE(0),fileId=id.subarray(8).toString('hex'),size=std.readBigInt64LE(8)
 check(volume!==0n&&fileId!=='0'.repeat(32)&&size>=0n&&(attrs&FORBIDDEN)===0&&tag.readUInt32LE(4)===0&&
   std[20]===0&&std[21]===(isDirectory?1:0)&&Boolean(attrs&0x10)===isDirectory&&std.readUInt32LE(16)>0&&
   (isDirectory||std.readUInt32LE(16)===1))
 const buf=Buffer.alloc(32768*2),len=k.final(h,buf,32768,0)
 if(len===0||len>=32768)fail('PAIR_UPDATE_WIN_FINAL_PATH',k.error())
 check(buf.subarray(0,len*2).toString('utf16le')===extended(expectedPath),'PAIR_UPDATE_WIN_FINAL_PATH')
 return {volume:String(volume),id:fileId,size:String(size)}
}
// Preserve actual native owner/DACL, not arbitrary security descriptor text.
// The admitted profile's existing ordinary-access policy remains separate.
function acl(k,h){
 const owner=Buffer.alloc(8),dacl=Buffer.alloc(8),sd=Buffer.alloc(8)
 const e=k.security(h,1,1|4,owner,null,dacl,null,sd)
 if(e!==0)fail('PAIR_UPDATE_WIN_ACL',e)
 const descriptor=k.koffi.decode(sd,'void *')
 check(pointerPresent(descriptor),'PAIR_UPDATE_WIN_ACL')
 try{
  const sid=k.koffi.decode(owner,'void *'),access=k.koffi.decode(dacl,'void *')
  check(pointerPresent(sid)&&pointerPresent(access),'PAIR_UPDATE_WIN_ACL')
  const sidLen=k.sidLength(sid),header=Buffer.from(k.koffi.decode(access,'uint8_t',8)),aclLen=header.readUInt16LE(2)
  const ctrl=Buffer.alloc(2),revision=Buffer.alloc(4)
  check(sidLen>=8&&sidLen<=68&&aclLen>=8&&aclLen<=65535&&k.control(descriptor,ctrl,revision),'PAIR_UPDATE_WIN_ACL')
  // Present non-null DACL; preserve owner, ACE bytes and protection/inheritance flags.
  check((ctrl.readUInt16LE(0)&4)!==0,'PAIR_UPDATE_WIN_ACL')
  const identity=Buffer.concat([Buffer.from(k.koffi.decode(sid,'uint8_t',sidLen)),Buffer.from(k.koffi.decode(access,'uint8_t',aclLen)),ctrl])
  return sha(identity)
 }finally{if(pointerPresent(k.free(descriptor)))fail('PAIR_UPDATE_WIN_ACL_CLOSE')}
}
const productWriters=new WeakMap()
export function requireWindowsUpdatePublication(writer,profileRoot){
 nativePlatform()
 const authority=productWriters.get(writer)
 check(authority?.profileRoot===profileRoot&&authority.revision!==true,'PAIR_UPDATE_WIN_OWNER_REQUIRED')
 authority.assertOwnerHeld()
 return writer
}
// Closed, read-only residue veto even when the metadata happens to parse.
// No cleanup, recovery, or inferred success from another physical name.
export function rejectWindowsUpdateMetadataResidue(profileRoot){
 check(localBasename(profileRoot)==='profile','PAIR_UPDATE_WIN_OWNER_REQUIRED')
 const state=localJoin(profileRoot,'.enterprise-update-qualification')
 for(const [directory,prefix] of [[profileRoot,'.pair-update-high-water-'],[state,'.pair-update-intent-']]){
  if(absent(directory))continue
  updatePhysicalDirectory(directory)
  check(!readdirSync(directory).some(name=>name.startsWith(prefix)),'PAIR_UPDATE_WIN_PUBLICATION_UNKNOWN')
 }
}
// Same fixed signed stage roster on live publication and cold selection.
// Directory/file durability is never inferred from names alone.
export function inspectWindowsUpdateStagePaths(profileRoot,generation,verified,highWater){
 const changed=verified?.verifiedChanged
 check(localBasename(profileRoot)==='profile'&&typeof generation==='string'&&/^[a-f0-9]{8}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{12}$/.test(generation)&&
   isCanonicalWindowsQualificationChangeSet(changed)&&changed.every(row=>hex(row.artifactSha256)&&Number.isSafeInteger(row.bytes)&&row.bytes>0&&row.bytes<=96*1024*1024)&&
   new Set(changed.map(row=>row.artifactSha256)).size===changed.length&&
   hex(highWater?.channelSha256)&&hex(highWater?.releaseSha256)&&verified.releaseSha256===highWater.releaseSha256,'PAIR_UPDATE_WIN_METADATA')
 const stage=localJoin(profileRoot,'.enterprise-update-qualification',generation),objects=localJoin(stage,'objects'),hashRoot=localJoin(objects,'sha256')
 const files=[{root:stage,leaf:'channel.json',digest:highWater.channelSha256,limit:1024*1024},
   {root:hashRoot,leaf:highWater.releaseSha256+'.json',digest:highWater.releaseSha256,limit:1024*1024},
   ...changed.map(row=>({root:hashRoot,leaf:row.artifactSha256+'.tgz',digest:row.artifactSha256,limit:96*1024*1024,bytes:row.bytes}))]
 const exactNames=(dir,names)=>{updatePhysicalDirectory(dir);check(readdirSync(dir).sort().join('|')===names.sort().join('|'),'PAIR_UPDATE_WIN_STAGE_CHANGED')}
 exactNames(stage,['channel.json','objects']);exactNames(objects,['sha256']);exactNames(hashRoot,files.slice(1).map(x=>x.leaf))
 return Object.freeze({hashRoot,files:Object.freeze(files.map(Object.freeze))})
}
function makeWriter(k,profileRoot,assertOwnerHeld){
 check(typeof assertOwnerHeld==='function','PAIR_UPDATE_WIN_OWNER_REQUIRED')
 check(ordinary(profileRoot)&&path.basename(profileRoot)==='profile')
 let poisoned=false
 const assertOwner=()=>{check(!poisoned,'PAIR_UPDATE_WIN_PUBLICATION_UNKNOWN');assertOwnerHeld()}
 // No persistent or competing lock. These are bounded native path handles
 // under the caller's one existing owner lease, released after the operation.
 const confirmStagedGeneration=(generation,verified,highWater)=>{
  assertOwner()
  check(uuid(generation),'PAIR_UPDATE_WIN_METADATA')
  const {hashRoot,files}=inspectWindowsUpdateStagePaths(profileRoot,generation,verified,highWater)
  const handles=[],parents=[],observed=[]
  const inventory=()=>inspectWindowsUpdateStagePaths(profileRoot,generation,verified,highWater)
  const open=(p,access,extra=0)=>{const h=k.open(extended(p),access>>>0,READ_SHARE,null,3,(NO_FOLLOW|extra)>>>0,0)
    if(invalid(h))fail('PAIR_UPDATE_WIN_NATIVE_OPEN',k.error());handles.push(h);return h}
  try{
   rejectWindowsUpdateMetadataResidue(profileRoot)
   let current=hashRoot.slice(0,3)
   for(const segment of ['',...hashRoot.slice(3).split('\\')]){
    if(segment)current=path.join(current,segment)
    const handle=open(current,ACCESS_READ,DIRECTORY),identity=observe(k,handle,current,true)
    if(parents.length)check(identity.volume===parents[0].identity.volume)
    parents.push({path:current,handle,identity,security:acl(k,handle)})
   }
   const volumeName=Buffer.alloc(128)
   check(k.drive(hashRoot.slice(0,3))===3&&k.volume(parents[0].handle,null,0,null,null,null,volumeName,64)&&volumeName.toString('utf16le').split('\0')[0]==='NTFS','PAIR_UPDATE_WIN_VOLUME')
   inventory()
   for(const f of files){
    const p=path.join(f.root,f.leaf),handle=open(p,ACCESS_WRITE,WRITE_THROUGH),identity=observe(k,handle,p,false),security=acl(k,handle)
    check(identity.volume===parents[0].identity.volume)
    const verify=()=>{const bytes=readUpdatePhysical(f.root,f.leaf,f.limit);check(sha(bytes)===f.digest&&(f.bytes===undefined||bytes.length===f.bytes)&&
      same(observe(k,handle,p,false),identity)&&acl(k,handle)===security,'PAIR_UPDATE_WIN_STAGE_CHANGED')}
    verify();if(!k.flush(handle))fail('PAIR_UPDATE_WIN_FILE_FLUSH',k.error());observed.push(verify)
   }
   assertOwner();inventory();for(const p of parents)check(same(observe(k,p.handle,p.path,true),p.identity)&&acl(k,p.handle)===p.security,'PAIR_UPDATE_WIN_STAGE_CHANGED')
   for(const verify of observed)verify()
  }catch(error){poisoned=true;throw Object.assign(Error('PAIR_UPDATE_WIN_PUBLICATION_UNKNOWN'),{code:'PAIR_UPDATE_WIN_PUBLICATION_UNKNOWN',phase:'immutable-stage',causeCode:error?.code??'unknown'})}
  finally{let failed=false;for(const h of handles.reverse())if(!k.close(h))failed=true
   if(failed){poisoned=true;fail('PAIR_UPDATE_WIN_CLOSE_UNKNOWN')}}
  try{assertOwner()}catch{poisoned=true;fail('PAIR_UPDATE_WIN_PUBLICATION_UNKNOWN')}
  return Object.freeze({kind:'windows-update-immutable-stage-process-observed',generation,releaseSha256:verified.releaseSha256,namespacePowerLossQualified:false,installAuthorized:false})
 }
 return Object.freeze({confirmStagedGeneration,publish(role,bytes,expected){
  assertOwner();check(Buffer.isBuffer(bytes)&&bytes.length>0&&bytes.length<=1024*1024&&(expected===null||hex(expected)),'PAIR_UPDATE_WIN_METADATA')
  const wanted=sha(bytes),n=windowsUpdateMetadataNames(profileRoot,role,randomUUID())
  const full=leaf=>path.join(n.parent,leaf),destination=full(n.leaf),stage=full(n.stage),backup=full(n.backup)
  const handles=[],parents=[]
  let phase='admit-parent',entered=false,attempted=false,result
  const open=(p,desired,share,extra=0)=>{
   const h=k.open(extended(p),desired>>>0,share,null,3,(NO_FOLLOW|extra)>>>0,0)
   if(invalid(h))fail('PAIR_UPDATE_WIN_NATIVE_OPEN',k.error())
   handles.push(h);return h
  }
  const close=h=>{const index=handles.lastIndexOf(h);check(index>=0,'PAIR_UPDATE_WIN_CLOSE_UNKNOWN')
   // Never retry a native close whose outcome is not known.
   handles.splice(index,1);if(!k.close(h))fail('PAIR_UPDATE_WIN_CLOSE_UNKNOWN',k.error())}
  let parentAcl
  const verifyParents=()=>{assertOwner();for(const p of parents)check(same(observe(k,p.handle,p.path,true),p.identity))
   if(parentAcl!==undefined)check(acl(k,parents.at(-1).handle)===parentAcl,'PAIR_UPDATE_WIN_ACL_CHANGED')}
  const file=(p,h)=>{const before=observe(k,h,p,false),security=acl(k,h)
    const raw=readUpdatePhysical(n.parent,path.basename(p),1024*1024)
    const after=observe(k,h,p,false)
    check(same(before,after)&&before.size===after.size&&BigInt(raw.length)===BigInt(after.size)&&acl(k,h)===security,'PAIR_UPDATE_WIN_IDENTITY_CHANGED')
    return {identity:before,security,digest:sha(raw),bytes:raw.length}}
  try{
   updatePhysicalDirectory(profileRoot);updatePhysicalDirectory(n.parent)
   // Hold every ancestor without delete sharing. The exact destination
   // parent must share write for native path publication (Windows probe
   // 52950790349: share-read refused 32; share-read/write succeeded).
   let current=n.parent.slice(0,3)
   for(const segment of ['',...n.parent.slice(3).split('\\')]){
    if(segment)current=path.join(current,segment)
    const handle=open(current,ACCESS_READ,current===n.parent?READ_SHARE|WRITE_SHARE:READ_SHARE,DIRECTORY),identity=observe(k,handle,current,true)
    if(parents.length)check(identity.volume===parents[0].identity.volume)
    parents.push({path:current,handle,identity})
   }
   const volumeName=Buffer.alloc(128)
   check(k.drive(n.parent.slice(0,3))===3&&k.volume(parents[0].handle,null,0,null,null,null,volumeName,64)&&
     volumeName.toString('utf16le').split('\0')[0]==='NTFS','PAIR_UPDATE_WIN_VOLUME')
   parentAcl=acl(k,parents.at(-1).handle);verifyParents()
   check(!readdirSync(n.parent).some(x=>x.startsWith(n.prefix)),'PAIR_UPDATE_WIN_PUBLICATION_UNKNOWN')
   phase='compare-prior'
   let prior=null,oldHandle
   if(!absent(destination)){
    oldHandle=open(destination,(ACCESS_READ|DELETE)>>>0,READ_SHARE|DELETE_SHARE)
    prior=file(destination,oldHandle)
    check(prior.identity.volume===parents[0].identity.volume)
   }
   check((prior?.digest??null)===expected,'PAIR_UPDATE_STARTUP_CONFLICT')
   phase='stage-file';entered=true
   const fd=openSync(stage,'wx',0o600);let created
   try{
    const initial=fstatSync(fd,{bigint:true});check(initial.isFile()&&initial.nlink===1n&&initial.ino>0n)
    writeFileSync(fd,bytes);fsyncSync(fd);created=fstatSync(fd,{bigint:true})
    check(created.dev===initial.dev&&created.ino===initial.ino&&created.birthtimeNs===initial.birthtimeNs&&created.nlink===1n&&created.size===BigInt(bytes.length))
    check(sameNode(created,lstatSync(stage,{bigint:true})))
   }finally{closeSync(fd)}
   const stageHandle=open(stage,ACCESS_WRITE,READ_SHARE,WRITE_THROUGH)
   check(sameNode(created,lstatSync(stage,{bigint:true})),'PAIR_UPDATE_WIN_STAGE_CHANGED')
   const prepared=file(stage,stageHandle)
   check(prepared.digest===wanted&&prepared.identity.volume===parents[0].identity.volume,'PAIR_UPDATE_WIN_STAGE_CHANGED')
   if(!k.flush(stageHandle))fail('PAIR_UPDATE_WIN_FILE_FLUSH',k.error())
   // ReplaceFileW opens the source with no sharing. Close the verified
   // stage handle, keep all native parents and the exact old object held.
   close(stageHandle)
   verifyParents()
   check(absent(backup)&&(!prior?absent(destination):file(destination,oldHandle).digest===expected),'PAIR_UPDATE_STARTUP_CONFLICT')
   phase=prior?'replace-file':'move-new';attempted=true
   const moved=prior?k.replace(extended(destination),extended(stage),extended(backup),0,null,null):
     k.move(extended(stage),extended(destination),8) // WRITE_THROUGH, no replace/copy/reboot
   if(!moved)fail('PAIR_UPDATE_WIN_NATIVE_PUBLICATION',k.error())
   phase='final-file-flush'
   const finalHandle=open(destination,ACCESS_WRITE,READ_SHARE,WRITE_THROUGH),final=file(destination,finalHandle)
   check(same(prepared.identity,final.identity)&&final.security===(prior??prepared).security&&final.digest===wanted&&absent(stage),'PAIR_UPDATE_WIN_PUBLISHED_CHANGED')
   if(!k.flush(finalHandle))fail('PAIR_UPDATE_WIN_FILE_FLUSH',k.error())
   verifyParents()
   if(prior){
    phase='verify-old-backup'
    const retained=file(backup,oldHandle)
    check(same(prior.identity,retained.identity)&&retained.security===prior.security&&retained.digest===expected,'PAIR_UPDATE_WIN_BACKUP_CHANGED')
   }
   phase='read-published'
   const verify=open(destination,ACCESS_READ,READ_SHARE|2|DELETE_SHARE),after=file(destination,verify)
   check(same(final.identity,after.identity)&&after.digest===wanted&&after.security===final.security,'PAIR_UPDATE_WIN_PUBLISHED_CHANGED')
   close(verify)
   verifyParents()
   if(prior){
    phase='retire-exact-backup'
    // Delete the exact held original object, not a potentially exchanged
    // lexical backup name. Cleanup failure is unknown, never success.
    // FILE_DISPOSITION_INFO.DeleteFile is BOOLEAN (one byte), not BOOL.
    const disposition=Buffer.from([1])
    if(!k.setInfo(oldHandle,4,disposition,disposition.length))fail('PAIR_UPDATE_WIN_BACKUP_RETIRE',k.error())
    close(oldHandle);check(absent(backup),'PAIR_UPDATE_WIN_BACKUP_RETIRE')
   }
   phase='finish'
   verifyParents();check(file(destination,finalHandle).digest===wanted,'PAIR_UPDATE_WIN_PUBLISHED_CHANGED')
   result=Object.freeze({kind:'windows-update-metadata-process-observed',role,digest:wanted,priorDigest:expected,
     newIdentity:final.identity,priorIdentity:prior?.identity??null,aclPreserved:true,fileFlushed:true,namespacePowerLossQualified:false,installAuthorized:false})
  }catch(error){
   if(entered||attempted){poisoned=true;const e=Object.assign(Error('PAIR_UPDATE_WIN_PUBLICATION_UNKNOWN'),{code:'PAIR_UPDATE_WIN_PUBLICATION_UNKNOWN',phase,causeCode:error?.code??'unknown'});if(Number.isInteger(error?.win32Error))e.win32Error=error.win32Error;throw e}
   throw error
  }finally{
   let failed=false
   for(const handle of [...handles].reverse())try{close(handle)}catch{failed=true}
   if(failed){poisoned=true;fail('PAIR_UPDATE_WIN_CLOSE_UNKNOWN')}
  }
  try{assertOwner()}catch{poisoned=true;fail('PAIR_UPDATE_WIN_PUBLICATION_UNKNOWN')}
  return result
 }})
}
/** Actual product resolver: same original native JSONL package's Koffi,
 * not ambient or a second dependency tree. Launcher/Carrier ownership and
 * actual ordinary storage observer are required by the caller before use. */
function resolveWindowsUpdateNative({runtimeRoot,base,manifestSha256,assertOwnerHeld}){
 nativePlatform();check(ordinary(runtimeRoot)&&ordinary(base)&&hex(manifestSha256)&&typeof assertOwnerHeld==='function','PAIR_UPDATE_WIN_OWNER_REQUIRED')
 assertOwnerHeld();updatePhysicalDirectory(runtimeRoot);updatePhysicalDirectory(base)
 const rel='distribution/enterprise-update/windows-update-publication.mjs',program=path.join(runtimeRoot,...rel.split('/'))
 check(realpathSync(program)===program&&fileURLToPath(import.meta.url)===program,'PAIR_UPDATE_WIN_OWNER_REQUIRED')
 const manifestBytes=readUpdatePhysical(runtimeRoot,'pair-runtime-prototype.json',64*1024*1024,{sha256:manifestSha256,bytes:lstatSync(path.join(runtimeRoot,'pair-runtime-prototype.json')).size})
 const manifest=JSON.parse(manifestBytes),pin=manifest.files?.[rel]
 check(manifest.platformScope==='win32-x64-canonical-standard-profile-candidate'&&manifest.releaseQualified===false&&pin?.sha256===sha(readFileSync(program))&&pin.size===lstatSync(program).size,'PAIR_UPDATE_WIN_OWNER_REQUIRED')
 const selected=JSON.parse(readUpdatePhysical(base,'current.json',1024*1024))
 check(selected.kind==='PAIR-selected-runtime'&&selected.runtime===runtimeRoot&&selected.manifestSha256===manifestSha256,'PAIR_UPDATE_WIN_OWNER_REQUIRED')
 const anchor=path.join(runtimeRoot,'upstream','apps','cli','package.json')
 const cli=createRequire(anchor),nativePackage=cli.resolve('@deepseek-ai/dsh-session-persistence-jsonl/package.json')
 const nativeRelative=path.relative(runtimeRoot,realpathSync(nativePackage))
 check(ordinary(nativePackage)&&nativeRelative!==''&&nativeRelative!=='..'&&!nativeRelative.startsWith('..\\')&&!path.isAbsolute(nativeRelative),'PAIR_UPDATE_WIN_NATIVE_DEPENDENCY')
 const profileRoot=path.join(base,'data','profile');updatePhysicalDirectory(profileRoot);assertOwnerHeld()
 return {k:api(createRequire(nativePackage)),profileRoot}
}
export function createWindowsUpdateMetadataPublication(){
 nativePlatform()
 // Historical replace capability survives only in the existing isolated
 // diagnostic probe; no active Windows V1 publication authority remains.
 fail('PAIR_UPDATE_WIN_REVISION_ORIGIN')
}
/** Native capability probe only, exact two official locked dependency
 * archives prepared by the dedicated hosted runner, not a product route. */
export function createWindowsUpdateMetadataProbe({assertOwnerHeld}){
 nativePlatform()
 check(process.env.GITHUB_ACTIONS==='true'&&process.env.RUNNER_ENVIRONMENT==='github-hosted'&&process.env.GITHUB_REPOSITORY==='LiuChang0225/PAIR-Community'&&
   process.env.GITHUB_REF==='refs/heads/qualification/windows-update-publication-probe'&&process.env.GITHUB_EVENT_NAME==='push','PAIR_UPDATE_WIN_PROBE_SCOPE')
 const root='C:\\PAIR-QA\\update-publication',profileRoot=path.join(root,'profile'),nm=path.join(root,'node_modules')
 const req=createRequire(path.join(nm,'koffi','package.json'))
 const js=path.join(nm,'koffi','index.cjs'),binaryRoot=path.join(nm,'@koromix','koffi-win32-x64'),entry=path.join(binaryRoot,'index.js'),native=path.join(binaryRoot,'win32_x64','koffi.node')
 check(req.resolve('koffi')===js&&req.resolve('@koromix/koffi-win32-x64')===entry,'PAIR_UPDATE_WIN_NATIVE_DEPENDENCY')
 for(const member of [js,entry,native])check(realpathSync(member)===member&&lstatSync(member).isFile()&&!lstatSync(member).isSymbolicLink()&&lstatSync(member).nlink===1,'PAIR_UPDATE_WIN_NATIVE_DEPENDENCY')
 return makeWriter(api(req),profileRoot,assertOwnerHeld)
}

// Windows updater metadata V2: one strictly ordered immutable ledger of both
// raw roles. SHA(raw) remains the existing wire/CAS digest; the separate
// revision digest chains the combined snapshot. No namespace power-loss or
// deliberate whole-storage rollback guarantee. No automatic repair or GC.
export const windowsUpdateRevisionDirectory='.pair-update-metadata-v2'
export const windowsUpdateAdmissionLeaf='pair-update-admission-v2.json'
export function windowsUpdateAdmissionBytes(binding){check(rkeys(binding,['originDigest','genesisHighWaterSha256'])&&hex(binding.originDigest)&&hex(binding.genesisHighWaterSha256),'PAIR_UPDATE_WIN_REVISION_ORIGIN');return rbytes({schema:'pair-update-metadata-admission/v2',...binding})}
const revisionLimit=64, revisionByteLimit=3*1024*1024, revisionTotalLimit=16*1024*1024
const revisionMarker='publication.pending.json', revisionOrigin='origin.json'
const rbytes=x=>Buffer.from(JSON.stringify(x))
const rkeys=(object,keys)=>object&&typeof object==='object'&&!Array.isArray(object)&&Object.keys(object).sort().join('|')===keys.slice().sort().join('|')
const rname=(n,kind)=>'revision-'+String(n).padStart(4,'0')+'-'+kind+'.json'
const revisionName=n=>n===revisionOrigin||n===revisionMarker||/^revision-00(?:0[1-9]|[1-5][0-9]|6[0-4])-(?:pending|commit)\.json$/.test(n)
const rparse=bytes=>{check(Buffer.isBuffer(bytes)&&bytes.length>0&&bytes.length<=revisionByteLimit,'PAIR_UPDATE_WIN_REVISION_INVALID');let value
 try{value=JSON.parse(new TextDecoder('utf-8',{fatal:true}).decode(bytes))}catch{fail('PAIR_UPDATE_WIN_REVISION_INVALID')}
 check(rbytes(value).equals(bytes),'PAIR_UPDATE_WIN_REVISION_INVALID');return value}
const rawRole=encoded=>{check(typeof encoded==='string','PAIR_UPDATE_WIN_REVISION_INVALID');const b=Buffer.from(encoded,'base64')
 check(b.length>0&&b.length<=1024*1024&&b.toString('base64')===encoded,'PAIR_UPDATE_WIN_REVISION_INVALID');return b}
const rawDigest=b=>b===null?null:sha(b)
const highKeys=['productId','channel','platform','arch','sequence','channelSha256','releaseSha256']
function highValue(raw){
 const v=rparse(raw);check(rkeys(v,highKeys)&&['productId','channel','platform','arch'].every(k=>typeof v[k]==='string')&&
  v.platform==='win32'&&v.arch==='x64'&&Number.isSafeInteger(v.sequence)&&v.sequence>0&&hex(v.channelSha256)&&hex(v.releaseSha256),'PAIR_UPDATE_WIN_REVISION_INVALID')
 return v
}
function highAdvance(old,next){
 const a=highValue(old),b=highValue(next)
 check(['productId','channel','platform','arch'].every(k=>a[k]===b[k])&&b.sequence>a.sequence,'PAIR_UPDATE_ROLLBACK')
}
function intentBound(raw,high){
 const v=rparse(raw),h=highValue(high)
 check(v?.schema===2&&v.kind==='PAIR-startup-candidate-qualification'&&v.target?.sequence===h.sequence&&v.target?.releaseSha256===h.releaseSha256,'PAIR_UPDATE_WIN_REVISION_INVALID')
}
// I/O is an internal native transaction boundary in the product. The pure
// control is separately testable and never registered as owner authority.
export function createWindowsUpdateRevisionLedger(io,{originDigest,genesisHighWaterSha256},{freshAdmission=false}={}){
 check(hex(originDigest)&&hex(genesisHighWaterSha256)&&typeof freshAdmission==='boolean','PAIR_UPDATE_WIN_REVISION_ORIGIN')
 const origin=rbytes({schema:'pair-update-metadata-origin/v2',originDigest,genesisHighWaterSha256})
 let poisoned=false
 const owned=()=>check(!poisoned,'PAIR_UPDATE_WIN_PUBLICATION_UNKNOWN')
 const read=(tx,leaf)=>{check(revisionName(leaf),'PAIR_UPDATE_WIN_REVISION_INVALID');const x=tx.read(leaf);check(Buffer.isBuffer(x.raw),'PAIR_UPDATE_WIN_REVISION_INVALID');return x}
 function scan(tx,allowMarker){
  const entries=tx.list().sort(),expected=[revisionOrigin]
  check(entries.length<=2*revisionLimit+2&&new Set(entries).size===entries.length,'PAIR_UPDATE_WIN_REVISION_INVALID')
  check(!entries.some(n=>n.startsWith('.pair-revision-')),'PAIR_UPDATE_WIN_PUBLICATION_UNKNOWN')
  check(entries.includes(revisionOrigin),'PAIR_UPDATE_WIN_REVISION_ORIGIN')
  const first=read(tx,revisionOrigin);check(first.raw.equals(origin),'PAIR_UPDATE_WIN_REVISION_ORIGIN')
  if(allowMarker){check(entries.includes(revisionMarker),'PAIR_UPDATE_WIN_PUBLICATION_UNKNOWN')
   const current=read(tx,revisionMarker);check(sameRevisionWitness(current,allowMarker),'PAIR_UPDATE_WIN_PUBLICATION_UNKNOWN');expected.push(revisionMarker)}
  else check(!entries.includes(revisionMarker),'PAIR_UPDATE_WIN_PUBLICATION_UNKNOWN')
  let snapshot=null,total=first.raw.length
  const observed=[revisionOrigin],revisionWitnesses=[first]
  for(let n=1;n<=revisionLimit;n++){
   const p=rname(n,'pending'),c=rname(n,'commit')
   if(!entries.includes(p)&&!entries.includes(c))break
   check(entries.includes(p)&&entries.includes(c),'PAIR_UPDATE_WIN_PUBLICATION_UNKNOWN')
   const pending=read(tx,p),committed=read(tx,c),v=rparse(committed.raw),prior=snapshot?.revisionDigest??null
   total+=pending.raw.length+committed.raw.length;check(total<=revisionTotalLimit,'PAIR_UPDATE_WIN_REVISION_LIMIT')
   check(rkeys(v,['schema','generation','predecessor','role','highWater','intent'])&&v.schema==='pair-update-metadata-revision/v2'&&v.generation===n&&v.predecessor===prior,'PAIR_UPDATE_WIN_REVISION_INVALID')
   const high=rawRole(v.highWater),intent=v.intent===null?null:rawRole(v.intent)
   highValue(high)
   if(n===1)check(v.role==='genesis'&&intent===null&&sha(high)===genesisHighWaterSha256,'PAIR_UPDATE_WIN_REVISION_ORIGIN')
   else if(v.role==='high-water'){check(intent===null&&snapshot.intent===null,'PAIR_UPDATE_WIN_REVISION_INVALID');highAdvance(snapshot.highWater,high)}
   else if(v.role==='intent'){check(high.equals(snapshot.highWater)&&intent!==null,'PAIR_UPDATE_WIN_REVISION_INVALID');intentBound(intent,high);check(rawDigest(intent)!==rawDigest(snapshot.intent),'PAIR_UPDATE_WIN_REVISION_INVALID')}
   else fail('PAIR_UPDATE_WIN_REVISION_INVALID')
   const revisionDigest=sha(committed.raw)
   check(pending.raw.equals(rbytes({schema:'pair-update-metadata-pending/v2',generation:n,predecessor:prior,revisionDigest})),'PAIR_UPDATE_WIN_REVISION_INVALID')
   snapshot={generation:n,revisionDigest,highWater:high,intent}
   expected.push(p,c);observed.push(p,c);revisionWitnesses.push(pending,committed)
  }
  check(snapshot!==null,'PAIR_UPDATE_WIN_REVISION_ORIGIN')
  check(entries.join('|')===expected.sort().join('|')&&tx.list().sort().join('|')===entries.join('|'),'PAIR_UPDATE_WIN_REVISION_INVALID')
  return {...snapshot,observed,revisionWitnesses,total}
 }
 function sameRevisionWitness(a,b){
  return a.raw.equals(b.raw)&&a.security===b.security&&a.identity.id===b.identity.id&&a.identity.volume===b.identity.volume&&a.identity.size===b.identity.size
 }
 function snapshotStamp(s){return sha(rbytes(s.observed.map((name,i)=>{const w=s.revisionWitnesses[i];return {name,identity:w.identity,security:w.security,digest:sha(w.raw)}})))}
 function snapshotResult(s){return Object.freeze({generation:s.generation,revisionDigest:s.revisionDigest,snapshotStamp:snapshotStamp(s),
   highWater:Buffer.from(s.highWater),intent:s.intent===null?null:Buffer.from(s.intent),observed:Object.freeze(s.observed.slice())})}
 function append(tx,prior,role,high,intent){
  const n=(prior?.generation??0)+1,predecessor=prior?.revisionDigest??null
  check(n<=revisionLimit,'PAIR_UPDATE_WIN_REVISION_LIMIT')
  const commit=rbytes({schema:'pair-update-metadata-revision/v2',generation:n,predecessor,role,highWater:high.toString('base64'),intent:intent===null?null:intent.toString('base64')})
  const pending=rbytes({schema:'pair-update-metadata-pending/v2',generation:n,predecessor,revisionDigest:sha(commit)})
  check(commit.length<=revisionByteLimit&&(prior?.total??origin.length)+commit.length+pending.length<=revisionTotalLimit,'PAIR_UPDATE_WIN_REVISION_LIMIT')
  let entered=false
  try{
   entered=true
   const marker=tx.create(revisionMarker,rbytes({schema:'pair-update-metadata-publication/v2',generation:n,predecessor,revisionDigest:sha(commit)}))
   tx.create(rname(n,'pending'),pending);tx.create(rname(n,'commit'),commit)
   // Independent physical reopen by each tx.read; marker remains present.
   const staged=scan(tx,marker)
   check(staged.generation===n&&staged.revisionDigest===sha(commit)&&staged.highWater.equals(high)&&rawDigest(staged.intent)===rawDigest(intent),'PAIR_UPDATE_WIN_PUBLISHED_CHANGED')
   if(prior)check(prior.revisionWitnesses.every((w,i)=>sameRevisionWitness(w,staged.revisionWitnesses[i])),'PAIR_UPDATE_WIN_PUBLISHED_CHANGED')
   // Retirement is the sole commit point. Only exact marker may disappear;
   // immutable history and prior content/ACL/identity remain untouched.
   tx.retireMarker(marker)
   const final=scan(tx)
   check(final.revisionDigest===staged.revisionDigest&&final.revisionWitnesses.every((w,i)=>sameRevisionWitness(w,staged.revisionWitnesses[i])),'PAIR_UPDATE_WIN_PUBLISHED_CHANGED')
   return snapshotResult(final)
  }catch(e){if(entered){poisoned=true;throw Object.assign(Error('PAIR_UPDATE_WIN_PUBLICATION_UNKNOWN'),{code:'PAIR_UPDATE_WIN_PUBLICATION_UNKNOWN',phase:'revision-publication',causeCode:e?.code??'unknown',...Number.isInteger(e?.win32Error)?{win32Error:e.win32Error}:{}})}throw e}
 }
 return Object.freeze({
  inspect(meter){owned();return io.transaction(tx=>snapshotResult(scan(tx)),meter)},
  // Explicit caller admission only. Missing origin after admission is never
  // initialization. Actual owner must separately consume its fresh permit.
  admitFresh(highWater,meter){owned();check(freshAdmission&&Buffer.isBuffer(highWater)&&sha(highWater)===genesisHighWaterSha256,'PAIR_UPDATE_WIN_REVISION_ORIGIN');highValue(highWater);freshAdmission=false
   return io.transaction(tx=>{check(tx.list().length===0,'PAIR_UPDATE_WIN_REVISION_ORIGIN');try{tx.create(revisionOrigin,origin);return append(tx,null,'genesis',highWater,null)}catch(e){poisoned=true;throw e}},meter)},
  publish(role,bytes,expected,expectedSnapshot,meter){owned();check(['high-water','intent'].includes(role)&&Buffer.isBuffer(bytes)&&bytes.length>0&&bytes.length<=1024*1024&&(expected===null||hex(expected))&&hex(expectedSnapshot),'PAIR_UPDATE_WIN_METADATA')
   return io.transaction(tx=>{
    const prior=scan(tx),old=role==='high-water'?prior.highWater:prior.intent
    check(rawDigest(old)===expected&&snapshotStamp(prior)===expectedSnapshot,'PAIR_UPDATE_STARTUP_CONFLICT')
    if(old?.equals(bytes))return Object.freeze({digest:sha(bytes),snapshot:snapshotResult(prior)})
    if(role==='high-water'){check(prior.intent===null,'PAIR_UPDATE_STARTUP_CONFLICT');highAdvance(prior.highWater,bytes)}else intentBound(bytes,prior.highWater)
    const snapshot=append(tx,prior,role,role==='high-water'?bytes:prior.highWater,role==='intent'?bytes:prior.intent)
    return Object.freeze({digest:sha(bytes),snapshot})
   },meter)
  }
 })
}

// Native I/O for the fixed V2 directory, with the same physical and ACL
// observers as the original private metadata writer. No new lock, no
// replacement and no removal of any immutable generation.
function makeWindowsRevisionIO(k,profileRoot,assertOwnerHeld,admissionOnly=false){
 const parent=admissionOnly?profileRoot:path.join(profileRoot,windowsUpdateRevisionDirectory)
 const originLeaf=admissionOnly?windowsUpdateAdmissionLeaf:revisionOrigin,valid=leaf=>admissionOnly?leaf===originLeaf:revisionName(leaf)
 const write=k.koffi.load('kernel32.dll').func('__stdcall','WriteFile','int',['intptr','void*','uint32','void*','void*'])
 let poisoned=false
 const owned=()=>{check(!poisoned,'PAIR_UPDATE_WIN_PUBLICATION_UNKNOWN');assertOwnerHeld()}
 const io={initializeDirectory(){check(!admissionOnly);return io.transaction(null,undefined,true)},
 transaction(operation,meter,initialize=false){
  owned();const target=initialize?profileRoot:parent;updatePhysicalDirectory(target)
  const handles=[],parents=[]
  const open=(p,desired,share,extra=0)=>{const h=k.open(extended(p),desired>>>0,share,null,3,(NO_FOLLOW|extra)>>>0,0)
   if(invalid(h))fail('PAIR_UPDATE_WIN_NATIVE_OPEN',k.error());handles.push(h);return h}
  const close=h=>{const i=handles.lastIndexOf(h);check(i>=0,'PAIR_UPDATE_WIN_CLOSE_UNKNOWN');handles.splice(i,1);if(!k.close(h))fail('PAIR_UPDATE_WIN_CLOSE_UNKNOWN',k.error())}
  const verify=()=>{owned();for(const p of parents)check(same(observe(k,p.handle,p.path,true),p.identity)&&acl(k,p.handle)===p.security,'PAIR_UPDATE_WIN_IDENTITY_CHANGED')}
  try{
   let current=target.slice(0,3)
   for(const segment of ['',...target.slice(3).split('\\')]){
    if(segment)current=path.join(current,segment)
    const handle=open(current,ACCESS_READ,current===target?READ_SHARE|WRITE_SHARE:READ_SHARE,DIRECTORY),identity=observe(k,handle,current,true)
    if(parents.length)check(identity.volume===parents[0].identity.volume)
    parents.push({path:current,handle,identity,security:acl(k,handle)})
   }
   const volumeName=Buffer.alloc(128)
   check(k.drive(parent.slice(0,3))===3&&k.volume(parents[0].handle,null,0,null,null,null,volumeName,64)&&volumeName.toString('utf16le').split('\0')[0]==='NTFS','PAIR_UPDATE_WIN_VOLUME')
   if(initialize){
    verify();check(absent(parent),'PAIR_UPDATE_WIN_REVISION_ORIGIN');mkdirSync(parent,{mode:0o700});updatePhysicalDirectory(parent)
    const created=open(parent,ACCESS_READ,READ_SHARE|WRITE_SHARE,DIRECTORY),identity=observe(k,created,parent,true),security=acl(k,created)
    check(identity.volume===parents[0].identity.volume,'PAIR_UPDATE_WIN_VOLUME');verify()
    check(same(observe(k,created,parent,true),identity)&&acl(k,created)===security,'PAIR_UPDATE_WIN_IDENTITY_CHANGED');return
   }
   const file=(leaf,h)=>{const p=path.join(parent,leaf),before=observe(k,h,p,false),security=acl(k,h),raw=readUpdatePhysical(parent,leaf,revisionByteLimit,undefined,meter),after=observe(k,h,p,false)
    check(same(before,after)&&before.size===after.size&&BigInt(raw.length)===BigInt(after.size)&&acl(k,h)===security&&after.volume===parents[0].identity.volume,'PAIR_UPDATE_WIN_IDENTITY_CHANGED');return {identity:after,security,raw}}
   let originSecurity
   const read=leaf=>{check(valid(leaf),'PAIR_UPDATE_WIN_REVISION_INVALID')
    const h=open(path.join(parent,leaf),ACCESS_READ,READ_SHARE)
    try{const x=file(leaf,h)
     if(leaf===originLeaf){if(originSecurity!==undefined)check(originSecurity===x.security,'PAIR_UPDATE_WIN_ACL_CHANGED');originSecurity=x.security}
     else check(originSecurity!==undefined&&x.security===originSecurity,'PAIR_UPDATE_WIN_ACL_CHANGED')
     return x
    }finally{close(h)}}
   const create=(leaf,bytes)=>{check(valid(leaf)&&Buffer.isBuffer(bytes)&&bytes.length>0&&bytes.length<=revisionByteLimit,'PAIR_UPDATE_WIN_METADATA')
    const destination=path.join(parent,leaf),stageLeaf=(admissionOnly?'.pair-revision-admission-':'.pair-revision-')+randomUUID()+'.partial',stage=path.join(parent,stageLeaf)
    check(absent(destination)&&absent(stage),'PAIR_UPDATE_STARTUP_CONFLICT')
    if(leaf!==originLeaf)read(originLeaf);else if(!admissionOnly)check(readdirSync(parent).length===0,'PAIR_UPDATE_WIN_REVISION_ORIGIN')
    const fd=openSync(stage,'wx',0o600);let initial
    try{initial=fstatSync(fd,{bigint:true});check(initial.isFile()&&initial.nlink===1n&&initial.ino>0n&&initial.size===0n&&sameNode(initial,lstatSync(stage,{bigint:true})))}finally{closeSync(fd)}
    const h=open(stage,ACCESS_WRITE,READ_SHARE,WRITE_THROUGH)
    check(sameNode(initial,lstatSync(stage,{bigint:true})))
    const empty=observe(k,h,stage,false),security=acl(k,h)
    check(empty.size==='0'&&empty.volume===parents[0].identity.volume&&(leaf===originLeaf||security===originSecurity),'PAIR_UPDATE_WIN_ACL_CHANGED')
    const count=Buffer.alloc(4)
    if(!write(h,bytes,bytes.length,count,null))fail('PAIR_UPDATE_WIN_NATIVE_PUBLICATION',k.error())
    check(count.readUInt32LE(0)===bytes.length,'PAIR_UPDATE_WIN_NATIVE_PUBLICATION')
    if(!k.flush(h))fail('PAIR_UPDATE_WIN_FILE_FLUSH',k.error())
    const prepared=file(stageLeaf,h);check(same(prepared.identity,empty)&&prepared.security===security&&prepared.raw.equals(bytes),'PAIR_UPDATE_WIN_STAGE_CHANGED');close(h)
    verify();check(absent(destination),'PAIR_UPDATE_STARTUP_CONFLICT')
    if(!k.move(extended(stage),extended(destination),8))fail('PAIR_UPDATE_WIN_NATIVE_PUBLICATION',k.error())
    const finalHandle=open(destination,ACCESS_WRITE,READ_SHARE,WRITE_THROUGH),final=file(leaf,finalHandle)
    check(same(final.identity,prepared.identity)&&final.security===security&&final.raw.equals(bytes)&&absent(stage),'PAIR_UPDATE_WIN_PUBLISHED_CHANGED')
    if(!k.flush(finalHandle))fail('PAIR_UPDATE_WIN_FILE_FLUSH',k.error())
    close(finalHandle)
    const fresh=read(leaf);check(same(fresh.identity,final.identity)&&fresh.security===security&&fresh.raw.equals(bytes),'PAIR_UPDATE_WIN_PUBLISHED_CHANGED')
    return fresh
   }
   const retireMarker=expected=>{
    check(!admissionOnly);verify();const p=path.join(parent,revisionMarker),h=open(p,(ACCESS_READ|DELETE)>>>0,READ_SHARE|DELETE_SHARE),current=file(revisionMarker,h)
    check(same(current.identity,expected.identity)&&current.identity.size===expected.identity.size&&current.security===expected.security&&current.raw.equals(expected.raw)&&current.security===originSecurity,'PAIR_UPDATE_WIN_PUBLICATION_UNKNOWN')
    // Exactly one transient marker is retired, by its original observed
    // native file identity. No other path can enter this branch.
    const disposition=Buffer.from([1]);if(!k.setInfo(h,4,disposition,disposition.length))fail('PAIR_UPDATE_WIN_PUBLICATION_UNKNOWN',k.error())
    close(h);check(absent(p),'PAIR_UPDATE_WIN_PUBLICATION_UNKNOWN');verify()
   }
   verify();const result=operation({list:()=>readdirSync(parent),read,create,retireMarker});verify();return result
  }finally{let failed=false;for(const h of [...handles].reverse())try{close(h)}catch{failed=true}if(failed){poisoned=true;fail('PAIR_UPDATE_WIN_CLOSE_UNKNOWN')}}
 }}
 return Object.freeze(io)
}

// The actual admission descriptor and original owner's single-use fresh
// capability are supplied by the existing isolated Carrier boundary, never
// by this primitive. No V2 fallback from a V1 path.
function revisionFixtureScope(profileRoot,writer=false){
 nativePlatform();const local=realpathSync(process.env.LOCALAPPDATA),base=path.dirname(path.dirname(profileRoot))
 check([path.join(local,'PAIR-C'),path.join(local,'PAIR-C-R')].includes(base)&&realpathSync(base)===base&&process.env.GITHUB_REPOSITORY==='LiuChang0225/PAIR-Community'&&process.env.GITHUB_ACTIONS==='true'&&process.env.RUNNER_ENVIRONMENT==='github-hosted'&&['pull_request','workflow_dispatch'].includes(process.env.GITHUB_EVENT_NAME)&&(!writer||process.connected&&process.env.PAIR_CANONICAL_WINDOWS_UPDATE_FIXTURE==='1'),'PAIR_UPDATE_WIN_OWNER_REQUIRED')
}
function rejectLegacyRevisionMetadata(profileRoot,{admissionInProgress=false}={}){
 rejectWindowsUpdateMetadataResidue(profileRoot)
 if(!admissionInProgress)check(!readdirSync(profileRoot).some(n=>n.startsWith('.pair-revision-admission-')),'PAIR_UPDATE_WIN_PUBLICATION_UNKNOWN')
 check(absent(path.join(profileRoot,'high-water.json'))&&absent(path.join(profileRoot,'.enterprise-update-qualification','intent.json')),'PAIR_UPDATE_WIN_REVISION_ORIGIN')
}
export function requireWindowsUpdateRevisionPublication(writer,profileRoot,binding){
 nativePlatform()
 const authority=productWriters.get(writer)
 check(authority?.profileRoot===profileRoot&&authority.revision===true&&(binding===undefined||rkeys(binding,['originDigest','genesisHighWaterSha256'])&&binding.originDigest===authority.binding.originDigest&&binding.genesisHighWaterSha256===authority.binding.genesisHighWaterSha256),'PAIR_UPDATE_WIN_OWNER_REQUIRED')
 authority.assertOwnerHeld()
 return writer
}
export function createWindowsUpdateRevisionPublication(options,{originDigest,genesisHighWaterSha256,consumeFreshAdmission}){
 // The original actual runtime manifest and selected source pin still
 // resolve the one sealed Koffi package. No caller-provided raw native API.
 const {k,profileRoot}=resolveWindowsUpdateNative(options),{assertOwnerHeld}=options
 revisionFixtureScope(profileRoot,true);rejectLegacyRevisionMetadata(profileRoot)
 check(consumeFreshAdmission===undefined||typeof consumeFreshAdmission==='function','PAIR_UPDATE_WIN_REVISION_ORIGIN')
 let admissionInProgress=false
 const checkOwner=()=>{assertOwnerHeld();rejectLegacyRevisionMetadata(profileRoot,{admissionInProgress})}
 const io=makeWindowsRevisionIO(k,profileRoot,checkOwner),admissionIO=makeWindowsRevisionIO(k,profileRoot,checkOwner,true),binding={originDigest,genesisHighWaterSha256}
 const receipt=windowsUpdateAdmissionBytes(binding),admissionPath=path.join(profileRoot,windowsUpdateAdmissionLeaf)
 let admissionWitness
 const admittedReceipt=meter=>{checkOwner();const next=admissionIO.transaction(tx=>tx.read(windowsUpdateAdmissionLeaf),meter);check(next.raw.equals(receipt)&&(!admissionWitness||same(admissionWitness.identity,next.identity)&&admissionWitness.security===next.security),'PAIR_UPDATE_WIN_REVISION_ORIGIN');admissionWitness=next}
 const ledger=createWindowsUpdateRevisionLedger(io,{originDigest,genesisHighWaterSha256},{freshAdmission:consumeFreshAdmission!==undefined})
 let admitted=false
 const stage=makeWriter(k,profileRoot,checkOwner).confirmStagedGeneration
 const writer=Object.freeze({
  inspect(meter){admittedReceipt(meter);const snapshot=ledger.inspect(meter);admittedReceipt(meter);return snapshot},
  admitFresh(highWater,meter){
   checkOwner();check(!admitted&&consumeFreshAdmission!==undefined&&absent(admissionPath)&&absent(path.join(profileRoot,windowsUpdateRevisionDirectory)),'PAIR_UPDATE_WIN_REVISION_ORIGIN')
   // Original held owner consumes a separate explicit one-use admission,
   // never a flag or inferred missing storage. No automatic recovery.
   admitted=true;consumeFreshAdmission();checkOwner()
   admissionInProgress=true
   try{admissionWitness=admissionIO.transaction(tx=>tx.create(windowsUpdateAdmissionLeaf,receipt))}finally{admissionInProgress=false}
   admittedReceipt()
   io.initializeDirectory();return ledger.admitFresh(highWater,meter)
  },
  publish(role,bytes,expected,expectedSnapshot,meter){admittedReceipt(meter);const result=ledger.publish(role,bytes,expected,expectedSnapshot,meter);admittedReceipt(meter);return result},
  confirmStagedGeneration(generation,verified,highWater){
   admittedReceipt();const prior=ledger.inspect();check(prior.highWater.equals(rbytes(highWater)),'PAIR_UPDATE_HIGHWATER_REQUIRED')
   check(prior.intent!==null,'PAIR_UPDATE_WIN_REVISION_INVALID')
   const intent=rparse(prior.intent);check(intent.phase==='preparing'&&intent.generation===generation,'PAIR_UPDATE_WIN_REVISION_INVALID')
   const result=stage(generation,verified,highWater)
   check(ledger.inspect().snapshotStamp===prior.snapshotStamp,'PAIR_UPDATE_STARTUP_CONFLICT');admittedReceipt()
   return result
  }
 })
 productWriters.set(writer,Object.freeze({profileRoot,assertOwnerHeld:checkOwner,revision:true,binding:Object.freeze(binding)}))
 return writer
}

// No writer or registration is returned by the cold reader. Actual Windows
// always resolves the same sealed native product program and exact receipt.
export function inspectWindowsUpdateRevisionSnapshot({catalogRoot,catalogManifestSha256,profileRoot,binding,meter}){
 const admission=windowsUpdateAdmissionBytes(binding)
 if(process.platform==='win32'){
  const base=path.dirname(path.dirname(profileRoot)),assertOwnerHeld=()=>revisionFixtureScope(profileRoot)
  const {k,profileRoot:actual}=resolveWindowsUpdateNative({runtimeRoot:catalogRoot,base,manifestSha256:catalogManifestSha256,assertOwnerHeld})
  check(actual===profileRoot,'PAIR_UPDATE_WIN_OWNER_REQUIRED')
  const owner=()=>{assertOwnerHeld();rejectLegacyRevisionMetadata(profileRoot)}
  const admissionIO=makeWindowsRevisionIO(k,profileRoot,owner,true),io=makeWindowsRevisionIO(k,profileRoot,owner)
  const before=admissionIO.transaction(tx=>tx.read(windowsUpdateAdmissionLeaf),meter);check(before.raw.equals(admission),'PAIR_UPDATE_WIN_REVISION_ORIGIN')
  const snapshot=createWindowsUpdateRevisionLedger(io,binding).inspect(meter),after=admissionIO.transaction(tx=>tx.read(windowsUpdateAdmissionLeaf),meter)
  check(after.raw.equals(admission)&&same(before.identity,after.identity)&&before.security===after.security,'PAIR_UPDATE_WIN_REVISION_ORIGIN');return snapshot
 }
 // Ordinary Mac product never calls a Windows selector. This source-only
 // synthetic reader supports the existing portable signed-candidate tests;
 // no native witness, writer, stop or install authority is returned.
 rejectWindowsUpdateMetadataResidue(profileRoot)
 check(absent(localJoin(profileRoot,'high-water.json'))&&absent(localJoin(profileRoot,'.enterprise-update-qualification','intent.json')),'PAIR_UPDATE_WIN_REVISION_ORIGIN')
 check(readUpdatePhysical(profileRoot,windowsUpdateAdmissionLeaf,1024*1024).equals(admission),'PAIR_UPDATE_WIN_REVISION_ORIGIN')
 const parent=localJoin(profileRoot,windowsUpdateRevisionDirectory)
 updatePhysicalDirectory(parent)
 const io={transaction(operation){return operation({list:()=>readdirSync(parent),read(leaf){
  check(revisionName(leaf),'PAIR_UPDATE_WIN_REVISION_INVALID')
  const p=localJoin(parent,leaf),raw=readUpdatePhysical(parent,leaf,revisionByteLimit,undefined,meter),stat=lstatSync(p,{bigint:true})
  return {raw,identity:{id:String(stat.ino),volume:String(stat.dev),size:String(stat.size)},security:'source-only-no-native-acl'}
 }})}}
 return createWindowsUpdateRevisionLedger(io,binding).inspect(meter)
}
