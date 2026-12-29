import assert from 'node:assert/strict';
import {test} from 'node:test';
import {orderedStandard091Shutdown} from '../src/host/standard-091-owned-shutdown.ts';

test('Standard drains ahead of native shutdown, once, in the same owner',async()=>{
  const drainGate=Promise.withResolvers<void>();
  const seen:string[]=[];
  const closeA=orderedStandard091Shutdown(async()=>{
    seen.push('retire A'); await drainGate.promise; seen.push('release A lease');
  },async()=>{seen.push('native A');});
  const closeB=orderedStandard091Shutdown(async()=>{seen.push('retire B');},async()=>{seen.push('native B');});
  const a1=closeA(),a2=closeA();
  await closeB();
  assert.deepEqual(seen,['retire A','retire B','native B']);
  drainGate.resolve();
  await Promise.all([a1,a2]);
  assert.deepEqual(seen,['retire A','retire B','native B','release A lease','native A']);
});

test('owner close failure stays visible and cannot shut native or start a replacement',async()=>{
  const failed=Error('owned child still alive');
  let drains=0;
  const close=orderedStandard091Shutdown(async()=>{drains++; throw failed;},
    ()=>assert.fail('unreleased owner must prevent native shutdown'));
  await assert.rejects(close(),error=>error===failed);
  await assert.rejects(close(),error=>error===failed);
  assert.equal(drains,1);
});

test('a hung close times out with native still intact; late closure can be joined',async()=>{
  const owner=Promise.withResolvers<void>();
  let drains=0,closes=0;
  const close=orderedStandard091Shutdown(()=>{drains++;return owner.promise;},
    async()=>{closes++;},15);
  await assert.rejects(close(),/KNOWLEDGE_STANDARD_091_DRAIN_TIMEOUT/);
  assert.equal(closes,0);
  owner.resolve();
  await close();
  assert.deepEqual([drains,closes],[1,1]);
});

test('startup abort waits on the same owner, then can close the native run after it settles',async()=>{
  let nativeReady=false,drains=0,closes=0;
  const close=orderedStandard091Shutdown(async()=>{drains++;},
    ()=>nativeReady?Promise.resolve().then(()=>{closes++;}):undefined);
  await close();
  assert.equal(closes,0);
  nativeReady=true;
  await close();
  assert.deepEqual([drains,closes],[1,1]);
});
