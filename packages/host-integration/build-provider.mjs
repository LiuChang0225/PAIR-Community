// Native PAIR provider, from versioned sources. See provider/README.md.
import { execFile } from 'node:child_process';
import { createHash } from 'node:crypto';
import { copyFile, lstat, mkdir, mkdtemp, readFile, realpath, rename, rm, symlink, writeFile } from 'node:fs/promises';
import { createRequire } from 'node:module';
import { basename, dirname, isAbsolute, join, relative, resolve, sep } from 'node:path';
import { fileURLToPath } from 'node:url';
import { promisify } from 'node:util';
import { portComposer, portSavedCopilotHost, portSignin, portLiveDiscovery } from './provider/port-native.mjs';
import { upstreamLock } from '../../apps/pair-web/upstream.mjs';
import { prepareProviderPi, verifyProviderPiTarget } from './provider/pi/runtime.mjs';
import { canonicalLock, renderCanonicalProvider } from './provider/canonical-runtime.mjs';
import { readVerifiedProviderMirror } from './provider/read-mirror.mjs';

const run = promisify(execFile);
const assets = fileURLToPath(new URL('./provider/', import.meta.url));
const lock = JSON.parse(await readFile(join(assets, 'source.lock.json')));
const sha = b => createHash('sha256').update(b).digest('hex');
const json = async p => JSON.parse(await readFile(p, 'utf8'));
const exists = async p => { try { await lstat(p); return true; } catch (e) { if (e.code === 'ENOENT') return false; throw e; } };
const verify = (name, body, hash) => { if (sha(body) !== hash) throw Error('PAIR provider input or output did not match the source lock: '+name); };
const inside = (dir,p) => { const r=relative(dir,p); return r!=='' && !isAbsolute(r) && r!=='..' && !r.startsWith('..'+sep); };
const git = (cwd,args) => run('git', ['-C',cwd,...args], {encoding:'buffer',windowsHide:true,maxBuffer:16*1024*1024,
  env: {...process.env,GCM_INTERACTIVE:'never',GIT_TERMINAL_PROMPT:'0'}});

// Both the provider host and Models UI use the same content cache. A local
// authorized clone is optional; read its committed objects, never dirty files.
export async function readProviderSources({upstream,revision,files,providerSource = process.env.PAIR_PROVIDER_SOURCE}) {
  if (![lock.providerRevision,lock.uiRevision].includes(revision)) throw Error('Unpinned PAIR provider revision');
  if (!Array.isArray(files) || !files.length || files.some(f=> typeof f!=='string' || !/^[A-Za-z0-9_.\/-]+$/.test(f) ||
     f.startsWith('/') || f.split('/').some(s=>!s || s==='.' || s==='..' || s.toLowerCase()==='.git'))) throw Error('Invalid provider source file list');
  // Default to checked-in source. No private repository fetch fallback.
  const inputMode=process.env.PAIR_PROVIDER_INPUT_MODE ?? (providerSource ? 'git' : 'mirror');
  if(inputMode!==undefined && inputMode!=='git' && inputMode!=='mirror') throw Error('Invalid PAIR_PROVIDER_INPUT_MODE (git or mirror)');
  if(inputMode==='mirror') {
    if(providerSource)throw Error('Choose either the verified Provider mirror or PAIR_PROVIDER_SOURCE, not both');
    return readVerifiedProviderMirror({revision,files});
  }
  // The public product never fetches another PAIR repository. An explicit
  // authorized local checkout remains a legacy source provenance audit input.
  if(!providerSource)throw Error('Explicit local Provider source required for git audit; Community builds use the checked-in mirror.');
  const cache=resolve(providerSource);
  const has=async()=>{try{await git(cache,['cat-file','-e',revision+'^{commit}']);return true}catch{return false}};
  if (!await has()) throw Error('The authorized PAIR_PROVIDER_SOURCE Git repository lacks commit '+revision);
  const result=Object.create(null);
  for (const f of files) {
    try {result[f]=(await git(cache,['cat-file','blob',revision+':'+f])).stdout;}
    catch {throw Error('Cannot read pinned provider file '+f+' at '+revision);}
  }
  return result;
}

export async function renderProvider({upstream,providerSource}) {
  const files=Object.keys(lock.providerInputs);
  const inputs=await readProviderSources({upstream,revision:lock.providerRevision,files,providerSource});
  for(const f of files) verify(f,inputs[f],lock.providerInputs[f]);
  const u=async f=>readFile(join(upstream,'packages','llm','llm-pi-ai',f));
  const ds=JSON.parse(await u('package.json'));
  if(ds.name!=='@deepseek-ai/dsh-llm-pi-ai'||ds.version!==upstreamLock.packageVersion||lock.upstreamCommit!==upstreamLock.commit)
    throw Error('Expected the pinned DSH '+upstreamLock.packageVersion+' pi-ai source workspace');
  const donor=await u('lib/index.js'); verify('stock DSH model adapter before PAIR transformation',donor,lock.upstreamAdapterSha256);
  const source=portComposer(inputs['src/dsh-native-source.mjs'].toString());
  const {composeDshNativeProvider} = await import('data:text/javascript;base64,'+Buffer.from(source).toString('base64'));
  const ts = createRequire(join(upstream,'package.json'))('typescript');
  if (!['6.0.3','5.9.3'].includes(ts.version)) throw Error('Unexpected TypeScript version in the DSH workspace: '+ts.version);
  const emit=f=>ts.transpileModule(inputs[f].toString(),{compilerOptions:{target:ts.ScriptTarget.ES2022,module:ts.ModuleKind.ESNext,newLine:ts.NewLineKind.LineFeed}}).outputText;
  const {composeDshLiveDiscovery}=await import('data:text/javascript;base64,'+
    Buffer.from(portLiveDiscovery(inputs['src/dsh-live-discovery.mjs'].toString())).toString('base64'));
  const reviewed=composeDshLiveDiscovery(composeDshNativeProvider(donor.toString(),ds.version),ds.version);
  // Publishing the input does not change the reviewed bytes or the archived release anchor.
  verify('reviewed native model composition before the PAIR Copilot patch',reviewed,
    lock.reviewedCompositionSha256 ?? lock.releaseAdapterSha256);
  const output={
    'native-dsh.mjs': portSavedCopilotHost(reviewed),
    'dsh-provider-signin.mjs': portSignin(inputs['src/dsh-provider-signin.mjs'].toString()),
    'dsh-azure-native.mjs': inputs['src/dsh-azure-native.mjs'],
    'qwen-asr.mjs': inputs['src/qwen-asr.mjs'],
    'model-discovery.mjs': inputs['src/model-discovery.mjs'],
    'provider-connection-test.mjs': inputs['src/provider-connection-test.mjs'],
    'provider-account-remotes.mjs': emit('src/native-dsh-auth/provider-account-remotes.ts'),
    'provider-account-wire.mjs': inputs['src/native-dsh-auth/provider-account-wire.mjs'],
    'azure-auth.mjs': emit('src/native-dsh-auth/azure-auth.ts'),
    'package.json':await readFile(join(assets,'native-package.json')),
  };
  for(const [f,b] of Object.entries(output)) verify(f,b,lock.output[f]);
  return output;
}

const npmCli=async () => {
  const bin=dirname(process.execPath);
  for (const p of [process.env.npm_execpath,join(bin,'node_modules','npm','bin','npm-cli.js'),join(bin,'..','lib','node_modules','npm','bin','npm-cli.js'),join(bin,'..','node_modules','npm','bin','npm-cli.js')]) {
    if (p && basename(p)==='npm-cli.js' && await exists(p)) return p;
  }
  throw Error('Install the supported Node.js distribution including npm, or launch from npm run.');
};
async function npmAzure(directory) {
  const frozen=await readFile(join(assets,'azure','package-lock.json')); verify('Azure SDK dependency lock',frozen,lock.azureLockSha256);
  const cwd=await mkdtemp(join(directory,'azure-'));
  await copyFile(join(assets,'azure','package.json'), join(cwd,'package.json'));
  await writeFile(join(cwd,'package-lock.json'), frozen);
  try {
    await run(process.execPath,[await npmCli(),'ci','--ignore-scripts','--no-audit','--no-fund'],{cwd,windowsHide:true,maxBuffer:8*1024*1024});
  } catch (e) {
    await rm(cwd,{recursive:true,force:true}); // Only the mkdtemp directory we created above.
    // npm's raw stderr can echo credentialed registry URLs; do not forward it.
    throw Error(e.message.startsWith('Install the supported')?e.message:'Frozen Azure SDK npm ci failed. Ensure the configured npm registry/cache contains the pinned public packages (no additional provider credentials are required).');
  }
  return join(cwd,'node_modules','@azure','identity');
}
async function targets(upstream, packageSpec, azureTarget, piTarget) {
  const llm=join(upstream,'packages','llm','llm-pi-ai');
  const ret=new Map();
  for (const [name,version] of Object.entries({...packageSpec.peerDependencies,...packageSpec.dependencies})) {
    const candidate=name==='@azure/identity'?azureTarget:name==='@earendil-works/pi-ai'?piTarget:name==='@deepseek-ai/dsh-typert-protocol'?join(upstream,'packages','typert','protocol'):
      name==='zod'?join(upstream,'packages','typert','protocol','node_modules','zod'):join(llm,'node_modules',name);
    const p=await realpath(candidate);
    if(!inside(upstream,p)) throw Error('Unexpected dependency outside this source workspace: '+name);
    const m=await json(join(p,'package.json'));
    if(m.name!==name||m.version!==version) throw Error('Provider requires '+name+'@'+version+', got '+m.name+'@'+m.version);
    ret.set(name,p);
  }
  return ret;
}
async function dirLink(target,link) {
  await mkdir(dirname(link),{recursive:true});
  // A Windows directory junction requires no developer-mode symlink privilege.
  await symlink(process.platform==='win32'?target:relative(dirname(link),target),link,process.platform==='win32'?'junction':'dir');
}

/** Actual module/profile/adapter probes, all using inert data; exported for isolated regression staging. */
export async function verifyNativeProviderStage(stage) {
    await run(process.execPath,['--input-type=module','-e', `
      import assert from 'node:assert/strict';
      import {Config,PiAiAdapter} from './native-dsh.mjs';
      import {azureNativeProfile} from './dsh-azure-native.mjs';
      await import('@azure/identity');
      const {qwenAsrRoute}=await import('./qwen-asr.mjs');
      // Real generated Cordis adapter service registration with a fixture-only
      // credential source and fetch stub. No account, audio recording or network.
      const {Context}=await import('@deepseek-ai/cordis');
      const {LlmRuntime}=await import('@deepseek-ai/dsh-llm');
      const native=await import('./native-dsh.mjs');
      const asrCtx=new Context();
      asrCtx.plugin(LlmRuntime);
      asrCtx.provide('credentials');
      let asrKey='fixture-asr-key', asrCalls=0;
      asrCtx.set('credentials',{resolve:async name=>{assert.equal(name,'QWEN_BAILIAN_API_KEY');return {value:asrKey}}});
      let asrScope;
      const origFetch=globalThis.fetch;
      globalThis.fetch=async(url,init)=>{
        asrCalls++;
        assert.equal(url,'https://test-workspace.cn-beijing.maas.aliyuncs.com/compatible-mode/v1/chat/completions');
        const body=JSON.parse(init.body);
        assert.equal(body.model,'qwen3-asr-flash');
        assert.equal(init.headers.Authorization,'Bearer fixture-asr-key');
        return Response.json({choices:[{message:{content:'fixture speech'}}]});
      };
      try{
        asrScope=asrCtx.plugin(native,{providers:{'qwen-bailian':{baseURL:'https://test-workspace.cn-beijing.maas.aliyuncs.com/compatible-mode/v1',speechRecognitionModel:'qwen3-asr-flash',models:[{id:'fixture-chat'}]}}});
        await new Promise(resolve=>setImmediate(resolve));
        const asr=asrCtx.get('pairQwenAsr');assert.ok(asr);
        const ready=await asr.status();assert.equal(ready.configured,true);assert.equal(typeof ready.generation,'string');assert.equal(asrCalls,0);
        const wav=Buffer.alloc(46);wav.write('RIFF');wav.writeUInt32LE(38,4);wav.write('WAVEfmt ',8);
        wav.writeUInt32LE(16,16);wav.writeUInt16LE(1,20);wav.writeUInt16LE(1,22);wav.writeUInt32LE(16000,24);
        wav.writeUInt32LE(32000,28);wav.writeUInt16LE(2,32);wav.writeUInt16LE(16,34);wav.write('data',36);wav.writeUInt32LE(2,40);
        const result=await asr.transcribe({audio:wav,language:'auto',generation:ready.generation},new AbortController().signal);
        assert.equal(result.text,'fixture speech');assert.equal(asrCalls,1);
        asrKey='fixture-rotated';
        await assert.rejects(()=>asr.transcribe({audio:wav,language:'auto',generation:ready.generation},new AbortController().signal));
        assert.equal(asrCalls,1);
      }finally{globalThis.fetch=origFetch;await asrScope?.dispose()}

      const {ownerConnectionCheck}=await import('./provider-account-remotes.mjs');
      let fixtureChecks=0;
      const fixtureResult={credential:'configured',transport:'unknown',model:'not-tested',reason:'unsupported',checkedAt:'fixture',elapsedMs:0};
      const fixtureInvoke=async()=>{fixtureChecks++;return fixtureResult;};
      await assert.rejects(()=>ownerConnectionCheck({peer:{principal:{kind:'viewer'}}},fixtureInvoke));
      assert.equal(fixtureChecks,0);
      assert.deepEqual(await ownerConnectionCheck({peer:{principal:{kind:'owner'}}},fixtureInvoke),fixtureResult);
      assert.equal(fixtureChecks,1);

      const speechProfile=Config({providers:{'qwen-bailian':{speechRecognitionModel:'qwen3-asr-flash',
        baseURL:'https://test-workspace.cn-beijing.maas.aliyuncs.com/compatible-mode/v1'}}}).providers.get()['qwen-bailian'];
      assert.equal(speechProfile.speechRecognitionModel,'qwen3-asr-flash');
      assert.equal(qwenAsrRoute(speechProfile).model,'qwen3-asr-flash');
      assert.throws(()=>Config({providers:{'qwen-bailian':{speechRecognitionModel:'not-asr'}}}));

      // Actual DSH Schemastery, not a mock Zod schema. All fixtures are inert.
      const tenantId='11111111-1111-1111-1111-111111111111';
      const cliAccount={tenantId,user:'fixture@example.test',subscriptionId:'22222222-2222-2222-2222-222222222222'};
      const baseURL='https://fixture.openai.azure.com/openai/v1';
      const parse=azureSso=>Config({providers:{azure:{baseURL,azureSso}}}).providers.get().azure;
      const cli=parse({authMode:'azure-cli',tenantId,cliAccount});
      assert.deepEqual(cli.azureSso.cliAccount,cliAccount);assert.equal(cli.azureSso.clientId,undefined);
      assert.equal(azureNativeProfile(cli).api,'openai-responses');
      const entra=parse({tenantId,clientId:'fixture-app'});
      const manifest=JSON.parse(await (await import('node:fs/promises')).readFile('./package.json','utf8'));
      const canonical=manifest.name==='@pair/llm-provider-canonical';
      assert.equal(entra.azureSso.loginMode,canonical?'browser':'device-code');assert.equal(azureNativeProfile(entra).api,'openai-responses');
      if(canonical){
        assert.equal(entra.azureSso.resource,undefined);
        assert.equal(entra.azureSso.entraAccount,undefined);
        const {accountRemote}=await import('./provider-account-wire.mjs');
        assert.equal(Object.keys(accountRemote.methods).filter(key=>key.includes('/azureSetup')).length,8);
      }
      assert.throws(()=>parse({authMode:'invalid-mode',tenantId,cliAccount}));
      assert.throws(()=>azureNativeProfile(parse({authMode:'azure-cli',tenantId,cliAccount:{...cliAccount,tenantId:'bad'}})));
      assert.throws(()=>azureNativeProfile({...cli,baseURL:'https://fixture.openai.azure.com/wrong-path'}));
      // The real adapter's listModels must not acquire a bearer credential in CLI mode.
      let localChecks=0, tokenRequests=0, available=true, selected=cli;
      const adapter=new PiAiAdapter({azureCliCatalogAvailable:async profile=>{assert.equal(profile.azureSso.authMode,'azure-cli');localChecks++;return available;},resolveApiKey:async()=>{tokenRequests++;return 'fixture-only';}});
      adapter.current=()=>({models:{getModels:()=>[{id:'fixture-deployment',name:'fixture',input:['text']}]}});
      adapter.profileOf=()=>selected;
      assert.equal((await adapter.listModels('azure')).length,1);
      available=false;if(canonical)assert.equal((await adapter.listModels('azure')).length,1);else assert.deepEqual(await adapter.listModels('azure'),[]);
      assert.equal(localChecks,2);assert.equal(tokenRequests,0);
      selected=entra;assert.equal((await adapter.listModels('azure')).length,1);
      assert.equal(localChecks,2);assert.equal(tokenRequests,1);
    `],{cwd:stage,windowsHide:true,maxBuffer:2*1024*1024});
  }

export async function buildProvider({root,upstream,providerSource,canonical=false,monorepoProvider}) {
  if (!root || !upstream) throw Error('Expected the PAIR checkout and freshly built DSH source workspace');
  upstream=await realpath(upstream);
  const moduleRoot=join(upstream,'node_modules','@pair'); await mkdir(moduleRoot,{recursive:true});
  if(await realpath(moduleRoot)!==moduleRoot) throw Error('Refusing nonphysical source-dev module root');
  const dest=join(moduleRoot,canonical?'llm-provider-canonical':'llm-provider');
  const spec=await json(join(assets,canonical?'canonical-package.json':'native-package.json'));
  const outputLock=canonical?canonicalLock.output:lock.output;
  if (await exists(dest)) {
    const stats=await lstat(dest);
    if(!stats.isDirectory()||stats.isSymbolicLink()) throw Error('Unexpected pre-existing @pair/llm-provider link or file');
    for(const [file,h] of Object.entries(outputLock)) verify(file,await readFile(join(dest,file)),h);
    const pi=await verifyProviderPiTarget(await realpath(join(dest,'node_modules','@earendil-works','pi-ai')));
    const wanted=await targets(upstream,spec,await realpath(join(dest,'node_modules','@azure','identity')),pi);
    for(const [dep,target] of wanted) if(await realpath(join(dest,'node_modules',dep))!==target) throw Error('Unexpected existing provider dependency '+dep);
    return dest;
  }
  const legacy=await renderProvider({upstream,providerSource});
  const built=canonical?await renderCanonicalProvider({root,upstream,legacy,monorepoProvider}):legacy;
  const deps=join(upstream,'.pair-source-deps');await mkdir(deps,{recursive:true});
  const az=await npmAzure(deps), pi=await prepareProviderPi({upstream}), depMap=await targets(upstream,spec,az,pi);
  const stage=await mkdtemp(join(moduleRoot,'.llm-provider-')); // Same parent depth as final package (relative links survive rename).
  try {
    for(const [name,file] of Object.entries(built)) await writeFile(join(stage,name),file,{flag:'wx'});
    for(const [name,target] of depMap) await dirLink(target,join(stage,'node_modules',name));
    // A real module import from the stage proves package resolution and syntax.
    // Run in a child: it does not start the Agent runtime, authorize, or call any provider.
    await verifyNativeProviderStage(stage);
    await rename(stage,dest);
  } catch (e) {
    await rm(stage,{recursive:true,force:true});
    if(e.stderr) throw Error('Generated PAIR model adapter failed an offline module import: '+(String(e.stderr).match(/(?:Error|SyntaxError)\s*:\s*[^\r\n]*/)?.[0] || 'module error'));
    throw e;
  }
  return dest;
}

/** RC3 host explicitly chooses the canonical package. Old SDK/standalone identity is not installed by this path. */
export const buildCanonicalProvider=options=>buildProvider({...options,canonical:true});
