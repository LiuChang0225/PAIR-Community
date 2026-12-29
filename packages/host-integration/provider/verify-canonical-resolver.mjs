// Verify native DSH source resolver selection against a disposable profile whose
// canonical dependency was actually installed/uninstalled by dsh plugin.
// Invoke with Node24 --experimental-transform-types, never a personal profile.
import assert from 'node:assert/strict';
import {mkdir,mkdtemp,readFile,writeFile,realpath,lstat} from 'node:fs/promises';
import {join,dirname} from 'node:path';
import {pathToFileURL,fileURLToPath} from 'node:url';
const [sdkArg,fixtureArg,profileName,mode='installed']=process.argv.slice(2);
assert(sdkArg&&fixtureArg&&/^[a-z0-9-]+$/.test(profileName)&&['installed','absent'].includes(mode));
const sdk=await realpath(sdkArg),fixture=await realpath(fixtureArg);
assert((await lstat(join(fixture,'.pair-provider-test-fixture'))).isFile(),'requires an isolated QA fixture marker');
const home=join(fixture,'dsh'),profileDir=join(home,'profiles',profileName);
assert.equal(await realpath(profileDir),profileDir);
const {createRuntimeResolution}=await import(join(sdk,'packages/boot/app-boot/src/profile.ts'));
const {installRuntimeInterception}=await import(join(sdk,'packages/boot/app-boot/src/profile-resolution/resolver.ts'));
const {ModuleLoader}=await import(join(sdk,'vendor/loader/lib/index.js'));
const name='@pair/llm-provider-canonical',request=name+'/native-dsh';
const fixtureManifest=JSON.parse(await readFile(join(profileDir,'package.json')));
const hasDirect=Object.hasOwn(fixtureManifest.dependencies??{},name);
assert.equal(hasDirect,mode==='installed');
const actualProfile=mode==='installed'?await realpath(join(profileDir,'node_modules',name,'native-dsh.mjs')):undefined;
if(actualProfile)assert(actualProfile.startsWith(profileDir+'/node_modules/'),'actual canonical path is profile-local');
const testDir=await mkdtemp(join(fixture,'synthetic-install-')),installAnchor=join(testDir,'package.json');
const baseDir=join(testDir,'node_modules/@deepseek-ai/dsh-base'),rootCopy=join(testDir,'node_modules',name);
const write=async(path,data)=>{await mkdir(dirname(path),{recursive:true});await writeFile(path,typeof data==='string'?data:JSON.stringify(data))};
const rootManifest={name:'pair-fixture-install',version:'0.4.0',dependencies:{'@deepseek-ai/dsh-base':'0.4.0-rc.1'}};
const profile={name:profileName,dir:profileDir,layers:[],skippedBundles:[],patchPath:join(profileDir,'cordis.patch.yml'),patches:[]};
const layer={packageName:'@deepseek-ai/dsh-base',packageDir:baseDir,patchPaths:[],patches:[{insert:[{id:'llm-pi-ai',name:request}]}]};
const tree=pathToFileURL(profileDir).href+'/';
async function choose(declaration){
 await write(join(baseDir,'package.json'),{name:'@deepseek-ai/dsh-base',version:'0.4.0-rc.1',...declaration});
 const resolution=await createRuntimeResolution({installAnchor,home,profile:{...profile,layers:[layer]}});
 const release=installRuntimeInterception(resolution);
 try{
  const loader=ModuleLoader.fromInternal();assert(loader,'Node native ModuleLoader unavailable');
  const resolved=loader.version==='v2'?loader.resolveSync(tree,{specifier:request,attributes:{}}).url:loader.resolveSync(request,tree,{}).url;
  return {path:await realpath(fileURLToPath(resolved)),claimed:resolution.bundlePlugins.some(b=>b.name===name)};
 }catch(error){
  if(!['ERR_MODULE_NOT_FOUND','MODULE_NOT_FOUND'].includes(error?.code))throw error;
  return {missing:true,claimed:resolution.bundlePlugins.some(b=>b.name===name)};
 }finally{release.dispose();}
}
await write(installAnchor,rootManifest);
const profileOnly=await choose({});
if(mode==='absent'){
 assert.equal(profileOnly.missing,true);assert.equal(profileOnly.claimed,false);
 console.log(JSON.stringify({mode,profileOnlyMissing:true,noInstallationFallback:true},null,2));
}else{
 assert.equal(profileOnly.path,actualProfile);assert(!profileOnly.claimed);
 await write(installAnchor,{...rootManifest,dependencies:{...rootManifest.dependencies,[name]:'0.4.0-alpha.13'}});
 // Root placeholder exercises resolver path selection, never adapter execution.
 await write(join(rootCopy,'package.json'),{name,version:'0.4.0-alpha.13',type:'module',exports:{'./native-dsh':'./native-dsh.mjs'}});
 await write(join(rootCopy,'native-dsh.mjs'),'// synthetic fallback marker, never imported\n');
 const rootPath=await realpath(join(rootCopy,'native-dsh.mjs'));
 const dep=await choose({dependencies:{[name]:'0.4.0-alpha.13'}});
 const peer=await choose({peerDependencies:{[name]:'0.4.0-alpha.13'}});
 const unclaimed=await choose({});
 assert.equal(dep.path,rootPath);assert(dep.claimed);
 assert.equal(peer.path,actualProfile);assert(!peer.claimed);
 assert.equal(unclaimed.path,actualProfile);assert(!unclaimed.claimed);
 const version=JSON.parse(await readFile(join(profileDir,'node_modules',name,'package.json'))).version;
 console.log(JSON.stringify({mode,version,actualManagerProfilePath:actualProfile.slice(profileDir.length+1),profileOnlySelectsProfile:true,baseDependencyBindsInstallation:true,basePeerSelectsProfile:true,unclaimedSelectsProfile:true},null,2));
}
