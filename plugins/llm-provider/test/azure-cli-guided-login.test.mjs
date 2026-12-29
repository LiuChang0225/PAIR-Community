import test from 'node:test';
import assert from 'node:assert/strict';
import {spawn} from 'node:child_process';
import {once} from 'node:events';
import {AzureCliAuth,classifyAzureCliFailure} from '../src/dsh-azure-native.mjs';
import {AzureCliGuidedLogin,azureCliLoginInvocation,runAzureCliLogin} from '../src/azure-cli-guided-login.mjs';

const collect=async(iterable)=>{const events=[];for await(const e of iterable)events.push(e);return events;};
const account={tenantId:'11111111-1111-1111-1111-111111111111',user:'fixture@example.test',subscriptionId:'22222222-2222-2222-2222-222222222222'};
const ready={kind:'ready',account};
const signedOut={kind:'signed-out'};
const deviceEvent={kind:'device',provider:'azure',label:'Azure OpenAI',url:'https://microsoft.com/devicelogin',code:'ABCDEF123'};
const synthetic=script=>(_file,_args,_opts)=>spawn(process.execPath,['-e',script],{stdio:['ignore','pipe','pipe']});

test('only fixed native login actions, preserving Windows WAM and CLI organization/picker settings',()=>{
  assert.deepEqual(azureCliLoginInvocation('browser','darwin'),{file:'az',args:['login','--output','none'],cwd:'/bin',detached:true});
  const windows=azureCliLoginInvocation('device','win32');
  assert.match(windows.file,/\\System32\\cmd\.exe$/i);
  assert.deepEqual(windows.args,['/d','/s','/c','az login --use-device-code --output none']);
  assert.throws(()=>azureCliLoginInvocation('device;other'),/PAIR_AZURE_CLI_LOGIN_MODE_INVALID/);
});

test('diagnoses explicit signout/MFA and broken CLI, without guessing or returning raw details',async()=>{
  for(const [stderr,kind] of [
    ["ERROR: Please run 'az login' to setup account. fixture secret",'signed-out'],
    ['AADSTS50076 fixture tenant diagnostic','reauth-required'],
    ["ModuleNotFoundError: No module named 'azure' (fixture path)",'unavailable'],
    ['unclassified fixture failure','signed-out-or-unavailable'],
  ]){
    const error=Object.assign(new Error('fixture raw error'),{stderr,code:1});
    const auth=new AzureCliAuth({runner:async step=>{if(step==='account')throw error;return '{}';}});
    assert.deepEqual(await auth.probe(),{kind});
  }
  assert.equal(classifyAzureCliFailure({message:'AADSTS53003 fixture unspecified policy cause'}),undefined);
});

test('confirmed local account does not imply live token; explicit MFA maps to a safe re-authentication code',async()=>{
  const raw=JSON.stringify({tenantId:account.tenantId,id:account.subscriptionId,user:{type:'user',name:account.user},environmentName:'AzureCloud'});
  const auth=new AzureCliAuth({runner:async()=>raw,createCredential:async()=>({getToken:async()=>{
    throw Error('AADSTS50076 confidential fixture request context');
  }})});
  assert.deepEqual(await auth.probe(),ready);
  await assert.rejects(auth.getToken({tenantId:account.tenantId,authMode:'azure-cli',cliAccount:account}),{message:'PAIR_AZURE_CLI_REAUTH_REQUIRED'});
});

test('real synthetic subprocess device prompt split across chunks, fixed MS link and no raw output',async()=>{
  const events=[];
  const runner=synthetic(`process.stderr.write('To sign in, use a web browser to open the page https://microsoft.com/devicelogin and enter ');
setTimeout(()=>process.stderr.write('the code ABCDEF123 to authenticate.\\n'),20);
setTimeout(()=>process.stdout.write('token: NEVER_RETURN_ME\\n'),40);`);
  const result=await runAzureCliLogin('device',{spawnChild:runner,onDevice:event=>events.push(event)});
  assert.deepEqual(events,[deviceEvent]);
  assert.deepEqual(result,{status:'authorized'});
});

test('rejects nonofficial URLs and raw errors; native policy errors have coarse reason only',async()=>{
  const events=[];
  const runner=synthetic(`console.error('To sign in, use a web browser to open the page https://malicious.example.test and enter the code ABCDEF123 to authenticate.');
console.error('AADSTS53003 confidential fixture details');
process.exitCode=1;`);
  const result=await runAzureCliLogin('browser',{spawnChild:runner,onDevice:e=>events.push(e)});
  assert.deepEqual(events,[]);
  assert.deepEqual(result,{status:'failed',reason:'organization-policy-rejected'});
});

test('interactive subscription picker ends only owned synthetic process without sending stdin or changing CLI config',async()=>{
  let child,closed,stops=0;
  const runner=(...args)=>{child=synthetic(`process.stderr.write('Select a subscription and tenant (Type a number or Enter for no changes): ');
setInterval(()=>{},1000);`)(...args);closed=once(child,'close');return child;};
  const reply=await runAzureCliLogin('browser',{spawnChild:runner,terminate:owned=>{assert.equal(owned,child);stops++;owned.kill('SIGTERM');}});
  assert.deepEqual(reply,{status:'failed',reason:'manual-login-required'});
  await closed;assert.equal(stops,1);
});

test('user cancellation terminates synthetic child and emits no later result or raw output',async()=>{
  let child,closed,stops=0;
  const controller=new AbortController();
  const runner=(...args)=>{child=synthetic('setInterval(()=>{},1000)')(...args);closed=once(child,'close');return child;};
  const pending=runAzureCliLogin('browser',{signal:controller.signal,spawnChild:runner,terminate:owned=>{assert.equal(owned,child);stops++;owned.kill('SIGTERM');}});
  controller.abort();
  assert.deepEqual(await pending,{status:'cancelled'});
  await closed;assert.equal(stops,1);
});

test('success returns fresh account metadata; no automatic PAIR account binding or token access',async()=>{
  let probes=0,runs=0;
  const auth={probe:async()=> (++probes===1?signedOut:ready)};
  const login=new AzureCliGuidedLogin({auth,runner:async(method,{onDevice})=>{runs++;assert.equal(method,'device');onDevice(deviceEvent);return {status:'authorized'};}});
  assert.deepEqual(await collect(login.login('device')),[
    {kind:'waiting',method:'device'},deviceEvent,{kind:'outcome',status:'authorized',probe:ready}]);
  assert.equal(probes,2);assert.equal(runs,1);
});

test('CLI could be missing/broken, or process success without supported account; no false success',async()=>{
  for(const kind of ['not-installed','unavailable']){
    const login=new AzureCliGuidedLogin({auth:{probe:async()=>({kind})},runner:async()=>assert.fail('must not start az login')});
    assert.deepEqual(await collect(login.login('browser')),[{kind:'outcome',status:'failed',reason:kind}]);
  }
  let probes=0;
  const login=new AzureCliGuidedLogin({auth:{probe:async()=>++probes===1?signedOut:{kind:'unsupported-account'}},runner:async()=>({status:'authorized'})});
  assert.deepEqual(await collect(login.login('browser')),[{kind:'waiting',method:'browser'},{kind:'outcome',status:'failed',reason:'unsupported-account'}]);
});

test('explicit timeout/cancel and busy login prevent double starts, race-safe late success',async()=>{
  let aborted=false,probes=0;
  const login=new AzureCliGuidedLogin({auth:{probe:async()=>{probes++;return signedOut;}},runner:async(_method,{signal})=>new Promise(resolve=>{
    signal.addEventListener('abort',()=>{aborted=true;resolve({status:'authorized'});},{once:true});
  })});
  const ctl=new AbortController(), first=login.login('browser',ctl.signal);
  assert.deepEqual(await first.next(),{value:{kind:'waiting',method:'browser'},done:false});
  assert.deepEqual(await collect(login.login('device')),[{kind:'outcome',status:'failed',reason:'busy'}]);
  ctl.abort();
  assert.deepEqual(await collect(first),[{kind:'outcome',status:'cancelled'}]);
  assert.equal(aborted,true);assert.equal(probes,1);
  const bounded=new AzureCliGuidedLogin({auth:{probe:async()=>signedOut},timeoutMs:20,runner:async(_mode,{signal})=>new Promise(resolve=>{
    const keepAlive=setTimeout(()=>resolve({status:'authorized'}),500);
    signal.addEventListener('abort',()=>{clearTimeout(keepAlive);resolve({status:'cancelled'});},{once:true});
  })});
  assert.deepEqual(await collect(bounded.login('browser')),[{kind:'waiting',method:'browser'},{kind:'outcome',status:'failed',reason:'timeout'}]);
});
