import {join,parse} from 'node:path'
import {homedir} from 'node:os'
import {canonicalDir,confirmDir,directory,secureRead,atomicWrite,assertProfileStorage} from '../core/common.mjs'
import {createHash} from 'node:crypto'
import {Fault} from './bridge.mjs'
const id=x=>typeof x==='string'&&/^[a-zA-Z0-9][a-zA-Z0-9_.:-]{0,127}$/.test(x)
const fail=code=>{throw new Fault(code)}
const fileKey=(principal,project)=>createHash('sha256').update(JSON.stringify([principal,project])).digest('hex')+'.json'
/** Only a project preference, never the authority for access or a second content store. */
export async function createProjectBindingStore({dataRoot,profileStorage=null}){
  await assertProfileStorage(profileStorage)
  const root=await canonicalDir(dataRoot)
  if(root.path===homedir()||root.path===parse(root.path).root)fail('INVALID_DATA_ROOT')
  const bindings=await directory(join(root.path,'project-preferences'),{create:true})
  async function check(o){if(o.signal?.aborted||typeof o.guard!=='function'||await o.guard()!==true)fail('SCOPE_REVOKED');await assertProfileStorage(profileStorage);await confirmDir(root);await confirmDir(bindings)}
  function fileFor(o){if(!id(o.principal)||!id(o.project))fail('SCOPE_REQUIRED');return join(bindings.path,fileKey(o.principal,o.project))}
  return {
    async get(o){
      const path=fileFor(o);await check(o)
      let v
      try{v=JSON.parse((await secureRead(path,8192)).toString('utf8'))}catch{
        // Absence, damaged preference or invalid source never changes the current task.
        await check(o);return null
      }
      await check(o)
      if(v.principal!==o.principal||v.project!==o.project||!id(v.vaultId))return null
      return v.vaultId
    },
    async set(o){
      const path=fileFor(o);await check(o)
      if(o.vaultId!==null&&!id(o.vaultId))fail('INVALID_ID')
      const bytes=Buffer.from(JSON.stringify({principal:o.principal,project:o.project,vaultId:o.vaultId,updatedAt:new Date().toISOString()})+'\n','utf8')
      return atomicWrite(path,bytes,{beforeRename:async()=>{await check(o);await assertProfileStorage(profileStorage,'recheck');await check(o)},commitBoundary:o.commitBoundary})
    }
  }
}
