// Isolated host boot, exactly one visible native persistence service.
import { Context } from '@deepseek-ai/cordis'
import SessionStore from '@deepseek-ai/dsh-session-store'
import PersistedSessionDataService from '@deepseek-ai/dsh-session-data-persisted'
import { mountVersionedSessionOwner, planMetadataActivation,stageMetadataActivation,commitMetadataActivation,stageVersionedSessionRoot,commitVersionedSessionRoot } from './index.mjs'
import {persistence,storageAndWorkspace} from './native-fixture.mjs'
export async function activateMetadata(root,lease){
  const legacy=await persistence(root)
  try{
    const plan=await planMetadataActivation(lease,legacy.sessionPersistence)
    return commitMetadataActivation(lease,await stageMetadataActivation(lease,plan))
  }finally{await legacy.fiber.dispose()}
}
export async function activateRoot(lease){
  const staged=await stageVersionedSessionRoot(lease)
  return commitVersionedSessionRoot(lease,staged)
}
export async function ownerContext(root,lease,{workspace=true,receiptQualification}={}){
  const ctx=new Context()
  try{
    await ctx.plugin(SessionStore);await ctx.plugin(PersistedSessionDataService)
    // Actual native plugin scope; no existing persistence on main context.
    await ctx.plugin({name:'test-versioned-session-owner',apply:async scope=>{await mountVersionedSessionOwner(scope,lease,{receiptQualification})}})
    if(workspace)await storageAndWorkspace(ctx,root,lease)
    return ctx
  }catch(e){await ctx.fiber.dispose();throw e}
}
