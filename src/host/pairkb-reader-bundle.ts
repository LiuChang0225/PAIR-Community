import {createHash} from 'node:crypto';
import {constants} from 'node:fs';
import {lstat, open, readdir, realpath, type FileHandle} from 'node:fs/promises';
import {isAbsolute, join, normalize} from 'node:path';
import {z} from 'zod';

export const readerUpstream='71c32af9273482e0dad013d0e3bea2f4d719516c';
const manifest='reader-resources.json', python='runtime/bin/python', launcher='docreader-loopback.py',
  upstreamMain='source/docreader/main.py', license='license/WeKnora-LICENSE', layout='layout_reader.py';
const sha=z.string().regex(/^[a-f0-9]{64}$/u);
const entry=z.object({mode:z.union([z.literal(0o444),z.literal(0o555),z.literal(0o600)]),
  sha256:sha,size:z.number().int().min(0).max(128*1024*1024)}).strict();
const inventory=z.object({v:z.literal(1),upstream:z.literal(readerUpstream),files:z.record(z.string(),entry)}).strict();
type Entry=z.infer<typeof entry>;
const fail=()=>Error('PAIRKB_READER_BUNDLE_INVALID');
const checksum=(content:Uint8Array)=>createHash('sha256').update(content).digest('hex');
const noLinks=constants.O_RDONLY|constants.O_NOFOLLOW|constants.O_NONBLOCK;
const maxEntries=24000, maxDirs=3500, maxBytes=1_200_000_000;
const safePath=(path:string)=>path.length<=512&&/^[\x20-\x7e]+$/u.test(path)&&!path.includes('\\')&&
  path.split('/').every(part=>part!==''&&part!=='.'&&part!=='..');
async function checkedFile(path:string,file:FileHandle,read:(size:number)=>Promise<void>,max:number,expected?:Entry) {
  const before=await file.stat();
  if(!before.isFile()||before.nlink!==1||(before.mode&0o022)!==0||before.size>max||
    (expected&&(before.size!==expected.size||(before.mode&0o7777)!==expected.mode)))throw fail();
  await read(before.size);
  const after=await file.stat(),name=await lstat(path);
  if(name.dev!==before.dev||name.ino!==before.ino||after.ctimeMs!==before.ctimeMs||
    after.mtimeMs!==before.mtimeMs||after.size!==before.size||after.mode!==before.mode)throw fail();
}

/**
 * Validate the complete DocReader payload. The expected pin must come from
 * the trusted application distribution, never profile settings or the bundle itself.
 * This verifies a snapshot; callers keep the package outside writable runtime state.
 */
export async function verifyPairKBReaderBundle(root:string,pin:string,signal:AbortSignal,hasPinnedLayout=false) {
  try {
    signal.throwIfAborted();
    if(!isAbsolute(root)||normalize(root)!==root||await realpath(root)!==root||!sha.safeParse(pin).success)throw fail();
    const index=join(root,manifest);
    const fd=await open(index,noLinks);
    let body:Buffer|undefined;
    try {
      await checkedFile(index,fd,async size=>{
        if(size<1)throw fail();
        body=Buffer.alloc(size+1);
        const read=await fd.read(body,0,body.length,0);
        if(read.bytesRead!==size)throw fail();
        body=body.subarray(0,size);
      },6*1024*1024);
    } finally {await fd.close();}
    if(!body||checksum(body)!==pin)throw fail();
    const {files}=inventory.parse(JSON.parse(body.toString('utf8')));
    const expected=new Map(Object.entries(files));
    if(expected.size>maxEntries||expected.get(python)?.mode!==0o555||![launcher,upstreamMain,license].every(path=>expected.has(path))||
      (hasPinnedLayout?expected.get(layout)?.mode!==0o444:expected.has(layout)))throw fail();
    let total=0;
    const canonical=new Set<string>();
    for(const [path,row] of expected){
      const key=path.toLowerCase();
      if(!safePath(path)||canonical.has(key)||
        (path!==launcher&&!(hasPinnedLayout&&path===layout)&&!['runtime/','source/','license/'].some(prefix=>path.startsWith(prefix))))throw fail();
      canonical.add(key);
      total+=row.size;
      if(total>maxBytes)throw fail();
    }
    const queue=[''];let directoryCount=0,foundIndex=false;
    const members:[string,Entry][]=[];
    while(queue.length){
      signal.throwIfAborted();
      const prefix=queue.pop()!;
      const dir=join(root,prefix),stat=await lstat(dir);
      if(!stat.isDirectory()||(stat.mode&0o022)!==0||++directoryCount>maxDirs)throw fail();
      for(const item of await readdir(dir,{withFileTypes:true})){
        const path=prefix?prefix+'/'+item.name:item.name;
        if(!safePath(path))throw fail();
        if(path===manifest){if(!item.isFile())throw fail();foundIndex=true;continue;}
        if(item.isDirectory()){
          if(!['runtime','source','license'].includes(path.split('/')[0]!))throw fail();
          queue.push(path);continue;
        }
        const digest=expected.get(path);
        if(!item.isFile()||!digest)throw fail();
        expected.delete(path);members.push([path,digest]);
      }
    }
    if(!foundIndex||expected.size!==0)throw fail();
    for(let i=0;i<members.length;i+=8){
      signal.throwIfAborted();
      await Promise.all(members.slice(i,i+8).map(async ([path,expected])=>{
        const full=join(root,path),fd=await open(full,noLinks);
        try {
          await checkedFile(full,fd,async()=>{
            const hash=createHash('sha256');
            for await(const part of fd.createReadStream({autoClose:false})){
              signal.throwIfAborted();
              hash.update(part);
            }
            if(hash.digest('hex')!==expected.sha256)throw fail();
          },expected.size,expected);
        } finally {await fd.close();}
      }));
    }
    signal.throwIfAborted();
    return {python:join(root,python),launcher:join(root,launcher),source:join(root,'source')};
  }catch(e){if(signal.aborted)throw signal.reason;throw fail();}
}
