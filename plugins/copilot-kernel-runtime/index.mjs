// Optional standard native Cordis runtime contribution. A registered runtime
// is not an authorized Provider, AgentFactory, session, or tool capability.
import {readFile} from 'node:fs/promises'
import {dirname,join} from 'node:path'
import {fileURLToPath} from 'node:url'
export const name='pair-copilot-kernel-runtime'
export function apply(ctx){
 const lifetime=new AbortController()
 const identity=Object.freeze({sdkVersion:'2.0.16',runtimeVersion:'1.0.129',runtimeProtocol:4})
 const assertCurrent=signal=>{signal?.throwIfAborted();if(lifetime.signal.aborted)throw Error('PAIR_COPILOT_RUNTIME_UNAVAILABLE')}
 ctx.effect(()=>()=>{lifetime.abort(Error('PAIR_COPILOT_RUNTIME_UNAVAILABLE'))})
 ctx.provide('pairCopilotRuntime',Object.freeze({identity,signal:lifetime.signal,assertCurrent,async load(signal){
  assertCurrent(signal)
  let sdk
  try{
   const entry=fileURLToPath(import.meta.resolve('@microsoft/copilot-sdk'))
   const manifest=JSON.parse(await readFile(join(dirname(dirname(entry)),'package.json'),'utf8'))
   if(manifest.name!=='@microsoft/copilot-sdk'||manifest.version!==identity.sdkVersion||manifest.copilotCliVersion!==identity.runtimeVersion)
    throw Error('PAIR_COPILOT_RUNTIME_UNAVAILABLE')
   sdk=await import('@microsoft/copilot-sdk')
  }catch{throw Error('PAIR_COPILOT_RUNTIME_UNAVAILABLE')}
  assertCurrent(signal)
  if(typeof sdk.CopilotClient!=='function'||typeof sdk.RuntimeConnection?.forInProcess!=='function'||typeof sdk.defineTool!=='function'||typeof sdk.CopilotRequestHandler!=='function')
   throw Error('PAIR_COPILOT_RUNTIME_UNAVAILABLE')
  return Object.freeze({CopilotClient:sdk.CopilotClient,RuntimeConnection:sdk.RuntimeConnection,defineTool:sdk.defineTool,CopilotRequestHandler:sdk.CopilotRequestHandler})
 }}))
}
