import test from 'node:test'
import assert from 'node:assert/strict'
import { createRequire } from 'node:module'
import { fileURLToPath, pathToFileURL } from 'node:url'
import { join } from 'node:path'
import * as plugin from '../host/cordis.mjs'
import { createOwner } from '../host/bridge.mjs'
const lab=fileURLToPath(new URL('../',import.meta.url))
test('real Cordis 4.3.0 + WebServer 0.4 RC1 mounts authenticated route; explicit selection, HTTP query/graph and unmount',{skip:!process.env.PAIR_KC_NATIVE_UPSTREAM},async t=>{
 const root=process.env.PAIR_KC_NATIVE_UPSTREAM
 const req=createRequire(join(root,'packages/host/webserver/package.json'))
 assert.equal(req('@deepseek-ai/cordis/package.json').version,'4.3.0')
 const fs=await import('node:fs/promises'),pkg=JSON.parse(await fs.readFile(join(root,'packages/host/webserver/package.json'),'utf8'));assert.equal(pkg.version,'0.4.0-rc.1')
 const {Context}=await import(pathToFileURL(req.resolve('@deepseek-ai/cordis')))
 const mod=await import(pathToFileURL(req.resolve('@deepseek-ai/dsh-host-webserver')))
 const ctx=new Context();t.after(()=>ctx.fiber.dispose())
 const lifetime=new AbortController(),peer=Object.freeze({id:'fixture-reader',signal:lifetime.signal})
 const {randomUUID}=await import('node:crypto'),fixtureToken=randomUUID();ctx.on('webserver/authorize',request=>request.headers['x-kc-fixture']===fixtureToken?{kind:'allow',peer}:{kind:'deny',status:401})
 await ctx.plugin(mod.WebServer??mod.default,{host:'127.0.0.1',port:0,compression:'none'}).await()
 const origin=ctx.get('webServer').getOrigin(), scope={principal:'tester',project:'synthetic',session:'one'}
 const owner=createOwner({python:process.env.PAIR_KC_PYTHON||join(lab,'.lab/py',process.platform==='win32'?'Scripts/python.exe':'bin/python'),upstream:process.env.PAIR_KC_UPSTREAM||join(lab,'.lab/deps/kc'),catalog:[{id:'selected',label:'Synthetic Wiki',root:join(lab,'test/fixtures/demo'),principals:[scope.principal],projects:[scope.project]}],resolveScope:p=>p===peer&&!lifetime.signal.aborted?scope:null})
 plugin.provideKcOwner(ctx,owner)
 const fiber=ctx.plugin(plugin);await fiber.await()
 const route=(p,body,auth=true,originHeader=origin)=>fetch(origin+'/api/pair-kc/'+p,body===undefined?{headers:auth?{'x-kc-fixture':fixtureToken}:{}}:{method:'POST',headers:{...(auth&&{'x-kc-fixture':fixtureToken}),'content-type':'application/json','x-pair-kc':'1',origin:originHeader},body:JSON.stringify(body)})
 assert.equal((await route('catalog',undefined,false)).status,401)
 assert.equal((await (await route('catalog')).json()).items[0].id,'selected')
 assert.equal((await route('select',{vaultId:'selected'},true,'http://not-the-owner.invalid')).status,403)
 assert.equal((await route('graph',{})).status,403);assert.equal((await route('select',{vaultId:'selected'})).status,200)
 const rpc={jsonrpc:'2.0',id:1,method:'tools/call',params:{name:'kc_query_vault',arguments:{query:'violet gauge'}}}
 const response=await route('rpc',{rpc});assert.equal(response.status,200);assert.equal((await response.json()).rpc.result.structuredContent.results[0].rel_path,'wiki/gauge-c.md')
 const graph=await route('graph',{});assert.equal(graph.status,200);const data=await graph.json()
 assert.ok(data.html.includes('VIOLET-37'));assert.ok(!data.html.includes('RAW_ONLY_MUST_NOT_APPEAR_51C9'))
 assert.equal((await route('revoke',{})).status,200);assert.equal((await route('rpc',{rpc})).status,403)
 await fiber.dispose();assert.equal((await route('catalog')).status,404);await owner.close()
 assert.deepEqual(owner.diagnostics(),{grants:0,outstanding:0,children:0})
})
