import {createHash,randomBytes} from 'node:crypto';
import {link,lstat,mkdir,open,realpath,unlink} from 'node:fs/promises';
import {isAbsolute,join,normalize} from 'node:path';

const libraryId=/^[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}$/u;
const unavailable=()=>Error('PAIRKB_AZURE_LAYOUT_SNAPSHOT_INVALID');

async function requirePrivateDirectory(directory:string) {
  const uid=process.getuid?.();
  const info=await lstat(directory);
  if(uid===undefined||info.uid!==uid||!info.isDirectory()||(info.mode&0o077)!==0||
    await realpath(directory)!==directory)throw unavailable();
}
async function makePrivateDirectory(directory:string) {
  await mkdir(directory,{mode:0o700}).catch(error=>{
    if((error as NodeJS.ErrnoException).code!=='EEXIST')throw error;
  });
  await requirePrivateDirectory(directory);
}

/** Create a sibling of worker temp directories, inside the owned Profile.
 * Shutdown deletes only the worker directory, never accepted job snapshots. */
export async function preparePairKBLayoutSnapshotRoot(state:string,authorizedLibrary:string) {
  if(!isAbsolute(state)||normalize(state)!==state||!libraryId.test(authorizedLibrary))throw unavailable();
  await requirePrivateDirectory(state);
  const root=join(state,'pairkb-layout-snapshots-v1');
  const layout=join(root,'azure-layout');
  for(const directory of [root,layout,join(layout,authorizedLibrary)])await makePrivateDirectory(directory);
  return root;
}

/** Publishes a bounded offline snapshot in the trusted reader root. The opaque
 * handle, not a path or cloud secret, crosses the local import boundary. The
 * caller supplies a writer pre-bound to its authorized library. */
export function pairKBLayoutSnapshotWriter(readerRoot:string,authorizedLibrary:string) {
  if(!isAbsolute(readerRoot)||normalize(readerRoot)!==readerRoot||!libraryId.test(authorizedLibrary))throw unavailable();
  return async function write(knowledgeBaseId:string,original:Uint8Array,pages:readonly string[],
    current:()=>void|Promise<void>,signal:AbortSignal) {
    if(knowledgeBaseId!==authorizedLibrary||original.length===0||original.length>(16<<20)||
      Buffer.from(original.subarray(0,5)).toString('ascii')!=='%PDF-'||
      pages.length<1||pages.length>1000)throw unavailable();
    let textBytes=0,hasText=false;
    for(const page of pages) {
      if(typeof page!=='string')throw unavailable();
      hasText ||= page.trim().length>0;
      if((textBytes+=Buffer.byteLength(page,'utf8'))>(2<<20))throw unavailable();
    }
    if(!hasText)throw unavailable();
    const payload=JSON.stringify({
      version:1,knowledgeBaseId,originalSha256:createHash('sha256').update(original).digest('hex'),pages,
    });
    if(Buffer.byteLength(payload,'utf8')>(12<<20))throw unavailable();
    const check=async()=>{await current();signal.throwIfAborted();};
    await check();
    await requirePrivateDirectory(readerRoot);
    const directory=join(readerRoot,'azure-layout');
    await makePrivateDirectory(directory);
    const scoped=join(directory,authorizedLibrary);
    await makePrivateDirectory(scoped);
    const nonce=randomBytes(32).toString('hex');
    const pending=join(scoped,nonce+'.pending'), ready=join(scoped,nonce+'.json');
    let staged=false,published=false,complete=false;
    try {
      // A private temporary file is made durable before its final name becomes
      // visible. The hard link gives atomic no-replace semantics; remove its
      // staging alias before returning the handle to the companion.
      const fd=await open(pending,'wx',0o600);
      staged=true;
      try {await fd.writeFile(payload,'utf8');await fd.sync();}
      finally {await fd.close();}
      await check();
      await link(pending,ready);
      published=true;
      await unlink(pending);
      staged=false;
      await check();
      complete=true;
      return {handle:'v1.'+authorizedLibrary+'.'+nonce,discard:()=>unlink(ready)};
    } finally {
      if(staged)await unlink(pending).catch(()=>{});
      if(published&&!complete)await unlink(ready).catch(()=>{});
    }
  };
}
