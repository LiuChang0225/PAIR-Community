import type {ReceiptWriter,ReceiptPermit,NativeProjection} from './receipt.mjs'
import type {SessionEvent} from '@deepseek-ai/dsh-session'
declare const writer:ReceiptWriter, permit:ReceiptPermit, events:readonly SessionEvent[]
async function snapshot(){
 if(writer.mixedQualification===true){
  const data:NativeProjection=await writer.nativeProjection()
  await writer.appendNative(permit,data.revision,events)
  data.receipts.at(0)?.scope.revision
 }else{
  // @ts-expect-error: no native write for receipt-only qualifier
  await writer.appendNative(permit,'old',events)
 }
}

// V2 is observable identity only. Writer declarations stay v1 in C226b1.
import type {EngineBinding,CopilotPreviewBindingV2} from './index.mjs'
import {parseEngineBinding} from './index.mjs'
import type {VersionedSessionOwner} from './owner.mjs'
import type {V5BodyStore} from './body.mjs'
import type {SessionHeader} from '@deepseek-ai/dsh-session'
declare const v2:CopilotPreviewBindingV2, nativeOwner:VersionedSessionOwner, body:V5BodyStore, header:SessionHeader
const parsed:EngineBinding=parseEngineBinding(v2)
if(parsed.engineContractVersion===2)parsed.routeRef.revision
// Actual owner must prove its configured preview qualification at runtime.
nativeOwner.createNativePublication(header,v2)
// Typed receipt-only preview; ordinary writer remains v1.
body.create(header,v2,{receiptOnly:true})

// @ts-expect-error ordinary v2 body writer still unavailable
body.create(header,v2)
