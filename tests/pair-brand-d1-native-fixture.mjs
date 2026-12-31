/** Explicit component fixture on the reviewed RC1 SDK; no host process/profile/model. */
import assert from 'node:assert/strict'
import { readFileSync, realpathSync } from 'node:fs'
import { join } from 'node:path'
import { createRequire } from 'node:module'
import { createHash } from 'node:crypto'
import { pathToFileURL, fileURLToPath } from 'node:url'
import { runInNewContext } from 'node:vm'
const root=fileURLToPath(new URL('../',import.meta.url))
const [upstreamArg,compiledArg]=process.argv.slice(2)
assert(upstreamArg&&compiledArg,'Provide reviewed compiled RC1 SDK and separately built brand package directory')
assert.equal(process.versions.node,'24.22.3')
const upstream=realpathSync(upstreamArg),brandRoot=realpathSync(compiledArg)
const digest=path=>createHash('sha256').update(readFileSync(path)).digest('hex')
const origin=JSON.parse(readFileSync(join(upstream,'.pair-upstream-origin.json'),'utf8'))
const expected=JSON.parse(readFileSync(join(root,'vendor/dsh-origin.json'),'utf8'))
assert.equal(origin.commit,expected.commit);assert.equal(origin.tree,expected.tree)
assert.equal(digest(join(upstream,'pnpm-lock.yaml')),origin.lock)
const req=createRequire(join(upstream,'packages/core/system-prompt/package.json'))
const imported=path=>import(pathToFileURL(path).href)
const {Context}=await imported(req.resolve('@deepseek-ai/cordis'))
const {default:SystemPrompt,renderPrompt}=await imported(join(upstream,'packages/core/system-prompt/lib/index.js'))
const {default:SessionProjectionRegistry}=await imported(join(upstream,'packages/session/session-projection/lib/index.js'))
const {MemorySessionDataService,createUnpublishedSession}=await imported(join(upstream,'packages/test-support/agent-loop-testkit/lib/index.js'))
const {SessionId}=await imported(join(upstream,'packages/core/session/lib/index.js'))
const brand=await imported(join(brandRoot,'lib/index.js'))
const manifest=JSON.parse(readFileSync(join(brandRoot,'package.json'),'utf8'))
assert.equal(manifest.name,'@pair/brand');assert.equal(brand.name,'pair-brand')
const ctx=new Context()
try {
  await ctx.plugin(MemorySessionDataService)
  await ctx.plugin(SessionProjectionRegistry)
  await ctx.plugin(SystemPrompt)
  const old=await createUnpublishedSession(ctx,{id:SessionId('synthetic-existing-v4')})
  old.append('turn/start',{turn:1});old.append('step/start',{turn:1,step:1})
  const prior=(await ctx.systemPrompt.assemble({session:old})).systemUpdates(false)
  for(const {message,intent} of prior)old.append('system/message',{turn:1,step:1,message},intent)
  const finalOldSeq=old.seq
  const snapshot=()=>JSON.stringify(Array.from({length:finalOldSeq},(_,i)=>old.eventAt(i)))
  const priorSnapshot=snapshot()
  assert(priorSnapshot.includes('DeepSeek Harness'))
  assert(!priorSnapshot.includes('pair:product-identity'))
  const handle=await ctx.plugin(brand)
  const prompt=await ctx.systemPrompt.assemble()
  const text=renderPrompt(prompt)
  assert(text.includes('You are an AI agent powered by DeepSeek Harness.'))
  assert(text.includes('You are assisting the user through PAIR.'))
  assert(text.includes('current host is based on DeepSeek Harness (DSH) and Cordis'))
  assert.equal(prompt.sections.filter(s=>s.name==='pair:product-identity').length,1)
  const delta=(await ctx.systemPrompt.assemble({session:old})).systemUpdates(false)
  assert.equal(delta.length,1)
  assert.deepEqual(delta[0].message.source.sections.map(x=>x.name),['pair:product-identity'])
  for(const {message,intent} of delta)old.append('system/message',{turn:1,step:1,message},intent)
  assert.equal(snapshot(),priorSnapshot,'previous admitted V4 log must remain unchanged')
  assert.equal((await ctx.systemPrompt.assemble({session:old})).systemUpdates(false).length,0,'idempotent registration')
  await handle.dispose()
  assert(!renderPrompt(await ctx.systemPrompt.assemble()).includes('You are assisting the user through PAIR.'))
  assert(renderPrompt(await ctx.systemPrompt.assemble()).includes('DeepSeek Harness.'))
  assert.equal(snapshot(),priorSnapshot,'unloading PAIR must also preserve history')
  const retirement=(await ctx.systemPrompt.assemble({session:old})).systemUpdates(false)
  assert(retirement.flatMap(x=>x.message.content).some(x=>x.type==='text'&&x.text.includes('earlier PAIR product guidance no longer applies')))

  // Same compiled host entry, synthetic local Web service. No socket/listener.
  let route,transform
  const fake={inject(names,cb){if(names.join(',')==='webServer')cb(fake)},effect(cb){cb()},webServer:{register(spec){route=spec;return ()=>{}},tapIndex(fn){transform=fn;return ()=>{}}}}
  brand.apply(fake)
  const html=transform('<!doctype html><html><head><title>Stock</title></head><body><div id="root"></div></body></html>')
  assert(html.includes('<title>PAIR · Agent Workspace</title>'))
  assert(html.includes('data-dsh-boot-brand-favicon="@deepseek-ai/dsh-pair-brand"'))
  let status,body
  route.handler({url:'/pair/manifest.webmanifest',method:'GET',headers:{}},{writeHead(n){status=n},end(bytes){body=bytes}})
  assert.equal(status,200);assert.equal(JSON.parse(body).name,'PAIR · Agent Workspace')
  const registrations=[]
  runInNewContext(readFileSync(join(brandRoot,'lib/client.js'),'utf8'),{window:{__ModuleLoader__:{load:x=>registrations.push(x)}}},{timeout:2000})
  assert.deepEqual(registrations.map(x=>x.id),['@pair/brand'])
  console.log(JSON.stringify({kind:'compiled-brand-and-native-in-memory-system-prompt-fixture',node:process.versions.node,sourceOrigin:origin.commit,checks:['compiled-stable-host-and-client-id','native-stock-and-pair-prompt-sections','prospective-old-v4-admission','original-log-byte-preserved','idempotent-next-admission','plugin-removal-native-retirement','boot-title-and-legacy-marker','native-manifest-asset'],liveProfile:false,modelCalls:0}))
} finally { await ctx.fiber.dispose() }
