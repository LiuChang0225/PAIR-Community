// Optional component acceptance. Pass a node_modules directory with React,
// react-dom, and jsdom. Only synthetic account operations are used.
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { createRequire } from 'node:module';
import { resolve } from 'node:path';
import ts from 'typescript';
import {copilotDiagnosticKeys,copilotDiagnosticCopies} from '../src/dsh-native-models-editor.mjs';

const modules = process.argv[2];
if (!modules) throw new Error('Usage: node scripts/verify-dsh-account-control.mjs <node_modules with React, react-dom, jsdom>');
const requireFrom = createRequire(resolve(modules, '..', 'package.json'));
const { JSDOM } = requireFrom('jsdom');
const dom = new JSDOM('<main></main>');
globalThis.window = dom.window;
globalThis.document = dom.window.document;
globalThis.IS_REACT_ACT_ENVIRONMENT = true;
const React = requireFrom('react');
const {act} = React;
const {createRoot} = requireFrom('react-dom/client');
const source = await readFile(new URL('../src/native-dsh-auth/ProviderAccountControl.tsx', import.meta.url), 'utf8');
const {outputText} = ts.transpileModule(source, {compilerOptions:{
  target: ts.ScriptTarget.ES2022, module:ts.ModuleKind.CommonJS,
  jsx:ts.JsxEmit.ReactJSX, esModuleInterop:true,
}});
const exports = {};
new Function('exports','require',outputText)(exports, name =>
  name.endsWith('.css') ? {} : requireFrom(name));
const Component = exports.ProviderAccountControl;
const CopilotPanel=exports.CopilotAccountPanel;
const copy={...Object.fromEntries(copilotDiagnosticKeys.map((key,index)=>[key,copilotDiagnosticCopies[1][index]])),
  cancel:'取消',pairSignedOut:'未登录',pairChecking:'读取中…',connectionConfigured:'本地已配置 / 有账号记录',
  connectionCredentialUnknown:'未确认本地凭据',connectionTest:'测试连接',connectionTesting:'检测中…',
  connectionPassed:'模型真实响应成功',connectionQuota:'额度不足',connectionRate:'请求频率受限',
  connectionUnknown:'检测未完成，核对配置或网络',connectionForbidden:'访问被拒绝（403），检查权限'};
const t=key=>copy[key]??key;
const element = document.querySelector('main');
const button = text => [...element.querySelectorAll('button')].find(node => node.textContent === text);
const click = (text) => {const node = button(text); assert.ok(node, 'Missing button: '+text); node.click();};
const status = () => element.querySelector('[role=status]').textContent;
const wait = () => Promise.withResolvers();

async function check(name, run) {
  const root = createRoot(element);
  try { await run(root); console.log('PASS '+name); }
  finally { await act(async()=>root.unmount()); }
}
const render = (root,operations,provider='azure') => act(async()=>root.render(
  React.createElement(Component,{provider,operations,disabled:false,revision:0,t})));

await check('signed-out Azure visibly waits for code, shows official notice, then restores state after cancel', async root => {
  const next = wait();
  const stalled = wait();
  let attempt;
  await render(root, {status:async()=>({authorized:false}), async *login(provider,signal){
    assert.equal(provider,'azure'); attempt = signal;
    signal.addEventListener('abort',stalled.resolve,{once:true});
    await next.promise;
    yield {kind:'device',provider,label:'Azure OpenAI',url:'https://microsoft.com/devicelogin',code:'TEST-CODE'};
    await stalled.promise;
  }});
  assert.equal(status(),'未登录');
  await act(async()=>click('登录账号'));
  assert.equal(status(),'正在发起登录…');
  await act(async()=>next.resolve());
  assert.equal(status(),'等待在官方页面完成登录…');
  assert.equal(element.querySelector('a').href,'https://microsoft.com/devicelogin');
  await act(async()=>click('取消登录'));
  assert.equal(attempt.aborted,true);
  assert.equal(status(),'未登录');
  assert.match(element.textContent,/已取消登录/);
  assert.equal(element.querySelector('a'),null);
});

await check('authorized Azure checks status without invoking interactive login or mutating identity', async root => {
  let statusCalls=0;
  let loginCalls=0;
  await render(root,{async status(){ return {authorized:++statusCalls===1}; },
    async *login(){loginCalls++;}});
  assert.equal(status(),'已登录');
  await act(async()=>click('检查登录状态'));
  assert.equal(statusCalls,2);
  assert.equal(loginCalls,0);
  assert.equal(status(),'未登录');
  assert.ok(button('登录账号'));
});

await check('failed Azure stays retryable and never shows raw provider errors', async root => {
  await render(root,{
    status:async()=>({authorized:false}), async *login(){throw Error('private diagnostic input');},
  });
  await act(async()=>click('登录账号'));
  assert.equal(status(),'未登录');
  assert.match(element.querySelector('[role=alert]').textContent,/没有完成登录/);
  assert.doesNotMatch(element.textContent,/private diagnostic input/);
  assert.equal(button('登录账号').disabled,false);
});

await check('public Copilot preserves existing device flow and refreshes status', async root => {
  let authorized = false;
  await render(root,{
    status:async()=>({authorized}), async *login(provider){
      assert.equal(provider,'github-copilot');
      authorized = true;
      yield {kind:'outcome',status:'authorized'};
    },
  },'github-copilot');
  await act(async()=>click('登录账号'));
  assert.equal(status(),t('copilotSavedAccount'));
  assert.ok(button('重新登录'));
});
await check('Copilot panel shows explicit separate actions; per-model typed check failure shows reason and no raw text; relogin clears the old result',async root=>{
  let authorized=false, loginCalls=0, checkCalls=0,statusCalls=0;
  let outcome='quota-exhausted', resolveCheck=wait(),pending=false;
  const operations={
    async status(){statusCalls++;return {authorized};},
    async *login(provider){assert.equal(provider,'github-copilot');loginCalls++;authorized=true;yield {kind:'outcome',status:'authorized'};},
    async checkConnection(provider,model){checkCalls++;assert.equal(provider,'github-copilot');assert.equal(model,'fixture-model');if(pending)await resolveCheck.promise;
      return {credential:'configured',transport:'reachable',model:'failed',reason:outcome,httpStatus:outcome==='billing-required'?402:outcome==='forbidden'?403:429,checkedAt:'2026-12-24T00:00:00.000Z',elapsedMs:123};},
  };
  await act(async()=>root.render(React.createElement(CopilotPanel,{operations,models:[{id:'fixture-model'}],disabled:false,revision:0,t})));
  assert.equal(status(),'未登录');assert.equal(checkCalls,0);
  await act(async()=>click('检查账号记录'));assert.equal(loginCalls,0);assert.equal(checkCalls,0);assert.equal(statusCalls,2);
  await act(async()=>click('登录账号'));assert.equal(status(),t('copilotSavedAccount'));assert.equal(checkCalls,0);
  await act(async()=>click('测试连接'));assert.equal(checkCalls,1);
  assert.match(element.querySelector('[role=alert]').textContent,/额度不足/);assert.match(element.textContent,/HTTP 429/);
  assert.match(element.textContent,/不代表确认欠费/);
  outcome='rate-limited';await act(async()=>click('测试连接'));
  assert.match(element.querySelector('[role=alert]').textContent,/请求频率受限/);assert.doesNotMatch(element.querySelector('[role=alert]').textContent,/额度不足/);
  outcome='billing-required';await act(async()=>click('测试连接'));
  assert.match(element.querySelector('[role=alert]').textContent,/HTTP 402/);assert.match(element.textContent,/不代表确认欠费/);
  outcome='forbidden';await act(async()=>click('测试连接'));
  assert.match(element.querySelector('[role=alert]').textContent,/组织策略/);assert.doesNotMatch(element.querySelector('[role=alert]').textContent,/额度不足|欠费/);
  outcome='unknown-error';await act(async()=>click('测试连接'));
  assert.match(element.querySelector('[role=alert]').textContent,/无法确认账号额度或欠费情况/);
  pending=true;
  await act(async()=>click('测试连接'));assert.equal(button('重新登录').disabled,true);
  await act(async()=>resolveCheck.resolve());assert.equal(button('重新登录').disabled,false);
  await act(async()=>click('重新登录'));assert.equal(loginCalls,2);assert.equal(checkCalls,6);assert.equal(element.querySelector('[role=alert]'),null);
});
await check('connection test transport failure is safe and blockedReason prevents a request',async root=>{
  let calls=0;const operations={async checkConnection(){calls++;throw Error('Bearer secret never rendered');}};
  const props={provider:'github-copilot',operations,models:[{id:'fixture-model'}],disabled:false,revision:0,t};
  await act(async()=>root.render(React.createElement(exports.ProviderConnectionControl,{...props,blockedReason:'先保存'})));
  assert.equal(button('测试连接').disabled,true);assert.match(element.textContent,/先保存/);await act(async()=>click('测试连接'));assert.equal(calls,0);
  await act(async()=>root.render(React.createElement(exports.ProviderConnectionControl,props)));
  await act(async()=>click('测试连接'));assert.equal(calls,1);assert.match(element.querySelector('[role=alert]').textContent,/无法确认/);assert.doesNotMatch(element.textContent,/Bearer secret/);
});
await check('Copilot save-first panel blocks account and model operations, then restores explicit saved-route actions', async root=>{
  let statusCalls=0,loginCalls=0,checks=0;
  const operations={status:async()=>{statusCalls++;return {authorized:false};},
    async *login(){loginCalls++;yield {kind:'outcome',status:'cancelled'};},
    async checkConnection(){checks++;throw Error('unexpected check');}};
  const props={operations,models:[{id:'fixture-model'}],disabled:false,revision:0,t};
  const renderPanel=(extra={})=>act(async()=>root.render(React.createElement(CopilotPanel,{...props,...extra})));
  await renderPanel({routeBlockedReason:t('copilotSaveRouteFirst')});
  assert.equal(statusCalls,0);assert(button('登录账号').disabled);assert(button('检查账号记录').disabled);assert(button('测试连接').disabled);
  await act(async()=>{click('登录账号');click('检查账号记录');click('测试连接')});
  assert.equal(statusCalls,0);assert.equal(loginCalls,0);assert.equal(checks,0);
  await renderPanel({modelBlockedReason:t('copilotSaveModelsFirst')});
  assert.equal(statusCalls,1);assert.equal(button('登录账号').disabled,false);assert(button('测试连接').disabled);assert.match(element.textContent,/模型 ID 有未保存/);
  await act(async()=>click('测试连接'));assert.equal(checks,0);
  await renderPanel();assert.equal(button('测试连接').disabled,false);
  await act(async()=>click('登录账号'));assert.equal(loginCalls,1);assert.equal(checks,0);
});
dom.window.close();
