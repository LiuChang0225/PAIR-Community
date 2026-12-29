// Integration-only proof: actual installed Cordis Loader / WebServer / Connection,
// isolated synthetic owner and delayed shared-provider fixture. No user profile,
// no OS policy, no Windows release qualification, no cloud or document mutation.
import test from 'node:test'
import assert from 'node:assert/strict'
import {createRequire} from 'node:module'
import {pathToFileURL} from 'node:url'
import {join,resolve} from 'node:path'
import {createHash,randomUUID} from 'node:crypto'
import {mkdir,mkdtemp,readFile,realpath,rm} from 'node:fs/promises'
import {tmpdir} from 'node:os'
import * as native from '../host/pair-native-plugin.mjs'
import {createSharedDocumentRuntime} from '../../document-processing/host/runtime-resolver.mjs'
import {verifyDocumentArtifact,documentArtifactManifestBytes} from '../../document-processing/host/artifact.mjs'
const prefix=process.env.PAIR_LITE_NATIVE_PREFIX,upstream=process.env.PAIR_KC_UPSTREAM
const fixture=prefix&&process.platform==='darwin'&&upstream
test('actual Loader shared row remains pending/loading until both protected routes mount; withdrawal and failed provider remain denied',{skip:!fixture,timeout:45000},async()=>{
 const cli=await realpath(prefix),product=resolve(cli,'../../..'),host=join(product,'upstream'),req=createRequire(join(cli,'package.json'))
 const {Context}=await import(pathToFileURL(req.resolve('@deepseek-ai/cordis')).href)
 assert.equal(req('@deepseek-ai/cordis/package.json').version,'4.3.0')
 const {Loader}=await import(pathToFileURL(join(host,'vendor/loader/lib/index.js')).href)
 const web=await import(pathToFileURL(req.resolve('@deepseek-ai/dsh-host-webserver')).href)
 const connection=await import(pathToFileURL(join(host,'packages/client/connection/lib/index.js')).href)
 const {resolvePrimaryRuntime}=await import(pathToFileURL(req.resolve('@deepseek-ai/dsh-tool-workspace-dependencies')).href)
 const runtime=createSharedDocumentRuntime({runtimeRoot:product,manifestSha256:createHash('sha256').update(await readFile(join(product,'native/document-processing/runtime-manifest.json'))).digest('hex'),resolvePrimaryRuntime})
 await runtime.resolveVerified()
 const ctx=new Context(),temp=await realpath(await mkdtemp(join(tmpdir(),'pair-native-shared-readiness-')))
 const config={personalMode:true,profileOwnerId:'local-profile-owner',dataRoot:join(temp,'data'),sharedDocumentRuntime:true,nativeModuleRoot:cli,upstream:await realpath(upstream),platformCapabilities:{wikiRead:true,rawRead:true,ingest:true,review:true},p1Capabilities:{context:true}}
 let permit
 try{
  await mkdir(config.dataRoot)
  const workspace={id:'synthetic-workspace',title:'Synthetic workspace',sessionIds:[]}
  ctx.provide('agents',{get(){}});ctx.provide('sessions',{get(){}})
  ctx.provide('workspaceRegistry',{get(id){return id===workspace.id?workspace:undefined},list:()=>[workspace],archivedSessionIds:[]})
  ctx.provide('tools',{})
  await ctx.plugin(web.WebServer??web.default,{host:'127.0.0.1',port:0,compression:'none'}).await()
  await ctx.plugin(connection).await()
  const owner=ctx.connection.createPeer({principal:{kind:'owner'},interactions:'answer'}),token=randomUUID()
  ctx.connection.authentication.register({authenticate(request){return request.headers.authorization==='Bearer '+token?owner:undefined}})
  const origin=ctx.webServer.getOrigin(),url=origin+'/api/pair-kc/v1/'
  async function read(path,withCredential=true){const r=await fetch(url+path,{headers:withCredential?{authorization:'Bearer '+token}:undefined});return {status:r.status,mime:r.headers.get('content-type'),body:await r.text()}}
  async function unavailable(){
   for(const route of ['authority/status','scope']){const r=await read(route);assert.deepEqual(r,{status:404,mime:'text/plain;charset=UTF-8',body:'not found'})}
   assert.equal((await read('authority/status',false)).status,401)
  }
  await ctx.plugin(Loader).await()
  ctx.loader.builtins['pair-kb-lite-readiness']=native
  // Exercise the actual checked-in product row's required dependencies via
  // the genuine Loader (not a replacement module or test-defined fiber).
  const yaml=await readFile(new URL('../../../apps/pair-web/profiles/40-kb-lite.patch.yml',import.meta.url),'utf8')
  const block=/^\s{6}inject:\n((?:\s{8}- [^\n]+\n)+)/m.exec(yaml)
  assert(block);const inject=[...block[1].matchAll(/^\s+- (\w+)$/gm)].map(x=>x[1])
  assert.deepEqual(inject,['pairDocumentRuntime','pairDocumentProcessing'])
  await ctx.loader.create({id:'pair-kb-lite',name:'cordis:pair-kb-lite-readiness',inject,config})
  const entry=ctx.loader.resolve('pair-kb-lite')
  assert.equal(entry.fiber.state,0);await unavailable()
  const delayed=new Promise(ok=>{permit=ok})
  const offProvider=ctx.provide('pairDocumentRuntime',{async resolveVerified(){await delayed;return runtime.resolveVerified()}})
  await ctx.loader.await();assert.equal(entry.fiber.state,0);await unavailable()
  // A delayed verification result leaves the root entry LOADING, not ACTIVE.
  const offProcessor=ctx.provide('pairDocumentProcessing',{verifyDocumentArtifact,documentArtifactManifestBytes})
  assert.equal(entry.fiber.state,1);await unavailable()
  permit();await entry.fiber.await();assert.equal(entry.fiber.state,2)
  const authority=await read('authority/status');assert.equal(authority.status,200);assert.equal(JSON.parse(authority.body).supported,true)
  const scope=await read('scope');assert.equal(scope.status,403);assert.equal(JSON.parse(scope.body).error,'SCOPE_REQUIRED')
  assert.equal((await read('scope',false)).status,401)
  await offProvider();await ctx.loader.await();assert.equal(entry.fiber.state,0);await unavailable()
  // Failed shared verification MUST be reported by that same root entry.
  const badProvider=ctx.provide('pairDocumentRuntime',{resolveVerified(){throw Error('SYNTHETIC_VERIFICATION_REFUSAL')}})
  await assert.rejects(entry.fiber.await(),/SYNTHETIC_VERIFICATION_REFUSAL/);assert.equal(entry.fiber.state,3);await unavailable()
  await badProvider();await offProcessor()
  // Collision cannot overwrite another route or leak only authority.
  await ctx.loader.remove('pair-kb-lite')
  const releaseBlocker=ctx.webServer.register({kind:'prefix',path:'/api/pair-kc/v1',auth:'required',handler:(_req,res)=>{res.writeHead(409);res.end('synthetic-route-owner')}})
  const offRuntime2=ctx.provide('pairDocumentRuntime',runtime)
  const offProcessor2=ctx.provide('pairDocumentProcessing',{verifyDocumentArtifact,documentArtifactManifestBytes})
  await ctx.loader.create({id:'pair-kb-lite',name:'cordis:pair-kb-lite-readiness',inject,config})
  const failed=ctx.loader.resolve('pair-kb-lite')
  await assert.rejects(failed.fiber.await(),/duplicate prefix route/);assert.equal(failed.fiber.state,3)
  assert.equal((await read('authority/status')).body,'synthetic-route-owner')
  assert.equal((await read('scope')).body,'synthetic-route-owner')
  releaseBlocker();await unavailable()
  await offRuntime2();await offProcessor2()
 }finally{permit?.();await ctx.fiber.dispose();await rm(temp,{recursive:true,force:true})}
})
