import assert from 'node:assert/strict'
import path from 'node:path'
import {spawn} from 'node:child_process'
import {randomBytes,createHash} from 'node:crypto'
import {once} from 'node:events'
import net from 'node:net'
const [root,cohort]=process.argv.slice(2)
const sha=b=>createHash('sha256').update(b).digest('hex')
const norm=s=>s.normalize('NFKC').toLowerCase().replace(/[^\p{L}\p{N}]/gu,'')

import {loadFixtures,wav,checkSegments} from './fixtures.mjs'
const fixtures=loadFixtures(root)
const expect=Object.fromEntries(Object.entries(fixtures).map(([lang,f])=>[lang,norm(f.reference)]))
const sleep=ms=>new Promise(r=>setTimeout(r,ms))
const token=randomBytes(32).toString('hex')
const worker=path.join(root,'vendor/dsh/packages/experimental/speech-to-text-sensevoice/src/worker.ts')
const config={dataRoot:root,model:path.join(root,'model.int8.onnx'),tokens:path.join(root,'tokens.txt'),vad:path.join(root,'silero_vad.onnx'),threads:2,segmentSeconds:30,vadThreshold:.5,minSpeechSeconds:.25,minSilenceSeconds:.5,vadOnsetPaddingSeconds:.3,maxAudioBytes:4*1024*1024}
const child=spawn(process.execPath,['--experimental-transform-types','--import',path.join(root,'observe.mjs'),worker,JSON.stringify(config)],{cwd:root,env:{...process.env,DSH_SPEECH_TOKEN:token,PAIR_ASR_ROOT:root},stdio:['ignore','pipe','pipe']})
const exited=once(child,'exit');exited.catch(()=>{});let stderr='',stdout='',events=[],batches=[],port,spawnError;child.once('error',e=>{spawnError=e})
child.stderr.on('data',b=>{stderr+=b.toString();if(stderr.length>65536){child.kill();return}for(;;){let i=stderr.indexOf('\n');if(i<0)break;const l=stderr.slice(0,i);stderr=stderr.slice(i+1);if(l.startsWith('PAIR_Q_ASR_SEG '))events.push(JSON.parse(l.slice(15)));else if(l.startsWith('PAIR_Q_ASR_END ')){const {request}=JSON.parse(l.slice(15));batches.push({request,events});events=[]}}})
child.stdout.on('data',b=>{stdout+=b.toString();if(stdout.length>1024)child.kill()})
const bounded=async(fn,ms=120000)=>Promise.race([fn,new Promise((_,rej)=>{const t=setTimeout(()=>rej(Error('deadline')),ms);t.unref()})])
const results={}
try{
 const start=performance.now()
 while(!stdout.includes('\n')){if(spawnError)throw spawnError;assert.equal(child.exitCode,null);assert.equal(child.signalCode,null);if(performance.now()-start>90000)throw Error('worker readiness timeout');await sleep(50)}
 const ready=JSON.parse(stdout.trim());assert.deepEqual(Object.keys(ready),['port']);port=ready.port;assert(Number.isSafeInteger(port)&&port>0&&port<65536)
 const call=async(audio,lang,auth=token,signal)=>{const response=await fetch('http://127.0.0.1:'+port+'/transcribe?language='+lang,{method:'POST',headers:{authorization:'Bearer '+auth,'content-type':'audio/wav'},body:audio,signal:signal??AbortSignal.timeout(45000)});return {status:response.status,value:await response.json()}}
 let completed=0
 const take=async(n)=>{for(let j=0;j<100&&!batches.length;j++)await sleep(10);assert(batches.length>0,'missing actual response boundary');const batch=batches.shift();assert.equal(batch.request,++completed);assert(batch.events.length>=n);return batch.events}
 for(const lang of ['zh','en']){
  const f=fixtures[lang], one=[]
  for(let i=0;i<2;i++){const r=await call(f.single,lang);assert.equal(r.status,200);assert.equal(norm(r.value.text),expect[lang]);assert.equal(r.value.audioSeconds,f.seconds);assert(Number.isFinite(r.value.inferenceSeconds)&&r.value.inferenceSeconds>=0);const seg=await take(1);assert(seg.length>0&&seg.every(s=>norm(s.text)));assert.equal(seg.map(s=>norm(s.text)).join(''),expect[lang]);one.push({normalized:norm(r.value.text),duration:r.value.audioSeconds,inference:r.value.inferenceSeconds})}
  const r=await call(f.double,lang);assert.equal(r.status,200);assert.equal(norm(r.value.text),expect[lang]+expect[lang]);const segments=await take(2)
  assert.equal(r.value.audioSeconds,(f.double.length-44)/32000);assert.equal(f.double.length-44,2*(f.single.length-44)+64000)
  checkSegments(segments,f.seconds,expect[lang])
  results[lang]={fixtureSHA:sha(f.single),doubleSHA:sha(f.double),one,segments:segments.map(s=>({start:s.start,count:s.count,normalized:norm(s.text)})),doubleDuration:r.value.audioSeconds}
 }
 const sil=await call(wav(Buffer.alloc(64000)),'auto'); assert.equal(sil.status,200);assert.equal(sil.value.text.trim(),'');assert.equal((await take(0)).length,0)
 for(const [audio,lang,auth,status] of [[Buffer.alloc(100),'zh',token,400],[fixtures.zh.single,'invalid',token,400],[fixtures.zh.single,'zh','wrong',401],[Buffer.alloc(4),'zh',token,413]]){const r=await call(audio,lang,auth);assert.equal(r.status,status);assert.equal((await take(0)).length,0)}
 const abort=new AbortController();abort.abort();await assert.rejects(call(fixtures.zh.single,'zh',token,abort.signal))
 const again=await call(fixtures.zh.single,'zh');assert.equal(again.status,200);assert.equal(norm(again.value.text),expect.zh);assert((await take(1)).length>=1)
 const finalFence=await call(Buffer.alloc(4),'zh');assert.equal(finalFence.status,413);assert.equal((await take(0)).length,0);assert.equal(batches.length,0);assert.equal(events.length,0)
}finally{
 child.kill();await bounded(exited,10000)
 if(port){const released=await new Promise(resolve=>{const c=net.connect(port,'127.0.0.1');c.setTimeout(1000);c.on('connect',()=>{c.destroy();resolve(false)});c.on('error',()=>resolve(true));c.on('timeout',()=>{c.destroy();resolve(false)})});assert(released,'worker port not released')}
}
console.log(JSON.stringify({cohort,results,executionScope:'actual local CPU inference and authenticated 127.0.0.1 worker; OS egress isolation not validated',osEgressIsolationValidated:false,workerExited:true,portReleased:true,hostUICancelTested:false}))
