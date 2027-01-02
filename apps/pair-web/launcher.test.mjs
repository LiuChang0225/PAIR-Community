import test from 'node:test'
import assert from 'node:assert/strict'
import {readFile,writeFile,mkdir,mkdtemp,rm,symlink,realpath} from 'node:fs/promises'
import {tmpdir} from 'node:os'
import {execFileSync,spawnSync} from 'node:child_process'
import {createHash} from 'node:crypto'
import { dirname, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'
import {parsePort, launchArgs, productLaunchEnvironment} from '../../scripts/pair-web.mjs'
import {dshCommit, lockSha, factoryDigest, nativeLayers, verifyFactoryPiDependencies, applyLockedPatch, applySettingsVoiceAndLinkRemovalSources} from './composition.mjs'
import {upstreamLock} from './upstream.mjs'
import {applyProductPresetIdentitySources,readProductPresetIdentitySources} from '../../packages/host-integration/product-preset-identity/compose.mjs'
import {applyProductChatStatusSources,readProductChatStatusSources} from '../../packages/host-integration/product-chat-status/compose.mjs'
import {applyProductSidebarBrandSources,readProductSidebarBrandSources} from '../../packages/host-integration/product-sidebar-brand/compose.mjs'
import {applyProductShellLayoutSources,readProductShellLayoutSources} from '../../packages/host-integration/product-shell-layout/compose.mjs'
const base = dirname(fileURLToPath(import.meta.url))
const root = fileURLToPath(new URL('../../',import.meta.url)), patches = resolve(root,'patches/dsh')
test('auto port with strict numeric, local-only endpoint',()=>{
 for(const [inValue,want] of [[undefined,'0'],['000','0'],['49275','49275'],['65535','65535']]) assert.equal(parsePort(inValue),want)
 for(const bad of ['-1','65536','a','','0.0.0.0','1e3','80; echo bad']) assert.throws(()=>parsePort(bad))
})
test('PAIR source launch always opts out of upstream Session/feedback and product analytics, without mutating parent',()=>{
 const inherited={DSH_TELEMETRY_DISABLED:'',dsh_telemetry_disabled:'',DSH_TELEMETRY_MODE:'FEEDBACK,PRODUCT',Dsh_Telemetry_Mode:'PRODUCT',PATH:'/example/bin',OTHER:'value'}
 const original={...inherited}
 assert.deepEqual(productLaunchEnvironment(inherited),{PATH:'/example/bin',OTHER:'value',DSH_TELEMETRY_DISABLED:'1',DSH_TELEMETRY_MODE:'DISABLED'})
 assert.deepEqual(inherited,original)
 assert.deepEqual(productLaunchEnvironment({}),{DSH_TELEMETRY_DISABLED:'1',DSH_TELEMETRY_MODE:'DISABLED'})
})
test('Windows is a native argv array, no shell, no launcher conversion, no insecure listener',()=>{
 const cli='C:\\Users\\A B\\pair test\\apps\\cli\\lib\\bin.js'
 const args=launchArgs({cli,platform:'win32',open:false})
 assert.equal(args[0],cli); assert.deepEqual(args.slice(-4),['--host','127.0.0.1','--port','0'])
 assert(!args.some(a=>/powershell|cmd\.exe|\.sh$|--mock|--disable-auth/i.test(a)))
 assert.equal(args.filter(a=>a==='--patch').length,4)
})
test('ordinary web with PAIR overlays only, including Settings and no Standard knowledge add-on',async()=>{
 const args=launchArgs({cli:'path with spaces/bin.js',open:true,platform:'darwin',port:'5732'})
 assert.equal(args[0],'--network-family-autoselection-attempt-timeout=1000'); assert(!args.includes('--no-open'))
 assert.equal(args[args.indexOf('--profile')+1],'web')
 assert.equal(nativeLayers.length,4)
 for(const layer of nativeLayers) assert((await readFile(resolve(root,layer),'utf8')).length>0)
})
test('explicit shared source mode orders common runtime before optional Knowledge Lite; ordinary launcher unchanged',()=>{
 const ordinary=launchArgs({cli:'bin.js',platform:'darwin',open:false})
 const common=launchArgs({cli:'bin.js',platform:'darwin',open:false,documentRuntime:true})
 const both=launchArgs({cli:'bin.js',platform:'darwin',open:false,documentRuntime:true,kbLite:true})
 assert.equal(ordinary.filter(x=>x==='--patch').length,4)
 assert.equal(common.filter(x=>x==='--patch').length,5)
 assert.equal(both.filter(x=>x==='--patch').length,6)
 assert(common.some(x=>x.endsWith('35-document-processing.patch.yml')))
 assert(both.findIndex(x=>x.endsWith('35-document-processing.patch.yml'))<both.findIndex(x=>x.endsWith('40-kb-lite.patch.yml')))
 assert.throws(()=>launchArgs({cli:'bin.js',platform:'darwin',kbLite:true}),/shared document runtime/i)
 assert.throws(()=>launchArgs({cli:'bin.js',platform:'win32',documentRuntime:true}),/Mac/i)
})
test('old standalone Python option and incomplete shared-runtime selectors fail before any source preparation or work creation',async t=>{
 const parent=await mkdtemp(resolve(tmpdir(),'pair-dev-selector-'));t.after(()=>rm(parent,{recursive:true,force:true}))
 const work=resolve(parent,'not-created'),launcher=resolve(root,'scripts/pair-web.mjs')
 const invoke=args=>spawnSync(process.execPath,[launcher,...args,'--work',work],{encoding:'utf8',timeout:10000})
 for(const [args,msg] of [
  [['prepare','--kb-lite-python','/some/python'],/standalone Python.*not supported/i],
  [['prepare','--document-runtime-root',parent],/provide both/i],
  [['prepare','--document-runtime-manifest-sha256','a'.repeat(64)],/provide both/i],
  [['prepare','--document-runtime-root',parent,'--document-runtime-manifest-sha256','x'],/manifest.*SHA-256/i],
  [['start','--document-runtime-root',parent,'--document-runtime-manifest-sha256','a'.repeat(64)],/only.*prepare/i],
 ]){
  const result=invoke(args);assert.equal(result.status,1,result.stderr);assert.match(result.stderr,msg)
  await assert.rejects(readFile(resolve(work,'pair-source-build.json')),{code:'ENOENT'})
 }
})
test('pins match original platform source manifest',async()=>{
 assert.equal(dshCommit,upstreamLock.commit);assert.equal(lockSha,upstreamLock.pnpmLockSha256)
 const mac=JSON.parse(await readFile(resolve(root,'packages/agent-factory/variants/darwin/factory-variant.lock.json')))
 const ordinary=JSON.parse(await readFile(resolve(root,'packages/agent-factory/factory-inputs.lock.json')))
 assert.equal(factoryDigest('darwin'),mac.expectedFactorySha256);assert.equal(factoryDigest('win32'),ordinary.expectedFactorySha256)
 assert.notEqual(factoryDigest('darwin'),factoryDigest('win32'))
})

test('factory Pi tuple rejects mixed versions and alias into a provider root',async t=>{
 const parent=await mkdtemp(resolve(tmpdir(),'pair-factory-private-tuple-'));t.after(()=>rm(parent,{recursive:true,force:true}))
 const upstream=await realpath(parent),scope=resolve(upstream,'.pair-build-deps/pi/node_modules/@earendil-works'),factory=resolve(upstream,'.pair-factory'),version='1.12.0'
 const manifests=new Map()
 for(const name of ['pi-agent-core','pi-ai','pi-schema','pi-telemetry']){
  const path=resolve(scope,name,'package.json'),edges=name==='pi-agent-core'?['pi-ai','pi-schema']:name==='pi-ai'?['pi-schema','pi-telemetry']:[]
  const manifest={name:'@earendil-works/'+name,version,dependencies:Object.fromEntries(edges.map(d=>['@earendil-works/'+d,version]))}
  await mkdir(dirname(path),{recursive:true});await writeFile(path,JSON.stringify(manifest));manifests.set(name,{path,manifest})
 }
 const alias=resolve(factory,'node_modules/@earendil-works/pi-ai')
 await mkdir(dirname(alias),{recursive:true});await symlink(resolve(scope,'pi-ai'),alias,process.platform==='win32'?'junction':'dir')
 await writeFile(resolve(factory,'package.json'),JSON.stringify({dependencies:{'@earendil-works/pi-ai':version}}))
 await writeFile(resolve(factory,'factory-build.verified.json'),JSON.stringify({
  piAgentCore:version,piAiExternal:version,piSchema:version,piTelemetry:version,
  piAgentCoreSource:'145f6b3a1f9239e82e587ad60a17290227ae1b55',factorySha256:factoryDigest(process.platform)}))
 await verifyFactoryPiDependencies({upstream})
 const {path,manifest}=manifests.get('pi-schema')
 await writeFile(path,JSON.stringify({...manifest,version:'1.9.0'}))
 await assert.rejects(verifyFactoryPiDependencies({upstream}),/Factory Pi version drift/)
 await writeFile(path,JSON.stringify(manifest))
 const donor=resolve(upstream,'provider-pi-ai');await mkdir(donor)
 await writeFile(resolve(donor,'package.json'),JSON.stringify(manifests.get('pi-ai').manifest))
 await rm(alias);await symlink(donor,alias,process.platform==='win32'?'junction':'dir')
 await assert.rejects(verifyFactoryPiDependencies({upstream}),/outside its private dependency root/)
})

test('native Git-format settings patch cannot be silently skipped in a nested source archive', async t=>{
  const parent=await mkdtemp(resolve(tmpdir(),'pair-web-patch-root-'))
  // Reproduce the native Windows runner's inherited global autocrlf policy
  // without reading or writing an actual user/system Git config.
  const saved=Object.fromEntries(['GIT_CONFIG_GLOBAL','GIT_CONFIG_NOSYSTEM'].map(k=>[k,process.env[k]]))
  t.after(async()=>{
    for(const [key,value] of Object.entries(saved))if(value===undefined)delete process.env[key];else process.env[key]=value
    await rm(parent,{recursive:true,force:true})
  })
  const globalConfig=resolve(parent,'isolated-global.gitconfig')
  await writeFile(globalConfig,'[core]\n  autocrlf = true\n')
  process.env.GIT_CONFIG_GLOBAL=globalConfig;process.env.GIT_CONFIG_NOSYSTEM='1'
  assert.equal(execFileSync('git',['config','--global','--get','core.autocrlf'],{cwd:parent,encoding:'utf8'}).trim(),'true')
  const nested=resolve(parent,'nested source','upstream'), file=resolve(nested,'settings.txt')
  await mkdir(nested,{recursive:true})
  execFileSync('git',['init','--quiet'],{cwd:parent})
  const input='stock\n',expected='trimmed\n',sha=s=>createHash('sha256').update(s).digest('hex')
  await writeFile(file,input)
  const patch=resolve(parent,'settings.patch')
  await writeFile(patch,'diff --git a/settings.txt b/settings.txt\n--- a/settings.txt\n+++ b/settings.txt\n@@ -1 +1 @@\n-stock\n+trimmed\n')
  const lock={'settings.txt':[sha(input),sha(expected)]}
  // Direct Git with the synthetic inherited config reproduces the CRLF
  // hash from the failing Windows CI. Restore the exact stock bytes, then
  // prove the production helper's scoped config preserves locked LF bytes.
  execFileSync('git',['apply','--no-index','--whitespace=nowarn',patch],{
    cwd:nested,env:{...process.env,GIT_CEILING_DIRECTORIES:dirname(nested)}})
  const converted=await readFile(file)
  assert.equal(converted.toString(),'trimmed\r\n')
  assert.equal(sha(converted),'1a627ec268aaaacc122deed6310453a5133b98119f7b76b7a7ba5b3fd254dc09')
  await writeFile(file,input)
  await applyLockedPatch(nested,patch,lock)
  assert.equal(await readFile(file,'utf8'),expected)
  assert.equal(sha(await readFile(file)),'d0cdf1ef1500baa252a540ce6d38a7d78f1845773febb40cca73a8d276faa76d')
  await applyLockedPatch(nested,patch,lock) // verified idempotent
  assert.equal(await readFile(file,'utf8'),expected)
  await writeFile(file,'custom\n')
  await assert.rejects(applyLockedPatch(nested,patch,lock),/differs from its lock/u)
})

test('pinned Creator product copy keeps all supported locales while branding PAIR', {
  skip: !process.env.PAIR_WEB_TEST_DSH_SOURCE,
}, async t => {
  const parent=await realpath(await mkdtemp(resolve(tmpdir(),'pair-web-creator-copy-')))
  t.after(()=>rm(parent,{recursive:true,force:true}))
  const upstream=process.env.PAIR_WEB_TEST_DSH_SOURCE
  const lock=JSON.parse(await readFile(resolve(patches,'native-ui-and-presets.lock.json'),'utf8'))
  const {rows}=await readProductPresetIdentitySources()
  const localePath='packages/client/ui-agent-preset/src/client/locales.ts'
  const fromStock=file=>execFileSync('git',['show',dshCommit+':'+file],{cwd:upstream})
  for(const path of new Set([...Object.keys(lock),...rows.map(row=>row.target)])){
    const dest=resolve(parent,path)
    await mkdir(dirname(dest),{recursive:true})
    await writeFile(dest,fromStock(path))
  }
  const stock=fromStock(localePath).toString('utf8').split('\n')
  const target=/^\s*'?\b(?:sectionIntro|createPluginDescription|presetCordisDescription)\b'?:/
  const expected=stock.map((line,index)=>{
    if ((target.test(line)||target.test(stock[index-1]??'')&&stock[index-1].trimEnd().endsWith(':'))&&line.includes('DSH')) {
      return line.replace('DSH','PAIR')
    }
    return line
  })
  assert.equal(expected.filter((line,index)=>line!==stock[index]).length,24,'eight pinned locales, only three Creator-facing keys')
  await applyLockedPatch(parent,resolve(patches,'native-ui-and-presets.patch'),lock)
  assert.deepEqual(await applyProductPresetIdentitySources(parent),{changed:true,files:10})
  assert.equal(await readFile(resolve(parent,localePath),'utf8'),expected.join('\n'))
})

test('direct native preset identity cohort refuses partial application before writes',async t=>{
  const parent=await realpath(await mkdtemp(resolve(tmpdir(),'pair-preset-identity-')))
  t.after(()=>rm(parent,{recursive:true,force:true}))
  const {rows}=await readProductPresetIdentitySources()
  assert.equal(rows.length,10)
  const stock=await Promise.all(rows.map(row=>readFile(resolve(root,'vendor/dsh',row.target))))
  for(const [i,row] of rows.entries()){
    const dest=resolve(parent,row.target);await mkdir(dirname(dest),{recursive:true});await writeFile(dest,stock[i])
  }
  const contents=()=>Promise.all(rows.map(row=>readFile(resolve(parent,row.target))))
  await writeFile(resolve(parent,rows[0].target),rows[0].body)
  const mixed=await contents()
  await assert.rejects(applyProductPresetIdentitySources(parent),/differs from locked input/)
  assert.deepEqual(await contents(),mixed)
  await writeFile(resolve(parent,rows[0].target),stock[0])
  assert.deepEqual(await applyProductPresetIdentitySources(parent),{changed:true,files:10})
  assert.deepEqual(await contents(),rows.map(row=>row.body))
  assert.deepEqual(await applyProductPresetIdentitySources(parent),{changed:false,files:10})
  await assert.rejects(applyProductPresetIdentitySources(resolve(root,'vendor/dsh')),/separate physical build tree/)
})

test('direct native chat status cohort refuses partial application before writes',async t=>{
  const parent=await realpath(await mkdtemp(resolve(tmpdir(),'pair-chat-status-')))
  t.after(()=>rm(parent,{recursive:true,force:true}))
  const {rows}=await readProductChatStatusSources()
  assert.equal(rows.length,3)
  const stock=await Promise.all(rows.map(row=>readFile(resolve(root,'vendor/dsh',row.target))))
  for(const [i,row] of rows.entries()){
    const dest=resolve(parent,row.target);await mkdir(dirname(dest),{recursive:true});await writeFile(dest,stock[i])
  }
  const contents=()=>Promise.all(rows.map(row=>readFile(resolve(parent,row.target))))
  await writeFile(resolve(parent,rows[0].target),rows[0].body)
  const mixed=await contents()
  await assert.rejects(applyProductChatStatusSources(parent),/differs from locked input/)
  assert.deepEqual(await contents(),mixed)
  await writeFile(resolve(parent,rows[0].target),stock[0])
  assert.deepEqual(await applyProductChatStatusSources(parent),{changed:true,files:3})
  assert.deepEqual(await contents(),rows.map(row=>row.body))
  assert.deepEqual(await applyProductChatStatusSources(parent),{changed:false,files:3})
  await assert.rejects(applyProductChatStatusSources(resolve(root,'vendor/dsh')),/separate physical build tree/)
})

test('direct native sidebar brand cohort refuses partial application before writes',async t=>{
  const parent=await realpath(await mkdtemp(resolve(tmpdir(),'pair-sidebar-brand-')))
  t.after(()=>rm(parent,{recursive:true,force:true}))
  const {rows}=await readProductSidebarBrandSources()
  assert.equal(rows.length,3)
  const stock=await Promise.all(rows.map(row=>readFile(resolve(root,'vendor/dsh',row.target))))
  for(const [i,row] of rows.entries()){
    const dest=resolve(parent,row.target);await mkdir(dirname(dest),{recursive:true});await writeFile(dest,stock[i])
  }
  const contents=()=>Promise.all(rows.map(row=>readFile(resolve(parent,row.target))))
  await writeFile(resolve(parent,rows[0].target),rows[0].body)
  const mixed=await contents()
  await assert.rejects(applyProductSidebarBrandSources(parent),/differs from locked input/)
  assert.deepEqual(await contents(),mixed)
  await writeFile(resolve(parent,rows[0].target),stock[0])
  assert.deepEqual(await applyProductSidebarBrandSources(parent),{changed:true,files:3})
  assert.deepEqual(await contents(),rows.map(row=>row.body))
  assert.deepEqual(await applyProductSidebarBrandSources(parent),{changed:false,files:3})
  await assert.rejects(applyProductSidebarBrandSources(resolve(root,'vendor/dsh')),/separate physical build tree/)
})

test('direct native shell layout cohort refuses partial application before writes',async t=>{
  const parent=await realpath(await mkdtemp(resolve(tmpdir(),'pair-shell-layout-')))
  t.after(()=>rm(parent,{recursive:true,force:true}))
  const {rows}=await readProductShellLayoutSources()
  assert.equal(rows.length,4)
  const stock=await Promise.all(rows.map(row=>readFile(resolve(root,'vendor/dsh',row.target))))
  for(const [i,row] of rows.entries()){
    const dest=resolve(parent,row.target);await mkdir(dirname(dest),{recursive:true});await writeFile(dest,stock[i])
  }
  const contents=()=>Promise.all(rows.map(row=>readFile(resolve(parent,row.target))))
  await writeFile(resolve(parent,rows[0].target),rows[0].body)
  const mixed=await contents()
  await assert.rejects(applyProductShellLayoutSources(parent),/differs from locked input/)
  assert.deepEqual(await contents(),mixed)
  await writeFile(resolve(parent,rows[0].target),stock[0])
  assert.deepEqual(await applyProductShellLayoutSources(parent),{changed:true,files:4})
  assert.deepEqual(await contents(),rows.map(row=>row.body))
  assert.deepEqual(await applyProductShellLayoutSources(parent),{changed:false,files:4})
  await assert.rejects(applyProductShellLayoutSources(resolve(root,'vendor/dsh')),/separate physical build tree/)
})

test('RC1 source Web preserves prior scope rather than mounting upstream default CUA',async()=>{
  const text=await readFile(new URL('./profiles/product.patch.yml',import.meta.url),'utf8')
  assert.match(text,/^- id: ui-cua\n  disabled: true$/m)
  assert.match(text,/^- id: cua-runtime\n  disabled: true$/m)
})

test('RC1 product keeps history reader separate and default new session indexing and remote telemetry disabled',async()=>{
 const product=await readFile(resolve(base,'profiles/product.patch.yml'),'utf8')
 for(const id of ['session-search-sqlite','session-telemetry-otel','session-log-deepseek','desktop-product-telemetry','product-analytics'])
   assert.match(product,new RegExp(`^- id: ${id}\\n  disabled: true$`,'m'))
 assert.match(product,/id: pair-workflow-history\n      name: '@pair\/workflow-history'/)
 const manifest=JSON.parse(await readFile(resolve(base,'profiles/product-package.json'),'utf8'))
 const history=JSON.parse(await readFile(resolve(root,'plugins/workflow-history/package.json'),'utf8'))
 assert.equal(manifest.dependencies[history.name],history.version)
 assert.equal(history.license,'MIT')
 assert.deepEqual(history.peerDependencies,{'@deepseek-ai/cordis':'workspace:~'})
 const {verifyWorkflowHistorySource}=await import('./build-plugins.mjs')
 assert.equal(Object.keys(verifyWorkflowHistorySource(resolve(root,'plugins/workflow-history')).files).length,6)
 const env=productLaunchEnvironment({DSH_TELEMETRY_MODE:'PRODUCT'})
 assert.equal(env.DSH_TELEMETRY_DISABLED,'1');assert.equal(env.DSH_TELEMETRY_MODE,'DISABLED')
})

// A product account entry is not a model-provider credential flow. The historic
// Mac recipe stays byte-pinned; the active native overlay owns current UI trim.
test('current native trim gives signed-out users direct Settings and permanent upload policy',async()=>{
  const patch=await readFile(resolve(patches,'settings-trim.patch'),'utf8');
  const section=patch.split('diff --git ').find(s=>s.startsWith('a/packages/client/ui-settings-account/src/client/AccountMenu.tsx '));
  assert(section);assert.match(section,/^-.*id: 'signin'/m);assert.match(section,/^\+ +: \[\]\),/m);
  assert.match(section,/open=\{signedIn && open\}/);assert.match(section,/aria-haspopup=\{signedIn \? 'menu' : 'dialog'\}/);
  assert.match(section,/else \{ trigger.current\?\.focus\(\); openSettings\(\) \}/);
  assert.doesNotMatch(section,/^\+.*id: 'signin'/m);assert.match(section,/id: 'signout'/);assert.match(section,/id: 'settings'/);
  const composition=await readFile(resolve(base,'composition.mjs'),'utf8');
  assert.match(composition,/join\(patches,'settings-trim.patch'\)/);
  const historical=await readFile(resolve(root,'integration/paired-native-web-030/release/mac-20261215/patches/settings-trim.patch'));
  assert.equal(createHash('sha256').update(historical).digest('hex'),'7fcbd3ba27a394afa0ca13b1f196dbc91a853170573bb73059cbc30916f8415f');
});

test('native Settings trim exposes direct Settings, keeps sign-out and denies canonical log upload', {skip:!process.env.PAIR_WEB_TEST_DSH_SOURCE}, async t=>{
  const parent=await mkdtemp(resolve(tmpdir(),'pair-account-menu-'));t.after(()=>rm(parent,{recursive:true,force:true}));
  const lock=JSON.parse(await readFile(resolve(patches,'settings-trim.lock.json'),'utf8'));
  for(const path of Object.keys(lock)){const dest=resolve(parent,path);await mkdir(dirname(dest),{recursive:true});await writeFile(dest,execFileSync('git',['show',dshCommit+':'+path],{cwd:process.env.PAIR_WEB_TEST_DSH_SOURCE}));}
  await applyLockedPatch(parent,resolve(patches,'settings-trim.patch'),lock);
  const source=await readFile(resolve(parent,'packages/client/ui-settings-account/src/client/AccountMenu.tsx'),'utf8');
  assert.match(source,/id: 'settings'/);assert.match(source,/id: 'signout'/);
  assert.match(source,/signedIn \? \[\{ id: 'signout'.*\n +: \[\]\),/);
  assert.doesNotMatch(source,/id: 'signin'|beginSignIn|IconUserOutlineRegular/);
  assert.match(source,/SignInDialog/); // underlying UI/service is not deleted
  assert.match(source,/open=\{signedIn && open\}/);
  assert.match(source,/aria-label=\{t\(signedIn \? 'menu' : 'settings'\)\}/);
  assert.match(source,/aria-keyshortcuts=\{signedIn \? undefined : settingsShortcut\?\.aria\}/);
  assert.doesNotMatch(source,/t\('more'\)|IconEllipsis/);
  const host=await readFile(resolve(parent,'packages/session/session-log-deepseek/src/index.ts'),'utf8');
  assert.match(host,/enabled: z.boolean\(\).default\(false\).volatile\(\)/);
  assert.match(host,/const PAIR_SESSION_LOG_UPLOAD_ALLOWED = false/);
  const guard=host.indexOf('if (!PAIR_SESSION_LOG_UPLOAD_ALLOWED) return');
  assert(guard>host.indexOf("registerHeader('x-deepseek-harness-subagent-parent-session-id'")&&guard<host.indexOf('const customEndpoints = parseCustomEndpoints')&&guard<host.indexOf("register('dsh_session_log'"));
  const client=await readFile(resolve(parent,'packages/client/ui-settings-session-log/src/client/index.ts'),'utf8');
  assert.match(client,/export function apply\(_ctx: Context\): void \{\}/);
  assert.doesNotMatch(client,/ctx\.slots|ctx\.configForms/);
  await applyLockedPatch(parent,resolve(patches,'settings-trim.patch'),lock);
  const historical=await readFile(resolve(root,'integration/paired-native-web-030/release/mac-20261215/patches/settings-trim.patch'));
  assert.equal(createHash('sha256').update(historical).digest('hex'),'7fcbd3ba27a394afa0ca13b1f196dbc91a853170573bb73059cbc30916f8415f');
});

// Independent host patch: reconstruct exactly the four reviewed RC1 files,
// verify apply + idempotence and fail closed on drift. No platform picker opens.
test('RC1 Windows picker IPC patch lands on its exact upstream snapshot', {skip:!process.env.PAIR_WEB_TEST_DSH_SOURCE}, async t=>{
  const parent=await mkdtemp(resolve(tmpdir(),'pair-win32-picker-ipc-'));t.after(()=>rm(parent,{recursive:true,force:true}));
  const lock=JSON.parse(await readFile(resolve(patches,'win32-picker-ipc.lock.json'),'utf8'));
  const paths=Object.keys(lock);
  assert.equal(paths.length,4);assert(paths.every(path=>path.startsWith('packages/host/directory-picker-native/')));
  for(const other of ['native-ui-and-presets.lock.json','settings-trim.lock.json','voice/voice.lock.json']){
    const entries=JSON.parse(await readFile(resolve(patches,other),'utf8'));
    assert(!paths.some(path=>Object.hasOwn(entries,path)),'Windows picker patch overlaps '+other);
  }
  for(const path of paths){const dest=resolve(parent,path);await mkdir(dirname(dest),{recursive:true});await writeFile(dest,execFileSync('git',['show',dshCommit+':'+path],{cwd:process.env.PAIR_WEB_TEST_DSH_SOURCE}));}
  const patch=resolve(patches,'win32-picker-ipc.patch');
  await applyLockedPatch(parent,patch,lock);
  await applyLockedPatch(parent,patch,lock);
  await writeFile(resolve(parent,paths[0]),'drift\n');
  await assert.rejects(applyLockedPatch(parent,patch,lock),/differs from its lock/u);
})
test('RC1 Inspector CSS virtual module IDs are relocated through locked source patch', {skip:!process.env.PAIR_WEB_TEST_DSH_SOURCE}, async t=>{
  const parent=await mkdtemp(resolve(tmpdir(),'pair-inspector-css-'));t.after(()=>rm(parent,{recursive:true,force:true}));
  const lock=JSON.parse(await readFile(resolve(patches,'inspector-css-path.lock.json'),'utf8'));
  const [path]=Object.keys(lock);
  assert.equal(path,'packages/experimental/inspector/scripts/devtools/vite.ts');
  for(const other of ['native-ui-and-presets.lock.json','settings-trim.lock.json','voice/voice.lock.json','win32-picker-ipc.lock.json']){
    const entries=JSON.parse(await readFile(resolve(patches,other),'utf8'));assert(!Object.hasOwn(entries,path));
  }
  const dest=resolve(parent,path);await mkdir(dirname(dest),{recursive:true});
  await writeFile(dest,execFileSync('git',['show',dshCommit+':'+path],{cwd:process.env.PAIR_WEB_TEST_DSH_SOURCE}));
  const patch=resolve(patches,'inspector-css-path.patch');
  await applyLockedPatch(parent,patch,lock);await applyLockedPatch(parent,patch,lock);
  const patched=await readFile(dest,'utf8');assert(patched.includes("css:${sourcePath.slice(0, -3)}.mjs"));
  assert(patched.includes("normalized !== name"));assert(patched.includes("name.startsWith('../')"));
  await writeFile(dest,'drift\n');await assert.rejects(applyLockedPatch(parent,patch,lock),/differs from its lock/u);
})

// Exact RC1 local linked bundle removal guard; the package-specific native tests
// exercise the pnpm-exit-zero residual link and foreign/nonlink safety cases.
test('RC1 plugin link removal patch follows voice and verifies the exact final snapshot',{skip:!process.env.PAIR_WEB_TEST_DSH_SOURCE},async t=>{
 const parent=await mkdtemp(resolve(tmpdir(),'pair-plugin-link-remove-'));t.after(()=>rm(parent,{recursive:true,force:true}));
 const lock=JSON.parse(await readFile(resolve(patches,'plugin-link-removal.lock.json'),'utf8'));
 const voice=JSON.parse(await readFile(resolve(patches,'voice/voice.lock.json'),'utf8'));
 const settings=JSON.parse(await readFile(resolve(patches,'settings-trim.lock.json'),'utf8'));
 const paths=Object.keys(lock);assert.equal(paths.length,4);assert(paths.every(path=>path.startsWith('packages/boot/plugin-manager/')));
 const overlaps=paths.filter(path=>voice[path]);assert.deepEqual(overlaps,['packages/boot/plugin-manager/src/index.ts']);
 assert.equal(lock[overlaps[0]][0],voice[overlaps[0]][1]);
 for(const entries of [settings,...await Promise.all(['native-ui-and-presets.lock.json','win32-picker-ipc.lock.json'].map(async name=>JSON.parse(await readFile(resolve(patches,name),'utf8'))))])
   assert(!paths.some(path=>Object.hasOwn(entries,path)),'Unexpected link removal overlap');
 for(const path of new Set([...Object.keys(voice),...Object.keys(settings),...paths])){const dest=resolve(parent,path);await mkdir(dirname(dest),{recursive:true});await writeFile(dest,execFileSync('git',['show',dshCommit+':'+path],{cwd:process.env.PAIR_WEB_TEST_DSH_SOURCE}));}
 const settingsPatch=resolve(patches,'settings-trim.patch');await applySettingsVoiceAndLinkRemovalSources(parent,settingsPatch);await applySettingsVoiceAndLinkRemovalSources(parent,settingsPatch);
 await writeFile(resolve(parent,paths[0]),'drift\n');await assert.rejects(applySettingsVoiceAndLinkRemovalSources(parent,settingsPatch),/differs from its lock/u);
})
