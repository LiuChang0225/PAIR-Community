#!/usr/bin/env node
// Copy the two previously verified, frozen SDK dependency islands into the
// candidate package, not the host. Host Cordis/service packages remain peers.
import { createHash } from 'node:crypto';
import { cp, lstat, mkdir, readFile, readdir, realpath, stat, writeFile } from 'node:fs/promises';
import { dirname, join, resolve, relative, sep } from 'node:path';
import assert from 'node:assert/strict';

const sha=b=>createHash('sha256').update(b).digest('hex');
const pins=[
  {id:'@earendil-works/pi-ai',version:'1.12.0',lock:'e04e6dcf4dbb9c5c7cf4a41f55e7a15d7669bd6b3fa85004233b3ce3791e1fe3'},
  {id:'@azure/identity',version:'4.13.1',lock:'d157e37de230f8abfc3d1febcb2d67b322d00f7ee8a9e5769f21bc9cb78357d9'},
];
const compat='b6ea6be516096191b0f7f3ae8e64727370a3262a4f9f0152fc20cfe979788d0c';
const license='4780a6e9d4b2213784027092b8f305d49059728495fab1ddb93f3c6fb8b283c7';
const parts=name=>name.split('/');
const json=async path=>JSON.parse(await readFile(path,'utf8'));
const hasOwn=(obj,key)=>Object.prototype.hasOwnProperty.call(obj,key);
async function regularTree(root) {
  const h=createHash('sha256'); let files=0, bytes=0;
  async function visit(dir) {
    for (const name of (await readdir(dir)).sort()) {
      if(name==='.bin'||name==='.package-lock.json')continue;
      const path=join(dir,name); const meta=await lstat(path);
      const rel=relative(root,path).split(sep).join('/');
      if(meta.isSymbolicLink()||(!meta.isFile()&&!meta.isDirectory()))throw Error('SDK tree has unsupported entry: '+rel);
      if(meta.isDirectory()) {await visit(path); continue;}
      if(/\.(?:node|dll|dylib|so|exe)$/i.test(name))throw Error('SDK tree has a platform-native binary: '+rel);
      const content=await readFile(path); h.update(rel+'\u0000'+sha(content)+'\n'); files++; bytes+=content.length;
    }
  }
  await visit(root); return {sha256:h.digest('hex'),files,bytes};
}
async function stageIsland(donor, out, pin) {
  const pkg=await realpath(join(donor,'node_modules',pin.id));
  let nodeModules=dirname(pkg);
  if(pin.id.startsWith('@'))nodeModules=dirname(nodeModules);
  assert.equal(nodeModules.split(sep).at(-1),'node_modules');
  const root=dirname(nodeModules);
  const lockBytes=await readFile(join(root,'package-lock.json'));
  assert.equal(sha(lockBytes),pin.lock,'SDK input lock drift: '+pin.id);
  const lock=JSON.parse(lockBytes);
  assert.equal(lock.packages[''].dependencies[pin.id],pin.version);
  for(const [p,entry] of Object.entries(lock.packages)) {
    if(!p)continue;
    assert(p.startsWith('node_modules/') && p.split('/').every(segment=>segment!=='.'&&segment!=='..'));
    assert.equal(new URL(entry.resolved).origin,'https://registry.npmjs.org');
    assert.match(entry.integrity,/^sha512-/);
    const src=join(root,p); const info=await json(join(src,'package.json'));
    assert.equal(info.version,entry.version,'Installed SDK dependency version drift: '+p);
  }
  if(pin.id==='@earendil-works/pi-ai'){
    assert.equal(sha(await readFile(join(pkg,'dist','api','openai-completions.js'))),compat,'Reviewed Gemini compat patch absent');
    for(const id of ['pi-ai','pi-schema','pi-telemetry']){
      assert.equal(sha(await readFile(join(nodeModules,'@earendil-works',id,'PAIR-UPSTREAM-LICENSE.txt'))),license,'Pi MIT license absent');
    }
  }
  // Reject a symlink or unexpected file before copying. Don't include bin shims
  // from the old stage or the npm lock's private cache metadata.
  await regularTree(nodeModules);
  const dest=join(out,'node_modules',pin.id);
  await mkdir(dirname(dest),{recursive:true});
  const filter=(source)=>!['.bin','.package-lock.json'].includes(source.split(sep).at(-1));
  await cp(pkg,dest,{recursive:true,filter,errorOnExist:true,force:false});
  const nested=join(dest,'node_modules');
  await mkdir(nested,{recursive:true});
  // Each direct SDK inherits exactly the root-level graph of its original npm
  // lock. Place dependencies *under that SDK* so differing proxy-agent etc
  // versions do not collide with each other or with installed DSH.
  for(const name of (await readdir(nodeModules)).sort()){
    if(name.startsWith('.'))continue;
    if(name.startsWith('@')){
      const scope=join(nodeModules,name);
      for(const child of (await readdir(scope)).sort()){
        const id=name+'/'+child;
        if(id===pin.id)continue;
        assert(hasOwn(lock.packages,'node_modules/'+id));
        await mkdir(join(nested,name),{recursive:true});
        await cp(join(scope,child),join(nested,name,child),{recursive:true,filter,errorOnExist:true,force:false});
      }
    }else{
      assert(hasOwn(lock.packages,'node_modules/'+name));
      await cp(join(nodeModules,name),join(nested,name),{recursive:true,filter,errorOnExist:true,force:false});
    }
  }
  return {name:pin.id,version:pin.version,lockSha256:pin.lock,...await regularTree(dest)};
}
const [donorArg,outArg]=process.argv.slice(2);
if (!donorArg||!outArg)throw Error('Usage: node scripts/stage-cordis-adapter-runtime.mjs <reviewed-provider-dir> <new-package-root>');
const donor=await realpath(resolve(donorArg)), out=await realpath(resolve(outArg));
const manifest=await json(join(out,'package.json'));
assert(['@pair/llm-provider-bundle','@pair/llm-provider-canonical'].includes(manifest.name),'unsupported Provider package mode');
assert.deepEqual(manifest.bundledDependencies,[...pins.map(pin=>pin.id)]);
for(const pin of pins)assert.equal(manifest.dependencies?.[pin.id],pin.version);
await mkdir(join(out,'node_modules'));
const receipt=[];
for(const pin of pins)receipt.push(await stageIsland(donor,out,pin));
await writeFile(join(out,'adapter','runtime-receipt.json'),JSON.stringify(receipt,null,2)+'\n',{flag:'wx'});
console.log(JSON.stringify(receipt,null,2));
