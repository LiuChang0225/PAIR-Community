import test from 'node:test';import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
const dir=new URL('./',import.meta.url);
const adapterUrl=new URL('./pair-qwen-asr.ts',dir);
const read=file=>readFile(new URL(file,dir),'utf8');
test('PAIR cloud voice service is not admitted when Qwen is missing; no audio fallback',async()=>{
 const {createQwenAsrBridge}=await import(adapterUrl);let requests=0,service;
 const signal=new AbortController().signal, error=(code,message)=>Object.assign(Error(message),{code});
 const bridge=createQwenAsrBridge(()=>service,error);assert.deepEqual(bridge.snapshot(),{phase:'unavailable',reason:'sign-in-required'});
 await bridge.refresh();await assert.rejects(bridge.transcribe({audio:new Uint8Array(),language:'auto',generation:'fixture-generation'},signal),{code:'sign-in-required'});
 service={status:async()=>({configured:true,model:'qwen3-asr-flash',generation:'fixture-generation'}),transcribe:async()=>{requests++;return{text:'fixture',audioSeconds:1,inferenceSeconds:0.2}}};
 await bridge.refresh();assert.equal(bridge.snapshot().phase,'ready');assert.equal((await bridge.transcribe({audio:new Uint8Array(),language:'auto',generation:'fixture-generation'},signal)).text,'fixture');assert.equal(requests,1);
 await assert.rejects(bridge.transcribe({audio:new Uint8Array(),language:'auto'},signal),{code:'service-error',message:'Qwen AI settings changed during recording. Record again.'});
 await assert.rejects(bridge.transcribe({audio:new Uint8Array(),language:'auto',generation:'stale-generation'},signal),{code:'service-error',message:'Qwen AI settings changed during recording. Record again.'});assert.equal(requests,1);
 service=undefined;await bridge.refresh();assert.equal(bridge.snapshot().phase,'unavailable');await assert.rejects(bridge.transcribe({audio:new Uint8Array(),language:'auto',generation:'fixture-generation'},signal),{code:'sign-in-required'});assert.equal(requests,1);bridge.dispose();
});
test('host adapter forwards only classified errors, never provider raw error/credentials; cancel and stale readiness',async()=>{
 const {createQwenAsrBridge}=await import(adapterUrl);const error=(code,message)=>Object.assign(Error(message),{code});
 let statusResolve;const first={status:()=>new Promise(r=>statusResolve=r),transcribe:async()=>{throw Object.assign(Error('fixture-secret'),{code:'rate-limited'})}};let service=first;
 const bridge=createQwenAsrBridge(()=>service,error);const firstPending=bridge.refresh();service=undefined;await bridge.refresh();statusResolve({configured:true,model:'qwen3-asr-flash',generation:'fixture-generation'});await firstPending;assert.equal(bridge.snapshot().phase,'unavailable');
 service={...first,status:async()=>({configured:true,model:'qwen3-asr-flash',generation:'fixture-generation'})};await assert.rejects(bridge.transcribe({audio:new Uint8Array(),language:'auto',generation:'fixture-generation'},new AbortController().signal),e=>e.code==='rate-limited'&&!e.message.includes('fixture-secret'));
 const halted=new AbortController();halted.abort();await assert.rejects(bridge.transcribe({audio:new Uint8Array(),language:'auto',generation:'fixture-generation'},halted.signal),{name:'AbortError'});bridge.dispose();
});
test('voice patch records explicit Qwen and restricted legacy auto, hides read aloud, and routes settings to Models',async()=>{
 const patch=await read('voice.patch');assert.match(patch,/\+\s*defaultProvider: qwen-asr/);assert.match(patch,/\+\s*autoOrder: \[qwen-asr\]/);assert.match(patch,/\+.*openSection\('models'\)/);assert.match(patch,/\+.*dsh-read-aloud-bundle/);assert.doesNotMatch(patch,/^\+.*api-docs\.deepseek\.com/m);
});

test('voice source lock applies to exact pinned upstream source and verifies a second invocation', {skip:!process.env.PAIR_VOICE_TEST_DSH_SOURCE}, async t=>{
 const {mkdtemp,mkdir,writeFile,rm,readFile}=await import('node:fs/promises');const {execFileSync}=await import('node:child_process');const {tmpdir}=await import('node:os');const {join,dirname}=await import('node:path');const {createHash}=await import('node:crypto');
 const {applySettingsAndVoiceSources,dshCommit}=await import('../../../apps/pair-web/composition.mjs');const src=process.env.PAIR_VOICE_TEST_DSH_SOURCE;const stage=await mkdtemp(join(tmpdir(),'pair-voice-patch-'));t.after(()=>rm(stage,{recursive:true,force:true}));
 const settings=JSON.parse(await readFile(new URL('../settings-trim.lock.json',import.meta.url)));const voice=JSON.parse(await read('voice.lock.json'));
 const digest=async path=>createHash('sha256').update(await readFile(path)).digest('hex');
 for(const p of new Set([...Object.keys(settings),...Object.keys(voice)])){const target=join(stage,p);await mkdir(dirname(target),{recursive:true});await writeFile(target,execFileSync('git',['-C',src,'show',dshCommit+':'+p]))}
 const patch=new URL('../settings-trim.patch',import.meta.url);const {fileURLToPath}=await import('node:url');
 await applySettingsAndVoiceSources(stage,fileURLToPath(patch));await applySettingsAndVoiceSources(stage,fileURLToPath(patch));
 for(const [p,[,after]] of Object.entries(voice))assert.equal(await digest(join(stage,p)),after,p);
 const project=JSON.parse(await readFile(join(stage,"packages/experimental/voice-input-bundle/tsconfig.json"),"utf8"));assert.equal(project.compilerOptions.rootDir,"src");assert(project.references.some(ref=>ref.path==="../speech-to-text"));
 const copied=join(stage,'packages/experimental/voice-input-bundle/src/pair-qwen-asr.ts');assert.equal(await digest(copied),(await read('bridge.sha256')).trim());
});

test('voice capture pins the opaque Qwen generation across optional DSH request/resolve/transcribe wire',async()=>{
 const patch=await read('voice.patch');assert.match(patch,/providerGeneration: provider\.preparation\.generation/);assert.match(patch,/generation: active\.providerGeneration/);assert.match(patch,/generation: request\.generation/);assert.match(patch,/generation: spec\.generation/);assert.match(patch,/provider\?\.id === 'qwen-asr'.*provider\.preparation\.generation/);
 const product=await read('../../../apps/pair-web/profiles/product.patch.yml');for(const id of ['text-to-speech','text-to-speech-deepseek','read-aloud','ui-read-aloud','speech-to-text-deepseek'])assert(product.includes('- id: '+id+'\n  disabled: true'));
});


test('startup and same-turn credential invalidation re-inspect after all listeners, in either order', async()=>{
 const {createQwenAsrBridge}=await import(adapterUrl);const error=(code,message)=>Object.assign(Error(message),{code});
 const settle=()=>new Promise(resolve=>setImmediate(resolve));
 for(const bridgeFirst of [true,false]){
  let ready=false,epoch=0,reads=0,dispatch=0,service;
  const adapter={status:async()=>{const start=epoch;reads++;await Promise.resolve();return ready&&start===epoch?{configured:true,model:'qwen3-asr-flash',generation:'fixture-'+epoch}:{configured:false,model:'qwen3-asr-flash'}},transcribe:async()=>{dispatch++;return{text:'fixture',audioSeconds:1,inferenceSeconds:0.2}}};
  const bridge=createQwenAsrBridge(()=>service,error);bridge.scheduleRefresh();await settle();assert.equal(bridge.snapshot().phase,'unavailable');
  // Shared service may appear before credentials have silently loaded from disk.
  service=adapter;bridge.scheduleRefresh();await settle();assert.equal(bridge.snapshot().phase,'unavailable');
  ready=true;bridge.scheduleRefresh();await settle();assert.deepEqual(bridge.snapshot(),{phase:'ready',generation:'fixture-0'});
  const old=bridge.snapshot().generation,previousReads=reads;
  // Model/credential updates fan out synchronously to both independent observers.
  const invalidate=()=>{epoch++};const notify=()=>{bridge.scheduleRefresh();bridge.scheduleRefresh()};
  if(bridgeFirst){notify();invalidate()}else{invalidate();notify()}
  await settle();assert.equal(reads,previousReads+1);assert.deepEqual(bridge.snapshot(),{phase:'ready',generation:'fixture-1'});
  await assert.rejects(bridge.transcribe({audio:new Uint8Array(),language:'auto',generation:old},new AbortController().signal),{code:'service-error'});assert.equal(dispatch,0);
  ready=false;bridge.scheduleRefresh();await settle();assert.equal(bridge.snapshot().phase,'unavailable');
  service=undefined;bridge.scheduleRefresh();await settle();assert.equal(bridge.snapshot().phase,'unavailable');
  const last=reads;bridge.scheduleRefresh();bridge.dispose();await settle();assert.equal(reads,last);assert.equal(dispatch,0);
 }
 const patch=await read('voice.patch');assert.match(patch,/service==='pairQwenAsr'\|\|service==='credentials'/);assert.match(patch,/bridge\.scheduleRefresh\(\)/);
});
