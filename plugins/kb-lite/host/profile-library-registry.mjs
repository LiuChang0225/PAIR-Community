/** Profile ownership catalogue. The original KC store and its scope validation
 * remain authoritative. A legacy adoption records an owner-approved grant to
 * the existing vault (same IDs, sources, manifests and unique external writer).
 * No on-read migration, no cross-project enumeration, and no browser-supplied
 * native project is accepted outside the owner-authorized legacy route. */
import {join} from 'node:path'
import {readdir,lstat,rmdir} from 'node:fs/promises'
import {createHash} from 'node:crypto'
import {Fault} from './bridge.mjs'
import {PROFILE_LIBRARY_SCOPE} from '../core/registry.mjs'
import {canonicalDir,directory,createDir,confirmDir,secureRead,atomicWrite,assertProfileStorage,ensureAuthorized,identifier,objectId,jsonBytes,sha256} from '../core/common.mjs'
const fail=code=>{throw new Fault(code)}
const validProject=x=>identifier(x)&&x!==PROFILE_LIBRARY_SCOPE
const profile=o=>({...o,project:PROFILE_LIBRARY_SCOPE,profileOwned:true})
const legacy=o=>({...o,profileOwned:false})
const digest=o=>sha256(jsonBytes(o))
export async function createProfileLibraryRegistry({base,dataRoot,profileStorage=null}){
 const root=await canonicalDir(dataRoot),dir=await directory(join(root.path,'profile-library-adoptions-v1'),{create:true})
 async function check(o){if(!identifier(o.principal)||typeof o.guard!=='function')fail('SCOPE_REQUIRED');await ensureAuthorized(o);await assertProfileStorage(profileStorage,'recheck');await confirmDir(root);await confirmDir(dir);await ensureAuthorized(o)}
 const receiptPath=(principal,vaultId)=>join(dir.path,createHash('sha256').update(JSON.stringify([principal,vaultId])).digest('hex')+'.json')
 async function readReceipt(file,o){
  await check(o)
  try{
   const record=JSON.parse((await secureRead(file,16384)).toString('utf8'))
   if(record.schema!==1||record.principal!==o.principal||!validProject(record.legacyProject)||!objectId(record.vaultId)||!/^[0-9a-f]{64}$/.test(record.reviewDigest)||!record.source?.commitId||!/^[0-9a-f]{64}$/.test(record.source.commitSha256)||file!==receiptPath(o.principal,record.vaultId))return null
   const {schema,vaultId,principal,legacyProject,source}=record
   if(digest({schema,vaultId,principal,legacyProject,source})!==record.reviewDigest)return null
   await check(o);return record
  }catch(e){await check(o);if(e?.code==='SCOPE_REVOKED')throw e;return null}
 }
 const omitProject=o=>({...o,project:undefined})
 async function ownVault(o){
  try{return await base.getVault(profile(o))}
  catch(e){if(e?.code!=='VAULT_NOT_AUTHORIZED')throw e}
  const r=await readReceipt(receiptPath(o.principal,o.vaultId),o)
  if(r)return base.getVault(legacy({...o,project:r.legacyProject}))
  fail('VAULT_NOT_AUTHORIZED')
 }
 async function ownedRows(o){
  await check(o)
  const rows=await base.listVaults(profile(o)),ids=new Set(rows.map(x=>x.vaultId))
  for(const item of await readdir(dir.path,{withFileTypes:true})){
   if(!item.isFile()||item.isSymbolicLink()||!/^([0-9a-f]{64})\.json$/.test(item.name))continue
   const r=await readReceipt(join(dir.path,item.name),o);if(!r)continue
   if(ids.has(r.vaultId))fail('VAULT_ALREADY_ADOPTED')
   const matches=await base.listVaults(legacy({...o,project:r.legacyProject}))
   const row=matches.find(x=>x.vaultId===r.vaultId)
   if(row){ids.add(row.vaultId);rows.push(row)}
  }
  await check(o);return rows
 }
 return Object.freeze({...base,
   async createVault(o){await check(o);return base.createVault(profile(o))},
   async prepareNewLibrary(o){await check(o);return base.prepareNewLibrary(profile(o))},
   async listVaults(o){
    const rows=await ownedRows(o)
    if(validProject(o.project)){
     const ids=new Set(rows.map(x=>x.vaultId))
     for(const row of await base.listVaults(legacy(o)))if(!ids.has(row.vaultId))rows.push(row)
    }
    await check(o);return rows.sort((a,b)=>a.label.localeCompare(b.label))
   },
   async listOwnedVaults(o){return ownedRows(omitProject(o))},
   async getOwnedVault(o){await check(o);return ownVault(omitProject(o))},
   async getVault(o){
    await check(o)
    try{return await ownVault(o)}catch(e){if(e?.code!=='VAULT_NOT_AUTHORIZED'||!validProject(o.project))throw e}
    return base.getVault(legacy(o))
   },
   async listLegacyVaults(o){
    await check(o);if(!validProject(o.project))fail('SCOPE_REQUIRED')
    const owned=new Set((await ownedRows(o)).map(x=>x.vaultId))
    return (await base.listVaults(legacy(o))).filter(x=>!owned.has(x.vaultId))
   },
   async previewLegacy(o){
    await check(o);if(!validProject(o.project)||!objectId(o.vaultId))fail('SCOPE_REQUIRED')
    const matches=await base.listVaults(legacy(o)),r=matches.find(x=>x.vaultId===o.vaultId)
    if(!r)fail('VAULT_NOT_AUTHORIZED')
    const prior=await readReceipt(receiptPath(o.principal,o.vaultId),o)
    if(prior)fail('VAULT_ALREADY_ADOPTED')
    const source={commitId:r.commitId,commitSha256:r.commitSha256,snapshotId:r.snapshotId,generation:r.generation,label:r.label,kcBound:r.kcBound===true}
    const review={schema:1,vaultId:o.vaultId,principal:o.principal,legacyProject:o.project,source}
    return {...review,reviewDigest:digest(review)}
   },
   async adoptLegacy(o){
    await check(o);if(o.confirmed!==true||typeof o.commitBoundary!=='function'||!validProject(o.project))fail('SCOPE_REQUIRED')
    const review=await this.previewLegacy(o)
    if(review.reviewDigest!==o.reviewDigest)fail('APPROVAL_STALE')
    const file=receiptPath(o.principal,o.vaultId),lockPath=file+'.lock'
    let lock
    try{lock=await createDir(lockPath)}catch{fail('VAULT_ALREADY_ADOPTED')}
    try{
      try{await lstat(file);fail('VAULT_ALREADY_ADOPTED')}catch(e){if(e.code!=='ENOENT')throw e}
      await atomicWrite(file,jsonBytes({...review,adoptedAt:new Date().toISOString()}),{
       beforeRename:async()=>{await check(o);await confirmDir(lock);const current=await this.previewLegacy(o);if(current.reviewDigest!==review.reviewDigest)fail('APPROVAL_STALE');try{await lstat(file);fail('VAULT_ALREADY_ADOPTED')}catch(e){if(e.code!=='ENOENT')throw e}},
       commitBoundary:o.commitBoundary
      })
    }finally{await confirmDir(lock);await rmdir(lock.path)}
    return {adopted:true,vaultId:o.vaultId,reviewDigest:review.reviewDigest}
   }
 })
}
