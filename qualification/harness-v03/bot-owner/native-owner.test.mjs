import {test} from 'node:test'
import assert from 'node:assert/strict'
import {randomUUID,createHash} from 'node:crypto'
import {mkdtemp,readFile,readdir} from 'node:fs/promises'
import {join,dirname} from 'node:path'
import {fileURLToPath} from 'node:url'
import {execFile} from 'node:child_process'
import {promisify} from 'node:util'
import {Context} from '@deepseek-ai/cordis'
import {buildSessionHeader} from '@deepseek-ai/dsh-session'
import {generationLogPath} from '@deepseek-ai/dsh-session-persistence-jsonl/src/format.ts'
import {acquireMetadataLease} from './index.mjs'
import {seedLegacy,id} from './native-fixture.mjs'
import {activateMetadata,activateRoot,ownerContext} from './owner-fixture.mjs'
import {acquireMetadataLease as priorLease} from '../old/index.mjs'
import {ownerContext as priorContext} from '../old/owner-fixture.mjs'
import {createVersionedSessionOwner as priorOwner} from '../old/node_modules/@pair/session-authority/owner.mjs'
import {decodeV5Header} from '@pair/session-authority'
import {decodeV5Header as priorDecode} from '../old/node_modules/@pair/session-authority/index.mjs'

const sha=bytes=>createHash('sha256').update(bytes).digest('hex')
const immutable=(seed,sid)=>Object.freeze({kind:'pair-bot-session-v1',botId:randomUUID(),intentId:randomUUID(),sessionId:sid,initialWorkspaceId:seed.workspace})
const engine=()=>Object.freeze({engineId:'pi',engineContractVersion:1,recoveryId:randomUUID()})
const expected=(id,binding,botBinding)=>({kind:'v5',id,binding,botBinding})
const code=code=>({code})

test('empty Bot-bound headers materialize under the actual existing native owner before Session publication; previous supported readers preserve bytes',async t=>{
  const root=await mkdtemp(join(process.env.PAIR_BOT_PROOF_ROOT,'bound-'))
  const seed=await seedLegacy(root)
  let lease=await acquireMetadataLease(root)
  try{await activateMetadata(root,lease);await activateRoot(lease)}finally{await lease.release()}
  const oldMetadata=join(root,'storages','workspace.json'),versionedMetadata=join(root,'storages-session-v5','workspace.json')
  const metadataBefore=await Promise.all([oldMetadata,versionedMetadata,...seed.paths].map(p=>readFile(p)))
  const sidA=id(),sidB=id(),cwd=join(root,'project'),hA=buildSessionHeader(sidA,{cwd,agentPreset:'fixture-pi'}),hB=buildSessionHeader(sidB,{cwd,agentPreset:'fixture-pi'})
  const bA=immutable(seed,sidA),bB=immutable(seed,sidB),eA=engine(),eB=engine(),path=h=>generationLogPath(join(root,'sessions-v5'),cwd,h.id,5,'none')
  assert.notEqual(sidA,sidB);assert.notEqual(bA.botId,bB.botId)
  lease=await acquireMetadataLease(root)
  let ctx=await ownerContext(root,lease)
  let retainedBytes,observed
  try{
    const owner=ctx.sessionPersistence,ws=ctx.workspaceRegistry.get(seed.workspace)
    assert.equal(owner.persistenceId,JSON.stringify(['pair-versioned-jsonl-v4-v5',root]))
    const beforeLive=ctx.sessions.list().map(x=>x.id)
    const initial=await owner.list()
    const badId=id(),badH=buildSessionHeader(badId,{cwd,agentPreset:'fixture-pi'}),bad=immutable(seed,badId)
    // Input admission must fail before any physical candidate is created.
    for(const malformed of [undefined,{...bad,sessionId:sidA},{...bad,botId:'bad'},{...bad,extra:1},{...bad,initialWorkspaceId:'bad'},{...bad,kind:'future'}])
      await assert.rejects(owner.createOwnedBotV5(badH,eA,malformed),code('PAIR_BOT_BINDING_INVALID'))
    await assert.rejects(owner.createOwnedBotV5(badH,{...eA,engineId:'copilot-sdk'},bad),code('PAIR_BOT_BINDING_INVALID'))
    await assert.rejects(owner.createOwnedV5(badH,eA,{botBinding:bad}),code('PAIR_BOT_TYPED_ADMISSION_REQUIRED'))
    assert.equal(await owner.stat(badId),undefined);assert.deepEqual(await readdir(join(root,'sessions-v5')),[])
    for(const [h,e,b] of [[hA,eA,bA],[hB,eB,bB]]){
      const w=await owner.createOwnedBotV5(h,e,b)
      try{
        // Crucial: observe actual disk immediately after create and BEFORE flush.
        const bytes=await readFile(path(h))
        assert.equal(bytes.indexOf(10),bytes.length-1)
        assert.deepEqual(decodeV5Header(bytes,h.id).botBinding,b)
        assert.deepEqual(w.owner,expected(h.id,e,b))
        assert.deepEqual((await w.handle.read()).events,[])
        await assert.rejects(w.handle.append([{type:'turn/start',seq:0,time:1,data:{turn:1}}]))
        await w.handle.flush();assert.deepEqual(await readFile(path(h)),bytes)
      }finally{await w.handle.close()}
    }
    // Collision checks at the original owner's serial admission boundary.
    await assert.rejects(owner.createOwnedBotV5(hA,eA,bA),code('PAIR_SESSION_ID_CONFLICT'))
    const duplicateIntent={...bad,intentId:bA.intentId}
    await assert.rejects(owner.createOwnedBotV5(badH,eA,duplicateIntent),code('PAIR_BOT_INTENT_CONFLICT'))
    await assert.rejects(owner.createOwnedV5(badH,eA,{botBinding:bad}),code('PAIR_BOT_TYPED_ADMISSION_REQUIRED'))
    assert.equal(await owner.stat(badId),undefined)
    assert.deepEqual(ws.sessionIds,[seed.ids[1],seed.ids[0]]) // no attachment
    assert.deepEqual(ctx.sessions.list().map(x=>x.id),beforeLive)
    assert.equal((await owner.list()).length,initial.length+2) // *internal* inventory only
    observed=await owner.resolveOwner(sidA)
    assert.deepEqual(observed.owner,expected(sidA,eA,bA))
    await assert.rejects(owner.open(sidA,'read'),code('PAIR_BOT_TYPED_ADMISSION_REQUIRED'))
    await assert.rejects(owner.open(sidA,'write'),code('PAIR_BOT_TYPED_ADMISSION_REQUIRED'))
    await assert.rejects(owner.openOwnedWriter(observed,{kind:'v5',id:sidA,binding:eA}),code('PAIR_BOT_TYPED_ADMISSION_REQUIRED'))
    retainedBytes=await Promise.all([path(hA),path(hB)].map(p=>readFile(p)))
  }finally{await ctx.fiber.dispose();await lease.release()}
  assert.deepEqual(await Promise.all([oldMetadata,versionedMetadata,...seed.paths].map(p=>readFile(p))),metadataBefore)
  // New original owner cold boot; exact binding required before any writer is returned.
  lease=await acquireMetadataLease(root);ctx=await ownerContext(root,lease)
  try{
    const owner=ctx.sessionPersistence
    for(const [h,e,b] of [[hA,eA,bA],[hB,eB,bB]]){
      const obs=await owner.resolveOwner(h.id)
      assert.deepEqual(obs.owner,expected(h.id,e,b))
      await assert.rejects(owner.openOwnedBotWriter(obs,expected(h.id,e,{...b,botId:randomUUID()})),code('PAIR_SESSION_OWNER_MISMATCH'))
      await assert.rejects(owner.openOwnedBotWriter({...obs},expected(h.id,e,b)),code('PAIR_SESSION_OBSERVATION_INVALID'))
      const w=await owner.openOwnedBotWriter(obs,expected(h.id,e,b))
      try{assert.deepEqual((await w.handle.read()).events,[]);await w.handle.flush()}finally{await w.handle.close()}
    }
    assert.equal(ctx.sessions.list().length,0)
  }finally{await ctx.fiber.dispose();await lease.release()}
  assert.deepEqual(await Promise.all([path(hA),path(hB)].map(p=>readFile(p))),retainedBytes)
  // Exact original previous V5 implementation refuses discriminator (not a version fallback).
  for(const [n,h] of [[0,hA],[1,hB]])assert.throws(()=>priorDecode(retainedBytes[n],h.id),code('PAIR_SESSION_HEADER_INVALID'))
  lease=await priorLease(root)
  try{await assert.rejects(priorContext(root,lease),code('PAIR_METADATA_INVENTORY_UNQUALIFIED'))}
  finally{await lease.release()}
  // Direct actual previous native owner at pre-activation (not a second active owner);
  // all public persistence reads fail closed and delete cannot reserve the bound ID.
  const oldCtx=new Context(),original=await priorOwner(oldCtx,root)
  try{
    const owner=original.service
    await assert.rejects(owner.list(),code('PAIR_SESSION_HEADER_INVALID'))
    for(const sid of [sidA,sidB]){
      await assert.rejects(owner.stat(sid),code('PAIR_SESSION_HEADER_INVALID'))
      await assert.rejects(owner.open(sid,'read'),code('PAIR_SESSION_HEADER_INVALID'))
      await assert.rejects(owner.open(sid,'write'),code('PAIR_SESSION_OWNER_ACTIVATION_REQUIRED'))
      await assert.rejects(owner.reserveDeletion(sid),code('PAIR_SESSION_OWNER_ACTIVATION_REQUIRED'))
    }
  }finally{await original.close();await oldCtx.fiber.dispose()}
  assert.deepEqual(await Promise.all([path(hA),path(hB)].map(p=>readFile(p))),retainedBytes)
  assert.deepEqual(await Promise.all([oldMetadata,versionedMetadata,...seed.paths].map(p=>readFile(p))),metadataBefore)
  // Isolated separate process, the exact original upstream RC1 native stock reader
  // has ordinary default sessions root only; never repoint it at the V5 sibling.
  const oldV4=fileURLToPath(new URL('../v4/old-v4-check.mjs',import.meta.url))
  const result=await promisify(execFile)(process.execPath,['--experimental-transform-types',oldV4,root,JSON.stringify([sidA,sidB]),JSON.stringify(seed.ids)],{env:process.env,timeout:15000})
  const prior=JSON.parse(result.stdout)
  assert.deepEqual(prior,{legacyRead:true,legacyList:2,v5Miss:2,v5DeleteNoEffect:2})
  assert.deepEqual(await Promise.all([path(hA),path(hB)].map(p=>readFile(p))),retainedBytes)
  assert.deepEqual(await Promise.all([oldMetadata,versionedMetadata,...seed.paths].map(p=>readFile(p))),metadataBefore)
  t.diagnostic(JSON.stringify({scope:'native-physical-owner-proof-only',sameWorkspace:true,distinctBotAndSessions:true,physicalBytesBeforeFlush:retainedBytes.map(b=>b.length),headerSha256:retainedBytes.map(sha),coldTypedReopen:true,typedNoAppend:true,priorV5MountRefused:true,priorV5ReadStatDeleteRefused:true,previousStockV4:prior,legacyBytesAndMetadataUnchanged:true,noSessionPublication:true,workspacePlaced:false,productActivation:false,modelCalls:0}))
})

// Separate fresh disposable profile, no Bot record: preserve the existing ordinary
// V4 and previously qualified unbound Pi V5 path without changing product activation.
test('ordinary native V4 and existing unbound Pi V5 remain compatible',async t=>{
  const root=await mkdtemp(join(process.env.PAIR_BOT_PROOF_ROOT,'ordinary-'))
  const seed=await seedLegacy(root);let lease=await acquireMetadataLease(root)
  try{await activateMetadata(root,lease);await activateRoot(lease)}finally{await lease.release()}
  lease=await acquireMetadataLease(root)
  const ctx=await ownerContext(root,lease),legacyId=id(),v5Id=id(),b=engine()
  try{
    const owner=ctx.sessionPersistence,h=buildSessionHeader(legacyId),newHeader=buildSessionHeader(v5Id)
    const writer=await owner.create(h)
    try{await writer.append([{type:'turn/start',seq:0,time:1,data:{turn:1}}]);await writer.flush()}finally{await writer.close()}
    assert.equal((await owner.resolveOwner(legacyId)).owner.kind,'legacy-v4')
    const old=await owner.open(legacyId,'read');try{assert.equal((await old.read()).events.length,1)}finally{await old.close()}
    const versioned=await owner.createOwnedV5(newHeader,b)
    try{await versioned.handle.append([{type:'turn/start',seq:0,time:1,data:{turn:1}}]);await versioned.handle.flush()}finally{await versioned.handle.close()}
    const physical=await readFile(generationLogPath(join(root,'sessions-v5'),undefined,v5Id,5,'none'))
    const oldEnvelope=priorDecode(physical.subarray(0,physical.indexOf(10)+1),v5Id)
    assert.deepEqual(oldEnvelope.engineBinding,b);assert.equal(oldEnvelope.botBinding,undefined)
    const priorObs=await owner.resolveOwner(v5Id)
    await assert.rejects(owner.openOwnedBotWriter(priorObs,expected(v5Id,b,immutable(seed,v5Id))),code('PAIR_BOT_TYPED_ADMISSION_REQUIRED'))
    const reader=await owner.open(v5Id,'read');try{assert.equal((await reader.read()).events.length,1)}finally{await reader.close()}
  }finally{await ctx.fiber.dispose();await lease.release()}
  lease=await priorLease(root);const old=await priorContext(root,lease)
  try{
    const reader=await old.sessionPersistence.open(v5Id,'read')
    try{assert.equal((await reader.read()).events.length,1)}finally{await reader.close()}
    assert.equal((await old.sessionPersistence.resolveOwner(legacyId)).owner.kind,'legacy-v4')
  }finally{await old.fiber.dispose();await lease.release()}
  t.diagnostic(JSON.stringify({ordinaryV4:true,oldUnboundV5ReadWrite:true,priorV5ColdMount:true,typedBotCannotAdoptUnbound:true}))
})
