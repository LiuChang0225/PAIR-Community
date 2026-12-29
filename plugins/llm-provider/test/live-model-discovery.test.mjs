import test from 'node:test';
import assert from 'node:assert/strict';
const module = () => import('../src/model-discovery.mjs');
const go=(id, type='chat', api='chat-completions', base='https://opencode.ai/inference/go/openai/v1')=>({id,name:id,type,family:'fixture',api:{[api]:{base_url:base}},modalities:{input:['text','image/png'],output:['text']},limit:{context:180000,output:16000},capabilities:{tools:{supported:true}}});
test('Go fresh public and authenticated directory, excludes nonchat and unsafe routes, preserves metadata',async()=>{
 const {discoverGoModels,projectDshModels}=await module();const calls=[];
 const transport=async(url,init)=>{calls.push([url,init]);return Response.json({data:[go('known'),go('fresh'),go('embedding','embedding'),go('bad','chat','chat-completions','https://evil.example'),go('other','chat','messages','https://opencode.ai/inference/go/anthropic/v1')]})};
 const publicList=await discoverGoModels({transport});
 assert.equal(publicList.scope,'public-catalog');assert.deepEqual(publicList.models.map(x=>x.id),['known','fresh','other']);
 assert.equal(publicList.models[0].family,'fixture');assert.equal(publicList.models[0].api,'openai-completions');assert.deepEqual(publicList.models[0].inputModalities,['text','image']);
 assert.ok(publicList.fetchedAt);assert.equal(calls[0][0],'https://opencode.ai/inference/go/v1/models');assert.equal(calls[0][1].headers.authorization,undefined);assert.equal(calls[0][1].redirect,'error');
 const auth=await discoverGoModels({transport,getApiKey:async()=> 'synthetic_key'});
 assert.equal(auth.scope,'workspace-catalog');assert.equal(auth.entitlement,'not-checked');assert.equal(calls[1][1].headers.authorization,'Bearer synthetic_key');
 const known=new Map([['known',{api:'openai-completions',baseUrl:'https://opencode.ai/inference/go/openai/v1'}]]);
 assert.deepEqual(projectDshModels(auth,{provider:'opencode-go',known}).models.map(x=>x.id),['known']);
 assert.equal(projectDshModels(auth,{provider:'opencode-go',known}).unsupported.length,2);
 assert.deepEqual(projectDshModels(auth,{provider:'opencode-go',known,api:'openai-completions',baseURL:'https://opencode.ai/inference/go/openai/v1'}).models.map(x=>x.id),['known','fresh']);
});
test('Qwen official same workspace native pagination, text output only and no cross-origin or ambient fallback',async()=>{
 const {discoverQwenModels}=await module();const url='https://ws-fixture.cn-beijing.maas.aliyuncs.com/compatible-mode/v1';const calls=[];
 const row=(model,capabilities=['TG'],response_modality=['Text'])=>({model,name:model,capabilities,provider:'qwen',features:['function-calling'],inference_metadata:{request_modality:['Text','Image'],response_modality},model_info:{context_window:100000,max_output_tokens:8000}});
 const transport=async(url,init)=>{calls.push([new URL(url),init]);const page=calls.length;return Response.json({success:true,output:{total:3,page_no:page,page_size:2,models:page===1?[row('qwen-chat'),row('qwen-asr',['ASR'])]:[row('qwen-second')]}})};
 const actual=await discoverQwenModels({baseURL:url,storedBaseURL:url,getApiKey:async()=> 'synthetic',transport,pageSize:2});
 assert.equal(actual.scope,'authenticated-workspace');assert.deepEqual(actual.models.map(x=>x.id),['qwen-chat','qwen-second']);
 assert.equal(calls.length,2);
 assert.equal(calls[1][0].pathname,'/api/v1/models');assert.equal(calls[1][0].searchParams.get('page_no'),'2');
 assert.equal(calls[0][1].headers.authorization,'Bearer synthetic');
 let reads=0;const bad={baseURL:'https://other.cn-beijing.maas.aliyuncs.com/compatible-mode/v1',storedBaseURL:url,getApiKey:async()=>{reads++;return 'synthetic'},transport};
 await assert.rejects(discoverQwenModels(bad),/PAIR_DISCOVERY_CREDENTIAL_REQUIRED/);assert.equal(reads,0);assert.equal(calls.length,2);
 await assert.rejects(discoverQwenModels({...bad,baseURL:'https://evil.example/compatible-mode/v1',apiKey:'synthetic'}),/PAIR_DISCOVERY_SCOPE/);
});
test('errors never masquerade as original static list, malformed responses fail closed',async()=>{
 const {discoverGoModels,discoverQwenModels}=await module();
 await assert.rejects(discoverGoModels({getApiKey:async()=> 'synthetic',transport:async()=>new Response('',{status:403})}),/PAIR_DISCOVERY_HTTP_403/);
 await assert.rejects(discoverGoModels({transport:async()=>Response.json({data:[{id:'unknown'}]})}),/PAIR_DISCOVERY_METADATA_REQUIRED/);
 await assert.rejects(discoverQwenModels({baseURL:'https://dashscope.aliyuncs.com/compatible-mode/v1',apiKey:'synthetic',transport:async()=>assert.fail('wrong endpoint')}),/PAIR_DISCOVERY_WORKSPACE_REQUIRED/);
});

test('Copilot requires the existing OAuth grant, refreshes under store lock and never falls back',async()=>{
 const {discoverCopilotModels}=await module();let writes=0,refresh=0;
 const saved={type:'oauth',access:'synthetic-old',refresh:'synthetic-refresh',expires:Date.now()+100000};
 const store={modify:async(id,fn)=>{assert.equal(id,'github-copilot');const result=await fn(saved);writes++;return result}};
 const oauth={refresh:async(credential,signal)=>{assert.equal(credential,saved);assert.ok(signal);refresh++;return {...credential,access:'synthetic-new',availableModelIds:['known','unknown']}}};
 const known=new Map([['known',{id:'known',name:'Known',api:'openai-completions',baseUrl:'https://api.individual.githubcopilot.com',input:['text'],contextWindow:1000,maxTokens:500}]]);
 const result=await discoverCopilotModels({store,oauth,known});
 assert.equal(result.scope,'authenticated-account');assert.deepEqual(result.models.map(x=>x.id),['known']);assert.deepEqual(result.unsupported,['unknown']);
 assert.equal(writes,1);assert.equal(refresh,1);assert.equal(JSON.stringify(result).includes('synthetic-'),false);
 await assert.rejects(discoverCopilotModels({store:{modify:async(_,fn)=>fn(undefined)},oauth,known}),/PAIR_DISCOVERY_SIGNIN_REQUIRED/);
 assert.equal(refresh,1);
 await assert.rejects(discoverCopilotModels({store,oauth,known,expectedHost:"enterprise.ghe.com"}),/PAIR_DISCOVERY_COPILOT_ACCOUNT_HOST_MISMATCH/);
 assert.equal(refresh,1);
});

test('DSH live composer isolates explicit discovery from automatic editor effect',async()=>{
 const {composeDshLiveDiscovery,composeDshLiveModelListEditor}=await import('../src/dsh-live-discovery.mjs');
 const native='async function discoverModels(request, storedProfile) { }\nfunction registration(){ return []; // Azure deployment names are entered explicitly; discovery does not forward a credential.\n return discoverModels({}); }';
 const out=composeDshLiveDiscovery(native,'0.2.3-alpha.4');
 assert.match(out,/discoverScopedGoModels\(\{request,stored:storedDiscoveryProfile/);
 assert.match(out,/credentialStoreFrom\(ctx\)/);assert.match(out,/Azure: deployment discovery needs/);
 const raw=native.replace('async function discoverModels','async function discoverModelsPairRaw');
 assert.match(composeDshLiveDiscovery(raw,'0.2.3-alpha.4'),/async function discoverModelsPairRaw\(request, storedProfile\) \{/);
 assert.throws(()=>composeDshLiveDiscovery('', '0.2.3-alpha.4'),/PAIR_DSH_LIVE_DISCOVERY_CHANGED/);
 const ui=[
    "import { useCallback, useEffect, useMemo, useState } from 'react'",
 '  const [failure, setFailure] = useState<string | undefined>(undefined)',
 '    if (catalogProvider === undefined) return',
    "  const [candidateQuery, setCandidateQuery] = useState('')",
 '  const inputDefaults = useMemo(() => new Map(catalog?.map(model => [model.id, model.inputModalities])), [catalog])',
    "      if (answer.kind === 'refused') {",
    '    } finally {\n      setBusy(false)\n    }',
 '    setBusy(true)\n    setFailure(undefined)',
 '      const found = answer.models',
 '  }, [catalogProvider, operations, probe, t])',
 "          {failure === undefined ? null : <p className={styles['error']}>{failure}</p>}",
 ].join('\n');
 const patched=composeDshLiveModelListEditor(ui,'0.2.3-alpha.4',{'github-copilot':[{id:'vision',inputModalities:['text','image']}]});
 assert.match(patched,/pairPinnedModelInputs.*vision/);
 assert.match(patched,/hints=new Map<string, readonly string\[\]>\(pairPinnedModelInputs.get\(probe.provider/);
 assert.match(patched,/if\(model.inputModalities!==undefined\)hints.set/);
 assert.match(patched,/setInheritedCatalog\(\{provider:catalogProvider,models:\[\]\}\)/);
 assert.match(patched,/setPairFetchedAt\(new Date\(\).toLocaleString\(\)\)/);
});

test('standalone explicit live discovery is separate from configured allowlist',async()=>{
 const {createProviderService}=await import('../src/core.mjs');
 let listCalls=0,discoverCalls=0,statusCalls=0;
 const adapter={status:async()=>{statusCalls++;return 'ready'},listModels:async()=>{listCalls++;return [{id:'approved',label:'Approved'}]},
  discoverModels:async({scope})=>{discoverCalls++;return {source:'opencode-go-official',scope,fetchedAt:new Date().toISOString(),cache:'none',models:[{id:'fresh',routable:false}]}}};
 const svc=createProviderService({'opencode-go':adapter});
 assert.deepEqual(await svc.listModels('opencode-go'),{id:'opencode-go',state:'ready',models:[{id:'approved',label:'Approved'}]});
 assert.equal(discoverCalls,0);
 assert.equal((await svc.discoverModels('opencode-go',{scope:'public-catalog'})).models[0].id,'fresh');
 assert.equal(discoverCalls,1);assert.equal(statusCalls,1);assert.equal(listCalls,1);
 await assert.rejects(svc.discoverModels('azure-openai'),/PAIR_DISCOVERY_UNAVAILABLE/);
});

test('standalone Copilot discovery checks bound account and does not create a session',async()=>{
 const {bindGitHubCopilot,cliVersion}=await import('../src/github-copilot-native.mjs');
 let closed=0,checks=0,lists=0;
 const client={getStatus:async()=>({version:cliVersion}),getAuthStatus:async()=>{checks++;return {isAuthenticated:true,authType:'user',login:'fixture',host:'github.com'}},
  listModels:async()=>{lists++;return [{id:'approved',name:'Approved',provider:{kind:'copilot'},policy:{state:'enabled'}},{id:'new',name:'New',provider:{kind:'copilot'},policy:{state:'enabled'}},{id:'disabled',policy:{state:'disabled'}},{id:'other',provider:{kind:'byok'}}]},
  createSession:()=>assert.fail('no inference')};
 const adapter=bindGitHubCopilot({githubHost:'github.com',expectedGitHubLogin:'fixture',model:'approved'},async()=>({client,close:async()=>{closed++}}));
 const result=await adapter.discoverModels({});
 assert.deepEqual(result.models.map(x=>[x.id,x.routable]),[['approved',true],['new',false]]);
 assert.equal(checks,2);assert.equal(lists,1);assert.equal(closed,1);
});

test('malformed model ID types and inherited protocol keys never become chat candidates',async()=>{
 const {discoverGoModels,discoverQwenModels}=await module();
 const badGo=[go(123),go({toString:()=> 'fake'}),go('proto','chat','toString',undefined),go('proto2','chat','constructor',undefined)];
 // Force an absent base_url, since the fixture factory defaults undefined.
 badGo[2].api.toString={};badGo[3].api.constructor={};
 const result=await discoverGoModels({transport:async()=>Response.json({data:[go('valid'),...badGo]})});
 assert.deepEqual(result.models.map(x=>x.id),['valid']);
 const baseURL='https://ws-fixture.cn-beijing.maas.aliyuncs.com/compatible-mode/v1';
 const row=model=>({model,name:'Fixture',capabilities:['TG'],inference_metadata:{request_modality:['Text'],response_modality:['Text']}});
 const qwen=await discoverQwenModels({baseURL,apiKey:'synthetic',transport:async()=>Response.json({success:true,output:{total:3,page_no:1,page_size:20,models:[row('valid'),row(123),row(['array'])]}})});
 assert.deepEqual(qwen.models.map(x=>x.id),['valid']);
});

test('native model discovery generation invalidates stale responses and finally on draft change',async()=>{
 const {composeDshLiveModelListEditor}=await import('../src/dsh-live-discovery.mjs');
 const stock=[
 "import { useCallback, useEffect, useMemo, useState } from 'react'",
 '  const [failure, setFailure] = useState<string | undefined>(undefined)',
 '    if (catalogProvider === undefined) return',
 "  const [candidateQuery, setCandidateQuery] = useState('')",
 '  const inputDefaults = useMemo(() => new Map(catalog?.map(model => [model.id, model.inputModalities])), [catalog])',
 '    setBusy(true)\n    setFailure(undefined)',
 "      if (answer.kind === 'refused') {",
 '      const found = answer.models',
 '    } finally {\n      setBusy(false)\n    }',
 '  }, [catalogProvider, operations, probe, t])',
 "          {failure === undefined ? null : <p className={styles['error']}>{failure}</p>}",
 ].join('\n');
 const out=composeDshLiveModelListEditor(stock,'0.2.3-alpha.4');
 assert.match(out,/useLayoutEffect/);
 assert.match(out,/\[probe.settingsNs,probe.provider,probe.baseURL,probe.api,probe.apiKey,catalogProvider\]/);
 assert.match(out,/const pairFetchGeneration=\+\+pairDiscoveryEpoch.current/);
 assert.match(out,/if\(pairFetchGeneration!==pairDiscoveryEpoch.current\)return/);
 assert.match(out,/if\(pairFetchGeneration===pairDiscoveryEpoch.current\)setBusy\(false\)/);
 assert.match(out,/setCandidates\(undefined\);setFlipped\(new Set\(\)\);setCandidateQuery\(''\)/);
});

test('pinned offline input hints are provider-specific and separate from live candidates',async()=>{
 const {staticDshInputCatalog}=await import('../src/dsh-live-discovery.mjs');
 const metadata={
  'github-copilot':[{id:'shared',inputModalities:['text','image']},{id:'text-only',inputModalities:['text']}],
  'opencode-go':[{id:'shared',inputModalities:['text']}],
  'qwen-bailian':[],
 };
 assert.deepEqual(staticDshInputCatalog(metadata),[
   ['github-copilot',[['shared',['text','image']],['text-only',['text']]]],
   ['opencode-go',[['shared',['text']]]],['qwen-bailian',[]]
 ]);
 assert.throws(()=>staticDshInputCatalog({'bad-provider':[{id:'a',inputModalities:['text']}]}),/PAIR_DSH_STATIC_CATALOG_INVALID/);
 assert.throws(()=>staticDshInputCatalog({'opencode-go':[{id:123,inputModalities:['text']}]}),/PAIR_DSH_STATIC_CATALOG_INVALID/);
});

test('native Go lookup uses same approved saved route key, never falls back on keyed failure',async()=>{
 const {discoverScopedGoModels}=await module();let reads=0,nativeReads=0,calls=0;
 const baseURL='https://opencode.ai/inference/go/openai/v1';
 const transport=async(url,init)=>{calls++;assert.equal(url,'https://opencode.ai/inference/go/v1/models');assert.equal(init.redirect,'error');return Response.json({data:init.headers.authorization?[go('A')]:[go('A'),go('B')]})};
 const publicResult=await discoverScopedGoModels({request:{provider:'opencode-go'},transport,resolveNativeKey:async()=>{nativeReads++;return 'secret'}});
 assert.equal(publicResult.scope,'public-catalog');assert.deepEqual(publicResult.models.map(x=>x.id),['A','B']);assert.equal(nativeReads,0);
 const stored={baseURL,resolveApiKey:async()=>{reads++;return 'synthetic'}};
 const result=await discoverScopedGoModels({request:{provider:'opencode-go',baseURL,api:'openai-completions'},stored,transport,resolveNativeKey:async()=>{nativeReads++;return 'wrong'}});
 assert.equal(result.scope,'workspace-catalog');assert.equal(result.entitlement,'not-checked');assert.deepEqual(result.models.map(x=>x.id),['A']);
 assert.equal(nativeReads,0);assert.equal(reads,1);
 await assert.rejects(discoverScopedGoModels({request:{provider:'opencode-go',baseURL:'https://evil.example/openai/v1'},stored,transport}),/PAIR_DISCOVERY_SCOPE/);
 await assert.rejects(discoverScopedGoModels({request:{provider:'opencode-go',baseURL:'https://opencode.ai/inference/go/anthropic/v1'},stored,transport}),/PAIR_DISCOVERY_SCOPE/);
 await assert.rejects(discoverScopedGoModels({request:{provider:'opencode-go',baseURL,api:'anthropic-messages'},stored,transport}),/PAIR_DISCOVERY_SCOPE/);
 await assert.rejects(discoverScopedGoModels({request:{provider:'opencode-go',baseURL},stored:{...stored,headers:{Authorization:'synthetic-header'}},transport}),/PAIR_DISCOVERY_CREDENTIAL_REQUIRED/);
 assert.equal(reads,1);assert.equal(calls,2);
 await assert.rejects(discoverScopedGoModels({request:{provider:'opencode-go',baseURL},stored:{baseURL,resolveApiKey:async()=>{throw Error('missing')}},transport,resolveNativeKey:async()=>{nativeReads++;return 'wrong'}}),/PAIR_DISCOVERY_CREDENTIAL_REQUIRED/);
 assert.equal(nativeReads,0);assert.equal(calls,2);
 const native=await discoverScopedGoModels({request:{provider:'opencode-go'},stored:{resolveApiKey:async()=>undefined},resolveNativeKey:async()=>{nativeReads++;return 'native-test'},transport});
 assert.equal(native.scope,'workspace-catalog');assert.equal(nativeReads,1);
 await assert.rejects(discoverScopedGoModels({request:{provider:'opencode-go'},stored,transport:async()=>new Response('',{status:403})}),/PAIR_DISCOVERY_HTTP_403/);
});
