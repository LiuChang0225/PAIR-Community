import assert from 'node:assert/strict';
import {test} from 'node:test';
import {nativeProviderSignin} from '../src/dsh-provider-signin.mjs';
const ctrl=()=>new AbortController();
test('transports only an official device notice and the settled result', async()=>{
  const host=nativeProviderSignin({
    signal:ctrl().signal,keyFor:id=>'llm-pi-ai/'+id,status:async id=>id==='azure',
    async begin({key,method,interaction}) {
      assert.equal(key,'llm-pi-ai/github-copilot');assert.equal(method,'oauth');
      interaction.notify({url:'https://other.example/auth',code:'fixture-secret'});
      interaction.notify({url:'https://github.com/login/device',message:'Use code A12B-3CD4 then continue'});
      return {status:'authorized',token:'fixture-private-token'};
    },
  });
  assert.deepEqual(await host.status('azure'),{authorized:true});
  await assert.rejects(host.status('qwen-bailian'),/UNSUPPORTED/u);
  assert.deepEqual(await Array.fromAsync(host.login('github-copilot',ctrl().signal)),[
    {kind:'device',provider:'github-copilot',label:'GitHub Copilot',url:'https://github.com/login/device',code:'A12B-3CD4'},
    {kind:'outcome',status:'authorized'},
  ]);
});
test('withdraws the existing native attempt when caller disconnects', async()=>{
  const user=ctrl(); let attempt;
  const host=nativeProviderSignin({signal:ctrl().signal,keyFor:id=>id,
    async begin({signal,interaction}) {
      attempt=signal;
      interaction.notify({url:'https://www.microsoft.com/devicelogin',code:'ABCDEF123'});
      await new Promise(resolve=>signal.addEventListener('abort',resolve,{once:true}));
      return {status:'cancelled'};
    },
  });
  const iterator=host.login('azure',user.signal);
  assert.equal((await iterator.next()).value.kind,'device');
  assert.equal(attempt.aborted,false);
  user.abort();
  assert.equal((await iterator.next()).done,true);
  assert.equal(attempt.aborted,true);
});
