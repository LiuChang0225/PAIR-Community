// Product-owned, explicitly verified shared document runtime. Uses the real
// pinned native WorkspaceDependencies resolver in-place: no system Python,
// user-site install/copy, PATH change, credential or ambient checkout lookup.
import * as fs from 'node:fs/promises'
import {constants} from 'node:fs'
import {join,resolve,isAbsolute,dirname} from 'node:path'
import {createHash} from 'node:crypto'
import {WIN_PY,WIN_PY_PREFIX,WIN_PTH,WIN_DISTS,WIN_SITE,windowsDocumentMetadata} from './windows-runtime-contract.mjs'

const kind='PAIR-native-document-processing-Mac-local-qualification'
const executable='dependencies/python/bin/python3.13'
const aliases=Object.freeze({'dependencies/python/bin/python':'python3.13','dependencies/python/bin/python3':'python3.13'})
const mapping=Object.freeze({pythonPrefix:'dependencies/python/',sourceExecutable:'python/bin/python',targetExecutable:executable})
const hash=x=>typeof x==='string'&&/^[a-f0-9]{64}$/.test(x)
const sha=b=>createHash('sha256').update(b).digest('hex')
const record=x=>x!==null&&typeof x==='object'&&!Array.isArray(x)
const exact=(x,keys)=>record(x)&&Object.keys(x).length===keys.length&&keys.every(k=>Object.hasOwn(x,k))
const entries=x=>Object.entries(x).sort(([a],[b])=>a<b?-1:a>b?1:0)
const same=(a,b)=>record(a)&&record(b)&&JSON.stringify(entries(a))===JSON.stringify(entries(b))
const bad=()=>{throw Object.assign(new Error('DOCUMENT_RUNTIME_UNAVAILABLE'),{code:'DOCUMENT_RUNTIME_UNAVAILABLE'})}
const sameStat=(a,b)=>a.dev===b.dev&&a.ino===b.ino&&a.size===b.size&&a.mtimeNs===b.mtimeNs&&a.ctimeNs===b.ctimeNs&&a.mode===b.mode&&a.nlink===b.nlink

async function physicalDirectory(path){
 const full=resolve(path),actual=await fs.realpath(full),s=await fs.lstat(full)
 if(actual!==full||!s.isDirectory()||s.isSymbolicLink())bad()
 return full
}
async function physicalMember(root,rel,dir=false){
 const parts=rel.split('/');if(!parts.length||parts.some(x=>!x||x==='.'||x==='..'||x.includes('\\')))bad()
 let path=root
 for(let i=0;i<parts.length;i++){
  path=join(path,parts[i]);const s=await fs.lstat(path)
  if(s.isSymbolicLink()||!(i<parts.length-1||dir?s.isDirectory():s.isFile()))bad()
 }
 if(await fs.realpath(path)!==path)bad()
 return path
}
async function checkedBytes(root,rel,maxBytes){
 const path=await physicalMember(root,rel),before=await fs.lstat(path,{bigint:true});let fd
 try{
  if(!before.isFile()||before.nlink!==1n||before.size>BigInt(maxBytes))bad()
  fd=await fs.open(path,constants.O_RDONLY|(constants.O_NOFOLLOW||0))
  if(!sameStat(before,await fd.stat({bigint:true})))bad()
  const b=await fd.readFile()
  if(!sameStat(before,await fd.stat({bigint:true}))||!sameStat(before,await fs.lstat(path,{bigint:true}))||BigInt(b.length)!==before.size||await fs.realpath(path)!==path)bad()
  return {path,bytes:b,sha256:sha(b),mode:Number(before.mode&0o777n)}
 }finally{await fd?.close()}
}
function parse(bytes){try{return JSON.parse(bytes.toString('utf8'))}catch{bad()}}
function distributions(x){
 return record(x)&&Object.keys(x).length===10&&Object.entries(x).every(([k,v])=>/^[A-Za-z0-9][A-Za-z0-9._-]*$/.test(k)&&typeof v==='string'&&/^\d[\w.!+-]*$/.test(v))&&
 new Set(Object.keys(x).map(k=>k.toLowerCase().replace(/[-_.]+/g,'-'))).size===10
}
function checkManifest(d){
 if(!exact(d,['schema','kind','python','portableManifestSha256','dependencies','runtimeJsonSha256','aliases','donorPathMapping','memberCount','logicalBytes','rosterSha256','adHocDonor','releaseQualified'])||d.schema!==1||d.kind!==kind||
    !exact(d.python,['relativeExecutable','version','sha256','bytes','mode'])||d.python.relativeExecutable!==executable||d.python.version!=='3.13.2'||!hash(d.python.sha256)||
    !Number.isSafeInteger(d.python.bytes)||d.python.bytes<1||!Number.isSafeInteger(d.python.mode)||d.python.mode<1||d.python.mode>0o777||(d.python.mode&0o111)===0||
    !hash(d.portableManifestSha256)||!hash(d.runtimeJsonSha256)||!hash(d.rosterSha256)||!distributions(d.dependencies)||!same(d.aliases,aliases)||!same(d.donorPathMapping,mapping)||
    !Number.isSafeInteger(d.memberCount)||d.memberCount!==2077||!Number.isSafeInteger(d.logicalBytes)||d.logicalBytes<=d.python.bytes||d.adHocDonor!==true||d.releaseQualified!==false)bad()
}
async function checkAliases(root,pythonPath){
 for(const [rel,link] of Object.entries(aliases)){
  const parts=rel.split('/'),name=parts.pop(),parent=await physicalMember(root,parts.join('/'),true),path=join(parent,name)
  const s=await fs.lstat(path)
  if(!s.isSymbolicLink()||await fs.readlink(path)!==link||await fs.realpath(path)!==pythonPath)bad()
 }
}
// Windows: the published source bytes fix the complete relocated payload;
// the outer installation seals the physical roster. Recheck the small entry
// surface on use, not every parser file on every request. No symlink aliases.
async function resolveWindows({runtimeRoot,manifestSha256,resolvePrimaryRuntime}){
 const {descriptor:d,descriptorBytes,stockBytes,manifestSha256:pin}=windowsDocumentMetadata()
 if(pin!==manifestSha256)bad()
 const product=await physicalDirectory(runtimeRoot),root=await physicalMember(product,'native/document-processing',true)
 const surface=async()=>{
  const files=[['runtime-manifest.json',descriptorBytes.length,pin],['runtime.json',stockBytes.length,d.runtimeJsonSha256],
   [WIN_PY,d.python.size,d.python.sha256],[WIN_PY_PREFIX+'python314._pth',Buffer.byteLength(WIN_PTH),sha(WIN_PTH)]]
  for(const [path,length,digest] of files){
   const checked=await checkedBytes(root,path,length)
   if(checked.bytes.length!==length||checked.sha256!==digest)bad()
  }
 }
 await surface()
 const exe=await physicalMember(root,WIN_PY),site=await physicalMember(root,WIN_SITE,true)
 const actual=await resolvePrimaryRuntime(root)
 if(!exact(actual,['python','pythonPackages','pythonDistributions'])||actual.python!==exe||actual.pythonPackages!==site||!same(actual.pythonDistributions,WIN_DISTS)||await fs.realpath(actual.python)!==exe)bad()
 await surface()
 return Object.freeze({root,pythonPath:exe,pythonVersion:d.python.version,manifestSha256,
  workspaceDependencies:Object.freeze({python:exe,pythonPackages:site,pythonDistributions:Object.freeze({...WIN_DISTS})})})
}
/** Native trusted provider receives product-root and digest from the already
 * verified full-runtime launcher, and the pinned stock resolver function from
 * the actual installed host, not from a browser, model, or user profile. The
 * whole outer manifest verified all members; this small explicit-use check
 * revalidates descriptor, entry, official runtime metadata, aliases and path
 * identity without re-hashing the interpreter's full closure on every read.
 */
export function createSharedDocumentRuntime({runtimeRoot,manifestSha256,resolvePrimaryRuntime}={}){
 const windows=process.platform==='win32'&&process.arch==='x64'
 if(!(windows||(process.platform==='darwin'&&process.arch==='arm64'))||typeof runtimeRoot!=='string'||!isAbsolute(runtimeRoot)||!hash(manifestSha256)||typeof resolvePrimaryRuntime!=='function')bad()
 async function resolveVerified(){
  try{
   if(windows)return await resolveWindows({runtimeRoot,manifestSha256,resolvePrimaryRuntime})
   const product=await physicalDirectory(runtimeRoot),root=await physicalMember(product,'native/document-processing',true)
   const metadata=await checkedBytes(root,'runtime-manifest.json',128*1024)
   if(metadata.sha256!==manifestSha256)bad()
   const d=parse(metadata.bytes);checkManifest(d)
   const stock=await checkedBytes(root,'runtime.json',128*1024),r=parse(stock.bytes)
   if(stock.sha256!==d.runtimeJsonSha256||!exact(r,['desktopVersion','platform','arch','python','pythonPackages','payloadDigest'])||r.desktopVersion!=='PAIR-0.3.0-shared-document-runtime-local-qualification'||r.platform!=='darwin'||r.arch!=='arm64'||r.python!==d.python.version||!hash(r.payloadDigest)||!same(r.pythonPackages,d.dependencies))bad()
   const exe=await checkedBytes(root,executable,d.python.bytes)
   if(exe.bytes.length!==d.python.bytes||exe.sha256!==d.python.sha256||exe.mode!==d.python.mode)bad()
   await checkAliases(root,exe.path)
   const site=await physicalMember(root,'dependencies/python/lib/python3.13/site-packages',true)
   const actual=await resolvePrimaryRuntime(root)
   if(!exact(actual,['python','pythonPackages','pythonDistributions'])||actual.python!==join(dirname(exe.path),'python3')||
      actual.pythonPackages!==site||!same(actual.pythonDistributions,d.dependencies)||await fs.realpath(actual.python)!==exe.path)bad()
   // A verification result may not silently follow a replacement between the
   // stock resolver and execution. Existing outer seal remains authoritative.
   await checkAliases(root,exe.path)
   if((await checkedBytes(root,'runtime-manifest.json',128*1024)).sha256!==manifestSha256||
      (await checkedBytes(root,'runtime.json',128*1024)).sha256!==d.runtimeJsonSha256||
      (await checkedBytes(root,executable,d.python.bytes)).sha256!==d.python.sha256)bad()
   const workspaceDependencies=Object.freeze({python:actual.python,pythonPackages:site,pythonDistributions:Object.freeze({...actual.pythonDistributions})})
   return Object.freeze({root,pythonPath:exe.path,pythonVersion:d.python.version,manifestSha256,workspaceDependencies})
  }catch{bad()}
 }
 return Object.freeze({resolve:async()=>(await resolveVerified()).workspaceDependencies,resolveVerified})
}
