import assert from 'node:assert/strict'
import {EventEmitter} from 'node:events'
import {resolve} from 'node:path'
import {pathToFileURL} from 'node:url'
import {test} from 'node:test'
import {createOwnedStandardDocumentsHttp} from '../packages/pair-kb-standard/standard-documents.mjs'

const origin = 'http://127.0.0.1:49200'
const prefix = '/api/pair-knowledge/project-workbench/'
const names = ['select','documents','inspect','original','versions']
const good = {projectId:'local',libraryId:'one'}
const headers = {origin,'x-pair-knowledge':'1','content-type':'application/json; charset=utf-8'}
class Response extends EventEmitter {
  writeHead(status,headers) { this.status = status; this.headers = headers; this.headersSent = true; return this }
  end(body) { this.result = body === undefined ? undefined : JSON.parse(body); this.writableEnded = true }
}
const ops = (calls,override = {}) => Object.freeze({
  catalog() { calls.push('catalog'); return {projects:[{id:'local',libraries:[{id:'one'}]}]} },
  ...Object.fromEntries(names.map(name => [name,(body,signal) => {
    signal.throwIfAborted()
    calls.push(name)
    if (body.libraryId !== 'one' || body.projectId !== 'local') throw Error('KNOWLEDGE_RETRIEVE_SCOPE_DENIED')
    if (name === 'inspect' && body.stale === true) throw Error('PAIRKB_DOCUMENT_SELECTION_EXPIRED')
    if (body.generic === true) throw Error('not public')
    return {action:name,libraryId:body.libraryId}
  }])), ...override,
})
async function request(router, {action,url=prefix+action, method=action==='catalog'?'GET':'POST',
  body = JSON.stringify(good), fields = headers} = {}, response = new Response()) {
  let read = 0
  const handled = await router.handle({url,method,headers:fields,
    async *[Symbol.asyncIterator]() { read++; yield body }},response,origin)
  return {handled,read,status:response.status,result:response.result,
    headers:response.headers,closedListeners:response.listenerCount('close')}
}

test('one owner-gated adapter exposes only 600c catalog and five document reads',async()=>{
  const calls = [], lifetime = new AbortController()
  const owned = createOwnedStandardDocumentsHttp(ops(calls),lifetime.signal)
  assert.ok(Object.isFrozen(owned))
  assert.throws(()=>createOwnedStandardDocumentsHttp({...ops(calls),create:assert.fail},lifetime.signal),
    /KNOWLEDGE_RETRIEVE_SCOPE_DENIED/)
  const catalog = await request(owned,{action:'catalog',fields:{}})
  assert.equal(catalog.status,200); assert.equal(catalog.read,0)
  assert.deepEqual(catalog.result.projects[0].libraries,[{id:'one'}])
  for (const action of names) {
    const received = await request(owned,{action})
    assert.equal(received.status,200)
    assert.deepEqual(received.result,{action,libraryId:'one'})
    assert.equal(received.closedListeners,0)
  }
  const denied = await request(owned,{action:'original',body:JSON.stringify({...good,libraryId:'another'})})
  assert.equal(denied.status,403); assert.equal(denied.result.error,'KNOWLEDGE_RETRIEVE_SCOPE_DENIED')
  assert.deepEqual(calls,['catalog',...names,'original'])
})

test('method, input framing and same origin never broaden selector scope',async()=>{
  const calls = [], owned = createOwnedStandardDocumentsHttp(ops(calls),new AbortController().signal)
  for (const [options,status] of [
    [{action:'create'},405],[{action:'uploadPdf'},405],[{action:'search'},405],[{action:'pairkb-wiki-folders'},405],
    [{action:'versionOriginal'},405],[{action:'select',method:'GET'},405],[{action:'catalog?x=1',method:'GET'},405],
    [{action:'documents',fields:{...headers,origin:'https://unrelated.invalid'}},403],
    [{action:'documents',fields:{...headers,'sec-fetch-site':'cross-site'}},403],
    [{action:'documents',fields:{...headers,'x-pair-knowledge':'0'}},403],
    [{action:'documents',fields:{...headers,'content-type':'text/plain'}},415],
    [{action:'documents',fields:{...headers,'content-length':4097}},413],
  ]) {
    const response = await request(owned,options)
    assert.equal(response.status,status); assert.equal(response.read,0)
  }
  assert.equal((await request(owned,{url:'/api/pair-knowledge/state'})).handled,false)
  assert.equal((await request(owned,{action:'documents',body:'[]'})).status,400)
  assert.equal((await request(owned,{action:'documents',body:' '.repeat(4097)})).status,413)
  assert.deepEqual(calls,[])
})

test('owner and connection retirement discard in-flight bodies and results',async()=>{
  for(const abortOwner of [true,false]){
    const lifetime = new AbortController(), response = new Response()
    let observed
    const adapter = createOwnedStandardDocumentsHttp(ops([],{
      original:async (_body,signal)=>{
        observed=signal
        if(abortOwner) lifetime.abort()
        else response.emit('close')
        return {original:'must not be written'}
      },
    }),lifetime.signal)
    const output = await request(adapter,{action:'original'},response)
    assert.equal(output.handled,true); assert.equal(output.status,undefined); assert.equal(output.result,undefined)
    assert.equal(observed.aborted,true); assert.equal(output.closedListeners,0)
    if(abortOwner) assert.equal((await request(adapter,{action:'catalog'})).status,503)
  }
})

const reference = process.env.PAIRKB_TEST_REFERENCE_HTTP
test('matching six successful reads and representative rejections against exact 600c adapter',
  {skip:!reference}, async()=>{
    const { KnowledgeHttp } = await import(pathToFileURL(resolve(reference)).href)
    const make = ops([])
    const next = createOwnedStandardDocumentsHttp(make,new AbortController().signal)
    const old = new KnowledgeHttp(undefined,undefined,Object.freeze({standardDocumentsOnly:true,...make}))
    for (const q of [
      {action:'catalog',fields:{}}, ...names.map(action=>({action})),
      {action:'select',body:'{"libraryId":"another"}'},
      {action:'original',body:JSON.stringify({...good,generic:true})},
      {action:'inspect',body:JSON.stringify({...good,stale:true})},
      {action:'documents',body:'[]'}, {action:'documents',body:' '.repeat(4097)},
      {action:'documents',fields:{...headers,'content-type':'text/plain'}},
      {action:'documents',fields:{...headers,'x-pair-knowledge':'0'}},
      {action:'pairkb-wiki-folders'}, {action:'uploadPdf'}, {action:'deleteDocument'}, {action:'create'},
    ]) assert.deepEqual(await request(next,q),await request(old,q),q.action)
  })
