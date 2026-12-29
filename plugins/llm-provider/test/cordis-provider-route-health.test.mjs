import test from 'node:test';import assert from 'node:assert/strict';import {routeRows,assertSavedModel} from '../cordis-bundle/host/routes.mjs';
test('deep provider views expose four saved routes not implied/verified authorizations; return no credentials',()=>{
 const p={azure:{apiKeyEnv:'SECRET_REF',headers:{'X-Client':'hidden'},baseURL:'https://custom.example/path?secret=query',models:[{id:'alias',headers:{a:'b'}}]},'qwen-bailian':{baseURL:'https://a:b@private.example'}},r=routeRows(p,false);
 assert.equal(r.length,4);assert(r.every(x=>!x.available));assert.deepEqual(r.find(x=>x.id==='azure'),{id:'azure',label:'Azure OpenAI',configured:true,available:false,auth:'key',endpoint:'https://custom.example',models:['alias']});
 assert(!JSON.stringify(r).match(/SECRET_REF|hidden|secret=query|private\.example/));assert(!r[0].configured);
 assert.throws(()=>assertSavedModel(p,'azure','unsigned'),/SAVE_FIRST/);assert.doesNotThrow(()=>assertSavedModel(p,'azure','alias'));
});
