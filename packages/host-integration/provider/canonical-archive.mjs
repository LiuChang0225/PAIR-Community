// Canonical, platform-independent build artefact. The source stage comes
// from the existing pinned native Provider compiler and SDK island builder.
// File selection/content/modes come from the exact independently reviewed
// predecessor file selection plus the Community license notices, not npm-packlist, filesystem modes, or a tar binary.
import assert from 'node:assert/strict'
import {createHash} from 'node:crypto'
import {lstat,readdir,readFile,realpath} from 'node:fs/promises'
import {join,relative,sep} from 'node:path'
import {gzipSync} from 'node:zlib'
import {standardArchiveMemberRosterBytes} from '../../../apps/pair-web/standard-archive-roster.mjs'

const hash=b=>createHash('sha256').update(b).digest('hex')
const compare=(a,b)=>a<b?-1:a>b?1:0
const pin=p=>typeof p==='string'&&/^[a-f0-9]{64}$/.test(p)
export const canonicalZlib='1.3.2.1-motley-285e94b'
function validPath(name){
 assert(typeof name==='string'&&name.normalize('NFC')===name&&name.length<256)
 assert(name.split('/').every(p=>p&&p!=='.'&&p!=='..'&&p.length<=255&&!/[\x00-\x1f\x7f\\<>:"|?*]/u.test(p)&&!/[ .]$/.test(p)&&!/^(?:con|prn|aux|nul|com[1-9¹²³]|lpt[1-9¹²³])(?:\.|$)/iu.test(p)),'Invalid locked package member path')
}
function put(h,value,offset,length){
 const bytes=Buffer.from(value,'utf8');assert(bytes.length<=length);bytes.copy(h,offset)
}
function oct(n,length){const s=n.toString(8);assert(Number.isSafeInteger(n)&&n>=0&&s.length<length);return s.padStart(length-1,'0')+'\0'}
export function canonicalUstarHeader(path,size,mode){
 validPath(path);assert([0o644,0o755].includes(mode));assert(Number.isSafeInteger(size)&&size>=0&&size<64*1024*1024)
 const h=Buffer.alloc(512)
 let name=path,prefix=''
 if(Buffer.byteLength(path)>100){
  const parts=path.split('/')
  for(let i=parts.length-1;i>=1;i--){
   const p=parts.slice(0,i).join('/'),n=parts.slice(i).join('/')
   if(Buffer.byteLength(p)<=155&&Buffer.byteLength(n)<=100){prefix=p;name=n;break}
  }
  assert(prefix,'Locked member does not fit plain USTAR')
 }
 put(h,name,0,100);put(h,oct(mode,8),100,8);put(h,oct(0,8),108,8);put(h,oct(0,8),116,8)
 put(h,oct(size,12),124,12);put(h,oct(0,12),136,12);h.fill(32,148,156);put(h,'0',156,1)
 put(h,'ustar\0',257,6);put(h,'00',263,2);put(h,oct(0,8),329,8);put(h,oct(0,8),337,8)
 put(h,prefix,345,155)
 const checksum=h.reduce((a,b)=>a+b,0);put(h,checksum.toString(8).padStart(6,'0')+'\0 ',148,8)
 return h
}
function validateLock(bytes,expected){
 assert.equal(hash(bytes),expected.payloadLockSha256,'Canonical reviewed payload selection lock differs')
 const lock=JSON.parse(bytes)
 assert.equal(lock.schema,1);assert.equal(lock.version,expected.version)
 assert.equal(lock.predecessor.version,'0.4.0-alpha.15')
 assert.equal(lock.predecessor.sha256,'35e8dea3824c0ac5b5e4d40ab0520195dbdf9634acf346abcfa43c9aeb3d73b9')
 assert.equal(lock.predecessor.memberCount,18424)
 assert.equal(lock.memberCount,expected.memberCount);assert.equal(lock.members.length,lock.memberCount)
 assert.equal(lock.logicalBytes,expected.logicalBytes);assert.equal(lock.omittedStageMembers.length,9)
 const names=new Set(),folded=new Set();let prev='',total=0,executables=0
 for(const row of lock.members){
  assert(Array.isArray(row)&&row.length===4)
  const [name,mode,size,sha]=row;validPath(name)
  assert(compare(prev,name)<0&&!folded.has(name.toLowerCase()))
  assert([0o644,0o755].includes(mode)&&pin(sha)&&Number.isSafeInteger(size)&&size>=0&&size<64*1024*1024)
  if(mode===0o755)executables++
  names.add(name);folded.add(name.toLowerCase());prev=name;total+=size
 }
 assert.equal(total,lock.logicalBytes);assert.equal(executables,7);assert(names.has('package.json'));assert.equal([...names].filter(n=>n.endsWith('/PAIR-UPSTREAM-LICENSE.txt')).length,3,'Missing redistributed Pi license notices')
 for(const name of lock.omittedStageMembers){validPath(name);assert(!folded.has(name.toLowerCase()));folded.add(name.toLowerCase());names.add(name)}
 return {lock,names}
}
export async function buildCanonicalArchiveBytes({stage,lockBytes,expected}){
 assert.equal(process.versions.node,'24.22.3');assert.equal(process.versions.zlib,canonicalZlib,'Canonical compression toolchain differs')
 const root=await realpath(stage);assert.equal(root,stage)
 const {lock,names}=validateLock(lockBytes,expected)
 const found=[]
 async function walk(dir){
  const st=await lstat(dir);assert(st.isDirectory()&&!st.isSymbolicLink()&&await realpath(dir)===dir)
  for(const name of await readdir(dir)){
   const p=join(dir,name),s=await lstat(p)
   assert(!s.isSymbolicLink(),'Canonical stage must not contain aliases')
   if(s.isDirectory())await walk(p)
   else {
    assert(s.isFile()&&await realpath(p)===p)
    const rel=relative(root,p).split(sep).join('/');validPath(rel);assert(names.has(rel),'Unexpected canonical stage member: '+rel);found.push(rel)
   }
  }
 }
 await walk(root);assert.deepEqual(found.sort(compare),[...names].sort(compare),'Canonical exact reviewed stage selection differs')
 const tar=[]
 for(const [name,mode,size,sha] of lock.members){
  const p=join(root,...name.split('/')),s=await lstat(p,{bigint:true})
  assert(s.isFile()&&!s.isSymbolicLink()&&s.size===BigInt(size),'Canonical staged member size/type differs: '+name)
  const bytes=await readFile(p),after=await lstat(p,{bigint:true})
  assert(s.dev===after.dev&&s.ino===after.ino&&s.mtimeNs===after.mtimeNs&&s.size===after.size&&bytes.length===size&&hash(bytes)===sha,'Canonical staged member bytes differ: '+name)
  tar.push(canonicalUstarHeader('package/'+name,size,mode),bytes)
  if(size%512)tar.push(Buffer.alloc(512-size%512))
 }
 tar.push(Buffer.alloc(1024))
 const archiveBytes=gzipSync(Buffer.concat(tar),{level:9})
 // zlib's gzip OS identifier is platform metadata, not payload. Header
 // flags must be empty (no header CRC, name, or extra fields); canonical
 // MTIME=0 and OS=255 are portable. Never modify compressed member bytes.
 assert.deepEqual([...archiveBytes.subarray(0,8)],[31,139,8,0,0,0,0,0])
 archiveBytes[9]=255
 const archiveSha256=hash(archiveBytes)
 const rosterBytes=standardArchiveMemberRosterBytes({archiveBytes,expectedName:'@pair/llm-provider-canonical',expectedVersion:expected.version,expectedArchiveSha256:archiveSha256})
 const roster=JSON.parse(rosterBytes)
 assert.equal(roster.memberCount,lock.memberCount);assert.equal(roster.logicalBytes,lock.logicalBytes)
 for(const [name,,size,sha] of lock.members)assert.deepEqual(roster.files[name],{size,sha256:sha})
 return {archiveBytes,rosterBytes,receipt:{algorithm:'pair-canonical-ustar-v1',version:expected.version,sizeBytes:archiveBytes.length,sha256:archiveSha256,memberCount:roster.memberCount,logicalBytes:roster.logicalBytes,memberRosterSha256:hash(rosterBytes),payloadLockSha256:expected.payloadLockSha256,zlib:process.versions.zlib}}
}
export function assertCanonicalArchiveReceipt(receipt,pin){
 assert.deepEqual(receipt,{algorithm:pin.algorithm,version:pin.version,sizeBytes:pin.sizeBytes,sha256:pin.sha256,memberCount:pin.memberCount,logicalBytes:pin.logicalBytes,memberRosterSha256:pin.memberRosterSha256,payloadLockSha256:pin.payloadLockSha256,zlib:pin.zlib},'Canonical normalized archive identity differs; new version/independent review required')
}
