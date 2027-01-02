// Actual isolated Cordis contribution + official native SDK, no model prompt.
import assert from 'node:assert/strict'
import {test} from 'node:test'
import {mkdtemp, mkdir, copyFile, realpath, rm} from 'node:fs/promises'
import {join} from 'node:path'
import {pathToFileURL} from 'node:url'
import {Context,symbols} from '@deepseek-ai/cordis'
import {createServer} from 'node:http'
import * as runtime from '../../../plugins/copilot-kernel-runtime/index.mjs'
import {bindHostFixtureRuntime,bindFixtureRoute,openFixtureEngine,openServiceFixtureEngine} from './src/engine.mjs'

const parent=await realpath(process.env.PAIR_RUNTIME_TEST_ROOT)
const runtimeOf=ctx=>{
 const value=ctx.get('pairCopilotRuntime')
 return value&&(Reflect.get(value,symbols.original)??value)
}
const unavailable=/PAIR_COPILOT_RUNTIME_UNAVAILABLE/

test('registered runtime required even where a direct SDK import is possible',async()=>{
 const ctx=new Context()
 try{assert.throws(()=>bindHostFixtureRuntime(()=>runtimeOf(ctx)),unavailable)}
 finally{await ctx.fiber.dispose()}
})

test('actual registered service with no official SDK remains unavailable',async()=>{
 const dir=await mkdtemp(join(parent,'without-sdk-'))
 const ctx=new Context()
 try{
  const path=join(dir,'runtime.mjs')
  await copyFile(new URL('../../../plugins/copilot-kernel-runtime/index.mjs',import.meta.url),path)
  await ctx.plugin(await import(pathToFileURL(path).href))
  const admission=bindHostFixtureRuntime(()=>runtimeOf(ctx))
  await assert.rejects(admission.load(),unavailable)
 }finally{await ctx.fiber.dispose();await rm(dir,{recursive:true,force:true})}
})

test('genuine Cordis service supplies exact official in-process native runtime and is withdrawn on disposal',async()=>{
 const dir=await mkdtemp(join(parent,'native-runtime-'))
 const ctx=new Context()
 let client
 try{
  await ctx.plugin(runtime)
  const admission=bindHostFixtureRuntime(()=>runtimeOf(ctx))
  assert.equal(ctx.get('agentLoop'),undefined)
  const sdk=await admission.load()
  const baseDirectory=join(dir,'state')
  await mkdir(baseDirectory)
  client=new sdk.CopilotClient({mode:'empty',runtime:sdk.RuntimeConnection.forInProcess({baseDirectory}),github:{useLoggedInUser:false},observability:{logLevel:'warning'}})
  await client.start()
  const status=await client.getStatus()
  assert.equal(status.version,'1.0.129')
  assert.equal(status.protocolVersion,4)
  await client.stop()
  client=undefined
  const controller=new AbortController()
  controller.abort()
  await assert.rejects(admission.load(controller.signal),{name:'AbortError'})
  await ctx.fiber.dispose()
  assert.equal(admission.signal.aborted,true)
  assert.throws(()=>admission.assertCurrent(),unavailable)
  await assert.rejects(admission.load(),unavailable)
 }finally{if(client)await client.stop();await ctx.fiber.dispose();await rm(dir,{recursive:true,force:true})}
})

test('selected and standalone engine entries retain the original isolated fixture gate; selected owner cannot fall back',async()=>{
 const dir=await mkdtemp(join(parent,'native-fixture-'))
 const ctx=new Context()
 let selected,standalone,requests=0,credentialCalls=0
 const server=createServer((_request,response)=>{requests++;response.writeHead(503);response.end()})
 try{
  await new Promise((resolve,reject)=>{server.once('error',reject);server.listen(0,'127.0.0.1',resolve)})
  await ctx.plugin(runtime)
  const admission=bindHostFixtureRuntime(()=>runtimeOf(ctx))
  async function options(sessionId){
   const baseDirectory=join(dir,sessionId,'state'),workspace=join(dir,sessionId,'work')
   await mkdir(baseDirectory,{recursive:true});await mkdir(workspace)
   const route=Object.freeze({provider:'fixture',sessionId,routeId:'fixture-route',revision:'r1',
    baseUrl:'http://127.0.0.1:'+server.address().port+'/v1',api:'openai-responses',
    model:Object.freeze({id:'fixture-model',wireModel:'fixture-wire-alias',modelId:'gpt-5'}),
    assertCurrent:async()=>{},getBearerToken:async()=>{credentialCalls++;throw Error('unexpected token request')}})
   return {route,binding:bindFixtureRoute(route,sessionId),baseDirectory,workspace,textOnly:true}
  }
  const selectedOptions=await options('selected')
  assert.throws(()=>openServiceFixtureEngine(selectedOptions,{}),unavailable)
  // A selected runtime does not waive either loopback or physical fixture path.
  await assert.rejects(openServiceFixtureEngine({...selectedOptions,workspace:dir},admission),/C1_ISOLATED_FIXTURE_REQUIRED/)
  selected=await openServiceFixtureEngine(selectedOptions,admission)
  await selected.history()
  standalone=await openFixtureEngine(await options('standalone'))
  await standalone.history()
  await standalone.close()
  standalone=undefined
  await ctx.fiber.dispose()
  await assert.rejects(selected.history(),unavailable)
  await assert.rejects(openServiceFixtureEngine(await options('withdrawn'),admission),unavailable)
  assert.equal(requests,0)
  assert.equal(credentialCalls,0)
 }finally{
  try{await selected?.close();await standalone?.close();await ctx.fiber.dispose()}
  finally{await new Promise(resolve=>server.close(resolve));await rm(dir,{recursive:true,force:true})}
 }
})
