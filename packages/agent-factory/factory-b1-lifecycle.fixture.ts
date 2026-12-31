/** PAIR B1's real host lifecycle fixture, using a disposable V4 JSONL store.
 * Executed by factory-host-rc1.test.mjs with pinned RC1 dependencies and the
 * newly built PAIR Factory; every model response is a synthetic local script.
 */
import { mkdtemp, rm } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterEach, expect, it, vi } from 'vitest'
import { Context } from '@deepseek-ai/cordis'
import { brandString } from '@deepseek-ai/dsh-brand'
import AgentRegistry from '@deepseek-ai/dsh-agent'
import LlmRuntime, { createUserMessage } from '@deepseek-ai/dsh-llm'
import { buildSessionHeader, SessionSeq, type SessionId, type SessionEvent } from '@deepseek-ai/dsh-session'
import PersistedSessionDataService from '@deepseek-ai/dsh-session-data-persisted'
import * as JsonlSessionPersistence from '@deepseek-ai/dsh-session-persistence-jsonl'
import SessionStore from '@deepseek-ai/dsh-session-store'
import SessionProjectionRegistry from '@deepseek-ai/dsh-session-projection'
import SystemPrompt from '@deepseek-ai/dsh-system-prompt'
import ToolRuntime from '@deepseek-ai/dsh-tools'
import * as NativeToolRegistry from '@deepseek-ai/dsh-tool-registry-native'
import PairFactory from '@pair/agent-factory'
import { MockAdapter, textResponse } from './mock-adapter.ts'

const roots: string[] = []
const contexts = new Set<Context>()
async function freshRoot() {
  const root = await mkdtemp(join(tmpdir(), 'pair-b1-v4-'))
  roots.push(root)
  return root
}
async function closeContext(ctx: Context) {
  await ctx.fiber.dispose()
  contexts.delete(ctx)
}
afterEach(async () => {
  for (const ctx of [...contexts].reverse()) await closeContext(ctx)
  for (const root of roots.splice(0)) await rm(root, { recursive: true, force: true })
})
async function openContext(root: string, adapter: MockAdapter) {
  const ctx = new Context()
  contexts.add(ctx)
  await ctx.plugin(LlmRuntime)
  await ctx.plugin(SessionStore)
  await ctx.plugin(PersistedSessionDataService)
  await ctx.plugin(SessionProjectionRegistry)
  await ctx.plugin(SystemPrompt)
  await ctx.plugin(ToolRuntime)
  await ctx.plugin(NativeToolRegistry)
  await ctx.plugin(AgentRegistry)
  await ctx.plugin(JsonlSessionPersistence, { root, compression: 'none' })
  await ctx.plugin(PairFactory, {})
  ctx.llm.registerAdapter(['mock'], adapter)
  return ctx
}
const id = (raw: string) => brandString<SessionId>(raw)
const prompt = (text: string) => createUserMessage({ content: [{ type: 'text', text }], source: { kind: 'user' } })
const options = { provider: 'mock', model: 'mock' }
const turns = (events: readonly SessionEvent[]) => events.filter(event => event.type === 'turn/start').length
const oldSeed: SessionEvent[] = [
  { type: 'turn/start', seq: SessionSeq(0), time: 0, data: { turn: 1 } },
  { type: 'turn/end', seq: SessionSeq(1), time: 1, data: { turn: 1, reason: { kind: 'completed' } } },
]

it('creates V4 history, closes, and resumes on a fresh Factory without rerunning settled work', async () => {
  const root = await freshRoot()
  const sessionId = id('fresh-pi-v4')
  const firstModel = new MockAdapter([textResponse('first reply')])
  const first = await openContext(root, firstModel)
  const created = await first.agents.create({ sessionId, agentOptions: options })
  const header = structuredClone(created.agent.session.header)
  expect(header.version).toBe(4)
  expect(header).not.toHaveProperty('engineId')
  expect(header).not.toHaveProperty('engineContractVersion')
  created.agent.followup(prompt('first'))
  await created.agent.whenIdle()
  expect(firstModel.requests).toHaveLength(1)
  const previous = structuredClone(created.agent.session.snapshotEvents())
  expect(turns(previous)).toBe(1)
  await created.dispose()
  await closeContext(first)
  const nextModel = new MockAdapter([textResponse('next reply')])
  const next = await openContext(root, nextModel)
  const resumed = await next.agents.resume({ resumeSessionId: sessionId, agentOptions: options })
  expect(resumed.agent.id).toBe(sessionId)
  // Stock JSONL V4 encoding materializes an omitted delegationDepth as 0.
  expect(resumed.agent.session.header).toEqual({...header,delegationDepth:header.delegationDepth??0})
  expect(resumed.agent.session.snapshotEvents().slice(0,previous.length)).toEqual(previous)
  expect(nextModel.requests).toHaveLength(0)
  resumed.agent.followup(prompt('next'))
  await resumed.agent.whenIdle()
  expect(nextModel.requests).toHaveLength(1)
  expect(turns(resumed.agent.session.snapshotEvents())).toBe(2)
  await resumed.dispose()
})

it('preserves an unbound pre-existing V4 log and rejects already-cancelled resume before opening a writer', async () => {
  const root = await freshRoot()
  const sessionId = id('legacy-fixture')
  const model = new MockAdapter([])
  const ctx = await openContext(root, model)
  const header = buildSessionHeader(sessionId)
  const raw = await ctx.sessionPersistence.create(header)
  await raw.append(oldSeed)
  await raw.close()
  const open = vi.spyOn(ctx.sessionData,'open')
  await expect(ctx.agents.resume({resumeSessionId:sessionId,signal:AbortSignal.abort(new Error('cancelled'))})).rejects.toThrow('cancelled')
  expect(open).not.toHaveBeenCalled()
  const read = await ctx.sessionPersistence.open(sessionId,'read')
  try { expect((await read.read()).events).toEqual(oldSeed) }
  finally { await read.close() }
  const handle=await ctx.agents.resume({resumeSessionId:sessionId,agentOptions:options})
  expect(handle.agent.session.header).toEqual({...header,delegationDepth:header.delegationDepth??0})
  expect(handle.agent.session.snapshotEvents().slice(0,oldSeed.length)).toEqual(oldSeed)
  expect(model.requests).toHaveLength(0)
  await handle.dispose()
})

it('accepts a data-owned writer and closes a cancelled data writer before it can publish', async () => {
  const ctx=await openContext(await freshRoot(),new MockAdapter([]))
  const sessionId=id('import-fixture')
  const provided=await ctx.sessionData.create(sessionId,{}, {seed:oldSeed})
  const close=vi.spyOn(provided,'close')
  await expect(ctx.agents.createFromData(provided,{signal:AbortSignal.abort(new Error('cancelled data'))})).rejects.toThrow('cancelled data')
  expect(close).toHaveBeenCalledOnce()
  expect(ctx.agents.get(sessionId)).toBeUndefined()
  const data=await ctx.sessionData.create(id('new-data-fixture'),{}, {seed:oldSeed})
  const handle=await ctx.agents.createFromData(data,{agentOptions:options})
  expect(handle.agent.id).toBe(data.header.id)
  expect(handle.agent.session.header.version).toBe(4)
  expect(handle.agent.session.snapshotEvents().slice(0,oldSeed.length)).toEqual(oldSeed)
  await handle.dispose()
})
