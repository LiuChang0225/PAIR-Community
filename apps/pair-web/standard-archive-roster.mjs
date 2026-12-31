// Build/read standard profile package inventory without extracting tar archives.
// Every program member is pinned by size and SHA-256, independent of pnpm
// hardlink inode sharing. No executable archive metadata or user data is used.
import { createHash } from 'node:crypto'
import { gunzipSync } from 'node:zlib'
import { lstat, open, readdir, realpath,readlink,mkdir,mkdtemp,rm } from 'node:fs/promises'
import { constants,lstatSync,realpathSync,openSync,fstatSync,readSync,closeSync } from 'node:fs'
import { isAbsolute, join, relative, sep, basename } from 'node:path'
import { spawn } from 'node:child_process'
class RosterFailure extends Error {
 constructor(why){super('PAIR standard package roster: '+why);this.why=why}
}
const fail=why=>{throw new RosterFailure(why)}
// A closed diagnostic vocabulary for ordinary package integrity failures. It
// gives support/CI a package ROLE and failed verification step only. Never
// emit named members, path spellings, hashes, ACL details or exception text.
const closureRoles=Object.freeze({'@pair/llm-provider-canonical':'PROVIDER','@pair/document-processing':'DOCUMENT','@pair/kb-lite':'KB','@pair/meeting-notes':'MEETING','@pair/skill-center':'SKILL','@pair/llm-provider-models-ui':'MODELS'})
const closureCode=/^PAIR_RC3_CLOSURE_(PROVIDER|DOCUMENT|KB|MEETING|SKILL|MODELS)_(ROSTER|PROFILE_ROOT|STORE_ROOT|PACKAGE_ROOT|SELECTION|SHIMS_BEFORE|OBSERVE_BEFORE|TREE_SCAN|SHIMS_AFTER|OBSERVE_AFTER)_(REJECTED|CASE|PATH|TYPE_SIZE|CONTENT_IDENTITY|CHANGED|UNEXPECTED_DIR|UNEXPECTED_FILE|MISSING_MEMBER|SHIM_SHAPE|SHIM_COMPARE|OBSERVER_FAILED|OBSERVER_REJECTED|OBSERVER_PROTOCOL|IO_MISSING|IO_DENIED|IO_BUSY|IO_OTHER)$/
export const isClosureFailureCode=code=>typeof code==='string'&&closureCode.test(code)&&!/[^A-Z0-9_]/.test(code)
function closureReason(error){
 if(error instanceof RosterFailure){
  const why=error.why
  if(why.startsWith('nonphysical '))return why.endsWith('(stored casing differs)')?'CASE':'PATH'
  if(why==='package not selected inside profile store'||why==='unsupported Windows native package layout'||why==='unexpected installed member path')return 'PATH'
  if(why==='installed member type/size differs')return 'TYPE_SIZE'
  if(why==='installed member SHA-256/identity differs')return 'CONTENT_IDENTITY'
  if(['member changed while opening','directory changed while verifying package','managed shim changed','native managed shim changed','native managed shim changed during verification','managed shim identity changed','Windows storage identity changed'].includes(why))return 'CHANGED'
  if(why==='unexpected installed package directory')return 'UNEXPECTED_DIR'
  if(why==='unexpected installed package file')return 'UNEXPECTED_FILE'
  if(why==='missing installed package member')return 'MISSING_MEMBER'
  if(['unexpected native Windows managed shim shape','nonordinary native Windows managed shim','reviewed managed bin target missing in archive','unexpected native Mac managed shim list','native managed shim target differs'].includes(why))return 'SHIM_SHAPE'
  if(why.startsWith('WINDOWS_MANAGED_SHIMS_UNQUALIFIED '))return 'SHIM_COMPARE'
  if(why==='Windows storage observer failed')return 'OBSERVER_FAILED'
  if(why==='native Windows storage unqualified')return 'OBSERVER_REJECTED'
  if(['Windows storage observer invalid receipt','native Windows physical/reparse check unavailable','Windows observer request bound','verified observer input unavailable'].includes(why))return 'OBSERVER_PROTOCOL'
  return 'REJECTED'
 }
 if(error?.code==='ENOENT'||error?.code==='ENOTDIR')return 'IO_MISSING'
 if(error?.code==='EACCES'||error?.code==='EPERM')return 'IO_DENIED'
 if(error?.code==='EBUSY'||error?.code==='EAGAIN')return 'IO_BUSY'
 return 'IO_OTHER'
}
// Keep the original exception available inside this function's process for
// development/tests; the host's admission IPC accepts the fixed code ONLY.
// In particular diagnostics are never evidence of native qualification.
function classifiedClosureFailure(error,name,step){
 // Preserve prior explicit profile codes (including nested closure codes).
 // The admission mapper independently admits fixed known codes only.
 if(typeof error?.code==='string'&&error.code.startsWith('PAIR_RC3_'))return error
 const role=Object.hasOwn(closureRoles,name)?closureRoles[name]:undefined
 const code='PAIR_RC3_CLOSURE_'+role+'_'+step+'_'+closureReason(error)
 if(!isClosureFailureCode(code))return error
 return Object.assign(new Error(error instanceof Error?error.message:'PAIR standard package closure rejected'),{code})
}
const sha=b=>createHash('sha256').update(b).digest('hex')
const hash=x=>typeof x==='string'&&/^[0-9a-f]{64}$/.test(x)
const plain=x=>x!==null&&typeof x==='object'&&!Array.isArray(x)
const decoder=new TextDecoder('utf-8',{fatal:true})
const limits=Object.freeze({archive:96*1024*1024,expanded:384*1024*1024,member:64*1024*1024,count:60000})
const decode=b=>decoder.decode(b)
const exact=(x,keys)=>plain(x)&&Object.keys(x).length===keys.length&&keys.every(key=>Object.hasOwn(x,key))
const validName=x=>typeof x==='string'&&/^@[a-z0-9-]+\/[a-z0-9-]+$/.test(x)
const validVersion=x=>typeof x==='string'&&/^\d+\.\d+\.\d+(?:-[A-Za-z0-9.-]+)?$/.test(x)
const stable=(a,b)=>['dev','ino','size','mtimeNs','ctimeNs','mode','nlink'].every(k=>a[k]===b[k])
const physicalInside=(root,path)=>{const p=relative(root,path);return p!==''&&p!=='..'&&!p.startsWith('..'+sep)&&!isAbsolute(p)}
function textField(buf){const end=buf.indexOf(0);return decode(end<0?buf:buf.subarray(0,end))}
function numberField(buf){
 const s=buf.toString('ascii').replace(/^[\0 ]+|[\0 ]+$/g,'')
 if(!/^[0-7]+$/.test(s))fail('invalid tar octal field')
 const n=Number.parseInt(s,8);if(!Number.isSafeInteger(n))fail('tar numeric field exceeds bound');return n
}
function checksum(header){
 const wanted=numberField(header.subarray(148,156))
 let actual=0;for(let i=0;i<512;i++)actual+=(i>=148&&i<156?32:header[i])
 if(wanted!==actual)fail('tar checksum mismatch')
}
const allZero=buf=>buf.every(n=>n===0)
function memberPath(path,{directory=false}={}){
 if(typeof path!=='string'||path.length>4096||path.normalize('NFC')!==path)fail('invalid archive member path')
 if(directory&&path.endsWith('/'))path=path.slice(0,-1)
 const parts=path.split('/')
 if(parts[0]!=='package'||(parts.length<2&&!directory))fail('archive member is outside package root')
 const segments=parts.slice(1)
 for(const part of segments){
  if(!part||part==='.'||part==='..'||part.length>255||/[\x00-\x1f\x7f\\<>:"|?*]/u.test(part)||/[ .]$/.test(part)
   ||/^(?:CON|PRN|AUX|NUL|COM[1-9¹²³]|LPT[1-9¹²³])(?:\.|$)/iu.test(part))fail('unsafe Windows-compatible member name')
 }
 return segments.join('/')
}
function compareName(a,b){return a<b?-1:a>b?1:0}
function parsePaxPath(bytes){
 // Only the local PAX path extension is emitted by PAIR's verified packers.
 // Reject overriding size, links, global headers, sparse fields and all other
 // metadata rather than interpreting an unneeded tar feature.
 let off=0,path
 while(off<bytes.length){
  const space=bytes.indexOf(32,off)
  if(space<=off||space-off>8)fail('invalid PAX length')
  const field=bytes.subarray(off,space).toString('ascii')
  if(!/^[1-9]\d*$/.test(field))fail('invalid PAX numeric field')
  const length=Number(field),end=off+length
  if(end>bytes.length||end<=space+2||bytes[end-1]!==10)fail('invalid PAX row')
  const row=decode(bytes.subarray(space+1,end-1))
  if(!row.startsWith('path=')||path!==undefined)fail('unexpected PAX field')
  path=row.slice(5);off=end
 }
 if(!path)fail('no PAX path');return path
}
function notePath(rel,kind,paths){
 if(!rel)return
 const components=rel.split('/')
 for(let i=1;i<=components.length;i++){
  const path=components.slice(0,i).join('/'),key=path.toLowerCase()
  const type=i===components.length?kind:'dir',previous=paths.get(key)
  if(previous&&(previous.path!==path||previous.type!==type))fail('duplicate/case-colliding archive path')
  if(previous&&type==='file')fail('duplicate file member')
  if(!previous)paths.set(key,{path,type})
 }
}
function validateRoster(roster,{expectedName,expectedVersion,expectedArchiveSha256}){
 if(!exact(roster,['schema','name','version','archiveSha256','memberCount','logicalBytes','files'])||roster.schema!==1||roster.name!==expectedName||roster.version!==expectedVersion||
    roster.archiveSha256!==expectedArchiveSha256||!validName(roster.name)||!validVersion(roster.version)||!hash(roster.archiveSha256)||!plain(roster.files)||
    !Number.isSafeInteger(roster.memberCount)||roster.memberCount<1||roster.memberCount>limits.count||roster.memberCount!==Object.keys(roster.files).length||
    !Number.isSafeInteger(roster.logicalBytes)||roster.logicalBytes<1||roster.logicalBytes>limits.expanded)fail('invalid roster identity or bounds')
 let total=0;const paths=new Map()
 for(const [path,row] of Object.entries(roster.files)){
  if(memberPath('package/'+path)!==path||!exact(row,['size','sha256'])||!Number.isSafeInteger(row.size)||row.size<0||row.size>limits.member||!hash(row.sha256))fail('invalid roster file record')
  notePath(path,'file',paths);total+=row.size
 }
 if(total!==roster.logicalBytes||!Object.hasOwn(roster.files,'package.json'))fail('roster coverage differs')
 return Object.freeze({files:roster.files,dirs:new Set([...paths.values()].filter(x=>x.type==='dir').map(x=>x.path))})
}
function inspectStandardArchive({archiveBytes,expectedName,expectedVersion,expectedArchiveSha256,selected=[]}){
 if(!Buffer.isBuffer(archiveBytes)||archiveBytes.length<1||archiveBytes.length>limits.archive||!validName(expectedName)||!validVersion(expectedVersion)||!hash(expectedArchiveSha256)||sha(archiveBytes)!==expectedArchiveSha256)fail('archive identity differs')
 if(!Array.isArray(selected)||selected.length>8||new Set(selected).size!==selected.length||selected.some(p=>memberPath("package/"+p)!==p))fail("invalid selected archive members")
 const selectedBytes=new Map()
 let tar;try{tar=gunzipSync(archiveBytes,{maxOutputLength:limits.expanded})}catch{fail('invalid/bounded gzip archive')}
 if(tar.length%512!==0)fail('unaligned tar')
 let offset=0,extension,ended=false,total=0,manifest
 const files=new Map(),paths=new Map()
 while(offset+512<=tar.length){
  const header=tar.subarray(offset,offset+512);offset+=512
  if(allZero(header)){
   if(extension!==undefined||offset+512>tar.length||!allZero(tar.subarray(offset)))fail('invalid tar end marker')
   ended=true;break
  }
  checksum(header)
  const magic=textField(header.subarray(257,263))
  if(magic!=='ustar'&&magic!=='ustar ')fail('unsupported tar dialect')
  const size=numberField(header.subarray(124,136)),padded=Math.ceil(size/512)*512
  if(size>limits.member||offset+padded>tar.length)fail('tar member exceeds bound')
  const bytes=tar.subarray(offset,offset+size)
  if(!allZero(tar.subarray(offset+size,offset+padded)))fail('tar member padding differs')
  offset+=padded
  const type=header[156]
  if(type===120){ // x: one local PAX header, only path
   if(extension!==undefined||size>16*1024)fail('unexpected PAX extension')
   extension=parsePaxPath(bytes);continue
  }
  if(type!==0&&type!==48&&type!==53)fail('non-ordinary tar member')
  const prefix=textField(header.subarray(345,500)),name=textField(header.subarray(0,100))
  const path=memberPath(extension??(prefix?prefix+'/'+name:name),{directory:type===53});extension=undefined
  notePath(path,type===53?'dir':'file',paths)
  if(type===53){if(size!==0)fail('directory bytes in tar');continue}
  if(files.size>=limits.count)fail('too many archive members')
  files.set(path,{size,sha256:sha(bytes)});total+=size
  if(selected.includes(path))selectedBytes.set(path,Buffer.from(bytes))
  if(path==='package.json'){
   if(size>512*1024)fail('manifest exceeds bound')
   try{manifest=JSON.parse(decode(bytes))}catch{fail('invalid package manifest')}
  }
 }
 if(!ended||!plain(manifest)||manifest.name!==expectedName||manifest.version!==expectedVersion||typeof manifest.dsh?.bundle?.patch!=='string')fail('archive package identity/bundle differs')
 const roster={schema:1,name:expectedName,version:expectedVersion,archiveSha256:expectedArchiveSha256,memberCount:files.size,logicalBytes:total,
  files:Object.fromEntries([...files].sort(([a],[b])=>compareName(a,b)))}
 validateRoster(roster,{expectedName,expectedVersion,expectedArchiveSha256})
 if(selectedBytes.size!==selected.length)fail('selected archive member absent')
 return {rosterBytes:Buffer.from(JSON.stringify(roster)+'\n'),selectedBytes}
}
export function standardArchiveMemberRosterBytes(input){return inspectStandardArchive({...input,selected:[]}).rosterBytes}
/** Selected bytes come from the same complete validated ordinary archive parse. */
export function inspectStandardArchiveMembers(input){return inspectStandardArchive(input)}
export function readStandardArchiveMemberRoster({rosterBytes,expectedName,expectedVersion,expectedArchiveSha256,expectedRosterSha256,expectedMemberCount}){
 if(!Buffer.isBuffer(rosterBytes)||rosterBytes.length>16*1024*1024||!hash(expectedRosterSha256)||sha(rosterBytes)!==expectedRosterSha256)fail('sealed member roster digest differs')
 let roster;try{roster=JSON.parse(decode(rosterBytes))}catch{fail('invalid member roster JSON')}
 validateRoster(roster,{expectedName,expectedVersion,expectedArchiveSha256})
 if(roster.memberCount!==expectedMemberCount)fail('member roster count differs')
 // Return detached frozen records; callers may not mutate the validated rows
 // after this check. This is still only a sealed-catalog verified inventory,
 // not a live selected-owner or Windows admission.
 for(const item of Object.values(roster.files))Object.freeze(item)
 Object.freeze(roster.files);return Object.freeze(roster)
}
async function physicalDir(path,role='package directory') {
 if(typeof path!=='string'||!isAbsolute(path))fail('nonphysical '+role+' (invalid absolute path)')
 const actual=await realpath(path)
 if(actual!==path)fail('nonphysical '+role+(process.platform==='win32'&&actual.toLowerCase()===path.toLowerCase()?' (stored casing differs)':' (native spelling differs)'))
 const st=await lstat(path,{bigint:true})
 if(!st.isDirectory()||st.isSymbolicLink())fail('nonphysical '+role+' (directory type differs)')
 return st
}
const verifiedProgramFileShape=(before,row)=>before.isFile()&&!before.isSymbolicLink()&&before.size===BigInt(row.size)
async function verifiedFile(path,row) {
 const before=await lstat(path,{bigint:true})
 if(!verifiedProgramFileShape(before,row)||await realpath(path)!==path)fail('installed member type/size differs')
 // A pnpm store may use hardlinks for immutable public PROGRAM bytes. Their
 // exact contents are verified; this allowance is never a user-storage grant.
 const fd=await open(path,constants.O_RDONLY|(constants.O_NOFOLLOW||0))
 try{
  if(!stable(before,await fd.stat({bigint:true})))fail('member changed while opening')
  const bytes=await fd.readFile()
  if(bytes.length!==row.size||sha(bytes)!==row.sha256||!stable(before,await fd.stat({bigint:true}))||!stable(before,await lstat(path,{bigint:true}))||await realpath(path)!==path)fail('installed member SHA-256/identity differs')
 }finally{await fd.close()}
}
/** A synchronous live witness for the selected immutable program's fixed
 * package.json only, after the original complete native owner verification.
 * The input roster is the already sealed selected archive roster. No file
 * path or link-policy flag is accepted from an updater caller. This is not a
 * native ACL/installation permit; private profile/feed files use their
 * original single-link reader. */
export function witnessInstalledStandardPackageManifest({profileDir,name,version,archiveSha256,roster}){
 if(!validName(name)||!validVersion(version)||!hash(archiveSha256)||!Object.isFrozen(roster)||
    !Object.isFrozen(roster.files)||roster.name!==name||roster.version!==version||roster.archiveSha256!==archiveSha256)fail('invalid selected manifest roster')
 const row=roster.files['package.json']
 if(!Object.isFrozen(row)||!exact(row,['size','sha256'])||!Number.isSafeInteger(row.size)||row.size<1||row.size>512*1024||!hash(row.sha256))fail('invalid selected manifest record')
 const physicalRoot=path=>{
  const st=lstatSync(path,{bigint:true})
  if(!isAbsolute(path)||realpathSync(path)!==path||!st.isDirectory()||st.isSymbolicLink()||st.ino<=0n)fail('nonphysical selected package directory')
  return st
 }
 physicalRoot(profileDir)
 const store=join(profileDir,'node_modules');physicalRoot(store)
 const selected=join(store,name),packageDir=realpathSync(selected)
 if(!physicalInside(store,packageDir))fail('package not selected inside profile store')
 const root=physicalRoot(packageDir),path=join(packageDir,'package.json'),before=lstatSync(path,{bigint:true})
 if(!verifiedProgramFileShape(before,row)||realpathSync(path)!==path)fail('installed member type/size differs')
 if(before.nlink<1n||before.ino<=0n)fail('invalid selected program identity')
 const same=st=>stable(before,st)&&before.birthtimeNs===st.birthtimeNs
 const fd=openSync(path,constants.O_RDONLY|(constants.O_NOFOLLOW||0))
 try{
  if(!same(fstatSync(fd,{bigint:true})))fail('member changed while opening')
  const bytes=Buffer.alloc(row.size)
  for(let offset=0;offset<bytes.length;){const n=readSync(fd,bytes,offset,bytes.length-offset,null);if(n<=0)fail('installed member SHA-256/identity differs');offset+=n}
  if(sha(bytes)!==row.sha256||!same(fstatSync(fd,{bigint:true}))||!same(lstatSync(path,{bigint:true}))||realpathSync(path)!==path)fail('installed member SHA-256/identity differs')
  const pkg=JSON.parse(decode(bytes)),afterRoot=physicalRoot(packageDir)
  if(pkg.name!==name||pkg.version!==version||realpathSync(selected)!==packageDir||!stable(root,afterRoot)||root.birthtimeNs!==afterRoot.birthtimeNs||
     !same(fstatSync(fd,{bigint:true}))||!same(lstatSync(path,{bigint:true}))||realpathSync(path)!==path)fail('selected package manifest identity differs')
  return Object.freeze({packageDir,root:Object.freeze([String(root.dev),String(root.ino),String(root.birthtimeNs)]),sha256:row.sha256,
   dev:String(before.dev),ino:String(before.ino),birth:String(before.birthtimeNs),size:String(before.size),mtime:String(before.mtimeNs),ctime:String(before.ctimeNs),mode:String(before.mode),nlink:String(before.nlink)})
 }finally{closeSync(fd)}
}
// Only npm-declared bins already reviewed for the exact canonical/skill
// package roles. These are package-manager-generated names, not archive
// files; do not permit an arbitrary executable hidden under .bin.
const reviewedBins=Object.freeze({
 '@pair/llm-provider-canonical':Object.freeze({'pi-ai':'node_modules/@earendil-works/pi-ai/dist/cli.js'}),
 '@pair/skill-center':Object.freeze({'mcp-server-filesystem':'node_modules/@modelcontextprotocol/server-filesystem/dist/index.js',
   'node-which':'node_modules/which/bin/node-which','which-command':'node_modules/which-command/cli.js'}),
})
async function managedShims({packageDir,expectedName,roster,verifyManagedWindowsShims,rootOnly}){
 if(rootOnly)return Object.freeze({dirs:[],paths:[],rows:[]})
 const bins=reviewedBins[expectedName]
 if(!bins)return Object.freeze({dirs:[],paths:[],rows:[]})
 for(const target of Object.values(bins))if(!Object.hasOwn(roster.files,target))fail('reviewed managed bin target missing in archive')
 const binRel='node_modules/.bin',dir=join(packageDir,'node_modules','.bin')
 await physicalDir(dir)
 const names=(await readdir(dir,{withFileTypes:true})).sort((a,b)=>compareName(a.name,b.name))
 const rows=[]
 if(process.platform==='win32'){
  const allowed=new Set(Object.keys(bins).flatMap(name=>[name,name+'.cmd',name+'.ps1']))
  if(names.some(entry=>!allowed.has(entry.name)||!entry.isFile()||entry.isSymbolicLink())||
    Object.keys(bins).some(name=>!names.some(entry=>entry.name===name)||!names.some(entry=>entry.name===name+'.cmd')))fail('unexpected native Windows managed shim shape')
  for(const entry of names){
   const path=join(dir,entry.name),stat=await lstat(path,{bigint:true})
   if(!stat.isFile()||stat.isSymbolicLink()||stat.nlink!==1n||stat.size>128n*1024n||await realpath(path)!==path)fail('nonordinary native Windows managed shim')
   const fd=await open(path,constants.O_RDONLY)
   try{
    if(!stable(stat,await fd.stat({bigint:true})))fail('managed shim changed')
    const bytes=await fd.readFile()
    if(!stable(stat,await fd.stat({bigint:true}))||!stable(stat,await lstat(path,{bigint:true})))fail('managed shim changed')
    rows.push(Object.freeze({name:entry.name,size:bytes.length,sha256:sha(bytes)}))
   }finally{await fd.close()}
  }
  // The installed shims are executable generated program code, not a member
  // of the archive. Only a host-supplied reviewed reference of exact pinned
  // pnpm output can qualify them; target comments are insufficient.
  if(typeof verifyManagedWindowsShims!=='function'||await verifyManagedWindowsShims({packageDir,expectedName,expectedBins:bins,entries:Object.freeze(rows)})!==true)
    fail('WINDOWS_MANAGED_SHIMS_UNQUALIFIED '+expectedName+' '+rows.map(row=>row.name).join(','))
  return Object.freeze({dirs:[binRel],paths:rows.map(row=>binRel+'/'+row.name),rows:Object.freeze(rows)})
 }
 if(process.platform!=='darwin')fail('native managed shim platform not qualified')
 const expected=Object.keys(bins).sort(compareName)
 if(JSON.stringify(names.map(entry=>entry.name))!==JSON.stringify(expected))fail('unexpected native Mac managed shim list')
 for(const entry of names){
  const path=join(dir,entry.name),expectedPath=join(packageDir,...bins[entry.name].split('/'))
  if(!entry.isSymbolicLink()||await realpath(path)!==expectedPath)fail('native managed shim target differs')
  const before=await readlink(path)
  if(!(await lstat(path)).isSymbolicLink()||await readlink(path)!==before||await realpath(path)!==expectedPath)fail('native managed shim changed')
  rows.push(Object.freeze({name:entry.name,target:bins[entry.name]}))
 }
 return Object.freeze({dirs:[binRel],paths:[],rows:Object.freeze(rows)})
}
/** This verifies a physical direct package root against the approved archive.
 * It deliberately does not silently follow a relocated/hoisted bundled
 * member or skip unknown files. If a native package manager layout differs,
 * its closure needs separate qualified materialization before admission.
 * Caller must establish genuine native row selection separately.
 */
export async function verifyInstalledStandardPackage(options){
 let step='ROSTER'
 try{return await verifyInstalledClosure(options,next=>{step=next})}
 catch(error){throw classifiedClosureFailure(error,options?.expectedName,step)}
}
async function verifyInstalledClosure({packageDir,profileDir,roster,expectedName,expectedVersion,expectedArchiveSha256,observeWindowsTree,rootOnly=false,verifyManagedWindowsShims},mark){
 if(rootOnly&&['@pair/document-processing','@pair/kb-lite'].includes(expectedName))fail('privileged package requires full member verification')
 const full=validateRoster(roster,{expectedName,expectedVersion,expectedArchiveSha256})
 const rootMember=path=>!path.startsWith('node_modules/')
 const expected=rootOnly?{files:Object.fromEntries(Object.entries(full.files).filter(([path])=>rootMember(path))),dirs:new Set([...full.dirs].filter(rootMember))}:full
 const memberCount=Object.keys(expected.files).length
 mark('PROFILE_ROOT');await physicalDir(profileDir)
 const store=join(profileDir,'node_modules')
 mark('STORE_ROOT');await physicalDir(store);mark('PACKAGE_ROOT');await physicalDir(packageDir)
 mark('SELECTION');if(!physicalInside(store,packageDir)||await realpath(join(store,expectedName))!==packageDir)fail('package not selected inside profile store')
 mark('SHIMS_BEFORE');const shims=await managedShims({packageDir,expectedName,roster,verifyManagedWindowsShims,rootOnly})
 const observe=async()=>{
  if(process.platform==='win32'){
   if(typeof observeWindowsTree!=='function'||await observeWindowsTree({profileDir,packageDir,packageName:expectedName,memberCount:memberCount+shims.paths.length,memberPaths:[...Object.keys(expected.files),...shims.paths],dirs:[...expected.dirs,...shims.dirs]})!==true)fail('native Windows physical/reparse check unavailable')
  }
 }
 mark('OBSERVE_BEFORE');await observe()
 mark('TREE_SCAN');const seen=new Set()
 async function walk(dir){
  const before=await physicalDir(dir)
  for(const entry of await readdir(dir,{withFileTypes:true})){
   const path=join(dir,entry.name),rel=relative(packageDir,path).split(sep).join('/')
   if(memberPath('package/'+rel,{directory:entry.isDirectory()})!==rel||entry.isSymbolicLink())fail('unexpected installed member path')
   if(entry.isDirectory()){
    if(shims.dirs.includes(rel)){await physicalDir(path);continue}
    if(!expected.dirs.has(rel))fail('unexpected installed package directory')
    if(rootOnly&&rel==='node_modules'){await physicalDir(path);continue}
    await walk(path);continue
   }
   if(!entry.isFile()||!Object.hasOwn(expected.files,rel)||seen.has(rel))fail('unexpected installed package file')
   await verifiedFile(path,expected.files[rel]);seen.add(rel)
  }
  if(!stable(before,await physicalDir(dir)))fail('directory changed while verifying package')
 }
 await walk(packageDir)
 if(seen.size!==memberCount)fail('missing installed package member')
 mark('SHIMS_AFTER');const afterShims=await managedShims({packageDir,expectedName,roster,verifyManagedWindowsShims,rootOnly})
 if(JSON.stringify(afterShims.rows)!==JSON.stringify(shims.rows))fail('native managed shim changed during verification')
 mark('OBSERVE_AFTER');await observe()
 return Object.freeze({name:expectedName,version:expectedVersion,packageDir,archiveSha256:expectedArchiveSha256,memberCount:seen.size,scope:rootOnly?'root-only':'complete',managedShims:shims.rows})
}

// Build-owned, sealed native helper files. The launcher provides actual runtime
// root and already validated outer inventory, never a caller-selected program.
export const windowsStandardVerifierFiles=Object.freeze([
  'standard-package-win-observer.py','win_private_storage.py','win_selected_notes.py',
])
const verifierRel='pair-standard-profile/windows-verifier'
async function nativePin(path,kind){
 if(await realpath(path)!==path)fail('Windows storage is not physical')
 const st=await lstat(path,{bigint:true})
 if(st.isSymbolicLink()||st.ino<=0n||st.dev<0n||(kind==='file'?!st.isFile():!st.isDirectory()))fail('Windows storage member type differs')
 return {dev:String(st.dev),ino:String(st.ino),birth:String(st.birthtimeNs)}
}
/** Host-only native read observer. Windows refuses without actual verified
 * product interpreter and the same sealed helper bytes. Private metadata/cache
 * checks never accept hardlinks, only the dedicated program tree view does.
 */
export function createWindowsStandardObserver({runtimeRoot,profileRoot,pythonPath,outerManifest}){
 if(process.platform!=='win32'||process.arch!=='x64'||!isAbsolute(runtimeRoot)||!isAbsolute(profileRoot)
   || basename(profileRoot)!=='profile'||pythonPath!==join(runtimeRoot,'native','document-processing','dependencies','python','python.exe'))fail('Windows observer unavailable')
 const verifierDir=join(runtimeRoot,...verifierRel.split('/'))
 const worker=join(verifierDir,windowsStandardVerifierFiles[0])
 async function checkSealed(){
  await physicalDir(runtimeRoot,'observer runtime root');await physicalDir(profileRoot,'observer profile root');await physicalDir(verifierDir,'observer verifier root')
  for(const member of [...windowsStandardVerifierFiles.map(file=>verifierRel+'/'+file),'native/document-processing/dependencies/python/python.exe']){
   const path=join(runtimeRoot,...member.split('/')),record=outerManifest?.files?.[member]
   if(!record||!Number.isSafeInteger(record.size)||record.size<1||!hash(record.sha256)||(await lstat(path)).nlink!==1)fail('verified observer input unavailable')
   await verifiedFile(path,record)
  }
 }
 async function run(request,members){
  await checkSealed()
  const initial=await Promise.all(members.map(async member=>({...member,pin:await nativePin(member.path,member.kind)})))
  const raw=JSON.stringify({...request,members:initial})
  if(Buffer.byteLength(raw)>32*1024*1024)fail('Windows observer request bound')
  const systemRoot=process.env.SystemRoot??process.env.SYSTEMROOT
  if(typeof systemRoot!=='string'||!isAbsolute(systemRoot))fail('Windows system root unavailable')
  const result=await new Promise((resolve,reject)=>{
   const child=spawn(pythonPath,['-I','-B','-X','utf8',worker],{shell:false,windowsHide:true,cwd:profileRoot,stdio:['pipe','pipe','pipe'],
    env:{SystemRoot:systemRoot,WINDIR:systemRoot,DSH_HOME:profileRoot,HOME:profileRoot,USERPROFILE:profileRoot}})
   let killed=false,size=0,done=false
   const chunks=[]
   const stop=()=>{killed=true;try{child.kill('SIGKILL')}catch{}}
   const timer=setTimeout(stop,Math.min(300000,Math.max(30000,members.length*25)))
   child.stdout.on('data',chunk=>{size+=chunk.length;if(size>8192)stop();else chunks.push(chunk)})
   child.stderr.resume();child.stdin.on('error',()=>{})
   child.on('error',()=>{killed=true})
   child.on('close',(code,signal)=>{
    if(done)return;done=true;clearTimeout(timer)
    if(killed||signal||code!==0)return reject(new RosterFailure('Windows storage observer failed'))
    try{resolve(JSON.parse(Buffer.concat(chunks).toString('utf8')))}catch{reject(new RosterFailure('Windows storage observer invalid receipt'))}
   })
   child.stdin.end(raw)
  })
  if(result?.ok!==true||result.count!==members.length||result.ordinaryReadWriteObserved!==true||result.adminSystemIsolationClaimed!==false)fail('native Windows storage unqualified')
  for(const member of initial)if(JSON.stringify(await nativePin(member.path,member.kind))!==JSON.stringify(member.pin))fail('Windows storage identity changed')
  return true
 }
 return Object.freeze({
  async observeWindowsPath({profileRoot:root=profileRoot,path,kind,mode}){
   if(root!==profileRoot||!['directory','file'].includes(kind)||typeof path!=='string'||!isAbsolute(path))fail('wrong Windows profile storage')
   const cache=join(profileRoot,'pair-standard-archives')
   const selectedMode=mode??(path===cache||physicalInside(cache,path)?'archive-cache':'profile-meta')
   if(selectedMode==='update-private'&&outerManifest?.platformScope!=='win32-x64-canonical-standard-profile-candidate')fail('canonical update observer unavailable')
   if(!['archive-cache','profile-meta','managed-private-root','shim-reference','update-private'].includes(selectedMode))fail('unknown Windows observation mode')
   return run({mode:selectedMode,profileRoot,target:path},[{path,kind}])
  },
  async observeWindowsReferenceCleanup({referenceHome,entries}){
   if(referenceHome!==join(profileRoot,'pair-standard-shim-reference',basename(referenceHome))||
      !/^run-[A-Za-z0-9]{6}$/.test(basename(referenceHome))||!Array.isArray(entries)||entries.length>100000)fail('unsupported reference cleanup')
   for(const row of entries)if(row.path!==referenceHome&&!physicalInside(referenceHome,row.path))fail('reference cleanup outside disposable root')
   return run({mode:'reference-cleanup',profileRoot,target:referenceHome},entries)
  },
  async observeWindowsTree({profileDir,packageDir,packageName,memberCount,memberPaths,dirs,referenceHome}){
   const reference=referenceHome!==undefined
   if(reference&&(!/^run-[A-Za-z0-9]{6}$/.test(basename(referenceHome))||
      referenceHome!==join(profileRoot,'pair-standard-shim-reference',basename(referenceHome))||
      !['@pair/llm-provider-canonical','@pair/skill-center'].includes(packageName)))fail('unsupported reference profile')
   if(profileDir!==join(reference?referenceHome:profileRoot,'profiles','web')||!validName(packageName)||
      packageDir!==join(profileDir,'node_modules',packageName)||!Array.isArray(memberPaths)||!Array.isArray(dirs)||memberPaths.length!==memberCount)fail('unsupported Windows native package layout')
   const members=[{path:packageDir,kind:'directory'}]
   for(const [paths,kind] of [[dirs,'directory'],[memberPaths,'file']])for(const rel of paths){
    if(memberPath('package/'+rel,{directory:kind==='directory'})!==rel)fail('unsafe Windows package member')
    members.push({path:join(packageDir,...rel.split('/')),kind})
   }
   return run({mode:reference?'reference-package':'package',profileRoot,profileDir,target:packageDir,packageName},members)
  },
 })
}

// Comparison is textual only because the pinned native pnpm generator emits
// text shims. Replace *only* each distinct verified profileDir spelling that
// the pinned generator uses; no wildcard substitution of scripts or commands.
export function normalizedManagedWindowsShim(bytes,profileDir){
 if(!Buffer.isBuffer(bytes)||bytes.length>128*1024||typeof profileDir!=='string'||! /^[A-Za-z]:\\/.test(profileDir)||/[&|^%!"'$`\r\n\0]/.test(profileDir))fail('unsupported native shim profile spelling')
 const raw=decode(bytes);if(raw.includes('\0'))fail('invalid native shim text')
 const slash=profileDir.replaceAll('\\','/'),mnt='/mnt/'+slash[0].toLowerCase()+slash.slice(2)
 let text=raw
 // Different shim formats deliberately retain separate markers, so we do not
 // normalize away Windows vs POSIX path semantics.
 for(const [form,mark] of [[profileDir,'WIN'],[slash,'SLASH'],[mnt,'MNT']])text=text.replaceAll(form,'\0PAIR_VERIFIED_PROFILE_'+mark+'\0')
 return Buffer.from(text)
}
async function readManagedShimRows(packageDir,entries,profileDir){
 const output=new Map()
 for(const entry of entries){
  if(!/^[A-Za-z0-9_.-]{1,80}$/.test(entry.name))fail('invalid managed shim name')
  const path=join(packageDir,'node_modules','.bin',entry.name)
  const before=await lstat(path,{bigint:true})
  if(!before.isFile()||before.isSymbolicLink()||before.nlink!==1n||before.size!==BigInt(entry.size)||await realpath(path)!==path)fail('managed shim identity changed')
  const fd=await open(path,constants.O_RDONLY)
  try{
   if(!stable(before,await fd.stat({bigint:true})))fail('managed shim changed')
   const bytes=await fd.readFile()
   if(sha(bytes)!==entry.sha256||!stable(before,await fd.stat({bigint:true}))||!stable(before,await lstat(path,{bigint:true})))fail('managed shim changed')
   output.set(entry.name,normalizedManagedWindowsShim(bytes,profileDir))
  }finally{await fd.close()}
 }
 return output
}
function sameManagedRows(a,b){
 return a.size===b.size&&[...a].every(([name,bytes])=>b.get(name)?.equals(bytes))
}
/**
 * Windows-only independent manager reference. The actual qualified launcher
 * supplies its native CLI package operation callback and verified persistent
 * archive paths, rather than invoking an arbitrary pnpm from PATH.
 * The callback must perform the real offline/ignore-scripts package operation
 * within the exact reference home and enforce a bounded native timeout.
 * It never runs a shim. No reference package or receipt grants native owner
 * authority; its only use is exact generated shim bytes comparison.
 */
export function createManagedWindowsShimReference({profileRoot,profileDir,verified,observeWindowsPath,observeWindowsTree,observeWindowsReferenceCleanup,runNativeReferenceAdd}){
 if(process.platform!=='win32'||process.arch!=='x64'||profileDir!==join(profileRoot,'profiles','web')||
  typeof runNativeReferenceAdd!=='function'||typeof observeWindowsPath!=='function'||typeof observeWindowsTree!=='function')fail('native shim reference unavailable')
 const names=Object.keys(reviewedBins),referenceBase=join(profileRoot,'pair-standard-shim-reference'),refs=new Map()
 let home,homePin,pending,accepted=false
 const observe=async(path,kind)=>{
  if(await observeWindowsPath({profileRoot,path,kind,mode:'shim-reference'})!==true)fail('native shim reference storage unqualified')
 }
 async function createDir(path){
  try{await mkdir(path,{mode:0o700})}catch(error){if(error.code!=='EEXIST')throw error}
  await physicalDir(path);await observe(path,'directory')
 }
 async function build(){
  await observe(profileRoot,'directory');await createDir(referenceBase)
  home=await mkdtemp(join(referenceBase,'run-'))
  await observe(home,'directory');homePin=await nativePin(home,'directory')
  await createDir(join(home,'profiles'))
  const refDir=join(home,'profiles','web');await createDir(refDir)
  const rows=names.map(name=>verified?.packages?.find(row=>row.name===name))
  for(const row of rows){
   if(!row||!physicalInside(join(profileRoot,'pair-standard-archives'),row.path)||await realpath(row.path)!==row.path||(await lstat(row.path)).nlink!==1)fail('native shim reference archive unavailable')
   if(await observeWindowsPath({profileRoot,path:row.path,kind:'file',mode:'archive-cache'})!==true)fail('native reference archive cache unqualified')
   await verifiedFile(row.path,{size:row.bytes,sha256:row.sha256})
  }
  const result=await runNativeReferenceAdd({home,profileDir:refDir,archivePaths:rows.map(row=>row.path)})
  if(result?.exitCode!==0)fail('native isolated shim reference install failed')
  for(const row of rows){
   const packageDir=join(refDir,'node_modules',row.name)
   await verifyInstalledStandardPackage({packageDir,profileDir:refDir,roster:row.roster,expectedName:row.name,expectedVersion:row.version,expectedArchiveSha256:row.sha256,
    observeWindowsTree:args=>observeWindowsTree({...args,referenceHome:home}),
    // This narrow callback is only for the just-produced reference of the
    // owned native pnpm. Actual active bytes must compare to this memory
    // snapshot; the reference's full program roster and ACL are still tested.
    verifyManagedWindowsShims:async({packageDir:actual,expectedName,expectedBins,entries})=>{
     if(actual!==packageDir||expectedName!==row.name||JSON.stringify(expectedBins)!==JSON.stringify(reviewedBins[row.name]))return false
     const content=await readManagedShimRows(packageDir,entries,refDir)
     if(refs.has(row.name)&&!sameManagedRows(refs.get(row.name),content))return false
     refs.set(row.name,content);return true
    }})
  }
  if(refs.size!==names.length)fail('native shim reference missing reviewed package')
  accepted=true
 }
 return Object.freeze({
  async verifyManagedWindowsShims({packageDir,expectedName,expectedBins,entries}){
   if(packageDir!==join(profileDir,'node_modules',expectedName)||!names.includes(expectedName)||
      JSON.stringify(expectedBins)!==JSON.stringify(reviewedBins[expectedName]))return false
   pending??=build();await pending
   return accepted&&sameManagedRows(refs.get(expectedName),await readManagedShimRows(packageDir,entries,profileDir))
  },
  async dispose(){
   // Only a successful, exact reference may be cleaned. An interrupted or
   // changed disposable directory is left private for explicit repair.
   if(!accepted||!home||!homePin)return
   if(home!==join(referenceBase,basename(home))||!/^run-[A-Za-z0-9]{6}$/.test(basename(home)))fail('invalid cleanup boundary')
   await observe(home,'directory')
   if(JSON.stringify(await nativePin(home,'directory'))!==JSON.stringify(homePin))fail('reference root changed')
   if(typeof observeWindowsReferenceCleanup!=='function')return {cleaned:false,reason:'native-reference-cleanup-observer-unavailable'}
   const entries=[]
   async function visit(path){
    if(entries.length>=100000||await realpath(path)!==path)fail('reference cleanup observation bounds')
    const st=await lstat(path,{bigint:true})
    if(st.isSymbolicLink()||!st.isDirectory()&&!st.isFile())fail('native reference cleanup member differs')
    entries.push({path,kind:st.isDirectory()?'directory':'file'})
    if(st.isDirectory())for(const e of await readdir(path,{withFileTypes:true}))await visit(join(path,e.name))
   }
   try{
    await visit(home)
    if(await observeWindowsReferenceCleanup({referenceHome:home,entries})!==true||
       JSON.stringify(await nativePin(home,'directory'))!==JSON.stringify(homePin))fail('native reference cleanup changed')
    await rm(home,{recursive:true,force:false})
    accepted=false;refs.clear();return {cleaned:true}
   }catch{return {cleaned:false,reason:'native-reference-cleanup-held'}}
  }
 })
}
