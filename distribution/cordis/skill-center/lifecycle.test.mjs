// Unit-level failure/race coverage, using only in-memory native MCP status
// doubles. See smoke.mjs for a real signed-stock-DSH provider/transport.
import assert from 'node:assert/strict'
import test from 'node:test'
import { readFile,mkdtemp,writeFile } from 'node:fs/promises'
import { resolve,join } from 'node:path'
import { tmpdir } from 'node:os'
import { pathToFileURL } from 'node:url'
const built=process.env.PAIR_SKILL_CENTER_BUILT
if(!built)throw Error('Set PAIR_SKILL_CENTER_BUILT to the freshly compiled native skill-center directory')
const {PairSkillCenter}=await import(pathToFileURL(resolve(built,'lib/index.js')))
const proto=PairSkillCenter.prototype
function deferred(){let resolve,reject;const promise=new Promise((ok,no)=>{resolve=ok;reject=no});return {promise,resolve,reject}}
const id='filesystem-mcp',record={id,enabled:true,item:{type:'mcp'},connector:{transport:'streamable-http',url:'http://127.0.0.1:60123/unused',headerName:'Authorization'}}
function state(mount){return {ctx:{logger:()=>({warn:()=>{}})},queue:Promise.resolve(),stateProblem:undefined,stopping:false,config:{mcpToolCallTimeoutMs:1000,maxResultBytes:65536},
 connections:new Map(),connectionStates:new Map(),connectorGenerations:new Map(),failures:new Map(),connectorHost:{validate:input=>input,mount},
 activateConnector:proto.activateConnector,stopConnector:proto.stopConnector,isStopping:proto.isStopping,action:proto.action}}
const report=n=>({state:'connected',toolCount:n,connectedAt:13})
const flush=()=>new Promise(r=>setImmediate(r))
test('slow initial negotiation, cancellation + replacement: neither an outdated success nor failure overwrites B',async()=>{
 for(const fail of [false,true]){
  const waits=[deferred(),deferred()];let idx=0,observed
  const w=state(()=>({ready:waits[idx++].promise,dispose:async()=>({closeConfirmed:true})}))
  const a=w.activateConnector(record);await flush();assert.equal(w.connectionStates.get(id).state,'connecting')
  const b=w.activateConnector(record,true);await flush();waits[1].resolve({onChange:fn=>{observed=fn},current:()=>report(14)});await b
  if(fail)waits[0].reject(Error('cancelled old'));else waits[0].resolve({onChange:()=>assert.fail('stale subscription'),current:()=>report(0)})
  await a;assert.equal(w.connectionStates.get(id).toolCount,14);assert.equal(w.failures.size,0)
  await w.stopConnector(id);observed(report(999));assert.equal(w.connectionStates.has(id),false)
 }
})
test('unconfirmed closure or cleanup error blocks a replacement before new state is written',async()=>{
 for(const closure of [{closeConfirmed:false},{closeConfirmed:true,cleanupError:'synthetic cleanup not finished'}]){
  const w=state(()=>({ready:Promise.resolve({onChange:()=>{},current:()=>report(14)}),dispose:async()=>closure}))
  const temp=await mkdtemp(join(tmpdir(),'pair-mcp-store-'));w.statePath=join(temp,'state.json')
  const initial=JSON.stringify({schemaVersion:1,installations:[{id,item:undefined,version:'1.0.0',enabled:true,installedAt:'2026-12-28T00:00:00Z'}]})
  await writeFile(w.statePath,initial);await w.activateConnector(record);assert.equal(w.connectionStates.get(id).toolCount,14)
  await assert.rejects(w.action({action:'enable',id,enabled:false}),e=>e.problem==='shutdown-unconfirmed')
  assert.equal(w.stateProblem,'shutdown-unconfirmed');assert.equal((await readFile(w.statePath,'utf8')),initial)
  await assert.rejects(w.action({action:'enable',id,enabled:true}),e=>e.problem==='shutdown-unconfirmed')
 }
})
