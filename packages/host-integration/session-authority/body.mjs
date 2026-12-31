/**
 * PAIR internal, unregistered V5 plaintext JSONL adapter (Darwin candidate).
 * Native RC1 supplies logical row codec/scanner, handle mutation chain and
 * kernel write lease. Only physical V5 framing, location and IO are owned here.
 * No SessionPersistence service, permissions, registry, migration or SDK code.
 */
import { constants,lstatSync,realpathSync } from 'node:fs'
import { lstat, realpath, open, mkdir, readdir, link, unlink } from 'node:fs/promises'
import { dirname, isAbsolute, join, resolve } from 'node:path'
import { randomUUID,createHash } from 'node:crypto'
import { isDeepStrictEqual } from 'node:util'
import { checkSessionLog, SessionLogOffset } from '@deepseek-ai/dsh-session'
import { validateStoredEvents, materializeAppendBatch, assertContiguous, SessionAlreadyOwnedError, SessionFormatUnsupportedError } from '@deepseek-ai/dsh-session-persistence'
import { SessionLogScanner, toHeaderLine, eventLines, generationLogPath, generationLogFilename, sessionDir } from '@deepseek-ai/dsh-session-persistence-jsonl'
import { SessionWriteLease, LEASE_FILENAME } from '@deepseek-ai/dsh-session-persistence-jsonl'
import { JsonlSessionHandle } from '@deepseek-ai/dsh-session-persistence-jsonl'
import { requireReceiptQualification,requireReceiptSchema,isMixedQualification,isControlQualification,isToolQualification,isApprovalQualification,isProviderPreviewQualification,isProviderGeneralQualification,isProviderToolQualification,isProviderContextQualification,isProviderSystemQualification,isProviderSystemToolsQualification,requireProviderBindingQualification,validateGeneralProviderTextTimeline,validateNativeSystemTimeline,validateProviderTextTimeline,isSyntheticApprovalNativeEvent,isSyntheticToolNativeEvent,isGeneralApprovalNativeEvent,isGeneralToolNativeEvent,validateGeneralProviderToolTimeline,validateFixtureToolTimeline,nativeTitleRowType,decodeNativeTitleRow,makeNativeTitleRow,validateNativeTitleHistory,isProviderSystemToolErrorsQualification,initialPermissionRowType,decodeInitialPermissionRow,makeInitialPermissionRow,nativeRowType,decodeNativeRow,makeNativeRow,decodeReceiptRow,makeReceiptRow,projectReceiptRows,projectReceiptSnapshot,receiptGeneration } from './receipt.mjs'
import { SessionAuthorityError, MAX_V5_HEADER_BYTES, encodeV5Header, decodeV5Header, parseEngineBinding, observeV5, assertUnchangedV5, assertV5Location } from './index.mjs'

/** Explicit bounded qualification, not the future production history limit. */
export const MAX_V5_LOG_BYTES = 64 * 1024 * 1024
const MAX_DIRECTORY_ENTRIES = 100_000
const fileName = generationLogFilename(5, 'none')
const fail = code => { throw new SessionAuthorityError(code) }
const safeError = (e,fallback='PAIR_SESSION_BODY_IO_FAILED') => e instanceof SessionAuthorityError ? e
  : e instanceof SessionAlreadyOwnedError ? new SessionAuthorityError('PAIR_SESSION_ALREADY_OWNED')
  : e instanceof SessionFormatUnsupportedError ? new SessionAuthorityError('PAIR_SESSION_EVENT_SCHEMA_UNSUPPORTED')
  : e?.name === 'AbortError' ? new SessionAuthorityError('PAIR_SESSION_CANCELLED')
  : new SessionAuthorityError(fallback)
const signalCheck = signal => { if (signal?.aborted) fail('PAIR_SESSION_CANCELLED') }
const readStat = p => lstat(p,{bigint:true}).catch(e=>{if(e.code==='ENOENT')return null;throw e})
const identity = s => [s.dev,s.ino].join(':')
const revision = s => [s.dev,s.ino,s.size,s.mtimeNs,s.ctimeNs].join(':')
const validId = id => assertV5Location(id,[],'create')
const canonical = obj => Buffer.from(JSON.stringify(obj)+'\n','utf8')
const bytesEqual = (a,b) => a.equals(b)
async function directory(path) {
  const s=await readStat(path)
  if(!s?.isDirectory()||s.isSymbolicLink()||await realpath(path)!==path)fail('PAIR_SESSION_PATH_UNQUALIFIED')
  return identity(s)
}
async function syncDirectory(path) {
  await directory(path)
  const f=await open(path,constants.O_RDONLY|constants.O_NOFOLLOW)
  try { await f.sync() } finally { await f.close() }
}
async function ensureDirectory(path, exclusive=false) {
  try { await mkdir(path,{mode:0o700}) }
  catch(e){if(exclusive||e.code!=='EEXIST')throw e}
  await directory(path)
  // Existing directory may have just been created by an interrupted writer.
  await syncDirectory(dirname(path))
}
async function checkLock(path, absentOk) {
  const s=await readStat(path)
  if(!s&&absentOk)return
  if(!s?.isFile()||s.isSymbolicLink()||s.nlink!==1n||s.size!==0n)fail('PAIR_SESSION_LOCK_UNQUALIFIED')
}
async function releaseLease(held) {
  try { await held?.release() } catch { fail('PAIR_SESSION_LEASE_RELEASE_FAILED') }
}
async function lease(dir,id) {
  await directory(dir);await checkLock(join(dir,LEASE_FILENAME),true)
  const held=await SessionWriteLease.acquire(dir,id)
  try{await checkLock(join(dir,LEASE_FILENAME),false);return held}
  catch(e){await releaseLease(held);throw e}
}
async function publishHeader(path, bytes) {
  const dir=dirname(path),temp=join(dir,'.pair-v5-publish-'+randomUUID())
  const f=await open(temp,constants.O_CREAT|constants.O_EXCL|constants.O_WRONLY|constants.O_NOFOLLOW,0o600)
  try{await f.writeFile(bytes);await f.sync()}finally{await f.close()}
  // No overwrite, even after an unexpected stale directory collision.
  await link(temp,path)
  await unlink(temp)
  await syncDirectory(dir)
}
async function checkFile(path, f) {
  const a=await f.stat({bigint:true}), b=await readStat(path)
  if(!a.isFile()||a.nlink!==1n||!b?.isFile()||b.isSymbolicLink()||revision(a)!==revision(b))fail('PAIR_SESSION_STORAGE_CHANGED')
  if(a.size>BigInt(MAX_V5_LOG_BYTES))fail('PAIR_SESSION_BODY_TOO_LARGE')
  return a
}
async function stableBytes(path,signal) {
  signalCheck(signal);await directory(dirname(path))
  const f=await open(path,constants.O_RDONLY|constants.O_NOFOLLOW)
  try{
    const a=await checkFile(path,f), bytes=Buffer.alloc(Number(a.size)+1)
    let offset=0
    while(offset<bytes.length){signalCheck(signal);const r=await f.read(bytes,offset,bytes.length-offset,offset);if(!r.bytesRead)break;offset+=r.bytesRead}
    const b=await checkFile(path,f)
    if(offset!==Number(a.size)||revision(a)!==revision(b))fail('PAIR_SESSION_STORAGE_CHANGED')
    return {bytes:bytes.subarray(0,offset),revision:revision(a),fileIdentity:identity(a)}
  }finally{await f.close()}
}

/** Native V4 scanner sees only an in-memory logical header. Never write it to V5 disk. */
export function decodeV5Body(bytes,id,{receiptQualification}={}) {
  if(!(bytes instanceof Uint8Array))fail('PAIR_SESSION_BODY_INVALID')
  if(bytes.byteLength>MAX_V5_LOG_BYTES)fail('PAIR_SESSION_BODY_TOO_LARGE')
  const raw=Buffer.from(bytes), headerEnd=raw.indexOf(10)
  if(headerEnd>=MAX_V5_HEADER_BYTES)fail('PAIR_SESSION_HEADER_TOO_LARGE')
  if(headerEnd<0)fail('PAIR_SESSION_HEADER_INVALID')
  const envelope=decodeV5Header(raw.subarray(0,headerEnd+1),id)
  const preview=envelope.engineBinding.engineContractVersion===2
  const general=envelope.engineBinding.engineContractVersion>=5?envelope.engineBinding.engineContractVersion:envelope.engineBinding.engineContractVersion>=3
  const toolLane=[4,7,8].includes(envelope.engineBinding.engineContractVersion)
  if(raw.length!==headerEnd+1)requireProviderBindingQualification(envelope.engineBinding,receiptQualification,true)
  const receiptOnly=envelope.hostReceiptSchema!==undefined
  const requiresInitialPermission=envelope.hostReceiptSchema===2
  if(receiptOnly)requireReceiptSchema(receiptQualification,envelope.hostReceiptSchema)
  const mixed=receiptOnly&&isMixedQualification(receiptQualification)
  const receiptRows=[],nativeRows=[],titleRows=[],physicalOrder=[]
  let activeAttempt,physicalOrdinal=0,nativeBytes=0,firstGeneration,initialPermission,logicalCount=0
  const logical=canonical(toHeaderLine(envelope.logicalHeader,SessionLogOffset(0)))
  const scanner=new SessionLogScanner(logical,'strict')
  const committed=raw.lastIndexOf(10)+1
  // All complete rows are native-codec-produced canonical JSON for new V5.
  // No duplicate keys, UTF8 replacement, ambiguous JSON, or complete corrupt
  // row may be treated as a torn tail. Only the last unterminated bytes are.
  try{
    for(let start=headerEnd+1;start<committed;){
      const end=raw.indexOf(10,start)+1
      const row=raw.subarray(start,end)
      const value=JSON.parse(new TextDecoder('utf-8',{fatal:true}).decode(row))
      if(!bytesEqual(canonical(value),row))fail('PAIR_SESSION_BODY_NONCANONICAL')
      if(receiptOnly){
        physicalOrdinal++
        if(requiresInitialPermission&&value?.type===initialPermissionRowType){
          const control=decodeInitialPermissionRow(value,physicalOrdinal)
          if(initialPermission||control.headerSha256!==envelope.headerSha256)fail('PAIR_PERMISSION_BOOTSTRAP_INVALID')
          firstGeneration=control.generation;initialPermission=control
          for(const event of control.events){const bytes=canonical(event);scanner.write(bytes);nativeBytes+=bytes.length;logicalCount++}
          physicalOrder.push(Object.freeze({kind:'control',ordinal:control.ordinal,firstSeq:0,eventCount:3,controlId:control.controlId}))
        }else if(requiresInitialPermission&&!initialPermission)fail('PAIR_PERMISSION_BOOTSTRAP_REQUIRED')
        else if(mixed&&value?.type===nativeTitleRowType){
          if(envelope.engineBinding.engineContractVersion!==8||!isProviderSystemToolErrorsQualification(receiptQualification)||activeAttempt)fail('PAIR_NATIVE_TITLE_INVALID')
          const title=decodeNativeTitleRow(value,physicalOrdinal)
          if(title.generation!==firstGeneration||title.headerSha256!==envelope.headerSha256||title.event.seq!==logicalCount)fail('PAIR_NATIVE_TITLE_INVALID')
          const bytes=canonical(title.event);scanner.write(bytes);nativeBytes+=bytes.length
          titleRows.push(title);physicalOrder.push(Object.freeze({kind:'title',ordinal:title.ordinal,seq:logicalCount++}))
        }
        else if(mixed&&value?.type===nativeRowType){
          const native=decodeNativeRow(value,physicalOrdinal)
          if(!activeAttempt||native.attemptId!==activeAttempt||
             native.generation!==firstGeneration||native.headerSha256!==envelope.headerSha256)
            fail('PAIR_RECEIPT_EVIDENCE_INVALID')
          if(requiresInitialPermission&&['permission/preset','sandbox/mode','approval/policy'].includes(native.event.type))fail('PAIR_PERMISSION_BOOTSTRAP_INVALID')
          if(requiresInitialPermission&&(['tool/call','tool/result'].includes(native.event.type)||
            native.event.type==='assistant/message'&&native.event.data?.message?.content?.some(c=>c.type==='tool-call'))&&
            (toolLane?(!(isProviderToolQualification(receiptQualification)||isProviderContextQualification(receiptQualification)||isProviderSystemQualification(receiptQualification)||isProviderSystemToolsQualification(receiptQualification))||!isGeneralToolNativeEvent(native.event,envelope.engineBinding.engineContractVersion===8)):(!isToolQualification(receiptQualification)||!isSyntheticToolNativeEvent(native.event))))fail('PAIR_NATIVE_TOOL_FIXTURE_UNQUALIFIED')
          if(requiresInitialPermission&&['approval/asked','approval/decided'].includes(native.event.type)&&(toolLane?(!(isProviderToolQualification(receiptQualification)||isProviderContextQualification(receiptQualification)||isProviderSystemQualification(receiptQualification)||isProviderSystemToolsQualification(receiptQualification))||!isGeneralApprovalNativeEvent(native.event)):(!isApprovalQualification(receiptQualification)||!isSyntheticApprovalNativeEvent(native.event))))fail('PAIR_NATIVE_APPROVAL_FIXTURE_UNQUALIFIED')
          const bytes=canonical(native.event)
          scanner.write(bytes);nativeBytes+=bytes.length
          nativeRows.push(native)
          physicalOrder.push(Object.freeze({kind:'native',ordinal:native.ordinal,seq:logicalCount++,attemptId:native.attemptId}))
        }else{
          const receipt=decodeReceiptRow(value,physicalOrdinal,general)
          firstGeneration??=receipt.generation
          if(requiresInitialPermission&&receipt.generation!==firstGeneration)fail('PAIR_RECEIPT_EVIDENCE_INVALID')
          receiptRows.push(receipt)
          // Full C23 reducer separately validates entire receipt order and
          // transitions. This small prefix state only admits native events
          // between the same durable dispatch intent and a terminal receipt.
          if(receipt.entry.kind==='dispatch-intent')activeAttempt=receipt.attemptId
          else if(['no-send-confirmed','terminal-committed'].includes(receipt.entry.kind))activeAttempt=undefined
          physicalOrder.push(Object.freeze({kind:'receipt',ordinal:receipt.ordinal,seq:receipt.entry.seq,attemptId:receipt.attemptId}))
        }
      }else{
        scanner.write(row);nativeBytes+=row.length
      }
      start=end
    }
    const decoded=scanner.finish()
    if(decoded.committedBytes!==logical.length+nativeBytes||decoded.inheritedEventCount!==0)fail('PAIR_SESSION_BODY_INVALID')
    if(decoded.events.some(event=>event.type==='session/end-seed'))fail('PAIR_SESSION_SEED_UNSUPPORTED')
    const checked=checkSessionLog(id,envelope.logicalHeader,validateStoredEvents(envelope.logicalHeader,decoded.events),SessionLogOffset(0),'snapshot')
    if(titleRows.length)validateNativeTitleHistory(checked.events,physicalOrder,receiptRows,titleRows)
    if(receiptOnly)projectReceiptRows(receiptQualification,envelope,receiptRows)
    if(preview&&receiptQualification)validateProviderTextTimeline(envelope,checked.events,receiptRows,physicalOrder)
    if([3,5].includes(envelope.engineBinding.engineContractVersion)&&receiptQualification&&(isProviderGeneralQualification(receiptQualification)||isProviderToolQualification(receiptQualification)||isProviderContextQualification(receiptQualification)||isProviderSystemQualification(receiptQualification)||isProviderSystemToolsQualification(receiptQualification)))validateGeneralProviderTextTimeline(envelope,checked.events,receiptRows,physicalOrder)
    if(envelope.engineBinding.engineContractVersion===6&&receiptQualification&&(isProviderSystemQualification(receiptQualification)||isProviderSystemToolsQualification(receiptQualification)))validateNativeSystemTimeline(envelope,checked.events,receiptRows,physicalOrder)
    if(toolLane&&receiptQualification&&(isProviderToolQualification(receiptQualification)||isProviderContextQualification(receiptQualification)||isProviderSystemQualification(receiptQualification)||isProviderSystemToolsQualification(receiptQualification)))validateGeneralProviderToolTimeline(envelope,checked.events,receiptRows,physicalOrder)
    if(requiresInitialPermission&&isToolQualification(receiptQualification))validateFixtureToolTimeline(checked.events,receiptRows,physicalOrder,isApprovalQualification(receiptQualification))
    const initialEvents=initialPermission?.events??[]
    const allNative=[...initialEvents,...[...nativeRows,...titleRows].sort((a,b)=>a.ordinal-b.ordinal).map(row=>row.event)]
    if(mixed&&(checked.events.length!==allNative.length||
       allNative.some((event,i)=>!bytesEqual(canonical(event),Buffer.from(eventLines([checked.events[i]])+'\n')))))
      fail('PAIR_SESSION_BODY_ROUNDTRIP_MISMATCH')
    return Object.freeze({envelope,events:Object.freeze(checked.events),...receiptOnly?{receiptRows:Object.freeze(receiptRows)}:{},
      ...mixed?{nativeRows:Object.freeze(nativeRows),titleRows:Object.freeze(titleRows),physicalOrder:Object.freeze(physicalOrder),...initialPermission?{initialPermission}:{}}:{},committedBytes:committed,tornTailBytes:raw.length-committed})
  }catch(e){
    if(e instanceof SessionAuthorityError||e instanceof SessionFormatUnsupportedError)throw safeError(e)
    fail('PAIR_SESSION_BODY_INVALID')
  }
}
function appendBytes(snapshot,batch) {
  try{
    if(!Array.isArray(batch)||!batch.length)fail('PAIR_SESSION_BODY_INVALID')
    const encoded=Buffer.from(eventLines(batch)+'\n','utf8')
    if(snapshot.decoded.committedBytes+encoded.length>MAX_V5_LOG_BYTES)fail('PAIR_SESSION_BODY_TOO_LARGE')
    const prospective=decodeV5Body(Buffer.concat([snapshot.bytes.subarray(0,snapshot.decoded.committedBytes),encoded]),snapshot.decoded.envelope.logicalHeader.id)
    // Native encode/restore must preserve exactly the admitted logical event
    // values, not silently change or discard any host event.
    if(prospective.tornTailBytes!==0||!isDeepStrictEqual(prospective.events,[...snapshot.decoded.events,...batch]))fail('PAIR_SESSION_BODY_ROUNDTRIP_MISMATCH')
    return {encoded,prospective}
  }catch(e){if(e instanceof SessionAuthorityError||e instanceof SessionFormatUnsupportedError)throw safeError(e);fail('PAIR_SESSION_BODY_INVALID')}
}

/**
 * Narrow host-only backend object. The eventual host must hold the B2.1c
 * profile lifecycle/activation lease and authorize before calling. This
 * qualification does not mount/register either backend; no arbitrary paths
 * below the fixed profile's native siblings are accepted.
 */
export async function openV5BodyStore({profileRoot,legacyPersistenceId,backend,compression,receiptQualification}) {
  try{
    if(receiptQualification!==undefined)requireReceiptQualification(receiptQualification)
    if(process.platform!=='darwin')fail('PAIR_SESSION_PLATFORM_UNQUALIFIED')
    if(backend!=='jsonl')fail('PAIR_SESSION_BACKEND_UNSUPPORTED')
    if(compression!=='none')fail('PAIR_SESSION_COMPRESSION_UNSUPPORTED')
    if(typeof profileRoot!=='string'||!isAbsolute(profileRoot)||resolve(profileRoot)!==profileRoot)fail('PAIR_SESSION_PATH_UNQUALIFIED')
    const legacy=join(profileRoot,'sessions'), next=join(profileRoot,'sessions-v5')
    if(legacyPersistenceId!==JSON.stringify(['jsonl',legacy]))fail('PAIR_SESSION_BACKEND_UNSUPPORTED')
    const profileIdentity=await directory(profileRoot)
    const legacyIdentity=await directory(legacy)
    // Require external lifecycle to prepare the sibling root first. Opening a
    // store never creates a directory or enables a profile.
    const nextIdentity=await directory(next)
    if(legacyIdentity===nextIdentity)fail('PAIR_SESSION_PATH_UNQUALIFIED')
    const observations=new WeakMap()
    async function roots(){
      if(await directory(profileRoot)!==profileIdentity||await directory(legacy)!==legacyIdentity||
        await directory(next)!==nextIdentity)fail('PAIR_SESSION_STORAGE_CHANGED')
    }
    async function inventory(signal){
      await roots();let count=0;const rows=[]
      const add=entries=>{count+=entries.length;if(count>MAX_DIRECTORY_ENTRIES)fail('PAIR_SESSION_INVENTORY_TOO_LARGE')}
      for(const [store,root] of [['legacy',legacy],['v5',next]]){
        signalCheck(signal)
        const projects=await readdir(root,{withFileTypes:true});add(projects)
        for(const project of projects){
          signalCheck(signal)
          if(project.isSymbolicLink())fail('PAIR_SESSION_PATH_UNQUALIFIED')
          if(!project.isDirectory()){
            if(/\.jsonl(?:\.zstd)?$/i.test(project.name))fail('PAIR_SESSION_LAYOUT_UNSUPPORTED')
            continue
          }
          const dir=join(root,project.name);await directory(dir)
          const entries=await readdir(dir,{withFileTypes:true});add(entries)
          for(const e of entries){
            if(e.isSymbolicLink())fail('PAIR_SESSION_PATH_UNQUALIFIED')
            if(e.isDirectory()||/^session-[0-9a-f-]+$/i.test(e.name))rows.push({store,directoryId:e.name,dir:join(dir,e.name)})
            else if(/\.jsonl(?:\.zstd)?$/i.test(e.name))fail('PAIR_SESSION_LAYOUT_UNSUPPORTED')
          }
        }
      }
      await roots();return rows
    }
    async function readSnapshot(dir,id,signal){
      await roots();await directory(dirname(dir));const dirIdentity=await directory(dir)
      const entries=await readdir(dir,{withFileTypes:true})
      if(entries.length>MAX_DIRECTORY_ENTRIES)fail('PAIR_SESSION_INVENTORY_TOO_LARGE')
      for(const e of entries){
        if(e.isSymbolicLink())fail('PAIR_SESSION_PATH_UNQUALIFIED')
        if(/\.jsonl\.zstd$/i.test(e.name))fail('PAIR_SESSION_COMPRESSION_UNSUPPORTED')
        if(/\.jsonl$/i.test(e.name)&&e.name!==fileName)fail('PAIR_SESSION_FORMAT_ROOT_MISMATCH')
      }
      if(!entries.some(e=>e.name===fileName&&e.isFile()))fail('PAIR_SESSION_BODY_INCOMPLETE')
      const path=join(dir,fileName), physical=await stableBytes(path,signal), decoded=decodeV5Body(physical.bytes,id,{receiptQualification})
      if(path!==generationLogPath(next,decoded.envelope.logicalHeader.cwd,id,5,'none'))fail('PAIR_SESSION_PATH_UNQUALIFIED')
      if(await directory(dir)!==dirIdentity)fail('PAIR_SESSION_STORAGE_CHANGED')
      const observation=observeV5(decoded.envelope,{store:'v5',storeIdentity:nextIdentity+':'+dirIdentity,revision:physical.revision})
      const snapshot={...physical,decoded,observation,path}
      // A valid copied prefix is not evidence for this new inode/owner.
      // Verify the persisted physical generation even on cold inventory.
      if(decoded.envelope.hostReceiptSchema!==undefined)projectReceiptSnapshot(receiptQualification,snapshot)
      return snapshot
    }
    async function locate(id,signal){
      validId(id);const rows=await inventory(signal);assertV5Location(id,rows,'open')
      return rows.find(x=>x.store==='v5'&&x.directoryId===id).dir
    }
    async function inspect(id,{signal,includeNativeProjection=false}={}){
      try{
        const snapshot=await readSnapshot(await locate(id,signal),id,signal)
        const result=Object.freeze({observation:snapshot.observation,events:snapshot.decoded.events,
          committedBytes:snapshot.decoded.committedBytes,tornTailBytes:snapshot.decoded.tornTailBytes,
          ...includeNativeProjection&&snapshot.decoded.envelope.hostReceiptSchema!==undefined&&isMixedQualification(receiptQualification)?{
            nativeProjection:Object.freeze({revision:snapshot.revision,events:snapshot.decoded.events,
              order:snapshot.decoded.physicalOrder,receipts:projectReceiptSnapshot(receiptQualification,snapshot),...snapshot.decoded.initialPermission?{initialPermission:snapshot.decoded.initialPermission}:{}})
          }:{}})
        observations.set(result,{observation:snapshot.observation,path:snapshot.path});return result
      }catch(e){throw safeError(e)}
    }
    function writer(initial,held,allowRepair){
      let snapshot=initial,poisoned=false
      const h=initial.decoded.envelope.logicalHeader
      function active(){if(poisoned)fail('PAIR_SESSION_APPEND_UNCERTAIN')}
      // Retain the actual upstream mutation chain, cursor, materializeAppendBatch
      // and durable-flush contract. Only this adapter owns physical writes.
      async function commitPhysical(encode,signal){
          active()
          const current=await readSnapshot(dirname(snapshot.path),h.id,signal)
          signalCheck(signal);assertUnchangedV5(snapshot.observation,current.observation)
          const {encoded,prospective}=encode(current)
          if(current.decoded.tornTailBytes&&!allowRepair)fail('PAIR_SESSION_TORN_TAIL_REQUIRES_RECOVERY')
          const f=await open(current.path,constants.O_RDWR|constants.O_NOFOLLOW)
          let mutation=false
          try{
            if(revision(await checkFile(current.path,f))!==current.revision)fail('PAIR_SESSION_STORAGE_CHANGED')
            signalCheck(signal)
            // Validate the entire prospective prefix before touching even
            // torn bytes. Explicit recovery discards only incomplete last row.
            if(current.decoded.tornTailBytes){
              mutation=true
              await f.truncate(current.decoded.committedBytes)
              await f.sync()
            }
            mutation=true
            // Explicit positional writes: O_APPEND is not required under the
            // held exclusive native lease; no reliance on mutable fd offset.
            let offset=0
            while(offset<encoded.length){
              const r=await f.write(encoded,offset,encoded.length-offset,current.decoded.committedBytes+offset)
              if(r.bytesWritten===0)fail('PAIR_SESSION_BODY_IO_FAILED')
              offset+=r.bytesWritten
            }
            await f.sync()
            const after=await checkFile(current.path,f)
            if(identity(after)!==current.fileIdentity||
              Number(after.size)!==prospective.committedBytes)fail('PAIR_SESSION_STORAGE_CHANGED')
            // No automatic resubmission/rollback of possibly committed rows on
            // write/sync error. Only reopen + inspect the durable actual prefix.
            const verified=await readSnapshot(dirname(current.path),h.id)
            if(verified.fileIdentity!==current.fileIdentity||verified.revision!==revision(after)||
              verified.observation.storeIdentity!==current.observation.storeIdentity||
              !isDeepStrictEqual(verified.decoded.events,prospective.events)||
              !isDeepStrictEqual(verified.decoded.receiptRows,prospective.receiptRows)||
              !isDeepStrictEqual(verified.decoded.nativeRows,prospective.nativeRows)||
              !isDeepStrictEqual(verified.decoded.titleRows,prospective.titleRows)||
              !isDeepStrictEqual(verified.decoded.initialPermission,prospective.initialPermission)||
              !isDeepStrictEqual(verified.decoded.physicalOrder,prospective.physicalOrder)||
              verified.decoded.tornTailBytes!==0||verified.decoded.envelope.headerSha256!==current.decoded.envelope.headerSha256)
              fail('PAIR_SESSION_STORAGE_CHANGED')
            snapshot=verified
          }catch(e){if(mutation){poisoned=true;fail('PAIR_SESSION_APPEND_UNCERTAIN')}throw safeError(e)}
          finally{try{await f.close()}catch{poisoned=true;fail('PAIR_SESSION_APPEND_UNCERTAIN')}}
      }
      if(initial.decoded.envelope.hostReceiptSchema!==undefined){
        // Qualification subtypes never instantiate JsonlSessionHandle or a
        // live event producer. One ordered chain owns both typed synthetic
        // operations, and shares the ordinary fsync/readback/poison + lease.
        const mixed=isMixedQualification(receiptQualification)
        let tail=Promise.resolve(),closing
        const permits=new WeakMap(),nativeCommitProofs=new WeakMap()
        function run(op){
          if(closing)return Promise.reject(new SessionAuthorityError('PAIR_SESSION_OWNER_CLOSED'))
          const p=tail.then(async()=>{active();try{const result=await op();active();return result}catch(e){active();throw safeError(e)}})
          tail=p.catch(()=>{});return p
        }
        async function current(signal){
          const value=await readSnapshot(dirname(snapshot.path),h.id,signal)
          signalCheck(signal);assertUnchangedV5(snapshot.observation,value.observation);return value
        }
        function project(s){return projectReceiptSnapshot(receiptQualification,s)}
        function writable(s){if(s.decoded.tornTailBytes)fail('PAIR_RECEIPT_RECOVERY_REQUIRED')}
        const ordinal=s=>(s.decoded.physicalOrder??s.decoded.receiptRows).length+1
        function permitFor(s,permit,revision){
          const p=project(s).at(-1),attemptId=permits.get(permit)
          if(!p||!attemptId||attemptId!==p.scope.attemptId||p.decision.status!=='unresolved-no-replay')fail('PAIR_RECEIPT_PERMIT_INVALID')
          if(revision!==p.scope.revision)fail('PAIR_RECEIPT_REVISION_CHANGED')
          return {p,attemptId}
        }
        async function commitRow(row,signal){
          await commitPhysical(value=>{
            writable(value)
            const encoded=canonical(row)
            if(value.decoded.committedBytes+encoded.length>MAX_V5_LOG_BYTES)fail('PAIR_SESSION_BODY_TOO_LARGE')
            const prospective=decodeV5Body(Buffer.concat([value.bytes,encoded]),h.id,{receiptQualification})
            if(prospective.tornTailBytes!==0||!isDeepStrictEqual(prospective.receiptRows,[...value.decoded.receiptRows,row])||
               !isDeepStrictEqual(prospective.events,value.decoded.events)||
               !isDeepStrictEqual(prospective.nativeRows,value.decoded.nativeRows)||!isDeepStrictEqual(prospective.titleRows,value.decoded.titleRows))fail('PAIR_SESSION_BODY_ROUNDTRIP_MISMATCH')
            return {encoded,prospective}
          },signal);return project(snapshot).at(-1)
        }
        function appendMixed(permit,revision,events,signal,produceProof){
              // Same native snapshot-before-queue rule as JsonlSessionHandle.
              // No untyped write capability: a current live receipt permit
              // and exact current physical revision are required.
              let batch
              try{
                if(!Array.isArray(events)||!events.length||events.length>4096)fail('PAIR_SESSION_BODY_INVALID')
                batch=materializeAppendBatch(events)
              }catch(e){return Promise.reject(safeError(e,'PAIR_SESSION_APPEND_REJECTED'))}
              return run(async()=>{
                signalCheck(signal);const s=await current(signal);writable(s)
                if(s.decoded.envelope.hostReceiptSchema===2&&!s.decoded.initialPermission)fail('PAIR_PERMISSION_BOOTSTRAP_REQUIRED')
                const {attemptId}=permitFor(s,permit,revision)
                await commitPhysical(value=>{
                  writable(value)
                  assertContiguous(h.id,batch,value.decoded.events.length)
                  const nativeRows=batch.map((event,i)=>makeNativeRow(ordinal(value)+i,attemptId,value.decoded.envelope.headerSha256,
                    receiptGeneration(value),JSON.parse(eventLines([event]))))
                  const encoded=Buffer.concat(nativeRows.map(canonical))
                  if(value.decoded.committedBytes+encoded.length>MAX_V5_LOG_BYTES)fail('PAIR_SESSION_BODY_TOO_LARGE')
                  const prospective=decodeV5Body(Buffer.concat([value.bytes,encoded]),h.id,{receiptQualification})
                  if(prospective.tornTailBytes!==0||!isDeepStrictEqual(prospective.events,[...value.decoded.events,...batch])||
                    !isDeepStrictEqual(prospective.receiptRows,value.decoded.receiptRows)||
                    !isDeepStrictEqual(prospective.nativeRows,[...value.decoded.nativeRows,...nativeRows])||!isDeepStrictEqual(prospective.titleRows,value.decoded.titleRows))
                      fail('PAIR_SESSION_BODY_ROUNDTRIP_MISMATCH')
                  return {encoded,prospective}
                },signal)
                const receipt=project(snapshot).at(-1)
                if(!produceProof)return receipt
                // Physical readback is the source of the exact batch. Only
                // this writer can consume the opaque one-shot receipt.
                const proof=Object.freeze({})
                const firstSeq=batch[0].seq
                nativeCommitProofs.set(proof,Object.freeze({
                  sessionId:h.id,generation:receipt.scope.generation,headerSha256:snapshot.decoded.envelope.headerSha256,
                  revision:snapshot.revision,firstSeq,events:Object.freeze(snapshot.decoded.events.slice(firstSeq)),
                  receipt,
                }))
                return Object.freeze({receipt,proof})
              })
        }
        return Object.freeze({header:h,engineBinding:initial.decoded.envelope.engineBinding,receiptOnly:true,
          append:async()=>fail('PAIR_RECEIPT_NATIVE_APPEND_UNSUPPORTED'),read:async()=>fail('PAIR_RECEIPT_TYPED_WRITER_REQUIRED'),
          beginAttempt(kind,{signal}={}){return run(async()=>{
            signalCheck(signal);const s=await current(signal);writable(s)
            if(s.decoded.envelope.hostReceiptSchema===2&&!s.decoded.initialPermission)fail('PAIR_PERMISSION_BOOTSTRAP_REQUIRED')
            if(!['dispatch-intent','no-send-confirmed'].includes(kind))fail('PAIR_RECEIPT_EVIDENCE_INVALID')
            if(project(s).at(-1)?.decision.status==='unresolved-no-replay')fail('PAIR_RECEIPT_ACTIVE_ATTEMPT')
            const attemptId=randomUUID(),p=await commitRow(makeReceiptRow(ordinal(s),attemptId,1,{kind},undefined,s.decoded.envelope.headerSha256,receiptGeneration(s),s.decoded.envelope.engineBinding.engineContractVersion>=5?s.decoded.envelope.engineBinding.engineContractVersion:s.decoded.envelope.engineBinding.engineContractVersion>=3),signal)
            if(kind==='no-send-confirmed')return p
            const permit=Object.freeze({});permits.set(permit,attemptId)
            return Object.freeze({...p,permit})
          })},
          appendReceipt(permit,revision,entry,terminalEventId,{signal}={}){
            // Snapshot the exact validated row shape before queueing. The
            // actual ordinal/attempt/seq is assigned only inside the chain.
            let detached
            try{const d=makeReceiptRow(1,'00000000-0000-4000-8000-000000000000',1,entry,terminalEventId,'0'.repeat(64),'0'.repeat(64),initial.decoded.envelope.engineBinding.engineContractVersion>=5?initial.decoded.envelope.engineBinding.engineContractVersion:initial.decoded.envelope.engineBinding.engineContractVersion>=3);const {seq,...e}=d.entry;detached=Object.freeze(e)}
            catch(e){return Promise.reject(safeError(e))}
            return run(async()=>{
              signalCheck(signal);const s=await current(signal);writable(s)
              const {p,attemptId}=permitFor(s,permit,revision)
              const updated=await commitRow(makeReceiptRow(ordinal(s),attemptId,p.entries.length+1,detached,terminalEventId,s.decoded.envelope.headerSha256,receiptGeneration(s),s.decoded.envelope.engineBinding.engineContractVersion>=5?s.decoded.envelope.engineBinding.engineContractVersion:s.decoded.envelope.engineBinding.engineContractVersion>=3),signal)
              if(updated.decision.status!=='unresolved-no-replay')permits.delete(permit)
              return updated
            })
          },
          ...mixed?{
            mixedQualification:true,
            hostReceiptSchema:initial.decoded.envelope.hostReceiptSchema,
            controlInitialized:initial.decoded.initialPermission!==undefined,
            ...initial.decoded.envelope.hostReceiptSchema===2?{
              commitInitialPermission(events,{signal}={}){
                let batch
                try{batch=materializeAppendBatch(events)}catch(e){return Promise.reject(safeError(e))}
                return run(async()=>{
                  signalCheck(signal);const s=await current(signal);writable(s)
                  if(s.decoded.initialPermission||s.decoded.events.length||s.decoded.receiptRows.length||s.decoded.physicalOrder.length)
                    fail('PAIR_PERMISSION_BOOTSTRAP_ALREADY_COMMITTED')
                  const row=makeInitialPermissionRow(s.decoded.envelope.headerSha256,receiptGeneration(s),randomUUID(),batch.map(event=>JSON.parse(eventLines([event]))))
                  await commitPhysical(value=>{
                    writable(value)
                    if(value.decoded.initialPermission||value.decoded.events.length||value.decoded.receiptRows.length||value.decoded.physicalOrder.length)
                      fail('PAIR_PERMISSION_BOOTSTRAP_ALREADY_COMMITTED')
                    const encoded=canonical(row),prospective=decodeV5Body(Buffer.concat([value.bytes,encoded]),h.id,{receiptQualification})
                    if(prospective.tornTailBytes||!isDeepStrictEqual(prospective.initialPermission,row)||!isDeepStrictEqual(prospective.events,batch))
                      fail('PAIR_SESSION_BODY_ROUNDTRIP_MISMATCH')
                    return {encoded,prospective}
                  },signal)
                  return Object.freeze({revision:snapshot.revision,events:snapshot.decoded.events,initialPermission:snapshot.decoded.initialPermission})
                })
              }
            }:{},
            commitNativeTitle(event,mode,previousTitleSeq,terminalAttemptId,{signal}={}){
              let canonicalEvent
              try{canonicalEvent=materializeAppendBatch([event])[0]}catch(e){return Promise.reject(safeError(e))}
              return run(async()=>{
                signalCheck(signal);const s=await current(signal);writable(s)
                if(s.decoded.envelope.engineBinding.engineContractVersion!==8||!isProviderSystemToolErrorsQualification(receiptQualification)||project(s).at(-1)?.decision.status==='unresolved-no-replay')fail('PAIR_NATIVE_TITLE_INVALID')
                const row=makeNativeTitleRow(ordinal(s),s.decoded.envelope.headerSha256,receiptGeneration(s),mode,previousTitleSeq,terminalAttemptId,canonicalEvent)
                await commitPhysical(value=>{
                  writable(value)
                  const encoded=canonical(row),prospective=decodeV5Body(Buffer.concat([value.bytes,encoded]),h.id,{receiptQualification})
                  if(prospective.tornTailBytes||!isDeepStrictEqual(prospective.events,[...value.decoded.events,canonicalEvent])||!isDeepStrictEqual(prospective.titleRows,[...value.decoded.titleRows,row])||!isDeepStrictEqual(prospective.receiptRows,value.decoded.receiptRows))fail('PAIR_SESSION_BODY_ROUNDTRIP_MISMATCH')
                  return {encoded,prospective}
                },signal)
                const proof=Object.freeze({})
                nativeCommitProofs.set(proof,Object.freeze({sessionId:h.id,generation:receiptGeneration(snapshot),headerSha256:snapshot.decoded.envelope.headerSha256,revision:snapshot.revision,firstSeq:canonicalEvent.seq,events:Object.freeze(snapshot.decoded.events.slice(canonicalEvent.seq))}))
                return Object.freeze({proof})
              })
            },
            appendNative(permit,revision,events,{signal}={}){return appendMixed(permit,revision,events,signal,false)},
            commitNativeBatch(permit,revision,events,{signal}={}){return appendMixed(permit,revision,events,signal,true)},
            consumeNativeCommit(proof){
              active()
              const committed=nativeCommitProofs.get(proof)
              if(!committed||closing||snapshot.revision!==committed.revision||
                receiptGeneration(snapshot)!==committed.generation)fail('PAIR_NATIVE_COMMIT_PROOF_INVALID')
              nativeCommitProofs.delete(proof)
              return committed
            },
            nativeProjection({signal}={}){return run(async()=>{
              signalCheck(signal);const s=await current(signal)
              return Object.freeze({revision:s.revision,events:s.decoded.events,order:s.decoded.physicalOrder,receipts:project(s),...s.decoded.initialPermission?{initialPermission:s.decoded.initialPermission}:{}})
            })},
          }:{},
          receiptProjections({signal}={}){return run(async()=>{signalCheck(signal);return project(await current(signal))})},
          flush({signal}={}){return run(async()=>{signalCheck(signal);writable(await current(signal))})},
          close(){return closing??=(async()=>{await tail;await releaseLease(held)})()},
        })
      }
      const storage={
        async persistBatch(_header,batch,materialized,cut){
          active();if(!materialized||cut!==0)fail('PAIR_SESSION_BODY_INVALID')
          return commitPhysical(current=>appendBytes(current,batch))
        },
        persistHeader(){fail('PAIR_SESSION_BODY_INVALID')},
        truncateTornTail(){fail('PAIR_SESSION_BODY_INVALID')}, // repair only after preflight above
        async resolveCurrentLog(){active();return snapshot.path},
        async readStoredLog(path,id,signal){
          active();if(path!==snapshot.path||id!==h.id)fail('PAIR_SESSION_STORAGE_CHANGED')
          const current=await readSnapshot(dirname(path),id,signal)
          assertUnchangedV5(snapshot.observation,current.observation)
          return {eventState:'shared-frozen',events:current.decoded.events}
        },
        hasPendingSession(){return false},acquireWriteLease(){fail('PAIR_SESSION_BODY_INVALID')},releaseHandle(){},
      }
      const native=new JsonlSessionHandle(storage,h.id,h,'write',{cursor:initial.decoded.events.length,materialized:true,inheritedEventCount:SessionLogOffset(0)},held)
      const wrap=(fn,fallback)=>async(...args)=>{try{return await fn(...args)}catch(e){throw safeError(e,fallback)}}
      // Native materialized flush and empty append have no storage callback.
      // In-flight writer operations must check poison after the native chain
      // settles as well as before enqueue; a queued native cursor rejection
      // after uncertainty is not an ordinary retryable sequence error.
      // Do not put a second mutation chain here: prior successful native
      // operations retain their own completion, before later asynchronous IO
      // can poison this writer. Close must always release the native lease.
      const runActive=fn=>async(...args)=>{
        active()
        let result
        try{result=await fn(...args)}
        catch(e){active();throw e}
        active()
        return result
      }
      return Object.freeze({header:h,engineBinding:initial.decoded.envelope.engineBinding,
        append:wrap(runActive((events,options)=>native.append(events,options)),'PAIR_SESSION_APPEND_REJECTED'),
        read:wrap(runActive((offset,length,options)=>native.read(offset,length,options))),
        flush:wrap(runActive(options=>native.flush(options))),
        close:wrap(()=>native.close())})
    }
    async function create(header,binding,{signal,receiptOnly=false}={}){
      let gate,held
      try{
        signalCheck(signal)
        requireProviderBindingQualification(parseEngineBinding(binding),receiptOnly?receiptQualification:undefined)
        if(receiptOnly)requireReceiptQualification(receiptQualification)
        const bytes=encodeV5Header(header,binding,receiptOnly?(isControlQualification(receiptQualification)?2:1):undefined),id=header.id
        const envelope=decodeV5Header(bytes,id)
        await roots()
        // A single native creation lease at the fixed V5 root serializes
        // raw inventory + cross-project ID claim. It is not a registry.
        gate=await lease(next,id)
        const rows=await inventory(signal);assertV5Location(id,rows,'create');signalCheck(signal)
        // Cancellation is observed before an irreversible claim. Once physical
        // creation begins, finish publication or preserve a visible incomplete
        // candidate for explicit recovery; never report a cancelled durable commit.
        const dir=sessionDir(next,envelope.logicalHeader.cwd,id)
        await ensureDirectory(dirname(dir));await ensureDirectory(dir,true)
        held=await lease(dir,id)
        await publishHeader(join(dir,fileName),bytes)
        const snapshot=await readSnapshot(dir,id)
        if(snapshot.decoded.envelope.headerSha256!==envelope.headerSha256)fail('PAIR_SESSION_STORAGE_CHANGED')
        await releaseLease(gate);gate=undefined
        const result=writer(snapshot,held,false);held=undefined;return result
      }catch(e){throw safeError(e)}
      finally{try{await releaseLease(held)}finally{await releaseLease(gate)}}
    }
    async function openWrite(inspected,expectedBinding,{signal,recoverIncompleteTail=false,receiptOnly=false}={}){
      let held
      try{
        signalCheck(signal)
        const before=observations.get(inspected)
        if(!before)fail('PAIR_SESSION_OBSERVATION_INVALID')
        requireProviderBindingQualification(before.observation.envelope.engineBinding,receiptOnly?receiptQualification:undefined)
        if(receiptOnly!==(before.observation.envelope.hostReceiptSchema!==undefined))fail('PAIR_RECEIPT_TYPED_WRITER_REQUIRED')
        if(receiptOnly)requireReceiptQualification(receiptQualification)
        const expected=decodeV5Header(encodeV5Header(before.observation.envelope.logicalHeader,expectedBinding,expectedBinding.engineContractVersion>=2?2:undefined),before.observation.envelope.logicalHeader.id)
        if(!isDeepStrictEqual(expected.engineBinding,before.observation.envelope.engineBinding))fail('PAIR_SESSION_OWNER_MISMATCH')
        const id=before.observation.envelope.logicalHeader.id,dir=await locate(id,signal)
        if(join(dir,fileName)!==before.path)fail('PAIR_SESSION_STORAGE_CHANGED')
        held=await lease(dir,id)
        if(await locate(id,signal)!==dir)fail('PAIR_SESSION_STORAGE_CHANGED')
        const after=await readSnapshot(dir,id,signal)
        assertUnchangedV5(before.observation,after.observation);signalCheck(signal)
        if(after.decoded.envelope.hostReceiptSchema===2&&(!after.decoded.initialPermission||after.decoded.tornTailBytes))fail('PAIR_PERMISSION_BOOTSTRAP_REQUIRED')
        if(after.decoded.tornTailBytes&&!receiptOnly&&recoverIncompleteTail!==true)fail('PAIR_SESSION_TORN_TAIL_REQUIRES_RECOVERY')
        const result=writer(after,held,!receiptOnly&&recoverIncompleteTail===true);held=undefined;return result
      }catch(e){throw safeError(e)}
      finally{await releaseLease(held)}
    }
    /** Exact native V5 physical stop observation, not a stop authority.
     * The already held profile owner and exact publication decide when it
     * may be used. No second writer, no revision reconstructed from events. */
    async function captureUpdatePhysical(id,events,signal){
      signalCheck(signal)
      const dir=await locate(id,signal),project=dirname(dir)
      const projectIdentity=await directory(project),dirIdentity=await directory(dir)
      const s=await readSnapshot(dir,id,signal)
      if(s.observation.storeIdentity!==nextIdentity+':'+dirIdentity||s.decoded.tornTailBytes||s.decoded.committedBytes!==s.bytes.length||
        !isDeepStrictEqual(s.decoded.events,events))fail('PAIR_CORE_UPDATE_WRITER_UNQUALIFIED')
      const receipts=projectReceiptSnapshot(receiptQualification,s)
      if(receipts.some(x=>x.decision.status!=='complete'))fail('PAIR_CORE_UPDATE_WRITER_UNQUALIFIED')
      const receipt=Object.freeze({sha256:createHash('sha256').update(s.bytes).digest('hex'),revision:s.revision,count:events.length})
      const directoryIds=[[profileRoot,profileIdentity],[legacy,legacyIdentity],[next,nextIdentity],[project,projectIdentity],[dir,dirIdentity]]
      const confirmCurrent=()=>{
        try{
          for(const [path,id] of directoryIds){
            const st=lstatSync(path,{bigint:true})
            if(!st.isDirectory()||st.isSymbolicLink()||identity(st)!==id||realpathSync(path)!==path)return false
          }
          const st=lstatSync(s.path,{bigint:true})
          return st.isFile()&&!st.isSymbolicLink()&&st.nlink===1n&&revision(st)===s.revision&&realpathSync(s.path)===s.path
        }catch{return false}
      }
      signalCheck(signal)
      if(!confirmCurrent())fail('PAIR_CORE_UPDATE_WRITER_UNQUALIFIED')
      return Object.freeze({receipt,confirmCurrent})
    }
    // The host router needs raw locations, including incomplete directories,
    // not the filtered native Session list. No path or mutable row is exposed.
    async function rawInventory({signal}={}){
      try{return Object.freeze((await inventory(signal)).map(({store,directoryId})=>Object.freeze({store,directoryId})))}
      catch(e){throw safeError(e)}
    }
    return Object.freeze({inspect,create,openWrite,rawInventory,captureUpdatePhysical})
  }catch(e){throw safeError(e)}
}
