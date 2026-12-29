// Use the pinned Node distribution:
// node --experimental-transform-types verify-copilot-prompt.mjs <prepared DSH source>
// Real Settings operations, Cordis Authorization/Gateway and locked Pi provider.
// Only device-flow startup is answered in memory. No real OAuth or credential writes.
import assert from 'node:assert/strict';
import {resolve} from 'node:path';
import {pathToFileURL} from 'node:url';

assert.equal(process.argv.length,3,'Give the prepared DSH source directory');
const load=path=>import(pathToFileURL(resolve(process.argv[2],path)));
const {Context}=await load('vendor/cordis/lib/index.js');
const {default:Registry}=await load('packages/typert/registry/lib/index.js');
const {default:Gateway}=await load('packages/api/gateway/lib/index.js');
const {default:RemoteAccess}=await load('packages/api/remote-access/lib/index.js');
const {default:Authorization}=await load('packages/credentials/authorization/lib/index.js');
const {Peer}=await load('packages/client/connection/lib/index.js');
const {inject,apply}=await load('packages/api/gateway/lib/client.node.js');
const {createModelsOperations}=await load('packages/client/ui-settings-models/src/client/operations.ts');
const provider=await load('node_modules/@pair/llm-provider/native-dsh.mjs');
const {nativeProviderSignin}=await load('node_modules/@pair/llm-provider/dsh-provider-signin.mjs');
const originalFetch=globalThis.fetch;
const empty=()=>({async *[Symbol.asyncIterator](){}});
const endpoint='https://github.com/login/device/code';
const devicePage='https://github.com/login/device';
const cancelled=new AbortController();

async function checkPublicDeviceFlow(savedHost, shouldReachDevicePage, savedRecord) {
  const host=new Context(),client=new Context(),stop=new AbortController(),requests=[];
  try {
    globalThis.fetch=async (url,{method,signal})=>{
      requests.push([String(url),method]);
      assert.equal(String(url),endpoint);
      assert.equal(method,'POST');
      signal.throwIfAborted();
      return Response.json({device_code:'synthetic-only',user_code:'TEST-CODE',
        verification_uri:devicePage,interval:59,expires_in:60});
    };
    host.provide('credentials',{
      async readRecord(){return savedRecord;},
      async describeRecord(){return {configured:false};},
      async modifyRecord(){throw Error('The test must stop before writing any credential');},
    });
    host.provide('llm',{
      registerConfigurableProviders:()=>({replace(){}}),
      registerAdapter:()=>({replace(){}}),registerModelDiscovery:()=>{},
    });
    await host.plugin(Registry);
    await host.plugin(RemoteAccess);
    await host.plugin(Gateway,{});
    await host.plugin(Authorization);
    const providers=savedHost===undefined?{}:{'github-copilot':{githubCopilot:{host:savedHost}}};
    await host.plugin({name:provider.name,inject:provider.inject,Config:provider.Config,apply:provider.apply},{providers});
    const peer=new Peer(host,{principal:{kind:'owner'}});
    await client.plugin(Registry);
    client.provide('connection',{
      interactions:'none',isLoopback:true,openWebSocket(){throw Error('No WebSocket in this test');},
      generation:{getSnapshot:()=>undefined,subscribe:()=>()=>{}},
      rpc:{
        async call(_path,endpoint,{args},signal) {
          const [namespace,method]=endpoint.split('/');
          return {ok:true,value:await host.typertGateway.invoke({namespace,method,args,peer,signal})};
        },
        open(_path,endpoint,payload,signal) {
          return (async function*(){
            yield* await host.typertGateway.wireStream.open(endpoint,payload,empty(),peer,signal);
          })();
        },
      },
    });
    await client.plugin({inject,apply});
    let models;
    await client.inject(['remote'],ctx=>{models=createModelsOperations(ctx);});
    const signal=AbortSignal.any([stop.signal,AbortSignal.timeout(4000)]);
    // The reviewed adapter exposes an account record, not account validity.
    // Enterprise/unknown records return 'unknown', never public sign-out.
    if(shouldReachDevicePage) {
      assert.deepEqual(await models.accounts.status('github-copilot',signal),{authorized:savedRecord!==undefined});
    } else {
      await assert.rejects(models.accounts.status('github-copilot',signal),/PAIR_ACCOUNT_STATUS_UNAVAILABLE/);
    }
    assert.deepEqual(requests,[],'A status-only call must not refresh or issue a device code');
    if(savedRecord!==undefined)return; // No login/poll after the saved-record test.
    const feed=await models.accounts.login('github-copilot',signal);
    const reader=feed[Symbol.asyncIterator]();
    const event=await reader.next();
    stop.abort();
    await reader.return?.();
    if (shouldReachDevicePage) {
      assert.equal(event.value?.kind,'device',
        'Expected the public device page; got '+(event.value?.status??'empty')+' after '+requests.length+' device requests');
      assert.deepEqual(event.value,{kind:'device',provider:'github-copilot',label:'GitHub Copilot',
        url:devicePage,code:'TEST-CODE'});
      assert.deepEqual(requests,[[endpoint,'POST']]);
    } else {
      assert.deepEqual(event.value,{kind:'outcome',status:'failed'});
      assert.deepEqual(requests,[],'A configured enterprise/unexpected host must not be redirected to github.com');
    }
  } finally {
    stop.abort();
    await client.fiber.dispose();
    await host.fiber.dispose();
    globalThis.fetch=originalFetch;
  }
}

await checkPublicDeviceFlow(undefined,true);
await checkPublicDeviceFlow('github.com',true);
await checkPublicDeviceFlow('example-team.ghe.com',false);
await checkPublicDeviceFlow('https://example-team.ghe.com',false);
await checkPublicDeviceFlow('github.com',true,{kind:'grant',payload:{type:'oauth',access:'synthetic-expired',refresh:'synthetic-opaque',expires:0}});

const expected={kind:'text',message:'GitHub Enterprise URL/domain (blank for github.com)',placeholder:'company.ghe.com'};
async function checkStrictPrompt(prompts, signal=AbortSignal.timeout(4000)) {
  const strict=nativeProviderSignin({
    begin:async ({interaction})=>{
      for (const prompt of prompts) await interaction.prompt(prompt);
      return {status:'authorized'};
    },
    keyFor:p=>p, status:async()=>false, allowPublicCopilotHost:()=>true, signal:AbortSignal.timeout(4000),
  });
  const events=[];
  for await(const value of strict.login('github-copilot',signal))events.push(value);
  return events;
}
assert.deepEqual(await checkStrictPrompt([{kind:'secret',message:'Unrelated prompt'}]),[{kind:'outcome',status:'failed'}]);
assert.deepEqual(await checkStrictPrompt([expected,expected]),[{kind:'outcome',status:'failed'}]);
cancelled.abort();
await assert.rejects(checkStrictPrompt([expected],cancelled.signal),{name:'AbortError'});
console.log('PASS: public Copilot advances to the official device page; enterprise and other prompts do not fall back; no real requests or credential changes');
