import {createHash} from 'node:crypto';
import {chmod, link, mkdir, mkdtemp, readFile, realpath, rm, symlink, writeFile} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import {dirname, join} from 'node:path';
import {expect,it} from 'vitest';
import {readerUpstream,verifyPairKBReaderBundle} from '../src/host/pairkb-reader-bundle';

const index='reader-resources.json', main='source/docreader/main.py';
const sha=(bytes:string)=>createHash('sha256').update(bytes).digest('hex');
const files={'runtime/bin/python':0o555,'docreader-loopback.py':0o600,[main]:0o600,'license/WeKnora-LICENSE':0o600};
async function fixture(run:(path:string,pin:string)=>Promise<void>) {
  const path=await mkdtemp(join(await realpath(tmpdir()),'pairkb-reader-unit-'));
  try {
    const rows=Object.fromEntries(await Promise.all(Object.entries(files).map(async([rel,mode])=>{
      const file=join(path,rel);
      await mkdir(dirname(file),{recursive:true,mode:0o700});
      await writeFile(file,rel,{mode});
      return [rel,{mode,size:rel.length,sha256:sha(rel)}];
    })));
    const manifest=JSON.stringify({v:1,upstream:readerUpstream,files:rows});
    await writeFile(join(path,index),manifest,{mode:0o600});
    return await run(path,sha(manifest));
  }finally{await rm(path,{recursive:true,force:true});}
}
const signal=()=>new AbortController().signal;
it('returns the fixed isolated runtime entry points from matching bytes',()=>fixture(async(path,pin)=>{
  await expect(verifyPairKBReaderBundle(path,pin,signal())).resolves.toEqual({
    python:join(path,'runtime/bin/python'),launcher:join(path,'docreader-loopback.py'),source:join(path,'source'),
  });
}));
it('rejects a swapped descriptor or altered content of the same size',()=>fixture(async(path,pin)=>{
  await expect(verifyPairKBReaderBundle(path,'1'.repeat(64),signal())).rejects.toThrow('PAIRKB_READER_BUNDLE_INVALID');
  await writeFile(join(path,main),'z'.repeat(main.length));
  await expect(verifyPairKBReaderBundle(path,pin,signal())).rejects.toThrow('PAIRKB_READER_BUNDLE_INVALID');
}));
it('rejects files not in the manifest and missing runtime entries',()=>fixture(async(path,pin)=>{
  const extra=join(path,'runtime','untracked.py');
  await writeFile(extra,'extra');
  await expect(verifyPairKBReaderBundle(path,pin,signal())).rejects.toThrow('PAIRKB_READER_BUNDLE_INVALID');
  await rm(extra);
  await rm(join(path,main));
  await expect(verifyPairKBReaderBundle(path,pin,signal())).rejects.toThrow('PAIRKB_READER_BUNDLE_INVALID');
}));
it('rejects writable modes, linked runtime code and traversal substitutions',()=>fixture(async(path,pin)=>{
  await chmod(join(path,main),0o666);
  await expect(verifyPairKBReaderBundle(path,pin,signal())).rejects.toThrow('PAIRKB_READER_BUNDLE_INVALID');
  await chmod(join(path,main),0o600);
  const alias=path+'-hardlink';
  await link(join(path,main),alias);
  try {await expect(verifyPairKBReaderBundle(path,pin,signal())).rejects.toThrow('PAIRKB_READER_BUNDLE_INVALID');
  } finally {await rm(alias);}
  await rm(join(path,main));
  await symlink('../docreader-loopback.py',join(path,main));
  await expect(verifyPairKBReaderBundle(path,pin,signal())).rejects.toThrow('PAIRKB_READER_BUNDLE_INVALID');
}));
it('stops before supplying a launcher when packaging validation is cancelled',()=>fixture(async(path,pin)=>{
  const controller=new AbortController();
  controller.abort();
  await expect(verifyPairKBReaderBundle(path,pin,controller.signal)).rejects.toMatchObject({name:'AbortError'});
}));

it('admits the exact read-only layout module only for a signed Layout inventory',()=>fixture(async(path,pin)=>{
  await expect(verifyPairKBReaderBundle(path,pin,signal(),true)).rejects.toThrow('PAIRKB_READER_BUNDLE_INVALID');
  const module='layout_reader.py';
  const manifest=JSON.parse(await readFile(join(path,index),'utf8'));
  await writeFile(join(path,module),'fixed overlay',{mode:0o444});
  manifest.files[module]={mode:0o444,size:13,sha256:sha('fixed overlay')};
  const updated=JSON.stringify(manifest);
  await writeFile(join(path,index),updated);
  await expect(verifyPairKBReaderBundle(path,sha(updated),signal())).rejects.toThrow('PAIRKB_READER_BUNDLE_INVALID');
  await expect(verifyPairKBReaderBundle(path,sha(updated),signal(),true)).resolves.toMatchObject({launcher:join(path,'docreader-loopback.py')});
  await chmod(join(path,module),0o600);
  await expect(verifyPairKBReaderBundle(path,sha(updated),signal(),true)).rejects.toThrow('PAIRKB_READER_BUNDLE_INVALID');
}));
