// Optional standard native Cordis runtime contribution. A registered runtime
// is not an authorized Provider, AgentFactory, session, or tool capability.
import {readFile} from 'node:fs/promises'
import {dirname,join} from 'node:path'
import {fileURLToPath} from 'node:url'
export const name='pair-copilot-kernel-runtime'
export function apply(ctx){
 let active=true
 const identity=Object.freeze({sdkVersion:'2.0.16',runtimeVersion:'1.0.129',runtimeProtocol:4})
 ctx.effect(()=>()=>{active=false})
 ctx.provide('pairCopilotRuntime',Object.freeze({identity,async load(signal){
  const assertActive=()=>{signal?.throwIfAborted();if(!active)throw Error('PAIR_COPILOT_RUNTIME_UNAVAILABLE')}
  assertActive()
  let sdk
  try{
   const entry=fileURLToPath(import.meta.resolve('@microsoft/copilot-sdk'))
   const manifest=JSON.parse(await readFile(join(dirname(dirname(entry)),'package.json'),'utf8'))
   if(manifest.name!=='@microsoft/copilot-sdk'||manifest.version!==identity.sdkVersion)
    throw Error('PAIR_COPILOT_RUNTIME_UNAVAILABLE')
   sdk=await import('@microsoft/copilot-sdk')
  }catch{throw Error('PAIR_COPILOT_RUNTIME_UNAVAILABLE')}
  assertActive()
  if(typeof sdk.CopilotClient!=='function'||typeof sdk.RuntimeConnection?.forInProcess!=='function'||typeof sdk.defineTool!=='function')
   throw Error('PAIR_COPILOT_RUNTIME_UNAVAILABLE')
  return Object.freeze({CopilotClient:sdk.CopilotClient,RuntimeConnection:sdk.RuntimeConnection,defineTool:sdk.defineTool})
 }}))
}
