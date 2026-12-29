import assert from 'node:assert/strict';
import test from 'node:test';
import {readFile} from 'node:fs/promises';
import {join} from 'node:path';
import {pathToFileURL} from 'node:url';
import {catalogFor,verifyPiInputs,verifyProviderPiTarget} from './runtime.mjs';
import {patchCompat,verifyPatchedCompat} from './compat-patch.mjs';

test('provider Pi runtime receipt and immutable patch inputs are current',async()=>{
  await verifyPiInputs();
  assert.throws(()=>patchCompat(Buffer.from('modified upstream')),/pinned registry source/);
  assert.throws(()=>verifyPatchedCompat(Buffer.from('modified patched upstream')),/missing or modified/);
});

const staged=process.env.PAIR_PROVIDER_PI_TEST_TARGET??(process.env.PAIR_PROVIDER_TEST_UPSTREAM
  ? join(process.env.PAIR_PROVIDER_TEST_UPSTREAM,'.pair-source-deps','provider-pi-1.12.0','node_modules','@earendil-works','pi-ai') : undefined);
async function api(){
  const target=await verifyProviderPiTarget(staged);
  return import(pathToFileURL(join(target,'dist','api','openai-completions.js')));
}
const model=(provider,reasoning,compat={})=>({id:'fixture-model',name:'Fixture',provider,api:'openai-completions',
  baseUrl:'https://invalid.example/v1',input:['text'],reasoning,contextWindow:4096,maxTokens:512,
  cost:{input:0,output:0,cacheRead:0,cacheWrite:0},compat});
const user={role:'user',content:'fixture prompt',timestamp:1};
const tools=[{name:'fixture',description:'Synthetic no-op fixture',parameters:{type:'object',properties:{},additionalProperties:false}}];
function response(delta,finishReason){
  return 'data: '+JSON.stringify({id:'fixture',object:'chat.completion.chunk',created:1,model:'fixture-model',
    choices:[{index:0,delta,finish_reason:null}]})+'\n\ndata: '+JSON.stringify({id:'fixture',object:'chat.completion.chunk',
    created:1,model:'fixture-model',choices:[{index:0,delta:{},finish_reason:finishReason}]})+'\n\ndata: [DONE]\n\n';
}
async function toolRound({stream},selected,fields){
  const captured=[];
  const fetch=async(url,init)=>{
    assert.equal(String(url),'https://invalid.example/v1/chat/completions');
    captured.push(JSON.parse(init.body));
    const delta=captured.length===1?{tool_calls:[{index:0,id:'fixture_call',type:'function',
      function:{name:'fixture',arguments:'{}'},...fields.call}],...fields.delta}:{content:'fixture done'};
    return new Response(response(delta,captured.length===1?'tool_calls':'stop'),{headers:{'Content-Type':'text/event-stream'}});
  };
  const options={apiKey:'synthetic-key',fetch,maxTokens:64,cacheRetention:'none'};
  const first=await stream(selected,{messages:[user],tools},options).result();
  assert.equal(first.stopReason,'toolUse',first.errorMessage);
  const call=first.content.find(x=>x.type==='toolCall');assert.ok(call);
  const tool={role:'toolResult',toolCallId:call.id,toolName:call.name,content:[{type:'text',text:'synthetic result'}],isError:false,timestamp:2};
  const second=await stream(selected,{messages:[user,first,tool],tools},options).result();
  assert.equal(second.stopReason,'stop',second.errorMessage);
  assert.equal(captured.length,2);
  return {first,call,request:captured[1].messages.find(x=>x.role==='assistant')};
}

test('real patched Pi HTTP-compatible streaming preserves Gemini tool signatures on the next turn, no spurious signature otherwise',
  {skip:!staged},async()=>{
  const transport=await api();
  const token='synthetic-opaque-signature';
  const signed=await toolRound(transport,model('fixture-gemini',false),{call:{extra_content:{google:{thought_signature:token}}}});
  assert.equal(signed.call.thoughtSignature,token);
  assert.deepEqual(signed.request.tool_calls[0].extra_content,{google:{thought_signature:token}});
  const ordinary=await toolRound(transport,model('fixture-plain',false),{});
  assert.equal(ordinary.call.thoughtSignature,undefined);
  assert.equal(ordinary.request.tool_calls[0].extra_content,undefined);
});

// #12848 regression fixture only, never importing the pending PR.
test('approved Go thinking replay has exactly one reasoning alias; ordinary Bailian-compatible route remains intact',
  {skip:!staged},async()=>{
  const transport=await api();
  for(const [provider,requireReasoning] of [['opencode-go',true],['qwen-bailian',false]]){
    const selected=model(provider,true,{supportsReasoningEffort:false,requiresReasoningContentOnAssistantMessages:requireReasoning});
    const {request}=await toolRound(transport,selected,{delta:{reasoning:'synthetic reasoning'}});
    const aliases=['reasoning','reasoning_content','reasoning_text'].filter(key=>Object.hasOwn(request,key));
    assert.equal(aliases.length,1,provider);
    assert.equal(request[aliases[0]],'synthetic reasoning');
  }
});

test('upstream Qwen Token Plan switch is not a Bailian entitlement or added native route',
  {skip:!staged},async()=>{
  const root=await verifyProviderPiTarget(staged);
  const {getBuiltinModels}=await import(pathToFileURL(join(root,'dist','providers','all.js')));
  const {streamSimple}=await api();
  const m=getBuiltinModels('qwen-token-plan').find(row=>row.id==='qwen3.8-flash');
  assert.ok(m?.reasoning);
  const requests=[];
  for(const reasoning of ['off','low']){
    const result=await streamSimple({...m,baseUrl:'https://invalid.example/v1'},{messages:[user]},{
      apiKey:'synthetic-key',reasoning,maxTokens:64,cacheRetention:'none',
      fetch:async(url,init)=>{
        assert.equal(String(url),'https://invalid.example/v1/chat/completions');
        requests.push(JSON.parse(init.body));
        return new Response(response({content:'fixture done'},'stop'),{headers:{'Content-Type':'text/event-stream'}});
      },
    }).result();
    assert.equal(result.stopReason,'stop',result.errorMessage);
  }
  assert.deepEqual(requests.map(x=>x.enable_thinking),[false,true]);
  const metadata=await catalogFor(root);
  assert.deepEqual(Object.keys(metadata.catalogs),['github-copilot','opencode-go','azure','qwen-bailian']);
  assert.equal(Object.hasOwn(metadata.catalogs,'qwen-token-plan'),false);
});

// Retain the exact pending-upstream boundary as a visible diagnostic. #12848
// generalizes Go's normalization to arbitrary explicitly configured
// OpenAI-compatible routes. PAIR does not ship the unmerged patch.
test('upstream #12848 custom reasoning-alias compatibility fixture',
  {skip:!staged},async t=>{
  const selected=model('qwen-bailian',true,{supportsReasoningEffort:false,requiresReasoningContentOnAssistantMessages:true});
  const {request}=await toolRound(await api(),selected,{delta:{reasoning:'synthetic reasoning'}});
  const aliases=['reasoning','reasoning_content','reasoning_text'].filter(key=>Object.hasOwn(request,key));
  if(aliases.length!==1)t.todo('Upstream #12848 remains open; custom compatibility override requires separate verification');
  assert.equal(aliases.length,1);
});

// The independent RC1 host withheld these controls only because Pi 1.9
// could not honor them. Prove the exact 1.12 wire-conversion behavior
// before restoring the two stock RC1 controls. No provider or network call.
test('Pi 1.12 Google thinking format and function-call ID switches affect actual wire conversion',
  {skip:!staged},async()=>{
  const root=await verifyProviderPiTarget(staged);
  const {usesGoogleThinkingLevel,getDisabledGoogleThinkingConfig,requiresToolCallId,convertMessages}=await import(
    pathToFileURL(join(root,'dist','api','google-shared.js')));
  const {getBuiltinModels}=await import(pathToFileURL(join(root,'dist','providers','all.js')));
  const base=getBuiltinModels('google').find(m=>m.id.includes('gemini')&&m.reasoning);
  assert.ok(base);
  const {streamSimple}=await import(pathToFileURL(join(root,'dist','api','google-generative-ai.js')));
  // Actual Pi request builder, stopped before transport. No Google service call.
  for(const thinkingConfig of ['budget','level']){
    let payload,fetches=0;
    const result=await streamSimple({...base,baseUrl:'https://invalid.example/v1beta',
      compat:{thinkingConfig}}, {messages:[user]}, {apiKey:'synthetic-key',reasoning:'low',maxTokens:64,
      fetch:async()=>{fetches++;throw Error('Network forbidden');},
      onPayload(params){payload=params;throw Error('synthetic fixture stopped before dispatch');}
    }).result();
    assert.equal(result.stopReason,'error');
    assert.match(result.errorMessage,/synthetic fixture stopped before dispatch/);
    assert.equal(fetches,0);
    const config=payload.config.thinkingConfig;
    assert.equal(config.includeThoughts,true);
    if(thinkingConfig==='budget'){
      assert.equal(typeof config.thinkingBudget,'number');assert.equal(Object.hasOwn(config,'thinkingLevel'),false);
    }else{
      assert.equal(typeof config.thinkingLevel,'string');assert.equal(Object.hasOwn(config,'thinkingBudget'),false);
    }
  }
  // Explicit setting overrides ID heuristic; test both values in both cases.
  for(const id of ['fixture-alias','gemini-3-flash']){
    const budget={...base,id,compat:{thinkingConfig:'budget'}};
    const level={...base,id,compat:{thinkingConfig:'level'}};
    assert.equal(usesGoogleThinkingLevel(budget),false);
    assert.equal(usesGoogleThinkingLevel(level),true);
    assert.deepEqual(getDisabledGoogleThinkingConfig(budget),{thinkingBudget:0});
  }
  const id='fixture-id';
  for(const include of [false,true]){
    const selected={...base,id,compat:{requiresToolCallId:include}};
    assert.equal(requiresToolCallId(selected),include);
    const assistant={role:'assistant',api:selected.api,provider:selected.provider,model:selected.id,
      content:[{type:'toolCall',id:'call_fixture',name:'fixture',arguments:{}}],
      usage:{input:1,output:1,cacheRead:0,cacheWrite:0,totalTokens:2,cost:{input:0,output:0,cacheRead:0,cacheWrite:0,total:0}},
      stopReason:'toolUse',timestamp:2};
    const tool={role:'toolResult',toolCallId:'call_fixture',toolName:'fixture',content:[{type:'text',text:'fixture'}],isError:false,timestamp:3};
    const contents=convertMessages(selected,{messages:[user,assistant,tool]});
    const call=contents.find(row=>row.role==='model').parts[0].functionCall;
    const result=contents.flatMap(row=>row.parts).find(part=>part.functionResponse).functionResponse;
    for(const wire of [call,result]){
      assert.equal(Object.hasOwn(wire,'id'),include);
      if(include)assert.equal(wire.id,'call_fixture');
    }
  }
});

const nativeRoot=process.env.PAIR_PROVIDER_TEST_UPSTREAM;
test('actual RC1 Cordis native Provider accepts 1.12 Google fields only on compatible protocol and keeps four configured routes',
  {skip:!staged||!nativeRoot},async()=>{
  const load=path=>import(pathToFileURL(join(nativeRoot,path)));
  const native=await load('node_modules/@pair/llm-provider/native-dsh.mjs');
  const {Context}=await load('vendor/cordis/lib/index.js');
  const {LlmRuntime}=await load('packages/llm/llm/lib/index.js');
  const ctx=new Context();ctx.plugin(LlmRuntime);
  ctx.provide('credentials',{resolve:async()=>({value:'synthetic-key'})});
  const p='qwen-bailian',model='fixture-google';
  // Existing explicitly configured custom wire protocol; no new provider
  // route or ambient credential inference. Non-network synthetic profile.
  const profile={api:'google-generative-ai',baseURL:'https://invalid.example/v1beta',
    models:[{id:model,compat:{thinkingConfig:'budget',requiresToolCallId:true}}]};
  const conf=native.Config({providers:{[p]:profile}}).providers.get()[p];
  assert.equal(conf.models[0].compat.thinkingConfig,'budget');
  assert.equal(conf.models[0].compat.requiresToolCallId,true);
  let scope;
  const fetch=globalThis.fetch;globalThis.fetch=async()=>{throw Error('Network forbidden in native profile fixture');};
  try {
    scope=ctx.plugin(native,{providers:{[p]:profile,'qwen-token-plan':{models:[{id:'fixture-not-registered'}]}}});
    await new Promise(resolve=>setImmediate(resolve));
    const llm=ctx.get('llm');
    const directory=llm.listConfigurableProviders();
    assert.deepEqual(directory.map(x=>x.provider).sort(),['azure','github-copilot','opencode-go','qwen-bailian']);
    assert.equal((await llm.listModels(p))[0].id,model);
    const resolved=await llm.prepareCall({provider:p,model});
    assert.equal(resolved.config.model,model);
    await assert.rejects(()=>llm.listModels('qwen-token-plan'));
    await scope.dispose();scope=undefined;
    // The same fields on the wrong wire protocol fail model lookup instead
    // of being silently ignored or permitting a fifth provider route.
    scope=ctx.plugin(native,{providers:{[p]:{...profile,api:'openai-completions'}}});
    await new Promise(resolve=>setImmediate(resolve));
    await assert.rejects(()=>llm.prepareCall({provider:p,model}),/compat|does not take/);
  }finally{globalThis.fetch=fetch;await scope?.dispose();}
});
