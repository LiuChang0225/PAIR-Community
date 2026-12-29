import assert from 'node:assert/strict';
import { readFile, realpath } from 'node:fs/promises';
import { dirname, join } from 'node:path';
import test from 'node:test';
import { fileURLToPath } from 'node:url';
import { createModels } from '@earendil-works/pi-ai';

test('physical Pi-AI runtime has matching schema and telemetry dependencies', async () => {
  const entry = import.meta.resolve('@earendil-works/pi-ai');
  const pkg = JSON.parse(await readFile(join(dirname(fileURLToPath(entry)), '..', 'package.json')));
  assert.equal(pkg.version, '1.12.0');
  for (const name of ['@earendil-works/pi-schema','@earendil-works/pi-telemetry']) {
    assert.equal(pkg.dependencies[name], pkg.version);
    let cursor = dirname(await realpath(fileURLToPath(entry)));
    let physical;
    for (;;) {
      try { physical = JSON.parse(await readFile(join(cursor,'node_modules',name,'package.json')));break; }
      catch (error) { if(error.code!=='ENOENT')throw error; }
      const parent=dirname(cursor); if(parent===cursor)break;cursor=parent;
    }
    assert.equal(physical?.name,name);assert.equal(physical?.version,pkg.version);
  }
});

test('status and available-model reads do not refresh OAuth even when a credential appears after the first read', async () => {
  for (const operation of ['checkAuth', 'getAvailable']) {
    let reads = 0, refreshes = 0, modifications = 0, resolves = 0;
    const stale = {type:'oauth',access:'synthetic-expired',refresh:'synthetic-fixture',expires:0};
    const model = {id:'fixture-model',name:'fixture model',provider:'fixture',api:'openai-completions',baseUrl:'https://invalid.example/v1',input:['text'],reasoning:false,contextWindow:4096,maxTokens:512,cost:{input:0,output:0,cacheRead:0,cacheWrite:0}};
    const models = createModels({credentials:{
      read:async()=>++reads===1?undefined:stale,
      list:async()=>[],
      modify:async()=>{modifications++; throw Error('status cannot write credentials');},
      delete:async()=>{throw Error('status cannot delete credentials');},
    }});
    models.setProvider({
      id:'fixture',name:'Fixture',auth:{
        apiKey:{name:'fixture key',resolve:async({credential})=>{resolves++; assert.equal(credential,undefined);return {auth:{apiKey:'synthetic-key'},source:'fixture'};}},
        oauth:{name:'fixture sign-in',refresh:async()=>{refreshes++;throw Error('status cannot refresh');},login:async()=>{throw Error('not a sign-in');}},
      },
      getModels:()=>[model],
      stream(){throw Error('status cannot start inference');},streamSimple(){throw Error('status cannot start inference');},
    });
    const result = await models[operation]('fixture');
    assert.deepEqual(result,operation==='checkAuth'?{source:'fixture',type:'api_key'}:[model]);
    assert.equal(reads,1);assert.equal(resolves,1);assert.equal(refreshes,0);assert.equal(modifications,0);
  }
});
