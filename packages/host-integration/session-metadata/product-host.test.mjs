/** Actual native RC1 default zstd profile, canonical core row delegates.
 * Controlled stopped source context and exact lease only; no production
 * stopped-authority or user profile install claim. */
import {test} from 'node:test'
import assert from 'node:assert/strict'
import {mkdtemp,mkdir,readFile,readdir} from 'node:fs/promises'
import {join} from 'node:path'
import {randomUUID} from 'node:crypto'
import {Context,symbols} from '@deepseek-ai/cordis'
import {createRequire} from 'node:module'
import AgentRegistry from '@deepseek-ai/dsh-agent'
import LlmRuntime,{createUserMessage} from '@deepseek-ai/dsh-llm'
import SessionProjectionRegistry from '@deepseek-ai/dsh-session-projection'
import SystemPrompt from '@deepseek-ai/dsh-system-prompt'
import ToolRuntime from '@deepseek-ai/dsh-tools'
import * as NativeToolRegistry from '@deepseek-ai/dsh-tool-registry-native'
import PairFactory from '@pair/agent-factory'
import {MockAdapter,textResponse} from './mock-adapter.ts'
import {buildSessionHeader,SessionSeq} from '@deepseek-ai/dsh-session'
import SessionStore from '@deepseek-ai/dsh-session-store'
import PersistedSessionData from '@deepseek-ai/dsh-session-data-persisted'
import * as Jsonl from '@deepseek-ai/dsh-session-persistence-jsonl'
import Storage,{storageBackendServiceKey} from '@deepseek-ai/dsh-storage'
import * as JsonStorage from '@deepseek-ai/dsh-storage-json'
import * as Domain from '@deepseek-ai/dsh-storage-domain'
import WorkspaceRegistry from '@deepseek-ai/dsh-workspace'
import * as ProductPersistence from '@pair/session-metadata/product-persistence'
import * as ProductDomain from '@pair/session-metadata/product-domain'
import {METADATA_BACKEND,acquireMetadataLease,inspectNativeSessionHostProfile,assertCompatibleMetadataProfile,
 planMetadataActivation,stageMetadataActivation,cancelPreparedMetadataActivation,commitMetadataActivation,stageVersionedSessionRoot,commitVersionedSessionRoot} from '@pair/session-metadata'
const parent=process.env.PAIR_PRODUCT_HOST_TEST_ROOT
assert(parent,'isolated root required')
const sid=()=> 'session-'+randomUUID()
const code=code=>({name:'SessionMetadataError',code})
async function nativeContext(root,{product=false,workspace=true,model}={}){
 const ctx=new Context()
 try{
  await ctx.plugin(SessionStore);await ctx.plugin(PersistedSessionData)
  await ctx.plugin(product?ProductPersistence:Jsonl,{root:join(root,'sessions')})
  if(workspace){
   await ctx.plugin(Storage);await ctx.plugin(JsonStorage,{root:join(root,'storages')})
   await ctx.plugin(product?ProductDomain:Domain,{backend:'json'})
   await ctx.plugin(WorkspaceRegistry)
  }
  if(model){
   await ctx.plugin(LlmRuntime);await ctx.plugin(SessionProjectionRegistry)
   await ctx.plugin(SystemPrompt);await ctx.plugin(ToolRuntime);await ctx.plugin(NativeToolRegistry);await ctx.plugin(AgentRegistry)
   await ctx.plugin(PairFactory,{})
   ctx.llm.registerAdapter(['mock'],model)
  }
  return ctx
 }catch(error){await ctx.fiber.dispose();throw error}
}
async function create(ctx,id){
 const header=buildSessionHeader(id)
 const writer=await ctx.sessionPersistence.create(header)
 try{await writer.append([{type:'turn/start',seq:SessionSeq(0),time:1,data:{turn:1}}]);await writer.flush()}finally{await writer.close()}
 const stat=await ctx.sessionPersistence.stat(id)
 return {header:stat.header,path:stat.location.path,bytes:await readFile(stat.location.path)}
}
test('actual product native zstd default, stopped staged activation, preserved old bytes and active compatible Pi storage',async()=>{
 // No global stub or optional runtime. Actual Factory package must import and
 // run native Pi without any resolvable SDK package in this isolated stage.
 const req=createRequire(import.meta.url)
 assert.throws(()=>req.resolve('@microsoft/copilot-sdk'),{code:'MODULE_NOT_FOUND'})
 const root=await mkdtemp(join(parent,'native-product-'))
 const work=join(root,'workspace');await mkdir(work)
 // Actual prior stock profile. No explicit compression: same base Config.
 const old=await nativeContext(root)
 const id=sid(),legacy=await create(old,id)
 assert(legacy.path.endsWith('.jsonl.zstd'),legacy.path)
 const ws=await old.workspaceRegistry.create(work);await ws.attachSession(id);await old.workspaceRegistry.pinSession(id)
 await old.fiber.dispose()
 const oldMetadata=await readFile(join(root,'storages/workspace.json'))
 assert.deepEqual(await inspectNativeSessionHostProfile(root),{kind:'legacy',generation:4})
 // Existing product stable row must do exactly native legacy, without SDK or
 // hidden activation. Use same source on pre-migration profile.
 const before=await nativeContext(root,{product:true,model:new MockAdapter([])})
 try{
  assert.equal(before.get('pairNativeSessionHost').generation,4)
  assert.equal(before.get('pairCopilotRuntime'),undefined)
  assert.equal(typeof before.sessionPersistence.resolveOwner,'undefined')
  assert.deepEqual((await before.sessionPersistence.stat(id)).header,legacy.header)
 }finally{await before.fiber.dispose()}
 assert.deepEqual(await readFile(legacy.path),legacy.bytes)
 assert.deepEqual(await readFile(join(root,'storages/workspace.json')),oldMetadata)
 // Actual native old writer context has closed. New private stock reader is
 // only used for existing activation snapshot. No user stop claim minted.
 const lease=await acquireMetadataLease(root)
 const inventory=await nativeContext(root,{workspace:false})
 try{
  const abandoned=await planMetadataActivation(lease,inventory.sessionPersistence)
  const stagedAbandoned=await stageMetadataActivation(lease,abandoned)
  await assert.rejects(nativeContext(root,{product:true,workspace:false}),code('PAIR_METADATA_ACTIVATION_PENDING'))
  const other=await mkdtemp(join(parent,'native-product-other-profile-'))
  const otherLease=await acquireMetadataLease(other)
  try{await assert.rejects(cancelPreparedMetadataActivation(otherLease,stagedAbandoned),code('PAIR_METADATA_PLAN_REQUIRED'))}
  finally{await otherLease.release()}
  const cancelled=await cancelPreparedMetadataActivation(lease,stagedAbandoned);assert.equal(cancelled.generation,4)
  assert.deepEqual(await inspectNativeSessionHostProfile(root),{kind:'legacy',generation:4})
  assert.deepEqual(await readFile(legacy.path),legacy.bytes);assert.deepEqual(await readFile(join(root,'storages/workspace.json')),oldMetadata)
  await assert.rejects(stageMetadataActivation(lease,abandoned),code('PAIR_METADATA_PLAN_REQUIRED'))
  const plan=await planMetadataActivation(lease,inventory.sessionPersistence)
  const stage=await stageMetadataActivation(lease,plan)
  await assert.rejects(inspectNativeSessionHostProfile(root),code('PAIR_METADATA_ACTIVATION_PENDING'))
  assert.deepEqual(await readFile(legacy.path),legacy.bytes)
  assert.deepEqual(await readFile(join(root,'storages/workspace.json')),oldMetadata)
  const metadata=await commitMetadataActivation(lease,stage)
  await assert.rejects(inspectNativeSessionHostProfile(root),code('PAIR_METADATA_OWNER_ACTIVATION_PENDING'))
  const ownerStage=await stageVersionedSessionRoot(lease)
  await assert.rejects(inspectNativeSessionHostProfile(root),code('PAIR_METADATA_OWNER_ACTIVATION_PENDING'))
  const activated=await commitVersionedSessionRoot(lease,ownerStage)
  assert.equal(activated.activationId,metadata.activationId)
 }finally{await inventory.fiber.dispose();await lease.release()}
 const active=await inspectNativeSessionHostProfile(root);assert.equal(active.generation,5)
 await assert.rejects(assertCompatibleMetadataProfile(root,4),code('PAIR_METADATA_DOWNGRADE_UNSUPPORTED'))
 // Exactly one V5-capable native owner. Real original V4 compression retained.
 const firstModel=new MockAdapter([textResponse('本地 Pi 回复')])
 const next=await nativeContext(root,{product:true,model:firstModel})
 const newId=sid();let newer
 try{
  assert.equal(next.get('pairNativeSessionHost').generation,5)
  await assert.rejects(acquireMetadataLease(root),code('PAIR_METADATA_LEASE_BUSY'))
  assert.equal(next.get('pairCopilotRuntime'),undefined)
  assert.equal((await next.sessionPersistence.resolveOwner(id)).owner.kind,'legacy-v4')
  assert.deepEqual((await next.sessionPersistence.stat(id)).header,legacy.header)
  const reader=await next.sessionPersistence.open(id,'read');try{assert.equal((await reader.read()).events.length,1)}finally{await reader.close()}
  assert(next.workspaceRegistry.pinnedSessionIds.includes(id))
  const options={provider:'mock',model:'mock'}
  const generated=await next.agents.create({sessionId:newId,agentOptions:options})
  const prompt=createUserMessage({content:[{type:'text',text:'普通 Pi 会话'}],source:{kind:'user'}})
  try{
   assert.equal(generated.agent.textTurn,undefined)
   generated.agent.followup(prompt);await generated.agent.whenIdle()
   assert.equal(firstModel.requests.length,1)
   assert(generated.agent.session.snapshotEvents().some(event=>event.type==='turn/end'&&event.data.reason.kind==='completed'))
  }finally{await generated.dispose()}
  const saved=await next.sessionPersistence.stat(newId)
  newer={path:saved.location.path,bytes:await readFile(saved.location.path)}
  assert(newer.path.endsWith('.jsonl.zstd'),newer.path)
  assert.equal((await next.sessionPersistence.resolveOwner(newId)).owner.kind,'legacy-v4')
 }finally{await next.fiber.dispose()}
 // New compatible host can cold boot absent optional runtime. Old direct
 // binary is not protected retroactively; supported downgrade guard refuses.
 const secondModel=new MockAdapter([textResponse('续接 Pi 回复')])
 const cold=await nativeContext(root,{product:true,model:secondModel})
 try{
  assert.equal(cold.get('pairNativeSessionHost').generation,5)
  assert.equal((await cold.sessionPersistence.resolveOwner(newId)).owner.kind,'legacy-v4')
  assert.deepEqual(await readFile(newer.path),newer.bytes)
  const resumed=await cold.agents.resume({resumeSessionId:newId,agentOptions:{provider:'mock',model:'mock'}})
  try{
   assert.equal(resumed.agent.textTurn,undefined)
   assert.equal(secondModel.requests.length,0)
   resumed.agent.followup(createUserMessage({content:[{type:'text',text:'继续 Pi'}],source:{kind:'user'}}))
   await resumed.agent.whenIdle();assert.equal(secondModel.requests.length,1)
  }finally{await resumed.dispose()}
 }finally{await cold.fiber.dispose()}
 assert.deepEqual(await readFile(legacy.path),legacy.bytes)
 assert.deepEqual(await readFile(join(root,'storages/workspace.json')),oldMetadata)
 assert.equal((await readdir(join(root,'sessions-v5'))).length,0)
 const released=await acquireMetadataLease(root);await released.release()
})

test('actual native domain close fault retains the profile kernel lease',async()=>{
 const root=await mkdtemp(join(parent,'native-product-close-fault-'))
 const work=join(root,'workspace');await mkdir(work)
 const old=await nativeContext(root)
 const id=sid(),legacy=await create(old,id)
 const ws=await old.workspaceRegistry.create(work);await ws.attachSession(id)
 await old.fiber.dispose()
 const lease=await acquireMetadataLease(root),inventory=await nativeContext(root,{workspace:false})
 try{
  const stage=await stageMetadataActivation(lease,await planMetadataActivation(lease,inventory.sessionPersistence))
  await commitMetadataActivation(lease,stage)
  await commitVersionedSessionRoot(lease,await stageVersionedSessionRoot(lease))
 }finally{await inventory.fiber.dispose();await lease.release()}
 const actual=await nativeContext(root,{product:true})
 const backend=actual.get(storageBackendServiceKey(METADATA_BACKEND))
 const native=Reflect.get(backend,symbols.original)??backend
 assert.equal(typeof native.close,'function')
 let injected=0
 // Fault injection at the actual native backend close edge, not a mock lease.
 // The child process intentionally keeps the kernel lease on close failure.
 Object.defineProperty(native,'close',{value:async()=>{injected++;throw Error('synthetic native domain close fault')},configurable:true})
 await actual.fiber.dispose()
 assert.equal(injected,1)
 await assert.rejects(acquireMetadataLease(root),code('PAIR_METADATA_LEASE_BUSY'))
 assert.deepEqual(await readFile(legacy.path),legacy.bytes)
})

test('optional standard runtime contribution is unavailable without exact official package, and never registers an AgentFactory',async()=>{
 const ctx=new Context()
 const runtime=await import('./optional-runtime-source.mjs')
 assert.equal(ctx.get('pairCopilotRuntime'),undefined)
 try{
  await ctx.plugin(runtime)
  const service=ctx.get('pairCopilotRuntime')
  assert.deepEqual(service.identity,{sdkVersion:'2.0.16',runtimeVersion:'1.0.129',runtimeProtocol:4})
  assert.equal(ctx.get('agentLoop'),undefined)
  await assert.rejects(service.load(),/PAIR_COPILOT_RUNTIME_UNAVAILABLE/)
 }finally{await ctx.fiber.dispose()}
})
