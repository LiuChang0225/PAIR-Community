/** Explicit RC5 source candidate only. Does not alter the sealed alpha.21
 * product source pins or any default seed. Input is the exact canonical
 * production native Provider body already including native profile-use seam. */
import {createHash} from 'node:crypto'
const expected='cca9c6f5d2b73da0972fff3634e4906d942d90528298019bed9f0b0c96ecd23f'
export function renderCanonicalLocalSdkProduct(input){
 if(createHash('sha256').update(input).digest('hex')!==expected)throw Error('PAIR_LOCAL_SDK_CANONICAL_INPUT_DRIFT')
 let text=Buffer.from(input).toString('utf8')
 const change=(before,after)=>{
  if(text.split(before).length!==2)throw Error('PAIR_LOCAL_SDK_CANONICAL_ANCHOR_DRIFT')
  text=text.replace(before,()=>after)
 }
 change('import {mountSdkTextPreviewRoute} from "./sdk-text-preview-route.mjs";',
   'import {mountSdkTextPreviewRoute} from "./sdk-text-preview-route.mjs";\nimport {mountSdkLocalProductRoute} from "./sdk-local-product-route.mjs";')
 change('sdkGeneralText:z.boolean().default(false) });','sdkGeneralText:z.boolean().default(false), sdkHostProductText:z.boolean().default(false) });')
 change('    mountSdkTextPreviewRoute({ctx,config,own,profiles,adapter,resolveApiKey,beginNativeUse,runNativeUse});',
   '    if(config.sdkHostProductText===true)mountSdkLocalProductRoute({ctx,config,own,profiles,adapter,beginNativeUse,runNativeUse,providers:pairNativeRoutes});\n    else mountSdkTextPreviewRoute({ctx,config,own,profiles,adapter,resolveApiKey,beginNativeUse,runNativeUse});')
 return Buffer.from(text)
}
