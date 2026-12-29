import assert from 'node:assert/strict'
import { createHash } from 'node:crypto'
import { chmod, mkdir, mkdtemp, realpath, rm, symlink, writeFile } from 'node:fs/promises'
import { createServer, get as rawGet } from 'node:http'
import { once } from 'node:events'
import { createRequire } from 'node:module'
import { tmpdir } from 'node:os'
import { join, resolve } from 'node:path'
import { pathToFileURL } from 'node:url'
import { test } from 'node:test'
import * as standard from '../packages/pair-kb-standard/cordis.mjs'

import { createOwnedStandardDocumentsHttp } from '../packages/pair-kb-standard/standard-documents.mjs'
const nativeRoot = process.env.PAIRKB_TEST_NATIVE_ROOT
const api = '/api/pair-knowledge/project-workbench'
const frame = '/pair/knowledge-native/index.html'
const manifest = '/pair/wiki-native/workspace.json'
const script = '/pair/knowledge-native/assets/index-reviewed.js'
const frameInput = '/pair/knowledge-native/assets/aborted.js'
const pdfWorker = '/pair/knowledge-native/assets/pdf.worker.min-QA_12345.js'
const pdfDecoder = '/pair/knowledge-native/pdfjs/wasm/jbig2.wasm'
const frameHeaders = { 'sec-fetch-dest': 'iframe', 'sec-fetch-site': 'same-origin' }
const owner = { principal: { kind: 'owner' }, signal: new AbortController().signal }
const guest = { principal: { kind: 'anonymous' }, signal: new AbortController().signal }
const peers = { owner, guest }
const digest = data => createHash('sha256').update(data).digest('hex')

async function fixture(t) {
  const root = await mkdtemp(join(await realpath(tmpdir()), 'pairkb-standard-cordis-test-'))
  t.after(()=>rm(root,{recursive:true,force:true}))
  const app = join(root,'QA Standard.app')
  const rows = {
    [frame]:'<!doctype html><script type="module" src="/pair/knowledge-native/assets/index-reviewed.js"></script>',
    [manifest]:'{"entry":"assets/wiki.js"}',
    [script]:'export const fixture = true;',
    [frameInput]:'export const retired = true;',
    [pdfWorker]:'self.onmessage=()=>{};',
    [pdfDecoder]:Buffer.of(0,97,115,109,1,0,0,0),
  }
  const data = new Map()
  const paths = {}
  for (const [path, value] of Object.entries(rows)) {
    const full = join(app,'Contents/Resources/PAIRNEW/dist/workbench',path.slice(1))
    await mkdir(resolve(full,'..'), { recursive:true, mode:0o700 })
    await writeFile(full, value, { mode:0o444, flag:'wx' })
    data.set(path,digest(value))
    paths[path]=full
  }
  return { composition:{kind:'reviewed-standard-091-production', app, workspace:data}, rows, paths }
}

async function startHarness(t) {
  if (nativeRoot) {
    const req = createRequire(join(resolve(nativeRoot),'package.json'))
    const webReq = createRequire(req.resolve('@deepseek-ai/dsh-web-app/package.json'))
    assert.equal(req('@deepseek-ai/cordis/package.json').version,'4.2.0-alpha.4')
    assert.equal(webReq('@deepseek-ai/dsh-host-webserver/package.json').version,'0.3.0-alpha.1')
    const [{Context}, web] = await Promise.all([
      import(pathToFileURL(req.resolve('@deepseek-ai/cordis'))),
      import(pathToFileURL(webReq.resolve('@deepseek-ai/dsh-host-webserver'))),
    ])
    const WebServer=web.WebServer??web.default
    assert.equal(typeof WebServer,'function')
    const ctx = new Context()
    t.after(()=>ctx.fiber.dispose())
    ctx.on('webserver/authorize', request => {
      const peer = peers[request.headers['x-qa-peer']]
      return peer ? { kind:'allow', peer } : { kind:'deny', status:401 }
    })
    await ctx.plugin(WebServer,{host:'127.0.0.1',port:0,compression:'none'}).await()
    let fiber
    return {ctx, origin:ctx.get('webServer').getOrigin(),
      mount:async()=>{fiber=ctx.plugin(standard);await fiber.await()},
      unmount:async()=>{await fiber?.dispose()}}
  }

  const rows=new Map(), services=new Map(), cleanup=[]
  const server = createServer((req,res)=>{
    const pathname = new URL(req.url,origin).pathname
    const route = [...rows.values()].filter(({path})=>pathname===path||pathname.startsWith(path+'/'))
      .sort((a,b)=>b.path.length-a.path.length)[0]
    if (!route) return res.writeHead(404).end()
    const peer=peers[req.headers['x-qa-peer']]
    if (!peer && route.auth==='required') return res.writeHead(401).end()
    void Promise.resolve(route.handler(req,res,peer)).catch(()=>res.writeHead(500).end())
  })
  server.listen(0,'127.0.0.1'); await once(server,'listening')
  const origin='http://127.0.0.1:'+server.address().port
  const ctx={
    get:k=>services.get(k),
    provide:(k,v)=>{services.set(k,v)},
    get pairKbStandardOwned(){return services.get('pairKbStandardOwned')},
    logger:{warn:()=>{}},
    effect(run){return Promise.resolve(run()).then(x=>{cleanup.push(x);return x})},
    webServer:{
      getOrigin:()=>origin,
      register(row){
        assert.equal(row.auth,'required')
        assert.equal(rows.has(row.path),false)
        rows.set(row.path,row);return ()=>rows.delete(row.path)
      },
    },
  }
  const halt=async()=>{for(const stop of cleanup.splice(0).reverse())await stop()}
  t.after(async()=>{await halt();await new Promise(done=>server.close(done))})
  return {ctx,origin,mount:()=>standard.apply(ctx),unmount:halt}
}
function client(origin) {
  return (path, { peer='owner', headers, ...rest } = {}) => fetch(origin+path,{
    ...rest, headers:{ ...(peer && {'x-qa-peer':peer}), ...headers },
  })
}
const post = origin => ({
  method:'POST',
  headers:{origin,'content-type':'application/json','x-pair-knowledge':'1'},
  body:'{"projectId":"local","libraryId":"fixture"}',
})

test('one owner-only registration preserves scoped Standard reader and static workbench', async t=>{
  const input=await fixture(t)
  const fixtureHost=await startHarness(t)
  const {ctx,origin}=fixtureHost
  const get=client(origin)
  const host=new AbortController(), lifetime=new AbortController()
  let starts=0, stops=0, calls=0, current=true
  const catalog={mode:'live',projects:[{id:'local',name:'Fixture',libraries:[{id:'fixture',name:'Synthetic KB'}]}]}
  const documents = createOwnedStandardDocumentsHttp({
    catalog:async()=>{calls++;return catalog},
    documents:async(body,signal)=>{calls++;signal.throwIfAborted();assert.equal(body.libraryId,'fixture');return {documents:[]}},
    select:assert.fail, inspect:assert.fail, original:assert.fail, versions:assert.fail,
  },lifetime.signal)
  await fixtureHost.mount()
  assert.equal((await get(api+'/catalog')).status,404)
  await fixtureHost.unmount()
  standard.provideOwnedStandard091(ctx,{
    composition:input.composition,hostLifetime:host.signal,
    startOwned:async signal=>{
      signal.throwIfAborted(); starts++
      return {kind:'standard-091-owned',documents,lifetime:lifetime.signal,current:()=>current,close:async()=>{stops++}}
    },
  })
  // A mutable caller Map does not modify the admitted byte map.
  input.composition.workspace.set(script,'0'.repeat(64))
  assert.equal(Object.keys(ctx.get('pairKbStandardOwned')).length,0)
  await fixtureHost.mount()
  try {
    assert.equal(starts,1)
    assert.equal((await get(api+'/catalog',{peer:null})).status,401)
    assert.equal((await get(api+'/catalog',{peer:'guest'})).status,403)
    assert.equal((await get(api+'/catalog',{headers:{origin:'http://127.0.0.1:1'}})).status,403)
    const wrongHost=await new Promise((ok,fail)=>{
      rawGet(origin+api+'/catalog',{headers:{host:'127.0.0.1:1','x-qa-peer':'owner'}},res=>{
        res.resume();ok(res.statusCode)
      }).once('error',fail)
    })
    assert.equal(wrongHost,403)
    assert.equal((await get(api+'/uploadPdf',post(origin))).status,404)
    assert.equal((await get(api+'/create',post(origin))).status,404)
    assert.equal((await get(api+'/wikigraph',post(origin))).status,404)
    assert.equal((await get(api+'/documents')).status,405)
    assert.equal((await get(api+'/documents',{...post(origin),headers:{'content-type':'application/json'}})).status,403)
    assert.equal(calls,0)
    assert.deepEqual(await (await get(api+'/catalog')).json(),catalog)
    assert.deepEqual(await (await get(api+'/documents',post(origin))).json(),{documents:[]})
    assert.equal(calls,2)
    const blocked=await get(frame)
    assert.equal(blocked.status,403)
    const served=await get(frame,{headers:frameHeaders})
    assert.equal(served.status,200)
    assert.match(served.headers.get('content-security-policy'),/connect-src 'none'/)
    assert.equal(served.headers.get('cache-control'),'no-store')
    assert.equal(await served.text(),input.rows[frame])
    const js=await get(script)
    assert.equal(js.headers.get('content-security-policy'),null)
    assert.equal(await js.text(),input.rows[script])
    assert.equal((await get(pdfWorker,{peer:null})).status,401)
    const worker=await get(pdfWorker)
    assert.equal(worker.status,200)
    const onlyDecoders=origin+'/pair/knowledge-native/pdfjs/wasm/'
    assert.equal(worker.headers.get('content-security-policy'),
      "default-src 'none'; script-src 'wasm-unsafe-eval' "+onlyDecoders+'; connect-src '+onlyDecoders)
    assert.equal(await worker.text(),input.rows[pdfWorker])
    const decoder=await get(pdfDecoder)
    assert.equal(decoder.headers.get('content-type'),'application/wasm')
    assert.deepEqual(Buffer.from(await decoder.arrayBuffer()),input.rows[pdfDecoder])
    await chmod(input.paths[pdfWorker],0o644)
    await writeFile(input.paths[pdfWorker],'export const wrong = true;')
    await chmod(input.paths[pdfWorker],0o444)
    assert.equal((await get(pdfWorker)).status,404)
    assert.equal((await get('/pair/knowledge-native/pdfjs/wasm/not-reviewed.wasm')).status,404)
    assert.equal(await (await get(manifest)).text(),input.rows[manifest])
    assert.equal((await get('/pair/wiki-native/unknown.js')).status,404)
    await chmod(input.paths[script],0o644)
    await writeFile(input.paths[script],'export const fixture = evil;')
    await chmod(input.paths[script],0o444)
    assert.equal((await get(script)).status,404)
    await rm(input.paths[frameInput]); await symlink(input.paths[frame],input.paths[frameInput])
    assert.equal((await get(frameInput)).status,404)
    current=false
    assert.equal((await get(api+'/catalog')).status,503)
    assert.equal(calls,2)
    assert.equal(stops,0)
    lifetime.abort()
    await fixtureHost.unmount()
    assert.equal((await get(api+'/catalog')).status,404)
    assert.equal(stops,1)
  } finally {
    host.abort()
    await fixtureHost.unmount()
  }
})

test('an admitted empty synthetic owner never looks like an existing or write-capable library', async t=>{
  const input=await fixture(t)
  const {ctx,origin,mount,unmount}=await startHarness(t)
  const get=client(origin), host=new AbortController(), lifetime=new AbortController()
  let stops=0,checks=0,empty=true
  assert.throws(()=>standard.provideOwnedStandard091(ctx,{
    composition:{...input.composition,kind:'standard-091-smoke'},hostLifetime:host.signal,
    startOwned:()=>assert.fail('no verified input, must not start'),
  }), {message:'PAIRKB_STANDARD_ATTACHMENT_INVALID'})
  standard.provideOwnedStandard091(ctx,{
    composition:input.composition,hostLifetime:host.signal,
    startOwned:async signal=>{
      signal.throwIfAborted()
      return {kind:'standard-091-owned',documents:null,lifetime:lifetime.signal,current:()=>true,
        verifyEmptyCatalog:async signal=>{signal.throwIfAborted();checks++;return empty},close:async()=>{stops++}}
    },
  })
  await mount()
  assert.equal((await get(api+'/catalog',{peer:null})).status,401)
  assert.equal(checks,0)
  assert.deepEqual(await (await get(api+'/catalog')).json(),{mode:'unconfigured',projects:[]})
  assert.equal(checks,1)
  empty=false
  assert.equal((await get(api+'/catalog')).status,503)
  assert.equal((await get(api+'/select',post(origin))).status,503)
  assert.equal((await get(api+'/create',post(origin))).status,404)
  host.abort()
  await unmount()
  assert.equal(stops,1)
})

test('staged native ownership cannot be cloned, moved to another row, or replayed after withdrawal', async t=>{
  const {composition}=await fixture(t), ownerLifetime=new AbortController()
  const environment={get:()=>undefined,getFrom:()=>undefined}
  const row={id:'pair-kb-standard',name:'@pair/kb-standard'}
  const stage=standard.stageOwnedStandard091Profile(environment,{
    composition,hostLifetime:ownerLifetime.signal,startOwned:()=>assert.fail('owner must not start'),
  })
  const apply=(snapshot,options)=>standard.apply({
    fiber:{entry:{options}}, get:name=>name==='launchEnvironment'?snapshot:undefined,
    effect:()=>assert.fail('a rejected identity must not add an effect'),
  })
  const invalid={message:'PAIRKB_STANDARD_ATTACHMENT_INVALID'}
  assert.equal(await apply({...environment}, row),undefined)
  await assert.rejects(apply(environment, {...row,id:'another-row'}),invalid)
  ownerLifetime.abort()
  assert.equal(await apply(environment,row),undefined)
  stage.withdraw()
  assert.equal(stage.active(),false)
  assert.throws(()=>standard.stageOwnedStandard091Profile(environment,{
    composition,hostLifetime:new AbortController().signal,startOwned:()=>assert.fail('replay'),
  }),invalid)
})
