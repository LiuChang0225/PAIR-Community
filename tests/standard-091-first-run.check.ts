import assert from 'node:assert/strict';
import {lstat,mkdir,mkdtemp,readFile,readdir,realpath,rm,symlink,writeFile} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {test} from 'node:test';
import {bootFreshStandard091,reopenRecentlyCreatedEmptyStandard091} from '../src/host/standard-091-fresh-owner.ts';

const reviewedBytes={
  descriptorSha256:'66595ce05cb448aa6d238d39f266b12284d5780b35f4e7ac41c586710455a518',
  engineSha256:'5f7e5029a0375316ab9521d078954e70393a80b9bf1d0cfd62ffa8706b926c18',
  sourceRevision:'3b254e031f04407d9b95c29c4defaffb3beac28e',
};
const fresh=(resourcesRoot:string,emptyDirectory:string,lifetime:AbortSignal)=>({
  mode:'initialize-new-store' as const,resourcesRoot,emptyDirectory,reviewedBytes,lifetime,
});

test('first-run rejects reused and symlinked state before opening any sealed app',async t=>{
  const q=await mkdtemp(join(await realpath(tmpdir()),'pair-standard-first-run-policy-'));
  t.after(()=>rm(q,{recursive:true,force:true}));
  const store=join(q,'occupied'),linked=join(q,'aliased'),never=join(q,'never-opened/PAIR.app/Contents/Resources/PAIRNEW');
  await mkdir(store,{mode:0o700});
  await writeFile(join(store,'existing-private-fixture'),'immutable test evidence',{mode:0o600});
  await symlink(store,linked,'dir');
  const signal=new AbortController().signal;
  await assert.rejects(bootFreshStandard091(fresh(never,store,signal)),/KNOWLEDGE_STANDARD_091_FIRST_RUN_INVALID/);
  await assert.rejects(bootFreshStandard091(fresh(never,linked,signal)),/KNOWLEDGE_STANDARD_091_FIRST_RUN_INVALID/);
  assert.deepEqual(await readdir(store),['existing-private-fixture']);
  assert.equal(await readFile(join(store,'existing-private-fixture'),'utf8'),'immutable test evidence');
  await assert.rejects(lstat(join(q,'never-opened')),e=> (e as NodeJS.ErrnoException).code==='ENOENT');
});

test('first-run cancellation performs no storage or asset work',async t=>{
  const q=await mkdtemp(join(await realpath(tmpdir()),'pair-standard-first-run-abort-'));
  t.after(()=>rm(q,{recursive:true,force:true}));
  const store=join(q,'empty'),stopped=new AbortController();
  await mkdir(store,{mode:0o700});
  const reason=Error('fixture withdrawn');
  stopped.abort(reason);
  await assert.rejects(bootFreshStandard091(fresh(join(q,'never-opened'),store,stopped.signal)),e=>e===reason);
  assert.deepEqual(await readdir(store),[]);
});

const pinnedRoot=process.env.PAIRKB_FIRST_RUN_PRESEAL;
test('recently created private Standard store closes and explicitly reopens with the same identity',
    {skip:!pinnedRoot,timeout:480_000},async()=>{
  assert.equal(process.platform,'darwin');assert.equal(process.arch,'arm64');
  const q=await mkdtemp(join(await realpath(tmpdir()),'pair-standard-real-reopen-'));
  const store=join(q,'caller-created-empty');
  await mkdir(store,{mode:0o700});
  let owned:Awaited<ReturnType<typeof bootFreshStandard091>>|undefined;
  let reopened:typeof owned;
  const lifetime=new AbortController(), resumedLifetime=new AbortController();
  let stopped=false;
  try{
    const input=fresh(await realpath(pinnedRoot!),store,lifetime.signal);
    owned=await bootFreshStandard091(input);
    assert.equal(owned.kind,'fresh-standard-091-only');
    assert.equal(owned.opened,'initialized');
    assert.equal(owned.source,reviewedBytes.sourceRevision);
    assert.deepEqual([owned.schema,owned.readerReady,owned.graphReady,owned.configuredModels,owned.current()],[53,true,true,0,true]);
    await assert.rejects(bootFreshStandard091(input),/KNOWLEDGE_STANDARD_091_FIRST_RUN_INVALID/);
    await assert.rejects(reopenRecentlyCreatedEmptyStandard091(owned,resumedLifetime.signal),
      /KNOWLEDGE_STANDARD_091_OWNED_STORE_REOPEN_INVALID/);
    const db=await lstat(join(store,'standard','pair.sqlite'),{bigint:true});
    const identity=await readFile(join(store,'identity.json'));
    const originalGraph=await lstat(join(store,'graph','data'),{bigint:true});
    assert(db.isFile()&&db.size>0n);
    await owned.close();
    assert.equal(owned.current(),false);
    assert.equal((await readFile(join(store,'owned-clean.v1.json'),'utf8')).trim(),owned.storeId);
    await assert.rejects(reopenRecentlyCreatedEmptyStandard091({...owned},resumedLifetime.signal),
      /KNOWLEDGE_STANDARD_091_OWNED_STORE_REOPEN_INVALID/);
    reopened=await reopenRecentlyCreatedEmptyStandard091(owned,resumedLifetime.signal);
    assert.equal(reopened.opened,'resumed');
    assert.equal(reopened.storeId,owned.storeId);
    assert.deepEqual([reopened.schema,reopened.readerReady,reopened.graphReady,reopened.configuredModels,reopened.current()],
      [53,true,true,0,true]);
    assert.equal(await reopened.verifyEmptyCatalog(resumedLifetime.signal),true);
    const nextDb=await lstat(join(store,'standard','pair.sqlite'),{bigint:true});
    const nextGraph=await lstat(join(store,'graph','data'),{bigint:true});
    assert.deepEqual([nextDb.dev,nextDb.ino,nextGraph.dev,nextGraph.ino],[db.dev,db.ino,originalGraph.dev,originalGraph.ino]);
    assert.ok(identity.equals(await readFile(join(store,'identity.json'))));
    await assert.rejects(lstat(join(store,'owned-clean.v1.json')),{code:'ENOENT'});
    await reopened.close();
    assert.equal(reopened.current(),false);
    assert.equal((await readFile(join(store,'owned-clean.v1.json'),'utf8')).trim(),reopened.storeId);
    stopped=true;
  }finally{
    lifetime.abort();resumedLifetime.abort();
    // A failed resume can retain a private fixture for exact inspection.
    if(reopened)await reopened.close();
    if(owned)await owned.close();
    if(stopped)await rm(q,{recursive:true,force:true});
  }
});

test('a copied admission shape cannot start the production first-run owner',async()=>{
  const {bootReviewedFreshStandard091,bootReviewedResumeStandard091}=await import('../src/host/standard-091-fresh-owner.ts');
  const copied={kind:'reviewed-standard-091-production' as const,app:'/not-inspected/PAIR.app',
    assets:'/not-inspected',server:'/not-inspected',reader:'/not-inspected',readerPin:'a'.repeat(64),workspace:new Map<string,string>()};
  await assert.rejects(bootReviewedFreshStandard091(copied,{
    mode:'initialize-new-store',emptyDirectory:'/never-opened/state',lifetime:new AbortController().signal,
  }),/KNOWLEDGE_STANDARD_091_PRODUCTION_INVALID/);
  await assert.rejects(bootReviewedResumeStandard091(copied,{
    mode:'resume-owned-empty-store',ownedDirectory:'/never-opened/state',
    expectedStoreId:'a'.repeat(64),lifetime:new AbortController().signal,
  }),/KNOWLEDGE_STANDARD_091_PRODUCTION_INVALID/);
});
