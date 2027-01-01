// Qualification-only read-only bridge to the same-job native JSONL reader.
// The original host builds its exact native parser; this fresh helper runs
// those pinned sources with Node's built-in TS transform, no profile writes.
import assert from 'node:assert/strict'
import {readFileSync,realpathSync,lstatSync} from 'node:fs'
import {join} from 'node:path'
import {pathToFileURL,fileURLToPath} from 'node:url'
import {zstdDecompressSync} from 'node:zlib'
const LIMIT=16*1024*1024
const keys=(x,k)=>x&&typeof x==='object'&&!Array.isArray(x)&&Object.keys(x).sort().join('|')===k.slice().sort().join('|')
const equalTitle=(event,accepted)=>event?.type==='session/title'&&event.seq===accepted.seq&&
 keys(event.data,['title','messageSeqs','source'])&&event.data.title===accepted.title&&Array.isArray(event.data.messageSeqs)&&event.data.messageSeqs.length===0&&
 keys(event.data.source,['kind'])&&event.data.source.kind==='user'
export function inspectCommittedNativeSession(raw,{name,id,accepted,scanZstdFrames,SessionLogScanner}){
 try{
  assert(Buffer.isBuffer(raw)&&raw.length>0&&raw.length<=LIMIT)
  const match=/^session\.v([1-9][0-9]*)\.jsonl(\.zstd)?$/.exec(name)
  assert(match&&/^session-[a-f0-9-]{36}$/.test(id)&&Number.isSafeInteger(accepted.seq)&&accepted.seq>=0&&accepted.seq<4096&&typeof accepted.title==='string'&&accepted.title.length<=240)
  let plaintext
  if(match[2]){
   const scan=scanZstdFrames(raw,4097),frames=scan.frames
   assert(scan.tornStart===undefined&&frames.length>0&&frames.length<=4096&&frames[0].start===0&&frames.at(-1).end===raw.length)
   let cursor=0,size=0
   plaintext=frames.map((frame,index)=>{
    assert(frame.start===cursor&&frame.end>frame.start);cursor=frame.end
    const decoded=zstdDecompressSync(raw.subarray(frame.start,frame.end),{maxOutputLength:LIMIT-size,info:true})
    assert(decoded.engine.bytesWritten===frame.end-frame.start)
    const b=decoded.buffer;assert(b.length>0&&b.at(-1)===10)
    if(index===0)assert.equal(b.indexOf(10),b.length-1)
    size+=b.length;assert(size<=LIMIT)
    return b
   })
  }else{
   const end=raw.indexOf(10);assert(end>0&&raw.at(-1)===10)
   plaintext=[raw.subarray(0,end+1),raw.subarray(end+1)]
  }
  // Native strict scanner admits current canonical headers/events; no torn
  // records, alternate generation, inherited or recovered prefix.
  const utf8=new TextDecoder('utf-8',{fatal:true});for(const chunk of plaintext)utf8.decode(chunk)
  const scanner=new SessionLogScanner(plaintext[0],'strict')
  for(const b of plaintext.slice(1))scanner.write(b)
  const parsed=scanner.finish(),progress=scanner.checkpoint()
  assert(progress.inputBytes===progress.committedBytes&&parsed.committedBytes===progress.inputBytes&&parsed.meta.id===id&&parsed.meta.version===Number(match[1])&&parsed.meta.isSeeded===false&&parsed.inheritedEventCount===0&&parsed.events.length<=4096)
  const events=parsed.events,row=events[accepted.seq]
  if(!row)return {state:'pending',events:events.length}
  if(!equalTitle(row,accepted))return {state:'wrong-rename',events:events.length}
  if(events.length!==accepted.seq+1){
   const suffix=events.slice(accepted.seq+1),marker=suffix[0]
   if(suffix.length===1&&marker.type==='session/end-seed'&&marker.seq===accepted.seq+1&&Number.isSafeInteger(marker.time)&&marker.time>=0&&keys(marker.data,[]))return {state:'resume-marker',events:events.length}
   const category=suffix.every(x=>x.type==='workspace-root/change')?'workspace-root':suffix.every(x=>x.type==='session/title')?'title':'other'
   return {state:'extra-after-rename',events:events.length,suffix:category}
  }
  return {state:'committed',events:events.length}
 }catch{return {state:'unqualified',events:0}}
}
if(import.meta.main){
 // All paths are supplied by the approved same-job fixture, not user input;
 // no environment or real profile is read. Exact native source modules only.
 try{
  const [root,name,id,seq,title]=process.argv.slice(2)
  assert(process.argv.length===7&&realpathSync(root)===root)
  const vendor=fileURLToPath(new URL('../../vendor/dsh/packages/session/session-persistence-jsonl/src/',import.meta.url))
  for(const leaf of ['format.ts','zstd.ts','zstd-private-decoder.ts','zstd-public-decoder.ts']){
   const p=join(root,leaf),s=lstatSync(p);assert(s.isFile()&&!s.isSymbolicLink()&&realpathSync(p)===p)
   assert(readFileSync(p).equals(readFileSync(join(vendor,leaf))))
  }
  const {SessionLogScanner}=await import(pathToFileURL(join(root,'format.ts')).href)
  const {scanZstdFrames}=await import(pathToFileURL(join(root,'zstd.ts')).href)
  const raw=readFileSync(0);assert(raw.length<=LIMIT)
  const result=inspectCommittedNativeSession(raw,{name,id,accepted:{seq:Number(seq),title},scanZstdFrames,SessionLogScanner})
  console.log(JSON.stringify(result))
 }catch{console.log(JSON.stringify({state:'unqualified',events:0}));process.exitCode=1}
}
