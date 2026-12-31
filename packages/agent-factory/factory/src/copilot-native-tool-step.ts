/** One captured native tool step for a second engine. No tool bodies or
 * permission decisions here. The caller's commit-first owner must persist the
 * actual model request and native call intent before invoking execute(). */
import { symbols, type Context } from '@deepseek-ai/cordis'
import type { Agent } from '@deepseek-ai/dsh-agent'
import type { ToolCallBlock, ToolSchema } from '@deepseek-ai/dsh-llm'
import type { ToolDefinition } from '@deepseek-ai/dsh-tools'
import { ToolStep } from '@deepseek-ai/dsh-tools/pipeline'
import { isDeepStrictEqual } from 'node:util'
import type { NativeToolReply } from './native-tool-contract.ts'

const original=(value:object)=>Reflect.get(value,symbols.original)??value
const fail=(code:string):never=>{throw Error(code)}
const toolName=/^[a-zA-Z_][a-zA-Z0-9_-]{0,63}$/u
const callId=(v:unknown):v is string=>typeof v==='string'&&v.length>0&&v.length<=256&&!/[\x00-\x20\x7f]/u.test(v)
const freezeJson=(value:unknown):unknown=>{
  if(value!==null&&typeof value==='object'){
    for(const v of Object.values(value))freezeJson(v)
    Object.freeze(value)
  }
  return value
}
export interface NativeSdkToolCall {readonly callId:string;readonly name:string;readonly arguments:string}
export interface NativeSdkToolStep {
  readonly toolStep:ToolStep
  readonly declarations:readonly Readonly<ToolSchema>[]
  assertCurrent():void
  /** An SDK callback can address one observed model call once. Acceptance
   * here validates identity only; actual policy still runs in tools.execute. */
  execute(call:NativeSdkToolCall,signal:AbortSignal,assertIntent:()=>void):Promise<NativeToolReply>
}
/** Pick eligible exact definitions from the existing Agent-scoped registry.
 * Eligibility is host-owned transport/capability policy, never SDK input or
 * an inference from tool name/description. No implied read/write classification.
 * Tools with deferred loading/unsupported wire names are not projected. */
export function captureNativeSdkToolStep(ctx:Context,agent:Agent,eligible:(definition:ToolDefinition)=>boolean,assertOwner:()=>void,strictSelection=false):NativeSdkToolStep {
  assertOwner()
  const service=ctx.tools
  const visible=service.getAll(agent)
  const selected=visible.filter(eligible)
  if(selected.some(d=>!toolName.test(d.name)||d.deferLoading===true||typeof d.description!=='string'))
    fail('PAIR_SDK_NATIVE_TOOL_SCHEMA_UNSUPPORTED')
  const step=ToolStep.capture({getAll:scope=>{
    if(scope!==agent)fail('PAIR_SDK_NATIVE_TOOL_SCOPE_CHANGED')
    return selected
  }},agent)
  const byName=new Map(step.declarations.map(d=>[d.name,d]))
  const schemaByName=new Map(step.declarations.map(d=>[
    d.name, freezeJson(structuredClone({name:d.name,description:d.description,parameters:d.parameters})) as Readonly<ToolSchema>
  ]))
  const declarations=Object.freeze([...schemaByName.values()])
  const used=new Set<string>()
  let running=false,retired=false
  function assertCurrent(){
    assertOwner()
    const current=ctx.get('tools')
    if(retired||!current||original(current)!==original(service))fail('PAIR_SDK_NATIVE_TOOL_SCOPE_CHANGED')
    if(strictSelection){const live=service.getAll(agent).filter(eligible);if(live.length!==selected.length||live.some((d,i)=>d!==selected[i]))fail('PAIR_SDK_NATIVE_TOOL_SCOPE_CHANGED')}
    for(const [name,definition] of byName){
      const schema=schemaByName.get(name)!
      if(service.get(name,agent)!==definition||!step.declares(definition)||!eligible(definition)||
        definition.description!==schema.description||!isDeepStrictEqual(definition.parameters,schema.parameters))
        fail('PAIR_SDK_NATIVE_TOOL_SCOPE_CHANGED')
    }
    assertOwner()
  }
  assertCurrent()
  return Object.freeze({toolStep:step,declarations,assertCurrent,
    async execute(call:NativeSdkToolCall,signal:AbortSignal,assertIntent:()=>void){
      signal.throwIfAborted();assertCurrent();assertIntent()
      if(running||!callId(call?.callId)||typeof call?.name!=='string'||used.has(call.callId)||!byName.has(call.name)||typeof call.arguments!=='string')
        fail('PAIR_SDK_NATIVE_TOOL_CALLBACK_INVALID')
      let args:unknown
      try{args=JSON.parse(call.arguments)}catch{return fail('PAIR_SDK_NATIVE_TOOL_CALLBACK_INVALID')}
      if(args===null||typeof args!=='object'||Array.isArray(args))fail('PAIR_SDK_NATIVE_TOOL_CALLBACK_INVALID')
      const native:ToolCallBlock={type:'tool-call',id:call.callId as ToolCallBlock['id'],name:call.name,arguments:call.arguments}
      // Spend before handing off; errors after this point never authorize replay.
      used.add(call.callId);running=true
      try{
        signal.throwIfAborted();assertCurrent();assertIntent()
        const result=await service.execute({agent,calls:[native],toolStep:step,signal,maxParallelToolCalls:1})
        signal.throwIfAborted();assertCurrent();assertIntent()
        if(result.results.length!==1||result.results[0]?.callId!==call.callId)
          fail('PAIR_SDK_NATIVE_TOOL_RESULT_MISMATCH')
        // Preserve the complete native outcome; the caller must make any
        // projection/receipt decision, and may reject unsupported content.
        return result
      }catch(error){retired=true;throw error}
      finally{running=false}
    }
  })
}
