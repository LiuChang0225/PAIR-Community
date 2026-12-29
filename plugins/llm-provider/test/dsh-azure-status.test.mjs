import assert from 'node:assert/strict';
import test from 'node:test';
import {readAzureStatus} from '../src/dsh-azure-status.ts';

test('missing and refused Azure status are unknown, not a Models page error', async()=>{
  const identity = {tenantId:'tenant', clientId:'client', resource:'https://cognitiveservices.azure.com'};
  assert.equal(await readAzureStatus(identity, undefined, ()=>true),undefined);
  assert.equal(await readAzureStatus(identity, async()=>{throw Error('RPC unavailable');},()=>true),undefined);
  assert.equal(await readAzureStatus(identity, async()=>({ok:false}),()=>true),undefined);
  assert.equal(await readAzureStatus(identity, async(request)=>{
    assert.equal(request,identity);
    return {ok:true,value:{authorized:false}};
  },()=>true),false);
});
test('retired account snapshot does not overwrite the new one', async()=>{
  let current = true;
  let finish;
  const old = readAzureStatus({tenantId:'old'},()=>new Promise(resolve=>{finish=resolve;}),()=>current);
  current = false;
  const fresh = await readAzureStatus({tenantId:'new'},async()=>({ok:true,value:{authorized:false}}),()=>true);
  finish({ok:true,value:{authorized:true}});
  assert.equal(fresh,false);
  assert.equal(await old,undefined);
});
