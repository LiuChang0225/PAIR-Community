#!/usr/bin/env node
import { createHash } from 'node:crypto';
import { mkdir, readFile, writeFile } from 'node:fs/promises';
import { join, resolve, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { donorSha256, transformAdapter } from '../cordis-bundle/adapter/transform.mjs';

const root=dirname(dirname(fileURLToPath(import.meta.url)));
const sha=b=>createHash('sha256').update(b).digest('hex');
// Explicit donor directory, exact RC1 audited native build; output must be new.
const [donorArg, outArg] = process.argv.slice(2);
if(!donorArg || !outArg) throw Error('Usage: node scripts/build-cordis-adapter.mjs <reviewed-generated-provider-directory> <new-package-adapter-directory>');
const donor=resolve(donorArg), out=resolve(outArg);
const entry=await readFile(join(donor,'native-dsh.mjs'),'utf8');
const sharedLock=JSON.parse(await readFile(join(root,'cordis-bundle','adapter','shared-azure-donor-lock.json'),'utf8'));
const shared=sha(entry)===sharedLock['native-dsh.mjs'];
if (sha(entry)!==donorSha256&&!shared) throw Error('BUNDLE_ADAPTER_UNREVIEWED_DONOR');
const manifest=JSON.parse(await readFile(join(donor,'package.json'),'utf8'));
if(manifest.name !== '@pair/llm-provider' || manifest.dependencies?.['@earendil-works/pi-ai'] !== '1.12.0') throw Error('BUNDLE_ADAPTER_DONOR_VERSION');
const legacyLocked={
  'dsh-provider-signin.mjs':'8455607bfe8905052fc0241e4c3d4f8b2ef5c0d763cd30b9d8ae71ff91a6f0ec',
  'qwen-asr.mjs':'444d0e26c160f99b3212a195254ba0f6854628eade54dc06225bc6d8c3b7ae8f',
  'model-discovery.mjs':'d83d47f98b312cd9f117716badd059c2fc2d6c1b2e6245c3798c5f2052d03017',
  'provider-connection-test.mjs':'75427ac129932277e19b2deff98eafbcbe3dabea31c064165c288d45dc8bafee',
  'provider-account-remotes.mjs':'a77243fc4a9b1d610b1f8166a74605c21565dc67ef9c97f09dce73aae5020acb',
  'provider-account-wire.mjs':'c88206f04b3e5bb29da54a6301f731bf8c38f79edd1c6758523f922cbcbacfd6',
  'azure-auth.mjs':'2970fd75a25620a59041a7bbb5db17c56c9994e00b49f5d985e6e1334d7457b7',
};
const locked=shared?Object.fromEntries(Object.entries(sharedLock).filter(([name])=>!['native-dsh.mjs','package.json'].includes(name))):legacyLocked;
if(shared&&sha(await readFile(join(donor,'package.json')))!==sharedLock['package.json'])throw Error('BUNDLE_ADAPTER_UNREVIEWED_DONOR_MEMBER: package.json');
const files = new Map();
for(const [name,hash] of Object.entries(locked)){
  const bytes=await readFile(join(donor,name)); if(sha(bytes)!==hash)throw Error('BUNDLE_ADAPTER_UNREVIEWED_DONOR_MEMBER: '+name);
  files.set(name,bytes);
}
// The frozen native donor is intentionally distinct from the two maintained
// shared modules. Pin and record their real source bytes instead of silently
// replacing reviewed donor members with whatever happens to be in src/.
const sourceOverrides=JSON.parse(await readFile(join(root,'cordis-bundle','adapter','shared-source-overrides.lock.json'),'utf8'));
const overrideNames=['provider-connection-test.mjs','dsh-azure-native.mjs'];
if(sourceOverrides.schema!==1||!/^[a-f0-9]{40}$/.test(sourceOverrides.sourceRevision)||Object.keys(sourceOverrides.files).length!==2)throw Error('BUNDLE_ADAPTER_OVERRIDE_LOCK_INVALID');
for(const name of overrideNames){
  const record=sourceOverrides.files[name];
  if(!record||record.source!=='src/'+name||!/^[a-f0-9]{64}$/.test(record.sha256))throw Error('BUNDLE_ADAPTER_OVERRIDE_LOCK_INVALID');
  const bytes=await readFile(join(root,record.source));
  if(sha(bytes)!==record.sha256)throw Error('BUNDLE_ADAPTER_UNREVIEWED_SOURCE_OVERRIDE: '+name);
  files.set(name,bytes);
}
files.set('addon-bridge.mjs',await readFile(join(root,'cordis-bundle','adapter','addon-bridge.mjs')));
const addonAuth=files.get('azure-auth.mjs').toString();
if(addonAuth.split("credentialKey('llm-pi-ai-azure',").length!==2)throw Error('BUNDLE_ADDON_AUTH_SCOPE_CHANGED');
files.set('addon-azure-auth.mjs',addonAuth.replace("credentialKey('llm-pi-ai-azure',","credentialKey('pair-provider-routes-azure',"));
let addonRemotes=files.get('provider-account-remotes.mjs').toString().replaceAll('pairProviderAccounts','pairIndependentProviderAccounts');
// The addon exposes no nonowner account probe/login surface, including
// direct status. Legacy account RPC is not the authority for new Studio.
const ownerGuard = "if (principalOf(this.ctx.invocation)!==undefined) throw new RemoteError('pairIndependentProviderAccounts/owner-only','Only the local owner can manage addon accounts',{});";
for(const anchor of ['async status(provider, signal) {','async azureCliStatus(provider, signal) {','async *login(provider, signal) {']){
  if(addonRemotes.split(anchor).length!==2)throw Error('BUNDLE_ADDON_REMOTE_CHANGED');
  addonRemotes=addonRemotes.replace(anchor,()=>anchor+'\n'+ownerGuard);
}
files.set('addon-provider-account-remotes.mjs',addonRemotes);
files.set('addon-provider-account-wire.mjs',files.get('provider-account-wire.mjs').toString().replaceAll('pairProviderAccounts','pairIndependentProviderAccounts').replace("const packageName='@pair/llm-provider';","const packageName='@pair/llm-provider-addon-accounts';").replace("'credential-unavailable','model-unavailable'","'credential-unavailable','reauth-required','model-unavailable'"));

const addonOnly=process.env.PAIR_PROVIDER_BUILD_ADDON_ONLY === '1';
if(process.env.PAIR_PROVIDER_BUILD_ADDON_ONLY!==undefined&&!addonOnly)throw Error('BUNDLE_ADAPTER_BUILD_MODE_INVALID');
for(const mode of addonOnly?['addon']:['stock','pair','addon'])files.set(mode+'.mjs',transformAdapter(entry,{mode}));
if(addonOnly)for(const filename of ['azure-auth.mjs','provider-account-remotes.mjs','provider-account-wire.mjs'])files.delete(filename);
const receipt={donorSha256:sha(entry),sharedAzureSetup:shared,sourceOverrides,files:Object.fromEntries([...files].map(([name,body])=>[name,sha(body)]))};
await mkdir(out);
for(const [name,body] of files) await writeFile(join(out,name),body,{flag:'wx'});
await mkdir(join(out,'licenses'));
for(const [name,expected] of Object.entries({'DSH-MIT.txt':'ebb4f09972aee8608be255debaf78451a68e95c290f55c240dec2ecfa16ea6be','PI-MIT.txt':'4780a6e9d4b2213784027092b8f305d49059728495fab1ddb93f3c6fb8b283c7'})) {
  const bytes=await readFile(join(root,'cordis-bundle','adapter','licenses',name)); if(sha(bytes)!==expected)throw Error('BUNDLE_ADAPTER_NOTICE_DRIFT');
  receipt.files['licenses/'+name]=sha(bytes);
  await writeFile(join(out,'licenses',name),bytes,{flag:'wx'});
}
const notice=await readFile(join(root,'cordis-bundle','adapter','NOTICE.md'));
receipt.files['NOTICE.md']=sha(notice);
await writeFile(join(out,'NOTICE.md'),notice,{flag:'wx'});
await writeFile(join(out,'adapter-receipt.json'),JSON.stringify(receipt,null,2)+'\n',{flag:'wx'});
console.log(JSON.stringify(receipt,null,2));
