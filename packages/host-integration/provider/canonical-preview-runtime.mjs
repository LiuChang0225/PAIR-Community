// Source-only derivative of reviewed canonical alpha.17, NOT an archive/production update.
import {createHash} from 'node:crypto'
import {canonicalLock} from './canonical-runtime.mjs'
const sha=value=>createHash('sha256').update(value).digest('hex')
export function renderCanonicalTextPreview(input,{general=false}={}){
 if(sha(input)!==canonicalLock.output['native-dsh.mjs'])throw Error('PAIR_SDK_PREVIEW_CANONICAL_INPUT_DRIFT')
 let text=Buffer.from(input).toString('utf8')
 const change=(a,b)=>{if(text.split(a).length!==2)throw Error('PAIR_SDK_PREVIEW_CANONICAL_ANCHOR_DRIFT');text=text.replace(a,()=>b)}
 change('import { nativeAzureSetupBridge } from "./native-azure-setup-bridge.mjs";','import { nativeAzureSetupBridge } from "./native-azure-setup-bridge.mjs";\nimport {mountSdkTextPreviewRoute} from "./sdk-text-preview-route.mjs";')
 change('const Config = z.object({ providers: z.dict(profile).default({}).volatile() });','const Config = z.object({ providers: z.dict(profile).default({}).volatile(), sdkTextPreview:z.boolean().default(false)'+(general?', sdkGeneralText:z.boolean().default(false)':'')+' });')
 change('\tensureRegistrationFacts();\n\tctx.on("loader/volatile-update"', '\tensureRegistrationFacts();\n\tmountSdkTextPreviewRoute({ctx,config,own,profiles,adapter,resolveApiKey});\n\tctx.on("loader/volatile-update"')
 return Buffer.from(text)
}
