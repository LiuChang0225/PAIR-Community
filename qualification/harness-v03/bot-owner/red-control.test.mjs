import {test} from 'node:test'
import assert from 'node:assert/strict'
import {randomUUID} from 'node:crypto'
import {mkdtemp,readFile} from 'node:fs/promises'
import {join} from 'node:path'
import {buildSessionHeader} from '@deepseek-ai/dsh-session'
import {generationLogPath} from '@deepseek-ai/dsh-session-persistence-jsonl/src/format.ts'
import {acquireMetadataLease} from './index.mjs'
import {seedLegacy,id} from './native-fixture.mjs'
import {activateMetadata,activateRoot,ownerContext} from './owner-fixture.mjs'

test('RED: existing native V5 owner does not bind requested Bot to an empty physical header',async t=>{
  const root=await mkdtemp(join(process.env.PAIR_BOT_PROOF_ROOT,'red-'))
  const seed=await seedLegacy(root)
  let lease=await acquireMetadataLease(root)
  try{await activateMetadata(root,lease);await activateRoot(lease)}finally{await lease.release()}
  lease=await acquireMetadataLease(root)
  const ctx=await ownerContext(root,lease)
  try{
    const sid=id(),header=buildSessionHeader(sid,{cwd:join(root,'project'),agentPreset:'fixture-pi'})
    const engine={engineId:'pi',engineContractVersion:1,recoveryId:randomUUID()}
    const botBinding={kind:'pair-bot-session-v1',botId:randomUUID(),intentId:randomUUID(),sessionId:sid,initialWorkspaceId:seed.workspace}
    // Old API accepts the extra option but does not bind it to disk.
    const owned=await ctx.sessionPersistence.createOwnedV5(header,engine,{botBinding})
    await owned.handle.close()
    const bytes=await readFile(generationLogPath(join(root,'sessions-v5'),header.cwd,sid,5,'none'))
    const observed=await ctx.sessionPersistence.resolveOwner(sid)
    const reader=await ctx.sessionPersistence.open(sid,'read')
    try{assert.deepEqual((await reader.read()).events,[])}finally{await reader.close()}
    t.diagnostic(JSON.stringify({physicalHeaderBytes:bytes.length,oldGenericReadAccepted:true,oldOwnerKind:observed.owner.kind,hasBotBinding:Object.hasOwn(JSON.parse(bytes),'botBinding')}))
    // Intended contract: persisted immutable physical owner, not blank or UI metadata.
    assert.deepEqual(JSON.parse(bytes).botBinding,botBinding)
  }finally{await ctx.fiber.dispose();await lease.release()}
})
