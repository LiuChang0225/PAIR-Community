import test from 'node:test';
import assert from 'node:assert/strict';
import {nativeAzureSetupBridge} from '../src/native-azure-setup-bridge.mjs';
const tenantId='11111111-1111-1111-1111-111111111111',clientId='22222222-2222-2222-2222-222222222222';
const azureSso={authMode:'entra',tenantId,clientId,resource:'https://ai.azure.com',entraAccount:{tenantId,clientId,user:'fixture@example.invalid',accountFingerprint:'a'.repeat(64)}};
const staged={azureSso,baseURL:'https://synthetic.openai.azure.com/openai/v1',inferenceToken:{token:'fake-memory-only',expiresOnTimestamp:Date.now()+900000},authenticationRecord:'synthetic'};
const signal=new AbortController().signal,owner={};
const models=[{id:'deployment1',name:'Synthetic model'}];
function fixture({credentialFailure=false,changeAfter=false,preflightFailure=false,overrides=false,mutateAfterThrow=false}={}){
 const events=[],row={ns:'llm-pi-ai',revision:7,value:{providers:{azure:{headers:{'x-custom':'preserved'},...(overrides?{modelOverrides:{prior:{name:'existing'}}}:{})},'qwen-bailian':{speechRecognitionModel:'asr'}}}};
 const service={describe:()=>[row],async mutate(ns,edits,revision){
  assert.equal(ns,row.ns);assert.equal(revision,row.revision);events.push('mutate');
  for(const edit of edits){assert.equal(edit.path[0],'providers');assert.equal(edit.path[1],'azure');row.value.providers.azure[edit.path[2]]=edit.value;}
  row.revision++;
  if(mutateAfterThrow)throw Error('after write failure');
  if(changeAfter)row.value.providers.azure.azureSso={...azureSso,clientId:tenantId};
 }};
 const flow={async consume(ticket,who,signal,fn){assert.equal(ticket,'ticket');assert.equal(who,owner); return fn(staged);}};
 const tokenManager={validateConfirmed(){if(preflightFailure)throw Error('bad grant')},async adoptConfirmed(identity,record){events.push('adopt');assert.deepEqual(identity,azureSso);assert.equal(record.token,'fake-memory-only');if(credentialFailure)throw Error('secret vendor output');}};
 return {bridge:nativeAzureSetupBridge({settings:()=>service,settingsNs:row.ns,tokenManager,flow}),events,row};
}
test('writes only Azure canonical fields at expected revision, then adopts inference record; no ASR changes',async()=>{
 const {bridge,events,row}=fixture();assert.deepEqual(await bridge.commit('ticket',7,models,owner,signal),{kind:'written'});
 assert.deepEqual(events,['mutate','adopt']);assert.equal(row.value.providers['qwen-bailian'].speechRecognitionModel,'asr');assert.equal(row.value.providers.azure.headers['x-custom'],'preserved');
});
test('revision conflict never mutates or adopts',async()=>{
 const {bridge,events}=fixture();assert.equal((await bridge.commit('ticket',6,models,owner,signal)).kind,'conflict');assert.deepEqual(events,[]);
});
test('credential-store failure is partial, not a fake successful save or raw SDK error',async()=>{
 const {bridge,events}=fixture({credentialFailure:true});const result=await bridge.commit('ticket',7,models,owner,signal);assert.equal(result.kind,'partial');assert.deepEqual(events,['mutate','adopt']);assert(!JSON.stringify(result).includes('secret'));
});
test('concurrent replacement after mutation is partial; never adopts a wrong account',async()=>{
 const {bridge,events}=fixture({changeAfter:true});assert.equal((await bridge.commit('ticket',7,models,owner,signal)).kind,'partial');assert.deepEqual(events,['mutate']);
});

test('near expiry or invalid credential preflight rejects before settings write',async()=>{
 const {bridge,events}=fixture({preflightFailure:true});assert.deepEqual(await bridge.commit('ticket',7,models,owner,signal),{kind:'failed',reason:'PAIR_AZURE_SETUP_REAUTH_REQUIRED'});assert.deepEqual(events,[]);
});
test('legacy modelOverrides conflict refuses before settings write; existing overrides remain',async()=>{
 const {bridge,events,row}=fixture({overrides:true});assert.deepEqual(await bridge.commit('ticket',7,models,owner,signal),{kind:'failed',reason:'PAIR_AZURE_SETUP_MODEL_OVERRIDES_CONFLICT'});assert.deepEqual(events,[]);assert.equal(row.value.providers.azure.modelOverrides.prior.name,'existing');
});

test('settings mutate may write then throw; report partial verification needed, do not adopt',async()=>{
 const {bridge,events,row}=fixture({mutateAfterThrow:true});
 assert.deepEqual(await bridge.commit('ticket',7,models,owner,signal),{kind:'partial',reason:'PAIR_AZURE_SETUP_SETTINGS_UNCONFIRMED'});
 assert.deepEqual(events,['mutate']);assert.equal(row.revision,8);
});
