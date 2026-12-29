import test from 'node:test';
import assert from 'node:assert/strict';
import {createRequire} from 'node:module';
import {dirname,join} from 'node:path';
import {fileURLToPath} from 'node:url';
import {mkdtemp} from 'node:fs/promises';
import {tmpdir} from 'node:os';

const here=dirname(fileURLToPath(import.meta.url)),root=dirname(here),require=createRequire(import.meta.url);
const esbuildPath=process.env.PAIR_STUDIO_ESBUILD,reactPath=process.env.PAIR_STUDIO_REACT,reactDomPath=process.env.PAIR_STUDIO_REACT_DOM,playwrightPath=process.env.PAIR_STUDIO_PLAYWRIGHT,chrome=process.env.PAIR_STUDIO_CHROME;
function optional(id,path){try{return require(path??id);}catch{return null;}}
const esbuild=optional('esbuild',esbuildPath),pw=optional('playwright-core',playwrightPath);
const fixture=`
import React from 'react';
import {createRoot} from 'react-dom/client';
import {ProviderWorkspace} from './cordis-bundle/client/Workspace.jsx';
import {ProviderHealth} from './cordis-bundle/client/ProviderHealth.jsx';
const account={tenantId:'11111111-1111-1111-1111-111111111111',user:'fixture@example.test',subscriptionId:'22222222-2222-2222-2222-222222222222'};
const log=window.log=[];let scenario=window.scenario;let state={available:scenario!=='unavailable',revision:12,endpoint:scenario==='existing'?'https://other.openai.azure.com':'',saved:['existing-model']};
const reauthCases=new Set(['reauth','reauth-change','auth-unknown','auth-failed']);
if(reauthCases.has(scenario))state={...state,endpoint:'https://resource.openai.azure.com/openai/v1',savedAccount:account,previousMode:'azure-cli'};
let checks=0;
const pause=ms=>new Promise(r=>setTimeout(r,ms));
const ops={
 async inspect(){log.push('inspect');return {...state};},
 async probe(){log.push('probe');return scenario==='login'?{kind:'signed-out'}:{kind:'ready',account};},
 async *login(mode,signal){log.push(['login',mode]);yield {kind:'waiting',method:mode};if(mode==='device')yield {kind:'device',url:'https://microsoft.com/devicelogin',code:'ABCDEF123'};await pause(200);if(signal.aborted){log.push('cancelled');return;}yield {kind:'outcome',status:'authorized',probe:{kind:'ready',account:scenario==='reauth-change'?{...account,user:'different@example.test'}:account}};},
 async confirm(a){log.push(['confirm',a]);return {binding:'synthetic-binding'};},
 async resources(b){log.push(['resources',b]);if(scenario==='forbidden')throw Error('PAIR_AZURE_ARM_FORBIDDEN');const list=[{endpoint:'https://resource.openai.azure.com/openai/v1',name:'resource',location:'west-test'}];if(scenario==='multiple')list.push({endpoint:'https://resource2.openai.azure.com/openai/v1',name:'resource2',location:'east-test'});return list;},
 async deployments(b,endpoint){log.push(['deployments',b,endpoint]);return {endpoint,models:[{id:'deployment-alias-a',modelName:'model-a',modelVersion:'test-1'},{id:'deployment-alias-b',modelName:'model-b',modelVersion:'test-2'},{id:'existing-model',modelName:'existing',modelVersion:'test-3'}]};},
 async save(draft){log.push(['save',draft]);if(scenario==='conflict')throw Error('PAIR_PROVIDER_STUDIO_CONFLICT');state={...state,revision:13,endpoint:draft.endpoint,savedAccount:account,previousMode:'azure-cli',saved:[...new Set([...state.saved,...draft.selected,...draft.manual])]};return {saved:true};},
 async cancel(b){log.push(['cancel',b]);},
 async check(id){log.push(['check',id]);checks++;
 if(reauthCases.has(scenario)){if(scenario==='auth-unknown')throw Error('SYNTHETIC_UNCLASSIFIED');if(scenario==='auth-failed')return {model:'not-tested',reason:'auth-failed'};return checks===1?{model:'not-tested',reason:'reauth-required'}:{model:'passed',reason:'passed',transport:'reachable'};}
 return {model:'failed',reason:'quota-exhausted'};},
};
const healthOps={
 async routes(){log.push('routes');return [
 {id:'github-copilot',auth:'account',available:true,configured:true,models:['copilot-model']},
 {id:'azure',auth:'account',available:true,configured:true,models:['azure-model'],endpoint:'https://resource.openai.azure.com/openai/v1'},
 {id:'qwen-bailian',auth:'key',available:true,configured:true,models:['qwen-model']},
 {id:'opencode-go',auth:'key',available:true,configured:true,models:['go-model']},
 ];},
 async accountStatus(provider){log.push(['accountStatus',provider]);return {authorized:false};},
 async *signin(provider){log.push(['signin',provider]);yield {kind:'device',provider,url:'https://github.com/login/device',code:'TEST-0001'};await pause(150);yield {kind:'outcome',status:'authorized'};},
 async testRoute(provider,model){log.push(['testRoute',provider,model]);return {credential:'configured',transport:'reachable',model:['github-copilot','azure'].includes(provider)?'not-tested':'passed',reason:provider==='github-copilot'?'quota-exhausted':provider==='azure'?'reauth-required':'passed',checkedAt:'2026-01-01T00:00:00.000Z',elapsedMs:60};},
};
createRoot(document.getElementById('root')).render(scenario==='health'?<ProviderHealth ops={healthOps} lang="en" initialProvider="github-copilot" openAzure={()=>log.push('openAzure')} onClose={()=>log.push('close')}/>:<ProviderWorkspace ops={ops} lang={scenario==='zh'?'zh':'en'} onClose={()=>log.push('close')}/>);
`;

test('real Chromium Models workspace: explicit bind, ARM discovery, aliases, save/test, failures and theme', {skip:!esbuild||!pw||!chrome?'Set PAIR_STUDIO_ESBUILD, PAIR_STUDIO_PLAYWRIGHT and PAIR_STUDIO_CHROME for real browser verification':false},async()=>{
 const nodePaths=[reactPath,reactDomPath].filter(Boolean).map(p=>dirname(p));
 const build=await esbuild.build({stdin:{contents:fixture,loader:'jsx',resolveDir:root},bundle:true,write:false,platform:'browser',format:'iife',nodePaths,define:{'process.env.NODE_ENV':'"production"'}});
 const browser=await pw.chromium.launch({headless:true,executablePath:chrome});
 const shots=process.env.PAIR_STUDIO_SCREENSHOTS??await mkdtemp(join(tmpdir(),'pair-provider-studio-'));
 const errors=[];
 const boot=async(scenario,theme='light')=>{
  const page=await browser.newPage({viewport:{width:720,height:1000}});page.on('pageerror',e=>errors.push(e.message));
  await page.setContent('<!doctype html><html><head><style>body{font:14px -apple-system,system-ui,sans-serif;background:#f5f6f7;margin:20px;color:#222}</style></head><body><main id="root"></main></body></html>');
  await page.evaluate(({scenario,theme})=>{window.scenario=scenario;if(theme==='dark'){const d=document.documentElement;d.style.setProperty('--dsw-alias-label-primary','#f0f0f2');d.style.setProperty('--dsw-alias-label-secondary','#b0b2b8');d.style.setProperty('--dsw-alias-settings-card-stroke','#3c414a');d.style.setProperty('--dsw-alias-settings-card-fill','#18191d');d.style.setProperty('--dsw-alias-bg-module-platform','#22242a');document.body.style.background='#15161a';}}, {scenario,theme});
  await page.addScriptTag({content:build.outputFiles[0].text});
  if(scenario==='health')await page.getByRole('button',{name:'Check sign-in status'}).waitFor();else if(['reauth','reauth-change','auth-unknown','auth-failed'].includes(scenario))await page.getByRole('button',{name:'Edit configuration · detect account'}).waitFor();else await page.getByRole('button',{name:scenario==='zh'?'检测本机账号':'Detect local account'}).waitFor();
  return page;
 };
 const logged=page=>page.evaluate(()=>window.log);
 const detect=async(page)=>{await page.getByRole('button',{name:'Detect local account'}).click();await page.getByRole('button',{name:'Use this account'}).waitFor();};
 const confirm=async(page)=>{await page.getByRole('button',{name:'Use this account'}).click();await page.getByText('Confirmed for this setup',{exact:true}).waitFor();};
 try{
  const page=await boot('single');
  assert.deepEqual(await logged(page),['inspect']);
  await detect(page);assert.deepEqual(await logged(page),['inspect','probe']);
  await confirm(page);
  await page.getByText('deployment-alias-a',{exact:true}).waitFor();
  assert.equal(await page.getByLabel('API endpoint',{exact:false}).inputValue(),'https://resource.openai.azure.com/openai/v1');
  await page.getByRole('searchbox',{name:'Search deployment or model'}).fill('model-b');
  assert.equal(await page.getByText('deployment-alias-a',{exact:true}).count(),0);
  await page.getByRole('checkbox',{name:/deployment-alias-b/}).check();
  await page.getByRole('searchbox').fill('');
  await page.getByLabel('Add deployment names manually').fill('deployment-alias-b\nmanual-extra');
  await page.screenshot({path:join(shots,'azure-review-light.png'),fullPage:true});
  assert.equal((await logged(page)).some(v=>Array.isArray(v)&&v[0]==='check'),false);
  await page.getByRole('button',{name:'Save configuration'}).click();
  await page.getByText('Configuration saved. No inference request was sent.',{exact:true}).waitFor();
  const saves=(await logged(page)).filter(v=>Array.isArray(v)&&v[0]==='save');
  assert.equal(saves.length,1);assert.deepEqual(saves[0][1],{binding:'synthetic-binding',endpoint:'https://resource.openai.azure.com/openai/v1',selected:['deployment-alias-b'],manual:['manual-extra'],revision:12});
  assert.equal((await logged(page)).some(v=>Array.isArray(v)&&v[0]==='check'),false);
  await page.getByLabel('Choose model to test').selectOption('deployment-alias-b');
  await page.getByRole('button',{name:'Test connection'}).click();
  await page.getByText('Quota is exhausted.',{exact:true}).waitFor();
  assert.deepEqual((await logged(page)).filter(v=>Array.isArray(v)&&v[0]==='check'),[['check','deployment-alias-b']]);
  assert.equal(await page.getByText('Confirm the local account first.',{exact:true}).count(),0);
  await page.getByText(/The endpoint and model configuration are saved/).waitFor();
  assert.equal(await page.getByLabel('API endpoint',{exact:false}).isDisabled(),true);
  const priorConfirm=(await logged(page)).filter(v=>Array.isArray(v)&&v[0]==='confirm').length;
  await page.getByRole('button',{name:'Edit configuration · detect account'}).click();
  await page.getByRole('button',{name:'Use this account'}).waitFor();assert.equal((await logged(page)).filter(v=>Array.isArray(v)&&v[0]==='confirm').length,priorConfirm);
  await page.getByRole('button',{name:'Use this account'}).click();await page.getByText('deployment-alias-a',{exact:true}).waitFor();
  assert.equal((await logged(page)).filter(v=>Array.isArray(v)&&v[0]==='confirm').length,priorConfirm+1);
  await page.close();
  const reauth=await boot('reauth');assert.deepEqual(await logged(reauth),['inspect']);
  await reauth.getByRole('button',{name:'Test connection',exact:true}).click();
  await reauth.getByText(/Azure CLI explicitly requires reauthentication/).waitFor();
  assert.equal((await logged(reauth)).filter(v=>Array.isArray(v)&&v[0]==='check').length,1);assert.equal((await logged(reauth)).some(v=>Array.isArray(v)&&v[0]==='login'),false);
  await reauth.screenshot({path:join(shots,'azure-explicit-reauth.png'),fullPage:true});await reauth.getByRole('button',{name:'Sign in to Azure CLI again',exact:true}).last().click();
  await reauth.getByText(/Signed in again with the saved account/).waitFor();
  assert.equal((await logged(reauth)).filter(v=>Array.isArray(v)&&v[0]==='check').length,1);
  assert.equal((await logged(reauth)).some(v=>Array.isArray(v)&&['confirm','resources','save'].includes(v[0])),false);
  await reauth.getByRole('button',{name:'Test connection',exact:true}).click();await reauth.getByText('Connection and model response test passed.',{exact:true}).waitFor();assert.equal((await logged(reauth)).filter(v=>Array.isArray(v)&&v[0]==='check').length,2);await reauth.close();
  const changed=await boot('reauth-change');await changed.getByRole('button',{name:'Test connection',exact:true}).click();await changed.getByRole('button',{name:'Sign in to Azure CLI again',exact:true}).last().click();await changed.getByText(/The local account differs from the saved account/).waitFor();assert.equal(await changed.getByRole('button',{name:'Test connection',exact:true}).isDisabled(),true);assert.equal((await logged(changed)).some(v=>Array.isArray(v)&&['confirm','resources','save'].includes(v[0])),false);await changed.getByRole('button',{name:'Use this account'}).waitFor();await changed.close();
  for(const mode of ['auth-unknown','auth-failed']){const p=await boot(mode);await p.getByRole('button',{name:'Test connection',exact:true}).click();await p.getByText(mode==='auth-unknown'?/The exact cause is unconfirmed/:/Reauthentication may be needed/).waitFor();assert.equal(await p.getByText(/Quota is exhausted/).count(),0);assert.equal((await logged(p)).some(v=>Array.isArray(v)&&v[0]==='login'),false);await p.getByRole('button',{name:'Check the saved Azure CLI account',exact:true}).last().click();await p.getByText(/The local account matches the saved account/).waitFor();assert.equal((await logged(p)).filter(v=>Array.isArray(v)&&v[0]==='check').length,1);await p.close();}

  const multi=await boot('multiple','dark');await detect(multi);await confirm(multi);
  await multi.getByRole('option',{name:'resource2 · east-test'}).waitFor({state:'attached'});
  assert.equal(await multi.getByLabel('API endpoint',{exact:false}).inputValue(),'');
  await multi.getByLabel('Choose resource from current subscription').selectOption('https://resource2.openai.azure.com/openai/v1');
  await multi.getByText('deployment-alias-a',{exact:true}).waitFor();
  await multi.screenshot({path:join(shots,'azure-review-dark.png'),fullPage:true});await multi.close();
  const existing=await boot('existing');await detect(existing);await confirm(existing);await existing.getByRole('option',{name:'resource · west-test'}).waitFor({state:'attached'});
  assert.equal(await existing.getByLabel('API endpoint',{exact:false}).inputValue(),'https://other.openai.azure.com');assert.equal((await logged(existing)).some(v=>Array.isArray(v)&&v[0]==='deployments'),false);await existing.close();
  const forbidden=await boot('forbidden');await detect(forbidden);await confirm(forbidden);
  await forbidden.getByText(/ARM resource read access is unavailable/).waitFor();await forbidden.getByLabel('API endpoint',{exact:false}).fill('https://resource.openai.azure.com.evil.test');
  await forbidden.getByLabel('Add deployment names manually').fill('known-deployment');assert.equal(await forbidden.getByRole('button',{name:'Save configuration'}).isEnabled(),false);
  await forbidden.getByLabel('API endpoint',{exact:false}).fill('https://manual.openai.azure.com');
  assert.equal(await forbidden.getByRole('button',{name:'Save configuration'}).isEnabled(),true);await forbidden.close();
  const login=await boot('login');await login.getByRole('button',{name:'Detect local account'}).click();await login.getByText('Azure CLI is signed out.',{exact:true}).waitFor();
  await login.getByRole('button',{name:'Use device code'}).click();await login.getByText('ABCDEF123',{exact:true}).waitFor();await login.getByRole('button',{name:'Cancel operation'}).click();await login.getByText(/Operation cancelled/).waitFor();await login.waitForTimeout(240);
  assert.equal(await login.getByRole('button',{name:'Use this account'}).count(),0);assert.equal((await logged(login)).includes('cancelled'),true);
  await login.getByRole('button',{name:'Sign in with Microsoft'}).click();await login.getByRole('button',{name:'Use this account'}).waitFor();assert.equal((await logged(login)).some(v=>Array.isArray(v)&&v[0]==='resources'),false);await login.close();
  const unavailable=await boot('unavailable');await unavailable.getByText(/no compatible Azure account adapter/).waitFor();assert.equal(await unavailable.getByRole('button',{name:'Detect local account'}).isEnabled(),false);await unavailable.close();
  const conflict=await boot('conflict');await detect(conflict);await confirm(conflict);await conflict.getByText('deployment-alias-a',{exact:true}).waitFor();await conflict.getByRole('checkbox',{name:/deployment-alias-a/}).check();await conflict.getByRole('button',{name:'Save configuration'}).click();await conflict.getByRole('button',{name:'Reload and review settings'}).waitFor();assert.equal((await logged(conflict)).filter(v=>Array.isArray(v)&&v[0]==='save').length,1);await conflict.close();
  const narrow=await boot('zh');await narrow.setViewportSize({width:390,height:844});await narrow.getByRole('button',{name:'检测本机账号'}).click();await narrow.getByRole('button',{name:'确认使用此账号'}).click();await narrow.getByText('deployment-alias-a',{exact:true}).waitFor();assert.equal(await narrow.evaluate(()=>document.documentElement.scrollWidth<=innerWidth),true);await narrow.screenshot({path:join(shots,'azure-review-zh-narrow.png'),fullPage:true});await narrow.close();
  const health=await boot('health');assert.deepEqual(await logged(health),['routes']);
  await health.getByRole('button',{name:'Check sign-in status'}).click();await health.getByText('Account not authorized',{exact:true}).waitFor();
  await health.getByRole('button',{name:'Sign in',exact:true}).click();await health.getByText('TEST-0001',{exact:true}).waitFor();await health.getByText('Account authorized',{exact:true}).waitFor();
  await health.getByRole('button',{name:'Test connection',exact:true}).click();await health.getByText('Quota is exhausted.',{exact:true}).waitFor();
  assert.equal((await logged(health)).filter(v=>Array.isArray(v)&&v[0]==='testRoute').length,1);
  await health.screenshot({path:join(shots,'provider-health-copilot.png'),fullPage:true});
  await health.getByLabel('Provider',{exact:true}).selectOption('qwen-bailian');await health.getByText('Not tested',{exact:true}).waitFor();assert.equal(await health.getByRole('button',{name:'Sign in again'}).count(),0);
  await health.getByRole('button',{name:'Test connection',exact:true}).click();await health.getByText('Test passed',{exact:true}).waitFor();await health.screenshot({path:join(shots,'provider-health-qwen.png'),fullPage:true});
  await health.getByLabel('Provider',{exact:true}).selectOption('opencode-go');await health.getByText('Not tested',{exact:true}).waitFor();assert.deepEqual((await logged(health)).filter(v=>Array.isArray(v)&&v[0]==='testRoute'),[['testRoute','github-copilot','copilot-model'],['testRoute','qwen-bailian','qwen-model']]);await health.screenshot({path:join(shots,'provider-health-opencode.png'),fullPage:true});
  await health.getByLabel('Provider',{exact:true}).selectOption('azure');await health.getByRole('button',{name:'Test connection',exact:true}).click();await health.getByText(/Authentication needs revalidation/).waitFor();await health.getByRole('button',{name:/Reauthenticate Azure account/}).click();assert.equal((await logged(health)).includes('openAzure'),true);await health.close();
  assert.deepEqual(errors,[]);
  console.log('Synthetic browser screenshots: '+shots);
 }finally{await browser.close();}
});
