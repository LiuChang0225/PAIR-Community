/** Shared Windows physical profile/session authority candidate. Native-only
 * qualification, not a production V5 activation route. The existing Darwin
 * guard remains in both body and metadata. Reuses the pinned upstream
 * Koffi; namespace publication requires the actual held source handle. */
import {win32 as path} from 'node:path'
import {createRequire} from 'node:module'
import {release as osRelease} from 'node:os'
import {readFile} from 'node:fs/promises'
export class WindowsAuthorityError extends Error{
 constructor(code,win32Error,ntStatus){
  super(code);this.name='WindowsAuthorityError';this.code=code
  // Integer only, immediately observed from a failed native call. Never
  // retain arbitrary system text, paths, handles or file contents.
  if(Number.isInteger(win32Error)&&win32Error>=0&&win32Error<=0xffffffff)
   Object.defineProperty(this,'win32Error',{value:win32Error})
  if(Number.isInteger(ntStatus)&&ntStatus>=0&&ntStatus<=0xffffffff)
   Object.defineProperty(this,'ntStatus',{value:ntStatus})
 }
}
const fail=(code,win32Error,ntStatus)=>{throw new WindowsAuthorityError(code,win32Error,ntStatus)}
// Never interpret an NTSTATUS as a Win32 GetLastError value. For a
// synchronous native return, only exact completion and exact collision have
// a definitive meaning here; even other nonnegative statuses are unknown.
export function classifyWindowsRenameStatus(raw){
 const ntStatus=Number.isInteger(raw)&&raw>=-0x80000000&&raw<=0xffffffff?raw>>>0:null
 const outcome=ntStatus===0?'success':ntStatus===0xc0000035?'collision':ntStatus===0x103?'pending':'unknown'
 return Object.freeze({ntStatus,outcome})
}
function publicationFailure(stage,error){
 const recognized=error instanceof WindowsAuthorityError
 const cause=recognized&&/^PAIR_WIN_[A-Z_]+$/u.test(error.code)?error.code:'UNCLASSIFIED'
 const result=new WindowsAuthorityError(cause==='PAIR_WIN_DESTINATION_EXISTS'?cause:'PAIR_WIN_PUBLICATION_OUTCOME_UNKNOWN')
 Object.defineProperty(result,'publicationDiagnostic',{value:Object.freeze({stage,cause,
  win32Error:recognized&&Number.isInteger(error.win32Error)?error.win32Error:null,
  ntStatus:recognized&&Number.isInteger(error.ntStatus)?error.ntStatus:null})})
 return result
}
const FILE_ATTRIBUTE_DIRECTORY=0x10
// Reparse, offline, recall-on-open/data, virtual and device attributes are
// deliberately not local physical storage, including synced placeholders.
const forbiddenAttributes=0x400|0x1000|0x40000|0x400000|0x10000|0x40
const windowsEpoch=116444736000000000n
const ioChunk=1024*1024
const flags=Object.freeze({
 read:0x80000000,write:0xc0000000,deleteAccess:0x00010000,directoryRead:0x001000a1,
 shareRead:1,shareWrite:2,shareDelete:4,open:3,create:1,openAlways:4,
 noFollow:0x00200000,backup:0x02000000,writeThrough:0x80000000,disallowRedirects:1,
})
const idCheck=/^\d+:\d+$/u
export function windowsPhysicalPath(value){
 if(typeof value!=='string'||!value.isWellFormed()||!/^[a-zA-Z]:\\/u.test(value)||value.includes('/')||
    value.includes('\0')||value.length>32760||path.normalize(value)!==value)fail('PAIR_WIN_PATH_UNQUALIFIED')
 const drive=value.slice(0,3),tail=value.slice(3)
 if(tail){
  for(const name of tail.split('\\')){
   if(!name||/[<>:"|?*\x00-\x1f]/u.test(name)||/[. ]$/u.test(name)||name==='.'||name==='..'||
     /^(?:CON|PRN|AUX|NUL|CLOCK\$|CONIN\$|CONOUT\$|COM[1-9¹²³]|LPT[1-9¹²³])(?:\.|$)/iu.test(name))
    fail('PAIR_WIN_PATH_UNQUALIFIED')
  }
 }
 return Object.freeze({value,drive,components:Object.freeze(tail?tail.split('\\'):[])})
}
const fold=x=>x.toLowerCase()
const samePath=(a,b)=>a[0].toUpperCase()===b[0].toUpperCase()&&a.slice(1)===b.slice(1)
const extended=x=>'\\\\?\\'+x
function descendant(root,value){
 const r=windowsPhysicalPath(root),v=windowsPhysicalPath(value)
 if(!samePath(r.drive,v.drive)||v.components.length<=r.components.length||
   r.components.some((x,i)=>x!==v.components[i]))fail('PAIR_WIN_ROOT_MISMATCH')
 return v
}
const uuid='[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}'
const stageName=new RegExp('^\\.pair-(?:metadata-'+uuid+'\\.tmp|v5-publish-'+uuid+')$','u')
const markerNames=new Set(['.pair-session-metadata-v5.intent.json','.pair-session-metadata-v5.active.json',
 '.pair-session-owner-v5.intent.json','.pair-session-owner-v5.active.json'])
/** Physical storage write boundary; legacy V4 and existing metadata are
 * always read-only through this candidate. Logical V5 path/event checks
 * remain the existing body and metadata owner's responsibility. */
export function windowsMutationTarget(root,value,kind){
 const v=descendant(root,value),relative=v.components.slice(windowsPhysicalPath(root).components.length)
 const [first,...rest]=relative,leaf=relative.at(-1),v5=first==='sessions-v5',metadata=first==='storages-session-v5'
 if(first.toLowerCase()==='sessions'||first.toLowerCase()==='storages')fail('PAIR_WIN_LEGACY_READ_ONLY')
 const rootMarker=relative.length===1&&markerNames.has(leaf)
 const bodyLeaf=v5&&rest.length>=2&&leaf.endsWith('.jsonl')&&!stageName.test(leaf)
 const metadataLeaf=metadata&&rest.length===1&&leaf==='workspace.json'
 const allowed=kind==='directory'?(v5||metadata)
  :kind==='stage'?stageName.test(leaf)&&(relative.length===1||v5||metadata)
  :kind==='write'?(bodyLeaf||metadataLeaf)
  :kind==='publish'?(rootMarker||bodyLeaf||metadataLeaf):false
 if(!allowed)fail('PAIR_WIN_MUTATION_UNQUALIFIED')
 return v
}
const absoluteFromFinal=value=>{
 if(typeof value!=='string'||!value.startsWith('\\\\?\\'))fail('PAIR_WIN_PATH_UNQUALIFIED')
 return windowsPhysicalPath(value.slice(4)).value
}
// Exact native FILE_ID_INFO / FILE_BASIC_INFO / FILE_STANDARD_INFO /
// FILE_ATTRIBUTE_TAG_INFO layouts. No Node lexical stat substitute.
export function decodeWindowsFileState(id,basic,standard,tag){
 if(!Buffer.isBuffer(id)||id.length!==24||!Buffer.isBuffer(basic)||basic.length!==40||
    !Buffer.isBuffer(standard)||standard.length!==24||!Buffer.isBuffer(tag)||tag.length!==8)
  fail('PAIR_WIN_FILE_ID_UNQUALIFIED')
 const attributes=tag.readUInt32LE(0),directory=standard[21]
 if((attributes&forbiddenAttributes)!==0||tag.readUInt32LE(4)!==0||
    basic.readUInt32LE(32)!==attributes||![0,1].includes(directory)||standard[20]!==0||
    Boolean(attributes&FILE_ATTRIBUTE_DIRECTORY)!==Boolean(directory))fail('PAIR_WIN_PATH_UNQUALIFIED')
 const dev=id.readBigUInt64LE(0),ino=id.readBigUInt64LE(8)|(id.readBigUInt64LE(16)<<64n)
 const nlink=BigInt(standard.readUInt32LE(16)),size=standard.readBigInt64LE(8)
 const mt=basic.readBigInt64LE(16),ct=basic.readBigInt64LE(24)
 if(dev===0n||ino===0n||nlink===0n||(!directory&&nlink!==1n)||size<0n||mt<windowsEpoch||ct<windowsEpoch)
   fail('PAIR_WIN_FILE_ID_UNQUALIFIED')
 const identity=dev.toString()+':'+ino.toString()
 return Object.freeze({dev,ino,nlink,size,identity,mtimeNs:(mt-windowsEpoch)*100n,ctimeNs:(ct-windowsEpoch)*100n,
   isDirectory:()=>directory===1,isFile:()=>directory===0,isSymbolicLink:()=>false})
}
function sameIdentity(actual,expected){
 if(!idCheck.test(expected)||actual.identity!==expected)fail('PAIR_WIN_STORAGE_CHANGED')
}
/** Native x64 FILE_RENAME_INFORMATION: no replacement, NULL RootDirectory
 * and one simple leaf rename within the held source object's own parent.
 * This is the documented native naming mode, not Win32 relative-to-cwd.
 * https://learn.microsoft.com/windows-hardware/drivers/ddi/ntifs/ns-ntifs-_file_rename_information */
export function encodeWindowsRenameInfo(leaf){
 if(arguments.length!==1||typeof leaf!=='string')fail('PAIR_WIN_PUBLICATION_UNQUALIFIED')
 const parsed=windowsPhysicalPath('C:\\'+leaf)
 if(parsed.components.length!==1||parsed.components[0]!==leaf)fail('PAIR_WIN_PUBLICATION_UNQUALIFIED')
 // Full x64 struct capacity (24 bytes) plus UTF-16 name bytes. Zero padding,
 // ReplaceIfExists=false, RootDirectory=NULL at offset 8, no NUL in length.
 const name=Buffer.from(leaf,'utf16le'),info=Buffer.alloc(24+name.length)
 info.writeUInt32LE(name.length,16);name.copy(info,20)
 return info
}
let apiPromise
async function api(){
 if(process.platform!=='win32'||process.arch!=='x64')fail('PAIR_WIN_PLATFORM_UNQUALIFIED')
 const build=Number(osRelease().split('.')[2])
 if(!Number.isSafeInteger(build)||build<26100)fail('PAIR_WIN_DIRECTORY_API_UNQUALIFIED')
 return apiPromise??=(async()=>{
  // Resolve exactly the upstream native JSONL's dependency, not an ambient
  // global install or another copy of Koffi.
  const req=createRequire(import.meta.resolve('@deepseek-ai/dsh-session-persistence-jsonl/package.json'))
  const source=req.resolve('koffi'),pkg=JSON.parse(await readFile(path.join(path.dirname(source),'package.json'),'utf8'))
  if(pkg.name!=='koffi'||pkg.version!=='3.1.1')fail('PAIR_WIN_NATIVE_DEPENDENCY_UNQUALIFIED')
  const koffi=req('koffi'),kernel=koffi.load('kernel32.dll'),ntdll=koffi.load('ntdll.dll')
  const fn=(name,result,args)=>kernel.func('__stdcall',name,result,args)
  // Windows 11 24H2 / Server 2025 documented create-and-return-handle
  // primitive. No unsafe mkdir-then-open compatibility fallback.
  let createDirectory
  try{createDirectory=fn('CreateDirectory2W','intptr',['str16','uint32','uint32','uint32','void*'])}
  catch{fail('PAIR_WIN_DIRECTORY_API_UNQUALIFIED')}
  return Object.freeze({createDirectory,open:fn('CreateFileW','intptr',['str16','uint32','uint32','void*','uint32','uint32','intptr']),
   close:fn('CloseHandle','int',['intptr']),info:fn('GetFileInformationByHandleEx','int',['intptr','int','void*','uint32']),
   final:fn('GetFinalPathNameByHandleW','uint32',['intptr','void*','uint32','uint32']),
   drive:fn('GetDriveTypeW','uint32',['str16']),
   volume:fn('GetVolumeInformationByHandleW','int',['intptr','void*','uint32','void*','void*','void*','void*','uint32']),
   error:fn('GetLastError','uint32',[]),seek:fn('SetFilePointerEx','int',['intptr','int64','void*','uint32']),
   read:fn('ReadFile','int',['intptr','void*','uint32','void*','void*']),
   write:fn('WriteFile','int',['intptr','void*','uint32','void*','void*']),
   truncate:fn('SetEndOfFile','int',['intptr']),flush:fn('FlushFileBuffers','int',['intptr']),
   // Documented user-mode native API, FileRenameInformation class 10.
   // https://learn.microsoft.com/windows-hardware/drivers/ddi/ntifs/nf-ntifs-ntsetinformationfile
   ntSetInfo:ntdll.func('__stdcall','NtSetInformationFile','int32',['intptr','void*','void*','uint32','int'])})
 })().catch(error=>{throw error instanceof WindowsAuthorityError?error:new WindowsAuthorityError('PAIR_WIN_NATIVE_DEPENDENCY_UNQUALIFIED')})
}
function observed(k,h){
 const info=(kind,n)=>{const b=Buffer.alloc(n);if(!k.info(h,kind,b,n))fail('PAIR_WIN_FILE_ID_UNQUALIFIED',k.error());return b}
 return decodeWindowsFileState(info(18,24),info(0,40),info(1,24),info(9,8))
}
function finalPath(k,h){
 const b=Buffer.alloc(32768*2),n=k.final(h,b,32768,0)
 if(!n)fail('PAIR_WIN_PATH_UNQUALIFIED',k.error())
 if(n>=32768)fail('PAIR_WIN_PATH_UNQUALIFIED')
 return absoluteFromFinal(b.subarray(0,n*2).toString('utf16le'))
}
function assertPath(k,h,requested,kind,identity){
 const actual=observed(k,h)
 if(!samePath(finalPath(k,h),requested)||(kind==='directory'?!actual.isDirectory():!actual.isFile()))
  fail('PAIR_WIN_PATH_UNQUALIFIED')
 if(identity!==undefined)sameIdentity(actual,identity)
 return actual
}
const invalidHandle=h=>h===0||h===0n||h===-1||h===-1n||h===0xffffffffffffffffn
function nativeOpen(k,requested,access,share,disposition,extra){
 const h=k.open(extended(requested),access,share,null,disposition,(flags.noFollow|extra)>>>0,0)
 if(invalidHandle(h)){
  const error=k.error()
  fail(error===32||error===33?'PAIR_WIN_LEASE_BUSY':error===2||error===3?'PAIR_WIN_PATH_ABSENT':error===80||error===183?'PAIR_WIN_PATH_EXISTS':'PAIR_WIN_OPEN_FAILED',error)
 }
 return h
}
function closeOwned(r,h){try{if(!r.k.close(h))fail('PAIR_WIN_CLOSE_UNCERTAIN',r.k.error())}catch(error){r.closeUncertain=true;fail('PAIR_WIN_CLOSE_UNCERTAIN',error instanceof WindowsAuthorityError?error.win32Error:undefined)}}
function requireLocalNtfs(k,h,drive){
 const b=Buffer.alloc(64*2)
 if(k.drive(drive)!==3||!k.volume(h,null,0,null,null,null,b,64)||
    b.toString('utf16le').split('\0')[0]!=='NTFS')fail('PAIR_WIN_VOLUME_UNQUALIFIED')
}
const roots=new WeakMap(),files=new WeakMap()
// Unexpected pending on our synchronous stage handle is not a completed
// result. Keep the native owner and both backing buffers alive until process
// exit; fail closed instead of guessing completion or releasing the lease.
// Koffi 3.1.1 passes Buffer backing pointers directly for void* arguments.
const pendingPublications=new Set()
function ensureRoot(token,namespace=false){
 const r=roots.get(token)
 if(!r||r.closed||r.closing||r.uncertain||r.closeUncertain)fail('PAIR_WIN_AUTHORITY_REQUIRED')
 if(r.namespaceBusy&&!namespace)fail('PAIR_WIN_LEASE_IN_USE')
 for(const row of r.directories)assertPath(r.k,row.handle,row.path,'directory',row.identity)
 assertPath(r.k,r.lock,r.lockPath,'file',r.lockIdentity)
 return r
}
function bindDirectory(r,name,id){
 const prior=r.knownDirectories.get(name)
 if(prior!==undefined&&prior!==id)fail('PAIR_WIN_STORAGE_CHANGED')
 if(prior===undefined&&r.knownDirectories.size>=100_000)fail('PAIR_WIN_DIRECTORY_LIMIT')
 r.knownDirectories.set(name,id)
}
function openDirectories(r,components){
 const added=[]
 // All parent components stay open without write or delete sharing until the
 // exact leaf closes. A reparse point or noncanonical final path is refused.
 let current=r.root
 try{
  for(const component of components){
   current=path.join(current,component)
   let handle
   try{handle=nativeOpen(r.k,current,flags.read,flags.shareRead,flags.open,flags.backup)}
   catch(error){if(error.code==='PAIR_WIN_PATH_ABSENT'&&r.knownDirectories.has(current))fail('PAIR_WIN_STORAGE_CHANGED');throw error}
   let accepted=false
   try{const info=assertPath(r.k,handle,current,'directory');if(info.dev!==r.dev)fail('PAIR_WIN_VOLUME_UNQUALIFIED')
    bindDirectory(r,current,info.identity);added.push({handle,path:current,identity:info.identity});accepted=true
   }finally{if(!accepted)closeOwned(r,handle)}
  }
  return added
 }catch(error){for(const row of added.reverse())closeOwned(r,row.handle);throw error}
}
function readOrWrite(k,h,method,buffer,offset,length,position){
 if(!Buffer.isBuffer(buffer)||!Number.isSafeInteger(offset)||offset<0||!Number.isSafeInteger(length)||length<0||
   offset+length>buffer.length||!Number.isSafeInteger(position)||position<0)fail('PAIR_WIN_IO_ARGUMENT_INVALID')
 const actual=Math.min(length,ioChunk),out=Buffer.alloc(4)
 if(actual===0)return method==='read'?{bytesRead:0}:{bytesWritten:0}
 if(!k.seek(h,BigInt(position),null,0))fail('PAIR_WIN_IO_FAILED')
 // Bounded synchronous operation on this exact held native handle. No
 // reopened lexical path or cross-thread GetLastError assumption.
 if(!k[method](h,buffer.subarray(offset,offset+actual),actual,out,null))fail('PAIR_WIN_IO_FAILED')
 const bytes=out.readUInt32LE(0)
 if(bytes>actual)fail('PAIR_WIN_IO_FAILED')
 return method==='read'?{bytesRead:bytes}:{bytesWritten:bytes}
}
function liveFile(token){
 const s=files.get(token)
 if(!s||s.closed||s.closing||s.uncertain)fail('PAIR_WIN_FILE_AUTHORITY_REQUIRED')
 const r=ensureRoot(s.root)
 for(const row of s.parents)assertPath(r.k,row.handle,row.path,'directory',row.identity)
 assertPath(r.k,s.handle,s.path,'file',s.identity)
 return {s,r}
}
function fileToken(root,r,requested,disposition,mode){
 const v=mode==='read'?descendant(r.root,requested):windowsMutationTarget(r.root,requested,mode)
 const parents=openDirectories(r,v.components.slice(windowsPhysicalPath(r.root).components.length,-1))
 let handle
 try{
  const writable=mode!=='read',share=writable?flags.shareRead:flags.shareRead|flags.shareWrite
  const access=mode==='stage'?(flags.write|flags.deleteAccess)>>>0:writable?flags.write:flags.read
  handle=nativeOpen(r.k,requested,access,share,disposition,writable?flags.writeThrough:0)
  const info=assertPath(r.k,handle,requested,'file')
  if(info.dev!==r.dev)fail('PAIR_WIN_VOLUME_UNQUALIFIED')
  const state={root,parents,handle,path:requested,identity:info.identity,mode,closed:false,closing:false,uncertain:false,synced:false}
  const token=Object.freeze({
   stat(){const {s,r}=liveFile(token);return assertPath(r.k,s.handle,s.path,'file',s.identity)},
   async read(buffer,offset,length,position){const {s,r}=liveFile(token);return readOrWrite(r.k,s.handle,'read',buffer,offset,length,position)},
   async write(buffer,offset,length,position){if(state.mode==='published')fail('PAIR_WIN_FILE_READ_ONLY');const {s,r}=liveFile(token);if(s.mode!=='write'&&s.mode!=='stage')fail('PAIR_WIN_FILE_READ_ONLY');s.synced=false;return readOrWrite(r.k,s.handle,'write',buffer,offset,length,position)},
   async truncate(length){if(state.mode==='published')fail('PAIR_WIN_FILE_READ_ONLY');const {s,r}=liveFile(token);if(s.mode!=='write'&&s.mode!=='stage'||!Number.isSafeInteger(length)||length<0)fail('PAIR_WIN_IO_ARGUMENT_INVALID');s.synced=false;if(!r.k.seek(s.handle,BigInt(length),null,0)||!r.k.truncate(s.handle))fail('PAIR_WIN_IO_FAILED')},
   async sync(){if(state.mode==='published')fail('PAIR_WIN_FILE_READ_ONLY');const {s,r}=liveFile(token);if(s.mode!=='write'&&s.mode!=='stage'||!r.k.flush(s.handle))fail('PAIR_WIN_IO_FAILED');s.synced=true},
   async close(){if(state.closed)return;if(state.closing||state.pendingNative)fail('PAIR_WIN_CLOSE_UNCERTAIN');if(r.namespaceBusy)fail('PAIR_WIN_LEASE_IN_USE');state.closing=true;closeOwned(r,state.handle);for(const row of state.parents.reverse())closeOwned(r,row.handle);state.closed=true;r.children.delete(token)},
  })
  files.set(token,state);r.children.add(token);return token
 }catch(error){if(handle!==undefined)closeOwned(r,handle);for(const row of parents.reverse())closeOwned(r,row.handle);throw error}
}
/** One existing logical profile lease; exclusive native file sharing releases
 * on handle close/process death. No caller-supplied stopped/activation proof. */
export async function openWindowsProfileAuthority(root){
 const v=windowsPhysicalPath(root);if(!v.components.length)fail('PAIR_WIN_ROOT_MISMATCH')
 const k=await api(),directories=[]
 const r={k,root,children:new Set(),directories,knownDirectories:new Map(),closed:false,closing:false,namespaceBusy:false,uncertain:false,closeUncertain:false}
 let lock
 try{
  let current=v.drive
  for(const component of [null,...v.components]){
   if(component!==null)current=path.join(current,component)
   const handle=nativeOpen(k,current,flags.read,flags.shareRead,flags.open,flags.backup)
   let accepted=false
   try{const info=assertPath(k,handle,current,'directory')
    if(!directories.length){requireLocalNtfs(k,handle,v.drive);r.dev=info.dev}
    if(info.dev!==r.dev)fail('PAIR_WIN_VOLUME_UNQUALIFIED')
    directories.push({path:current,handle,identity:info.identity});accepted=true
   }finally{if(!accepted)closeOwned(r,handle)}
  }
  bindDirectory(r,root,directories.at(-1).identity)
  r.lockPath=path.join(root,'.pair-session-metadata-v5.lock')
  lock=nativeOpen(k,r.lockPath,flags.write,0,flags.openAlways,flags.writeThrough)
  const info=assertPath(k,lock,r.lockPath,'file')
  if(info.dev!==r.dev||info.size!==0n)fail('PAIR_WIN_LEASE_INVALID')
  r.lock=lock;r.lockIdentity=info.identity
  const token=Object.freeze({
   rootIdentity:directories.at(-1).identity,
   assertCurrent(){ensureRoot(token)},
   openRead(name){return fileToken(token,ensureRoot(token),name,flags.open,'read')},
   openWrite(name){return fileToken(token,ensureRoot(token),name,flags.open,'write')},
   createStage(name){return fileToken(token,ensureRoot(token),name,flags.create,'stage')},
   async ensureDirectory(name){
    ensureRoot(token)
    const target=windowsMutationTarget(root,name,'directory'),relative=target.components.slice(v.components.length),held=[]
    let parent=root;r.namespaceBusy=true
    try{
     for(const component of relative){
      const next=path.join(parent,component)
      let handle
      try{handle=nativeOpen(k,next,flags.read,flags.shareRead,flags.open,flags.backup)}
      catch(error){
       if(error.code!=='PAIR_WIN_PATH_ABSENT')throw error
       if(r.knownDirectories.has(next))fail('PAIR_WIN_STORAGE_CHANGED')
       // Atomically create exactly the final directory and receive its
       // no-redirect handle. No separate lexical mkdir/open or rename gap.
       // A competing creation is refused, never adopted as this attempt.
       handle=k.createDirectory(extended(next),flags.directoryRead,flags.shareRead,flags.disallowRedirects,null)
       if(invalidHandle(handle)){
        const error=k.error()
        fail(error===80||error===183?'PAIR_WIN_DESTINATION_EXISTS':'PAIR_WIN_PUBLICATION_OUTCOME_UNKNOWN')
       }
      }
      let accepted=false
      try{const info=assertPath(k,handle,next,'directory')
       if(info.dev!==r.dev)fail('PAIR_WIN_VOLUME_UNQUALIFIED')
       bindDirectory(r,next,info.identity);held.push({handle,path:next,identity:info.identity});accepted=true
      }finally{if(!accepted)closeOwned(r,handle)}
      parent=next
     }
     ensureRoot(token,true);return held.at(-1).identity
    }catch(error){r.uncertain=true;throw error instanceof WindowsAuthorityError?error:new WindowsAuthorityError('PAIR_WIN_PUBLICATION_OUTCOME_UNKNOWN')}
    finally{try{for(const row of held.reverse())closeOwned(r,row.handle)}finally{r.namespaceBusy=false}}
   },
   async publishNew(staged,destination){
    const {s,r:state}=liveFile(staged)
    windowsMutationTarget(root,destination,'publish')
    if(state!==r||s.root!==token||s.mode!=='stage'||!s.synced||!samePath(path.dirname(s.path),path.dirname(destination))||fold(s.path)===fold(destination))
      fail('PAIR_WIN_PUBLICATION_UNQUALIFIED')
    // Rename the held object, not its potentially exchanged lexical name.
    // Its own DELETE access permits this operation; other processes cannot
    // obtain DELETE or write access because the source shares READ only.
    const parent=s.parents.at(-1)??r.directories.at(-1)
    if(!samePath(parent.path,path.dirname(s.path))||!samePath(parent.path,path.dirname(destination)))
     fail('PAIR_WIN_PUBLICATION_UNQUALIFIED')
    assertPath(k,parent.handle,path.dirname(destination),'directory',parent.identity)
    // The exact source and all parent handles remain held, non-shareable
    // for writes/deletion. NULL root + simple leaf uses the source's OWN
    // parent, never a target path lookup or the process working directory.
    const renameInfo=encodeWindowsRenameInfo(path.basename(destination)),ios=Buffer.alloc(16)
    r.namespaceBusy=true
    let phase='nt-set-rename-info'
    try{
     // Internally created stage uses CreateFileW without FILE_FLAG_OVERLAPPED
     // (synchronous). Only the actual native return is authoritative on a
     // nonpending operation. No retry, fallback or guessed Win32 mapping.
     const {outcome,ntStatus}=classifyWindowsRenameStatus(k.ntSetInfo(s.handle,ios,renameInfo,renameInfo.length,10))
     if(outcome==='pending'){
      s.pendingNative=true;r.closeUncertain=true
      pendingPublications.add({r,s,token,staged,ios,renameInfo})
     }
     if(outcome!=='success')
      fail(outcome==='collision'?'PAIR_WIN_DESTINATION_EXISTS':'PAIR_WIN_PUBLICATION_OUTCOME_UNKNOWN',undefined,ntStatus)
     // File flush and exact namespace observation, not a documented power-loss
     // guarantee for directory metadata. Future journal recovery remains required.
     phase='flush-published'
     if(!k.flush(s.handle))fail('PAIR_WIN_PUBLICATION_OUTCOME_UNKNOWN',k.error())
     phase='revalidate-root';ensureRoot(token,true)
     phase='revalidate-held-parents'
     for(const row of s.parents)assertPath(k,row.handle,row.path,'directory',row.identity)
     assertPath(k,parent.handle,path.dirname(destination),'directory',parent.identity)
     phase='verify-held-file';assertPath(k,s.handle,destination,'file',s.identity)
     phase='open-published-name'
     const verify=nativeOpen(k,destination,flags.read,flags.shareRead|flags.shareWrite|flags.shareDelete,flags.open,0)
     try{
      phase='verify-published-name'
      const identity=assertPath(k,verify,destination,'file');sameIdentity(identity,s.identity)
     }finally{
      try{closeOwned(r,verify)}catch(error){phase='close-verification';throw error}
     }
     s.path=destination;s.mode='published';s.synced=true
     return Object.freeze({identity:s.identity,kind:'published-held-handle-process-observed'})
    }catch(error){s.uncertain=true;r.uncertain=true;throw publicationFailure(phase,error)}finally{r.namespaceBusy=false}
   },
   async close(){if(r.closed)return;if(r.closeUncertain)fail('PAIR_WIN_CLOSE_UNCERTAIN');if(r.children.size||r.closing||r.namespaceBusy)fail('PAIR_WIN_LEASE_IN_USE')
    r.closing=true
    try{for(const row of [...directories].reverse())closeOwned(r,row.handle);closeOwned(r,lock);r.closed=true}
    catch{fail('PAIR_WIN_CLOSE_UNCERTAIN')}
   },
  })
  roots.set(token,r);return token
 }catch(error){
  // Keep the physical lock on an uncertain native cleanup; never imply a
  // completed stopped owner after a failed close.
  if(r.closeUncertain)fail('PAIR_WIN_CLOSE_UNCERTAIN')
  for(const row of directories.reverse())closeOwned(r,row.handle)
  if(lock!==undefined)closeOwned(r,lock)
  throw error instanceof WindowsAuthorityError?error:new WindowsAuthorityError('PAIR_WIN_OPEN_FAILED')
 }
}
