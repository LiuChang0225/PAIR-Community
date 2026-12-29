import test from 'node:test';import assert from 'node:assert/strict';import {readFileSync} from 'node:fs';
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
