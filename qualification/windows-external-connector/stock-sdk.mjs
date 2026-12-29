// Qualification-only use of the official MCP client already shipped in the
// independently verified historical stock native core. No SDK installation.
import assert from 'node:assert/strict'
import { createHash } from 'node:crypto'
import { createRequire } from 'node:module'
import { readFile,realpath } from 'node:fs/promises'
import { join,resolve,relative,isAbsolute } from 'node:path'

const digest=b=>createHash('sha256').update(b).digest('hex')
const packageRoot=name=>'upstream/node_modules/.pnpm/@modelcontextprotocol+'+name+'@2.2.0/node_modules/@modelcontextprotocol/'+name
const expectedTools=['kc_get_graph_summary','kc_lint_vault','kc_list_notes','kc_query_vault','kc_read_note','pair_kb_lite_evidence','pair_kb_lite_scope'].sort()

// The caller first verifies the complete native fixture. Confirm the actual
// consumed SDK package bytes and the resolution anchor against that inventory.
export async function loadPhysicalStockSdk(root,manifest){
 root=await realpath(root)
 const within=path=>{const rel=relative(root,path); assert.ok(rel&&!rel.startsWith('..')&&!isAbsolute(rel));return rel.split(/[\\/]/).join('/')}
 async function verified(key){
  const path=join(root,key),actual=await realpath(path),row=manifest.files[key]
  assert.equal(within(actual),key,'SDK physical file differs from inventoried path')
  assert.ok(row&&typeof row.sha256==='string','Physical SDK entry absent from inventory')
  const bytes=await readFile(actual)
  assert.equal(bytes.length,row.size);assert.equal(digest(bytes),row.sha256)
  return {actual,bytes}
 }
 for(const name of ['client','core']){
  const prefix=packageRoot(name)+'/'
  const rows=Object.keys(manifest.files).filter(key=>key.startsWith(prefix))
  assert.ok(rows.includes(prefix+'package.json')&&rows.some(key=>key.startsWith(prefix+'dist/')))
  for(const key of rows)await verified(key)
  const pkg=JSON.parse((await verified(prefix+'package.json')).bytes)
  assert.equal(pkg.name,'@modelcontextprotocol/'+name);assert.equal(pkg.version,'2.2.0')
 }
 const base=(await verified(packageRoot('client')+'/package.json')).actual
 const stock=createRequire(base)
 for(const [specifier,name] of [['@modelcontextprotocol/client','client'],['@modelcontextprotocol/client/stdio','client'],['@modelcontextprotocol/core','core']]){
  const actual=await realpath(stock.resolve(specifier)),key=within(actual)
  assert.ok(key.startsWith(packageRoot(name)+'/dist/'))
  await verified(key)
 }
 const {Client}=stock('@modelcontextprotocol/client')
 const {StdioClientTransport}=stock('@modelcontextprotocol/client/stdio')
 assert.equal(typeof Client.prototype.getNegotiatedProtocolVersion,'function')
 assert.equal(typeof StdioClientTransport.prototype.close,'function')
 return {Client,StdioClientTransport}
}

export async function loadVerifiedWindowsStockSdk(root){
 assert.equal(process.platform,'win32')
 assert.equal(process.arch,'x64')
 assert.equal(process.versions.node,'24.22.3')
 assert.ok(root&&isAbsolute(root),'Provide the already verified physical b974 core')
 root=resolve(root)
 const bytes=await readFile(join(root,'pair-runtime-prototype.json'))
 assert.equal(digest(bytes),'51898823189b59ce6ce2e38432e5b4ba425b2f9d029bb6fc6aca293089e59c70')
 const manifest=JSON.parse(bytes)
 assert.equal(manifest.pair,'b97466c0ad6e02ddd3cbfbee7678c552393140d9')
 assert.equal(manifest.platformScope,'win32-x64-core-only-private-qualification')
 assert.equal(manifest.releaseQualified,false)
 return loadPhysicalStockSdk(root,manifest)
}

function payload(result){
 assert.ok(!result.isError,'Official MCP client returned a tool error')
 return result.structuredContent??JSON.parse(result.content[0].text)
}

export async function checkExternalSdk({Client,StdioClientTransport},commandConfig,docId,versionId,sourceHash){
 // Legacy is the documented standard 2025 initialize flow. Auto/modern
 // discovery can spawn a sibling process and would consume a one-use invitation.
 const client=new Client({name:'pair-external-qualification',version:'1.0.0'},{
  capabilities:{},supportedProtocolVersions:['2025-06-18'],versionNegotiation:{mode:'legacy'}
 })
 const transport=new StdioClientTransport({command:commandConfig.command,args:commandConfig.args,stderr:'pipe'})
 transport.stderr?.resume()
 const signal=AbortSignal.timeout(30000)
 const request=(method,params)=>client.request({method,...(params&&{params})},{signal})
 const tool=async(name,args={})=>payload(await request('tools/call',{name,arguments:args}))
 try{
  await client.connect(transport,{signal})
  assert.equal(client.getNegotiatedProtocolVersion(),'2025-06-18')
  assert.ok(client.getServerVersion()?.name)
  const resources=await request('resources/list')
  assert.deepEqual(resources.resources.map(r=>r.uri),['okf://vault/index.md']);assert.equal(resources.nextCursor,undefined)
  const index=await request('resources/read',{uri:'okf://vault/index.md'})
  assert.equal(index.contents.length,1);assert.match(index.contents[0].text,/delta/i);assert.doesNotMatch(index.contents[0].text,/unreferencedzzqx/)
  const catalog=await tool('kc_read_note',{path:'index.md'})
  assert.match(catalog.content??catalog.markdown,/delta/i)
  const summary=await tool('kc_get_graph_summary',{top_k:1})
  assert.ok(Array.isArray(summary.top_hubs)&&summary.top_hubs.length<=1)
  const listing=await request('tools/list')
  assert.equal(listing.nextCursor,undefined)
  const tools=listing.tools.map(row=>row.name).sort()
  assert.deepEqual(tools,expectedTools)
  const scope=await tool('pair_kb_lite_scope')
  assert.deepEqual(scope.docVersions,[{docId,versionId}])
  const found=await tool('kc_query_vault',{query:'Delta socket calibration',expand_hops:0})
  assert.ok(found.results.some(row=>(row.path??row.rel_path??'').includes('delta.md')))
  const note=await tool('kc_read_note',{path:'wiki/concepts/delta.md'})
  assert.match(note.content??note.markdown,/4\.75 mm/)
  const ref=note.frontmatter['x-pair-evidence'][0]
  assert.equal(ref.docId,docId);assert.equal(ref.versionId,versionId);assert.equal(ref.anchorId,'l-1-2')
  const evidence=await tool('pair_kb_lite_evidence',ref)
  assert.equal(evidence.sourceSha256,sourceHash);assert.match(evidence.snippet,/4\.75 mm/)
  assert.equal(evidence.locatorQuality,'exact')
  assert.deepEqual((await tool('kc_query_vault',{query:'unreferencedzzqx'})).results,[])
  return {sdk:'official TypeScript MCP SDK @modelcontextprotocol/client@2.2.0',protocol:client.getNegotiatedProtocolVersion(),server:client.getServerVersion().name,tools,
   sameSourceSha256:true,indexResourceRead:true,queryReadResolve:true,negativeQueryEmpty:true,noPublishTools:true}
 }finally{
  await client.close()
 }
}
