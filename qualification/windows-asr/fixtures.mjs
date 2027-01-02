import assert from 'node:assert/strict'
import fs from 'node:fs'
import path from 'node:path'
import {createHash} from 'node:crypto'
import {pathToFileURL} from 'node:url'
const readWave=(root,lang,meta)=>{
 const name=lang+'.wav'
 const raw=fs.readFileSync(path.join(root,name)); assert.equal(raw.length,meta.bytes);assert.equal(createHash('sha256').update(raw).digest('hex'),meta.sha256);assert.equal(createHash('sha1').update('blob '+raw.length+'\0').update(raw).digest('hex'),meta.gitBlob);assert.equal(raw.toString('ascii',0,4),'RIFF');assert.equal(raw.toString('ascii',8,12),'WAVE');assert.equal(raw.readUInt32LE(4),raw.length-8)
 let fmt, pcm
 for(let i=12;i+8<=raw.length;){const n=raw.readUInt32LE(i+4),end=i+8+n;assert(end<=raw.length);const tag=raw.toString('ascii',i,i+4);if(tag==='fmt '){assert(!fmt);fmt=raw.subarray(i+8,end)}if(tag==='data'){assert(!pcm);pcm=raw.subarray(i+8,end)}i=end+(n%2)}
 assert(fmt&&pcm);assert.equal(fmt.readUInt16LE(0),1);assert.equal(fmt.readUInt16LE(2),1);assert.equal(fmt.readUInt32LE(4),48000);assert.equal(fmt.readUInt32LE(8),96000);assert.equal(fmt.readUInt16LE(12),2);assert.equal(fmt.readUInt16LE(14),16);assert.equal(pcm.length%2,0)
 assert.equal(pcm.length/2,meta.samples48k);assert(pcm.length>=96000&&pcm.length<=960000&&pcm.length%6===0);assert(pcm.some(x=>x!==0));return pcm
}
export const wav=pcm=>{const h=Buffer.alloc(44);h.write('RIFF');h.writeUInt32LE(pcm.length+36,4);h.write('WAVEfmt ',8);h.writeUInt32LE(16,16);h.writeUInt16LE(1,20);h.writeUInt16LE(1,22);h.writeUInt32LE(16000,24);h.writeUInt32LE(32000,28);h.writeUInt16LE(2,32);h.writeUInt16LE(16,34);h.write('data',36);h.writeUInt32LE(pcm.length,40);return Buffer.concat([h,pcm])}
// Deterministic fixed-point 31-tap symmetric low-pass, normalized to sum
// 32768, 6.8kHz cutoff on 48kHz input, followed by decimation by 3.
// Exactly the same derived waveform is used on both native cohorts.
// No dependency download, audio upload, normalization gain or model-side editing.
const FILTER=[0,-1,-29,-79,-56,130,395,433,-43,-919,-1510,-884,1426,4875,8008,9276,8008,4875,1426,-884,-1510,-919,-43,433,395,130,-56,-79,-29,-1,0]
export function downsample48k(pcm){
 const n=pcm.length/2;assert(Number.isInteger(n)&&n%3===0)
 const out=Buffer.alloc(n/3*2)
 for(let j=0;j<n/3;j++){
  let sum=0
  for(let k=0;k<FILTER.length;k++){const i=j*3+k-15;if(i>=0&&i<n)sum+=pcm.readInt16LE(i*2)*FILTER[k]}
  const sample=Math.max(-32768,Math.min(32767,Math.round(sum/32768)))
  out.writeInt16LE(sample,j*2)
 }
 assert(out.some(x=>x!==0));return out
}
export function loadFixtures(root){
 const manifest=JSON.parse(fs.readFileSync(path.join(root,'public-fixtures.json'),'utf8'))
 const fixtures={}
 for(const lang of ['zh','en']){
  const meta=manifest.clips[lang],raw=readWave(root,lang,meta),pcm=downsample48k(raw)
  assert.equal(pcm.length,meta.samples48k/3*2)
  const single=wav(pcm),double=wav(Buffer.concat([pcm,Buffer.alloc(64000),pcm]))
  assert.equal(pcm.length,meta.samples16k*2);assert.equal(createHash('sha256').update(single).digest('hex'),meta.canonicalSha256);assert.equal(createHash('sha256').update(double).digest('hex'),meta.doubleSha256)
  fixtures[lang]={single,double,seconds:pcm.length/32000,reference:meta.reference,source:meta.id}
 }
 return fixtures
}
// Real VAD front's start/count are PCM sample indices. VAD can retain up to
// minSilence(0.5s)+onsetPadding(0.3s); never admit a segment through the
// known middle of the two-second silent interval. Each utterance is scored separately.
export function checkSegments(segments,seconds,target){
 const norm=s=>s.normalize('NFKC').toLowerCase().replace(/[^\p{L}\p{N}]/gu,'')
 const n=Math.round(seconds*16000), second=n+32000, total=2*n+32000
 const windows=[[],[]];let end=0
 assert(segments.length>=2)
 for(const s of segments){
  assert(Number.isSafeInteger(s.start)&&Number.isSafeInteger(s.count)&&s.start>=end&&s.count>0&&s.start+s.count<=total&&norm(s.text))
  end=s.start+s.count
  const first=s.start<n&&end<=n+12800
  const next=s.start>=second-4800&&end>second
  assert(first!==next,'actual VAD segment crosses known silence or falls outside speech window')
  windows[first?0:1].push(norm(s.text))
 }
 for(const w of windows){assert(w.length>0);assert.equal(w.join(''),target)}
}

if(import.meta.url===pathToFileURL(process.argv[1]).href){const root=process.argv[2];const {validateWave}=await import(pathToFileURL(path.resolve(root,'vendor/dsh/packages/experimental/speech-to-text/src/wave.ts')).href);const f=loadFixtures(root);for(const v of Object.values(f)){assert.equal(validateWave(v.single,130),v.seconds);assert.equal(validateWave(v.double,130),(v.double.length-44)/32000)};console.log(JSON.stringify(Object.fromEntries(Object.entries(f).map(([k,v])=>[k,{source:v.source,reference:v.reference,seconds:v.seconds,sha256:createHash('sha256').update(v.single).digest('hex'),doubleSHA:createHash('sha256').update(v.double).digest('hex')}]))))}
