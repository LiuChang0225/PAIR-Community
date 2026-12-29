// Local POSIX owner leases, explicit recovery only. No stale-lock auto deletion.
import {mkdir,lstat,realpath,open,readFile,rename,rmdir} from 'node:fs/promises';
import {dirname,join,basename,resolve} from 'node:path';
import {hostname} from 'node:os';
import {fileURLToPath} from 'node:url';
import {execFileSync} from 'node:child_process';
import {createHash,randomUUID} from 'node:crypto';
const fail=c=>{throw Error(c)};
function identity(){
 if(process.platform!=='darwin'||!process.getuid)fail('OWNER_LEASE_PLATFORM_UNVERIFIED');
 const boot=execFileSync('/usr/sbin/sysctl',['-n','kern.boottime'],{encoding:'utf8',timeout:2000}).trim();
 if(!/^\{ sec = \d+, usec = \d+ \}/.test(boot))fail('OWNER_LEASE_BOOT_UNVERIFIED');
 return {uid:process.getuid(),hostBoot:createHash('sha256').update(hostname()+'\n'+boot).digest('hex')};
}
async function canonical(path){await mkdir(dirname(path),{recursive:true,mode:0o700});const dir=await realpath(dirname(path));const st=await lstat(dir);if(!st.isDirectory()||st.uid!==process.getuid?.()||(st.mode&0o077))fail('OWNER_LEASE_PRIVATE_DIRECTORY_REQUIRED');return join(dir,basename(path));}
async function guard(path){const p=path+'.guard';try{await mkdir(p,{mode:0o700});}catch{fail('OWNER_LEASE_OPERATION_BUSY');}const st=await lstat(p);return async()=>{const now=await lstat(p);if(now.dev!==st.dev||now.ino!==st.ino)fail('OWNER_LEASE_GUARD_CHANGED');await rmdir(p);};}
let packagedKernel;
async function kernelBackend(){
 if(process.platform!=='darwin')return;
 // Source builds keep v2 until a signed native runtime is staged. Do not
 // fall back when a present addon is damaged or cannot load.
 const binary=await lstat(fileURLToPath(new URL('./owner-lease-kernel.node',import.meta.url)))
   .catch(error=>{if(error.code==='ENOENT')return;throw error;});
 if(!binary)return;
 if(!binary.isFile()||binary.isSymbolicLink())fail('OWNER_LEASE_KERNEL_INVALID');
 return packagedKernel ??= import('./owner-lease-kernel.mjs');
}
export async function acquirePackagedOwnerLease(input){
 const kernel=await kernelBackend();
 return kernel?.acquireCompatibleLease(input);
}
export async function acquireOwnerLease(input){
 const lease=await acquirePackagedOwnerLease(input);
 if(lease)return lease;
 const owner=identity(),path=await canonical(input),unlock=await guard(path);let file;
 try{try{file=await open(path,'wx',0o600);}catch(e){if(e.code==='EEXIST')fail('OWNER_LEASE_LOCKED');throw e;}
 const stat=await file.stat();await file.writeFile(JSON.stringify({version:2,protocol:'pairnew-local-owner-v2',...owner,pid:process.pid,nonce:randomUUID()}));await file.sync();
 const check=async()=>{const s=await lstat(path);if(!s.isFile()||s.dev!==stat.dev||s.ino!==stat.ino)fail('OWNER_LEASE_LOST');};let closed=false;
 return {path,file,dev:stat.dev,ino:stat.ino,assert:check,async release(){if(closed)return;const end=await guard(path);try{await check();const {unlink}=await import('node:fs/promises');await unlink(path);closed=true;}finally{await file.close();await end();}}};
 }catch(e){await file?.close().catch(()=>{});throw e;}finally{await unlock();}
}
/** Stops all three cooperating lock domains. Unknown/legacy/current/reused PIDs deny. */
export async function recoverOwnerLeases(root,{confirm=false}={}){
 if(confirm!==true)fail('OWNER_LEASE_EXPLICIT_CONFIRMATION_REQUIRED');const owner=identity();root=resolve(root);
 if(await realpath(root)!==root)fail('OWNER_LEASE_SYMLINK_DENIED');const st=await lstat(root);if(!st.isDirectory()||st.uid!==owner.uid||(st.mode&0o077))fail('OWNER_LEASE_PRIVATE_DIRECTORY_REQUIRED');
 const paths=[join(root,'sessions.json.lock'),join(root,'knowledge','owner.lock'),join(root,'migration.lock'),join(root,'host.lock')];const unlocks=[],present=[];let modifying=false,completed=false;
 try{
  // No creation of missing knowledge directory during recovery.
  for(const path of paths){const dir=await realpath(dirname(path)).catch(e=>{if(e.code==='ENOENT')return null;throw e;});if(dir===null)continue;if(dir!==dirname(path))fail('OWNER_LEASE_SYMLINK_DENIED');const ds=await lstat(dir);if(ds.uid!==owner.uid||(ds.mode&0o077))fail('OWNER_LEASE_PRIVATE_DIRECTORY_REQUIRED');unlocks.push(await guard(path));
   const s=await lstat(path).catch(e=>{if(e.code==='ENOENT')return null;throw e;});if(!s)continue;
   if(!s.isFile()||s.isSymbolicLink()||s.uid!==owner.uid||(s.mode&0o077)||s.nlink!==1||s.size>4096)fail('OWNER_LEASE_UNSAFE');
   let data;try{data=JSON.parse(await readFile(path,'utf8'));}catch{fail('OWNER_LEASE_UNKNOWN');}
   if(data.version!==2||data.protocol!=='pairnew-local-owner-v2'||data.uid!==owner.uid||data.hostBoot!==owner.hostBoot||!Number.isSafeInteger(data.pid)||data.pid<1||typeof data.nonce!=='string')fail('OWNER_LEASE_OWNER_UNVERIFIABLE');
   try{process.kill(data.pid,0);fail('OWNER_LEASE_OWNER_PRESENT_OR_REUSED');}catch(e){if(e.code!=='ESRCH')throw e;}
   present.push({path,dev:s.dev,ino:s.ino});
  }
  for(const row of present){const s=await lstat(row.path);if(s.dev!==row.dev||s.ino!==row.ino)fail('OWNER_LEASE_CHANGED');}
  // All preflight completed before any mutation. Original bytes are quarantined, not deleted.
  modifying=true;for(const row of present){await rename(row.path,row.path+'.recovered-'+randomUUID());const dir=await open(dirname(row.path),'r');try{await dir.sync();}finally{await dir.close();}}
  completed=true;return {recovered:present.length,retainedEvidence:true,replay:false};
 }finally{
  // Mid-quarantine failure deliberately retains operation guards, blocking launches for inspection.
  if(!modifying||completed)for(const unlock of unlocks.reverse())await unlock();
 }
}
