import assert from 'node:assert/strict';
import test from 'node:test';
import {startProviderHttpServer} from '@pair/llm-provider/http';
import {createProviderService} from '@pair/llm-provider';
import {createBeijingBailianAdapter} from '@pair/llm-provider/bailian';
import {createOpenCodeGoAdapter} from '@pair/llm-provider/opencode-go';
import {createAzureOpenAIAdapter} from '@pair/llm-provider/azure-openai';

const image = 'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+aU1QAAAAASUVORK5CYII=';
const tools = [{type:'function',function:{name:'lookup',description:'Look up a fixture',parameters:{type:'object',properties:{key:{type:'string'}}}}}];
const messages = [{role:'system',content:'system fixture'},{role:'user',content:'older question'},
  {role:'assistant',content:'older answer'},{role:'user',content:[{type:'text',text:'look at this'}, {type:'image_url',image_url:{url:image,detail:'auto'}}]}];
const textReply = {id:'chunk-fixture',object:'chat.completion.chunk',created:1,model:'fixture',
  choices:[{index:0,delta:{content:'answer'},finish_reason:null}]};
const toolReply = {...textReply,choices:[{index:0,delta:{tool_calls:[{index:0,id:'call_next',type:'function',
  function:{name:'lookup',arguments:'{"key":"fixture"}'}}]},finish_reason:'tool_calls'}]};
const sse = chunks => new Response(chunks.map(x=>'data: '+JSON.stringify(x)+'\n\n').join('')+'data: [DONE]\n\n',
  {headers:{'Content-Type':'text/event-stream'}});
const finished = {...textReply,choices:[{index:0,delta:{},finish_reason:'stop'}]};
const key = async ()=>'fixture-key';
const bailian = (transport,enabled=true) => createBeijingBailianAdapter({getApiKey:key,
  models:[{id:'qwen-fixture',contextWindow:8192,maxTokens:200,images:enabled,tools:enabled}],transport});
const go = transport => createOpenCodeGoAdapter({getApiKey:key,sessionNamespace:'local-fixture',
  userAgent:'PAIR/0.3',images:true,tools:true,transport});
async function host(t,adapters) {
  const server = await startProviderHttpServer({ authenticate: ({token})=>token==='fixture-client'?{subject:'fixture'}:null,
    authorize: ({platform})=>adapters[platform] });
  t.after(()=>server.close());
  return (body,headers={})=>fetch(server.origin+'/v1/chat/completions',{method:'POST',
    headers:{'content-type':'application/json',authorization:'Bearer fixture-client',...headers},body:JSON.stringify(body)});
}
const data = async response => {
  assert.equal(response.status,200);
  const frames=(await response.text()).split('\n').filter(s=>s.startsWith('data: ')).map(s=>s.slice(6));
  assert.equal(frames.pop(),'[DONE]');
  return frames.map(JSON.parse);
};
test('Bailian and Go carry conversation, image and tools through Pi-AI; caller supplies the tool result', async t=>{
  for (const [platform,model,adapter] of [['qwen-bailian','qwen-fixture',bailian],['opencode-go','deepseek-v4.1-flash',go]]) {
    const calls=[];
    const post=await host(t,{[platform]:adapter((_url,init)=>{
      calls.push({payload:JSON.parse(init.body),headers:new Headers(init.headers)});
      return sse(calls.length===1?[toolReply]:[textReply,finished]);
    })});
    const first=await data(await post({model:platform+'/'+model,messages,tools,stream:true,max_completion_tokens:37}));
    assert.equal(first[0].choices[0].delta.role,'assistant');
    const c=first[1].choices[0].delta.tool_calls[0];
    assert.deepEqual(c,{index:0,id:'call_next',type:'function',function:{name:'lookup',arguments:'{"key":"fixture"}'}});
    assert.equal(first.at(-1).choices[0].finish_reason,'tool_calls');
    assert.equal(calls.length,1,'Provider must not execute a tool or run a second turn');
    assert.equal(calls[0].payload.max_completion_tokens ?? calls[0].payload.max_tokens,37);
    assert.ok(calls[0].payload.messages.some(m=>m.role==='assistant'&&m.content==='older answer'));
    assert.match(JSON.stringify(calls[0].payload.messages),/image_url/);
    assert.equal(calls[0].payload.tools[0].function.name,'lookup');
    if(platform==='opencode-go') assert.match(calls[0].headers.get('x-opencode-session'),/^pair-[a-f0-9]{64}$/);
    const followup=await data(await post({model:platform+'/'+model,stream:true,tools,messages:[...messages,
      {role:'assistant',content:null,tool_calls:[{id:c.id,type:c.type,function:c.function}]},
      {role:'tool',tool_call_id:c.id,content:'value from caller'}]}));
    assert.equal(followup[1].choices[0].delta.content,'answer');
    assert.equal(calls[1].payload.messages.at(-1).tool_call_id,c.id);
  }
});

test('Azure translates the shared input into Responses while preserving bearer isolation', async()=>{
  const tid='12345678-abcd-4000-9000-0123456789ab', root='https://fixture.openai.azure.com/openai/v1';
  const deployment={id:'azure-fixture',contextWindow:8192,maxTokens:200,images:true,tools:true};
  let sent;
  const t=(type,rest)=>'event: '+type+'\ndata: '+JSON.stringify({type,...rest})+'\n\n';
  const message={type:'message',id:'msg_fixture',role:'assistant',status:'completed',content:[{type:'output_text',text:'ok',annotations:[]}]};
  const adapter=createAzureOpenAIAdapter({tenantId:tid,baseUrl:root,deployment,
    identity:{tenantId:tid,credential:{getToken:async()=>({token:'fixture.token',expiresOnTimestamp:Date.now()+10000})}},
    transport:(url,init)=>{
      assert.equal(url,root+'/responses'); assert.equal(init.headers.Authorization,'Bearer fixture.token');
      assert.equal(init.redirect,'error'); sent=JSON.parse(init.body);
      return new Response(t('response.created',{response:{id:'fixture_response'}})+
        t('response.output_item.added',{output_index:0,item:{...message,status:'in_progress',content:[]}})+
        t('response.output_text.delta',{output_index:0,item_id:message.id,content_index:0,delta:'ok'})+
        t('response.output_item.done',{output_index:0,item:message})+
        t('response.completed',{response:{id:'fixture_response',status:'completed',output:[message]}}),
        {headers:{'Content-Type':'text/event-stream'}});
    }});
  const service=createProviderService({'azure-openai':adapter});
  const events=await Array.fromAsync(service.streamChat({model:'azure-openai/azure-fixture',stream:true,messages,tools}));
  assert.deepEqual(events,[{type:'text-delta',text:'ok'},{type:'done',reason:'stop'}]);
  assert.equal(sent.store,false); assert.equal(sent.previous_response_id,undefined);
  assert.match(JSON.stringify(sent.input),/input_image/);
  assert.match(JSON.stringify(sent.input),/older answer/);
  assert.equal(sent.tools[0].name,'lookup');
});

test('disabled modalities, invalid history and remote URLs never get sent upstream',async t=>{
  const post=await host(t,{'qwen-bailian':bailian(()=>assert.fail('must not infer'),false),
    'github-copilot':{status:()=>assert.fail('structured route must not open SDK'),listModels:()=>[]}});
  const base={model:'qwen-bailian/qwen-fixture',messages,stream:true,tools};
  assert.equal((await post(base)).status,422);
  assert.equal((await post({...base,max_completion_tokens:20,max_tokens:10})).status,400);
  assert.equal((await post({...base,max_completion_tokens:0})).status,400);
  assert.equal((await post({...base,messages:[{role:'user',content:[{type:'image_url',image_url:{url:image,detail:'high'}}]}]})).status,400);
  assert.equal((await post({...base,messages:[{role:'user',content:[{type:'image_url',image_url:{url:'https://example.com/a.png'}}]}]})).status,400);
  assert.equal((await post({...base,messages:[{role:'user',content:'x'},{role:'tool',tool_call_id:'unknown',content:'x'}]})).status,400);
  assert.equal((await post({...base,model:'github-copilot/native-model'})).status,422);
  assert.equal((await post(base,{authorization:'Bearer unauthorized'})).status,401);
});

test('structured HTTP admits more than 64 KiB without changing the legacy text limit', async t=>{
  const adapter=bailian((_url,init)=>{
    const sent = JSON.parse(init.body).messages.at(-1).content;
    assert.ok((typeof sent==='string'?sent:sent.map(part=>part.text).join('')).length>65536);
    return sse([textReply,finished]);
  });
  const post=await host(t,{'qwen-bailian':adapter});
  const text='x'.repeat(70000);
  await data(await post({model:'qwen-bailian/qwen-fixture',stream:true,messages:[{role:'user',content:text}]}));
  const server=await startProviderHttpServer({authenticate:()=>({subject:'fixture'}),authorize:()=>adapter});
  t.after(()=>server.close());
  const old=await fetch(server.origin+'/v1/text/stream',{method:'POST',headers:{authorization:'Bearer fixture-client',
    'content-type':'application/json'},body:JSON.stringify({platform:'qwen-bailian',model:'qwen-fixture',text})});
  assert.equal(old.status,413);
});
