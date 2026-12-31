// A package manager may legitimately hardlink an immutable package into a store.
// KC's private workers must never accept hardlinks in user-owned documents or
// execute a library from a shared inode. Materialize only the SHA-256-locked,
// upstream distribution (not a vault) at the native plugin boundary.
import * as fs from 'node:fs/promises'
import {constants as C} from 'node:fs'
import {createHash} from 'node:crypto'
import {join,dirname,relative,isAbsolute,sep} from 'node:path'
import {fileURLToPath} from 'node:url'
const lockPath=fileURLToPath(new URL('../runtime/kc-original-source-lock.json',import.meta.url))
const lockSha='ea3dcc0314a4ac96717b54008452b72d5dd78b394b9fa6656f5aa82cb006875a'
const sha=x=>createHash('sha256').update(x).digest('hex')
const fail=()=>{throw Error('KC_STANDARD_SOURCE_UNAVAILABLE')}
const match=(a,b)=>['dev','ino','size','mtimeNs','ctimeNs','mode'].every(k=>a[k]===b[k])
async function bytes(path,limit){
 if(!isAbsolute(path)||await fs.realpath(path)!==path)fail()
 const before=await fs.lstat(path,{bigint:true})
 if(!before.isFile()||before.isSymbolicLink()||before.size>BigInt(limit))fail()
 const h=await fs.open(path,C.O_RDONLY|(C.O_NOFOLLOW||0))
 try{
  if(!match(before,await h.stat({bigint:true})))fail()
  const out=await h.readFile()
  if(out.length!==Number(before.size)||!match(before,await h.stat({bigint:true}))||!match(before,await fs.lstat(path,{bigint:true})))fail()
  return {out,links:before.nlink}
 }finally{await h.close()}
}
async function containsOnlyProgram(dir,map,dirs){
 const names=await fs.readdir(dir);if(names.some(n=>n!=='lease.json'&&n!=='source'))return false
 const source=join(dir,'source')
 async function uniqueFiles(d){
  if(await fs.realpath(d)!==d)return false
  for(const item of await fs.readdir(d,{withFileTypes:true})){
   const p=join(d,item.name),rel=relative(source,p)
   if(item.isDirectory()&&dirs.has(rel)){if(!await uniqueFiles(p))return false;continue}
   if(!item.isFile()||!Object.hasOwn(map,rel))return false
   const b=await bytes(p,map[rel].bytes);if(b.links!==1n||sha(b.out)!==map[rel].sha256)return false
  }
  return true
 }
 return !names.includes('source')||await uniqueFiles(source)
}
async function recoverDeadProgramCaches(cache,map,dirs){
 let examined=0
 for(const entry of await fs.readdir(cache,{withFileTypes:true})){
  if(!entry.isDirectory()||!/^run-[a-zA-Z0-9]{6}$/.test(entry.name))continue
  if(++examined>64)break
  const dir=join(cache,entry.name),lease=join(dir,'lease.json')
  try{
   const s=await fs.lstat(dir,{bigint:true});if(await fs.realpath(dir)!==dir||s.uid!==BigInt(process.getuid())||(s.mode&0o077n)!==0n)continue
   const b=await bytes(lease,384);if(b.links!==1n)continue
   const c=JSON.parse(b.out);if(c.type!=='pair-kc-standard-source-v1'||!Number.isSafeInteger(c.pid)||c.pid<1||c.ino!==String(s.ino)||c.dev!==String(s.dev))continue
   try{process.kill(c.pid,0);continue}catch(e){if(e.code!=='ESRCH')continue}
   if(!await containsOnlyProgram(dir,map,dirs))continue
   const again=await fs.lstat(dir,{bigint:true});if(again.dev!==s.dev||again.ino!==s.ino||await fs.realpath(dir)!==dir)continue
   await fs.rm(dir,{recursive:true,force:true})
  }catch{/* A live racer or unknown path is never a reason to delete. */}
 }
}
export async function prepareStandardKcSource({sourceRoot,dataRoot,signal}){
 if(process.platform!=='darwin'||![sourceRoot,dataRoot].every(isAbsolute))fail()
 for(const p of [sourceRoot,dataRoot])if(await fs.realpath(p)!==p||!(await fs.lstat(p)).isDirectory())fail()
 const dataStats=await fs.lstat(dataRoot)
 if(dataStats.uid!==process.getuid()||(dataStats.mode&0o077)!==0)fail()
 const raw=(await bytes(lockPath,180000)).out;if(sha(raw)!==lockSha)fail()
 const map=JSON.parse(raw).files;if(Object.keys(map).length!==165)fail()
 const dirs=new Set(['']);for(const rel of Object.keys(map)){let d=dirname(rel);while(d!=='.'){dirs.add(d);d=dirname(d)}}
 const seen=new Set(),files=[];let linked=false
 async function walk(dir){
  for(const entry of await fs.readdir(dir,{withFileTypes:true})){
   signal?.throwIfAborted();const p=join(dir,entry.name),rel=relative(sourceRoot,p)
   if(isAbsolute(rel)||rel.startsWith('..'+sep)||entry.isSymbolicLink())fail()
   if(entry.isDirectory()){if(!dirs.has(rel)||await fs.realpath(p)!==p)fail();await walk(p);continue}
   const exp=Object.hasOwn(map,rel)&&map[rel];if(!exp||!entry.isFile()||exp.type!=='file'||seen.has(rel))fail()
   const got=await bytes(p,exp.bytes);if(got.out.length!==exp.bytes||sha(got.out)!==exp.sha256)fail()
   seen.add(rel);files.push([rel,got.out,exp.mode]);if(got.links!==1n)linked=true
  }
 }
 await walk(sourceRoot);if(seen.size!==165)fail();signal?.throwIfAborted()
 // Stock app's stand-alone regular files run directly: no private cache at all.
 if(!linked){
  let disposed=false
  const noOtherProjection=async()=>{const path=join(dataRoot,'.standard-kc-cache');try{const st=await fs.lstat(path);return st.isDirectory()&&!st.isSymbolicLink()&&(await fs.readdir(path)).length===0}catch(e){return e?.code==='ENOENT'}}
  return {root:sourceRoot,copied:false,dispose:async()=>{disposed=true},updateReady:()=>!disposed&&noOtherProjection(),updateDisposed:()=>disposed&&noOtherProjection()}
 }
 const cache=join(dataRoot,'.standard-kc-cache');try{await fs.mkdir(cache,{mode:0o700})}catch(e){if(e.code!=='EEXIST')throw e}
 const cs=await fs.lstat(cache);if(!cs.isDirectory()||cs.isSymbolicLink()||await fs.realpath(cache)!==cache||cs.uid!==process.getuid()||(cs.mode&0o077)!==0)fail()
 // A killed Host must not leave published user data at risk. Only previously
 // claimed, private *distribution caches* with a dead process may be removed.
 // User libraries, active hosts, private dirs with unknown contents, and a
 // bare prefix or stale PID reused by another process are deliberately ignored.
 await recoverDeadProgramCaches(cache,map,dirs)
 const box=await fs.mkdtemp(join(cache,'run-')),root=join(box,'source'),creation=await fs.lstat(box,{bigint:true})
 let disposed=false;async function dispose(){if(disposed)return;disposed=true
  const current=await fs.lstat(box,{bigint:true})
  if(dirname(box)!==cache||await fs.realpath(box)!==box||current.dev!==creation.dev||current.ino!==creation.ino)fail()
  if(await containsOnlyProgram(box,map,dirs))await fs.rm(box,{recursive:true,force:true})
 }
 try{
  await fs.chmod(box,0o700)
  await fs.writeFile(join(box,'lease.json'),JSON.stringify({type:'pair-kc-standard-source-v1',pid:process.pid,dev:String(creation.dev),ino:String(creation.ino)}),{flag:'wx',mode:0o600})
  await fs.mkdir(root,{mode:0o700})
  for(const [rel,out,mode] of files){
   signal?.throwIfAborted();const path=join(root,rel),perm=mode==='100755'?0o500:0o400
   await fs.mkdir(dirname(path),{mode:0o700,recursive:true})
   await fs.writeFile(path,out,{flag:'wx',mode:perm})
   const final=await bytes(path,out.length);if(final.links!==1n||!out.equals(final.out))fail()
  }
  signal?.throwIfAborted();return {root,copied:true,dispose,
   updateReady:async()=>{const current=await fs.lstat(box,{bigint:true});const rows=await fs.readdir(cache);return current.dev===creation.dev&&current.ino===creation.ino&&rows.length===1&&join(cache,rows[0])===box},
   updateDisposed:async()=>{try{await fs.lstat(box);return false}catch(e){return e?.code==='ENOENT'&&(await fs.readdir(cache)).length===0}}}
 }catch(e){await dispose();throw e}
}
