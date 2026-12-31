/** Separate metadata-only strict descriptor; old text wire descriptors remain unchanged. */
import {z} from 'zod'
import {createTypertRemoteInfo} from '@deepseek-ai/dsh-typert-protocol/remote-info'
const pkg='@pair/session-controller-native-execution-capability'
const type=(name,create)=>({mode:'strict',typeSymbol:pkg+'#'+name,create})
const input=type('ExecutionCapabilityInput',()=>z.strictObject({sessionId:z.string().min(1).max(256),qualification:z.literal('native-read-fixture').optional()}))
const unavailable=z.literal('unavailable'),native=z.literal('native-host')
const pi=z.strictObject({metadataVersion:z.literal(1),engine:z.literal('pi'),engineContractVersion:z.literal(1),profile:z.literal('legacy-native'),state:z.literal('legacy-host-managed'),text:native,tools:native,approval:native,queue:native,attachments:native,modelSwitch:native,subagents:native,maintenance:native,cancellation:native,history:native})
const bound={metadataVersion:z.literal(1),engine:z.literal('copilot-sdk'),engineContractVersion:z.literal(1),state:z.enum(['archived','unresolved','observed-readable']),text:z.literal('awaited-fixture'),queue:unavailable,attachments:unavailable,modelSwitch:unavailable,subagents:unavailable,maintenance:unavailable,cancellation:z.literal('awaited-fixture'),history:z.literal('durable-no-replay')}
const result=type('ExecutionCapabilityOutput',()=>z.discriminatedUnion('profile',[pi,z.strictObject({...bound,profile:z.literal('qualified-text'),tools:unavailable,approval:unavailable}),z.strictObject({...bound,profile:z.literal('qualified-fixed-read'),tools:z.literal('fixed-read-fixture'),approval:z.enum(['fixed-read-ask-once','unavailable'])})]))
export const executionCapabilityRemote=createTypertRemoteInfo({package:pkg,methods:{'session/executionCapability':{service:'sessionController',invocation:{kind:'direct'},cancellation:{parameter:'signal'},parameters:[{name:'request',source:'json',codec:input,strictCodec:input}],result}}},z)
