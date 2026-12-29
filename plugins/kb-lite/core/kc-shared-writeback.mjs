// Trusted local shared-target transaction coordinator. The original KC
// sanitizer/share workflow remains the only candidate producer. This layer
// seals its exact before/after data and uses the existing native file worker.
// No git/network, no writable second knowledge base, no arbitrary HTTP path.
import * as fs from 'node:fs/promises'
import { dirname, join, relative, sep, isAbsolute } from 'node:path'
import { homedir } from 'node:os'
import { canonicalDir, confirmDir, directory, createDir, checkedChildren, ensureAuthorized, atomicWrite, exclusiveWrite, syncDir, readJson, jsonBytes, sha256, uuid, identifier, objectId, fail, CoreFault } from './common.mjs'
import { captureCanonicalDirectory, readCanonicalTree, writeCanonicalTree, canonicalDigest, canonicalChanges, reviewedWritebackChanges, unchangedRaw, applyReviewedCorrection, assertWritebackMixed, inverseWritebackChanges } from './kc-parity-vault.mjs'

import {isWindowsRetainedCoordinator} from '../host/windows-retained-coordinator.mjs'
import {planWindowsRetainedWriteback,observeWindowsRetainedWriteback,validateWindowsRetainedWriteback} from './windows-writeback-plan.mjs'

const TYPE='kc-shared-writeback-v1'
const HEX=x=>typeof x==='string'&&/^[a-f0-9]{64}$/.test(x)
const samePin=(a,b)=>a?.path===b?.path&&Array.isArray(a?.identity)&&Array.isArray(b?.identity)&&a.identity.length===2&&b.identity.length===2&&a.identity.every((v,i)=>typeof v==='string'&&v===b.identity[i])
const inside=(a,b)=>{const d=relative(a,b);return !d||!isAbsolute(d)&&d!=='..'&&!d.startsWith('..'+sep)}
function separate(a,b){if(inside(a,b)||inside(b,a))fail('KC_SHARE_DIRECTORY_OVERLAP')}
function scopeOf(value){
  if(!value||!identifier(value.principal)||!identifier(value.project))fail('KC_SHARE_SCOPE_REQUIRED')
  return {principal:value.principal,project:value.project}
}
function sameScope(a,b){return a?.principal===b?.principal&&a?.project===b?.project}
function readyProps(r){return {type:TYPE,transactionId:r.transactionId,scope:r.scope,target:r.target,sourceSnapshotId:r.sourceSnapshotId,sourceDigest:r.sourceDigest,workflowReviewDigest:r.workflowReviewDigest,beforeDigest:r.beforeDigest,afterDigest:r.afterDigest,changes:r.changes}}
const reviewHash=r=>sha256(jsonBytes(readyProps(r)))
const deltaHash=x=>sha256(jsonBytes(x))
function metadata(r){return {transactionId:r.transactionId,reviewDigest:r.reviewDigest,sourceSnapshotId:r.sourceSnapshotId,sourceDigest:r.sourceDigest,workflowReviewDigest:r.workflowReviewDigest,beforeDigest:r.beforeDigest,afterDigest:r.afterDigest,changeCount:r.changes.length,status:r.status,existingRootUpdate:true}}
function proofProps(r){return {...metadata(r),targetIdentity:[...r.target.identity],scope:{...r.scope}}}
function safeCode(e){if(e instanceof CoreFault)throw e;if(typeof e?.code==='string'&&/^[A-Z0-9_]+$/.test(e.code))fail(e.code);fail('KC_SHARED_WRITEBACK_FAILED')}
function sameTargetPin(a,b){
  if(!samePin(a,b))return false
  if(process.platform!=='win32')return true
  const left=a.kcShareInputSelection,right=b.kcShareInputSelection
  return !!left&&!!right&&jsonBytes(left).equals(jsonBytes(right))
}
async function checkedPin(pin){
  if(!pin||typeof pin.path!=='string'||!isAbsolute(pin.path)||!Array.isArray(pin.identity)||pin.identity.length!==2)fail('KC_SHARE_DIRECTORY_GRANT_REQUIRED')
  const p=await canonicalDir(pin.path)
  if(!samePin(p,pin)||p.path===homedir()||dirname(p.path)===p.path)fail('KC_SHARE_DIRECTORY_GRANT_REQUIRED')
  return p
}
async function checkedTargetPin(pin){
  const p=await checkedPin(pin)
  if(process.platform!=='win32')return p
  // This is still the existing separately selected shared-input identity,
  // not an output choice or a new mutation grant. Actual capture checks the
  // full opened IDs; direct mutation still requires existing human approval.
  const selection=pin.kcShareInputSelection
  if(!selection?.windows?.parent||!selection?.windows?.base||
     selection.base?.dev!==p.identity[0]||selection.base?.ino!==p.identity[1])fail('KC_SHARE_DIRECTORY_GRANT_REQUIRED')
  return {...p,kcShareInputSelection:structuredClone(selection)}
}
async function maybeRecord(path){
  let st
  try{st=await fs.lstat(path,{bigint:true})}catch(e){if(e.code==='ENOENT')return null;throw e}
  // Limit exactly to the observed private metadata file size; the common
  // reader also verifies ordinary single-link file, inode and stable bytes.
  if(!st.isFile()||st.isSymbolicLink()||st.nlink!==1n||st.size>BigInt(Number.MAX_SAFE_INTEGER))fail('KC_SHARED_JOURNAL_INVALID')
  try{return await readJson(path,Number(st.size))}catch{fail('KC_SHARED_JOURNAL_INVALID')}
}
function isFileMode(x){return x===undefined||x===null||Number.isInteger(x)&&x>=0&&x<=0o777}
function validDelta(x){
  if(!Array.isArray(x))return false
  return x.every(c=>c&&typeof c.path==='string'&&(
    c.directory===true?c.path.endsWith('/')&&['added','deleted'].includes(c.kind)&&c.beforeSha===null&&c.afterSha===null:
    c.kind==='added'?c.beforeSha===null&&HEX(c.afterSha):c.kind==='deleted'?HEX(c.beforeSha)&&c.afterSha===null:c.kind==='modified'&&HEX(c.beforeSha)&&HEX(c.afterSha)&&c.beforeSha!==c.afterSha))
}
// The original sync_patterns adapter qualifies EXACTLY the same safe local
// concept/pattern/index/log paths for pull and share. Reuse that changed-delta
// validator; this transaction remains named share and does not invoke pull.
function shareDelta(before,after){
  const changes=canonicalChanges(before,after)
  if(!changes.length)return []
  return reviewedWritebackChanges(changes,{kind:'pattern-pull'})
}
function validatePrepared(r,scope,target,id){
  if(!r||r.type!==TYPE||r.transactionId!==id||!objectId(id)||!sameScope(r.scope,scope)||!sameTargetPin(r.target,target)||
     !['prepared','applied','rolled-back','rejected'].includes(r.status)||!objectId(r.sourceSnapshotId)||!HEX(r.sourceDigest)||!HEX(r.workflowReviewDigest)||
     !HEX(r.beforeDigest)||!HEX(r.afterDigest)||!validDelta(r.changes)||!r.changes.length||r.reviewDigest!==reviewHash(r))fail('KC_SHARED_JOURNAL_INVALID')
}
function validateJournal(j,target){
  if(!j||j.type!==TYPE||!sameTargetPin(j.target,target)||!objectId(j.transactionId)||!j.scope||
     !identifier(j.scope.principal)||!identifier(j.scope.project)||!identifier(j.reviewer)||j.reviewer!==j.scope.principal||
     !HEX(j.reviewDigest)||!HEX(j.beforeDigest)||!HEX(j.afterDigest)||!validDelta(j.changes)||!j.changes.length||
     j.changes.some(x=>!isFileMode(x.beforeMode)||!isFileMode(x.afterMode)||(x.directory===true?x.temporary!==null:!/^\.pair-kc-writeback-tmp_[a-f0-9]{32}$/.test(x.temporary))))fail('KC_SHARED_JOURNAL_INVALID')
  return j
}
async function verifyCurrentSource(r,callback,opts){
  if(typeof callback!=='function')fail('KC_SHARE_SOURCE_AUTHORITY_REQUIRED')
  await ensureAuthorized(opts)
  const verified=await callback({...proofProps(r),signal:opts.signal})
  if(!verified||verified.sourceSnapshotId!==r.sourceSnapshotId||verified.sourceDigest!==r.sourceDigest||!sameScope(verified.scope,r.scope)||
     verified.reviewDigest!==r.workflowReviewDigest||verified.destinationBeforeDigest!==r.beforeDigest||verified.destinationAfterDigest!==r.afterDigest||
     !Array.isArray(verified.sourceRoots)||!verified.sourceRoots.length||typeof verified.candidateRoot!=='string')fail('KC_SHARE_SOURCE_CHANGED')
  const sourceRoots=[]
  for(const p of verified.sourceRoots){const current=await checkedPin(p);separate(current.path,r.target.path);sourceRoots.push(current)}
  const candidate=await canonicalDir(verified.candidateRoot)
  separate(candidate.path,r.target.path)
  if(canonicalDigest(await readCanonicalTree(candidate.path,opts))!==r.afterDigest)fail('KC_SHARE_SOURCE_CHANGED')
  await ensureAuthorized(opts)
  return {candidate,sourceRoots}
}
async function exclusive(r,{reviewer,confirmExclusiveWindow,choice},opts){
  if(typeof confirmExclusiveWindow!=='function')fail('KC_SHARE_EXCLUSIVE_WINDOW_REQUIRED')
  await ensureAuthorized(opts)
  const answer=await confirmExclusiveWindow({...proofProps(r),reviewer,choice,signal:opts.signal})
  // Host verifies an explicit still-current user-exclusive operation and no
  // other known PAIR writer of this actual directory. No HTTP self-assertion.
  if(!answer||answer.exclusive!==true||answer.noOtherKnownWriter!==true||!Array.isArray(answer.targetIdentity)||answer.targetIdentity.join(':')!==r.target.identity.join(':'))fail('KC_SHARE_EXCLUSIVE_WINDOW_REQUIRED')
  await ensureAuthorized(opts)
}
async function human(r,{reviewer,authorizeHuman,confirmExclusiveWindow,choice},opts){
  if(reviewer!==r.scope.principal||typeof authorizeHuman!=='function')fail('HUMAN_APPROVAL_REQUIRED')
  const receipt={...proofProps(r),reviewer,choice,signal:opts.signal}
  await ensureAuthorized(opts)
  if(await authorizeHuman(receipt)!==true)fail('HUMAN_APPROVAL_REQUIRED')
  await exclusive(r,{reviewer,confirmExclusiveWindow,choice},opts)
}
export async function createSharedKcWriteback({transactionRoot,runtime,windowsRetained=null}={}){
  if(windowsRetained!==null&&!isWindowsRetainedCoordinator(windowsRetained))fail('KC_BOUND_OPERATION_UNQUALIFIED')
  if(!runtime||typeof runtime.python!=='string'||!isAbsolute(runtime.python))fail('TRUSTED_RUNTIME_REQUIRED')
  const root=await canonicalDir(transactionRoot)
  if(root.path===homedir()||dirname(root.path)===root.path)fail('KC_SHARE_TRANSACTION_ROOT_REQUIRED')
  const targets=await directory(join(root.path,'targets'),{create:true})
  async function context(targetPin){
    await confirmDir(root);await confirmDir(targets)
    const target=await checkedTargetPin(targetPin);separate(root.path,target.path)
    const key='target_'+sha256(jsonBytes(target.identity)),dir=await directory(join(targets.path,key),{create:true})
    const transactions=await directory(join(dir.path,'transactions'),{create:true})
    return {target,dir,transactions,active:join(dir.path,'active.json'),lock:join(dir.path,'write-lock')}
  }
  async function active(ctx){
    const value=await maybeRecord(ctx.active)
    return value===null?null:validateJournal(value,ctx.target)
  }
  async function lock(ctx,opts,fn){
    await ensureAuthorized(opts);await confirmDir(ctx.dir);await confirmDir(ctx.transactions)
    let lockPin
    try{lockPin=await createDir(ctx.lock)}catch{fail('KC_SHARED_TARGET_BUSY')}
    let result,error
    try{result=await fn()}catch(e){error=e}
    try{await confirmDir(lockPin);await fs.rmdir(ctx.lock);await syncDir(ctx.dir.path)}
    catch(e){if(result&&typeof result==='object')return {...result,warnings:[...(result.warnings??[]),'KC_SHARED_LOCK_RELEASE_REQUIRED']};if(!error)fail('KC_SHARED_LOCK_RELEASE_REQUIRED')}
    if(error)safeCode(error)
    return result
  }
  async function privateScratch(ctx,opts,fn){
    await ensureAuthorized(opts)
    const temp=await createDir(join(ctx.dir.path,uuid('scratch')))
    if(windowsRetained)await windowsRetained.checkRoot(temp.path,opts)
    let output,error
    try{output=await fn(temp.path)}catch(e){error=e}
    try{await confirmDir(temp);await fs.rm(temp.path,{recursive:true,force:true})}catch(e){if(!error)throw e}
    if(error)throw error
    return output
  }
  async function captureLive(ctx,opts,fn){
    return privateScratch(ctx,opts,async job=>{
      const copy=join(job,'capture');await createDir(copy)
      const privateOpts=windowsRetained?await windowsRetained.privateOptions(job,opts):{}
      const tree=await captureCanonicalDirectory(runtime,ctx.target,copy,{...opts,...privateOpts,copyJobRoot:job},process.platform==='win32'?'share-input':undefined)
      return fn(tree)
    })
  }
  async function verifiedLive(ctx,digest,opts){
    return captureLive(ctx,opts,tree=>{
      if(canonicalDigest(tree)!==digest)fail('KC_SHARED_TARGET_CHANGED')
      return new Map(tree.files.map(f=>[f.path,f.externalMode]))
    })
  }
  async function readRecord(ctx,scope,id,opts){
    if(!objectId(id))fail('KC_SHARED_TRANSACTION_REQUIRED')
    const tx=await checkedChildren(ctx.transactions,id),path=join(tx,'record.json')
    let r=windowsRetained?await windowsRetained.readRecord(tx,'record.json',opts):await maybeRecord(path)
    validatePrepared(r,scope,ctx.target,id)
    if(windowsRetained){
      const result=await windowsRetained.readRecord(ctx.dir.path,windowsRetained.resultName(id),opts)
      const rejected=await windowsRetained.readRecord(tx,'record-rejected.json',opts)
      if(result&&rejected)fail('KC_SHARED_JOURNAL_INVALID')
      if(result){
        const o=result.outcome
        if(result.kind!=='kc-native-observed-result/v1'||!HEX(result.intentSha256)||o?.kind!=='shared-result'||
           o.transactionId!==id||o.reviewDigest!==r.reviewDigest||!['complete','rollback'].includes(o.choice)||
           o.digest!==(o.choice==='complete'?r.afterDigest:r.beforeDigest))fail('KC_SHARED_JOURNAL_INVALID')
        r={...r,status:o.choice==='complete'?'applied':'rolled-back'}
      }else if(rejected){
        if(rejected.kind!=='kc-native-shared-rejected/v1'||rejected.reviewDigest!==r.reviewDigest)fail('KC_SHARED_JOURNAL_INVALID')
        r={...r,status:'rejected'}
      }
    }
    const beforeRoot=join(tx,'before'),afterRoot=join(tx,'after')
    const privateOpts=windowsRetained?await windowsRetained.privateOptions(tx,opts):{}
    const before=await readCanonicalTree(beforeRoot,{...opts,...privateOpts}),after=await readCanonicalTree(afterRoot,{...opts,...privateOpts})
    if(canonicalDigest(before)!==r.beforeDigest||canonicalDigest(after)!==r.afterDigest||deltaHash(shareDelta(before,after))!==deltaHash(r.changes))fail('KC_SHARED_JOURNAL_INVALID')
    await unchangedRaw(before,after,{opts})
    return {tx,path,r,beforeRoot,afterRoot,before,after}
  }
  async function verifyRetained(ctx,record,j,transaction,choice,resolved,opts,{pending=false}={}){
    const prepared=await transaction.prepared()
    if(prepared)await transaction.observe(choice,resolved)
    return captureLive(ctx,opts,tree=>{
      if(!prepared){
        if(canonicalDigest(tree)!==j.beforeDigest)fail('KC_WRITEBACK_STAGE_OWNERSHIP_UNCONFIRMED')
        return tree
      }
      const seen=observeWindowsRetainedWriteback(tree,record.before,record.after,j.changes,j.windowsPlan,{resolved})
      if(!pending&&(seen.pendingGaps.length||canonicalDigest(seen.live)!==(choice==='complete'?j.afterDigest:j.beforeDigest)))fail('KC_SHARED_TARGET_CHANGED')
      return seen.live
    })
  }
  async function finishRetained(ctx,record,j,transaction,choice,reviewer,opts){
    const outcome={kind:'shared-result',choice,transactionId:j.transactionId,reviewDigest:j.reviewDigest,digest:choice==='complete'?j.afterDigest:j.beforeDigest}
    const prior=await transaction.result()
    await verifyRetained(ctx,record,j,transaction,choice,!!prior,opts)
    const warnings=['COMMIT_DURABILITY_UNCONFIRMED']
    let written
    try{
      const publish=async()=>{written=await transaction.recordResult(outcome)}
      if(prior)await publish()
      else if(opts.commitBoundary)await opts.commitBoundary(publish)
      else await publish()
      if(!written)fail('KC_SHARED_WRITEBACK_RECOVERY_REQUIRED')
    }catch(error){if(!written)throw error;warnings.push('COMMIT_BOUNDARY_RECEIPT_WARNING')}
    // The same existing shared transaction has an observed immutable outcome;
    // source CURRENT is not modified. Cleanup failure leaves this record and
    // exact active intent for normal explicit re-open/recovery.
    try{
      await transaction.cleanup(outcome)
      await verifiedLive(ctx,outcome.digest,opts)
      await transaction.clear(outcome)
    }catch{warnings.push('KC_SHARED_JOURNAL_CLEANUP_REQUIRED')}
    const status=choice==='complete'?'applied':'rolled-back'
    return {...metadata({...record.r,status,reviewer}),published:status==='applied',committed:status==='applied',rolledBack:status==='rolled-back',warnings}
  }
  async function durableWrite(path,value,opts={}){
    const receipt=await atomicWrite(path,jsonBytes(value),{beforeRename:async()=>ensureAuthorized(opts),...(opts.commitBoundary?{commitBoundary:opts.commitBoundary}:{})})
    if(receipt.warnings.includes('COMMIT_DURABILITY_UNCONFIRMED'))fail('KC_SHARED_WRITEBACK_RECOVERY_REQUIRED')
    return receipt
  }
  async function finish(ctx,record,status,reviewer,opts){
    const r={...record.r,status,reviewer,resolvedAt:new Date().toISOString()}
    const written=await durableWrite(record.path,r,opts)
    const warnings=[...written.warnings]
    try{await fs.unlink(ctx.active);await syncDir(ctx.dir.path)}catch{warnings.push('KC_SHARED_JOURNAL_CLEANUP_REQUIRED')}
    return {...metadata(r),published:status==='applied',committed:status==='applied',rolledBack:status==='rolled-back',warnings}
  }
  // Do not leave an incomplete legacy POSIX active/record on a Windows
  // profile merely because its currently unqualified writer cannot finish.
  // Future native support must be independently admitted; no caller flag.
  function requireExistingWriter(){
    if(process.platform==='win32'&&!windowsRetained)fail('KC_SHARE_EXISTING_UPDATE_UNQUALIFIED')
  }
  async function prepare(input){
    requireExistingWriter()
    const {targetPin,candidateRoot,expectedBeforeDigest,expectedAfterDigest,workflowReviewDigest,sourceSnapshotId,sourceDigest}=input
    const opts={signal:input.signal,guard:input.guard}
    if(typeof opts.guard!=='function'||!HEX(expectedBeforeDigest)||!HEX(expectedAfterDigest)||!HEX(workflowReviewDigest)||!HEX(sourceDigest)||!objectId(sourceSnapshotId))fail('KC_SHARE_SCOPE_REQUIRED')
    const scope=scopeOf(input.scope),ctx=await context(targetPin)
    return lock(ctx,opts,async()=>{
      if(await active(ctx))fail('KC_SHARED_WRITEBACK_RECOVERY_REQUIRED')
      const transactionId=uuid('share')
      const preliminary={type:TYPE,transactionId,scope,target:ctx.target,sourceSnapshotId,sourceDigest,workflowReviewDigest,beforeDigest:expectedBeforeDigest,afterDigest:expectedAfterDigest,changes:[],status:'prepared'}
      // The callback is a trusted live original-sanitizer verifier and must
      // independently recheck current source owner, snapshot and physical roots.
      const verified=await verifyCurrentSource({...preliminary,reviewDigest:reviewHash(preliminary)},input.verifyOriginalCandidate,opts)
      if(!samePin(verified.candidate,await canonicalDir(candidateRoot)))fail('KC_SHARE_SOURCE_CHANGED')
      const tx=await createDir(join(ctx.transactions.path,transactionId)),beforeRoot=join(tx.path,'before'),afterRoot=join(tx.path,'after')
      await createDir(beforeRoot);await createDir(afterRoot)
      if(windowsRetained){
        await windowsRetained.checkRoot(tx.path,opts)
        await windowsRetained.checkRoot(beforeRoot,opts);await windowsRetained.checkRoot(afterRoot,opts)
      }
      const privateOpts=windowsRetained?await windowsRetained.privateOptions(tx.path,opts):{}
      const before=await captureCanonicalDirectory(runtime,ctx.target,beforeRoot,{...opts,...privateOpts,copyJobRoot:tx.path},process.platform==='win32'?'share-input':undefined)
      if(canonicalDigest(before)!==expectedBeforeDigest)fail('KC_SHARED_TARGET_CHANGED')
      const candidatePrivacy=windowsRetained?await windowsRetained.privateOptions(verified.candidate.path,opts):{}
      const originalCandidate=await readCanonicalTree(verified.candidate.path,{...opts,...candidatePrivacy})
      await writeCanonicalTree(afterRoot,originalCandidate,{...opts,...privateOpts})
      const after=await readCanonicalTree(afterRoot,{...opts,...privateOpts})
      if(canonicalDigest(after)!==expectedAfterDigest)fail('KC_SHARE_SOURCE_CHANGED')
      await unchangedRaw(before,after,{opts})
      const changes=shareDelta(before,after)
      if(!changes.length){
        // This directory was exclusively created by this operation, has no
        // active journal/approved data, and is only a no-op private copy.
        await confirmDir(tx);await fs.rm(tx.path,{recursive:true,force:true})
        return {unchanged:true,status:'unchanged',published:false,committed:false,existingRootUpdate:true,sourceSnapshotId,sourceDigest,workflowReviewDigest,beforeDigest:expectedBeforeDigest,afterDigest:expectedAfterDigest,changeCount:0}
      }
      const r={...preliminary,changes,createdAt:new Date().toISOString()}
      r.reviewDigest=reviewHash(r)
      await ensureAuthorized(opts)
      if(windowsRetained)await windowsRetained.publishRecord(tx.path,'record.json',r,opts)
      else{await exclusiveWrite(join(tx.path,'record.json'),jsonBytes(r));await syncDir(tx.path);await syncDir(ctx.transactions.path)}
      return {...metadata(r),published:false,committed:false,changes:r.changes.slice(0,128),changesComplete:r.changes.length<=128}
    })
  }
  async function approve(input){
    requireExistingWriter()
    const opts={signal:input.signal,guard:input.guard,commitBoundary:input.commitBoundary}
    if(typeof opts.guard!=='function')fail('KC_SHARE_SCOPE_REQUIRED')
    const scope=scopeOf(input.scope),ctx=await context(input.targetPin)
    return lock(ctx,opts,async()=>{
      if(await active(ctx))fail('KC_SHARED_WRITEBACK_RECOVERY_REQUIRED')
      const record=await readRecord(ctx,scope,input.transactionId,opts),r=record.r
      if(r.status!=='prepared'||input.expectedReviewDigest!==r.reviewDigest)fail('APPROVAL_STALE')
      await verifyCurrentSource(r,input.verifyOriginalCandidate,opts)
      await human(r,{...input,choice:'apply'},opts)
      // Approval may have waited while user read the diff. Recheck the actual
      // selected source owner/current snapshot/candidate again under lock.
      await verifyCurrentSource(r,input.verifyOriginalCandidate,opts)
      const modes=await verifiedLive(ctx,r.beforeDigest,opts)
      // Target verification can itself be a large local scan. Confirm source
      // authority and known writer status at the actual journal boundary.
      await verifyCurrentSource(r,input.verifyOriginalCandidate,opts)
      await exclusive(r,{...input,choice:'apply'},opts)
      const native=process.platform==='win32'
      const changes=r.changes.map(x=>({...x,temporary:x.directory?null:'.pair-kc-writeback-'+uuid('tmp'),beforeMode:native||x.directory||x.beforeSha===null?null:modes.get(x.path)??0o600,afterMode:native||x.directory||x.afterSha===null?null:modes.get(x.path)??0o600}))
      const windowsPlan=process.platform==='win32'?planWindowsRetainedWriteback(changes,record.before,record.after):null
      const journal={type:TYPE,target:ctx.target,transactionId:r.transactionId,scope,reviewDigest:r.reviewDigest,beforeDigest:r.beforeDigest,afterDigest:r.afterDigest,changes,...(windowsPlan?{windowsPlan}:{}),reviewer:input.reviewer,createdAt:new Date().toISOString()}
      await ensureAuthorized(opts)
      if(windowsPlan){
        const transaction=await windowsRetained.open({journalRoot:ctx.dir.path,journal,afterRoot:record.afterRoot},opts)
        await transaction.publishIntent()
        await verifyRetained(ctx,record,journal,transaction,'complete',false,opts,{pending:true})
        await transaction.apply('complete')
        await verifyRetained(ctx,record,journal,transaction,'complete',false,opts)
        await verifyCurrentSource(r,input.verifyOriginalCandidate,opts)
        return finishRetained(ctx,record,journal,transaction,'complete',input.reviewer,opts)
      }
      let jr
      try{jr=await atomicWrite(ctx.active,jsonBytes(journal),{beforeRename:async()=>{await ensureAuthorized(opts);if(await active(ctx))fail('KC_SHARED_WRITEBACK_RECOVERY_REQUIRED')}})}
      catch(e){if(e instanceof CoreFault)throw e;fail('KC_SHARED_JOURNAL_PUBLICATION_FAILED')}
      if(jr.warnings.includes('COMMIT_DURABILITY_UNCONFIRMED'))fail('KC_SHARED_JOURNAL_DURABILITY_UNCONFIRMED')
      const applied=await applyReviewedCorrection(runtime,{binding:ctx.target,targetRoot:record.afterRoot,changes},opts)
      if(!applied?.ok)fail('KC_SHARED_WRITEBACK_RECOVERY_REQUIRED')
      await verifiedLive(ctx,r.afterDigest,opts)
      await verifyCurrentSource(r,input.verifyOriginalCandidate,opts)
      return finish(ctx,record,'applied',input.reviewer,opts)
    })
  }
  async function reject(input){
    const opts={signal:input.signal,guard:input.guard}
    if(typeof opts.guard!=='function')fail('KC_SHARE_SCOPE_REQUIRED')
    const scope=scopeOf(input.scope),ctx=await context(input.targetPin)
    return lock(ctx,opts,async()=>{
      if(await active(ctx))fail('KC_SHARED_WRITEBACK_RECOVERY_REQUIRED')
      const record=await readRecord(ctx,scope,input.transactionId,opts),r=record.r
      if(input.expectedReviewDigest!==r.reviewDigest||r.status!=='prepared')fail('APPROVAL_STALE')
      const next={...r,status:'rejected',resolvedAt:new Date().toISOString()}
      const receipt=windowsRetained?await windowsRetained.publishRecord(record.tx,'record-rejected.json',{kind:'kc-native-shared-rejected/v1',reviewDigest:r.reviewDigest},opts):await durableWrite(record.path,next,opts)
      return {...metadata(next),rejected:true,published:false,committed:false,warnings:receipt.warnings}
    })
  }
  async function recover(input){
    requireExistingWriter()
    const opts={signal:input.signal,guard:input.guard,commitBoundary:input.commitBoundary}
    if(typeof opts.guard!=='function'||!['complete','rollback'].includes(input.choice))fail('HUMAN_APPROVAL_REQUIRED')
    const scope=scopeOf(input.scope),ctx=await context(input.targetPin)
    return lock(ctx,opts,async()=>{
      const j=await active(ctx)
      if(!j||!sameScope(j.scope,scope)||input.expectedReviewDigest!==j.reviewDigest)fail('KC_SHARED_RECOVERY_REQUIRED')
      const record=await readRecord(ctx,scope,j.transactionId,opts),r=record.r
      if(j.reviewDigest!==r.reviewDigest||j.beforeDigest!==r.beforeDigest||j.afterDigest!==r.afterDigest||
         deltaHash(j.changes.map(({temporary,beforeMode,afterMode,...x})=>x))!==deltaHash(r.changes))fail('KC_SHARED_JOURNAL_INVALID')
      await human(r,{...input,choice:input.choice},opts)
      if((process.platform==='win32')!==!!j.windowsPlan)fail('KC_SHARE_EXISTING_UPDATE_UNQUALIFIED')
      if(j.windowsPlan){
        validateWindowsRetainedWriteback(j.windowsPlan,j.changes,record.before,record.after)
        const transaction=await windowsRetained.open({journalRoot:ctx.dir.path,journal:j,afterRoot:record.afterRoot},opts)
        const prior=await transaction.result()
        if(prior&&prior.outcome?.choice!==input.choice)fail('KC_SHARED_ALREADY_RESOLVED')
        if(!prior&&r.status!=='prepared')fail('KC_SHARED_JOURNAL_INVALID')
        await verifyRetained(ctx,record,j,transaction,input.choice,!!prior,opts,{pending:!prior})
        await exclusive(r,input,opts)
        if(!prior&&(input.choice==='complete'||await transaction.prepared()))await transaction.apply(input.choice)
        await verifyRetained(ctx,record,j,transaction,input.choice,!!prior,opts)
        return {...await finishRetained(ctx,record,j,transaction,input.choice,input.reviewer,opts),recovered:true,...(prior?{alreadyResolved:true}:{})}
      }
      if(r.status==='applied'||r.status==='rolled-back'){
        if(r.status==='applied'&&input.choice!=='complete'||r.status==='rolled-back'&&input.choice!=='rollback')fail('KC_SHARED_ALREADY_RESOLVED')
        await verifiedLive(ctx,r.status==='applied'?r.afterDigest:r.beforeDigest,opts)
        const warnings=[]
        try{await fs.unlink(ctx.active);await syncDir(ctx.dir.path)}catch{warnings.push('KC_SHARED_JOURNAL_CLEANUP_REQUIRED')}
        return {...metadata(r),published:r.status==='applied',committed:r.status==='applied',recovered:true,alreadyResolved:true,warnings}
      }
      if(r.status!=='prepared')fail('KC_SHARED_JOURNAL_INVALID')
      await captureLive(ctx,opts,tree=>assertWritebackMixed(tree,record.before,record.after,j.changes))
      await exclusive(r,input,opts)
      const changes=input.choice==='complete'?j.changes:inverseWritebackChanges(j.changes)
      const completed=input.choice==='complete',applied=await applyReviewedCorrection(runtime,{binding:ctx.target,targetRoot:completed?record.afterRoot:record.beforeRoot,alternateTargetRoot:completed?record.beforeRoot:record.afterRoot,changes,resume:true},opts)
      if(!applied?.ok)fail('KC_SHARED_WRITEBACK_RECOVERY_REQUIRED')
      await verifiedLive(ctx,completed?r.afterDigest:r.beforeDigest,opts)
      return {...await finish(ctx,record,completed?'applied':'rolled-back',input.reviewer,opts),recovered:true}
    })
  }
  async function status(input){
    const opts={signal:input.signal,guard:input.guard}
    if(typeof opts.guard!=='function')fail('KC_SHARE_SCOPE_REQUIRED')
    const scope=scopeOf(input.scope),ctx=await context(input.targetPin)
    await ensureAuthorized(opts)
    let journal,invalid=false,locked=false
    try{journal=await active(ctx)}catch(e){if(e?.code==='KC_SHARED_JOURNAL_INVALID')invalid=true;else throw e}
    try{await canonicalDir(ctx.lock);locked=true}catch(e){try{await fs.lstat(ctx.lock);locked=true}catch{}}
    if(journal&&!sameScope(journal.scope,scope))return {pending:true,scopeAuthorized:false,locked,requiresExplicitRecovery:true}
    return {pending:!!journal||invalid,invalid,locked,requiresExplicitRecovery:!!journal||invalid,requiresExplicitOfflineRecovery:locked||invalid,...(journal?{transactionId:journal.transactionId,reviewDigest:journal.reviewDigest,beforeDigest:journal.beforeDigest,afterDigest:journal.afterDigest}:{})}
  }
  async function recoverLock(input){
    const opts={signal:input.signal,guard:input.guard}
    if(typeof opts.guard!=='function'||typeof input.confirmAllWritersStopped!=='function')fail('KC_SHARE_EXCLUSIVE_WINDOW_REQUIRED')
    const scope=scopeOf(input.scope),ctx=await context(input.targetPin),j=await active(ctx)
    if(input.reviewer!==scope.principal||j&&!sameScope(j.scope,scope))fail('HUMAN_APPROVAL_REQUIRED')
    let pin
    try{pin=await canonicalDir(ctx.lock)}catch{fail('KC_SHARED_LOCK_NOT_PRESENT')}
    await ensureAuthorized(opts)
    if(await input.confirmAllWritersStopped({targetIdentity:ctx.target.identity,scope,signal:opts.signal})!==true)fail('KC_SHARE_EXCLUSIVE_WINDOW_REQUIRED')
    await ensureAuthorized(opts);await confirmDir(pin)
    if((await fs.readdir(pin.path)).length)fail('KC_SHARED_LOCK_NOT_EMPTY')
    await fs.rmdir(ctx.lock);await syncDir(ctx.dir.path)
    return {recovered:true,pending:!!j}
  }
  return {prepare,approve,reject,recover,status,recoverLock}
}
