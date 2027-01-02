/** Stable native session-persistence-jsonl row for PAIR host composition.
 * No activation or installation here; the compatible profile marker alone
 * selects the physical owner. Stock legacy JSONL remains exactly the owner
 * on old/fresh profiles, including Windows where V5 is not qualified. */
import {dirname,basename,resolve,join} from 'node:path'
import {mkdir,realpath,lstat} from 'node:fs/promises'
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
    const active=async()=>{
      const current=await inspectNativeSessionHostProfile(root)
      if(current.kind!=='versioned'||current.activationId!==mode.activationId||ctx.sessionPersistence?.identity!==owner.identity)
        fail('PAIR_METADATA_ACTIVATION_INVALID')
    }
    const sdkStatePath=id=>{
      if(typeof id!=='string'||!/^session-[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/u.test(id))fail('PAIR_SDK_PRODUCT_STATE_INVALID')
      return join(root,'sdk-copilot',id)
    }
    const stateDirectory=async (id,routeLease,resume)=>{
      await active()
      const provider=ctx.get('pairSdkTextPreviewRoute')
      if(provider?.kind!=='local-product-byok'||routeLease?.kind!=='local-product-byok'||!provider.owns(routeLease)||routeLease.hostSessionId!==id)
        fail('PAIR_SDK_PRODUCT_STATE_INVALID')
      const seen=await owner.resolveOwner(id)
      if(seen.owner.kind!=='v5'||seen.owner.binding.engineContractVersion!==8||seen.owner.binding.recoveryId!==routeLease.sdkSessionId||
         seen.owner.binding.routeRef.revision!==routeLease.route.revision||seen.header.cwd!==routeLease.cwd||seen.hostReceiptSchema!==2)
        fail('PAIR_SDK_PRODUCT_STATE_INVALID')
      if(await realpath(root)!==root)fail('PAIR_SDK_PRODUCT_STATE_INVALID')
      const path=sdkStatePath(id)
      for(const dir of [dirname(path),path]){
        if(!resume){try{await mkdir(dir,{mode:0o700})}catch(error){if(error.code!=='EEXIST'||dir===path)fail('PAIR_SDK_PRODUCT_STATE_INVALID')}}
        let info
        try{info=await lstat(dir)}catch{fail('PAIR_SDK_PRODUCT_STATE_INVALID')}
        if(!info.isDirectory()||info.isSymbolicLink()||await realpath(dir)!==dir)fail('PAIR_SDK_PRODUCT_STATE_INVALID')
      }
      await active();routeLease.assertCurrentNow();return path
    }
    ctx.provide('pairNativeSessionHost',Object.freeze({generation:5,sdkStatePath,stateDirectory,routeStorage:async(scope,domain)=>{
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
