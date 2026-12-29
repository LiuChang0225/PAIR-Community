import assert from 'node:assert/strict';
import test from 'node:test';
import {readFileSync} from 'node:fs';
const wire=readFileSync(new URL('../src/native-dsh-auth/azure-setup-wire.mjs',import.meta.url),'utf8');
const remotes=readFileSync(new URL('../src/native-dsh-auth/provider-account-remotes.ts',import.meta.url),'utf8');
test('opaque setup IDs never use the Gateway DSH session lookup parameter',()=>{
 const expected={
 azureSetupProbe:['setupInput'],azureSetupLogin:['setupInput'],azureSetupConfirm:['setupSession','setupAccount'],
 azureSetupResources:['setupBinding','setupSubscription'],azureSetupDeployments:['setupBinding','setupSubscription','setupEndpoint'],
 azureSetupStage:['setupBinding','setupSubscription','setupEndpoint'],azureSetupCommit:['setupTicket','setupRevision','setupModels'],azureSetupCancel:['setupHandle'],
 };
 for(const [name,args] of Object.entries(expected)){
  const reflected=remotes.match(new RegExp('async\\s*\\*?'+name+'\\(([^)]+)\\)'))?.[1].split(',').map(p=>p.split(':')[0].trim()).filter(p=>p!=='signal');
  const line=wire.split('\n').find(l=>l.includes("send('"+name+"'"));
  assert(line);const codecs=[...line.matchAll(/\['(setup\w+)',/g)].map(m=>m[1]);
  assert.deepEqual(codecs,args);assert.deepEqual(reflected,args);
 }
});
