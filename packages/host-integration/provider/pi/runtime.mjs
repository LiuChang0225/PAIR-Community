// Native Provider dependency island, independent from the RC4 donor and
// PAIR Agent factory. Only exact registry packages + the reviewed RC4 compat port.
import assert from 'node:assert/strict';
import {execFile} from 'node:child_process';
import {createHash} from 'node:crypto';
import {copyFile,lstat,mkdir,mkdtemp,readFile,realpath,rename,rm,writeFile} from 'node:fs/promises';
import {basename,dirname,isAbsolute,join,relative,sep} from 'node:path';
import {fileURLToPath,pathToFileURL} from 'node:url';
import {promisify} from 'node:util';
import {patchCompat,verifyPatchedCompat} from './compat-patch.mjs';

const assets=fileURLToPath(new URL('./',import.meta.url));
const pin=JSON.parse(await readFile(new URL('../source.lock.json',import.meta.url),'utf8')).piRuntime;
const sha=bytes=>createHash('sha256').update(bytes).digest('hex');
const json=async p=>JSON.parse(await readFile(p,'utf8'));
const run=promisify(execFile);
const inside=(root,p)=>{const r=relative(root,p);return r!==''&&!isAbsolute(r)&&r!=='..'&&!r.startsWith('..'+sep);};
export const piVersion='1.12.0';
const required=['@earendil-works/pi-ai','@earendil-works/pi-schema','@earendil-works/pi-telemetry'];
const target=stage=>join(stage,'node_modules','@earendil-works','pi-ai');
const compatPath=stage=>join(target(stage),'dist','api','openai-completions.js');
export async function verifyPiInputs(){
  assert.equal(pin.version,piVersion);
  for(const file of ['package.json','package-lock.json','compat-patch.mjs','runtime.mjs','PI-MIT.txt']) {
    assert.equal(sha(await readFile(join(assets,file))),pin.files[file],'Unreviewed Pi runtime input '+file);
  }
  const manifest=await json(join(assets,'package.json'));
  const lock=await json(join(assets,'package-lock.json'));
  assert.deepEqual(manifest.dependencies,{'@earendil-works/pi-ai':piVersion});
  assert.deepEqual(lock.packages[''].dependencies,manifest.dependencies);
  for(const [path,pkg] of Object.entries(lock.packages))if(path){
    assert.equal(new URL(pkg.resolved).origin,'https://registry.npmjs.org','Unapproved Pi dependency registry');
    assert.match(pkg.integrity,/^sha512-/);
  }
  for(const name of required){assert.equal(lock.packages['node_modules/'+name].version,piVersion);}
  assert.equal(lock.packages['node_modules/'+required[0]].dependencies[required[1]],piVersion);
  assert.equal(lock.packages['node_modules/'+required[0]].dependencies[required[2]],piVersion);
}
async function verifyInstalled(stage,patched=true){
  assert.equal(await realpath(stage),stage,'Pi runtime stage must be physical');
  for (const file of ['package.json','package-lock.json']) {
    assert.equal(sha(await readFile(join(stage,file))),pin.files[file],'Pi runtime stage lock drift');
  }
  for(const name of required){
    const pkg=join(stage,'node_modules',name);
    assert.equal(await realpath(pkg),pkg,'Nonphysical Pi dependency '+name);
    const meta=await json(join(pkg,'package.json'));
    assert.equal(meta.name,name);assert.equal(meta.version,piVersion);
    if(patched)assert.equal(sha(await readFile(join(pkg,'PAIR-UPSTREAM-LICENSE.txt'))),pin.files['PI-MIT.txt'],'Pi upstream license missing');
    // npm installs these exact packages once, in the dependency island.
    const nested=join(target(stage),'node_modules',name);
    try{await lstat(nested);assert.fail('Duplicate nested Pi dependency '+name);}
    catch(e){if(e.code!=='ENOENT')throw e;}
  }
  if(patched)verifyPatchedCompat(await readFile(compatPath(stage)));
  return target(stage);
}
export async function verifyProviderPiTarget(piTarget){
  await verifyPiInputs();
  assert.equal(await realpath(piTarget),piTarget,'Pi target must be physical');
  const stage=dirname(dirname(dirname(piTarget)));
  assert.equal(piTarget,target(stage),'Invalid Pi runtime target layout');
  return verifyInstalled(stage);
}
function npmCli(){
  const bin=dirname(process.execPath);
  // Use npm bundled with the reviewed Node toolchain, not an arbitrary PATH binary.
  const candidates=[join(bin,'node_modules','npm','bin','npm-cli.js'),join(bin,'..','lib','node_modules','npm','bin','npm-cli.js')];
  return Promise.any(candidates.map(async p=>{const st=await lstat(p);assert(st.isFile()&&basename(p)==='npm-cli.js');return p;}));
}
export async function prepareProviderPi({upstream}){
  await verifyPiInputs();
  upstream=await realpath(upstream);
  const deps=join(upstream,'.pair-source-deps');
  await mkdir(deps,{recursive:true});assert.equal(await realpath(deps),deps);
  const destination=join(deps,'provider-pi-'+piVersion);
  assert(inside(upstream,destination));
  try{
    await lstat(destination);
    return verifyInstalled(destination); // No adoption of stale or incomplete stage.
  }catch(error){if(error.code!=='ENOENT')throw error;}
  const stage=await mkdtemp(join(deps,'.provider-pi-stage-'));
  try{
    for(const file of ['package.json','package-lock.json'])await copyFile(join(assets,file),join(stage,file));
    await run(process.execPath,[await npmCli(),'ci','--prefer-offline','--ignore-scripts','--no-audit','--no-fund','--registry=https://registry.npmjs.org'],
      {cwd:stage,windowsHide:true,maxBuffer:8*1024*1024});
    await verifyInstalled(stage,false);
    const file=compatPath(stage);assert.equal(await realpath(file),file);
    await writeFile(file,patchCompat(await readFile(file)));
    for(const name of required)await writeFile(join(stage,'node_modules',name,'PAIR-UPSTREAM-LICENSE.txt'),await readFile(join(assets,'PI-MIT.txt')),{flag:'wx'});
    await verifyInstalled(stage);
    await rename(stage,destination);
    return verifyInstalled(destination);
  }catch(error){
    await rm(stage,{recursive:true,force:true});
    if(error.stderr)throw Error('Frozen native Provider Pi npm ci failed; use the pinned public packages with the reviewed Node toolchain.');
    throw error;
  }
}

export async function catalogFor(piTarget){
  const pkg=await json(join(piTarget,'package.json'));
  assert.equal(pkg.name,'@earendil-works/pi-ai');assert.equal(pkg.version,piVersion);
  const entry=join(piTarget,pkg.exports['./providers/*'].import.replace('*','all'));
  const {getBuiltinModels}=await import(pathToFileURL(entry));
  const catalogs=Object.fromEntries(['github-copilot','opencode-go','azure','qwen-bailian'].map(provider=>[
    provider,getBuiltinModels(provider).map(({id,name,contextWindow,maxTokens,input})=>({id,name,contextWindow,maxTokens,inputModalities:[...input]})).sort((a,b)=>a.id<b.id?-1:a.id>b.id?1:0)]));
  return {source:'@earendil-works/pi-ai/providers/all#getBuiltinModels',piVersion,catalogs};
}
