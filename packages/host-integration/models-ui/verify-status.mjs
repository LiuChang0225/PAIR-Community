// Component tests only: no live profile, login, network, keys or model calls.
import assert from 'node:assert/strict'
import {createRequire} from 'node:module'
import {readFileSync} from 'node:fs'
import {join,resolve} from 'node:path'
import vm from 'node:vm'
const [source, flag, ...extra]=process.argv.slice(2)
if(!source || (flag!==undefined && flag!=='--bundle') || extra.length)
  throw Error('Usage: node verify-status.mjs <prepared upstream source directory> [--bundle]')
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
  const input=readFileSync(new URL('PairProviderStatus.tsx',import.meta.url),'utf8')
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
  assert.equal(await show({status:async()=>({authorized:false})},3),'pairSignedOut')
  await React.act(async()=>resolveOld({authorized:true}))
  assert.equal(box.textContent,'pairSignedOut')
  assert.equal(await show({status:async()=>({authorized:true})},4),'accountSignedIn')
  assert.equal(await show({status:async()=>{throw Error('unavailable')}},5),'pairUnknown')
  assert.equal(await show({status:async()=>({authorized:true})},6,'github-copilot'),'copilotSavedAccount')
  assert.equal(await show({status:async()=>({authorized:false})},7,'github-copilot'),'pairSignedOut')
  console.log('PASS: key/reference status, account capability, stale reply and error handling (synthetic read-only component tests)')
} finally {if(mount)await React.act(async()=>mount.unmount());dom.window.close()}
