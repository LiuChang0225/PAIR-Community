/** Stable native storage-domain row; retain the one original domain facility. */
import * as Domain from '@deepseek-ai/dsh-storage-domain'
export const name='storage-domain'
export const inject=['storage','sessionPersistence','pairNativeSessionHost']
export const Config=Domain.Config
export async function apply(ctx,config){
  const host=ctx.get('pairNativeSessionHost')
  if(!host||![4,5].includes(host.generation))throw Error('PAIR_METADATA_NATIVE_HOST_REQUIRED')
  return Domain.apply(ctx,await host.routeStorage(ctx,config))
}
