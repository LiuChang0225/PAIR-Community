import type {UserMessage} from '@deepseek-ai/dsh-llm'
export function isNativeContextMessage(value:unknown,system?:boolean):value is UserMessage
export function captureNativeContext(proposed:UserMessage,decision:unknown,system?:boolean):readonly UserMessage[]
export function nativeAdditionalContext(messages:readonly unknown[],system?:boolean):string
export function matchesNativeTransformedContext(prompt:string,context:string,transformed:unknown):boolean

export function nativeToolResultWithContext(raw:string,name:string,context:string):string

export function captureNativeContinuation(decision:unknown):readonly unknown[]
