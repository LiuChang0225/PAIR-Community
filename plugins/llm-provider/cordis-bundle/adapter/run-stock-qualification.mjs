// Native original DSH profile qualification. Reads only explicit test tgz
// and verified donor. Creates fresh disposable homes and exact synthetic
// patches. No app install directory, current profile, personal API key,
// selected Azure CLI account, or real provider network is touched.
import {spawn} from 'node:child_process';
import {createServer} from 'node:net';
import {createHash} from 'node:crypto';
import {mkdir,mkdtemp,copyFile,readFile,writeFile,stat,open} from 'node:fs/promises';
import {dirname,join,resolve} from 'node:path';
import {tmpdir} from 'node:os';
import {fileURLToPath} from 'node:url';
import {setTimeout as sleep} from 'node:timers/promises';
import assert from 'node:assert/strict';
const here=dirname(fileURLToPath(import.meta.url));
const [cliArg,tgzArg,donorArg,priorArg]=process.argv.slice(2);
if(!cliArg||!tgzArg||!donorArg)throw Error('usage: node run-stock-qualification.mjs <stock CLI> <exact tgz> <reviewed donor> [previous tgz]');
const cli=resolve(cliArg),tgz=resolve(tgzArg),donor=resolve(donorArg),prior=priorArg?resolve(priorArg):undefined;
const base=await mkdtemp(join(tmpdir(),'provider-stock-native-qualification.'));
const sha=async p=>createHash('sha256').update(await readFile(p)).digest('hex');
const results={artifactSha256:await sha(tgz),artifactBytes:(await stat(tgz)).size,profileRoots:'new isolated temporary fixtures only',gates:{}};
async function context(name){
  const root=join(base,name);await mkdir(root);await mkdir(join(root,'user-home'));
  const env={HOME:join(root,'user-home'),DSH_HOME:join(root,'dsh-home'),PATH:'/usr/bin:/bin:/opt/homebrew/bin',OTEL_SDK_DISABLED:'true'};
  return {root,env,name,profile:join(env.DSH_HOME,'profiles',name)};
}
async function command(c,name,args,{tool=cli,env=c.env}={}){
  const file=await open(join(c.root,name+'.log'),'wx');
  const child=spawn(tool,args,{env,stdio:['ignore',file.fd,file.fd]});
  let timer;
  const code=await new Promise((resolve,reject)=>{timer=setTimeout(()=>{child.kill('SIGTERM');reject(Error('fixture child timeout: '+name))},90000);child.once('error',reject);child.once('exit',code=>resolve(code))}).finally(async()=>{clearTimeout(timer);await file.close()});
  assert.equal(code,0,'fixture command failed: '+name);
  return join(c.root,name+'.log');
}
async function setup(c,artifact){
  await command(c,'baseline',['--profile',c.name,'--from-default-profile','web','--dump-config']);
  await command(c,'install',['plugin','--profile',c.name,'add',artifact,'--offline','--ignore-scripts','--store-dir',join(c.root,'store')]);
  // Preserve a stock configuration shape and credential *reference* only.
  await writeFile(join(c.profile,'cordis.patch.yml'),`# synthetic original stock override
- id: llm-pi-ai
  name: '@deepseek-ai/dsh-llm-pi-ai'
  config:
    providers:
      openai:
        apiKeyEnv: SYNTHETIC_EXISTING_REF
        api: openai-completions
        baseURL: http://127.0.0.1:12345/v1
        models:
          - id: fixture-openai
            contextWindow: 8192
            maxTokens: 512
            input: ['text']
`);
  for(const name of ['addon-persistence-proof','addon-loopback-proof','addon-stock-azure-proof']){
    await copyFile(join(here,name+'.mjs'),join(c.root,name+'.mjs'));
    await copyFile(join(here,name+'.patch.yml'),join(c.root,name+'.patch.yml'));
  }
  await copyFile(join(here,'addon-opencode-loopback-proof.patch.yml'),join(c.root,'addon-opencode-loopback-proof.patch.yml'));
}
async function port(){
  const server=createServer();await new Promise((resolve,reject)=>server.listen(0,'127.0.0.1',resolve).once('error',reject));const n=server.address().port;await new Promise(resolve=>server.close(resolve));return n;
}
async function boot(c,label,patch,vars,receiptEnv){
  const receipt=join(c.root,label+'.json');const env={...c.env,...vars,[receiptEnv]:receipt};
  const log=await open(join(c.root,label+'.log'),'wx');
  const child=spawn(cli,['--profile',c.name,'--patch',join(c.root,patch),'--no-open','--host','127.0.0.1','--port','0'],{env,stdio:['ignore',log.fd,log.fd]});
  let done=false,failed;
  child.once('error',e=>{failed=e;done=true});child.once('exit',()=>{done=true});
  let result;
  try{
    for(let n=0;n<200;n++){
      if(failed)throw failed;
      try{result=JSON.parse(await readFile(receipt,'utf8'));break}catch(error){if(error.code!=='ENOENT'&&!(error instanceof SyntaxError))throw error}
      if(done)throw Error('fixture host exited before receipt: '+label);await sleep(100);
    }
    assert(result&&!result.failed,'native gate '+label+' failed: '+JSON.stringify(result));
    // Do not echo the browser login token from native startup logs.
    const text=await readFile(join(c.root,label+'.log'),'utf8');
    assert(!/Remote package .*already registered|duplicate config|failed to import|DUPLICATE_(?:ADAPTER|DIRECTORY)/i.test(text),'native mount conflict: '+label);
    return result;
  }finally{
    if(!done){child.kill('SIGINT');for(let n=0;n<30&&!done;n++)await sleep(100);if(!done)child.kill('SIGTERM');}
    await log.close();
  }
}
async function persistence(c,label,phase){return boot(c,label,'addon-persistence-proof.patch.yml',{PAIR_PROVIDER_PERSISTENCE_PHASE:phase},'PAIR_PROVIDER_PERSISTENCE_RECEIPT')}
async function loopback(c,label,canonical,patch){
  return boot(c,label,patch,{PAIR_FIXTURE_KEY:'fixture-only',PAIR_PROVIDER_FIXTURE_ENDPOINT:'http://127.0.0.1:'+(await port())+'/v1',...(canonical?{PAIR_PROVIDER_FIXTURE_CANONICAL:canonical}:{})},'PAIR_PROVIDER_FIXTURE_RECEIPT');
}
try{
  const fresh=await context('fresh');
  await setup(fresh,tgz);
  results.gates.freshSave=await persistence(fresh,'save','save');
  results.gates.freshCold=await persistence(fresh,'cold','cold');
  results.gates.qwen=await loopback(fresh,'qwen','qwen-bailian','addon-loopback-proof.patch.yml');
  results.gates.go=await loopback(fresh,'go','opencode-go','addon-opencode-loopback-proof.patch.yml');
  results.gates.originalAzure=await loopback(fresh,'native-azure',undefined,'addon-stock-azure-proof.patch.yml');
  const audit=await command(fresh,'installed-sdk-audit',[join(here,'verify-installed-runtime.mjs'),join(fresh.profile,'node_modules/@pair/llm-provider-bundle'),donor],{tool:process.execPath});
  results.gates.installedRuntime=JSON.parse(await readFile(audit,'utf8'));
  if(prior){
    const upgrade=await context('upgrade');
    await setup(upgrade,prior);
    results.gates.priorSave=await persistence(upgrade,'prior-save','save');
    const before=await sha(join(upgrade.profile,'cordis.patch.yml'));
    await command(upgrade,'update',['plugin','--profile',upgrade.name,'add',tgz,'--offline','--ignore-scripts','--store-dir',join(upgrade.root,'store')]);
    assert.equal(await sha(join(upgrade.profile,'cordis.patch.yml')),before);
    results.gates.upgradeCold=await persistence(upgrade,'after-update','cold');
    results.gates.profilePatchUnchanged=true;
  }
  await writeFile(join(base,'qualification-receipt.json'),JSON.stringify(results,null,2)+'\n');
  console.log(JSON.stringify({base,...results},null,2));
}catch(error){
  results.failed=true;results.reason=String(error?.message??'fixture error');await writeFile(join(base,'qualification-receipt.json'),JSON.stringify(results,null,2)+'\n');console.error(JSON.stringify({base,...results},null,2));process.exitCode=1;
}
