import * as fs from 'node:fs/promises'
import { createReadStream } from 'node:fs'
import {withBindingAdmissionLock} from './binding-admission.mjs'
import { join, parse, extname, relative, sep, isAbsolute } from 'node:path'
import { homedir } from 'node:os'
import { createHash } from 'node:crypto'
import { fileURLToPath } from 'node:url'
import { CoreFault, fail, identifier, objectId, requireId, uuid, sha256, jsonBytes, isoNow, ensureAuthorized, assertProfileStorage, wikiPath, canonicalDir, confirmDir, directory, checkedChildren, secureRead, readJson, exclusiveWrite, atomicWrite, createDir, writeJsonExclusive, treeFiles, writeTree, digestTree, syncDir, MAX_SOURCE, MAX_META } from './common.mjs'
import { extractSource, sourceName, checkRuntime, invokeWorker, EXTRACT_REVISION } from './ingestion.mjs'
import {checkRawSelection,rawRegistrationReason,rawRegistrationFormats,registeredVersion} from './raw-registration.mjs'
import { sourceVersion, evidenceIndex, extractBytes, verifyOriginal, resolveEvidenceInternal, documentList, readVisualInternal, publicAnchor, verifyReferencedVisual } from './evidence.mjs'
import { allTemplates, resolveTemplate, normalizeTemplate, templatePointer, templateEqual } from './templates.mjs'
import { indexFor, appendLog, emptyPurpose, changeList, mergePages, stageWithDocs, inspectCandidate } from './review.mjs'
import { createKcOutputStore } from './kc-read-results.mjs'
import {isWindowsRetainedCoordinator} from '../host/windows-retained-coordinator.mjs'
import {planWindowsRetainedWriteback,observeWindowsRetainedWriteback,validateWindowsRetainedWriteback} from './windows-writeback-plan.mjs'
import { artifactSource, artifactBase, processExactArtifact, verifyArtifactInTree } from './document-artifact.mjs'
import { readCanonicalTree, writeCanonicalTree, canonicalDigest, canonicalChanges, unchangedRaw, captureCanonicalDirectory, exportCanonicalDirectory, applyReviewedCorrection, assertWritebackMixed, mergeNativeSkillChanges, originalCompletion, reviewedWritebackChanges, inverseWritebackChanges, validateCanonicalRelative } from './kc-parity-vault.mjs'

const SCHEMA=1
// Internal storage namespace only; never a native Workspace or Session ID.
export const PROFILE_LIBRARY_SCOPE='pair-kb-profile-library-v1'
const safeLabel=s=>typeof s==='string'&&s.trim().length>0&&s.length<=160&&!/[\x00-\x1f]/.test(s)
const completedDraftKinds=new Set(['approve','restore','template-register','document-archive','document-restore','distill-approve'])
const metadataDraftModes=new Set(['template-definition','document-action'])
const editableModes=new Set(['compile','distill'])
const DRAFT_EXCERPT_MAX=256*1024
const KC_ADDITIONAL_MIME={csv:'text/csv',html:'application/octet-stream',mhtml:'application/octet-stream',xls:'application/vnd.ms-excel'}
function nativeRawInput(fileName){
  if(typeof fileName!=='string'||!fileName.trim()||fileName.length>240||/[\/\\\x00-\x1f]/.test(fileName))fail('INVALID_SOURCE_NAME')
  const format=extname(fileName).slice(1).toLowerCase(),mime=KC_ADDITIONAL_MIME[format]
  if(!mime)fail('FORMAT_UNSUPPORTED')
  return {fileName,format,mime}
}
const stockTemplates=new Set(['general-v1','product-v1'])
function checkedTemplate(template='general-v1'){
  const id=typeof template==='string'?template:template?.templateId
  const v=typeof template==='string'?1:template?.version
  if(!stockTemplates.has(id)||v!==1)fail('TEMPLATE_UNSUPPORTED')
  return {templateId:id,version:v}
}
const sameBinding=(a,b)=>a?.path===b?.path&&Array.isArray(a?.identity)&&Array.isArray(b?.identity)&&a.identity.length===2&&b.identity.length===2&&a.identity.every((x,i)=>x===b.identity[i])
function sameRecoveryBinding(grant,binding){
  if(!sameBinding(grant,binding))return false
  if(process.platform!=='win32')return true
  const a=grant.kcRecoverySelection,b=binding.kcBoundSelection
  return !!a&&!!b&&jsonBytes(a).equals(jsonBytes(b))
}
function boundSourceRecord(pin){
  const record={path:pin.path,identity:[...pin.identity]}
  if(process.platform==='win32'){
    if(!pin.kcBoundSelection?.windows?.wiki)fail('KC_DIRECTORY_GRANT_REQUIRED')
    record.kcBoundSelection=structuredClone(pin.kcBoundSelection)
  }
  return record
}
function scope(principal,project,profileOwned=false){
  if(!identifier(principal)||!identifier(project)||profileOwned!==false&&profileOwned!==true||
    (profileOwned?project!==PROFILE_LIBRARY_SCOPE:project===PROFILE_LIBRARY_SCOPE))fail('SCOPE_REQUIRED')
  return {principal,project,...(profileOwned?{profileOwned:true}:{})}
}
function assertScope(state,s){if(state.principal!==s.principal||state.project!==s.project||(state.profileOwned===true)!==(s.profileOwned===true))fail('VAULT_NOT_AUTHORIZED')}
function vaultSummary(m){return {vaultId:m.vaultId,label:m.label,generation:m.generation,snapshotId:m.snapshotId,commitId:m.manifestId,commitSha256:sha256(jsonBytes(m)),kcCanonical:m.kcCanonical===true,kcBound:!!m.kcBinding,template:m.template,documentCount:m.documents.filter(d=>!d.archived).length,archivedDocumentCount:m.documents.filter(d=>d.archived===true).length,updatedAt:m.updatedAt}}
function draftSummary(d){return {draftId:d.draftId,baseGeneration:d.baseGeneration,template:d.template,status:d.status,selectedEvidence:d.selectedEvidence,mode:d.mode,...(d.mode==='compile'?{candidateReady:d.agentSubmitted===true}:{}),ownerTask:d.ownerTask??null,requestedBy:d.requestedBy,createdAt:d.createdAt,targetTemplate:d.targetTemplate??null,templateProposal:d.templateProposal??null,manualNotePath:d.manualNotePath??null,baseSnapshotId:d.baseSnapshotId??null,documentAction:d.documentAction??null,origin:d.origin??null,kcCanonical:d.kcCanonical===true,kcOperation:d.kcOperation??null}}
function cleanFailure(e){if(e instanceof CoreFault)throw e;fail('LOCAL_STORAGE_FAILED')}

/** A cleanup result cannot undo a verified published copy. Preserve only that
 * explicit operation receipt; a failed/partial copy still returns its real error. */
export async function withVerifiedExportScratch(withJob,perform){
  let verified
  try{return await withJob(async job=>{
    const receipt=await perform(job)
    if(receipt?.exported===true)verified=receipt
    return receipt
  })}catch(error){
    if(error?.code!=='SCRATCH_CLEANUP_FAILED'||!verified)throw error
    return {...verified,warnings:[...new Set([...(verified.warnings??[]),'SCRATCH_CLEANUP_FAILED'])]}
  }
}

export async function createRegistry({dataRoot,python,upstream,kcOutputTtlMs,documentArtifactVerifier,profileStorage=null,windowsRetained=null}={}){
  if(windowsRetained!==null&&!isWindowsRetainedCoordinator(windowsRetained))fail('KC_BOUND_OPERATION_UNQUALIFIED')
  const runtime=checkRuntime({python,upstream})
  await assertProfileStorage(profileStorage)
  const home=await canonicalDir(dataRoot)
  if(home.path===homedir()||home.path===parse(home.path).root)fail('INVALID_DATA_ROOT')
  const vaults=await directory(join(home.path,'vaults'),{create:true})
  const outputs=createKcOutputStore(home,kcOutputTtlMs===undefined?{}:{ttlMs:kcOutputTtlMs})
  async function ensure(){await assertProfileStorage(profileStorage);await confirmDir(home);await confirmDir(vaults)}
  const overlaps=(a,b)=>{const d=relative(a,b);return !d||!isAbsolute(d)&&d!=='..'&&!d.startsWith('..'+sep)}
  // This scanner is shared with the pre-existing conservative share check.
  // Under the registry publication lock, other per-vault drafts may exist,
  // but none can publish a new binding, including the legacy empty-vault path.
  async function scanBoundTargets(targetPin,opts,checkInFlight){
    await ensure();await ensureAuthorized(opts);await confirmDir(targetPin)
    let knownBoundTarget=false,scanComplete=true
    for(const item of await fs.readdir(vaults.path,{withFileTypes:true})){
      await ensureAuthorized(opts)
      if(!objectId(item.name))continue
      if(!item.isDirectory()||item.isSymbolicLink()){scanComplete=false;continue}
      try{
        const root=await canonicalDir(join(vaults.path,item.name)),state=await readState(root)
        if(state.vaultId!==item.name)fail('STATE_INVALID')
        // A concurrent registry writer could be in admission for an as-yet
        // unpublished binding. Refuse an exclusivity claim during this scan.
        if(checkInFlight)try{await fs.lstat(join(root.path,'write-lock'));scanComplete=false}catch(e){if(e.code!=='ENOENT')throw e}
        if(!state.kcBinding)continue
        const b=state.kcBinding
        if(typeof b.path!=='string'||!isAbsolute(b.path)||!Array.isArray(b.identity)||b.identity.length!==2||!b.identity.every(x=>typeof x==='string'))fail('STATE_INVALID')
        if(b.identity.join(':')===targetPin.identity.join(':')||overlaps(b.path,targetPin.path)||overlaps(targetPin.path,b.path))knownBoundTarget=true
      }catch{scanComplete=false}
    }
    await ensure();await confirmDir(targetPin);await ensureAuthorized(opts)
    return {knownBoundTarget,scanComplete}
  }
  async function admitBinding(targetPin,opts,publish){
    if(typeof opts.guard!=='function')fail('SCOPE_REQUIRED')
    if(overlaps(home.path,targetPin.path)||overlaps(targetPin.path,home.path))fail('KC_DIRECTORY_ROOT_NOT_ALLOWED')
    return withBindingAdmissionLock(home,opts,async()=>{
      const scan=await scanBoundTargets(targetPin,opts,false)
      if(!scan.scanComplete||scan.knownBoundTarget)fail('KC_SHARE_KNOWN_BOUND_WRITER')
      await ensureAuthorized(opts);return publish()
    })
  }
  /**
   * Host-only readback from this actual registry's physical roots. The update
   * handshake hashes committed pointers/manifests and retained review metadata,
   * not a fabricated "idle" marker or a duplicate store. Original bodies and
   * committed snapshots retain their existing manifest contracts; no full
   * source-file rescan or mutation is necessary to dispose this owner.
   */
  async function updateCheckpoint(signal,{afterDisposal=false}={}){
    if(!(signal instanceof AbortSignal))fail('KC_UPDATE_UNQUALIFIED')
    const check=async()=>{signal.throwIfAborted();if(!afterDisposal)await ensure();else{await confirmDir(home);await confirmDir(vaults)}}
    await check()
    const records=[],hash=createHash('sha256');let entries=0,bytes=0
    const bounded=()=>{signal.throwIfAborted();if(++entries>12000||bytes>64*1024*1024)fail('KC_UPDATE_UNQUALIFIED')}
    const add=x=>{bounded();records.push(x)}
    const list=async path=>{bounded();const pin=await canonicalDir(path);const rows=(await fs.readdir(pin.path,{withFileTypes:true})).sort((a,b)=>a.name.localeCompare(b.name));await confirmDir(pin);if(rows.length+entries>12000)fail('KC_UPDATE_UNQUALIFIED');return rows}
    const absent=async path=>{try{await fs.lstat(path);fail('KC_UPDATE_RETAINED_RESOURCE')}catch(e){if(e.code!=='ENOENT')throw e}}
    const file=async(path,label,limit=MAX_META)=>{bounded();const b=await secureRead(path,limit);bytes+=b.length;bounded();add([label,sha256(b)]);return b}
    const dir=async(path,label)=>{const pin=await canonicalDir(path);add([label,pin.identity]);return pin}
    const empty=async path=>{if((await list(path)).length)fail('KC_UPDATE_RETAINED_RESOURCE')}
    const metadata=async(path,label,depth=0)=>{
      if(depth>8)fail('KC_UPDATE_UNQUALIFIED')
      await dir(path,label)
      for(const e of await list(path)){
        if(e.name==='active.json'||e.name==='write-lock'||e.name.startsWith('.')||/^(?:kc-native-.*(?:prepared|active)|.*\.lock)$/.test(e.name))fail('KC_UPDATE_RETAINED_RESOURCE')
        if(e.isDirectory()&&!e.isSymbolicLink())await metadata(join(path,e.name),label+'/'+e.name,depth+1)
        else if(e.isFile()&&!e.isSymbolicLink())await file(join(path,e.name),label+'/'+e.name)
        else fail('KC_UPDATE_UNQUALIFIED')
      }
    }
    await dir(home.path,'profile');await dir(vaults.path,'vaults')
    for(const e of await list(vaults.path)){
      if(!e.isDirectory()||e.isSymbolicLink()||!objectId(e.name))fail('KC_UPDATE_RETAINED_RESOURCE')
      const vp=join(vaults.path,e.name),label='vaults/'+e.name,pin=await dir(vp,label)
      for(const n of ['write-lock','kc-writeback.json'])await absent(join(vp,n))
      await empty(join(vp,'scratch'))
      const state=await readState(pin)
      if(state.vaultId!==e.name)fail('STATE_INVALID')
      const ptr=JSON.parse(await file(join(vp,'CURRENT'),label+'/CURRENT',512))
      if(ptr.manifestId!==state.manifestId)fail('STATE_CHANGED')
      const manifest=await file(join(vp,'manifests',ptr.manifestId+'.json'),label+'/manifest')
      if(sha256(manifest)!==ptr.sha256)fail('STATE_CHANGED')
      await dir(join(vp,'snapshots',state.snapshotId),label+'/snapshot')
      await dir(join(vp,'sources'),label+'/sources')
      const dr=join(vp,'drafts');await dir(dr,label+'/drafts')
      for(const draft of await list(dr)){
        if(!draft.isDirectory()||draft.isSymbolicLink()||!objectId(draft.name))fail('KC_UPDATE_RETAINED_RESOURCE')
        const path=join(dr,draft.name),key=label+'/drafts/'+draft.name
        await dir(path,key)
        const d=JSON.parse(await file(join(path,'draft.json'),key+'/draft'))
        if(d.draftId!==draft.name||d.stageId!==null&&!objectId(d.stageId))fail('STATE_INVALID')
        if(d.stageId)await dir(join(path,d.stageId),key+'/stage')
      }
      // A held native Windows writeback coordinator may use private markers
      // distinct from POSIX's journal. Unknown root entries are not idle.
      const vaultNames=new Set(['CURRENT','manifests','sources','snapshots','drafts','scratch'])
      if((await list(vp)).some(x=>!vaultNames.has(x.name)))fail('KC_UPDATE_RETAINED_RESOURCE')
      await confirmDir(pin)
    }
    for(const e of await list(home.path)){
      const path=join(home.path,e.name)
      if(e.name==='vaults')continue
      if(['kc-share-private','kc-federation-private','kc-wikiskill-private','kc-read-results'].includes(e.name)){await empty(path);continue}
      // Source projections are owned by the separate exact standard mount
      // disposer; they are not durable knowledge and are checked by that owner.
      if(['.standard-kc-cache','.pair-kc-code'].includes(e.name))continue
      if(e.name==='.kb-lite-binding-admission'){
        const b=await file(path,e.name,0);if(b.length)fail('KC_UPDATE_RETAINED_RESOURCE')
        continue
      }
      if(['project-preferences','profile-library-adoptions-v1','kc-wikiskill-activation','kc-shared-writeback'].includes(e.name)){await metadata(path,e.name);continue}
      if(e.name==='managed-workspaces-v1'){
        await dir(path,e.name)
        for(const item of await list(path)){
          if(!item.isDirectory()||item.isSymbolicLink()||!objectId(item.name))fail('KC_UPDATE_UNQUALIFIED')
          const sub=join(path,item.name),key=e.name+'/'+item.name
          await dir(sub,key);await file(join(sub,'owner.json'),key+'/owner',8192);await dir(join(sub,'work'),key+'/work')
          for(const x of await list(sub)){
            if(['owner.json','work'].includes(x.name))continue
            if(x.name!=='review-receipts')fail('KC_UPDATE_RETAINED_RESOURCE')
            await metadata(join(sub,x.name),key+'/review-receipts')
          }
        }
        continue
      }
      fail('KC_UPDATE_UNQUALIFIED')
    }
    await check();return hash.update(JSON.stringify(records)).digest('hex')
  }
  return {
    updateCheckpoint,
    updateIdle:()=>outputs.updateIdle(),
    async closeKcOutputs(){await outputs.close()},
    async createVault({vaultId=uuid('kb'),label,principal,project,profileOwned=false,template='general-v1',kcCanonical=false,signal,guard,commitBoundary}){
      if(kcCanonical&&typeof guard!=='function')fail('KC_FULL_LIBRARY_GRANT_REQUIRED')
      const s=scope(principal,project,profileOwned),opts={signal,guard,commitBoundary};requireId(vaultId)
      if(!safeLabel(label))fail('INVALID_LABEL')
      const t=checkedTemplate(template);await ensure();await ensureAuthorized(opts)
      // A newly created random/explicit ID is not accepted as a path or a fallback to existing files.
      const path=join(vaults.path,vaultId),root=await createDir(path).catch(()=>fail('VAULT_EXISTS'))
      try{
        for(const sub of ['manifests','sources','snapshots','drafts','scratch'])await createDir(join(path,sub))
        const now=isoNow(),snapshotId=uuid('snap'),manifest={schema:SCHEMA,vaultId,label:label.trim(),...s,template:t,generation:0,manifestId:uuid('m'),parent:null,parentSha256:null,snapshotId,documents:[],templates:[],noteRefs:[],createdAt:now,updatedAt:now,event:{kind:'create'}}
        const snap=join(path,'snapshots',snapshotId);await createDir(snap)
        if(kcCanonical){
          const {runOriginalKc}=await import('../runtime/kc-original-runner.mjs')
          const result=await runOriginalKc({kcRoot:runtime.upstream,pythonPath:runtime.python,stageRoot:snap,command:'vault-init',options:{},signal,grant:{writeStage:true}})
          try{if(!result.ok||result.data?.success!==true)fail('KC_ORIGINAL_COMMAND_FAILED')}finally{await result.dispose?.()}
          await ensureAuthorized(opts)
          const tree=await readCanonicalTree(snap,opts)
          manifest.kcCanonical=true
          manifest.snapshotDigest=canonicalDigest(tree)
          const job=join(path,'scratch',uuid('job'));await createDir(job)
          try{
            const inspected=await inspectCandidate({root,state:manifest,files:tree.files,base:tree.files,selected:[],runtime,job,opts,restore:true,nativeOperation:true,directories:tree.directories})
            if(!inspected.canApprove)fail('KC_ORIGINAL_COMMAND_FAILED')
            manifest.noteRefs=inspected.notes
          }finally{await fs.rm(job,{recursive:true,force:true})}
        }else{
        await createDir(join(snap,'wiki'))
        const log=Buffer.from('# Vault Activity Log\n\n## '+now.slice(0,10)+'\n\n- **init** | Created empty, explicitly selected local vault.\n')
        await writeTree(snap,[indexFor(manifest,[]),emptyPurpose(manifest),{path:'log.md',bytes:log,sha:sha256(log)}])
        manifest.snapshotDigest=digestTree(await treeFiles(snap))
        }
        // Counts describe this published revision, not arbitrary current files on disk.
        // A new (not imported) stock vault contains only KC scaffold.
        manifest.overviewCounts={rawCount:0,otherRawCount:0,pageCount:0}
        const serialized=jsonBytes(manifest)
        await exclusiveWrite(join(path,'manifests',manifest.manifestId+'.json'),serialized)
        await syncDir(join(path,'manifests'));await syncDir(snap);await syncDir(join(path,'snapshots'))
        await ensureAuthorized(opts);await confirmDir(root);await ensure()
        const commitReceipt=await atomicWrite(join(path,'CURRENT'),jsonBytes({manifestId:manifest.manifestId,sha256:sha256(serialized)}),{beforeRename:async()=>{await ensureAuthorized(opts);await assertProfileStorage(profileStorage,'recheck');await confirmDir(root);await ensureAuthorized(opts)},commitBoundary:opts.commitBoundary})
        return new Vault(root,s,runtime,commitReceipt.warnings,manifest.snapshotId,manifest.label,outputs,documentArtifactVerifier,admitBinding,profileStorage,windowsRetained)
      }catch(e){cleanFailure(e)}
      // An interrupted creation leaves an invisible, never-reused candidate; no auto-removal of user directories.
    },
    // A first-use import is prepared entirely outside the public catalog. Only
    // an approved, complete library is renamed into it (same filesystem).
    async prepareNewLibrary({kind,label,template,principal,project,profileOwned=false,ownerTask,authorizedDirectory,signal,guard}){
      if(!['import','bind'].includes(kind)||typeof guard!=='function')fail('KC_DIRECTORY_GRANT_REQUIRED')
      const initial={signal,guard}
      await ensureAuthorized(initial);await ensure();await confirmDir(authorizedDirectory)
      if(overlaps(home.path,authorizedDirectory.path)||overlaps(authorizedDirectory.path,home.path))fail('KC_DIRECTORY_ROOT_NOT_ALLOWED')
      const checkBinding=async opts=>{
        if(kind!=='bind')return
        const check=await this.knownBoundTargets({targetPin:authorizedDirectory,...opts})
        if(!check.scanComplete||check.knownBoundTarget)fail('KC_SHARE_KNOWN_BOUND_WRITER')
      }
      await checkBinding(initial)
      const holder=await canonicalDir(await fs.mkdtemp(join(vaults.path,'.intake-')))
      const vaultId=uuid('kb')
      let privateRegistry,dropped=false,published=false
      const dispose=async()=>{
        if(dropped)return
        await privateRegistry?.closeKcOutputs();await ensure();await confirmDir(holder)
        await fs.rm(holder.path,{recursive:true});dropped=true
      }
      try{
        privateRegistry=await createRegistry({dataRoot:holder.path,python,upstream,kcOutputTtlMs,documentArtifactVerifier,profileStorage,windowsRetained})
        const v=await privateRegistry.createVault({vaultId,label,template,principal,project,profileOwned,...initial})
        const args={expectedSnapshotId:v.openedSnapshotId,ownerTask,requestedBy:principal,authorizedDirectory,...initial}
        const draft=kind==='bind'?await v.prepareBindOriginalVault(args):await v.prepareKcOperation({...args,operation:{kind:'import'}})
        if(!draft.draftId)fail('KC_VAULT_LAYOUT_INVALID')
        const preview=await v.previewDraft({draftId:draft.draftId,...initial})
        return {vaultId,preview,dispose,approve:async({reviewDigest,signal,guard,commitBoundary})=>{
          const opts={signal,guard},id=draft.draftId
          if(published||dropped||typeof guard!=='function'||typeof commitBoundary!=='function'||!preview.canApprove||reviewDigest!==preview.reviewDigest)fail('APPROVAL_STALE')
          await ensureAuthorized(opts)
          const receipt=await v.approveDraft({draftId:id,reviewDigest,reviewer:principal,...opts})
          if(!receipt.approved)fail('APPROVAL_STALE')
          const completed=await checkedChildren(holder,'vaults',vaultId),dest=join(vaults.path,vaultId)
          await ensure();await ensureAuthorized(opts)
          try{await fs.lstat(dest);fail('VAULT_EXISTS')}catch(e){if(e.code!=='ENOENT')throw e}
          // Deliberately the only externally visible commit boundary.
          const publish=async()=>{await ensureAuthorized(opts);await assertProfileStorage(profileStorage,'recheck');await ensure();await ensureAuthorized(opts);return commitBoundary(()=>fs.rename(completed,dest))}
          if(kind==='bind')await admitBinding(authorizedDirectory,opts,publish)
          else await publish()
          published=true
          const warnings=[];let parentFlushed=false
          try{parentFlushed=await syncDir(vaults.path)}catch{/* library is already visible to its owner */}
          if(!parentFlushed)warnings.push('DIRECTORY_SYNC_UNCONFIRMED')
          return {committed:true,vaultId,warnings}
        }}
      }catch(e){await dispose();throw e}
    },
    async listVaults({principal,project,profileOwned=false,signal,guard,commitBoundary}){
      const s=scope(principal,project,profileOwned),opts={signal,guard,commitBoundary};await ensure();await ensureAuthorized(opts)
      const result=[]
      for(const item of await fs.readdir(vaults.path,{withFileTypes:true})){
        if(item.isSymbolicLink()||!item.isDirectory()||!objectId(item.name))continue
        try{
          const root=await canonicalDir(join(vaults.path,item.name))
          const state=await readState(root)
          if(state.vaultId===item.name&&state.principal===s.principal&&state.project===s.project&&(state.profileOwned===true)===(s.profileOwned===true))result.push(vaultSummary(state))
        }catch(e){if(!(e instanceof CoreFault))throw e}
      }
      await ensure();await ensureAuthorized(opts)
      return result.sort((a,b)=>a.label.localeCompare(b.label))
    },
    async knownBoundTargets({targetPin,signal,guard}={}){
      if(typeof guard!=='function')fail('SCOPE_REQUIRED')
      return scanBoundTargets(targetPin,{signal,guard},true)
    },
    async getVault({vaultId,principal,project,profileOwned=false,signal,guard,commitBoundary}){
      requireId(vaultId);const s=scope(principal,project,profileOwned),opts={signal,guard,commitBoundary};await ensure();await ensureAuthorized(opts)
      let root,openedSnapshotId,openedLabel
      try{root=await canonicalDir(join(vaults.path,vaultId));const m=await readState(root);if(m.vaultId!==vaultId)fail('STATE_INVALID');assertScope(m,s);openedSnapshotId=m.snapshotId;openedLabel=m.label}
      catch{fail('VAULT_NOT_AUTHORIZED')}
      await ensureAuthorized(opts);return new Vault(root,s,runtime,[],openedSnapshotId,openedLabel,outputs,documentArtifactVerifier,admitBinding,profileStorage,windowsRetained)
    }
  }
}
export const createVault=async(registry,args)=>registry.createVault(args)
export const openVault=async(registry,args)=>registry.getVault(args)

async function readState(root){
  await confirmDir(root)
  const ptr=await readJson(join(root.path,'CURRENT'),512)
  requireId(ptr.manifestId)
  const dir=await checkedChildren(root,'manifests')
  const bytes=await secureRead(join(dir,ptr.manifestId+'.json'))
  if(sha256(bytes)!==ptr.sha256)fail('STATE_CHANGED')
  const m=JSON.parse(bytes.toString('utf8'))
  if(m.manifestId!==ptr.manifestId||m.schema!==SCHEMA||!objectId(m.vaultId)||!identifier(m.principal)||!identifier(m.project)||(m.profileOwned===true)!==(m.project===PROFILE_LIBRARY_SCOPE)||!objectId(m.snapshotId)||!Array.isArray(m.documents)||!Number.isSafeInteger(m.generation))fail('STATE_INVALID')
  if(m.documents.some(d=>Object.hasOwn(d,'draftSourceId')))fail('STATE_INVALID')
  return m
}
export class Vault {
  #root;#scope;#runtime;#warnings;#outputs;#documentArtifactVerifier;#admitBinding;#profileStorage;#windowsRetained
  constructor(root,s,runtime,warnings=[],openedSnapshotId,openedLabel,outputs,documentArtifactVerifier,admitBinding,profileStorage,windowsRetained){
    this.#root=root;this.#scope=s;this.#runtime=runtime;this.#warnings=warnings;this.#outputs=outputs;this.#documentArtifactVerifier=documentArtifactVerifier;this.#admitBinding=admitBinding;this.#profileStorage=profileStorage;this.#windowsRetained=windowsRetained
    // Just-opened, already authenticated manifest metadata. Not a grant. All
    // actual reads/writes retain their independent guard and fresh state checks.
    Object.defineProperties(this,{openedSnapshotId:{value:openedSnapshotId},openedLabel:{value:openedLabel},creationWarnings:{value:Object.freeze([...warnings])}})
  }
  async #state(opts={}){
    await ensureAuthorized(opts);await assertProfileStorage(this.#profileStorage);const m=await readState(this.#root);assertScope(m,this.#scope);await assertProfileStorage(this.#profileStorage);await ensureAuthorized(opts);return m
  }
  async #write(opts,fn){
    await ensureAuthorized(opts);await assertProfileStorage(this.#profileStorage);await confirmDir(this.#root)
    if(!opts.allowKcRecovery&&await this.#pendingWriteback())fail('KC_WRITEBACK_RECOVERY_REQUIRED')
    const lock=join(this.#root.path,'write-lock')
    try{await createDir(lock)}catch{fail('VAULT_BUSY')}
    let output,err
    try{
      // Another admitted writer may have published a recovery journal
      // after the initial fast check but before this lock acquisition.
      // Check again while holding the same lock used by all writebacks.
      if(!opts.allowKcRecovery&&await this.#pendingWriteback())fail('KC_WRITEBACK_RECOVERY_REQUIRED')
      const state=await this.#state(opts);output=await fn(state)
    }
    catch(e){err=e}
    try{await fs.rmdir(lock)}catch(e){if(output&&typeof output==='object'&&!Array.isArray(output))return {...output,warnings:[...(output.warnings??[]),'VAULT_LOCK_RELEASE_FAILED']};if(!err)fail('VAULT_LOCK_RELEASE_FAILED')}
    if(err)cleanFailure(err);return output
  }
  async #scratch(fn){
    await assertProfileStorage(this.#profileStorage)
    const parent=await checkedChildren(this.#root,'scratch'),job=join(parent,uuid('job'));await createDir(job)
    let value,primary
    try{value=await fn(job)}catch(e){primary=e}
    try{await fs.rm(job,{recursive:true,force:true,maxRetries:4,retryDelay:50})}catch(e){if(!primary)fail('SCRATCH_CLEANUP_FAILED');if(primary instanceof CoreFault)primary.cleanupWarning='SCRATCH_CLEANUP_FAILED'}
    if(primary)throw primary;return value
  }
  async #commit(base,changes,opts,publishedTree,manifestId=uuid('m')){
    const current=await this.#state(opts)
    if(current.manifestId!==base.manifestId)fail('STATE_CHANGED')
    const manifest={...base,...changes,manifestId,parent:base.manifestId,parentSha256:sha256(jsonBytes(base)),generation:base.generation+1,updatedAt:isoNow()}
    // Never walk/hash every library to draw the catalog. Derive counts from
    // the exact tree already verified for publication; snapshots remain authoritative.
    if(publishedTree)manifest.overviewCounts=await this.#overviewCounts(manifest,publishedTree,opts)
    else if(changes.snapshotId)delete manifest.overviewCounts
    else if(manifest.overviewCounts&&changes.documents){
      const active=docs=>docs.filter(x=>!x.archived).length
      manifest.overviewCounts={...manifest.overviewCounts,rawCount:manifest.overviewCounts.rawCount+active(changes.documents)-active(base.documents)}
    }
    const dir=await checkedChildren(this.#root,'manifests'),bytes=jsonBytes(manifest)
    // CURRENT may only publish a manifest that the authenticated reader can reopen.
    if(bytes.length>MAX_META)fail('MANIFEST_SIZE_LIMIT')
    await exclusiveWrite(join(dir,manifest.manifestId+'.json'),bytes);await syncDir(dir)
    await confirmDir(this.#root)
    const commitReceipt=await atomicWrite(join(this.#root.path,'CURRENT'),jsonBytes({manifestId:manifest.manifestId,sha256:sha256(bytes)}),{
      beforeRename:async()=>{await ensureAuthorized(opts);await assertProfileStorage(this.#profileStorage,'recheck');await confirmDir(this.#root);await ensureAuthorized(opts)},commitBoundary:opts.commitBoundary
    })
    this.#warnings=commitReceipt.warnings
    // A prior result is a transient receipt of one exact authorized manifest.
    // Cleanup never changes an already committed publication result.
    void this.#outputs?.invalidate(manifest).catch(()=>{})
    return {manifest,warnings:commitReceipt.warnings}
  }
  async getState(opts={}){
    const m=await this.#state(opts),{journal:j,invalid}=await this.#writebackStatus()
    if(j||invalid)return {...vaultSummary(m),warnings:this.#warnings,kcWritebackPending:true,kcWritebackInvalid:invalid,kcWritebackDraftId:j?.draftId??null,kcWritebackReviewDigest:j?.reviewDigest??null,documents:[],pendingDrafts:[]}
    return {...vaultSummary(m),warnings:this.#warnings,kcWritebackPending:false,documents:await documentList(this.#root,m,opts),pendingDrafts:opts.includeDrafts===false?[]:await this.#pendingDrafts(m,opts)}
  }
  async #pendingDrafts(state,opts){
    const dir=await checkedChildren(this.#root,'drafts'),out=[],entries=await fs.readdir(dir,{withFileTypes:true})
    if(!entries.length){await ensureAuthorized(opts);return out}
    const completed=new Set((await this.#allHistory(state)).filter(x=>completedDraftKinds.has(x.event?.kind)).map(x=>x.event.draftId))
    for(const e of entries){
      if(!e.isDirectory()||e.isSymbolicLink()||!objectId(e.name)||completed.has(e.name))continue
      try{const {d}=await this.#draft(e.name);if(d.requestedBy!==state.principal||d.project!==state.project||!['draft','previewed'].includes(d.status))continue
        out.push({...draftSummary(d),status:d.baseGeneration===state.generation?d.status:'stale'})
      }catch(e){if(!(e instanceof CoreFault))throw e}
    }
    await ensureAuthorized(opts);return out
  }
  async recoveryStatus(opts={}){
    const state=await this.#state(opts)
    let interruptedWriteLock=false
    try{await canonicalDir(join(this.#root.path,'write-lock'));interruptedWriteLock=true}catch{}
    const {journal,invalid}=await this.#writebackStatus()
    return {generation:state.generation,commitId:state.manifestId,commitSha256:sha256(jsonBytes(state)),lockPresent:interruptedWriteLock,requiresExplicitOfflineRecovery:interruptedWriteLock||invalid,kcWritebackPending:!!journal||invalid,kcWritebackInvalid:invalid,kcWritebackDraftId:journal?.draftId??null,kcWritebackReviewDigest:journal?.reviewDigest??null}
  }
  // Only a trusted maintenance controller that has independently stopped EVERY writer
  // (after user authorization) may call this. No PID-age heuristics or lock stealing.
  async recoverWriteLock({reviewer,confirmAllWritersStopped,signal,guard}){
    const opts={signal,guard}
    const state=await this.#state(opts)
    if(reviewer!==state.principal||typeof guard!=='function'||typeof confirmAllWritersStopped!=='function')fail('MAINTENANCE_APPROVAL_REQUIRED')
    let pin
    try{pin=await canonicalDir(join(this.#root.path,'write-lock'))}catch{fail('RECOVERY_LOCK_NOT_PRESENT')}
    if((await fs.readdir(pin.path)).length!==0)fail('RECOVERY_LOCK_NOT_EMPTY')
    if(!await confirmAllWritersStopped())fail('ACTIVE_WRITERS_NOT_EXCLUDED')
    await ensureAuthorized(opts);await confirmDir(this.#root);await confirmDir(pin)
    const current=await this.#state(opts);if(current.manifestId!==state.manifestId)fail('STATE_CHANGED')
    // Require exclusive offline control: an ordinary request may never call this.
    await fs.rmdir(pin.path)
    return {recovered:true,commitId:current.manifestId,generation:current.generation}
  }
  async listTemplates(opts={}){
    const state=await this.#state(opts);return allTemplates(state)
  }
  async prepareTemplate({schema,baseVersion=0,ownerTask,requestedBy=this.#scope.principal,signal,guard,commitBoundary}){
    const opts={signal,guard,commitBoundary}
    return this.#write(opts,async state=>{
      if(requestedBy!==state.principal||(ownerTask!==undefined&&!identifier(ownerTask)))fail('SCOPE_REQUIRED')
      const {prior,schema:target}=normalizeTemplate(state,schema,baseVersion)
      if((state.templates?.length??0)>=128)fail('TEMPLATE_LIMIT')
      const draftId=uuid('draft'),dir=join(await checkedChildren(this.#root,'drafts'),draftId);await createDir(dir)
      const d={draftId,baseGeneration:state.generation,baseManifestId:state.manifestId,template:state.template,status:'draft',mode:'template-definition',templateProposal:{prior,schema:target,baseVersion},selectedEvidence:[],stageId:null,requestedBy,project:state.project,ownerTask:ownerTask??null,createdAt:isoNow(),reviewDigest:null}
      const receipt=await this.#saveDraft(dir,d,opts);return {...draftSummary(d),...receipt}
    })
  }
  async #templateReview(state,d,opts){
    this.#assertDraft(state,d)
    if(d.mode!=='template-definition')fail('DRAFT_MODE_MISMATCH')
    const target=d.templateProposal.schema
    const check=normalizeTemplate(state,target,d.templateProposal.baseVersion)
    if(sha256(jsonBytes(check.schema))!==sha256(jsonBytes(target))||sha256(jsonBytes(check.prior))!==sha256(jsonBytes(d.templateProposal.prior)))fail('DRAFT_CHANGED')
    const files=(await this.#snapshot(state,opts)).files
    const result=await this.#scratch(job=>inspectCandidate({root:this.#root,state:{...state,templates:[...(state.templates??[]),target],template:templatePointer(target)},files,base:files,selected:[],runtime:this.#runtime,job,opts,restore:true}))
    const impact=result.findings.filter(f=>typeof f.code==='string'&&f.code.startsWith('CUSTOM_TEMPLATE_'))
    const nonTemplateFindings=result.findings.filter(f=>!impact.includes(f))
    const reviewDigest=sha256(jsonBytes({base:d.baseManifestId,templateProposal:d.templateProposal,snapshotDigest:state.snapshotDigest,impact}))
    return {draftId:d.draftId,mode:d.mode,baseGeneration:d.baseGeneration,reviewDigest,prior:d.templateProposal.prior,schema:target,activeTemplate:state.template,willActivate:false,impact,findings:nonTemplateFindings,canApprove:nonTemplateFindings.length===0}
  }
  async previewTemplate({draftId,signal,guard,commitBoundary}){
    const opts={signal,guard,commitBoundary}
    return this.#write(opts,async state=>{
      const {dir,d}=await this.#draft(draftId);const review=await this.#templateReview(state,d,opts)
      const receipt=await this.#saveDraft(dir,{...d,status:'previewed',reviewDigest:review.reviewDigest,canApprove:review.canApprove},opts)
      return {...review,...receipt}
    })
  }
  async approveTemplate({draftId,reviewDigest,reviewer,signal,guard,commitBoundary}){
    const opts={signal,guard,commitBoundary}
    if(reviewer!==this.#scope.principal||typeof guard!=='function')fail('HUMAN_APPROVAL_REQUIRED')
    return this.#write(opts,async state=>{
      const {dir,d}=await this.#draft(draftId);this.#assertDraft(state,d)
      if(d.mode!=='template-definition'||d.status!=='previewed'||!d.canApprove||d.reviewDigest!==reviewDigest)fail('APPROVAL_STALE')
      const review=await this.#templateReview(state,d,opts)
      if(!review.canApprove||review.reviewDigest!==reviewDigest)fail('APPROVAL_STALE')
      const next=await this.#commit(state,{templates:[...(state.templates??[]),review.schema],event:{kind:'template-register',draftId,reviewDigest,reviewer,time:isoNow(),template:templatePointer(review.schema)}},opts)
      const warnings=[...next.warnings]
      try{warnings.push(...(await atomicWrite(join(dir,'draft.json'),jsonBytes({...d,status:'approved',reviewer}))).warnings)}catch{warnings.push('DRAFT_RECEIPT_UPDATE_FAILED')}
      return {...vaultSummary(next.manifest),schema:review.schema,approved:true,committed:true,willActivate:false,warnings}
    })
  }
  async #noteRefs(state,opts){
    const files=(await this.#snapshot(state,opts)).files
    // The canonical snapshot digest plus CURRENT-bound metadata is authoritative.
    // Older P0 manifests, if opened, derive safely from validated actual pages.
    let notes=state.noteRefs
    if(!Array.isArray(notes)){
      const result=await this.#scratch(job=>inspectCandidate({root:this.#root,state,files,base:files,selected:[],runtime:this.#runtime,job,opts,restore:true}))
      if(!result.canApprove)fail('NOTE_EVIDENCE_INDEX_INVALID')
      notes=result.notes
    }
    return notes
  }
  async listNoteRefs({selectedDocVersions,signal,guard}={}){
    const opts={signal,guard},state=await this.#state(opts)
    const selected=selectedDocVersions===undefined?null:new Set()
    if(selected){
      if(!Array.isArray(selectedDocVersions)||selectedDocVersions.length>128)fail('INVALID_SOURCE_SCOPE')
      for(const r of selectedDocVersions){sourceVersion(state,r.docId,r.versionId);selected.add(r.docId+'/'+r.versionId)}
      if(selected.size===0)return []
    }
    const notes=await this.#noteRefs(state,opts),out=[],indexes=new Map()
    for(const note of notes){
      const refs=note.evidence
      if(!Array.isArray(refs)||!refs.length){
        if(!selected&&state.kcCanonical)out.push({path:note.path,title:note.title,refs:[],snapshotId:state.snapshotId,provenance:'unverified'})
        continue
      }
      if(selected&&refs.some(r=>!selected.has(r.docId+'/'+r.versionId)))continue
      let valid=true
      for(const ref of refs){
        const key=ref.docId+'/'+ref.versionId
        let known=indexes.get(key)
        if(!known){
          try{
            const {anchors}=await evidenceIndex(this.#root,state,ref.docId,ref.versionId)
            // Confirm the original too, not merely the derived index.
            await verifyOriginal(this.#root,state,ref.docId,ref.versionId)
            known=new Set(anchors.map(a=>a.anchorId))
          }catch(e){if(e instanceof CoreFault)throw e;fail('EVIDENCE_UNAVAILABLE')}
          indexes.set(key,known)
        }
        if(!known.has(ref.anchorId)){valid=false;break}
      }
      if(valid)out.push({path:note.path,title:note.title,refs,snapshotId:state.snapshotId})
    }
    await ensureAuthorized(opts);return out
  }
  async listVersionImpact({docId,versionId,signal,guard}){
    const opts={signal,guard},state=await this.#state(opts),{doc,v}=sourceVersion(state,docId,versionId)
    const notes=(await this.#noteRefs(state,opts)).filter(n=>n.evidence?.some(e=>e.docId===docId&&e.versionId===versionId)).map(n=>({path:n.path,title:n.title,refs:n.evidence.filter(e=>e.docId===docId&&e.versionId===versionId),snapshotId:state.snapshotId}))
    let sourceIntegrity='verified'
    try{await verifyOriginal(this.#root,state,docId,versionId)}
    catch(e){if(!(e instanceof CoreFault))throw e;sourceIntegrity='unavailable'}
    await ensureAuthorized(opts)
    return {docId,versionId,activeVersionId:doc.activeVersionId,archived:doc.archived===true,sourceSha256:v.sha256,sourceIntegrity,needsReview:sourceIntegrity!=='verified'||doc.activeVersionId!==versionId,notes}
  }
  async prepareDocumentAction({docId,action,ownerTask,requestedBy=this.#scope.principal,signal,guard,commitBoundary}){
    const opts={signal,guard,commitBoundary};requireId(docId)
    if(!['archive','restore'].includes(action))fail('DOCUMENT_ACTION_UNSUPPORTED')
    if(typeof guard!=='function')fail('HUMAN_APPROVAL_REQUIRED')
    return this.#write(opts,async state=>{
      if(requestedBy!==state.principal||(ownerTask!==undefined&&!identifier(ownerTask)))fail('SCOPE_REQUIRED')
      const doc=state.documents.find(x=>x.docId===docId)
      if(!doc)fail('DOCUMENT_NOT_FOUND')
      if((doc.archived===true)===(action==='archive'))fail('DOCUMENT_ACTION_ALREADY_APPLIED')
      const draftId=uuid('draft'),dir=join(await checkedChildren(this.#root,'drafts'),draftId);await createDir(dir)
      const d={draftId,baseGeneration:state.generation,baseManifestId:state.manifestId,template:state.template,status:'draft',mode:'document-action',
        documentAction:{docId,action,previousSha256:sha256(jsonBytes(doc)),at:isoNow()},selectedEvidence:[],stageId:null,requestedBy,project:state.project,ownerTask:ownerTask??null,createdAt:isoNow(),reviewDigest:null}
      const receipt=await this.#saveDraft(dir,d,opts);return {...draftSummary(d),...receipt}
    })
  }
  async #documentReview(state,d,opts){
    this.#assertDraft(state,d)
    const a=d.documentAction
    if(d.mode!=='document-action'||!a||!['archive','restore'].includes(a.action))fail('DRAFT_MODE_MISMATCH')
    const doc=state.documents.find(x=>x.docId===a.docId)
    if(!doc||sha256(jsonBytes(doc))!==a.previousSha256)fail('DRAFT_CHANGED')
    const archiving=a.action==='archive'
    if((doc.archived===true)===archiving)fail('DOCUMENT_ACTION_ALREADY_APPLIED')
    const versions=[]
    for(const v of doc.versions){
      let sourceIntegrity='verified'
      try{await verifyOriginal(this.#root,state,doc.docId,v.versionId)}catch(e){
        if(!(e instanceof CoreFault))throw e
        sourceIntegrity='unavailable'
      }
      await ensureAuthorized(opts)
      versions.push({versionId:v.versionId,sourceSha256:v.sha256,sourceIntegrity,parseState:v.parseState})
    }
    const impact=(await this.#noteRefs(state,opts)).filter(n=>n.evidence?.some(e=>e.docId===doc.docId)).map(n=>({
      path:n.path,title:n.title,refs:n.evidence.filter(e=>e.docId===doc.docId),snapshotId:state.snapshotId
    }))
    const before={archived:doc.archived===true,archivedAt:doc.archivedAt??null,activeVersionId:doc.activeVersionId}
    const after={...before,archived:archiving,archivedAt:archiving?a.at:null}
    const findings=versions.filter(v=>v.sourceIntegrity!=='verified').map(v=>({code:'ORIGINAL_UNAVAILABLE',versionId:v.versionId}))
    const canApprove=archiving||findings.length===0
    const reviewDigest=sha256(jsonBytes({baseManifestId:d.baseManifestId,action:a,before,after,versions,impact,findings,canApprove}))
    await ensureAuthorized(opts)
    return {draftId:d.draftId,mode:d.mode,docId:doc.docId,action:a.action,title:doc.title,baseGeneration:state.generation,reviewDigest,before,after,versions,impact,retainsOriginals:true,canApprove,findings}
  }
  async previewDocumentAction({draftId,signal,guard,commitBoundary}){
    const opts={signal,guard,commitBoundary}
    return this.#write(opts,async state=>{
      const {dir,d}=await this.#draft(draftId),review=await this.#documentReview(state,d,opts)
      const receipt=await this.#saveDraft(dir,{...d,status:'previewed',reviewDigest:review.reviewDigest,canApprove:review.canApprove},opts)
      return {...review,...receipt}
    })
  }
  async approveDocumentAction({draftId,reviewDigest,reviewer,signal,guard,commitBoundary}){
    const opts={signal,guard,commitBoundary}
    if(reviewer!==this.#scope.principal||typeof guard!=='function')fail('HUMAN_APPROVAL_REQUIRED')
    return this.#write(opts,async state=>{
      const {dir,d}=await this.#draft(draftId);this.#assertDraft(state,d)
      if(d.mode!=='document-action'||d.status!=='previewed'||!d.canApprove||d.reviewDigest!==reviewDigest)fail('APPROVAL_STALE')
      const r=await this.#documentReview(state,d,opts)
      if(!r.canApprove||r.reviewDigest!==reviewDigest)fail('APPROVAL_STALE')
      const documents=state.documents.map(doc=>doc.docId===r.docId?{...doc,archived:r.after.archived,archivedAt:r.after.archivedAt}:doc)
      const next=await this.#commit(state,{documents,event:{kind:r.action==='archive'?'document-archive':'document-restore',docId:r.docId,draftId,reviewDigest,reviewer,time:isoNow(),retainsOriginals:true}},opts)
      const warnings=[...next.warnings]
      try{warnings.push(...(await atomicWrite(join(dir,'draft.json'),jsonBytes({...d,status:'approved',reviewer}))).warnings)}catch{warnings.push('DRAFT_RECEIPT_UPDATE_FAILED')}
      return {...vaultSummary(next.manifest),docId:r.docId,action:r.action,archived:r.after.archived,archivedAt:r.after.archivedAt,retainsOriginals:true,approved:true,committed:true,warnings}
    })
  }
  async listDocuments(opts={}){return documentList(this.#root,await this.#state(opts),opts)}
  async #snapshot(state,opts={}){
    if(opts.verifyBinding!==false&&await this.#pendingWriteback())fail('KC_WRITEBACK_RECOVERY_REQUIRED')
    const root=await checkedChildren(this.#root,'snapshots',state.snapshotId)
    await canonicalDir(join(root,'wiki'))
    if(state.kcCanonical){
      const tree=await readCanonicalTree(root,opts)
      if(canonicalDigest(tree)!==state.snapshotDigest)fail('PUBLISHED_SNAPSHOT_CHANGED')
      if(state.kcBinding&&opts.verifyBinding!==false){
        if(await this.#pendingWriteback())fail('KC_WRITEBACK_RECOVERY_REQUIRED')
        await this.#verifyKcBinding(state.kcBinding,state.snapshotDigest,opts)
      }
      return {root,...tree,kcCanonical:true}
    }
    const files=await treeFiles(root)
    if(digestTree(files)!==state.snapshotDigest)fail('PUBLISHED_SNAPSHOT_CHANGED')
    return {root,files}
  }
  async #pendingWriteback(){
    const path=join(this.#root.path,'kc-writeback.json')
    try{await fs.lstat(path)}catch(e){if(e.code==='ENOENT')return null;throw e}
    let j
    try{j=await readJson(path)}catch{fail('KC_WRITEBACK_JOURNAL_INVALID')}
    const digest=x=>typeof x==='string'&&/^[a-f0-9]{64}$/.test(x)
    const mode=x=>x===undefined||x===null||Number.isInteger(x)&&x>=0&&x<=0o777
    const validChange=x=>x&&typeof x.path==='string'&&mode(x.beforeMode)&&mode(x.afterMode)&&(x.directory===true
      ? x.path.endsWith('/')&&['added','deleted'].includes(x.kind)&&x.beforeSha===null&&x.afterSha===null&&x.temporary===null
      : /^\.pair-kc-writeback-tmp_[a-f0-9]{32}$/.test(x.temporary)&&(x.kind==='added'?x.beforeSha===null&&digest(x.afterSha):x.kind==='deleted'?digest(x.beforeSha)&&x.afterSha===null:x.kind==='modified'&&digest(x.beforeSha)&&digest(x.afterSha)&&x.beforeSha!==x.afterSha))
    if(!j||!['kc-correction','kc-native'].includes(j.kind)||!objectId(j.draftId)||!objectId(j.baseManifestId)||!objectId(j.baseSnapshotId)||!objectId(j.newSnapshotId)||!digest(j.reviewDigest)||!digest(j.baseDigest)||!digest(j.newDigest)||!j.binding||!sameBinding(j.binding,j.binding)||!Array.isArray(j.changes)||!j.changes.length||!j.changes.every(validChange))fail('KC_WRITEBACK_JOURNAL_INVALID')
    return j
  }
  async #writebackStatus(){
    try{return {journal:await this.#pendingWriteback(),invalid:false}}
    catch(e){if(e?.code==='KC_WRITEBACK_JOURNAL_INVALID')return {journal:null,invalid:true};throw e}
  }
  async #captureKcBinding(binding,opts,fn){
    if(typeof opts.guard!=='function')fail('KC_DIRECTORY_GRANT_REQUIRED')
    return this.#scratch(async job=>{
      const stage=join(job,'bound-copy');await createDir(stage)
      const privateOpts=this.#windowsRetained?await this.#windowsRetained.privateOptions(job,opts):{}
      const tree=await captureCanonicalDirectory(this.#runtime,binding,stage,{...opts,...privateOpts,copyJobRoot:job},'open-vault')
      return fn(tree)
    })
  }
  async #retainedLive(j,before,after,transaction,choice,resolved,opts,{pending=false}={}){
    const prepared=await transaction.prepared()
    if(prepared)await transaction.observe(choice,resolved)
    return this.#captureKcBinding(j.binding,opts,tree=>{
      if(!prepared){
        // An unrecorded retention area/leaf is not automatically this
        // transaction's data. Preserve it and require explicit recovery.
        if(canonicalDigest(tree)!==j.baseDigest)fail('KC_WRITEBACK_STAGE_OWNERSHIP_UNCONFIRMED')
        return tree
      }
      const seen=observeWindowsRetainedWriteback(tree,before,after,j.changes,j.windowsPlan,{resolved})
      if(!pending&&(seen.pendingGaps.length||canonicalDigest(seen.live)!==(choice==='complete'?j.newDigest:j.baseDigest)))fail('KC_BOUND_EXTERNAL_CHANGED')
      return seen.live
    })
  }
  async #finishRetained(j,before,after,transaction,choice,manifest,opts){
    // Read the actual one CURRENT again; a stage or caller's expectation
    // is not the authoritative manifest or a successful publication.
    const current=await readState(this.#root)
    if(current.manifestId!==manifest.manifestId||current.snapshotId!==manifest.snapshotId||current.snapshotDigest!==manifest.snapshotDigest||
       (choice==='complete'?current.snapshotId!==j.newSnapshotId||current.snapshotDigest!==j.newDigest:current.manifestId!==j.baseManifestId||current.snapshotDigest!==j.baseDigest))fail('KC_WRITEBACK_JOURNAL_INVALID')
    const outcome={kind:'linked-current',choice,manifestId:current.manifestId,snapshotId:current.snapshotId,snapshotDigest:current.snapshotDigest}
    const prior=await transaction.result()
    if(prior&&!jsonBytes(prior.outcome).equals(jsonBytes(outcome)))fail('KC_WRITEBACK_JOURNAL_INVALID')
    await this.#retainedLive(j,before,after,transaction,choice,!!prior,opts)
    await transaction.recordResult(outcome)
    await transaction.cleanup(outcome)
    await this.#verifyKcBinding(j.binding,choice==='complete'?j.newDigest:j.baseDigest,opts)
    await transaction.clear(outcome)
  }
  async #verifyKcBinding(binding,expectedDigest,opts){
    return this.#captureKcBinding(binding,opts,tree=>{
      if(canonicalDigest(tree)!==expectedDigest)fail('KC_BOUND_EXTERNAL_CHANGED')
      return new Map(tree.files.map(f=>[f.path,f.externalMode]))
    })
  }
  async prepareBindOriginalVault(input){
    return this.prepareKcOperation({...input,operation:{kind:'bind'}})
  }
  async publishedView(opts={}){
    const m=await this.#state(opts),{root}=await this.#snapshot(m,opts)
    await ensureAuthorized(opts);return {vaultId:m.vaultId,root,snapshotId:m.snapshotId,generation:m.generation}
  }
  // Host-side source authority only; never project these paths to UI.
  async publishedShareView(opts={}){
    if(typeof opts.guard!=='function')fail('KC_FULL_LIBRARY_GRANT_REQUIRED')
    const m=await this.#state(opts)
    if(!m.kcCanonical)fail('KC_CANONICAL_REQUIRED')
    const {root}=await this.#snapshot(m,opts)
    const sourceRoots=[await canonicalDir(root)]
    if(m.kcBinding){await confirmDir(m.kcBinding);sourceRoots.push(structuredClone(m.kcBinding))}
    const current=await this.#state(opts);if(current.manifestId!==m.manifestId)fail('PUBLISHED_SNAPSHOT_CHANGED')
    await ensureAuthorized(opts)
    return {vaultId:m.vaultId,root,snapshotId:m.snapshotId,generation:m.generation,sourceDigest:m.snapshotDigest,kcBound:!!m.kcBinding,sourceRoots}
  }
  async #kcRawInventory(state,published,opts){
    const byPath=new Map(published.files.map(f=>[f.path,f])),pair=new Map(),derived=new Map(),header=new Map()
    const raw=published.files.filter(f=>f.path.startsWith('raw/'))
    const rawMime=path=>path.endsWith('.md')?'text/markdown':path.endsWith('.pdf')?'application/pdf':path.endsWith('.png')?'image/png':/\.jpe?g$/i.test(path)?'image/jpeg':path.endsWith('.csv')?'text/csv':path.endsWith('.txt')?'text/plain':'application/octet-stream'
    for(const f of raw){
      if(!f.path.endsWith('.md')||!f.bytes)continue
      const first=f.bytes[3]===13&&f.bytes.subarray(0,5).toString()==='---\r\n'?5:f.bytes.subarray(0,4).toString()==='---\n'?4:0
      if(!first)continue
      const close=f.bytes.indexOf(Buffer.from('\n---'),first-1)
      if(close<0){header.set(f.path,{unverified:true});continue}
      const meta=f.bytes.subarray(first,close).toString('utf8')
      const marker=/^source_sha256:[ \t]*["']?([a-f0-9]{64})["']?[ \t]*\r?$/m.exec(meta)?.[1]
      const sourceFile=/^source_file:[ \t]*["']?([^\r\n"']+)["']?[ \t]*\r?$/m.exec(meta)?.[1]?.trim()
      if(marker||sourceFile||/^source_sha256:/m.test(meta))header.set(f.path,{marker,sourceFile,unverified:true})
    }
    for(const doc of state.documents)for(const v of doc.versions){
      const pairRef={docId:doc.docId,versionId:v.versionId,displayName:v.displayName,active:doc.activeVersionId===v.versionId,archived:doc.archived===true}
      const original=byPath.get(v.kcRawPath)
      if(original&&v.kcRawSha256===v.sha256&&original.sha===v.sha256&&original.path.startsWith('raw/'))
        pair.set(original.path,{classification:'pair-original',pairRef,mime:v.mime})
      const text=byPath.get('raw/'+doc.docId+'/'+v.versionId+'.md')
      if(text&&text.sha===v.extractSha256&&!pair.has(text.path))
        pair.set(text.path,{classification:'pair-derived',pairRef,derivedFrom:original&&original.sha===v.sha256?{path:original.path,sha256:original.sha}:undefined,mime:'text/markdown'})
      // Shared artifacts are not original stock KC extraction caches. Only a
      // receipt admitted by this actual PAIR manifest and exact current hash
      // can classify their associated derivative, never a copied manifest.
      for(const a of v.documentArtifacts??[]){
        if(a.docId!==doc.docId||a.versionId!==v.versionId||a.sourceSha256!==v.sha256)continue
        const prefix=artifactBase(a)+'/'
        if(!a.files.every(f=>f.path.startsWith(prefix)&&byPath.get(f.path)?.sha===f.sha256))continue
        for(const f of a.files){
          if(pair.has(f.path))continue
          const classification=f.kind==='markdown'?'pair-common-derived':f.kind==='manifest'?'pair-artifact-manifest':'pair-artifact-asset'
          pair.set(f.path,{classification,pairRef,derivedFrom:original&&original.sha===v.sha256?{path:original.path,sha256:original.sha}:undefined,mime:f.mime})
        }
      }
    }
    let cacheStatus='missing',cache={}
    if(state.kcCanonical){
      const cached=byPath.get('.ingest_cache.json')
      if(cached?.sourcePath){
        await ensureAuthorized(opts)
        const bytes=await secureRead(cached.sourcePath,cached.size)
        if(sha256(bytes)!==cached.sha)fail('KC_FILE_CHANGED')
        try{
          const value=JSON.parse(bytes.toString('utf8'))
          if(value&&typeof value==='object'&&!Array.isArray(value)){cache=value;cacheStatus='verified'}else cacheStatus='invalid'
        }catch{cacheStatus='invalid'}
      }
      // Verify actual cache source→output mapping and exact source SHA
      // together with the extracted header; never infer from same basename.
      for(const [path,entry] of Object.entries(cache)){
        const source=byPath.get(path),out=byPath.get(entry?.output_md),f=header.get(out?.path)
        if(!source||!source.path.startsWith('raw/')||source.path===out?.path||source.sha!==entry?.sha256||!out?.path.startsWith('raw/')||!out.path.endsWith('.md')||f?.marker!==source.sha||f.sourceFile&&f.sourceFile!==source.path.split('/').at(-1))continue
        const refs=derived.get(out.path)??[];refs.push({path:source.path,sha256:source.sha});derived.set(out.path,refs)
      }
    }
    const rows=raw.map(f=>{
      const registered=pair.get(f.path),relations=derived.get(f.path)??[]
      const verified=relations.length===1?relations[0]:null
      // Do not relabel a registered original even if imported cache purports
      // to say it is derived. Ambiguous native outputs remain unverified.
      const info=registered??(verified?{classification:'kc-derived',derivedFrom:verified,...(pair.get(verified.path)?.classification==='pair-original'?{pairRef:pair.get(verified.path).pairRef}:{})}:header.has(f.path)||relations.length>1||f.path.startsWith('raw/pair-artifacts/')&&f.path.endsWith('.md')?{classification:'raw-unverified-derived'}:f.path.startsWith('raw/assets/')||f.path.startsWith('raw/pair-artifacts/')?{classification:'raw-attachment'}:{classification:'raw-original'})
      return {path:f.path,displayName:info.classification==='pair-original'?info.pairRef.displayName:f.path.split('/').at(-1),size:f.size??f.bytes?.length,sha256:f.sha,mime:info.mime??rawMime(f.path),classification:info.classification,...(info.pairRef?{pairRef:info.pairRef}:{}),...(info.derivedFrom?{derivedFrom:info.derivedFrom}:{})}
    })
    await ensureAuthorized(opts)
    return {rows,cacheStatus}
  }
  async #overviewCounts(m,published,opts){
    const rows=m.kcCanonical?(await this.#kcRawInventory(m,published,opts)).rows:[]
    const managed=m.documents.filter(x=>!x.archived).length
    const raw=rows.filter(x=>x.classification==='raw-original').length
    const unclassified=rows.filter(x=>x.classification==='raw-unverified-derived'||x.classification==='raw-attachment').length
    const pages=published.files.filter(f=>f.path.startsWith('wiki/')&&f.path.toLowerCase().endsWith('.md')&&f.path.split('/').every((part,i)=>!part.startsWith('.')&&(i===0||part!=='raw'))&&!['wiki/index.md','wiki/skill-impact.md'].includes(f.path)).length
    return {rawCount:managed+raw,otherRawCount:unclassified,pageCount:pages}
  }
  async overview(opts={}){
    if(typeof opts.guard!=='function')fail('KC_FULL_LIBRARY_GRANT_REQUIRED')
    const m=await this.#state(opts)
    if(await this.#pendingWriteback())fail('KC_WRITEBACK_RECOVERY_REQUIRED')
    const root=await checkedChildren(this.#root,'snapshots',m.snapshotId);await canonicalDir(join(root,'wiki'))
    if(m.kcBinding)await confirmDir(m.kcBinding)
    let counts=m.overviewCounts
    if(!counts||!['rawCount','otherRawCount','pageCount'].every(key=>Number.isSafeInteger(counts[key])&&counts[key]>=0)){
      // Old manifests remain valid and untouched. Only a selected library may
      // need a read of its own published snapshot; do not scan a bound source.
      if(opts.allowLegacyScan===false)return {status:'select'}
      counts=await this.#overviewCounts(m,await this.#snapshot(m,{...opts,verifyBinding:false}),opts)
    }
    if((await this.#state(opts)).manifestId!==m.manifestId)fail('STATE_CHANGED')
    return {vaultId:m.vaultId,snapshotId:m.snapshotId,...counts,templateId:m.template.templateId,templateLabel:allTemplates(m).find(x=>templateEqual(x,m.template))?.label,updatedAt:m.updatedAt,kcBound:!!m.kcBinding}
  }
  // A folder picker uses collision-free storage names. Restore its actual
  // original relative label only from the committed, checked approval chain;
  // a similarly named file in an imported third-party vault is NOT a receipt.
  async #rawFolderLabels(state,rows,opts){
    const pending=new Map(rows.filter(x=>x.classification==='raw-original'&&/^raw\/folder_[a-f0-9]{32}-\d+-/.test(x.path)).map(x=>[x.path,x])),out=new Map()
    if(!pending.size)return out
    for await(const past of this.#historyEntries(state,opts)){
      const op=past.event?.kcOperation
      if(past.event?.kind!=='approve'||op?.kind!=='ingest-directory'||!Array.isArray(op.admittedSources))continue
      for(const src of op.admittedSources){
        const row=pending.get(src.rawPath)
        if(!row||row.sha256!==src.sha256||row.size!==src.size)continue
        validateCanonicalRelative(src.relativeSource)
        out.set(src.rawPath,src.relativeSource);pending.delete(src.rawPath)
      }
      if(!pending.size)break
    }
    return out
  }
  async listKcRawSources({expectedSnapshotId,signal,guard}={}){
    const opts={signal,guard}
    if(typeof guard!=='function')fail('KC_FULL_LIBRARY_GRANT_REQUIRED')
    const state=await this.#state(opts)
    if(state.snapshotId!==expectedSnapshotId)fail('STATE_CHANGED')
    if(!state.kcCanonical)fail('KC_CANONICAL_REQUIRED')
    const published=await this.#snapshot(state,opts),{rows,cacheStatus}=await this.#kcRawInventory(state,published,opts)
    const labels=await this.#rawFolderLabels(state,rows,opts)
    for(const row of rows)if(labels.has(row.path))row.displayName=labels.get(row.path).split('/').at(-1)
    const count=(...kinds)=>rows.filter(r=>kinds.includes(r.classification)).length
    await ensureAuthorized(opts)
    if((await this.#state(opts)).manifestId!==state.manifestId)fail('STATE_CHANGED')
    return {vaultId:state.vaultId,snapshotId:state.snapshotId,snapshotDigest:state.snapshotDigest,cacheStatus,counts:{total:rows.length,original:count('pair-original','raw-original'),derived:count('pair-derived','kc-derived','pair-common-derived'),attachments:count('raw-attachment','pair-artifact-manifest','pair-artifact-asset'),unverifiedDerived:count('raw-unverified-derived'),registeredOriginal:count('pair-original'),unregisteredOriginal:count('raw-original')},rawSources:rows}
  }
  // A user explicitly selects published raw rows; register immutable PAIR
  // version references, not new KC raw files. No Wiki/graph mutation, parsing,
  // bound-directory write, or model use happens at this boundary.
  async registerKcRawSources({expectedSnapshotId,sources,formats=rawRegistrationFormats,maxBytes=MAX_SOURCE,ownerTask,requestedBy=this.#scope.principal,guard,signal,commitBoundary}={}){
    if(typeof guard!=='function'||typeof commitBoundary!=='function'||requestedBy!==this.#scope.principal||!identifier(ownerTask))fail('KC_FULL_LIBRARY_GRANT_REQUIRED')
    if(!objectId(expectedSnapshotId)||!Array.isArray(formats)||!formats.every(f=>rawRegistrationFormats.includes(f))||!Number.isSafeInteger(maxBytes)||maxBytes<1)fail('INVALID_REQUEST')
    checkRawSelection(sources)
    const opts={guard,signal,commitBoundary}
    return this.#write(opts,async state=>{
      if(state.snapshotId!==expectedSnapshotId)fail('STATE_CHANGED')
      if(!state.kcCanonical)fail('KC_CANONICAL_REQUIRED')
      const tree=await this.#snapshot(state,opts),{rows:inventory}=await this.#kcRawInventory(state,tree,opts)
      const byPath=new Map(inventory.map(x=>[x.path,x])),files=new Map(tree.files.map(x=>[x.path,x]))
      // An unknown path or changed digest is a stale/invalid selection for the
      // whole transaction. Resolve EVERY row before materializing any metadata.
      const requested=sources.map(({path,sha256:digest})=>{
        const row=byPath.get(path);if(!row)fail('KC_SOURCE_NOT_FOUND');if(row.sha256!==digest)fail('KC_SOURCE_MISMATCH');return row
      })
      const labels=await this.#rawFolderLabels(state,requested,opts)
      const documents=[...state.documents],pending=[],rows=[],docVersions=[],seen=new Set()
      for(const row of requested){
        await ensureAuthorized(opts)
        const label=labels.get(row.path),displayName=label?.split('/').at(-1)??row.displayName
        const base={path:row.path,sha256:row.sha256,displayName},exclude=reason=>rows.push({...base,status:'excluded',reason})
        if(seen.has(row.path)){exclude('DUPLICATE_SELECTION');continue}seen.add(row.path)
        const why=rawRegistrationReason(row,formats,maxBytes);if(why){exclude(why);continue}
        if(row.classification==='pair-original'){
          const {docId,versionId}=row.pairRef,ref={docId,versionId}
          await verifyOriginal(this.#root,state,docId,versionId);await evidenceIndex(this.#root,state,docId,versionId)
          rows.push({...base,...ref,active:row.pairRef.active,status:'already-registered'});docVersions.push(ref);continue
        }
        const owners=documents.filter(d=>d.versions.some(v=>v.kcRawPath===row.path))
        if(owners.length>1||owners.some(d=>d.versions.some(v=>v.kcRawPath===row.path&&!v.kcInventorySource)))fail('KC_SOURCE_MISMATCH')
        const old=owners[0]
        if(old?.archived){exclude('DOCUMENT_ARCHIVED');continue}
        if(old&&old.versions.length>=128){exclude('VERSION_LIMIT');continue}
        const f=files.get(row.path)
        await confirmDir(f.sourceParent)
        const bytes=f.bytes??await secureRead(f.sourcePath,maxBytes)
        if(bytes.length!==row.size||sha256(bytes)!==row.sha256)fail('KC_FILE_CHANGED')
        await confirmDir(f.sourceParent);await ensureAuthorized(opts)
        const docId=old?.docId??uuid('doc'),versionId=uuid('v'),ref={docId,versionId}
        const seal=registeredVersion({bytes,versionId,displayName,importedAt:isoNow()},{snapshotId:state.snapshotId,snapshotDigest:state.snapshotDigest,rawPath:row.path,relativeSource:label})
        const anchors=jsonBytes(seal.anchors),version={...seal.version,anchorSha256:sha256(anchors)}
        const doc={...(old??{docId,title:displayName,archived:false,archivedAt:null}),activeVersionId:versionId,versions:[...(old?.versions??[]),version]}
        if(old)documents[documents.indexOf(old)]=doc;else documents.push(doc)
        pending.push({...ref,anchors,newDoc:!old})
        rows.push({...base,...ref,active:true,status:'registered'});docVersions.push(ref)
      }
      const response={vaultId:state.vaultId,snapshotId:state.snapshotId,rows,docVersions}
      await ensureAuthorized(opts)
      if(!pending.length)return {...response,committed:false,generation:state.generation}
      const sourceRoot=await checkedChildren(this.#root,'sources'),created=[],newDocRoots=[]
      let committed=false
      try{
        for(const {docId,versionId,anchors,newDoc} of pending){
          await ensureAuthorized(opts)
          const docRoot=newDoc?await createDir(join(sourceRoot,docId)):await canonicalDir(join(sourceRoot,docId))
          if(newDoc)newDocRoots.push(docRoot)
          const vr=await createDir(join(docRoot.path,versionId));created.push(vr)
          // The previous committed immutable snapshot stores the original;
          // even on filesystems without cloning, do not copy its bytes again.
          await exclusiveWrite(join(vr.path,'anchors.json'),anchors)
          await syncDir(vr.path);await syncDir(docRoot.path)
        }
        await syncDir(sourceRoot)
        const candidate={...state,documents}
        for(const ref of docVersions){
          await ensureAuthorized(opts)
          await verifyOriginal(this.#root,candidate,ref.docId,ref.versionId)
          await evidenceIndex(this.#root,candidate,ref.docId,ref.versionId)
        }
        if(state.kcBinding)await this.#verifyKcBinding(state.kcBinding,state.snapshotDigest,opts)
        const result=await this.#commit(state,{documents,event:{kind:'register-kc-raw',ownerTask,requestedBy,
          sourceSnapshotId:state.snapshotId,sourceSnapshotDigest:state.snapshotDigest,selected:rows.map(({path,sha256,status,reason,docId,versionId})=>({path,sha256,status,reason,docId,versionId}))}},opts,tree)
        committed=true
        return {...response,committed:true,generation:result.manifest.generation,warnings:result.warnings}
      }finally{
        // Only generated and still-pinned private ledger paths may be removed.
        // If a process crashes before CURRENT, unfinished metadata is not visible.
        if(!committed){
          for(const pin of created.reverse()){await confirmDir(pin);await fs.unlink(join(pin.path,'anchors.json')).catch(e=>{if(e.code!=='ENOENT')throw e});await fs.rmdir(pin.path)}
          for(const pin of newDocRoots.reverse()){await confirmDir(pin);await fs.rmdir(pin.path)}
        }
      }
    })
  }
  async listKcRawNotes({docVersions,signal,guard}={}){
    const opts={signal,guard}
    if(typeof guard!=='function')fail('KC_RAW_GRANT_REQUIRED')
    const state=await this.#state(opts),published=await this.#snapshot(state,opts)
    const restricted=docVersions===undefined?null:new Set()
    if(restricted){
      if(!Array.isArray(docVersions))fail('INVALID_SOURCE_SCOPE')
      for(const ref of docVersions){sourceVersion(state,ref.docId,ref.versionId);restricted.add(ref.docId+'/'+ref.versionId)}
    }
    const {rows}=await this.#kcRawInventory(state,published,opts)
    const rawNotes=rows.filter(f=>f.path.endsWith('.md')&&(!restricted||f.pairRef&&restricted.has(f.pairRef.docId+'/'+f.pairRef.versionId))).map(f=>({path:f.path,...(f.pairRef?{docId:f.pairRef.docId,versionId:f.pairRef.versionId}:{})}))
    await ensureAuthorized(opts)
    if((await this.#state(opts)).manifestId!==state.manifestId)fail('STATE_CHANGED')
    return {vaultId:state.vaultId,snapshotId:state.snapshotId,snapshotDigest:state.snapshotDigest,rawNotes}
  }
  async readKcSource({relativePath,expectedSnapshotId,maxBytes=MAX_SOURCE,signal,guard}={}){
    const opts={signal,guard}
    if(typeof guard!=='function'||typeof relativePath!=='string'||!relativePath.startsWith('raw/'))fail('KC_RAW_GRANT_REQUIRED')
    const state=await this.#state(opts)
    if(state.snapshotId!==expectedSnapshotId)fail('STATE_CHANGED')
    const published=await this.#snapshot(state,opts)
    if(!state.kcCanonical)fail('KC_CANONICAL_REQUIRED')
    const f=published.files.find(item=>item.path===relativePath)
    if(!f)fail('KC_SOURCE_NOT_FOUND')
    if(!Number.isSafeInteger(maxBytes)||maxBytes<1||f.size>maxBytes)fail('KC_SOURCE_STREAM_REQUIRED')
    await ensureAuthorized(opts)
    const bytes=f.bytes??await secureRead(f.sourcePath,maxBytes)
    if(sha256(bytes)!==f.sha||bytes.length!==f.size)fail('KC_FILE_CHANGED')
    const {rows}=await this.#kcRawInventory(state,published,opts),row=rows.find(x=>x.path===relativePath)
    if(!row)fail('KC_SOURCE_NOT_FOUND')
    const mime=row.mime,sourceKind=row.classification==='pair-common-derived'?'pair-common-extraction':row.classification==='kc-derived'||row.classification==='pair-derived'?'kc-extracted-markdown':row.classification==='raw-unverified-derived'?'kc-unverified-markdown':relativePath.endsWith('.md')?'kc-raw-markdown':'kc-raw-file'
    await ensureAuthorized(opts)
    if((await this.#state(opts)).manifestId!==state.manifestId)fail('STATE_CHANGED')
    return {...row,mime,sourceKind,bytes}
  }
  async readKcPurpose({expectedSnapshotId,signal,guard}={}){
    const opts={signal,guard}
    if(typeof guard!=='function')fail('KC_FULL_LIBRARY_GRANT_REQUIRED')
    const state=await this.#state(opts)
    if(state.snapshotId!==expectedSnapshotId)fail('STATE_CHANGED')
    if(!state.kcCanonical)fail('KC_CANONICAL_REQUIRED')
    const published=await this.#snapshot(state,opts),file=published.files.find(f=>f.path==='purpose.md')
    if(!file?.bytes)fail('KC_PURPOSE_NOT_FOUND')
    if(sha256(file.bytes)!==file.sha||file.bytes.length!==file.size)fail('KC_FILE_CHANGED')
    await ensureAuthorized(opts)
    if((await this.#state(opts)).manifestId!==state.manifestId)fail('STATE_CHANGED')
    return {path:'purpose.md',sha256:file.sha,size:file.size,bytes:Buffer.from(file.bytes)}
  }
  async #kcHumanStampTarget(state,published,notePath,opts){
    if(!state.kcCanonical)fail('KC_CANONICAL_REQUIRED')
    // Exact file in the sealed canonical tree, never a caller filesystem path.
    if(typeof notePath!=='string'||!notePath.startsWith('wiki/')||!/\.md$/i.test(notePath))fail('KC_HUMAN_STAMP_NOTE_REQUIRED')
    const file=published.files.find(f=>f.path===notePath)
    if(!file)fail('KC_HUMAN_STAMP_NOTE_REQUIRED')
    const bytes=file.bytes??await secureRead(file.sourcePath,file.size)
    if(bytes.length!==file.size||sha256(bytes)!==file.sha)fail('KC_FILE_CHANGED')
    await ensureAuthorized(opts)
    return {path:notePath,snapshotId:state.snapshotId,sha256:file.sha,size:file.size,bytes:Buffer.from(bytes)}
  }
  async readKcHumanStampTarget({notePath,expectedSnapshotId,signal,guard}={}){
    const opts={signal,guard}
    if(typeof guard!=='function')fail('KC_FULL_LIBRARY_GRANT_REQUIRED')
    const state=await this.#state(opts)
    if(!objectId(expectedSnapshotId)||state.snapshotId!==expectedSnapshotId)fail('STATE_CHANGED')
    const result=await this.#kcHumanStampTarget(state,await this.#snapshot(state,opts),notePath,opts)
    if((await this.#state(opts)).manifestId!==state.manifestId)fail('STATE_CHANGED')
    return result
  }
  // Only a separate trusted native human entry may request the original
  // --approve-human operation. Agent/typed generic CLI authority never grants
  // this. A stock stamp still exists only in the private reviewed candidate
  // until the ordinary separate exact human publication approval.
  async prepareKcHumanStamp({notePath,expectedSnapshotId,expectedNoteSha256,reviewer,ownerTask,taskSignal,authorizeHuman,signal,guard,commitBoundary}={}){
    if(typeof guard!=='function'||typeof authorizeHuman!=='function'||reviewer!==this.#scope.principal||
       !objectId(expectedSnapshotId)||typeof expectedNoteSha256!=='string'||!/^[a-f0-9]{64}$/.test(expectedNoteSha256))fail('HUMAN_APPROVAL_REQUIRED')
    const principal=this.#scope.principal
    // Upstream actor grammar forbids colon in the human ID. Preserve valid
    // owner IDs verbatim; for other trusted opaque principals use a stable
    // hash-derived actor, not the OS account or a model-supplied display name.
    const actor='human:'+(/^[A-Za-z0-9._@+-]+$/.test(principal)?principal:'pair-owner-'+sha256(Buffer.from(principal)))
    return this.#prepareKcOperation({operation:{kind:'cli',command:'vault-lint',options:{approveHuman:notePath}},expectedSnapshotId,ownerTask,taskSignal,requestedBy:principal,signal,guard,commitBoundary},
      {expectedNoteSha256,reviewer,actor,authorizeHuman})
  }
  // Full-library native actions are admitted by the trusted host only.
  // A separate exact task/selection guard is mandatory; never pass request
  // paths to these methods or use a mutable external directory as stageRoot.
  #kcScanTargets(tree,targets,allowRaw){
    if(!Array.isArray(targets)||!targets.length||targets.some(x=>typeof x!=='string'))fail('KC_SCAN_TARGET_REQUIRED')
    for(const path of targets){
      if((path==='raw'||path.startsWith('raw/'))&&!allowRaw)fail('KC_RAW_GRANT_REQUIRED')
      if(!tree.directories?.includes(path)&&!tree.files.some(f=>f.path===path&&/\.md$/i.test(path)))fail('KC_SCAN_TARGET_REQUIRED')
    }
  }
  #kcOutputScope(state,ownerTask){
    if(!this.#outputs||!identifier(ownerTask))fail('KC_RESULT_SCOPE_REQUIRED')
    return {principal:state.principal,project:state.project,ownerTask,vaultId:state.vaultId,snapshotId:state.snapshotId,manifestId:state.manifestId}
  }
  async #captureKcOutput(state,ownerTask,taskSignal,kind,streams,normalizePaths,opts){
    return this.#outputs.capture({scope:this.#kcOutputScope(state,ownerTask),taskSignal,kind,streams,normalizePaths,...opts})
  }
  async readKcOutput({receiptId,field,ownerTask,expectedSnapshotId,expectedSha256,offset=0,maxBytes=65536,guard,signal,draftId}={}){
    const opts={guard,signal};if(typeof guard!=='function')fail('KC_RESULT_SCOPE_REQUIRED')
    const state=await this.#state(opts)
    if(expectedSnapshotId!==state.snapshotId){await this.#outputs?.invalidate(state);fail('KC_RESULT_MISMATCH')}
    if(await this.#pendingWriteback())fail('KC_WRITEBACK_RECOVERY_REQUIRED')
    if(draftId!==undefined)await this.#assertArtifactDraftReceipt(state,draftId,ownerTask,opts)
    const result=await this.#outputs.read({scope:{...this.#kcOutputScope(state,ownerTask),...(draftId!==undefined?{draftId}:{})},receiptId,field,expectedSha256,offset,maxBytes,...opts})
    const current=await this.#state(opts)
    if(current.manifestId!==state.manifestId){await this.#outputs.invalidate(current);fail('KC_RESULT_MISMATCH')}
    if(draftId!==undefined)await this.#assertArtifactDraftReceipt(current,draftId,ownerTask,opts)
    return result
  }
  async disposeKcOutput({receiptId,ownerTask,expectedSnapshotId,guard,signal,draftId}={}){
    const opts={guard,signal};if(typeof guard!=='function')fail('KC_RESULT_SCOPE_REQUIRED')
    const state=await this.#state(opts)
    if(expectedSnapshotId!==state.snapshotId){await this.#outputs?.invalidate(state);fail('KC_RESULT_MISMATCH')}
    if(draftId!==undefined)await this.#assertArtifactDraftReceipt(state,draftId,ownerTask,opts)
    return this.#outputs.dispose({scope:{...this.#kcOutputScope(state,ownerTask),...(draftId!==undefined?{draftId}:{})},receiptId,...opts})
  }
  // Internal JSON may be fully rehydrated for original completion/schema
  // verification. Do not send an enlarged inline body to UI/Agent.
  #publicKcOutput(result){
    return result?.outputReceipt&&result.stdout===null?{...result,data:null}:result
  }
  async runKcRead({command,options={},expectedSnapshotId,allowRaw=false,ownerTask,taskSignal,signal,guard}={}){
    const opts={signal,guard}
    if(typeof guard!=='function'||!['vault-query','vault-lint','vault-correct','vault-eval','vault-sanitize-check'].includes(command))fail('KC_FULL_LIBRARY_GRANT_REQUIRED')
    if(command==='vault-correct'&&options.mode!==undefined&&options.mode!=='plan')fail('KC_READ_ONLY')
    if(command==='vault-query'&&options.includeRaw&&!allowRaw)fail('KC_RAW_GRANT_REQUIRED')
    if(command==='vault-lint'&&Object.keys(options).some(k=>!['strict','strictDrift','mentions'].includes(k)))fail('KC_READ_ONLY')
    if(command==='vault-eval'&&Object.keys(options).some(k=>!['suite','scaleNodes','topologyOnly','failBelowMrr','failBelowMultihop','failBelowDupF1','failBelowDeprecationWin'].includes(k)))fail('KC_READ_ONLY')
    if(command==='vault-sanitize-check'&&(options.fix!==undefined&&options.fix!==false||Object.keys(options).some(k=>!['targets','strict','fix'].includes(k))))fail('KC_READ_ONLY')
    const state=await this.#state(opts)
    if(expectedSnapshotId!==undefined&&(!objectId(expectedSnapshotId)||state.snapshotId!==expectedSnapshotId))fail('STATE_CHANGED')
    const published=await this.#snapshot(state,opts)
    if(command==='vault-eval'){
      // Stock retrieval evaluates raw-only BM25 as well as Wiki. The
      // topology/scale-only branch is distinct; do not silently remove raw.
      if((options.topologyOnly!==true||typeof options.suite==='string'&&(options.suite==='raw'||options.suite.startsWith('raw/')))&&!allowRaw)fail('KC_RAW_GRANT_REQUIRED')
      if(options.suite!==undefined&&!published.files.some(f=>f.path===options.suite))fail('KC_EVAL_SUITE_REQUIRED')
    }
    if(command==='vault-sanitize-check')this.#kcScanTargets(published,options.targets,allowRaw)
    let retainedOutput
    try{return await this.#scratch(async job=>{
      const stage=join(job,'kc');await createDir(stage)
      const directories=published.directories??['wiki','raw','raw/assets']
      await writeCanonicalTree(stage,{files:published.files,directories},opts)
      const before=canonicalDigest(await readCanonicalTree(stage,opts))
      const result=await this.#runKc(stage,command,options,opts,{raw:allowRaw===true},{outputScope:{state,ownerTask,taskSignal}})
      retainedOutput=result.outputReceipt?.receiptId
      if(canonicalDigest(await readCanonicalTree(stage,opts))!==before)fail('KC_READ_ONLY_CHANGED_STAGE')
      if((await this.#state(opts)).manifestId!==state.manifestId)fail('STATE_CHANGED')
      return this.#publicKcOutput(result)
    })}catch(e){if(retainedOutput)await this.#outputs.disposeInternal(retainedOutput).catch(()=>{});throw e}
  }
  // Native owner-only persistence of the exact original evaluator's
  // Accepted/Rejected ledger result and the scoped Agent's sanitized dossier.
  // Never pass user-supplied provenance through the generic Agent CLI API.
  async prepareWikiSkillPersistence({expectedSnapshotId,ownerTask,requestedBy=this.#scope.principal,prepareOriginalCandidate,signal,guard,commitBoundary}={}){
    if(typeof guard!=='function'||typeof prepareOriginalCandidate!=='function'||!objectId(expectedSnapshotId)||!identifier(ownerTask))fail('KC_WIKISKILL_PERSISTENCE_GRANT_REQUIRED')
    return this.#prepareKcOperation({operation:{kind:'wikiskill-persistence'},expectedSnapshotId,ownerTask,requestedBy,signal,guard,commitBoundary},null,prepareOriginalCandidate)
  }
  async #verifiedWikiSkillPersistence(candidate,state,published,opts){
    const invalid=()=>fail('KC_WIKISKILL_PERSISTENCE_PROOF_INVALID')
    const digest=x=>typeof x==='string'&&/^[a-f0-9]{64}$/.test(x)
    const record=(x,keys)=>x&&typeof x==='object'&&!Array.isArray(x)&&Object.keys(x).length===keys.length&&keys.every(k=>Object.hasOwn(x,k))
    const checked=(x,keys)=>{if(!record(x,keys))invalid()}
    const ledger='wiki/skill-impact.md'
    if(!candidate||candidate.kind!=='wikiskill-persistence'||candidate.published!==false||candidate.activated!==false||
       typeof candidate.verifyCandidate!=='function'||typeof candidate.dispose!=='function')invalid()
    const result=await candidate.verifyCandidate()
    if(!result||result.kind!=='wikiskill-persistence'||result.published!==false||result.activated!==false||
       result.expectedSnapshotId!==state.snapshotId||result.expectedSnapshotDigest!==state.snapshotDigest||
       result.proposalDigest!==candidate.proposalDigest||!digest(result.proposalDigest)||!Array.isArray(result.changes))invalid()
    // Copy verified data, not a mutable callback-owned object, before sealing.
    const p=structuredClone(result.provenance),changes=structuredClone(result.changes)
    checked(p,['kind','version','snapshotId','snapshotDigest','upstreamCommit','diagnosis','evaluation','dossier','ledger','changeDigests','activated'])
    if(p.kind!=='wikiskill-persistence'||p.version!==1||p.snapshotId!==state.snapshotId||p.snapshotDigest!==state.snapshotDigest||
       p.activated!==false||p.upstreamCommit!==JSON.parse(await secureRead(fileURLToPath(new URL('../runtime/kc-original-source-lock.json',import.meta.url)))).commit||
       sha256(jsonBytes(p))!==result.proposalDigest)invalid()
    checked(p.diagnosis,['reviewDigest','originalReviewDigest','reportSha256','inputDigests','artifactDigests','proposalCount'])
    checked(p.evaluation,['reviewDigest','originalReviewDigest','reportSha256','decision','inputDigests','baselinePassed','candidatePassed','totalCases','originalRecheckReviewDigest','originalRecheckReportSha256'])
    for(const k of ['reviewDigest','originalReviewDigest','reportSha256'])if(!digest(p.diagnosis[k])||!digest(p.evaluation[k]))invalid()
    if(!Number.isSafeInteger(p.diagnosis.proposalCount)||p.diagnosis.proposalCount<1||
       !['ACCEPTED','REJECTED'].includes(p.evaluation.decision)||!digest(p.evaluation.originalRecheckReviewDigest)||!digest(p.evaluation.originalRecheckReportSha256)||
       !['baselinePassed','candidatePassed','totalCases'].every(k=>Number.isSafeInteger(p.evaluation[k])&&p.evaluation[k]>=0)||
       p.evaluation.baselinePassed>p.evaluation.totalCases||p.evaluation.candidatePassed>p.evaluation.totalCases)invalid()
    if(!Array.isArray(p.diagnosis.inputDigests)||![1,2].includes(p.diagnosis.inputDigests.length)||
       !Array.isArray(p.diagnosis.artifactDigests)||p.diagnosis.artifactDigests.length!==2||
       !Array.isArray(p.evaluation.inputDigests)||p.evaluation.inputDigests.length!==3)invalid()
    for(const [i,x] of p.diagnosis.inputDigests.entries()){checked(x,['role','sha256']);if(x.role!==['transcript','errors'][i]||!digest(x.sha256))invalid()}
    for(const x of p.diagnosis.artifactDigests){checked(x,['name','sha256']);if(!digest(x.sha256))invalid()}
    if(p.diagnosis.artifactDigests.map(x=>x.name).sort().join(':')!=='latest_proposals.json:latest_proposals.md')invalid()
    for(const [i,x] of p.evaluation.inputDigests.entries()){checked(x,['role','sha256','bytes']);if(x.role!==['baseline','candidate','suite'][i]||!digest(x.sha256)||!Number.isSafeInteger(x.bytes)||x.bytes<0)invalid()}
    checked(p.dossier,['proposalId','changeDigest','selectedProposalIds','selectedProposalsSha256','instructionSha256']);checked(p.ledger,['path','beforeSha256','afterSha256'])
    if(!identifier(p.dossier.proposalId)||!digest(p.dossier.changeDigest)||!Array.isArray(p.dossier.selectedProposalIds)||!p.dossier.selectedProposalIds.length||p.dossier.selectedProposalIds.some(x=>!identifier(x))||new Set(p.dossier.selectedProposalIds).size!==p.dossier.selectedProposalIds.length||p.dossier.selectedProposalIds.length>p.diagnosis.proposalCount||!digest(p.dossier.selectedProposalsSha256)||!digest(p.dossier.instructionSha256)||p.ledger.path!==ledger||!digest(p.ledger.afterSha256)||
       p.ledger.beforeSha256!==null&&!digest(p.ledger.beforeSha256)||!Array.isArray(p.changeDigests)||p.changeDigests.length!==changes.length)invalid()
    const paths=new Set()
    for(const [i,c] of changes.entries()){
      checked(c,['path','markdown'])
      if(typeof c.path!=='string'||typeof c.markdown!=='string'||!c.markdown.trim()||c.markdown.includes('\0')||
         !['index.md','log.md',ledger].includes(c.path)&&!(c.path.startsWith('wiki/patterns/')&&c.path.endsWith('.md')))invalid()
      if(paths.has(c.path.normalize('NFC').toLowerCase()))invalid()
      paths.add(c.path.normalize('NFC').toLowerCase())
      const d=p.changeDigests[i];checked(d,['path','beforeSha256','afterSha256'])
      if(d.path!==c.path||d.beforeSha256!==(published.files.find(f=>f.path===c.path)?.sha??null)||d.afterSha256!==sha256(Buffer.from(c.markdown,'utf8')))invalid()
    }
    if(!paths.has('index.md')||!paths.has('log.md')||!changes.some(c=>c.path.startsWith('wiki/patterns/'))||changes.at(-1)?.path!==ledger||
       sha256(jsonBytes(changes.slice(0,-1)))!==p.dossier.changeDigest)invalid()
    const old=published.files.find(f=>f.path===ledger),next=changes.at(-1)
    if((old?.sha??null)!==p.ledger.beforeSha256||sha256(Buffer.from(next.markdown,'utf8'))!==p.ledger.afterSha256||p.ledger.afterSha256===p.ledger.beforeSha256)invalid()
    if(old&&(!old.bytes||!next.markdown.startsWith(old.bytes.toString('utf8').replace(/\n+$/,'')+'\n')))invalid()
    // Only previously verified actual original helper output can reach the
    // candidate; no transcript, raw tool call or installed Skill is copied.
    await ensureAuthorized(opts)
    return {changes,provenance:p,proposalDigest:result.proposalDigest}
  }
  async #kcDedupManifest(published,manifestPath,allowRaw,opts){
    validateCanonicalRelative(manifestPath)
    if((manifestPath==='raw'||manifestPath.startsWith('raw/'))&&!allowRaw)fail('KC_RAW_GRANT_REQUIRED')
    const file=published.files.find(f=>f.path===manifestPath)
    if(!file)fail('KC_DEDUP_MANIFEST_REQUIRED')
    const bytes=file.bytes??await secureRead(file.sourcePath,file.size)
    if(bytes.length!==file.size||sha256(bytes)!==file.sha)fail('KC_FILE_CHANGED')
    let manifest
    try{manifest=JSON.parse(bytes.toString('utf8'))}catch{fail('KC_DEDUP_MANIFEST_INVALID')}
    const hex=x=>typeof x==='string'&&/^[a-f0-9]{64}$/.test(x),ids=new Set()
    if(!Buffer.from(bytes.toString('utf8'),'utf8').equals(bytes)||!manifest||manifest.version!=='1.0'||!Array.isArray(manifest.proposals))fail('KC_DEDUP_MANIFEST_INVALID')
    const rows=manifest.proposals.map(p=>{
      if(!p||!objectId(p.id)||ids.has(p.id)||typeof p.reason!=='string'||typeof p.similarity!=='number'||!Number.isFinite(p.similarity)||p.similarity<0||p.similarity>1||
        typeof p.approved!=='boolean'||!hex(p.keep_sha256)||!hex(p.merge_sha256)||p.keep_target===p.merge_source)fail('KC_DEDUP_MANIFEST_INVALID')
      for(const path of [p.keep_target,p.merge_source]){
        validateCanonicalRelative(path)
        if(!path.startsWith('wiki/')||!/\.md$/i.test(path))fail('KC_DEDUP_MANIFEST_INVALID')
      }
      ids.add(p.id)
      return {id:p.id,keep_target:p.keep_target,merge_source:p.merge_source,reason:p.reason,similarity:p.similarity,approved:p.approved,keep_sha256:p.keep_sha256,merge_sha256:p.merge_sha256,
        current:published.files.find(f=>f.path===p.keep_target)?.sha===p.keep_sha256&&published.files.find(f=>f.path===p.merge_source)?.sha===p.merge_sha256}
    })
    await ensureAuthorized(opts)
    return {bytes,sha256:file.sha,manifest,rows}
  }
  async readKcDedupManifest({manifestPath,expectedSnapshotId,allowRaw=false,offset=0,limit=128,guard,signal}={}){
    const opts={guard,signal}
    if(typeof guard!=='function')fail('KC_FULL_LIBRARY_GRANT_REQUIRED')
    if(!Number.isSafeInteger(offset)||offset<0||!Number.isSafeInteger(limit)||limit<1||limit>512)fail('KC_REVIEW_PAGE_INVALID')
    const state=await this.#state(opts)
    if(!state.kcCanonical)fail('KC_CANONICAL_REQUIRED')
    if(!objectId(expectedSnapshotId)||state.snapshotId!==expectedSnapshotId)fail('STATE_CHANGED')
    const exact=await this.#kcDedupManifest(await this.#snapshot(state,opts),manifestPath,allowRaw,opts)
    if(offset>exact.rows.length)fail('KC_REVIEW_PAGE_INVALID')
    const items=exact.rows.slice(offset,offset+limit)
    if((await this.#state(opts)).manifestId!==state.manifestId)fail('STATE_CHANGED')
    return {manifestPath,snapshotId:state.snapshotId,sha256:exact.sha256,proposalCount:exact.rows.length,items,nextOffset:offset+items.length<exact.rows.length?offset+items.length:null}
  }
  async prepareKcDedupApply({manifestPath,expectedSnapshotId,expectedManifestSha256,approvedProposalIds,reviewer,ownerTask,taskSignal,allowRaw=false,authorizeHuman,guard,signal,commitBoundary}={}){
    if(typeof guard!=='function'||typeof authorizeHuman!=='function'||reviewer!==this.#scope.principal||!objectId(expectedSnapshotId)||
      typeof expectedManifestSha256!=='string'||!/^[a-f0-9]{64}$/.test(expectedManifestSha256)||
      !Array.isArray(approvedProposalIds)||!approvedProposalIds.length||approvedProposalIds.some(x=>!objectId(x))||new Set(approvedProposalIds).size!==approvedProposalIds.length)fail('HUMAN_APPROVAL_REQUIRED')
    return this.#prepareKcOperation({operation:{kind:'cli',command:'vault-lint',options:{applyManifest:manifestPath}},expectedSnapshotId,ownerTask,taskSignal,requestedBy:reviewer,allowRaw,guard,signal,commitBoundary},
      null,null,{expectedManifestSha256,approvedProposalIds:[...approvedProposalIds],reviewer,authorizeHuman})
  }
  async prepareKcOperation(input={}){return this.#prepareKcOperation(input)}
  async #prepareKcOperation({operation,authorizedDirectory,expectedSnapshotId,expectedGeneration,allowRaw=false,ownerTask,taskSignal,requestedBy=this.#scope.principal,signal,guard,commitBoundary}={},humanStamp=null,wikiPersistence=null,dedupApproval=null){
    const opts={signal,guard,commitBoundary}
    if(typeof guard!=='function'||!operation||!(['init','import','bind','cli','skill-draft','ingest-directory','pattern-pull'].includes(operation.kind)||operation.kind==='wikiskill-persistence'&&typeof wikiPersistence==='function'))fail('KC_FULL_LIBRARY_GRANT_REQUIRED')
    if(requestedBy!==this.#scope.principal||(ownerTask!==undefined&&!identifier(ownerTask)))fail('SCOPE_REQUIRED')
    return this.#write(opts,async state=>{
      if((expectedSnapshotId!==undefined&&(!objectId(expectedSnapshotId)||state.snapshotId!==expectedSnapshotId))||
         (expectedGeneration!==undefined&&(!Number.isSafeInteger(expectedGeneration)||expectedGeneration<0||state.generation!==expectedGeneration)))fail('STATE_CHANGED')
      const published=await this.#snapshot(state,opts)
      let stampProof=null,stampTarget=null
      if(humanStamp){
        stampTarget=await this.#kcHumanStampTarget(state,published,operation.options.approveHuman,opts)
        if(stampTarget.sha256!==humanStamp.expectedNoteSha256)fail('STATE_CHANGED')
        stampProof={kind:'kc-human-stamp',vaultId:state.vaultId,snapshotId:state.snapshotId,notePath:stampTarget.path,
          noteSha256:stampTarget.sha256,noteBytes:stampTarget.size,reviewer:humanStamp.reviewer,actor:humanStamp.actor,
          principal:state.principal,project:state.project,ownerTask:ownerTask??null}
        await ensureAuthorized(opts)
        let detach=()=>{}
        const aborted=new Promise((_,reject)=>{
          if(!signal)return
          const abort=()=>reject(new CoreFault('OPERATION_CANCELLED'))
          signal.addEventListener('abort',abort,{once:true});detach=()=>signal.removeEventListener('abort',abort)
          if(signal.aborted)abort()
        })
        let approved
        try{approved=await Promise.race([Promise.resolve().then(()=>humanStamp.authorizeHuman({...stampProof,signal})),aborted])}finally{detach()}
        if(approved!==true)fail('HUMAN_APPROVAL_REQUIRED')
        await ensureAuthorized(opts)
        // Callback may have waited; reject any change in the actual bound
        // source before stamping the verified exact note.
        if(state.kcBinding)await this.#verifyKcBinding(state.kcBinding,state.snapshotDigest,opts)
      }
      let dedup=null
      if(dedupApproval){
        const manifestPath=operation.options.applyManifest
        const exact=await this.#kcDedupManifest(published,manifestPath,allowRaw,opts)
        if(exact.sha256!==dedupApproval.expectedManifestSha256)fail('STATE_CHANGED')
        const ids=new Set(dedupApproval.approvedProposalIds),selected=exact.rows.filter(p=>ids.has(p.id))
        if(selected.length!==ids.size||selected.some(p=>!p.current))fail('KC_DEDUP_STALE_PROPOSAL')
        const proof={kind:'kc-dedup-apply',vaultId:state.vaultId,snapshotId:state.snapshotId,manifestPath,manifestSha256:exact.sha256,
          selectedProposals:selected,approvedProposalIds:selected.map(p=>p.id),principal:state.principal,project:state.project,reviewer:dedupApproval.reviewer,ownerTask:ownerTask??null}
        await ensureAuthorized(opts)
        let detach=()=>{}
        const aborted=new Promise((_,reject)=>{if(signal){const abort=()=>reject(new CoreFault('OPERATION_CANCELLED'));signal.addEventListener('abort',abort,{once:true});detach=()=>signal.removeEventListener('abort',abort);if(signal.aborted)abort()}})
        let approved
        try{approved=await Promise.race([Promise.resolve().then(()=>dedupApproval.authorizeHuman({...structuredClone(proof),signal})),aborted])}finally{detach()}
        if(approved!==true)fail('HUMAN_APPROVAL_REQUIRED')
        await ensureAuthorized(opts)
        if(state.kcBinding)await this.#verifyKcBinding(state.kcBinding,state.snapshotDigest,opts)
        // Only the human's selected IDs are flagged in an authorized private
        // copy. The published original manifest remains byte-for-byte intact.
        const selectedManifest={...exact.manifest,proposals:exact.manifest.proposals.map(p=>({...p,approved:ids.has(p.id)}))}
        dedup={...proof,bytes:exact.bytes,selectedBytes:jsonBytes(selectedManifest)}
      }
      const draftId=uuid('draft'),dir=join(await checkedChildren(this.#root,'drafts'),draftId)
      let retainedOutput
      try{
      const result=await this.#scratch(async job=>{
        const stage=join(job,'kc');await createDir(stage)
        let originalResult=null, excluded=[],kcOperation={kind:operation.kind}
        if(['init','import','bind'].includes(operation.kind)){
          // Never replace an existing selected KB with a different source
          // through an import. Use a fresh empty PAIR library.
          if(state.generation!==0||state.documents.length||state.kcBinding||state.event?.kind!=='create'||operation.kind==='init'&&state.kcCanonical)fail('KC_IMPORT_REQUIRES_EMPTY_LIBRARY')
          if(operation.kind==='init'){
            originalResult=await this.#runKc(stage,'vault-init',{},opts,{writeStage:true})
            if(!originalResult.ok)fail('KC_ORIGINAL_COMMAND_FAILED')
          }else{
            if(!authorizedDirectory?.path||!Array.isArray(authorizedDirectory.identity))fail('KC_DIRECTORY_GRANT_REQUIRED')
            const captured=await captureCanonicalDirectory(this.#runtime,authorizedDirectory,stage,{...opts,copyJobRoot:job},operation.kind==='import'?'import-vault':'open-vault')
            excluded=captured.excluded
          }
        }else if(operation.kind==='ingest-directory'){
          if(!state.kcCanonical)fail('KC_CANONICAL_REQUIRED')
          // The authorized directory goes only into a private stage. Preserve
          // original source relative name + byte SHA in the reviewed receipt,
          // assign collision-free top-level raw filenames for the actual KC
          // raw/all scan; do not silently overwrite same basename inputs.
          const input=join(job,'selected-input');await createDir(input)
          const captured=await captureCanonicalDirectory(this.#runtime,authorizedDirectory,input,{...opts,copyJobRoot:job},'ingest-directory')
          const batch=uuid('folder'),admittedSources=[],files=[...published.files]
          for(const [i,f] of captured.files.entries()){
            await ensureAuthorized(opts)
            const basename=f.path.split('/').at(-1),extension=extname(basename),prefix=batch+'-'+String(i+1)+'-'
            let stem=basename.slice(0,basename.length-extension.length)
            while(Buffer.byteLength(prefix+stem+extension)>230&&stem)stem=[...stem].slice(0,-1).join('')
            if(Buffer.byteLength(prefix+stem+extension)>230)fail('KC_SOURCE_NAME_TOO_LONG')
            const rawPath='raw/'+prefix+stem+extension
            admittedSources.push({relativeSource:f.path,rawPath,sha256:f.sha,size:f.size})
            files.push({...f,path:rawPath})
          }
          if(!admittedSources.length)fail('KC_DIRECTORY_NO_SOURCE_FILES')
          kcOperation={kind:'ingest-directory',admittedSources,excluded:captured.excluded}
          excluded=captured.excluded
          await writeCanonicalTree(stage,{files,directories:published.directories},opts)
        }else if(operation.kind==='pattern-pull'){
          if(!state.kcCanonical)fail('KC_CANONICAL_REQUIRED')
          if(Object.keys(operation).some(k=>!['kind','overwrite'].includes(k))||operation.overwrite!==undefined&&typeof operation.overwrite!=='boolean')fail('KC_WORKFLOW_OPERATION_INVALID')
          if(state.kcBinding&&typeof authorizedDirectory?.path==='string'){
            const inside=(a,b)=>{const p=relative(a,b);return !p||!isAbsolute(p)&&p!=='..'&&!p.startsWith('..'+sep)}
            if(inside(state.kcBinding.path,authorizedDirectory.path)||inside(authorizedDirectory.path,state.kcBinding.path))fail('KC_WORKFLOW_ROOT_OVERLAP')
          }
          // The shared directory is an explicit picker-issued read grant.
          // Original workflow receives ONLY our captured local private copies.
          const shared=join(job,'shared-before'),local=join(job,'local-before')
          await createDir(shared);await createDir(local)
          const sharedTree=await captureCanonicalDirectory(this.#runtime,authorizedDirectory,shared,{...opts,copyJobRoot:job},'pattern-pull')
          await writeCanonicalTree(local,published,opts)
          const {prepareLocalPatternWorkflow}=await import('../host/kc-local-workflows.mjs')
          const signal=opts.signal??new AbortController().signal
          let workflow
          try{
            workflow=await prepareLocalPatternWorkflow({kcRoot:this.#runtime.upstream,pythonPath:this.#runtime.python,jobRoot:job,vaultStageRoot:local,sharedStageRoot:shared,operation:{kind:'pull',overwrite:operation.overwrite===true},signal,guard})
            const verified=await workflow.verifyCandidate()
            if(workflow.published!==false||verified.reviewDigest!==workflow.reviewDigest||verified.destinationBeforeDigest!==canonicalDigest(published)||workflow.sourceDigest!==canonicalDigest(sharedTree))fail('KC_WORKFLOW_RESULT_INVALID')
            const candidate=await readCanonicalTree(verified.candidateRoot,opts)
            if(canonicalDigest(candidate)!==verified.destinationAfterDigest)fail('KC_FILE_CHANGED')
            await unchangedRaw(published,candidate,{opts})
            const receipts={}
            for(const field of ['plan','applied'])receipts[field]=await this.#retainPatternReceipt(job,workflow,field,opts)
            originalResult={ok:true,published:false,upstreamCommit:workflow.upstreamCommit,plan:workflow.plan,applied:workflow.applied,outputOverflow:!workflow.planComplete||!workflow.appliedComplete}
            kcOperation={kind:'pattern-pull',overwrite:operation.overwrite===true,upstreamCommit:workflow.upstreamCommit,sourceDigest:workflow.sourceDigest,workflowReviewDigest:workflow.reviewDigest,destinationBeforeDigest:verified.destinationBeforeDigest,destinationAfterDigest:verified.destinationAfterDigest,receipts}
            await writeCanonicalTree(stage,candidate,opts)
            if(canonicalDigest(await readCanonicalTree(stage,opts))!==verified.destinationAfterDigest)fail('KC_FILE_CHANGED')
          }catch(e){if(e instanceof CoreFault)throw e;if(typeof e?.code==='string'&&/^[A-Z0-9_]+$/.test(e.code))fail(e.code);throw e}
          finally{await workflow?.dispose()}
        }else if(operation.kind==='wikiskill-persistence'){
          if(!state.kcCanonical||typeof wikiPersistence!=='function')fail('KC_WIKISKILL_PERSISTENCE_GRANT_REQUIRED')
          let candidate
          try{
            const currentSignal=opts.signal??new AbortController().signal
            candidate=await wikiPersistence({sourceRoot:published.root,sourceSnapshotId:state.snapshotId,sourceDigest:state.snapshotDigest,
              principal:state.principal,project:state.project,ownerTask,guard,signal:currentSignal})
            const verified=await this.#verifiedWikiSkillPersistence(candidate,state,published,opts)
            const next=mergeNativeSkillChanges(published,verified.changes)
            await writeCanonicalTree(stage,next,opts)
            const tree=await readCanonicalTree(stage,opts)
            for(const c of verified.provenance.changeDigests)if(tree.files.find(f=>f.path===c.path)?.sha!==c.afterSha256)fail('KC_FILE_CHANGED')
            if(state.kcBinding)await this.#verifyKcBinding(state.kcBinding,state.snapshotDigest,opts)
            kcOperation={kind:'wikiskill-persistence',proposalDigest:verified.proposalDigest,provenance:verified.provenance}
          }finally{await candidate?.dispose?.()}
        }else if(operation.kind==='skill-draft'){
          if(!state.kcCanonical)fail('KC_CANONICAL_REQUIRED')
          const next=mergeNativeSkillChanges(published,operation.changes)
          await writeCanonicalTree(stage,next,opts)
        }else{
          if(!state.kcCanonical)fail('KC_CANONICAL_REQUIRED')
          const command=operation.command,options=operation.options??{}
          if(!['vault-correct','vault-lint','vault-extract','vault-sanitize-check'].includes(command))fail('KC_COMMAND_NOT_SUPPORTED')
          if(command==='vault-correct'&&(options.mode!=='apply'||typeof options.stale!=='string'||!options.stale.trim()||typeof options.fact!=='string'||!options.fact.trim()))fail('KC_CORRECTION_APPLY_REQUIRED')
          if(command==='vault-lint'&&options.approveHuman&&!stampProof)fail('KC_HUMAN_STAMP_UNQUALIFIED')
          if(command==='vault-lint'&&options.applyManifest&&!dedup)fail('KC_DEDUP_HUMAN_SELECTION_REQUIRED')
          if(command==='vault-lint'&&options.dedupManifest){
            if(Object.keys(options).some(k=>k!=='dedupManifest'))fail('KC_INVALID_OPERATION')
            validateCanonicalRelative(options.dedupManifest)
            const name=options.dedupManifest.normalize('NFC').toLowerCase()
            if(name==='raw'||name.startsWith('raw/')||!name.endsWith('.json')||
              published.files.some(f=>f.path.normalize('NFC').toLowerCase()===name)||published.directories.includes(options.dedupManifest))fail('KC_DEDUP_NEW_MANIFEST_REQUIRED')
          }
          if(command==='vault-sanitize-check'){
            if(options.fix!==true)fail('KC_READ_ONLY')
            this.#kcScanTargets(published,options.targets,allowRaw)
          }
          await writeCanonicalTree(stage,published,opts)
          if(dedup)await atomicWrite(join(stage,dedup.manifestPath),dedup.selectedBytes)
          originalResult=await this.#runKc(stage,command,options,opts,{writeStage:true,raw:true,...(stampProof?{humanApproval:true,actor:stampProof.actor}:{})},{completeJson:['vault-lint','vault-correct','vault-sanitize-check'].includes(command)&&(!!dedup||!!options.dedupManifest||!!taskSignal),outputScope:{state,ownerTask,taskSignal}})
          retainedOutput=originalResult.outputReceipt?.receiptId
          // Lint may return nonzero with known residual findings; the exact
          // resulting tree (not a false success flag) goes to human review.
          const completion=originalCompletion(command,originalResult)
          if(!completion)fail('KC_ORIGINAL_COMMAND_FAILED')
          if(command==='vault-correct'&&(originalResult.data?.applied!==true||originalResult.data?.cas_conflict!==false||originalResult.data?.errors?.length))fail('KC_ORIGINAL_COMMAND_FAILED')
          if(dedup){
            const applied=originalResult.data?.applied
            if(originalResult.exitCode!==0||originalResult.data?.success!==true||originalResult.data.applied_count!==dedup.selectedProposals.length||!Array.isArray(applied)||applied.length!==dedup.selectedProposals.length||
              applied.some((a,i)=>a?.id!==dedup.selectedProposals[i].id||a.keep_target!==dedup.selectedProposals[i].keep_target||a.merge_source!==dedup.selectedProposals[i].merge_source||!Array.isArray(a.rewritten_files)||a.rewritten_files.some(p=>typeof p!=='string')))fail('KC_ORIGINAL_COMMAND_FAILED')
            await atomicWrite(join(stage,dedup.manifestPath),dedup.bytes)
          }
          kcOperation={kind:'cli',command,mode:options.mode??null,exitCode:originalResult.exitCode,completion,upstreamCommit:originalResult.upstreamCommit,options:command==='vault-extract'?Object.fromEntries(['ref','maxRows','force','rebuildCache'].filter(k=>Object.hasOwn(options,k)).map(k=>[k,options[k]])):command==='vault-lint'?Object.fromEntries(['fix','migrateSources','migrateV03','portableLinks','strict','strictDrift','mentions','dedupManifest','applyManifest'].filter(k=>Object.hasOwn(options,k)).map(k=>[k,options[k]])):command==='vault-sanitize-check'?{targets:[...options.targets],strict:options.strict===true,fix:true}:{target:options.target??null,auto:options.auto===true,factSha256:sha256(Buffer.from(options.fact)),staleSha256:options.stale===undefined?null:sha256(Buffer.from(options.stale)),replacementSha256:options.replacement===undefined?null:sha256(Buffer.from(options.replacement))}}
        }
        if(operation.kind==='cli'&&operation.command==='vault-lint'&&operation.options?.dedupManifest){
          const path=operation.options.dedupManifest
          const stageTree=await readCanonicalTree(stage,opts),manifest=await this.#kcDedupManifest(stageTree,path,false,opts),stock=originalResult.data
          if(originalResult.exitCode!==0||stock?.success!==true||stock.proposal_count!==manifest.rows.length||!Array.isArray(stock.proposals)||
             sha256(jsonBytes(stock.proposals))!==sha256(jsonBytes(manifest.manifest.proposals))||manifest.rows.some(p=>p.approved))fail('KC_DEDUP_MANIFEST_INVALID')
          // Stock output includes the scratch absolute vault_path; original
          // apply ignores that informational field. Retain exact proposal
          // fields/hashes in a portable reviewed artifact without private paths.
          const portable=jsonBytes({...manifest.manifest,vault_path:'<selected-vault>'})
          await atomicWrite(join(stage,path),portable)
          kcOperation={...kcOperation,dedupManifest:{path,proposalCount:manifest.rows.length,originalSha256:manifest.sha256,manifestSha256:sha256(portable)}}
        }
        const tree=await readCanonicalTree(stage,opts)
        if(!tree.directories.includes('wiki')||!tree.files.some(f=>f.path==='index.md'))fail('KC_VAULT_LAYOUT_INVALID')
        // Correction/lint must not rewrite existing raw/source bytes. Extraction
        // may change derived data only via a separately approved revision.
        if(operation.kind==='cli'){const revisions=await unchangedRaw(published,tree,{extraction:operation.command==='vault-extract',opts});if(revisions.length)kcOperation={...kcOperation,derivativeRevisions:revisions}}
        if(['skill-draft','wikiskill-persistence','ingest-directory','pattern-pull'].includes(operation.kind))await unchangedRaw(published,tree,{opts})
        const changes=canonicalChanges(published,tree)
        if(operation.kind==='cli'&&operation.command==='vault-sanitize-check'){
          const report=originalResult.data,actual=changes.map(c=>c.path).sort(),fixed=[...report.fixed_files].sort()
          if(report.fix!==true||changes.some(c=>c.directory||c.kind!=='modified'||!/^wiki\/(?:concepts|patterns)\/.+\.md$/i.test(c.path))||
            sha256(jsonBytes(actual))!==sha256(jsonBytes(fixed)))fail('KC_SANITIZE_RESULT_INVALID')
          kcOperation={...kcOperation,sanitizerReportSha256:sha256(jsonBytes(report)),fixedFiles:actual,residualViolationCount:report.violation_count}
        }
        if(dedup){
          const actual=tree.files.find(f=>f.path===dedup.manifestPath),applied=originalResult.data.applied
          const admitted=new Set(['index.md','log.md',...applied.flatMap(a=>[a.keep_target,a.merge_source,...a.rewritten_files])])
          if(actual?.sha!==dedup.manifestSha256||!changes.length||dedup.selectedProposals.some(p=>!changes.some(c=>c.path===p.merge_source&&c.kind==='deleted'))||
             changes.some(c=>c.path===dedup.manifestPath||c.directory||!admitted.has(c.path)||!['index.md','log.md'].includes(c.path)&&!/^wiki\/.+\.md$/i.test(c.path)))fail('KC_DEDUP_RESULT_INVALID')
          kcOperation={...kcOperation,dedupApproval:{manifestPath:dedup.manifestPath,manifestSha256:dedup.manifestSha256,approvedProposalIds:dedup.approvedProposalIds,
            selectedProposals:dedup.selectedProposals,selectionSha256:sha256(dedup.selectedBytes),reviewer:dedup.reviewer,
            originalResultSha256:sha256(jsonBytes(originalResult.data))}}
        }
        if(stampProof){
          const result=originalResult?.data,stamped=tree.files.find(f=>f.path===stampProof.notePath)
          if(originalResult.exitCode!==0||result?.success!==true||result.file!==stampProof.notePath||result.actor!==stampProof.actor||
             !['human-reviewed','machine-confirmed','unverified'].includes(result.trust_tier)||!Array.isArray(result.verified)||
             !result.verified.some(v=>v?.by===stampProof.actor&&typeof v.at==='string'&&/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}Z$/.test(v.at)&&Number.isFinite(Date.parse(v.at)))||
             !stamped||changes.some(c=>c.directory||c.path!==stampProof.notePath||c.kind!=='modified'||c.beforeSha!==stampProof.noteSha256)||changes.length>1)fail('KC_HUMAN_STAMP_RESULT_INVALID')
          const output=stamped.bytes??await secureRead(stamped.sourcePath,stamped.size)
          // Verify unchanged body bytes from the stock frontmatter boundary,
          // not a reimplementation of the original YAML/stamp algorithm.
          const body=bytes=>{
            const m=/^(?:\uFEFF)?---[ \t]*(\r?\n)(?:[\s\S]*?\r?\n)?---[ \t]*(?:\r?\n|$)([\s\S]*)$/.exec(bytes.toString('utf8'))
            if(!m||!Buffer.from(bytes.toString('utf8'),'utf8').equals(bytes))fail('KC_HUMAN_STAMP_RESULT_INVALID')
            return Buffer.from(m[2],'utf8')
          }
          if(sha256(output)!==stamped.sha||!body(stampTarget.bytes).equals(body(output)))fail('KC_HUMAN_STAMP_RESULT_INVALID')
          kcOperation={...kcOperation,options:{approveHuman:stampProof.notePath},humanReview:{...stampProof,trustTier:result.trust_tier,
            verified:result.verified,stampedNoteSha256:stamped.sha,receiptSha256:sha256(jsonBytes({file:result.file,actor:result.actor,trust_tier:result.trust_tier,verified:result.verified}))}}
        }
        // Binding an exact same-content original directory is still an
        // explicit meaningful authorization/metadata transition. Other true
        // no-op operations do not write a draft, journal or CURRENT.
        if(!changes.length&&operation.kind!=='bind'){
          if(operation.kind==='pattern-pull'&&(taskSignal||originalResult?.outputOverflow)){
            const streams=['plan','applied'].map(field=>({field,source:()=>createReadStream(join(job,'kc-pattern-'+field+'.json')),
              expectedBytes:kcOperation.receipts[field].bytes,expectedSha256:kcOperation.receipts[field].sha256}))
            // Keep exactly the already normalized stock plan/apply files
            // only for real no-op output; no synthetic draft or CURRENT.
            const outputReceipt=await this.#captureKcOutput(state,ownerTask,taskSignal,'pattern-pull',streams,[],opts)
            retainedOutput=outputReceipt.receiptId;originalResult={...originalResult,outputReceipt}
          }
          return {unchanged:true,originalResult,kcOperation:{...kcOperation,excluded}}
        }
        if(state.kcBinding&&changes.length)reviewedWritebackChanges(changes,kcOperation)
        await ensureAuthorized(opts);await createDir(dir)
        if(operation.kind==='pattern-pull'){
          for(const field of ['plan','applied'])await fs.rename(join(job,'kc-pattern-'+field+'.json'),join(dir,'kc-pattern-'+field+'.json'))
          await syncDir(dir)
        }
        const next=await this.#newStage(dir,tree.files,{kcCanonical:true,directories:tree.directories,opts})
        return {stage:next,originalResult,kcOperation:{...kcOperation,excluded}}
      })
      if(result.unchanged)return {unchanged:true,committed:false,published:false,baseGeneration:state.generation,baseSnapshotId:state.snapshotId,originalResult:this.#publicKcOutput(result.originalResult),kcOperation:result.kcOperation}
      const d={draftId,baseGeneration:state.generation,baseManifestId:state.manifestId,template:state.template,kcCanonical:true,status:'draft',mode:'kc-native',selectedEvidence:[],requestedBy,project:state.project,ownerTask:ownerTask??null,baseSnapshotId:state.snapshotId,stageId:result.stage.id,stageDigest:result.stage.digest,kcOperation:result.kcOperation,...(operation.kind==='bind'?{kcBinding:boundSourceRecord(authorizedDirectory)}:{}),createdAt:isoNow(),reviewDigest:null}
      const receipt=await this.#saveDraft(dir,d,opts)
      return {...draftSummary(d),originalResult:this.#publicKcOutput(result.originalResult),...receipt}
      }catch(e){if(retainedOutput)await this.#outputs.disposeInternal(retainedOutput).catch(()=>{});throw e}
    })
  }
  async #retainPatternReceipt(dir,workflow,field,opts){
    const total=workflow[field+'Bytes'],expected=workflow[field+'Sha256']
    if(!Number.isSafeInteger(total)||total<1||typeof expected!=='string'||!/^[a-f0-9]{64}$/.test(expected))fail('KC_WORKFLOW_RESULT_INVALID')
    const output=await fs.open(join(dir,'kc-pattern-'+field+'.json'),'wx',0o600),hash=createHash('sha256')
    let offset=0
    try{
      while(offset<total){
        await ensureAuthorized(opts)
        const page=await workflow.readOriginalResult({field,offset,maxBytes:64*1024})
        if(page.offset!==offset||page.totalBytes!==total||page.encoding!=='base64'||page.sha256!==expected||page.reviewDigest!==workflow.reviewDigest)fail('KC_WORKFLOW_RESULT_INVALID')
        const bytes=Buffer.from(page.data,'base64')
        if(!bytes.length||offset+bytes.length>total||(page.nextOffset??null)!==(offset+bytes.length===total?null:offset+bytes.length))fail('KC_WORKFLOW_RESULT_INVALID')
        hash.update(bytes)
        let written=0;while(written<bytes.length)written+=(await output.write(bytes,written,bytes.length-written,null)).bytesWritten
        offset+=bytes.length
      }
      if(hash.digest('hex')!==expected)fail('KC_FILE_CHANGED')
      await output.sync()
    }finally{await output.close()}
    await syncDir(dir);return {bytes:total,sha256:expected}
  }
  async readKcPatternResult({draftId,field,offset=0,maxBytes=64*1024,expectedWorkflowReviewDigest,signal,guard}={}){
    const opts={signal,guard}
    if(typeof guard!=='function'||!['plan','applied'].includes(field)||!Number.isSafeInteger(offset)||offset<0||!Number.isSafeInteger(maxBytes)||maxBytes<1||maxBytes>64*1024)fail('KC_REVIEW_PAGE_INVALID')
    const state=await this.#state(opts),{d,dir}=await this.#draft(draftId);this.#assertDraft(state,d)
    if(d.kcOperation?.kind!=='pattern-pull'||d.kcOperation.workflowReviewDigest!==expectedWorkflowReviewDigest)fail('KC_REVIEW_PAGE_INVALID')
    const receipt=d.kcOperation.receipts[field]
    if(offset>receipt.bytes)fail('KC_REVIEW_PAGE_INVALID')
    // A per-response page is not a cap on the complete original receipt.
    // Verify full stored file bytes by streaming; retain only the requested page.
    const path=join(dir,'kc-pattern-'+field+'.json')
    const before=await fs.lstat(path,{bigint:true})
    if(!before.isFile()||before.isSymbolicLink()||before.nlink!==1n||before.size!==BigInt(receipt.bytes))fail('KC_FILE_CHANGED')
    const fd=await fs.open(path,'r'),hash=createHash('sha256'),buffer=Buffer.alloc(64*1024),chunks=[]
    let count=0
    try{
      const first=await fd.stat({bigint:true})
      if(first.dev!==before.dev||first.ino!==before.ino||!first.isFile()||first.nlink!==1n)fail('KC_FILE_CHANGED')
      for(;;){
        await ensureAuthorized(opts)
        const {bytesRead}=await fd.read(buffer,0,buffer.length,null);if(!bytesRead)break
        const bytes=buffer.subarray(0,bytesRead);hash.update(bytes)
        const start=Math.max(0,offset-count),end=Math.min(bytesRead,offset+maxBytes-count)
        if(end>start)chunks.push(Buffer.from(bytes.subarray(start,end)))
        count+=bytesRead
      }
      const final=await fd.stat({bigint:true}),named=await fs.lstat(path,{bigint:true})
      if(count!==receipt.bytes||hash.digest('hex')!==receipt.sha256||final.dev!==before.dev||final.ino!==before.ino||final.size!==before.size||final.mtimeNs!==before.mtimeNs||final.ctimeNs!==before.ctimeNs||final.nlink!==1n||named.isSymbolicLink()||named.ino!==before.ino||named.dev!==before.dev)fail('KC_FILE_CHANGED')
    }finally{await fd.close()}
    await ensureAuthorized(opts);if((await this.#state(opts)).manifestId!==state.manifestId)fail('STATE_CHANGED')
    const bytes=Buffer.concat(chunks)
    return {offset,totalBytes:receipt.bytes,nextOffset:offset+bytes.length<receipt.bytes?offset+bytes.length:null,encoding:'base64',data:bytes.toString('base64'),sha256:receipt.sha256,workflowReviewDigest:d.kcOperation.workflowReviewDigest}
  }
  async exportKc({authorizedDirectory,folderName,signal,guard}={}){
    const opts={signal,guard},state=await this.#state(opts),published=await this.#snapshot(state,opts)
    if(!state.kcCanonical||typeof guard!=='function')fail('KC_DIRECTORY_GRANT_REQUIRED')
    const perform=options=>exportCanonicalDirectory(this.#runtime,published.root,authorizedDirectory,folderName,state.snapshotDigest,options,{selectionPurpose:'export-vault'})
    const result=process.platform==='win32'?await withVerifiedExportScratch(fn=>this.#scratch(fn),job=>perform({...opts,copyJobRoot:job})):await perform(opts)
    return {...result,vaultId:state.vaultId,snapshotId:state.snapshotId}
  }
  // One shared sealed source admission path for ordinary immediate imports
  // and explicitly reviewed imports into a bound original KC directory.
  async #admitFile(state,{authorizedPath,fileName,docId},published,opts,owned){
    let additional=null
    try{sourceName(fileName)}catch(e){if(!state.kcCanonical||e?.code!=='FORMAT_UNSUPPORTED')throw e;additional=nativeRawInput(fileName)}
    const id=docId?requireId(docId):uuid('doc'),prior=state.documents.find(x=>x.docId===id)
    if(docId&&!prior)fail('DOCUMENT_NOT_FOUND')
    if(prior?.archived)fail('DOCUMENT_ARCHIVED')
    if(prior&&prior.versions.length>=128)fail('VERSION_LIMIT')
    await ensureAuthorized(opts)
    const source=await secureRead(authorizedPath,MAX_SOURCE);await ensureAuthorized(opts)
    const digest=sha256(source)
    if(prior?.versions.some(v=>v.sha256===digest)){
      const old=prior.versions.find(v=>v.sha256===digest)
      return {duplicate:{docId:id,versionId:old.versionId,sha256:digest,parseState:old.parseState,coverage:old.coverage,...(old.kcRawPath?{kcRawPath:old.kcRawPath,kcRawSha256:old.kcRawSha256}:{}),...(old.visualCoverage?{visualCoverage:old.visualCoverage}:{}),duplicate:true}}
    }
    const versionId=uuid('v')
    const result=additional?{...additional,bytes:source,sha256:digest,markdown:Buffer.from('# Original registered; invoke the original KC extractor or authorized native file tools.\n'),anchors:[{anchorId:'file',locatorType:'file',locator:{display:'Original file'},locatorQuality:'file-level',snippet:''}],parseState:'failed',coverage:{kind:'unavailable',textOnly:true,warnings:['KC_NATIVE_RAW_REGISTERED_NOT_PARSED']},assets:[]}:await this.#scratch(job=>extractSource(this.#runtime,{job,fileName,bytes:source},opts))
    const sourceRoot=await checkedChildren(this.#root,'sources'),docRoot=owned&&!prior?await createDir(join(sourceRoot,id)):await directory(join(sourceRoot,id),{create:true})
    if(owned&&!prior)owned.push(docRoot)
    const versionRoot=await createDir(join(docRoot.path,versionId))
    const anchors=jsonBytes(result.anchors)
    await exclusiveWrite(join(versionRoot.path,'original.'+result.format),result.bytes)
    await exclusiveWrite(join(versionRoot.path,'extracted.md'),result.markdown)
    await exclusiveWrite(join(versionRoot.path,'anchors.json'),anchors)
    if(result.assets.length){
      const assetsDir=await createDir(join(versionRoot.path,'assets'))
      for(const a of result.assets){await ensureAuthorized(opts);await exclusiveWrite(join(assetsDir.path,a.assetId+a.extension),a.bytes)}
      await syncDir(assetsDir.path)
    }
    await syncDir(versionRoot.path);await syncDir(docRoot.path);await syncDir(sourceRoot)
    const kcRawPath=published?'raw/pair-'+id+'-'+versionId+'.'+result.format:null
    const v={versionId,displayName:result.fileName,sha256:result.sha256,size:result.bytes.length,format:result.format,mime:result.mime,importedAt:isoNow(),parseState:result.parseState,coverage:result.coverage,...(kcRawPath?{kcRawPath,kcRawSha256:result.sha256}:{}),...(result.visualCoverage?{visualCoverage:result.visualCoverage}:{}),anchorCount:result.anchors.length,anchorSha256:sha256(anchors),extractSha256:sha256(result.markdown)}
    const doc={docId:id,title:prior?.title||result.fileName,archived:false,archivedAt:null,activeVersionId:versionId,versions:[...(prior?.versions||[]),v]}
    const documents=state.documents.filter(x=>x.docId!==id).concat(doc)
    const entry=kcRawPath?{path:kcRawPath,sha:digest,size:source.length,sourcePath:join(versionRoot.path,'original.'+result.format),sourceParent:versionRoot}:null
    return {id,doc,v,documents,entry}
  }
  // A committed CURRENT authenticates its bounded receipt index. The immutable
  // manifest's receipt digest binds its batch, input fingerprint and every row.
  // No scan of old snapshots, external retry, or separately committed sidecar.
  async #batchReceipt(state,batchId,opts){
    if(typeof batchId!=='string'||!/^([0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12})$/.test(batchId))fail('INVALID_BATCH_ID')
    const ref=state.importBatches?.[batchId]
    if(!ref)return null
    requireId(ref.manifestId)
    const stored=ref.manifestId===state.manifestId?state:await readJson(join(await checkedChildren(this.#root,'manifests'),ref.manifestId+'.json'),MAX_META)
    const e=stored.event,r=e?.receipt
    if(stored.manifestId!==ref.manifestId||stored.vaultId!==state.vaultId||e?.kind!=='document-batch'||r?.batchId!==batchId||
       r.snapshotId!==stored.snapshotId||r.generation!==stored.generation||sha256(jsonBytes(r))!==ref.receiptSha256)fail('IMPORT_RECEIPT_CHANGED')
    await ensureAuthorized(opts);return r
  }
  async importBatchStatus({batchId,...opts}){
    const state=await this.#state(opts)
    if(typeof opts.guard!=='function'||!state.kcCanonical||state.kcBinding)fail('KC_BOUND_OPERATION_UNQUALIFIED')
    const receipt=await this.#batchReceipt(state,batchId,opts)
    await ensureAuthorized(opts);return receipt?{found:true,receipt:{...receipt,committed:true}}:{found:false}
  }
  async importFiles({batchId,expectedSnapshotId,files,signal,guard,commitBoundary}){
    const opts={signal,guard,commitBoundary}
    if(typeof guard!=='function'||!objectId(expectedSnapshotId)||!Array.isArray(files)||!files.length||files.length>16)fail('INVALID_REQUEST')
    // Rows supplied by the authorized host carry private scratch paths, not
    // browser paths. Bind every row (including rejected ones) to its input.
    let total=0
    for(const f of files){
      if(!f||typeof f.fileName!=='string'||f.fileName.length>240||!Number.isSafeInteger(f.size)||f.size<0||
          !/^[0-9a-f]{64}$/.test(f.sha256)||f.rejectedCode!==undefined&&!['FILE_NOT_SUPPORTED','INVALID_UPLOAD_SIZE','INVALID_SOURCE_NAME'].includes(f.rejectedCode))fail('INVALID_REQUEST')
      total+=f.size
    }
    if(total>MAX_SOURCE)fail('REQUEST_TOO_LARGE')
    const fingerprint=sha256(jsonBytes(files.map(f=>[f.fileName,f.size,f.sha256])))
    return this.#write(opts,async state=>{
      if(!state.kcCanonical||state.kcBinding)fail('KC_BOUND_OPERATION_UNQUALIFIED')
      const previous=await this.#batchReceipt(state,batchId,opts)
      if(previous){
        if(previous.fingerprint!==fingerprint||previous.baseSnapshotId!==expectedSnapshotId)fail('IMPORT_BATCH_CONFLICT')
        return {...previous,committed:true,replayed:true,warnings:[]}
      }
      if(state.snapshotId!==expectedSnapshotId)fail('PUBLISHED_VIEW_CHANGED')
      const rows=[],entries=[],owned=[]
      let documents=state.documents,published,publishedCurrent=false
      try{
        for(const [index,f] of files.entries()){
          await ensureAuthorized(opts)
          if(f.rejectedCode){rows.push({index,status:'rejected',code:f.rejectedCode});continue}
          published??=await this.#snapshot(state,opts)
          const admitted=await this.#admitFile({...state,documents},{authorizedPath:f.authorizedPath,fileName:f.fileName},published,opts,owned)
          const {id,v,entry}=admitted
          if(!entry||v.sha256!==f.sha256||v.size!==f.size)fail('KC_FILE_CHANGED')
          documents=admitted.documents;entries.push(entry)
          rows.push({index,status:'imported',docId:id,versionId:v.versionId,sha256:v.sha256,size:v.size,parseState:v.parseState})
        }
        if(!entries.length)return {batchId,snapshotId:state.snapshotId,committed:false,rows,warnings:[]}
        const manifestId=uuid('m'),snapshotId=uuid('snap'),snap=await createDir(join(await checkedChildren(this.#root,'snapshots'),snapshotId))
        owned.push(snap)
        await writeCanonicalTree(snap.path,{files:[...published.files,...entries],directories:published.directories},opts)
        const tree=await readCanonicalTree(snap.path,opts),snapshotDigest=canonicalDigest(tree)
        if(snapshotDigest!==canonicalDigest({files:[...published.files,...entries],directories:published.directories}))fail('KC_FILE_CHANGED')
        await syncDir(join(this.#root.path,'snapshots'))
        const receipt={batchId,fingerprint,baseSnapshotId:state.snapshotId,snapshotId,generation:state.generation+1,rows}
        const importBatches={...(state.importBatches??{}),[batchId]:{manifestId,receiptSha256:sha256(jsonBytes(receipt))}}
        const commit=await this.#commit(state,{documents,importBatches,snapshotId,snapshotDigest,event:{kind:'document-batch',receipt}},opts,tree,manifestId)
        publishedCurrent=true
        return {...receipt,committed:true,warnings:commit.warnings}
      }finally{
        // Only unpublished, freshly allocated PAIR private paths. If a rename
        // crossed the boundary before an error, CURRENT is authoritative;
        // leave objects for recovery whenever publication cannot be proved absent.
        if(!publishedCurrent&&owned.length){
          let knownAbsent=false
          try{knownAbsent=(await readState(this.#root)).manifestId===state.manifestId}catch{}
          if(knownAbsent)for(const pin of owned.reverse()){
            try{await confirmDir(pin);await fs.rm(pin.path,{recursive:true,force:false})}catch{}
          }
        }
      }
    })
  }
  async importFile({authorizedPath,fileName,docId,signal,guard,commitBoundary}){
    const opts={signal,guard,commitBoundary}
    return this.#write(opts,async(state)=>{
      if(state.kcBinding)fail('KC_BOUND_OPERATION_UNQUALIFIED')
      const published=state.kcCanonical?await this.#snapshot(state,opts):null
      const admitted=await this.#admitFile(state,{authorizedPath,fileName,docId},published,opts)
      if(admitted.duplicate)return admitted.duplicate
      const {id,v,documents,entry}=admitted
      let canonical={},statsTree
      if(entry){
        const snapshotId=uuid('snap'),snap=join(await checkedChildren(this.#root,'snapshots'),snapshotId)
        await createDir(snap)
        await writeCanonicalTree(snap,{files:[...published.files,entry],directories:published.directories},opts)
        const tree=await readCanonicalTree(snap,opts)
        if(tree.files.find(f=>f.path===entry.path)?.sha!==v.sha256)fail('KC_FILE_CHANGED')
        await syncDir(join(this.#root.path,'snapshots'))
        canonical={snapshotId,snapshotDigest:canonicalDigest(tree)};statsTree=tree
      }
      const commit=await this.#commit(state,{documents,...canonical,event:{kind:'import',docId:id,versionId:v.versionId,parseState:v.parseState,...(v.kcRawPath?{kcRawPath:v.kcRawPath,kcRawSha256:v.sha256}:{} )}},opts,statsTree)
      return {docId:id,...v,generation:commit.manifest.generation,commitId:commit.manifest.manifestId,commitSha256:sha256(jsonBytes(commit.manifest)),committed:true,warnings:commit.warnings}
    })
  }
  async prepareKcFileImport({authorizedPath,fileName,docId,expectedSnapshotId,ownerTask,requestedBy=this.#scope.principal,signal,guard,commitBoundary}={}){
    const opts={signal,guard,commitBoundary}
    if(typeof guard!=='function'||!objectId(expectedSnapshotId)||!identifier(ownerTask)||requestedBy!==this.#scope.principal)fail('KC_FULL_LIBRARY_GRANT_REQUIRED')
    return this.#write(opts,async state=>{
      if(!state.kcCanonical||!state.kcBinding)fail('KC_BOUND_OPERATION_UNQUALIFIED')
      if(state.snapshotId!==expectedSnapshotId)fail('STATE_CHANGED')
      const published=await this.#snapshot(state,opts)
      const admitted=await this.#admitFile(state,{authorizedPath,fileName,docId},published,opts)
      if(admitted.duplicate){
        const {docId:existingDocId,versionId}=admitted.duplicate,{v}=sourceVersion(state,existingDocId,versionId)
        await this.#verifyKcFileVersion(state,existingDocId,v,published,opts)
        return admitted.duplicate
      }
      const {id,doc,v,entry}=admitted
      if(!entry||entry.sha!==v.sha256||entry.size!==v.size||published.files.some(f=>f.path===entry.path))fail('KC_FILE_CHANGED')
      const draftId=uuid('draft'),dir=join(await checkedChildren(this.#root,'drafts'),draftId)
      await ensureAuthorized(opts);await createDir(dir)
      const stage=await this.#newStage(dir,[...published.files,entry],{kcCanonical:true,directories:published.directories,opts})
      const fileImport={docId:id,documentTitle:doc.title,...v}
      const kcOperation={kind:'ingest-file',fileImport,sourceSha256:v.sha256,retainsOriginals:true}
      const d={draftId,baseGeneration:state.generation,baseManifestId:state.manifestId,template:state.template,kcCanonical:true,status:'draft',mode:'kc-native',selectedEvidence:[],
        requestedBy,project:state.project,ownerTask,baseSnapshotId:state.snapshotId,stageId:stage.id,stageDigest:stage.digest,kcOperation,createdAt:isoNow(),reviewDigest:null}
      const tree=await this.#readStage(dir,d,opts)
      await this.#verifyKcFileImport(state,d,tree,opts)
      reviewedWritebackChanges(canonicalChanges(published,tree),kcOperation)
      await this.#verifyKcBinding(state.kcBinding,state.snapshotDigest,opts)
      const receipt=await this.#saveDraft(dir,d,opts)
      return {...draftSummary(d),fileImport,committed:false,published:false,...receipt}
    })
  }
  // An optional reusable derivative. The already sealed original, stock KC
  // cache and existing PAIR extraction/anchor ledger remain unchanged.
  async prepareDocumentArtifact({docId,versionId,expectedSourceSha256,expectedSnapshotId,ownerTask,verifyArtifact,guard,signal,commitBoundary}={}){
    const opts={guard,signal,commitBoundary}
    if(typeof guard!=='function'||!objectId(expectedSnapshotId)||!identifier(ownerTask))fail('DOCUMENT_ARTIFACT_GRANT_REQUIRED')
    return this.#write(opts,async state=>{
      if(!state.kcCanonical)fail('KC_CANONICAL_REQUIRED')
      if(state.snapshotId!==expectedSnapshotId)fail('STATE_CHANGED')
      const source=artifactSource(state,docId,versionId,expectedSourceSha256),published=await this.#snapshot(state,opts)
      const current=sourceVersion(state,docId,versionId).v
      this.#assertCanonicalArtifactSource(current,published)
      const {receipt,entries}=await processExactArtifact({provider:this.#documentArtifactVerifier,verifyArtifact,root:this.#root,state,source,ownerTask,opts})
      const existing=(current.documentArtifacts??[]).find(a=>a.artifactId===receipt.artifactId)
      if(existing&&published.files.some(f=>f.path===artifactBase(receipt)+'/manifest.json')){
        await verifyArtifactInTree({provider:this.#documentArtifactVerifier,receipt:existing,source,tree:published,opts})
        return {unchanged:true,committed:false,published:true,documentArtifact:existing}
      }
      const prefix=artifactBase(receipt)+'/'
      if(published.files.some(f=>f.path.startsWith(prefix))||published.directories.includes(prefix.slice(0,-1)))fail('DOCUMENT_ARTIFACT_CHANGED')
      const draftId=uuid('draft'),dir=join(await checkedChildren(this.#root,'drafts'),draftId)
      await ensureAuthorized(opts);await createDir(dir)
      const stage=await this.#newStage(dir,[...published.files,...entries.map(e=>({path:e.path,bytes:e.bytes,size:e.size,sha:e.sha256}))],{kcCanonical:true,directories:published.directories,opts})
      const kcOperation={kind:'document-artifact',documentArtifact:receipt,originalSource:{path:current.kcRawPath,sha256:current.sha256,size:current.size},retainsOriginals:true}
      const d={draftId,baseGeneration:state.generation,baseManifestId:state.manifestId,template:state.template,kcCanonical:true,status:'draft',mode:'kc-native',selectedEvidence:[],
        requestedBy:state.principal,project:state.project,ownerTask,baseSnapshotId:state.snapshotId,stageId:stage.id,stageDigest:stage.digest,kcOperation,createdAt:isoNow(),reviewDigest:null}
      await this.#verifyDocumentArtifactCandidate(state,d,published,await this.#readStage(dir,d,opts),opts)
      if(state.kcBinding)await this.#verifyKcBinding(state.kcBinding,state.snapshotDigest,opts)
      return {...draftSummary(d),documentArtifact:receipt,committed:false,published:false,...await this.#saveDraft(dir,d,opts)}
    })
  }
  #assertCanonicalArtifactSource(v,tree){
    // Do not publish a portable derived raw artifact without its exact
    // canonical raw original already present. An older snapshot restore may
    // retain PAIR's source ledger while omitting subsequently registered raw.
    const raw=tree.files.find(f=>f.path===v.kcRawPath)
    if(v.kcRawSha256!==v.sha256||!raw||raw.sha!==v.sha256||raw.size!==v.size)fail('DOCUMENT_ARTIFACT_CANONICAL_SOURCE_MISSING')
  }
  async #verifyDocumentArtifactCandidate(state,d,base,tree,opts,{returnArtifact=false}={}){
    const receipt=d.kcOperation?.documentArtifact
    if(d.kcOperation?.kind!=='document-artifact'||!receipt)fail('DOCUMENT_ARTIFACT_INVALID')
    const source=artifactSource(state,receipt.docId,receipt.versionId,receipt.sourceSha256)
    const originalVersion=sourceVersion(state,receipt.docId,receipt.versionId).v,link=d.kcOperation.originalSource
    if(!link||link.path!==originalVersion.kcRawPath||link.sha256!==originalVersion.sha256||link.size!==originalVersion.size)fail('DOCUMENT_ARTIFACT_SOURCE_MISMATCH')
    this.#assertCanonicalArtifactSource(originalVersion,base);this.#assertCanonicalArtifactSource(originalVersion,tree)
    await verifyOriginal(this.#root,state,receipt.docId,receipt.versionId)
    const sealed=await verifyArtifactInTree({provider:this.#documentArtifactVerifier,receipt,source,tree,opts})
    // Exact add-only files and parent directories. The same check guards
    // internal publication and native bound-directory journal/recovery.
    reviewedWritebackChanges(canonicalChanges(base,tree),d.kcOperation)
    const {doc,v}=sourceVersion(state,receipt.docId,receipt.versionId)
    const previous=v.documentArtifacts??[]
    const existing=previous.find(a=>a.artifactId===receipt.artifactId)
    if(existing&&sha256(jsonBytes(existing))!==sha256(jsonBytes(receipt)))fail('DOCUMENT_ARTIFACT_CHANGED')
    const versions=doc.versions.map(x=>x===v?{...v,documentArtifacts:existing?previous:[...previous,receipt]}:x)
    const documents=state.documents.map(x=>x===doc?{...doc,versions}:x)
    return returnArtifact?{documents,sealed}:documents
  }
  async #approvedArtifactState({docId,versionId,expectedSnapshotId,expectedSourceSha256},opts){
    if(typeof opts.guard!=='function'||!objectId(expectedSnapshotId))fail('DOCUMENT_ARTIFACT_GRANT_REQUIRED')
    const state=await this.#state(opts)
    if(state.snapshotId!==expectedSnapshotId)fail('STATE_CHANGED')
    if(!state.kcCanonical)fail('KC_CANONICAL_REQUIRED')
    const source=artifactSource(state,docId,versionId,expectedSourceSha256,{allowArchived:true}),tree=await this.#snapshot(state,opts),{v}=sourceVersion(state,docId,versionId)
    await verifyOriginal(this.#root,state,docId,versionId)
    return {state,source,tree,v}
  }
  async listDocumentArtifacts(input={}){
    const opts={guard:input.guard,signal:input.signal},{state,source,tree,v}=await this.#approvedArtifactState(input,opts),artifacts=[]
    for(const receipt of v.documentArtifacts??[]){
      // A historical restore can remove a newer derivative from the active
      // canonical tree. Its immutable source version remains retained.
      if(!tree.files.some(f=>f.path===artifactBase(receipt)+'/manifest.json'))continue
      this.#assertCanonicalArtifactSource(v,tree)
      await verifyArtifactInTree({provider:this.#documentArtifactVerifier,receipt,source,tree,opts});artifacts.push(receipt)
    }
    if((await this.#state(opts)).manifestId!==state.manifestId)fail('STATE_CHANGED')
    return {snapshotId:state.snapshotId,source,artifacts}
  }
  async readDocumentArtifact(input={}){
    const opts={guard:input.guard,signal:input.signal},{state,source,tree,v}=await this.#approvedArtifactState(input,opts)
    const receipt=(v.documentArtifacts??[]).find(a=>a.artifactId===input.artifactId)
    if(!receipt||!tree.files.some(f=>f.path===artifactBase(receipt)+'/manifest.json'))fail('DOCUMENT_ARTIFACT_NOT_FOUND')
    this.#assertCanonicalArtifactSource(v,tree)
    const {entries}=await verifyArtifactInTree({provider:this.#documentArtifactVerifier,receipt,source,tree,opts})
    if((await this.#state(opts)).manifestId!==state.manifestId)fail('STATE_CHANGED')
    await ensureAuthorized(opts)
    return this.#artifactPage(receipt,entries,state.snapshotId,input)
  }
  #artifactPage(receipt,entries,snapshotId,input){
    const field=input.field??'markdown'
    if(field!=='manifest'&&field!=='markdown'&&!(typeof field==='string'&&/^asset-[a-f0-9]{64}$/.test(field)))fail('KC_REVIEW_PAGE_INVALID')
    const file=entries.find(e=>field==='manifest'?e.kind==='manifest':field==='markdown'?e.kind==='markdown':e.kind==='asset'&&e.path.endsWith('/'+field))
    const offset=input.offset??0,maxBytes=input.maxBytes??65536
    if(!file||file.sha256!==input.expectedSha256)fail('DOCUMENT_ARTIFACT_CHANGED')
    if(!Number.isSafeInteger(offset)||offset<0||offset>file.size||!Number.isSafeInteger(maxBytes)||maxBytes<1||maxBytes>65536)fail('KC_REVIEW_PAGE_INVALID')
    const end=Math.min(file.size,offset+maxBytes)
    return {artifactId:receipt.artifactId,snapshotId,field,mime:file.mime,encoding:'base64',data:file.bytes.subarray(offset,end).toString('base64'),offset,nextOffset:end<file.size?end:null,totalBytes:file.size,sha256:file.sha256}
  }
  // Full exact common artifact output review without the legacy inline
  // Markdown response budget. The page is part of the same private review
  // digest and cannot return bytes from a changed/rejected/stale draft.
  async readDocumentArtifactDraft({draftId,ownerTask,expectedSnapshotId,expectedReviewDigest,...input}={}){
    const opts={guard:input.guard,signal:input.signal}
    if(typeof opts.guard!=='function'||!identifier(ownerTask)||!objectId(expectedSnapshotId))fail('DOCUMENT_ARTIFACT_GRANT_REQUIRED')
    const state=await this.#state(opts),{dir,d}=await this.#draft(draftId)
    this.#assertDraft(state,d)
    if(state.snapshotId!==expectedSnapshotId)fail('STATE_CHANGED')
    if(d.ownerTask!==ownerTask||d.mode!=='kc-native'||d.kcOperation?.kind!=='document-artifact')fail('DRAFT_NOT_AUTHORIZED')
    const target=d.targetTemplate??state.template
    if(d.status!=='previewed'||d.reviewDigest!==expectedReviewDigest||this.#reviewDigest(d,target)!==expectedReviewDigest)fail('APPROVAL_STALE')
    const tree=await this.#readStage(dir,d,opts)
    if(this.#stageDigest(tree,d)!==d.stageDigest)fail('DRAFT_CHANGED')
    const base=await this.#snapshot(state,opts)
    const {sealed}=await this.#verifyDocumentArtifactCandidate(state,d,base,tree,opts,{returnArtifact:true})
    const current=await this.#state(opts),latest=(await this.#draft(draftId)).d
    if(current.manifestId!==state.manifestId)fail('STATE_CHANGED')
    this.#assertDraft(current,latest)
    if(latest.ownerTask!==ownerTask||latest.status!=='previewed'||latest.reviewDigest!==expectedReviewDigest||latest.stageDigest!==d.stageDigest||this.#reviewDigest(latest,target)!==expectedReviewDigest)fail('APPROVAL_STALE')
    await ensureAuthorized(opts)
    return {...this.#artifactPage(sealed.receipt,sealed.entries,state.snapshotId,input),draftId,reviewDigest:expectedReviewDigest}
  }
  async #verifyKcFileImport(state,d,tree,opts){
    // A reviewed raw addition and its prospective immutable PAIR version
    // mapping are inseparable. Re-verify before approval and recovery commit.
    const operation=d.kcOperation,f=operation?.fileImport
    if(operation?.kind!=='ingest-file'||!f||!objectId(f.docId)||!objectId(f.versionId)||!['pdf','docx','xlsx','pptx','md','txt','csv','html','mhtml','xls'].includes(f.format)||
       typeof f.sha256!=='string'||!/^[a-f0-9]{64}$/.test(f.sha256)||f.sha256!==operation.sourceSha256||f.kcRawSha256!==f.sha256||
       f.kcRawPath!=='raw/pair-'+f.docId+'-'+f.versionId+'.'+f.format||!Number.isSafeInteger(f.size)||f.size<0||f.size>MAX_SOURCE)fail('KC_FILE_IMPORT_INVALID')
    const {docId,documentTitle,...v}=f,prior=state.documents.find(x=>x.docId===docId)
    if(prior?.archived||prior?.versions.some(x=>x.versionId===v.versionId||x.sha256===v.sha256)||documentTitle!==(prior?.title||v.displayName))fail('KC_FILE_IMPORT_INVALID')
    const doc={docId,title:documentTitle,archived:false,archivedAt:null,activeVersionId:v.versionId,versions:[...(prior?.versions??[]),v]}
    const documents=state.documents.filter(x=>x.docId!==docId).concat(doc),candidate={...state,documents}
    await this.#verifyKcFileVersion(candidate,docId,v,tree,opts)
    return documents
  }
  async #verifyKcFileVersion(state,docId,v,tree,opts){
    if(v.kcRawPath!=='raw/pair-'+docId+'-'+v.versionId+'.'+v.format||v.kcRawSha256!==v.sha256)fail('KC_FILE_IMPORT_INVALID')
    const raw=tree.files.find(x=>x.path===v.kcRawPath)
    if(!raw||raw.sha!==v.sha256||raw.size!==v.size)fail('KC_FILE_CHANGED')
    const original=await verifyOriginal(this.#root,state,docId,v.versionId)
    if(original.length!==v.size)fail('ORIGINAL_CHANGED')
    await extractBytes(this.#root,state,docId,v.versionId)
    const {anchors}=await evidenceIndex(this.#root,state,docId,v.versionId)
    // The original import pipeline already qualifies visual assets. Repeat
    // their exact existing validation if present before advancing CURRENT.
    for(const anchor of anchors)if(anchor.asset)await verifyReferencedVisual(this.#root,state,{docId,versionId:v.versionId,anchorId:anchor.anchorId},opts)
    await ensureAuthorized(opts)
  }
  async listAnchors({docId,versionId,signal,guard,commitBoundary}){
    const opts={signal,guard,commitBoundary},m=await this.#state(opts)
    const {anchors}=await evidenceIndex(this.#root,m,docId,versionId);await ensureAuthorized(opts);return anchors
  }
  async resolveEvidence(ref){return (await resolveEvidenceInternal(this.#root,await this.#state(ref),ref,ref)).dto}
  async openEvidence(ref){const {dto,bytes,mime}=await resolveEvidenceInternal(this.#root,await this.#state(ref),ref,ref);return {evidence:dto,bytes,mime}}
  async openVisualEvidence(ref){return readVisualInternal(this.#root,await this.#state(ref),ref,ref)}
  async #draftPath(draftId){return checkedChildren(this.#root,'drafts',requireId(draftId))}
  async #draft(draftId){
    const dir=await this.#draftPath(draftId),d=await readJson(join(dir,'draft.json'))
    if(d.draftId!==draftId||(!metadataDraftModes.has(d.mode)&&!objectId(d.stageId))||!Array.isArray(d.selectedEvidence))fail('DRAFT_INVALID')
    return {dir,d}
  }
  async #stage(dir,d){return canonicalDir(join(dir,requireId(d.stageId)))}
  async #newStage(dir,files,{kcCanonical=false,directories=[],opts={}}={}){
    const id=uuid('stage'),path=join(dir,id);await createDir(path)
    if(kcCanonical){
      await writeCanonicalTree(path,{files,directories:[...new Set(['wiki',...directories])]},opts)
      return {id,digest:canonicalDigest(await readCanonicalTree(path,opts))}
    }
    await createDir(join(path,'wiki'));await writeTree(path,files)
    return {id,digest:digestTree(await treeFiles(path))}
  }
  async #readStage(dir,d,opts={}){
    const stage=await this.#stage(dir,d)
    return d.kcCanonical?readCanonicalTree(stage.path,opts):{files:await treeFiles(stage.path),directories:[]}
  }
  #stageDigest(tree,d){return d.kcCanonical?canonicalDigest(tree):digestTree(tree.files)}
  async #runKc(stageRoot,command,options,opts,grant={},readout={}){
    const {runOriginalKc}=await import('../runtime/kc-original-runner.mjs')
    await ensureAuthorized(opts)
    let result,capturedOutput
    try{result=await runOriginalKc({kcRoot:this.#runtime.upstream,pythonPath:this.#runtime.python,stageRoot,command,options,signal:opts.signal,grant})}
    catch(e){if(typeof e?.code==='string'&&/^[A-Z0-9_]+$/.test(e.code))fail(e.code);throw e}
    try{
      await ensureAuthorized(opts)
      // CLI output may mention its private scratch path. Preserve original
      // data/quality diagnostics but never advertise an actual machine path.
      const normalize=x=>typeof x==='string'?x.replaceAll(stageRoot,'<selected-vault>'):Array.isArray(x)?x.map(normalize):x&&typeof x==='object'?Object.fromEntries(Object.entries(x).map(([k,v])=>[normalize(k),normalize(v)])):x
      let data=result.data
      if(readout.completeJson&&data===null&&result.stdout===null&&typeof result.openOutput==='function'){
        const chunks=[];let bytes=0
        for await(const chunk of result.openOutput('stdout')){await ensureAuthorized(opts);chunks.push(chunk);bytes+=chunk.length}
        if(bytes!==result.stdoutBytes)fail('KC_ORIGINAL_COMMAND_FAILED')
        try{data=JSON.parse(Buffer.concat(chunks).toString('utf8'))}catch{fail('KC_ORIGINAL_COMMAND_FAILED')}
      }
      const outputOverflow=result.stdout===null||result.stderr===null
      let outputReceipt
      if(outputOverflow&&readout.outputScope){
        if(typeof result.openOutput!=='function')fail('KC_RESULT_UNAVAILABLE')
        const {state,ownerTask,taskSignal}=readout.outputScope
        const streams=['stdout','stderr'].map(field=>({field,source:()=>result.openOutput(field),expectedBytes:field==='stdout'?result.stdoutBytes:result.stderrBytes}))
        // Normalize only private internal operation paths, longest first.
        // Full stdout and stderr bytes otherwise survive, including Unicode.
        outputReceipt=await this.#captureKcOutput(state,ownerTask,taskSignal,'original-cli',streams,
          [[stageRoot,'<selected-vault>'],[parse(stageRoot).dir,'<private-operation>'],[this.#runtime.upstream,'<pinned-kc>'],[this.#runtime.python,'<qualified-python>'],
           [await fs.realpath(this.#runtime.python),'<qualified-python>'],[fileURLToPath(new URL('..',import.meta.url)),'<pair-kc>/']],opts)
        capturedOutput=outputReceipt.receiptId
      }
      return {...normalize({exitCode:result.exitCode,ok:result.ok,upstreamCommit:result.upstreamCommit,stdoutBytes:result.stdoutBytes,stderrBytes:result.stderrBytes,stdout:result.stdout,stderr:result.stderr,data,outputOverflow}),...(outputReceipt?{outputReceipt}:{})}
    }finally{
      try{await result.dispose?.()}catch(e){if(capturedOutput)await this.#outputs.disposeInternal(capturedOutput).catch(()=>{});throw e}
    }

  }
  #assertDraft(state,d){
    if(!['draft','previewed'].includes(d.status))fail('DRAFT_CLOSED')
    if(d.requestedBy!==state.principal||d.project!==state.project)fail('DRAFT_NOT_AUTHORIZED')
    if(state.generation!==d.baseGeneration||state.manifestId!==d.baseManifestId||state.template.templateId!==d.template.templateId||state.template.version!==d.template.version)fail('DRAFT_STALE')
  }
  async #saveDraft(dir,d,opts={}){
    const receipt=await atomicWrite(join(dir,'draft.json'),jsonBytes(d),{
      beforeRename:()=>ensureAuthorized(opts),commitBoundary:opts.commitBoundary
    })
    // This is the private candidate's metadata publication point, NOT the
    // authoritative CURRENT publication. Do not make a completed write look
    // rejected just because the Host's receipt or directory sync failed.
    return {draftCommitted:receipt.committed,warnings:receipt.warnings}
  }
  async prepareDraft({docVersions,nativeRawDocVersions,templateId,templateVersion,mode='compile',notePath,baseSnapshotId,ownerTask,requestedBy=this.#scope.principal,signal,guard,commitBoundary,beforeDraftCommit}){
    const opts={signal,guard,commitBoundary}
    return this.#write(opts,async(state)=>{
      if(requestedBy!==state.principal||(ownerTask!==undefined&&!identifier(ownerTask)))fail('SCOPE_REQUIRED')
      if(state.kcBinding)fail('KC_BOUND_OPERATION_UNQUALIFIED')
      if(!['compile','manual'].includes(mode))fail('INVALID_DRAFT_MODE')
      if(mode==='compile'&&baseSnapshotId!==undefined&&baseSnapshotId!==state.snapshotId)fail('STATE_CHANGED')
      if(templateId&&!Number.isSafeInteger(templateVersion))fail('TEMPLATE_VERSION_REQUIRED')
      const target=resolveTemplate(state,templateId??state.template.templateId,templateVersion??state.template.version)
      let manualNotePath=null, stageOpts={...opts,nativeRawDocVersions}
      if(mode==='manual'){
        wikiPath(notePath)
        if(baseSnapshotId!==state.snapshotId||!templateEqual(target,state.template))fail('MANUAL_EDIT_SNAPSHOT_STALE')
        const declared=(await this.#noteRefs(state,opts)).find(x=>x.path===notePath)
        const allowed=new Set((docVersions??[]).map(x=>x.docId+'/'+x.versionId))
        if(!declared||!declared.evidence?.length||declared.evidence.some(x=>!allowed.has(x.docId+'/'+x.versionId)))fail('SOURCE_NOT_IN_DRAFT_SCOPE')
        manualNotePath=notePath
        // Human body-only edit can preserve already published visual evidence;
        // it never elects a new source or asks a model to read the old raster.
        const prior=new Map()
        for(const ref of declared.evidence){
          const {v}=sourceVersion(state,ref.docId,ref.versionId)
          if(['failed','unparsed'].includes(v.parseState))
            prior.set(ref.docId+'/'+ref.versionId,{docId:ref.docId,versionId:ref.versionId})
        }
        stageOpts={...opts,nativeRawDocVersions:[...prior.values()]}
      }
      const agentInstruction=mode==='compile'?await this.#agentInstruction(opts,target):null
      if(mode==='compile'&&Array.isArray(docVersions))for(const ref of docVersions){
        if(sourceVersion(state,ref.docId,ref.versionId).doc.archived===true)fail('DOCUMENT_ARCHIVED')
      }
      const published=await this.#snapshot(state,opts)
      const {files,selectedEvidence}=await stageWithDocs(this.#root,state,published.root,docVersions,{...stageOpts,publishedFiles:published.files})
      const draftId=uuid('draft'),dir=join(await checkedChildren(this.#root,'drafts'),draftId)
      await createDir(dir)
      const stage=await this.#newStage(dir,files,{kcCanonical:state.kcCanonical===true,directories:published.directories,opts})
      const d={draftId,baseGeneration:state.generation,baseManifestId:state.manifestId,template:state.template,kcCanonical:state.kcCanonical===true,status:'draft',mode,targetTemplate:templatePointer(target),manualNotePath,baseSnapshotId:state.snapshotId,selectedEvidence,requestedBy,project:state.project,ownerTask:ownerTask??null,stageId:stage.id,stageDigest:stage.digest,createdAt:isoNow(),reviewDigest:null}
      // Trusted Host-only admission provenance must exist before the private
      // draft metadata is published. A prepared receipt without an actual
      // matching draft is never visible or sufficient for human review.
      if(beforeDraftCommit!==undefined){
        if(mode!=='compile'||typeof beforeDraftCommit!=='function')fail('DRAFT_MODE_MISMATCH')
        await ensureAuthorized(opts)
        try{await beforeDraftCommit(draftSummary(d))}catch(e){if(e?.code==='SCOPE_REVOKED'||opts.signal?.aborted)throw e;fail('MANAGED_DRAFT_RECEIPT_UNAVAILABLE')}
        await ensureAuthorized(opts)
      }
      const receipt=await this.#saveDraft(dir,d,opts)
      return {...draftSummary(d),agentInstruction,...receipt}
    })
  }
  // These provenance fields are a receipt from the trusted Host's explicit
  // selection+consent service, NOT user HTTP/model supplied identity or text.
  // No session scanner or provider is attached to the core.
  async prepareDistillation({selectedText,provenance,consentId,ownerTask,requestedBy=this.#scope.principal,signal,guard,commitBoundary}){
    const opts={signal,guard,commitBoundary}
    if(typeof guard!=='function'||!identifier(consentId)||!identifier(ownerTask)||!provenance||provenance.approvedBy!==requestedBy)fail('DISTILL_CONSENT_REQUIRED')
    const {sessionOpaqueId,selectionId,selectedAt,turnRefs,excerptSha256,approvedBy}=provenance
    if(!identifier(sessionOpaqueId)||!identifier(selectionId)||typeof selectedAt!=='string'||selectedAt.length>40||!Number.isFinite(Date.parse(selectedAt))
      ||!Array.isArray(turnRefs)||!turnRefs.length||turnRefs.length>128||turnRefs.some(x=>!identifier(x))||new Set(turnRefs).size!==turnRefs.length)fail('DISTILL_SELECTION_REQUIRED')
    if(typeof selectedText!=='string'||!selectedText.trim()||selectedText.includes('\0'))fail('INVALID_DISTILL_EXCERPT')
    const bytes=Buffer.from(selectedText,'utf8'),consentSha256=sha256(Buffer.from(consentId,'utf8'))
    if(bytes.length>DRAFT_EXCERPT_MAX||bytes.toString('utf8')!==selectedText||sha256(bytes)!==excerptSha256)fail('DISTILL_EXCERPT_MISMATCH')
    return this.#write(opts,async state=>{
      if(requestedBy!==state.principal)fail('SCOPE_REQUIRED')
      const drafts=await checkedChildren(this.#root,'drafts')
      // A consent receipt is one candidate; resume that candidate explicitly
      // rather than staging the same authorized session selection repeatedly.
      let inspected=0
      for(const e of await fs.readdir(drafts,{withFileTypes:true})){
        if(++inspected>4096)fail('DRAFT_LIMIT')
        await ensureAuthorized(opts)
        if(!e.isDirectory()||e.isSymbolicLink()||!objectId(e.name))continue
        try{
          const {d}=await this.#draft(e.name)
          if(d.mode==='distill'&&d.origin?.consentSha256===consentSha256)fail('DISTILL_CONSENT_ALREADY_USED')
        }catch(e){if(!(e instanceof CoreFault)||e.code==='DISTILL_CONSENT_ALREADY_USED')throw e}
      }
      if(state.kcBinding)fail('KC_BOUND_OPERATION_UNQUALIFIED')
      const target=resolveTemplate(state,state.template.templateId,state.template.version)
      const agentInstruction=await this.#distillInstruction(opts,target)
      const result=await this.#scratch(job=>extractSource(this.#runtime,{job,fileName:'Session excerpt.md',bytes},opts))
      if(result.parseState==='failed')fail('SOURCE_EXTRACTION_UNAVAILABLE')
      const draftId=uuid('draft'),docId=uuid('doc'),versionId=uuid('v'),dir=join(drafts,draftId);await createDir(dir)
      const sr=join(dir,'sources');await createDir(sr);const dr=join(sr,docId);await createDir(dr);const vr=join(dr,versionId);await createDir(vr)
      const origin={kind:'session-excerpt',sessionOpaqueId,selectionId,selectedAt,turnRefs:[...turnRefs],excerptSha256,approvedBy,consentSha256}
      const anchors=jsonBytes(result.anchors)
      await exclusiveWrite(join(vr,'original.md'),bytes)
      await exclusiveWrite(join(vr,'extracted.md'),result.markdown)
      await exclusiveWrite(join(vr,'anchors.json'),anchors)
      await syncDir(vr);await syncDir(dr);await syncDir(sr)
      const version={versionId,displayName:result.fileName,sha256:excerptSha256,size:bytes.length,format:'md',mime:result.mime,importedAt:isoNow(),parseState:result.parseState,
        coverage:result.coverage,anchorCount:result.anchors.length,anchorSha256:sha256(anchors),extractSha256:sha256(result.markdown),sourceKind:'session-excerpt',provenance:origin}
      const provisionalDocument={docId,title:'Session excerpt',activeVersionId:versionId,archived:false,archivedAt:null,versions:[version]}
      const d={draftId,baseGeneration:state.generation,baseManifestId:state.manifestId,template:state.template,mode:'distill',targetTemplate:state.template,status:'draft',provisionalDocument,origin,selectedEvidence:[],
        requestedBy,project:state.project,ownerTask,baseSnapshotId:state.snapshotId,createdAt:isoNow(),reviewDigest:null}
      // The draft-local source is usable only through this exact draft token.
      const transient={...state,documents:[...state.documents,{...provisionalDocument,draftSourceId:draftId}]}
      const published=await this.#snapshot(state,opts)
      const {files,selectedEvidence}=await stageWithDocs(this.#root,transient,published.root,[{docId,versionId}],{...opts,publishedFiles:published.files})
      const stage=await this.#newStage(dir,files,{kcCanonical:state.kcCanonical===true,directories:published.directories,opts})
      const next={...d,kcCanonical:state.kcCanonical===true,selectedEvidence,stageId:stage.id,stageDigest:stage.digest}
      const receipt=await this.#saveDraft(dir,next,opts);return {...draftSummary(next),agentInstruction,...receipt}
    })
  }
  async #distillInstruction(opts,target){
    return await this.#agentInstruction(opts,target)+'\n\nThis is an explicitly chosen session excerpt, not a verified engineering source. Distinguish a participant statement, proposal, decision, and unknown fact. Never infer missing turns or import other sessions. Add only new Wiki pages, quote or attribute claims to the selected excerpt, then await human review. Do not overwrite/delete prior published pages.'
  }
  #candidateState(state,d){
    if(d.mode!=='distill')return state
    const doc=d.provisionalDocument,v=doc?.versions?.[0],ref=d.selectedEvidence?.[0]
    if(!doc||!v||!ref||doc.versions.length!==1||d.selectedEvidence.length!==1||doc.docId!==ref.docId||v.versionId!==ref.versionId||
      ref.sourceSha256!==v.sha256||v.sha256!==d.origin?.excerptSha256||v.sourceKind!=='session-excerpt'||sha256(jsonBytes(v.provenance))!==sha256(jsonBytes(d.origin))||
      Object.hasOwn(doc,'draftSourceId')||state.documents.some(x=>x.docId===doc.docId))fail('DISTILL_DRAFT_INVALID')
    return {...state,documents:[...state.documents,{...doc,draftSourceId:d.draftId}]}
  }
  async #promoteDistillation(state,d,opts){
    const transient=this.#candidateState(state,d),doc=d.provisionalDocument,v=doc.versions[0]
    const original=await verifyOriginal(this.#root,transient,doc.docId,v.versionId)
    const extracted=await extractBytes(this.#root,transient,doc.docId,v.versionId)
    const {dir}=await evidenceIndex(this.#root,transient,doc.docId,v.versionId)
    const anchors=await secureRead(join(dir,'anchors.json'))
    if(sha256(anchors)!==v.anchorSha256)fail('EVIDENCE_CHANGED')
    const sourceRoot=await checkedChildren(this.#root,'sources')
    const dr=await directory(join(sourceRoot,doc.docId),{create:true}),vr=await directory(join(dr.path,v.versionId),{create:true})
    // A failed-before-publication attempt may leave a prepared unreferenced copy;
    // an exact retry verifies all three files rather than overwriting bytes.
    for(const [name,bytes] of [['original.md',original],['extracted.md',extracted],['anchors.json',anchors]]){
      await ensureAuthorized(opts)
      const path=join(vr.path,name)
      try{await exclusiveWrite(path,bytes)}catch(e){
        if(e.code!=='EEXIST'||!(await secureRead(path)).equals(bytes))fail('DISTILL_PROMOTION_CHANGED')
      }
    }
    await syncDir(vr.path);await syncDir(dr.path);await syncDir(sourceRoot)
    await ensureAuthorized(opts);return doc
  }
  async #agentInstruction(opts,target){
    const instruction=await this.#scratch(async(job)=>(await invokeWorker(this.#runtime,job,{kind:'instruction'},opts)).skill)
    // The upstream knowledge methodology is retained; this host's constrained workflow
    // replaces its CLI/global-install instructions. No stage path or raw root is handed to untrusted tools.
    const agentInstruction='PAIR KB Lite controlled ingest (current authorized PAIR Agent).\nUse the knowledge tool schemas actually offered for this task. For an authorized native compile, you may also use normally authorized PAIR file, Office, PDF and vision tools on the exact delivered session attachment; the external connector offers only its scoped MCP tools. The cached KC extraction is one optional evidence view, not an assertion of complete content. When native scoped extraction, original attachment and visual tools are offered, choose the appropriate tool(s) for the selected source using the exact returned doc/version/anchor identities. Never infer content from empty snippets, media counts, or unavailable/omitted visuals. Do not fetch other sources, alter providers, use arbitrary paths, run installers, send background uploads, or edit the published vault. Use submitDraft for Wiki changes. Read the selected evidence; describe and map claims, contradictions and links (pass 1). Then propose Wiki Markdown pages (pass 2). Use OKF title,type,description,status,generated:{by,at}, sources:[{id,resource:"/raw/<docId>/<versionId>.md"}] and x-pair-evidence:[{docId,versionId,anchorId}]. No fabricated evidence; no verified/human stamp. For product-v1 include x-pair-product:{product,variant,topic,conditions}. Preserve scope/revision, mark unknowns. Submit candidate only; core will generate index/review audit and validate. User approves after preview.\n\nPinned upstream workflow reference (use scoped helpers instead of its global vault discovery, installation, configuration and published-vault write instructions):\n'+instruction
    return agentInstruction+(target?'\n\nActive candidate template: '+JSON.stringify(target)+(!target.stock?'\nEvery proposed page must contain x-pair-template:{templateId,version,classification:[{levelId,value}] in declared order,fields:{...}}. Do not invent classification or field claims; for unavailable required field specify unknownFields:[{id,reason}] and omit its value; a level may be 待确认. Never fabricate.':''):'')
  }
  async resumeDraft({draftId,ownerTask,distillConsentId,requestedBy=this.#scope.principal,signal,guard,commitBoundary}){
    const opts={signal,guard,commitBoundary}
    return this.#write(opts,async(state)=>{
      if(requestedBy!==state.principal||!identifier(ownerTask))fail('SCOPE_REQUIRED')
      const {dir,d}=await this.#draft(draftId);this.#assertDraft(state,d)
      if(d.requestedBy!==requestedBy||d.project!==state.project)fail('DRAFT_NOT_AUTHORIZED')
      if(d.mode==='distill'&&(typeof guard!=='function'||!identifier(distillConsentId)||sha256(Buffer.from(distillConsentId,'utf8'))!==d.origin?.consentSha256))fail('DISTILL_CONSENT_REQUIRED')
      const target=resolveTemplate(state,(d.targetTemplate??state.template).templateId,(d.targetTemplate??state.template).version)
      const agentInstruction=d.mode==='distill'?await this.#distillInstruction(opts,target):d.mode==='compile'?await this.#agentInstruction(opts,target):null
      const next={...d,ownerTask},receipt=await this.#saveDraft(dir,next,opts)
      return {...draftSummary(next),agentInstruction,...receipt}
    })
  }
  async listDraftSources({draftId,signal,guard,commitBoundary}){
    const opts={signal,guard,commitBoundary},state=await this.#state(opts),{d}=await this.#draft(draftId)
    this.#assertDraft(state,d);if(!['compile','manual','distill'].includes(d.mode))fail('RESTORE_IS_NOT_EDITABLE');const r=[]
    const selectedState=this.#candidateState(state,d)
    for(const chosen of d.selectedEvidence){
      const {anchors}=await evidenceIndex(this.#root,selectedState,chosen.docId,chosen.versionId)
      r.push({...chosen,anchors:anchors.map(publicAnchor)})
    }
    await ensureAuthorized(opts);return r
  }
  async readDraftSource({draftId,docId,versionId,anchorId,offset=0,limit=16000,signal,guard,commitBoundary}){
    const opts={signal,guard,commitBoundary},state=await this.#state(opts),{d}=await this.#draft(draftId);this.#assertDraft(state,d)
    if(!['compile','manual','distill'].includes(d.mode))fail('RESTORE_IS_NOT_EDITABLE')
    const ref=d.selectedEvidence.find(x=>x.docId===docId&&x.versionId===versionId)
    if(!ref)fail('SOURCE_NOT_IN_DRAFT_SCOPE')
    const selectedState=this.#candidateState(state,d)
    if(anchorId)return (await resolveEvidenceInternal(this.#root,selectedState,{docId,versionId,anchorId},opts)).dto
    if(!Number.isSafeInteger(offset)||offset<0||!Number.isSafeInteger(limit)||limit<=0||limit>64000)fail('INVALID_SOURCE_RANGE')
    const text=(await extractBytes(this.#root,selectedState,docId,versionId)).toString('utf8')
    await ensureAuthorized(opts)
    return {...ref,mode:'cached',extractionSha256:sourceVersion(selectedState,docId,versionId).v.extractSha256,markdown:text.slice(offset,offset+limit),offset,nextOffset:offset+limit<text.length?offset+limit:null,truncated:offset+limit<text.length}
  }
  async #selectedSourceForNative({draftId,docId,versionId},opts){
    if(typeof opts.guard!=='function')fail('SCOPE_REQUIRED')
    const state=await this.#state(opts),{d}=await this.#draft(draftId)
    this.#assertDraft(state,d)
    if(!['compile','manual','distill'].includes(d.mode))fail('RESTORE_IS_NOT_EDITABLE')
    const ref=d.selectedEvidence.find(x=>x.docId===docId&&x.versionId===versionId)
    if(!ref)fail('SOURCE_NOT_IN_DRAFT_SCOPE')
    const selectedState=this.#candidateState(state,d),{v}=sourceVersion(selectedState,docId,versionId)
    if(v.sha256!==ref.sourceSha256)fail('EVIDENCE_CHANGED')
    await ensureAuthorized(opts)
    return {selectedState,ref,v}
  }
  async readDraftVisual({draftId,docId,versionId,anchorId,signal,guard,commitBoundary}){
    const opts={signal,guard,commitBoundary}
    const {selectedState}=await this.#selectedSourceForNative({draftId,docId,versionId},opts)
    const result=await readVisualInternal(this.#root,selectedState,{docId,versionId,anchorId},opts)
    await this.#selectedSourceForNative({draftId,docId,versionId},opts)
    return result
  }
  async readDraftOriginal({draftId,docId,versionId,signal,guard,commitBoundary}){
    const opts={signal,guard,commitBoundary}
    const {selectedState}=await this.#selectedSourceForNative({draftId,docId,versionId},opts)
    const {dto,bytes,mime}=await resolveEvidenceInternal(this.#root,selectedState,{docId,versionId,anchorId:'file'},opts)
    await this.#selectedSourceForNative({draftId,docId,versionId},opts)
    return {evidence:dto,bytes,mime}
  }
  // Optional in-flight Agent processing of the actual selected immutable
  // source; no additional draft, source ledger edit, cache, or publication.
  async processDraftDocumentArtifact({draftId,docId,versionId,expectedSourceSha256,ownerTask,taskSignal,verifyArtifact,guard,signal}={}){
    if(typeof guard!=='function'||!identifier(ownerTask)||!taskSignal||typeof taskSignal.throwIfAborted!=='function')fail('DOCUMENT_ARTIFACT_GRANT_REQUIRED')
    const opts={guard,signal:AbortSignal.any([taskSignal,...(signal?[signal]:[])])}
    const state=await this.#state(opts),{d}=await this.#draft(draftId)
    this.#assertDraft(state,d)
    if(d.ownerTask!==ownerTask)fail('DRAFT_NOT_AUTHORIZED')
    const {selectedState,ref}=await this.#selectedSourceForNative({draftId,docId,versionId},opts)
    const source=artifactSource(selectedState,docId,versionId,expectedSourceSha256)
    const sealed=await processExactArtifact({provider:this.#documentArtifactVerifier,verifyArtifact,root:this.#root,state:selectedState,source,ownerTask,opts})
    const streams=sealed.entries.map(e=>({field:e.kind==='asset'?e.path.split('/').at(-1):e.kind,source:()=>e.bytes,expectedSha256:e.sha256,expectedBytes:e.size}))
    let outputReceipt
    try{
      await this.#assertArtifactDraftReceipt(state,draftId,ownerTask,opts)
      outputReceipt=await this.#outputs.capture({scope:{...this.#kcOutputScope(state,ownerTask),draftId},taskSignal,kind:'document-artifact',streams,...opts})
      await this.#assertArtifactDraftReceipt(state,draftId,ownerTask,opts)
      await this.#selectedSourceForNative({draftId,docId,versionId},opts)
      return {sourceRef:ref,documentArtifact:sealed.receipt,outputReceipt,committed:false,published:false}
    }catch(e){if(outputReceipt)await this.#outputs.disposeInternal(outputReceipt.receiptId).catch(()=>{});throw e}
  }
  async #assertArtifactDraftReceipt(state,draftId,ownerTask,opts){
    const current=await this.#state(opts)
    if(current.manifestId!==state.manifestId)fail('STATE_CHANGED')
    const {d}=await this.#draft(draftId)
    this.#assertDraft(current,d)
    if(d.ownerTask!==ownerTask||!['compile','distill','manual'].includes(d.mode))fail('DRAFT_NOT_AUTHORIZED')
    await ensureAuthorized(opts)
  }
  async extractDraftSource({draftId,docId,versionId,offset=0,limit=16000,signal,guard,commitBoundary}){
    const opts={signal,guard,commitBoundary}
    if(!Number.isSafeInteger(offset)||offset<0||!Number.isSafeInteger(limit)||limit<=0||limit>64000)fail('INVALID_SOURCE_RANGE')
    const {selectedState,ref,v}=await this.#selectedSourceForNative({draftId,docId,versionId},opts)
    const {anchors}=await evidenceIndex(this.#root,selectedState,docId,versionId)
    const original=await verifyOriginal(this.#root,selectedState,docId,versionId)
    // An actual caller-chosen invocation of the pinned extractor. Derivatives
    // here are transient and MUST NOT replace the sealed source ledger/cache.
    // Each returned range has its own invocation digest (KC timestamps vary).
    // The existing coordinate-aware helper accepts exactly its original six
    // formats. Native-only CSV/HTML/MHTML/XLS can still be opened as exact
    // originals for the appropriate Skill, or use the authorized original KC
    // workflow. Do not pretend this helper parsed them.
    try{sourceName(v.displayName)}catch(e){if(e?.code==='FORMAT_UNSUPPORTED')fail('DRAFT_EXTRACTION_FORMAT_UNSUPPORTED');throw e}
    const r=await this.#scratch(job=>extractSource(this.#runtime,{job,fileName:v.displayName,bytes:original},opts))
    const current=await this.#selectedSourceForNative({draftId,docId,versionId},opts)
    // Re-read the authoritative ledger after the parser returns. For a raw
    // registration its only durable coordinate is the whole original file;
    // newly observed paragraph/page/image locations have no approved IDs.
    const sealed=await evidenceIndex(this.#root,current.selectedState,docId,versionId)
    const rawOnly=v.kcInventorySource?.kind==='kc-snapshot-raw-v1'
    if(current.v.anchorSha256!==v.anchorSha256||r.sha256!==v.sha256||current.v.sha256!==v.sha256||
      sha256(jsonBytes(sealed.anchors))!==sha256(jsonBytes(anchors))||
      sha256(jsonBytes(current.v.kcInventorySource??null))!==sha256(jsonBytes(v.kcInventorySource??null))||
      (rawOnly?(anchors.length!==1||anchors[0].anchorId!=='file'||anchors[0].locatorType!=='file'||anchors[0].locatorQuality!=='file-level'):
        (sha256(jsonBytes(r.anchors))!==sha256(jsonBytes(anchors))||JSON.stringify(r.visualCoverage??null)!==JSON.stringify(v.visualCoverage??null))))
      fail('DRAFT_EXTRACTION_ANCHORS_DIFFER')
    // Reconfirm that the selected source remains exact after the parser returns.
    await verifyOriginal(this.#root,current.selectedState,docId,versionId)
    await ensureAuthorized(opts)
    const text=r.markdown.toString('utf8')
    return {...ref,mode:'invoked',extractorRevision:EXTRACT_REVISION,sourceSha256:r.sha256,
      extractionSha256:sha256(r.markdown),cachedExtractSha256:v.extractSha256,verifiedAnchorCount:anchors.length,
      anchorScope:rawOnly?'registered-file-only':'registered-match',invokedAnchorCount:r.anchors.length,
      ...(rawOnly?{citationAnchorId:'file',cachedProjection:v.kcInventorySource.projection,invokedAnchorsRegistered:false,visualCoverageIsTransient:!!r.visualCoverage}:{}),
      coverage:r.coverage,...(r.visualCoverage?{visualCoverage:r.visualCoverage}:{}),
      markdown:text.slice(offset,offset+limit),offset,nextOffset:offset+limit<text.length?offset+limit:null,truncated:offset+limit<text.length}
  }
  async submitDraft({draftId,pages,deletePaths=[],signal,guard,commitBoundary}){
    const opts={signal,guard,commitBoundary}
    return this.#write(opts,async(state)=>{
      const {dir,d}=await this.#draft(draftId);this.#assertDraft(state,d)
      if(!editableModes.has(d.mode))fail('DRAFT_MODE_MISMATCH')
      return this.#writeStage(state,dir,d,pages,deletePaths,opts)
    })
  }
  async submitManualDraft({draftId,notePath,baseSnapshotId,body,signal,guard,commitBoundary}){
    const opts={signal,guard,commitBoundary}
    if(typeof body!=='string'||Buffer.byteLength(body)>512*1024)fail('INVALID_MANUAL_EDIT')
    wikiPath(notePath)
    return this.#write(opts,async state=>{
      const {dir,d}=await this.#draft(draftId);this.#assertDraft(state,d)
      if(d.mode!=='manual'||notePath!==d.manualNotePath||d.baseSnapshotId!==baseSnapshotId||state.snapshotId!==baseSnapshotId)fail('MANUAL_EDIT_SNAPSHOT_STALE')
      const source=(await this.#snapshot(state,opts)).files.find(x=>x.path===notePath)
      if(!source)fail('NOTE_NOT_FOUND')
      const proposal=await this.#scratch(job=>invokeWorker(this.#runtime,job,{kind:'manual-edit',note:source.bytes.toString('utf8'),body,actor:d.requestedBy,at:isoNow()},opts))
      return this.#writeStage(state,dir,d,[{path:notePath,markdown:proposal.markdown}],[],opts)
    })
  }
  async #writeStage(state,dir,d,pages,deletePaths,opts){
    const tree=await this.#readStage(dir,d,opts),old=tree.files
    if(this.#stageDigest(tree,d)!==d.stageDigest)fail('DRAFT_CHANGED')
    const files=mergePages(old,pages,deletePaths,{kcCanonical:d.kcCanonical===true})
    const before=(await this.#snapshot(state,opts)).files
    await this.#validatePublishedMutation(state,d,before,files,opts)
    // Rebuild index/log from trusted core, not Agent/browser-supplied paths.
    if(d.kcCanonical){
      // Preserve the original KC purpose, index's context and existing log.
      // Legacy PAIR editor provides changed pages only: append explicit new
      // links without replacing the original index/protocol. Full native KC
      // workflows can propose their own exact index/log changes via staging.
      const purpose=before.find(x=>x.path==='purpose.md')
      const previous=before.find(x=>x.path==='index.md')
      const paths=new Set(before.filter(x=>x.path.startsWith('wiki/')).map(x=>x.path))
      const added=files.filter(x=>x.path.startsWith('wiki/')&&x.path.endsWith('.md')&&!paths.has(x.path))
      const current=previous?.bytes?.toString('utf8')??''
      const links=added.map(x=>'- ['+x.path.replace(/\[|\]/g,'')+']('+x.path.split('/').map(encodeURIComponent).join('/')+')')
      const text=current+(links.length?'\n## PAIR candidate additions\n'+links.join('\n')+'\n':'')
      const bytes=Buffer.from(text)
      files.push({path:'index.md',bytes,sha:sha256(bytes)},purpose??emptyPurpose(state),appendLog(before.find(x=>x.path==='log.md')?.bytes,isoNow(),'PAIR draft prepared; publication requires a bound human review.'))
    }else files.push(indexFor(state,files),emptyPurpose(state),appendLog(before.find(x=>x.path==='log.md')?.bytes,isoNow(),'Draft prepared; publication requires a bound human review.'))
    const next=await this.#newStage(dir,files,{kcCanonical:d.kcCanonical===true,directories:tree.directories,opts})
    const updated={...d,stageId:next.id,stageDigest:next.digest,status:'draft',reviewDigest:null,...(d.mode==='compile'?{agentSubmitted:true}:{})}
    const receipt=await this.#saveDraft(dir,updated,opts)
    return {...draftSummary(updated),...receipt}
  }
  async #validatePublishedMutation(state,d,before,files,opts){
    if(d.mode==='restore'||d.mode==='kc-native')return // exact historical restore has its own explicit review authority
    // A narrowed source grant can never silently overwrite or remove a
    // published page whose previous evidence fell outside the selection.
    const changedPublished=new Set(changeList(before,files).filter(x=>x.path.startsWith('wiki/')&&x.before!==null).map(x=>x.path))
    if(changedPublished.size){
      if(d.mode==='distill')fail('DISTILL_EXISTING_NOTE_NOT_EDITABLE')
      const chosen=new Set(d.selectedEvidence.map(r=>r.docId+'/'+r.versionId))
      const known=new Map((await this.#noteRefs(state,opts)).map(n=>[n.path,n.evidence]))
      for(const path of changedPublished){
        const prior=known.get(path)
        if(!prior?.length||prior.some(r=>!chosen.has(r.docId+'/'+r.versionId)))fail('SOURCE_NOT_IN_DRAFT_SCOPE')
      }
    }
  }
  #reviewDigest(d,target){
    return sha256(jsonBytes({baseManifestId:d.baseManifestId,template:d.template,targetTemplate:target,stageId:d.stageId,stageDigest:d.stageDigest,selectedEvidence:d.selectedEvidence,mode:d.mode,...(d.kcCanonical?{kcCanonical:true,kcOperation:d.kcOperation??null,kcBinding:d.kcBinding??null}:{}),provisionalDocument:d.provisionalDocument??null,origin:d.origin??null}))
  }
  async #assessment(state,dir,d,opts){
    this.#assertDraft(state,d)
    if(!['compile','manual','restore','distill','kc-native'].includes(d.mode))fail('DRAFT_MODE_MISMATCH')
    const tree=await this.#readStage(dir,d,opts),files=tree.files
    if(this.#stageDigest(tree,d)!==d.stageDigest)fail('DRAFT_CHANGED')
    const published=await this.#snapshot(state,opts),base=published.files
    await this.#validatePublishedMutation(state,d,base,files,opts)
    const target=d.targetTemplate??state.template
    resolveTemplate(state,target.templateId,target.version)
    const importedDocuments=d.kcOperation?.kind==='ingest-file'?await this.#verifyKcFileImport(state,d,tree,opts):d.kcOperation?.kind==='document-artifact'?await this.#verifyDocumentArtifactCandidate(state,d,published,tree,opts):null
    const candidateState={...this.#candidateState(state,d),...(importedDocuments?{documents:importedDocuments}:{}),template:target,kcCanonical:d.kcCanonical===true}
    const result=await this.#scratch(job=>inspectCandidate({root:this.#root,state:candidateState,files,base,selected:d.selectedEvidence,runtime:this.#runtime,job,opts,restore:d.mode==='restore'||d.mode==='kc-native'&&!['skill-draft','wikiskill-persistence'].includes(d.kcOperation?.kind),nativeOperation:d.mode==='kc-native',nativeAuthoring:['skill-draft','wikiskill-persistence'].includes(d.kcOperation?.kind),directories:tree.directories}))
    if(d.kcCanonical||state.kcCanonical)result.changes=canonicalChanges({files:base,directories:published.directories??[]},tree)
    if(['compile','manual','distill'].includes(d.mode)&&templateEqual(target,state.template)&&!result.changes.some(x=>x.path.startsWith('wiki/'))){result.findings.push({code:'NO_WIKI_CHANGES'});result.canApprove=false}
    let distillation=null
    if(d.mode==='distill'){
      const v=d.provisionalDocument.versions[0],docId=d.provisionalDocument.docId
      const bytes=await verifyOriginal(this.#root,candidateState,docId,v.versionId)
      const refs=result.notes?.flatMap(x=>x.evidence??[])??[]
      if(!refs.some(r=>r.docId===docId&&r.versionId===v.versionId)){result.canApprove=false;result.findings.push({code:'DISTILL_SOURCE_NOT_REFERENCED'})}
      distillation={origin:d.origin,docId,versionId:v.versionId,excerptSha256:v.sha256,selectedText:bytes.toString('utf8'),retainsOriginals:true}
    }
    const reviewDigest=this.#reviewDigest(d,target)
    return {files,tree,importedDocuments,view:{draftId:d.draftId,baseGeneration:d.baseGeneration,reviewDigest,changes:result.changes,...(d.kcOperation?{kcOperation:d.kcOperation}:{}),findings:result.findings,canApprove:result.canApprove&&(result.changes.length>0||!templateEqual(target,state.template)||d.kcOperation?.kind==='bind'),targetTemplate:target,lint:result.lint,notes:result.notes,distillation}}
  }
  async previewDraft(input){
    const opts={signal:input.signal,guard:input.guard,commitBoundary:input.commitBoundary}
    return this.#write(opts,async(state)=>{
      const {dir,d}=await this.#draft(input.draftId);const {view}=await this.#assessment(state,dir,d,opts)
      const receipt=await this.#saveDraft(dir,{...d,status:'previewed',reviewDigest:view.reviewDigest,canApprove:view.canApprove},opts)
      return {...view,...receipt}
    })
  }
  async approveDraft({draftId,reviewDigest,reviewer,signal,guard,commitBoundary}){
    const opts={signal,guard,commitBoundary}
    if(!identifier(reviewer)||reviewer!==this.#scope.principal||typeof guard!=='function')fail('HUMAN_APPROVAL_REQUIRED')
    return this.#write(opts,async(state)=>{
      const {dir,d}=await this.#draft(draftId);this.#assertDraft(state,d)
      if(d.status!=='previewed'||!d.canApprove||reviewDigest!==d.reviewDigest)fail('APPROVAL_STALE')
      const {files,tree,view,importedDocuments}=await this.#assessment(state,dir,d,opts)
      if(!view.canApprove||view.reviewDigest!==reviewDigest)fail('APPROVAL_STALE')
      // An approved native read binding alone does not establish journal or
      // external-write semantics. Decline before allocating a new snapshot.
      if(process.platform==='win32'&&state.kcBinding&&!d.kcBinding&&!this.#windowsRetained)fail('KC_BOUND_OPERATION_UNQUALIFIED')
      const snapshotId=uuid('snap'),snap=join(await checkedChildren(this.#root,'snapshots'),snapshotId)
      await createDir(snap)
      const privateOpts=this.#windowsRetained&&state.kcBinding?await this.#windowsRetained.privateOptions(snap,opts):{}
      if(d.kcCanonical)await writeCanonicalTree(snap,tree,{...opts,...privateOpts})
      else{await createDir(join(snap,'wiki'));await writeTree(snap,files)}
      const verifiedTree=d.kcCanonical?await readCanonicalTree(snap,{...opts,...privateOpts}):{files:await treeFiles(snap)}
      const snapshotDigest=d.kcCanonical?canonicalDigest(verifiedTree):digestTree(verifiedTree.files)
      if(snapshotDigest!==d.stageDigest)fail('DRAFT_CHANGED')
      await syncDir(snap);await syncDir(join(this.#root.path,'snapshots'))
      await ensureAuthorized(opts)
      let documents=importedDocuments??state.documents
      if(d.mode==='distill'){
        // Keep the picked excerpt in draft-local storage until final review.
        // A promoted copy is still invisible until the single CURRENT rename.
        const committedDoc=await this.#promoteDistillation(state,d,opts)
        documents=[...state.documents,committedDoc]
      }
      let kcBinding=state.kcBinding??null,journal=null,retained=null,retainedBefore
      if(d.kcBinding){
        if(kcBinding||d.kcOperation?.kind!=='bind')fail('KC_BINDING_INVALID')
        await this.#verifyKcBinding(d.kcBinding,d.stageDigest,opts)
        kcBinding=d.kcBinding
      }else if(kcBinding){
        if(d.mode!=='kc-native')fail('KC_BOUND_OPERATION_UNQUALIFIED')
        const delta=reviewedWritebackChanges(view.changes,d.kcOperation)
        const modes=await this.#verifyKcBinding(kcBinding,state.snapshotDigest,opts)
        const native=process.platform==='win32'
        const changes=delta.map(x=>({...x,temporary:x.directory?null:'.pair-kc-writeback-'+uuid('tmp'),beforeMode:native||x.directory||x.beforeSha===null?null:modes.get(x.path)??0o600,afterMode:native||x.directory||x.afterSha===null?null:modes.get(x.path)??0o600}))
        if(native){const baseRoot=await checkedChildren(this.#root,'snapshots',state.snapshotId);retainedBefore=await this.#snapshot(state,{...opts,...await this.#windowsRetained.privateOptions(baseRoot,opts)})}
        const windowsPlan=native?planWindowsRetainedWriteback(changes,retainedBefore,verifiedTree):null
        journal={kind:'kc-native',draftId,baseManifestId:state.manifestId,baseSnapshotId:state.snapshotId,baseDigest:state.snapshotDigest,newSnapshotId:snapshotId,newDigest:snapshotDigest,reviewDigest,reviewer,binding:kcBinding,changes,...(windowsPlan?{windowsPlan}:{}),createdAt:isoNow()}
        // Publish *complete* journal before touching the original directory.
        // A failure while writing the private temporary file cannot leave a
        // partly written authoritative recovery record. Do not use Host's
        // CURRENT commit boundary here (it covers the later state receipt).
        if(windowsPlan){
          retained=await this.#windowsRetained.open({journalRoot:this.#root.path,journal,afterRoot:snap},opts)
          await retained.publishIntent()
          await this.#retainedLive(journal,retainedBefore,verifiedTree,retained,'complete',false,opts,{pending:true})
          await retained.apply('complete')
          await this.#retainedLive(journal,retainedBefore,verifiedTree,retained,'complete',false,opts)
        }else{
          const journalReceipt=await atomicWrite(join(this.#root.path,'kc-writeback.json'),jsonBytes(journal),{beforeRename:async()=>{await ensureAuthorized(opts);if(await this.#pendingWriteback())fail('KC_WRITEBACK_RECOVERY_REQUIRED')}})
          if(journalReceipt.warnings.includes('COMMIT_DURABILITY_UNCONFIRMED'))fail('KC_WRITEBACK_JOURNAL_DURABILITY_UNCONFIRMED')
          await ensureAuthorized(opts)
          const receipt=await applyReviewedCorrection(this.#runtime,{binding:kcBinding,targetRoot:snap,changes},opts)
          if(!receipt?.ok)fail('KC_WRITEBACK_RECOVERY_REQUIRED')
          await this.#verifyKcBinding(kcBinding,snapshotDigest,opts)
        }
      }
      const publish=()=>this.#commit(state,{documents,snapshotId,snapshotDigest,kcCanonical:d.kcCanonical===true,kcBinding,template:d.targetTemplate??state.template,noteRefs:view.notes,event:{kind:d.mode==='restore'?'restore':d.mode==='distill'?'distill-approve':'approve',kcOperation:d.kcOperation??null,origin:d.origin??null,templateChanged:!templateEqual(d.targetTemplate??state.template,state.template),draftId,reviewDigest,reviewer,restoreOf:d.restoreOf??null,time:isoNow(),changed:view.changes.map(x=>({path:x.path,kind:x.kind,beforeSha:x.beforeSha,afterSha:x.afterSha}))}},opts,verifiedTree)
      const next=d.kcBinding?await this.#admitBinding(d.kcBinding,opts,publish):await publish()
      // CURRENT already records the authoritative outcome. A cleanup failure cannot undo approval.
      const warnings=[...next.warnings]
      if(journal)try{
        if(retained)await this.#finishRetained(journal,retainedBefore,verifiedTree,retained,'complete',next.manifest,opts)
        else{await fs.unlink(join(this.#root.path,'kc-writeback.json'));await syncDir(this.#root.path)}
      }catch{warnings.push('KC_WRITEBACK_JOURNAL_CLEANUP_REQUIRED')}
      try{warnings.push(...(await atomicWrite(join(dir,'draft.json'),jsonBytes({...d,status:'approved',snapshotId,reviewer}))).warnings)}catch{warnings.push('DRAFT_RECEIPT_UPDATE_FAILED')}
      return {...vaultSummary(next.manifest),approved:true,committed:true,warnings}
    })
  }
  async recoverKcWriteback({choice,authorizedDirectory,reviewer,signal,guard,commitBoundary}={}){
    if(process.platform==='win32'&&!this.#windowsRetained)fail('KC_BOUND_OPERATION_UNQUALIFIED')
    const opts={signal,guard,commitBoundary,allowKcRecovery:true,verifyBinding:false}
    if(typeof guard!=='function'||reviewer!==this.#scope.principal||!['complete','rollback'].includes(choice))fail('HUMAN_APPROVAL_REQUIRED')
    return this.#write(opts,async state=>{
      const j=await this.#pendingWriteback()
      if(!j||!state.kcBinding||!sameRecoveryBinding(authorizedDirectory,j.binding)||!sameBinding(state.kcBinding,j.binding))fail('KC_WRITEBACK_GRANT_REQUIRED')
      const journalPath=join(this.#root.path,'kc-writeback.json')
      if((process.platform==='win32')!==!!j.windowsPlan)fail('KC_BOUND_OPERATION_UNQUALIFIED')
      if(state.snapshotId===j.newSnapshotId&&state.snapshotDigest===j.newDigest){
        // Prior CURRENT succeeded but cleanup failed. Never roll it back
        // through this recovery path; normal snapshot restoration is separate.
        if(choice!=='complete')fail('KC_WRITEBACK_ALREADY_COMMITTED')
        let transaction,before,next
        if(j.windowsPlan){
          const baseRoot=join(await checkedChildren(this.#root,'snapshots'),requireId(j.baseSnapshotId))
          before=await readCanonicalTree(baseRoot,{...opts,...await this.#windowsRetained.privateOptions(baseRoot,opts)})
          const afterRoot=await checkedChildren(this.#root,'snapshots',state.snapshotId)
          next=await this.#snapshot(state,{...opts,...await this.#windowsRetained.privateOptions(afterRoot,opts)})
          if(canonicalDigest(before)!==j.baseDigest)fail('KC_WRITEBACK_JOURNAL_INVALID')
          validateWindowsRetainedWriteback(j.windowsPlan,j.changes,before,next)
          transaction=await this.#windowsRetained.open({journalRoot:this.#root.path,journal:j,afterRoot:next.root},opts)
          if(!await transaction.prepared())fail('KC_WRITEBACK_JOURNAL_INVALID')
          const prior=await transaction.result()
          await this.#retainedLive(j,before,next,transaction,'complete',!!prior,opts)
        }else await this.#verifyKcBinding(j.binding,j.newDigest,opts)
        if(state.event?.kcOperation?.kind==='ingest-file'){
          if(state.event.draftId!==j.draftId||state.event.reviewDigest!==j.reviewDigest)fail('KC_WRITEBACK_JOURNAL_INVALID')
          const {docId,documentTitle,...approved}=state.event.kcOperation.fileImport,{doc,v}=sourceVersion(state,docId,approved.versionId)
          if(doc.title!==documentTitle||sha256(jsonBytes(v))!==sha256(jsonBytes(approved)))fail('KC_WRITEBACK_JOURNAL_INVALID')
          await this.#verifyKcFileVersion(state,docId,v,await this.#snapshot(state,opts),opts)
        }
        if(state.event?.kcOperation?.kind==='document-artifact'){
          if(state.event.draftId!==j.draftId||state.event.reviewDigest!==j.reviewDigest)fail('KC_WRITEBACK_JOURNAL_INVALID')
          const receipt=state.event.kcOperation.documentArtifact,source=artifactSource(state,receipt.docId,receipt.versionId,receipt.sourceSha256)
          const recorded=sourceVersion(state,receipt.docId,receipt.versionId).v.documentArtifacts?.find(a=>a.artifactId===receipt.artifactId)
          if(!recorded||sha256(jsonBytes(recorded))!==sha256(jsonBytes(receipt)))fail('KC_WRITEBACK_JOURNAL_INVALID')
          await verifyOriginal(this.#root,state,source.sourceId,source.versionId)
          const committedTree=await this.#snapshot(state,opts)
          const version=sourceVersion(state,receipt.docId,receipt.versionId).v,link=state.event.kcOperation.originalSource
          if(!link||link.path!==version.kcRawPath||link.sha256!==version.sha256||link.size!==version.size)fail('KC_WRITEBACK_JOURNAL_INVALID')
          this.#assertCanonicalArtifactSource(version,committedTree)
          await verifyArtifactInTree({provider:this.#documentArtifactVerifier,receipt,source,tree:committedTree,opts})
        }
        const warnings=[]
        try{
          if(transaction)await this.#finishRetained(j,before,next,transaction,'complete',state,opts)
          else{await fs.unlink(journalPath);await syncDir(this.#root.path)}
        }catch(error){if(!transaction)throw error;warnings.push('KC_WRITEBACK_JOURNAL_CLEANUP_REQUIRED')}
        return {...vaultSummary(state),committed:true,recovered:true,alreadyCommitted:true,...(transaction?{warnings:['COMMIT_DURABILITY_UNCONFIRMED',...warnings]}:{})}
      }
      if(state.manifestId!==j.baseManifestId||state.snapshotId!==j.baseSnapshotId||state.snapshotDigest!==j.baseDigest)fail('KC_WRITEBACK_JOURNAL_INVALID')
      const {dir,d}=await this.#draft(j.draftId);this.#assertDraft(state,d)
      if(d.reviewDigest!==j.reviewDigest||d.status!=='previewed'||d.mode!=='kc-native')fail('KC_WRITEBACK_JOURNAL_INVALID')
      const baseRoot=await checkedChildren(this.#root,'snapshots',state.snapshotId)
      const base=await this.#snapshot(state,{...opts,...(j.windowsPlan?await this.#windowsRetained.privateOptions(baseRoot,opts):{})})
      const newer=join(await checkedChildren(this.#root,'snapshots'),requireId(j.newSnapshotId))
      const next=await readCanonicalTree(newer,{...opts,...(j.windowsPlan?await this.#windowsRetained.privateOptions(newer,opts):{})})
      if(canonicalDigest(next)!==j.newDigest||j.newDigest!==d.stageDigest)fail('KC_WRITEBACK_JOURNAL_INVALID')
      const expected=reviewedWritebackChanges(canonicalChanges(base,next),d.kcOperation)
      if(sha256(jsonBytes(expected))!==sha256(jsonBytes(j.changes.map(({temporary,beforeMode,afterMode,...x})=>x))))fail('KC_WRITEBACK_JOURNAL_INVALID')
      if(choice==='complete'&&d.kcOperation?.kind==='ingest-file')await this.#verifyKcFileImport(state,d,next,opts)
      if(choice==='complete'&&d.kcOperation?.kind==='document-artifact')await this.#verifyDocumentArtifactCandidate(state,d,base,next,opts)
      let transaction
      if(j.windowsPlan){
        validateWindowsRetainedWriteback(j.windowsPlan,j.changes,base,next)
        transaction=await this.#windowsRetained.open({journalRoot:this.#root.path,journal:j,afterRoot:newer},opts)
        const prior=await transaction.result()
        if(prior&&prior.outcome?.choice!==choice)fail('KC_WRITEBACK_ALREADY_COMMITTED')
        if(prior&&choice==='complete')fail('KC_WRITEBACK_JOURNAL_INVALID')
        await this.#retainedLive(j,base,next,transaction,choice,!!prior,opts,{pending:!prior})
        if(!prior&&(choice==='complete'||await transaction.prepared()))await transaction.apply(choice)
        await this.#retainedLive(j,base,next,transaction,choice,!!prior,opts)
      }else{
        await this.#captureKcBinding(j.binding,opts,tree=>assertWritebackMixed(tree,base,next,j.changes))
        const changes=choice==='complete'?j.changes:inverseWritebackChanges(j.changes)
        const receipt=await applyReviewedCorrection(this.#runtime,{binding:j.binding,targetRoot:choice==='complete'?newer:base.root,alternateTargetRoot:choice==='complete'?base.root:newer,changes,resume:true},opts)
        if(!receipt?.ok)fail('KC_WRITEBACK_RECOVERY_REQUIRED')
        await this.#verifyKcBinding(j.binding,choice==='complete'?j.newDigest:j.baseDigest,opts)
      }
      if(choice==='rollback'){
        const warnings=[]
        if(transaction){
          warnings.push('COMMIT_DURABILITY_UNCONFIRMED')
          try{await this.#finishRetained(j,base,next,transaction,choice,state,opts)}catch{warnings.push('KC_WRITEBACK_JOURNAL_CLEANUP_REQUIRED')}
        }else{await fs.unlink(journalPath);await syncDir(this.#root.path)}
        return {...vaultSummary(state),recovered:true,rolledBack:true,committed:false,...(transaction?{warnings}:{})}
      }
      const {view,importedDocuments}=await this.#assessment(state,dir,d,opts)
      if(!view.canApprove||view.reviewDigest!==j.reviewDigest)fail('KC_WRITEBACK_JOURNAL_INVALID')
      const commit=await this.#commit(state,{...(importedDocuments?{documents:importedDocuments}:{}),snapshotId:j.newSnapshotId,snapshotDigest:j.newDigest,kcCanonical:true,kcBinding:j.binding,noteRefs:view.notes,event:{kind:'approve',kcOperation:d.kcOperation,draftId:d.draftId,reviewDigest:j.reviewDigest,reviewer,time:isoNow(),recovered:true,changed:j.changes}},opts,next)
      const warnings=[...commit.warnings]
      try{
        if(transaction)await this.#finishRetained(j,base,next,transaction,'complete',commit.manifest,opts)
        else{await fs.unlink(journalPath);await syncDir(this.#root.path)}
      }catch{warnings.push('KC_WRITEBACK_JOURNAL_CLEANUP_REQUIRED')}
      return {...vaultSummary(commit.manifest),recovered:true,committed:true,warnings}
    })
  }
  async rejectDraft({draftId,expectedReviewDigest,signal,guard,commitBoundary}){
    const opts={signal,guard,commitBoundary}
    return this.#write(opts,async(state)=>{
      const {dir,d}=await this.#draft(draftId)
      if(d.requestedBy!==state.principal||d.project!==state.project)fail('DRAFT_NOT_AUTHORIZED')
      if(['approved','rejected'].includes(d.status)||(await this.#allHistory(state)).some(m=>completedDraftKinds.has(m.event?.kind)&&m.event.draftId===draftId))fail('DRAFT_CLOSED')
      if(expectedReviewDigest!==undefined&&(!/^[a-f0-9]{64}$/.test(expectedReviewDigest)||d.reviewDigest!==expectedReviewDigest))fail('APPROVAL_STALE')
      const receipt=await this.#saveDraft(dir,{...d,status:'rejected',reviewDigest:null},opts)
      void this.#outputs?.invalidateDraft({...state,draftId}).catch(()=>{})
      return {draftId,rejected:true,...receipt}
    })
  }
  async *#historyEntries(state,opts={}){
    const parentDir=await checkedChildren(this.#root,'manifests')
    let current=state
    for(let i=0;i<2048;i++){
      await ensureAuthorized(opts);yield current
      const id=current.parent;if(!id)return
      requireId(id);const bytes=await secureRead(join(parentDir,id+'.json'));if(sha256(bytes)!==current.parentSha256)fail('HISTORY_CHANGED')
      const m=JSON.parse(bytes.toString('utf8'))
      if(m.manifestId!==id||m.generation!==current.generation-1||m.vaultId!==state.vaultId)fail('HISTORY_INVALID')
      assertScope(m,this.#scope);current=m
    }
    fail('HISTORY_LIMIT')
  }
  async #allHistory(state){
    const out=[];for await(const m of this.#historyEntries(state))out.push(m);return out
  }
  async history(opts={}){
    const states=await this.#allHistory(await this.#state(opts));await ensureAuthorized(opts)
    return states.map(m=>({generation:m.generation,snapshotId:m.snapshotId,updatedAt:m.updatedAt,event:m.event}))
  }
  async prepareRestore({snapshotId,ownerTask,requestedBy=this.#scope.principal,signal,guard,commitBoundary}){
    const opts={signal,guard,commitBoundary};requireId(snapshotId)
    return this.#write(opts,async(state)=>{
      if(requestedBy!==state.principal||(ownerTask!==undefined&&!identifier(ownerTask)))fail('SCOPE_REQUIRED')
      if(state.kcBinding)fail('KC_BOUND_OPERATION_UNQUALIFIED')
      const old=(await this.#allHistory(state)).find(m=>m.snapshotId===snapshotId)
      if(!old)fail('SNAPSHOT_NOT_FOUND')
      if(old.snapshotId===state.snapshotId)fail('SNAPSHOT_ALREADY_ACTIVE')
      if(old.template.templateId!==state.template.templateId||old.template.version!==state.template.version)fail('TEMPLATE_CHANGED')
      const past=await this.#snapshot(old,{...opts,verifyBinding:false}),{files}=past
      const draftId=uuid('draft'),dir=join(await checkedChildren(this.#root,'drafts'),draftId);await createDir(dir)
      const stage=await this.#newStage(dir,files,{kcCanonical:old.kcCanonical===true,directories:past.directories,opts})
      const d={draftId,baseGeneration:state.generation,baseManifestId:state.manifestId,template:state.template,kcCanonical:old.kcCanonical===true,status:'draft',mode:'restore',restoreOf:snapshotId,selectedEvidence:[],requestedBy,project:state.project,ownerTask:ownerTask??null,stageId:stage.id,stageDigest:stage.digest,createdAt:isoNow(),reviewDigest:null}
      const receipt=await this.#saveDraft(dir,d,opts);return {...draftSummary(d),...receipt}
    })
  }
}
