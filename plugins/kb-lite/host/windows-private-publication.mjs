// Internal stock Windows immutable publication for an already-authorized,
// independently observed private host root. No route/Agent grant, ACL changes,
// generic user filesystem interface, overwrite/delete or new runtime.
import * as fs from 'node:fs/promises'
import { join,resolve,isAbsolute,relative,sep,basename,dirname } from 'node:path'
import { createRequire } from 'node:module'
import { pathToFileURL } from 'node:url'
import {canonicalDir,confirmDir,secureRead,ensureAuthorized,jsonBytes,sha256,uuid,MAX_META,MAX_SOURCE,fail} from '../core/common.mjs'
const SOURCE_SHA='aeaaf3709d83b9bc7609ceefcd5a1b040989d5fb7b8542b35157b2f91b1d7c10'
const PKG='@deepseek-ai/dsh-session-persistence-jsonl'
const changed=()=>fail('WINDOWS_PRIVATE_PUBLICATION_CHANGED')
const unavailable=()=>fail('WINDOWS_PRIVATE_PUBLICATION_UNAVAILABLE')
const same=(a,b)=>sha256(jsonBytes(a))===sha256(jsonBytes(b))
const identity=s=>[String(s.dev),String(s.ino)]
const ordinaryMissing=e=>e?.code==='ENOENT'
function leaf(name){
 // Ordinary single Windows filename only; never a path, stream, device,
 // trailing dot/space or path-preparation override.
 if(typeof name!=='string'||!name||name.length>200||!/^\.?[-a-zA-Z0-9_][-.a-zA-Z0-9_]*$/.test(name)||
   name.endsWith('.')||/^(?:CON|PRN|AUX|NUL|COM[1-9]|LPT[1-9])(?:\.|$)/i.test(name))changed()
 return name
}
async function nativePublication(nativeModuleRoot){
 // Only the genuine exact installed stock package declared source subpath,
 // already exercised on native Windows with the candidate's own Node.
 if(typeof nativeModuleRoot!=='string'||!isAbsolute(nativeModuleRoot)||process.versions.node!=='24.22.3')unavailable()
 try{
  const cli=await canonicalDir(nativeModuleRoot),base=resolve(cli.path,'../../packages/session/session-persistence-jsonl')
  const pin=await canonicalDir(base),req=createRequire(join(cli.path,'package.json'))
  const manifest=join(pin.path,'package.json')
  if(await fs.realpath(req.resolve(PKG+'/package.json'))!==manifest||await fs.realpath(manifest)!==manifest)unavailable()
  const m=req(PKG+'/package.json')
  if(m.name!==PKG||m.version!=='0.4.0-rc.1'||m.license!=='MIT'||m.exports?.['./src/*']!=='./src/*')unavailable()
  const path=join(pin.path,'src','win32.ts'),real=await fs.realpath(req.resolve(PKG+'/src/win32.ts'))
  const stat=await fs.lstat(path)
  if(real!==path||await fs.realpath(path)!==path||!stat.isFile()||stat.isSymbolicLink()||sha256(await fs.readFile(path))!==SOURCE_SHA)unavailable()
  const {publishNewFileWin32,ensureDurableDirectoryWin32}=await import(pathToFileURL(path).href)
  if(typeof publishNewFileWin32!=='function'||typeof ensureDurableDirectoryWin32!=='function')unavailable()
  return {publishNewFileWin32,ensureDurableDirectoryWin32}
 }catch{unavailable()}
}

/** The caller must furnish a genuine already-qualified native private storage
 * observation, covering the exact existing transaction root and its physical
 * child files/directories (ordinary owner/access semantics). A canonical path
 * alone, a browser flag, POSIX mode emulation or an Agent grant is NOT such a
 * proof. Native bootstrap constructs it only after the existing product
 * gate admits the genuine trusted profile and verified shared runtime.
 */
export async function createWindowsPrivatePublication({transactionRoot,nativeModuleRoot,privateStorage}={}){
 if(process.platform!=='win32'||typeof privateStorage?.verifyPrivateEntry!=='function')unavailable()
 const root=await canonicalDir(transactionRoot)
 if(privateStorage.transactionRoot!==root.path)unavailable()
 const publication=await nativePublication(nativeModuleRoot)
 function bounded(path){
  if(typeof path!=='string'||!isAbsolute(path)||resolve(path)!==path)changed()
  const rel=relative(root.path,path)
  if(isAbsolute(rel)||rel==='..'||rel.startsWith('..'+sep))changed()
 }
 async function verify(path,kind,opts){
  bounded(path);await ensureAuthorized(opts);await confirmDir(root)
  const stat=await fs.lstat(path,{bigint:true})
  if(stat.isSymbolicLink()||stat.ino===0n||await fs.realpath(path)!==path||
     (kind==='directory'?!stat.isDirectory():!stat.isFile()||stat.nlink!==1n))changed()
  // This callback is a trusted composition capability only. It observes
  // current access/identity, never modifies ACLs or broadens authorization.
  if(await privateStorage.verifyPrivateEntry({path,kind,identity:identity(stat),signal:opts?.signal})!==true)unavailable()
  const latest=await fs.lstat(path,{bigint:true})
  if(!same(identity(latest),identity(stat))||latest.isSymbolicLink()||await fs.realpath(path)!==path||
    (kind==='directory'?!latest.isDirectory():!latest.isFile()||latest.nlink!==1n))changed()
  await ensureAuthorized(opts);return stat
 }
 async function checkDir(dir,opts){bounded(dir?.path);await ensureAuthorized(opts);await confirmDir(dir);await verify(dir.path,'directory',opts);await confirmDir(dir)}
 async function readPrivate(dir,name,limit,opts){
  leaf(name);if(!Number.isSafeInteger(limit)||limit<1||limit>Math.max(MAX_META,MAX_SOURCE))changed()
  await checkDir(dir,opts)
  const path=join(dir.path,name),before=await verify(path,'file',opts),bytes=await secureRead(path,limit),after=await verify(path,'file',opts)
  if(!same(identity(before),identity(after))||before.size!==after.size||before.mtimeNs!==after.mtimeNs||before.ctimeNs!==after.ctimeNs)changed()
  await checkDir(dir,opts);return bytes
 }

 await verify(root.path,'directory',{})
 async function ensurePrivateDirectory(parent,name,opts,{create=false}={}){
  leaf(name);await checkDir(parent,opts)
  const path=join(parent.path,name)
  let exists=true;try{await fs.lstat(path)}catch(e){if(!ordinaryMissing(e))throw e;exists=false}
  if(!exists){if(!create)return null;await ensureAuthorized(opts);await checkDir(parent,opts);await publication.ensureDurableDirectoryWin32(path)}
  await verify(path,'directory',opts);const pin=await canonicalDir(path);await checkDir(parent,opts);return pin
 }
 async function writeNewPrivateFile(dir,name,bytes,opts,{limit=MAX_META}={}){
  leaf(name)
  if(!Number.isSafeInteger(limit)||limit<1||limit>Math.max(MAX_META,MAX_SOURCE)||!Buffer.isBuffer(bytes)||bytes.length>limit)changed()
  const path=join(dir.path,name)
  await checkDir(dir,opts)
  const handle=await fs.open(path,'wx',0o600)
  let created
  try{
   // Do not write private source/intent bytes merely because creation
   // succeeded. Observe the actual empty new entry's current owner/access
   // through the trusted capability first, and bind the opened handle.
   const empty=await handle.stat({bigint:true})
   created=await verify(path,'file',opts)
   if(empty.size!==0n||created.size!==0n||!same(identity(empty),identity(created)))changed()
   await ensureAuthorized(opts);await checkDir(dir,opts)
   await handle.writeFile(bytes);await handle.sync()
   const written=await handle.stat({bigint:true})
   if(!same(identity(written),identity(created))||written.size!==BigInt(bytes.length))changed()
  }finally{await handle.close()}
  const after=await verify(path,'file',opts)
  if(!same(identity(created),identity(after))||!(await readPrivate(dir,name,limit,opts)).equals(bytes))changed()
  return after
 }
 async function publishNewRecord(dir,name,bytes,opts){
  leaf(name)
  if(!Buffer.isBuffer(bytes)||bytes.length<1||bytes.length>MAX_META)changed()
  const stage='.private-stage-'+uuid('new')+'.json',path=join(dir.path,stage),dest=join(dir.path,name)
  const owned=await writeNewPrivateFile(dir,stage,bytes,opts)
  await ensureAuthorized(opts);await checkDir(dir,opts)
  // No replacement/cross-volume fallback and no unlink of admitted or
  // unknown entries. A failed attempt may leave an unadmitted private stage.
  await publication.publishNewFileWin32(path,dest)
  const after=await verify(dest,'file',opts)
  if(!same(identity(owned),identity(after))||!(await readPrivate(dir,name,MAX_META,opts)).equals(bytes))changed()
  if(await fs.lstat(path).then(()=>true,e=>ordinaryMissing(e)?false:Promise.reject(e)))changed()
  await checkDir(dir,opts)
  return {committed:true,warnings:['COMMIT_DURABILITY_UNCONFIRMED']}
 }
 async function publishPreparedDirectory(parent,stage,name,opts){
  leaf(name)
  if(dirname(stage.path)!==parent.path||!basename(stage.path).startsWith('.prepare-'))changed()
  await checkDir(parent,opts);await checkDir(stage,opts);await ensureAuthorized(opts)
  const dest=join(parent.path,name)
  await publication.publishNewFileWin32(stage.path,dest)
  const actual=await canonicalDir(dest);await checkDir(actual,opts)
  if(!same(actual.identity,stage.identity))changed()
  if(await fs.lstat(stage.path).then(()=>true,e=>ordinaryMissing(e)?false:Promise.reject(e)))changed()
  await checkDir(parent,opts);return actual
 }
 // This is a private host composition capability. Callers supply the same
 // existing operation authorization options; publishing does not grant them.
 return Object.freeze({root,checkDir,readPrivate,ensurePrivateDirectory,writeNewPrivateFile,publishNewRecord,publishPreparedDirectory})
}
