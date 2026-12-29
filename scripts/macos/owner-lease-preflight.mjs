import {strict as assert} from 'node:assert';
import {spawn} from 'node:child_process';
import {once} from 'node:events';
import {mkdtemp,readFile,writeFile,lstat,rm} from 'node:fs/promises';
import {join} from 'node:path';
import {tmpdir} from 'node:os';
import {pathToFileURL} from 'node:url';

export async function checkKernelLeaseRuntime(core){
 const file=join(core,'dist','host','host','owner-lease.mjs');
 const url=pathToFileURL(file).href;
 const {acquireOwnerLease:acquire}=await import(url);
 const root=await mkdtemp(join(tmpdir(),'pair-native-lock.'));
 const path=join(root,'owner.lock'), old=join(root,'old.lock'), other=join(root,'sessions.lock');
 const marker='{"version":2,"protocol":"pairnew-local-owner-v2"}';
 let running,childExit,timer;
 try {
   await writeFile(old,marker,{mode:0o600});
   await assert.rejects(acquire(old),/OWNER_LEASE_LEGACY_REQUIRES_REVIEW/u);
   assert.equal(await readFile(old,'utf8'),marker);
   const childCode=`import {acquireOwnerLease} from ${JSON.stringify(url)};const lease=await acquireOwnerLease(process.argv[1]);console.log('HELD');setInterval(()=>void lease,1000);`;
   running=spawn(process.execPath,['--input-type=module','-e',childCode,path],{stdio:['ignore','pipe','inherit']});
   childExit=once(running,'exit');
   const [ready]=await Promise.race([once(running.stdout,'data'),childExit.then(()=>{throw Error('kernel lock writer exited before acquiring');}),
    new Promise((_,reject)=>{timer=setTimeout(()=>reject(Error('kernel lease preflight timed out')),10000);})]);
   clearTimeout(timer);
   assert.match(String(ready),/^HELD\s*$/u);
   await assert.rejects(acquire(path),/OWNER_LEASE_LOCKED/u);
   const independent=await acquire(other);await independent.release();
   const before=await lstat(path);
   running.kill('SIGKILL');assert.deepEqual(await childExit,[null,'SIGKILL']);
   const renewed=await acquire(path);await renewed.assert();await renewed.release();
   assert.equal((await lstat(path)).ino,before.ino);
   return {kernelLease:true,competingWriterRefused:true,previousLockBytesUnchanged:true,forceQuitReleased:true,independentDomain:true};
 } finally{
   clearTimeout(timer);
   if(running?.pid&&running.exitCode===null&&running.signalCode===null){running.kill('SIGKILL');await childExit;}
   await rm(root,{force:true,recursive:true});
 }
}
