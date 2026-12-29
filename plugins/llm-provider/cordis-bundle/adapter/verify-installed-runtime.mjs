// Developer fixture audit for an installed addon package; no credentials or
// profile config access. Supply exact isolated package dir and pinned donor.
import {createHash} from 'node:crypto';
import {readFile,realpath,lstat,readdir} from 'node:fs/promises';
import {join,dirname,relative,sep,resolve} from 'node:path';
import assert from 'node:assert/strict';
const [installedArg,donorArg]=process.argv.slice(2);
if(!installedArg||!donorArg)throw Error('Usage: verify-installed-runtime.mjs <isolated installed package dir> <reviewed donor>');
const installed=await realpath(resolve(installedArg)), donor=await realpath(resolve(donorArg));
const json=async path=>JSON.parse(await readFile(path,'utf8'));
const sha=async path=>createHash('sha256').update(await readFile(path)).digest('hex');
const pkg=await json(join(installed,'package.json'));
assert.equal(pkg.name,'@pair/llm-provider-bundle');
assert.equal(pkg.exports['./addon'],'./adapter/addon.mjs');
assert(!pkg.exports['./adapter']&&!pkg.exports['./pair-adapter']);
let packagesChecked=0;const pins={};
for(const [sdk,lockHash] of Object.entries({'@earendil-works/pi-ai':'e04e6dcf4dbb9c5c7cf4a41f55e7a15d7669bd6b3fa85004233b3ce3791e1fe3','@azure/identity':'d157e37de230f8abfc3d1febcb2d67b322d00f7ee8a9e5769f21bc9cb78357d9'})){
  const oldSdk=await realpath(join(donor,'node_modules',sdk));
  const lockPath=join(dirname(dirname(dirname(oldSdk))),'package-lock.json');
  assert.equal(await sha(lockPath),lockHash);
  const lock=await json(lockPath);
  const sdkRoot=join(installed,'node_modules',sdk);
  pins[sdk]=lock.packages['node_modules/'+sdk].version;
  for(const [key,meta] of Object.entries(lock.packages)){
    if(!key)continue;
    const local = key==='node_modules/'+sdk ? sdkRoot :
      key.startsWith('node_modules/'+sdk+'/node_modules/') ? join(sdkRoot,key.slice(('node_modules/'+sdk+'/').length)) :
      join(sdkRoot,key);
    const pkgMeta=await json(join(local,'package.json'));
    assert.equal(pkgMeta.version,meta.version,'version mismatch: '+key);
    assert.equal(await realpath(local),local,'nonphysical bundled dependency: '+key);
    packagesChecked++;
  }
}
const compatSha=await sha(join(installed,'node_modules/@earendil-works/pi-ai/dist/api/openai-completions.js'));
assert.equal(compatSha,'b6ea6be516096191b0f7f3ae8e64727370a3262a4f9f0152fc20cfe979788d0c');
assert.equal(await sha(join(installed,'adapter/licenses/DSH-MIT.txt')),'ebb4f09972aee8608be255debaf78451a68e95c290f55c240dec2ecfa16ea6be');
assert.equal(await sha(join(installed,'adapter/licenses/PI-MIT.txt')),'4780a6e9d4b2213784027092b8f305d49059728495fab1ddb93f3c6fb8b283c7');
const actualDeps=(await readdir(join(installed,'node_modules'))).filter(name=>name!=='.bin').sort();
assert.deepEqual(actualDeps,['@azure','@earendil-works']);
assert.deepEqual(await readdir(join(installed,'node_modules/@azure')),['identity']);
assert.deepEqual(await readdir(join(installed,'node_modules/@earendil-works')),['pi-ai']);
const tarFiles=await readdir(join(installed,'adapter'));
assert(!tarFiles.includes('stock.mjs')&&!tarFiles.includes('pair.mjs')&&!tarFiles.includes('provider-account-wire.mjs'));
const receipt=await json(join(installed,'adapter/adapter-receipt.json'));
for(const [name,hash] of Object.entries(receipt.files))assert.equal(await sha(join(installed,'adapter',name)),hash,'generated adapter member drift');
console.log(JSON.stringify({version:pkg.version,packagesChecked,sdkPins:pins,compatSha,hostPeersDuplicated:false,legacyAdapterShipped:false,adapterSha:receipt.files['addon.mjs'],licenses:true},null,2));
