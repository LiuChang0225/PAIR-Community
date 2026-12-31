/**
 * PAIR-owned candidate metadata activation. No registered production route.
 * Native storage-json, storage-domain and WorkspaceRegistry remain authoritative.
 * Current qualified activation platform: Darwin/physical native JSONL home.
 */
import { constants } from 'node:fs'
import { lstat, realpath, open, mkdir, link, unlink, readdir, rmdir } from 'node:fs/promises'
import { isAbsolute, resolve, join, dirname } from 'node:path'
import { createHash, randomUUID } from 'node:crypto'
import { isDeepStrictEqual } from 'node:util'
import { tryLockExclusive } from '@deepseek-ai/node-addon-system/flock'
import { storageBackendServiceKey } from '@deepseek-ai/dsh-storage'
import { JsonStorageBackend } from '@deepseek-ai/dsh-storage-json'
import { workspaceDomainSpec, workspaceRecord } from '@deepseek-ai/dsh-workspace'

export const METADATA_GENERATION = 5
export const METADATA_BACKEND = 'pair-session-metadata-v5'
const LIMIT = 64 * 1024 * 1024
const MARKER_LIMIT = 8192
const intentName = '.pair-session-metadata-v5.intent.json'
const markerName = '.pair-session-metadata-v5.active.json'
const lockName = '.pair-session-metadata-v5.lock'
const targetName = 'storages-session-v5'
const workspaceName = 'workspace.json'
const ownerIntentName = '.pair-session-owner-v5.intent.json'
const ownerMarkerName = '.pair-session-owner-v5.active.json'
const leases = new WeakMap(), plans = new WeakMap(), prepared = new WeakMap(), ownerPrepared = new WeakMap()
export class SessionMetadataError extends Error {
  constructor(code) { super(code); this.name='SessionMetadataError'; this.code=code }
}
const fail = code => { throw new SessionMetadataError(code) }
const safeError = error => error instanceof SessionMetadataError ? error : new SessionMetadataError('PAIR_METADATA_IO_FAILED')
const hash = bytes => createHash('sha256').update(bytes).digest('hex')
const identity = info => info.dev.toString()+':'+info.ino.toString()
const stamp = s => ({fileIdentity:identity(s),size:Number(s.size),mtime:s.mtimeNs.toString(),ctime:s.ctimeNs.toString()})
const own = (o,k) => Object.hasOwn(o,k)
const plain = o => o!==null&&typeof o==='object'&&!Array.isArray(o)&&Object.getPrototypeOf(o)===Object.prototype
const exact = (o, keys) => plain(o)&&isDeepStrictEqual(Object.keys(o).sort(),[...keys].sort())
const unique = values => Array.isArray(values)&&new Set(values).size===values.length
function hasIntersection(left,right){const set=new Set(right);return left.some(x=>set.has(x))}
const canonical = obj => Buffer.from(JSON.stringify(obj)+'\n','utf8')
const uuid = /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/u
const digest = /^[0-9a-f]{64}$/u
const objectId = /^\d+:\d+$/u
const numberString = /^-?\d+$/u
const readStat = path => lstat(path,{bigint:true}).catch(e=>{if(e.code==='ENOENT')return null;throw e})
async function physicalDir(path) {
  if(typeof path!=='string'||!isAbsolute(path)||resolve(path)!==path)fail('PAIR_METADATA_PATH_UNQUALIFIED')
  const s=await readStat(path)
  if(!s?.isDirectory()||s.isSymbolicLink()||await realpath(path)!==path)fail('PAIR_METADATA_PATH_UNQUALIFIED')
  return identity(s)
}
async function boundedFile(path, limit) {
  await physicalDir(dirname(path))
  const f=await open(path,constants.O_RDONLY|constants.O_NOFOLLOW)
  try {
    const a=await f.stat({bigint:true})
    if(!a.isFile()||a.nlink!==1n||a.size>BigInt(limit))fail('PAIR_METADATA_FILE_UNQUALIFIED')
    // Read no more than the bounded prior size, including one extra byte
    // to catch unexpected growth. Recheck native file identity and revision.
    const bytes=Buffer.alloc(Number(a.size)+1)
    let offset=0
    while(offset<bytes.length){
      const r=await f.read(bytes,offset,bytes.length-offset,offset);if(!r.bytesRead)break
      offset+=r.bytesRead
    }
    const b=await f.stat({bigint:true}), p=await readStat(path)
    if(offset!==Number(a.size)||!p?.isFile()||p.isSymbolicLink()||
        !isDeepStrictEqual(stamp(a),stamp(b))||!isDeepStrictEqual(stamp(a),stamp(p)))fail('PAIR_METADATA_SNAPSHOT_CHANGED')
    return {bytes:bytes.subarray(0,offset),revision:stamp(a)}
  }finally{await f.close()}
}
function parse(bytes, compact) {
  let o
  try{o=JSON.parse(new TextDecoder('utf-8',{fatal:true}).decode(bytes))}
  catch{fail('PAIR_METADATA_INVALID')}
  const expected=compact?canonical(o):Buffer.from(JSON.stringify(o,null,2)+'\n')
  if(!expected.equals(bytes))fail('PAIR_METADATA_INVALID')
  return o
}
function decodeWorkspace(bytes) {
  const o=parse(bytes,false)
  if(!exact(o,['unit','global','tables'])||!exact(o.unit,['name','version'])||
      o.unit.name!=='workspace'||o.unit.version!==3||!exact(o.tables,['workspaces','environments'])||
      !plain(o.tables.workspaces)||!plain(o.tables.environments))fail('PAIR_METADATA_WORKSPACE_UNQUALIFIED')
  const g=workspaceDomainSpec.global.schema.safeParse(o.global)
  if(!g.success||!isDeepStrictEqual(g.data,o.global)||g.data.initialized!==true||g.data.pendingMutation!==undefined)fail('PAIR_METADATA_WORKSPACE_UNQUALIFIED')
  const ids=Object.keys(o.tables.workspaces), envs=Object.keys(o.tables.environments)
  if(!unique(g.data.workspaceIds)||g.data.workspaceIds.length!==ids.length||g.data.workspaceIds.some(x=>!own(o.tables.workspaces,x))||
      !unique(g.data.archivedSessionIds)||!unique(g.data.pinnedSessionIds)||
      hasIntersection(g.data.archivedSessionIds,g.data.pinnedSessionIds))fail('PAIR_METADATA_WORKSPACE_UNQUALIFIED')
  const sessions=new Set(), owners=new Set()
  for(const value of Object.values(o.tables.workspaces)){
    const r=workspaceRecord.safeParse(value)
    if(!r.success||!isDeepStrictEqual(r.data,value)||!own(o.tables.environments,r.data.defaultEnvironmentId)||owners.has(r.data.defaultEnvironmentId))fail('PAIR_METADATA_WORKSPACE_UNQUALIFIED')
    owners.add(r.data.defaultEnvironmentId)
    for(const id of r.data.sessionIds){
      if(sessions.has(id))fail('PAIR_METADATA_WORKSPACE_UNQUALIFIED')
      sessions.add(id)
    }
  }
  if(owners.size!==envs.length)fail('PAIR_METADATA_WORKSPACE_UNQUALIFIED')
  for(const e of Object.values(o.tables.environments)){
    const r=workspaceDomainSpec.tables.environments.valueSchema.safeParse(e)
    if(!r.success||!isDeepStrictEqual(r.data,e))fail('PAIR_METADATA_WORKSPACE_UNQUALIFIED')
  }
  return new Set([...sessions,...g.data.archivedSessionIds,...g.data.pinnedSessionIds])
}
async function validateNativeInventory(root,persistence,sessionIds) {
  // Native current backend is not chosen by a caller-supplied arbitrary path.
  if(persistence?.persistenceId!==JSON.stringify(['jsonl',join(root,'sessions')])||typeof persistence.list!=='function')
    fail('PAIR_METADATA_NATIVE_STORE_UNSUPPORTED')
  await physicalDir(join(root,'sessions'))
  // This candidate has no V5 persistence router: never silently hide an
  // existing V5 root behind native V4-only Session inventory.
  if(await hasVersionedOwnerArtifacts(root))fail('PAIR_METADATA_V5_WRITER_UNSUPPORTED')
  let rows
  try{rows=await persistence.list()}catch{fail('PAIR_METADATA_INVENTORY_UNQUALIFIED')}
  const found=new Set()
  if(!Array.isArray(rows))fail('PAIR_METADATA_INVENTORY_UNQUALIFIED')
  for(const row of rows){
    const h=row?.header
    if(typeof h?.id!=='string'||h.version!==4||found.has(h.id))fail('PAIR_METADATA_INVENTORY_UNQUALIFIED')
    found.add(h.id)
  }
  for(const id of sessionIds)if(!found.has(id))fail('PAIR_METADATA_SESSION_REFERENCE_MISSING')
}
// Root loss cannot make an explicitly staged/activated profile look legacy.
// Inspect all fixed owner lifecycle records, including malformed/foreign ones.
async function hasVersionedOwnerArtifacts(root){
  for(const name of ['sessions-v5',ownerIntentName,ownerMarkerName])if(await readStat(join(root,name)))return true
  return false
}
const legacyFile = root => join(root,'storages',workspaceName)
const activatedRoot = root => join(root,targetName)
async function snapshot(root,persistence) {
  const file=await boundedFile(legacyFile(root),LIMIT)
  const refs=decodeWorkspace(file.bytes)
  await validateNativeInventory(root,persistence,refs)
  const after=await boundedFile(legacyFile(root),LIMIT)
  if(!isDeepStrictEqual(file.revision,after.revision)||!file.bytes.equals(after.bytes))fail('PAIR_METADATA_SNAPSHOT_CHANGED')
  return {...file,sha256:hash(file.bytes)}
}
function validIntent(o,profileId) {
  if(!exact(o,['kind','generation','activationId','profileIdentity','source'])||
      o.kind!=='pair-session-metadata-intent'||o.generation!==METADATA_GENERATION||
      typeof o.activationId!=='string'||!uuid.test(o.activationId)||o.profileIdentity!==profileId||
      !exact(o.source,['fileIdentity','size','mtime','ctime','sha256'])||
      typeof o.source.fileIdentity!=='string'||!objectId.test(o.source.fileIdentity)||!Number.isSafeInteger(o.source.size)||o.source.size<1||o.source.size>LIMIT||
      typeof o.source.mtime!=='string'||!numberString.test(o.source.mtime)||
      typeof o.source.ctime!=='string'||!numberString.test(o.source.ctime)||
      typeof o.source.sha256!=='string'||!digest.test(o.source.sha256))fail('PAIR_METADATA_ACTIVATION_INVALID')
  return o
}
async function optionalRecord(path,limit=MARKER_LIMIT) {
  if(!await readStat(path))return null
  const file=await boundedFile(path,limit)
  const value=parse(file.bytes,true)
  if(!plain(value))fail('PAIR_METADATA_ACTIVATION_INVALID')
  return value
}
async function status(root) {
  const profileId=await physicalDir(root)
  const intent=await optionalRecord(join(root,intentName))
  const marker=await optionalRecord(join(root,markerName))
  const target=await readStat(activatedRoot(root))
  if(intent)validIntent(intent,profileId)
  if(!intent&&!marker&&!target)return {kind:'legacy',profileId}
  if(!intent)fail('PAIR_METADATA_ACTIVATION_INVALID')
  if(!marker)return {kind:'pending',profileId,intent}
  if(!exact(marker,['kind','generation','activationId','intentSha256','targetRootIdentity'])||
      marker.kind!=='pair-session-metadata-active'||marker.generation!==METADATA_GENERATION||
      marker.activationId!==intent.activationId||marker.intentSha256!==hash(canonical(intent))||
      marker.targetRootIdentity!==await physicalDir(activatedRoot(root)))fail('PAIR_METADATA_ACTIVATION_INVALID')
  const workspace=await readStat(join(activatedRoot(root),workspaceName))
  if(!workspace?.isFile()||workspace.isSymbolicLink()||workspace.nlink!==1n)fail('PAIR_METADATA_ACTIVATION_INVALID')
  return {kind:'active',profileId,intent,marker}
}
/** Read-only guard for a future compatible launcher. Does not govern old binaries. */
export async function assertCompatibleMetadataProfile(root,supportedGeneration) {
  if(![4,METADATA_GENERATION].includes(supportedGeneration))fail('PAIR_METADATA_GENERATION_UNSUPPORTED')
  try{
    const s=await status(root)
    if(s.kind==='pending')fail('PAIR_METADATA_ACTIVATION_PENDING')
    if(s.kind==='active'&&supportedGeneration!==METADATA_GENERATION)fail('PAIR_METADATA_DOWNGRADE_UNSUPPORTED')
    if(await hasVersionedOwnerArtifacts(root))fail('PAIR_METADATA_V5_WRITER_UNSUPPORTED')
    return s.kind==='active'?METADATA_GENERATION:4
  }catch(error){throw safeError(error)}
}
async function syncDir(path) { const f=await open(path,'r');try{await f.sync()}finally{await f.close()} }
async function publish(path,bytes) {
  const parent=dirname(path), tmp=join(parent,'.pair-metadata-'+randomUUID()+'.tmp')
  await physicalDir(parent)
  const f=await open(tmp,'wx',0o600)
  try{
    try{await f.writeFile(bytes);await f.sync()}finally{await f.close()}
    await link(tmp,path);await unlink(tmp);await syncDir(parent)
  }finally{await unlink(tmp).catch(e=>{if(e.code!=='ENOENT')throw e})}
}
async function getLease(token) {
  const l=leases.get(token)
  if(!l||l.closed||l.closing||l.releaseRequested)fail('PAIR_METADATA_LEASE_REQUIRED')
  if(await physicalDir(l.root)!==l.profileId||
      !(await readStat(join(l.root,lockName)))?.isFile()||
      identity(await l.handle.stat({bigint:true}))!==identity(await lstat(join(l.root,lockName),{bigint:true})))
    fail('PAIR_METADATA_LEASE_REQUIRED')
  return l
}
/** Candidate lifetime lease for cooperating new hosts. Old binaries do not honor it. */
export async function acquireMetadataLease(root) {
  if(process.platform!=='darwin')fail('PAIR_METADATA_PLATFORM_UNQUALIFIED')
  let profileId,handle
  const path=typeof root==='string'?join(root,lockName):''
  try{profileId=await physicalDir(root);handle=await open(path,constants.O_CREAT|constants.O_RDWR|constants.O_NOFOLLOW,0o600)}
  catch(error){throw safeError(error)}
  try{
    const s=await handle.stat({bigint:true}), p=await lstat(path,{bigint:true})
    if(!s.isFile()||s.nlink!==1n||!p.isFile()||identity(s)!==identity(p))fail('PAIR_METADATA_LEASE_REQUIRED')
    try{await tryLockExclusive(handle.fd)}
    catch(e){if(['EAGAIN','EWOULDBLOCK'].includes(e.code))fail('PAIR_METADATA_LEASE_BUSY');throw e}
    if(identity(await lstat(path,{bigint:true}))!==identity(s))fail('PAIR_METADATA_LEASE_REQUIRED')
    await syncDir(root)
  }catch(e){await handle.close();throw safeError(e)}
  const state={root,profileId,handle,closed:false,closing:false,mounted:false,ownerMounted:false,ownerIdentity:undefined,ownerReceiptQualification:false,ownerMixedReceiptQualification:false,busy:false,releaseRequested:false}
  const token=Object.freeze({async release(){
    if(state.closed)return
    if(state.mounted||state.ownerMounted||state.busy||state.closing)fail('PAIR_METADATA_LEASE_IN_USE')
    state.closing=true
    try{await handle.close();state.closed=true}catch(error){throw safeError(error)}finally{state.closing=false}
  }})
  leases.set(token,state)
  return token
}
// Product Cordis root teardown may dispose the original domain and native
// owner concurrently. The exact same kernel handle belongs to both until
// their *successful* native closes; never let an early plugin disposer
// release it or lose the release obligation.
async function releaseAfterOwners(l){
  if(!l.releaseRequested||l.closed||l.closing||l.busy||l.mounted||l.ownerMounted)return
  l.closing=true
  try{await l.handle.close();l.closed=true}catch(error){throw safeError(error)}finally{l.closing=false}
}
export async function requestNativeMetadataLeaseRelease(token){
  const l=leases.get(token)
  if(!l)fail('PAIR_METADATA_LEASE_REQUIRED')
  l.releaseRequested=true
  // If actual owners still exist, the last successful close settles the
  // handle. This is not a stopped-owner receipt or permission to migrate.
  await releaseAfterOwners(l)
}
async function withLease(token,fn){
  const l=leases.get(token)
  if(!l||l.closed||l.closing||l.busy||l.releaseRequested)fail('PAIR_METADATA_LEASE_IN_USE')
  l.busy=true
  try{await getLease(token);return await fn(l)}catch(error){throw safeError(error)}finally{l.busy=false;await releaseAfterOwners(l)}
}
function sameSource(intent,s) {
  return isDeepStrictEqual(intent.source,{...s.revision,sha256:s.sha256})
}
/** Explicit inspect, with no mutation to old/new metadata. */
export async function planMetadataActivation(token,persistence) {
  return withLease(token,async l=>{
    if(l.mounted)fail('PAIR_METADATA_LEASE_IN_USE')
    const s=await status(l.root)
    if(s.kind==='active')fail('PAIR_METADATA_ALREADY_ACTIVE')
    const snap=await snapshot(l.root,persistence)
    const intent=s.intent??{kind:'pair-session-metadata-intent',generation:METADATA_GENERATION,
      activationId:randomUUID(),profileIdentity:l.profileId,source:{...snap.revision,sha256:snap.sha256}}
    if(!sameSource(intent,snap))fail('PAIR_METADATA_SNAPSHOT_CHANGED')
    const plan=Object.freeze({activationId:intent.activationId,snapshotSha256:snap.sha256,resuming:s.kind==='pending'})
    plans.set(plan,{token,intent,persistence})
    return plan
  })
}
/** Call only after host/user activation approval. Durable intent then snapshot. */
export async function stageMetadataActivation(token,plan) {
  return withLease(token,async l=>{
    const p=plans.get(plan)
    if(!p||p.token!==token||l.mounted)fail('PAIR_METADATA_PLAN_REQUIRED')
    const s=await status(l.root)
    if(s.kind==='active')fail('PAIR_METADATA_ALREADY_ACTIVE')
    if(s.intent&&!isDeepStrictEqual(s.intent,p.intent))fail('PAIR_METADATA_PLAN_STALE')
    const snap=await snapshot(l.root,p.persistence)
    if(!sameSource(p.intent,snap))fail('PAIR_METADATA_SNAPSHOT_CHANGED')
    if(!s.intent)await publish(join(l.root,intentName),canonical(p.intent))
    const target=activatedRoot(l.root)
    if(!await readStat(target)){await mkdir(target,{mode:0o700});await syncDir(l.root)}
    const targetRootIdentity=await physicalDir(target)
    const names=await readdir(target)
    if(names.some(x=>x!==workspaceName))fail('PAIR_METADATA_TARGET_UNQUALIFIED')
    const path=join(target,workspaceName)
    if(!await readStat(path))await publish(path,snap.bytes)
    const staged=await boundedFile(path,LIMIT)
    if(!staged.bytes.equals(snap.bytes))fail('PAIR_METADATA_SNAPSHOT_CHANGED')
    const result=Object.freeze({activationId:p.intent.activationId})
    prepared.set(result,{...p,targetRootIdentity,plan})
    return result
  })
}
/** Cancel only the exact unpublished preparation from this native lease.
 * Neither committed metadata nor old source/session bytes are rolled back.
 * If interrupted, the retained intent is still pending and the normal
 * stopped re-stage path can reconstruct identical staged bytes. */
export async function cancelPreparedMetadataActivation(token,staged){
  return withLease(token,async l=>{
    const p=prepared.get(staged)
    if(!p||p.token!==token||l.mounted||l.ownerMounted)fail('PAIR_METADATA_PLAN_REQUIRED')
    const s=await status(l.root)
    if(s.kind!=='pending'||!isDeepStrictEqual(s.intent,p.intent))fail('PAIR_METADATA_PLAN_STALE')
    if(await hasVersionedOwnerArtifacts(l.root))fail('PAIR_METADATA_V5_WRITER_UNSUPPORTED')
    const target=activatedRoot(l.root),path=join(target,workspaceName)
    if(await physicalDir(target)!==p.targetRootIdentity||!isDeepStrictEqual(await readdir(target),[workspaceName]))
      fail('PAIR_METADATA_TARGET_UNQUALIFIED')
    const dest=await boundedFile(path,LIMIT)
    if(hash(dest.bytes)!==p.intent.source.sha256||dest.bytes.length!==p.intent.source.size)
      fail('PAIR_METADATA_SNAPSHOT_CHANGED')
    // Remove only this intent's own staging files, marker absent, while the
    // exact lease is retained. Original workspace and session logs untouched.
    await unlink(path);await syncDir(target);await rmdir(target);await syncDir(l.root)
    await unlink(join(l.root,intentName));await syncDir(l.root)
    prepared.delete(staged);plans.delete(p.plan)
    return Object.freeze({activationId:p.intent.activationId,generation:4,cancelled:true})
  })
}
/** Marker last; no replacing a published snapshot or silently re-activating. */
export async function commitMetadataActivation(token,staged) {
  return withLease(token,async l=>{
    const p=prepared.get(staged)
    if(!p||p.token!==token||l.mounted)fail('PAIR_METADATA_PLAN_REQUIRED')
    const s=await status(l.root)
    if(s.kind!=='pending'||!isDeepStrictEqual(s.intent,p.intent))fail('PAIR_METADATA_PLAN_STALE')
    const target=activatedRoot(l.root)
    if(await physicalDir(target)!==p.targetRootIdentity||!isDeepStrictEqual(await readdir(target),[workspaceName]))
      fail('PAIR_METADATA_TARGET_UNQUALIFIED')
    const dest=await boundedFile(join(target,workspaceName),LIMIT)
    const source=await snapshot(l.root,p.persistence)
    if(!sameSource(p.intent,source)||!dest.bytes.equals(source.bytes))fail('PAIR_METADATA_SNAPSHOT_CHANGED')
    const marker={kind:'pair-session-metadata-active',generation:METADATA_GENERATION,activationId:p.intent.activationId,
      intentSha256:hash(canonical(p.intent)),targetRootIdentity:p.targetRootIdentity}
    await publish(join(l.root,markerName),canonical(marker))
    return Object.freeze({activationId:marker.activationId,generation:METADATA_GENERATION})
  })
}
/** Physical V5 root activation is separate from the native workspace snapshot.
 * Existing active metadata alone is not authorization to create/replace V5
 * history. Marker binds the actual root identity to that exact activation.
 */
async function ownerRootStatus(root,s){
  if(s.kind!=='active')fail(s.kind==='pending'?'PAIR_METADATA_ACTIVATION_PENDING':'PAIR_METADATA_NOT_ACTIVE')
  const path=join(root,'sessions-v5'), target=await readStat(path)
  const intent=await optionalRecord(join(root,ownerIntentName)),marker=await optionalRecord(join(root,ownerMarkerName))
  if(!intent&&!marker&&!target)return {kind:'absent'}
  if(!exact(intent,['kind','generation','activationId','profileIdentity'])||
     intent.kind!=='pair-session-owner-intent'||intent.generation!==5||
     intent.activationId!==s.intent.activationId||intent.profileIdentity!==s.profileId)
    fail('PAIR_METADATA_OWNER_ACTIVATION_INVALID')
  if(!marker)return {kind:'pending',intent}
  if(!exact(marker,['kind','generation','activationId','intentSha256','rootIdentity'])||
    marker.kind!=='pair-session-owner-active'||marker.generation!==5||
    marker.activationId!==intent.activationId||marker.intentSha256!==hash(canonical(intent))||
    marker.rootIdentity!==await physicalDir(path))fail('PAIR_METADATA_OWNER_ACTIVATION_INVALID')
  return {kind:'active',intent,marker}
}
/** The canonical product mount observes, never activates, a profile. An
 * incomplete metadata/root commit is not a legacy fallback. Unsupported
 * platform rejects an active generation before a native writer is mounted. */
export async function inspectNativeSessionHostProfile(root){
  try{
    // Fresh/old native homes follow their original platform/root semantics.
    // Only a present activation artifact invokes the stricter physical V5
    // classifier. A missing home is native legacy creation, not migration.
    const artifacts=[intentName,markerName,targetName,'sessions-v5',ownerIntentName,ownerMarkerName]
    if(!(await Promise.all(artifacts.map(name=>readStat(join(root,name))))).some(Boolean))
      return Object.freeze({kind:'legacy',generation:4})
    const s=await status(root)
    if(s.kind==='legacy'){
      if(await hasVersionedOwnerArtifacts(root))fail('PAIR_METADATA_V5_WRITER_UNSUPPORTED')
      return Object.freeze({kind:'legacy',generation:4})
    }
    if(s.kind==='pending')fail('PAIR_METADATA_ACTIVATION_PENDING')
    const owner=await ownerRootStatus(root,s)
    if(owner.kind!=='active')fail('PAIR_METADATA_OWNER_ACTIVATION_PENDING')
    if(process.platform!=='darwin')fail('PAIR_METADATA_PLATFORM_UNQUALIFIED')
    return Object.freeze({kind:'versioned',generation:5,activationId:s.marker.activationId})
  }catch(e){throw safeError(e)}
}

/** Explicit, interruptible preparation; never adopt an existing unclaimed root. */
export async function stageVersionedSessionRoot(token){
  return withLease(token,async l=>{
    if(l.mounted||l.ownerMounted)fail('PAIR_METADATA_LEASE_IN_USE')
    const s=await status(l.root),state=await ownerRootStatus(l.root,s)
    if(state.kind==='active')fail('PAIR_METADATA_OWNER_ALREADY_ACTIVE')
    const intent=state.intent??{kind:'pair-session-owner-intent',generation:5,activationId:s.intent.activationId,profileIdentity:s.profileId}
    if(state.kind==='absent')await publish(join(l.root,ownerIntentName),canonical(intent))
    const path=join(l.root,'sessions-v5')
    if(!await readStat(path)){await mkdir(path,{mode:0o700});await syncDir(l.root)}
    const rootIdentity=await physicalDir(path)
    if((await readdir(path)).length!==0)fail('PAIR_METADATA_OWNER_ROOT_NOT_EMPTY')
    await syncDir(path)
    const result=Object.freeze({activationId:intent.activationId,resuming:state.kind==='pending'})
    ownerPrepared.set(result,{token,intent,rootIdentity})
    return result
  })
}
/** Commit marker last, no automatic adoption/recreation of a previously used root. */
export async function commitVersionedSessionRoot(token,staged){
  return withLease(token,async l=>{
    const p=ownerPrepared.get(staged)
    if(!p||p.token!==token||l.mounted||l.ownerMounted)fail('PAIR_METADATA_PLAN_REQUIRED')
    const s=await status(l.root),state=await ownerRootStatus(l.root,s),path=join(l.root,'sessions-v5')
    if(state.kind!=='pending'||!isDeepStrictEqual(state.intent,p.intent)||
      await physicalDir(path)!==p.rootIdentity||(await readdir(path)).length!==0)
      fail('PAIR_METADATA_OWNER_ACTIVATION_INVALID')
    const marker={kind:'pair-session-owner-active',generation:5,activationId:p.intent.activationId,
      intentSha256:hash(canonical(p.intent)),rootIdentity:p.rootIdentity}
    await publish(join(l.root,ownerMarkerName),canonical(marker))
    return Object.freeze({activationId:marker.activationId,generation:5})
  })
}
/** Private candidate mount: one logical native service, prior active metadata
 * and separately committed root, same actual metadata profile lease. No
 * production route or automatic enabling of the physical root.
 */
export async function mountVersionedSessionOwner(ctx,token,{receiptQualification,legacyCompression='none'}={}){
  return withLease(token,async l=>{
    if(l.mounted||l.ownerMounted||ctx.get('sessionPersistence')!==undefined||
      ctx.get('storageDomain')!==undefined||ctx.get('workspaceRegistry')!==undefined)fail('PAIR_METADATA_MOUNT_ORDER')
    const s=await status(l.root),state=await ownerRootStatus(l.root,s)
    if(state.kind!=='active')fail('PAIR_METADATA_OWNER_ACTIVATION_PENDING')
    const {createVersionedSessionOwner}=await import('@pair/session-authority/owner')
    const mounted=await createVersionedSessionOwner(ctx,l.root,{receiptQualification,legacyCompression})
    try{
      const after=await ownerRootStatus(l.root,await status(l.root))
      if(after.kind!=='active'||!isDeepStrictEqual(after.marker,state.marker))fail('PAIR_METADATA_OWNER_ACTIVATION_INVALID')
      // Service is registered but ALL mutations are disabled until the actual
      // combined native inventory validates every current metadata reference.
      // A missing old ID must not be recreated into that stale membership.
      const path=join(activatedRoot(l.root),workspaceName),before=await boundedFile(path,LIMIT)
      await validateOwnerRows(mounted.service,decodeWorkspace(before.bytes),mounted.mixedQualification)
      const checked=await boundedFile(path,LIMIT)
      if(!isDeepStrictEqual(checked.revision,before.revision)||!checked.bytes.equals(before.bytes))fail('PAIR_METADATA_SNAPSHOT_CHANGED')
      const final=await ownerRootStatus(l.root,await status(l.root))
      if(final.kind!=='active'||!isDeepStrictEqual(final.marker,state.marker))fail('PAIR_METADATA_OWNER_ACTIVATION_INVALID')
      l.ownerMounted=true;l.ownerIdentity=mounted.service.identity;l.ownerReceiptQualification=receiptQualification!==undefined;l.ownerMixedReceiptQualification=mounted.mixedQualification
      ctx.effect(()=>async()=>{
        // Failed native teardown keeps the lifetime lease obligation.
        await mounted.close();l.ownerMounted=false;l.ownerIdentity=undefined;l.ownerReceiptQualification=false;l.ownerMixedReceiptQualification=false;await releaseAfterOwners(l)
      })
      mounted.activate()
      return mounted.service
    }catch(e){await mounted.close();throw e}
  })
}
async function validateOwnerInventory(l,ctx,refs){
  const persistence=ctx.get('sessionPersistence')
  if(!l.ownerMounted||persistence?.identity!==l.ownerIdentity||
    persistence.persistenceId!==JSON.stringify(['pair-versioned-jsonl-v4-v5',l.root]))
    fail('PAIR_METADATA_NATIVE_STORE_UNSUPPORTED')
  const state=await ownerRootStatus(l.root,await status(l.root))
  if(state.kind!=='active')fail('PAIR_METADATA_OWNER_ACTIVATION_PENDING')
  await validateOwnerRows(persistence,refs,l.ownerMixedReceiptQualification)
}
async function validateOwnerRows(persistence,refs,mixedQualification=false){
  let rows
  try{rows=await persistence.list()}catch{fail('PAIR_METADATA_INVENTORY_UNQUALIFIED')}
  const found=new Set()
  for(const row of rows){
    const h=row?.header
    if(typeof h?.id!=='string'||h.version!==4||found.has(h.id))fail('PAIR_METADATA_INVENTORY_UNQUALIFIED')
    if(mixedQualification&&refs.has(h.id)){
      // The actual qualified owner alone classifies each physical reference.
      // Before native WorkspaceRegistry can filter membership or write a row,
      // compare the original inventory cut and exact cold receipt projection.
      try{
        const observed=await persistence.resolveOwner(h.id)
        if(observed.owner.id!==h.id||observed.revision!==row.revision||!isDeepStrictEqual(observed.header,h))
          fail('PAIR_METADATA_INVENTORY_UNQUALIFIED')
        if(observed.hostReceiptSchema!==undefined){
          if(observed.owner.kind!=='v5'||observed.owner.binding.engineId!=='copilot-sdk')fail('PAIR_RECEIPT_WORKSPACE_UNQUALIFIED')
          const view=await persistence.readBoundNativeProjection(h.id)
          if(observed.hostReceiptSchema===2&&!view.initialPermission)fail('PAIR_PERMISSION_BOOTSTRAP_REQUIRED')
          if(view.ownerRevision!==row.revision||!isDeepStrictEqual(view.header,h)||
            !isDeepStrictEqual(view.engineBinding,observed.owner.binding)||view.events.length!==row.eventCount)
            fail('PAIR_METADATA_INVENTORY_UNQUALIFIED')
        }
      }catch(error){if(error instanceof SessionMetadataError)throw error;fail('PAIR_METADATA_INVENTORY_UNQUALIFIED')}
    }
    found.add(h.id)
  }
  for(const id of refs)if(!found.has(id))fail('PAIR_METADATA_SESSION_REFERENCE_MISSING')
}
/**
 * Use as a host-owned Cordis contribution before native storage-domain/
 * WorkspaceRegistry init. Actual native service, not a substitute registry.
 * Caller disposes dependent domain and backend context before releasing lease.
 */
export async function mountSessionMetadataBackend(ctx,token,domainConfig) {
  return withLease(token,async l=>{
    if(l.mounted||ctx.get('storageDomain')!==undefined||ctx.get('workspaceRegistry')!==undefined)fail('PAIR_METADATA_MOUNT_ORDER')
    const s=await status(l.root)
    if(s.kind!=='active')fail(s.kind==='pending'?'PAIR_METADATA_ACTIVATION_PENDING':'PAIR_METADATA_NOT_ACTIVE')
    if(domainConfig?.backend!=='json'||!ctx.storage)fail('PAIR_METADATA_NATIVE_STORE_UNSUPPORTED')
    const routes={...domainConfig.routes}
    for(const [key,value] of Object.entries(routes)){
      if((['workspace','session_projcache'].includes(key)&&value!=='json')||value===METADATA_BACKEND)
        fail('PAIR_METADATA_ROUTE_UNQUALIFIED')
    }
    const target=activatedRoot(l.root)
    const file=await boundedFile(join(target,workspaceName),LIMIT)
    // BEFORE WorkspaceRegistry can prune missing/unreadable session references.
    const refs=decodeWorkspace(file.bytes)
    if(l.ownerMounted){
      if(l.ownerReceiptQualification&&!l.ownerMixedReceiptQualification)fail('PAIR_RECEIPT_WORKSPACE_UNQUALIFIED')
      await validateOwnerInventory(l,ctx,refs)
      const after=await boundedFile(join(target,workspaceName),LIMIT)
      if(!isDeepStrictEqual(file.revision,after.revision)||!file.bytes.equals(after.bytes))fail('PAIR_METADATA_SNAPSHOT_CHANGED')
    }else await validateNativeInventory(l.root,ctx.get('sessionPersistence'),refs)
    const backend=new JsonStorageBackend(target)
    ctx.effect(()=>{
      const unregister=ctx.storage.backend.register(METADATA_BACKEND,backend)
      l.mounted=true
      return async()=>{
        unregister()
        // If native backend close fails, retain the lifetime lease obligation.
        // Do not authorize another metadata owner after incomplete disposal.
        await backend.close();l.mounted=false;await releaseAfterOwners(l)
      }
    })
    ctx.provide(storageBackendServiceKey(METADATA_BACKEND),backend)
    // Schemastery normalizes its config in place. Give it a fresh detached config,
    // not a borrowed/frozen user's route object.
    return {backend:'json',routes:{...routes,workspace:METADATA_BACKEND,session_projcache:METADATA_BACKEND}}
  })
}
