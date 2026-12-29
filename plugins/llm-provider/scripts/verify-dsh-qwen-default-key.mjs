// Exact generated native adapter; synthetic credential broker and fetch only.
import assert from 'node:assert/strict';
import {createRequire} from 'node:module';
import {resolve} from 'node:path';
import {pathToFileURL} from 'node:url';
const [file] = process.argv.slice(2);
if (!file) throw new Error('Expected prepared native adapter module path');
const staged = pathToFileURL(resolve(file));
const require = createRequire(staged);
const load = name => import(pathToFileURL(require.resolve(name)));
const [{Context},{LlmRuntime},native] = await Promise.all([
  load('@deepseek-ai/cordis'),load('@deepseek-ai/dsh-llm'),import(staged),
]);
const base = 'https://ws-fixture.cn-beijing.maas.aliyuncs.com/compatible-mode/v1';
const shared = 'https://dashscope.aliyuncs.com/compatible-mode/v1';
const qwenEnv = 'QWEN_BAILIAN_API_KEY';
const model = {id:'qwen-fixture'};
const credentialLookups = [];
const network = [];
const fetchOriginal = globalThis.fetch;
globalThis.fetch = async (input, init) => {
  const req = new Request(input,init);
  network.push({url:req.url,authorization:req.headers.get('authorization')});
  if (req.method==='GET') {
    const url=new URL(req.url);
    assert.equal(url.pathname,'/api/v1/models');assert.equal(url.searchParams.get('page_no'),'1');
    return Response.json({success:true,output:{total:1,page_no:1,page_size:20,models:[{model:model.id,name:model.id,
      capabilities:['TG'],inference_metadata:{request_modality:['Text'],response_modality:['Text']},model_info:{context_window:10000,max_output_tokens:1000}}]}});
  }
  const chunk = (delta,finish_reason=null) => 'data: '+JSON.stringify({
    id:'pair-fixture',object:'chat.completion.chunk',created:1,model:model.id,
    choices:[{index:0,delta,finish_reason}],
  })+'\n\n';
  return new Response(chunk({content:'fixture reply'})+chunk({},'stop')+'data: [DONE]\n\n',
    {headers:{'content-type':'text/event-stream'}});
};

async function fixture(profile, body) {
  credentialLookups.length = 0; network.length = 0;
  const ctx = new Context();
  ctx.plugin(LlmRuntime);
  ctx.provide('credentials');
  ctx.set('credentials',{resolve:async name=>{
    credentialLookups.push(name);
    return name===qwenEnv?{value:'qwen-synthetic-ambient'}:name==='EXPLICIT_TEST_KEY'?{value:'qwen-synthetic-explicit'}:undefined;
  }});
  const scope = ctx.plugin(native,{providers:{'qwen-bailian':{models:[model],...profile}}});
  try {
    await new Promise(resolve=>setImmediate(resolve));
    const row = ctx.llm.listConfigurableProviders().find(entry=>entry.provider==='qwen-bailian');
    const models = () => ctx.llm.listModels('qwen-bailian');
    const discover = request => ctx.llm.discoverModels(row.settingsNs,{provider:'qwen-bailian',...request});
    const send = async () => {
      const stream = await Array.fromAsync(ctx.llm.stream({provider:'qwen-bailian',model:model.id,
        messages:[{role:'user',content:[{type:'text',text:'fixture'}]}]}));
      assert.equal(stream.filter(event=>event.type==='text-delta').map(event=>event.text).join(''),'fixture reply');
    };
    await body({row,models,send,discover});
  } finally {scope.dispose();}
}

try {
  for (const url of [base,shared]) await fixture({baseURL:url},async ({row,models,discover,send})=>{
    assert.deepEqual(row.nativeAuth,{env:[qwenEnv],oauth:false});
    assert.equal((await models())[0]?.id,model.id);
    if(url===base) assert.equal((await discover({}))[0].id,model.id);
    else await assert.rejects(discover({}),/PAIR_DISCOVERY_WORKSPACE_REQUIRED/);
    await send();
    assert.ok(credentialLookups.length>0);
    assert.ok(credentialLookups.every(ref=>ref===qwenEnv));
    assert.deepEqual(network,[
      ...url===base?[{url:new URL('/api/v1/models?page_no=1&page_size=20&capabilities=TG&capabilities=Reasoning&capabilities=VU&supports=inference',url).toString(),authorization:'Bearer qwen-synthetic-ambient'}]:[],
      {url:url+'/chat/completions',authorization:'Bearer qwen-synthetic-ambient'},
    ]);
  });
  await fixture({baseURL:base,apiKeyEnv:'EXPLICIT_TEST_KEY'},async ({send,discover})=>{
    await discover({baseURL:base+'/'}); await send();
    assert.ok(credentialLookups.length>0);
    assert.ok(credentialLookups.every(ref=>ref==='EXPLICIT_TEST_KEY'));
    assert.ok(network.every(call=>call.authorization==='Bearer qwen-synthetic-explicit'));
  });
  await fixture({baseURL:base,apiKeyEnv:'UNSET_ACCOUNT_KEY'},async ({discover})=>{
    await assert.rejects(discover({}),/UNSET_ACCOUNT_KEY/);
    assert.deepEqual(credentialLookups,['UNSET_ACCOUNT_KEY']);
    assert.deepEqual(network,[]);
  });
  for (const url of ['https://wrong.example/compatible-mode/v1','https://dashscope.aliyuncs.com.evil.example/compatible-mode/v1',
    'http://dashscope.aliyuncs.com/compatible-mode/v1','https://dashscope.aliyuncs.com:444/compatible-mode/v1'])
    await fixture({baseURL:url},async ({row,discover})=>{
      assert.equal(row.nativeAuth,undefined);
      await assert.rejects(discover({}),/PAIR_DISCOVERY_SCOPE/); assert.deepEqual(credentialLookups,[]);
      assert.deepEqual(network,[]);
    });
  await fixture({baseURL:base},async ({discover})=>{
    await assert.rejects(discover({baseURL:'https://other-fixture.cn-beijing.maas.aliyuncs.com/compatible-mode/v1'}),/PAIR_DISCOVERY_CREDENTIAL_REQUIRED/);
    await assert.rejects(discover({baseURL:'https://wrong.example/compatible-mode/v1'}),/PAIR_DISCOVERY_SCOPE/);
    assert.deepEqual(credentialLookups,[]);
    assert.deepEqual(network,[]);
  });
  await fixture({baseURL:base,headers:{Authorization:'Bearer configured-header'}},async ({row,discover})=>{
    assert.equal(row.nativeAuth,undefined);
    await assert.rejects(discover({}),/PAIR_DISCOVERY_CREDENTIAL_REQUIRED/);
    assert.deepEqual(credentialLookups,[]);
    assert.deepEqual(network,[]);
  });
  console.log('PASS: Qwen native directory, workspace/default requests, explicit/missing ref, and endpoint isolation');
} finally { globalThis.fetch = fetchOriginal; }
