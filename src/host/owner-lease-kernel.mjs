import {constants} from 'node:fs';
import {lstat, mkdir, open, realpath, unlink} from 'node:fs/promises';
import {basename,dirname,join} from 'node:path';
import {createRequire} from 'node:module';
import {randomUUID} from 'node:crypto';
const {tryExclusive,publishExclusive}=createRequire(import.meta.url)('./owner-lease-kernel.node');
const schema=Buffer.from('PAIRNEW-KERNEL-LEASE-MAC-V3\n');
export async function acquireCompatibleLease(input){
  const uid=BigInt(process.getuid());
  await mkdir(dirname(input),{recursive:true,mode:0o700});
  const dir=await realpath(dirname(input));
  const parent=await lstat(dir,{bigint:true});
  if(!parent.isDirectory()||parent.uid!==uid||(parent.mode&0o077n))throw Error('OWNER_LEASE_PRIVATE_DIRECTORY_REQUIRED');
  const path=join(dir,basename(input));
  const flags=constants.O_RDWR|constants.O_NOFOLLOW|constants.O_NONBLOCK;
  const same=(a,b)=>b.isFile()&&a.dev===b.dev&&a.ino===b.ino&&b.nlink===1n&&b.uid===uid&&(b.mode&0o077n)===0n;
  let file;
  try {
    try{file=await open(path,flags);}catch(e){
      if(e.code!=='ENOENT')throw e;
      const temp=join(dir,'.pairnew-lock-'+randomUUID());
      let candidate=await open(temp,flags|constants.O_CREAT|constants.O_EXCL,0o600), moved=false;
      try{
        if(!tryExclusive(candidate.fd))throw Error('OWNER_LEASE_LOCKED');
        await candidate.writeFile(schema);
        await candidate.sync();
        if(publishExclusive(temp,path)){moved=true;file=candidate;candidate=undefined;}
      }finally{await candidate?.close();if(!moved)await unlink(temp);}
      if(!file)file=await open(path,flags);
    }
    const mine=await file.stat({bigint:true});
    if(!same(mine,mine))throw Error('OWNER_LEASE_UNSAFE');
    if(!tryExclusive(file.fd))throw Error('OWNER_LEASE_LOCKED');
    const bytes=Buffer.alloc(schema.length+1);
    const {bytesRead}=await file.read(bytes,0,bytes.length,0);
    if(bytesRead!==schema.length||!bytes.subarray(0,schema.length).equals(schema))throw Error('OWNER_LEASE_LEGACY_REQUIRES_REVIEW');
    let released=false;
    async function assertCurrent(){
      const found=await lstat(path,{bigint:true}).catch(()=>null);
      if(released||!found||!same(mine,found))throw Error('OWNER_LEASE_LOST');
    }
    await assertCurrent();
    const norm=await file.stat();
    if(!Number.isSafeInteger(norm.dev)||!Number.isSafeInteger(norm.ino))throw Error('OWNER_LEASE_UNSAFE');
    return {path,file,dev:norm.dev,ino:norm.ino,assert:assertCurrent,async release(){if(!released){released=true;await file.close();}}};
  }catch(e){await file?.close();throw e;}
}
