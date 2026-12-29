import test from 'node:test';
import assert from 'node:assert/strict';
import {readFile,cp,mkdtemp,rm,writeFile} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {fileURLToPath} from 'node:url';
import {expectedMirrorFiles,readVerifiedProviderMirror} from './read-mirror.mjs';
import {createHash} from 'node:crypto';
import {readProviderSources,renderProvider} from '../build-provider.mjs';
import {portComposer,portSavedCopilotHost,portSignin} from './port-native.mjs';

const getFile=f=>readFile(new URL(f,import.meta.url));
const lock=JSON.parse(await getFile('./source.lock.json'));
const hasProviderTestSource=!!process.env.PAIR_PROVIDER_SOURCE||process.env.PAIR_PROVIDER_INPUT_MODE==='mirror';
test('checked-in Community mirror verifies every locked host and UI source byte',async()=>{
  const mirror=await readVerifiedProviderMirror({revision:lock.providerRevision,files:Object.keys(expectedMirrorFiles)});
  assert.equal(Object.keys(mirror).length,12);
  let bytes=0;
  for(const [p,b] of Object.entries(mirror)){assert.equal(createHash('sha256').update(b).digest('hex'),expectedMirrorFiles[p]);bytes+=b.length}
  assert.equal(bytes,150671);
});
test('mirror fails closed on stale commit, tamper, extra file or rehashed manifest',async t=>{
  const folder=await mkdtemp(join(tmpdir(),'pair-provider-mirror-test-')); t.after(()=>rm(folder,{recursive:true,force:true}));
  const mirrorRoot=join(folder,'copy');await cp(fileURLToPath(new URL('./verified-source-mirror/',import.meta.url)),mirrorRoot,{recursive:true});
  const files=Object.keys(expectedMirrorFiles), options={revision:lock.providerRevision,files,mirrorRoot};
  await assert.rejects(readVerifiedProviderMirror({...options,revision:'1'.repeat(40)}),/revision stale/);
  await writeFile(join(mirrorRoot,'extra'),'synthetic');
  await assert.rejects(readVerifiedProviderMirror(options),/unexpected\/missing/);
  await rm(join(mirrorRoot,'extra'));
  const manifest=JSON.parse(await readFile(join(mirrorRoot,'mirror.json'),'utf8'));
  const item=manifest.files[0], replacement=Buffer.from('synthetic modified source');
  await writeFile(join(mirrorRoot,item.path),replacement);
  await assert.rejects(readVerifiedProviderMirror(options),/length mismatch|bytes differ/);
  item.bytes=replacement.length;item.sha256=createHash('sha256').update(replacement).digest('hex');
  await writeFile(join(mirrorRoot,'mirror.json'),JSON.stringify(manifest));
  await assert.rejects(readVerifiedProviderMirror(options),/manifest differs from source lock/);
});

test('pre-fix source recipe agrees with the ordinary 0.3 release at the native LLM entry', async()=>{
  const c=JSON.parse(await getFile('../../../integration/paired-native-web-030/release/mac-20261215/composition.lock.json'));
  const walk=x=>x && typeof x==='object' && (Object.values(x).includes(lock.releaseAdapterSha256) || Object.values(x).some(walk));
  assert.ok(walk(c)); // Do not derive a new "golden" from just-generated code.
  assert.equal(createHash('sha256').update(await getFile('./native-package.json')).digest('hex'),lock.output['package.json']);
  const frozen=await getFile('./azure/package-lock.json');assert.equal(createHash('sha256').update(frozen).digest('hex'),lock.azureLockSha256);
  for(const [path,p] of Object.entries(JSON.parse(frozen).packages)) if(path) {
    assert.equal(new URL(p.resolved).origin,'https://registry.npmjs.org');
    assert.match(p.integrity,/^sha512-/);
  }
});
test('reject an unpinned Git commit or escaped path before accessing any repository',async()=>{
  await assert.rejects(readProviderSources({revision:'HEAD',files:['src/module.ts']}),/Unpinned/);
  for(const f of ['../index','.git/config','src//index','C:\\keys','/a','--config=evil']) {
    await assert.rejects(readProviderSources({revision:lock.providerRevision,files:[f]}),/Invalid provider source/);
  }
});
test('Community builds reject alternate private worktrees and default to source-only verified inputs',async()=>{
  await assert.rejects(readProviderSources({revision:lock.providerRevision,files:['src/dsh-native-source.mjs'],providerSource:'not-allowed'}),/only the checked-in/);
  const out=await readProviderSources({revision:lock.providerRevision,files:['src/dsh-native-source.mjs']});
  assert.equal(createHash('sha256').update(out['src/dsh-native-source.mjs']).digest('hex'),lock.providerInputs['src/dsh-native-source.mjs']);
});
test('published native pin keeps the independently reviewed composition digest and both native faces',async()=>{
  assert.equal(lock.providerRevision,lock.uiRevision);
  assert.match(lock.providerRevision,/^[a-f0-9]{40}$/);
  assert.match(lock.reviewedCompositionSha256,/^[a-f0-9]{64}$/);
  assert.notEqual(lock.reviewedCompositionSha256,lock.releaseAdapterSha256);
  const {execFileSync}=await import('node:child_process');
  const checkedRef=ref=>{
    assert.match(ref,/^refs\/heads\/[a-z0-9./-]+$/);
    execFileSync('git',['check-ref-format',ref],{stdio:'pipe',windowsHide:true});
  };
  checkedRef('refs/heads/integration/pi-core-0.3-rc1-test');
  for(const invalid of ['refs/tags/pair-v0.3.0','refs/heads/foo..bar','refs/heads/foo//bar','refs/heads/foo.lock','refs/heads/foo~bar'])
    assert.throws(()=>checkedRef(invalid));
  if(lock.localCandidate !== true) checkedRef(lock.providerPublishedRef);
});
test('legacy source that does not match its expected insertion points is not ported',()=>{
  assert.throws(()=>portComposer('unknown'),/Unexpected provider/);
  assert.throws(()=>portSignin('unknown'),/Unexpected provider/);
  assert.throws(()=>portSavedCopilotHost('unknown'),/Unexpected host/);
});
test('regenerate and verify all pinned outputs from verified Community inputs',{skip:!process.env.PAIR_PROVIDER_TEST_UPSTREAM || !hasProviderTestSource},async()=>{
  const result=await renderProvider({upstream:process.env.PAIR_PROVIDER_TEST_UPSTREAM,providerSource:process.env.PAIR_PROVIDER_SOURCE});
  assert.deepEqual(Object.keys(result).sort(),Object.keys(lock.output).sort());
  for(const [f,v] of Object.entries(result)) assert.equal(createHash('sha256').update(v).digest('hex'),lock.output[f],f);
});

// The active native adapter must route only the explicitly selected CLI mode;
// generated UI and Host are hashed from the same Provider commit.
test('Azure CLI and Qwen ASR native Host and Models UI compose together from pinned inputs',{skip:!process.env.PAIR_PROVIDER_TEST_UPSTREAM || !hasProviderTestSource},async()=>{
  const {composeModelsUI}=await import('../prepare-models-ui.mjs');
  const upstream=process.env.PAIR_PROVIDER_TEST_UPSTREAM;
  const providerSource=process.env.PAIR_PROVIDER_SOURCE;
  const result=await renderProvider({upstream,providerSource});
  // Existing source adapter generation must still pass all locks.
  assert.match(result['native-dsh.mjs'],/authMode === "azure-cli"/);
  assert.match(result['native-dsh.mjs'],/azureCli\.getToken\(profile\.azureSso, signal\)/);
  assert.match(result['native-dsh.mjs'],/azureSso\.getSaved\(profile\.azureSso, signal\)/);
  assert.match(result['native-dsh.mjs'],/azureCliCatalogAvailable\(profile\)/);
  assert.match(result['provider-account-wire.mjs'].toString(),/azureCliStatus/);
  const names=['src/dsh-native-models-editor.mjs','src/native-dsh-auth/ProviderAccountControl.tsx','src/native-dsh-auth/provider-account-wire.mjs','src/dsh-live-discovery.mjs'];
  const inputs=await readProviderSources({upstream,providerSource,revision:lock.uiRevision,files:names});
  // The exact pristine vendor input stays separate from a normally patched build.
  // composeModelsUI verifies all five individual locked stock source hashes.
  const sourceFiles=Object.fromEntries(await Promise.all(['ModelsSection.tsx','ProviderEditor.tsx','operations.ts','locales.ts','ModelListEditor.tsx'].map(async f=>[f,(await getFile('../../../vendor/dsh/packages/client/ui-settings-models/src/client/'+f)).toString().replaceAll('\r\n','\n')])));
  const output=await composeModelsUI(inputs,sourceFiles);
  const expected=JSON.parse(await getFile('../models-ui/outputs.json'));
  for(const [f,v] of Object.entries(output))assert.equal(createHash('sha256').update(v).digest('hex'),expected[f],f);
  assert.match(output['ProviderEditor.tsx'],/AzureCliAccountControl/);
  assert.match(output['operations.ts'],/pairProviderAccounts\/azureCliStatus/);
  assert.match(result['native-dsh.mjs'],/ctx.provide\("pairQwenAsr"/);
  assert.match(result['native-dsh.mjs'],/models.filter\(model => !isQwenAsrOnly\(model.id\)\)/);
  assert.match(result['qwen-asr.mjs'].toString(),/data:audio\/wav;base64,/);
  assert.match(output['ProviderEditor.tsx'],/props.provider === 'qwen-bailian'.*credentialOnly/s);
  assert.match(output['ProviderEditor.tsx'],/speechRecognitionModel/);
  assert.equal((output['locales.ts'].match(/pairSpeechRecognitionModel:/g)??[]).length,8);
  assert.ok(result['provider-connection-test.mjs']);
  assert.ok(result['model-discovery.mjs']);
  assert.match(result['native-dsh.mjs'],/discoverScopedGoModels/);
  assert.match(result['native-dsh.mjs'],/discoverQwenModels/);
  assert.match(result['native-dsh.mjs'],/discoverCopilotModels/);
  assert.match(result['native-dsh.mjs'],/prepareCall\(provider, model, checkSignal\)/);
  assert.match(result['provider-account-wire.mjs'].toString(),/checkConnection/);
  assert.match(result['provider-account-remotes.mjs'].toString(),/ownerConnectionCheck/);
  assert.match(output['ProviderEditor.tsx'],/ProviderConnectionControl/);
  assert.match(output['operations.ts'],/pairProviderAccounts\/checkConnection/);
  assert.match(output['ModelListEditor.tsx'],/pairDiscoveryEpoch/);
  assert.equal((output['locales.ts'].match(/connectionTitle:/g)??[]).length,8);
  assert.equal((output['locales.ts'].match(/copilotSavedAccount:/g)??[]).length,8);
  assert.equal((output['locales.ts'].match(/connectionBillingRequired:/g)??[]).length,8);
  assert.equal((output['locales.ts'].match(/copilotSaveRouteFirst:/g)??[]).length,8);
  assert.equal((output['locales.ts'].match(/copilotSaveModelsFirst:/g)??[]).length,8);
  assert.match(output['ProviderEditor.tsx'],/pairCopilotRouteDirty.*githubCopilot/);
  assert.match(output['ProviderEditor.tsx'],/routeBlockedReason=\{pairCopilotRouteDirty/);
  assert.match(output['ProviderEditor.tsx'],/modelBlockedReason=\{pairCopilotModelsDirty/);
  assert.match(output['PairProviderStatus.tsx'],/provider === 'github-copilot' \? 'copilotSavedAccount' : 'accountSignedIn'/);
  assert.match(output['ProviderEditor.tsx'],/CopilotAccountPanel/);
  assert.match(output['ProviderEditor.tsx'],/pairAzureRouteDirty.*pathOps/);
  assert.match(output['ProviderEditor.tsx'],/key=\{pairAzureRouteDirty\?'azure-pending':'saved'\}/);
  assert.match(output['ProviderAccountControl.tsx'].toString(),/✓ 已确认账号 · 待保存/);
  assert.match(result['provider-account-wire.mjs'].toString(),/billing-required/);
  assert.match((await getFile('../models-ui/provider-account-wire.d.mts')).toString(),/checkConnection.*CheckReply,CheckArgs/);


});

test('static model input hints are exact pinned Pi public metadata, not live/account inventory',
  {skip:!process.env.PAIR_PROVIDER_TEST_UPSTREAM&&!process.env.PAIR_PROVIDER_PI_TEST_TARGET},async()=>{
  const { verifyProviderPiTarget, catalogFor } = await import('./pi/runtime.mjs');
  const root=process.env.PAIR_PROVIDER_PI_TEST_TARGET??join(process.env.PAIR_PROVIDER_TEST_UPSTREAM,'.pair-source-deps/provider-pi-1.12.0/node_modules/@earendil-works/pi-ai');
  await verifyProviderPiTarget(root);
  assert.deepEqual(JSON.parse(await getFile('../models-ui/static-catalog.json')),await catalogFor(root));
});


test('RC1 composition restores exactly the two 1.12-supported Google fields without widening provider routes', async()=>{
  const {verifyPiInputs}=await import('./pi/runtime.mjs');
  await verifyPiInputs();
  assert.equal(lock.piRuntime.version,'1.12.0');
  assert.equal(lock.piRuntime.upstreamCommit,'145f6b3a1f9239e82e587ad60a17290227ae1b55');
  assert.equal(lock.piRuntime.standaloneCandidatePublished,false);
  assert.equal(lock.piRuntime.standaloneCandidateRevision,'2c87f71ff348fcf8efc56f650bb40ea8cd57bd07');
  assert.equal(JSON.parse(await getFile('./native-package.json')).dependencies['@earendil-works/pi-ai'],'1.12.0');
  if (process.env.PAIR_PROVIDER_TEST_UPSTREAM && hasProviderTestSource) {
    const {['native-dsh.mjs']:src}=await renderProvider({upstream:process.env.PAIR_PROVIDER_TEST_UPSTREAM});
    assert.match(src,/const GOOGLE_COMPAT_GATE = \{\s*supportsStrictMode: "offer",\s*thinkingConfig: "offer",\s*requiresToolCallId: "offer"\s*\}/);
    assert.match(src,/thinkingConfig: z.union\(GOOGLE_THINKING_CONFIGS\)/);
    assert.match(src,/requiresToolCallId: z\.boolean\(\)/);
    assert.match(src,/const pairNativeRoutes = new Set\(\["github-copilot","azure","qwen-bailian","opencode-go"\]\)/);
    assert.match(src,/if \(!pairNativeRoutes.has\(provider\)\)/);
  }
});
