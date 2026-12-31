/**
 * Private B2.1e combined native ownership candidate. Call only from a qualified
 * metadata/profile lifetime mount; not a plugin registration or inference API.
 */
import { join } from 'node:path'
import { symbols } from '@deepseek-ai/cordis'
import { isDeepStrictEqual } from 'node:util'
import { SessionLogOffset } from '@deepseek-ai/dsh-session'
import { SessionPersistence, SessionHandleClosedError, SessionReadOnlyError, materializeCreateHeader, materializeAppendBatch } from '@deepseek-ai/dsh-session-persistence'
import * as Jsonl from '@deepseek-ai/dsh-session-persistence-jsonl'
import { encodeSegment } from '@deepseek-ai/dsh-session-persistence-jsonl'
import { SessionAuthorityError, encodeV5Header, decodeV5Header, parseEngineBinding } from './index.mjs'
import { openV5BodyStore } from './body.mjs'
import { requireReceiptQualification,isMixedQualification,isControlQualification,isToolQualification,isApprovalQualification,isProviderPreviewQualification,isProviderGeneralQualification,isProviderToolQualification,isProviderContextQualification,isProviderSystemQualification,isProviderSystemToolsQualification,isProviderSystemToolErrorsQualification,requireProviderBindingQualification } from './receipt.mjs'

const fail=code=>{throw new SessionAuthorityError(code)}
const safe=e=>e instanceof SessionAuthorityError?e:new SessionAuthorityError('PAIR_SESSION_NATIVE_OWNER_FAILED')
const signalCheck=signal=>{if(signal?.aborted)fail('PAIR_SESSION_CANCELLED')}
const idKey=id=>typeof id==='string'&&id.length>0?encodeSegment(id).toLowerCase():fail('PAIR_SESSION_ID_INVALID')
const sameOwner=(a,b)=>isDeepStrictEqual(a,b)
const snapshotRevision=r=>r.snapshot.revision
const sameRow=(a,b)=>!!a&&!!b&&sameOwner(a.owner,b.owner)&&snapshotRevision(a)===snapshotRevision(b)&&isDeepStrictEqual(a.snapshot.header,b.snapshot.header)
// A real owner alone mints one-shot claims. The Store consumes a claim,
// never a structurally supplied writer or a generic append callback.
const nativePublicationClaims=new WeakMap()
// Cordis 4.3 traceable services expose the exact underlying object through
// symbols.original. Compare that native object, not a path, id or caller
// supplied reconstruction of the engine/owner identity.
function nativeClaim(claim,expectedPersistence){
  const record=nativePublicationClaims.get(claim)
  if(!record)fail('PAIR_NATIVE_PUBLICATION_CLAIM_INVALID')
  const expected=expectedPersistence&&(typeof expectedPersistence==='object'||typeof expectedPersistence==='function')?(Reflect.get(expectedPersistence,symbols.original)??expectedPersistence):undefined
  if(record.origin!==expected)fail('PAIR_NATIVE_PUBLICATION_FOREIGN_OWNER')
  return record
}
export function takeNativePublicationOwner(claim,expectedPersistence){
  const record=nativeClaim(claim,expectedPersistence)
  if(!record.ready())fail('PAIR_PERMISSION_BOOTSTRAP_REQUIRED')
  nativePublicationClaims.delete(claim)
  return record.publication
}
export function releaseNativePublicationClaim(claim,expectedPersistence){
  const record=nativeClaim(claim,expectedPersistence)
  nativePublicationClaims.delete(claim)
  return record.publication.close()
}
const rawKey=rows=>rows.map(x=>JSON.stringify([x.store,x.directoryId])).sort()
function legacyRow(snapshot){
  const h=snapshot?.header
  if(typeof h?.id!=='string'||h.version!==4||snapshot.formatStatus==='migration-required'||typeof snapshot.revision!=='string')
    fail('PAIR_SESSION_LEGACY_FORMAT_UNQUALIFIED')
  return {owner:Object.freeze({kind:'legacy-v4',id:h.id}), snapshot}
}
function v5Row(value){
  const {envelope,storeIdentity,revision}=value.observation
  return {owner:Object.freeze({kind:'v5',id:envelope.logicalHeader.id,binding:envelope.engineBinding}),v5:value,
    snapshot:{header:envelope.logicalHeader,formatStatus:'current',revision:JSON.stringify(['v5',storeIdentity,revision]),
      eventCount:value.events.length,sizeBytes:value.committedBytes+value.tornTailBytes}}
}

/**
 * Native SQLite's official pattern also isolates its internal native JSONL
 * backend with ctx.isolate('sessionPersistence'). The enclosing Context sees
 * only this single logical service. Native JSONL plugin owns its original
 * tracker, live legacy routing, migration/lease implementation and teardown.
 * V5 explicit handle API is not connected to live SessionStore/Factory yet.
 */
export async function createVersionedSessionOwner(ctx,profileRoot,{receiptQualification,legacyCompression='none'}={}) {
  if(!['none','zstd'].includes(legacyCompression))fail('PAIR_SESSION_LEGACY_COMPRESSION_UNQUALIFIED')
  if(ctx.get('sessionPersistence')!==undefined)fail('PAIR_SESSION_OWNER_ALREADY_MOUNTED')
  const legacyRoot=join(profileRoot,'sessions')
  const legacyId=JSON.stringify(['jsonl',legacyRoot])
  const body=await openV5BodyStore({profileRoot,legacyPersistenceId:legacyId,backend:'jsonl',compression:'none',receiptQualification})
  const scope=ctx.isolate('sessionPersistence')
  const fiber=scope.plugin(Jsonl,{root:legacyRoot,compression:legacyCompression})
  try{
    await fiber.await()
    const legacy=scope.get('sessionPersistence')
    if(legacy?.persistenceId!==legacyId||ctx.get('sessionPersistence')!==undefined)fail('PAIR_SESSION_NATIVE_OWNER_FAILED')
    let tail=Promise.resolve(),closing=false,closed=false,writable=false,closePromise
    let updateFenced=false,rootOperations=0
    const updatePublications=new WeakMap()
    async function rootOperation(operation){
      if(updateFenced)fail('PAIR_CORE_UPDATE_FENCED')
      requireOpen();rootOperations++
      try{return await operation()}finally{rootOperations--}
    }
    const observations=new WeakMap(),v5Writers=new Set(),v5Readers=new Set(),publishers=new WeakMap(),deletionClaims=new Map(),retiredIds=new Set()
    const requireOpen=()=>{if(closing||closed)fail('PAIR_SESSION_OWNER_CLOSED')}
    const requireAdmission=()=>{requireOpen();if(updateFenced)fail('PAIR_CORE_UPDATE_FENCED')}
    const requireWritable=()=>{requireOpen();if(!writable)fail('PAIR_SESSION_OWNER_ACTIVATION_REQUIRED')}
    function serialize(op,readOnly=false){
      const require=readOnly?requireOpen:requireWritable
      require()
      const current=tail.then(()=>{require();return op()})
      tail=current.catch(()=>{})
      return current
    }
    async function all(signal){
      signalCheck(signal)
      const raw=await body.rawInventory({signal}), natives=await legacy.list({signal})
      const rows=[], seen=new Set(), represented=new Set(),rawByKey=new Map()
      for(const row of raw){const key=row.directoryId.toLowerCase();const list=rawByKey.get(key)??[];list.push(row);rawByKey.set(key,list)}
      function rawMatches(id){return rawByKey.get(idKey(id))??[]}
      for(const s of natives){
        signalCheck(signal)
        const r=legacyRow(s),key=idKey(r.owner.id),matches=rawMatches(r.owner.id)
        if(seen.has(key)||matches.length>1||matches.some(x=>x.store!=='legacy'||x.directoryId!==encodeSegment(r.owner.id)))
          fail('PAIR_SESSION_ID_CONFLICT')
        // Native lazy V4 creation may have no raw directory yet. A durable
        // native header must correspond to one raw candidate.
        if(s.location&&matches.length!==1)fail('PAIR_SESSION_INVENTORY_CHANGED')
        if(matches.length)represented.add(JSON.stringify(['legacy',matches[0].directoryId]))
        seen.add(key);rows.push(r)
      }
      for(const r of raw){
        signalCheck(signal)
        if(r.store==='legacy'){
          if(!represented.has(JSON.stringify(['legacy',r.directoryId])))fail('PAIR_SESSION_LEGACY_INVENTORY_UNQUALIFIED')
          continue
        }
        const key=idKey(r.directoryId)
        if(seen.has(key)||rawMatches(r.directoryId).length!==1)fail('PAIR_SESSION_ID_CONFLICT')
        const row=v5Row(await body.inspect(r.directoryId,{signal}))
        if(row.owner.id!==r.directoryId)fail('PAIR_SESSION_ID_CONFLICT')
        rows.push(row);seen.add(key)
      }
      if(!isDeepStrictEqual(rawKey(raw),rawKey(await body.rawInventory({signal}))))fail('PAIR_SESSION_INVENTORY_CHANGED')
      signalCheck(signal);return rows
    }
    async function find(id,signal,missingOk=false){
      const key=idKey(id),rows=await all(signal),row=rows.find(x=>idKey(x.owner.id)===key)
      if(!row){if(missingOk)return undefined;fail('PAIR_SESSION_NOT_FOUND')}
      if(row.owner.id!==id)fail('PAIR_SESSION_ID_CONFLICT')
      return row
    }
    function publicSnapshot(row){return {...row.snapshot,header:structuredClone(row.snapshot.header)}}
    function observation(row){
      const value=Object.freeze({owner:row.owner,header:Object.freeze(structuredClone(row.snapshot.header)),revision:row.snapshot.revision,
        ...row.v5?{tornTailBytes:row.v5.tornTailBytes,...row.v5.observation.envelope.hostReceiptSchema!==undefined?{hostReceiptSchema:row.v5.observation.envelope.hostReceiptSchema}:{}}: {}})
      observations.set(value,row);return value
    }
    function validateObservation(obs,expected){
      const row=observations.get(obs)
      if(!row)fail('PAIR_SESSION_OBSERVATION_INVALID')
      const selected=row.owner.kind==='legacy-v4'
        ? {kind:'legacy-v4-pi-only',id:row.owner.id}
        : {kind:'v5',id:row.owner.id,binding:row.owner.binding}
      if(!sameOwner(expected,selected))fail('PAIR_SESSION_OWNER_MISMATCH')
      return row
    }
    function closedHandle(id,op){throw new SessionHandleClosedError(id,op)}
    function readHandle(row){
      let released=false,observedLength=row.v5.events.length
      const h=row.snapshot.header,id=row.owner.id
      const handle=Object.freeze({id,header:h,access:'read',inheritedEventCount:SessionLogOffset(0),
        async read(offset=0,length=Number.MAX_SAFE_INTEGER,{signal}={}){return rootOperation(async()=>{
          if(released)closedHandle(id,'read');requireOpen()
          if(!Number.isSafeInteger(offset)||offset<0||!Number.isSafeInteger(length)||length<0)fail('PAIR_SESSION_READ_RANGE_INVALID')
          const current=await find(id,signal)
          if(!sameOwner(current.owner,row.owner)||current.v5.observation.envelope.headerSha256!==row.v5.observation.envelope.headerSha256||
            current.v5.events.length<observedLength)fail('PAIR_SESSION_OBSERVATION_CHANGED')
          if(released)closedHandle(id,'read');requireOpen();observedLength=current.v5.events.length
          return {eventState:'shared-frozen',events:current.v5.events.slice(offset,offset+length)}
        })},
        async append(){if(released)closedHandle(id,'append');throw new SessionReadOnlyError(id,'append')},
        async flush(){if(released)closedHandle(id,'flush');throw new SessionReadOnlyError(id,'flush')},
        async close(){released=true;v5Readers.delete(handle)},
        [Symbol.asyncDispose](){return handle.close()},
      })
      v5Readers.add(handle);return handle
    }
    function v5Writer(native,service,publicationOnly=false){
      let release
      const id=native.header.id
      const handle=Object.freeze({id,header:native.header,engineBinding:native.engineBinding,access:'write',inheritedEventCount:SessionLogOffset(0),
        async append(events,options){requireAdmission();if(release)closedHandle(id,'append');await native.append(events,options);service.noteV5Flushed(id)},
        ...native.receiptOnly===true?{
          receiptOnly:true,
          async beginAttempt(kind,options){requireAdmission();if(release)closedHandle(id,'append');const p=await native.beginAttempt(kind,options);service.noteV5Flushed(id);return p},
          async appendReceipt(permit,revision,entry,terminalEventId,options){requireAdmission();if(release)closedHandle(id,'append');const p=await native.appendReceipt(permit,revision,entry,terminalEventId,options);service.noteV5Flushed(id);return p},
          ...native.mixedQualification===true?{
            mixedQualification:true,
            hostReceiptSchema:native.hostReceiptSchema,
            controlInitialized:native.controlInitialized,
            ...publicationOnly&&native.hostReceiptSchema===2?{
              async commitInitialPermission(events,options){
                requireAdmission();if(release)closedHandle(id,'append')
                const view=await native.commitInitialPermission(events,options)
                service.noteV5Flushed(id);return view
              }
            }:{},
            async appendNative(permit,revision,events,options){requireAdmission();if(release)closedHandle(id,'append');const p=await native.appendNative(permit,revision,events,options);service.noteV5Flushed(id);return p},
            ...publicationOnly?{
              async commitNativeTitle(event,mode,previousTitleSeq,terminalAttemptId,options){
                requireAdmission();if(release)closedHandle(id,'append')
                const {proof}=await native.commitNativeTitle(event,mode,previousTitleSeq,terminalAttemptId,options)
                try{const committed=native.consumeNativeCommit(proof);service.noteV5Flushed(id);return committed}
                catch{fail('PAIR_NATIVE_PUBLICATION_UNCERTAIN')}
              },
              async commitNativeBatch(permit,revision,events,options){
                requireAdmission();if(release)closedHandle(id,'append')
                const {proof}=await native.commitNativeBatch(permit,revision,events,options)
                try{const committed=native.consumeNativeCommit(proof);service.noteV5Flushed(id);return committed}
                catch{fail('PAIR_NATIVE_PUBLICATION_UNCERTAIN')}
              },
            }:{},
            async nativeProjection(options){requireAdmission();if(release)closedHandle(id,'read');return native.nativeProjection(options)},
          }:{},
          async receiptProjections(options){requireAdmission();if(release)closedHandle(id,'read');return native.receiptProjections(options)},
        }:{},
        async flush(options){requireAdmission();if(release)closedHandle(id,'flush');await native.flush(options)},
        async read(offset,length,options){requireAdmission();if(release)closedHandle(id,'read');return native.read(offset,length,options)},
        close(){return release??=(async()=>{await native.close();v5Writers.delete(handle)})()},
        [Symbol.asyncDispose](){return handle.close()},
      })
      v5Writers.add(handle);return handle
    }
    async function nativeOpen(row,access,options){
      const handle=await legacy.open(row.owner.id,access,options)
      // Actual native current V4 open retains original per-session lease.
      // Compare the same owner/revision with that lease held before returning.
      try{
        requireOpen();if(access==='read')return handle
        const current=await find(row.owner.id,options?.signal)
        requireOpen()
        if(!sameRow(row,current)||!isDeepStrictEqual(handle.header,row.snapshot.header))fail('PAIR_SESSION_OBSERVATION_CHANGED')
        return handle
      }catch(e){await handle.close();throw e}
    }
    async function createV5(service,header,binding,signal,receiptOnly,publicationOnly=false){
        requireWritable()
        requireProviderBindingQualification(parseEngineBinding(binding),publicationOnly?receiptQualification:undefined)
        const immutable=decodeV5Header(encodeV5Header(header,binding,receiptOnly?(isControlQualification(receiptQualification)?2:1):undefined),header.id),h=immutable.logicalHeader
        return serialize(async()=>{
          if(retiredIds.has(idKey(h.id))||deletionClaims.has(idKey(h.id))||await find(h.id,signal,true))fail('PAIR_SESSION_ID_CONFLICT')
          if(immutable.engineBinding.engineContractVersion>=2&&(await all(signal)).some(row=>
            row.owner.kind==='v5'&&row.owner.binding.engineId==='copilot-sdk'&&row.owner.binding.recoveryId===immutable.engineBinding.recoveryId))
            fail('PAIR_SDK_PREVIEW_RECOVERY_ID_CONFLICT')
          signalCheck(signal)
          const native=await body.create(h,immutable.engineBinding,{signal,receiptOnly})
          try{
            const row=await find(h.id,undefined),handle=v5Writer(native,service,publicationOnly)
            service.noteV5Flushed(h.id)
            return Object.freeze({owner:row.owner,handle})
          }catch(e){await native.close();throw e}
        })
      }
    async function openV5(service,obs,expected,signal,recoverIncompleteTail,receiptOnly,publicationOnly=false){
        requireWritable();const before=validateObservation(obs,expected)
        if(before.owner.kind==='v5')requireProviderBindingQualification(before.owner.binding,publicationOnly?receiptQualification:undefined)
        if(receiptOnly!==(before.v5?.observation.envelope.hostReceiptSchema!==undefined))fail('PAIR_RECEIPT_TYPED_WRITER_REQUIRED')
        return serialize(async()=>{
          const row=await find(before.owner.id,signal)
          if(!sameRow(before,row))fail('PAIR_SESSION_OBSERVATION_CHANGED')
          if(row.owner.kind==='legacy-v4')return Object.freeze({owner:row.owner,handle:await nativeOpen(row,'write',{signal})})
          const native=await body.openWrite(before.v5,row.owner.binding,{signal,recoverIncompleteTail,receiptOnly})
          return Object.freeze({owner:row.owner,handle:v5Writer(native,service,publicationOnly)})
        })
      }
    /** V2 physical write authority requires the exact live canonical Provider lease.
     * The durable reference alone is observation, never an execution permit. */
    function previewAuthority(binding,lease,id){
      if(binding.engineContractVersion===1){if(lease!==undefined)fail('PAIR_SDK_PREVIEW_BINDING_INVALID');return undefined}
      requireProviderBindingQualification(binding,receiptQualification)
      const source=ctx.get('pairSdkTextPreviewRoute')
      const origin=source&&(Reflect.get(source,symbols.original)??source)
      const check=()=>{
        const current=ctx.get('pairSdkTextPreviewRoute')
        if(!source||!current||(Reflect.get(current,symbols.original)??current)!==origin||!lease||!Object.isFrozen(lease)||
          typeof current.owns!=='function'||!current.owns(lease)||(lease.contractVersion??2)!==(binding.engineContractVersion>=3?3:binding.engineContractVersion)||(binding.engineContractVersion>=3&&lease.route.generalText!==true)||!lease.signal||lease.signal.aborted||
          lease.sdkSessionId!==binding.recoveryId||lease.hostSessionId!==id||lease.route.provider!==binding.routeRef.provider||
          lease.route.model!==binding.routeRef.model||lease.route.wireApi!==binding.routeRef.wireApi||lease.route.revision!==binding.routeRef.revision)
          fail('PAIR_SDK_PREVIEW_LEASE_REQUIRED')
        lease.assertCurrentNow()
      }
      const signal=(caller)=>AbortSignal.any([lease.signal,...caller?[caller]:[]])
      check()
      return Object.freeze({check,signal,async prove(caller){check();await lease.assertUsable(signal(caller));check();signalCheck(caller)}})
    }
    function mintPublication(handle,preview){
      preview?.check()
      // Never expose the underlying handle; its raw appendNative authority
      // cannot coexist with a published Session. One gate extends native
      // owner durability through publication, not a second storage chain.
      if(handle.mixedQualification!==true||typeof handle.commitNativeBatch!=='function')fail('PAIR_NATIVE_PUBLICATION_UNQUALIFIED')
      let pending,ending,terminationHook,beforeCloseHook,quarantined=false
      const observations=new Set(),flushes=new Set()
      let initialized=handle.hostReceiptSchema!==2||handle.controlInitialized===true, permissionOrigin
      const actualPermission=()=>{
        const permission=ctx.get('permissionPresets')
        if(!permission||typeof permission.verifyStoredPermissionDefinition!=='function')fail('PAIR_PERMISSION_BOOTSTRAP_SERVICE_REQUIRED')
        permission.verifyStoredPermissionDefinition()
        return permission
      }
      const originalPermission=permission=>Reflect.get(permission,symbols.original)??permission
      // A cold schema2 claim is usable only while its actual stored
      // permission definition is still available. Do not consult default.
      if(initialized&&handle.hostReceiptSchema===2)permissionOrigin=originalPermission(actualPermission())
      const permissionStillBound=()=>{
        if(handle.hostReceiptSchema!==2)return true
        try{return originalPermission(actualPermission())===permissionOrigin}catch{return false}
      }
      const routeStillBound=()=>{try{preview?.check();return true}catch{return false}}
      const writeOptions=options=>{preview?.check();return preview?{...options,signal:preview.signal(options?.signal)}:options}
      const available=()=>!closing&&!closed&&!ending&&!quarantined&&initialized&&permissionStillBound()&&routeStillBound()
      function assertLive(){
        requireOpen()
        if(ending||quarantined||initialized&&!permissionStillBound())fail('PAIR_NATIVE_PUBLICATION_UNAVAILABLE')
      }
      function live(){
        assertLive()
        if(pending||observations.size)fail('PAIR_NATIVE_PUBLICATION_BUSY')
      }
      // One external owner history read and one active driver's read can
      // coincide. The original body already serializes their physical I/O.
      // Do not reject legitimate first dispatch solely because the UI reads.
      // Reserve both read obligations before invoking that body; a subsequent
      // admitted mutation waits both and excludes later readers.
      function observe(operation,signal){
        const check=()=>{assertLive();signalCheck(signal);preview?.check()}
        try{if(updateFenced)fail('PAIR_CORE_UPDATE_FENCED');check();if(pending||observations.size>=2)fail('PAIR_NATIVE_PUBLICATION_BUSY')}catch(e){return Promise.reject(e)}
        const {promise:job,resolve,reject}=Promise.withResolvers()
        observations.add(job)
        try{resolve(operation())}catch(e){reject(e)}
        const clear=()=>observations.delete(job)
        void job.then(clear,clear)
        // This read remains retained until the actual accepted operation
        // settles even if its caller's route/signal is withdrawn.
        return job.then(value=>{check();return value})
      }
      // Only the response observer of an already admitted native submit may
      // await the current physical publication. This is not another writer or
      // an execution retry. Ordinary history retains its BUSY admission.
      async function observeSettledReceipt(operation,signal){
        if(!signal)fail('PAIR_NATIVE_PUBLICATION_UNQUALIFIED')
        for(;;){
          if(updateFenced)fail('PAIR_CORE_UPDATE_FENCED')
          assertLive();signalCheck(signal);preview?.check()
          if(!pending&&observations.size<2)return observe(operation,signal)
          const retained=pending??Promise.race([...observations])
          const {promise:abort,resolve}=Promise.withResolvers()
          const cancel=()=>resolve()
          signal.addEventListener('abort',cancel,{once:true})
          try{
            if(signal.aborted)cancel()
            // Waiting observes the actual accepted operation even if it
            // fails. Its durable uncertainty, owner and route remain checked
            // by the same live admission before any new read is accepted.
            await Promise.race([retained.then(()=>{},()=>{}),abort])
          }finally{signal.removeEventListener('abort',cancel)}
        }
      }
      function run(operation,signal){
        try{if(updateFenced)fail('PAIR_CORE_UPDATE_FENCED');assertLive();signalCheck(signal);if(pending)fail('PAIR_NATIVE_PUBLICATION_BUSY')}catch(e){return Promise.reject(e)}
        const {promise:job,resolve,reject}=Promise.withResolvers()
        const prior=observations.size?Promise.allSettled([...observations]):undefined
        pending=job
        const clear=()=>{if(pending===job)pending=undefined}
        void job.then(clear,clear)
        const start=()=>{
          try{assertLive();signalCheck(signal);resolve(operation())}catch(e){reject(e)}
        }
        if(prior){
          // Cancel while queued without attempting any mutation. A new read
          // cannot overtake the reserved writer, even if the old read fails.
          let settled=false
          const cancel=()=>{if(settled)return;settled=true;signal?.removeEventListener('abort',cancel);reject(new SessionAuthorityError('PAIR_SESSION_CANCELLED'))}
          const resume=()=>{if(settled)return;settled=true;signal?.removeEventListener('abort',cancel);start()}
          signal?.addEventListener('abort',cancel,{once:true})
          if(signal?.aborted)cancel()
          void prior.then(resume,resume)
        }else start()
        return job
      }
      const admissionSignal=options=>preview?preview.signal(options?.signal):options?.signal
      const publication=Object.freeze({
        header:handle.header,engineBinding:handle.engineBinding,hostReceiptSchema:handle.hostReceiptSchema,nativeToolFixtureEnabled:isToolQualification(receiptQualification),nativeApprovalFixtureEnabled:isApprovalQualification(receiptQualification),providerGeneralToolsEnabled:handle.engineBinding.engineContractVersion===4&&isProviderToolQualification(receiptQualification)||[7,8].includes(handle.engineBinding.engineContractVersion)&&isProviderSystemToolsQualification(receiptQualification),providerNativeSystemToolErrorsEnabled:handle.engineBinding.engineContractVersion===8&&isProviderSystemToolErrorsQualification(receiptQualification),providerNativeSystemEnabled:handle.engineBinding.engineContractVersion===6&&isProviderSystemQualification(receiptQualification)||[7,8].includes(handle.engineBinding.engineContractVersion)&&isProviderSystemToolsQualification(receiptQualification),
        available,
        onBeforeClose(callback){
          live()
          if(beforeCloseHook||typeof callback!=='function')fail('PAIR_NATIVE_PUBLICATION_BEFORE_CLOSE_INVALID')
          beforeCloseHook=callback
        },
        onTerminated(callback){
          live()
          if(terminationHook||typeof callback!=='function')fail('PAIR_NATIVE_PUBLICATION_TERMINATION_INVALID')
          terminationHook=callback
        },
        beginAttempt(kind,options){return run(preview?async()=>{const value=await handle.beginAttempt(kind,writeOptions(options));preview.check();return value}:()=>handle.beginAttempt(kind,options),admissionSignal(options))},
        appendReceipt(permit,revision,entry,terminalEventId,options){
          return run(preview?async()=>{const value=await handle.appendReceipt(permit,revision,entry,terminalEventId,writeOptions(options));preview.check();return value}:()=>handle.appendReceipt(permit,revision,entry,terminalEventId,options),admissionSignal(options))
        },
        nativeProjection(options){const operation=()=>handle.nativeProjection(writeOptions(options)),signal=admissionSignal(options);return options?.settleReceipt===true?observeSettledReceipt(operation,signal):observe(operation,signal)},
        receiptProjections(options){return observe(()=>handle.receiptProjections(writeOptions(options)),admissionSignal(options))},
        commitNativeTitle(event,mode,previousTitleSeq,terminalAttemptId,publish,options){
          return run(async()=>{
            if(handle.engineBinding.engineContractVersion!==8||!isProviderSystemToolErrorsQualification(receiptQualification)||typeof publish!=='function')fail('PAIR_NATIVE_TITLE_INVALID')
            let durable=false
            try{
              const committed=await handle.commitNativeTitle(event,mode,previousTitleSeq,terminalAttemptId,writeOptions(options));durable=true
              preview?.check()
              if(!permissionStillBound()||publish(committed)!==undefined)fail('PAIR_NATIVE_PUBLICATION_INVALID')
            }catch(e){
              if(durable||e?.code==='PAIR_SESSION_APPEND_UNCERTAIN'||e?.code==='PAIR_NATIVE_PUBLICATION_UNCERTAIN'){quarantined=true;fail('PAIR_NATIVE_PUBLICATION_UNCERTAIN')}
              throw e
            }
          },admissionSignal(options))
        },
        commitNativeBatch(permit,revision,events,publish,options){
          return run(async()=>{
            if(typeof publish!=='function')fail('PAIR_NATIVE_PUBLICATION_INVALID')
            let durable=false
            try{
              const committed=await handle.commitNativeBatch(permit,revision,events,writeOptions(options))
              durable=true
              preview?.check()
              if(!permissionStillBound())fail('PAIR_NATIVE_PUBLICATION_UNAVAILABLE')
              // Publish is deliberately synchronous and non-reentrant after
              // verified readback. It must project the exact batch once.
              if(publish(committed)!==undefined)fail('PAIR_NATIVE_PUBLICATION_INVALID')
              return committed.receipt
            }catch(e){
              if(durable||e?.code==='PAIR_SESSION_APPEND_UNCERTAIN'||e?.code==='PAIR_NATIVE_PUBLICATION_UNCERTAIN'){
                quarantined=true
                fail('PAIR_NATIVE_PUBLICATION_UNCERTAIN')
              }
              throw e
            }
          },admissionSignal(options))
        },
        flush(options){
          try{if(updateFenced)fail('PAIR_CORE_UPDATE_FENCED');assertLive();signalCheck(options?.signal)}catch(e){return Promise.reject(e)}
          // Flush verifies the existing physical tail; it does not mutate or
          // claim a second writer. Retain the actual obligation for stop/close.
          // A flush after an admitted writer cannot overtake it.
          const prior=pending,job=Promise.resolve(prior).then(()=>{assertLive();signalCheck(options?.signal);return handle.flush(options)})
          flushes.add(job)
          const clear=()=>flushes.delete(job)
          void job.then(clear,clear)
          return job
        },
        close(){
          // Install the closing promise synchronously before any callback.
          // An already admitted commit must reach its synchronous publication
          // edge first. Independent owner disposal and explicit writer close
          // therefore revoke the exact same Session, including on close error.
          return ending??=Promise.resolve().then(async()=>{
            try{await pending}catch{} // the admitted caller owns its failure
            await Promise.allSettled([...observations]) // all admitted physical reads before lease release
            await Promise.allSettled([...flushes]) // same physical tail, no detached accepted flush
            // One owner-linked driver may stop/drain before releasing the
            // physical lease. It must never call this close from the hook:
            // Factory uses the same memoized driver drain independently.
            const failures=[]
            const before=beforeCloseHook
            beforeCloseHook=undefined
            try{await before?.()}catch(e){failures.push(e)}
            try{await handle.close()}catch(e){failures.push(e)}
            const hook=terminationHook
            terminationHook=undefined
            try{hook?.()}catch(e){failures.push(e)}
            if(failures.length===1)throw failures[0]
            if(failures.length>1)throw new AggregateError(failures,'PAIR_NATIVE_PUBLICATION_CLOSE_FAILED')
          })
        },
      })
      const claim=Object.freeze({})
      const bootstrap=handle.hostReceiptSchema===2?async(signal)=>{
        preview?.check();if(preview)signal=preview.signal(signal)
        if(initialized)fail('PAIR_PERMISSION_BOOTSTRAP_ALREADY_COMMITTED')
        return run(async()=>{
          signalCheck(signal)
          const permission=actualPermission()
          if(typeof permission.qualifiedInitialPermission!=='function')fail('PAIR_PERMISSION_BOOTSTRAP_SERVICE_REQUIRED')
          const original=originalPermission(permission)
          const facts=permission.qualifiedInitialPermission()
          if(!isDeepStrictEqual(facts,{preset:'read-only',sandbox:'read-only',approval:'ask'}))fail('PAIR_PERMISSION_BOOTSTRAP_PRESET_UNQUALIFIED')
          const time=Date.now(),events=[
            {type:'permission/preset',seq:0,time,data:{preset:facts.preset}},
            {type:'sandbox/mode',seq:1,time,data:{mode:facts.sandbox}},
            {type:'approval/policy',seq:2,time,data:{policy:facts.approval}},
          ]
          const assertPermission=()=>{
            requireOpen();signalCheck(signal);preview?.check()
            const current=ctx.get('permissionPresets')
            if(!current||(Reflect.get(current,symbols.original)??current)!==original||
              !isDeepStrictEqual(current.qualifiedInitialPermission(),facts))fail('PAIR_PERMISSION_BOOTSTRAP_SERVICE_CHANGED')
          }
          assertPermission()
          const committed=await handle.commitInitialPermission(events,{signal})
          assertPermission()
          if(!isDeepStrictEqual(committed.events,events)||!committed.initialPermission)
            fail('PAIR_PERMISSION_BOOTSTRAP_COMMIT_MISMATCH')
          const readback=await handle.nativeProjection({signal})
          assertPermission()
          if(readback.revision!==committed.revision||!isDeepStrictEqual(readback.events,events)||
             !isDeepStrictEqual(readback.initialPermission,committed.initialPermission))
            fail('PAIR_PERMISSION_BOOTSTRAP_COMMIT_MISMATCH')
          permissionOrigin=original;initialized=true
        },signal)
      }:undefined
      nativePublicationClaims.set(claim,Object.freeze({origin:service,publication,bootstrap,ready:()=>initialized&&!pending&&observations.size===0&&flushes.size===0&&!ending&&!quarantined&&permissionStillBound()&&routeStillBound()}))
      publishers.set(handle,publication)
      updatePublications.set(handle,Object.freeze({publication,quiet:()=>initialized&&!pending&&observations.size===0&&flushes.size===0&&!ending&&!quarantined&&permissionStillBound()&&routeStillBound()}))
      return claim
    }
    class VersionedOwner extends SessionPersistence{
      constructor(){super(ctx,{kind:'pair-versioned-jsonl-v4-v5',root:profileRoot})}
      get providerGeneralToolsEnabled(){return receiptQualification!==undefined&&isProviderToolQualification(receiptQualification)}
      get providerNativeSystemEnabled(){return receiptQualification!==undefined&&isProviderSystemQualification(receiptQualification)}
      get providerNativeSystemToolsEnabled(){return receiptQualification!==undefined&&isProviderSystemToolsQualification(receiptQualification)&&!isProviderSystemToolErrorsQualification(receiptQualification)}
      get providerNativeSystemToolErrorsEnabled(){return receiptQualification!==undefined&&isProviderSystemToolErrorsQualification(receiptQualification)}
      get providerNativeContextEnabled(){return receiptQualification!==undefined&&isProviderContextQualification(receiptQualification)}
      get providerGeneralTextEnabled(){return receiptQualification!==undefined&&isProviderGeneralQualification(receiptQualification)}
      get providerTextPreviewEnabled(){return receiptQualification!==undefined&&isProviderPreviewQualification(receiptQualification)}
      get permissionBootstrapRequired(){return receiptQualification!==undefined&&isControlQualification(receiptQualification)}
      get nativeToolFixtureEnabled(){return receiptQualification!==undefined&&isToolQualification(receiptQualification)}
      get nativeApprovalFixtureEnabled(){return receiptQualification!==undefined&&isApprovalQualification(receiptQualification)}
      noteV5Flushed(id){this.notifyFlushed(id)}
      drainFlushed(){legacy.drainFlushed();super.drainFlushed()}
      capabilities(){return {delete:true}} // native V4 only; V5 refuses per id
      /** Same actual stock/native writer roster contract; mixed IDs are
       * matched by their exact owner instance, not by a new queue or lock. */
      fenceForUpdate(){
        requireOpen()
        if(updateFenced||typeof legacy.fenceForUpdate!=='function')fail('PAIR_CORE_UPDATE_FENCED')
        updateFenced=true
        let stock
        try{stock=legacy.fenceForUpdate()}catch(e){updateFenced=false;throw e}
        let used=false
        const v5=[...v5Writers].map(handle=>({id:handle.id,handle,record:updatePublications.get(handle)}))
        const ids=[...stock.ids,...v5.map(x=>x.id)].sort()
        const busy=stock.busy||!writable||rootOperations!==0||v5Readers.size!==0||deletionClaims.size!==0||
          new Set(ids).size!==ids.length||v5.some(x=>!x.record||!x.record.quiet())
        const oldPrefix=prefix=>prefix.filter(id=>stock.ids.includes(id))
        const confirmRemaining=prefix=>!busy&&updateFenced&&!closing&&!closed&&rootOperations===0&&
          v5Readers.size===0&&deletionClaims.size===0&&prefix.length<=ids.length&&prefix.every((id,i)=>id===ids[i])&&
          stock.confirmRemaining(oldPrefix(prefix))===true&&v5Writers.size===v5.filter(x=>!prefix.includes(x.id)).length&&
          v5.every(x=>prefix.includes(x.id)?!v5Writers.has(x.handle):v5Writers.has(x.handle)&&
            updatePublications.get(x.handle)===x.record&&x.record.quiet())
        return {
          busy,ids,valid:()=>confirmRemaining([]),confirmEmpty:()=>ids.length===0&&confirmRemaining([]),confirmRemaining,
          bindNamedWriter(id,owns,retired=()=>[]){
            if(!confirmRemaining(retired())||retired().includes(id))fail('PAIR_CORE_UPDATE_WRITER_UNQUALIFIED')
            if(stock.ids.includes(id))return stock.bindNamedWriter(id,owns,()=>oldPrefix(retired()))
            const row=v5.find(x=>x.id===id)
            if(!row?.record||!owns(row.record.publication))fail('PAIR_CORE_UPDATE_WRITER_UNQUALIFIED')
            let drained,lastConfirmed
            const live=()=>confirmRemaining(retired())&&!retired().includes(id)&&owns(row.record.publication)
            const physical=async(events,signal)=>{
              const current=await body.captureUpdatePhysical(id,events,signal)
              return current
            }
            return Object.freeze({
              async drain(events,signal){
                if(drained||!live())fail('PAIR_CORE_UPDATE_WRITER_UNQUALIFIED')
                const current=await physical(events,signal)
                if(!live()||!current.confirmCurrent())fail('PAIR_CORE_UPDATE_WRITER_UNQUALIFIED')
                drained=current;lastConfirmed=current
                return current.receipt
              },
              async confirmDrained(events,signal){
                if(!drained||!live())fail('PAIR_CORE_UPDATE_DRAIN_UNCONFIRMED')
                const current=await physical(events,signal)
                if(!live()||!current.confirmCurrent()||!isDeepStrictEqual(current.receipt,drained.receipt))fail('PAIR_CORE_UPDATE_DRAIN_UNCONFIRMED')
                lastConfirmed=current;return current.receipt
              },
              async confirmClosed(events,signal){
                const prefix=ids.length===1?ids:retired()
                if(!drained||!prefix.includes(id)||!confirmRemaining(prefix))fail('PAIR_CORE_UPDATE_CLOSE_UNCONFIRMED')
                const current=await physical(events,signal)
                if(!confirmRemaining(prefix)||!current.confirmCurrent()||!isDeepStrictEqual(current.receipt,drained.receipt))fail('PAIR_CORE_UPDATE_CLOSE_UNCONFIRMED')
                lastConfirmed=current;used=true;return current.receipt
              },
              confirmPhysicalCurrent(){return !!lastConfirmed&&confirmRemaining(retired())&&
                (retired().includes(id)||owns(row.record.publication))&&lastConfirmed.confirmCurrent()},
            })
          },
          reopen(){
            if(!updateFenced||used||v5.some(x=>!v5Writers.has(x.handle)))fail('PAIR_CORE_UPDATE_FENCED')
            stock.reopen();updateFenced=false
          }
        }
      }
      async list({signal}={}){return rootOperation(async()=>{requireOpen();const rows=await all(signal);requireOpen();return rows.map(publicSnapshot)})}
      async stat(id,{signal}={}){return rootOperation(async()=>{requireOpen();const row=await find(id,signal,true);requireOpen();return row&&publicSnapshot(row)})}
      async resolveOwner(id,{signal}={}){return rootOperation(async()=>{requireOpen();const row=await find(id,signal);requireOpen();return observation(row)})}
      // Exact native read: an active publication serializes inspection with
      // fsync/readback, so ordinary file reads cannot expose a pending row.
      // Cold inspection runs under the original owner admission serialization.
      async readBoundNativeProjection(id,{signal,settleReceipt}={}){return rootOperation(async()=>{
        requireOpen();signalCheck(signal)
        if(!isMixedQualification(receiptQualification))fail('PAIR_NATIVE_PUBLICATION_UNQUALIFIED')
        // A final response may wait on the already reserved publication
        // without holding the global root admission tail. No other owner can
        // replace the captured writer while this exact observation is pending.
        if(settleReceipt===true){
          const selected=await serialize(async()=>{
            requireAdmission();signalCheck(signal)
            const active=[...v5Writers].find(w=>w.header.id===id)
            if(!active)return undefined
            const publication=publishers.get(active)
            if(!publication||active.engineBinding?.engineId!=='copilot-sdk')fail('PAIR_NATIVE_PUBLICATION_UNAVAILABLE')
            return {active,publication}
          },true)
          if(selected){
            const {active,publication}=selected
            const view=await publication.nativeProjection({signal,settleReceipt:true})
            requireAdmission();signalCheck(signal)
            if(!v5Writers.has(active)||publishers.get(active)!==publication)fail('PAIR_NATIVE_PUBLICATION_UNAVAILABLE')
            return Object.freeze({header:active.header,engineBinding:active.engineBinding,...view})
          }
        }
        return serialize(async()=>{
          requireOpen();signalCheck(signal)
          const active=[...v5Writers].find(w=>w.header.id===id)
          if(active){
            const publication=publishers.get(active)
            if(!publication||active.engineBinding?.engineId!=='copilot-sdk')fail('PAIR_NATIVE_PUBLICATION_UNAVAILABLE')
            const view=await publication.nativeProjection({signal})
            requireOpen();signalCheck(signal)
            return Object.freeze({header:active.header,engineBinding:active.engineBinding,...view})
          }
          const row=await find(id,signal)
          if(row.owner.kind!=='v5'||row.owner.binding.engineId!=='copilot-sdk'||row.v5.observation.envelope.hostReceiptSchema===undefined)
            fail('PAIR_NATIVE_PUBLICATION_UNQUALIFIED')
          const current=await body.inspect(id,{signal,includeNativeProjection:true})
          if(!current.nativeProjection||current.tornTailBytes!==0||!sameRow(row,v5Row(current)))
            fail('PAIR_SESSION_OBSERVATION_CHANGED')
          requireOpen();signalCheck(signal)
          return Object.freeze({header:row.snapshot.header,engineBinding:row.owner.binding,ownerRevision:row.snapshot.revision,...current.nativeProjection})
        },true)
      })}
      async create(header,options={}){return rootOperation(async()=>{
        requireWritable()
        // Native header and fork continuation snapshots precede queueing;
        // no borrowed caller object may redirect an already admitted ID.
        const h=materializeCreateHeader(header),{signal,inheritedEventCount,parentSource}=options
        const source=parentSource===undefined?undefined:{sessionId:parentSource.sessionId,endSeq:parentSource.endSeq,
          continuation:materializeAppendBatch(parentSource.continuation)}
        return serialize(async()=>{
          if(retiredIds.has(idKey(h.id))||deletionClaims.has(idKey(h.id))||await find(h.id,signal,true))fail('PAIR_SESSION_ID_CONFLICT')
          for(const parentId of new Set([h.parentSession,source?.sessionId].filter(Boolean))){
            const parent=await find(parentId,signal)
            if(parent.owner.kind!=='legacy-v4')fail('PAIR_SESSION_V5_DERIVATION_UNQUALIFIED')
          }
          return legacy.create(h,{signal,inheritedEventCount,parentSource:source})
        })
      })}
      async createOwnedV5(header,binding,{signal}={}){return rootOperation(async()=>{return createV5(this,header,binding,signal,false)})}
      async createReceiptV5(header,binding,{signal}={}){return rootOperation(async()=>{
        if(isControlQualification(receiptQualification))fail('PAIR_NATIVE_PUBLICATION_UNQUALIFIED')
        requireWritable();requireReceiptQualification(receiptQualification)
        return createV5(this,header,binding,signal,true)
      })}

      async open(id,access,options={}){return rootOperation(async()=>{
        requireOpen()
        if(access!=='read'&&access!=='write')fail('PAIR_SESSION_ACCESS_INVALID')
        if(access==='write')requireWritable()
        const row=await find(id,options.signal);requireOpen()
        if(row.owner.kind==='legacy-v4')return nativeOpen(row,access,options)
        if(row.v5.observation.envelope.hostReceiptSchema!==undefined)fail('PAIR_RECEIPT_TYPED_WRITER_REQUIRED')
        if(access==='write')fail('PAIR_SESSION_V5_TYPED_ADMISSION_REQUIRED')
        return readHandle(row)
      })}
      async openOwnedWriter(obs,expected,{signal,recoverIncompleteTail=false}={}){return rootOperation(async()=>{
        return openV5(this,obs,expected,signal,recoverIncompleteTail,false)
      })}
      async openReceiptWriter(obs,expected,{signal}={}){return rootOperation(async()=>{
        if(isControlQualification(receiptQualification))fail('PAIR_NATIVE_PUBLICATION_UNQUALIFIED')
        requireWritable();requireReceiptQualification(receiptQualification)
        return openV5(this,obs,expected,signal,false,true)
      })}

      async createNativePublication(header,binding,{signal,previewLease}={}){return rootOperation(async()=>{
        requireWritable()
        if(!isMixedQualification(receiptQualification))fail('PAIR_NATIVE_PUBLICATION_UNQUALIFIED')
        const immutable=parseEngineBinding(binding)
        const detached=immutable.engineContractVersion>=2?decodeV5Header(encodeV5Header(header,immutable,2),header.id).logicalHeader:header
        const preview=previewAuthority(immutable,previewLease,detached.id)
        if(preview){await preview.prove(signal);signal=preview.signal(signal)}
        const {handle}=await createV5(this,detached,immutable,signal,true,true)
        try{preview?.check();return mintPublication(handle,preview)}catch(e){await handle.close();throw e}
      })}
      async initializeNativePermission(claim,{signal}={}){return rootOperation(async()=>{
        requireWritable();if(!isControlQualification(receiptQualification))fail('PAIR_PERMISSION_BOOTSTRAP_UNQUALIFIED')
        const record=nativeClaim(claim,this)
        if(typeof record.bootstrap!=='function')fail('PAIR_PERMISSION_BOOTSTRAP_UNQUALIFIED')
        return record.bootstrap(signal)
      })}
      async openNativePublication(obs,expected,{signal,previewLease}={}){return rootOperation(async()=>{
        requireWritable()
        if(!isMixedQualification(receiptQualification))fail('PAIR_NATIVE_PUBLICATION_UNQUALIFIED')
        const observed=validateObservation(obs,expected)
        if(observed.owner.kind!=='v5')fail('PAIR_NATIVE_PUBLICATION_UNQUALIFIED')
        const preview=previewAuthority(observed.owner.binding,previewLease,observed.owner.id)
        if(preview){await preview.prove(signal);signal=preview.signal(signal)}
        const {handle}=await openV5(this,obs,expected,signal,false,true,true)
        try{preview?.check();return mintPublication(handle,preview)}catch(e){await handle.close();throw e}
      })}

      async reserveDeletion(id,{signal}={}){return rootOperation(async()=>{
        return serialize(async()=>{
          const row=await find(id,signal)
          if(row.owner.kind!=='legacy-v4')fail('PAIR_SESSION_V5_DELETE_UNQUALIFIED')
          const reservation=await legacy.reserveDeletion(id,{signal}),key=idKey(id)
          try{
            const current=await find(id,signal)
            if(!sameRow(row,current))fail('PAIR_SESSION_OBSERVATION_CHANGED')
            // Native physical delete releases its own V4 reservation before
            // WorkspaceRegistry asynchronously forgets membership/pin.
            // Its finally releases EVEN if that metadata cleanup fails.
            // Retire the ID for this mounted owner's lifetime from the first
            // possibly mutating delete attempt. Cancellation before delete
            // only drops the ephemeral claim. No durable tombstone: a fresh
            // boot independently validates all metadata references before
            // admission, and cannot auto-adopt a replacement on stale refs.
            const claim={};deletionClaims.set(key,claim)
            const drop=()=>{if(deletionClaims.get(key)===claim)deletionClaims.delete(key)}
            let ending,releasing
            const wrapped=Object.freeze({
              async delete(){
                if(releasing)fail('PAIR_SESSION_DELETE_RESERVATION_RELEASED')
                if(ending)return reservation.delete()
                retiredIds.add(key);return ending=reservation.delete()
              },
              release(){return releasing??=(async()=>{try{await ending}catch{}await reservation.release();drop()})()},
              [Symbol.asyncDispose](){return wrapped.release()},
            })
            return wrapped
          }catch(e){await reservation.release();throw e}
        })
      })}
      async flush(){return rootOperation(async()=>{
        requireWritable()
        const settled=await Promise.allSettled([legacy.flush(),...[...v5Writers].map(x=>(publishers.get(x)??x).flush())])
        if(settled.some(x=>x.status==='rejected'))fail('PAIR_SESSION_FLUSH_FAILED')
      })}
    }
    const service=new VersionedOwner()
    async function close(){
      if(closePromise)return closePromise
      closing=true
      return closePromise=(async()=>{
        await tail
        const results=await Promise.allSettled([...v5Writers,...v5Readers].map(x=>(publishers.get(x)??x).close()))
        let nativeFailed=false
        try{await fiber.dispose()}catch{nativeFailed=true}
        if(nativeFailed||results.some(x=>x.status==='rejected'))fail('PAIR_SESSION_OWNER_CLOSE_FAILED')
        closed=true
      })()
    }
    // Only the private metadata mount owns this activation capability.
    // Before its actual combined inventory/reference preflight, every
    // owner mutation is refused even though the native service is visible.
    const activate=()=>{requireOpen();if(writable)fail('PAIR_SESSION_OWNER_ALREADY_ACTIVE');writable=true}
    return Object.freeze({service,activate,close,mixedQualification:receiptQualification!==undefined&&isMixedQualification(receiptQualification)})
  }catch(e){await fiber.dispose();throw safe(e)}
}

export {isSyntheticApprovalNativeEvent,isSyntheticToolNativeEvent,isGeneralApprovalNativeEvent,isGeneralToolNativeEvent,fixtureToolName,fixtureToolText,fixtureApprovalReason} from './receipt.mjs'
