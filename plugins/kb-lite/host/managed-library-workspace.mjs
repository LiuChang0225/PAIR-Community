/** Stable library-dedicated native Workspace. No KB source directory is
 * exposed as cwd. The only way to create this is a verified owner task
 * request with a selected owned library. Filesystem identities reject
 * foreign/reparse paths; an interrupted or unowned directory is not adopted. */
import {join} from 'node:path'
import {lstat} from 'node:fs/promises'
import {Fault} from './bridge.mjs'
import {canonicalDir,confirmDir,directory,createDir,exclusiveWrite,secureRead,atomicWrite,jsonBytes,sha256,syncDir,identifier,objectId,ensureAuthorized,assertProfileStorage} from '../core/common.mjs'
const fail=code=>{throw new Fault(code)}
const match=(a,b)=>Array.isArray(a)&&Array.isArray(b)&&a.length===2&&b.length===2&&a.every((x,i)=>x===b[i])
export function createManagedLibraryWorkspace(ctx,{dataRoot,profileStorage=null}){
 const active=new Map()
 async function check(o){if(typeof o.guard!=='function'||!identifier(o.principal)||!objectId(o.vaultId))fail('SCOPE_REQUIRED');await ensureAuthorized(o);await assertProfileStorage(profileStorage,'recheck');await ensureAuthorized(o)}
 async function resolve(o){
  await check(o)
  const root=await canonicalDir(dataRoot),parent=await directory(join(root.path,'managed-workspaces-v1'),{create:true});await confirmDir(root)
  const parentPath=join(parent.path,o.vaultId);let folder,pin,marker,record
  try{await lstat(parentPath);folder=await canonicalDir(parentPath)}catch(e){
   if(e.code!=='ENOENT')throw e
   folder=await createDir(parentPath);pin=await createDir(join(folder.path,'work'))
   record={schema:1,principal:o.principal,vaultId:o.vaultId,workspaceId:null,workIdentity:pin.identity}
   await check(o);await confirmDir(folder);await exclusiveWrite(join(folder.path,'owner.json'),jsonBytes(record))
  }
  marker=join(folder.path,'owner.json')
  if(!record)try{record=JSON.parse((await secureRead(marker,8192)).toString('utf8'))}catch{fail('MANAGED_WORKSPACE_NOT_OWNED')}
  if(record.schema!==1||record.principal!==o.principal||record.vaultId!==o.vaultId||record.workspaceId!==null&&!identifier(record.workspaceId))fail('MANAGED_WORKSPACE_NOT_OWNED')
  pin??=await canonicalDir(join(folder.path,'work'))
  if(!match(pin.identity,record.workIdentity))fail('MANAGED_WORKSPACE_NOT_OWNED')
  await check(o);await confirmDir(parent);await confirmDir(folder);await confirmDir(pin)
  return {folder,pin,marker,record}
 }
 function location(w){return ctx.workspaceRegistry.environments.mainDirectory(w.defaultEnvironmentId)}
 function matches(pin){return ctx.workspaceRegistry.list().filter(w=>location(w)===pin.path)}
 function expectedTitle(label){if(typeof label!=='string'||!label.trim()||label.length>160||/[\x00-\x1f]/.test(label))fail('INVALID_LABEL');return '知识库 · '+label.trim()}
 async function reviewRoot(o,{create=false}={}){
  await check(o)
  const home=await canonicalDir(dataRoot),folder=await canonicalDir(join(home.path,'managed-workspaces-v1',o.vaultId))
  let record;try{record=JSON.parse((await secureRead(join(folder.path,'owner.json'),8192)).toString('utf8'))}catch{fail('MANAGED_WORKSPACE_NOT_OWNED')}
  if(record.schema!==1||record.principal!==o.principal||record.vaultId!==o.vaultId)fail('MANAGED_WORKSPACE_NOT_OWNED')
  const reviews=await directory(join(folder.path,'review-receipts'),{create});await confirmDir(folder);await check(o);return reviews
 }
 const externalReviewGrantValid=x=>typeof x==='string'&&/^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(x)
 const refsValid=rows=>Array.isArray(rows)&&rows.length>0&&rows.length<=64&&rows.every(x=>x&&objectId(x.docId)&&objectId(x.versionId))&&new Set(rows.map(x=>x.docId+'/'+x.versionId)).size===rows.length
 return Object.freeze({
  updateIdle:()=>active.size===0,
  async recordReview(o){
   if(!objectId(o.draftId)||!identifier(o.sourceSessionId)||!identifier(o.workspaceId)||!objectId(o.baseSnapshotId)||!refsValid(o.docVersions)||o.externalGrantId!==undefined&&!externalReviewGrantValid(o.externalGrantId))fail('MANAGED_DRAFT_SCOPE_REQUIRED')
   await this.validate(o,o.workspaceId)
   const dir=await reviewRoot(o,{create:true})
   const record={schema:1,kind:o.externalGrantId===undefined?'prepared-managed-compile':'prepared-managed-external-compile',...(o.externalGrantId===undefined?{}:{externalGrantId:o.externalGrantId}),principal:o.principal,vaultId:o.vaultId,sourceSessionId:o.sourceSessionId,workspaceId:o.workspaceId,draftId:o.draftId,baseSnapshotId:o.baseSnapshotId,docVersions:o.docVersions.map(({docId,versionId})=>({docId,versionId}))}
   await check(o);await confirmDir(dir)
   await exclusiveWrite(join(dir.path,o.draftId+'.json'),jsonBytes({...record,receiptDigest:sha256(jsonBytes(record))}))
   await syncDir(dir.path);await check(o);return true
  },
  async reviewReceipt(o){
   if(!objectId(o.draftId))fail('MANAGED_DRAFT_SCOPE_REQUIRED')
   await check(o)
   try{
    const dir=await reviewRoot(o),r=JSON.parse((await secureRead(join(dir.path,o.draftId+'.json'),32768)).toString('utf8'))
    const {receiptDigest,...record}=r
    if(record.schema!==1||!(record.kind==='prepared-managed-compile'&&record.externalGrantId===undefined||record.kind==='prepared-managed-external-compile'&&externalReviewGrantValid(record.externalGrantId))||record.principal!==o.principal||record.vaultId!==o.vaultId||record.draftId!==o.draftId||
       !identifier(record.sourceSessionId)||!identifier(record.workspaceId)||!objectId(record.baseSnapshotId)||!refsValid(record.docVersions)||receiptDigest!==sha256(jsonBytes(record)))return null
    await check(o);return r
   }catch(e){await check(o);return null}
  },
  async ensure(o){
   if(typeof ctx.workspaceRegistry?.create!=='function'||typeof ctx.workspaceRegistry?.environments?.mainDirectory!=='function')fail('MANAGED_WORKSPACE_UNAVAILABLE')
   const key=JSON.stringify([o.principal,o.vaultId]);if(active.has(key))fail('MANAGED_WORKSPACE_BUSY')
   const run=(async()=>{
    const {folder,pin,marker,record}=await resolve(o),title=expectedTitle(o.label)
    let w=record.workspaceId===null?null:ctx.workspaceRegistry.get(record.workspaceId)
    const existing=matches(pin)
    if(w?(location(w)!==pin.path||existing.length!==1||existing[0]!==w):existing.length!==0)fail('MANAGED_WORKSPACE_NOT_OWNED')
    const previouslyMapped=!!w
    await check(o);await confirmDir(pin)
    if(!w)w=await ctx.workspaceRegistry.create(pin.path,title)
    const registered=matches(pin)
    if(!w||!identifier(w.id)||ctx.workspaceRegistry.get(w.id)!==w||location(w)!==pin.path||registered.length!==1||registered[0]!==w)fail('MANAGED_WORKSPACE_NOT_OWNED')
    if(!previouslyMapped&&w.title!==title)fail('MANAGED_WORKSPACE_NOT_OWNED')
    await check(o);await confirmDir(pin)
    if(w.title!==title){if(typeof w.setTitle!=='function')fail('MANAGED_WORKSPACE_UNAVAILABLE');await w.setTitle(title)}
    if(record.workspaceId!==w.id)await atomicWrite(marker,jsonBytes({...record,workspaceId:w.id}),{beforeRename:async()=>{await check(o);await confirmDir(folder);await confirmDir(pin);if(ctx.workspaceRegistry.get(w.id)!==w||location(w)!==pin.path)fail('MANAGED_WORKSPACE_NOT_OWNED')}})
    await check(o);await confirmDir(pin);return {workspaceId:w.id,label:w.title,managed:true}
   })()
   active.set(key,run);try{return await run}finally{active.delete(key)}
  },
  async validate(o,workspaceId){
   // Validation must never create a managed directory or mutate Workspace.
   await check(o)
   const root=await canonicalDir(dataRoot),folder=await canonicalDir(join(root.path,'managed-workspaces-v1',o.vaultId)),pin=await canonicalDir(join(folder.path,'work'))
   let r;try{r=JSON.parse((await secureRead(join(folder.path,'owner.json'),8192)).toString('utf8'))}catch{fail('MANAGED_WORKSPACE_NOT_OWNED')}
   if(r.schema!==1||r.principal!==o.principal||r.vaultId!==o.vaultId||r.workspaceId!==workspaceId||!match(r.workIdentity,pin.identity))fail('MANAGED_WORKSPACE_NOT_OWNED')
   const w=ctx.workspaceRegistry.get(workspaceId)
   if(!w||location(w)!==pin.path||matches(pin).length!==1)fail('MANAGED_WORKSPACE_NOT_OWNED')
   await check(o);await confirmDir(folder);await confirmDir(pin);return true
  }
 })
}
