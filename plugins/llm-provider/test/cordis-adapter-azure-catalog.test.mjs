import test from 'node:test';
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import {runInNewContext} from 'node:vm';

test('generated saved Azure catalog keeps positive known capacities and nonempty valid modalities only',async()=>{
  // The audited donor transformer embeds this self-contained function verbatim.
  // Test the same generated function without requiring the proprietary Mac fixture.
  const source=await readFile(new URL('../cordis-bundle/adapter/transform.mjs',import.meta.url),'utf8');
  const snippet=source.match(/function projectSavedAzureCatalog\(profile, configured\) \{[\s\S]*?\n\}(?=\nconst pairQwenKeyRef)/u)?.[0];
  assert.ok(snippet);
  const project=runInNewContext('('+snippet+')',Object.create(null));
  const actual=[{id:'known',name:'Known'},{id:'empty',name:'Empty'},{id:'invalid',name:'Invalid'},{id:'absent',name:'Absent'}];
  const rows=[{id:'known',contextWindow:1200,maxTokens:200,input:['text','image']},
    {id:'empty',input:[]},{id:'invalid',input:['unsupported'],maxTokens:0,contextWindow:-1},{id:'absent'},
    {id:'not-deployed',input:['text']}];
  assert.deepEqual(JSON.parse(JSON.stringify(project({piProvider:{getModels:()=>actual}},{models:rows}))),[
    {id:'known',name:'Known',contextWindow:1200,maxTokens:200,inputModalities:['text','image']},
    {id:'empty',name:'Empty'},{id:'invalid',name:'Invalid'},{id:'absent',name:'Absent'}
  ]);
});
