// Native owner-only original share candidates. Copy and explicitly selected
// existing-directory update use separate reviewed publication boundaries.
import * as fs from 'node:fs/promises'
import { constants } from 'node:fs'
import { basename, dirname, join, relative, isAbsolute, sep } from 'node:path'
import { homedir } from 'node:os'
import { createHash } from 'node:crypto'
import { canonicalDir, confirmDir, ensureAuthorized, fail, identifier, jsonBytes, sha256, uuid } from '../core/common.mjs'
import { canonicalDigest, readCanonicalTree, captureCanonicalDirectory, exportCanonicalDirectory } from '../core/kc-parity-vault.mjs'
import { auditLocalPatternWorkflow, prepareLocalPatternWorkflow } from './kc-local-workflows.mjs'
import { createSharedKcWriteback } from '../core/kc-shared-writeback.mjs'

const MODE='new-local-exchange-copy'
const DIRECT='existing-local-shared-root'
const checkedOwner=x=>{if(!x||!identifier(x.principal)||!identifier(x.project))fail('KC_SHARE_SCOPE_REQUIRED');return {principal:x.principal,project:x.project}}
const sameOwner=(a,b)=>a?.principal===b?.principal&&a?.project===b?.project
const inside=(a,b)=>{const d=relative(a,b);return d===''||(!isAbsolute(d)&&d!=='..'&&!d.startsWith('..'+sep))}
const separated=(a,b)=>{if(inside(a,b)||inside(b,a))fail('KC_SHARE_DIRECTORY_OVERLAP')}
const checkedName=name=>{
  if(typeof name!=='string'||!name||name.startsWith('.')||name.endsWith('.')||name.endsWith(' ')||
     /[\\/\x00-\x1f<>:"|?*]/.test(name)||/^(?:CON|PRN|AUX|NUL|COM[1-9]|LPT[1-9])(?:\.|$)/i.test(name))fail('KC_SHARE_OUTPUT_NAME_INVALID')
  return name
}
const checkedScope=x=>{if(typeof x!=='string'||!x)fail('KC_SHARE_SCOPE_REQUIRED');return x}
async function checkedPin(pin,selectionKey){
  if(!pin||typeof pin.path!=='string'||!Array.isArray(pin.identity)||pin.identity.length!==2||
     !pin.identity.every(x=>typeof x==='string'))fail('KC_SHARE_DIRECTORY_GRANT_REQUIRED')
  const physical=await canonicalDir(pin.path)
  if(physical.path===homedir()||dirname(physical.path)===physical.path||physical.identity.join(':')!==pin.identity.join(':'))
    fail('KC_SHARE_DIRECTORY_GRANT_REQUIRED')
  if(process.platform==='win32'&&selectionKey!==undefined){
    if(!['kcShareInputSelection','kcShareOutputSelection'].includes(selectionKey)||!pin[selectionKey]?.windows?.base)fail('KC_SHARE_DIRECTORY_GRANT_REQUIRED')
    return {...physical,[selectionKey]:structuredClone(pin[selectionKey])}
  }
  return physical
}
async function absent(path){
  try{await fs.lstat(path)}catch(e){if(e.code==='ENOENT')return;throw e}
  fail('KC_SHARE_OUTPUT_EXISTS')
}
const bounded=(offset,limit,max)=>{if(!Number.isSafeInteger(offset)||offset<0||!Number.isSafeInteger(limit)||limit<1||limit>max)fail('KC_REVIEW_PAGE_INVALID')}
function fileRows(tree,changed){
  const changedPaths=new Set(changed.filter(x=>!x.directory).map(x=>x.path))
  return [
    ...tree.files.map(f=>({path:f.path,kind:'file',bytes:f.size,sha256:f.sha,origin:changedPaths.has(f.path)?'changed-by-original-share':'retained-from-selected-shared-directory'})),
    ...tree.directories.map(path=>({path:path+'/',kind:'directory',origin:changed.some(x=>x.directory&&x.path===path+'/')?'added-by-original-share':'retained-from-selected-shared-directory'}))
  ].sort((a,b)=>a.path.localeCompare(b.path))
}
function same(a,b){return a.dev===b.dev&&a.ino===b.ino&&a.nlink===1n&&b.nlink===1n&&a.size===b.size&&a.ctimeNs===b.ctimeNs&&a.mtimeNs===b.mtimeNs&&a.isFile()&&b.isFile()}
// A bounded byte page of one exact reviewed output file. Scan to verify its
// full SHA; never trust an arbitrary client path or a changed/symlinked entry.
async function outputBytes(file,check,offset,maxBytes){
  bounded(offset,maxBytes,64*1024);if(offset>file.size)fail('KC_REVIEW_PAGE_INVALID')
  await check();await confirmDir(file.sourceParent)
  let fd
  try{
    const old=await fs.lstat(file.sourcePath,{bigint:true})
    if(!old.isFile()||old.isSymbolicLink()||old.nlink!==1n||old.size!==BigInt(file.size))fail('KC_FILE_CHANGED')
    fd=await fs.open(file.sourcePath,constants.O_RDONLY|(constants.O_NOFOLLOW||0))
    if(!same(old,await fd.stat({bigint:true})))fail('KC_FILE_CHANGED')
    const hash=createHash('sha256'),buffer=Buffer.alloc(1024*1024),pages=[]
    let cursor=0;const end=Math.min(file.size,offset+maxBytes)
    for(;;){
      await check()
      const r=await fd.read(buffer,0,buffer.length,null);if(!r.bytesRead)break
      const data=buffer.subarray(0,r.bytesRead);hash.update(data)
      const left=Math.max(offset,cursor),right=Math.min(end,cursor+r.bytesRead)
      if(left<right)pages.push(Buffer.from(data.subarray(left-cursor,right-cursor)))
      cursor+=r.bytesRead
    }
    if(cursor!==file.size||hash.digest('hex')!==file.sha||!same(old,await fd.stat({bigint:true}))||!same(old,await fs.lstat(file.sourcePath,{bigint:true})))fail('KC_FILE_CHANGED')
    await confirmDir(file.sourceParent);await check()
    const bytes=Buffer.concat(pages)
    return {offset,nextOffset:end<file.size?end:null,totalBytes:file.size,sha256:file.sha,encoding:'base64',data:bytes.toString('base64')}
  }finally{await fd?.close()}
}
function attachAbort(signal,fn){
  if(!signal)return ()=>{}
  signal.addEventListener('abort',fn,{once:true});if(signal.aborted)fn()
  return ()=>signal.removeEventListener('abort',fn)
}
async function waitApproval(callback,receipt,signal){
  await ensureAuthorized({signal})
  let detach=()=>{}
  const aborted=new Promise((_,reject)=>{detach=attachAbort(signal,()=>reject(Object.assign(new Error('OPERATION_CANCELLED'),{code:'OPERATION_CANCELLED'})))})
  try{return await Promise.race([Promise.resolve().then(()=>callback({...receipt,signal})),aborted])}finally{detach()}
}
function render(row){
  // No vault path or private stage is returned as a command. The current
  // authorized human sees the selected folder names and intended output path.
  const w=row.workflow
  return structuredClone({
    candidateId:row.id,status:row.status,mode:MODE,published:false,existingRootUpdateAvailable:false,
    sourceSnapshotId:row.snapshotId,sourceDigest:w.sourceDigest,
    sharedDirectoryLabel:basename(row.shared.path),sharedSnapshotDigest:row.sharedDigest,
    outputDirectoryPath:row.destination.path,outputName:row.newName,
    outputSnapshotDigest:row.outputDigest,inventorySha256:row.inventorySha,reviewDigest:row.reviewDigest,
    outputFileCount:row.tree.files.length,outputDirectoryCount:row.tree.directories.length,
    retainedFileCount:row.inventory.filter(f=>f.kind==='file'&&f.origin==='retained-from-selected-shared-directory').length,
    excluded:row.excluded,inventoryCount:row.inventory.length,
    inventory:row.inventory.slice(0,128),inventoryComplete:row.inventory.length<=128,
    changeCount:w.changeCount,changes:w.changes,changesComplete:w.changesComplete,
    plan:w.plan,planComplete:w.planComplete,applied:w.applied,appliedComplete:w.appliedComplete,planChanged:w.planChanged,
    copyIncludesExistingSharedData:true,onlyChangedPatternsSanitized:true,
    requiresWholeCopyConfirmation:true
  })
}
function renderExisting(row){
  const w=row.workflow
  return structuredClone({
    candidateId:row.id,transactionId:row.direct.transactionId,status:row.status,mode:DIRECT,published:false,existingRootUpdateAvailable:true,existingRootUpdated:false,
    sourceSnapshotId:row.snapshotId,sourceDigest:w.sourceDigest,sharedDirectoryLabel:basename(row.shared.path),
    sharedSnapshotDigest:row.sharedDigest,beforeDigest:row.sharedDigest,afterDigest:row.outputDigest,
    outputDirectoryPath:row.shared.path,outputName:basename(row.shared.path),outputSnapshotDigest:row.outputDigest,
    reviewDigest:row.reviewDigest,inventorySha256:row.inventorySha,outputFileCount:row.tree.files.length,outputDirectoryCount:row.tree.directories.length,
    retainedFileCount:row.inventory.filter(f=>f.kind==='file'&&f.origin==='retained-from-selected-shared-directory').length,
    excluded:row.excluded,inventoryCount:row.inventory.length,inventory:row.inventory.slice(0,128),inventoryComplete:row.inventory.length<=128,
    changeCount:w.changeCount,changes:w.changes,changesComplete:w.changesComplete,plan:w.plan,planComplete:w.planComplete,
    applied:w.applied,appliedComplete:w.appliedComplete,planChanged:w.planChanged,
    copyIncludesExistingSharedData:false,onlyChangedPatternsSanitized:true,requiresWholeCopyConfirmation:false,requiresExclusiveWindow:true
  })
}
export function createKcShareCandidates({kcRoot,pythonPath,jobRoot,transactionRoot,signal:ownerSignal,windowsRetained=null}={}){
  const rows=new Map(),preparing=new Set(),cleanupJobs=new Set(),life=new AbortController()
  let closed=false
  let detachOwner=()=>{}
  detachOwner=attachAbort(ownerSignal,()=>{life.abort();void close().catch(()=>{})})
  const runtime={python:pythonPath,upstream:kcRoot}
  let directPromise
  function directService(){
    if(!transactionRoot)fail('KC_SHARE_EXISTING_UPDATE_UNQUALIFIED')
    return directPromise??=createSharedKcWriteback({transactionRoot,runtime,windowsRetained})
  }

  async function removal(row){
    if(row.removal)return row.removal
    row.removal=Promise.resolve().then(async()=>{
      rows.delete(row.id);row.controller.abort();row.detachTask?.()
      try{await row.workflow?.dispose()}finally{await confirmDir(row.workPin);await fs.rm(row.workPin.path,{recursive:true,force:true})}
    })
    cleanupJobs.add(row.removal);row.removal.then(()=>cleanupJobs.delete(row.removal),()=>cleanupJobs.delete(row.removal))
    return row.removal
  }
  async function close(){
    if(!closed){closed=true;life.abort();detachOwner()}
    await Promise.allSettled([...preparing])
    await Promise.all([...rows.values()].map(async row=>{await row.inFlight?.catch(()=>{});await removal(row)}))
    await Promise.all([...cleanupJobs])
  }
  async function audit({scope,taskSignal,signal,guard,vaultStageRoot}){
    checkedScope(scope)
    if(closed||!taskSignal||typeof guard!=='function')fail('KC_SHARE_SCOPE_REQUIRED')
    const combined=AbortSignal.any([life.signal,taskSignal,...(signal?[signal]:[])])
    return auditLocalPatternWorkflow({kcRoot,pythonPath,jobRoot,signal:combined,guard,vaultStageRoot})
  }
  async function prepareCandidate(input,existing=false){
    if(existing&&process.platform==='win32'&&!windowsRetained)fail('KC_SHARE_EXISTING_UPDATE_UNQUALIFIED')
    if(closed||!input.taskSignal||typeof input.guard!=='function'||typeof input.verifySourceCurrent!=='function')fail('KC_SHARE_SCOPE_REQUIRED')
    const scope=checkedScope(input.scope),snapshotId=input.sourceSnapshotId,newName=existing?null:checkedName(input.newName)
    const owner=existing?checkedOwner(input.ownerScope):null
    const operation={...input.operation},guard=input.guard,verifySourceCurrent=input.verifySourceCurrent
    if(!identifier(snapshotId)||operation.kind!=='share')fail('KC_SHARE_SOURCE_REQUIRED')
    const controller=new AbortController(),taskSignal=input.taskSignal
    const detachTask=attachAbort(AbortSignal.any([life.signal,taskSignal]),()=>controller.abort())
    const detachRequest=attachAbort(input.signal,()=>controller.abort())
    const opts={signal:controller.signal,guard}
    let row,workflow,workPin
    async function start(){
      await ensureAuthorized(opts)
      const [parent,vault,shared,destination]=await Promise.all([canonicalDir(jobRoot),canonicalDir(input.vaultStageRoot),checkedPin(input.sharedDirectoryPin,'kcShareInputSelection'),existing?null:checkedPin(input.destinationDirectoryPin,'kcShareOutputSelection')])
      for(const p of [shared,...(destination?[destination]:[])]){separated(parent.path,p.path);separated(vault.path,p.path)}
      if(existing){
        await directService()
        const txRoot=await canonicalDir(transactionRoot);separated(txRoot.path,shared.path);separated(txRoot.path,vault.path)
      }else{
        // Permit sibling creation under a common parent, but not inside the
        // existing shared root or any overlap with the source/output itself.
        if(inside(shared.path,destination.path))fail('KC_SHARE_DIRECTORY_OVERLAP')
        const outputPath=join(destination.path,newName);separated(outputPath,shared.path)
        await absent(outputPath)
      }
      await ensureAuthorized(opts)
      const id=uuid('share')
      workPin=await canonicalDir(await fs.mkdtemp(join(parent.path,'kc-share-')))
      await fs.chmod(workPin.path,0o700)
      const selectedShared=join(workPin.path,'selected-shared'),jobs=join(workPin.path,'jobs')
      await fs.mkdir(selectedShared,{mode:0o700});await fs.mkdir(jobs,{mode:0o700})
      const captured=await captureCanonicalDirectory(runtime,shared,selectedShared,{...opts,copyJobRoot:workPin.path},'share-input')
      const source=await readCanonicalTree(vault.path,opts),sourceDigest=canonicalDigest(source)
      const verifiedSource=async()=>{
        const result=await verifySourceCurrent({sourceSnapshotId:snapshotId,sourceDigest})
        if(!existing)return result===true?true:null
        if(!result||result.sourceSnapshotId!==snapshotId||result.sourceDigest!==sourceDigest||!sameOwner(result.scope,owner)||
          !Array.isArray(result.sourceRoots)||!result.sourceRoots.length)return null
        const roots=[]
        for(const p of result.sourceRoots){const pin=await checkedPin(p);separated(pin.path,shared.path);roots.push(pin)}
        if(!roots.some(p=>p.path===vault.path&&p.identity.join(':')===vault.identity.join(':')))return null
        await ensureAuthorized(opts)
        return roots
      }
      const verifySource=async()=>!!await verifiedSource()
      // Native owner must validate the actual current published snapshot, not
      // merely that this detached read-only projection still exists.
      if(!await verifySource())fail('KC_SHARE_SOURCE_CHANGED')
      workflow=await prepareLocalPatternWorkflow({kcRoot,pythonPath,jobRoot:jobs,signal:controller.signal,guard,
        vaultStageRoot:vault.path,sharedStageRoot:selectedShared,operation})
      if(workflow.sourceDigest!==sourceDigest||workflow.destinationBeforeDigest!==canonicalDigest(captured))fail('KC_FILE_CHANGED')
      const tree=await readCanonicalTree(workflow.candidateRoot,opts),outputDigest=canonicalDigest(tree)
      if(outputDigest!==workflow.destinationAfterDigest)fail('KC_FILE_CHANGED')
      const changed=[];let offset=0
      for(;;){const p=await workflow.readManifest({offset});changed.push(...p.rows);if(p.nextOffset===null)break;offset=p.nextOffset}
      const inventory=fileRows(tree,changed),inventorySha=sha256(jsonBytes(inventory)),sharedDigest=canonicalDigest(captured),excluded=captured.excluded
      let direct=null,verifyOriginalCandidate
      if(existing){
        verifyOriginalCandidate=async ()=>{
          const roots=await verifiedSource()
          if(!roots)fail('KC_SHARE_SOURCE_CHANGED')
          const verification=await workflow.verifyCandidate()
          await ensureAuthorized(opts)
          return {...verification,sourceSnapshotId:snapshotId,sourceDigest,scope:owner,sourceRoots:roots}
        }
        direct=await (await directService()).prepare({targetPin:shared,candidateRoot:workflow.candidateRoot,
          expectedBeforeDigest:sharedDigest,expectedAfterDigest:outputDigest,workflowReviewDigest:workflow.reviewDigest,sourceSnapshotId:snapshotId,sourceDigest,
          scope:owner,...opts,verifyOriginalCandidate})
        if(direct.unchanged){
          const result={mode:DIRECT,status:'unchanged',unchanged:true,published:false,existingRootUpdated:false,sourceSnapshotId:snapshotId,sourceDigest,
            beforeDigest:sharedDigest,afterDigest:outputDigest,plan:workflow.plan,planComplete:workflow.planComplete,applied:workflow.applied,appliedComplete:workflow.appliedComplete,planChanged:workflow.planChanged,changeCount:0}
          detachTask();await workflow.dispose();await confirmDir(workPin);await fs.rm(workPin.path,{recursive:true,force:true})
          return result
        }
      }
      const reviewDigest=existing?direct.reviewDigest:sha256(jsonBytes({mode:MODE,ownerScope:scope,sourceSnapshotId:snapshotId,sourceDigest,
        sharedPin:shared,sharedDigest,destinationPin:destination,newName,outputDigest,inventorySha,excluded,workflowReviewDigest:workflow.reviewDigest}))
      if(!await verifySource())fail('KC_SHARE_SOURCE_CHANGED')
      await ensureAuthorized(opts)
      row={id,scope,snapshotId,newName,shared,destination,workPin,workflow,tree,inventory,inventorySha,sharedDigest,outputDigest,reviewDigest,excluded,
        guard,verifySource,controller,detachTask,status:'review-required',direct,owner,verifyOriginalCandidate}
      rows.set(id,row)
      controller.signal.addEventListener('abort',()=>{if(row.status!=='exporting'&&row.status!=='approving')void removal(row).catch(()=>{})},{once:true})
      return existing?renderExisting(row):render(row)
    }
    const p=(async()=>{try{return await start()}catch(e){detachTask();controller.abort();try{await workflow?.dispose()}finally{if(workPin){await confirmDir(workPin);await fs.rm(workPin.path,{recursive:true,force:true})}}throw e}
      finally{detachRequest()}})()
    preparing.add(p)
    try{return await p}finally{preparing.delete(p)}
  }
  async function prepare(input){return prepareCandidate(input,false)}
  async function prepareExisting(input){return prepareCandidate(input,true)}
  async function authorized(input,states=['review-required'],checkSource=true){
    if(closed||typeof input.guard!=='function')fail('KC_SHARE_SCOPE_REQUIRED')
    const row=rows.get(input.candidateId)
    if(!row||row.scope!==input.scope||!states.includes(row.status))fail('KC_SHARE_CANDIDATE_UNAVAILABLE')
    const signal=AbortSignal.any([row.controller.signal,...(input.signal?[input.signal]:[])])
    const guard=async()=>await row.guard()===true&&await input.guard()===true
    await ensureAuthorized({signal,guard})
    if(checkSource&&!await row.verifySource())fail('KC_SHARE_SOURCE_CHANGED')
    await ensureAuthorized({signal,guard})
    return {row,signal,guard}
  }
  async function preview(input){const {row}=await authorized(input);return row.direct?renderExisting(row):render(row)}
  async function readInventory(input){
    const {row}=await authorized(input),offset=input.offset??0,limit=input.limit??128;bounded(offset,limit,128)
    if(offset>row.inventory.length)fail('KC_REVIEW_PAGE_INVALID')
    const items=structuredClone(row.inventory.slice(offset,offset+limit))
    return {items,nextOffset:offset+items.length<row.inventory.length?offset+items.length:null,total:row.inventory.length,
      reviewDigest:row.reviewDigest,inventorySha256:row.inventorySha}
  }
  async function readOutput(input){
    const {row,signal,guard}=await authorized(input)
    const file=row.tree.files.find(f=>f.path===input.path);if(!file)fail('KC_REVIEW_PAGE_INVALID')
    const data=await outputBytes(file,()=>ensureAuthorized({signal,guard}),input.offset??0,input.maxBytes??64*1024)
    if(!await row.verifySource())fail('KC_SHARE_SOURCE_CHANGED');await ensureAuthorized({signal,guard})
    return {...data,reviewDigest:row.reviewDigest}
  }
  async function readChange(input){
    const {row,signal,guard}=await authorized(input)
    const data=await row.workflow.readChange(input);if(!await row.verifySource())fail('KC_SHARE_SOURCE_CHANGED');await ensureAuthorized({signal,guard})
    return {...data,reviewDigest:row.reviewDigest}
  }
  async function readOriginalResult(input){
    const {row,signal,guard}=await authorized(input)
    const data=await row.workflow.readOriginalResult(input);if(!await row.verifySource())fail('KC_SHARE_SOURCE_CHANGED');await ensureAuthorized({signal,guard})
    return {...data,reviewDigest:row.reviewDigest}
  }
  async function readChanges(input){
    const {row,signal,guard}=await authorized(input)
    const data=await row.workflow.readManifest(input);if(!await row.verifySource())fail('KC_SHARE_SOURCE_CHANGED');await ensureAuthorized({signal,guard})
    return structuredClone({...data,reviewDigest:row.reviewDigest})
  }
  async function approve(input){
    const {row,signal,guard}=await authorized(input)
    if(row.direct||input.confirmedWholeCopy!==true||input.reviewDigest!==row.reviewDigest||typeof input.humanApproval!=='function')
      fail('KC_SHARE_HUMAN_APPROVAL_REQUIRED')
    // No asynchronous interval between the claim and state transition.
    if(row.status!=='review-required')fail('KC_SHARE_CANDIDATE_UNAVAILABLE')
    row.status='approving'
    let exporting=false,outcome
    const current=async()=>await guard()===true&&await row.verifySource()===true
    const operation=async()=>{
      try{
        if(await waitApproval(input.humanApproval,{mode:MODE,candidateId:row.id,reviewDigest:row.reviewDigest,sourceSnapshotId:row.snapshotId,
          sourceDigest:row.workflow.sourceDigest,sharedSnapshotDigest:row.sharedDigest,outputSnapshotDigest:row.outputDigest,
          inventorySha256:row.inventorySha,outputFileCount:row.tree.files.length,
          outputDirectoryPath:row.destination.path,outputName:row.newName,copyIncludesExistingSharedData:true,onlyChangedPatternsSanitized:true},signal)!==true)
          fail('KC_SHARE_HUMAN_APPROVAL_REQUIRED')
        await ensureAuthorized({signal,guard:current})
        await confirmDir(row.shared);await confirmDir(row.destination);await absent(join(row.destination.path,row.newName))
        const verification=await row.workflow.verifyCandidate()
        if(verification.destinationAfterDigest!==row.outputDigest)fail('KC_FILE_CHANGED')
        // Compare the actual originally selected shared directory again, not
        // the unchanged detached projection. Exclude only root .git exactly as
        // in the original capture; do not overwrite any checkout metadata.
        const fresh=await canonicalDir(await fs.mkdtemp(join(row.workPin.path,'recapture-')))
        try{
          const captured=await captureCanonicalDirectory(runtime,row.shared,fresh.path,{signal,guard:current,copyJobRoot:row.workPin.path},'share-input')
          if(canonicalDigest(captured)!==row.sharedDigest)fail('KC_SHARE_SHARED_CHANGED')
        }finally{await confirmDir(fresh);await fs.rm(fresh.path,{recursive:true,force:true})}
        await ensureAuthorized({signal,guard:current});await confirmDir(row.destination);await absent(join(row.destination.path,row.newName))
        row.status='exporting';exporting=true
        // Native task abort and current guard can cancel an ongoing copy. The
        // existing core helper uses the final incomplete marker as its actual
        // proof boundary. No repeat/cleanup of uncertain destination writes.
        const during=new AbortController(),detach=attachAbort(signal,()=>during.abort())
        let polling=false
        const timer=setInterval(async()=>{if(polling)return;polling=true;try{if(!await current())during.abort()}catch{during.abort()}finally{polling=false}},100)
        try{
          const result=await exportCanonicalDirectory(runtime,verification.candidateRoot,row.destination,row.newName,row.outputDigest,
            {signal:during.signal,guard:current,copyJobRoot:row.workPin.path},{selectionPurpose:'share-output'})
          if(result.scopeCurrent===false)return outcome={status:'published-new-local-copy',published:true,existingRootUpdated:false,scopeCurrent:false}
          return outcome={mode:MODE,candidateId:row.id,reviewDigest:row.reviewDigest,status:'published-new-local-copy',published:true,existingRootUpdated:false,
            outputName:row.newName,outputSnapshotDigest:row.outputDigest,fileCount:result.fileCount,directoryCount:result.directoryCount,scopeCurrent:result.scopeCurrent,
            ...(result.warnings?.includes('DIRECTORY_SYNC_UNCONFIRMED')?{warnings:['DIRECTORY_SYNC_UNCONFIRMED']}:{})}
        }finally{clearInterval(timer);detach()}
      }catch(e){
        if(exporting){
          // Copy helper may already have created a partial marked directory or
          // completed just before an interrupted receipt. Do not assert either.
          return outcome={mode:MODE,candidateId:row.id,reviewDigest:row.reviewDigest,status:'publication-uncertain',published:null,
            failureCode:typeof e?.code==='string'?e.code:'KC_SHARE_COPY_INTERRUPTED',inspectSelectedOutput:true,existingRootUpdated:false}
        }
        throw e
      }finally{
        if(exporting||row.controller.signal.aborted){
          try{await removal(row)}catch(e){if(!outcome)throw e;if(outcome.scopeCurrent!==false)outcome.warnings=[...(outcome.warnings??[]),'KC_SHARE_PRIVATE_CLEANUP_REQUIRED']}
        }else row.status='review-required'
      }
    }
    row.inFlight=operation()
    try{return await row.inFlight}finally{row.inFlight=null}
  }
  async function approveExisting(input){
    const {row,signal,guard}=await authorized(input)
    if(!row.direct||input.reviewDigest!==row.reviewDigest||!sameOwner(row.owner,checkedOwner(input.ownerScope))||
      input.reviewer!==row.owner.principal||typeof input.humanApproval!=='function'||typeof input.confirmExclusiveWindow!=='function')fail('KC_SHARE_HUMAN_APPROVAL_REQUIRED')
    if(row.status!=='review-required')fail('KC_SHARE_CANDIDATE_UNAVAILABLE')
    row.status='approving'
    const service=await directService()
    const opts={signal,guard}
    let outcome,retire=false
    const operation=async()=>{
      try{
        const receipt=await service.approve({targetPin:row.shared,scope:row.owner,transactionId:row.direct.transactionId,expectedReviewDigest:row.reviewDigest,
          reviewer:input.reviewer,...opts,verifyOriginalCandidate:row.verifyOriginalCandidate,
          authorizeHuman:proof=>waitApproval(input.humanApproval,{...proof,mode:DIRECT,candidateId:row.id,
            targetPin:row.shared,outputDirectoryPath:row.shared.path,inventorySha256:row.inventorySha},signal),
          confirmExclusiveWindow:proof=>waitApproval(input.confirmExclusiveWindow,{...proof,targetPin:row.shared},signal),
          ...(input.commitBoundary?{commitBoundary:input.commitBoundary}:{})})
        retire=true
        return outcome={...receipt,mode:DIRECT,candidateId:row.id,status:'published-existing-local-shared-root',existingRootUpdated:true,outputName:basename(row.shared.path),outputSnapshotDigest:row.outputDigest}
      }catch(e){
        // A failed reply after durable journal admission is not a safe retry.
        // Re-pick the same actual target and inspect only its durable status.
        let status
        try{status=await service.status({targetPin:row.shared,scope:row.owner,...opts})}catch{}
        if(!status||status.pending||status.locked){
          retire=true
          return outcome={mode:DIRECT,candidateId:row.id,status:'publication-uncertain',published:null,existingRootUpdated:null,
            requiresExplicitRecovery:true,failureCode:typeof e?.code==='string'?e.code:'KC_SHARE_WRITEBACK_INTERRUPTED'}
        }
        throw e
      }finally{
        if(retire||row.controller.signal.aborted){
          try{await removal(row)}catch(e){if(outcome)outcome.warnings=[...(outcome.warnings??[]),'KC_SHARE_PRIVATE_CLEANUP_REQUIRED'];else throw e}
        }else row.status='review-required'
      }
    }
    row.inFlight=operation()
    try{return await row.inFlight}finally{row.inFlight=null}
  }
  async function cancelExisting(input){
    const {row,signal,guard}=await authorized(input,['review-required'],false)
    if(!row.direct||!sameOwner(row.owner,checkedOwner(input.ownerScope)))fail('KC_SHARE_CANDIDATE_UNAVAILABLE')
    if(row.status!=='review-required')fail('KC_SHARE_CANDIDATE_UNAVAILABLE')
    row.status='cancelling'
    const operation=async()=>{try{
      const result=await (await directService()).reject({targetPin:row.shared,scope:row.owner,transactionId:row.direct.transactionId,expectedReviewDigest:row.reviewDigest,signal,guard})
      await removal(row);return {...result,cancelled:true}
    }catch(e){if(row.controller.signal.aborted)await removal(row);else row.status='review-required';throw e}}
    row.inFlight=operation()
    try{return await row.inFlight}finally{row.inFlight=null}
  }
  async function approvalDisposition(input){
    const {row}=await authorized(input,['review-required'],false)
    if(row.inFlight||row.status!=='review-required'||input.reviewDigest!==row.reviewDigest||
      (row.direct&&!sameOwner(row.owner,checkedOwner(input.ownerScope))))fail('KC_SHARE_CANDIDATE_UNAVAILABLE')
    return {mode:row.direct?DIRECT:MODE,candidateId:row.id,reviewDigest:row.reviewDigest,status:'not-admitted',published:false,safeCancel:true}
  }
  async function cancel(input){const {row}=await authorized(input,['review-required'],false);if(row.direct)return cancelExisting(input);if(row.status!=='review-required')fail('KC_SHARE_CANDIDATE_UNAVAILABLE');row.status='cancelling';await removal(row);return {cancelled:true}}
  async function recoveryInput(input){
    if(closed||!input.taskSignal||typeof input.guard!=='function')fail('KC_SHARE_SCOPE_REQUIRED')
    checkedScope(input.scope)
    const scope=checkedOwner(input.ownerScope)
    const signal=AbortSignal.any([life.signal,input.taskSignal,...(input.signal?[input.signal]:[])])
    await ensureAuthorized({signal,guard:input.guard})
    const targetPin=await checkedPin(input.sharedDirectoryPin,'kcShareInputSelection')
    const parent=await canonicalDir(jobRoot);separated(parent.path,targetPin.path)
    return {service:await directService(),scope,targetPin,signal,guard:input.guard}
  }
  // Recovery has no ephemeral review row. Keep it in the owner-lifetime
  // in-flight set so normal close aborts and awaits the actual native worker.
  async function recoveryJob(input,fn){
    const p=(async()=>{const {service,...opts}=await recoveryInput(input);return fn(service,opts)})()
    preparing.add(p)
    try{return await p}finally{preparing.delete(p)}
  }
  async function statusExisting(input){return recoveryJob(input,async(service,opts)=>{
    const result=await service.status(opts)
    await ensureAuthorized(opts)
    return {...result,mode:DIRECT,sharedDirectoryLabel:basename(opts.targetPin.path),outputDirectoryPath:opts.targetPin.path}
  })}
  async function recoverExisting(input){return recoveryJob(input,async(service,opts)=>{
    if(input.reviewer!==opts.scope.principal||typeof input.humanApproval!=='function'||typeof input.confirmExclusiveWindow!=='function')fail('KC_SHARE_HUMAN_APPROVAL_REQUIRED')
    const result=await service.recover({...opts,choice:input.choice,expectedReviewDigest:input.reviewDigest,reviewer:input.reviewer,
      authorizeHuman:proof=>waitApproval(input.humanApproval,{...proof,mode:DIRECT,targetPin:opts.targetPin,outputDirectoryPath:opts.targetPin.path},opts.signal),
      confirmExclusiveWindow:proof=>waitApproval(input.confirmExclusiveWindow,{...proof,targetPin:opts.targetPin},opts.signal),
      ...(input.commitBoundary?{commitBoundary:input.commitBoundary}:{})})
    return {...result,mode:DIRECT,existingRootUpdated:result.published===true,status:result.published===true?'published-existing-local-shared-root':'rolled-back-existing-local-shared-root'}
  })}
  async function recoverExistingLock(input){return recoveryJob(input,async(service,opts)=>{
    if(typeof input.confirmAllWritersStopped!=='function')fail('KC_SHARE_EXCLUSIVE_WINDOW_REQUIRED')
    return service.recoverLock({...opts,reviewer:input.reviewer,confirmAllWritersStopped:proof=>waitApproval(input.confirmAllWritersStopped,{...proof,targetPin:opts.targetPin},opts.signal)})
  })}
  return Object.freeze({updateIdle:()=>rows.size===0&&preparing.size===0&&cleanupJobs.size===0,audit,prepare,...(process.platform!=='win32'||windowsRetained?{prepareExisting}:{}),preview,readInventory,readOutput,readChanges,readChange,readOriginalResult,approve,approveExisting,approvalDisposition,cancel,cancelExisting,statusExisting,recoverExisting,recoverExistingLock,close})
}
