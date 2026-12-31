/** Stable native session-persistence-jsonl row for PAIR host composition.
 * No activation or installation here; the compatible profile marker alone
 * selects the physical owner. Stock legacy JSONL remains exactly the owner
 * on old/fresh profiles, including Windows where V5 is not qualified. */
import {dirname,basename,resolve} from 'node:path'
import * as Jsonl from '@deepseek-ai/dsh-session-persistence-jsonl'
import {reconcileReceipts} from '@pair/session-authority/reconcile'
import {acquireMetadataLease,inspectNativeSessionHostProfile,mountVersionedSessionOwner,mountSessionMetadataBackend,requestNativeMetadataLeaseRelease,SessionMetadataError} from './index.mjs'
export const name='session-persistence-jsonl'
export const Config=Jsonl.Config
const fail=code=>{throw new SessionMetadataError(code)}
const qualification=Object.freeze({schema:2,qualification:'C-provider-native-system-tool-errors',reconcileReceipts})
export async function apply(ctx,config){
  if(typeof config?.root!=='string'||resolve(config.root)!==config.root||basename(config.root)!=='sessions')fail('PAIR_METADATA_NATIVE_STORE_UNSUPPORTED')
  const root=dirname(config.root)
  const mode=await inspectNativeSessionHostProfile(root)
  if(mode.kind==='legacy'){
    // No marker, no new writer, no migration. Preserve native defaults and
    // native Config, including the product's zstd compression.
    await Jsonl.apply(ctx,config)
    ctx.provide('pairNativeSessionHost',Object.freeze({generation:4,routeStorage:(_ctx,domain)=>domain}))
    return
  }
  const lease=await acquireMetadataLease(root)
  try{
    const current=await inspectNativeSessionHostProfile(root)
    if(current.kind!=='versioned'||current.activationId!==mode.activationId)fail('PAIR_METADATA_ACTIVATION_INVALID')
    ctx.effect(()=>()=>requestNativeMetadataLeaseRelease(lease))
    const owner=await mountVersionedSessionOwner(ctx,lease,{receiptQualification:qualification,legacyCompression:config.compression??'zstd'})
    // Only the original native domain contribution uses this one exact
    // profile lifetime. SDK package availability is deliberately independent.
    ctx.provide('pairNativeSessionHost',Object.freeze({generation:5,routeStorage:async(scope,domain)=>{
      const current=await inspectNativeSessionHostProfile(root)
      if(current.kind!=='versioned'||current.activationId!==mode.activationId||scope.sessionPersistence?.identity!==owner.identity)
        fail('PAIR_METADATA_ACTIVATION_INVALID')
      return mountSessionMetadataBackend(scope,lease,domain)
    }}))
  }catch(error){
    // On failure before owner mount, release. A published owner/failed native
    // teardown retains the lease, rather than inventing stopped authority.
    try{await requestNativeMetadataLeaseRelease(lease)}catch{}
    throw error
  }
}
