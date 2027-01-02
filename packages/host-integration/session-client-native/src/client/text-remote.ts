/** Qualification-only native Gateway client methods; no alternate transport. */
import type {SessionId,SessionEvent} from '@deepseek-ai/dsh-session/types'
import type {} from '@deepseek-ai/dsh-api-remote-access/types'
import type {RemoteFailure,RemoteResult,RemoteStreamHandle} from '@deepseek-ai/dsh-typert-protocol'
export type FixtureLane='native-read-fixture'
export type FixtureSelection=Readonly<{qualification?:FixtureLane}>
export type FixtureMode='text'|FixtureLane
import {isGeneralProviderText} from '@pair/session-authority/text-policy'
const providerModes={'provider-text-preview':2,'provider-general-text':3,'provider-general-tools':4,'provider-native-context':5,'provider-native-system':6,'provider-native-system-tools':7,'provider-native-system-tool-errors':8} as const
export type ProviderPreviewMode=keyof typeof providerModes
export type ProviderVersion=typeof providerModes[ProviderPreviewMode]
export const isProviderLane=(mode?:TextMode):mode is ProviderPreviewMode=>mode!==undefined&&Object.hasOwn(providerModes,mode)
export const providerVersion=(mode?:TextMode):{contractVersion?:ProviderVersion}=>isProviderLane(mode)&&mode!=='provider-text-preview'?{contractVersion:providerModes[mode]}:{}
export const providerTools=(mode:ProviderPreviewMode)=>mode==='provider-general-tools'||mode==='provider-native-system-tools'||mode==='provider-native-system-tool-errors'
export type TextMode=FixtureMode|ProviderPreviewMode
export type HostProvider=string
export type PreviewSelection=Readonly<{provider:HostProvider;model:string;contractVersion?:ProviderVersion}>
export type PreviewDiscovery=Readonly<{[K in ProviderPreviewMode]:{provider:'opencode-go';model:string;engine:'copilot-sdk';kind:K;contractVersion:typeof providerModes[K];hostProduct?:never}}[ProviderPreviewMode]>
export type HostProductDiscovery=Readonly<{kind:'host-product';engine:'copilot-sdk';contractVersion:8;models:readonly Readonly<{provider:HostProvider;model:string}>[];tools:false}>
export type ProviderDiscovery=PreviewDiscovery|HostProductDiscovery
type HostCapabilityBase=Readonly<{kind:'provider-native-system-tool-errors';engine:'copilot-sdk';contractVersion:8;provider:HostProvider;model:string;hostProduct:true}>
export type PreviewCapability=Readonly<{kind:'legacy-native';engine:'pi'}|(PreviewDiscovery|HostCapabilityBase)&{readOnly?:true;tools:boolean;queue:false;attachments:false;modelSwitch:false}>
export const validPreviewCapability=(value:(PreviewDiscovery|HostCapabilityBase)&{readOnly?:true;tools:boolean}):boolean=>value.hostProduct===true?value.contractVersion===8&&!value.tools&&value.readOnly!==true:value.readOnly===true?value.contractVersion!==8&&!value.tools:value.tools===providerTools(value.kind)
export type FixtureText='FIXTURE:WARMUP'|'FIXTURE:HOLD'|'FIXTURE:READ synthetic document doc-a'
export type TextDiscovery=Readonly<{engine:'copilot-sdk';kind:'awaited-text-fixture'|'awaited-native-read-fixture';contractVersion:1}>
export type TextCapability=Readonly<{kind:'legacy-native';engine:'pi'}|TextDiscovery&{tools:false|'fixture-read-only';queue:false;attachments:false;modelSwitch:false}>
/** Closed server-owned descriptor, descriptive only. */
export type ExecutionCapability=Readonly<{
 metadataVersion:1;engine:'copilot-sdk';engineContractVersion:1;
 profile:'qualified-text'|'qualified-fixed-read';state:'archived'|'unresolved'|'observed-readable';
 text:'awaited-fixture';tools:'unavailable'|'fixed-read-fixture';approval:'unavailable'|'fixed-read-ask-once';
 queue:'unavailable';attachments:'unavailable';modelSwitch:'unavailable';subagents:'unavailable';maintenance:'unavailable';
 cancellation:'awaited-fixture';history:'durable-no-replay'
}>
export function checkedExecutionCapability(value:unknown,mode:FixtureMode):ExecutionCapability|undefined{
 if(typeof value!=='object'||value===null||Array.isArray(value))return undefined
 const v=value as Record<string,unknown>
 const expected={metadataVersion:1,engine:'copilot-sdk',engineContractVersion:1,
  profile:mode==='native-read-fixture'?'qualified-fixed-read':'qualified-text',text:'awaited-fixture',
  tools:mode==='native-read-fixture'?'fixed-read-fixture':'unavailable',queue:'unavailable',attachments:'unavailable',
  modelSwitch:'unavailable',subagents:'unavailable',maintenance:'unavailable',cancellation:'awaited-fixture',history:'durable-no-replay'}
 if(Object.keys(v).length!==Object.keys(expected).length+2||Object.entries(expected).some(([k,x])=>v[k]!==x)||
  typeof v.state!=='string'||!['archived','unresolved','observed-readable'].includes(v.state)||
  !(v.approval==='unavailable'||mode==='native-read-fixture'&&v.approval==='fixed-read-ask-once'))return undefined
 return Object.freeze({...v}) as ExecutionCapability
}
export type TextAttempt=Readonly<{requestId?:string;text?:string;state:'complete'|'unresolved';finalContent?:string}>
export type TextHistory=Readonly<{engine:'copilot-sdk';contractVersion:1;qualification?:FixtureLane;revision:string;nativeEventCount:number;events:readonly SessionEvent[];attempts:readonly TextAttempt[]}>
export type PreviewHistory=Readonly<{[K in ProviderPreviewMode]:Omit<TextHistory,'contractVersion'|'qualification'>&{contractVersion:typeof providerModes[K];qualification:K}}[ProviderPreviewMode]>
export type AnyTextHistory=TextHistory|PreviewHistory
export type TextOutcome=Readonly<{requestId:string;state:'complete'|'unresolved';finalContent?:string}>
type Target={sessionId:SessionId}&FixtureSelection
export interface TextRemotes{
 discoverProviderPreviewText(request:{contractVersion?:ProviderVersion},signal?:AbortSignal):Promise<RemoteResult<ProviderDiscovery>>
 capabilityProviderPreviewText(request:{sessionId:SessionId},signal?:AbortSignal):Promise<RemoteResult<PreviewCapability>>
 createProviderPreviewText(request:PreviewSelection&{workspaceId:string},signal?:AbortSignal):Promise<RemoteResult<{sessionId:SessionId}>>
 submitProviderPreviewText(request:{sessionId:SessionId;requestId:string;text:string;contractVersion?:ProviderVersion},signal?:AbortSignal):Promise<RemoteResult<TextOutcome>>
 cancelProviderPreviewText(request:{sessionId:SessionId;requestId:string;contractVersion?:ProviderVersion}):Promise<RemoteResult<{requested:true}>>
 historyProviderPreviewText(request:{sessionId:SessionId;contractVersion?:ProviderVersion},signal?:AbortSignal):Promise<RemoteResult<PreviewHistory>>
 followProviderPreviewText(request:{sessionId:SessionId;contractVersion?:ProviderVersion},signal?:AbortSignal):RemoteStreamHandle<PreviewHistory,never>
 discoverText(request:FixtureSelection):Promise<RemoteResult<TextDiscovery>>
 capabilityText(request:Target,signal?:AbortSignal):Promise<RemoteResult<TextCapability>>
 executionCapability(request:Target,signal?:AbortSignal):Promise<RemoteResult<ExecutionCapability>>
 createText(request:{engine:'copilot-sdk';workspaceId?:string}&FixtureSelection,signal?:AbortSignal):Promise<RemoteResult<Target>>
 submitText(request:Target&{requestId:string;text:FixtureText},signal?:AbortSignal):Promise<RemoteResult<TextOutcome>>
 cancelText(request:Target&{requestId:string}):Promise<RemoteResult<{requested:true}>>
 historyText(request:Target,signal?:AbortSignal):Promise<RemoteResult<TextHistory>>
 followText(request:Target,signal?:AbortSignal):RemoteStreamHandle<TextHistory,never>
}
export interface TextTurnSnapshot{
 readonly kind:'awaited-text-fixture'|'awaited-native-read-fixture'|ProviderPreviewMode
 readonly previewSelection?:PreviewSelection
 readonly hostProduct?:true
 readonly readOnly?:true
 readonly pending?:Readonly<{requestId:string;state:'submitting'|'uncertain'|'stop-requested'}>
 readonly unresolved:boolean
 readonly executionCapability?:ExecutionCapability
}
/** Absence/denial affects discovery only, never the native session policy. */
export const noQualifiedTextDiscovery=(error:RemoteFailure):boolean=>
 error.code==='gateway/invocation-unavailable'||error.code==='remote-access/denied'||
 (error.code==='gateway/bad-request'&&error.message==='PAIR_TEXT_OWNER_REQUIRED')
export const selectionFor=(mode:FixtureMode):FixtureSelection=>mode==='native-read-fixture'?{qualification:mode}:{}
export const expectedDiscovery=(mode:TextMode)=>isProviderLane(mode)?mode:mode==='native-read-fixture'?'awaited-native-read-fixture':'awaited-text-fixture'
export const isFixtureText=(value:string,mode:TextMode='text'):value is FixtureText=>mode==='native-read-fixture'?value==='FIXTURE:READ synthetic document doc-a':value==='FIXTURE:WARMUP'||value==='FIXTURE:HOLD'
export const isTextForMode=(value:string,mode?:TextMode)=>(isProviderLane(mode)&&mode!=='provider-text-preview')?isGeneralProviderText(value):isFixtureText(value,mode)
export async function discoverFixtureMode(method:TextRemotes['discoverText']):Promise<FixtureMode|undefined>{
 const text=await method({})
 if(text.ok){if(text.value.kind!=='awaited-text-fixture')throw Error('PAIR_TEXT_ENGINE_CHANGED');return 'text'}
 if(noQualifiedTextDiscovery(text.error))return undefined
 if(text.error.code!=='gateway/bad-request'||text.error.message!=='PAIR_NATIVE_TOOL_FIXTURE_NO_PUBLIC_COMMAND')throw text.error
 const tool=await method({qualification:'native-read-fixture'})
 if(!tool.ok){if(noQualifiedTextDiscovery(tool.error))return undefined;throw tool.error}
 if(tool.value.kind!=='awaited-native-read-fixture')throw Error('PAIR_TEXT_ENGINE_CHANGED')
 return 'native-read-fixture'
}

const validModel=(v:unknown):v is string=>typeof v==='string'&&/^[a-zA-Z0-9][a-zA-Z0-9_.-]{0,127}$/u.test(v)
const validProvider=(v:unknown):v is HostProvider=>typeof v==='string'&&/^[a-zA-Z0-9][a-zA-Z0-9_.-]{0,63}$/u.test(v)
export const validPreview=(value:unknown):value is PreviewDiscovery|HostCapabilityBase=>{
 if(typeof value!=='object'||value===null)return false
 const v=value as Record<string,unknown>
 return typeof v.kind==='string'&&Object.hasOwn(providerModes,v.kind)&&v.contractVersion===providerModes[v.kind as ProviderPreviewMode]&&v.engine==='copilot-sdk'&&validModel(v.model)&&
  (v.hostProduct===true?v.contractVersion===8&&validProvider(v.provider):v.hostProduct===undefined&&v.provider==='opencode-go')
}
const validHostProductDiscovery=(value:unknown):value is HostProductDiscovery=>{
 if(typeof value!=='object'||value===null)return false
 const v=value as Record<string,unknown>
 if(v.kind!=='host-product'||v.engine!=='copilot-sdk'||v.contractVersion!==8||v.tools!==false||!Array.isArray(v.models))return false
 const seen=new Set<string>()
 return v.models.every(m=>{if(!m||!validProvider(m.provider)||!validModel(m.model)||Object.keys(m).length!==2)return false
  const key=m.provider+'/'+m.model;if(seen.has(key))return false;seen.add(key);return true})
}
export async function discoverPreview(method:TextRemotes['discoverProviderPreviewText']|undefined,contractVersion:ProviderVersion=2):Promise<ProviderDiscovery|undefined>{
 if(!method)return undefined
 const result=await method(contractVersion!==2?{contractVersion}:{})
 if(!result.ok){if(noQualifiedTextDiscovery(result.error))return undefined;throw result.error}
 if(validHostProductDiscovery(result.value)&&contractVersion===8)return result.value
 if(!validPreview(result.value)||result.value.hostProduct===true||result.value.contractVersion!==contractVersion)throw Error('PAIR_TEXT_ENGINE_CHANGED')
 return result.value
}
declare module '@deepseek-ai/dsh-typert-protocol' {
 interface TypertRemoteMap {
  'session/discoverProviderPreviewText':TextRemotes['discoverProviderPreviewText']
  'session/capabilityProviderPreviewText':TextRemotes['capabilityProviderPreviewText']
  'session/createProviderPreviewText':TextRemotes['createProviderPreviewText']
  'session/submitProviderPreviewText':TextRemotes['submitProviderPreviewText']
  'session/cancelProviderPreviewText':TextRemotes['cancelProviderPreviewText']
  'session/historyProviderPreviewText':TextRemotes['historyProviderPreviewText']
  'session/followProviderPreviewText':TextRemotes['followProviderPreviewText']
  'session/discoverText':TextRemotes['discoverText']
  'session/capabilityText':TextRemotes['capabilityText']
  'session/executionCapability':TextRemotes['executionCapability']
  'session/createText':TextRemotes['createText']
  'session/submitText':TextRemotes['submitText']
  'session/cancelText':TextRemotes['cancelText']
  'session/historyText':TextRemotes['historyText']
  'session/followText':TextRemotes['followText']
 }
}
