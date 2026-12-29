import test from 'node:test';
import assert from 'node:assert/strict';
import {createRequire} from 'node:module';
import {dirname,join} from 'node:path';
import {fileURLToPath} from 'node:url';
import {mkdtemp} from 'node:fs/promises';
import {tmpdir} from 'node:os';
const root=dirname(dirname(fileURLToPath(import.meta.url))),require=createRequire(import.meta.url);
const get=(name,path)=>{try{return require(path??name);}catch{return null;}};
const esbuild=get('esbuild',process.env.PAIR_STUDIO_ESBUILD),pw=get('playwright-core',process.env.PAIR_STUDIO_PLAYWRIGHT),chrome=process.env.PAIR_STUDIO_CHROME;
const source=`
import React from 'react';import {createRoot} from 'react-dom/client';import {OwnedRouteEditor,projectDiscoveredModels} from './cordis-bundle/client/OwnedRouteEditor.jsx';
const original={providers:{'qwen-bailian':{baseURL:'https://dashscope.aliyuncs.com/compatible-mode/v1',api:'openai-completions',apiKeyEnv:'PAIR_QWEN_BAILIAN_API_KEY',models:[{id:'existing',name:'Original',contextWindow:4096,input:['text','image'],compat:{fixture:true}}],retryPolicy:{mode:'transient'}},azure:{baseURL:'https://resource.openai.azure.com/openai/v1',api:'openai-responses',azureSso:{authMode:'azure-cli',tenantId:'synthetic'},models:[{id:'alias',name:'Azure model',input:['text']}]},'github-copilot':{models:[{id:'copilot-id'}]},untouched:{models:[{id:'other'}]}}};
let snapshot={status:'ready',writable:true,value:structuredClone(original),user:structuredClone(original),revision:4};const listeners=new Set();
window.log=[];window.modelSnapshot=()=>snapshot;const bump=window.bump=()=>{snapshot={...snapshot,revision:snapshot.revision+1};for(const l of listeners)l();};
const form={getSnapshot:()=>snapshot,subscribe:f=>{listeners.add(f);return()=>listeners.delete(f);},async mutate(ops,revision){window.log.push({kind:'mutate',ops,revision});if(revision!==snapshot.revision)return false;const value=structuredClone(snapshot.value);
 for(const op of ops){let target=value;for(const key of op.path.slice(0,-1))target=target[key]??(target[key]={});const leaf=op.path.at(-1);if(op.op==='unset')delete target[leaf];else target[leaf]=op.value;}snapshot={...snapshot,value,user:value,revision:revision+1};for(const l of listeners)l();return true;}};
window.projectDiscovery=projectDiscoveredModels;
const discoverModels=async(id,signal)=>{window.log.push({kind:'discover',id});await new Promise(r=>setTimeout(r,200));if(signal.aborted){window.log.push({kind:'discover-aborted',id});return [{id:'late-should-ignore'}];}return [
 {id:'existing',name:'Do not overwrite',contextWindow:1,inputModalities:['text']},
 {id:'known-result',name:'Known model',contextWindow:32000,maxTokens:4096,inputModalities:['text','image']},
 {id:'unknown-result',name:'Unknown model'},
 {id:'unknown-modality',inputModalities:['text','audio']},
 {id:'unknown-result',contextWindow:12},
 {id:''}
 ];};
const setNativeKey=async(id,value)=>{window.log.push({kind:'native-key',id,synthetic:value==='fixture-key-never-real'});return true;};
createRoot(document.getElementById('root')).render(<OwnedRouteEditor form={form} provider={window.provider} lang="en" compact openHealth={()=>window.log.push({kind:'open-health'})} setNativeKey={setNativeKey} discoverModels={discoverModels} onClose={()=>window.log.push({kind:'close'})} openAzure={()=>window.log.push({kind:'openAzure'})}/>);
`;
test('owned add-on editor uses scoped native form revision, official endpoints, native key callback and preserved model details', {skip:!esbuild||!pw||!chrome?'Set the PAIR_STUDIO browser/build dependencies for real Chromium verification':false},async()=>{
 const nodePaths=[process.env.PAIR_STUDIO_REACT,process.env.PAIR_STUDIO_REACT_DOM].filter(Boolean).map(dirname);
 const b=await esbuild.build({stdin:{contents:source,resolveDir:root,loader:'jsx'},bundle:true,write:false,platform:'browser',format:'iife',nodePaths,define:{'process.env.NODE_ENV':'"production"'}});
 const browser=await pw.chromium.launch({headless:true,executablePath:chrome});const shots=await mkdtemp(join(tmpdir(),'pair-owned-route-'));const errors=[];
 async function boot(p){const page=await browser.newPage({viewport:{width:720,height:900}});page.on('pageerror',e=>errors.push(e.message));await page.setContent('<html><head><style>body{font:14px system-ui;margin:20px;background:#f5f6f8}</style></head><body><main id="root"></main></body></html>');await page.evaluate(p=>window.provider=p,p);await page.addScriptTag({content:b.outputFiles[0].text});await page.getByRole('tab',{name:'General'}).waitFor();return page;}
 const data=p=>p.evaluate(()=>({log:window.log,snap:window.modelSnapshot()}));
 try{
 const q=await boot('pair-qwen-bailian');
 assert.equal((await data(q)).log.length,0);
 await q.getByRole('tab',{name:'Models'}).click();
 const existing=q.getByRole('button',{name:'Edit model details: existing',exact:true});
 assert.equal(await existing.count(),1,'existing model starts as a summary row');
 assert.equal(await existing.getAttribute('aria-expanded'),'false');
 assert.equal(await q.getByLabel('Model / deployment ID 1',{exact:true}).count(),0);
 await existing.focus();await existing.press('Enter');assert.equal(await existing.getAttribute('aria-expanded'),'true');
 await existing.press('Enter');assert.equal(await existing.getAttribute('aria-expanded'),'false');
 await q.getByRole('button',{name:'Add model'}).click();
 await q.getByLabel('Model / deployment ID 2',{exact:true}).fill('new-model');await q.getByLabel('Display name (optional) 2',{exact:true}).fill('New model');
 await q.getByLabel('Context capacity (optional) 2',{exact:true}).fill('32000');await q.getByLabel('Maximum output (optional) 2',{exact:true}).fill('');
 await q.getByRole('tab',{name:'Advanced'}).click();await q.getByLabel('Request timeout (ms, optional)').fill('30000');
 await q.screenshot({path:join(shots,'qwen-advanced.png'),fullPage:true});
 await q.getByRole('button',{name:'Save configuration'}).click();await q.getByText('Configuration saved. No test request was sent.').waitFor();
 let state=await data(q);const changes=state.log.filter(x=>x.kind==='mutate');assert.equal(changes.length,1);assert.equal(changes[0].revision,4);assert(changes[0].ops.every(x=>x.path[0]==='providers'&&x.path[1]==='qwen-bailian'));assert.deepEqual(state.snap.value.providers['qwen-bailian'].models,[{id:'existing',name:'Original',contextWindow:4096,input:['text','image'],compat:{fixture:true}},{id:'new-model',name:'New model',contextWindow:32000}]);assert.deepEqual(state.snap.value.providers['qwen-bailian'].retryPolicy,{mode:'transient'});assert.deepEqual(state.snap.value.providers.untouched,{models:[{id:'other'}]});
 await q.getByRole('tab',{name:'General'}).click();await q.getByRole('button',{name:'Configure / replace key'}).click();await q.getByLabel('API key (write only)').fill('fixture-key-never-real');
 assert.equal(await q.getByRole('button',{name:'Connection and test'}).isDisabled(),true,'do not test old credentials while a replacement key is pending');
 assert.equal(await q.getByRole('tab',{name:'Models'}).isDisabled(),true,'no silent draft loss on tab switch');
 assert.equal(await q.getByLabel('API endpoint',{exact:true}).isDisabled(),true);
 await q.getByRole('button',{name:'Discard key input',exact:true}).click();
 assert.equal(await q.getByLabel('API key (write only)').count(),0);assert.equal(await q.getByRole('tab',{name:'Models'}).isEnabled(),true);
 await q.getByRole('button',{name:'Configure / replace key'}).click();await q.getByLabel('API key (write only)').fill('fixture-key-never-real');await q.getByRole('button',{name:'Save key',exact:true}).click();await q.getByText('Native credential service accepted the key. Model connection has not been tested.').waitFor();
 state=await data(q);assert.deepEqual(state.log.at(-1),{kind:'native-key',id:'qwen-bailian',synthetic:true});assert(!JSON.stringify(state).includes('fixture-key-never-real'));await q.screenshot({path:join(shots,'qwen-general.png'),fullPage:true});
 // Foreign endpoint cannot save even if the route previously had a key.
 await q.getByLabel('API endpoint',{exact:true}).fill('https://dashscope.aliyuncs.com.evil.test/compatible-mode/v1');await q.getByRole('button',{name:'Save configuration'}).click();await q.getByRole('alert').waitFor();assert.equal((await data(q)).log.filter(x=>x.kind==='mutate').length,1);
 await q.close();
 const go=await boot('pair-opencode-go');await go.getByLabel('API protocol').selectOption('anthropic-messages');await go.getByRole('button',{name:'Use official endpoint'}).click();
 await go.getByRole('tab',{name:'Models'}).click();await go.getByRole('button',{name:'Add model'}).click();await go.getByLabel('Model / deployment ID 1',{exact:true}).fill('known-go-model');await go.screenshot({path:join(shots,'opencode-models.png'),fullPage:true});await go.getByRole('button',{name:'Save configuration'}).click();await go.getByText('Configuration saved. No test request was sent.').waitFor();
 state=await data(go);assert.deepEqual(state.snap.value.providers['opencode-go'],{baseURL:'https://opencode.ai/inference/go/anthropic/v1',api:'anthropic-messages',apiKeyEnv:'PAIR_OPENCODE_GO_API_KEY',models:[{id:'known-go-model'}]});
 await go.getByRole('tab',{name:'Advanced'}).click();await go.getByLabel('Request timeout (ms, optional)').fill('35000');await go.evaluate(()=>window.bump());await go.getByRole('button',{name:'Save configuration'}).click();await go.getByText(/Settings changed elsewhere/).waitFor();assert.equal(await go.getByLabel('Request timeout (ms, optional)').inputValue(),'35000');assert.equal((await data(go)).log.filter(x=>x.kind==='mutate').length,2);await go.close();
 const az=await boot('pair-azure');assert.equal(await az.getByLabel('API endpoint',{exact:true}).count(),0);await az.getByRole('button',{name:/Set up Azure account and deployments/}).click();assert.deepEqual((await data(az)).log,[{kind:'openAzure'}]);await az.getByRole('tab',{name:'Models'}).click();await az.getByRole('button',{name:'Edit model details: alias'}).click();await az.getByLabel('Display name (optional) 1',{exact:true}).fill('Renamed');await az.getByRole('button',{name:'Save configuration'}).click();await az.getByText('Configuration saved. No test request was sent.').waitFor();state=await data(az);assert.deepEqual(state.snap.value.providers.azure.azureSso,{authMode:'azure-cli',tenantId:'synthetic'});assert(state.log.filter(x=>x.kind==='mutate').every(x=>x.ops.every(o=>o.path[1]==='azure'&&o.path[2]==='models')));await az.screenshot({path:join(shots,'azure-models.png'),fullPage:true});await az.close();
 const cop=await boot('pair-github-copilot');await cop.getByRole('tab',{name:'Models'}).click();await cop.getByRole('button',{name:'Edit model details: copilot-id'}).click();await cop.getByLabel('Display name (optional) 1',{exact:true}).fill('Copilot model');await cop.getByRole('button',{name:'Save configuration'}).click();await cop.getByText('Configuration saved. No test request was sent.').waitFor();state=await data(cop);assert.deepEqual(state.snap.value.providers['github-copilot'].models,[{id:'copilot-id',name:'Copilot model'}]);await cop.screenshot({path:join(shots,'copilot-models.png'),fullPage:true});await cop.close();
 const d=await boot('pair-qwen-bailian');await d.getByRole('tab',{name:'Models'}).click();assert.deepEqual((await data(d)).log,[]);
 await d.getByRole('button',{name:'Get available models'}).click();await d.getByRole('button',{name:'Cancel discovery'}).click();await d.getByText('Discovery cancelled. Late results were ignored.').waitFor();await d.waitForTimeout(230);assert.equal(await d.getByRole('checkbox',{name:'late-should-ignore'}).count(),0);
 await d.getByRole('button',{name:'Get available models'}).click();await d.getByRole('checkbox',{name:'known-result',exact:true}).waitFor();assert.equal(await d.getByRole('checkbox',{name:'existing',exact:true}).isDisabled(),true);
 await d.getByRole('searchbox',{name:'Search models'}).fill('known-result');await d.getByRole('checkbox',{name:'known-result',exact:true}).check();await d.getByRole('checkbox',{name:'unknown-result',exact:true}).check();
 await d.screenshot({path:join(shots,'qwen-discovery.png'),fullPage:true});await d.getByRole('button',{name:'Add selected models'}).click();await d.getByText('Added to the draft; save to apply.').waitFor();
 assert.equal((await data(d)).log.filter(x=>x.kind==='mutate').length,0);await d.getByRole('button',{name:'Save configuration'}).click();await d.getByText('Configuration saved. No test request was sent.').waitFor();
 state=await data(d);assert.deepEqual(state.snap.value.providers['qwen-bailian'].models,[{id:'existing',name:'Original',contextWindow:4096,input:['text','image'],compat:{fixture:true}},{id:'known-result',name:'Known model',contextWindow:32000,maxTokens:4096,input:['text','image']},{id:'unknown-result',name:'Unknown model'}]);
 assert.deepEqual(await d.evaluate(()=>window.projectDiscovery([{id:'x',inputModalities:['text','unsupported'],contextWindow:0,maxTokens:-1},{id:'bad\x00id'},{id:'x',contextWindow:88}])),[{id:'x'}]);await d.close();
 const azureDiscovery=await boot('pair-azure');await azureDiscovery.getByRole('tab',{name:'Models'}).click();assert.equal(await azureDiscovery.getByRole('button',{name:'Get available models'}).count(),0);await azureDiscovery.close();
 assert.deepEqual(errors,[]);console.log('Owned route synthetic browser screenshots: '+shots);
 }finally{await browser.close();}
});
