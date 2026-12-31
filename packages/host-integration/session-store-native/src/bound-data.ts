/** PAIR-owned private commit-first data adapter. Reuses the RC1 native
 * in-memory SessionData implementation and actual registered state service.
 * The only storage owner is the claimed native receipt writer. */
import { ReadonlyArraySessionData } from '@deepseek-ai/dsh-session-data'
import type {Context} from '@deepseek-ai/cordis'
import type { ReadonlySessionData, SessionData, SessionDataService } from '@deepseek-ai/dsh-session-data'
import {checkSessionLog,SessionLogOffset} from '@deepseek-ai/dsh-session'
import type {SessionEvent,SessionMessageProjection} from '@deepseek-ai/dsh-session'
import {takeNativePublicationOwner} from '@pair/session-authority/native-publication'
import type {CommittedNativeEvents,NativePublicationClaim,NativePublicationOwner} from '@pair/session-authority/native-publication'
import {validateSessionLog} from './validation.ts'
import {isDeepStrictEqual} from 'node:util'

// The lower Store only needs the exact original mounted persistence identity,
// never its higher service operations or context module augmentation.
export function nativePersistenceIdentity(ctx:Context):object|undefined {
  const value:unknown=ctx.get('sessionPersistence' as never)
  return value!==null&&(typeof value==='object'||typeof value==='function')?value:undefined
}

// Only an actual one-shot claim creates a bound data/owner pair.
export async function adoptBoundData(ctx:Context,claim:NativePublicationClaim,projections:readonly SessionMessageProjection[]){
  // Resolve these together from one actual context. An internal caller cannot
  // pair a persistence from A with a data service obtained independently in B.
  const service=ctx.get('sessionData'),persistence=nativePersistenceIdentity(ctx)
  if(!service)throw Error('PAIR_BOUND_SESSION_DATA_UNAVAILABLE')
  if(!persistence)throw Error('PAIR_BOUND_SESSION_OWNER_UNAVAILABLE')
  const owner=takeNativePublicationOwner(claim,persistence)
  try{
    const view=await owner.nativeProjection()
    const log=checkSessionLog(owner.header.id,owner.header,view.events,SessionLogOffset(0),'snapshot')
    validateSessionLog(log.header,log.events,log.inheritedEventCount,'shared-frozen',projections)
    const data=new BoundData(log,service)
    return {data,owner,service,persistence,accept:(committed:CommittedNativeEvents,expected:readonly SessionEvent[])=>acceptBoundData(data,committed,expected)}
  }catch(e){await owner.close();throw e}
}

// Both the owning data and its native read-only view are ineligible for
// ordinary Session construction; only the typed one-shot adoption can wrap.
const boundDataViews=new WeakSet<object>()
export const isBoundData=(value:object):boolean=>boundDataViews.has(value)
let acceptBoundData:(data:BoundData,committed:CommittedNativeEvents,expected:readonly SessionEvent[])=>void
class BoundData extends ReadonlyArraySessionData implements SessionData{
  #committing=false
  readonly #view:ReadonlySessionData
  constructor(log:ConstructorParameters<typeof ReadonlyArraySessionData>[0],service:SessionDataService){
    super(log,service)
    // Create the same native forwarding view once, while allowing the base
    // class to recognize writable data. Outside the private commit, even
    // invoking the actual native base append rejects.
    this.#committing=true
    try{this.#view=super.readonlyView()}finally{this.#committing=false}
    boundDataViews.add(this);boundDataViews.add(this.#view)
  }
  protected override get writable(){return this.#committing}
  override readonlyView():ReadonlySessionData{return this.#view}
  override append(_events:readonly SessionEvent[]):never{throw Error('PAIR_BOUND_SESSION_SYNC_APPEND_UNQUALIFIED')}
  override fork():Promise<never>{return Promise.reject(Error('PAIR_BOUND_SESSION_FORK_UNQUALIFIED'))}
  override flush():Promise<void>{return Promise.reject(Error('PAIR_BOUND_SESSION_TYPED_FLUSH_REQUIRED'))}
  override close():Promise<void>{return Promise.reject(Error('PAIR_BOUND_SESSION_TYPED_CLOSE_REQUIRED'))}
  static {acceptBoundData=(data,committed,expected)=>data.#accept(committed,expected)}
  #accept(committed:CommittedNativeEvents,expected:readonly SessionEvent[]):void{
    if(committed.sessionId!==this.header.id||committed.firstSeq!==this.seq||
      !committed.events.length||!isDeepStrictEqual(committed.events,expected))
      throw Error('PAIR_BOUND_SESSION_COMMIT_MISMATCH')
    // Both Session and data use identical frozen readback event references.
    this.#committing=true
    try{super.append(committed.events)}finally{this.#committing=false}
  }
}
export type BoundDataAdoption=Awaited<ReturnType<typeof adoptBoundData>>
export type {NativePublicationClaim,NativePublicationOwner,CommittedNativeEvents}
