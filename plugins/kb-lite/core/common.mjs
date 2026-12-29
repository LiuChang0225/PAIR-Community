import * as fs from 'node:fs/promises'
import { constants } from 'node:fs'
import path, { isAbsolute, join, resolve, relative, sep, extname } from 'node:path'
import { createHash, randomUUID } from 'node:crypto'

export class CoreFault extends Error {
  constructor(code){ super(code); this.name='CoreFault'; this.code=code }
}
export const fail=(code)=>{throw new CoreFault(code)}
export const identifier=(value)=>typeof value==='string'&&/^[a-zA-Z0-9][a-zA-Z0-9_.:-]{0,127}$/.test(value)
export const objectId=(value)=>typeof value==='string'&&/^[a-zA-Z0-9][a-zA-Z0-9_-]{0,127}$/.test(value)
export const requireId=(value)=>{if(!objectId(value))fail('INVALID_ID');return value}
export const uuid=(prefix)=>prefix+'_'+randomUUID().replaceAll('-','')
export const sha256=(bytes)=>createHash('sha256').update(bytes).digest('hex')
export const jsonBytes=(object)=>Buffer.from(JSON.stringify(object,null,2)+'\n')
export const isoNow=()=>new Date().toISOString()
export const MAX_SOURCE=32*1024*1024
export const MAX_META=24*1024*1024
export const MAX_NOTE=512*1024
export const MAX_STAGE=20*1024*1024
export const MAX_PAGES=384

// The Python executable is already selected by the verified shared runtime. Do
// not forward the user's PATH, model credentials, or Python/package settings.
// Windows only needs the OS directory for normal system DLL resolution.
export function pythonSystemEnvironment(platform=process.platform,host=process.env) {
  if(platform!=='win32')return {}
  const systemRoot=host.SystemRoot||host.SYSTEMROOT||host.WINDIR
  return systemRoot?{SystemRoot:systemRoot}:{}
}

// Native lexical ancestry is compared after both source paths are independently
// canonicalized and physically pinned. Different drives/sibling prefixes do not overlap.
export function kcFederationRootsOverlap(a,b,native=path){
  const contains=(root,target)=>{const d=native.relative(root,target);return !d||(!native.isAbsolute(d)&&d!=='..'&&!d.startsWith('..'+native.sep))}
  return contains(a,b)||contains(b,a)
}

export async function ensureAuthorized(opts={}) {
  if(opts.signal?.aborted)fail('OPERATION_CANCELLED')
  if(opts.guard && !await opts.guard())fail('SCOPE_REVOKED')
  if(opts.signal?.aborted)fail('OPERATION_CANCELLED')
}
// Additional trusted host profile observation. It is never a substitute for
// the independent per-operation authority guards or vault identity checks.
export async function assertProfileStorage(profileStorage,mode='confirm'){
  if(profileStorage==null)return
  try{
    if(typeof profileStorage.confirm!=='function'||typeof profileStorage.recheck!=='function'||
      !['confirm','recheck'].includes(mode)||await profileStorage[mode]()!==true)fail('WINDOWS_PROFILE_STORAGE_UNAVAILABLE')
  }catch(error){if(error?.code==='SCOPE_REVOKED')fail('SCOPE_REVOKED');fail('WINDOWS_PROFILE_STORAGE_UNAVAILABLE')}
}
export async function dirIdentity(path){
  try {
    const s=await fs.lstat(path,{bigint:true})
    if(!s.isDirectory()||s.isSymbolicLink()||s.ino===0n)fail('INVALID_DATA_ROOT')
    return [String(s.dev),String(s.ino)]
  } catch(e){if(e instanceof CoreFault)throw e;fail('INVALID_DATA_ROOT')}
}
export async function canonicalDir(path){
  if(typeof path!=='string'||!isAbsolute(path)||await fs.realpath(path).catch(()=>null)!==resolve(path))fail('INVALID_DATA_ROOT')
  return {path:resolve(path),identity:await dirIdentity(resolve(path))}
}
export async function confirmDir(pin){
  const current=await canonicalDir(pin.path)
  if(current.identity.join(':')!==pin.identity.join(':'))fail('VAULT_CHANGED')
}
export async function directory(path,{create=false}={}){
  if(create)await fs.mkdir(path,{mode:0o700}).catch(e=>{if(e.code!=='EEXIST')throw e})
  return canonicalDir(path)
}
export async function checkedChildren(root, ...parts){
  await confirmDir(root)
  let current=root.path
  for(const part of parts){
    if(!objectId(part))fail('INVALID_ID')
    current=join(current,part)
    await canonicalDir(current)
  }
  return current
}
export function wikiPath(p) {
  if(typeof p!=='string'||p.length>240||p.includes('\\')||p.includes('\0')||!p.startsWith('wiki/')||!p.endsWith('.md'))fail('INVALID_WIKI_PATH')
  const pieces=p.split('/')
  if(pieces.length>12||pieces.some(x=>!x||x.startsWith('.')||/[<>:"|?*\x00-\x1F]/.test(x)||/[ .]$/.test(x)||/^(?:CON|PRN|AUX|NUL|COM[1-9]|LPT[1-9])(?:\.|$)/i.test(x)))fail('INVALID_WIKI_PATH')
  return pieces
}
export async function secureRead(path,limit=MAX_META){
  let fd
  try{
    const s=await fs.lstat(path,{bigint:true})
    if(!s.isFile()||s.isSymbolicLink()||s.nlink!==1n||s.size>BigInt(limit))fail('FILE_NOT_ALLOWED')
    fd=await fs.open(path,constants.O_RDONLY|(constants.O_NOFOLLOW||0))
    const opened=await fd.stat({bigint:true})
    if(opened.dev!==s.dev||opened.ino!==s.ino||!opened.isFile()||opened.nlink!==1n)fail('SOURCE_CHANGED')
    const n=Number(s.size),buffer=Buffer.alloc(n)
    let off=0
    while(off<n){const r=await fd.read(buffer,off,n-off,off);if(!r.bytesRead)fail('SOURCE_CHANGED');off+=r.bytesRead}
    const after=await fd.stat({bigint:true}),name=await fs.lstat(path,{bigint:true})
    if(after.size!==s.size||after.mtimeNs!==s.mtimeNs||after.ctimeNs!==s.ctimeNs||after.nlink!==1n||name.isSymbolicLink()||name.dev!==s.dev||name.ino!==s.ino)fail('SOURCE_CHANGED')
    return buffer
  }catch(e){if(e instanceof CoreFault)throw e;fail('SOURCE_UNAVAILABLE')}
  finally{await fd?.close()}
}
export async function readJson(path,limit=MAX_META){
  try{return JSON.parse((await secureRead(path,limit)).toString('utf8'))}
  catch(e){if(e instanceof CoreFault)throw e;fail('STATE_INVALID')}
}
export async function exclusiveWrite(path,bytes){
  let file;try{file=await fs.open(path,'wx',0o600);await file.writeFile(bytes);await file.sync()}
  finally{await file?.close()}
}
export async function syncDir(path){
  // File data always fsync'd. Directory sync is supported by the qualified POSIX path;
  // Windows/FS may refuse directory handles; power-loss durability is separately tested.
  if(process.platform==='win32')return false
  const fd=await fs.open(path,constants.O_RDONLY|(constants.O_DIRECTORY||0))
  try{await fd.sync();return true}finally{await fd.close()}
}
export async function atomicWrite(path,bytes,{beforeRename,commitBoundary}={}){
  const parent=resolve(path,'..'),tmp=join(parent,'.'+uuid('tmp'))
  let committed=false,primary=null,renameTask=null,accepting=true
  const warnings=[]
  const publish=()=>{
    if(!accepting||renameTask)fail('COMMIT_BOUNDARY_INVALID')
    renameTask=fs.rename(tmp,path).then(()=>{committed=true})
    return renameTask
  }
  try{
    await exclusiveWrite(tmp,bytes)
    if(beforeRename)await beforeRename()
    if(commitBoundary)await commitBoundary(publish)
    else await publish()
  }catch(e){primary=e}
  // Even a host wrapper that throws after starting the actual rename must not
  // turn an already committed publication into an apparent rejection.
  accepting=false
  if(renameTask)try{await renameTask}catch(e){primary??=e}
  if(committed){
    if(primary)warnings.push('COMMIT_BOUNDARY_RECEIPT_WARNING')
    let parentFlushed=false
    try{parentFlushed=await syncDir(parent)}catch{/* publication was already visible */}
    if(!parentFlushed)warnings.push('COMMIT_DURABILITY_UNCONFIRMED')
  }
  try{await fs.unlink(tmp)}catch(e){if(e.code!=='ENOENT')warnings.push('COMMIT_TEMP_CLEANUP_FAILED')}
  if(!committed){if(primary)throw primary;fail('COMMIT_NOT_STARTED')}
  return {committed:true,warnings}
}
export async function createDir(path){
  await fs.mkdir(path,{mode:0o700})
  return canonicalDir(path)
}
export async function writeJsonExclusive(path,object){await exclusiveWrite(path,jsonBytes(object))}
export async function treeFiles(root,{max=MAX_PAGES,bytesLimit=MAX_STAGE}={}){
  const base=await canonicalDir(root),out=[],seen=new Set()
  let total=0,walked=0
  async function walk(path){
    await canonicalDir(path)
    for(const e of (await fs.readdir(path,{withFileTypes:true})).sort((a,b)=>a.name.localeCompare(b.name))){
      if(++walked>4096||e.name.startsWith('.')||e.isSymbolicLink())fail('STAGE_PATH_DENIED')
      const p=join(path,e.name)
      if(e.isDirectory())await walk(p)
      else if(e.isFile()){
        const rel=relative(root,p).split(sep).join('/')
        const low=rel.normalize('NFC').toLowerCase()
        if(seen.has(low))fail('STAGE_PATH_COLLISION')
        seen.add(low)
        const content=await secureRead(p,rel.startsWith('wiki/')?MAX_NOTE:MAX_STAGE)
        total+=content.length
        if(out.length>=max||total>bytesLimit)fail('STAGE_LIMIT')
        out.push({path:rel,bytes:content,sha:sha256(content)})
      } else fail('STAGE_PATH_DENIED')
    }
  }
  await walk(root);await confirmDir(base)
  return out.sort((a,b)=>a.path.localeCompare(b.path))
}
export async function localPath(root,segments){
  const target=join(root,...segments)
  if(relative(root,target).startsWith('..'+sep)||target===root)fail('INVALID_WIKI_PATH')
  return target
}
export async function writeTree(root,files){
  const dirs=new Set([root])
  for(const file of files){
    const names=file.path.split('/')
    if(names.some(x=>!x||x.startsWith('.')||x==='..'||x.includes('\\')))fail('STAGE_PATH_DENIED')
    let dir=root
    for(const part of names.slice(0,-1)){
      dir=join(dir,part);await fs.mkdir(dir,{mode:0o700}).catch(e=>{if(e.code!=='EEXIST')throw e})
      await canonicalDir(dir);dirs.add(dir)
    }
    await exclusiveWrite(join(dir,names.at(-1)),file.bytes)
  }
  for(const dir of [...dirs].sort((a,b)=>b.length-a.length))await syncDir(dir)
}
export const digestTree=files=>sha256(jsonBytes(files.map(x=>[x.path,x.sha])))
