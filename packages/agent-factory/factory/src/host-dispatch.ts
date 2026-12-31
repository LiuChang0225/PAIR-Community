/** PAIR-internal single AgentFactory admission boundary. No second registry.
 * The only executable lifecycle is the existing Pi V4 lifecycle. Engine-bound
 * V5 owners must not reach ordinary SessionData or native crash repair until
 * a typed, commit-first SessionData/Agent lifecycle is qualified.
 */
import { AsyncLocalStorage } from 'node:async_hooks'
import type { Context } from '@deepseek-ai/cordis'
import type { AgentFactory, AgentStartRequest, AgentHandle } from '@deepseek-ai/dsh-agent'
import type { SessionId, SessionHeader } from '@deepseek-ai/dsh-session'

export interface EngineBinding {
  readonly engineId: 'pi' | 'copilot-sdk'
  readonly engineContractVersion: 1
  readonly recoveryId: string
}
type OwnerObservation = Readonly<{
  owner: Readonly<{kind:'legacy-v4';id:string}|{kind:'v5';id:string;binding:EngineBinding}>
  header: Readonly<SessionHeader>
  revision: string
  hostReceiptSchema?: 1
}>
type OwnerResolver = {readonly persistenceId?:string;readonly identity?:unknown;resolveOwner(id:SessionId,options:{signal:AbortSignal}):Promise<OwnerObservation>}

export type HostEngineAdmission =
  | Readonly<{kind:'legacy-v4-pi-only';sessionId:SessionId;engineId:'pi';engineContractVersion:1}>
  | Readonly<{kind:'new-receipt-owner';sessionId:SessionId;binding:EngineBinding}>
  | Readonly<{kind:'persisted-owner';sessionId:SessionId;binding:EngineBinding;observation:OwnerObservation}>

/** Future non-legacy lifecycle must consume exactly the owner's admission and
 * own asynchronous commit-first session publication/teardown. Deliberately
 * not accepted as a configurable callback until the real native interface is
 * implemented; a syntactically valid AgentHandle would not prove ownership. */
export interface TypedEngineLifecycle {
  start(ownerCtx:Context,request:Exclude<AgentStartRequest,{kind:'data'}>,
    admission:Exclude<HostEngineAdmission,{kind:'legacy-v4-pi-only'}>):Promise<AgentHandle>
}

type ChoiceFrame = {readonly fiber:Context['fiber'];readonly sessionId:SessionId;readonly binding:EngineBinding;used:boolean;active:boolean}
const fail = (code:string):never => { throw Error(code) }
const legacy = (sessionId:SessionId):HostEngineAdmission => Object.freeze({kind:'legacy-v4-pi-only',sessionId,engineId:'pi',engineContractVersion:1})
const uuid=/^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/u
const physicalId=(x:unknown):x is SessionId=>typeof x==='string'&&x.startsWith('session-')&&uuid.test(x.slice(8))
const exactBinding = (x:unknown):x is EngineBinding => {
  if(typeof x!=='object'||x===null||Array.isArray(x))return false
  const b=x as Record<string,unknown>
  return Object.keys(b).sort().join('|')==='engineContractVersion|engineId|recoveryId'&&
    (b.engineId==='pi'||b.engineId==='copilot-sdk')&&b.engineContractVersion===1&&typeof b.recoveryId==='string'&&uuid.test(b.recoveryId)
}
function resolver(value:unknown):OwnerResolver|undefined {
  if(typeof value!=='object'||value===null)return undefined
  const p=value as Partial<OwnerResolver>
  let tagged=false
  try{const id=JSON.parse(p.persistenceId??'null');tagged=Array.isArray(id)&&id.length===2&&id[0]==='pair-versioned-jsonl-v4-v5'&&typeof id[1]==='string'}catch{}
  if(tagged&&typeof p.resolveOwner==='function')return p as OwnerResolver
  // A malformed versioned service or an unrelated resolver cannot turn into
  // legacy Pi. Ordinary stock native JSONL has neither this tag nor resolver.
  if(tagged||typeof p.resolveOwner==='function')fail('PAIR_FACTORY_OWNER_RESOLVER_UNQUALIFIED')
  return undefined
}

export function createHostEngineDispatcher({
  getPersistence, startLegacy, lifetimeSignal, qualificationChoices=false,
}: {
  readonly getPersistence:()=>unknown
  readonly startLegacy:AgentFactory['start']
  readonly lifetimeSignal:AbortSignal
  readonly qualificationChoices?:boolean
}){
  const choices=new AsyncLocalStorage<ChoiceFrame>()
  async function admit(ownerCtx:Context,request:AgentStartRequest,signal:AbortSignal):Promise<HostEngineAdmission>{
    const choice=choices.getStore()
    if(choice!==undefined){
      if(!choice.active||choice.used)fail('PAIR_FACTORY_ENGINE_CHOICE_SCOPE_MISMATCH')
      choice.used=true
    }
    signal.throwIfAborted();ownerCtx.fiber.assertActive()
    const sessionId=request.kind==='data'?request.data.header.id:request.sessionId
    if(choice!==undefined){
      if(request.kind!=='create'||choice.fiber!==ownerCtx.fiber||choice.sessionId!==sessionId)
        fail('PAIR_FACTORY_ENGINE_CHOICE_SCOPE_MISMATCH')
      if(!resolver(getPersistence()))fail('PAIR_FACTORY_TYPED_OWNER_REQUIRED')
      return Object.freeze({kind:'new-receipt-owner',sessionId,binding:choice.binding})
    }
    const store=resolver(getPersistence())
    if(!store||request.kind==='create')return legacy(sessionId)
    // Read-only real owner observation BEFORE ordinary SessionData open (which
    // can append interrupted turn closers) or data preparation and publication.
    const observed=await store.resolveOwner(sessionId,{signal})
    signal.throwIfAborted();ownerCtx.fiber.assertActive()
    const current=resolver(getPersistence())
    if(!current||current.persistenceId!==store.persistenceId||
      (store.identity===undefined?current!==store:current.identity!==store.identity))
      fail('PAIR_FACTORY_OWNER_CHANGED')
    if(observed?.owner?.id!==sessionId||observed.header?.id!==sessionId||observed.header.version!==4||
      typeof observed.revision!=='string'||observed.revision.length===0)fail('PAIR_FACTORY_ENGINE_SESSION_MISMATCH')
    if(observed.owner.kind==='legacy-v4'){
      if(observed.hostReceiptSchema!==undefined)fail('PAIR_FACTORY_OWNER_RESOLVER_UNQUALIFIED')
      return legacy(sessionId)
    }
    if(observed.owner.kind!=='v5'||!physicalId(sessionId)||!exactBinding(observed.owner.binding)||
      (observed.hostReceiptSchema!==undefined&&observed.hostReceiptSchema!==1))fail('PAIR_FACTORY_OWNER_RESOLVER_UNQUALIFIED')
    return Object.freeze({kind:'persisted-owner',sessionId,binding:observed.owner.binding,observation:observed})
  }
  const factory:AgentFactory=Object.freeze({
    async start(ownerCtx:Context,request:AgentStartRequest):Promise<AgentHandle>{
      let transferred=false
      try{
        const signal=request.signal?AbortSignal.any([request.signal,lifetimeSignal]):lifetimeSignal
        const admission=await admit(ownerCtx,request,signal)
        signal.throwIfAborted();ownerCtx.fiber.assertActive()
        if(admission.kind!=='legacy-v4-pi-only'){
          if(request.kind==='data')fail('PAIR_FACTORY_BOUND_DATA_TRANSFER_UNQUALIFIED')
          if(admission.binding.engineId==='copilot-sdk')fail('PAIR_FACTORY_COPILOT_TYPED_LIFECYCLE_REQUIRED')
          fail('PAIR_FACTORY_BOUND_PI_TYPED_LIFECYCLE_REQUIRED')
        }
        transferred=true
        return await startLegacy(ownerCtx,request)
      } catch(error){
        // Keep both admission and writer release failures observable. The
        // legacy lifecycle owns the data after handoff and closes it itself.
        if(!transferred&&request.kind==='data'){
          try{await request.data.close()}catch(closeError){throw new AggregateError([error,closeError],'PAIR_FACTORY_DATA_ADMISSION_AND_CLOSE_FAILED')}
        }
        throw error
      }
    },
  })
  return Object.freeze({factory,
    /** Isolated candidate host-only qualification; not AgentOptions, settings,
     * plugin registration, model choice, persisted selection, or an RPC. */
    qualifyCreate<T>(ownerCtx:Context,sessionId:SessionId,binding:EngineBinding,invoke:()=>Promise<T>):Promise<T>{
      if(!qualificationChoices)fail('PAIR_FACTORY_ENGINE_CHOICE_DISABLED')
      if(choices.getStore()!==undefined||!physicalId(sessionId)||!exactBinding(binding)||binding.engineId!=='copilot-sdk')
        fail('PAIR_FACTORY_ENGINE_CHOICE_INVALID')
      const frame:ChoiceFrame={fiber:ownerCtx.fiber,sessionId,binding:Object.freeze({...binding}),used:false,active:true}
      return choices.run(frame,async()=>{try{return await invoke()}finally{frame.active=false}})
    },
  })
}
