import test from 'node:test';
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import {createHash} from 'node:crypto';
import {join} from 'node:path';
import {canonicalNativeDelta,canonicalLock,renderCanonicalProvider} from './canonical-runtime.mjs';
const sha=b=>createHash('sha256').update(b).digest('hex');
const file=name=>readFile(new URL(name,import.meta.url));
test('canonical bundle mode distinct from standalone/addon names; no automatic row activation',async()=>{
 const pkg=JSON.parse(await file('canonical-package.json'));
 assert.equal(pkg.name,'@pair/llm-provider-canonical');
 assert.equal(pkg.version,'0.4.0-community.1');
 assert.deepEqual(pkg.dsh.bundle,{patch:'./cordis.patch.yml'});
 assert.match((await file('canonical-cordis.patch.yml')).toString(),/^#.*\n\[\]\n$/);
 assert.equal(pkg.exports['./native-dsh'],'./native-dsh.mjs');
 assert.equal(pkg.exports['./addon'],undefined);
 assert.deepEqual(pkg.bundledDependencies,['@earendil-works/pi-ai','@azure/identity']);
 assert(pkg.peerDependencies['@deepseek-ai/dsh-llm']);
 assert.equal(pkg.dependencies['@deepseek-ai/dsh-llm'],undefined);
 assert.equal(sha(await file('canonical-package.json')),canonicalLock.output['package.json']);
});
test('canonical adapter recipe refuses unknown RC2 source before applying deltas',()=>{
 assert.throws(()=>canonicalNativeDelta('not a reviewed RC2 adapter'),/mismatch/);
});
const sdk=process.env.PAIR_PROVIDER_TEST_UPSTREAM, provider=process.env.PAIR_CANONICAL_TEST_MONOREPO_PROVIDER;
test('compiled public pinned adapter plus Community monorepo sources reproduce all canonical files', {skip:!sdk||!provider},async()=>{
 const old=join(sdk,'node_modules/@pair/llm-provider');
 const names=['package.json','native-dsh.mjs','dsh-provider-signin.mjs','dsh-azure-native.mjs','qwen-asr.mjs','model-discovery.mjs','provider-connection-test.mjs','provider-account-remotes.mjs','provider-account-wire.mjs','azure-auth.mjs'];
 const legacy=Object.fromEntries(await Promise.all(names.map(async n=>[n,await readFile(join(old,n))])));
 const result=await renderCanonicalProvider({root:process.cwd(),upstream:sdk,legacy,monorepoProvider:provider});
 assert.deepEqual(Object.fromEntries(Object.entries(result).map(([name,b])=>[name,sha(b)])),canonicalLock.output);
 const native=result['native-dsh.mjs'].toString();assert.match(native,/const name = "llm-pi-ai"/);assert.match(native,/ctx\.provide\("pairQwenAsr"/);assert.match(native,/pairNativeAzureSetup/);
});
