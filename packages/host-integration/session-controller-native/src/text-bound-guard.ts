import {symbols,type Context} from '@deepseek-ai/cordis'
import {RemoteError} from '@deepseek-ai/dsh-typert-protocol'
import type {NativeTextAgent} from '@pair/agent-factory/native-contract'
import type {SessionId} from '@deepseek-ai/dsh-session'
import type {VersionedSessionOwner} from '@pair/session-authority/owner'
const deny=(reason:string):never=>{throw new RemoteError('gateway/bad-request',reason,{})}
export async function rejectLegacyBound(ctx:Context,id:SessionId|undefined):Promise<void>{
    if(id===undefined)return
    const live=ctx.agents.get(id) as NativeTextAgent|undefined
    if(live?.textTurn)deny('PAIR_TEXT_LEGACY_COMMAND_UNSUPPORTED')
    if(live!==undefined)return
    const owner=ctx.get('sessionPersistence') as VersionedSessionOwner|undefined
    if(!owner||typeof owner.readBoundNativeProjection!=='function')return
    // Existing caller's native gateway has already authorized this resource.
    // Cold classification is read-only, before legacy query/restore/mutation.
    try{
      const seen=await owner.resolveOwner(id,ctx.invocation===undefined?{}:{signal:ctx.invocation.signal})
      const current=ctx.get('sessionPersistence')
      if(!current||(Reflect.get(current,symbols.original)??current)!==(Reflect.get(owner,symbols.original)??owner))deny('PAIR_TEXT_OWNER_CHANGED')
      if(seen.hostReceiptSchema!==undefined)deny('PAIR_TEXT_LEGACY_COMMAND_UNSUPPORTED')
    }catch(error){
      const current=ctx.get('sessionPersistence')
      if(!current||(Reflect.get(current,symbols.original)??current)!==(Reflect.get(owner,symbols.original)??owner))deny('PAIR_TEXT_OWNER_CHANGED')
      if((error as {code?:string})?.code==='PAIR_SESSION_NOT_FOUND')return
      throw error
    }
  }
