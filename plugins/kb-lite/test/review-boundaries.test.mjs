import test from 'node:test'
import assert from 'node:assert/strict'
import {mkdtemp,cp,rename,realpath,rm,readdir} from 'node:fs/promises'
import {join} from 'node:path'
import {tmpdir} from 'node:os'
import {fileURLToPath} from 'node:url'
import {createOwner} from '../host/bridge.mjs'
const lab=fileURLToPath(new URL('../',import.meta.url)),fixture=join(lab,'test/fixtures/demo')
const python=process.env.PAIR_KC_PYTHON||join(lab,'.lab/py',process.platform==='win32'?'Scripts/python.exe':'bin/python')
const upstream=process.env.PAIR_KC_UPSTREAM||join(lab,'.lab/deps/kc')
const s=Object.freeze({principal:'fixture-owner',project:'project-one',session:'session-one'})
const zero={grants:0,outstanding:0,children:0}
const deferred=()=>{let resolve;return {p:new Promise(r=>{resolve=r}),done:()=>resolve()}}
async function stage(t){
  const tmp=await realpath(await mkdtemp(join(tmpdir(),'kc-life-'))),root=join(tmp,'chosen'),jobs=join(tmp,'jobs')
  await cp(fixture,root,{recursive:true});await (await import('node:fs/promises')).mkdir(jobs)
  const owner=resolver=>createOwner({python,upstream,tempRoot:jobs,catalog:[{id:'chosen',label:'Demo',root,principals:[s.principal],projects:[s.project]}],resolveScope:resolver})
  t.after(()=>rm(tmp,{recursive:true,force:true}))
  return {tmp,root,jobs,owner}
}
test('disposing during host authorization denies selection; an interrupted catalog does not return items',async t=>{
  const {owner}=await stage(t)
  for(const operation of ['select','list']){
    const started=deferred(),wait=deferred(),p=new AbortController(),peer={signal:p.signal}
    const o=owner(async()=>{started.done();await wait.p;return s})
    const pending=operation==='select'?o.select(peer,'chosen'):o.list(peer)
    const denied=assert.rejects(pending,{code:'SCOPE_REVOKED'});await started.p
    if(operation==='select')await o.close();else p.abort()
    await denied;wait.done();await o.close();assert.deepEqual(o.diagnostics(),zero)
  }
})
test('explicit close selection wins over an outstanding earlier choice in the same session',async t=>{
  const {owner}=await stage(t);const peer={},started=deferred(),wait=deferred();let n=0
  const o=owner(async()=>{if(++n===2){started.done();await wait.p}return s})
  try{
    const denied=assert.rejects(o.select(peer,'chosen'),{code:'SCOPE_REVOKED'});await started.p
    await o.revoke(peer);wait.done();await denied
    assert.deepEqual(o.diagnostics(),zero)
  }finally{wait.done();await o.close()}
})
test('a relocated selected vault or replaced wiki subtree requires a fresh selection',async t=>{
  const {owner,tmp,root,jobs}=await stage(t),peer={},o=owner(()=>s)
  try{
    await o.select(peer,'chosen')
    await rename(root,join(tmp,'previous'));await cp(fixture,root,{recursive:true})
    await assert.rejects(o.graph(peer),{code:'VAULT_CHANGED'})
    assert.deepEqual(o.diagnostics(),zero)
    await o.select(peer,'chosen')
    await rename(join(root,'wiki'),join(root,'prior-wiki'))
    await cp(join(fixture,'wiki'),join(root,'wiki'),{recursive:true})
    await assert.rejects(o.request(peer,{jsonrpc:'2.0',id:1,method:'tools/list'}),{code:'VAULT_CHANGED'})
    assert.deepEqual(o.diagnostics(),zero);assert.deepEqual(await readdir(jobs),[])
  }finally{await o.close()}
})
test('a fifth simultaneous read is rejected before asynchronous authorization; slots release on all paths',async t=>{
  const {owner,jobs}=await stage(t),peer={},started=deferred(),gate=deferred();let block=false,waiting=0
  const o=owner(async()=>{if(block){if(++waiting===4)started.done();await gate.p}return s})
  try{
    await o.select(peer,'chosen');block=true
    const calls=Array.from({length:8},()=>o.request(peer,{jsonrpc:'2.0',id:1,method:'tools/list'}))
    const complete=Promise.allSettled(calls);await started.p
    assert.equal(o.diagnostics().outstanding,4);assert.equal(waiting,4)
    block=false;gate.done();const results=await complete
    assert.equal(results.filter(x=>x.status==='fulfilled').length,4)
    assert.equal(results.filter(x=>x.status==='rejected'&&x.reason.code==='KC_BUSY').length,4)
    assert.deepEqual(await readdir(jobs),[]);await o.revoke(peer);assert.deepEqual(o.diagnostics(),zero)
  }finally{gate.done();await o.close()}
})
test('server-delivered static graph has its own early offline policy and nonce-bearing upstream scripts',async t=>{
  const {owner}=await stage(t),peer={},o=owner(()=>s)
  try{
    await o.select(peer,'chosen');const {html}=await o.graph(peer)
    const head=html.indexOf('<head>'),policy=html.indexOf('http-equiv="Content-Security-Policy"')
    assert.ok(policy>head && policy<html.indexOf('<script'))
    const nonce=html.match(/script-src 'nonce-([a-f0-9]+)'/)?.[1];assert.ok(nonce?.length===48)
    for(const tag of html.matchAll(/<script\b([^>]*)>/gi))assert.match(tag[1],new RegExp('nonce="'+nonce+'"'))
    assert.match(html,/connect-src 'none'/)
    const result=await o.request(peer,{jsonrpc:'2.0',id:42,method:'tools/list'})
    for(const tool of result.result.tools){assert.match(tool.description,/scoped read-only/);if(tool.inputSchema?.properties?.include_raw)assert.equal(tool.inputSchema.properties.include_raw.const,false)}
  }finally{await o.close()}
})

test('a read begun before an explicit choice cannot borrow a newer grant',async t=>{
  const {owner}=await stage(t),peer={},started=deferred(),gate=deferred();let reads=0
  const o=owner(async()=>{if(++reads===1){started.done();await gate.p}return s})
  try{
    const denied=assert.rejects(o.request(peer,{jsonrpc:'2.0',id:1,method:'tools/list'}),{code:'VAULT_NOT_SELECTED'})
    await started.p;await o.select(peer,'chosen');gate.done();await denied
    assert.equal(o.diagnostics().grants,1)
  }finally{gate.done();await o.close()}
})
