/** Direct strict wire contract for the same native sessionController binding. */
import {z} from 'zod'
import {validateSessionEventData,validateSurfaceMetadata} from '@deepseek-ai/dsh-session/types'
import {createTypertRemoteInfo} from '@deepseek-ai/dsh-typert-protocol/remote-info'
const pkg='@pair/session-controller-native-text'
const type=(name,create)=>({mode:'strict',typeSymbol:pkg+'#'+name,create})
const sid=z.string().regex(/^session-[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/u)
// Existing native history IDs need not be SDK-generated UUIDs. The capability
// query only classifies a real native Session; the physical owner still checks
// its identity and SDK execution commands retain their strict UUID contract.
export const nativeCapabilitySessionId=z.string().min(1).max(256)
const rid=z.string().regex(/^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/u)
const text=z.enum(['FIXTURE:WARMUP','FIXTURE:HOLD','FIXTURE:READ synthetic document doc-a'])
const qualification=z.literal('native-read-fixture').optional()
const target=z.strictObject({sessionId:sid,qualification})
const request=z.strictObject({sessionId:sid,requestId:rid,text,qualification})
const cancel=z.strictObject({sessionId:sid,requestId:rid,qualification})
const outcome=z.discriminatedUnion('state',[
 z.strictObject({requestId:rid,state:z.literal('complete'),finalContent:z.string().min(1).max(1024*1024)}),
 z.strictObject({requestId:rid,state:z.literal('unresolved')})
])
const capability=z.discriminatedUnion('kind',[z.strictObject({kind:z.literal('legacy-native'),engine:z.literal('pi')}),z.strictObject({kind:z.literal('awaited-text-fixture'),engine:z.literal('copilot-sdk'),contractVersion:z.literal(1),tools:z.literal(false),queue:z.literal(false),attachments:z.literal(false),modelSwitch:z.literal(false)}),z.strictObject({kind:z.literal('awaited-native-read-fixture'),engine:z.literal('copilot-sdk'),contractVersion:z.literal(1),tools:z.literal('fixture-read-only'),queue:z.literal(false),attachments:z.literal(false),modelSwitch:z.literal(false)})])
const event=z.strictObject({type:z.string(),seq:z.number().int().nonnegative(),time:z.number().int(),
 data:z.json(),ignorable:z.literal(true).optional(),surfaceOp:z.json().optional(),sourceEventSeqs:z.json().optional()})
 .superRefine((value,ctx)=>{try{validateSurfaceMetadata(value);validateSessionEventData(value,'pair text native wire event')}catch{ctx.addIssue({code:'custom',message:'invalid native event'})}})
const history=z.strictObject({engine:z.literal('copilot-sdk'),contractVersion:z.literal(1),
 qualification,revision:z.string(),nativeEventCount:z.number().int().nonnegative(),events:z.array(event).max(120),
 attempts:z.array(z.strictObject({requestId:rid.optional(),text:text.optional(),state:z.enum(['complete','unresolved']),finalContent:z.string().max(1024*1024).optional()}))})
const method=(name,input,result,{stream=false,signal=true}={})=>{
 const codec=type(name+'Input',()=>input)
 return {service:'sessionController',invocation:{kind:'direct'},...(signal?{cancellation:{parameter:'signal'}}:{}),
 parameters:[{name:'request',source:'json',codec,strictCodec:codec}],result:type(name+'Output',()=>result),
 ...(stream?{mode:'stream'}:{})}
}
export const textRemote=createTypertRemoteInfo({package:pkg,methods:{
 'session/discoverText':method('DiscoverText',z.strictObject({qualification}),z.strictObject({engine:z.literal('copilot-sdk'),kind:z.enum(['awaited-text-fixture','awaited-native-read-fixture']),contractVersion:z.literal(1)}),{signal:false}),
 'session/createText':method('CreateText',z.strictObject({engine:z.literal('copilot-sdk'),workspaceId:z.string().min(1).max(128).optional(),qualification}),target),
 'session/submitText':method('SubmitText',request,outcome),
 'session/capabilityText':method('CapabilityText',z.strictObject({sessionId:nativeCapabilitySessionId,qualification}),capability),
 'session/historyText':method('HistoryText',target,history),
 'session/followText':method('FollowText',target,history,{stream:true}),
 'session/cancelText':method('CancelText',cancel,z.strictObject({requested:z.literal(true)}),{signal:false})
}},z)
