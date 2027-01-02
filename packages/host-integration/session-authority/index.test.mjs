import { test } from 'node:test'
import assert from 'node:assert/strict'
import { randomUUID } from 'node:crypto'
import { join, dirname } from 'node:path'
import { fileURLToPath } from 'node:url'
import { mkdtemp, mkdir, open, readFile, stat } from 'node:fs/promises'
import { execFile } from 'node:child_process'
import { promisify } from 'node:util'
import { Context } from '@deepseek-ai/cordis'
import { buildSessionHeader, SessionSeq, SESSION_FORMAT_VERSION } from '@deepseek-ai/dsh-session'
import * as Jsonl from '@deepseek-ai/dsh-session-persistence-jsonl'
import {
  MAX_V5_HEADER_BYTES, encodeV5Header, decodeV5Header, classifyPhysicalGeneration,
  assertV5Location, observeV5, assertUnchangedV5,parseEngineBinding,sameEngineBinding,
} from './index.mjs'

const root = process.env.PAIR_B21B_FIXTURE_ROOT
assert.ok(root, 'isolated scratch root required')
const id = () => 'session-' + randomUUID()
const owner = () => ({ engineId:'copilot-sdk', engineContractVersion:1, recoveryId:randomUUID() })
const header = (sessionId = id()) => ({ version:4, id:sessionId, createdAt:1, isSeeded:false })
const code = code => ({name:'SessionAuthorityError', code})
const bytes = (h, b) => encodeV5Header(h, b)
const json = b => JSON.parse(b.toString())
const line = obj => Buffer.from(JSON.stringify(obj)+'\n')

test('actual native V4 logical schema retained within canonical immutable V5 envelope', () => {
  assert.equal(SESSION_FORMAT_VERSION, 4)
  const h = {...header(),cwd:root,agentPreset:'engineering'}
  const b = owner()
  const encoded = bytes(h,b)
  assert.deepEqual(json(encoded), {
    type:'session',version:5,eventSchema:4,id:h.id,createdAt:1,isSeeded:false,delegationDepth:0,
    cwd:root,agentPreset:'engineering',engineBinding:b,
  })
  const value = decodeV5Header(encoded,h.id)
  assert.equal(value.physicalVersion,5);assert.equal(value.eventSchema,4)
  assert.deepEqual(value.logicalHeader,{...h,delegationDepth:0})
  assert.deepEqual(value.engineBinding,b)
  assert.ok(Object.isFrozen(value)&&Object.isFrozen(value.logicalHeader)&&Object.isFrozen(value.engineBinding))
  h.createdAt=2;b.recoveryId=randomUUID();encoded[0]=0
  assert.equal(value.logicalHeader.createdAt,1);assert.notEqual(value.engineBinding.recoveryId,b.recoveryId)
  assert.deepEqual(decodeV5Header(bytes(value.logicalHeader,value.engineBinding),value.logicalHeader.id),value)
  const pi = {...owner(),engineId:'pi'}
  assert.deepEqual(decodeV5Header(bytes(header(value.logicalHeader.id),pi),value.logicalHeader.id).engineBinding,pi)
})

test('malformed, unknown, duplicate-field, unsupported descendants and noncoercion fail closed', () => {
  const h=header(), b=owner(), valid=bytes(h,b), raw=json(valid)
  const invalidCommon=[
    [{...h,version:5},'PAIR_SESSION_EVENT_SCHEMA_UNSUPPORTED'],
    [{...h,id:h.id.toUpperCase()},'PAIR_SESSION_ID_INVALID'],
    [{...h,id:'../x'},'PAIR_SESSION_ID_INVALID'],
    [{...h,createdAt:'1'},'PAIR_SESSION_HEADER_INVALID'],
    [{...h,createdAt:-0},'PAIR_SESSION_HEADER_INVALID'],
    [{...h,createdAt:Infinity},'PAIR_SESSION_HEADER_INVALID'],
    [{...h,isSeeded:true},'PAIR_SESSION_SEED_UNSUPPORTED'],
    [{...h,delegationDepth:1},'PAIR_SESSION_SEED_UNSUPPORTED'],
    [{...h,parentSession:id()},'PAIR_SESSION_HEADER_INVALID'],
    [{...h,origin:'subagent'},'PAIR_SESSION_HEADER_INVALID'],
    [{...h,cwd:'relative'},'PAIR_SESSION_HEADER_INVALID'],
    [{...h,cwd:root+'\0foo'},'PAIR_SESSION_HEADER_INVALID'],
    [{...h,agentPreset:'x'.repeat(1025)},'PAIR_SESSION_HEADER_INVALID'],
    [{...h,routeId:'never-in-header'},'PAIR_SESSION_HEADER_INVALID'],
  ]
  for (const [value,error] of invalidCommon) assert.throws(()=>bytes(value,b),code(error))
  for (const [binding,error] of [
    [{...b,engineId:'unknown'},'PAIR_SESSION_ENGINE_UNSUPPORTED'],
    [{...b,engineContractVersion:'1'},'PAIR_SESSION_ENGINE_UNSUPPORTED'],
    [{...b,engineContractVersion:2},'PAIR_SESSION_ENGINE_UNSUPPORTED'],
    [{...b,recoveryId:'arbitrary-token-like-value'},'PAIR_SESSION_RECOVERY_ID_INVALID'],
    [{...b,recoveryId:42},'PAIR_SESSION_RECOVERY_ID_INVALID'],
    [{...b,recoveryId:randomUUID().toUpperCase()},'PAIR_SESSION_RECOVERY_ID_INVALID'],
    [{...b,apiKey:'cannot-enter'},'PAIR_SESSION_HEADER_INVALID'],
  ]) assert.throws(()=>bytes(h,binding),code(error))
  let invoked=false
  const getter=Object.defineProperty({...h},'createdAt',{enumerable:true,get(){invoked=true;return 1}})
  assert.throws(()=>bytes(getter,b),code('PAIR_SESSION_HEADER_INVALID'))
  assert.equal(invoked,false)
  const unknown=[
    [{...raw,version:6},'PAIR_SESSION_FORMAT_UNSUPPORTED'],
    [{...raw,eventSchema:5},'PAIR_SESSION_EVENT_SCHEMA_UNSUPPORTED'],
    [{...raw,id:id()},'PAIR_SESSION_ID_MISMATCH'],
    [{...raw,id:'bad'},'PAIR_SESSION_ID_INVALID'],
    [{...raw,isSeeded:true},'PAIR_SESSION_SEED_UNSUPPORTED'],
    [{...raw,delegationDepth:1},'PAIR_SESSION_SEED_UNSUPPORTED'],
    [{...raw,engineBinding:{...b,engineContractVersion:2}},'PAIR_SESSION_ENGINE_UNSUPPORTED'],
    [{...raw,token:'synthetic'},'PAIR_SESSION_HEADER_INVALID'],
  ]
  for(const [value,error] of unknown)assert.throws(()=>decodeV5Header(line(value),h.id),code(error))
  assert.throws(()=>decodeV5Header(Buffer.alloc(MAX_V5_HEADER_BYTES+1),h.id),code('PAIR_SESSION_HEADER_TOO_LARGE'))
  assert.throws(()=>decodeV5Header(Buffer.from([0xff]),h.id),code('PAIR_SESSION_HEADER_INVALID'))
  assert.throws(()=>decodeV5Header('no bytes',h.id),code('PAIR_SESSION_HEADER_INVALID'))
  assert.throws(()=>decodeV5Header(Buffer.concat([valid,Buffer.from('{}\n')]),h.id),code('PAIR_SESSION_HEADER_INVALID'))
  for(const changed of [
    valid.toString().replace('"version":5','"version":4,"version":5'),
    valid.toString().replace('"engineId":"copilot-sdk"','"engineId":"pi","engineId":"copilot-sdk"'),
    valid.toString().replace('"createdAt":1','"createdAt":1.0'),
    valid.toString().replace('\n','\r\n'), valid.toString().trimEnd(), '\ufeff'+valid.toString(),
  ]) assert.throws(()=>decodeV5Header(Buffer.from(changed),h.id),code('PAIR_SESSION_HEADER_NONCANONICAL'))
})

test('new-format directory identities and locked observation changes refuse rather than fallback', () => {
  const h=header(), b=owner(), encoded=bytes(h,b), v5=decodeV5Header(encoded,h.id)
  assert.doesNotThrow(()=>assertV5Location(h.id,[{store:'legacy',directoryId:'old custom id'}],'create'))
  assert.doesNotThrow(()=>assertV5Location(h.id,[{store:'v5',directoryId:h.id}],'open'))
  assert.throws(()=>assertV5Location(h.id,[],'open'),code('PAIR_SESSION_NOT_FOUND'))
  assert.throws(()=>assertV5Location(h.id,[{store:'legacy',directoryId:h.id.toUpperCase()}],'create'),code('PAIR_SESSION_ID_CONFLICT'))
  assert.throws(()=>assertV5Location(h.id,[{store:'legacy',directoryId:h.id}],'open'),code('PAIR_SESSION_FORMAT_ROOT_MISMATCH'))
  assert.throws(()=>assertV5Location(h.id,[{store:'legacy',directoryId:h.id.toUpperCase()},{store:'v5',directoryId:h.id}],'open'),code('PAIR_SESSION_ID_CONFLICT'))
  assert.throws(()=>assertV5Location(h.id,[{store:'v5',directoryId:h.id},{store:'v5',directoryId:h.id}],'open'),code('PAIR_SESSION_ID_CONFLICT'))
  assert.throws(()=>assertV5Location(h.id,[{store:'other',directoryId:h.id}],'create'),code('PAIR_SESSION_INVENTORY_INVALID'))
  const storage={store:'v5',storeIdentity:'native-root-id',revision:'rev-1'}
  const before=observeV5(v5,storage)
  const after=observeV5(decodeV5Header(encoded,h.id),storage)
  assert.ok(Object.isFrozen(before));assert.doesNotThrow(()=>assertUnchangedV5(before,after))
  for(const changed of [
    observeV5(v5,{...storage,revision:'rev-2'}),
    observeV5(v5,{...storage,storeIdentity:'other-root'}),
    observeV5(decodeV5Header(bytes(h,owner()),h.id),storage),
    observeV5(decodeV5Header(bytes({...h,createdAt:2},b),h.id),storage),
  ]) assert.throws(()=>assertUnchangedV5(before,changed),code('PAIR_SESSION_OBSERVATION_CHANGED'))
  assert.throws(()=>observeV5({...v5},storage),code('PAIR_SESSION_HEADER_INVALID'))
  assert.throws(()=>assertUnchangedV5({...before},after),code('PAIR_SESSION_OBSERVATION_INVALID'))
  assert.throws(()=>observeV5(v5,{...storage,store:'legacy'}),code('PAIR_SESSION_OBSERVATION_INVALID'))
  assert.equal(classifyPhysicalGeneration('v5',5),'pair-v5')
  for(const version of [0,1,2,3,4])assert.equal(classifyPhysicalGeneration('legacy',version),'native-legacy')
  assert.throws(()=>classifyPhysicalGeneration('legacy',5),code('PAIR_SESSION_FORMAT_ROOT_MISMATCH'))
  assert.throws(()=>classifyPhysicalGeneration('v5',4),code('PAIR_SESSION_FORMAT_ROOT_MISMATCH'))
  assert.throws(()=>classifyPhysicalGeneration('v5',6),code('PAIR_SESSION_FORMAT_ROOT_MISMATCH'))
  assert.throws(()=>classifyPhysicalGeneration('v5','5'),code('PAIR_SESSION_FORMAT_UNSUPPORTED'))
})

test('actual unchanged B1 Factory refuses persisted V5 even when codec accepted its header',async()=>{
  const {createPiOnlyEngineRegistry}=await import(process.env.PAIR_B21B_FACTORY_MODULE??new URL('../../agent-factory/factory/src/engine-registry.ts',import.meta.url))
  const h=header(), v5=decodeV5Header(bytes(h,owner()),h.id)
  let constructed=0
  const registry=createPiOnlyEngineRegistry(()=>{constructed++;throw Error('unexpected engine creation')})
  assert.throws(()=>registry.selectForWrite(h.id,{kind:'persisted-engine-binding',binding:v5.engineBinding}),
    /PAIR_FACTORY_PERSISTED_ENGINE_BINDING_NOT_ENABLED/)
  assert.equal(registry.selectForWrite(h.id,{kind:'legacy-v4-pi-only'}).ownership.engineId,'pi')
  assert.equal(constructed,0)
})

test('native V4 create/read unchanged; isolated fsynced V5 header cold decode is exact',async t=>{
  const base=await mkdtemp(join(root,'codec-'))
  const legacy=join(base,'sessions'),next=join(base,'sessions-v5');await mkdir(next)
  const ctx=new Context()
  await ctx.plugin(Jsonl,{root:legacy,compression:'none'})
  const legacyId=id()
  let location, original
  try{
    const writer=await ctx.sessionPersistence.create(buildSessionHeader(legacyId))
    try{await writer.append([{type:'turn/start',seq:SessionSeq(0),time:1,data:{turn:1}}]);await writer.flush()}finally{await writer.close()}
    location=(await ctx.sessionPersistence.stat(legacyId)).location.path
    original=await readFile(location)
    const first=Buffer.from(original.toString().split('\n')[0]+'\n')
    assert.equal(classifyPhysicalGeneration('legacy',json(first).version),'native-legacy')
    assert.throws(()=>decodeV5Header(first,legacyId)) // native V4 header remains distinct
    const reader=await ctx.sessionPersistence.open(legacyId,'read')
    try{const read=await reader.read(0);assert.equal(read.events.length,1);assert.equal(read.events[0].type,'turn/start')}finally{await reader.close()}
    assert.deepEqual(await readFile(location),original)
  }finally{await ctx.fiber.dispose()}
  const h=header(),b=owner(),encoded=bytes(h,b)
  // Test fixture only: no backend or production V5 writer. The codec stays pure.
  const nextPath=join(next,'session.v5.jsonl')
  const f=await open(nextPath,'wx',0o600)
  try{await f.writeFile(encoded);await f.sync()}finally{await f.close()}
  const dir=await open(next,'r');try{await dir.sync()}finally{await dir.close()}
  const child=await promisify(execFile)(process.execPath,[
    '--input-type=module','-e',
    'import {decodeV5Header} from "./index.mjs";import{readFile}from"node:fs/promises";console.log(JSON.stringify(decodeV5Header(await readFile(process.argv[1]),process.argv[2])))',
    nextPath,h.id,
  ],{cwd:dirname(fileURLToPath(import.meta.url)),timeout:10000,env:process.env})
  assert.deepEqual(JSON.parse(child.stdout),decodeV5Header(encoded,h.id))
  assert.deepEqual(await readFile(location),original)
  assert.equal((await stat(nextPath)).size,encoded.length)
  t.diagnostic(JSON.stringify({nativeV4OrdinaryReadUnchanged:true,v5EmptyHeaderFsyncColdSeparateProcess:true,productionWriterImplemented:false}))
})


test('closed v2 nonsecret canonical binding is exact, detached and schema2 only',()=>{
 const h=header(),b={...owner(),engineContractVersion:2,routeRef:{provider:'opencode-go',model:'preview-text-alias',wireApi:'openai-completions',revision:'a'.repeat(64)}}
 const v1=bytes(h,owner())
 const raw=encodeV5Header(h,b,2),seen=decodeV5Header(raw,h.id)
 assert.deepEqual(seen.engineBinding,b)
 assert(Object.isFrozen(seen.engineBinding.routeRef))
 assert(sameEngineBinding(b,seen.engineBinding))
 assert(!sameEngineBinding(b,{...b,routeRef:{...b.routeRef,revision:'b'.repeat(64)}}))
 assert(!sameEngineBinding(b,{...b,engineContractVersion:3}))
 assert.throws(()=>encodeV5Header(h,b),code('PAIR_RECEIPT_SCHEMA_UNSUPPORTED'))
 assert.throws(()=>encodeV5Header(h,b,1),code('PAIR_RECEIPT_SCHEMA_UNSUPPORTED'))
 for(const bad of [
  {...b,engineId:'pi'},{...b,engineContractVersion:9},{...b,engineContractVersion:1},
  {...b,routeRef:{...b.routeRef,baseUrl:'http://127.0.0.1:123/v1'}},
  {...b,routeRef:{...b.routeRef,token:'forbidden'}},
  {...b,routeRef:{...b.routeRef,model:'including/invalid'}},
  {...b,routeRef:{...b.routeRef,provider:'other'}},
  {...b,routeRef:{...b.routeRef,wireApi:'openai-responses'}},
  {...b,routeRef:{...b.routeRef,revision:'A'.repeat(64)}},
 ])assert.throws(()=>parseEngineBinding(bad),{name:'SessionAuthorityError'})
 const original=observeV5(seen,{store:'v5',storeIdentity:'same-root',revision:'same'})
 const changed=observeV5(decodeV5Header(encodeV5Header(h,{...b,routeRef:{...b.routeRef,revision:'b'.repeat(64)}},2),h.id),{store:'v5',storeIdentity:'same-root',revision:'same'})
 assert.throws(()=>assertUnchangedV5(original,changed),code('PAIR_SESSION_OBSERVATION_CHANGED'))
 const nested=Object.defineProperty({...b.routeRef},'model',{enumerable:true,get(){throw Error('accessor must not run')}})
 assert.throws(()=>parseEngineBinding({...b,routeRef:nested}),code('PAIR_SESSION_HEADER_INVALID'))
 b.routeRef.revision='c'.repeat(64)
 assert.equal(seen.engineBinding.routeRef.revision,'a'.repeat(64))
 assert.equal(decodeV5Header(v1,h.id).engineBinding.engineContractVersion,1)
})

test('V3 general binding is distinct from immutable V2 route and requires receipt schema2',()=>{
 const h=header(),b={...owner(),engineContractVersion:3,routeRef:{provider:'opencode-go',model:'provider-model',wireApi:'openai-responses',revision:'b'.repeat(64)}}
 assert.deepEqual(decodeV5Header(encodeV5Header(h,b,2),h.id).engineBinding,b)
 assert.throws(()=>encodeV5Header(h,b),code('PAIR_RECEIPT_SCHEMA_UNSUPPORTED'))
 assert.throws(()=>parseEngineBinding({...b,engineContractVersion:2}),code('PAIR_SESSION_ROUTE_REF_INVALID'))
 assert.throws(()=>parseEngineBinding({...b,engineId:'pi'}),code('PAIR_SESSION_ENGINE_UNSUPPORTED'))
 assert.equal(sameEngineBinding(b,{...b,routeRef:{...b.routeRef,wireApi:'openai-completions'}}),false)
})

test('V4 native tool binding is distinct from V3 and still physical V5 schema2',()=>{
 const h=header(),v3={...owner(),engineContractVersion:3,routeRef:{provider:'opencode-go',model:'provider-model',wireApi:'openai-responses',revision:'b'.repeat(64)}}
 const v4={...v3,engineContractVersion:4},old=encodeV5Header(h,v3,2)
 const next=encodeV5Header(h,v4,2),seen=decodeV5Header(next,h.id)
 assert.deepEqual(seen.engineBinding,v4);assert.equal(seen.physicalVersion,5);assert.equal(seen.hostReceiptSchema,2)
 assert(!sameEngineBinding(v3,v4));assert.deepEqual(encodeV5Header(h,v3,2),old)
 assert.throws(()=>encodeV5Header(h,v4),code('PAIR_RECEIPT_SCHEMA_UNSUPPORTED'))
 assert.throws(()=>parseEngineBinding({...v4,engineContractVersion:9}),code('PAIR_SESSION_ENGINE_UNSUPPORTED'))
})

test('engine V5 context binding distinct, historical V3/V4 headers byte-identical',()=>{const h=header(),v4={...owner(),engineContractVersion:4,routeRef:{provider:'opencode-go',model:'provider-model',wireApi:'openai-responses',revision:'b'.repeat(64)}},v5={...v4,engineContractVersion:5},old=encodeV5Header(h,v4,2);assert.deepEqual(decodeV5Header(encodeV5Header(h,v5,2),h.id).engineBinding,v5);assert(!sameEngineBinding(v4,v5));assert.deepEqual(encodeV5Header(h,v4,2),old);assert.throws(()=>encodeV5Header(h,v5),code('PAIR_RECEIPT_SCHEMA_UNSUPPORTED'))})
test('engine V6 native system binding distinct, historical context header immutable',()=>{const h=header(),v5={...owner(),engineContractVersion:5,routeRef:{provider:'opencode-go',model:'provider-model',wireApi:'openai-responses',revision:'b'.repeat(64)}},v6={...v5,engineContractVersion:6},old=encodeV5Header(h,v5,2);assert.deepEqual(decodeV5Header(encodeV5Header(h,v6,2),h.id).engineBinding,v6);assert(!sameEngineBinding(v5,v6));assert.deepEqual(encodeV5Header(h,v5,2),old);assert.throws(()=>encodeV5Header(h,v6),code('PAIR_RECEIPT_SCHEMA_UNSUPPORTED'))})

test('engine V7 combined tool/system contract distinct from historical V6 physical header',()=>{const h=header(),v6={...owner(),engineContractVersion:6,routeRef:{provider:'opencode-go',model:'provider-model',wireApi:'openai-responses',revision:'b'.repeat(64)}},v7={...v6,engineContractVersion:7},old=encodeV5Header(h,v6,2);assert.deepEqual(decodeV5Header(encodeV5Header(h,v7,2),h.id).engineBinding,v7);assert(!sameEngineBinding(v6,v7));assert.deepEqual(encodeV5Header(h,v6,2),old);assert.throws(()=>encodeV5Header(h,v7),code('PAIR_RECEIPT_SCHEMA_UNSUPPORTED'))})

test('V8 expected tool error binding is distinct from historical V7 physical header',()=>{const h=header(),v7={...owner(),engineContractVersion:7,routeRef:{provider:'opencode-go',model:'provider-model',wireApi:'openai-responses',revision:'b'.repeat(64)}},v8={...v7,engineContractVersion:8},old=encodeV5Header(h,v7,2);assert.deepEqual(decodeV5Header(encodeV5Header(h,v8,2),h.id).engineBinding,v8);assert(!sameEngineBinding(v7,v8));assert.deepEqual(encodeV5Header(h,v7,2),old);assert.throws(()=>encodeV5Header(h,v8),code('PAIR_RECEIPT_SCHEMA_UNSUPPORTED'))})

test('host-native v8 binding accepts future safe provider ID without widening historical fixture bindings',()=>{
 const binding={...owner(),engineContractVersion:8,routeRef:{provider:'future-native-provider',model:'model-a',wireApi:'host-native',revision:'a'.repeat(64)}}
 assert.deepEqual(parseEngineBinding(binding),binding)
 assert.throws(()=>parseEngineBinding({...binding,engineContractVersion:7}),code('PAIR_SESSION_ROUTE_REF_INVALID'))
 assert.throws(()=>parseEngineBinding({...binding,routeRef:{...binding.routeRef,wireApi:'openai-completions'}}),code('PAIR_SESSION_ROUTE_REF_INVALID'))
 assert.throws(()=>parseEngineBinding({...binding,routeRef:{...binding.routeRef,provider:'https://bad.invalid'}}),code('PAIR_SESSION_ROUTE_REF_INVALID'))
})
