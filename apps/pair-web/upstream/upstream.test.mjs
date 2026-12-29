import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { prepareUpstreamSource, registryNodeArgs, upstreamLock, verifyUpstreamInputs } from '../upstream.mjs';

const pinnedNode = process.versions.node === upstreamLock.node;
const fixture = async (t) => {
  const dir = await mkdtemp(join(tmpdir(),'pair-upstream-test-'));
  t.after(() => rm(dir,{recursive:true,force:true}));
  return dir;
};
test('pnpm bootstrap uses the pinned official tarball and lock integrity',async()=>{
  const manifest = JSON.parse(await readFile(new URL('../../../dependencies/pnpm-bootstrap/package.json',import.meta.url)));
  const lock = JSON.parse(await readFile(new URL('../../../dependencies/pnpm-bootstrap/package-lock.json',import.meta.url)));
  assert.equal(manifest.dependencies.pnpm,upstreamLock.pnpm);
  const tool = lock.packages['node_modules/pnpm'];
  assert.equal(tool.version,upstreamLock.pnpm);
  assert.equal(tool.resolved,'https://registry.npmjs.org/pnpm/-/pnpm-'+upstreamLock.pnpm+'.tgz');
  assert.match(tool.integrity,/^sha512-[a-z0-9+/]{86}==$/i);
});
test('does not treat a changed/workspace-shaped lock as pristine upstream',async t=>{
  const d = await fixture(t);
  await writeFile(join(d,'package.json'),JSON.stringify({name:'@deepseek-ai/dsh-root',version:upstreamLock.packageVersion,packageManager:'pnpm@'+upstreamLock.pnpm}));
  await writeFile(join(d,'pnpm-lock.yaml'),'wrong');
  await assert.rejects(verifyUpstreamInputs(d),/does not match/);
});
test('refuses to overwrite the PAIR repository', {skip:!pinnedNode},async t=>{
  const root=await fixture(t);
  await assert.rejects(prepareUpstreamSource({root,upstream:root}),/cannot replace/);
});
test('refuses to adopt unrelated directories; preserves data', {skip:!pinnedNode},async t=>{
  const upstream=await fixture(t), file=join(upstream,'important.txt');
  await writeFile(file,'keep');
  await assert.rejects(prepareUpstreamSource({root:tmpdir(),upstream}),/nonempty/);
  assert.equal(await readFile(file,'utf8'),'keep');
});

test('registry network connection adjustment is scoped to macOS Node processes',()=>{
  assert.deepEqual(registryNodeArgs('darwin'),['--dns-result-order=ipv4first','--network-family-autoselection-attempt-timeout=1000']);
  assert.deepEqual(registryNodeArgs('win32'),[]);
});

test('real vendored origin pins the exact upstream commit bytes, tree and required files', async()=>{
  const {verifyOriginObject}=await import('./vendor-source.mjs');
  const origin=JSON.parse(await readFile(new URL('../../../vendor/dsh-origin.json',import.meta.url)));
  const raw=verifyOriginObject(origin,upstreamLock);
  assert(raw.toString('utf8').startsWith('tree '+upstreamLock.tree+'\n'));
  for(const bad of [{tree:'1'.repeat(40)},{commit:'2'.repeat(40)},{entryCount:1},{commitObjectBase64:Buffer.from('forged').toString('base64')},{license:'README.md'}])
    assert.throws(()=>verifyOriginObject({...origin,...bad},upstreamLock));
});
test('does not trust a plausible receipt without a genuine independently rooted Git checkout',{skip:!pinnedNode},async t=>{
  const upstream=await fixture(t);
  await writeFile(join(upstream,'.pair-upstream-origin.json'),JSON.stringify({source:'vendored-git-tree',commit:upstreamLock.commit,tree:upstreamLock.tree,lock:upstreamLock.pnpmLockSha256}));
  await assert.rejects(prepareUpstreamSource({root:tmpdir(),upstream}),/Git rev-parse exited|Not the intended physical Git checkout/);
  await writeFile(join(upstream,'.pair-upstream-origin.json'),JSON.stringify({source:'git',commit:upstreamLock.commit,lock:upstreamLock.pnpmLockSha256}));
  await assert.rejects(prepareUpstreamSource({root:tmpdir(),upstream}),/old DSH source receipt/);
});
