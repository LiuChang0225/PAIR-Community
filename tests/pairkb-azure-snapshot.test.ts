import {createHash} from 'node:crypto';
import {lstat,mkdir,mkdtemp,readFile,readdir,realpath,rm,symlink} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {afterEach,expect,it} from 'vitest';
import {pairKBLayoutSnapshotWriter,preparePairKBLayoutSnapshotRoot} from '../src/host/pairkb-azure-snapshot.ts';

const roots:string[]=[];
const a='11111111-eeee-4aaa-bccc-333333333333';
const b='22222222-eeee-4aaa-bccc-333333333333';
const pdf=Buffer.from('%PDF-1.7\nsynthetic layout bytes');
const pages=['hello','','第三页 0.80 mm'];
const signal=()=>new AbortController().signal;
async function root() {
  const path=await mkdtemp(join(await realpath(tmpdir()),'pair-layout-snapshot-'));
  roots.push(path);
  return path;
}
afterEach(async()=>{for(const path of roots.splice(0))await rm(path,{recursive:true,force:true});});

it('writes exact sealed-reader wire data with physical page slots and one private file',async()=>{
  const path=await root();
  const snapshot=await pairKBLayoutSnapshotWriter(path,a)(a,pdf,pages,()=>{},signal());
  expect(snapshot.handle).toMatch(new RegExp('^v1\\.'+a+'\\.[0-9a-f]{64}$'));
  const file=join(path,'azure-layout',a,snapshot.handle.split('.').at(-1)+'.json');
  expect(await lstat(file)).toMatchObject({nlink:1});
  expect((await lstat(file)).mode&0o777).toBe(0o600);
  expect(JSON.parse(await readFile(file,'utf8'))).toStrictEqual({
    version:1,knowledgeBaseId:a,originalSha256:createHash('sha256').update(pdf).digest('hex'),pages,
  });
  expect(await readdir(join(path,'azure-layout',a))).toEqual([file.split('/').at(-1)]);
  await snapshot.discard();
  expect(await readdir(join(path,'azure-layout',a))).toEqual([]);
});
it('rejects mismatched library, unbounded or non-PDF input without staging',async()=>{
  const path=await root(),write=pairKBLayoutSnapshotWriter(path,a);
  for(const [lib,bytes,content] of [[b,pdf,pages],[a,Buffer.from('test'),pages],[a,pdf,['x'.repeat(2097153)]],[a,pdf,['',' ']]] as const) {
    await expect(write(lib,bytes,content,()=>{},signal())).rejects.toThrow('PAIRKB_AZURE_LAYOUT_SNAPSHOT_INVALID');
  }
  expect(await readdir(path)).toEqual([]);
});
it('rejects a symlink even if it points into a private directory',async()=>{
  const path=await root(), other=await root();
  await mkdir(join(other,a),{mode:0o700});
  await symlink(other,join(path,'azure-layout'));
  await expect(pairKBLayoutSnapshotWriter(path,a)(a,pdf,pages,()=>{},signal()))
    .rejects.toThrow('PAIRKB_AZURE_LAYOUT_SNAPSHOT_INVALID');
  expect(await readdir(join(other,a))).toEqual([]);
});
it('removes staging and does not issue a handle if authorization expires before or after publication',async()=>{
  for(const revokedAt of [2,3]) {
    const path=await root();
    let checks=0;
    const current=async()=>{if(++checks===revokedAt)throw Error('TEST_AUTHORIZATION_CHANGED');};
    await expect(pairKBLayoutSnapshotWriter(path,a)(a,pdf,pages,current,signal()))
      .rejects.toThrow('TEST_AUTHORIZATION_CHANGED');
    expect(await readdir(join(path,'azure-layout',a))).toEqual([]);
  }
});

it('can reopen the same private snapshot root after a worker directory is removed',async()=>{
  const state=await root();
  const first=join(state,'temporary-first-worker');
  await mkdir(first,{mode:0o700});
  const storage=await preparePairKBLayoutSnapshotRoot(state,a);
  const snapshot=await pairKBLayoutSnapshotWriter(storage,a)(a,pdf,pages,()=>{},signal());
  await rm(first,{recursive:true});
  expect(await preparePairKBLayoutSnapshotRoot(state,a)).toBe(storage);
  const record=join(storage,'azure-layout',a,snapshot.handle.split('.').at(-1)+'.json');
  expect(JSON.parse(await readFile(record,'utf8')).pages).toEqual(pages);
});
