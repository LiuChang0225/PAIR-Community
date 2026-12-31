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
import {lstatSync,fstatSync,realpathSync,readdirSync,readFileSync,openSync,writeFileSync,fsyncSync,closeSync} from 'node:fs'
import {readUpdatePhysical,updatePhysicalDirectory} from './local-source.mjs'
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
function api(req,probeDiagnostic=false){
 const entry=req.resolve('koffi'),pkg=JSON.parse(readFileSync(path.join(path.dirname(entry),'package.json'),'utf8'))
 check(pkg.name==='koffi'&&pkg.version==='3.1.1','PAIR_UPDATE_WIN_NATIVE_DEPENDENCY')
 const koffi=req('koffi'),kernel=koffi.load('kernel32.dll'),adv=koffi.load('advapi32.dll')
 const k=(n,t,a)=>kernel.func('__stdcall',n,t,a),a=(n,t,args)=>adv.func('__stdcall',n,t,args)
 let diagnostic={}
 if(probeDiagnostic)try{diagnostic={
  probeAclInfo:a('GetAclInformation','int',['void*','void*','uint32','int']),
  probeGetAce:a('GetAce','int',['void*','uint32','void*'])
 }}catch{/* Optional introspection unavailable; original native guard stays active. */}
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
  control:a('GetSecurityDescriptorControl','int',['void*','void*','void*']),
  ...diagnostic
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
function acl(k,h,probeCapture){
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
  // The original fingerprint remains authoritative. Diagnostic-only
  // observations use the very same returned descriptor before LocalFree.
  if(probeCapture)try{probeCapture(probeAclParts(k,access,identity.subarray(0,sidLen),identity.subarray(sidLen,sidLen+aclLen),ctrl.readUInt16LE(0),revision.readUInt32LE(0)))}catch{try{probeCapture(null)}catch{}}
  return sha(identity)
 }finally{if(pointerPresent(k.free(descriptor)))fail('PAIR_UPDATE_WIN_ACL_CLOSE')}
}
// Qualification-only descriptor decomposition. No rights/ACE rewriting,
// sorting or acceptance change. GetAclInformation identifies allocated
// slack; GetAce returns exact ordered ACE bytes. Raw values stay private.
function probeAclParts(k,access,owner,raw,control,descriptorRevision){
 const basic={owner:sha(owner),raw:sha(raw),control,descriptorRevision,allocated:raw.length,headerPadding:sha(Buffer.from([raw[1],raw[6],raw[7]]))}
 try{
 const size=Buffer.alloc(12),revision=Buffer.alloc(4)
 check(k.probeAclInfo(access,size,size.length,2)&&k.probeAclInfo(access,revision,revision.length,1),'PAIR_UPDATE_WIN_ACL')
 const count=size.readUInt32LE(0),used=size.readUInt32LE(4),free=size.readUInt32LE(8),aclRevision=revision.readUInt32LE(0)
 check(used>=8&&used+free===raw.length&&count===raw.readUInt16LE(4)&&aclRevision===raw[0]&&count<=16381,'PAIR_UPDATE_WIN_ACL')
 const aces=[];let total=8
 for(let i=0;i<count;i++){
  const ptr=Buffer.alloc(8)
  check(k.probeGetAce(access,i,ptr),'PAIR_UPDATE_WIN_ACL')
  const ace=k.koffi.decode(ptr,'void *')
  check(pointerPresent(ace),'PAIR_UPDATE_WIN_ACL')
  const head=Buffer.from(k.koffi.decode(ace,'uint8_t',4)),bytes=head.readUInt16LE(2)
  check(bytes>=4&&total+bytes<=used,'PAIR_UPDATE_WIN_ACL')
  const exact=Buffer.from(k.koffi.decode(ace,'uint8_t',bytes))
  check(exact.equals(raw.subarray(total,total+bytes)),'PAIR_UPDATE_WIN_ACL')
  aces.push(exact);total+=bytes
 }
 check(total===used,'PAIR_UPDATE_WIN_ACL')
 return {...basic,nativeAceMetadataAvailable:true,aclRevision,count,used,free,orderedAceBytes:sha(Buffer.concat(aces)),unused:sha(raw.subarray(used))}
 }catch{return {...basic,nativeAceMetadataAvailable:false}}
}
const probeControlBits=Object.freeze({ownerDefaulted:1,groupDefaulted:2,daclPresent:4,daclDefaulted:8,saclPresent:16,saclDefaulted:32,
 daclUntrusted:64,serverSecurity:128,daclAutoInheritRequested:256,saclAutoInheritRequested:512,daclAutoInherited:1024,saclAutoInherited:2048,daclProtected:4096,saclProtected:8192,rmControlValid:16384,selfRelative:32768})
function probeAclCompare(a,b){
 if(!a||!b)return {available:false}
 const both=a.nativeAceMetadataAvailable===true&&b.nativeAceMetadataAvailable===true
 return {available:true,ownerSidEqual:a.owner===b.owner,rawDaclEqual:a.raw===b.raw,securityControlEqual:a.control===b.control,
  descriptorRevisionEqual:a.descriptorRevision===b.descriptorRevision,allocatedSizeEqual:a.allocated===b.allocated,headerPaddingEqual:a.headerPadding===b.headerPadding,
  nativeAceMetadataAvailable:both,aclRevisionEqual:both?a.aclRevision===b.aclRevision:null,aceCountEqual:both?a.count===b.count:null,
  orderedAceBytesEqual:both?a.orderedAceBytes===b.orderedAceBytes:null,bytesInUseEqual:both?a.used===b.used:null,
  unusedBytesCountEqual:both?a.free===b.free:null,unusedPaddingBytesEqual:both?a.unused===b.unused:null,
  controlFlagsEqual:Object.fromEntries(Object.entries(probeControlBits).map(([name,bit])=>[name,(a.control&bit)===(b.control&bit)]))}
}
function probeFinalObservation(probeCase,role,prior,prepared,final,wanted,stageAbsent){
 const expected=prior??prepared
 return {scope:'native-windows-post-publication-boolean-observation',probeCase,role,operation:prior?'replace':'create',
  identitySameAsPrepared:same(prepared.identity,final.identity),volumeSameAsPrepared:prepared.identity.volume===final.identity.volume,
  fileIdSameAsPrepared:prepared.identity.id===final.identity.id,identitySameAsPrior:prior===null?null:same(prior.identity,final.identity),
  securityFingerprintEqual:final.security===expected.security,digestEqual:final.digest===wanted,stageAbsent,
  priorPreparedSecurityFingerprintEqual:prior===null?null:prior.security===prepared.security,
  finalVsPriorAcl:prior===null?null:probeAclCompare(final.probeAcl,prior.probeAcl),
  finalVsPreparedAcl:probeAclCompare(final.probeAcl,prepared.probeAcl),
  preparedVsPriorAcl:prior===null?null:probeAclCompare(prepared.probeAcl,prior.probeAcl)}
}
const productWriters=new WeakMap()
export function requireWindowsUpdatePublication(writer,profileRoot){
 nativePlatform()
 const authority=productWriters.get(writer)
 check(authority?.profileRoot===profileRoot,'PAIR_UPDATE_WIN_OWNER_REQUIRED')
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
 const row=verified?.verifiedChanged?.[0]
 check(localBasename(profileRoot)==='profile'&&typeof generation==='string'&&/^[a-f0-9]{8}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{12}$/.test(generation)&&
   verified?.verifiedChanged?.length===1&&row?.id==='@pair/meeting-notes'&&
   hex(row.artifactSha256)&&Number.isSafeInteger(row.bytes)&&row.bytes>0&&row.bytes<=96*1024*1024&&
   hex(highWater?.channelSha256)&&hex(highWater?.releaseSha256)&&verified.releaseSha256===highWater.releaseSha256,'PAIR_UPDATE_WIN_METADATA')
 const stage=localJoin(profileRoot,'.enterprise-update-qualification',generation),objects=localJoin(stage,'objects'),hashRoot=localJoin(objects,'sha256')
 const files=[{root:stage,leaf:'channel.json',digest:highWater.channelSha256,limit:1024*1024},
   {root:hashRoot,leaf:highWater.releaseSha256+'.json',digest:highWater.releaseSha256,limit:1024*1024},
   {root:hashRoot,leaf:row.artifactSha256+'.tgz',digest:row.artifactSha256,limit:96*1024*1024,bytes:row.bytes}]
 const exactNames=(dir,names)=>{updatePhysicalDirectory(dir);check(readdirSync(dir).sort().join('|')===names.sort().join('|'),'PAIR_UPDATE_WIN_STAGE_CHANGED')}
 exactNames(stage,['channel.json','objects']);exactNames(objects,['sha256']);exactNames(hashRoot,files.slice(1).map(x=>x.leaf))
 return Object.freeze({hashRoot,files:Object.freeze(files.map(Object.freeze))})
}
function makeWriter(k,profileRoot,assertOwnerHeld,probeCase){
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
  const file=(p,h)=>{let probeAcl
    const before=observe(k,h,p,false),security=acl(k,h,probeCase?value=>{probeAcl=value}:undefined)
    const raw=readUpdatePhysical(n.parent,path.basename(p),1024*1024)
    const after=observe(k,h,p,false)
    check(same(before,after)&&before.size===after.size&&BigInt(raw.length)===BigInt(after.size)&&acl(k,h)===security,'PAIR_UPDATE_WIN_IDENTITY_CHANGED')
    return {identity:before,security,digest:sha(raw),bytes:raw.length,...probeCase?{probeAcl}:{}}}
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
   if(probeCase)try{console.log(JSON.stringify(probeFinalObservation(probeCase,role,prior,prepared,final,wanted,absent(stage))))}catch{
    try{console.log(JSON.stringify({scope:'native-windows-post-publication-boolean-observation',probeCase,role,operation:prior?'replace':'create',available:false}))}catch{}
   }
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
export function createWindowsUpdateMetadataPublication({runtimeRoot,base,manifestSha256,assertOwnerHeld}){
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
 const writer=makeWriter(api(createRequire(nativePackage)),profileRoot,assertOwnerHeld)
 productWriters.set(writer,Object.freeze({profileRoot,assertOwnerHeld}))
 return writer
}
/** Native capability probe only, exact two official locked dependency
 * archives prepared by the dedicated hosted runner, not a product route. */
export function createWindowsUpdateMetadataProbe({assertOwnerHeld,control=false}){
 nativePlatform()
 const topology=process.env.GITHUB_REF==='refs/heads/qualification/windows-update-notice-topology-probe'
 check(process.env.GITHUB_ACTIONS==='true'&&process.env.RUNNER_ENVIRONMENT==='github-hosted'&&process.env.GITHUB_REPOSITORY==='LiuChang0225/PAIR-Community'&&
   (topology||process.env.GITHUB_REF==='refs/heads/qualification/windows-update-publication-probe')&&process.env.GITHUB_EVENT_NAME==='push','PAIR_UPDATE_WIN_PROBE_SCOPE')
 const root='C:\\PAIR-QA\\update-publication',nm=path.join(root,'node_modules')
 // Qualification-only alternative topology. No caller-provided destination,
 // no existing profile, no product writer registration (WeakMap remains empty).
 check(control===false||topology&&control===true,'PAIR_UPDATE_WIN_PROBE_SCOPE')
 let profileRoot=path.join(root,'profile')
 if(topology&&!control){
  const local=realpathSync(process.env.LOCALAPPDATA)
  check(ordinary(local)&&local.slice(0,3).toUpperCase()==='C:\\'&&typeof process.env.GITHUB_SHA==='string'&&/^[a-f0-9]{40}$/.test(process.env.GITHUB_SHA),'PAIR_UPDATE_WIN_PROBE_SCOPE')
  profileRoot=path.join(local,'PAIR-QA-Notice-Topology-Probe','data','profile')
  updatePhysicalDirectory(profileRoot)
 }
 const req=createRequire(path.join(nm,'koffi','package.json'))
 const js=path.join(nm,'koffi','index.cjs'),binaryRoot=path.join(nm,'@koromix','koffi-win32-x64'),entry=path.join(binaryRoot,'index.js'),native=path.join(binaryRoot,'win32_x64','koffi.node')
 check(req.resolve('koffi')===js&&req.resolve('@koromix/koffi-win32-x64')===entry,'PAIR_UPDATE_WIN_NATIVE_DEPENDENCY')
 for(const member of [js,entry,native])check(realpathSync(member)===member&&lstatSync(member).isFile()&&!lstatSync(member).isSymbolicLink()&&lstatSync(member).nlink===1,'PAIR_UPDATE_WIN_NATIVE_DEPENDENCY')
 return makeWriter(api(req,topology),profileRoot,assertOwnerHeld,topology?(control?'c-control':'localappdata'):undefined)
}

// R3 qualification only. Same-parent native handle rename, not a product
// writer. The separate old-content backup is a *different* singly-linked
// inode from the prior object; the held old object is observed separately.
// https://learn.microsoft.com/windows/win32/api/winbase/ns-winbase-file_rename_info
// https://learn.microsoft.com/windows/win32/api/minwinbase/ne-minwinbase-file_info_by_handle_class
// https://learn.microsoft.com/openspecs/windows_protocols/ms-fscc/4217551b-d2c0-42cb-9dc1-69a716cf6d0c
export function renameProbeInfo(role,parentHandle){
 check(['intent','high-water'].includes(role)&&typeof parentHandle==='bigint'&&parentHandle>0n&&parentHandle<0xffffffffffffffffn,'PAIR_UPDATE_WIN_PROBE_SCOPE')
 const name=Buffer.from(role+'.json','utf16le')
 // Windows x64 FILE_RENAME_INFO: Flags at 0, HANDLE at 8, length at
 // 16, UTF-16 filename at 20; include ABI tail padding when necessary.
 const info=Buffer.alloc(24+name.length)
 info.writeUInt32LE(1|2,0) // REPLACE_IF_EXISTS | POSIX_SEMANTICS only
 info.writeBigUInt64LE(parentHandle,8);info.writeUInt32LE(name.length,16);name.copy(info,20)
 return info
}
export function createWindowsUpdateRenameProbe({assertOwnerHeld,control=false}){
 nativePlatform()
 check(process.env.GITHUB_ACTIONS==='true'&&process.env.RUNNER_ENVIRONMENT==='github-hosted'&&process.env.GITHUB_REPOSITORY==='LiuChang0225/PAIR-Community'&&
  process.env.GITHUB_REF==='refs/heads/qualification/windows-update-notice-topology-probe'&&process.env.GITHUB_EVENT_NAME==='push'&&
  /^[a-f0-9]{40}$/.test(process.env.GITHUB_SHA??'')&&typeof assertOwnerHeld==='function'&&typeof control==='boolean','PAIR_UPDATE_WIN_PROBE_SCOPE')
 const root='C:\\PAIR-QA\\update-publication',local=realpathSync(process.env.LOCALAPPDATA),nm=path.join(root,'node_modules')
 check(ordinary(local)&&local.slice(0,3).toUpperCase()==='C:\\','PAIR_UPDATE_WIN_PROBE_SCOPE')
 const profileRoot=control?path.join(root,'rename-control','profile'):path.join(local,'PAIR-QA-Rename-Topology-Probe','data','profile')
 updatePhysicalDirectory(profileRoot);assertOwnerHeld()
 const req=createRequire(path.join(nm,'koffi','package.json')),js=path.join(nm,'koffi','index.cjs'),binaryRoot=path.join(nm,'@koromix','koffi-win32-x64')
 const entry=path.join(binaryRoot,'index.js'),native=path.join(binaryRoot,'win32_x64','koffi.node')
 check(req.resolve('koffi')===js&&req.resolve('@koromix/koffi-win32-x64')===entry,'PAIR_UPDATE_WIN_NATIVE_DEPENDENCY')
 for(const member of [js,entry,native])check(realpathSync(member)===member&&lstatSync(member).isFile()&&!lstatSync(member).isSymbolicLink()&&lstatSync(member).nlink===1,'PAIR_UPDATE_WIN_NATIVE_DEPENDENCY')
 const k=api(req),kernel=k.koffi.load('kernel32.dll')
 const readHandle=kernel.func('__stdcall','ReadFile','int',['intptr','void*','uint32','void*','void*'])
 const writeHandle=kernel.func('__stdcall','WriteFile','int',['intptr','void*','uint32','void*','void*'])
 const seek=kernel.func('__stdcall','SetFilePointerEx','int',['intptr','int64','void*','uint32'])
 const initial=makeWriter(k,profileRoot,assertOwnerHeld)
 let poisoned=false,retained
 const assertOwner=()=>{assertOwnerHeld();check(!poisoned,'PAIR_UPDATE_WIN_PUBLICATION_UNKNOWN');rejectWindowsUpdateMetadataResidue(profileRoot)}
 const readDetached=(h,prior,bytes)=>{
  // Only the exact old object, already originally observed at a physical
  // singly-linked name, may be checked while detached. Not an ordinary path
  // observer or permission relaxation. No name-based reopening of old data.
  const identity=()=>{
   const id=Buffer.alloc(24),std=Buffer.alloc(24),tag=Buffer.alloc(8)
   check(k.info(h,18,id,id.length)&&k.info(h,1,std,std.length)&&k.info(h,9,tag,tag.length),'PAIR_UPDATE_WIN_HANDLE_INFO')
   check(String(id.readBigUInt64LE(0))===prior.identity.volume&&id.subarray(8).toString('hex')===prior.identity.id&&
    std.readBigInt64LE(8)===BigInt(bytes.length)&&std.readUInt32LE(16)===0&&[0,1].includes(std[20])&&std[21]===0&&
    (tag.readUInt32LE(0)&(FORBIDDEN|0x10))===0&&tag.readUInt32LE(4)===0&&acl(k,h)===prior.security,'PAIR_UPDATE_WIN_IDENTITY_CHANGED')
   return std[20]
  }
  const before=identity(),out=Buffer.alloc(bytes.length),count=Buffer.alloc(4),position=Buffer.alloc(8)
  check(seek(h,0n,position,0)&&position.readBigInt64LE(0)===0n,'PAIR_UPDATE_WIN_HANDLE_INFO')
  let offset=0
  while(offset<out.length){count.fill(0);check(readHandle(h,out.subarray(offset),out.length-offset,count,null),'PAIR_UPDATE_WIN_HANDLE_INFO');const n=count.readUInt32LE(0);check(n>0&&n<=out.length-offset,'PAIR_UPDATE_WIN_IDENTITY_CHANGED');offset+=n}
  check(out.equals(bytes)&&identity()===before,'PAIR_UPDATE_WIN_IDENTITY_CHANGED')
 }
 function replace(role,bytes,expected,interrupt=false){
  assertOwner();check(Buffer.isBuffer(bytes)&&bytes.length>0&&bytes.length<=1024*1024&&hex(expected)&&typeof interrupt==='boolean','PAIR_UPDATE_WIN_METADATA')
  const wanted=sha(bytes),n=windowsUpdateMetadataNames(profileRoot,role,randomUUID())
  const full=leaf=>path.join(n.parent,leaf),destination=full(n.leaf),stage=full(n.stage),backup=full(n.backup),handles=[],parents=[]
  let phase='admit-parent',entered=false,attempted=false,result,prior
  const open=(p,desired,share,extra=0)=>{
   const h=k.open(extended(p),desired>>>0,share,null,3,(NO_FOLLOW|extra)>>>0,0)
   if(invalid(h))fail('PAIR_UPDATE_WIN_NATIVE_OPEN',k.error());handles.push(h);return h
  }
  const close=h=>{const i=handles.lastIndexOf(h);check(i>=0,'PAIR_UPDATE_WIN_CLOSE_UNKNOWN');handles.splice(i,1);if(!k.close(h))fail('PAIR_UPDATE_WIN_CLOSE_UNKNOWN',k.error())}
  const sameIdentity=(a,b)=>same(a,b)&&a.size===b.size
  const file=(p,h)=>{
   const before=observe(k,h,p,false),security=acl(k,h),raw=readUpdatePhysical(n.parent,path.basename(p),1024*1024),after=observe(k,h,p,false)
   check(sameIdentity(before,after)&&BigInt(raw.length)===BigInt(after.size)&&acl(k,h)===security,'PAIR_UPDATE_WIN_IDENTITY_CHANGED')
   return {identity:before,security,raw,digest:sha(raw)}
  }
  const verifyParents=()=>{assertOwnerHeld();for(const p of parents)check(same(observe(k,p.handle,p.path,true),p.identity)&&acl(k,p.handle)===p.security,'PAIR_UPDATE_WIN_IDENTITY_CHANGED')}
  const create=(p,content)=>{
   const fd=openSync(p,'wx',0o600);let original
   try{
    original=fstatSync(fd,{bigint:true});check(original.isFile()&&original.nlink===1n&&original.ino>0n&&original.size===0n&&sameNode(original,lstatSync(p,{bigint:true})))
   }finally{closeSync(fd)}
   const h=open(p,(ACCESS_WRITE|DELETE)>>>0,READ_SHARE,WRITE_THROUGH);check(sameNode(original,lstatSync(p,{bigint:true})))
   // Establish the actual inherited descriptor before copying any bytes,
   // never repair or override a different ACL. Keep this original handle.
   const empty=observe(k,h,p,false)
   check(empty.size==='0'&&empty.volume===parents[0].identity.volume&&acl(k,h)===prior.security,'PAIR_UPDATE_WIN_ACL_CHANGED')
   const written=Buffer.alloc(4)
   if(!writeHandle(h,content,content.length,written,null))fail('PAIR_UPDATE_WIN_NATIVE_PUBLICATION',k.error())
   check(written.readUInt32LE(0)===content.length,'PAIR_UPDATE_WIN_IDENTITY_CHANGED')
   if(!k.flush(h))fail('PAIR_UPDATE_WIN_FILE_FLUSH',k.error())
   const witness=file(p,h);check(same(witness.identity,empty)&&witness.raw.equals(content)&&witness.security===prior.security,'PAIR_UPDATE_WIN_ACL_CHANGED')
   return {h,witness}
  }
  try{
   updatePhysicalDirectory(profileRoot);updatePhysicalDirectory(n.parent)
   let current=n.parent.slice(0,3)
   for(const segment of ['',...n.parent.slice(3).split('\\')]){
    if(segment)current=path.join(current,segment)
    const handle=open(current,ACCESS_READ,current===n.parent?READ_SHARE|WRITE_SHARE:READ_SHARE,DIRECTORY),identity=observe(k,handle,current,true)
    if(parents.length)check(identity.volume===parents[0].identity.volume)
    parents.push({path:current,handle,identity,security:acl(k,handle)})
   }
   const volumeName=Buffer.alloc(128)
   check(k.drive(n.parent.slice(0,3))===3&&k.volume(parents[0].handle,null,0,null,null,null,volumeName,64)&&volumeName.toString('utf16le').split('\0')[0]==='NTFS','PAIR_UPDATE_WIN_VOLUME')
   verifyParents();check(!readdirSync(n.parent).some(x=>x.startsWith(n.prefix)),'PAIR_UPDATE_WIN_PUBLICATION_UNKNOWN')
   phase='compare-prior'
   const oldHandle=open(destination,(ACCESS_READ|DELETE)>>>0,READ_SHARE|DELETE_SHARE)
   prior=file(destination,oldHandle);check(prior.identity.volume===parents[0].identity.volume&&prior.digest===expected,'PAIR_UPDATE_STARTUP_CONFLICT')
   phase='create-exact-backup';entered=true
   const oldCopy=create(backup,prior.raw)
   check(!same(oldCopy.witness.identity,prior.identity),'PAIR_UPDATE_WIN_IDENTITY_CHANGED')
   phase='create-exact-stage'
   const prepared=create(stage,bytes)
   check(!same(prepared.witness.identity,prior.identity)&&!same(prepared.witness.identity,oldCopy.witness.identity),'PAIR_UPDATE_WIN_IDENTITY_CHANGED')
   const initialBackup=()=>{const current=file(backup,oldCopy.h);check(sameIdentity(current.identity,oldCopy.witness.identity)&&current.raw.equals(prior.raw)&&current.security===prior.security,'PAIR_UPDATE_WIN_BACKUP_CHANGED')}
   phase='pre-rename-cas'
   verifyParents();initialBackup();const oldAgain=file(destination,oldHandle),stageAgain=file(stage,prepared.h)
   check(sameIdentity(oldAgain.identity,prior.identity)&&oldAgain.digest===expected&&oldAgain.security===prior.security&&sameIdentity(stageAgain.identity,prepared.witness.identity)&&stageAgain.digest===wanted&&stageAgain.security===prior.security,'PAIR_UPDATE_STARTUP_CONFLICT')
   phase='handle-rename';attempted=true
   const info=renameProbeInfo(role,BigInt(parents.at(-1).handle))
   if(!k.setInfo(prepared.h,22,info,info.length))fail('PAIR_UPDATE_WIN_NATIVE_PUBLICATION',k.error())
   phase='final-file-flush'
   const final=file(destination,prepared.h)
   check(sameIdentity(final.identity,prepared.witness.identity)&&final.security===prior.security&&final.digest===wanted&&absent(stage),'PAIR_UPDATE_WIN_PUBLISHED_CHANGED')
   if(!k.flush(prepared.h))fail('PAIR_UPDATE_WIN_FILE_FLUSH',k.error())
   verifyParents();initialBackup();readDetached(oldHandle,prior,prior.raw)
   phase='independent-readback'
   const fresh=open(destination,ACCESS_READ,READ_SHARE|WRITE_SHARE|DELETE_SHARE),observed=file(destination,fresh)
   check(sameIdentity(final.identity,observed.identity)&&observed.security===prior.security&&observed.digest===wanted,'PAIR_UPDATE_WIN_PUBLISHED_CHANGED');close(fresh)
   verifyParents();initialBackup()
   // The controlled interrupted outcome leaves the exact prior copy and
   // published bytes. Neither cold reader nor writer may infer success.
   if(interrupt){
    retained={role,backup:n.backup,security:prior.security,identity:oldCopy.witness.identity,finalIdentity:final.identity,priorDigest:expected,finalDigest:wanted}
    phase='controlled-interruption';fail('PAIR_UPDATE_WIN_PROBE_INTERRUPTED')
   }
   phase='retire-exact-backup'
   const disposition=Buffer.from([1])
   if(!k.setInfo(oldCopy.h,4,disposition,disposition.length))fail('PAIR_UPDATE_WIN_BACKUP_RETIRE',k.error())
   close(oldCopy.h);check(absent(backup),'PAIR_UPDATE_WIN_BACKUP_RETIRE')
   readDetached(oldHandle,prior,prior.raw);close(oldHandle)
   phase='finish';verifyParents();check(file(destination,prepared.h).digest===wanted,'PAIR_UPDATE_WIN_PUBLISHED_CHANGED')
   result={publishedIdentityExact:true,priorStageBackupAclExact:true,oldDetachedIdentityAndBytesExact:true,independentReadbackExact:true,backupSeparateInode:true,backupRetired:true,fileFlushed:true,installAuthorized:false,powerLossQualified:false}
  }catch(error){
   if(entered||attempted){poisoned=true;throw Object.assign(Error('PAIR_UPDATE_WIN_PUBLICATION_UNKNOWN'),{code:'PAIR_UPDATE_WIN_PUBLICATION_UNKNOWN',phase,causeCode:error?.code??'unknown',...Number.isInteger(error?.win32Error)?{win32Error:error.win32Error}:{}})}
   throw error
  }finally{let failed=false;for(const h of [...handles].reverse())try{close(h)}catch{failed=true}if(failed){poisoned=true;fail('PAIR_UPDATE_WIN_CLOSE_UNKNOWN')}}
  try{assertOwnerHeld()}catch{poisoned=true;fail('PAIR_UPDATE_WIN_PUBLICATION_UNKNOWN')}
  return Object.freeze(result)
 }
 return Object.freeze({createInitial(role,bytes){assertOwner();return initial.publish(role,bytes,null)},replace,
  observeRetained(){
   assertOwnerHeld();check(poisoned&&retained,'PAIR_UPDATE_WIN_PROBE_SCOPE')
   const n=windowsUpdateMetadataNames(profileRoot,retained.role,randomUUID()),p=path.join(n.parent,retained.backup),h=k.open(extended(p),ACCESS_READ,READ_SHARE,null,3,NO_FOLLOW,0)
   if(invalid(h))fail('PAIR_UPDATE_WIN_NATIVE_OPEN',k.error())
   try{
    const before=observe(k,h,p,false),security=acl(k,h),raw=readUpdatePhysical(n.parent,retained.backup,1024*1024)
    check(same(before,retained.identity)&&same(observe(k,h,p,false),before)&&security===retained.security&&acl(k,h)===security&&sha(raw)===retained.priorDigest,'PAIR_UPDATE_WIN_BACKUP_CHANGED')
    const finalPath=path.join(n.parent,n.leaf),finalHandle=k.open(extended(finalPath),ACCESS_READ,READ_SHARE,null,3,NO_FOLLOW,0)
    if(invalid(finalHandle))fail('PAIR_UPDATE_WIN_NATIVE_OPEN',k.error())
    try{
     const final=observe(k,finalHandle,finalPath,false)
     check(same(final,retained.finalIdentity)&&acl(k,finalHandle)===retained.security&&sha(readUpdatePhysical(n.parent,n.leaf,1024*1024))===retained.finalDigest&&same(observe(k,finalHandle,finalPath,false),final)&&acl(k,finalHandle)===retained.security,'PAIR_UPDATE_WIN_PUBLISHED_CHANGED')
     return {retainedPriorBytesExact:true,retainedIndependentBackupIdentityExact:true,retainedPriorAclExact:true,publishedBytesExact:true,publishedAclExact:true,installAuthorized:false}
    }finally{if(!k.close(finalHandle))fail('PAIR_UPDATE_WIN_CLOSE_UNKNOWN',k.error())}
   }finally{if(!k.close(h))fail('PAIR_UPDATE_WIN_CLOSE_UNKNOWN',k.error())}
  }
 })
}

// R4 qualification only: fixed immutable generation files. No replace,
// delete, ACL change, product registration or migration. Reuses the exact
// ordinary native no-replace move and file/parent/DACL observations above.
export function createWindowsUpdateRevisionProbe({control,assertOwnerHeld}){
 nativePlatform()
 check(process.env.GITHUB_ACTIONS==='true'&&process.env.RUNNER_ENVIRONMENT==='github-hosted'&&process.env.GITHUB_REPOSITORY==='LiuChang0225/PAIR-Community'&&
  process.env.GITHUB_REF==='refs/heads/qualification/windows-update-notice-topology-probe'&&process.env.GITHUB_EVENT_NAME==='push'&&
  /^[a-f0-9]{40}$/.test(process.env.GITHUB_SHA??'')&&typeof assertOwnerHeld==='function'&&typeof control==='boolean','PAIR_UPDATE_WIN_PROBE_SCOPE')
 const root='C:\\PAIR-QA\\update-publication',local=realpathSync(process.env.LOCALAPPDATA),nm=path.join(root,'node_modules')
 check(ordinary(local)&&local.slice(0,3).toUpperCase()==='C:\\','PAIR_UPDATE_WIN_PROBE_SCOPE')
 const parent=control?path.join(root,'revision-control','profile'):path.join(local,'PAIR-QA-Revision-Topology-Probe','data','profile')
 updatePhysicalDirectory(parent);assertOwnerHeld()
 const req=createRequire(path.join(nm,'koffi','package.json')),js=path.join(nm,'koffi','index.cjs'),binaryRoot=path.join(nm,'@koromix','koffi-win32-x64')
 const entry=path.join(binaryRoot,'index.js'),native=path.join(binaryRoot,'win32_x64','koffi.node')
 check(req.resolve('koffi')===js&&req.resolve('@koromix/koffi-win32-x64')===entry,'PAIR_UPDATE_WIN_NATIVE_DEPENDENCY')
 for(const member of [js,entry,native])check(realpathSync(member)===member&&lstatSync(member).isFile()&&!lstatSync(member).isSymbolicLink()&&lstatSync(member).nlink===1,'PAIR_UPDATE_WIN_NATIVE_DEPENDENCY')
 const k=api(req),kernel=k.koffi.load('kernel32.dll'),write=kernel.func('__stdcall','WriteFile','int',['intptr','void*','uint32','void*','void*'])
 let poisoned=false
 const valid=leaf=>leaf==='origin.json'||/^(?:high-water|intent)-00(?:0[1-9]|[12][0-9]|3[0-2])-(?:pending|commit)\.json$/.test(leaf)
 const owned=()=>{check(!poisoned,'PAIR_UPDATE_WIN_PUBLICATION_UNKNOWN');assertOwnerHeld()}
 function withParents(operation){
  owned();const handles=[],parents=[]
  const open=(p,desired,share,extra=0)=>{const h=k.open(extended(p),desired>>>0,share,null,3,(NO_FOLLOW|extra)>>>0,0)
   if(invalid(h))fail('PAIR_UPDATE_WIN_NATIVE_OPEN',k.error());handles.push(h);return h}
  const close=h=>{const i=handles.lastIndexOf(h);check(i>=0);handles.splice(i,1);if(!k.close(h))fail('PAIR_UPDATE_WIN_CLOSE_UNKNOWN',k.error())}
  const verify=()=>{owned();for(const p of parents)check(same(observe(k,p.handle,p.path,true),p.identity)&&acl(k,p.handle)===p.security,'PAIR_UPDATE_WIN_IDENTITY_CHANGED')}
  try{
   let current=parent.slice(0,3)
   for(const segment of ['',...parent.slice(3).split('\\')]){
    if(segment)current=path.join(current,segment)
    const handle=open(current,ACCESS_READ,current===parent?READ_SHARE|WRITE_SHARE:READ_SHARE,DIRECTORY),identity=observe(k,handle,current,true)
    if(parents.length)check(identity.volume===parents[0].identity.volume)
    parents.push({path:current,handle,identity,security:acl(k,handle)})
   }
   const volumeName=Buffer.alloc(128)
   check(k.drive(parent.slice(0,3))===3&&k.volume(parents[0].handle,null,0,null,null,null,volumeName,64)&&volumeName.toString('utf16le').split('\0')[0]==='NTFS','PAIR_UPDATE_WIN_VOLUME')
   const file=(leaf,h)=>{const p=path.join(parent,leaf),before=observe(k,h,p,false),security=acl(k,h),raw=readUpdatePhysical(parent,leaf,1024*1024),after=observe(k,h,p,false)
    check(same(before,after)&&before.size===after.size&&BigInt(raw.length)===BigInt(after.size)&&acl(k,h)===security&&after.volume===parents[0].identity.volume,'PAIR_UPDATE_WIN_IDENTITY_CHANGED')
    return {identity:after,security,raw}}
   verify();const result=operation({open,close,verify,file,volume:parents[0].identity.volume});verify();return result
  }finally{let failed=false;for(const h of [...handles].reverse())try{close(h)}catch{failed=true}if(failed){poisoned=true;fail('PAIR_UPDATE_WIN_CLOSE_UNKNOWN')}}
 }
 const witness=leaf=>{check(valid(leaf));return withParents(({open,file})=>{const original=file('origin.json',open(path.join(parent,'origin.json'),ACCESS_READ,READ_SHARE)),selected=leaf==='origin.json'?original:file(leaf,open(path.join(parent,leaf),ACCESS_READ,READ_SHARE))
   check(selected.security===original.security,'PAIR_UPDATE_WIN_ACL_CHANGED');return selected})}
 return Object.freeze({
  list(){return withParents(()=>readdirSync(parent))},
  read(leaf){return witness(leaf).raw},
  witness(leaf){const {identity,security,raw}=witness(leaf);return {identity,security,digest:sha(raw)}},
  create(leaf,bytes){
   check(valid(leaf)&&Buffer.isBuffer(bytes)&&bytes.length>0&&bytes.length<=1024*1024);let entered=false
   try{return withParents(({open,close,verify,file,volume})=>{
    const destination=path.join(parent,leaf),stageLeaf='.pair-revision-'+randomUUID()+'.partial',stage=path.join(parent,stageLeaf)
    check(absent(destination)&&absent(stage),'PAIR_UPDATE_STARTUP_CONFLICT')
    const original=leaf==='origin.json'?null:file('origin.json',open(path.join(parent,'origin.json'),ACCESS_READ,READ_SHARE))
    if(!original)check(readdirSync(parent).length===0,'PAIR_UPDATE_STARTUP_CONFLICT')
    entered=true;const fd=openSync(stage,'wx',0o600);let initial
    try{initial=fstatSync(fd,{bigint:true});check(initial.isFile()&&initial.nlink===1n&&initial.ino>0n&&initial.size===0n&&sameNode(initial,lstatSync(stage,{bigint:true})))}finally{closeSync(fd)}
    const h=open(stage,ACCESS_WRITE,READ_SHARE,WRITE_THROUGH)
    check(sameNode(initial,lstatSync(stage,{bigint:true})))
    const empty=observe(k,h,stage,false),security=acl(k,h)
    check(empty.size==='0'&&empty.volume===volume&&(!original||security===original.security),'PAIR_UPDATE_WIN_ACL_CHANGED')
    const count=Buffer.alloc(4);check(write(h,bytes,bytes.length,count,null)&&count.readUInt32LE(0)===bytes.length,'PAIR_UPDATE_WIN_NATIVE_PUBLICATION')
    if(!k.flush(h))fail('PAIR_UPDATE_WIN_FILE_FLUSH',k.error())
    const prepared=file(stageLeaf,h);check(same(prepared.identity,empty)&&prepared.security===security&&prepared.raw.equals(bytes),'PAIR_UPDATE_WIN_STAGE_CHANGED');close(h)
    verify();check(absent(destination),'PAIR_UPDATE_STARTUP_CONFLICT')
    if(!k.move(extended(stage),extended(destination),8))fail('PAIR_UPDATE_WIN_NATIVE_PUBLICATION',k.error())
    const finalHandle=open(destination,ACCESS_WRITE,READ_SHARE,WRITE_THROUGH),final=file(leaf,finalHandle)
    check(same(final.identity,prepared.identity)&&final.security===security&&final.raw.equals(bytes)&&absent(stage),'PAIR_UPDATE_WIN_PUBLISHED_CHANGED')
    if(!k.flush(finalHandle))fail('PAIR_UPDATE_WIN_FILE_FLUSH',k.error())
    close(finalHandle);const fresh=file(leaf,open(destination,ACCESS_READ,READ_SHARE))
    check(same(fresh.identity,final.identity)&&fresh.security===security&&fresh.raw.equals(bytes),'PAIR_UPDATE_WIN_PUBLISHED_CHANGED')
   })}catch(error){if(entered){poisoned=true;throw Object.assign(Error('PAIR_UPDATE_WIN_PUBLICATION_UNKNOWN'),{code:'PAIR_UPDATE_WIN_PUBLICATION_UNKNOWN',causeCode:error?.code??'unknown',...Number.isInteger(error?.win32Error)?{win32Error:error.win32Error}:{}})}throw error}
  }
 })
}
