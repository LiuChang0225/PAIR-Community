import test from 'node:test';import assert from 'node:assert/strict';import {readFileSync} from 'node:fs';import {createHash} from 'node:crypto';
const read=f=>readFileSync(new URL(f,import.meta.url),'utf8');
test('ordinary local installation only declares a distinct addon and a distinct Settings component',()=>{
 const manifest=JSON.parse(read('../cordis-bundle/package.json')),patch=read('../cordis-bundle/cordis.patch.yml');
 assert.equal(manifest.dsh.bundle.patch,'./cordis.patch.yml');assert.equal(manifest.exports['./addon'],'./adapter/addon.mjs');
 assert.deepEqual([...patch.matchAll(/^\s+- id: (.+)$/gm)].map(x=>x[1]),['pair-provider-routes','pair-provider-studio']);
 assert(!patch.includes('disabled:'));assert(!Object.keys(manifest.exports).some(x=>/activate-|pair-adapter/.test(x)));
});
test('settings RPC and card are isolated from original model settings/credentials',()=>{
 const host=read('../cordis-bundle/host/plugin.ts'),ui=read('../cordis-bundle/client/mount.jsx');
 assert.match(host,/const namespace='pair-provider-routes'/);assert.match(host,/settings\.mutate\(namespace,ops,revision\)/);assert.match(host,/get\('pairIndependentProviderAccounts'/);assert(!host.includes("get('pairProviderAccounts'"));assert(!host.includes("'llm-pi-ai'"));
 assert.match(ui,/key:'pair-provider-routes'/);assert(!ui.includes("key:'llm-pi-ai'"));assert.match(ui,/scope\.remote\.credentials\.set\(keyRefs\[id\],value\)/);
});

test('the server registers the explicit compiled contract; argument names cannot depend on Function.toString()',()=>{
 const host=read('../cordis-bundle/host/plugin.ts'),wire=read('../cordis-bundle/host/wire.mjs');
 assert.match(host,/typert\.register\(\{package:wire\.package,face:'host'/);assert.match(host,/invocations:wire\.descriptors/);
 assert.match(wire,/confirm.*\[\['account',account\]\]/);assert.match(wire,/resources.*\[\['binding',binding\]\]/);
});

test('addon waits for native Models child slots, not a concrete Models package owner',()=>{
 const manifest=JSON.parse(read('../cordis-bundle/package.json')),ui=read('../cordis-bundle/client/mount.jsx');
 assert.deepEqual(manifest.dsh.client.inject,['@deepseek-ai/dsh-api-remotes','@deepseek-ai/dsh-client-locale','@deepseek-ai/dsh-client-ui-react','@deepseek-ai/dsh-client-ui-slots','@deepseek-ai/dsh-client-ui-settings']);
 for(const slot of ['settings.models.footer','settings.models.provider-card'])assert(ui.includes("scope.slots.inject('"+slot+"',()=>scope.slots.register({name:'"+slot+"'"));
 assert(!ui.includes('settings.section'));assert(!ui.includes('settings.onboarding'));assert(!ui.includes('credentialOnboarding'));
});

test('addon direct source build pins both maintained shared auth and diagnostic replacements',()=>{
 const lock=JSON.parse(read('../cordis-bundle/adapter/shared-source-overrides.lock.json')),builder=read('../scripts/build-cordis-adapter.mjs');
 assert.equal(lock.schema,1);assert.match(lock.sourceRevision,/^[a-f0-9]{40}$/);assert.deepEqual(Object.keys(lock.files).sort(),['dsh-azure-native.mjs','provider-connection-test.mjs']);
 for(const [name,row] of Object.entries(lock.files)){assert.equal(row.source,'src/'+name);const bytes=readFileSync(new URL('../'+row.source,import.meta.url));assert.equal(createHash('sha256').update(bytes).digest('hex'),row.sha256)}
 assert.match(builder,/BUNDLE_ADAPTER_UNREVIEWED_SOURCE_OVERRIDE/);assert.match(builder,/sharedAzureSetup:shared,sourceOverrides,files:/);
 const packageBuilder=read('../scripts/build-cordis-bundle.mjs');assert.match(packageBuilder,/BUNDLE_BUILD_INPUT_OUTSIDE_APPROVED_ROOTS/);assert.match(packageBuilder,/source-build-receipt\.json/);
});
