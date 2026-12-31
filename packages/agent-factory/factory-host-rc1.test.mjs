/** Execute the pinned official RC1 request-finish contract against PAIR's
 * compiled Pi factory, not upstream's agent loop. No network, profile or real
 * model is opened. Requires an already-compiled exact RC1 stock workspace and
 * the separately verified factory npm inputs. */
import assert from 'node:assert/strict'
import test from 'node:test'
import {createHash} from 'node:crypto'
import {spawnSync} from 'node:child_process'
import {mkdtemp,mkdir,readFile,realpath,rm,symlink,writeFile} from 'node:fs/promises'
import {tmpdir} from 'node:os'
import {dirname,join} from 'node:path'
import {fileURLToPath} from 'node:url'
import {stripVTControlCharacters} from 'node:util'
const here=fileURLToPath(new URL('./',import.meta.url));
const qa=process.env.PAIR_FACTORY_TEST_UPSTREAM;
const sha=b=>createHash('sha256').update(b).digest('hex');
const json=async p=>JSON.parse(await readFile(p,'utf8'));
const pinned={
 'request-finish.spec.ts':'1ec743506195772361711fa548d5a7029b649daf538bc0e0ae95dc2fac378222',
 'mock-adapter.ts':'080b2e26953d8e6d4b8d8d965a83b0acc96d37203df8f6f0dc39fd606dee8167',
};
async function link(path,destination){await mkdir(dirname(destination),{recursive:true});await symlink(await realpath(path),destination,process.platform==='win32'?'junction':'dir');}
function run(args,cwd){const r=spawnSync(process.execPath,args,{cwd,encoding:'utf8',timeout:120000,windowsHide:true,maxBuffer:4*1024*1024});assert.equal(r.status,0,`${r.stdout}\n${r.stderr}\n${r.error??''}`);return r.stdout;}

function assertRequestFinishReceipt(output){
 const summaries=stripVTControlCharacters(output).split(/\r?\n/).map(line=>line.trim()).filter(line=>/^Tests(?:\s|$)/.test(line));
 assert.equal(summaries.length,1,'expected exactly one Vitest Tests summary');
 assert.match(summaries[0],/^Tests\s+14 passed \(14\)$/);
}
test('request-finish receipt requires all 14 tests, with or without console styling',()=>{
 // Captured from Windows Actions job 161074536101, Vitest 4.1.11.
 const colored='\x1b[2m      Tests \x1b[22m \x1b[1m\x1b[32m14 passed\x1b[39m\x1b[22m\x1b[90m (14)\x1b[39m';
 assertRequestFinishReceipt(colored+'\n');
 assertRequestFinishReceipt('  Tests  14 passed (14)\r\n');
 for(const bad of ['', 'Tests 13 passed (13)', 'Tests 14 passed (15)', 'Tests 1 failed | 13 passed (14)',
  'Tests 14 passed (14) | 1 skipped', 'Tests 14 passed (14)\nTests 13 passed (13)']){
  assert.throws(()=>assertRequestFinishReceipt(bad),assert.AssertionError);
 }
});

test('actual RC1 request-finish/waterfall contract, real PAIR factory and local synthetic adapter', {skip:!qa}, async t=>{
 const u=await realpath(qa), pi=await realpath(process.env.PAIR_FACTORY_TEST_PI??join(here,'build-deps/pi'));
 const esbuild=await realpath(process.env.PAIR_FACTORY_TEST_ESBUILD??join(here,'build-deps/esbuild'));
 const manifest=await json(join(u,'package.json'));assert.equal(manifest.name,'@deepseek-ai/dsh-root');assert.equal(manifest.version,'0.4.0-rc.1');
 const root=await mkdtemp(join(await realpath(tmpdir()),'pair-factory-rc1-contract-'));t.after(()=>rm(root,{recursive:true,force:true}));
 const testRoot=join(root,'tests');await mkdir(testRoot);await writeFile(join(root,'package.json'),JSON.stringify({name:'pair-factory-rc1-fixture',private:true,type:'module'}));
 for(const [f,digest] of Object.entries(pinned)){
  const raw=await readFile(join(here,'../../vendor/dsh/packages/core/agent-loop/tests',f));assert.equal(sha(raw),digest);
  let code=raw.toString();if(f==='request-finish.spec.ts'){
   // The official helper's createTestAgent body calls the native registry,
   // but importing its package loads the old factory. Inline that exact
   // one-line helper so the stock engine is not even imported by this suite.
   const old="import { createTestAgent } from '@deepseek-ai/dsh-agent-loop-testkit'";
   const factory="import AgentLoop from '@deepseek-ai/dsh-agent-loop'";
   assert.equal(code.split(old).length,2);assert.equal(code.split(factory).length,2);
   code=code.replace(old,"async function createTestAgent(ctx, sessionId, agentOptions) { return (await ctx.agents.create({ sessionId, agentOptions, meta: {} })).agent }").replace(factory,"import AgentLoop from '@pair/agent-factory'");
  }
  await writeFile(join(testRoot,f),code);
 }
 await writeFile(join(testRoot,'factory-b1-lifecycle.spec.ts'),await readFile(join(here,'factory-b1-lifecycle.fixture.ts')));
 const stock=join(u,'packages/core/agent-loop/node_modules');
 // Original direct test imports plus B1's isolated JSONL persistence fixture.
 const names=['@deepseek-ai/dsh-tool-registry-native','@deepseek-ai/cordis','@deepseek-ai/dsh-agent','@deepseek-ai/dsh-session-projection','@deepseek-ai/dsh-llm','@deepseek-ai/dsh-session','@deepseek-ai/dsh-session-store','@deepseek-ai/dsh-session-data-persisted','@deepseek-ai/dsh-system-prompt','@deepseek-ai/dsh-tools','@deepseek-ai/dsh-brand','@deepseek-ai/dsh-session-persistence-jsonl'];
 for(const n of names){const p=await realpath(join(stock,n));const d=await json(join(p,'package.json'));assert.equal(d.name,n);assert.equal(d.version,n==='@deepseek-ai/cordis'?'4.3.0':'0.4.0-rc.1');await link(p,join(root,'node_modules',n));}
 for(const n of ['vitest','typescript'])await link(join(u,'node_modules',n),join(root,'node_modules',n));
 for(const variant of ['base','darwin'])await t.test(variant,async()=>{
  const factory=join(root,'factory-'+variant);run([join(here,'build-factory.mjs'),'--compiler-dir',esbuild,'--pi-dir',pi,'--out',factory,...variant==='darwin'?['--variant','mac-web-20261215']:[]],root);
  const spec=await json(join(factory,'package.json'));
  for(const [n,v] of Object.entries(spec.dependencies)){
   const p= n==='@earendil-works/pi-ai'?join(pi,'node_modules',n):n==='@deepseek-ai/schemastery'?join(u,'vendor/schemastery'):n==='zod'?join(u,'node_modules/zod'):join(stock,n);
   const resolved=await realpath(p), d=await json(join(resolved,'package.json'));assert.equal(d.name,n);assert.equal(d.version,v);await link(resolved,join(factory,'node_modules',n));
  }
  const entry=join(root,'node_modules/@pair/agent-factory');await link(factory,entry);
  try{
   const output=run([join(u,'node_modules/vitest/vitest.mjs'),'run','tests/request-finish.spec.ts','--maxWorkers=1'],root);assertRequestFinishReceipt(output);
   const lifecycle=run([join(u,'node_modules/vitest/vitest.mjs'),'run','tests/factory-b1-lifecycle.spec.ts','--maxWorkers=1'],root);
   const summaries=stripVTControlCharacters(lifecycle).split(/\r?\n/).map(line=>line.trim()).filter(line=>/^Tests(?:\s|$)/.test(line));
   assert.equal(summaries.length,1,'expected one B1 lifecycle summary');
   assert.match(summaries[0],/^Tests\s+3 passed \(3\)$/);
  }
  finally{await rm(entry,{recursive:false,force:true});}
 });
});
