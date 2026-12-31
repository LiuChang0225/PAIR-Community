// Component tests only: no live profile, login, network, keys or model calls.
import assert from 'node:assert/strict'
import {createRequire} from 'node:module'
import {readFileSync} from 'node:fs'
import {join,resolve} from 'node:path'
import vm from 'node:vm'
const [source, flag, ...extra]=process.argv.slice(2)
if(!source || (flag!==undefined && !['--bundle','--canonical'].includes(flag)) || extra.length)
  throw Error('Usage: node verify-status.mjs <prepared upstream source directory> [--bundle|--canonical]')
const upstream=resolve(source),fromSource=createRequire(join(upstream,'package.json'))
if(flag==='--bundle') {
  const lib=join(upstream,'packages/client/ui-settings-models/lib')
  const script=readFileSync(join(lib,'client.js'),'utf8')
  const sources=JSON.parse(readFileSync(join(lib,'client.js.map'),'utf8')).sources
    .map(path=>path.replaceAll('\\','/'))
  assert.match(script,/window\.__ModuleLoader__\.load\(\{id:[`"']@deepseek-ai\/dsh-client-ui-settings-models/u)
  assert.doesNotMatch(script,/require\(["']\.\/provider-account-wire\.mjs["']\)/u)
  for(const file of [
    'packages/client/ui-settings-models/src/client/provider-account-wire.mjs',
    'packages/client/ui-settings-models/src/client/operations.ts',
    'packages/typert/protocol/src/remote-info.ts'
  ]) assert(sources.some(path=>path.endsWith('/'+file)), 'Missing source in native bundle: '+file)
  console.log('PASS: official native Models loader inlines the pinned account wire from editable source')
}
const ts=fromSource('typescript'),{JSDOM}=fromSource('jsdom')
const fromUI=createRequire(fromSource.resolve('@testing-library/react'))
const React=fromUI('react')
const dom=new JSDOM('<div id="test"></div>')
Object.assign(globalThis,{window:dom.window,document:dom.window.document,IS_REACT_ACT_ENVIRONMENT:true})
let mount
try {
  const {createRoot}=fromUI('react-dom/client')
  const canonical=flag==='--canonical'
  const input=readFileSync(canonical?join(upstream,'packages/client/ui-settings-models/src/client/PairProviderStatus.tsx'):new URL('PairProviderStatus.tsx',import.meta.url),'utf8')
  const js=ts.transpileModule(input,{fileName:'PairProviderStatus.tsx',compilerOptions:{
    target:ts.ScriptTarget.ES2022,module:ts.ModuleKind.CommonJS,jsx:ts.JsxEmit.ReactJSX,esModuleInterop:true}}).outputText
  const exports={},allow={
    'react':React,'react/jsx-runtime':fromUI('react/jsx-runtime'),
    './ModelsSection.module.css':{rowTag:'tag',credentialMissing:'missing',accountStatus:'ready'}
  }
  vm.runInNewContext(js,{exports,AbortController,require:k=>{assert(Object.hasOwn(allow,k),k);return allow[k]}})
  const {PairAccountBadge,pairKeyStatus}=exports
  const row=(provider,extras={},extraEntry={})=>({entry:{provider,...extraEntry},...extras})
  assert.equal(pairKeyStatus(row('azure')),null)
  assert.equal(pairKeyStatus(row('qwen-bailian',{apiKeyEnv:'key',credential:{configured:false},derivedCredential:{configured:true}})),'missing')
  assert.equal(pairKeyStatus(row('opencode-go',{apiKeyEnv:'key',credentialChecks:{key:{configured:true}}})),'configured')
  assert.equal(pairKeyStatus(row('qwen-bailian',{derivedCredential:{configured:true}})),'unbound')
  assert.equal(pairKeyStatus(row('qwen-bailian',{credentialChecks:{base:{configured:true}}},{baseURLEnv:['base'],nativeAuth:{env:['base','key']}})),'unknown')
  const box=document.querySelector('#test')
  mount=createRoot(box)
  const show=async(ops,revision,provider='azure')=>{await React.act(async()=>mount.render(React.createElement(PairAccountBadge,{provider,operations:ops,revision,t:k=>k})));return box.textContent}
  let deniedReads=0
  assert.equal(await show({supports:()=>false,status:async()=>{deniedReads++;return {authorized:true}}},1),'pairUnknown')
  assert.equal(deniedReads,0)
  let resolveOld
  const late={status:()=>new Promise(ok=>{resolveOld=ok})}
  assert.equal(await show(late,2),'pairChecking')
  assert.equal(await show({status:async()=>({authorized:false})},3),canonical?'pairUnknown':'pairSignedOut')
  await React.act(async()=>resolveOld({authorized:true}))
  assert.equal(box.textContent,canonical?'pairUnknown':'pairSignedOut')
  assert.equal(await show({status:async()=>({authorized:true})},4),canonical?'connectionConfigured':'accountSignedIn')
  assert.equal(await show({status:async()=>{throw Error('unavailable')}},5),'pairUnknown')
  assert.equal(await show({status:async()=>({authorized:true})},6,'github-copilot'),'copilotSavedAccount')
  assert.equal(await show({status:async()=>({authorized:false})},7,'github-copilot'),'pairSignedOut')
  if(canonical){
    for(const [state,reason,label] of [
      ['matched','account-matched','pairAzureAccountMatched'],['unknown','timeout','pairAzureCliTimeout'],
      ['unknown','credential-unavailable','pairUnknown'],['missing','account-changed','pairAzureAccountChanged'],
      ['missing','signed-out','pairAzureReauthRequired'],['missing','not-installed','pairAzureCliNotInstalled'],
      ['missing','unsupported-account','pairAzureCliUnsupported']
    ]){
      assert.equal(await show({status:async()=>({authorized:state==='matched',state,reason})},state+reason),label)
      assert.equal(box.querySelector('span').className,'tag')
      assert.equal(box.querySelector('.ready'),null)
    }
    // Also exercise the actual expanded CLI and connection controls, using
    // only synthetic saved selections and fake RPC outcomes.
    const controlsSource=readFileSync(join(upstream,'packages/client/ui-settings-models/src/client/ProviderAccountControl.tsx'),'utf8')
    const controlsJs=ts.transpileModule(controlsSource,{fileName:'ProviderAccountControl.tsx',compilerOptions:{
      target:ts.ScriptTarget.ES2022,module:ts.ModuleKind.CommonJS,jsx:ts.JsxEmit.ReactJSX,esModuleInterop:true}}).outputText
    const controls={}
    vm.runInNewContext(controlsJs,{exports:controls,AbortController,Date,require:k=>{assert(Object.hasOwn(allow,k),k);return allow[k]}})
    const account={tenantId:'11111111-1111-1111-1111-111111111111',subscriptionId:'22222222-2222-2222-2222-222222222222',user:'synthetic@example.test'}
    const click=async text=>{
      const button=[...box.querySelectorAll('button')].find(node=>node.textContent===text)
      assert.ok(button,'Missing button: '+text)
      await React.act(async()=>button.click())
    }
    let summary
    for(const [kind,label] of [['not-installed','pairAzureCliNotInstalled'],['unsupported-account','pairAzureCliUnsupported']]){
      const operations={azureCliStatus:async()=>({kind})}
      await React.act(async()=>mount.render(React.createElement(controls.AzureCliAccountControl,{
        operations,disabled:false,tenant:account.tenantId,selected:account,saved:account,savedTenant:account.tenantId,revision:kind,
        t:k=>k,onSummary:k=>{summary=k},onConfirm:()=>assert.fail('No confirmation on failed probe')})))
      await click('检测本机 Azure CLI 账号')
      assert.equal(summary,label)
      assert.notEqual(summary,'connectionConfigured')
    }
    const operations={checkConnection:async()=>({credential:'configured',transport:'unknown',model:'interrupted',reason:'timeout',checkedAt:'2026-01-01T00:00:00.000Z',elapsedMs:200})}
    await React.act(async()=>mount.render(React.createElement(controls.ProviderConnectionControl,{
      operations,provider:'azure',models:[{id:'synthetic-deployment'}],disabled:false,revision:1,t:k=>k,onSummary:k=>{summary=k}})))
    await click('connectionTest')
    assert.equal(summary,'connectionInterrupted')
    assert.match(box.textContent,/connectionInterrupted/)
    assert.doesNotMatch(box.textContent,/connectionNotTested/)
  }
  console.log('PASS: key/reference status, account capability, stale reply and error handling (synthetic read-only component tests)')
} finally {if(mount)await React.act(async()=>mount.unmount());dom.window.close()}
