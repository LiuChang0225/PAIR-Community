/** Direct strict wire contract for the same native sessionController binding. */
import {z} from 'zod'
import {nativeCapabilitySessionId} from './text-wire.mjs'
import {isGeneralProviderText} from '@pair/session-authority/text-policy'
import {validateSessionEventData,validateSurfaceMetadata} from '@deepseek-ai/dsh-session/types'
import {createTypertRemoteInfo} from '@deepseek-ai/dsh-typert-protocol/remote-info'
const pkg='@pair/session-controller-provider-preview'
const type=(name,create)=>({mode:'strict',typeSymbol:pkg+'#'+name,create})
const sid=z.string().regex(/^session-[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/u)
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
const previewText=z.enum(['FIXTURE:WARMUP','FIXTURE:HOLD'])
const version=z.union([z.literal(2),z.literal(3),z.literal(4),z.literal(5),z.literal(6),z.literal(7),z.literal(8)]).optional()
const previewTarget=z.strictObject({sessionId:sid,contractVersion:version})
const previewSelection=z.strictObject({provider:z.string().regex(/^[a-zA-Z0-9][a-zA-Z0-9_.-]{0,63}$/u),model:z.string().regex(/^[a-zA-Z0-9][a-zA-Z0-9_.-]{0,127}$/u),workspaceId:z.string().min(1).max(128),contractVersion:version})
const previewHistory=history.extend({contractVersion:z.literal(2),qualification:z.literal('provider-text-preview'),attempts:z.array(z.strictObject({requestId:rid.optional(),text:previewText.optional(),state:z.enum(['complete','unresolved']),finalContent:z.string().max(1024*1024).optional()}))})
const previewDiscovery=z.strictObject({kind:z.literal('provider-text-preview'),engine:z.literal('copilot-sdk'),contractVersion:z.literal(2),provider:z.literal('opencode-go'),model:previewSelection.shape.model})
const generalText=z.string().refine(isGeneralProviderText)
const generalHistory=previewHistory.extend({contractVersion:z.literal(3),qualification:z.literal('provider-general-text'),attempts:z.array(z.strictObject({requestId:rid.optional(),text:generalText.optional(),state:z.enum(['complete','unresolved']),finalContent:z.string().max(1024*1024).optional()}))})
const generalDiscovery=previewDiscovery.extend({kind:z.literal('provider-general-text'),contractVersion:z.literal(3)})
const toolHistory=generalHistory.extend({contractVersion:z.literal(4),qualification:z.literal('provider-general-tools')})
const toolDiscovery=generalDiscovery.extend({kind:z.literal('provider-general-tools'),contractVersion:z.literal(4)})
const contextHistory=generalHistory.extend({contractVersion:z.literal(5),qualification:z.literal('provider-native-context')})
const contextDiscovery=generalDiscovery.extend({kind:z.literal('provider-native-context'),contractVersion:z.literal(5)})
const systemHistory=contextHistory.extend({contractVersion:z.literal(6),qualification:z.literal('provider-native-system')})
const systemDiscovery=contextDiscovery.extend({kind:z.literal('provider-native-system'),contractVersion:z.literal(6)})
const systemToolsHistory=systemHistory.extend({contractVersion:z.literal(7),qualification:z.literal('provider-native-system-tools')})
const systemToolsDiscovery=systemDiscovery.extend({kind:z.literal('provider-native-system-tools'),contractVersion:z.literal(7)})
const systemToolErrorsHistory=systemToolsHistory.extend({contractVersion:z.literal(8),qualification:z.literal('provider-native-system-tool-errors')})
const systemToolErrorsDiscovery=systemToolsDiscovery.extend({kind:z.literal('provider-native-system-tool-errors'),contractVersion:z.literal(8),provider:z.string().regex(/^[a-zA-Z0-9][a-zA-Z0-9_.-]{0,63}$/u)})
const previewCapability=z.discriminatedUnion('kind',[z.strictObject({kind:z.literal('legacy-native'),engine:z.literal('pi')}),previewDiscovery.extend({readOnly:z.literal(true).optional(),tools:z.literal(false),queue:z.literal(false),attachments:z.literal(false),modelSwitch:z.literal(false)}),generalDiscovery.extend({readOnly:z.literal(true).optional(),tools:z.literal(false),queue:z.literal(false),attachments:z.literal(false),modelSwitch:z.literal(false)}),toolDiscovery.extend({readOnly:z.literal(true).optional(),tools:z.boolean(),queue:z.literal(false),attachments:z.literal(false),modelSwitch:z.literal(false)}).refine(v=>v.readOnly===true?!v.tools:v.tools),contextDiscovery.extend({readOnly:z.literal(true).optional(),tools:z.literal(false),queue:z.literal(false),attachments:z.literal(false),modelSwitch:z.literal(false)}),systemDiscovery.extend({readOnly:z.literal(true).optional(),tools:z.literal(false),queue:z.literal(false),attachments:z.literal(false),modelSwitch:z.literal(false)}),systemToolsDiscovery.extend({readOnly:z.literal(true).optional(),tools:z.boolean(),queue:z.literal(false),attachments:z.literal(false),modelSwitch:z.literal(false)}).refine(v=>v.readOnly===true?!v.tools:v.tools),systemToolErrorsDiscovery.extend({hostProduct:z.literal(true).optional(),tools:z.boolean(),queue:z.literal(false),attachments:z.literal(false),modelSwitch:z.literal(false)}).refine(v=>v.hostProduct===true?!v.tools:v.tools&&v.provider==='opencode-go')])
const hostDiscovery=z.strictObject({kind:z.literal('host-product'),engine:z.literal('copilot-sdk'),contractVersion:z.literal(8),models:z.array(z.strictObject({provider:z.string().regex(/^[a-zA-Z0-9][a-zA-Z0-9_.-]{0,63}$/u),model:z.string().min(1).max(128)})).max(1024),tools:z.literal(false)})
export const providerPreviewRemote=createTypertRemoteInfo({package:'@pair/session-controller-provider-preview',methods:{
 'session/discoverProviderPreviewText':method('DiscoverProviderPreviewText',z.strictObject({contractVersion:version}),z.union([previewDiscovery,generalDiscovery,toolDiscovery,contextDiscovery,systemDiscovery,systemToolsDiscovery,systemToolErrorsDiscovery,hostDiscovery])),
 'session/capabilityProviderPreviewText':method('CapabilityProviderPreviewText',z.strictObject({sessionId:nativeCapabilitySessionId}),previewCapability),
 'session/createProviderPreviewText':method('CreateProviderPreviewText',previewSelection,z.strictObject({sessionId:sid})),
 'session/submitProviderPreviewText':method('SubmitProviderPreviewText',z.strictObject({sessionId:sid,requestId:rid,contractVersion:version,text:z.string()}).refine(v=>(v.contractVersion===undefined||v.contractVersion===3||v.contractVersion===4||v.contractVersion===5||v.contractVersion===6||v.contractVersion===7||v.contractVersion===8)?isGeneralProviderText(v.text):previewText.safeParse(v.text).success),outcome),
 'session/historyProviderPreviewText':method('HistoryProviderPreviewText',previewTarget,z.union([previewHistory,generalHistory,toolHistory,contextHistory,systemHistory,systemToolsHistory,systemToolErrorsHistory])),
 'session/followProviderPreviewText':method('FollowProviderPreviewText',previewTarget,z.union([previewHistory,generalHistory,toolHistory,contextHistory,systemHistory,systemToolsHistory,systemToolErrorsHistory]),{stream:true}),
 'session/cancelProviderPreviewText':method('CancelProviderPreviewText',z.strictObject({sessionId:sid,requestId:rid,contractVersion:version}),z.strictObject({requested:z.literal(true)}),{signal:false})
}},z)
