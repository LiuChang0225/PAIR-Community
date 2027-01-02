import assert from 'node:assert/strict'
import fs from 'node:fs'
import path from 'node:path'
import {createHash} from 'node:crypto'
import {pathToFileURL} from 'node:url'
const readWave=(root,name)=>{
 const raw=fs.readFileSync(path.join(root,name)); assert.equal(raw.toString('ascii',0,4),'RIFF');assert.equal(raw.toString('ascii',8,12),'WAVE');assert.equal(raw.readUInt32LE(4),raw.length-8)
 let fmt, pcm
 for(let i=12;i+8<=raw.length;){const n=raw.readUInt32LE(i+4),end=i+8+n;assert(end<=raw.length);const tag=raw.toString('ascii',i,i+4);if(tag==='fmt '){assert(!fmt);fmt=raw.subarray(i+8,end)}if(tag==='data'){assert(!pcm);pcm=raw.subarray(i+8,end)}i=end+(n%2)}
 assert(fmt&&pcm);assert.equal(fmt.readUInt16LE(0),1);assert.equal(fmt.readUInt16LE(2),1);assert.equal(fmt.readUInt32LE(4),16000);assert.equal(fmt.readUInt32LE(8),32000);assert.equal(fmt.readUInt16LE(12),2);assert.equal(fmt.readUInt16LE(14),16);assert.equal(pcm.length%2,0)
 assert(pcm.length>=32000&&pcm.length<=320000);assert(pcm.some(x=>x!==0));return pcm
}
export const wav=pcm=>{const h=Buffer.alloc(44);h.write('RIFF');h.writeUInt32LE(pcm.length+36,4);h.write('WAVEfmt ',8);h.writeUInt32LE(16,16);h.writeUInt16LE(1,20);h.writeUInt16LE(1,22);h.writeUInt32LE(16000,24);h.writeUInt32LE(32000,28);h.writeUInt16LE(2,32);h.writeUInt16LE(16,34);h.write('data',36);h.writeUInt32LE(pcm.length,40);return Buffer.concat([h,pcm])}
export function loadFixtures(root){const fixtures={}
for(const lang of ['zh','en']){const pcm=readWave(root,lang+'.wav');fixtures[lang]={single:wav(pcm),double:wav(Buffer.concat([pcm,Buffer.alloc(64000),pcm])),seconds:pcm.length/32000}}
return fixtures}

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

if(import.meta.url===pathToFileURL(process.argv[1]).href){const root=process.argv[2];const {validateWave}=await import(pathToFileURL(path.resolve(root,'vendor/dsh/packages/experimental/speech-to-text/src/wave.ts')).href);const f=loadFixtures(root);for(const v of Object.values(f)){assert.equal(validateWave(v.single,130),v.seconds);assert.equal(validateWave(v.double,130),2*v.seconds+2)};console.log(JSON.stringify(Object.fromEntries(Object.entries(f).map(([k,v])=>[k,{seconds:v.seconds,sha256:createHash('sha256').update(v.single).digest('hex'),doubleSHA:createHash('sha256').update(v.double).digest('hex')}]))))}
