import {test} from 'node:test'
import assert from 'node:assert/strict'
import {Context} from '@deepseek-ai/cordis'
import CandidateStore from '../../candidate-store/index.ts'
import PersistedSessionDataService from '@deepseek-ai/dsh-session-data-persisted'
import AgentRegistry from '@deepseek-ai/dsh-agent'
import LlmRuntime,{createUserMessage} from '@deepseek-ai/dsh-llm'
import SessionProjectionRegistry from '@deepseek-ai/dsh-session-projection'
import SystemPrompt from '@deepseek-ai/dsh-system-prompt'
import ToolRuntime from '@deepseek-ai/dsh-tools'
import * as NativeToolRegistry from '@deepseek-ai/dsh-tool-registry-native'
import {acquireMetadataLease,mountVersionedSessionOwner} from '../../native/index.mjs'
import {seedLegacy} from '../../native/native-fixture.mjs'
import {activateMetadata,activateRoot} from '../../native/owner-fixture.mjs'
import {mixedQualification} from '../../native/receipt-qualification-fixture.mjs'
import Factory from '../../baseline/index.mjs'
import {MockAdapter,textResponse} from './mock-adapter.ts'
import {mkdtemp,mkdir,realpath,rm} from 'node:fs/promises'
import {join} from 'node:path'
test('actual legacy Pi factory creates and cold resumes with candidate SessionStore',async t=>{
 const root=await realpath(await mkdtemp(join(process.env.C1_TEST_ROOT,'legacy-pi-')))
 const profile=join(root,'profile');await mkdir(profile);await seedLegacy(profile)
 const lease=await acquireMetadataLease(profile);let ctx
 const sid='c29-legacy-pi'
 try{
  await activateMetadata(profile,lease);await activateRoot(lease)
  for(const cold of [false,true]){
   ctx=new Context()
   await ctx.plugin(CandidateStore);await ctx.plugin(PersistedSessionDataService)
   await ctx.plugin({name:'c29-native-owner',apply:async scope=>{await mountVersionedSessionOwner(scope,lease,{receiptQualification:mixedQualification})}})
   await ctx.plugin(LlmRuntime);await ctx.plugin(SessionProjectionRegistry);await ctx.plugin(SystemPrompt)
   await ctx.plugin(ToolRuntime);await ctx.plugin(NativeToolRegistry);await ctx.plugin(AgentRegistry);await ctx.plugin(Factory,{})
   const model=new MockAdapter([textResponse(cold?'Pi second':'Pi first')]);ctx.llm.registerAdapter(['mock'],model)
   const options={provider:'mock',model:'mock'}
   const prepared=cold?await ctx.agents.resume({resumeSessionId:sid,agentOptions:options}):await ctx.agents.create({sessionId:sid,agentOptions:options})
   if(cold)assert(prepared.agent.session.deriveMessages().some(m=>JSON.stringify(m).includes('Pi first')))
   prepared.agent.followup(createUserMessage({content:[{type:'text',text:cold?'second':'first'}],source:{kind:'user'}}))
   await prepared.agent.whenIdle();assert.equal(model.requests.length,1)
   assert.equal(prepared.agent.session.header.version,4)
   await prepared.dispose()
   assert.equal((await ctx.sessionPersistence.resolveOwner(sid)).owner.kind,'legacy-v4')
   await ctx.fiber.dispose();ctx=undefined
  }
  t.diagnostic(JSON.stringify({nativePi:true,coldResume:true,legacyV4:true,actualMockRequests:2,candidateStore:true}))
 }finally{await ctx?.fiber.dispose();await lease.release();await rm(root,{recursive:true,force:true})}
})
