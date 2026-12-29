import assert from 'node:assert/strict';
import {createHash} from 'node:crypto';
import {resolve} from 'node:path';
import {createRequire} from 'node:module';
import {pathToFileURL} from 'node:url';

const [file] = process.argv.slice(2);
if (!file) throw new Error('Expected a generated native-dsh.mjs entry');
const staged = pathToFileURL(resolve(file));
const require = createRequire(staged);
const load = name => import(pathToFileURL(require.resolve(name)));
const [{Context},{LlmRuntime},{AuthorizationService},{TypertRegistry},native] = await Promise.all([
  load('@deepseek-ai/cordis'),load('@deepseek-ai/dsh-llm'),load('@deepseek-ai/dsh-authorization'),load('@deepseek-ai/dsh-typert-registry'),import(staged),
]);
assert.equal(native.name,'llm-pi-ai');
const ctx = new Context();
ctx.plugin(LlmRuntime);
ctx.plugin(TypertRegistry);
let copilotRecord, azureRecord;
const tenantId='11111111-1111-4111-8111-111111111111';
const clientId='22222222-2222-4222-8222-222222222222';
const azureKey='token-'+createHash('sha256').update(JSON.stringify([tenantId,clientId,'https://cognitiveservices.azure.com/.default'])).digest('hex');
ctx.provide('credentials');
const goCredentialQueries=[];
ctx.set('credentials', {
  readRecord:async key=>String(key).includes(azureKey)?azureRecord:copilotRecord,
  resolve:async name=>{
    goCredentialQueries.push(name);
    return name==='OPENCODE_API_KEY'?{value:'go-fixture-token'}:name==='PAIR_TEST_QWEN_KEY'?{value:'bailian-fixture-token'}:undefined;
  },
});
ctx.plugin(AuthorizationService);
ctx.plugin(native,{providers:{anthropic:{},azure:{baseURL:'https://pair-fixture.openai.azure.com',azureSso:{tenantId,clientId},models:[{id:'fixture-deployment'}]},'github-copilot':{},'opencode-go':{apiKeyEnv:'OPENCODE_API_KEY',models:[{id:'deepseek-v4.1-flash'}]},'qwen-bailian':{apiKeyEnv:'PAIR_TEST_QWEN_KEY',models:[{id:'qwen-test'}]}}});
await new Promise(resolve => setImmediate(resolve));
assert.deepEqual(ctx.llm.listConfigurableProviders().map(row => row.provider),
  ['github-copilot','azure','qwen-bailian','opencode-go']);
const directory = ctx.llm.listConfigurableProviders();
assert.equal(directory.find(row => row.provider === 'qwen-bailian').defaultBaseURL,
  'https://dashscope.aliyuncs.com/compatible-mode/v1');
assert.deepEqual(ctx.llm.listProviders().map(row => row.id).sort(),['azure','github-copilot','opencode-go','qwen-bailian']);
assert.deepEqual(directory.find(row=>row.provider==='github-copilot').nativeAuth,{env:[],oauth:true});
const accounts=ctx.get('pairProviderAccounts');
assert.equal(accounts.typertRemote.namespace,'pairProviderAccounts');
assert.equal(ctx.typert.remotes.get('pairProviderAccounts/login').mode,'stream');
assert.ok(ctx.typert.remotes.get('pairProviderAccounts/status'));
const readAccount=provider=>accounts.status(provider,new AbortController().signal);
assert.deepEqual(await readAccount('github-copilot'),{authorized:false});
assert.deepEqual(await readAccount('azure'),{authorized:false});
const flows = ctx.authorization.list();
assert.equal(flows.length,2);
for (const flow of flows) assert.deepEqual(flow.methods.map(method=>method.id),['oauth']);
assert.deepEqual(await ctx.llm.listModels('github-copilot'),[]);
copilotRecord={kind:'api-key',key:'fixture'};
assert.deepEqual(await ctx.llm.listModels('github-copilot'),[]);
copilotRecord={kind:'grant',payload:{type:'oauth'}};
assert.ok((await ctx.llm.listModels('github-copilot')).length>0);
assert.deepEqual(await readAccount('github-copilot'),{authorized:true});
const fetchOriginal = globalThis.fetch;
const listingCalls = [];
globalThis.fetch = async (url, options) => {
  listingCalls.push({ url: String(url), authorization: options.headers.get('authorization') });
  return Response.json({data:[{id:'qwen-test'}]});
};
try {
  const {settingsNs} = directory.find(row => row.provider === 'qwen-bailian');
  const models = await ctx.llm.discoverModels(settingsNs, {provider:'qwen-bailian', apiKey:'test-key'});
  assert.equal(models[0]?.id,'qwen-test');
  assert.deepEqual(listingCalls,[{
    url:'https://dashscope.aliyuncs.com/compatible-mode/v1/models',authorization:'Bearer test-key',
  }]);
} finally {
  globalThis.fetch = fetchOriginal;
}
assert.deepEqual(await ctx.llm.listModels('azure'),[]);
azureRecord={kind:'grant',payload:{type:'azure-access-token',token:'fixture-bearer',expiresOnTimestamp:Date.now()+1_000_000}};
assert.equal((await ctx.llm.listModels('azure'))[0]?.id,'fixture-deployment');
assert.deepEqual(await readAccount('azure'),{authorized:true});
const azureCalls=[];
globalThis.fetch=async (input,init) => {
  const req=new Request(input,init);
  azureCalls.push({url:req.url,auth:req.headers.get('authorization'),apiKey:req.headers.get('api-key'),body:await req.json()});
  const item={id:'msg_fixture',type:'message',role:'assistant',content:[]};
  const response={id:'resp_fixture',status:'completed',output:[{...item,content:[{type:'output_text',text:'PAIR_AZURE_FIXTURE'}]}]};
  const events=[
    {type:'response.created',response:{...response,status:'in_progress',output:[]}},
    {type:'response.output_item.added',output_index:0,item},
    {type:'response.output_text.delta',output_index:0,content_index:0,item_id:item.id,delta:'PAIR_AZURE_'},
    {type:'response.output_text.delta',output_index:0,content_index:0,item_id:item.id,delta:'FIXTURE'},
    {type:'response.output_item.done',output_index:0,item:response.output[0]},
    {type:'response.completed',response},
  ];
  return new Response(events.map(event=>'event: '+event.type+'\ndata: '+JSON.stringify(event)+'\n\n').join(''),
    {headers:{'content-type':'text/event-stream'}});
};
try {
  const result=[];
  for await (const event of ctx.llm.stream({provider:'azure',model:'fixture-deployment',
    messages:[{role:'user',content:[{type:'text',text:'fixture'}]}]})) result.push(event);
  assert.equal(result.filter(event=>event.type==='text-delta').map(event=>event.text).join(''),'PAIR_AZURE_FIXTURE');
  assert.equal(azureCalls.length,1);
  const [{body,...transport}]=azureCalls;
  assert.deepEqual(transport,{url:'https://pair-fixture.openai.azure.com/openai/v1/responses',
    auth:'Bearer fixture-bearer',apiKey:null});
  assert.equal(body.model,'fixture-deployment');
  assert.equal(body.stream,true);
} finally { globalThis.fetch=fetchOriginal; }

const completionStream=(model,text)=>{
  const chunk=(delta,finish_reason=null)=>'data: '+JSON.stringify({
    id:'pair-fixture',object:'chat.completion.chunk',created:1,model,
    choices:[{index:0,delta,finish_reason}],
  })+'\n\n';
  return new Response(chunk({content:text})+chunk({},'stop')+'data: [DONE]\n\n',
    {headers:{'content-type':'text/event-stream'}});
};
const bailianCalls=[];
globalThis.fetch=async (input,init)=>{
  const request=new Request(input,init);
  bailianCalls.push({url:request.url,auth:request.headers.get('authorization'),model:(await request.json()).model});
  return completionStream('qwen-test','PAIR_BAILIAN_FIXTURE');
};
try {
  const result=[];
  for await (const event of ctx.llm.stream({provider:'qwen-bailian',model:'qwen-test',
    messages:[{role:'user',content:[{type:'text',text:'fixture'}]}]})) result.push(event);
  assert.equal(result.filter(event=>event.type==='text-delta').map(event=>event.text).join(''),'PAIR_BAILIAN_FIXTURE');
  assert.deepEqual(bailianCalls,[{url:'https://dashscope.aliyuncs.com/compatible-mode/v1/chat/completions',
    auth:'Bearer bailian-fixture-token',model:'qwen-test'}]);
} finally { globalThis.fetch=fetchOriginal; }

const goCalls=[];
globalThis.fetch=async (input,init)=>{
  const req=new Request(input,init);
  goCalls.push({url:req.url,auth:req.headers.get('authorization'),body:await req.json()});
  return completionStream('deepseek-v4.1-flash','PAIR_GO_FIXTURE');
};
try {
  const result=[];
  for await (const event of ctx.llm.stream({provider:'opencode-go',model:'deepseek-v4.1-flash',
    messages:[{role:'user',content:[{type:'text',text:'fixture'}]}]})) result.push(event);
  assert.equal(result.filter(event=>event.type==='text-delta').map(event=>event.text).join(''),'PAIR_GO_FIXTURE');
  assert.ok(goCredentialQueries.includes('OPENCODE_API_KEY'));
  assert.equal(goCalls.length,1);
  assert.equal(goCalls[0].url,'https://opencode.ai/inference/go/openai/v1/chat/completions');
  assert.equal(goCalls[0].auth,'Bearer go-fixture-token');
  assert.equal(goCalls[0].body.model,'deepseek-v4.1-flash');
} finally { globalThis.fetch=fetchOriginal; }
console.log('PASS: native four-route catalog, account guards, Bailian discovery, and Azure/Bailian/OpenCode Go fixture streams.');
