import assert from 'node:assert/strict';
import { test } from 'node:test';
import { composeDshModelBundle } from '../src/dsh-bundle-composition.mjs';

const approvedStock = `- id: base
  plugins:
    - id: llm-pi-ai
      name: '@deepseek-ai/dsh-llm-pi-ai'
    - id: llm-deepseek
      name: '@deepseek-ai/dsh-llm-deepseek-api-key'
    - id: llm-deepseek-account
      name: '@deepseek-ai/dsh-llm-deepseek-account'
    - id: deepseek-auth
      name: '@deepseek-ai/dsh-deepseek-auth'
    - id: agent-loop
      name: '@pair/agent-runtime/factory'
`;

test('PAIR replaces model registrations only, preserving DSH settings IDs and the PAIR factory', () => {
  assert.equal(composeDshModelBundle(approvedStock, { primary: true }), `- id: base
  plugins:
    - id: llm-pi-ai
      name: '@pair/llm-provider/native-dsh'
    - id: deepseek-auth
      name: '@deepseek-ai/dsh-deepseek-auth'
    - id: agent-loop
      name: '@pair/agent-runtime/factory'
`);
});

test('PAIR refuses an unrecognized model bundle instead of dropping new settings', () => {
  assert.throws(() => composeDshModelBundle(approvedStock.replace("llm-pi-ai'\n","llm-pi-ai'\n      config: {}\n"), { primary: true }), /ENTRY_CHANGED/);
  assert.throws(() => composeDshModelBundle(approvedStock + approvedStock, { primary: true }), /ENTRY_CHANGED/);
  assert.throws(() => composeDshModelBundle('', { primary: true }), /COMPOSITION_CHANGED/);
});

test('other bundles without a stock model module remain unchanged', () => {
  const unrelated = "- id: transport\n  name: '@deepseek-ai/dsh-web'\n";
  assert.equal(composeDshModelBundle(unrelated), unrelated);
});

test('PAIR uses the native onboarding switch and an explicit approved default', async () => {
  const {composeDshFirstRun} = await import('../src/dsh-bundle-composition.mjs');
  const base='        provider: deepseek-official\n        model: deepseek-flash\n';
  const web="    - id: ui-settings-models\n      name: '@deepseek-ai/dsh-client-ui-settings-models'\n";
  const result=composeDshFirstRun(base,web,{provider:'opencode-go',model:'deepseek-v4.1-flash'});
  assert.equal(result.base,'        provider: "opencode-go"\n        model: "deepseek-v4.1-flash"\n');
  assert.equal(result.web,web+'      config:\n        credentialOnboarding: false\n');
  assert.throws(()=>composeDshFirstRun(base,web,{provider:'deepseek-official',model:'deepseek-flash'}),/DEFAULT_INVALID/);
});

test('runtime composition binds the Cordis entry to this install and refuses a relocated symlink', async () => {
  const {composeInstalledDshModelBundle}=await import('../src/dsh-installed-model-bundle.mjs');
  const {mkdtemp,mkdir,rm,symlink,writeFile}=await import('node:fs/promises');
  const {tmpdir}=await import('node:os');
  const {join}=await import('node:path');
  const base=await mkdtemp(join(tmpdir(),'pair-provider-root-'));
  try {
    const root=join(base,"Disk's runtime"),pkg=join(root,'node_modules','@pair','llm-provider');
    await mkdir(pkg,{recursive:true});
    await writeFile(join(pkg,'native-dsh.mjs'),'export {}');
    await writeFile(join(pkg,'package.json'),JSON.stringify({name:'@pair/llm-provider',exports:{'./native-dsh':'./native-dsh.mjs'}}));
    const result=await composeInstalledDshModelBundle(approvedStock,root);
    assert.match(result,/name: 'file:\/\/[^\n]*Disk%27s%20runtime\/node_modules\/@pair\/llm-provider\/native-dsh\.mjs'/);
    assert.match(result,/@pair\/agent-runtime\/factory/);
    const elsewhere=join(base,'other.mjs');
    await writeFile(elsewhere,'export {}');
    await rm(join(pkg,'native-dsh.mjs'));
    await symlink(elsewhere,join(pkg,'native-dsh.mjs'));
    await assert.rejects(composeInstalledDshModelBundle(approvedStock,root),/INSTALL_NOT_LOCAL/);
  } finally { await rm(base,{recursive:true,force:true}); }
});
