// Owner-task-lifetime, transient original KC output receipts. No library
// generation, draft, persistent knowledge or third-party communication.
import * as fs from 'node:fs/promises'
import { constants } from 'node:fs'
import { join } from 'node:path'
import { createHash } from 'node:crypto'
import { canonicalDir, confirmDir, directory, createDir, ensureAuthorized, identifier, objectId, uuid, fail } from './common.mjs'

const TTL=10*60*1000, PAGE=64*1024
const names=new Set(['stdout','stderr','plan','applied'])
const artifactFields=x=>x==='manifest'||x==='markdown'||typeof x==='string'&&/^asset-[a-f0-9]{64}$/.test(x)
const equalScope=(a,b)=>['principal','project','ownerTask','vaultId','snapshotId','manifestId','draftId'].every(k=>a?.[k]===b?.[k])
const sameTask=(a,b)=>['principal','project','ownerTask','vaultId','draftId'].every(k=>a?.[k]===b?.[k])
const checkScope=s=>{
  if(!s||!identifier(s.principal)||!identifier(s.project)||!identifier(s.ownerTask)||!objectId(s.vaultId)||!objectId(s.snapshotId)||!objectId(s.manifestId)||s.draftId!==undefined&&!objectId(s.draftId))fail('KC_RESULT_SCOPE_REQUIRED')
}
const validDigest=x=>typeof x==='string'&&/^[a-f0-9]{64}$/.test(x)
function sameFile(a,b){return a.isFile()&&b.isFile()&&!a.isSymbolicLink()&&!b.isSymbolicLink()&&a.nlink===1n&&b.nlink===1n&&a.dev===b.dev&&a.ino===b.ino&&a.size===b.size&&a.mtimeNs===b.mtimeNs&&a.ctimeNs===b.ctimeNs}
function currentOpts(opts,lifetime){return {guard:opts.guard,signal:AbortSignal.any([lifetime,...(opts.signal?[opts.signal]:[])])}}
function validLifetime(signal){return signal&&typeof signal.addEventListener==='function'&&typeof signal.throwIfAborted==='function'}
function replacements(pairs){
  const seen=new Set(),result=[]
  for(const [source,replacement] of pairs??[]){
    if(typeof source!=='string'||source.length===0||typeof replacement!=='string')fail('KC_RESULT_INVALID')
    for(const text of [source,JSON.stringify(source).slice(1,-1)]){
      if(seen.has(text))continue
      seen.add(text);result.push({from:Buffer.from(text,'utf8'),to:Buffer.from(replacement,'utf8')})
    }
  }
  return result.sort((a,b)=>b.from.length-a.from.length)
}
// Byte-stream replacement of only private operation paths. Preserve every
// other byte, including Unicode code units split across chunks. Retain both
// original and normalized size/SHA, do not claim byte identity when changed.
async function spool(pin,field,source,pairs,opts){
  const path=join(pin.path,field),fd=await fs.open(path,'wx',0o600)
  const rawHash=createHash('sha256'),hash=createHash('sha256')
  let rawSize=0,size=0,pending=Buffer.alloc(0)
  const rules=replacements(pairs),keep=Math.max(0,...rules.map(r=>r.from.length-1))
  async function write(bytes){
    if(!bytes.length)return
    await ensureAuthorized(opts);hash.update(bytes);size+=bytes.length
    let offset=0
    while(offset<bytes.length){const r=await fd.write(bytes,offset,bytes.length-offset,null);if(!r.bytesWritten)fail('KC_RESULT_INVALID');offset+=r.bytesWritten}
  }
  async function flush(bytes,last=false){
    const limit=last?bytes.length:Math.max(0,bytes.length-keep)
    let cursor=0
    while(cursor<limit){
      let at=-1,chosen
      for(const rule of rules){
        const found=bytes.indexOf(rule.from,cursor)
        if(found>=0&&found<limit&&(at<0||found<at)){at=found;chosen=rule}
      }
      if(at<0){await write(bytes.subarray(cursor,limit));cursor=limit;break}
      await write(bytes.subarray(cursor,at));await write(chosen.to);cursor=at+chosen.from.length
    }
    pending=Buffer.from(bytes.subarray(cursor))
  }
  try{
    const stream=Buffer.isBuffer(source)?[source]:source
    for await(const data of stream){
      await ensureAuthorized(opts)
      const bytes=Buffer.isBuffer(data)?data:Buffer.from(data);rawHash.update(bytes);rawSize+=bytes.length
      if(!Number.isSafeInteger(rawSize))fail('KC_RESULT_INVALID')
      await flush(pending.length?Buffer.concat([pending,bytes]):bytes)
    }
    await flush(pending,true)
    if(pending.length||!Number.isSafeInteger(size))fail('KC_RESULT_INVALID')
    await fd.sync();await ensureAuthorized(opts)
    return {field,bytes:size,sha256:hash.digest('hex'),originalBytes:rawSize,originalSha256:rawHash.digest('hex')}
  }finally{pending.fill(0);await fd.close()}
}
// Full-file integrity check before returning one exact bounded byte slice.
async function verifiedPage(pin,field,metadata,offset,maxBytes,opts){
  await ensureAuthorized(opts);await confirmDir(pin)
  const path=join(pin.path,field);let fd
  try{
    const before=await fs.lstat(path,{bigint:true})
    if(!before.isFile()||before.isSymbolicLink()||before.nlink!==1n||before.size!==BigInt(metadata.bytes))fail('KC_RESULT_MISMATCH')
    fd=await fs.open(path,constants.O_RDONLY|(constants.O_NOFOLLOW||0))
    if(!sameFile(before,await fd.stat({bigint:true})))fail('KC_RESULT_MISMATCH')
    const hash=createHash('sha256'),block=Buffer.alloc(1024*1024),chunks=[]
    let cursor=0;const end=Math.min(metadata.bytes,offset+maxBytes)
    for(;;){
      await ensureAuthorized(opts)
      const r=await fd.read(block,0,block.length,null);if(!r.bytesRead)break
      const b=block.subarray(0,r.bytesRead);hash.update(b)
      const left=Math.max(offset,cursor),right=Math.min(end,cursor+r.bytesRead)
      if(right>left)chunks.push(Buffer.from(b.subarray(left-cursor,right-cursor)))
      cursor+=r.bytesRead
    }
    if(cursor!==metadata.bytes||hash.digest('hex')!==metadata.sha256||!sameFile(before,await fd.stat({bigint:true}))||
       !sameFile(before,await fs.lstat(path,{bigint:true})))fail('KC_RESULT_MISMATCH')
    await confirmDir(pin);await ensureAuthorized(opts)
    const page=Buffer.concat(chunks)
    return {encoding:'base64',data:page.toString('base64'),offset,nextOffset:end<metadata.bytes?end:null,totalBytes:metadata.bytes,sha256:metadata.sha256}
  }catch(e){if(e?.code==='ENOENT')fail('KC_RESULT_EXPIRED');throw e}finally{await fd?.close()}
}

export function createKcOutputStore(home,{ttlMs=TTL,now=()=>Date.now()}={}){
  if(!Number.isSafeInteger(ttlMs)||ttlMs<1||ttlMs>TTL)fail('KC_RESULT_INVALID')
  const rows=new Map(),pending=new Set(),operations=new Set(),life=new AbortController()
  let basePromise,closed=false
  async function base(){
    if(!basePromise)basePromise=(async()=>{
      await confirmDir(home)
      const p=await directory(join(home.path,'kc-read-results'),{create:true})
      // Only expired directories explicitly reserved for transient output
      // receipts are removed. A live other-process receipt is not touched.
      for(const item of await fs.readdir(p.path,{withFileTypes:true})){
        const m=/^output_([0-9]{13})_([a-f0-9]{32})$/.exec(item.name)
        if(!m||!item.isDirectory()||item.isSymbolicLink()||Number(m[1])>now())continue
        try{const old=await canonicalDir(join(p.path,item.name));await confirmDir(old);await fs.rm(old.path,{recursive:true,force:true})}catch{}
      }
      return p
    })()
    return basePromise
  }
  async function retire(row){
    if(row.removal)return row.removal
    if(rows.get(row.id)===row)rows.delete(row.id)
    row.closed=true;row.abort.abort();clearTimeout(row.timer);row.taskSignal.removeEventListener('abort',row.onAbort)
    row.removal=(async()=>{await confirmDir(row.pin);await fs.rm(row.pin.path,{recursive:true,force:true})})()
    pending.add(row.removal);row.removal.then(()=>pending.delete(row.removal),()=>pending.delete(row.removal))
    return row.removal
  }
  function descriptor(row){return {receiptId:row.id,snapshotId:row.scope.snapshotId,expiresAt:row.expiresAt,kind:row.kind,...(row.scope.draftId?{draftId:row.scope.draftId}:{}),fields:structuredClone(row.fields)}}
  async function capture(input){
    if(closed)fail('KC_RESULT_EXPIRED')
    const operation=captureInternal(input);operations.add(operation)
    try{return await operation}finally{operations.delete(operation)}
  }
  async function captureInternal({scope,taskSignal,kind,streams,normalizePaths=[],guard,signal}){
    checkScope(scope)
    if(typeof guard!=='function'||!validLifetime(taskSignal)||!['original-cli','pattern-pull','document-artifact'].includes(kind)||(kind==='document-artifact')!==(scope.draftId!==undefined)||!Array.isArray(streams)||!streams.length)fail('KC_RESULT_SCOPE_REQUIRED')
    const opts=currentOpts({guard,signal},AbortSignal.any([taskSignal,life.signal])),root=await base()
    await ensureAuthorized(opts);await confirmDir(root)
    const id=uuid('output'),expiresAt=now()+ttlMs
    const pin=await createDir(join(root.path,'output_'+expiresAt+'_'+id.slice('output_'.length)))
    let row
    try{
      const fields=[],seen=new Set()
      for(const item of streams){
        if(!item||!(kind==='document-artifact'?artifactFields(item.field):names.has(item.field))||seen.has(item.field)||!item.source)fail('KC_RESULT_INVALID')
        seen.add(item.field)
        const source=typeof item.source==='function'?item.source():item.source
        const meta=await spool(pin,item.field,source,normalizePaths,opts)
        // Optional exact source seal (existing pull review artifacts).
        if(item.expectedSha256!==undefined&&(!validDigest(item.expectedSha256)||meta.originalSha256!==item.expectedSha256)||item.expectedBytes!==undefined&&meta.originalBytes!==item.expectedBytes)fail('KC_RESULT_MISMATCH')
        fields.push(meta)
      }
      await ensureAuthorized(opts)
      if(now()>=expiresAt)fail('KC_RESULT_EXPIRED')
      await ensureAuthorized(opts)
      const previous=[...rows.values()].filter(old=>sameTask(old.scope,scope))
      const abort=new AbortController(),onAbort=()=>{if(row)void retire(row).catch(()=>{})}
      row={id,pin,scope:structuredClone(scope),kind,fields,expiresAt,taskSignal,abort,onAbort,closed:false}
      rows.set(id,row)
      taskSignal.addEventListener('abort',onAbort,{once:true})
      row.timer=setTimeout(()=>void retire(row).catch(()=>{}),Math.max(0,expiresAt-now()));row.timer.unref?.()
      await Promise.allSettled(previous.map(retire))
      if(taskSignal.aborted||closed||row.closed){await retire(row);fail('KC_RESULT_EXPIRED')}
      await ensureAuthorized(opts)
      return descriptor(row)
    }catch(e){if(row)await retire(row).catch(()=>{});else{await confirmDir(pin);await fs.rm(pin.path,{recursive:true,force:true})}throw e}
  }
  async function current(input){
    if(closed)fail('KC_RESULT_EXPIRED')
    if(typeof input.guard!=='function')fail('KC_RESULT_SCOPE_REQUIRED')
    checkScope(input.scope);await ensureAuthorized(input)
    const row=rows.get(input.receiptId)
    if(!row||row.closed)fail('KC_RESULT_EXPIRED')
    if(now()>=row.expiresAt||row.taskSignal.aborted){await retire(row);fail('KC_RESULT_EXPIRED')}
    if(!equalScope(row.scope,input.scope)){
      // An authenticated same task observing a newer published manifest may
      // retire its former receipt, never another owner/task's private data.
      if(sameTask(row.scope,input.scope))await retire(row)
      fail('KC_RESULT_MISMATCH')
    }
    return row
  }
  async function read(input){
    const row=await current(input),meta=row.fields.find(f=>f.field===input.field)
    if(!meta||!validDigest(input.expectedSha256)||meta.sha256!==input.expectedSha256)fail('KC_RESULT_MISMATCH')
    const offset=input.offset??0,maxBytes=input.maxBytes??PAGE
    if(!Number.isSafeInteger(offset)||offset<0||offset>meta.bytes||!Number.isSafeInteger(maxBytes)||maxBytes<1||maxBytes>PAGE)fail('KC_REVIEW_PAGE_INVALID')
    const opts=currentOpts(input,row.abort.signal)
    const page=await verifiedPage(row.pin,meta.field,meta,offset,maxBytes,opts)
    await current(input)
    return {...page,receiptId:row.id,snapshotId:row.scope.snapshotId,...(row.scope.draftId?{draftId:row.scope.draftId}:{}),field:meta.field}
  }
  async function dispose(input){
    const row=await current(input);await retire(row);return {disposed:true}
  }
  async function disposeInternal(id){const row=rows.get(id);if(row)await retire(row)}
  async function invalidate({principal,project,vaultId,manifestId}){
    await Promise.allSettled([...rows.values()].filter(r=>r.scope.principal===principal&&r.scope.project===project&&r.scope.vaultId===vaultId&&r.scope.manifestId!==manifestId).map(retire))
  }
  async function invalidateDraft({principal,project,vaultId,draftId}){
    await Promise.allSettled([...rows.values()].filter(r=>r.scope.principal===principal&&r.scope.project===project&&r.scope.vaultId===vaultId&&r.scope.draftId===draftId).map(retire))
  }
  async function close(){
    closed=true;life.abort()
    await Promise.allSettled([...operations])
    await Promise.allSettled([...rows.values()].map(retire))
    await Promise.allSettled([...pending])
  }
  return Object.freeze({updateIdle:()=>rows.size===0&&operations.size===0&&pending.size===0,capture,read,dispose,disposeInternal,invalidate,invalidateDraft,close})
}
